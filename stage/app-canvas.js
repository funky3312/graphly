/**
 * Graph Master Web - Main Coordinate System, Pointer/Touch Events, Render Pipeline, Curve Renderers & High-DPI Export (app-canvas.js)
 */
{
  const _desc = Object.getOwnPropertyDescriptors(class {
  // --- [수학적 1:1 정비율(Equal Aspect) 좌표계 변환 엔진] ---
  mathToScreen(mx, my) {
    const cx = this.screenWidth / 2 + this.panX;
    const cy = this.screenHeight / 2 + this.panY;
    const effSpanY = this.ySpan / this.zoomLevel;
    const unitScale = (this.screenHeight / 2) / effSpanY; // 픽셀 per 수학단위

    let scaleX, scaleY;
    if (this.lockAspect) {
      scaleX = unitScale;
      scaleY = unitScale;
    } else {
      const effSpanX = this.xSpan / this.zoomLevel;
      scaleX = (this.screenWidth / 2) / effSpanX;
      scaleY = unitScale;
    }

    return {
      x: cx + mx * scaleX,
      y: cy - my * scaleY
    };
  }

  screenToMath(sx, sy) {
    const cx = this.screenWidth / 2 + this.panX;
    const cy = this.screenHeight / 2 + this.panY;
    const effSpanY = this.ySpan / this.zoomLevel;
    const unitScale = (this.screenHeight / 2) / effSpanY;

    let scaleX, scaleY;
    if (this.lockAspect) {
      scaleX = unitScale;
      scaleY = unitScale;
    } else {
      const effSpanX = this.xSpan / this.zoomLevel;
      scaleX = (this.screenWidth / 2) / effSpanX;
      scaleY = unitScale;
    }

    return {
      x: (sx - cx) / scaleX,
      y: (cy - sy) / scaleY
    };
  }

  // --- [센터 고정 시네마틱 뷰파인더 연산 & 렌더링 엔진] ---
  // --- [센터 고정 시네마틱 뷰파인더 연산 & 렌더링 엔진] ---
  getVfScreenRect() {
    // 캔버스 화면 정중앙에 고정 배치 (마우스 휠 줌으로 그래프만 크기가 변하고 뷰파인더 화면 크기는 고정!)
    const sw = Math.max(160, Math.min(this.screenWidth - 40, this.vfScreenW));
    const sh = sw / this.vfAspect;
    const sx = (this.screenWidth - sw) / 2;
    const sy = (this.screenHeight - sh) / 2;
    return {
      x: sx,
      y: sy,
      w: sw,
      h: sh
    };
  }

  drawViewfinder(ctx) {
    if (!this.useViewfinder) return;
    const rect = this.getVfScreenRect();
    const { x, y, w, h } = rect;
    const curTheme = this.canvasThemes[this.currentThemeKey] || this.canvasThemes.dark_charcoal;

    ctx.save();

    // 1. 대표님 요청: 상시 켜두어도 판서에 1도 방해되지 않도록 라인만 보일 듯 말 듯 아주 연한 실선 테두리
    ctx.setLineDash([]);
    ctx.strokeStyle = curTheme.vfBorder; // 테마별 최적화된 은은한 극미세 실선
    ctx.lineWidth = 1.0;
    ctx.strokeRect(x, y, w, h);

    // 2. 네 코너 세련된 카메라 레티클 L자 꺽쇠 모서리 프레임 (모서리 잡기 인지용)
    ctx.lineWidth = 1.8;
    ctx.strokeStyle = '#feca57';
    const cLen = Math.min(15, w * 0.15, h * 0.15);

    // 좌상
    ctx.beginPath();
    ctx.moveTo(x, y + cLen); ctx.lineTo(x, y); ctx.lineTo(x + cLen, y);
    ctx.stroke();
    // 우상
    ctx.beginPath();
    ctx.moveTo(x + w - cLen, y); ctx.lineTo(x + w, y); ctx.lineTo(x + w, y + cLen);
    ctx.stroke();
    // 좌하
    ctx.beginPath();
    ctx.moveTo(x, y + h - cLen); ctx.lineTo(x, y + h); ctx.lineTo(x + cLen, y + h);
    ctx.stroke();
    // 우하
    ctx.beginPath();
    ctx.moveTo(x + w - cLen, y + h); ctx.lineTo(x + w, y + h); ctx.lineTo(x + w, y + h - cLen);
    ctx.stroke();

    // 2.5. [대표님 기획: 캔바 스타일 스마트 센터 가이드라인 & 자석 스냅 시각화]
    const midX = x + w / 2;
    const midY = y + h / 2;

    // 평상시: 정중앙을 가로지르는 보일 듯 말 듯 한 극미세 센터 기준선 (판서 방해 0%)
    ctx.save();
    ctx.setLineDash([3, 4]);
    ctx.lineWidth = 1.0;
    ctx.strokeStyle = curTheme.isLight ? 'rgba(0, 0, 0, 0.08)' : 'rgba(255, 255, 255, 0.07)';

    // 중앙 세로 보조선
    ctx.beginPath();
    ctx.moveTo(midX, y);
    ctx.lineTo(midX, y + h);
    ctx.stroke();

    // 중앙 가로 보조선
    ctx.beginPath();
    ctx.moveTo(x, midY);
    ctx.lineTo(x + w, midY);
    ctx.stroke();
    ctx.restore();



    // 3. 상단 미니멀 플로팅 배지 (대표님 요청: '캡처영역'으로 명확화 · 순수 벡터 카메라 프레임 적용)
    const cmW = (this.vfTargetWIn * 2.54).toFixed(1);
    const cmH = ((this.vfTargetWIn / this.vfAspect) * 2.54).toFixed(1);
    const badgeText = `캡처영역 [${this.vfAspectName}] | ${this.vfTargetWIn.toFixed(1)}in (${cmW}×${cmH}cm) | ${this.exportDPI} DPI`;
    ctx.font = 'bold 10px system-ui, -apple-system, sans-serif';
    const textWidth = ctx.measureText(badgeText).width;
    const camIconSize = 11.5;
    const camGap = 4.5;
    const badgeW = camIconSize + camGap + textWidth + 14;
    const badgeH = 18;
    const badgeX = x + (w - badgeW) / 2;
    const badgeY = Math.max(6, y - 24);

    ctx.fillStyle = curTheme.isLight ? 'rgba(255, 255, 255, 0.90)' : 'rgba(20, 25, 30, 0.78)';
    ctx.strokeStyle = 'rgba(254, 202, 87, 0.45)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(badgeX, badgeY, badgeW, badgeH, 3);
    ctx.fill();
    ctx.stroke();

    const badgeInkCol = curTheme.isLight ? '#d97706' : '#feca57';
    ctx.save();
    const camS = camIconSize / 24;
    ctx.translate(badgeX + 7, badgeY + (badgeH - camIconSize) / 2);
    ctx.scale(camS, camS);
    ctx.strokeStyle = badgeInkCol;
    ctx.lineWidth = 2.05;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(14.5, 4);
    ctx.lineTo(9.5, 4);
    ctx.lineTo(7, 7);
    ctx.lineTo(4, 7);
    ctx.arcTo(2, 7, 2, 9, 2);
    ctx.lineTo(2, 18);
    ctx.arcTo(2, 20, 4, 20, 2);
    ctx.lineTo(20, 20);
    ctx.arcTo(22, 20, 22, 18, 2);
    ctx.lineTo(22, 9);
    ctx.arcTo(22, 7, 20, 7, 2);
    ctx.lineTo(17, 7);
    ctx.closePath();
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(12, 13, 3, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    ctx.fillStyle = badgeInkCol;
    ctx.textBaseline = 'middle';
    ctx.fillText(badgeText, badgeX + 7 + camIconSize + camGap, badgeY + badgeH / 2 + 0.3);

    ctx.restore();
  }

  // --- [🧲 스마트 마그네틱 자석 스냅: 그래프별 수학적 특징점(극점·변곡점·꼭짓점·점근선) 도출 엔진] ---
  getGraphFeaturePoints(g) {
    const pts = [];   // [{ x, y, type, label }]
    const asymX = []; // [x1, x2, ...] 수직 점근선 x좌표
    const asymY = []; // [y1, y2, ...] 수평 점근선 y좌표

    if (!g || !g.handles || g.handles.length === 0) {
      return { pts, asymX, asymY };
    }

    const h = g.handles;

    // 평면도형 3종: getHandleWorldPos가 변환·절댓값·전치까지 모두 반영한 월드 좌표를 산출
    if (g.type === 'geom_circle') {
      const cp = this.engine.getHandleWorldPos(g, h[0]);
      if (cp && !isNaN(cp.x) && !isNaN(cp.y) && isFinite(cp.x) && isFinite(cp.y)) {
        pts.push({ x: cp.x, y: cp.y, type: 'center', label: '중심' });
        if (h.length >= 2 && h[1]) {
          const rp = this.engine.getHandleWorldPos(g, h[1]);
          const rad = (rp && !isNaN(rp.x) && !isNaN(rp.y)) ? Math.hypot(rp.x - cp.x, rp.y - cp.y) : 0;
          if (rad > 1e-4 && isFinite(rad)) {
            pts.push({ x: cp.x - rad, y: cp.y, type: 'point', label: '원 접함' });
            pts.push({ x: cp.x + rad, y: cp.y, type: 'point', label: '원 접함' });
            pts.push({ x: cp.x, y: cp.y - rad, type: 'point', label: '원 접함' });
            pts.push({ x: cp.x, y: cp.y + rad, type: 'point', label: '원 접함' });
          }
        }
      }
      return { pts, asymX, asymY };
    }

    if (g.type === 'geom_triangle' || g.type === 'geom_quad') {
      h.forEach((vh) => {
        if (!vh) return;
        const wp = this.engine.getHandleWorldPos(g, vh);
        if (wp && !isNaN(wp.x) && !isNaN(wp.y) && isFinite(wp.x) && isFinite(wp.y)) {
          pts.push({ x: wp.x, y: wp.y, type: 'vertex', label: `꼭짓점 ${vh.name || ''}`.trim() });
        }
      });
      return { pts, asymX, asymY };
    }

    const rawPts = [];   // [{ bx, by, onCurve, applyAbs, type, label }]
    const rawAsymX = []; // [bx1, bx2, ...]
    const rawAsymY = []; // [by1, by2, ...]
    const isVertLine = (g.type === '1st_linear' && h.length >= 2 && Math.abs(h[1].x - h[0].x) < 1e-4);

    switch (g.type) {
      case 'general_expr':
        if (h.length >= 1) {
          rawPts.push({ bx: h[0].x, by: h[0].y, onCurve: false, applyAbs: false, type: 'center', label: '중심점' });
        }
        break;

      case '1st_linear':
        if (h.length >= 1) {
          rawPts.push({ bx: h[0].x, by: h[0].y, onCurve: !isVertLine, applyAbs: !isVertLine, type: 'center', label: '정점' });
        }
        break;

      case '2nd_quadratic':
        if (h.length >= 1) {
          rawPts.push({ bx: h[0].x, by: h[0].y, onCurve: true, applyAbs: true, type: 'vertex', label: '꼭짓점' });
        }
        break;

      case '3rd_monotonic':
      case '3rd_basic_cubic':
        if (h.length >= 1) {
          rawPts.push({ bx: h[0].x, by: h[0].y, onCurve: true, applyAbs: true, type: 'inflection', label: '변곡점' });
        }
        break;

      case '3rd_normal':
        if (h.length >= 2) {
          const sorted = [...h.slice(0, 2)].sort((a, b) => a.x - b.x);
          rawPts.push({ bx: sorted[0].x, by: sorted[0].y, onCurve: true, applyAbs: true, type: 'max', label: '극점' });
          rawPts.push({ bx: sorted[1].x, by: sorted[1].y, onCurve: true, applyAbs: true, type: 'min', label: '극점' });
          const xInf = (h.length >= 3 && h[2] && typeof h[2].x === 'number') ? h[2].x : (h[0].x + h[1].x) * 0.5;
          const yInf = (h.length >= 3 && h[2] && typeof h[2].y === 'number') ? h[2].y : (h[0].y + h[1].y) * 0.5;
          rawPts.push({ bx: xInf, by: yInf, onCurve: true, applyAbs: true, type: 'inflection', label: '변곡점' });
        }
        break;

      case '4th_basic_bowl':
      case '4th_skew':
        if (h.length >= 1) {
          const lab = h[0].type === 'max' ? '극대' : '극소';
          rawPts.push({ bx: h[0].x, by: h[0].y, onCurve: true, applyAbs: true, type: h[0].type || 'min', label: lab });
        }
        break;

      case '4th_symmetric':
        if (h.length >= 3) {
          rawPts.push({ bx: h[0].x, by: h[0].y, onCurve: true, applyAbs: true, type: 'min', label: '극소' });
          rawPts.push({ bx: h[1].x, by: h[1].y, onCurve: true, applyAbs: true, type: 'max', label: '극대' });
          rawPts.push({ bx: h[2].x, by: h[2].y, onCurve: true, applyAbs: true, type: 'min', label: '극소' });
        }
        break;

      case '4th_asymmetric':
        if (h.length >= 3) {
          h.forEach((handle) => {
            const lab = handle.type === 'max' ? '극대' : '극소';
            rawPts.push({ bx: handle.x, by: handle.y, onCurve: true, applyAbs: true, type: handle.type, label: lab });
          });
        }
        break;

      case '4th_inflection':
        if (h.length >= 2) {
          rawPts.push({ bx: h[0].x, by: h[0].y, onCurve: true, applyAbs: true, type: 'inflection', label: '수평변곡점' });
          rawPts.push({ bx: h[1].x, by: h[1].y, onCurve: true, applyAbs: true, type: 'min', label: '극소' });
        }
        break;

      case 'rational_basic':
        if (h.length >= 1) {
          rawPts.push({ bx: h[0].x, by: h[0].y, onCurve: false, applyAbs: true, type: 'center', label: '대칭중심' });
          rawAsymX.push(h[0].x);
          rawAsymY.push(h[0].y);
        }
        break;

      case 'exp_basic':
        if (h.length >= 1) {
          rawAsymY.push(h[0].y);
          rawPts.push({ bx: h[0].x, by: h[0].y, onCurve: false, applyAbs: true, type: 'center', label: '점근선' });
        }
        break;

      case 'log_basic':
        if (h.length >= 1) {
          rawAsymX.push(h[0].x);
          rawPts.push({ bx: h[0].x, by: h[0].y, onCurve: false, applyAbs: false, type: 'center', label: '점근선' });
        }
        break;

      case 'sqrt_basic':
        if (h.length >= 1) {
          rawPts.push({ bx: h[0].x, by: h[0].y, onCurve: true, applyAbs: true, type: 'vertex', label: '시작점' });
        }
        break;

      case 'sin_1period':
        if (h.length >= 1) {
          const x0 = h[0].x, y0 = h[0].y;
          rawPts.push({ bx: x0, by: y0, onCurve: true, applyAbs: true, type: 'center', label: '대칭중심' });
          if (h.length >= 2) {
            const dx = h[1].x - x0;
            const A = h[1].y - y0;
            rawPts.push({ bx: x0 + dx, by: y0 + A, onCurve: true, applyAbs: true, type: 'max', label: '극대' });
            rawPts.push({ bx: x0 + 3 * dx, by: y0 - A, onCurve: true, applyAbs: true, type: 'min', label: '극소' });
          }
        }
        break;

      case 'cos_1period':
        if (h.length >= 1) {
          const x0 = h[0].x, y0 = h[0].y;
          rawPts.push({ bx: x0, by: y0, onCurve: false, applyAbs: true, type: 'center', label: '대칭중심' });
          if (h.length >= 2) {
            const dx = h[1].x - x0;
            const A = h[1].y - y0;
            rawPts.push({ bx: x0, by: y0 + A, onCurve: true, applyAbs: true, type: 'max', label: '극대' });
            rawPts.push({ bx: x0 + dx * 0.5, by: y0 - A, onCurve: true, applyAbs: true, type: 'min', label: '극소' });
            rawPts.push({ bx: x0 + dx, by: y0 + A, onCurve: true, applyAbs: true, type: 'max', label: '극대' });
          }
        }
        break;

      case 'tan_1period':
        if (h.length >= 1) {
          rawPts.push({ bx: h[0].x, by: h[0].y, onCurve: true, applyAbs: true, type: 'center', label: '중심' });
          const x0 = h[0].x;
          let dx = h.length >= 2 ? h[1].x - x0 : 0.785;
          if (Math.abs(dx) < 1e-4) dx = dx >= 0 ? 1e-4 : -1e-4;
          const omega = Math.PI / (4.0 * Math.abs(dx));
          const halfPeriod = Math.PI / (2.0 * omega);
          rawAsymX.push(x0 - halfPeriod);
          rawAsymX.push(x0 + halfPeriod);
        }
        break;

      case 'killer_frac_odd':
        if (h.length >= 2) {
          const x0 = h[0].x, y0 = h[0].y;
          const p = h[1].x - x0, q = h[1].y - y0;
          rawPts.push({ bx: x0, by: y0, onCurve: true, applyAbs: true, type: 'inflection', label: '변곡점' });
          rawPts.push({ bx: x0 + p, by: y0 + q, onCurve: true, applyAbs: true, type: 'max', label: '극대' });
          rawPts.push({ bx: x0 - p, by: y0 - q, onCurve: true, applyAbs: true, type: 'min', label: '극소' });
          rawAsymY.push(y0);
        }
        break;

      case 'killer_exp_linear':
        if (h.length >= 2) {
          const x0 = h[0].x, y0 = h[0].y;
          const p = h[1].x - x0, q = h[1].y - y0;
          rawPts.push({ bx: x0, by: y0, onCurve: true, applyAbs: true, type: 'vertex', label: '통과점' });
          rawPts.push({ bx: x0 + p, by: y0 + q, onCurve: true, applyAbs: true, type: 'max', label: '극대' });
          rawAsymY.push(y0);
        }
        break;

      case 'killer_exp_quad':
        if (h.length >= 2) {
          const x0 = h[0].x, y0 = h[0].y;
          const p = h[1].x - x0, q = h[1].y - y0;
          rawPts.push({ bx: x0, by: y0, onCurve: true, applyAbs: true, type: 'min', label: '원점접점' });
          rawPts.push({ bx: x0 + p, by: y0 + q, onCurve: true, applyAbs: true, type: 'max', label: '극대' });
          rawAsymY.push(y0);
        }
        break;

      case 'killer_log_frac':
        if (h.length >= 2) {
          const x0 = h[0].x, y0 = h[0].y;
          const p = h[1].x - x0, q = h[1].y - y0;
          rawPts.push({ bx: x0 + p / Math.E, by: y0, onCurve: true, applyAbs: true, type: 'point', label: '통과점' });
          rawPts.push({ bx: x0 + p, by: y0 + q, onCurve: true, applyAbs: true, type: 'max', label: '극대' });
          rawAsymX.push(x0);
          rawAsymY.push(y0);
        }
        break;

      default:
        if (h.length > 0) {
          rawPts.push({ bx: h[0].x, by: h[0].y, onCurve: false, applyAbs: false, type: 'center', label: '중심' });
        }
        break;
    }

    for (let i = 0; i < rawPts.length; i++) {
      const rp = rawPts[i];
      const wx = this.engine.baseXToWorldX(g, rp.bx);
      let wy;
      if (rp.onCurve) {
        wy = this.engine.evaluatePipeline(g, wx);
        if (typeof wy !== 'number' || isNaN(wy) || !isFinite(wy)) {
          wy = this.engine.baseYToWorldY(g, rp.by, rp.applyAbs !== false);
        }
      } else {
        wy = this.engine.baseYToWorldY(g, rp.by, rp.applyAbs !== false);
      }
      if (typeof wx === 'number' && typeof wy === 'number' && !isNaN(wx) && !isNaN(wy) && isFinite(wx) && isFinite(wy)) {
        pts.push({ x: wx, y: wy, type: rp.type, label: rp.label });
      }
    }

    for (let i = 0; i < rawAsymX.length; i++) {
      const wx = this.engine.baseXToWorldX(g, rawAsymX[i]);
      if (typeof wx === 'number' && !isNaN(wx) && isFinite(wx)) asymX.push(wx);
    }
    for (let i = 0; i < rawAsymY.length; i++) {
      const wy = this.engine.baseYToWorldY(g, rawAsymY[i], true);
      if (typeof wy === 'number' && !isNaN(wy) && isFinite(wy)) asymY.push(wy);
    }

    if (g.isTransposedYX) {
      const swappedPts = pts.map(p => ({ ...p, x: p.y, y: p.x }));
      return { pts: swappedPts, asymX: asymY, asymY: asymX };
    }

    return { pts, asymX, asymY };
  }

  // --- [🧲 핸들 직접 드래그 마그네틱 통합 판별기 (전체화면 & 창모드 공통)] ---
  resolveHandleMagneticSnap(g, handleIdx, rawWorldX, rawWorldY, snapDistX, snapDistY) {
    const emptyRes = { x: rawWorldX, y: rawWorldY, snappedX: false, snappedY: false, snappedPoints: [] };
    if (!g || !Array.isArray(g.handles) || handleIdx === null || handleIdx === undefined || !g.handles[handleIdx]) {
      return emptyRes;
    }

    // [📐 단일 사각형(geom_quad) 미니멀 스마트 스냅 — 4단계 순수 사칙연산 & 안내 배지 0개(snappedPoints: [])]
    if (
      g.type === 'geom_quad' &&
      g.handles.length === 4 &&
      handleIdx >= 0 &&
      handleIdx < 4 &&
      (!g.shapeMode || g.shapeMode === 'free') &&
      !g.originCenter
    ) {
      if (!Number.isFinite(rawWorldX) || !Number.isFinite(rawWorldY)) return emptyRes;
      const pipBoost = this._isRenderingGraphSnapshot ? 1.7 : 1.0;
      const lineTolX = (Number.isFinite(snapDistX) && snapDistX > 0) ? snapDistX * pipBoost : 0;
      const lineTolY = (Number.isFinite(snapDistY) && snapDistY > 0) ? snapDistY * pipBoost : 0;
      if (lineTolX <= 0 || lineTolY <= 0) return emptyRes;
      const ptTol = Math.max(lineTolX, lineTolY) * 1.2;

      const prev = this.engine.getHandleWorldPos(g, g.handles[(handleIdx + 3) % 4]);
      const next = this.engine.getHandleWorldPos(g, g.handles[(handleIdx + 1) % 4]);
      const opp = this.engine.getHandleWorldPos(g, g.handles[(handleIdx + 2) % 4]);
      if (
        !prev || !next || !opp ||
        !Number.isFinite(prev.x) || !Number.isFinite(prev.y) ||
        !Number.isFinite(next.x) || !Number.isFinite(next.y) ||
        !Number.isFinite(opp.x) || !Number.isFinite(opp.y)
      ) {
        return emptyRes;
      }

      const canSnapX = (this.showYAxis !== false);
      const canSnapY = (this.showXAxis !== false);

      // 1단계: 핵심 도형 완성 포인트 스냅 (원점·원점대칭·평사/직사각/정사각/마름모 완성점·허공 마름모 반사점·등변사다리꼴 대칭점)
      const ptTargets = [
        { x: prev.x + next.x - opp.x, y: prev.y + next.y - opp.y }
      ];
      if (canSnapX && canSnapY) {
        ptTargets.unshift({ x: 0, y: 0 });
        ptTargets.push({ x: -opp.x, y: -opp.y });
      }

      const mDiagX = 0.5 * (prev.x + next.x);
      const mDiagY = 0.5 * (prev.y + next.y);
      const dxD = next.x - prev.x;
      const dyD = next.y - prev.y;
      const dLen2 = dxD * dxD + dyD * dyD;
      if (dLen2 > 0.09) {
        const dLen = Math.sqrt(dLen2);
        const bx = -dyD / dLen;
        const by = dxD / dLen;
        const tOpp = (opp.x - mDiagX) * bx + (opp.y - mDiagY) * by;
        ptTargets.push({ x: mDiagX - tOpp * bx, y: mDiagY - tOpp * by });
      }

      const addIsoTrapPt = (baseA, baseB, otherTop) => {
        const bx = baseB.x - baseA.x;
        const by = baseB.y - baseA.y;
        const bLen2 = bx * bx + by * by;
        if (bLen2 <= 0.09) return;
        const midBX = 0.5 * (baseA.x + baseB.x);
        const midBY = 0.5 * (baseA.y + baseB.y);
        const invBLen = 1.0 / Math.sqrt(bLen2);
        const ux = bx * invBLen;
        const uy = by * invBLen;
        const proj = (otherTop.x - midBX) * ux + (otherTop.y - midBY) * uy;
        const symX = otherTop.x - 2 * proj * ux;
        const symY = otherTop.y - 2 * proj * uy;
        if (Math.hypot(symX - otherTop.x, symY - otherTop.y) > 0.25) {
          ptTargets.push({ x: symX, y: symY });
        }
      };
      addIsoTrapPt(opp, prev, next);
      addIsoTrapPt(opp, next, prev);

      let bestPt = null;
      let bestPtD = ptTol;
      for (let i = 0; i < ptTargets.length; i++) {
        const pt = ptTargets[i];
        const d = Math.hypot(rawWorldX - pt.x, rawWorldY - pt.y);
        if (d < bestPtD) {
          bestPtD = d;
          bestPt = pt;
        }
      }

      let finalX = rawWorldX;
      let finalY = rawWorldY;

      if (bestPt) {
        finalX = bestPt.x;
        finalY = bestPt.y;
      } else {
        // 2단계: 가로(y)·세로(x) 보조선 정렬 스냅 (좌표축 + 이웃 2점 + 마주 보는 대각 1점)
        let snappedLineX = false;
        let snappedLineY = false;

        const xCands = canSnapX ? [0, prev.x, next.x, opp.x] : [prev.x, next.x, opp.x];
        let minDX = lineTolX;
        for (let i = 0; i < xCands.length; i++) {
          const cx = xCands[i];
          const d = Math.abs(rawWorldX - cx);
          if (d < minDX) {
            minDX = d;
            finalX = cx;
            snappedLineX = true;
          }
        }

        const yCands = canSnapY ? [0, prev.y, next.y, opp.y] : [prev.y, next.y, opp.y];
        let minDY = lineTolY;
        for (let i = 0; i < yCands.length; i++) {
          const cy = yCands[i];
          const d = Math.abs(rawWorldY - cy);
          if (d < minDY) {
            minDY = d;
            finalY = cy;
            snappedLineY = true;
          }
        }

        // 3단계: 정사각형 / 마름모 '이웃 변 길이 일치' 스냅 (prev·next 후보 중 최단거리 선택)
        if (snappedLineX !== snappedLineY) {
          const edgePairs = [
            { anchor: prev, refLen: Math.hypot(opp.x - prev.x, opp.y - prev.y) },
            { anchor: next, refLen: Math.hypot(opp.x - next.x, opp.y - next.y) }
          ];
          if (snappedLineX) {
            let bestEqDY = lineTolY;
            let bestEqY = null;
            for (let i = 0; i < edgePairs.length; i++) {
              const { anchor, refLen } = edgePairs[i];
              if (refLen < 0.25) continue;
              const dx = finalX - anchor.x;
              if (Math.abs(dx) <= refLen) {
                const dy = Math.sqrt(Math.max(0, refLen * refLen - dx * dx));
                const c1 = anchor.y + dy;
                const c2 = anchor.y - dy;
                const d1 = Math.abs(rawWorldY - c1);
                if (d1 < bestEqDY) { bestEqDY = d1; bestEqY = c1; }
                const d2 = Math.abs(rawWorldY - c2);
                if (d2 < bestEqDY) { bestEqDY = d2; bestEqY = c2; }
              }
            }
            if (bestEqY !== null) {
              finalY = bestEqY;
              snappedLineY = true;
            }
          } else {
            let bestEqDX = lineTolX;
            let bestEqX = null;
            for (let i = 0; i < edgePairs.length; i++) {
              const { anchor, refLen } = edgePairs[i];
              if (refLen < 0.25) continue;
              const dy = finalY - anchor.y;
              if (Math.abs(dy) <= refLen) {
                const dx = Math.sqrt(Math.max(0, refLen * refLen - dy * dy));
                const c1 = anchor.x + dx;
                const c2 = anchor.x - dx;
                const d1 = Math.abs(rawWorldX - c1);
                if (d1 < bestEqDX) { bestEqDX = d1; bestEqX = c1; }
                const d2 = Math.abs(rawWorldX - c2);
                if (d2 < bestEqDX) { bestEqDX = d2; bestEqX = c2; }
              }
            }
            if (bestEqX !== null) {
              finalX = bestEqX;
              snappedLineX = true;
            }
          }
        }

        // 4단계: 허공 다이아몬드 마름모 보조 — 대각선(prev - next) 수직이등분선 슬라이딩 스냅
        if (!snappedLineX && !snappedLineY && dLen2 > 0.09) {
          const dLen = Math.sqrt(dLen2);
          const bx = -dyD / dLen;
          const by = dxD / dLen;
          const t = (rawWorldX - mDiagX) * bx + (rawWorldY - mDiagY) * by;
          const projX = mDiagX + t * bx;
          const projY = mDiagY + t * by;
          if (Math.hypot(rawWorldX - projX, rawWorldY - projY) < Math.min(lineTolX, lineTolY) * 0.85) {
            finalX = projX;
            finalY = projY;
          }
        }
      }

      if (!Number.isFinite(finalX) || !Number.isFinite(finalY)) {
        return emptyRes;
      }

      const snappedAxisX = Boolean(canSnapX && Math.abs(finalX) < 1e-4);
      const snappedAxisY = Boolean(canSnapY && Math.abs(finalY) < 1e-4);
      return { x: finalX, y: finalY, snappedX: snappedAxisX, snappedY: snappedAxisY, snappedPoints: [] };
    }

    // [📐 삼각형(geom_triangle) 미니멀 스마트 스냅 — 정삼각형(√3/2)·직각·직각이등변·이등변 & 안내 배지 0개(snappedPoints: [])]
    if (
      g.type === 'geom_triangle' &&
      g.handles.length === 3 &&
      handleIdx >= 0 &&
      handleIdx < 3
    ) {
      if (!Number.isFinite(rawWorldX) || !Number.isFinite(rawWorldY)) return emptyRes;
      const pipBoost = this._isRenderingGraphSnapshot ? 1.7 : 1.0;
      const lineTolX = (Number.isFinite(snapDistX) && snapDistX > 0) ? snapDistX * pipBoost : 0;
      const lineTolY = (Number.isFinite(snapDistY) && snapDistY > 0) ? snapDistY * pipBoost : 0;
      if (lineTolX <= 0 || lineTolY <= 0) return emptyRes;
      const ptTol = Math.max(lineTolX, lineTolY) * 1.2;

      const p1 = this.engine.getHandleWorldPos(g, g.handles[(handleIdx + 1) % 3]);
      const p2 = this.engine.getHandleWorldPos(g, g.handles[(handleIdx + 2) % 3]);
      if (
        !p1 || !p2 ||
        !Number.isFinite(p1.x) || !Number.isFinite(p1.y) ||
        !Number.isFinite(p2.x) || !Number.isFinite(p2.y)
      ) {
        return emptyRes;
      }

      const canSnapX = (this.showYAxis !== false);
      const canSnapY = (this.showXAxis !== false);

      const midX = 0.5 * (p1.x + p2.x);
      const midY = 0.5 * (p1.y + p2.y);
      const dxB = p2.x - p1.x;
      const dyB = p2.y - p1.y;
      const bLen2 = dxB * dxB + dyB * dyB;
      const bLen = bLen2 > 1e-12 ? Math.sqrt(bLen2) : 0;

      // 1단계: 특수 삼각형 완성 포인트 스냅 (원점 · 정삼각형 √3/2 · 직각이등변 꼭짓점 직각/끝점 직각)
      const ptTargets = [];
      if (canSnapX && canSnapY) {
        ptTargets.push({ x: 0, y: 0 });
      }
      if (bLen2 > 0.36) {
        const nx = -dyB / bLen;
        const ny = dxB / bLen;
        const eqH = 0.5 * Math.sqrt(3) * bLen;
        const rtApexH = 0.5 * bLen;
        // 정삼각형 완성점 (2곳)
        ptTargets.push({ x: midX + eqH * nx, y: midY + eqH * ny });
        ptTargets.push({ x: midX - eqH * nx, y: midY - eqH * ny });
        // 직각이등변삼각형 — 드래그 꼭짓점이 직각 (∠P = 90°, 2곳)
        ptTargets.push({ x: midX + rtApexH * nx, y: midY + rtApexH * ny });
        ptTargets.push({ x: midX - rtApexH * nx, y: midY - rtApexH * ny });
        // 직각이등변삼각형 — 밑변 양 끝점이 직각 (∠p1 = 90° / ∠p2 = 90°, 4곳)
        ptTargets.push({ x: p1.x + bLen * nx, y: p1.y + bLen * ny });
        ptTargets.push({ x: p1.x - bLen * nx, y: p1.y - bLen * ny });
        ptTargets.push({ x: p2.x + bLen * nx, y: p2.y + bLen * ny });
        ptTargets.push({ x: p2.x - bLen * nx, y: p2.y - bLen * ny });
      }

      let bestPt = null;
      let bestPtD = ptTol;
      for (let i = 0; i < ptTargets.length; i++) {
        const pt = ptTargets[i];
        const d = Math.hypot(rawWorldX - pt.x, rawWorldY - pt.y);
        if (d < bestPtD) {
          bestPtD = d;
          bestPt = pt;
        }
      }

      let finalX = rawWorldX;
      let finalY = rawWorldY;

      if (bestPt) {
        finalX = bestPt.x;
        finalY = bestPt.y;
      } else {
        // 2단계: 가로(y)·세로(x) 보조선 정렬 스냅 (좌표축 + 두 꼭짓점 + 수평/수직 밑변의 중점 M)
        let snappedLineX = false;
        let snappedLineY = false;

        const xCands = canSnapX ? [0, p1.x, p2.x] : [p1.x, p2.x];
        if (bLen > 0.3 && Math.abs(dyB) < 1e-4) {
          xCands.push(midX);
        }
        let minDX = lineTolX;
        for (let i = 0; i < xCands.length; i++) {
          const cx = xCands[i];
          const d = Math.abs(rawWorldX - cx);
          if (d < minDX) {
            minDX = d;
            finalX = cx;
            snappedLineX = true;
          }
        }

        const yCands = canSnapY ? [0, p1.y, p2.y] : [p1.y, p2.y];
        if (bLen > 0.3 && Math.abs(dxB) < 1e-4) {
          yCands.push(midY);
        }
        let minDY = lineTolY;
        for (let i = 0; i < yCands.length; i++) {
          const cy = yCands[i];
          const d = Math.abs(rawWorldY - cy);
          if (d < minDY) {
            minDY = d;
            finalY = cy;
            snappedLineY = true;
          }
        }

        // 3단계: 단일 축 정렬 중 '밑변 길이 일치(|P-p1|=L 또는 |P-p2|=L)' 최단거리 스냅
        if (snappedLineX !== snappedLineY && bLen2 > 0.36) {
          const anchors = [p1, p2];
          if (snappedLineX) {
            let bestEqDY = lineTolY;
            let bestEqY = null;
            for (let i = 0; i < anchors.length; i++) {
              const anchor = anchors[i];
              const dx = finalX - anchor.x;
              if (Math.abs(dx) <= bLen) {
                const dy = Math.sqrt(Math.max(0, bLen2 - dx * dx));
                const c1 = anchor.y + dy;
                const c2 = anchor.y - dy;
                const d1 = Math.abs(rawWorldY - c1);
                if (d1 < bestEqDY) { bestEqDY = d1; bestEqY = c1; }
                const d2 = Math.abs(rawWorldY - c2);
                if (d2 < bestEqDY) { bestEqDY = d2; bestEqY = c2; }
              }
            }
            if (bestEqY !== null) {
              finalY = bestEqY;
              snappedLineY = true;
            }
          } else {
            let bestEqDX = lineTolX;
            let bestEqX = null;
            for (let i = 0; i < anchors.length; i++) {
              const anchor = anchors[i];
              const dy = finalY - anchor.y;
              if (Math.abs(dy) <= bLen) {
                const dx = Math.sqrt(Math.max(0, bLen2 - dy * dy));
                const c1 = anchor.x + dx;
                const c2 = anchor.x - dx;
                const d1 = Math.abs(rawWorldX - c1);
                if (d1 < bestEqDX) { bestEqDX = d1; bestEqX = c1; }
                const d2 = Math.abs(rawWorldX - c2);
                if (d2 < bestEqDX) { bestEqDX = d2; bestEqX = c2; }
              }
            }
            if (bestEqX !== null) {
              finalX = bestEqX;
              snappedLineX = true;
            }
          }
        }

        // 4단계: 기울어진 이등변삼각형 보조 — 밑변(p1 - p2) 수직이등분선 슬라이딩 스냅
        if (!snappedLineX && !snappedLineY && bLen2 > 0.09) {
          const nx = -dyB / bLen;
          const ny = dxB / bLen;
          const t = (rawWorldX - midX) * nx + (rawWorldY - midY) * ny;
          const projX = midX + t * nx;
          const projY = midY + t * ny;
          if (Math.hypot(rawWorldX - projX, rawWorldY - projY) < Math.min(lineTolX, lineTolY) * 0.85) {
            finalX = projX;
            finalY = projY;
          }
        }
      }

      if (!Number.isFinite(finalX) || !Number.isFinite(finalY)) {
        return emptyRes;
      }

      const snappedAxisX = Boolean(canSnapX && Math.abs(finalX) < 1e-4);
      const snappedAxisY = Boolean(canSnapY && Math.abs(finalY) < 1e-4);
      return { x: finalX, y: finalY, snappedX: snappedAxisX, snappedY: snappedAxisY, snappedPoints: [] };
    }

    const h = g.handles[handleIdx];
    const PURE_NON_SNAP_POINT_TYPES = new Set([
      '2nd_quadratic', '3rd_monotonic', '3rd_basic_cubic', '4th_basic_bowl', '4th_skew',
      'exp_basic', 'log_basic', 'rational_basic', 'sqrt_basic', 'tan_1period'
    ]);
    if (h.type === 'point' && PURE_NON_SNAP_POINT_TYPES.has(g.type)) {
      return emptyRes;
    }

    // 삼각함수(sin·cos) 조절점(idx=1)은 마루 꼭대기이므로 주기 조절 방향 축 스냅만 제외하고 마루의 축 접함 스냅은 유지
    const isTrigCrestHandle = (h.type === 'point' && (g.type === 'sin_1period' || g.type === 'cos_1period'));
    const allowSnapX = isTrigCrestHandle ? Boolean(g.isTransposedYX) : true;
    const allowSnapY = isTrigCrestHandle ? !Boolean(g.isTransposedYX) : true;

    const canSnapX = allowSnapX && (this.showYAxis !== false);
    const canSnapY = allowSnapY && (this.showXAxis !== false);

    let finalX = rawWorldX;
    let finalY = rawWorldY;
    let snappedX = false;
    let snappedY = false;
    let selfSnapX = false;
    let selfSnapY = false;
    let linkedSnapXInfo = null;
    let linkedSnapYInfo = null;

    // 1순위: 드래그 중인 핸들 본인의 축 밀착 (x=0 / y=0 / 원점)
    if (canSnapX && Math.abs(finalX) < snapDistX) {
      finalX = 0.0;
      snappedX = true;
      selfSnapX = true;
    }
    if (canSnapY && Math.abs(finalY) < snapDistY) {
      finalY = 0.0;
      snappedY = true;
      selfSnapY = true;
    }

    // 2순위: 평행이동 중심 핸들 드래그 시 소속 특이점·점근선의 축 접함 연동
    const isTranslationHandle = Boolean(
      (g.type === '3rd_normal' && handleIdx === 2) ||
      (g.type === '4th_symmetric' && handleIdx === 1) ||
      (g.type === 'killer_frac_odd' && handleIdx === 0) ||
      (g.type === 'killer_log_frac' && handleIdx === 0) ||
      ((g.type === 'sin_1period' || g.type === 'cos_1period' || g.type === 'tan_1period') && handleIdx === 0) ||
      (g.type === 'geom_circle' && handleIdx === 0)
    );

    const isGeom = typeof g.type === 'string' && g.type.startsWith('geom_');
    const hasFoldedAbs = !isGeom && Boolean(
      g.isAbsolute ||
      g.frozenAbsolute ||
      (Array.isArray(g.transforms) && g.transforms.some(t => t && t.abs))
    );
    const canLinkSnapX = canSnapX && !snappedX && !(hasFoldedAbs && g.isTransposedYX);
    const canLinkSnapY = canSnapY && !snappedY && !(hasFoldedAbs && !g.isTransposedYX);

    if (isTranslationHandle && (canLinkSnapX || canLinkSnapY)) {
      const curAnchorWorld = this.engine.getHandleWorldPos(g, h);
      if (curAnchorWorld && !isNaN(curAnchorWorld.x) && !isNaN(curAnchorWorld.y) && isFinite(curAnchorWorld.x) && isFinite(curAnchorWorld.y)) {
        const feats = this.getGraphFeaturePoints(g);
        const dx = finalX - curAnchorWorld.x;
        const dy = finalY - curAnchorWorld.y;

        if (canLinkSnapX) {
          let bestTargetX = null;
          let bestLabelX = '';
          let bestOrigY = 0;
          let minDiffX = snapDistX;

          for (let i = 0; i < feats.pts.length; i++) {
            const pt = feats.pts[i];
            const diff = Math.abs(pt.x + dx);
            if (diff < minDiffX) {
              minDiffX = diff;
              bestTargetX = curAnchorWorld.x - pt.x;
              bestLabelX = pt.label || '특이점';
              bestOrigY = pt.y;
            }
          }
          for (let i = 0; i < feats.asymX.length; i++) {
            const ax = feats.asymX[i];
            const diff = Math.abs(ax + dx);
            if (diff < minDiffX) {
              minDiffX = diff;
              bestTargetX = curAnchorWorld.x - ax;
              bestLabelX = '점근선';
              bestOrigY = 0;
            }
          }
          if (bestTargetX !== null) {
            finalX = bestTargetX;
            snappedX = true;
            linkedSnapXInfo = { origY: bestOrigY, label: `${bestLabelX} y축 일치`, anchorY: curAnchorWorld.y };
          }
        }

        if (canLinkSnapY) {
          let bestTargetY = null;
          let bestLabelY = '';
          let bestOrigX = 0;
          let minDiffY = snapDistY;

          for (let i = 0; i < feats.pts.length; i++) {
            const pt = feats.pts[i];
            const diff = Math.abs(pt.y + dy);
            if (diff < minDiffY) {
              minDiffY = diff;
              bestTargetY = curAnchorWorld.y - pt.y;
              bestLabelY = pt.label || '특이점';
              bestOrigX = pt.x;
            }
          }
          for (let i = 0; i < feats.asymY.length; i++) {
            const ay = feats.asymY[i];
            const diff = Math.abs(ay + dy);
            if (diff < minDiffY) {
              minDiffY = diff;
              bestTargetY = curAnchorWorld.y - ay;
              bestLabelY = '점근선';
              bestOrigX = 0;
            }
          }
          if (bestTargetY !== null) {
            finalY = bestTargetY;
            snappedY = true;
            linkedSnapYInfo = { origX: bestOrigX, label: `${bestLabelY} x축 접함`, anchorX: curAnchorWorld.x };
          }
        }
      }
    }

    const snappedPoints = [];
    if (selfSnapX) {
      snappedPoints.push({ x: 0.0, y: finalY, label: 'y축 밀착' });
    } else if (linkedSnapXInfo) {
      snappedPoints.push({
        x: 0.0,
        y: linkedSnapXInfo.origY + (finalY - linkedSnapXInfo.anchorY),
        isContinuity: true,
        label: linkedSnapXInfo.label
      });
    }
    if (selfSnapY) {
      snappedPoints.push({ x: finalX, y: 0.0, label: 'x축 밀착' });
    } else if (linkedSnapYInfo) {
      snappedPoints.push({
        x: linkedSnapYInfo.origX + (finalX - linkedSnapYInfo.anchorX),
        y: 0.0,
        isContinuity: true,
        label: linkedSnapYInfo.label
      });
    }

    return { x: finalX, y: finalY, snappedX, snappedY, snappedPoints };
  }

  // --- [다중 곡선 히트 테스트 (가장 가까운 곡선 인덱스 탐색)] ---
  hitTestAllCurves(pos, isTouch = false) {
    if (!this.graphs || this.graphs.length === 0) return null;
    const isPip = Boolean(this._isRenderingGraphSnapshot);
    const hitTolerancePx = isPip ? (isTouch ? 13 : 9.5) : (isTouch ? 24 : 14);
    const selectedBonus = isPip ? 3.0 : 10;
    let bestIdx = null;
    let minDistance = Infinity;

    // 유효한 활성 그래프 우선 검사, 그 후 역순 검사(최근 추가된 레이어 우선)
    const validActive = (this.activeGraphIdx >= 0 && this.activeGraphIdx < this.graphs.length) ? [this.activeGraphIdx] : [];
    const others = this.graphs.map((_, i) => i).filter(i => i !== this.activeGraphIdx);
    const order = [...validActive, ...others];

    order.forEach(gIdx => {
      const g = this.graphs[gIdx];
      if (!g) return;
      const dist = this.getCurveDist(g, pos, gIdx);
      // [대표님 핵심 규칙]: 전체화면에서는 선택된 곡선에 +10px 여유를 주되, 창모드(isPip)에서는 오클릭 방지를 위해 칼같이 좁힘!
      const tol = (gIdx === this.activeGraphIdx && this.isCurveSelected) ? (hitTolerancePx + selectedBonus) : hitTolerancePx;
      if (dist <= tol && dist < minDistance) {
        minDistance = dist;
        bestIdx = gIdx;
      }
    });

    return bestIdx;
  }

  _refreshLassoVisualForCtrlToggle(ctrlActive) {
    this._syncLassoSelectionHoverCursor(this._lastLassoHoverScreenPos, ctrlActive);
    if (!this.isInkMode || this.activeInkTool !== 'lasso') return;
    const cl = this._activeCardLasso;
    const hasCardVisual = Boolean(
      cl &&
      ((Array.isArray(cl.selectedStrokes) && cl.selectedStrokes.length > 0) ||
        (cl.isSelecting && Array.isArray(cl._backupStrokes) && cl._backupStrokes.length > 0))
    );
    const hasMainVisual = Boolean(
      (this.selectedInkStrokes && this.selectedInkStrokes.length > 0) ||
      (this.selectedTextLabels && this.selectedTextLabels.length > 0) ||
      (this.isLassoSelecting && this._lassoPrePinchBackup && this._lassoPrePinchBackup.bbox)
    );
    if (!hasCardVisual && !hasMainVisual) return;
    this.syncLassoActionBarUI();
    if (hasCardVisual && cl && typeof cl.renderFn === 'function') {
      cl.renderFn();
    }
    if (hasMainVisual) {
      if ((this.isAudioRecording || this.isLiveBroadcasting) && typeof this._recordAudioWorkspaceStateIfNeeded === 'function') {
        try { this._recordAudioWorkspaceStateIfNeeded(true); } catch (_) { }
      }
      this.requestRender();
    }
  }

  _syncLassoSelectionHoverCursor(pos = this._lastLassoHoverScreenPos, forceCtrl = null) {
    const ctrlActive = (forceCtrl !== null && forceCtrl !== undefined)
      ? Boolean(forceCtrl)
      : Boolean(this.isCtrlPressed);

    const cl = this._activeCardLasso;
    if (
      cl &&
      cl.widgetEl &&
      this.isInkMode &&
      this.activeInkTool === 'lasso' &&
      cl.widgetEl.classList &&
      cl.widgetEl.classList.contains('card-ink-active') &&
      !cl.isSelecting &&
      !cl.isDragging &&
      !cl.isResizing &&
      !cl.isRotating
    ) {
      if (ctrlActive && Array.isArray(cl.selectedStrokes) && cl.selectedStrokes.length > 0) {
        if (cl.widgetEl.dataset.lassoCursor !== 'crosshair') {
          cl.widgetEl.dataset.lassoCursor = 'crosshair';
        }
      } else if (!ctrlActive && cl._lastHoverNorm && typeof cl._refreshHoverCursor === 'function') {
        cl._refreshHoverCursor(cl._lastHoverNorm, false);
      }
    }

    if (
      !this.canvas ||
      !this.isInkMode ||
      this.activeInkTool !== 'lasso' ||
      this.isLassoSelecting ||
      this.isDraggingLassoSelection ||
      this.isResizingLassoSelection ||
      this.isRotatingLassoSelection
    ) {
      return;
    }
    const hasSelection = (this.selectedInkStrokes && this.selectedInkStrokes.length > 0) ||
      (this.selectedTextLabels && this.selectedTextLabels.length > 0);
    if (!hasSelection) return;

    if (ctrlActive) {
      this.canvas.style.cursor = 'crosshair';
      if (this.canvas.classList) {
        this.canvas.classList.remove('is-hover-selection', 'is-hover-resize-nwse', 'is-hover-resize-nesw', 'is-hover-rotate', 'is-rotating');
      }
      return;
    }
    if (!pos) return;
    const hitRotate = (typeof this.getLassoRotateHandleAt === 'function') ? this.getLassoRotateHandleAt(pos) : null;
    const hitHandle = hitRotate ? null : this.getLassoResizeHandleAt(pos);
    if (hitRotate) {
      this.canvas.style.cursor = 'grab';
      this.canvas.classList.remove('is-hover-selection', 'is-hover-resize-nwse', 'is-hover-resize-nesw', 'is-rotating');
      this.canvas.classList.add('is-hover-rotate');
    } else if (hitHandle) {
      const isNwse = (hitHandle === 'br' || hitHandle === 'tl');
      this.canvas.style.cursor = isNwse ? 'nwse-resize' : 'nesw-resize';
      this.canvas.classList.remove('is-hover-selection', 'is-hover-rotate', 'is-rotating');
      this.canvas.classList.toggle('is-hover-resize-nwse', isNwse);
      this.canvas.classList.toggle('is-hover-resize-nesw', !isNwse);
    } else {
      const isOver = this.isPointInLassoSelection(pos);
      this.canvas.style.cursor = isOver ? 'move' : 'crosshair';
      this.canvas.classList.remove('is-hover-resize-nwse', 'is-hover-resize-nesw', 'is-hover-rotate', 'is-rotating');
      this.canvas.classList.toggle('is-hover-selection', isOver);
    }
  }

  // --- [올가미(Lasso) 다각형 내부에 그래프 곡선 일부분 포함 여부 판정] ---
  findLassoMatchedCurveIdx(lassoPoly) {
    if (this.isGraphCovered || !this.graphs || this.graphs.length === 0 || !Array.isArray(lassoPoly) || lassoPoly.length < 3) {
      return null;
    }
    const sw = Math.max(1, this.screenWidth || 1);
    const sh = Math.max(1, this.screenHeight || 1);
    let rawMinSX = Infinity, rawMaxSX = -Infinity, rawMinSY = Infinity, rawMaxSY = -Infinity;
    for (let i = 0; i < lassoPoly.length; i++) {
      const p = lassoPoly[i];
      if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y)) continue;
      if (p.x < rawMinSX) rawMinSX = p.x;
      if (p.x > rawMaxSX) rawMaxSX = p.x;
      if (p.y < rawMinSY) rawMinSY = p.y;
      if (p.y > rawMaxSY) rawMaxSY = p.y;
    }
    const minSX = Math.max(0, Math.floor(rawMinSX));
    const maxSX = Math.min(sw, Math.ceil(rawMaxSX));
    const minSY = Math.max(0, Math.floor(rawMinSY));
    const maxSY = Math.min(sh, Math.ceil(rawMaxSY));
    if (minSX > maxSX || minSY > maxSY) return null;

    const isPtInside = (sx, sy) => {
      if (!Number.isFinite(sx) || !Number.isFinite(sy)) return false;
      if (sx < minSX || sx > maxSX || sy < minSY || sy > maxSY) return false;
      return this.isPointInPolygon({ x: sx, y: sy }, lassoPoly);
    };

    const countSegmentHits = (p1, p2, stepPx = 3, includeStart = false) => {
      if (!p1 || !p2 || !Number.isFinite(p1.x) || !Number.isFinite(p1.y) || !Number.isFinite(p2.x) || !Number.isFinite(p2.y)) return 0;
      const segMinX = Math.min(p1.x, p2.x);
      const segMaxX = Math.max(p1.x, p2.x);
      const segMinY = Math.min(p1.y, p2.y);
      const segMaxY = Math.max(p1.y, p2.y);
      if (segMaxX < minSX || segMinX > maxSX || segMaxY < minSY || segMinY > maxSY) return 0;
      const segLen = Math.hypot(p2.x - p1.x, p2.y - p1.y);
      const steps = Math.max(1, Math.min(240, Math.ceil(segLen / stepPx)));
      let c = 0;
      for (let k = includeStart ? 0 : 1; k <= steps; k++) {
        const t = k / steps;
        if (isPtInside(p1.x + (p2.x - p1.x) * t, p1.y + (p2.y - p1.y) * t)) {
          c++;
        }
      }
      return c;
    };

    let bestIdx = null;
    let bestHits = 0;

    for (let gIdx = 0; gIdx < this.graphs.length; gIdx++) {
      const g = this.graphs[gIdx];
      if (!g) continue;
      let hits = 0;
      const checkPiece = Boolean(this.usePiecewise && this.graphs.length >= 1 && !g.isIndependent);

      // 1. 평면기하 원 (geom_circle)
      if (g.type === 'geom_circle' && g.handles && g.handles.length >= 2) {
        const w0 = this.engine.getHandleWorldPos(g, g.handles[0]);
        const w1 = this.engine.getHandleWorldPos(g, g.handles[1]);
        const s0 = this.mathToScreen(w0.x, w0.y);
        const s1 = this.mathToScreen(w1.x, w1.y);
        const rPx = Math.hypot(s1.x - s0.x, s1.y - s0.y);
        if (s0.x + rPx >= minSX && s0.x - rPx <= maxSX && s0.y + rPx >= minSY && s0.y - rPx <= maxSY) {
          const circleSteps = Math.max(36, Math.min(360, Math.ceil((2 * Math.PI * Math.max(1, rPx)) / 3)));
          for (let k = 0; k < circleSteps; k++) {
            const ang = (k / circleSteps) * Math.PI * 2;
            const px = s0.x + rPx * Math.cos(ang);
            const py = s0.y + rPx * Math.sin(ang);
            if (checkPiece && !this.isInsidePiece(gIdx, this.screenToMath(px, py).x)) continue;
            if (isPtInside(px, py)) hits++;
          }
        }
      } else if ((g.type === 'geom_triangle' || g.type === 'geom_quad') && g.handles && g.handles.length >= 3) {
        // 2. 평면기하 삼각형 / 사각형
        const pts = g.handles.map(h => {
          const wp = this.engine.getHandleWorldPos(g, h);
          return this.mathToScreen(wp.x, wp.y);
        });
        for (let i = 0; i < pts.length; i++) {
          const p1 = pts[i];
          const p2 = pts[(i + 1) % pts.length];
          const segLen = Math.hypot(p2.x - p1.x, p2.y - p1.y);
          const steps = Math.max(1, Math.min(240, Math.ceil(segLen / 3)));
          for (let k = 0; k < steps; k++) {
            const t = k / steps;
            const px = p1.x + (p2.x - p1.x) * t;
            const py = p1.y + (p2.y - p1.y) * t;
            if (checkPiece && !this.isInsidePiece(gIdx, this.screenToMath(px, py).x)) continue;
            if (isPtInside(px, py)) hits++;
          }
        }
      } else if (
        g.type === '1st_linear' &&
        g.handles &&
        g.handles.length >= 2 &&
        Math.abs(this.engine.baseXToWorldX(g, g.handles[1].x) - this.engine.baseXToWorldX(g, g.handles[0].x)) < 1e-4
      ) {
        // 3. 수직선 / y=x 전치 수평선 특수 케이스
        const wx0 = this.engine.baseXToWorldX(g, g.handles[0].x);
        if (g.isTransposedYX) {
          const sy = this.mathToScreen(0, wx0).y;
          if (sy >= minSY && sy <= maxSY) {
            for (let sx = minSX; sx <= maxSX; sx += 2) {
              if (checkPiece && !this.isInsidePiece(gIdx, this.screenToMath(sx, sy).x)) continue;
              if (isPtInside(sx, sy)) hits++;
            }
          }
        } else {
          const sx = this.mathToScreen(wx0, 0).x;
          if (sx >= minSX && sx <= maxSX && (!checkPiece || this.isInsidePiece(gIdx, wx0))) {
            for (let sy = minSY; sy <= maxSY; sy += 2) {
              if (isPtInside(sx, sy)) hits++;
            }
          }
        }
      } else if (g.isTransposedYX) {
        // 4. y=x 전치 함수 (세로 스캔)
        if (g.type === 'sqrt_basic' && g.handles && g.handles.length >= 1) {
          const wp0 = this.engine.getHandleWorldPos(g, g.handles[0]);
          if (!checkPiece || this.isInsidePiece(gIdx, wp0.x)) {
            const s0 = this.mathToScreen(wp0.x, wp0.y);
            if (isPtInside(s0.x, s0.y)) hits += 2;
          }
        }
        const asymY = (g.type === 'rational_basic' && g.handles && g.handles.length >= 1)
          ? this.engine.baseXToWorldX(g, g.handles[0].x)
          : null;
        let prevPt = null;
        for (let sy = minSY; ; sy += 2) {
          const curSY = sy > maxSY ? maxSY : sy;
          const my = this.screenToMath(0, curSY).y;
          const mx = this.engine.evaluatePipeline(g, my);
          if (!Number.isFinite(mx) || Math.abs(mx) > 5000 || (checkPiece && !this.isInsidePiece(gIdx, mx))) {
            prevPt = null;
          } else {
            const sx = this.mathToScreen(mx, my).x;
            if (!Number.isFinite(sx)) {
              prevPt = null;
            } else {
              if (isPtInside(sx, curSY)) hits++;
              if (prevPt) {
                const dxPx = Math.abs(sx - prevPt.x);
                const crossedRationalAsym = (asymY !== null) && ((prevPt.my - asymY) * (my - asymY) <= 1e-9);
                const isAsymptoteJump = crossedRationalAsym ||
                  (dxPx > Math.max(220, sw * 0.42) && ((prevPt.x < 0 && sx > sw) || (prevPt.x > sw && sx < 0))) ||
                  (g.type === 'tan_1period' && prevPt.mx * mx < 0 && dxPx > sw * 0.35);
                if (!isAsymptoteJump && dxPx > 3) {
                  hits += countSegmentHits({ x: prevPt.x, y: prevPt.y }, { x: sx, y: curSY }, 3, false);
                }
              }
              prevPt = { x: sx, y: curSY, mx, my };
            }
          }
          if (curSY >= maxSY) break;
        }
      } else {
        // 5. 일반·초월·절댓값·구간분할·주기 함수 (가로 스캔)
        if (g.type === 'sqrt_basic' && g.handles && g.handles.length >= 1) {
          const wp0 = this.engine.getHandleWorldPos(g, g.handles[0]);
          if (!checkPiece || this.isInsidePiece(gIdx, wp0.x)) {
            const s0 = this.mathToScreen(wp0.x, wp0.y);
            if (isPtInside(s0.x, s0.y)) hits += 2;
          }
        }
        const asymX = (g.type === 'rational_basic' && g.handles && g.handles.length >= 1)
          ? this.engine.baseXToWorldX(g, g.handles[0].x)
          : null;
        const isPeriodicPw = Boolean(checkPiece && this.isPiecewisePeriodic && this.piecewiseBoundaries && this.piecewiseBoundaries.length >= 2);
        const b0 = isPeriodicPw ? this.piecewiseBoundaries[0] : 0;
        const bLast = isPeriodicPw ? this.piecewiseBoundaries[this.piecewiseBoundaries.length - 1] : 0;
        const periodT = isPeriodicPw ? (bLast - b0) : 0;
        let prevPt = null;

        for (let sx = minSX; ; sx += 2) {
          const curSX = sx > maxSX ? maxSX : sx;
          const mx = this.screenToMath(curSX, 0).x;
          if (checkPiece && !this.isInsidePiece(gIdx, mx)) {
            prevPt = null;
          } else {
            let evalX = mx;
            let yOffset = 0;
            let periodK = 0;
            if (isPeriodicPw && periodT > 1e-4) {
              periodK = Math.floor((mx - b0) / periodT);
              let xBase = mx - periodK * periodT;
              if (xBase >= bLast - 1e-6) xBase = b0;
              if (xBase < b0) xBase = b0;
              evalX = xBase;
              yOffset = periodK * (this.periodicStepY || 0);
            }
            const my = this.engine.evaluatePipeline(g, evalX) + yOffset;
            if (!Number.isFinite(my) || Math.abs(my) > 5000) {
              prevPt = null;
            } else {
              const sy = this.mathToScreen(mx, my).y;
              if (!Number.isFinite(sy)) {
                prevPt = null;
              } else {
                if (isPtInside(curSX, sy)) hits++;
                if (prevPt) {
                  const dyPx = Math.abs(sy - prevPt.y);
                  const crossedRationalAsym = (asymX !== null) && ((prevPt.mx - asymX) * (mx - asymX) <= 1e-9);
                  const crossedPeriodStep = isPeriodicPw && prevPt.periodK !== periodK && Math.abs(this.periodicStepY || 0) > 1e-6;
                  const isAsymptoteJump = crossedRationalAsym ||
                    crossedPeriodStep ||
                    (dyPx > Math.max(220, sh * 0.42) && ((prevPt.y < 0 && sy > sh) || (prevPt.y > sh && sy < 0))) ||
                    (g.type === 'tan_1period' && prevPt.my * my < 0 && dyPx > sh * 0.35);
                  if (!isAsymptoteJump && dyPx > 3) {
                    hits += countSegmentHits({ x: prevPt.x, y: prevPt.y }, { x: curSX, y: sy }, 3, false);
                  }
                }
                prevPt = { x: curSX, y: sy, mx, my, periodK };
              }
            }
          }
          if (curSX >= maxSX) break;
        }
      }

      if (hits > 0) {
        const isBetter = (hits > bestHits) ||
          (hits === bestHits && (gIdx === this.activeGraphIdx || (bestIdx !== this.activeGraphIdx && gIdx > bestIdx)));
        if (isBetter) {
          bestHits = hits;
          bestIdx = gIdx;
        }
      }
    }

    return bestIdx;
  }

  hexToRgba(hex, alpha = 1.0) {
    if (!hex) return `rgba(255, 255, 255, ${alpha})`;
    let c = hex.replace('#', '');
    if (c.length === 3) c = c.split('').map(x => x + x).join('');
    const num = parseInt(c, 16);
    if (isNaN(num)) return `rgba(255, 255, 255, ${alpha})`;
    const r = (num >> 16) & 255;
    const g = (num >> 8) & 255;
    const b = num & 255;
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }

  distToSegment(p, v, w) {
    const l2 = (w.x - v.x) ** 2 + (w.y - v.y) ** 2;
    if (l2 === 0) return Math.hypot(p.x - v.x, p.y - v.y);
    let t = ((p.x - v.x) * (w.x - v.x) + (p.y - v.y) * (w.y - v.y)) / l2;
    t = Math.max(0, Math.min(1, t));
    return Math.hypot(p.x - (v.x + t * (w.x - v.x)), p.y - (v.y + t * (w.y - v.y)));
  }

  getCurveDist(g, pos, gIdx = null) {
    if (!g) return Infinity;
    const m = this.screenToMath(pos.x, pos.y);

    // [✂️ 구간 분할 합성 스마트 히트 판정]:
    // 만약 현재 곡선이 활성화되어 점선이 보이는 상태가 아니라면, 화면에 실선으로 채택된 구간에서만 클릭 감지!
    // (보이지 않는 잘려나간 구역을 클릭했을 때 비활성 곡선이 잘못 잡히지 않고, 빈 공간 클릭 판독으로 연결!)
    if (this.usePiecewise && this.graphs.length >= 1 && !g.isIndependent && gIdx !== null) {
      const isSelectedWithGhost = (gIdx === this.activeGraphIdx && (this.isCurveSelected || this.selectedHandleIdx !== null));
      if (!isSelectedWithGhost) {
        if (!this.isInsidePiece(gIdx, m.x)) {
          return Infinity;
        }
      }
    }

    // 0. 평면도형 (원, 삼각형, 사각형) 히트 판정
    if (g.type === 'geom_circle' && g.handles.length >= 2) {
      const w0 = this.engine.getHandleWorldPos(g, g.handles[0]);
      const w1 = this.engine.getHandleWorldPos(g, g.handles[1]);
      const s0 = this.mathToScreen(w0.x, w0.y);
      const s1 = this.mathToScreen(w1.x, w1.y);
      const rPx = Math.hypot(s1.x - s0.x, s1.y - s0.y);
      const d = Math.hypot(pos.x - s0.x, pos.y - s0.y);
      if (d <= rPx + 14) return Math.min(Math.abs(d - rPx), 6);
      return Math.abs(d - rPx);
    }

    if ((g.type === 'geom_triangle' || g.type === 'geom_quad') && g.handles.length >= 3) {
      const pts = g.handles.map(h => {
        const wp = this.engine.getHandleWorldPos(g, h);
        return this.mathToScreen(wp.x, wp.y);
      });
      let minDist = Infinity;
      for (let i = 0; i < pts.length; i++) {
        const p1 = pts[i];
        const p2 = pts[(i + 1) % pts.length];
        const dist = this.distToSegment(pos, p1, p2);
        if (dist < minDist) minDist = dist;
      }
      return minDist;
    }

    // 1. 일차함수 완전 수직선(또는 전치 수평선) 특수 판정
    if (g.type === '1st_linear' && g.handles.length >= 2) {
      const wx0 = this.engine.baseXToWorldX(g, g.handles[0].x);
      const wx1 = this.engine.baseXToWorldX(g, g.handles[1].x);
      if (Math.abs(wx1 - wx0) < 1e-4) {
        if (g.isTransposedYX) {
          const sy = this.mathToScreen(0, wx0).y;
          return Math.abs(pos.y - sy);
        }
        const sx = this.mathToScreen(wx0, 0).x;
        return Math.abs(pos.x - sx);
      }
    }

    // 🌟 [Screen Polyline Distance 최적화: 가파른 삼차·사차함수 및 y=x 전치 곡선도 100% 칼스냅 판정] 🌟
    const curCamSig = `${this.panX}|${this.panY}|${this.zoomLevel}|${this.xSpan}|${this.ySpan}`;
    if (
      g._screenPts &&
      g._screenPts.length >= 2 &&
      (!g._screenPtsW || (g._screenPtsW === this.screenWidth && g._screenPtsH === this.screenHeight)) &&
      (!g._screenPtsCam || g._screenPtsCam === curCamSig)
    ) {
      let minDist = Infinity;
      const pts = g._screenPts;
      for (let i = 0; i < pts.length - 1; i++) {
        const p1 = pts[i];
        const p2 = pts[i + 1];
        if (!p1 || !p2) continue; // 점근선 분리 끊김 구간 건너뛰기

        // 1차 바운딩 박스 고속 필터링 (가로/세로 50px 범위 밖이면 생략)
        const minX = (p1.x < p2.x ? p1.x : p2.x) - 50;
        const maxX = (p1.x > p2.x ? p1.x : p2.x) + 50;
        const minY = (p1.y < p2.y ? p1.y : p2.y) - 50;
        const maxY = (p1.y > p2.y ? p1.y : p2.y) + 50;
        if (pos.x < minX || pos.x > maxX || pos.y < minY || pos.y > maxY) continue;

        const d = this.distToSegment(pos, p1, p2);
        if (d < minDist) minDist = d;
      }
      if (isFinite(minDist)) {
        return minDist;
      }
    }

    if (g.isTransposedYX) {
      const effSpanY = this.ySpan / Math.max(0.01, this.zoomLevel);
      const pxToMathY = (effSpanY * 2) / Math.max(1, this.screenHeight);
      let minDistPx = Infinity;
      let prevSampleScreen = null;
      [-12, -9, -6, -3, 0, 3, 6, 9, 12].forEach(offsetPx => {
        const sampleY = m.y + offsetPx * pxToMathY;
        const evalX = this.engine.evaluatePipeline(g, sampleY);
        if (!isNaN(evalX) && isFinite(evalX) && Math.abs(evalX) < 150) {
          const s = this.mathToScreen(evalX, sampleY);
          const dist = prevSampleScreen
            ? this.distToSegment(pos, prevSampleScreen, s)
            : Math.hypot(pos.x - s.x, pos.y - s.y);
          if (dist < minDistPx) minDistPx = dist;
          prevSampleScreen = s;
        } else {
          prevSampleScreen = null;
        }
      });
      return minDistPx;
    }

    const effSpanX = this.xSpan / Math.max(0.01, this.zoomLevel);
    const pxToMathX = (effSpanX * 2) / Math.max(1, this.screenWidth);
    let minDistPx = Infinity;
    let prevSampleScreen = null;

    [-12, -9, -6, -3, 0, 3, 6, 9, 12].forEach(offsetPx => {
      const sampleX = m.x + offsetPx * pxToMathX;
      let evalX = sampleX;
      let yOffset = 0;
      if (this.usePiecewise && this.isPiecewisePeriodic && this.piecewiseBoundaries.length >= 2 && !g.isIndependent) {
        const b0 = this.piecewiseBoundaries[0];
        const bLast = this.piecewiseBoundaries[this.piecewiseBoundaries.length - 1];
        const T = bLast - b0;
        if (T > 1e-4) {
          const k = Math.floor((sampleX - b0) / T);
          let xBase = sampleX - k * T;
          if (xBase >= bLast - 1e-6) xBase = b0;
          if (xBase < b0) xBase = b0;
          evalX = xBase;
          yOffset = k * (this.periodicStepY || 0);
        }
      }
      const evalY = this.engine.evaluatePipeline(g, evalX) + yOffset;

      if (!isNaN(evalY) && isFinite(evalY) && Math.abs(evalY) < 150) {
        const s = this.mathToScreen(sampleX, evalY);
        const dist = prevSampleScreen
          ? this.distToSegment(pos, prevSampleScreen, s)
          : Math.hypot(pos.x - s.x, pos.y - s.y);
        if (dist < minDistPx) minDistPx = dist;
        prevSampleScreen = s;
      } else {
        prevSampleScreen = null;
      }
    });

    return minDistPx;
  }

  // --- [이벤트 바인딩] ---
  bindEvents() {
    // 🌟 [대표님 긴급 해결: 모달·리모컨·버튼·오버레이 위 조작 시 뒷창 캔버스 필기 간섭 100% 원천 차단 판별기] 🌟
    const isClickableUI = (target) => {
      if (!target || target === this.canvas) return false;
      return Boolean(
        target.tagName === 'BUTTON' ||
        target.tagName === 'INPUT' ||
        target.tagName === 'TEXTAREA' ||
        target.tagName === 'SELECT' ||
        target.tagName === 'LABEL' ||
        target.tagName === 'A' ||
        (target.closest && target.closest('button, .rail-btn, .quick-fab-btn, .rail-dock, .sidebar-rail, .canvas-quick-toolbar, .curve-context-bar, .pw-region-popover, .drawer-panel, .rail-drawer, .modal, .smart-modal-backdrop, .smart-modal-card, .pdf-modal-backdrop, .pdf-modal-container, .n-axis-studio-backdrop, .n-axis-studio-card, .smart-note-viewer-overlay, .viewer-graph-touch-bar, .pdf-board-nav-bar, .lesson-playlist-nav-bar, .top-slide-bar-mini-tab, .quick-pill-remote, .ink-dock, .problem-card-widget, .graph-card-widget, .graph-snap-floating-bar, .ink-floating-toolbar, .lasso-action-floating-bar, .audio-rec-side-menu, .stealth-rec-dot-wrap, #quickDonutPaletteOverlay'))
      );
    };

    this._uiPointerIds = new Set();
    let _mCloud = null, _mShare = null, _mSmart = null, _mGuide = null, _mShortcut = null, _mToolbarIcons = null, _mProPricing = null, _viewerEl = null;
    const isAnyModalOrOverlayBlockingCanvas = () => {
      if (this.isDraggingPillRemote) return true;
      if (this.isStudentAudioVideoOnlyMode || this._isAudioReplayActive || this._isStudentLiveViewerActive) return true;
      if (this.isPdfModalOpen || this.isNAxisStudioOpen || this.isMathToolkitOpen || this._activeToolkitModalId) return true;
      if (!_mCloud) _mCloud = document.getElementById('modalCloudHub');
      if (_mCloud && _mCloud.classList.contains('show')) return true;
      if (!_mProPricing) _mProPricing = document.getElementById('modalProPricing');
      if (_mProPricing && _mProPricing.classList.contains('show')) return true;
      if (!_mShare) _mShare = document.getElementById('modalShare');
      if (_mShare && _mShare.classList.contains('show')) return true;
      if (!_mSmart) _mSmart = document.getElementById('modalSmartInput');
      if (_mSmart && _mSmart.classList.contains('show')) return true;
      if (!_mGuide) _mGuide = document.getElementById('modalGuideNotice');
      if (_mGuide && _mGuide.classList.contains('show')) return true;
      if (!_mShortcut) _mShortcut = document.getElementById('modalShortcutSettings');
      if (_mShortcut && _mShortcut.classList.contains('show')) return true;
      if (!_mToolbarIcons) _mToolbarIcons = document.getElementById('modalToolbarIcons');
      if (_mToolbarIcons && _mToolbarIcons.classList.contains('show')) return true;
      if (document.getElementById('modalCloudDupResolve')) return true;
      if (!_viewerEl) _viewerEl = document.getElementById('smartNoteViewerOverlay');
      if (_viewerEl && _viewerEl.style.display !== 'none' && !document.body.classList.contains('viewer-graph-touch-mode')) return true;
      return false;
    };

    // 1) 캔버스 및 UI 버튼 영역 우클릭 컨텍스트 메뉴 차단 (펜으로 살짝 길게 누를 때 우클릭 메뉴가 떠서 버튼 클릭이 씹히는 현상 원천 차단)
    const preventContextMenu = (e) => {
      if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
      e.preventDefault();
    };
    this.canvas.addEventListener('contextmenu', preventContextMenu);
    window.addEventListener('contextmenu', preventContextMenu);

    // 2) 캔버스 및 UI 위 Windows Pen & Touch 홀드 원형 애니메이션 차단
    const preventHoldVisual = (e) => {
      if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
      e.preventDefault();
    };
    ['MSHoldVisual', 'MSGestureHold'].forEach(evtName => {
      this.canvas.addEventListener(evtName, preventHoldVisual, { passive: false });
      window.addEventListener(evtName, preventHoldVisual, { passive: false });
    });

    const scheduleViewportCanvasSync = () => {
      if (this._resizeRafPending) return;
      this._resizeRafPending = true;
      requestAnimationFrame(() => {
        this._resizeRafPending = false;
        if (typeof this._syncReplayFixedStageLayout === 'function' && this._isFixedReplayStageActive()) {
          this._syncReplayFixedStageLayout();
          this.updateCanvasRect();
          this.render();
          return;
        }
        if (typeof this._syncIosTopStatusGuard === 'function') {
          this._syncIosTopStatusGuard();
        }
        if (this.canvas && this.canvas.parentElement && typeof this.canvas.parentElement.getBoundingClientRect === 'function') {
          const cRect = this.canvas.parentElement.getBoundingClientRect();
          const cw = Math.round(cRect.width || 0);
          const ch = Math.round(cRect.height || 0);
          const dpr = this.getCanvasDpr();
          if (
            cw >= 120 &&
            ch >= 120 &&
            cw === this.screenWidth &&
            ch === this.screenHeight &&
            this.canvas.width === Math.round(cw * dpr) &&
            this.canvas.height === Math.round(ch * dpr)
          ) {
            this.updateCanvasRect();
            return;
          }
        }
        this.updateCanvasRect();
        this.resizeCanvas();
        if (this._lastAppliedAudioStateObj && (this.isAudioPlaying || this.isStudentAudioVideoOnlyMode || this._isAudioReplayActive)) {
          const lastKf = this._lastAppliedAudioStateObj;
          this._lastAppliedAudioStateObj = null;
          this._applyAudioWorkspaceKeyframe(lastKf);
        }
        this.render();
      });
    };

    window.addEventListener('resize', scheduleViewportCanvasSync);
    if (typeof window !== 'undefined' && window.visualViewport && typeof window.visualViewport.addEventListener === 'function') {
      window.visualViewport.addEventListener('resize', scheduleViewportCanvasSync);
    }
    if (typeof ResizeObserver === 'function' && this.canvas && this.canvas.parentElement) {
      if (this._canvasContainerResizeObserver) {
        try { this._canvasContainerResizeObserver.disconnect(); } catch (_) { }
      }
      this._canvasContainerResizeObserver = new ResizeObserver(() => {
        scheduleViewportCanvasSync();
      });
      this._canvasContainerResizeObserver.observe(this.canvas.parentElement);
    }
    window.addEventListener('scroll', () => {
      this.updateCanvasRect();
    }, { passive: true });

    const getPos = (e) => {
      let rect = this.canvasRect;
      if (!rect || !rect.width || !rect.height) {
        rect = this.updateCanvasRect() || (this.canvas ? this.canvas.getBoundingClientRect() : { left: 0, top: 0 });
      }
      const clientX = e.touches ? (e.touches[0] ? e.touches[0].clientX : (e.changedTouches ? e.changedTouches[0].clientX : 0)) : e.clientX;
      const clientY = e.touches ? (e.touches[0] ? e.touches[0].clientY : (e.changedTouches ? e.changedTouches[0].clientY : 0)) : e.clientY;
      return {
        x: clientX - rect.left,
        y: clientY - rect.top
      };
    };

    const isBlockedMouseCanvasButton = (e) => {
      if (!e || e.pointerType === 'pen' || e.pointerType === 'touch' || (e.touches && e.touches.length > 0)) {
        return false;
      }
      if (typeof this.isStylusEraserEvent === 'function' && this.isStylusEraserEvent(e)) {
        return false;
      }
      if (typeof e.button !== 'number' || e.button === 0 || e.button === 1) {
        return false;
      }
      if (e.button === 2) {
        return Boolean(
          (this.isInkMode && this.activeInkTool !== 'select') ||
          this.isDropLineMode ||
          this.isTextToolMode ||
          this.isGraphSnapMode ||
          this.isPdfToGraphCropMode
        );
      }
      return true;
    };

    const handleDown = (e) => {
      if (this.isStudentAudioVideoOnlyMode || this._isAudioReplayActive || this._isStudentLiveViewerActive) return;
      if (isBlockedMouseCanvasButton(e)) return;
      if (this.isScreenAnnotateMode && (!this.isInkMode || this.activeInkTool === 'select')) {
        if (typeof this.deselectAllPipGraphCards === 'function') {
          this.deselectAllPipGraphCards();
        }
        return;
      }
      this._lastPointerEvent = e;
      this._erasedInCurrentStroke = false;
      this._currentEraseUndoEntry = null;
      const canSpacePanWithPointer = Boolean(
        this.isSpacePressed &&
        (!e || e.pointerType === 'pen' || e.pointerType === 'touch' || (e.touches && e.touches.length > 0) || e.button === 0)
      );
      const isForceSpaceOrWheelPan = Boolean(canSpacePanWithPointer || (e && e.button === 1));
      const isMouseNonPrimary = Boolean(
        e &&
        e.pointerType !== 'pen' &&
        e.pointerType !== 'touch' &&
        !(e.touches && e.touches.length > 0) &&
        !(typeof this.isStylusEraserEvent === 'function' && this.isStylusEraserEvent(e)) &&
        typeof e.button === 'number' &&
        e.button !== 0
      );
      const isRawTouchEvent = Boolean(e && (e.pointerType === 'touch' || (e.touches && e.touches.length > 0 && !e.pointerType)));
      const isWideCapacitiveFinger = Boolean(e && e.pointerType === 'touch' && ((e.width || 0) >= 32 || (e.height || 0) >= 32));
      const isFingerOrPalmTouch = isRawTouchEvent && (this.isStylusPalmRejectionActive() || isWideCapacitiveFinger);
      // 🌟 [iCanScreen 급 0ms 초저지연]: 펜/형광펜/지우개/레이저/스티커/올가미 필기 및 스페이스+드래그 팬 이동 시에는 매 터치마다 전체 상태를 JSON.stringify 하는 무거운 스냅샷 생성을 100% 생략!
      const isInkFastPath = isForceSpaceOrWheelPan || (this.isInkMode && (this.activeInkTool === 'select' || this.activeInkTool === 'pen' || this.activeInkTool === 'highlighter' || this.activeInkTool === 'eraser' || this.activeInkTool === 'laser' || this.activeInkTool === 'sticker' || this.activeInkTool === 'lasso')) || this.isStylusEraserEvent(e);
      if (this.isGraphCovered && !isFingerOrPalmTouch && typeof this.deselectAllPipGraphCards === 'function') {
        const hasActivePipMode = (typeof this._hasAnyActivePipCardSelectionOrMode === 'function')
          ? this._hasAnyActivePipCardSelectionOrMode()
          : false;
        if (!isInkFastPath || hasActivePipMode || this._activeCardLasso || this._isInteractingWithPipCard) {
          this.deselectAllPipGraphCards();
        }
      }
      this._preDragState = null;
      const ensurePreDragState = () => {
        if (!this._preDragState) {
          this._preDragState = this.getHistorySnapshot();
        }
      };
      if (!this.canvasRect) {
        this.updateCanvasRect();
      }
      const pos = getPos(e);
      if (isForceSpaceOrWheelPan) {
        if (this.isScreenAnnotateMode) return;
        if (this.isGraphCovered && !this.pdfPageBoardData) {
          this.isBoardPanning = true;
          this.boardPanStart = { x: pos.x - (this.boardPanX || 0), y: pos.y - (this.boardPanY || 0) };
        } else {
          this.isPanning = true;
          this.panStart = { x: pos.x - this.panX, y: pos.y - this.panY };
        }
        document.body.classList.add('space-pan-dragging');
        this.canvas.style.cursor = 'move';
        if (this.virtualStylusEl && !this.isAudioPlaying && !this._isAudioReplayActive) {
          this.virtualStylusEl.style.display = 'none';
        }
        return;
      }
      const isTouch = Boolean((e.touches && e.touches.length > 0) || e.pointerType === 'touch' || e.pointerType === 'pen');
      // 🛡️ [아이패드 손날(touch) vs 펜슬/마우스(pen/mouse) 완벽 분리]:
      // 수선(📍), 텍스트(🔤), 영역캡처(📸) 등 정밀 도구 모드에서는 손날(e.pointerType === 'touch')이 닿아도
      // 절대 모드가 풀리거나 오작동하지 않고 오직 펜슬(pen)과 마우스(mouse)로만 작동합니다!

      // 🌟 [필기 모드 가상 스타일러스 펜]: 터치/클릭 즉시 펜 위치 동기화
      if (this.isInkMode && !isFingerOrPalmTouch) {
        this.updateStylusPenPosition(pos.x, pos.y, e);
      }

      // 🌟 0순위: [📍 교재 보조 수선 도구 모드 (손날 100% 차단 + 터치&슬라이드 조준 후 pointerup 발사)] 🌟
      if (this.activeEditingLabel && !isFingerOrPalmTouch) {
        const inputRect = this.dropLineInputEl ? this.dropLineInputEl.getBoundingClientRect() : null;
        const eX = e.touches ? e.touches[0].clientX : e.clientX;
        const eY = e.touches ? e.touches[0].clientY : e.clientY;
        if (!inputRect || eX < inputRect.left || eX > inputRect.right || eY < inputRect.top || eY > inputRect.bottom) {
          this.commitEditingDropLineLabel();
        }
      }
      if (this.isDropLineMode && !isFingerOrPalmTouch) {
        // 1. 가위 ✂️ 클릭 -> 해당 수선 1초 컷 삭제
        const hitScissors = this.hitTestScissors(pos, isTouch);
        if (hitScissors) {
          this._isAimingDropLine = false;
          this.removeDropLine(hitScissors.id, hitScissors.which);
          return;
        }

        // 2. 축 좌표 라벨 클릭 -> 인라인 수식 편집
        const hitLabel = this.hitTestDropLineLabel(pos);
        if (hitLabel) {
          this._isAimingDropLine = false;
          this.startEditingDropLineLabel(hitLabel.id, hitLabel.which, hitLabel.screenPos, hitLabel.currentText);
          return;
        }

        // 3. 🌟 [아이패드 무호버 환경 & PC 겸용 '조준(Aim) ➔ 뗄 때(pointerup) 생성' 구조]:
        // 펜이 닿는 순간 바로 찍거나 모드를 해제하지 않고, 펜을 대고 곡선을 쓱 따라가며
        // 극대·극소·변곡점·y절편·교점 라벨을 눈으로 보고 원하는 지점에서 펜을 뗄 때(pointerup) 수선을 생성합니다!
        this._isAimingDropLine = true;
        this._dropLineAimStartPos = { x: pos.x, y: pos.y };
        this.dropLineHoverCandidate = this.findNearestDropLineTarget(pos, isTouch ? 36 : 24);
        this.render();
        return;
      }

      // 🌟 0.5순위: [🔤 캔버스 자유 수식 텍스트 라벨 모드 (손날 100% 차단)] 🌟
      if (this.activeEditingTextId && !isFingerOrPalmTouch) {
        const inputRect = this.canvasTextInputEl ? this.canvasTextInputEl.getBoundingClientRect() : null;
        const eX = e.touches ? e.touches[0].clientX : e.clientX;
        const eY = e.touches ? e.touches[0].clientY : e.clientY;
        if (!inputRect || eX < inputRect.left || eX > inputRect.right || eY < inputRect.top || eY > inputRect.bottom) {
          this.commitEditingTextLabel();
        }
      }

      // 🌟 [✂️ PDF 전체화면 판서 모드 ➔ 문제 영역 스샷 후 그래프 모드 진입 드래그 시작] 🌟
      if (this.isPdfToGraphCropMode && !isFingerOrPalmTouch) {
        if (e.preventDefault) e.preventDefault();
        this.isPdfToGraphCropDragging = true;
        const startMath = this.screenToMath(pos.x, pos.y);
        this.pdfToGraphCropStart = { x: pos.x, y: pos.y, clientX: e.clientX, clientY: e.clientY, mathX: startMath.x, mathY: startMath.y };
        const vw = Math.max(1, this.screenWidth || window.innerWidth || 1);
        const vh = Math.max(1, this.screenHeight || window.innerHeight || 1);
        const nx1 = +(pos.x / vw).toFixed(4);
        const ny1 = +(pos.y / vh).toFixed(4);
        const x1 = Math.round(pos.x * 10) / 10;
        const y1 = Math.round(pos.y * 10) / 10;
        this._activeSnapDragRect = {
          x1, y1, x2: x1, y2: y1,
          nx1, ny1, nx2: nx1, ny2: ny1,
          mx1: +startMath.x.toFixed(4), my1: +startMath.y.toFixed(4),
          mx2: +startMath.x.toFixed(4), my2: +startMath.y.toFixed(4),
          isPdfCrop: true
        };
        const dragBox = document.getElementById('graphSnapDragBox');
        if (dragBox) {
          dragBox.style.display = 'block';
          dragBox.style.left = `${pos.x}px`;
          dragBox.style.top = `${pos.y}px`;
          dragBox.style.width = '0px';
          dragBox.style.height = '0px';
        }
        if ((this.isAudioRecording || this.isLiveBroadcasting)) {
          this._recordAudioWorkspaceStateIfNeeded(true);
        }
        return;
      }
      // 🌟 [📸 실시간 그래프 영역 스샷 드래그 시작] 🌟
      if (this.isGraphSnapMode && !isFingerOrPalmTouch) {
        if (e.preventDefault) e.preventDefault();
        this.isGraphSnapDragging = true;
        const startMath = this.screenToMath(pos.x, pos.y);
        this.graphSnapStart = { x: pos.x, y: pos.y, clientX: e.clientX, clientY: e.clientY, mathX: startMath.x, mathY: startMath.y };
        const vw = Math.max(1, this.screenWidth || window.innerWidth || 1);
        const vh = Math.max(1, this.screenHeight || window.innerHeight || 1);
        const nx1 = +(pos.x / vw).toFixed(4);
        const ny1 = +(pos.y / vh).toFixed(4);
        const x1 = Math.round(pos.x * 10) / 10;
        const y1 = Math.round(pos.y * 10) / 10;
        this._activeSnapDragRect = {
          x1, y1, x2: x1, y2: y1,
          nx1, ny1, nx2: nx1, ny2: ny1,
          mx1: +startMath.x.toFixed(4), my1: +startMath.y.toFixed(4),
          mx2: +startMath.x.toFixed(4), my2: +startMath.y.toFixed(4),
          isPdfCrop: false
        };
        const dragBox = document.getElementById('graphSnapDragBox');
        if (dragBox) {
          dragBox.style.display = 'block';
          dragBox.style.left = `${pos.x}px`;
          dragBox.style.top = `${pos.y}px`;
          dragBox.style.width = '0px';
          dragBox.style.height = '0px';
        }
        if ((this.isAudioRecording || this.isLiveBroadcasting)) {
          this._recordAudioWorkspaceStateIfNeeded(true);
        }
        return;
      }

      // 🌟 [🔤 캔버스 자유 수식 텍스트 라벨: 클릭, 더블클릭 수정, ✕ 삭제, 드래그 이동 최우선 처리] 🌟
      if (!this.isGraphCovered && !isMouseNonPrimary && (!this.isInkMode || this.activeInkTool === 'select' || this.isTextToolMode) && !isFingerOrPalmTouch) {
        const hitText = this.hitTestTextLabel(pos);
        if (hitText) {
          if (e.preventDefault) e.preventDefault();
          if (e.stopPropagation) e.stopPropagation();
          if (hitText.isClose) {
            this.removeTextLabel(hitText.id);
            return;
          }
          const now = Date.now();
          const dblTapWindow = isTouch ? 420 : 340;
          if (now - this.lastTextClickTime < dblTapWindow && this.selectedTextLabelId === hitText.id) {
            this.startEditingTextLabel(hitText.id, hitText.screenPos);
            return;
          }
          this.lastTextClickTime = now;
          this.selectedTextLabelId = hitText.id;
          const selItem = this.textLabels.find(t => t.id === hitText.id);
          if (selItem && selItem.fontSize) {
            const slText = document.getElementById('sliderTextLabelSize');
            const lblText = document.getElementById('lblTextLabelSize');
            if (slText) slText.value = selItem.fontSize;
            if (lblText) lblText.textContent = `${selItem.fontSize}`;
          }

          // 드래그 이동 시작 (미세 떨림 더블탭 취소 방지를 위해 이동 임계값 적용)
          this._preDragState = this.getHistorySnapshot();
          this.isDraggingTextLabel = true;
          this.draggedTextLabelId = hitText.id;
          this._textDragStartScreen = { x: pos.x, y: pos.y, threshold: isTouch ? 6 : 3 };
          this._textDragMoved = false;
          const m = this.screenToMath(pos.x, pos.y);
          const item = this.textLabels.find(t => t.id === hitText.id);
          if (item) {
            this.draggedTextOffset = { dx: item.mathX - m.x, dy: item.mathY - m.y };
          }
          this.canvas.style.cursor = 'move';
          this.render();
          return;
        }
      }

      if (this.isTextToolMode && !isFingerOrPalmTouch) {
        if (e.preventDefault) e.preventDefault();
        if (e.stopPropagation) e.stopPropagation();
        const m = this.screenToMath(pos.x, pos.y);
        this.toggleTextToolMode(false);
        this.addTextLabel(m.x, m.y);
        return;
      }

      // 🌟 [컴팩트 스테이지 우하단 컨트롤 [ ✥ | − | + | ◢ ] 인터랙션] 🌟
      // [대표님 액정 타블렛 특화 기획]: 미니 창의 [−], [+]는 창 크기가 아니라 내부 화면(그래프)을 확대/축소하는 줌 버튼!
      if (!this.isCleanView && this.hasActiveProblemCard() && this.graphs.length > 0 && e.button !== 1 && e.button !== 2) {
        const stageHandle = this.getCompactStageHandleAt(pos);
        if (stageHandle === 'zoomOut') {
          this.setZoomLevel(this.zoomLevel - 0.12);
          this.requestRender();
          return;
        } else if (stageHandle === 'zoomIn') {
          this.setZoomLevel(this.zoomLevel + 0.12);
          this.requestRender();
          return;
        } else if (stageHandle === 'resize') {
          ensurePreDragState();
          const stage = this.getCompactGraphStage();
          this.isResizingStage = true;
          this.stageDragStart = {
            startX: pos.x,
            startY: pos.y,
            initW: stage.w,
            initH: stage.h,
            initX: stage.x,
            initY: stage.y
          };
          stage.isCustomized = true;
          this.render();
          return;
        } else if (stageHandle === 'move') {
          ensurePreDragState();
          const stage = this.getCompactGraphStage();
          this.isMovingStage = true;
          this.stageDragStart = {
            startX: pos.x,
            startY: pos.y,
            initX: stage.x,
            initY: stage.y,
            initPanX: this.panX,
            initPanY: this.panY
          };
          stage.isCustomized = true;
          this.render();
          return;
        }
      }

      // 🌟 [화면 이동(Pan) 명시적 제스처 우선 트리거 감지] 🌟
      // 키보드 Shift/Space 키 누름, 우클릭, 휠클릭 시 즉시 화면 이동!
      // 단, 펜(pen)/형광펜(highlighter)/지우개(eraser) 등 필기 모드에서는
      // 꾹 누름(스타일러스 롱프레스 시 발생하는 우클릭 판정)이 필기를 가로채지 않도록 엄격 차단!
      const isStylusEraser = this.isStylusEraserEvent(e);
      const isWritingTool = (this.isInkMode && this.activeInkTool !== 'select');
      const isPrecisionTool = Boolean(this.isDropLineMode || this.isTextToolMode || this.isGraphSnapMode || this.isPdfToGraphCropMode);
      const isPenLongPress = (e.pointerType === 'pen' && e.button === 2);

      // ✋ [아이패드/태블릿 손가락 1개/손날 터치 원천 차단 (두 손가락 핀치/이동만 작동)]
      if ((isWritingTool || isPrecisionTool) && isFingerOrPalmTouch) {
        if (
          !isMouseNonPrimary &&
          this.activeInkTool !== 'eraser' &&
          !isStylusEraser &&
          !this._pinchState &&
          !this._pinchWasActiveInGesture &&
          (!this.activePointers || this.activePointers.size <= 1) &&
          !(this._lastPenActiveTime && (Date.now() - this._lastPenActiveTime < 450))
        ) {
          const hitTouchSticker = this.findBoardStickerAtScreenPos(pos);
          if (hitTouchSticker && hitTouchSticker.sticker) {
            this._tappingBoardSticker = {
              sticker: hitTouchSticker.sticker,
              startX: pos.x,
              startY: pos.y,
              moved: false,
              pointerId: (e && e.pointerId !== undefined) ? e.pointerId : null,
              pinchSeq: this._pinchGestureSeq || 0
            };
          }
        }
        return;
      }

      // 🌟 [스페이스바+드래그 또는 마우스 휠 클릭 시 펜 모드에서도 즉시 화면/칠판 밀기 발동!]
      const isForceBoardPan = Boolean(canSpacePanWithPointer || e.button === 1);

      const isExplicitPan = !isPenLongPress && !isStylusEraser && (
        isForceBoardPan ||
        (!isWritingTool && Boolean(this.isShiftPressed || (e && e.shiftKey) || e.button === 2))
      );

      // 🌟 [액정 타블렛 펜 지우개 버튼 / 펜 꼬리 팁 즉각 발동] 🌟
      if (isStylusEraser) {
        if (this._pendingArcEditStroke && typeof this.commitPendingArcEditStroke === 'function') {
          this.commitPendingArcEditStroke(true);
        }
        this._restoreLiveTipPatch();
        this._isTemporaryStylusEraser = true;
        if (typeof this._cancelPdfBoardHiResTilePending === 'function') {
          this._cancelPdfBoardHiResTilePending();
        }
        this.isDrawingInk = true;
        this.isStylusDrawing = true;
        this._lastEraserScreenPos = { x: pos.x, y: pos.y };
        if (this.virtualStylusEl) this.virtualStylusEl.classList.add('drawing');
        this.updateStylusPenPosition(pos.x, pos.y, e);
        this.eraseInkAtPoint(pos.x, pos.y, null, true);
        return;
      }

      if (isExplicitPan) {
        if (this.isScreenAnnotateMode) return;
        if (this.isGraphCovered && !this.pdfPageBoardData) {
          this.isBoardPanning = true;
          this.boardPanStart = { x: pos.x - (this.boardPanX || 0), y: pos.y - (this.boardPanY || 0) };
        } else {
          this.isPanning = true;
          this.panStart = { x: pos.x - this.panX, y: pos.y - this.panY };
        }
        this.canvas.style.cursor = 'move';
        return;
      }

      // 🌟 0.8순위: [✂️ 캔버스 N-구간 다중 분할선 및 영역 인터랙션 최우선 처리] 🌟
      // 핸들러나 곡선 몸통에 가로채이지 않고 넉넉한 22px 마진으로 선/알약 어디든 시원하게 드래그!
      // 🌟 [대표님 사활 피드백]: 펜(pen)/형광펜(highlighter)/지우개(eraser) 등 필기 모드에서는
      // 경계선 위 필기감 극대화와 ✕ 삭제/경계선 이동 오터치를 100% 원천 차단(Freezing)!
      // 오직 선택(select) 도구이거나 필기 모드가 꺼져 있을 때만 경계선/✕ 조작 허용!
      const canManipulatePw = !this.isGraphCovered && (!this.isInkMode || this.activeInkTool === 'select');
      if (!canManipulatePw && this._openPwRegionIdx !== null && typeof this._closePwRegionPopover === 'function') {
        this._closePwRegionPopover();
      }
      if (canManipulatePw && this.usePiecewise && this.piecewiseBoundaries && this.piecewiseBoundaries.length > 0) {
        // 1) 영역 함수 변경 칩 클릭인지 먼저 확인 (잠금 상태에서도 함수 전환 허용)
        const badgePad = isTouch ? 6 : 2;
        const hitRegionChip = this.pwRegionBadges
          ? this.pwRegionBadges.find(r =>
            pos.x >= r.chipX - badgePad && pos.x <= r.chipX + r.chipW + badgePad &&
            pos.y >= r.chipY - badgePad && pos.y <= r.chipY + r.chipH + badgePad
          )
          : null;
        if (hitRegionChip) {
          this.openRegionFuncMenu(hitRegionChip.regionIdx, hitRegionChip.chipX, hitRegionChip.chipY + hitRegionChip.chipH + 4);
          return;
        }

        // 1.5) 팝오버 외부 클릭 시 닫기
        const popover = document.getElementById('pwRegionPopover');
        if (popover && popover.style.display !== 'none') {
          const popRect = popover.getBoundingClientRect();
          const canvasRect = this.canvasRect || this.updateCanvasRect() || this.canvas.getBoundingClientRect();
          const px = pos.x + canvasRect.left;
          const py = pos.y + canvasRect.top;
          if (px < popRect.left || px > popRect.right || py < popRect.top || py > popRect.bottom) {
            if (typeof this._closePwRegionPopover === 'function') {
              this._closePwRegionPopover();
            } else {
              popover.style.display = 'none';
              this._openPwRegionIdx = null;
            }
          }
        }

        // 2) 2x2 정사각형 패드 좌상단: 잠금(🔒/🔓) 버튼 클릭 확인
        if (this.pwBoundaryBadges) {
          const hitLock = this.pwBoundaryBadges.find(b =>
            b.lockRect &&
            pos.x >= b.lockRect.x - badgePad && pos.x < b.sx &&
            pos.y >= b.lockRect.y - badgePad && pos.y <= b.lockRect.y + b.lockRect.h
          );
          if (hitLock) {
            this.togglePiecewiseLock();
            return;
          }
        }

        // 2.2) 2x2 정사각형 패드 우상단: 세로선 삭제 버튼(✕) 클릭 확인 (대표님 지시: 잠금 상태에서도 ✕ 삭제는 항상 작동!)
        if (this.pwBoundaryBadges) {
          const hitDel = this.pwBoundaryBadges.find(b =>
            b.delRect &&
            pos.x >= b.delRect.x && pos.x <= b.delRect.x + b.delRect.w + badgePad &&
            pos.y >= b.delRect.y - badgePad && pos.y <= b.delRect.y + b.delRect.h
          );
          if (hitDel) {
            this.removePiecewiseBoundary(hitDel.bIdx);
            return;
          }
        }

        // 2.5) 2x2 정사각형 패드 하단: 경계 포함 방향 토글(●/○) 클릭 확인 (잠금 아닐 때만)
        if (!this.isPiecewiseLocked && this.pwBoundaryBadges) {
          const hitToggle = this.pwBoundaryBadges.find(b =>
            b.toggleRect &&
            pos.x >= b.toggleRect.x - badgePad && pos.x <= b.toggleRect.x + b.toggleRect.w + badgePad &&
            pos.y >= b.toggleRect.y && pos.y <= b.toggleRect.y + b.toggleRect.h + badgePad
          );
          if (hitToggle) {
            this.pushHistoryState();
            if (!this.piecewiseInclusions) this.piecewiseInclusions = [];
            while (this.piecewiseInclusions.length < this.piecewiseBoundaries.length) {
              this.piecewiseInclusions.push('right');
            }
            const isLeftClick = (pos.x < hitToggle.sx);
            const nextDir = isLeftClick ? 'left' : 'right';
            this.piecewiseInclusions[hitToggle.bIdx] = nextDir;
            // 주기 반복 모드에서 양 끝 경계선(0 또는 n-1)을 토글하면 모든 주기 경계가 일관되게 동기화!
            if (this.isPiecewisePeriodic && this.piecewiseBoundaries.length >= 2) {
              const lastIdx = this.piecewiseBoundaries.length - 1;
              if (hitToggle.bIdx === 0 || hitToggle.bIdx === lastIdx) {
                this.piecewiseInclusions[0] = nextDir;
                this.piecewiseInclusions[lastIdx] = nextDir;
              }
            }
            this.showToast(isLeftClick ? '🎯 왼쪽 구간 포함 (● 왼쪽 / 오른쪽 ○)' : '🎯 오른쪽 구간 포함 (○ 왼쪽 / 오른쪽 ●)');
            this.updatePwDescBadge();
            this.render();
            return;
          }
        }

        // 2.8) 상단 전주기 반복 브래킷 클릭 확인 (테스트 호환용)
        if (this.pwPeriodBracketBadge) {
          const p = this.pwPeriodBracketBadge;
          if (pos.x >= p.pillX - badgePad && pos.x <= p.pillX + p.pillW + badgePad &&
            pos.y >= p.pillY - badgePad && pos.y <= p.pillY + p.pillH + badgePad) {
            if (this.isPiecewisePeriodic) {
              if (p.minusRect && pos.x >= p.minusRect.x - 4 && pos.x <= p.minusRect.x + p.minusRect.w + 4 &&
                pos.y >= p.minusRect.y - 4 && pos.y <= p.minusRect.y + p.minusRect.h + 4) {
                this.setPeriodicStep((this.periodicStepY || 0) - 1);
                return;
              }
              if (p.plusRect && pos.x >= p.plusRect.x - 4 && pos.x <= p.plusRect.x + p.plusRect.w + 4 &&
                pos.y >= p.plusRect.y - 4 && pos.y <= p.plusRect.y + p.plusRect.h + 4) {
                this.setPeriodicStep((this.periodicStepY || 0) + 1);
                return;
              }
              if (p.valRect && pos.x >= p.valRect.x - 4 && pos.x <= p.valRect.x + p.valRect.w + 4 &&
                pos.y >= p.valRect.y - 4 && pos.y <= p.valRect.y + p.valRect.h + 4) {
                this.setPeriodicStep(0);
                return;
              }
              this.togglePiecewisePeriodic(false);
              return;
            } else {
              this.togglePiecewisePeriodic(true);
              return;
            }
          }
        }
      }

      // 🌟 [필기 모드 완전 프리징 & 핸들러 최우선 판정 (세로 경계선 몸통 드래그보다 1순위!)] 🌟
      // 핸들러(동그라미 조절점)와 구간 분할 세로선이 겹쳐 있을 때 핸들러가 무조건 먼저 잡히도록 최우선 판정하며,
      // 경계선 잠금(isPiecewiseLocked) 상태에서도 핸들러를 통한 함수 개형 조절은 100% 열려 있습니다!
      const canManipulateHandles = !this.isGraphCovered && (
        !this.isInkMode ||
        this.activeInkTool === 'select' ||
        (this.activeInkTool === 'lasso' && this.isCurveSelected)
      );
      const prioHitDist = isTouch ? 32 : 22;
      let prioHandleIdx = null;

      if (canManipulateHandles && this.activeGraph && this.activeGraph.handles) {
        this.activeGraph.handles.forEach((h, idx) => {
          if (h.hidden) return;
          if (!this.isCurveSelected && (h.type === 'center' || h.type === 'asymptote') && ["cos_1period", "rational_basic", "exp_basic", "log_basic"].includes(this.activeGraph.type)) return;
          const wp = this.engine.getHandleWorldPos(this.activeGraph, h);
          const s = this.mathToScreen(wp.x, wp.y);
          const dist = Math.hypot(s.x - pos.x, s.y - pos.y);
          if (dist <= prioHitDist) {
            prioHandleIdx = idx;
          }
        });
      }

      if (canManipulateHandles && prioHandleIdx !== null) {
        if (!this.isCurveSelected) {
          // 🌟 [대표님 핵심 기획]: 비활성화(핸들러 꺼짐) 상태에서의 첫 터치는 오직 그래프 선택 & 핸들러 깨우기만 수행! (절대 미끄러지거나 변형되지 않음!)
          this.isCurveSelected = true;
          this.selectedHandleIdx = null;
          this.draggedHandleIdx = null;
          this.isDraggingCurve = false;
          this._curveDragEligible = false;
          this.downInfo = { x: pos.x, y: pos.y, hitHandleIdx: null, hitCurveIdx: this.activeGraphIdx, hitVfCorner: false };
          this.render();
          return;
        }
        ensurePreDragState();
        this.draggedHandleIdx = prioHandleIdx;
        this._dragHandleFoldSigns = (this.activeGraph && Array.isArray(this.activeGraph.handles))
          ? this.engine.captureHandleFoldSigns(this.activeGraph, this.activeGraph.handles[prioHandleIdx])
          : null;
        this.selectedHandleIdx = prioHandleIdx;
        this.downInfo = { x: pos.x, y: pos.y, hitHandleIdx: prioHandleIdx, hitCurveIdx: this.activeGraphIdx, hitVfCorner: false };
        if (this.isInkMode && this.activeInkTool === 'lasso' && this.canvas && this.canvas.classList) {
          this.canvas.classList.remove('is-hover-selection');
          this.canvas.classList.add('is-hover-curve-handle');
        }
        this.canvas.style.cursor = 'pointer';
        this.render();
        return;
      }

      // 4) 세로선 몸통 드래그 확인 (그래프 핸들러가 아닐 때만 작동하며, 잠금 상태일 때는 고정!)
      if (canManipulatePw && this.usePiecewise && !this.isPiecewiseLocked && this.pwBoundaryBadges && this.piecewiseBoundaries && this.piecewiseBoundaries.length > 0) {
        const hitMargin = isTouch ? 28 : 22;
        const hitBoundary = this.pwBoundaryBadges.find(b => {
          const isNearLine = Math.abs(pos.x - b.sx) <= hitMargin;
          return isNearLine;
        });
        if (hitBoundary) {
          ensurePreDragState();
          this.activePwDragIdx = hitBoundary.bIdx;
          this.selectedPwBoundaryIdx = hitBoundary.bIdx;
          this.isCurveSelected = false;
          this.selectedHandleIdx = null;
          this.canvas.style.cursor = 'ew-resize';
          this.render();
          return;
        }
      }

      if (!canManipulateHandles) {
        this.draggedHandleIdx = null;
        this.selectedHandleIdx = null;
        this.isCurveSelected = false;
        if (this.pulseAnimId) {
          cancelAnimationFrame(this.pulseAnimId);
          this.pulseAnimId = null;
        }
      }

      // 🟨 [칠판 위 가림막 '스티커' 원터치 열림/닫힘 토글 & 연속 드래그 생성]
      if (!isMouseNonPrimary && this.activeInkTool !== 'eraser' && !this.isStylusEraserEvent(e)) {
        const canTouchTapSticker = !isFingerOrPalmTouch || Boolean(
          !this._pinchState &&
          !this._pinchWasActiveInGesture &&
          (!this.activePointers || this.activePointers.size <= 1) &&
          !(this._lastPenActiveTime && (Date.now() - this._lastPenActiveTime < 450))
        );
        const hitSticker = canTouchTapSticker ? this.findBoardStickerAtScreenPos(pos) : null;
        if (hitSticker && hitSticker.sticker) {
          if (!isFingerOrPalmTouch && this.isInkMode && this.activeInkTool === 'sticker') {
            this._pendingStickerTap = hitSticker.sticker;
            this.isDrawingSticker = true;
            this.stickerDraftStart = { x: pos.x, y: pos.y };
            this.stickerDraftCurrent = { x: pos.x, y: pos.y };
            this.render();
            return;
          } else {
            this._tappingBoardSticker = {
              sticker: hitSticker.sticker,
              startX: pos.x,
              startY: pos.y,
              moved: false,
              pointerId: (e && e.pointerId !== undefined) ? e.pointerId : null,
              pinchSeq: this._pinchGestureSeq || 0
            };
            return;
          }
        }
        if (!isFingerOrPalmTouch && this.isInkMode && this.activeInkTool === 'sticker') {
          this._pendingStickerTap = null;
          this.isDrawingSticker = true;
          this.stickerDraftStart = { x: pos.x, y: pos.y };
          this.stickerDraftCurrent = { x: pos.x, y: pos.y };
          this.render();
          return;
        }
      }

      // 🌟 [선택 도구(activeInkTool === 'select')의 스마트 인터랙션 라우팅] 🌟
      // 핸들러가 아닌 경우:
      // (1) 곡선 몸통을 터치했으면 -> 해당 곡선 선택 및 평행이동!
      // (2) 빈 공간을 터치했으면 -> 화면 이동 (미니창 내부면 내부 팬, 바깥이면 칠판 전체 이동!)
      if (this.isInkMode && this.activeInkTool === 'select') {
        const hitCurveIdx = !this.isGraphCovered ? this.hitTestAllCurves(pos, isTouch) : null;
        if (hitCurveIdx !== null) {
          const isPwGroupDrag = Boolean(this.usePiecewise && this.isPiecewiseLocked && this.graphs[hitCurveIdx] && !this.graphs[hitCurveIdx].isIndependent);
          const isAlreadySelected = isPwGroupDrag || (this.isCurveSelected && this.activeGraphIdx === hitCurveIdx);
          if (isAlreadySelected) {
            ensurePreDragState();
          }
          this.activeGraphIdx = hitCurveIdx;
          this.isCurveSelected = true;
          this.selectedHandleIdx = null;
          // 🌟 [대표님 핵심 기획: 프리징 깨우기 vs 조작 상태 즉각 무빙 (구간 잠금 시 즉시 전체 평행이동)] 🌟
          this.isDraggingCurve = isAlreadySelected;
          this._curveDragEligible = isAlreadySelected;
          if (isAlreadySelected) {
            this.canvas.style.cursor = 'move';
          }
          const m = this.screenToMath(pos.x, pos.y);
          this.curveDragStart = { mx: m.x, my: m.y, startScreenX: pos.x, startScreenY: pos.y };
          this.curveHandlesSnapshot = (this.activeGraph.handles || []).map(h => ({ ...h }));
          this.curveFreezeStart = {
            ox: (this.activeGraph.freezeOffset && typeof this.activeGraph.freezeOffset.x === 'number') ? this.activeGraph.freezeOffset.x : 0,
            oy: (this.activeGraph.freezeOffset && typeof this.activeGraph.freezeOffset.y === 'number') ? this.activeGraph.freezeOffset.y : 0
          };
          this.curveFeatsSnapshot = this.getGraphFeaturePoints({
            ...this.activeGraph,
            handles: this.curveHandlesSnapshot,
            isTransposedYX: Boolean(this.activeGraph.isTransposedYX)
          });
          const selPartner = this.getLinkedPartner(this.activeGraph);
          if (selPartner) {
            this.partnerHandlesSnapshot = (selPartner.handles || []).map(h => ({ ...h }));
            this.partnerFreezeStart = {
              ox: (selPartner.freezeOffset && typeof selPartner.freezeOffset.x === 'number') ? selPartner.freezeOffset.x : 0,
              oy: (selPartner.freezeOffset && typeof selPartner.freezeOffset.y === 'number') ? selPartner.freezeOffset.y : 0
            };
          } else {
            this.partnerHandlesSnapshot = null;
            this.partnerFreezeStart = null;
          }
          if (isPwGroupDrag) {
            this._pwGroupBoundariesSnapshot = [...(this.piecewiseBoundaries || [])];
            this._pwGroupGraphsSnapshot = this.graphs.map(gItem => ({
              handles: JSON.parse(JSON.stringify(gItem.handles || [])),
              ox: (gItem.freezeOffset && typeof gItem.freezeOffset.x === 'number') ? gItem.freezeOffset.x : 0,
              oy: (gItem.freezeOffset && typeof gItem.freezeOffset.y === 'number') ? gItem.freezeOffset.y : 0
            }));
          } else {
            this._pwGroupBoundariesSnapshot = null;
            this._pwGroupGraphsSnapshot = null;
          }
          this.downInfo = { x: pos.x, y: pos.y, hitHandleIdx: null, hitCurveIdx, hitVfCorner: false };
          this.render();
          return;
        }

        // 🌟 [대표님 핵심 기획]:
        // 누르는 순간(pointerdown)이나 손날/손가락(touch) 접촉, 또는 화면 이동(드래그) 중에는 핸들러를 절대 끄지 않음!
        // 오직 펜슬(pen)이나 마우스(mouse)로 빈 공간을 이동 없이 '툭' 건드리고 뗐을 때(handleUp)만 핸들러 해제!
        const downPType = (e && e.pointerType) ? e.pointerType : (e && e.touches ? 'touch' : 'mouse');
        this.downInfo = { x: pos.x, y: pos.y, hitHandleIdx: null, hitCurveIdx: null, hitVfCorner: false, pointerType: downPType };

        if (this.isGraphCovered && !this.pdfPageBoardData) {
          this.isBoardPanning = true;
          this.boardPanStart = { x: pos.x - (this.boardPanX || 0), y: pos.y - (this.boardPanY || 0) };
        } else {
          this.isPanning = true;
          this.panStart = { x: pos.x - this.panX, y: pos.y - this.panY };
        }
        this.canvas.style.cursor = 'move';
        if (
          typeof this.canStartQuickDonutHold === 'function' &&
          this.canStartQuickDonutHold(e, {
            pos,
            isFingerOrPalmTouch,
            isMouseNonPrimary,
            isStylusEraser,
            isForceSpaceOrWheelPan,
            isExplicitPan
          })
        ) {
          this.startQuickDonutHoldWatch(e, pos);
        }
        return;
      }

      // [✍️ 실시간 무한 칠판 필기 모드 인터랙션]
      if (this.isInkMode) {
        if (isMouseNonPrimary) {
          return;
        }
        // 🛡️ [아이패드/스타일러스 태블릿 손가락 필기 100% 차단 vs 적외선 전자칠판(IR touch 펜) 필기 허용]:
        // 전용 스타일러스(pen)가 있는 태블릿에서는 손바닥/손가락(touch) 필기를 이중 잠금하고,
        // pen 신호 없이 플라스틱 펜을 touch로 보내는 전자칠판에서는 즉시 필기/형광펜/지우개/올가미가 작동합니다!
        if (isFingerOrPalmTouch) {
          return;
        }
        // 🌟 [호/곡선(B) 가운데 곡률 핸들(●) 히트 판정 vs 바깥 필기 즉시 자동 확정(첫 획 손실 0%)] 🌟
        if (typeof this._getActivePendingArcEditStroke === 'function') {
          const pendingArc = this._getActivePendingArcEditStroke();
          if (pendingArc) {
            const isEraserDown = (this.activeInkTool === 'eraser') || this.isStylusEraserEvent(e);
            if (!isEraserDown && (this.activeInkTool === 'pen' || this.activeInkTool === 'highlighter')) {
              const info = this._getPendingArcHandleScreenInfo(pendingArc);
              const hitR = (e && (e.pointerType === 'pen' || e.pointerType === 'touch')) ? 21.0 : 15.0;
              if (info && Math.hypot(pos.x - info.handleScr.x, pos.y - info.handleScr.y) <= hitR) {
                if (Array.isArray(this.redoStack) && this.redoStack.length > 0) {
                  this.redoStack = [];
                  if (typeof this.updateUndoRedoUI === 'function') this.updateUndoRedoUI();
                }
                this._isDraggingArcEditHandle = true;
                this._hoverArcEditHandle = true;
                this._hoverShapeSnapAnchor = null;
                this.isStylusDrawing = true;
                if (this.virtualStylusEl) this.virtualStylusEl.classList.add('drawing');
                this.updateStylusPenPosition(pos.x, pos.y, e);
                if (this.canvas && this.canvas.classList) {
                  this.canvas.classList.remove('is-arc-handle-hover');
                  this.canvas.classList.add('is-arc-handle-dragging');
                }
                this._hidePendingArcInRender = true;
                this._hasSceneFreeze = false;
                this.render();
                this.captureSceneFreeze();
                this._hidePendingArcInRender = false;
                this._hasSceneFreeze = true;
                const liveTArc0 = this._getLiveCaptureClockMs();
                if (this.isAudioRecording) {
                  const recTArc0 = this.getAudioRecordElapsedMs();
                  if (typeof pendingArc.arcEditStartAt !== 'number') {
                    pendingArc.arcEditStartAt = Math.round(recTArc0);
                  }
                }
                if (liveTArc0 !== null && typeof pendingArc._liveArcEditStartAt !== 'number') {
                  this._setLiveNonEnumProp(pendingArc, '_liveArcEditStartAt', liveTArc0);
                }
                if (this._isCapturingWorkspaceStream()) {
                  this.recordAudioCursorPoint(pos.x, pos.y, pendingArc.color, true, {
                    pointerType: (e && e.pointerType) || 'mouse'
                  });
                }
                this.render();
                return;
              }
            }
            this.commitPendingArcEditStroke(true);
          }
        }
        // [🪢 올가미(Lasso) 툴 인터랙션]
        if (this.activeInkTool === 'lasso') {
          if (this._isNudgingLassoWithArrows && typeof this.finishLassoArrowNudgeSession === 'function') {
            this.finishLassoArrowNudgeSession({ force: true, skipRender: true });
          }
          this._pendingLassoMove = null;
          this._lassoDragSprite = null;
          if (this._lassoFlipAnim && typeof this._finishLassoFlipAnimImmediate === 'function') {
            this._finishLassoFlipAnimImmediate();
          }
          const isCtrlLassoDown = Boolean((!e || e.pointerType !== 'touch') && ((e && (e.ctrlKey || e.metaKey)) || this.isCtrlPressed));
          const hasSelection = (this.selectedInkStrokes && this.selectedInkStrokes.length > 0) ||
            (this.selectedTextLabels && this.selectedTextLabels.length > 0);

          if (hasSelection && isCtrlLassoDown) {
            // 🌟 [PC 전용 Ctrl + 올가미 누적 추가 선택]:
            // 기존 선택(selectedInkStrokes / selectedTextLabels)과 점선 바운딩 박스를 그대로 유지한 채,
            // 선택 박스 안팎 어디서 시작하든 이동·크기조절·회전을 건너뛰고 즉시 추가 올가미 루프 드로잉 시작!
            if (this._lassoExcludedBakeSet) {
              this._lassoExcludedBakeSet = null;
              this._inkBakeDirty = true;
            }
            if (!Array.isArray(this._lassoSelectionGroups) || this._lassoSelectionGroups.length === 0) {
              this._lassoSelectionGroups = [{
                strokes: [...(this.selectedInkStrokes || [])],
                texts: [...(this.selectedTextLabels || [])]
              }];
            }
            this._isLassoAdditiveSession = true;
            this._isLassoCtrlEmptyStart = false;
            this._lassoPrePinchBackup = null;
            this.isLassoSelecting = true;
            this._lassoStartPos = { x: pos.x, y: pos.y };
            this.lassoPoints = [{ x: pos.x, y: pos.y }];
            this.canvas.style.cursor = 'crosshair';
            if (this.canvas && this.canvas.classList) {
              this.canvas.classList.remove('is-hover-selection', 'is-hover-curve-handle', 'is-hover-resize-nwse', 'is-hover-resize-nesw', 'is-hover-rotate', 'is-rotating');
            }
            this.syncLassoActionBarUI();
            if ((this.isAudioRecording || this.isLiveBroadcasting) && typeof this._recordAudioWorkspaceStateIfNeeded === 'function') {
              try { this._recordAudioWorkspaceStateIfNeeded(true); } catch (_) { }
            }
            this.render();
            return;
          }

          if (hasSelection) {
            this._isLassoAdditiveSession = false;
            this._isLassoCtrlEmptyStart = false;
            const hitRotate = (typeof this.getLassoRotateHandleAt === 'function') ? this.getLassoRotateHandleAt(pos) : null;
            if (hitRotate) {
              if (typeof this._ensureLassoSelectionIds === 'function') {
                this._ensureLassoSelectionIds();
              }
              this.isRotatingLassoSelection = true;
              this._preDragState = this.getHistorySnapshot();
              if (this.selectedInkStrokes && this.selectedInkStrokes.length > 0) {
                this._lassoExcludedBakeSet = new Set(this.selectedInkStrokes);
                this._inkBakeDirty = true;
              }
              const bbox = this._ensureFreshLassoBoundingBox() || this.lassoBoundingBox;
              const cx = (bbox.minX + bbox.maxX) * 0.5;
              const cy = (bbox.minY + bbox.maxY) * 0.5;
              const initGroupBBoxes = (typeof this._getActiveLassoSubGroupBBoxes === 'function')
                ? this._getActiveLassoSubGroupBBoxes()
                : [];
              this.lassoRotateStart = {
                cx,
                cy,
                startPointerAngle: Math.atan2(pos.y - cy, pos.x - cx),
                curAngle: 0,
                deg: 0,
                snapped: false,
                initBBox: { ...bbox },
                initGroupBBoxes,
                initRotHandle: { ...hitRotate },
                strokesSnap: (this.selectedInkStrokes || []).map(s => JSON.parse(JSON.stringify(s))),
                textsSnap: (this.selectedTextLabels || []).map(t => JSON.parse(JSON.stringify(t))),
                lassoPointsSnap: (this.lassoPoints || []).map(p => ({ x: p.x, y: p.y }))
              };
              this.canvas.style.cursor = 'grabbing';
              this.canvas.classList.remove('is-hover-selection', 'is-hover-resize-nwse', 'is-hover-resize-nesw', 'is-hover-rotate');
              this.canvas.classList.add('is-rotating');
              if ((this.isAudioRecording || this.isLiveBroadcasting) && typeof this._beginAudioLassoTransformOp === 'function') {
                this._beginAudioLassoTransformOp('rotate', {
                  anchorX: cx,
                  anchorY: cy,
                  initBBox: [bbox.minX, bbox.minY, bbox.maxX, bbox.maxY],
                  initSubBoxes: initGroupBBoxes.map(gb => [gb.minX, gb.minY, gb.maxX, gb.maxY])
                });
              }
              this.syncLassoActionBarUI();
              this.render();
              return;
            }
            const hitResize = this.getLassoResizeHandleAt(pos);
            if (hitResize) {
              if (typeof this._ensureLassoSelectionIds === 'function') {
                this._ensureLassoSelectionIds();
              }
              this.isResizingLassoSelection = true;
              this._preDragState = this.getHistorySnapshot();
              if (this.selectedInkStrokes && this.selectedInkStrokes.length > 0) {
                this._lassoExcludedBakeSet = new Set(this.selectedInkStrokes);
                this._inkBakeDirty = true;
              }
              const bbox = this.lassoBoundingBox;
              const pad = 10;
              const x1 = bbox.minX - pad, y1 = bbox.minY - pad;
              const x2 = bbox.maxX + pad, y2 = bbox.maxY + pad;
              const anchorMap = {
                br: { ax: x1, ay: y1, cx: x2, cy: y2 },
                tl: { ax: x2, ay: y2, cx: x1, cy: y1 },
                tr: { ax: x1, ay: y2, cx: x2, cy: y1 },
                bl: { ax: x2, ay: y1, cx: x1, cy: y2 }
              };
              const info = anchorMap[hitResize] || anchorMap.br;
              this.lassoResizeStart = {
                handle: hitResize,
                anchorX: info.ax,
                anchorY: info.ay,
                startCornerX: info.cx,
                startCornerY: info.cy,
                strokesSnap: (this.selectedInkStrokes || []).map(s => JSON.parse(JSON.stringify(s))),
                textsSnap: (this.selectedTextLabels || []).map(t => JSON.parse(JSON.stringify(t))),
                lassoPointsSnap: (this.lassoPoints || []).map(p => ({ x: p.x, y: p.y }))
              };
              const isNwse = (hitResize === 'br' || hitResize === 'tl');
              this.canvas.style.cursor = isNwse ? 'nwse-resize' : 'nesw-resize';
              this.canvas.classList.remove('is-hover-selection', 'is-hover-resize-nwse', 'is-hover-resize-nesw', 'is-hover-rotate', 'is-rotating');
              this.canvas.classList.add(isNwse ? 'is-hover-resize-nwse' : 'is-hover-resize-nesw');
              if ((this.isAudioRecording || this.isLiveBroadcasting) && typeof this._beginAudioLassoTransformOp === 'function') {
                this._beginAudioLassoTransformOp('resize', { anchorX: info.ax, anchorY: info.ay });
              }
              this.syncLassoActionBarUI();
              this.render();
              return;
            }
            const hitSelection = this.isPointInLassoSelection(pos);
            if (hitSelection) {
              // 1. 점선 루프 내부 터치 -> 드래그 이동 시작!
              if (typeof this._ensureLassoSelectionIds === 'function') {
                this._ensureLassoSelectionIds();
              }
              this.isDraggingLassoSelection = true;
              this._preDragState = this.getHistorySnapshot();
              if (this.selectedInkStrokes && this.selectedInkStrokes.length > 0) {
                this._lassoExcludedBakeSet = new Set(this.selectedInkStrokes);
                this._inkBakeDirty = true;
              }
              this.lassoDragStart = {
                screenX: pos.x,
                screenY: pos.y,
                m: this.screenToMath(pos.x, pos.y)
              };
              if ((this.isAudioRecording || this.isLiveBroadcasting) && typeof this._beginAudioLassoTransformOp === 'function') {
                this._beginAudioLassoTransformOp('move', { startScreenX: pos.x, startScreenY: pos.y });
              }
              this.canvas.classList.remove('is-hover-resize-nwse', 'is-hover-resize-nesw', 'is-hover-rotate', 'is-rotating');
              this.canvas.style.cursor = 'move';
              this.render();
              return;
            } else {
              // 2. 🌟 [대표님 핵심 기획]: 올가미 바깥부분 터치 시 즉각 완전 해제 준비 (2손가락 핀치 시 복원용 백업 보관)!
              if (this._lassoExcludedBakeSet) {
                this._lassoExcludedBakeSet = null;
                this._inkBakeDirty = true;
              }
              this._lassoPrePinchBackup = {
                strokes: this.selectedInkStrokes,
                texts: this.selectedTextLabels,
                bbox: this.lassoBoundingBox,
                points: this.lassoPoints,
                groups: Array.isArray(this._lassoSelectionGroups)
                  ? this._lassoSelectionGroups.map(g => ({
                    strokes: [...(g && Array.isArray(g.strokes) ? g.strokes : [])],
                    texts: [...(g && Array.isArray(g.texts) ? g.texts : [])]
                  }))
                  : []
              };
              this.selectedInkStrokes = [];
              this.selectedTextLabels = [];
              this._lassoSelectionGroups = [];
              this.lassoBoundingBox = null;
              this.isLassoSelecting = true;
              this._lassoStartPos = { x: pos.x, y: pos.y };
              this.lassoPoints = [{ x: pos.x, y: pos.y }];
              this.canvas.style.cursor = 'crosshair';
              this.canvas.classList.remove('is-hover-selection', 'is-hover-resize-nwse', 'is-hover-resize-nesw', 'is-hover-rotate', 'is-rotating');
              if ((this.isAudioRecording || this.isLiveBroadcasting) && typeof this._recordAudioWorkspaceStateIfNeeded === 'function') {
                try { this._recordAudioWorkspaceStateIfNeeded(true); } catch (_) { }
              }
              this.render();
              if (
                typeof this.canStartQuickDonutHold === 'function' &&
                this.canStartQuickDonutHold(e, { pos, isFingerOrPalmTouch, isMouseNonPrimary, isStylusEraser })
              ) {
                this.startQuickDonutHoldWatch(e, pos);
              }
              return;
            }
          }

          // 선택이 없는 상태에서 터치:
          // - 올가미로 이미 그래프가 선택되어 있는 경우 선택된 곡선(또는 구간잠금 그룹) 몸통 위면 즉시 평행이동! (단, Ctrl 추가 올가미 시작 시에는 곡선 가로채기 없이 새 올가미 드로잉 진입)
          // - 그 외(빈 공간 또는 비선택 곡선)면 새 올가미 점선 드로잉 시작!
          if (!isCtrlLassoDown && !this.isGraphCovered && this.isCurveSelected && this.activeGraph) {
            const hitLassoCurveIdx = this.hitTestAllCurves(pos, isTouch);
            const isPwGroupLassoDrag = Boolean(
              this.usePiecewise &&
              this.isPiecewiseLocked &&
              hitLassoCurveIdx !== null &&
              this.graphs[hitLassoCurveIdx] &&
              !this.graphs[hitLassoCurveIdx].isIndependent &&
              !this.activeGraph.isIndependent
            );
            if (hitLassoCurveIdx !== null && (hitLassoCurveIdx === this.activeGraphIdx || isPwGroupLassoDrag)) {
              ensurePreDragState();
              this.activeGraphIdx = hitLassoCurveIdx;
              this.isCurveSelected = true;
              this.selectedHandleIdx = null;
              this.isDraggingCurve = true;
              this._curveDragEligible = true;
              if (this.canvas && this.canvas.classList) {
                this.canvas.classList.remove('is-hover-curve-handle');
                this.canvas.classList.add('is-hover-selection');
              }
              this.canvas.style.cursor = 'move';
              const mCurve = this.screenToMath(pos.x, pos.y);
              this.curveDragStart = { mx: mCurve.x, my: mCurve.y, startScreenX: pos.x, startScreenY: pos.y };
              this.curveHandlesSnapshot = (this.activeGraph.handles || []).map(h => ({ ...h }));
              this.curveFreezeStart = {
                ox: (this.activeGraph.freezeOffset && typeof this.activeGraph.freezeOffset.x === 'number') ? this.activeGraph.freezeOffset.x : 0,
                oy: (this.activeGraph.freezeOffset && typeof this.activeGraph.freezeOffset.y === 'number') ? this.activeGraph.freezeOffset.y : 0
              };
              this.curveFeatsSnapshot = this.getGraphFeaturePoints({
                ...this.activeGraph,
                handles: this.curveHandlesSnapshot,
                isTransposedYX: Boolean(this.activeGraph.isTransposedYX)
              });
              const lassoPartner = this.getLinkedPartner(this.activeGraph);
              if (lassoPartner) {
                this.partnerHandlesSnapshot = (lassoPartner.handles || []).map(h => ({ ...h }));
                this.partnerFreezeStart = {
                  ox: (lassoPartner.freezeOffset && typeof lassoPartner.freezeOffset.x === 'number') ? lassoPartner.freezeOffset.x : 0,
                  oy: (lassoPartner.freezeOffset && typeof lassoPartner.freezeOffset.y === 'number') ? lassoPartner.freezeOffset.y : 0
                };
              } else {
                this.partnerHandlesSnapshot = null;
                this.partnerFreezeStart = null;
              }
              if (isPwGroupLassoDrag) {
                this._pwGroupBoundariesSnapshot = [...(this.piecewiseBoundaries || [])];
                this._pwGroupGraphsSnapshot = this.graphs.map(gItem => ({
                  handles: JSON.parse(JSON.stringify(gItem.handles || [])),
                  ox: (gItem.freezeOffset && typeof gItem.freezeOffset.x === 'number') ? gItem.freezeOffset.x : 0,
                  oy: (gItem.freezeOffset && typeof gItem.freezeOffset.y === 'number') ? gItem.freezeOffset.y : 0
                }));
              } else {
                this._pwGroupBoundariesSnapshot = null;
                this._pwGroupGraphsSnapshot = null;
              }
              this.downInfo = { x: pos.x, y: pos.y, hitHandleIdx: null, hitCurveIdx: hitLassoCurveIdx, hitVfCorner: false };
              this.render();
              return;
            }
          }

          if (this._lassoExcludedBakeSet) {
            this._lassoExcludedBakeSet = null;
            this._inkBakeDirty = true;
          }
          this._isLassoAdditiveSession = false;
          this._isLassoCtrlEmptyStart = Boolean(isCtrlLassoDown);
          this.selectedInkStrokes = [];
          this.selectedTextLabels = [];
          this._lassoSelectionGroups = [];
          this.lassoBoundingBox = null;
          this.isLassoSelecting = true;
          this._lassoStartPos = { x: pos.x, y: pos.y };
          this.lassoPoints = [{ x: pos.x, y: pos.y }];
          this.canvas.style.cursor = 'crosshair';
          if (this.canvas && this.canvas.classList) {
            this.canvas.classList.remove('is-hover-selection', 'is-hover-curve-handle', 'is-hover-resize-nwse', 'is-hover-resize-nesw', 'is-hover-rotate', 'is-rotating');
          }
          if ((this.isAudioRecording || this.isLiveBroadcasting) && typeof this._recordAudioWorkspaceStateIfNeeded === 'function') {
            try { this._recordAudioWorkspaceStateIfNeeded(true); } catch (_) { }
          }
          this.render();
          if (
            typeof this.canStartQuickDonutHold === 'function' &&
            this.canStartQuickDonutHold(e, { pos, isFingerOrPalmTouch, isMouseNonPrimary, isStylusEraser })
          ) {
            this.startQuickDonutHoldWatch(e, pos);
          }
          return;
        }

        // 🌟 [대표님 기획]: 칠판을 터치하는 순간 그래프는 100% 프리징(그냥 보여주기)!
        // 핸들러 깜빡임 펄스 루프 즉시 종료 및 핸들러 선택 해제하여 리소스 100% 필기에 집중
        let hadSelectedGraphHandleOrCurve = false;
        if (this.selectedHandleIdx !== null || this.isCurveSelected || this.pulseAnimId) {
          this.selectedHandleIdx = null;
          this.isCurveSelected = false;
          hadSelectedGraphHandleOrCurve = true;
          if (this.pulseAnimId) {
            cancelAnimationFrame(this.pulseAnimId);
            this.pulseAnimId = null;
          }
        }
        if (this._idleInkCacheRebuildTimer) {
          clearTimeout(this._idleInkCacheRebuildTimer);
          this._idleInkCacheRebuildTimer = null;
        }

        const m = this.screenToMath(pos.x, pos.y);
        const hasRealHardwarePressure = (typeof e.pressure === 'number' && e.pressure > 0 && Math.abs(e.pressure - 0.5) > 0.01);
        this._strokeHasRealPressure = hasRealHardwarePressure;
        const pressure = this._mapInitialStrokePressure(e.pressure, this.inkPenStyle, hasRealHardwarePressure);
        this._lastPressure = pressure;

        if (this.activeInkTool === 'eraser') {
          this._restoreLiveTipPatch();
          this.isDrawingInk = true;
          this.isStylusDrawing = true;
          this._hasSceneFreeze = false;
          this._lastEraserScreenPos = { x: pos.x, y: pos.y };
          if (this.virtualStylusEl) this.virtualStylusEl.classList.add('drawing');
          this.updateStylusPenPosition(pos.x, pos.y, e);
          if (
            typeof this.canStartQuickDonutHold === 'function' &&
            this.canStartQuickDonutHold(e, { pos, isFingerOrPalmTouch, isMouseNonPrimary, isStylusEraser })
          ) {
            this._pendingEraserDownPos = { x: pos.x, y: pos.y };
            this.startQuickDonutHoldWatch(e, pos);
          } else {
            this._pendingEraserDownPos = null;
            this.eraseInkAtPoint(pos.x, pos.y, null, true);
          }
          return;
        }

        // 🔴 [전역 레이저 포인터 (칠판 바탕화면 위 그으면 1.65초 유지 후 0.75초 동안 사르륵 소멸!)]:
        if (this.activeInkTool === 'laser') {
          this.isDrawingInk = true;
          this.isStylusDrawing = true;
          this._hasSceneFreeze = false;
          if (this.virtualStylusEl) this.virtualStylusEl.classList.add('drawing');
          this.updateStylusPenPosition(pos.x, pos.y, e);

          if (!Array.isArray(this.mainLaserStrokes)) this.mainLaserStrokes = [];
          const nowPerf = performance.now();
          const HOLD_MS = 1650;
          // 연속 필기 시 이전 레이저 획들의 소멸 타이머도 함께 연장!
          this.mainLaserStrokes.forEach(st => {
            if (st && st.finished) st.finishedAt = nowPerf;
          });

          const isBoardTarget = Boolean(this.isGraphCovered && !this.pdfPageBoardData);
          const bPt0 = this.screenToBoard(pos.x, pos.y);
          const coord0 = isBoardTarget ? { x: bPt0.x, y: bPt0.y } : { x: m.x, y: m.y };
          const recT0 = this.isAudioRecording ? this.getAudioRecordElapsedMs() : undefined;
          let recLaserStroke = null;
          if (recT0 !== undefined) {
            if (!Array.isArray(this.audioLaserStrokes)) this.audioLaserStrokes = [];
            this.audioLaserStrokes.forEach(ls => {
              if (ls && ls.cardKey === 'main_canvas' && typeof ls.holdUntil === 'number' && recT0 <= ls.holdUntil + 200) {
                ls.holdUntil = recT0 + HOLD_MS;
              }
            });
            recLaserStroke = {
              cardKey: 'main_canvas',
              isBoard: isBoardTarget,
              tStart: recT0,
              tEnd: recT0,
              holdUntil: recT0 + HOLD_MS,
              points: [{ x: coord0.x, y: coord0.y, t: recT0 }]
            };
            this.audioLaserStrokes.push(recLaserStroke);
            this.recordAudioCursorPoint(pos.x, pos.y, '#dc2626', true, {
              isLaser: true,
              cursorKind: 'laser',
              pointerType: (e && e.pointerType) || 'mouse'
            });
          } else if (this._isCapturingLiveBroadcastNow()) {
            this.recordAudioCursorPoint(pos.x, pos.y, '#dc2626', true, {
              isLaser: true,
              cursorKind: 'laser',
              pointerType: (e && e.pointerType) || 'mouse'
            });
          }

          this.currentMainLaserStroke = {
            isBoard: isBoardTarget,
            finished: false,
            finishedAt: 0,
            _recLaserStroke: recLaserStroke,
            _lastScreen: { x: pos.x, y: pos.y },
            points: [{ x: coord0.x, y: coord0.y, t: nowPerf }]
          };
          this.mainLaserStrokes.push(this.currentMainLaserStroke);
          this._ensureMainLaserLoop();
          if (
            typeof this.canStartQuickDonutHold === 'function' &&
            this.canStartQuickDonutHold(e, { pos, isFingerOrPalmTouch, isMouseNonPrimary, isStylusEraser })
          ) {
            this.startQuickDonutHoldWatch(e, pos);
          }
          return;
        }

        const isHighlighterStroke = (this.activeInkTool === 'highlighter');
        const isDashedStroke = Boolean(!isHighlighterStroke && this.activeInkTool === 'pen' && this.isPenDashed);
        if (e && e.pointerType === 'mouse') {
          if (typeof e.shiftKey === 'boolean' && !e.shiftKey && this.isShiftPressed) {
            this.isShiftPressed = false;
          }
          if (!e.ctrlKey && !e.metaKey && this.isCtrlPressed) {
            this.isCtrlPressed = false;
          }
          if (typeof e.altKey === 'boolean' && !e.altKey && this.isAltPressed) {
            this.isAltPressed = false;
          }
        }
        const isShiftNow = Boolean((e && e.shiftKey) || this.isShiftPressed);
        const isCtrlNow = Boolean((e && (e.ctrlKey || e.metaKey)) || this.isCtrlPressed);
        const isAltNow = Boolean((e && e.altKey) || this.isAltPressed);
        const activeQuickShape = this.quickShapeMode || null;
        const instantShapeType = activeQuickShape || (isShiftNow ? 'line' : null);
        const isShiftLine = Boolean(instantShapeType);
        // 📄 [대표님 기획: PDF 통모드(페이지 모드) 바깥 베젤 영역 필기 시작 차단]
        if (this.isGraphCovered && this.pdfPageBoardData && this._lastPdfPageScreenRect) {
          const pr = this._lastPdfPageScreenRect;
          const prW = (typeof pr.w === 'number') ? pr.w : pr.width;
          const prH = (typeof pr.h === 'number') ? pr.h : pr.height;
          if (pos.x < pr.x || pos.x > pr.x + prW || pos.y < pr.y || pos.y > pr.y + prH) {
            return;
          }
        }
        // 🧲 [단축키 도형 모드(Q·B·W·F·R) 전용 시작 끝점 자석 스냅 — 일반 펜(P) 간섭 0%]
        this._rawQuickShapeDownScreen = activeQuickShape ? { x: pos.x, y: pos.y } : null;
        this._hoverShapeSnapAnchor = null;
        this._quickShapeHoverSuppressGate = null;
        this._activeShapeStartSnap = null;
        this._activeShapeEndSnap = null;
        let effDownPos = pos;
        if (activeQuickShape && typeof this._findNearestQuickShapeAnchor === 'function') {
          const snapStart = this._findNearestQuickShapeAnchor(pos, e, null);
          if (snapStart) {
            effDownPos = { x: snapStart.x, y: snapStart.y };
            this._activeShapeStartSnap = snapStart;
            this._triggerQuickShapeSnapPulse(snapStart.x, snapStart.y, snapStart.key);
          }
        }
        // 🌟 [무렉(Zero-Stutter) 아키텍처]: 반투명 형광펜, 점선 펜, 또는 Shift/단축키 즉시 도형일 때만 씬 프리즈를 캡처하고,
        // 일반 실선 펜(pen) 필기 시에는 pointerdown 입력 핸들러 내부에서 전체 render()나 rebuildInkCache()를 절대 동기 실행하지 않음!
        if (isHighlighterStroke || isDashedStroke || isShiftLine) {
          if (hadSelectedGraphHandleOrCurve || this._inkBakeDirty || this._canvasHasLowResCameraFrame) {
            this.isDrawingInk = false;
            this._pcMainStrokeFairer = null;
            this._hasSceneFreeze = false;
            this.render();
          }
          this.captureSceneFreeze();
        } else {
          this._hasSceneFreeze = false;
          this._hasLiveTipPatch = false;
          if (hadSelectedGraphHandleOrCurve) {
            this._needPostStrokeSceneRefresh = true;
          }
        }

        if (typeof this._cancelPdfBoardHiResTilePending === 'function') {
          this._cancelPdfBoardHiResTilePending();
        }
        this.isDrawingInk = true;
        this.isStylusDrawing = true;
        if (this.virtualStylusEl) this.virtualStylusEl.classList.add('drawing');
        this.updateStylusPenPosition(effDownPos.x, effDownPos.y, e);
        this._lastInkScreenPos = { x: effDownPos.x, y: effDownPos.y };
        this._prevRawInkScreenPos = null;
        this._lastRawInkScreenPos = { x: effDownPos.x, y: effDownPos.y };
        this._lastMoveEventScreenPos = { x: effDownPos.x, y: effDownPos.y };
        const downTs = (typeof e.timeStamp === 'number' && e.timeStamp > 0) ? e.timeStamp : null;
        this._lastInkSampleTs = downTs;
        this._lastInkAcceptedTs = downTs;
        this._liveBezierScreenPts = [{ x: effDownPos.x, y: effDownPos.y, p: pressure }];
        this._inkHoldDetected = false;
        this._inkHoldLastScreenPos = { x: effDownPos.x, y: effDownPos.y };
        this._inkHoldTrackState = this._createInkHoldTrackState(effDownPos.x, effDownPos.y);
        this._lastSignificantMoveTime = Date.now();

        const useCoveredBoardLayer = Boolean(this.isGraphCovered && !this.pdfPageBoardData);
        const strokeTarget = useCoveredBoardLayer ? 'board' : 'graph';
        const isGraphTarget = !useCoveredBoardLayer;

        const effM = (effDownPos === pos) ? m : this.screenToMath(effDownPos.x, effDownPos.y);
        const bPt0 = this.screenToBoard(effDownPos.x, effDownPos.y);
        const recT0 = this.isAudioRecording ? this.getAudioRecordElapsedMs() : undefined;
        if (recT0 !== undefined || this._isCapturingLiveBroadcastNow()) {
          this.recordAudioCursorPoint(effDownPos.x, effDownPos.y, this.currentInkColor, true, {
            pointerType: (e && e.pointerType) || 'mouse'
          });
        }
        this._pcMainStrokeFairer = null;
        if (!isHighlighterStroke && !isShiftLine) {
          const downInkProfile = this.getDeviceInkProfile();
          if (downInkProfile.deviceType === 'pc' && typeof this._createPcStrokeFairer === 'function') {
            const fairStep = (e.pointerType === 'pen') ? (downInkProfile.pcFairStepPen || 1.95) : (downInkProfile.pcFairStepMouse || 2.10);
            this._pcMainStrokeFairer = this._createPcStrokeFairer(fairStep);
            this._pcMainStrokeFairer.start(effDownPos.x, effDownPos.y, pressure, recT0);
          }
        }
        this.currentInkStroke = {
          id: 'ink_' + Date.now() + '_' + Math.random().toString(36).substr(2, 5),
          tool: this.activeInkTool,
          penStyle: isHighlighterStroke ? 'ballpen' : (this.inkPenStyle || 'ballpen'),
          softBlur: 0,
          _hasHwP: hasRealHardwarePressure,
          target: strokeTarget,
          onPdfBoard: Boolean(this.pdfPageBoardData && isGraphTarget),
          color: this.currentInkColor,
          size: isHighlighterStroke ? parseFloat(((this.currentHighlighterSize || 16) / 2.6).toFixed(2)) : this.currentInkSize,
          highlighterSize: isHighlighterStroke ? (this.currentHighlighterSize || 16) : undefined,
          zoom: this.zoomLevel,
          pdfUnitScale: (this.pdfPageBoardData && isGraphTarget && typeof this.getCurrentMathUnitScale === 'function')
            ? Number(this.getCurrentMathUnitScale().toFixed(4))
            : undefined,
          boardZoom: this.boardZoom || 1.0,
          isHighlighter: isHighlighterStroke,
          isDashed: isDashedStroke ? true : undefined,
          tStart: recT0,
          tEnd: recT0,
          points: isGraphTarget
            ? [{ x: effM.x, y: effM.y, p: pressure, t: recT0 }]
            : [{ x: bPt0.x, y: bPt0.y, p: pressure, t: recT0 }]
        };
        try {
          Object.defineProperty(this.currentInkStroke, '_ptTimes', {
            value: [(typeof performance !== 'undefined' && typeof performance.now === 'function') ? performance.now() : Date.now()],
            writable: true,
            configurable: true,
            enumerable: false
          });
        } catch (_) { }
        this.inkStrokes.push(this.currentInkStroke);
        if (isShiftLine) {
          const startCoord = isGraphTarget ? { x: effM.x, y: effM.y } : { x: bPt0.x, y: bPt0.y };
          const shiftShapeP = this._initShiftLinePressure(
            this.currentInkStroke,
            e,
            effDownPos.x,
            effDownPos.y,
            hasRealHardwarePressure
          );
          this._inkHoldDetected = true;
          this._shiftLineStartScreen = { x: effDownPos.x, y: effDownPos.y };
          this._quickShapeLastScreen = { x: effDownPos.x, y: effDownPos.y };
          this._quickShapeRawMoveScreen = { x: pos.x, y: pos.y };
          this.currentInkStroke._isShiftLine = true;
          if (activeQuickShape) {
            this.currentInkStroke._isQuickShapeStroke = true;
            this.currentInkStroke._instantShapeType = activeQuickShape;
          }
          this.currentInkStroke.isShape = true;
          this.currentInkStroke.shapePressure = shiftShapeP;
          const liveT0 = this._getLiveCaptureClockMs();
          if (recT0 !== undefined) {
            this.currentInkStroke.shapeSnapAt = recT0;
          }
          if (liveT0 !== null) {
            this._setLiveNonEnumProp(this.currentInkStroke, '_liveShapeSnapAt', liveT0);
          }
          if (activeQuickShape && typeof this._computeInstantMainShape === 'function') {
            const initShape = this._computeInstantMainShape(
              activeQuickShape,
              this._shiftLineStartScreen,
              this._shiftLineStartScreen,
              !isGraphTarget,
              isShiftNow,
              isCtrlNow,
              shiftShapeP,
              null,
              Boolean(this._activeShapeStartSnap),
              isAltNow
            );
            if (initShape && recT0 !== undefined) {
              initShape.endTrack = [{
                t: Math.round(recT0),
                x: startCoord.x,
                y: startCoord.y,
                q: activeQuickShape
              }];
            }
            if (initShape && liveT0 !== null) {
              this._setLiveNonEnumProp(this.currentInkStroke, '_liveEndTrack', [{
                lt: liveT0,
                x: startCoord.x,
                y: startCoord.y,
                q: activeQuickShape
              }]);
            }
            this.currentInkStroke.shape = initShape;
          } else {
            this.currentInkStroke.shape = {
              type: 'line',
              start: { x: startCoord.x, y: startCoord.y },
              end: { x: startCoord.x, y: startCoord.y },
              snapped: null,
              p: shiftShapeP
            };
          }
          this.render();
          return;
        }
        this._startInkHoldTimer();
        if (isHighlighterStroke || isDashedStroke) {
          this.render();
        } else if (typeof this.drawLiveEntryCap === 'function' && this._liveBezierScreenPts && this._liveBezierScreenPts[0]) {
          this.drawLiveEntryCap(this._liveBezierScreenPts[0], this.currentInkStroke);
        }
        if (
          typeof this.canStartQuickDonutHold === 'function' &&
          this.canStartQuickDonutHold(e, { pos, isFingerOrPalmTouch, isMouseNonPrimary, isStylusEraser })
        ) {
          this.startQuickDonutHoldWatch(e, pos);
        }
        return;
      }


      // [🔤 캔버스 자유 수식 텍스트 & 수선 라벨: 인라인 편집 중 바깥 클릭 시 커밋]
      if (this.activeEditingLabel) {
        const inputRect = this.dropLineInputEl ? this.dropLineInputEl.getBoundingClientRect() : null;
        const eX = e.touches ? e.touches[0].clientX : e.clientX;
        const eY = e.touches ? e.touches[0].clientY : e.clientY;
        if (!inputRect || eX < inputRect.left || eX > inputRect.right || eY < inputRect.top || eY > inputRect.bottom) {
          this.commitEditingDropLineLabel();
        }
      }
      if (this.activeEditingTextId) {
        const inputRect = this.canvasTextInputEl ? this.canvasTextInputEl.getBoundingClientRect() : null;
        const eX = e.touches ? e.touches[0].clientX : e.clientX;
        const eY = e.touches ? e.touches[0].clientY : e.clientY;
        if (!inputRect || eX < inputRect.left || eX > inputRect.right || eY < inputRect.top || eY > inputRect.bottom) {
          this.commitEditingTextLabel();
        }
      }

      // [🔤 캔버스 자유 수식 텍스트 라벨: 클릭, 더블클릭 수정, ✕ 삭제, 드래그 이동]
      const hitText = (!this.isGraphCovered && !isMouseNonPrimary && (!this.isInkMode || this.activeInkTool === 'select' || this.isTextToolMode))
        ? this.hitTestTextLabel(pos)
        : null;
      if (hitText) {
        if (hitText.isClose) {
          this.removeTextLabel(hitText.id);
          return;
        }
        const now = Date.now();
        const dblTapWindow = isTouch ? 420 : 340;
        if (now - this.lastTextClickTime < dblTapWindow && this.selectedTextLabelId === hitText.id) {
          // 더블클릭 -> 인라인 텍스트 편집 진입!
          if (e.preventDefault) e.preventDefault();
          this.startEditingTextLabel(hitText.id, hitText.screenPos);
          return;
        }
        this.lastTextClickTime = now;
        this.selectedTextLabelId = hitText.id;
        const selItem = this.textLabels.find(t => t.id === hitText.id);
        if (selItem && selItem.fontSize) {
          const slText = document.getElementById('sliderTextLabelSize');
          const lblText = document.getElementById('lblTextLabelSize');
          if (slText) slText.value = selItem.fontSize;
          if (lblText) lblText.textContent = `${selItem.fontSize}`;
        }

        // 드래그 이동 시작
        this._preDragState = this.getHistorySnapshot();
        this.isDraggingTextLabel = true;
        this.draggedTextLabelId = hitText.id;
        this._textDragStartScreen = { x: pos.x, y: pos.y, threshold: isTouch ? 6 : 3 };
        this._textDragMoved = false;
        const m = this.screenToMath(pos.x, pos.y);
        const item = this.textLabels.find(t => t.id === hitText.id);
        if (item) {
          this.draggedTextOffset = { dx: item.mathX - m.x, dy: item.mathY - m.y };
        }
        this.render();
        return;
      }

      const m = this.screenToMath(pos.x, pos.y);
      const handleHitDist = isTouch ? 30 : 20;
      let hitHandleIdx = null;

      // 1. 현재 활성 그래프의 핸들 터치 여부 우선 확인 (그래프가 선택되어 활성화된 상태에서만 조작!)
      if (canManipulateHandles && this.isCurveSelected && this.activeGraph && this.activeGraph.handles) {
        this.activeGraph.handles.forEach((h, idx) => {
          if (h.hidden) return;
          const wp = this.engine.getHandleWorldPos(this.activeGraph, h);
          const s = this.mathToScreen(wp.x, wp.y);
          const dist = Math.hypot(s.x - pos.x, s.y - pos.y);
          if (dist <= handleHitDist) {
            hitHandleIdx = idx;
          }
        });
      }

      // 2. 핸들을 터치하지 않았다면, 캔버스 위의 모든 곡선 몸통 히트 검사
      let hitCurveIdx = null;
      if (hitHandleIdx === null) {
        hitCurveIdx = this.hitTestAllCurves(pos, isTouch);
      }

      // 3. 핸들과 곡선이 안 잡혔고 뷰파인더가 켜져 있다면, 뷰파인더 코너 히트 검사 (화면 크기 조절)
      let hitVfCorner = false;
      if (this.useViewfinder && hitHandleIdx === null && hitCurveIdx === null) {
        const vfRect = this.getVfScreenRect();
        const corners = [
          { type: 'tl', x: vfRect.x, y: vfRect.y },
          { type: 'tr', x: vfRect.x + vfRect.w, y: vfRect.y },
          { type: 'bl', x: vfRect.x, y: vfRect.y + vfRect.h },
          { type: 'br', x: vfRect.x + vfRect.w, y: vfRect.y + vfRect.h }
        ];
        for (const c of corners) {
          if (Math.hypot(pos.x - c.x, pos.y - c.y) <= 22) {
            hitVfCorner = true;
            this.isResizingVf = true;
            this.vfResizeStart = {
              startX: pos.x,
              startY: pos.y,
              startW: this.vfScreenW,
              corner: c.type
            };
            break;
          }
        }
      }

      const downPTypeGen = (e && e.pointerType) ? e.pointerType : (e && e.touches ? 'touch' : 'mouse');
      this.downInfo = { x: pos.x, y: pos.y, hitHandleIdx, hitCurveIdx, hitVfCorner, pointerType: downPTypeGen };

      // [✂️ 구간 분할 인터랙션은 상단 최우선 블록에서 완벽 처리됨]

      // 다른 요소 클릭 시 분할선 선택 해제
      this.selectedPwBoundaryIdx = null;

      if (hitHandleIdx !== null) {
        // 활성 그래프의 핸들 드래그 (형태 변형)
        ensurePreDragState();
        this.draggedHandleIdx = hitHandleIdx;
        this._dragHandleFoldSigns = (this.activeGraph && Array.isArray(this.activeGraph.handles))
          ? this.engine.captureHandleFoldSigns(this.activeGraph, this.activeGraph.handles[hitHandleIdx])
          : null;
        this.isCurveSelected = true; // [대표님 규칙]: 핸들 조작 중에도 그래프 조작 상태 완벽 유지!
        this.canvas.style.cursor = 'pointer';
      } else if (hitCurveIdx !== null) {
        // [다중 그래프 선택 & 평행이동 분리 (구간 잠금 시 즉시 전체 통째 평행이동)]
        const isPwGroupDrag = Boolean(this.usePiecewise && this.isPiecewiseLocked && this.graphs[hitCurveIdx] && !this.graphs[hitCurveIdx].isIndependent);
        const isAlreadySelected = isPwGroupDrag || (this.isCurveSelected && this.activeGraphIdx === hitCurveIdx);
        if (isAlreadySelected) {
          ensurePreDragState();
        }
        this.activeGraphIdx = hitCurveIdx;
        this.isCurveSelected = true;
        this.selectedHandleIdx = null;
        // 🌟 [대표님 핵심 기획: 프리징 깨우기 vs 조작 상태 즉각 무빙] 🌟
        this.isDraggingCurve = isAlreadySelected;
        this._curveDragEligible = isAlreadySelected;
        if (isAlreadySelected) {
          this.canvas.style.cursor = 'move';
        }
        this.curveDragStart = { mx: m.x, my: m.y, startScreenX: pos.x, startScreenY: pos.y };
        this.curveHandlesSnapshot = (this.activeGraph.handles || []).map(h => ({ ...h }));
        this.curveFreezeStart = {
          ox: (this.activeGraph.freezeOffset && typeof this.activeGraph.freezeOffset.x === 'number') ? this.activeGraph.freezeOffset.x : 0,
          oy: (this.activeGraph.freezeOffset && typeof this.activeGraph.freezeOffset.y === 'number') ? this.activeGraph.freezeOffset.y : 0
        };
        if (isPwGroupDrag) {
          this._pwGroupBoundariesSnapshot = [...(this.piecewiseBoundaries || [])];
          this._pwGroupGraphsSnapshot = this.graphs.map(gItem => ({
            handles: (gItem.handles || []).map(h => ({ ...h })),
            ox: (gItem.freezeOffset && typeof gItem.freezeOffset.x === 'number') ? gItem.freezeOffset.x : 0,
            oy: (gItem.freezeOffset && typeof gItem.freezeOffset.y === 'number') ? gItem.freezeOffset.y : 0
          }));
        } else {
          this._pwGroupBoundariesSnapshot = null;
          this._pwGroupGraphsSnapshot = null;
        }

        // 🚀 [초고속 최적화]: 드래그 중 반복 계산 방지용 특징점(극점·변곡점·점근선) 1회 사전 캐싱
        const snapshotGraph = {
          ...this.activeGraph,
          handles: this.curveHandlesSnapshot,
          isTransposedYX: Boolean(this.activeGraph.isTransposedYX)
        };
        this.curveFeatsSnapshot = this.getGraphFeaturePoints(snapshotGraph);

        const partner = this.getLinkedPartner(this.activeGraph);
        if (partner) {
          this.partnerHandlesSnapshot = (partner.handles || []).map(h => ({ ...h }));
          this.partnerFreezeStart = {
            ox: (partner.freezeOffset && typeof partner.freezeOffset.x === 'number') ? partner.freezeOffset.x : 0,
            oy: (partner.freezeOffset && typeof partner.freezeOffset.y === 'number') ? partner.freezeOffset.y : 0
          };
        } else {
          this.partnerHandlesSnapshot = null;
          this.partnerFreezeStart = null;
        }

        this.syncControls();
        this.renderLayerList();
        this.renderFuncList();
        this.render();
      } else if (hitVfCorner) {
        // 뷰파인더 코너 조절 상태
        ensurePreDragState();
        this.isCurveSelected = false;
        this.selectedHandleIdx = null;
      } else {
        // 🌟 [대표님 핵심 기획]:
        // 누르는 순간(pointerdown)이나 손날/손가락(touch) 접촉, 화면 드래그 이동 중에는 핸들러를 절대 끄지 않음!
        // 오직 펜슬(pen)이나 마우스(mouse)로 빈 공간을 이동 없이 '툭' 건드리고 뗐을 때(handleUp)만 핸들러 해제!
        if (this.isGraphCovered && !this.pdfPageBoardData) {
          this.isBoardPanning = true;
          this.boardPanStart = { x: pos.x - (this.boardPanX || 0), y: pos.y - (this.boardPanY || 0) };
          this.canvas.style.cursor = 'move';
        } else {
          this.isPanning = true;
          this.panStart = { x: pos.x - this.panX, y: pos.y - this.panY };
          this.canvas.style.cursor = 'move';
        }
      }
    };

    const handleMove = (e) => {
      this._lastPointerEvent = e;
      // 🛡️ [포인터 상태 자가 치유 가드]: 카드나 툴바 위로 획이 지나가며 pointerup이 누락되어 마우스 버튼을 뗐는데도(e.buttons === 0)
      // 드로잉/패닝 상태가 고착되는 현상, 우클릭을 누른 채 좌클릭만 뗐을 때((e.buttons & 1) === 0) 선이 계속 그어지는 현상,
      // 및 창 밖에서 스타일러스 펜(pen)을 뗀 뒤 공중 호버로 돌아왔을 때 유령선이 따라다니는 현상을 0.00ms 만에 자동 감지하여 즉시 해제!
      const hasActivePrimaryOp = this._hasActiveCanvasPrimaryInteraction();
      const isReleasedPenHoverEvt = Boolean(
        e &&
        e.isTrusted !== false &&
        e.pointerType === 'pen' &&
        this._activeDrawingPointerType === 'pen' &&
        this._activePenHadContactSignal &&
        (this._activeDrawingPointerId === null || this._activeDrawingPointerId === undefined || e.pointerId === this._activeDrawingPointerId) &&
        typeof e.buttons === 'number' &&
        e.buttons === 0 &&
        !(typeof e.pressure === 'number' && e.pressure > 0)
      );
      if (
        isReleasedPenHoverEvt &&
        (hasActivePrimaryOp || this.isPanning || this.isBoardPanning || this._tappingBoardSticker)
      ) {
        this.isPointerDownOnCanvas = false;
        this._activeDrawingPointerId = null;
        this._activeDrawingPointerType = null;
        this._activePenHadContactSignal = false;
        handleUp({ type: 'pointercancel', pointerType: 'pen', clientX: 0, clientY: 0 });
        return;
      }
      const isMouseMoveEvt = Boolean(
        e &&
        e.isTrusted !== false &&
        this._activeDrawingPointerType !== 'pen' &&
        this._activeDrawingPointerType !== 'touch' &&
        (e.pointerType === 'mouse' || (!e.pointerType && !e.touches)) &&
        typeof e.buttons === 'number'
      );
      if (
        isMouseMoveEvt &&
        (
          (e.buttons === 0 && (hasActivePrimaryOp || this.isPanning || this.isBoardPanning)) ||
          ((e.buttons & 1) === 0 && hasActivePrimaryOp && !this._isTemporaryStylusEraser)
        )
      ) {
        this.isPointerDownOnCanvas = false;
        this._activeDrawingPointerId = null;
        this._activeDrawingPointerType = null;
        this._activePenHadContactSignal = false;
        handleUp(e);
        if (e.buttons !== 0) return;
      }
      const pos = getPos(e);
      if (typeof this.notifyQuickDonutPointerMove === 'function' && this.notifyQuickDonutPointerMove(e, pos)) {
        return;
      }

      // 🌟 [✂️ PDF 문제 스샷 후 그래프 모드 진입 드래그 중: 자동 스크롤/패닝 없이 한 화면에서 안정적 캡처] 🌟
      if (this.isPdfToGraphCropMode) {
        if (this.virtualStylusEl) this.virtualStylusEl.style.display = 'none';
        if (this.canvas) this.canvas.style.cursor = 'crosshair';
        if (this.isPdfToGraphCropDragging && this.pdfToGraphCropStart) {
          const dragBox = document.getElementById('graphSnapDragBox');
          if (dragBox) {
            const x = Math.min(this.pdfToGraphCropStart.x, pos.x);
            const y = Math.min(this.pdfToGraphCropStart.y, pos.y);
            const w = Math.abs(pos.x - this.pdfToGraphCropStart.x);
            const h = Math.abs(pos.y - this.pdfToGraphCropStart.y);
            dragBox.style.left = `${x}px`;
            dragBox.style.top = `${y}px`;
            dragBox.style.width = `${w}px`;
            dragBox.style.height = `${h}px`;
          }
          const vw = Math.max(1, this.screenWidth || window.innerWidth || 1);
          const vh = Math.max(1, this.screenHeight || window.innerHeight || 1);
          const curMath = this.screenToMath(pos.x, pos.y);
          this._activeSnapDragRect = {
            x1: Math.round(this.pdfToGraphCropStart.x * 10) / 10,
            y1: Math.round(this.pdfToGraphCropStart.y * 10) / 10,
            x2: Math.round(pos.x * 10) / 10,
            y2: Math.round(pos.y * 10) / 10,
            nx1: +(this.pdfToGraphCropStart.x / vw).toFixed(4),
            ny1: +(this.pdfToGraphCropStart.y / vh).toFixed(4),
            nx2: +(pos.x / vw).toFixed(4),
            ny2: +(pos.y / vh).toFixed(4),
            mx1: +(typeof this.pdfToGraphCropStart.mathX === 'number' ? this.pdfToGraphCropStart.mathX : curMath.x).toFixed(4),
            my1: +(typeof this.pdfToGraphCropStart.mathY === 'number' ? this.pdfToGraphCropStart.mathY : curMath.y).toFixed(4),
            mx2: +curMath.x.toFixed(4),
            my2: +curMath.y.toFixed(4),
            isPdfCrop: true
          };
          if ((this.isAudioRecording || this.isLiveBroadcasting)) {
            this._recordAudioWorkspaceStateIfNeeded(false);
          }
        }
        return;
      }
      // 🌟 [📦 그래프 보관 드래그 모드: 십자(+) 포인터 고정 & 가상 펜 숨김] 🌟
      if (this.isGraphSnapMode) {
        if (this.virtualStylusEl) this.virtualStylusEl.style.display = 'none';
        if (this.canvas) this.canvas.style.cursor = 'crosshair';
        if (this.isGraphSnapDragging && this.graphSnapStart) {
          const dragBox = document.getElementById('graphSnapDragBox');
          if (dragBox) {
            const x = Math.min(this.graphSnapStart.x, pos.x);
            const y = Math.min(this.graphSnapStart.y, pos.y);
            const w = Math.abs(pos.x - this.graphSnapStart.x);
            const h = Math.abs(pos.y - this.graphSnapStart.y);
            dragBox.style.left = `${x}px`;
            dragBox.style.top = `${y}px`;
            dragBox.style.width = `${w}px`;
            dragBox.style.height = `${h}px`;
          }
          const vw = Math.max(1, this.screenWidth || window.innerWidth || 1);
          const vh = Math.max(1, this.screenHeight || window.innerHeight || 1);
          const curMath = this.screenToMath(pos.x, pos.y);
          this._activeSnapDragRect = {
            x1: Math.round(this.graphSnapStart.x * 10) / 10,
            y1: Math.round(this.graphSnapStart.y * 10) / 10,
            x2: Math.round(pos.x * 10) / 10,
            y2: Math.round(pos.y * 10) / 10,
            nx1: +(this.graphSnapStart.x / vw).toFixed(4),
            ny1: +(this.graphSnapStart.y / vh).toFixed(4),
            nx2: +(pos.x / vw).toFixed(4),
            ny2: +(pos.y / vh).toFixed(4),
            mx1: +(typeof this.graphSnapStart.mathX === 'number' ? this.graphSnapStart.mathX : curMath.x).toFixed(4),
            my1: +(typeof this.graphSnapStart.mathY === 'number' ? this.graphSnapStart.mathY : curMath.y).toFixed(4),
            mx2: +curMath.x.toFixed(4),
            my2: +curMath.y.toFixed(4),
            isPdfCrop: false
          };
          if ((this.isAudioRecording || this.isLiveBroadcasting)) {
            this._recordAudioWorkspaceStateIfNeeded(false);
          }
        }
        return;
      }

      if (this._tappingBoardSticker) {
        if (Math.hypot(pos.x - this._tappingBoardSticker.startX, pos.y - this._tappingBoardSticker.startY) > 10) {
          this._tappingBoardSticker.moved = true;
        }
        return;
      }
      if (this.isDrawingSticker && this.stickerDraftStart) {
        this.stickerDraftCurrent = { x: pos.x, y: pos.y };
        if ((this.isAudioRecording || this.isLiveBroadcasting)) {
          this._recordAudioWorkspaceStateIfNeeded(false);
        }
        this.requestRender();
        return;
      }

      // 🌟 [필기 모드 가상 스타일러스 펜]: 랙 없는 144Hz 초고속 포인터 추종 (메뉴 위에서는 자동 숨김)
      if (this.isInkMode) {
        this.updateStylusPenPosition(pos.x, pos.y, e);
      }

      // 🌟 [초기 화면 / 캔버스 패닝 0.00ms 초고속 패스트패스]:
      // 단, 펜슬 필기 중(isDrawingInk)일 때는 절대 패닝이 필기를 가로채지 못하도록 최우선 보호!
      if (!this.isDrawingInk && !this._isTemporaryStylusEraser) {
        if (this.isPanning && this.panStart) {
          if (this.canvas.style.cursor !== 'move') {
            this.canvas.style.cursor = 'move';
          }
          if (this.inkStrokes && this.inkStrokes.length > 0) {
            this._inkBakeDirty = true;
          }
          this.panX = pos.x - this.panStart.x;
          this.panY = pos.y - this.panStart.y;
          this.snapActiveX = false;
          this.snapActiveY = false;
          this.requestRender();
          return;
        }

        if (this.isBoardPanning && this.boardPanStart) {
          if (this.canvas.style.cursor !== 'move') {
            this.canvas.style.cursor = 'move';
          }
          this.boardPanX = Math.round(pos.x - this.boardPanStart.x);
          this.boardPanY = Math.round(pos.y - this.boardPanStart.y);
          this._inkBakeDirty = true;
          this.requestRender();
          return;
        }
      }

      // 🌟 [🔤 캔버스 자유 수식 텍스트 라벨 실시간 드래그 이동 최우선 패스트패스]
      if (this.isDraggingTextLabel && this.draggedTextLabelId) {
        if (!this._textDragMoved && this._textDragStartScreen) {
          const dragDist = Math.hypot(pos.x - this._textDragStartScreen.x, pos.y - this._textDragStartScreen.y);
          if (dragDist < (this._textDragStartScreen.threshold || 3)) {
            return;
          }
          this._textDragMoved = true;
        }
        this.lastTextClickTime = 0;
        this.canvas.style.cursor = 'move';
        const m = this.screenToMath(pos.x, pos.y);
        const item = this.textLabels.find(t => t.id === this.draggedTextLabelId);
        if (item) {
          item.mathX = m.x + this.draggedTextOffset.dx;
          item.mathY = m.y + this.draggedTextOffset.dy;
        }
        if ((this.isAudioRecording || this.isLiveBroadcasting) && typeof this._recordAudioWorkspaceStateIfNeeded === 'function') {
          this._recordAudioWorkspaceStateIfNeeded(false);
        }
        this.requestRender();
        return;
      }

      // 🌟 [컴팩트 스테이지 리사이즈 및 이동 실시간 드래그 처리] 🌟
      if (this.isResizingStage && this.stageDragStart) {
        const stage = this.getCompactGraphStage();
        const dx = pos.x - this.stageDragStart.startX;
        const dy = pos.y - this.stageDragStart.startY;

        let newW = this.stageDragStart.initW + dx;
        let newH = this.stageDragStart.initH + dy;

        // [대표님 기획]: 꼭 정사각형에 국한되지 않고 가로길게 / 세로길게 자유 비율 지원! (Shift 누르면 1:1 비례 고정)
        if (e.shiftKey) {
          const maxDelta = Math.max(dx, dy);
          newW = this.stageDragStart.initW + maxDelta;
          newH = this.stageDragStart.initH + maxDelta;
        }

        const bPanX = this.boardPanX || 0;
        const bPanY = this.boardPanY || 0;
        stage.w = Math.max(160, Math.min(this.screenWidth - (stage.x + bPanX) - 10, newW));
        stage.h = Math.max(140, Math.min(this.screenHeight - (stage.y + bPanY) - 10, newH));
        this.canvas.style.cursor = 'nwse-resize';
        this.requestRender();
        return;
      }

      if (this.isMovingStage && this.stageDragStart) {
        const stage = this.getCompactGraphStage();
        const dx = pos.x - this.stageDragStart.startX;
        const dy = pos.y - this.stageDragStart.startY;

        const bPanX = this.boardPanX || 0;
        const bPanY = this.boardPanY || 0;
        stage.x = Math.max(16 - bPanX, Math.min(this.screenWidth - stage.w - 10 - bPanX, this.stageDragStart.initX + dx));
        stage.y = Math.max(40 - bPanY, Math.min(this.screenHeight - stage.h - 10 - bPanY, this.stageDragStart.initY + dy));

        // 스테이지 이동 시 원점(그래프)도 함께 자연스럽게 연동 이동!
        this.panX = Math.round(this.stageDragStart.initPanX + dx);
        this.panY = Math.round(this.stageDragStart.initPanY + dy);
        this._inkBakeDirty = true;
        this.canvas.style.cursor = 'move';
        this.requestRender();
        return;
      }

      // [🪢 올가미(Lasso) 툴 인터랙션]
      if (this.isInkMode && this.activeInkTool === 'lasso') {
        // -1. 하단 회전 노브 드래그로 선택된 필기·도형·수식 자유 회전 (+ 스마트 각도 자석 스냅 · VSync 1회 병합)!
        if (this.isRotatingLassoSelection && this.lassoRotateStart) {
          this._pendingLassoMove = {
            mode: 'rotate',
            x: pos.x,
            y: pos.y,
            shiftKey: Boolean(e && e.shiftKey)
          };
          this.requestRender();
          return;
        }

        // 0. 모서리 핸들 드래그로 선택된 필기·도형·수식 비율 크기 조절 (VSync 1회 병합)!
        if (this.isResizingLassoSelection && this.lassoResizeStart) {
          this._pendingLassoMove = {
            mode: 'resize',
            x: pos.x,
            y: pos.y,
            shiftKey: Boolean(e && e.shiftKey)
          };
          this.requestRender();
          return;
        }

        // 1. 선택된 필기 및 점선 루프 실시간 드래그 이동 (VSync 1회 병합 & O(1) 바운딩박스 이동)!
        if (this.isDraggingLassoSelection && this.lassoDragStart) {
          this._pendingLassoMove = {
            mode: 'drag',
            x: pos.x,
            y: pos.y,
            shiftKey: false
          };
          this.requestRender();
          return;
        }

        // 2. 올가미 점선 루프 드로잉: 점선이 펜을 따라 실시간으로 그려짐!
        if (this.isLassoSelecting) {
          this.lassoPoints.push({ x: pos.x, y: pos.y });
          if ((this.isAudioRecording || this.isLiveBroadcasting)) {
            this._recordAudioWorkspaceStateIfNeeded(false);
          }
          this.requestRender();
          return;
        }

        // 3. 점선 루프 위 호버 시 커서 변경 (Ctrl 눌림 시 추가 선택 crosshair / 회전 노브 grab / 모서리 resize / 내부 move / 바깥 crosshair)
        this._lastLassoHoverScreenPos = { x: pos.x, y: pos.y };
        const hasSelection = (this.selectedInkStrokes && this.selectedInkStrokes.length > 0) ||
          (this.selectedTextLabels && this.selectedTextLabels.length > 0);
        if (hasSelection) {
          const isCtrlHover = Boolean((!e || e.pointerType !== 'touch') && ((e && (e.ctrlKey || e.metaKey)) || this.isCtrlPressed));
          this._syncLassoSelectionHoverCursor(pos, isCtrlHover);
        }
      }

      // 🌟 [호/곡선(B) 가운데 곡률 핸들(●) 실시간 144Hz 드래그 갱신] 🌟
      if (this._isDraggingArcEditHandle) {
        const pendingArc = (typeof this._getActivePendingArcEditStroke === 'function') ? this._getActivePendingArcEditStroke() : null;
        if (!pendingArc) {
          this._isDraggingArcEditHandle = false;
          this._hasSceneFreeze = false;
          this.requestRender();
          return;
        }
        const meta = this._ensureArcEndpointsMeta(pendingArc);
        if (meta) {
          this._lastArcHandleRawScreen = { x: pos.x, y: pos.y };
          const isBoardArc = (pendingArc.target || 'board') === 'board';
          const startScr = isBoardArc ? this.boardToScreen(meta.start.x, meta.start.y) : this.mathToScreen(meta.start.x, meta.start.y);
          const endScr = isBoardArc ? this.boardToScreen(meta.end.x, meta.end.y) : this.mathToScreen(meta.end.x, meta.end.y);
          const bypassMag = Boolean((e && e.altKey) || this.isAltPressed || this.useMagneticSnap === false);
          const prevEndTrack = pendingArc.shape && Array.isArray(pendingArc.shape.endTrack) ? pendingArc.shape.endTrack : undefined;
          const prevArcTrack = pendingArc.shape && Array.isArray(pendingArc.shape.arcTrack) ? pendingArc.shape.arcTrack : undefined;
          const prevSnapKind = this._arcEditSnapKind || 'line';

          const arcRes = this._computeArcShapeFromScreenHandle(startScr, endScr, pos, isBoardArc, meta.p, bypassMag);
          if (arcRes && arcRes.shape) {
            if (prevEndTrack) arcRes.shape.endTrack = prevEndTrack;
            if (prevArcTrack) arcRes.shape.arcTrack = prevArcTrack;
            pendingArc.shape = arcRes.shape;
            this._arcEditSnapKind = arcRes.snapKind || 'arc';
            this._arcEditLabel = arcRes.label || '';

            if ((arcRes.snapKind === 'quarter' || arcRes.snapKind === 'semi') && prevSnapKind !== arcRes.snapKind) {
              this._triggerQuickShapeSnapPulse(
                arcRes.handleScr.x,
                arcRes.handleScr.y,
                arcRes.snapKind === 'quarter' ? 'arc_quarter' : 'arc_semi',
                '#fbbf24'
              );
            }

            const liveTArc = this._getLiveCaptureClockMs();
            if (this.isAudioRecording || liveTArc !== null) {
              const handleCoord = isBoardArc
                ? this.screenToBoard(pos.x, pos.y)
                : this.screenToMath(pos.x, pos.y);
              const altBit = bypassMag ? 1 : 0;
              if (this.isAudioRecording) {
                const recTArc = this.getAudioRecordElapsedMs();
                const rtArc = Math.round(recTArc);
                pendingArc.tEnd = recTArc;
                if (typeof pendingArc.arcEditStartAt !== 'number') {
                  pendingArc.arcEditStartAt = rtArc;
                }
                if (!Array.isArray(pendingArc.shape.arcTrack)) {
                  pendingArc.shape.arcTrack = [{ t: rtArc, x: handleCoord.x, y: handleCoord.y, a: altBit }];
                } else {
                  const atr = pendingArc.shape.arcTrack;
                  const lastAp = atr[atr.length - 1];
                  if (lastAp && atr.length >= 2 && (rtArc - lastAp.t) < 14 && (lastAp.a || 0) === altBit) {
                    lastAp.t = rtArc;
                    lastAp.x = handleCoord.x;
                    lastAp.y = handleCoord.y;
                  } else {
                    atr.push({ t: rtArc, x: handleCoord.x, y: handleCoord.y, a: altBit });
                  }
                }
              }
              if (liveTArc !== null) {
                if (typeof pendingArc._liveArcEditStartAt !== 'number') {
                  this._setLiveNonEnumProp(pendingArc, '_liveArcEditStartAt', liveTArc);
                }
                if (!Array.isArray(pendingArc._liveArcTrack)) {
                  this._setLiveNonEnumProp(pendingArc, '_liveArcTrack', [{ lt: liveTArc, x: handleCoord.x, y: handleCoord.y, a: altBit }]);
                } else {
                  const latr = pendingArc._liveArcTrack;
                  const lastLap = latr[latr.length - 1];
                  if (lastLap && latr.length >= 2 && (liveTArc - lastLap.lt) < 14 && (lastLap.a || 0) === altBit) {
                    lastLap.lt = liveTArc;
                    lastLap.x = handleCoord.x;
                    lastLap.y = handleCoord.y;
                  } else {
                    latr.push({ lt: liveTArc, x: handleCoord.x, y: handleCoord.y, a: altBit });
                  }
                }
                this._setLiveNonEnumProp(pendingArc, '_liveLastStampMs', liveTArc);
              }
              this.recordAudioCursorPoint(arcRes.handleScr.x, arcRes.handleScr.y, pendingArc.color, true, {
                pointerType: (e && e.pointerType) || 'mouse'
              });
            }
          }
        }
        this.requestRender();
        return;
      }

      // [✍️ 실시간 무한 칠판 필기 모드 인터랙션]
      if (this.isDrawingInk || this._isTemporaryStylusEraser) {
        const isStylusEraser = this.isStylusEraserEvent(e) || this._isTemporaryStylusEraser;
        if (this.activeInkTool === 'eraser' || isStylusEraser) {
          const prevEraserPos = this._lastEraserScreenPos || null;
          this._lastEraserScreenPos = { x: pos.x, y: pos.y };
          this.eraseInkAtPoint(pos.x, pos.y, null, true, prevEraserPos);
          return;
        } else if (this.activeInkTool === 'laser' && this.currentMainLaserStroke) {
          const nowPerf = performance.now();
          const HOLD_MS = 1650;
          if (Array.isArray(this.mainLaserStrokes)) {
            this.mainLaserStrokes.forEach(st => {
              if (st && st.finished) st.finishedAt = nowPerf;
            });
          }
          const lastS = this.currentMainLaserStroke._lastScreen || pos;
          const stepD = Math.hypot(pos.x - lastS.x, pos.y - lastS.y);
          if (stepD >= 1.2) {
            const sx = lastS.x * 0.22 + pos.x * 0.78;
            const sy = lastS.y * 0.22 + pos.y * 0.78;
            this.currentMainLaserStroke._lastScreen = { x: sx, y: sy };
            const isBoardTarget = Boolean(this.currentMainLaserStroke.isBoard);
            const coord = isBoardTarget ? this.screenToBoard(sx, sy) : this.screenToMath(sx, sy);
            this.currentMainLaserStroke.points.push({ x: coord.x, y: coord.y, t: nowPerf });
            const recTMove = this.isAudioRecording ? this.getAudioRecordElapsedMs() : undefined;
            if (recTMove !== undefined) {
              if (this.currentMainLaserStroke._recLaserStroke) {
                const rls = this.currentMainLaserStroke._recLaserStroke;
                rls.tEnd = recTMove;
                rls.holdUntil = recTMove + HOLD_MS;
                rls.points.push({ x: coord.x, y: coord.y, t: recTMove });
              }
              if (Array.isArray(this.audioLaserStrokes)) {
                this.audioLaserStrokes.forEach(ls => {
                  if (ls && ls.cardKey === 'main_canvas' && typeof ls.holdUntil === 'number' && recTMove <= ls.holdUntil + 200) {
                    ls.holdUntil = recTMove + HOLD_MS;
                  }
                });
              }
              this.recordAudioCursorPoint(sx, sy, '#dc2626', true, {
                isLaser: true,
                cursorKind: 'laser',
                pointerType: (e && e.pointerType) || 'mouse'
              });
            } else if (this._isCapturingLiveBroadcastNow()) {
              this.recordAudioCursorPoint(sx, sy, '#dc2626', true, {
                isLaser: true,
                cursorKind: 'laser',
                pointerType: (e && e.pointerType) || 'mouse'
              });
            }
            this._ensureMainLaserLoop();
          }
          return;
        } else if (this.currentInkStroke) {
          // 🌟 Draw & Hold 기하 도형 인식 완료 또는 Shift/단축키 즉시 도형 상태에서 드래그 중: 동적 크기/각도 실시간 조절!
          if (this._inkHoldDetected && this.currentInkStroke.shape) {
            this._lastMoveEventScreenPos = { x: pos.x, y: pos.y };
            if (this.currentInkStroke._isShiftLine) {
              this._updateShiftLinePressure(this.currentInkStroke, e, pos.x, pos.y, (ev) => getPos(ev));
            }
            if (this.currentInkStroke._isQuickShapeStroke && this.currentInkStroke._instantShapeType && typeof this._computeInstantMainShape === 'function') {
              this._quickShapeRawMoveScreen = { x: pos.x, y: pos.y };
              const isBoardNow = (this.currentInkStroke.target || 'board') === 'board';
              const sStart = this._shiftLineStartScreen || pos;
              const isAltNow = Boolean((e && e.altKey) || this.isAltPressed);
              let effMovePos = pos;
              let snappedEndAnchor = null;
              if (!isAltNow && typeof this._findNearestQuickShapeAnchor === 'function') {
                const candEnd = this._findNearestQuickShapeAnchor(pos, e, this.currentInkStroke);
                if (candEnd && Math.hypot(candEnd.x - sStart.x, candEnd.y - sStart.y) >= 3.0) {
                  snappedEndAnchor = candEnd;
                  effMovePos = { x: candEnd.x, y: candEnd.y };
                }
              }
              const prevEndKey = this._activeShapeEndSnap ? this._activeShapeEndSnap.key : '';
              this._activeShapeEndSnap = snappedEndAnchor;
              if (snappedEndAnchor && snappedEndAnchor.key !== prevEndKey) {
                this._triggerQuickShapeSnapPulse(snappedEndAnchor.x, snappedEndAnchor.y, snappedEndAnchor.key);
              }
              this._quickShapeLastScreen = { x: effMovePos.x, y: effMovePos.y };
              const isShiftNow = Boolean((e && e.shiftKey) || this.isShiftPressed);
              const isCtrlNow = Boolean((e && (e.ctrlKey || e.metaKey)) || this.isCtrlPressed);
              const prevSnap = this.currentInkStroke.shape ? this.currentInkStroke.shape.snapped : null;
              const prevTrack = this.currentInkStroke.shape ? this.currentInkStroke.shape.endTrack : undefined;
              const liveShapeP = (typeof this.currentInkStroke.shapePressure === 'number') ? this.currentInkStroke.shapePressure : 0.5;
              const nextShape = this._computeInstantMainShape(
                this.currentInkStroke._instantShapeType,
                sStart,
                effMovePos,
                isBoardNow,
                isShiftNow,
                isCtrlNow,
                liveShapeP,
                prevSnap,
                Boolean(snappedEndAnchor),
                isAltNow
              );
              if (nextShape) {
                if (Array.isArray(prevTrack)) {
                  nextShape.endTrack = prevTrack;
                }
                this.currentInkStroke.shape = nextShape;
              }
              const liveTMove = this._getLiveCaptureClockMs();
              if (this.isAudioRecording || liveTMove !== null) {
                const curCoord = isBoardNow ? this.screenToBoard(effMovePos.x, effMovePos.y) : this.screenToMath(effMovePos.x, effMovePos.y);
                const modMask = (isShiftNow ? 1 : 0) | (isCtrlNow ? 2 : 0) | (snappedEndAnchor ? 4 : 0) | (isAltNow ? 8 : 0) | (this.useMagneticSnap === false ? 16 : 0);
                if (this.isAudioRecording) {
                  const recTMove = this.getAudioRecordElapsedMs();
                  this.currentInkStroke.tEnd = recTMove;
                  if (this.currentInkStroke.shape) {
                    const rt = Math.round(recTMove);
                    if (!Array.isArray(this.currentInkStroke.shape.endTrack)) {
                      const startCoord = isBoardNow ? this.screenToBoard(sStart.x, sStart.y) : this.screenToMath(sStart.x, sStart.y);
                      this.currentInkStroke.shape.endTrack = [
                        { t: Math.round(this.currentInkStroke.tStart || rt), x: startCoord.x, y: startCoord.y, q: this.currentInkStroke._instantShapeType },
                        { t: rt, x: curCoord.x, y: curCoord.y, m: modMask }
                      ];
                    } else {
                      const tr = this.currentInkStroke.shape.endTrack;
                      const lastEp = tr[tr.length - 1];
                      if (lastEp && tr.length >= 2 && (rt - lastEp.t) < 14 && (lastEp.m || 0) === modMask) {
                        lastEp.t = rt;
                        lastEp.x = curCoord.x;
                        lastEp.y = curCoord.y;
                      } else {
                        tr.push({ t: rt, x: curCoord.x, y: curCoord.y, m: modMask });
                      }
                    }
                  }
                }
                if (liveTMove !== null && this.currentInkStroke.shape) {
                  if (!Array.isArray(this.currentInkStroke._liveEndTrack)) {
                    const startCoordL = isBoardNow ? this.screenToBoard(sStart.x, sStart.y) : this.screenToMath(sStart.x, sStart.y);
                    const baseLt0 = typeof this.currentInkStroke._liveT0 === 'number'
                      ? this.currentInkStroke._liveT0
                      : (typeof this.currentInkStroke._liveShapeSnapAt === 'number' ? this.currentInkStroke._liveShapeSnapAt : liveTMove);
                    this._setLiveNonEnumProp(this.currentInkStroke, '_liveEndTrack', [
                      { lt: Math.round(baseLt0), x: startCoordL.x, y: startCoordL.y, q: this.currentInkStroke._instantShapeType },
                      { lt: liveTMove, x: curCoord.x, y: curCoord.y, m: modMask }
                    ]);
                  } else {
                    const ltr = this.currentInkStroke._liveEndTrack;
                    const lastLep = ltr[ltr.length - 1];
                    if (lastLep && ltr.length >= 2 && (liveTMove - lastLep.lt) < 14 && (lastLep.m || 0) === modMask) {
                      lastLep.lt = liveTMove;
                      lastLep.x = curCoord.x;
                      lastLep.y = curCoord.y;
                    } else {
                      ltr.push({ lt: liveTMove, x: curCoord.x, y: curCoord.y, m: modMask });
                    }
                  }
                  this._setLiveNonEnumProp(this.currentInkStroke, '_liveLastStampMs', liveTMove);
                }
                this.recordAudioCursorPoint(effMovePos.x, effMovePos.y, this.currentInkStroke.color, true, {
                  pointerType: (e && e.pointerType) || 'mouse'
                });
              }
              this.requestRender();
              return;
            }
            this._updateHeldShape(pos, Boolean((e && e.altKey) || this.isAltPressed));
            const liveTHoldMove = this._getLiveCaptureClockMs();
            if (this.isAudioRecording || liveTHoldMove !== null) {
              if (this.isAudioRecording) {
                const recTMove = this.getAudioRecordElapsedMs();
                this.currentInkStroke.tEnd = recTMove;
                if (this.currentInkStroke._isShiftLine && this.currentInkStroke.shape.end) {
                  const endPt = this.currentInkStroke.shape.end;
                  const recShiftP = (typeof this.currentInkStroke.shapePressure === 'number') ? this.currentInkStroke.shapePressure : 0.5;
                  this.currentInkStroke.points.push({ x: endPt.x, y: endPt.y, p: recShiftP, t: recTMove });
                } else if (this.currentInkStroke.shape.type === 'line' && this.currentInkStroke.shape.end) {
                  const endPt = this.currentInkStroke.shape.end;
                  const rt = Math.round(recTMove);
                  if (!Array.isArray(this.currentInkStroke.shape.endTrack)) {
                    this.currentInkStroke.shape.endTrack = [{ t: rt, x: endPt.x, y: endPt.y }];
                  } else {
                    const tr = this.currentInkStroke.shape.endTrack;
                    const lastEp = tr[tr.length - 1];
                    if (lastEp && tr.length >= 2 && (rt - lastEp.t) < 14) {
                      lastEp.t = rt;
                      lastEp.x = endPt.x;
                      lastEp.y = endPt.y;
                    } else {
                      tr.push({ t: rt, x: endPt.x, y: endPt.y });
                    }
                  }
                }
              }
              if (liveTHoldMove !== null) {
                if (this.currentInkStroke._isShiftLine && this.currentInkStroke.shape.end) {
                  if (!this.isAudioRecording) {
                    const endPtL = this.currentInkStroke.shape.end;
                    const shiftPL = (typeof this.currentInkStroke.shapePressure === 'number') ? this.currentInkStroke.shapePressure : 0.5;
                    this.currentInkStroke.points.push({ x: endPtL.x, y: endPtL.y, p: shiftPL });
                    if (Array.isArray(this.currentInkStroke._ptTimes)) {
                      this.currentInkStroke._ptTimes.push((typeof performance !== 'undefined' && typeof performance.now === 'function') ? performance.now() : Date.now());
                    }
                  }
                } else if (this.currentInkStroke.shape.type === 'line' && this.currentInkStroke.shape.end) {
                  const endPtL = this.currentInkStroke.shape.end;
                  if (!Array.isArray(this.currentInkStroke._liveEndTrack)) {
                    this._setLiveNonEnumProp(this.currentInkStroke, '_liveEndTrack', [{ lt: liveTHoldMove, x: endPtL.x, y: endPtL.y }]);
                  } else {
                    const ltr = this.currentInkStroke._liveEndTrack;
                    const lastLep = ltr[ltr.length - 1];
                    if (lastLep && ltr.length >= 2 && (liveTHoldMove - lastLep.lt) < 14) {
                      lastLep.lt = liveTHoldMove;
                      lastLep.x = endPtL.x;
                      lastLep.y = endPtL.y;
                    } else {
                      ltr.push({ lt: liveTHoldMove, x: endPtL.x, y: endPtL.y });
                    }
                  }
                }
                this._setLiveNonEnumProp(this.currentInkStroke, '_liveLastStampMs', liveTHoldMove);
              }
              this.recordAudioCursorPoint(pos.x, pos.y, this.currentInkStroke.color, true, {
                pointerType: (e && e.pointerType) || 'mouse'
              });
            }
            this.requestRender();
            return;
          }

          // 🌟 [홀드 감지 적응형 앵커링 & 타이머 재무장 (초단거리 데드락 차단 + 유리면 정지 떨림 흡수)]:
          this._lastMoveEventScreenPos = { x: pos.x, y: pos.y };
          if (!this._inkHoldTrackState && this._inkHoldLastScreenPos) {
            this._inkHoldTrackState = this._createInkHoldTrackState(this._inkHoldLastScreenPos.x, this._inkHoldLastScreenPos.y);
          }
          if (this._inkHoldTrackState && this._shouldResetInkHoldOnMove(this._inkHoldTrackState, pos.x, pos.y, Boolean(this._inkHoldTimer))) {
            this._inkHoldLastScreenPos = { x: pos.x, y: pos.y };
            this._lastSignificantMoveTime = Date.now();
            if (!this._inkHoldTimer) {
              this._startInkHoldTimer();
            }
          }

          // 🌟 [PC(액정타블렛·전자칠판) vs 아이패드(iPadOS WebKit) 이원화 샘플 수집 + 1차 EMA 스트림라인]:
          // - PC: 200~240Hz getCoalescedEvents() 중간 샘플 정식 수집으로 빠른 원 다각형 각짐 원천 해결
          // - 아이패드: 오염된 WebKit getCoalescedEvents()를 배제하고 단일 확정 이벤트([e]) + 역주행 차단을 적용해 원 2줄 현상 및 직선 굵기 꿀렁임 해결
          const inkProfile = this.getDeviceInkProfile();
          let events = [e];
          if (inkProfile.deviceType === 'pc' && typeof this._selectPcCoalescedEvents === 'function') {
            events = this._selectPcCoalescedEvents(e, inkProfile);
          } else if (inkProfile.useCoalescedEvents && typeof e.getCoalescedEvents === 'function') {
            const coalesced = e.getCoalescedEvents();
            if (coalesced && coalesced.length > 0) {
              events = coalesced;
            }
          }
          const minRawDist = (e.pointerType === 'pen') ? inkProfile.minRawDistPen : inkProfile.minRawDistMouse;
          const recTMove = this.isAudioRecording ? this.getAudioRecordElapsedMs() : undefined;

          let addedPoints = 0;
          let rawAcceptedOnPc = false;
          let lastRecSx = pos.x;
          let lastRecSy = pos.y;
          for (let i = 0; i < events.length; i++) {
            const ev = events[i];
            const evTs = (typeof ev.timeStamp === 'number' && ev.timeStamp > 0) ? ev.timeStamp : 0;
            if (evTs > 0) {
              if (events.length > 1 && typeof this._lastInkSampleTs === 'number' && evTs < this._lastInkSampleTs) {
                continue;
              }
              this._lastInkSampleTs = evTs;
            }
            const pPos = (ev === e && events.length === 1) ? pos : getPos(ev);

            const lastRaw = this._lastRawInkScreenPos;
            if (lastRaw) {
              const rawDist = Math.hypot(pPos.x - lastRaw.x, pPos.y - lastRaw.y);
              if (
                e.pointerType === 'pen' &&
                inkProfile.touchDownSettleDist > 0 &&
                this.currentInkStroke &&
                !this.currentInkStroke.isHighlighter &&
                Array.isArray(this.currentInkStroke.points) &&
                this.currentInkStroke.points.length === 1 &&
                rawDist < inkProfile.touchDownSettleDist
              ) {
                const rawPress0 = (typeof ev.pressure === 'number') ? ev.pressure : 0.5;
                if (rawPress0 <= 0.24 && this._liveBezierScreenPts && this._liveBezierScreenPts.length === 1) {
                  const sx0 = lastRaw.x * 0.55 + pPos.x * 0.45;
                  const sy0 = lastRaw.y * 0.55 + pPos.y * 0.45;
                  this._lastRawInkScreenPos = { x: sx0, y: sy0 };
                  this._prevRawInkScreenPos = { x: sx0, y: sy0 };
                  this._lastInkScreenPos = { x: sx0, y: sy0 };
                  this._liveBezierScreenPts[0].x = sx0;
                  this._liveBezierScreenPts[0].y = sy0;
                  const c0 = (this.currentInkStroke.target === 'graph')
                    ? this.screenToMath(sx0, sy0)
                    : this.screenToBoard(sx0, sy0);
                  this.currentInkStroke.points[0].x = c0.x;
                  this.currentInkStroke.points[0].y = c0.y;
                }
                continue;
              }
              if (rawDist < minRawDist) continue;

              const rawPressSample = (typeof ev.pressure === 'number') ? ev.pressure : 0.5;
              // 🛡️ [역주행 점프 및 펜 리프트오프 호버 스파이크 컷오프]:
              if (this._prevRawInkScreenPos) {
                const vxPrev = lastRaw.x - this._prevRawInkScreenPos.x;
                const vyPrev = lastRaw.y - this._prevRawInkScreenPos.y;
                const vxNew = pPos.x - lastRaw.x;
                const vyNew = pPos.y - lastRaw.y;
                const lenPrev = Math.hypot(vxPrev, vyPrev);
                if (lenPrev > 0.35) {
                  const cosAngle = (vxPrev * vxNew + vyPrev * vyNew) / (lenPrev * rawDist);
                  if (rawDist < inkProfile.forwardGuardMaxDist && cosAngle < inkProfile.forwardGuardMinCos) {
                    continue;
                  }
                  // 펜을 화면에서 떼는 찰나 압력이 거의 0으로 빠지며 옆/뒤로 튀는 리프트오프 삐침 차단 (PC 정상 끝획 잘림 방지)
                  const lowPressCap = (typeof inkProfile.lowPressCap === 'number')
                    ? inkProfile.lowPressCap
                    : ((inkProfile.deviceType === 'ipad') ? 0.12 : 0.07);
                  const lowPressMaxDist = (typeof inkProfile.lowPressMaxDist === 'number')
                    ? inkProfile.lowPressMaxDist
                    : ((inkProfile.deviceType === 'ipad') ? 5.0 : 3.2);
                  const lowPressMinCos = (typeof inkProfile.lowPressMinCos === 'number')
                    ? inkProfile.lowPressMinCos
                    : ((inkProfile.deviceType === 'ipad') ? 0.58 : 0.34);
                  if (lowPressCap > 0 && e.pointerType === 'pen' && rawPressSample > 0 && rawPressSample <= lowPressCap && rawDist < lowPressMaxDist && cosAngle < lowPressMinCos) {
                    continue;
                  }
                }
              }

              // ✂️ [아이패드 애플펜슬 유리면 입필 삐침(Touch-Down Hook) 1회 정밀 절제]:
              // 첫 착지 구간(p0 -> p1 <= 4.8px, 아직 캔버스에 미렌더링)이 실제 획 진행 방향(p1 -> p2)과 38° 이상(cos < 0.78) 꺾여 있으면
              // 유리면 착지 미끄러짐/틸트 수렴 오차로 생긴 p0 꼬리를 도려내고 p1을 깔끔한 새 시작점(points[0])으로 재고정!
              if (
                e.pointerType === 'pen' &&
                inkProfile.touchDownHookMaxLen > 0 &&
                this.currentInkStroke &&
                !this.currentInkStroke.isHighlighter &&
                !this.currentInkStroke._drewLiveFirstHalf &&
                !this.currentInkStroke._didTouchDownHookTrim &&
                this._liveBezierScreenPts &&
                this._liveBezierScreenPts.length === 2 &&
                Array.isArray(this.currentInkStroke.points) &&
                this.currentInkStroke.points.length === 2 &&
                rawDist >= 1.4
              ) {
                const sp0 = this._liveBezierScreenPts[0];
                const sp1 = this._liveBezierScreenPts[1];
                const v01x = sp1.x - sp0.x;
                const v01y = sp1.y - sp0.y;
                const len01 = Math.hypot(v01x, v01y);
                if (len01 > 0.25 && len01 <= inkProfile.touchDownHookMaxLen) {
                  const v12x = pPos.x - sp1.x;
                  const v12y = pPos.y - sp1.y;
                  const len12 = Math.hypot(v12x, v12y);
                  if (len12 >= 1.4) {
                    const cosHook = (v01x * v12x + v01y * v12y) / (len01 * len12);
                    if (cosHook < 0.78) {
                      this._liveBezierScreenPts[0] = sp1;
                      this._liveBezierScreenPts.pop();
                      this.currentInkStroke.points[0] = this.currentInkStroke.points[1];
                      this.currentInkStroke.points.pop();
                      if (Array.isArray(this.currentInkStroke._ptTimes) && this.currentInkStroke._ptTimes.length >= 2) {
                        this.currentInkStroke._ptTimes[0] = this.currentInkStroke._ptTimes[1];
                        this.currentInkStroke._ptTimes.pop();
                      }
                      this._lastInkScreenPos = { x: sp1.x, y: sp1.y };
                      this._prevRawInkScreenPos = { x: sp1.x, y: sp1.y };
                      try {
                        Object.defineProperty(this.currentInkStroke, '_didTouchDownHookTrim', {
                          value: true,
                          writable: true,
                          configurable: true,
                          enumerable: false
                        });
                      } catch (_) { }
                    }
                  }
                }
              }
            }
            const moveStepDist = lastRaw ? Math.hypot(pPos.x - lastRaw.x, pPos.y - lastRaw.y) : 0;
            this._prevRawInkScreenPos = lastRaw ? { x: lastRaw.x, y: lastRaw.y } : { x: pPos.x, y: pPos.y };
            this._lastRawInkScreenPos = { x: pPos.x, y: pPos.y };

            let rawPressure = 0.5;
            if (typeof ev.pressure === 'number' && ev.pressure > 0) {
              rawPressure = ev.pressure;
              if (Math.abs(rawPressure - 0.5) > 0.01) {
                this._strokeHasRealPressure = true;
              }
            }
            const curPenStyle = (this.currentInkStroke && this.currentInkStroke.penStyle) || this.inkPenStyle || 'ballpen';
            const ptCount = this.currentInkStroke && this.currentInkStroke.points ? this.currentInkStroke.points.length : 1;
            const dtMs = (evTs > 0 && typeof this._lastInkAcceptedTs === 'number' && this._lastInkAcceptedTs > 0)
              ? (evTs - this._lastInkAcceptedTs)
              : null;
            if (evTs > 0) this._lastInkAcceptedTs = evTs;
            const pressure = this.computeDynamicStrokePressure(
              rawPressure,
              this._strokeHasRealPressure,
              moveStepDist,
              curPenStyle,
              this._lastPressure,
              ptCount,
              0,
              dtMs
            );
            this._lastPressure = pressure;

            if (!this._liveBezierScreenPts) {
              this._liveBezierScreenPts = [];
            }

            // 🌟 [PC 전용 무수축 2차 곡선 다림질 (Savitzky-Golay Streaming Fairer) — 아이패드 경로 100% 무수정 격리]:
            if (inkProfile.deviceType === 'pc' && !this.currentInkStroke.isHighlighter && this._pcMainStrokeFairer) {
              if (!rawAcceptedOnPc) {
                rawAcceptedOnPc = true;
                this._restoreLiveTipPatch();
              }
              const readyPts = this._pcMainStrokeFairer.pushRaw(pPos.x, pPos.y, pressure, recTMove);
              const pcPtNow = (typeof performance !== 'undefined' && typeof performance.now === 'function') ? performance.now() : Date.now();
              for (let k = 0; k < readyPts.length; k++) {
                const fPt = readyPts[k];
                this._lastInkScreenPos = { x: fPt.x, y: fPt.y };
                lastRecSx = fPt.x;
                lastRecSy = fPt.y;
                if (this.currentInkStroke.target === 'graph') {
                  const m = this.screenToMath(fPt.x, fPt.y);
                  this.currentInkStroke.points.push({ x: m.x, y: m.y, p: fPt.p, t: fPt.t });
                } else {
                  const bPt = this.screenToBoard(fPt.x, fPt.y);
                  this.currentInkStroke.points.push({ x: bPt.x, y: bPt.y, p: fPt.p, t: fPt.t });
                }
                if (Array.isArray(this.currentInkStroke._ptTimes)) this.currentInkStroke._ptTimes.push(pcPtNow);
                addedPoints++;
                this._liveBezierScreenPts.push({ x: fPt.x, y: fPt.y, p: fPt.p });
                this.drawLiveBezierStep(this._liveBezierScreenPts, this.currentInkStroke, false);
              }
              continue;
            }

            let sx = pPos.x;
            let sy = pPos.y;
            const liveLen = this._liveBezierScreenPts.length;

            // 🌟 [아이패드(iPadOS WebKit) 1차 EMA 스트림라인 그대로 보존]:
            if (!this.currentInkStroke.isHighlighter && liveLen >= 1) {
              const pPrev = this._liveBezierScreenPts[liveLen - 1];
              const stepD = Math.hypot(pPos.x - pPrev.x, pPos.y - pPrev.y);
              const weight = inkProfile.streamlineWeight * Math.max(0, 1 - stepD / inkProfile.streamlineDecayDist);
              if (weight > 0.005) {
                sx = pPos.x * (1 - weight) + pPrev.x * weight;
                sy = pPos.y * (1 - weight) + pPrev.y * weight;
              }
            }
            this._lastInkScreenPos = { x: sx, y: sy };
            lastRecSx = sx;
            lastRecSy = sy;

            if (this.currentInkStroke.target === 'graph') {
              const m = this.screenToMath(sx, sy);
              this.currentInkStroke.points.push({ x: m.x, y: m.y, p: pressure, t: recTMove });
            } else {
              const bPt = this.screenToBoard(sx, sy);
              this.currentInkStroke.points.push({ x: bPt.x, y: bPt.y, p: pressure, t: recTMove });
            }
            if (Array.isArray(this.currentInkStroke._ptTimes)) {
              this.currentInkStroke._ptTimes.push((typeof performance !== 'undefined' && typeof performance.now === 'function') ? performance.now() : Date.now());
            }
            addedPoints++;

            this._liveBezierScreenPts.push({ x: sx, y: sy, p: pressure });

            if (!this.currentInkStroke.isHighlighter) {
              this.drawLiveBezierStep(this._liveBezierScreenPts, this.currentInkStroke, false);
            }
          }
          if (rawAcceptedOnPc && inkProfile.deviceType === 'pc' && !this.currentInkStroke.isHighlighter && this._pcMainStrokeFairer && typeof this._pcMainStrokeFairer.peekLiveTipPoints === 'function') {
            const tipPts = this._pcMainStrokeFairer.peekLiveTipPoints(this._lastRawInkScreenPos, this._lastPressure);
            if (tipPts && tipPts.length > 0) {
              this.drawLiveTipBridge(this._liveBezierScreenPts, tipPts, this.currentInkStroke);
            }
          }
          const capLiveMove = this._isCapturingLiveBroadcastNow();
          if ((addedPoints > 0 || rawAcceptedOnPc) && (recTMove !== undefined || capLiveMove)) {
            if (recTMove !== undefined) {
              this.currentInkStroke.tEnd = recTMove;
            }
            const curSx = addedPoints > 0 ? lastRecSx : (this._lastRawInkScreenPos ? this._lastRawInkScreenPos.x : lastRecSx);
            const curSy = addedPoints > 0 ? lastRecSy : (this._lastRawInkScreenPos ? this._lastRawInkScreenPos.y : lastRecSy);
            this.recordAudioCursorPoint(curSx, curSy, this.currentInkStroke.color, true, {
              pointerType: (e && e.pointerType) || 'mouse'
            });
          }
          // 일반 실선 펜 필기 중에는 전체 화면 재렌더링(requestRender)을 호출하지 않아 2360x1640 캔버스 복사 부하가 0.0%입니다!
          if ((addedPoints > 0 || rawAcceptedOnPc) && (this.currentInkStroke.isHighlighter || this.currentInkStroke.isDashed)) {
            this.requestRender();
          }
        }
        return;
      }

      // [🔤 캔버스 자유 수식 텍스트 라벨 실시간 드래그 이동]
      if (this.isDraggingTextLabel && this.draggedTextLabelId) {
        if (!this._textDragMoved && this._textDragStartScreen) {
          const dragDist = Math.hypot(pos.x - this._textDragStartScreen.x, pos.y - this._textDragStartScreen.y);
          if (dragDist < (this._textDragStartScreen.threshold || 3)) {
            return;
          }
          this._textDragMoved = true;
        }
        this.lastTextClickTime = 0;
        this.canvas.style.cursor = 'move';
        const m = this.screenToMath(pos.x, pos.y);
        const item = this.textLabels.find(t => t.id === this.draggedTextLabelId);
        if (item) {
          item.mathX = m.x + this.draggedTextOffset.dx;
          item.mathY = m.y + this.draggedTextOffset.dy;
        }
        if ((this.isAudioRecording || this.isLiveBroadcasting) && typeof this._recordAudioWorkspaceStateIfNeeded === 'function') {
          this._recordAudioWorkspaceStateIfNeeded(false);
        }
        this.requestRender();
        return;
      }

      // [✂️ N-구간 다중 분할선 드래그 & 교점 마그네틱 자석 스냅 🧲]
      if (this.activePwDragIdx !== null && this.piecewiseBoundaries) {
        this.canvas.style.cursor = 'ew-resize';
        const currM = this.screenToMath(pos.x, pos.y);
        let newX = currM.x;

        // 인접 분할선 간 최소 간격 유지 (순서 보존 0.25 pt)
        const idx = this.activePwDragIdx;
        const minX = idx > 0 ? this.piecewiseBoundaries[idx - 1] + 0.25 : -this.xSpan * 2;
        const maxX = idx < this.piecewiseBoundaries.length - 1 ? this.piecewiseBoundaries[idx + 1] - 0.25 : this.xSpan * 2;
        newX = Math.max(minX, Math.min(maxX, newX));

        // 교점 자동 자석 스냅 (Alt키 누르면 연속 아날로그)
        this.snappedPoints = [];
        if (!e.altKey && this.graphs.length >= 2) {
          const leftIdx = (this.piecewiseFuncMap && this.piecewiseFuncMap[idx] !== undefined) ? this.piecewiseFuncMap[idx] : 0;
          const rightIdx = (this.piecewiseFuncMap && this.piecewiseFuncMap[idx + 1] !== undefined) ? this.piecewiseFuncMap[idx + 1] : 1;
          const gLeft = this.graphs[leftIdx] || this.graphs[0];
          const gRight = this.graphs[rightIdx] || this.graphs[1];

          const roots = (gLeft && gRight && gLeft !== gRight)
            ? this.engine.findIntersections(gLeft, gRight, { xmin: -15, xmax: 15 }, null, true)
            : [];

          if (roots && roots.length > 0) {
            const effSpanX = this.xSpan / this.zoomLevel;
            const unitScaleX = this.screenWidth / (effSpanX * 2);
            const snapDistMath = 14 / unitScaleX; // 약 14px 허용치

            let closestRoot = null;
            let minDiff = Infinity;
            roots.forEach(r => {
              if (r.x >= minX && r.x <= maxX) {
                const diff = Math.abs(r.x - newX);
                if (diff < snapDistMath && diff < minDiff) {
                  minDiff = diff;
                  closestRoot = r;
                }
              }
            });

            if (closestRoot !== null) {
              newX = Number(closestRoot.x.toFixed(4));
              this.snappedPoints.push({
                x: closestRoot.x,
                y: closestRoot.y,
                isContinuity: true,
                label: '교점 스냅'
              });
            } else {
              newX = parseFloat(newX.toFixed(2));
            }
          } else {
            newX = parseFloat(newX.toFixed(2));
          }
        } else {
          newX = parseFloat(newX.toFixed(2));
        }

        this.piecewiseBoundaries[idx] = newX;
        if (idx === 0) this.pwK = newX;

        if (this.isPiecewisePeriodic && !this.isDrawerCollapsed && this.activeDrawerPanel === 'panelPiecewise' && typeof this.syncPeriodicUI === 'function') {
          this.syncPeriodicUI();
        }
        this.updatePwDescBadge();
        this.requestRender();
        return;
      }

      if (this.draggedHandleIdx !== null) {
        if (this.curveContextBar && !this.curveContextBar.classList.contains('dimmed')) {
          this.curveContextBar.classList.add('dimmed');
        }
        this.canvas.style.cursor = 'pointer';
        // 활성 그래프 핸들 개별 드래그
        let m = this.screenToMath(pos.x, pos.y);
        this.axisSnapActiveX = false;
        this.axisSnapActiveY = false;
        this.snappedPoints = [];

        // [대표님 기획: 🧲 스마트 마그네틱 자석 스냅 - 핸들 자체 및 평행이동 앵커 연동 스냅 통합!]
        if (this.useMagneticSnap && !e.altKey) {
          const effSpanY = this.ySpan / this.zoomLevel;
          const unitScale = (this.screenHeight / 2) / effSpanY;
          const snapDistMath = 11 / unitScale;
          const snapRes = this.resolveHandleMagneticSnap(
            this.activeGraph,
            this.draggedHandleIdx,
            m.x,
            m.y,
            snapDistMath,
            snapDistMath
          );
          m.x = snapRes.x;
          m.y = snapRes.y;
          this.axisSnapActiveX = snapRes.snappedX;
          this.axisSnapActiveY = snapRes.snappedY;
          this.snappedPoints = snapRes.snappedPoints;
        }

        const gAct = this.activeGraph;
        const worldParam = (gAct && gAct.isTransposedYX) ? m.y : m.x;
        const worldVal = (gAct && gAct.isTransposedYX) ? m.x : m.y;
        const baseParam = this.engine.worldXToBaseX(gAct, worldParam);
        const draggedH = (gAct && Array.isArray(gAct.handles)) ? gAct.handles[this.draggedHandleIdx] : null;
        const baseVal = this.engine.worldYToBaseYForHandle(gAct, draggedH, worldVal, this._dragHandleFoldSigns);
        this.dragActiveHandle(this.draggedHandleIdx, baseParam, baseVal, e.altKey);
        if (this.activeGraph && this.activeGraph.isAbsolute && this.activeGraph.isAbsPristine) {
          this.activeGraph.isAbsPristine = false;
          this.syncCurveContextBar();
          this.syncControls();
        }
        this.requestRender();
      } else if ((this.isDraggingCurve || (this.curveDragStart && this.curveHandlesSnapshot && this._curveDragEligible)) && this.curveHandlesSnapshot) {
        // 🌟 [대표님 핵심 기획]: 터치하자마자 미끄러지지 않도록, 이미 선택된 상태에서 6px 이상 확실히 끌었을 때만 드래그 시작!
        if (!this.isDraggingCurve && this.curveDragStart && this._curveDragEligible) {
          const dMove = Math.hypot(pos.x - (this.curveDragStart.startScreenX || pos.x), pos.y - (this.curveDragStart.startScreenY || pos.y));
          if (dMove >= 6) {
            this.isDraggingCurve = true;
            if (this.curveContextBar && !this.curveContextBar.classList.contains('dimmed')) {
              this.curveContextBar.classList.add('dimmed');
            }
          }
        }

        if (this.isDraggingCurve && this.curveDragStart) {
          this.canvas.style.cursor = 'move'; // 곡선 몸통 평행이동 십자화살표 ✥
          // 활성 곡선 통째로 평행이동!
          const currM = this.screenToMath(pos.x, pos.y);
          let deltaX = currM.x - this.curveDragStart.mx;
          let deltaY = currM.y - this.curveDragStart.my;

          this.axisSnapActiveX = false;
          this.axisSnapActiveY = false;
          this.snapActiveX = false;
          this.snapActiveY = false;
          this.snappedPoints = [];

          // [대표님 기획: 🧲 극점·변곡점·점근선 x축/y축 닿는대로 척척 달라붙는 마그네틱 스냅! (단, 구간잠금 통째 이동 및 Shift+절댓값 내부 모핑 시에는 제외)]
          const isPwGroupDragMove = Boolean(this.usePiecewise && this.isPiecewiseLocked && this.activeGraph && !this.activeGraph.isIndependent);
          const isShiftAbsMorph = Boolean(e.shiftKey && this.activeGraph && this.activeGraph.isAbsolute);
          if (this.useMagneticSnap && !e.altKey && !isPwGroupDragMove && !isShiftAbsMorph) {
            const effSpanY = this.ySpan / this.zoomLevel;
            const unitScale = (this.screenHeight / 2) / effSpanY;
            const snapDistMath = 11 / unitScale;

            // 🚀 [초고속 캐시]: 드래그 중 매 프레임 수치해석 재계산 제거
            const feats = this.curveFeatsSnapshot || this.getGraphFeaturePoints({
              ...this.activeGraph,
              handles: this.curveHandlesSnapshot,
              isTransposedYX: Boolean(this.activeGraph.isTransposedYX)
            });

            // 1. Y축 스냅 (x=0 축 스냅 — y축이 표시되어 있을 때만 반응)
            let bestCandidateX = null;
            let minDiffX = Infinity;

            if (this.showYAxis !== false) {
              const allXCandidates = [
                ...feats.pts.map(p => ({ x: p.x, label: p.label, origY: p.y })),
                ...feats.asymX.map(ax => ({ x: ax, label: '점근선', origY: 0 }))
              ];

              allXCandidates.forEach(cand => {
                const proposedX = cand.x + deltaX;
                const diff = Math.abs(proposedX - 0); // x=0 과의 거리
                if (diff < snapDistMath && diff < minDiffX) {
                  minDiffX = diff;
                  bestCandidateX = { ...cand, snapDeltaX: -cand.x };
                }
              });
            }

            if (bestCandidateX) {
              deltaX = bestCandidateX.snapDeltaX;
              this.axisSnapActiveX = true;
              this.snappedPoints.push({
                x: 0,
                y: (bestCandidateX.origY !== undefined ? bestCandidateX.origY + deltaY : 0),
                label: `${bestCandidateX.label} y축 일치`
              });
            } else if (this.useViewfinder) {
              // Y축 스냅이 안 걸렸다면 캡처영역 중앙선 스냅 검사
              let symmetryCenterXMath = this.curveHandlesSnapshot[0].x;
              const g = this.activeGraph;
              if (g.type === '2nd_quadratic' || g.type === '3rd_monotonic' || g.type === '3rd_basic_cubic' || g.type === '4th_basic_bowl') symmetryCenterXMath = this.curveHandlesSnapshot[0].x;
              else if (g.type === '3rd_normal' && this.curveHandlesSnapshot.length >= 2) symmetryCenterXMath = (this.curveHandlesSnapshot[0].x + this.curveHandlesSnapshot[1].x) / 2.0;
              else if (g.type === '4th_symmetric' && this.curveHandlesSnapshot.length >= 2) symmetryCenterXMath = this.curveHandlesSnapshot[1].x;
              else if (g.type === 'rational_basic') symmetryCenterXMath = this.curveHandlesSnapshot[0].x;

              const proposedCenterX = this.mathToScreen(symmetryCenterXMath + deltaX, 0).x;
              const targetScreenX = this.screenWidth / 2;
              if (Math.abs(proposedCenterX - targetScreenX) < 11) {
                const snappedCenterMath = this.screenToMath(targetScreenX, 0).x;
                deltaX = snappedCenterMath - symmetryCenterXMath;
                this.snapActiveX = true;
              }
            }

            // 2. X축 스냅 (y=0 축 스냅 — x축이 표시되어 있을 때만 반응)
            let bestCandidateY = null;
            let minDiffY = Infinity;

            if (this.showXAxis !== false) {
              const allYCandidates = [
                ...feats.pts.map(p => ({ y: p.y, label: p.label, origX: p.x })),
                ...feats.asymY.map(ay => ({ y: ay, label: '점근선', origX: 0 }))
              ];

              allYCandidates.forEach(cand => {
                const proposedY = cand.y + deltaY;
                const diff = Math.abs(proposedY - 0); // y=0 과의 거리
                if (diff < snapDistMath && diff < minDiffY) {
                  minDiffY = diff;
                  bestCandidateY = { ...cand, snapDeltaY: -cand.y };
                }
              });
            }

            if (bestCandidateY) {
              deltaY = bestCandidateY.snapDeltaY;
              this.axisSnapActiveY = true;
              this.snappedPoints.push({
                x: (bestCandidateY.origX !== undefined ? bestCandidateY.origX + deltaX : 0),
                y: 0,
                label: `${bestCandidateY.label} x축 접함`
              });
            }

            // 3. [대표님 킬러 기획: ✂️ 구간 분할 경계선 연속(Continuity) 체결 자석 스냅 🧲]
            // 활성 함수를 위아래(또는 평행이동)로 움직일 때, 인접 구간 함수와 분할선 위치에서 높이가 같아지는(연속이 되는) 순간 자석처럼 찰칵 체결!
            if (this.usePiecewise && !this.isPiecewiseLocked && this.graphs.length >= 2 && this.piecewiseBoundaries && this.piecewiseBoundaries.length > 0 && !this.activeGraph.isIndependent && !this.activeGraph.isTransposedYX) {
              const currIdx = this.activeGraphIdx;
              const boundaries = this.piecewiseBoundaries;
              const funcMap = this.piecewiseFuncMap || [];
              const nG = this.graphs.length;
              const initOx = (this.curveFreezeStart && typeof this.curveFreezeStart.ox === 'number') ? this.curveFreezeStart.ox : 0;
              const initOy = (this.curveFreezeStart && typeof this.curveFreezeStart.oy === 'number') ? this.curveFreezeStart.oy : 0;
              const activeHasTransforms = Boolean(
                this.activeGraph.isAbsolute ||
                this.activeGraph.isFrozen ||
                this.activeGraph.frozenInvertH ||
                this.activeGraph.frozenInvertV ||
                this.activeGraph.frozenAbsolute ||
                (this.activeGraph.transforms && this.activeGraph.transforms.length > 0) ||
                initOx !== 0 ||
                initOy !== 0
              );

              let bestContinuityY = null;
              let minDiffCont = Infinity;
              let snappedB = null;
              let snappedTargetY = null;

              for (let bIdx = 0; bIdx < boundaries.length; bIdx++) {
                const b = boundaries[bIdx];
                const leftIdx = funcMap[bIdx] !== undefined ? funcMap[bIdx] : (nG > 0 ? (bIdx % nG) : -1);
                const rightIdx = funcMap[bIdx + 1] !== undefined ? funcMap[bIdx + 1] : (nG > 0 ? ((bIdx + 1) % nG) : -1);

                let partnerIdx = null;
                if (currIdx === leftIdx && rightIdx !== currIdx && rightIdx >= 0) {
                  partnerIdx = rightIdx;
                } else if (currIdx === rightIdx && leftIdx !== currIdx && leftIdx >= 0) {
                  partnerIdx = leftIdx;
                }

                if (partnerIdx !== null && this.graphs[partnerIdx] && !this.graphs[partnerIdx].isIndependent && !this.graphs[partnerIdx].isTransposedYX) {
                  const partnerGraph = this.graphs[partnerIdx];
                  const partnerY = this.engine.evaluatePipeline(partnerGraph, b);

                  if (!isNaN(partnerY) && isFinite(partnerY)) {
                    // 현재 활성 그래프가 x축 이동 deltaX만 반영했을 때 x=b에서의 기준 Y값
                    const tempGraphX = activeHasTransforms
                      ? {
                          ...this.activeGraph,
                          handles: this.curveHandlesSnapshot,
                          freezeOffset: { x: initOx + deltaX, y: initOy }
                        }
                      : {
                          ...this.activeGraph,
                          handles: this.curveHandlesSnapshot.map(h => ({ ...h, x: h.x + deltaX })),
                          freezeOffset: { x: 0, y: 0 }
                        };
                    const currBaseY = this.engine.evaluatePipeline(tempGraphX, b);

                    if (!isNaN(currBaseY) && isFinite(currBaseY)) {
                      const neededDeltaY = partnerY - currBaseY;
                      const diff = Math.abs(deltaY - neededDeltaY);

                      // 연속 체결 스냅은 강사의 가장 중요한 목표이므로 넉넉한 자석 손맛(16px 허용) 제공
                      const contSnapDist = snapDistMath * 1.45;
                      if (diff < contSnapDist && diff < minDiffCont) {
                        minDiffCont = diff;
                        bestContinuityY = neededDeltaY;
                        snappedB = b;
                        snappedTargetY = partnerY;
                      }
                    }
                  }
                }
              }

              if (bestContinuityY !== null) {
                deltaY = bestContinuityY;
                this.axisSnapActiveY = true;
                this.snappedPoints = [{
                  x: snappedB,
                  y: snappedTargetY,
                  isContinuity: true,
                  label: '연속 결합'
                }];
              }
            }
          }

          // 🌟 [대표님 핵심 기획: 구간 잠금(🔒) 상태에서 함수 그래프를 잡고 끌면 경계선 + 모든 구간 참여 함수가 한 몸으로 통째 평행이동!] 🌟
          if (this.usePiecewise && this.isPiecewiseLocked && this.activeGraph && !this.activeGraph.isIndependent && this._pwGroupBoundariesSnapshot && this._pwGroupGraphsSnapshot) {
            this.piecewiseBoundaries = this._pwGroupBoundariesSnapshot.map(b => parseFloat((b + deltaX).toFixed(4)));
            if (this.piecewiseBoundaries.length > 0) {
              this.pwK = this.piecewiseBoundaries[0];
            }
            this.graphs.forEach((gItem, gIdx) => {
              if (!gItem || gItem.isIndependent) return;
              const snap = this._pwGroupGraphsSnapshot[gIdx];
              if (!snap) return;
              const gHasTransforms = Boolean(gItem.isAbsolute || (gItem.transforms && gItem.transforms.length > 0) || gItem.isFrozen || gItem.frozenInvertH || gItem.frozenInvertV || gItem.frozenAbsolute || snap.ox !== 0 || snap.oy !== 0);
              if (gHasTransforms) {
                if (!gItem.freezeOffset) gItem.freezeOffset = { x: 0, y: 0 };
                gItem.freezeOffset.x = Math.round((snap.ox + deltaX) * 100) / 100;
                gItem.freezeOffset.y = Math.round((snap.oy + deltaY) * 100) / 100;
              } else if (gItem.handles && snap.handles) {
                gItem.handles.forEach((h, hIdx) => {
                  if (snap.handles[hIdx]) {
                    h.x = snap.handles[hIdx].x + deltaX;
                    h.y = snap.handles[hIdx].y + deltaY;
                  }
                });
              }
            });
            this.updatePwDescBadge();
            this.requestRender();
            return;
          }

          const isShiftDrag = !!e.shiftKey;
          const ox = (this.activeGraph.freezeOffset && typeof this.activeGraph.freezeOffset.x === 'number') ? this.activeGraph.freezeOffset.x : 0;
          const oy = (this.activeGraph.freezeOffset && typeof this.activeGraph.freezeOffset.y === 'number') ? this.activeGraph.freezeOffset.y : 0;
          const hasTransforms = Boolean(this.activeGraph.isAbsolute || (this.activeGraph.transforms && this.activeGraph.transforms.length > 0) || this.activeGraph.isFrozen || this.activeGraph.frozenInvertH || this.activeGraph.frozenInvertV || this.activeGraph.frozenAbsolute || ox !== 0 || oy !== 0);
          const effDx = this.activeGraph.isTransposedYX ? deltaY : deltaX;
          const effDy = this.activeGraph.isTransposedYX ? deltaX : deltaY;

          if (isShiftDrag && this.activeGraph.isAbsolute) {
            // 💡 [Shift + 몸통 드래그]: 원함수 내부 핸들 이동 ➔ 실시간 접힘 모핑! (|f(x)-k|)
            this.activeGraph.handles.forEach((h, idx) => {
              h.x = this.curveHandlesSnapshot[idx].x + effDx;
              h.y = this.curveHandlesSnapshot[idx].y + effDy;
            });
            if (this.activeGraph.isAbsPristine && (Math.abs(deltaX) > 0.05 || Math.abs(deltaY) > 0.05)) {
              this.activeGraph.isAbsPristine = false;
              this.syncCurveContextBar();
              this.syncControls();
            }
            const partner = this.getLinkedPartner(this.activeGraph);
            if (partner && this.partnerHandlesSnapshot) {
              const pEffDx = partner.isTransposedYX ? deltaX : deltaY;
              const pEffDy = partner.isTransposedYX ? deltaY : deltaX;
              partner.handles.forEach((h, idx) => {
                if (this.partnerHandlesSnapshot[idx]) {
                  h.x = this.partnerHandlesSnapshot[idx].x + pEffDx;
                  h.y = this.partnerHandlesSnapshot[idx].y + pEffDy;
                }
              });
              if (partner.isAbsolute && partner.isAbsPristine && (Math.abs(deltaX) > 0.05 || Math.abs(deltaY) > 0.05)) {
                partner.isAbsPristine = false;
              }
            }
            this.showShiftMorphHint();
          } else if (hasTransforms) {
            // 🚀 [기본 몸통 드래그]: 보이는 개형 그대로 통째 평행이동! (|f(x)| - k)
            if (!this.activeGraph.freezeOffset) this.activeGraph.freezeOffset = { x: 0, y: 0 };
            const initOx = (this.curveFreezeStart && typeof this.curveFreezeStart.ox === 'number') ? this.curveFreezeStart.ox : 0;
            const initOy = (this.curveFreezeStart && typeof this.curveFreezeStart.oy === 'number') ? this.curveFreezeStart.oy : 0;
            const newOx = Math.round((initOx + effDx) * 100) / 100;
            const newOy = Math.round((initOy + effDy) * 100) / 100;
            if (this.activeGraph.freezeOffset.x !== newOx || this.activeGraph.freezeOffset.y !== newOy) {
              this.activeGraph.freezeOffset.x = newOx;
              this.activeGraph.freezeOffset.y = newOy;
              // 🌟 [대표님 기획]: 절댓값 씌운 그래프를 움직이는 순간 상단 절댓값 테두리/색상 해제!
              if (this.activeGraph.isAbsolute && this.activeGraph.isAbsPristine) {
                this.activeGraph.isAbsPristine = false;
                this.syncCurveContextBar();
                this.syncControls();
              }
            }

            // 🔗 [역함수 대칭 연동: dx ↔ dy 스왑 평행이동 (y=x 전치 완벽 호환)]
            const partner = this.getLinkedPartner(this.activeGraph);
            if (partner && this.partnerFreezeStart) {
              const pEffDx = partner.isTransposedYX ? deltaX : deltaY;
              const pEffDy = partner.isTransposedYX ? deltaY : deltaX;
              if (!partner.freezeOffset) partner.freezeOffset = { x: 0, y: 0 };
              partner.freezeOffset.x = Math.round((this.partnerFreezeStart.ox + pEffDx) * 100) / 100;
              partner.freezeOffset.y = Math.round((this.partnerFreezeStart.oy + pEffDy) * 100) / 100;
            }
          } else if (this.isShapeCenterLocked(this.activeGraph)) {
            this.showCenterLockHint(); // 원점 중심 고정 중에는 통째 이동 불가
          } else {
            // 일반 함수: 핸들 전체 평행이동
            this.activeGraph.handles.forEach((h, idx) => {
              h.x = this.curveHandlesSnapshot[idx].x + effDx;
              h.y = this.curveHandlesSnapshot[idx].y + effDy;
            });

            // 🔗 [역함수 대칭 연동: 일반 함수 핸들 dx ↔ dy 스왑 평행이동 (y=x 전치 완벽 호환)]
            const partner = this.getLinkedPartner(this.activeGraph);
            if (partner && this.partnerHandlesSnapshot) {
              const pEffDx = partner.isTransposedYX ? deltaX : deltaY;
              const pEffDy = partner.isTransposedYX ? deltaY : deltaX;
              partner.handles.forEach((h, idx) => {
                if (this.partnerHandlesSnapshot[idx]) {
                  h.x = this.partnerHandlesSnapshot[idx].x + pEffDx;
                  h.y = this.partnerHandlesSnapshot[idx].y + pEffDy;
                }
              });
            }
          }
          // 🚀 [초고속 최적화]: 드래그 중 매 픽셀마다 DOM 전체를 뒤지던 syncControls 제거! handleUp에서 1회 수행
          this.requestRender();
        }
      } else if (this.isResizingVf && this.vfResizeStart) {
        // 모서리 드래그로 뷰파인더 화면 고정 크기(vfScreenW) 실시간 조절
        const deltaX = pos.x - this.vfResizeStart.startX;
        const deltaY = pos.y - this.vfResizeStart.startY;

        let deltaW = 0;
        // 각 코너별 당기는 방향에 맞게 자연스러운 크기 변화 (바깥쪽으로 당기면 커짐)
        if (this.vfResizeStart.corner === 'br') {
          deltaW = deltaX * 2;
        } else if (this.vfResizeStart.corner === 'tr') {
          deltaW = deltaX * 2;
        } else if (this.vfResizeStart.corner === 'tl') {
          deltaW = -deltaX * 2;
        } else if (this.vfResizeStart.corner === 'bl') {
          deltaW = -deltaX * 2;
        }

        const newW = Math.max(220, Math.min(this.screenWidth - 40, this.vfResizeStart.startW + deltaW));
        this.vfScreenW = Math.round(newW);

        const sl = document.getElementById('sliderVfWidth');
        if (sl) sl.value = this.vfScreenW;
        const lbl = document.getElementById('lblVfWidth');
        if (lbl) lbl.textContent = `${this.vfScreenW} px`;
        this.requestRender();
      } else if (this.isPanning) {
        this.canvas.style.cursor = 'move';
        this._inkBakeDirty = true;
        // [대표님 요청: 화면 전체 이동 시 중앙 걸림/덜그럭거림(센터 마그네틱 랙) 완전 제거 - 1:1 무저항 부드러운 패닝]
        this.panX = pos.x - this.panStart.x;
        this.panY = pos.y - this.panStart.y;
        this.snapActiveX = false;
        this.snapActiveY = false;
        this.requestRender();
      } else {
        // [✂️ 구간 분할 경계선 및 영역 칩 호버 커서 제어]
        const canManipulatePw = (!this.isInkMode || this.activeInkTool === 'select');
        let isOverPwBoundary = false;
        let isOverPwChip = false;
        let isOverPwToggle = false;
        let isOverPwPeriod = false;
        if (canManipulatePw && this.usePiecewise && this.piecewiseBoundaries && this.piecewiseBoundaries.length > 0) {
          if (this.pwPeriodBracketBadge) {
            const p = this.pwPeriodBracketBadge;
            isOverPwPeriod = (pos.x >= p.pillX && pos.x <= p.pillX + p.pillW &&
              pos.y >= p.pillY && pos.y <= p.pillY + p.pillH);
          }
          if (this.pwBoundaryBadges) {
            var isOverPwLock = this.pwBoundaryBadges.some(b =>
              b.lockRect && pos.x >= b.lockRect.x - 2 && pos.x < b.sx &&
              pos.y >= b.lockRect.y - 2 && pos.y <= b.lockRect.y + b.lockRect.h + 2
            );
            var isOverPwDel = this.pwBoundaryBadges.some(b =>
              b.delRect && pos.x >= b.sx && pos.x <= b.delRect.x + b.delRect.w + 2 &&
              pos.y >= b.delRect.y - 2 && pos.y <= b.delRect.y + b.delRect.h + 2
            );
            isOverPwToggle = !this.isPiecewiseLocked && this.pwBoundaryBadges.some(b =>
              b.toggleRect && pos.x >= b.toggleRect.x - 2 && pos.x <= b.toggleRect.x + b.toggleRect.w + 2 &&
              pos.y >= b.toggleRect.y && pos.y <= b.toggleRect.y + b.toggleRect.h + 2
            );
            isOverPwBoundary = !this.isPiecewiseLocked && !isOverPwLock && !isOverPwDel && !isOverPwToggle &&
              this.pwBoundaryBadges.some(b => Math.abs(pos.x - b.sx) <= 22);
          }
          if (this.pwRegionBadges) {
            isOverPwChip = this.pwRegionBadges.some(r =>
              pos.x >= r.chipX && pos.x <= r.chipX + r.chipW &&
              pos.y >= r.chipY && pos.y <= r.chipY + r.chipH
            );
          }
        }

        // 호버 커서 제어: 핸들러 조절점 위 (필기 도구 활성 시에는 100% 동결/스킵, 단 올가미로 선택된 그래프는 조작 허용)
        const isLassoCurveManip = Boolean(!this.isGraphCovered && this.isInkMode && this.activeInkTool === 'lasso' && this.isCurveSelected);
        const canManipulateHandles = (!this.isInkMode || this.activeInkTool === 'select' || isLassoCurveManip);
        let isOverHandle = false;
        if (canManipulateHandles && this.isCurveSelected && this.activeGraph && this.activeGraph.handles) {
          this.activeGraph.handles.forEach(h => {
            if (h.hidden) return;
            const wp = this.engine.getHandleWorldPos(this.activeGraph, h);
            const s = this.mathToScreen(wp.x, wp.y);
            if (Math.hypot(s.x - pos.x, s.y - pos.y) <= 18) {
              isOverHandle = true;
            }
          });
        }

        // 호버 커서 제어: 그래프 곡선 몸통 위 (올가미 모드에서는 현재 선택된 곡선/구간잠금 그룹만 이동 호버로 인식)
        let hoveredCurveIdx = (canManipulateHandles && this.graphs && this.graphs.length > 0) ? this.hitTestAllCurves(pos, false) : null;
        if (isLassoCurveManip && hoveredCurveIdx !== null) {
          const isPwLockedCurve = Boolean(
            this.usePiecewise &&
            this.isPiecewiseLocked &&
            this.graphs[hoveredCurveIdx] &&
            !this.graphs[hoveredCurveIdx].isIndependent &&
            this.activeGraph &&
            !this.activeGraph.isIndependent
          );
          if (hoveredCurveIdx !== this.activeGraphIdx && !isPwLockedCurve) {
            hoveredCurveIdx = null;
          }
        }
        const isOverCurve = (hoveredCurveIdx !== null);
        if (this.isInkMode && this.activeInkTool === 'lasso' && this.canvas && this.canvas.classList) {
          const hasLassoInkSel = Boolean(
            (this.selectedInkStrokes && this.selectedInkStrokes.length > 0) ||
            (this.selectedTextLabels && this.selectedTextLabels.length > 0)
          );
          if (!hasLassoInkSel) {
            this.canvas.classList.toggle('is-hover-curve-handle', Boolean(isLassoCurveManip && isOverHandle));
            this.canvas.classList.toggle('is-hover-selection', Boolean(isLassoCurveManip && !isOverHandle && isOverCurve));
          } else {
            this.canvas.classList.remove('is-hover-curve-handle');
          }
        }

        // [🔤 캔버스 자유 수식 텍스트 라벨: 호버 감지 (필기 도구 활성 중에는 텍스트 측정 생략)]
        const hitText = (((!this.isInkMode || this.activeInkTool === 'select') || this.isTextToolMode) && this.textLabels && this.textLabels.length > 0)
          ? this.hitTestTextLabel(pos)
          : null;
        const newTextId = hitText ? hitText.id : null;
        if (newTextId !== this.hoverTextLabelId) {
          this.hoverTextLabelId = newTextId;
          this.requestRender();
        }

        // [📍 교재 보조 수선: 가위 ✂️ 호버 감지 (수선 모드일 때만 활성화)]
        const overScissors = this.isDropLineMode ? this.hitTestScissors(pos) : null;
        if (overScissors !== this.dropLineHoverScissors) {
          this.dropLineHoverScissors = overScissors;
          this.requestRender();
        }

        // [📍 교재 보조 수선: 좌표 라벨 호버 감지]
        const overLabel = this.isDropLineMode ? this.hitTestDropLineLabel(pos) : null;
        if (overLabel !== this.dropLineHoverLabel) {
          this.dropLineHoverLabel = overLabel;
          this.requestRender();
        }

        // [📍 교재 보조 수선 모드: 특이점 및 일반 곡선 자석 스냅 타겟 탐색 (아이패드 손날 touch 제외, 전자칠판 허용)]
        if (this.isDropLineMode && (!e || e.pointerType !== 'touch' || !this.isStylusPalmRejectionActive())) {
          const snapRadius = (this._isAimingDropLine || (e && (e.pointerType === 'pen' || e.pointerType === 'touch'))) ? 32 : 24;
          const cand = this.findNearestDropLineTarget(pos, snapRadius);
          const prev = this.dropLineHoverCandidate;
          const changed = (Boolean(prev) !== Boolean(cand)) ||
            (prev && cand && (Math.abs(prev.x - cand.x) > 1e-6 || Math.abs(prev.y - cand.y) > 1e-6 || prev.name !== cand.name || prev.isCandidate !== cand.isCandidate));
          this.dropLineHoverCandidate = cand;
          if (changed) {
            this.requestRender();
          }
        } else if (!this.isDropLineMode && this.dropLineHoverCandidate) {
          this.dropLineHoverCandidate = null;
          this.requestRender();
        }

        const hitStickerHover = (!this.isDrawingInk && !this.isDrawingSticker && this.activeInkTool !== 'eraser')
          ? this.findBoardStickerAtScreenPos(pos)
          : null;
        const newHoverStickerId = hitStickerHover ? hitStickerHover.sticker.id : null;
        if (newHoverStickerId !== this._hoveredBoardStickerId) {
          this._hoveredBoardStickerId = newHoverStickerId;
          this.requestRender();
        }
        if (hitStickerHover && this.virtualStylusEl && !this.isAudioPlaying && !this._isAudioReplayActive) {
          this.virtualStylusEl.style.display = 'none';
        }

        const stageHandle = (!this.isCleanView && this.hasActiveProblemCard() && this.graphs.length > 0) ? this.getCompactStageHandleAt(pos) : null;
        let nextCursor = 'default';
        if (hitStickerHover) {
          nextCursor = 'pointer';
        } else if (this.isInkMode && this.activeInkTool === 'sticker') {
          nextCursor = 'crosshair';
        } else if (stageHandle === 'zoomIn' || stageHandle === 'zoomOut') {
          nextCursor = 'pointer';
        } else if (stageHandle === 'resize') {
          nextCursor = 'nwse-resize';
        } else if (stageHandle === 'move') {
          nextCursor = 'move';
        } else if (hitText) {
          nextCursor = hitText.isClose ? 'pointer' : 'move'; // 텍스트 위에서는 이동 십자화살표 또는 삭제 ✕
        } else if (this.isTextToolMode) {
          nextCursor = 'text'; // 텍스트 도구 활성화 시 I-beam 🔤
        } else if (overScissors) {
          nextCursor = 'pointer'; // 가위 버튼 클릭 삭둑 ✂️
        } else if (overLabel) {
          nextCursor = 'text'; // 좌표 라벨 클릭 편집 ✍️
        } else if (this.isDropLineMode) {
          nextCursor = 'crosshair'; // 보조 수선 조준선 📍
        } else if (isOverPwLock || isOverPwDel || isOverPwToggle || isOverPwChip || isOverPwPeriod) {
          nextCursor = 'pointer'; // 클릭 가능한 자물쇠(🔒), 삭제(✕), 포함 토글(●/○) 및 함수 배정 칩
        } else if (isOverHandle) {
          nextCursor = 'pointer'; // 극점/조절점 핸들러 검은 테두리 손바닥 👆 (세로 분할선 몸통보다 최우선!)
        } else if (isOverPwBoundary) {
          nextCursor = 'ew-resize'; // 좌우 드래그 분할선 ↔
        } else if (isOverCurve) {
          const isHoveredCurveActiveSelected = Boolean(
            this.isCurveSelected &&
            (hoveredCurveIdx === this.activeGraphIdx || (this.usePiecewise && this.isPiecewiseLocked))
          );
          nextCursor = isHoveredCurveActiveSelected ? 'move' : 'pointer'; // 깨어있는 활성 곡선 위면 이동(move ✥), 비선택 곡선 위면 선택/깨우기(pointer 👆)
        } else if (this.useViewfinder) {
          const vfRect = this.getVfScreenRect();
          const corners = [
            { x: vfRect.x, y: vfRect.y, cursor: 'nwse-resize' },
            { x: vfRect.x + vfRect.w, y: vfRect.y, cursor: 'nesw-resize' },
            { x: vfRect.x, y: vfRect.y + vfRect.h, cursor: 'nesw-resize' },
            { x: vfRect.x + vfRect.w, y: vfRect.y + vfRect.h, cursor: 'nwse-resize' }
          ];
          const hitCorner = corners.find(c => Math.hypot(pos.x - c.x, pos.y - c.y) <= 22);
          nextCursor = hitCorner ? hitCorner.cursor : 'default';
        } else if (this.isSpacePressed || (!(this.isInkMode && this.activeInkTool !== 'select') && (this.isShiftPressed || (e && e.shiftKey)))) {
          nextCursor = 'move';
        } else if (this.isInkMode && this.activeInkTool === 'select') {
          nextCursor = 'default';
        } else if (this.isInkMode && !this.showVirtualStylus && (this.activeInkTool === 'pen' || this.activeInkTool === 'highlighter' || this.activeInkTool === 'eraser')) {
          nextCursor = 'crosshair';
        }
        if (this.canvas.style.cursor !== nextCursor) {
          this.canvas.style.cursor = nextCursor;
        }

        // 🌟 [단축키 도형 모드 끝점 호버 스냅 링 & 호/곡선 가운데 핸들 호버 커서 동기화 (0.01ms 전용 오버레이 갱신)] 🌟
        let needOverlaySync = false;
        const pendingArcHover = (typeof this._getActivePendingArcEditStroke === 'function')
          ? this._getActivePendingArcEditStroke()
          : null;
        let nextArcHover = false;
        if (pendingArcHover && (this.activeInkTool === 'pen' || this.activeInkTool === 'highlighter') && !this.isStylusEraserEvent(e)) {
          const infoH = this._getPendingArcHandleScreenInfo(pendingArcHover);
          const hitRH = (e && (e.pointerType === 'pen' || e.pointerType === 'touch')) ? 21.0 : 15.0;
          if (infoH && Math.hypot(pos.x - infoH.handleScr.x, pos.y - infoH.handleScr.y) <= hitRH) {
            nextArcHover = true;
          }
        }
        if (this._hoverArcEditHandle !== nextArcHover) {
          this._hoverArcEditHandle = nextArcHover;
          if (this.canvas && this.canvas.classList) {
            this.canvas.classList.toggle('is-arc-handle-hover', nextArcHover);
          }
          needOverlaySync = true;
        }

        let hoverSnapSuppressed = false;
        if (this._quickShapeHoverSuppressGate) {
          const g = this._quickShapeHoverSuppressGate;
          if (Math.hypot(pos.x - g.x, pos.y - g.y) >= (g.exitRad || 24)) {
            this._quickShapeHoverSuppressGate = null;
          } else {
            hoverSnapSuppressed = true;
          }
        }
        const nextHoverSnap = (!nextArcHover && !hoverSnapSuppressed && typeof this._findNearestQuickShapeAnchor === 'function')
          ? this._findNearestQuickShapeAnchor(pos, e, null)
          : null;
        const prevHoverKey = this._hoverShapeSnapAnchor ? this._hoverShapeSnapAnchor.key : '';
        const nextHoverKey = nextHoverSnap ? nextHoverSnap.key : '';
        if (prevHoverKey !== nextHoverKey) {
          this._hoverShapeSnapAnchor = nextHoverSnap;
          needOverlaySync = true;
        }
        if (needOverlaySync && typeof this.renderQuickShapeOverlay === 'function') {
          this.renderQuickShapeOverlay();
        }
      }
    };

    const handleUp = (e) => {
      if (e && typeof e.altKey === 'boolean') this.isAltPressed = e.altKey;
      const _qdUpPos = (e && e.type !== 'pointercancel')
        ? getPos(e.touches ? (e.changedTouches ? e.changedTouches[0] : e.touches[0]) : e)
        : null;
      if (typeof this.finishQuickDonutSwipeOrPendingOnUp === 'function' && this.finishQuickDonutSwipeOrPendingOnUp(e, _qdUpPos)) {
        return;
      }
      // 🌟 [호/곡선(B) 가운데 곡률 핸들(●) 드래그 종료 마감] 🌟
      if (this._isDraggingArcEditHandle) {
        this._isDraggingArcEditHandle = false;
        this._lastArcHandleRawScreen = null;
        this._hasSceneFreeze = false;
        if (this.isStylusDrawing) {
          this.isStylusDrawing = false;
          if (this.virtualStylusEl) this.virtualStylusEl.classList.remove('drawing');
          if (this.stylusPenPos) {
            this.updateStylusPenPosition(this.stylusPenPos.x, this.stylusPenPos.y, e);
          }
        }
        if (this.canvas && this.canvas.classList) {
          this.canvas.classList.remove('is-arc-handle-dragging');
        }
        const pendingArc = (typeof this._getActivePendingArcEditStroke === 'function')
          ? this._getActivePendingArcEditStroke()
          : null;
        if (pendingArc && pendingArc.shape) {
          const isBoardArc = (pendingArc.target || 'board') === 'board';
          const meta = this._ensureArcEndpointsMeta(pendingArc);
          const shapeP = meta ? meta.p : ((typeof pendingArc.shape.p === 'number') ? pendingArc.shape.p : 0.5);
          if (this.isAudioRecording) {
            pendingArc.tEnd = this.getAudioRecordElapsedMs();
          }
          if (typeof this._buildMainShapeRepresentativePoints === 'function') {
            const repPts = this._buildMainShapeRepresentativePoints(
              pendingArc.shape,
              isBoardArc,
              shapeP,
              pendingArc.tStart,
              pendingArc.tEnd
            );
            if (repPts && repPts.length > 0) {
              pendingArc.points = repPts;
            }
          }
          delete pendingArc._rawBounds;
          const upPos = e ? getPos(e.touches ? (e.changedTouches ? e.changedTouches[0] : e.touches[0]) : e) : null;
          const infoUp = this._getPendingArcHandleScreenInfo(pendingArc);
          const hitRUp = (e && (e.pointerType === 'pen' || e.pointerType === 'touch')) ? 21.0 : 15.0;
          const stillOver = Boolean(upPos && infoUp && Math.hypot(upPos.x - infoUp.handleScr.x, upPos.y - infoUp.handleScr.y) <= hitRUp);
          this._hoverArcEditHandle = stillOver;
          if (this.canvas && this.canvas.classList) {
            this.canvas.classList.toggle('is-arc-handle-hover', stillOver);
          }
          if ((this.isAudioRecording || this.isLiveBroadcasting) && typeof this._recordAudioWorkspaceStateIfNeeded === 'function') {
            try { this._recordAudioWorkspaceStateIfNeeded(true); } catch (_) { }
          }
        }
        this.render();
        return;
      }

      if (this._tappingBoardSticker) {
        const tapInfo = this._tappingBoardSticker;
        this._tappingBoardSticker = null;
        const isCancelledTouchTap = Boolean(
          (e && e.type === 'pointercancel') ||
          (e && e.pointerType === 'touch' && (
            (tapInfo.pinchSeq !== undefined && (this._pinchGestureSeq || 0) !== tapInfo.pinchSeq) ||
            this._pinchState ||
            this._pinchWasActiveInGesture ||
            (this.activePointers && this.activePointers.size >= 2) ||
            (this._lastPenActiveTime && (Date.now() - this._lastPenActiveTime < 450))
          ))
        );
        if (!isCancelledTouchTap && !tapInfo.moved && tapInfo.sticker) {
          tapInfo.sticker.revealed = !tapInfo.sticker.revealed;
          if ((this.isAudioRecording || this.isLiveBroadcasting)) this._recordAudioWorkspaceStateIfNeeded(true);
          this.render();
        }
        return;
      }
      if (this.isDrawingSticker && this.stickerDraftStart) {
        if (e && e.type === 'pointercancel') {
          this.isDrawingSticker = false;
          this.stickerDraftStart = null;
          this.stickerDraftCurrent = null;
          this._pendingStickerTap = null;
          if ((this.isAudioRecording || this.isLiveBroadcasting)) this._recordAudioWorkspaceStateIfNeeded(true);
          this.render();
          return;
        }
        const upPos = getPos(e.touches ? (e.changedTouches ? e.changedTouches[0] : e.touches[0]) : e);
        const start = this.stickerDraftStart;
        const cur = (upPos && Number.isFinite(upPos.x)) ? upPos : (this.stickerDraftCurrent || start);
        const sx = Math.min(start.x, cur.x);
        const sy = Math.min(start.y, cur.y);
        const sw = Math.abs(cur.x - start.x);
        const sh = Math.abs(cur.y - start.y);
        const pendingTap = this._pendingStickerTap;

        this.isDrawingSticker = false;
        this.stickerDraftStart = null;
        this.stickerDraftCurrent = null;
        this._pendingStickerTap = null;

        if (sw >= 10 && sh >= 10) {
          const isBoardTarget = Boolean(this.isGraphCovered && !this.pdfPageBoardData);
          const p1 = isBoardTarget ? this.screenToBoard(sx, sy) : this.screenToMath(sx, sy);
          const p2 = isBoardTarget ? this.screenToBoard(sx + sw, sy + sh) : this.screenToMath(sx + sw, sy + sh);
          const recT = this.isAudioRecording ? this.getAudioRecordElapsedMs() : undefined;
          const newSticker = {
            id: 'stk_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
            target: isBoardTarget ? 'board' : 'graph',
            onPdfBoard: Boolean(this.pdfPageBoardData && !isBoardTarget),
            x1: p1.x,
            y1: p1.y,
            x2: p2.x,
            y2: p2.y,
            color: '#facc15',
            revealed: false,
            tStart: recT
          };
          if (!Array.isArray(this.boardStickers)) this.boardStickers = [];
          this.boardStickers.push(newSticker);
          this.undoStack.push({ type: 'sticker_add', sticker: newSticker });
          if (this.undoStack.length > this.maxHistory) this.undoStack.shift();
          this.redoStack = [];
          this.updateUndoRedoUI();
          if ((this.isAudioRecording || this.isLiveBroadcasting)) this._recordAudioWorkspaceStateIfNeeded(true);
        } else if (pendingTap) {
          pendingTap.revealed = !pendingTap.revealed;
          if ((this.isAudioRecording || this.isLiveBroadcasting)) this._recordAudioWorkspaceStateIfNeeded(true);
        }
        this.render();
        return;
      }
      // 🌟 [📍 교재 보조 수선 모드: 조준 후 펜/마우스를 뗄 때(pointerup) 수선 생성!] 🌟
      if (this.isDropLineMode && this._isAimingDropLine) {
        if (e && e.type === 'pointercancel') {
          this._isAimingDropLine = false;
          this._dropLineAimStartPos = null;
          this.dropLineHoverCandidate = null;
          this.render();
          return;
        }
        if (e && e.pointerType === 'touch' && this.isStylusPalmRejectionActive()) {
          return;
        }
        this._isAimingDropLine = false;
        const upPos = getPos(e);
        const aimStart = this._dropLineAimStartPos || upPos;
        const moveDist = Math.hypot(upPos.x - aimStart.x, upPos.y - aimStart.y);
        this._dropLineAimStartPos = null;
        const isPen = Boolean(e && (e.pointerType === 'pen' || (e.pointerType === 'touch' && !this.isStylusPalmRejectionActive())));
        const target = this.dropLineHoverCandidate || this.findNearestDropLineTarget(upPos, isPen ? 36 : 24);
        if (target) {
          this.addDropLineAtPoint(target.x, target.y, target);
          if (isPen) {
            this.dropLineHoverCandidate = null;
            this.render();
          }
          return;
        } else {
          // 곡선 밖 빈 공간에서 뗀 경우:
          // - 펜이나 마우스로 빈 공간을 드래그 없이 제자리에서 '툭' 친 경우(moveDist < 8px)에만 수선 모드 해제!
          // - 조준을 위해 드래그하다가 빈 공간에서 뗀 경우(moveDist >= 8px)에는 수선만 안 찍고 모드는 그대로 유지!
          if (moveDist < 8) {
            this.toggleDropLineMode(false);
          } else {
            this.dropLineHoverCandidate = null;
            this.render();
          }
          return;
        }
      }
      if (this.isPdfToGraphCropDragging && this.pdfToGraphCropStart) {
        this.isPdfToGraphCropDragging = false;
        this._activeSnapDragRect = null;
        const dragBox = document.getElementById('graphSnapDragBox');
        if (dragBox) dragBox.style.display = 'none';
        if (e && e.type === 'pointercancel') {
          this.pdfToGraphCropStart = null;
          if ((this.isAudioRecording || this.isLiveBroadcasting)) {
            this._recordAudioWorkspaceStateIfNeeded(true);
          }
          return;
        }
        const pos = getPos(e);
        if (typeof this.pdfToGraphCropStart.mathX === 'number') {
          const sPt = this.mathToScreen(this.pdfToGraphCropStart.mathX, this.pdfToGraphCropStart.mathY);
          this.pdfToGraphCropStart.x = sPt.x;
          this.pdfToGraphCropStart.y = sPt.y;
        }
        const x = Math.min(this.pdfToGraphCropStart.x, pos.x);
        const y = Math.min(this.pdfToGraphCropStart.y, pos.y);
        const w = Math.abs(pos.x - this.pdfToGraphCropStart.x);
        const h = Math.abs(pos.y - this.pdfToGraphCropStart.y);
        const mathStart = (typeof this.pdfToGraphCropStart.mathX === 'number')
          ? { x: this.pdfToGraphCropStart.mathX, y: this.pdfToGraphCropStart.mathY }
          : this.screenToMath(this.pdfToGraphCropStart.x, this.pdfToGraphCropStart.y);
        const mathEnd = this.screenToMath(pos.x, pos.y);
        this.pdfToGraphCropStart = null;
        if (w >= 25 && h >= 25) {
          this.completePdfBoardToGraphCrop({ x, y, w, h, mathStart, mathEnd });
        } else {
          this.completePdfBoardToGraphCrop(null);
        }
        return;
      }
      if (this.isGraphSnapDragging && this.graphSnapStart) {
        this.isGraphSnapDragging = false;
        this._activeSnapDragRect = null;
        const dragBox = document.getElementById('graphSnapDragBox');
        if (dragBox) dragBox.style.display = 'none';
        if (e && e.type === 'pointercancel') {
          this.graphSnapStart = null;
          if ((this.isAudioRecording || this.isLiveBroadcasting)) {
            this._recordAudioWorkspaceStateIfNeeded(true);
          }
          return;
        }
        const pos = getPos(e);
        const x = Math.min(this.graphSnapStart.x, pos.x);
        const y = Math.min(this.graphSnapStart.y, pos.y);
        const w = Math.abs(pos.x - this.graphSnapStart.x);
        const h = Math.abs(pos.y - this.graphSnapStart.y);
        this.graphSnapStart = null;
        if (w >= 30 && h >= 30) {
          this.captureGraphSnapshot({ x, y, w, h });
        } else {
          this.showToast('⚠️ 영역이 너무 작습니다. 사용할 그래프 영역을 조금 더 넓게 드래그해 주세요.');
        }
        if ((this.isAudioRecording || this.isLiveBroadcasting)) {
          this._recordAudioWorkspaceStateIfNeeded(true);
        }
        return;
      }
      // 🌟 [필기 모드 가상 스타일러스 펜]: 손을 떼었을 때 눌림 해제 & 마지막 위치에 펜 상시 보존
      if (this.isStylusDrawing) {
        this.isStylusDrawing = false;
        if (this.virtualStylusEl) this.virtualStylusEl.classList.remove('drawing');
        this.updateStylusPenPosition(this.stylusPenPos.x, this.stylusPenPos.y, e);
      }

      if (this._isTemporaryStylusEraser) {
        this._isTemporaryStylusEraser = false;
        this.isDrawingInk = false;
        this.requestRender();
      }

      // 🌟 [손날 롱프레스 해제 방지]: 손날을 대고 자세를 잡을 때(400ms 초과) 핸들러가 꺼지지 않도록 보호!

      // [🪢 올가미(Lasso) 툴 인터랙션]
      if (this.isInkMode && this.activeInkTool === 'lasso') {
        this._applyPendingLassoInteractionStep();
        const pos = (e && e.type !== 'pointercancel') ? getPos(e) : null;
        if (this.isRotatingLassoSelection) {
          this.isRotatingLassoSelection = false;
          this.lassoRotateStart = null;
          if (this._lassoExcludedBakeSet) {
            this._lassoExcludedBakeSet = null;
            this._inkBakeDirty = true;
          }
          if (this._preDragState) {
            const afterSnap = this.getHistorySnapshot();
            if (this._preDragState !== afterSnap) {
              this.undoStack.push(this._preDragState);
              if (this.undoStack.length > this.maxHistory) this.undoStack.shift();
              this.redoStack = [];
              this.updateUndoRedoUI();
            }
            this._preDragState = null;
          }
          if ((this.isAudioRecording || this.isLiveBroadcasting) && typeof this._commitAudioLassoTransformOp === 'function') {
            this._commitAudioLassoTransformOp();
          }
          this.lassoBoundingBox = this.calculateStrokesBoundingBox(this.selectedInkStrokes, this.selectedTextLabels);
          const hitRotAfter = (pos && typeof this.getLassoRotateHandleAt === 'function') ? this.getLassoRotateHandleAt(pos) : null;
          const hitAfterResize = (!pos || hitRotAfter) ? null : this.getLassoResizeHandleAt(pos);
          this.canvas.classList.remove('is-rotating');
          if (hitRotAfter) {
            this.canvas.style.cursor = 'grab';
            this.canvas.classList.remove('is-hover-selection', 'is-hover-resize-nwse', 'is-hover-resize-nesw');
            this.canvas.classList.add('is-hover-rotate');
          } else if (hitAfterResize) {
            const isNwse = (hitAfterResize === 'br' || hitAfterResize === 'tl');
            this.canvas.style.cursor = isNwse ? 'nwse-resize' : 'nesw-resize';
            this.canvas.classList.remove('is-hover-selection', 'is-hover-rotate');
            this.canvas.classList.toggle('is-hover-resize-nwse', isNwse);
            this.canvas.classList.toggle('is-hover-resize-nesw', !isNwse);
          } else {
            const isOverAfter = Boolean(pos && this.isPointInLassoSelection(pos));
            this.canvas.style.cursor = isOverAfter ? 'move' : 'crosshair';
            this.canvas.classList.remove('is-hover-resize-nwse', 'is-hover-resize-nesw', 'is-hover-rotate');
            this.canvas.classList.toggle('is-hover-selection', isOverAfter);
          }
          this.syncLassoActionBarUI();
          if (typeof this._scheduleSettledCardHiDpiRefresh === 'function') {
            this._scheduleSettledCardHiDpiRefresh();
          }
          this.render();
          return;
        }
        if (this.isResizingLassoSelection) {
          this.isResizingLassoSelection = false;
          this.lassoResizeStart = null;
          if (this._lassoExcludedBakeSet) {
            this._lassoExcludedBakeSet = null;
            this._inkBakeDirty = true;
          }
          if (this._preDragState) {
            const afterSnap = this.getHistorySnapshot();
            if (this._preDragState !== afterSnap) {
              this.undoStack.push(this._preDragState);
              if (this.undoStack.length > this.maxHistory) this.undoStack.shift();
              this.redoStack = [];
              this.updateUndoRedoUI();
            }
            this._preDragState = null;
          }
          if ((this.isAudioRecording || this.isLiveBroadcasting) && typeof this._commitAudioLassoTransformOp === 'function') {
            this._commitAudioLassoTransformOp();
          }
          const hitAfterResize = pos ? this.getLassoResizeHandleAt(pos) : null;
          if (hitAfterResize) {
            const isNwse = (hitAfterResize === 'br' || hitAfterResize === 'tl');
            this.canvas.style.cursor = isNwse ? 'nwse-resize' : 'nesw-resize';
            this.canvas.classList.remove('is-hover-selection');
            this.canvas.classList.toggle('is-hover-resize-nwse', isNwse);
            this.canvas.classList.toggle('is-hover-resize-nesw', !isNwse);
          } else {
            const isOverAfter = Boolean(pos && this.isPointInLassoSelection(pos));
            this.canvas.style.cursor = isOverAfter ? 'move' : 'crosshair';
            this.canvas.classList.remove('is-hover-resize-nwse', 'is-hover-resize-nesw');
            this.canvas.classList.toggle('is-hover-selection', isOverAfter);
          }
          this.syncLassoActionBarUI();
          if (typeof this._scheduleSettledCardHiDpiRefresh === 'function') {
            this._scheduleSettledCardHiDpiRefresh();
          }
          this.render();
          return;
        }
        if (this.isDraggingLassoSelection) {
          this.isDraggingLassoSelection = false;
          this.lassoDragStart = null;
          this._lassoDragSprite = null;
          if (this._lassoExcludedBakeSet) {
            this._lassoExcludedBakeSet = null;
            this._inkBakeDirty = true;
          }
          if (this._preDragState) {
            const afterSnap = this.getHistorySnapshot();
            if (this._preDragState !== afterSnap) {
              this.undoStack.push(this._preDragState);
              if (this.undoStack.length > this.maxHistory) this.undoStack.shift();
              this.redoStack = [];
              this.updateUndoRedoUI();
            }
            this._preDragState = null;
          }
          if ((this.isAudioRecording || this.isLiveBroadcasting) && typeof this._commitAudioLassoTransformOp === 'function') {
            this._commitAudioLassoTransformOp();
          }
          this.lassoBoundingBox = this.calculateStrokesBoundingBox(this.selectedInkStrokes, this.selectedTextLabels);
          this.canvas.classList.remove('is-hover-resize-nwse', 'is-hover-resize-nesw');
          this.canvas.classList.add('is-hover-selection');
          this.canvas.style.cursor = 'move';
          this.render();
          return;
        }

        if (this.isLassoSelecting) {
          this.isLassoSelecting = false;
          const wasAdditiveSession = Boolean(this._isLassoAdditiveSession);
          const wasCtrlEmptyStart = Boolean(this._isLassoCtrlEmptyStart);
          this._isLassoAdditiveSession = false;
          this._isLassoCtrlEmptyStart = false;
          const isTouchUp = Boolean(e && e.pointerType === 'touch');
          const isCtrlAtUp = Boolean(!isTouchUp && ((e && (e.ctrlKey || e.metaKey)) || this.isCtrlPressed));

          // 🌟 [대표님 핵심 기획]: 단순 탭/클릭(이동 거리 12px 미만)이면 올가미 그리기 없이 즉시 완전 해제!
          let isTap = true;
          if (this._lassoStartPos && this.lassoPoints && this.lassoPoints.length > 1) {
            let maxDist = 0;
            for (const pt of this.lassoPoints) {
              const d = Math.hypot(pt.x - this._lassoStartPos.x, pt.y - this._lassoStartPos.y);
              if (d > maxDist) maxDist = d;
            }
            if (maxDist >= 12) {
              isTap = false;
            }
          }
          const prePinchBackup = this._lassoPrePinchBackup;
          this._lassoStartPos = null;
          this._lassoPrePinchBackup = null;

          if (e && e.type === 'pointercancel') {
            if (wasAdditiveSession) {
              this.lassoPoints = [];
              this.lassoBoundingBox = this.calculateStrokesBoundingBox(this.selectedInkStrokes, this.selectedTextLabels);
            } else if (prePinchBackup && ((prePinchBackup.strokes && prePinchBackup.strokes.length > 0) || (prePinchBackup.texts && prePinchBackup.texts.length > 0))) {
              this.selectedInkStrokes = prePinchBackup.strokes || [];
              this.selectedTextLabels = prePinchBackup.texts || [];
              this._lassoSelectionGroups = (Array.isArray(prePinchBackup.groups) && prePinchBackup.groups.length > 0)
                ? prePinchBackup.groups
                : [{ strokes: [...this.selectedInkStrokes], texts: [...this.selectedTextLabels] }];
              this.lassoBoundingBox = prePinchBackup.bbox || null;
              this.lassoPoints = prePinchBackup.points || [];
              if (this.selectedInkStrokes.length > 0) {
                this._lassoExcludedBakeSet = new Set(this.selectedInkStrokes);
                this._inkBakeDirty = true;
              }
            } else {
              this.lassoPoints = [];
            }
            this.syncLassoActionBarUI();
            this.render();
            return;
          }

          if (isTap) {
            if (wasAdditiveSession) {
              // 🛡️ [PC Ctrl 추가 선택 중 짧은 클릭 실수 보호]: 기존 다중 선택 및 올가미 도구 유지
              this.lassoPoints = [];
              this.lassoBoundingBox = this.calculateStrokesBoundingBox(this.selectedInkStrokes, this.selectedTextLabels);
              this._syncLassoSelectionHoverCursor(pos, isCtrlAtUp);
              this.syncLassoActionBarUI();
              if ((this.isAudioRecording || this.isLiveBroadcasting) && typeof this._recordAudioWorkspaceStateIfNeeded === 'function') {
                try { this._recordAudioWorkspaceStateIfNeeded(true); } catch (_) { }
              }
              this.render();
              return;
            }
            if (wasCtrlEmptyStart || isCtrlAtUp) {
              // Ctrl 키를 누른 채 빈 공간을 톡 클릭한 경우 펜 모드로 튕기지 않고 올가미 대기 유지
              this.lassoPoints = [];
              this.canvas.style.cursor = 'crosshair';
              this.syncLassoActionBarUI();
              this.render();
              return;
            }
            // 🌟 [굿노트급 올가미 자동 복귀]: 바깥 빈 공간을 펜/마우스로 '톡' 찍어 해제하면 즉시 필기(pen) 모드로 자동 복귀!
            // (아이패드 손바닥/손가락 터치는 isFingerOrPalmTouch에서 100% 사전 차단되어 절대 풀리지 않음)
            this.selectedInkStrokes = [];
            this.selectedTextLabels = [];
            this._lassoSelectionGroups = [];
            this.lassoBoundingBox = null;
            this.lassoPoints = [];
            this.canvas.classList.remove('is-hover-selection', 'is-hover-curve-handle', 'is-hover-resize-nwse', 'is-hover-resize-nesw', 'is-hover-rotate', 'is-rotating');
            this.setActiveInkTool('pen');
            return;
          }

          const clearSelectedGraphInLasso = () => {
            if (this.selectedHandleIdx !== null || this.isCurveSelected || this.pulseAnimId) {
              this.selectedHandleIdx = null;
              this.isCurveSelected = false;
              if (this.pulseAnimId) {
                cancelAnimationFrame(this.pulseAnimId);
                this.pulseAnimId = null;
              }
              this.renderLayerList();
              this.syncCurveContextBar();
            }
          };

          const hasBackupSelection = Boolean(
            prePinchBackup &&
            ((Array.isArray(prePinchBackup.strokes) && prePinchBackup.strokes.length > 0) ||
              (Array.isArray(prePinchBackup.texts) && prePinchBackup.texts.length > 0))
          );
          const isEffectiveAdditive = Boolean(wasAdditiveSession || (isCtrlAtUp && hasBackupSelection));

          // 드래그 거리 12px 이상 & 3점 이상인 유효한 올가미 루프 판정
          if (this.lassoPoints && this.lassoPoints.length >= 3) {
            const matchedStrokes = this.inkStrokes.filter(s => this.isStrokeInLasso(s, this.lassoPoints));
            const matchedTexts = !this.isGraphCovered
              ? (this.textLabels || []).filter(t => {
                const s = this.mathToScreen(t.mathX, t.mathY);
                return this.isPointInPolygon(s, this.lassoPoints);
              })
              : [];

            if (isEffectiveAdditive) {
              const baseStrokes = wasAdditiveSession
                ? (this.selectedInkStrokes || [])
                : (prePinchBackup && Array.isArray(prePinchBackup.strokes) ? prePinchBackup.strokes : []);
              const baseTexts = wasAdditiveSession
                ? (this.selectedTextLabels || [])
                : (prePinchBackup && Array.isArray(prePinchBackup.texts) ? prePinchBackup.texts : []);
              const liveStrokeSet = new Set(this.inkStrokes || []);
              const liveTextSet = new Set(this.textLabels || []);
              const rawBaseGroups = wasAdditiveSession
                ? (Array.isArray(this._lassoSelectionGroups) ? this._lassoSelectionGroups : [])
                : (prePinchBackup && Array.isArray(prePinchBackup.groups) ? prePinchBackup.groups : []);
              let nextGroups = rawBaseGroups
                .map(g => ({
                  strokes: (g && Array.isArray(g.strokes) ? g.strokes : []).filter(s => liveStrokeSet.has(s)),
                  texts: (g && Array.isArray(g.texts) ? g.texts : []).filter(t => liveTextSet.has(t))
                }))
                .filter(g => g.strokes.length > 0 || g.texts.length > 0);
              if (nextGroups.length === 0 && (baseStrokes.length > 0 || baseTexts.length > 0)) {
                const cleanBS = baseStrokes.filter(s => liveStrokeSet.has(s));
                const cleanBT = baseTexts.filter(t => liveTextSet.has(t));
                if (cleanBS.length > 0 || cleanBT.length > 0) {
                  nextGroups = [{ strokes: cleanBS, texts: cleanBT }];
                }
              }
              const existingStrokeSet = new Set(baseStrokes);
              const existingTextSet = new Set(baseTexts);
              const newlyAddedStrokes = matchedStrokes.filter(s => !existingStrokeSet.has(s));
              const newlyAddedTexts = matchedTexts.filter(t => !existingTextSet.has(t));
              if (newlyAddedStrokes.length > 0 || newlyAddedTexts.length > 0) {
                nextGroups.push({ strokes: newlyAddedStrokes, texts: newlyAddedTexts });
              }
              const mergedStrokeSet = new Set([...baseStrokes, ...matchedStrokes]);
              const mergedTextSet = new Set([...baseTexts, ...matchedTexts]);
              // 원본 Z-order 및 현재 살아있는 객체 참조 100% 보존 병합 (빼기 없이 순수 추가)
              const nextStrokes = (this.inkStrokes || []).filter(s => mergedStrokeSet.has(s));
              const nextTexts = (this.textLabels || []).filter(t => mergedTextSet.has(t));
              clearSelectedGraphInLasso();
              this.selectedInkStrokes = nextStrokes;
              this.selectedTextLabels = nextTexts;
              this._lassoSelectionGroups = nextGroups;
              this.lassoPoints = [];
              if (typeof this._ensureLassoSelectionIds === 'function') {
                this._ensureLassoSelectionIds(nextStrokes, nextTexts);
              }
              this.lassoBoundingBox = this.calculateStrokesBoundingBox(nextStrokes, nextTexts);
              this.canvas.classList.remove('is-hover-curve-handle');
              this._syncLassoSelectionHoverCursor(pos, isCtrlAtUp);
            } else if (matchedStrokes.length > 0 || matchedTexts.length > 0) {
              clearSelectedGraphInLasso();
              this.selectedInkStrokes = matchedStrokes;
              this.selectedTextLabels = matchedTexts;
              this._lassoSelectionGroups = [{ strokes: [...matchedStrokes], texts: [...matchedTexts] }];
              if (typeof this._ensureLassoSelectionIds === 'function') {
                this._ensureLassoSelectionIds(matchedStrokes, matchedTexts);
              }
              this.lassoBoundingBox = this.calculateStrokesBoundingBox(matchedStrokes, matchedTexts);
              this.canvas.classList.remove('is-hover-curve-handle');
              if (isCtrlAtUp) {
                this._syncLassoSelectionHoverCursor(pos, true);
              } else {
                this.canvas.style.cursor = 'move';
              }
            } else {
              const matchedCurveIdx = !this.isGraphCovered ? this.findLassoMatchedCurveIdx(this.lassoPoints) : null;
              this.selectedInkStrokes = [];
              this.selectedTextLabels = [];
              this._lassoSelectionGroups = [];
              this.lassoBoundingBox = null;
              this.lassoPoints = [];
              this.canvas.classList.remove('is-hover-selection', 'is-hover-curve-handle');
              if (matchedCurveIdx !== null) {
                this.activeGraphIdx = matchedCurveIdx;
                this.isCurveSelected = true;
                this.selectedHandleIdx = null;
                this.selectedPwBoundaryIdx = null;
                if (this.pulseAnimId) {
                  cancelAnimationFrame(this.pulseAnimId);
                  this.pulseAnimId = null;
                }
                this.syncControls();
                this.renderLayerList();
                this.renderFuncList();
                this.canvas.style.cursor = 'crosshair';
              } else {
                clearSelectedGraphInLasso();
                this.canvas.style.cursor = 'crosshair';
              }
            }
          } else if (isEffectiveAdditive) {
            const baseStrokes = wasAdditiveSession
              ? (this.selectedInkStrokes || [])
              : (prePinchBackup && Array.isArray(prePinchBackup.strokes) ? prePinchBackup.strokes : []);
            const baseTexts = wasAdditiveSession
              ? (this.selectedTextLabels || [])
              : (prePinchBackup && Array.isArray(prePinchBackup.texts) ? prePinchBackup.texts : []);
            if (!wasAdditiveSession && prePinchBackup) {
              this._lassoSelectionGroups = (Array.isArray(prePinchBackup.groups) && prePinchBackup.groups.length > 0)
                ? prePinchBackup.groups
                : [{ strokes: [...baseStrokes], texts: [...baseTexts] }];
            }
            this.selectedInkStrokes = baseStrokes;
            this.selectedTextLabels = baseTexts;
            this.lassoPoints = [];
            this.lassoBoundingBox = this.calculateStrokesBoundingBox(baseStrokes, baseTexts);
            this._syncLassoSelectionHoverCursor(pos, isCtrlAtUp);
          } else {
            clearSelectedGraphInLasso();
            this.selectedInkStrokes = [];
            this.selectedTextLabels = [];
            this._lassoSelectionGroups = [];
            this.lassoBoundingBox = null;
            this.lassoPoints = [];
            this.canvas.style.cursor = 'crosshair';
            this.canvas.classList.remove('is-hover-selection', 'is-hover-curve-handle');
          }
          if ((this.isAudioRecording || this.isLiveBroadcasting) && typeof this._recordAudioWorkspaceStateIfNeeded === 'function') {
            try { this._recordAudioWorkspaceStateIfNeeded(true); } catch (_) { }
          }
          this.render();
          return;
        }
      }

      if (this.isDrawingInk) {
        if (this._inkHoldTimer) {
          clearTimeout(this._inkHoldTimer);
          this._inkHoldTimer = null;
        }
        if (this.activeInkTool === 'laser' && this.currentMainLaserStroke) {
          const nowPerf = performance.now();
          const HOLD_MS = 1650;
          const recTUp = this.isAudioRecording ? this.getAudioRecordElapsedMs() : undefined;
          if (recTUp !== undefined && this.currentMainLaserStroke._recLaserStroke) {
            this.currentMainLaserStroke._recLaserStroke.tEnd = recTUp;
            this.currentMainLaserStroke._recLaserStroke.holdUntil = recTUp + HOLD_MS;
          }
          if (Array.isArray(this.mainLaserStrokes)) {
            this.mainLaserStrokes.forEach(st => {
              if (st) {
                st.finished = true;
                st.finishedAt = nowPerf;
              }
            });
          }
          this.currentMainLaserStroke = null;
          this.isDrawingInk = false;
          this._hasSceneFreeze = false;
          this._ensureMainLaserLoop();
          return;
        }

        // 일반 필기 마감 시 마지막 펜 끝 좌표를 매끄럽게 마무리 (짧은 획 L===1 포함 100% 마감!)
        // (※ pointerup 시점의 220ms 강제 도형 인식 트리거는 작은 글씨 `3`, `ㄴ`을 떼는 순간 직선으로 둔갑시키므로 제거하고,
        //    펜을 떼지 않고 정식으로 홀드 타이머(_inkHoldTimer)가 만료되었을 때만 도형 인식이 작동하도록 통일!)
        const isCancelOrZero = !e || e.type === 'pointercancel' || (e.clientX === 0 && e.clientY === 0);
        let quickUpScreenPos = null;
        if (!isCancelOrZero) {
          const upPos = getPos(e.touches ? (e.changedTouches ? e.changedTouches[0] : e.touches[0]) : e);
          if (upPos && Number.isFinite(upPos.x) && Number.isFinite(upPos.y)) {
            quickUpScreenPos = { x: upPos.x, y: upPos.y };
            const preUpProfile = this.getDeviceInkProfile();
            const isMouseUp = Boolean(e && e.pointerType === 'mouse');
            const isFreeMultiPtPen = Boolean(
              !isMouseUp &&
              !this._inkHoldDetected &&
              this.currentInkStroke &&
              !this.currentInkStroke._isShiftLine &&
              !this.currentInkStroke.isShape &&
              !this.currentInkStroke.isHighlighter &&
              this._liveBezierScreenPts &&
              this._liveBezierScreenPts.length >= 2
            );
            if (!isFreeMultiPtPen || preUpProfile.useUpEventPos !== false) {
              this._lastRawInkScreenPos = { x: upPos.x, y: upPos.y };
            }
            if (
              this._inkHoldDetected &&
              this.currentInkStroke &&
              this.currentInkStroke._isShiftLine &&
              this.currentInkStroke.shape
            ) {
              if (
                this.currentInkStroke._isQuickShapeStroke &&
                this.currentInkStroke._instantShapeType &&
                this._shiftLineStartScreen &&
                typeof this._computeInstantMainShape === 'function'
              ) {
                const rawDown = this._rawQuickShapeDownScreen || this._shiftLineStartScreen;
                const rawTravel = Math.hypot(upPos.x - rawDown.x, upPos.y - rawDown.y);
                let effUpPos = upPos;
                let snappedUpAnchor = null;
                if (rawTravel >= 3.0 && typeof this._findNearestQuickShapeAnchor === 'function') {
                  const candUp = this._findNearestQuickShapeAnchor(upPos, e, this.currentInkStroke);
                  if (candUp && Math.hypot(candUp.x - this._shiftLineStartScreen.x, candUp.y - this._shiftLineStartScreen.y) >= 3.0) {
                    snappedUpAnchor = candUp;
                    effUpPos = { x: candUp.x, y: candUp.y };
                  }
                }
                if (rawTravel >= 3.0 && Math.hypot(effUpPos.x - this._shiftLineStartScreen.x, effUpPos.y - this._shiftLineStartScreen.y) >= 3.0) {
                  this._quickShapeLastScreen = { x: effUpPos.x, y: effUpPos.y };
                  const isBoardUp = (this.currentInkStroke.target || 'board') === 'board';
                  const isShiftUp = Boolean((e && e.shiftKey) || this.isShiftPressed);
                  const isCtrlUp = Boolean((e && (e.ctrlKey || e.metaKey)) || this.isCtrlPressed);
                  const isAltUp = Boolean((e && e.altKey) || this.isAltPressed);
                  const prevTrackUp = this.currentInkStroke.shape.endTrack;
                  const liveShapePUp = (typeof this.currentInkStroke.shapePressure === 'number') ? this.currentInkStroke.shapePressure : 0.5;
                  const nextShapeUp = this._computeInstantMainShape(
                    this.currentInkStroke._instantShapeType,
                    this._shiftLineStartScreen,
                    effUpPos,
                    isBoardUp,
                    isShiftUp,
                    isCtrlUp,
                    liveShapePUp,
                    this.currentInkStroke.shape.snapped || null,
                    Boolean(snappedUpAnchor),
                    isAltUp
                  );
                  if (nextShapeUp) {
                    if (Array.isArray(prevTrackUp)) nextShapeUp.endTrack = prevTrackUp;
                    this.currentInkStroke.shape = nextShapeUp;
                  }
                }
              } else if (
                this.currentInkStroke.shape.type === 'line' &&
                this.currentInkStroke.shape.start &&
                this.currentInkStroke.shape.end &&
                this.currentInkStroke.shape.start.x === this.currentInkStroke.shape.end.x &&
                this.currentInkStroke.shape.start.y === this.currentInkStroke.shape.end.y
              ) {
                this._updateHeldShape(upPos, Boolean((e && e.altKey) || this.isAltPressed));
              }
            }
          }
        }
        this._restoreLiveTipPatch();
        if (!this._inkHoldDetected && this.currentInkStroke && !this.currentInkStroke.isShape && this._lastRawInkScreenPos && this._liveBezierScreenPts && this._liveBezierScreenPts.length >= 1) {
          const rawEnd = this._lastRawInkScreenPos;
          const curPenStyle = this.currentInkStroke.penStyle || 'ballpen';
          const upInkProfile = this.getDeviceInkProfile();
          if (upInkProfile.deviceType === 'pc' && !this.currentInkStroke.isHighlighter && this._pcMainStrokeFairer) {
            let p = this._lastPressure || 0.5;
            if (curPenStyle === 'fountain') {
              p = Math.max(0.10, p * 0.55);
            } else if (curPenStyle === 'brush') {
              p = Math.max(0.06, p * 0.45);
            }
            const recTUp = this.isAudioRecording ? this.getAudioRecordElapsedMs() : undefined;
            const tailPts = this._pcMainStrokeFairer.finish(rawEnd.x, rawEnd.y, p, recTUp);
            if (recTUp !== undefined && tailPts.length > 0) {
              this.currentInkStroke.tEnd = recTUp;
            }
            for (let k = 0; k < tailPts.length; k++) {
              const fPt = tailPts[k];
              this._liveBezierScreenPts.push({ x: fPt.x, y: fPt.y, p: fPt.p });
              if (this.currentInkStroke.target === 'graph') {
                const m = this.screenToMath(fPt.x, fPt.y);
                this.currentInkStroke.points.push({ x: m.x, y: m.y, p: fPt.p, t: fPt.t });
              } else {
                const bPt = this.screenToBoard(fPt.x, fPt.y);
                this.currentInkStroke.points.push({ x: bPt.x, y: bPt.y, p: fPt.p, t: fPt.t });
              }
              this.drawLiveBezierStep(this._liveBezierScreenPts, this.currentInkStroke, false);
            }
          } else {
            const isIpadUp = (upInkProfile.deviceType === 'ipad');
            const isMouseUp = Boolean(e && e.pointerType === 'mouse');
            const noAirTail = Boolean(!isMouseUp && !this.currentInkStroke.isHighlighter && upInkProfile.useUpEventPos === false);
            const skipMultiPtTail = Boolean(noAirTail && this._liveBezierScreenPts.length >= 2);
            const lastSmoothed = this._liveBezierScreenPts[this._liveBezierScreenPts.length - 1];
            const tailDist = skipMultiPtTail ? 0 : Math.hypot(rawEnd.x - lastSmoothed.x, rawEnd.y - lastSmoothed.y);
            let isLiftOffKick = false;
            const kickMaxDist = 4.5;
            const kickMinCos = 0.55;
            if (!skipMultiPtTail && !this.currentInkStroke.isHighlighter) {
              if (noAirTail && this._liveBezierScreenPts.length === 1 && tailDist > 8.0) {
                isLiftOffKick = true;
              } else if (this._liveBezierScreenPts.length >= 2 && tailDist < kickMaxDist) {
                const prevEndPt = this._liveBezierScreenPts[this._liveBezierScreenPts.length - 2];
                const vxPrev = lastSmoothed.x - prevEndPt.x;
                const vyPrev = lastSmoothed.y - prevEndPt.y;
                const lenPrev = Math.hypot(vxPrev, vyPrev);
                if (lenPrev > 0.35 && tailDist > 1e-4) {
                  const cosTail = (vxPrev * (rawEnd.x - lastSmoothed.x) + vyPrev * (rawEnd.y - lastSmoothed.y)) / (lenPrev * tailDist);
                  if (cosTail < kickMinCos) isLiftOffKick = true;
                }
              }
            }
            const minTailDist = (this._liveBezierScreenPts.length === 1 && !this.currentInkStroke.isHighlighter)
              ? (isIpadUp ? 0.55 : 1.85)
              : 0.15;
            if (!skipMultiPtTail && tailDist >= minTailDist && !isLiftOffKick) {
              const isShortStroke = (this._liveBezierScreenPts.length <= 2);
              const tailKeep = isIpadUp ? 0.20 : 0.25;
              const endX = (this.currentInkStroke.isHighlighter || isShortStroke || tailKeep === 0) ? rawEnd.x : (lastSmoothed.x * tailKeep + rawEnd.x * (1 - tailKeep));
              const endY = (this.currentInkStroke.isHighlighter || isShortStroke || tailKeep === 0) ? rawEnd.y : (lastSmoothed.y * tailKeep + rawEnd.y * (1 - tailKeep));
              let p = this._lastPressure || 0.5;
              if (curPenStyle === 'fountain') {
                p = Math.max(0.10, p * 0.55);
              } else if (curPenStyle === 'brush') {
                p = Math.max(0.06, p * 0.45);
              }
              this._liveBezierScreenPts.push({ x: endX, y: endY, p: p });
              const recTUp = this.isAudioRecording ? this.getAudioRecordElapsedMs() : undefined;
              if (recTUp !== undefined) {
                this.currentInkStroke.tEnd = recTUp;
              }
              if (this.currentInkStroke.target === 'graph') {
                const m = this.screenToMath(endX, endY);
                this.currentInkStroke.points.push({ x: m.x, y: m.y, p: p, t: recTUp });
              } else {
                const bPt = this.screenToBoard(endX, endY);
                this.currentInkStroke.points.push({ x: bPt.x, y: bPt.y, p: p, t: recTUp });
              }
              // 🌟 [핵심 버그 수정]: 꼬리 점(pC)을 추가했을 때는 먼저 직전 중점(mid1)에서 새 중점(mid2)까지의
              // 2차 베지어 구간(isFinalTail = false)을 반드시 이어준 뒤, 아래 마감 단계에서 mid2 -> pC(isFinalTail = true)를 그려야
              // 중간 구간(mid1~mid2)이 비면서 느낌표(!)처럼 끝점이 분리되는 현상이 100% 사라집니다!
              if (!this.currentInkStroke.isHighlighter) {
                this.drawLiveBezierStep(this._liveBezierScreenPts, this.currentInkStroke, false);
              }
            }
          }
        }

        this._pcMainStrokeFairer = null;
        this._lastEraserScreenPos = null;
        this._inkHoldDetected = false;
        this._prevRawInkScreenPos = null;
        const lastRawInkScr = this._lastRawInkScreenPos;
        this._lastRawInkScreenPos = null;
        this._lastMoveEventScreenPos = null;
        this._lastInkSampleTs = null;
        this._lastInkAcceptedTs = null;
        this._inkHoldLastScreenPos = null;
        this._inkHoldTrackState = null;
        this._lastSignificantMoveTime = 0;
        this.isDrawingInk = false;
        const hadSceneFreeze = Boolean(this._hasSceneFreeze && this.sceneFreezeCanvas);
        this._hasSceneFreeze = false;
        this._erasedInCurrentStroke = false;
        this._currentEraseUndoEntry = null;
        this._preDragState = null;
        const finishedStroke = this.currentInkStroke;
        const liveTEndUp = this._getLiveCaptureClockMs();
        if (finishedStroke && liveTEndUp !== null) {
          this._setLiveNonEnumProp(finishedStroke, '_liveLastStampMs', liveTEndUp);
          if (!finishedStroke._isQuickShapeStroke && finishedStroke.shape && Array.isArray(finishedStroke._liveEndTrack)) {
            const ltr = finishedStroke._liveEndTrack;
            const endPtL = finishedStroke.shape.end;
            if (endPtL && ltr.length >= 1) {
              const firstLep = ltr[0];
              let movedLTrack = false;
              for (let ti = 1; ti < ltr.length; ti++) {
                if (Math.hypot(ltr[ti].x - firstLep.x, ltr[ti].y - firstLep.y) > 1e-4) {
                  movedLTrack = true;
                  break;
                }
              }
              if (!movedLTrack && Math.hypot(endPtL.x - firstLep.x, endPtL.y - firstLep.y) > 1e-4) {
                movedLTrack = true;
              }
              if (movedLTrack) {
                ltr.push({ lt: liveTEndUp, x: endPtL.x, y: endPtL.y });
              } else {
                delete finishedStroke._liveEndTrack;
              }
            } else {
              delete finishedStroke._liveEndTrack;
            }
          }
        }
        if (finishedStroke && this.isAudioRecording) {
          finishedStroke.tEnd = this.getAudioRecordElapsedMs();
          if (!finishedStroke._isQuickShapeStroke && finishedStroke.shape && Array.isArray(finishedStroke.shape.endTrack)) {
            const tr = finishedStroke.shape.endTrack;
            const endPt = finishedStroke.shape.end;
            if (endPt && tr.length >= 1) {
              const firstEp = tr[0];
              let movedTrack = false;
              for (let ti = 1; ti < tr.length; ti++) {
                if (Math.hypot(tr[ti].x - firstEp.x, tr[ti].y - firstEp.y) > 1e-4) {
                  movedTrack = true;
                  break;
                }
              }
              if (!movedTrack && Math.hypot(endPt.x - firstEp.x, endPt.y - firstEp.y) > 1e-4) {
                movedTrack = true;
              }
              if (movedTrack) {
                tr.push({ t: Math.round(finishedStroke.tEnd), x: endPt.x, y: endPt.y });
              } else {
                delete finishedStroke.shape.endTrack;
              }
            } else {
              delete finishedStroke.shape.endTrack;
            }
          }
        }
        const shiftStartScr = this._shiftLineStartScreen;
        const quickLastScr = this._quickShapeLastScreen;
        const rawDownScr = this._rawQuickShapeDownScreen;
        const quickRawEndScr = quickUpScreenPos || this._quickShapeRawMoveScreen || lastRawInkScr;
        const hadEndSnapUp = Boolean(
          this._activeShapeEndSnap ||
          (finishedStroke && finishedStroke.shape && finishedStroke.shape.snapped === 'endpoint')
        );
        const hadQuickSnapVisualOnUp = Boolean(
          this._activeShapeStartSnap ||
          this._activeShapeEndSnap ||
          this._hoverShapeSnapAnchor ||
          this._shapeSnapPulse
        );
        this._shiftLineStartScreen = null;
        this._quickShapeLastScreen = null;
        this._quickShapeRawMoveScreen = null;
        this._rawQuickShapeDownScreen = null;
        this._activeShapeStartSnap = null;
        this._activeShapeEndSnap = null;
        this._hoverShapeSnapAnchor = null;
        if (typeof this._clearQuickShapeSnapPulse === 'function') {
          this._clearQuickShapeSnapPulse();
        } else {
          this._shapeSnapPulse = null;
        }
        if (hadQuickSnapVisualOnUp && typeof this.renderQuickShapeOverlay === 'function') {
          this.renderQuickShapeOverlay();
        }
        if (finishedStroke && finishedStroke._isShiftLine) {
          const wasQuickShape = Boolean(finishedStroke._isQuickShapeStroke);
          const finishedInstantType = finishedStroke._instantShapeType || null;
          delete finishedStroke._isShiftLine;
          delete finishedStroke._isQuickShapeStroke;
          delete finishedStroke._instantShapeType;
          if (wasQuickShape) {
            const isBoardTarget = (finishedStroke.target || 'board') === 'board';
            const s1 = shiftStartScr;
            const s2 = quickLastScr || shiftStartScr;
            const dragDistPx = (s1 && s2) ? Math.hypot(s2.x - s1.x, s2.y - s1.y) : 0;
            const rawDistPx = (rawDownScr && quickRawEndScr)
              ? Math.hypot(quickRawEndScr.x - rawDownScr.x, quickRawEndScr.y - rawDownScr.y)
              : dragDistPx;
            const isQuickDotFallback = Boolean(dragDistPx < 3.0 || rawDistPx < 3.0 || !finishedStroke.shape);
            this._finalizeShiftLinePressure(
              finishedStroke,
              isCancelOrZero ? null : e,
              s2 ? s2.x : NaN,
              s2 ? s2.y : NaN,
              isQuickDotFallback
            );
            if (isQuickDotFallback) {
              finishedStroke.shape = null;
              finishedStroke.isShape = false;
              delete finishedStroke.shapeSnapAt;
              this._quickShapeHoverSuppressGate = null;
              this._inkBakeDirty = true;
            } else {
              const gatePt = quickUpScreenPos || s2 || s1;
              this._quickShapeHoverSuppressGate = (gatePt && Number.isFinite(gatePt.x) && Number.isFinite(gatePt.y))
                ? { x: gatePt.x, y: gatePt.y, exitRad: 24 }
                : null;
              const finalShapeP = (typeof finishedStroke.shapePressure === 'number') ? finishedStroke.shapePressure : 0.5;
              finishedStroke.shape.p = finalShapeP;
              if (liveTEndUp !== null && Array.isArray(finishedStroke._liveEndTrack) && s2) {
                const endCoordL = isBoardTarget ? this.screenToBoard(s2.x, s2.y) : this.screenToMath(s2.x, s2.y);
                const modMaskEndL =
                  (Boolean((e && e.shiftKey) || this.isShiftPressed) ? 1 : 0) |
                  (Boolean((e && (e.ctrlKey || e.metaKey)) || this.isCtrlPressed) ? 2 : 0) |
                  (hadEndSnapUp ? 4 : 0) |
                  (Boolean((e && e.altKey) || this.isAltPressed) ? 8 : 0) |
                  (this.useMagneticSnap === false ? 16 : 0);
                finishedStroke._liveEndTrack.push({
                  lt: liveTEndUp,
                  x: endCoordL.x,
                  y: endCoordL.y,
                  m: modMaskEndL
                });
              } else if (finishedStroke._liveEndTrack) {
                delete finishedStroke._liveEndTrack;
              }
              if (this.isAudioRecording && Array.isArray(finishedStroke.shape.endTrack) && s2) {
                const endCoord = isBoardTarget ? this.screenToBoard(s2.x, s2.y) : this.screenToMath(s2.x, s2.y);
                const modMaskEnd =
                  (Boolean((e && e.shiftKey) || this.isShiftPressed) ? 1 : 0) |
                  (Boolean((e && (e.ctrlKey || e.metaKey)) || this.isCtrlPressed) ? 2 : 0) |
                  (hadEndSnapUp ? 4 : 0) |
                  (Boolean((e && e.altKey) || this.isAltPressed) ? 8 : 0) |
                  (this.useMagneticSnap === false ? 16 : 0);
                finishedStroke.shape.endTrack.push({
                  t: Math.round(finishedStroke.tEnd),
                  x: endCoord.x,
                  y: endCoord.y,
                  m: modMaskEnd
                });
              } else if (finishedStroke.shape.endTrack) {
                delete finishedStroke.shape.endTrack;
              }
              if (typeof this._buildMainShapeRepresentativePoints === 'function') {
                const repPts = this._buildMainShapeRepresentativePoints(
                  finishedStroke.shape,
                  isBoardTarget,
                  finalShapeP,
                  finishedStroke.tStart,
                  finishedStroke.tEnd
                );
                if (repPts && repPts.length > 0) {
                  finishedStroke.points = repPts;
                }
              }
              delete finishedStroke._rawBounds;
              // 🌟 호/곡선(B) 선분 작도 직후(길이 10px 이상): 가운데 곡률 조절 핸들(●) 즉시 활성화!
              if (finishedInstantType === 'arc' && dragDistPx >= 10.0) {
                if (this.isAudioRecording) {
                  finishedStroke.arcLineEndAt = Math.round(finishedStroke.tEnd);
                }
                if (liveTEndUp !== null) {
                  this._setLiveNonEnumProp(finishedStroke, '_liveArcLineEndAt', liveTEndUp);
                }
                if (typeof this._ensureArcEndpointsMeta === 'function') {
                  this._ensureArcEndpointsMeta(finishedStroke);
                }
                this._pendingArcEditStroke = finishedStroke;
                this._arcEditSnapKind = 'line';
                this._arcEditLabel = '';
              }
            }
          } else {
            let lineDistPx = 0;
            let shiftEndScr = null;
            if (finishedStroke.shape && finishedStroke.shape.type === 'line' && finishedStroke.shape.start && finishedStroke.shape.end) {
              const isBoardTarget = (finishedStroke.target || 'board') === 'board';
              const s1 = shiftStartScr || (isBoardTarget
                ? this.boardToScreen(finishedStroke.shape.start.x, finishedStroke.shape.start.y)
                : this.mathToScreen(finishedStroke.shape.start.x, finishedStroke.shape.start.y));
              const s2 = isBoardTarget
                ? this.boardToScreen(finishedStroke.shape.end.x, finishedStroke.shape.end.y)
                : this.mathToScreen(finishedStroke.shape.end.x, finishedStroke.shape.end.y);
              shiftEndScr = s2;
              lineDistPx = Math.hypot(s2.x - s1.x, s2.y - s1.y);
            }
            const isShiftDotFallback = (lineDistPx < 2.5);
            this._finalizeShiftLinePressure(
              finishedStroke,
              isCancelOrZero ? null : e,
              shiftEndScr ? shiftEndScr.x : NaN,
              shiftEndScr ? shiftEndScr.y : NaN,
              isShiftDotFallback
            );
            if (isShiftDotFallback) {
              finishedStroke.shape = null;
              finishedStroke.isShape = false;
              delete finishedStroke.shapeSnapAt;
              this._inkBakeDirty = true;
            } else {
              const finalShiftP = (typeof finishedStroke.shapePressure === 'number') ? finishedStroke.shapePressure : 0.5;
              if (Array.isArray(finishedStroke.points)) {
                for (let pi = 0; pi < finishedStroke.points.length; pi++) {
                  if (finishedStroke.points[pi]) finishedStroke.points[pi].p = finalShiftP;
                }
                if (finishedStroke.shape && finishedStroke.shape.end && finishedStroke.points.length <= 1) {
                  finishedStroke.points.push({
                    x: finishedStroke.shape.end.x,
                    y: finishedStroke.shape.end.y,
                    p: finalShiftP,
                    t: finishedStroke.tEnd
                  });
                }
              }
            }
          }
        }
        this.currentInkStroke = null;
        this._lastInkScreenPos = null;
        if (!finishedStroke && !hadSceneFreeze) {
          this._liveBezierScreenPts = null;
          if (this._inkBakeDirty) {
            this.requestRender();
          }
          return;
        }

        // 🌟 [0ms 초고속 잉크 히스토리 푸시 & 비동기 증분 베이킹 (Zero-Blocking PointerUp)] 🌟
        if (finishedStroke && finishedStroke.points && finishedStroke.points.length > 0) {
          this.undoStack.push({ type: 'stroke_add', stroke: finishedStroke });
          if (this.undoStack.length > this.maxHistory) this.undoStack.shift();
          this.redoStack = [];

          // 형광펜(isHighlighter) 획이 기존 일반 펜 획과 겹치지 않으면 1획만 즉시 오프스크린 합성(0.05ms),
          // 일반 펜 획과 1px이라도 근접하면 하단 레이어(Pass 1)로 내려가 검은 글씨 뒤로 깔리도록 2-Pass 캐시 리빌드!
          if (
            finishedStroke.isHighlighter &&
            !finishedStroke.isShape &&
            typeof this._canFastBakeCompletedHighlighter === 'function' &&
            this._canFastBakeCompletedHighlighter(finishedStroke)
          ) {
            if (!Array.isArray(this._pendingIncrementalBakeStrokes)) {
              this._pendingIncrementalBakeStrokes = [];
            }
            this._pendingIncrementalBakeStrokes.push(finishedStroke);
            this._flushPendingIncrementalBakes();
          } else if (
            finishedStroke.isDashed &&
            !finishedStroke.isHighlighter &&
            !finishedStroke.isShape &&
            !this._inkBakeDirty &&
            (!this._inkBakeCamera || (
              this._inkBakeCamera.panX === (this.panX || 0) &&
              this._inkBakeCamera.panY === (this.panY || 0) &&
              this._inkBakeCamera.zoomLevel === (this.zoomLevel || 1.0) &&
              this._inkBakeCamera.boardPanX === (this.boardPanX || 0) &&
              this._inkBakeCamera.boardPanY === (this.boardPanY || 0) &&
              this._inkBakeCamera.boardZoom === (this.boardZoom || 1.0) &&
              this._inkBakeCamera.boardZoomOffsetX === (this.boardZoomOffsetX || 0) &&
              this._inkBakeCamera.boardZoomOffsetY === (this.boardZoomOffsetY || 0)
            ))
          ) {
            if (!Array.isArray(this._pendingIncrementalBakeStrokes)) {
              this._pendingIncrementalBakeStrokes = [];
            }
            this._pendingIncrementalBakeStrokes.push(finishedStroke);
            this._flushPendingIncrementalBakes();
          } else if (finishedStroke.isHighlighter || finishedStroke.isShape || finishedStroke.isDashed) {
            this._inkBakeDirty = true;
          }

          // 🌟 [무렉(Zero-Stutter) 마감 & 단획·점 100% 즉시 반영]: 일반 실선 펜 획은 pointerup 입력 핸들러 안에서
          // 절대 전체 화면 render(), rebuildInkCache(), 오프스크린 베이킹, DOM 버튼 갱신을 동기 실행하지 않고,
          // 현재 획 끝점만 즉시 캔버스에 그린 뒤(0.01ms) 증분 베이킹 큐에 위임하여 연속 필기(`ㄴ` 받침 등) 씹힘을 원천 차단합니다!
          // (카메라 이동/핀치 직후 리빌드 유예 중 _inkBakeDirty가 남아 있을 때 바로 펜을 댄 경우에도 동기 리빌드 폭발 차단!)
          const canFastFinishOverCameraDirty = Boolean(
            !this._inkBakeDirty ||
            (this._hasBakedStrokes && this._inkBakeCamera && !this._lassoExcludedBakeSet)
          );
          if (!finishedStroke.isHighlighter && !finishedStroke.isDashed && !finishedStroke.isShape && canFastFinishOverCameraDirty) {
            if (this._needPostStrokeSceneRefresh) {
              this._needPostStrokeSceneRefresh = false;
              this._liveBezierScreenPts = null;
              this.updateUndoRedoUI();
              this.render();
              return;
            }
            if (this._liveBezierScreenPts && this._liveBezierScreenPts.length >= 1) {
              this.drawLiveBezierStep(this._liveBezierScreenPts, finishedStroke, true);
            } else {
              this.renderSingleStroke(this.ctx, finishedStroke, null, false);
            }
            this._liveBezierScreenPts = null;
            this._queueIncrementalStrokeBake(finishedStroke);
            if (this._inkBakeDirty && typeof this._scheduleIdleInkCacheRebuild === 'function') {
              this._scheduleIdleInkCacheRebuild(650);
            }
            return;
          }
          this.updateUndoRedoUI();
        }

        this._liveBezierScreenPts = null;
        this.render();
        return;
      }

      const wasDraggingPwBoundary = (this.activePwDragIdx !== null);
      const wasDraggingHandle = (this.draggedHandleIdx !== null);
      const wasDraggingCurve = Boolean(this.isDraggingCurve);
      this.activePwDragIdx = null;
      this.draggingPwBoundary = null;
      this.draggedHandleIdx = null;
      this._dragHandleFoldSigns = null;
      this.isDraggingCurve = false;
      this._curveDragEligible = false;
      this.snapActiveX = false;
      this.snapActiveY = false;
      this.axisSnapActiveX = false;
      this.axisSnapActiveY = false;
      this.snappedPoints = [];

      if (this.curveContextBar) {
        this.curveContextBar.classList.remove('dimmed');
      }

      if (this.isInkMode && this.activeInkTool !== 'select' && !(this.activeInkTool === 'lasso' && this.isCurveSelected)) {
        this.selectedHandleIdx = null;
        this.draggedHandleIdx = null;
        this.isCurveSelected = false;
        if (this.pulseAnimId) {
          cancelAnimationFrame(this.pulseAnimId);
          this.pulseAnimId = null;
        }
      } else if (this.downInfo) {
        const pos = getPos(e.touches ? (e.changedTouches ? e.changedTouches[0] : e.touches[0]) : e);
        const moveDist = Math.hypot(pos.x - this.downInfo.x, pos.y - this.downInfo.y);

        // [대표님 핵심 기획]: 핸들을 클릭했거나 드래그한 경우, 마우스를 뗀 후에도 해당 핸들을 확실하게 선택 상태로 유지!
        // 그래야 자석에 붙인 직후 곧바로 키보드 방향키(상하좌우)로 미세 조정 및 탈출이 100% 작동합니다.
        if (this.downInfo.hitHandleIdx !== null) {
          this.selectedHandleIdx = this.downInfo.hitHandleIdx;
          this.isCurveSelected = true;
          this.startPulseLoop();
        } else if (this.downInfo.hitCurveIdx !== null || wasDraggingCurve) {
          // 🌟 [대표님 절대 규칙 100% 구현]:
          // 1. 선을 먼저 클릭하면 핸들러가 나온다.
          // 2. 조작 상태니 몸통을 움직이면 이동해야 한다. 이동 후에도 핸들러는 계속 유지된다!
          // 3. 오직 빈 화면을 클릭해야만 핸들러가 사라진다!
          this.isCurveSelected = true;
          this.selectedHandleIdx = null;
          this.renderLayerList();
        } else {
          // 🌟 [대표님 핵심 기획]:
          // 1) 손날이나 손가락(touch)으로 화면을 건드리거나 이동할 때는 핸들러가 절대 사라지지 않음!
          // 2) 펜슬(pen)이나 마우스(mouse)로도 화면을 드래그 이동(moveDist >= 8px)할 때는 핸들러 유지!
          // 3) 오직 펜슬(pen)이나 마우스(mouse)로 그래프 밖 빈 공간을 이동 없이 '툭' 건드렸을 때(moveDist < 8px)만 핸들러 해제!
          const isCancelUp = Boolean(e && e.type === 'pointercancel');
          const upPType = (e && e.pointerType)
            ? e.pointerType
            : ((this.downInfo && this.downInfo.pointerType) ? this.downInfo.pointerType : (e && (e.touches || e.changedTouches) ? 'touch' : 'mouse'));
          if (!isCancelUp && (upPType === 'pen' || upPType === 'mouse' || (upPType === 'touch' && !this.isStylusPalmRejectionActive())) && moveDist < 8) {
            this.selectedHandleIdx = null;
            this.isCurveSelected = false;
            this.selectedPwBoundaryIdx = null;
            if (this.pulseAnimId) {
              cancelAnimationFrame(this.pulseAnimId);
              this.pulseAnimId = null;
            }
            this.renderLayerList();
            this.syncCurveContextBar();
          }
        }
      }

      if (this.isBoardPanning) {
        this.updateProblemCardPosition();
      }
      const wasPanningAny = Boolean(this.isPanning || this.isBoardPanning);
      const prevDownInfo = this.downInfo;
      this.isPanning = false;
      this.isBoardPanning = false;
      if (wasPanningAny && this._inkBakeDirty && typeof this._scheduleIdleInkCacheRebuild === 'function') {
        this._scheduleIdleInkCacheRebuild(140);
      }
      this.boardPanStart = null;
      document.body.classList.remove('space-pan-dragging');
      this.isDraggingVf = false;
      this.isResizingVf = false;
      this.isResizingStage = false;
      this.isMovingStage = false;
      this.stageDragStart = null;
      this.isDraggingTextLabel = false;
      this.draggedTextLabelId = null;
      this._textDragStartScreen = null;
      this._textDragMoved = false;
      this.downInfo = null;
      this.curveFeatsSnapshot = null;
      if (!wasPanningAny || wasDraggingHandle || wasDraggingCurve || wasDraggingPwBoundary) {
        this.syncControls();
      }

      if (this.isSpacePressed || (this.isShiftPressed && !(this.isInkMode && this.activeInkTool !== 'select'))) {
        this.updateInkCursor();
        this.canvas.style.cursor = 'move';
      } else if (this.isInkMode && this.activeInkTool === 'select') {
        this.updateInkCursor();
        this.canvas.style.cursor = 'default';
      } else if (this.isInkMode) {
        this.updateInkCursor();
      } else if (this.isDropLineMode) {
        this.canvas.style.cursor = 'crosshair';
      } else if (wasDraggingHandle || (prevDownInfo && prevDownInfo.hitHandleIdx !== null && prevDownInfo.hitHandleIdx !== undefined)) {
        this.canvas.style.cursor = 'pointer';
      } else if (wasDraggingCurve || (prevDownInfo && prevDownInfo.hitCurveIdx !== null && prevDownInfo.hitCurveIdx !== undefined && this.isCurveSelected)) {
        this.canvas.style.cursor = 'move';
      } else {
        this.canvas.style.cursor = 'default';
      }

      // 마우스/터치 드래그로 상태가 실제로 변했으면 히스토리 스택에 푸시! (단, 뷰어 그래프 터치 체험 중에는 편집 히스토리 오염 차단)
      if (this._preDragState) {
        const isViewerTouchDrag = Boolean(typeof document !== 'undefined' && document.body && document.body.classList.contains('viewer-graph-touch-mode'));
        if (!isViewerTouchDrag) {
          const afterSnap = this.getHistorySnapshot();
          if (this._preDragState !== afterSnap) {
            this.undoStack.push(this._preDragState);
            if (this.undoStack.length > this.maxHistory) this.undoStack.shift();
            this.redoStack = [];
            this.updateUndoRedoUI();
          }
        }
        this._preDragState = null;
      }

      this.render();
    };

    this._triggerCanvasPointerCancelUp = (ptrType = 'pen') => {
      handleUp({ type: 'pointercancel', pointerType: ptrType, clientX: 0, clientY: 0 });
    };

    let lastPointerDownTime = 0;
    let lastPointerMoveTime = 0;
    let lastPointerUpTime = 0;

    if (window.PointerEvent) {
      window.addEventListener('pointerdown', (e) => {
        if (this.isPdfModalOpen) return;
        // 🌟 캔버스에 손날(touch)이든 펜(pen)이든 닿는 즉시 e.preventDefault()를 실행해 Safari 기본 제스처 개입을 차단!
        if (e.target === this.canvas && e.cancelable !== false) {
          e.preventDefault();
        }
        const nowT = Date.now();
        if (e.pointerType === 'touch') {
          if (e.target === this.canvas) {
            if (this._uiPointerIds && e.pointerId !== undefined) this._uiPointerIds.delete(e.pointerId);
            return;
          }
          // 🌟 문제 카드·그래프 카드·스티커 위에서 두 손가락 터치(2-Finger Pan/Pinch)가 시작될 때도
          // 카드 개별 드래그를 즉시 취소하고 칠판 전체 2손가락 화면 이동/줌으로 매끄럽게 전환!
          const isCardOrStickerBodyTouch = Boolean(
            e.target &&
            e.target.closest &&
            e.target.closest('#problemCardWidget, #graphCardWidget, .extra-problem-card-widget, .extra-graph-card-widget, #workspaceStickerOverlay, .workspace-sticker-item') &&
            !e.target.closest('button, .card-btn, .problem-card-actions, .pip-header-curve-tools, .problem-card-resize-handle, .card-fold-triangle-btn, .card-title-fold-btn') &&
            !isAnyModalOrOverlayBlockingCanvas()
          );
          if (isCardOrStickerBodyTouch) {
            if (e.cancelable !== false) e.preventDefault();
            const ignoredOnCard = this._shouldIgnoreCanvasTouchPointer(e);
            const allowSingleTouchStickerItem = Boolean(
              !this.isStudentAudioVideoOnlyMode &&
              !this._isAudioReplayActive &&
              this.activeInkTool !== 'eraser' &&
              !(this.isDrawingInk || this.isStylusDrawing || this.isLassoSelecting || this.isDrawingSticker) &&
              !(this._lastPenActiveTime && (nowT - this._lastPenActiveTime < 450)) &&
              !this._pinchState &&
              !this._pinchWasActiveInGesture &&
              (!this.activePointers || this.activePointers.size <= 1) &&
              e.target &&
              e.target.closest &&
              e.target.closest('.card-sticker-item')
            );
            if ((ignoredOnCard && !allowSingleTouchStickerItem) || this._pinchState || (this.activePointers && this.activePointers.size >= 2)) {
              e.stopPropagation();
              if (this._uiPointerIds && e.pointerId !== undefined) this._uiPointerIds.delete(e.pointerId);
              return;
            }
          }
          if (e.pointerId !== undefined) {
            if (!this._uiPointerIds) this._uiPointerIds = new Set();
            this._uiPointerIds.add(e.pointerId);
          }
          return;
        }
        if (e.pointerType === 'pen') {
          this._markStylusPenDetected();
          this._lastPenActiveTime = nowT;
          this._tappingBoardSticker = null;
          if (
            this._activeDrawingPointerType !== 'pen' &&
            this._activeDrawingPointerType !== 'mouse' &&
            (this._hasActiveCanvasPrimaryInteraction() || this.isPanning || this.isBoardPanning)
          ) {
            this._abortTouchCanvasInteractionForPinch();
          }
          if (this._isDraggingOrResizingAnyCard) {
            this._cancelAllActiveCardDrags();
          }
          const hadActivePinchOnPenDown = Boolean(this._pinchState || this._pinchWasActiveInGesture);
          if (this.activePointers) this.activePointers.clear();
          this._pinchState = null;
          this._pinchWasActiveInGesture = false;
          this._pinchHadActiveMoveInGesture = false;
          if (hadActivePinchOnPenDown) {
            this._hasSceneFreeze = false;
            this.requestRender();
          }
          if (e.target === this.canvas && !this.isSpacePressed && e.button !== 1 && !isAnyModalOrOverlayBlockingCanvas()) {
            if (this._uiPointerIds && e.pointerId !== undefined) this._uiPointerIds.delete(e.pointerId);
            return;
          }
        }
        const isEffectivePenDown = (e.pointerType === 'pen');
        if (!this._uiPointerIds) this._uiPointerIds = new Set();
        const isNotCanvas = (e.target !== this.canvas);
        const isUI = isClickableUI(e.target);
        const isModal = isAnyModalOrOverlayBlockingCanvas();

        const isOnCardOrStickerSurface = Boolean(
          e.target &&
          e.target !== this.canvas &&
          e.target.closest &&
          e.target.closest('#problemCardWidget, #graphCardWidget, .extra-problem-card-widget, .extra-graph-card-widget, #workspaceStickerOverlay, .workspace-sticker-item')
        );
        const isBlockedMouseDown = isBlockedMouseCanvasButton(e);
        const canSpaceOrWheelCapturePan = Boolean(
          !isBlockedMouseDown &&
          (e.button === 1 || (this.isSpacePressed && (isEffectivePenDown || e.button === 0)))
        );
        if (canSpaceOrWheelCapturePan && !isModal && (e.target === this.canvas || isOnCardOrStickerSurface)) {
          if (e.pointerId !== undefined) this._uiPointerIds.delete(e.pointerId);
          if (e.target !== this.canvas) {
            if (e.cancelable !== false) e.preventDefault();
            e.stopPropagation();
            lastPointerDownTime = nowT;
            this.isPointerDownOnCanvas = true;
            this._pointerDownStart = { time: nowT, x: e.clientX, y: e.clientY };
            this._activeDrawingPointerId = e.pointerId;
            this._activeDrawingPointerType = isEffectivePenDown ? 'pen' : (e.pointerType || 'mouse');
            this._activePenHadContactSignal = isEffectivePenDown
              ? Boolean((typeof e.buttons === 'number' && e.buttons > 0) || (typeof e.pressure === 'number' && e.pressure > 0))
              : false;
            handleDown(e);
            return;
          }
        }

        const shouldBlockAsUI = isEffectivePenDown
          ? (isUI || isModal || isOnCardOrStickerSurface)
          : (isNotCanvas || isUI || isModal || isBlockedMouseDown);
        if (shouldBlockAsUI && !canSpaceOrWheelCapturePan) {
          if (e.pointerId !== undefined) this._uiPointerIds.add(e.pointerId);
        } else {
          if (e.pointerId !== undefined) this._uiPointerIds.delete(e.pointerId);
        }
      }, { capture: true, passive: false });

      this.canvas.addEventListener('pointerdown', (e) => {
        if (this.isWaitingForFilePicker) {
          if (typeof this._finishWaitingForFilePicker === 'function') {
            this._finishWaitingForFilePicker();
          } else {
            this.isWaitingForFilePicker = false;
          }
        }
        if (this._needsInkCursorRefreshOnMove) {
          this._needsInkCursorRefreshOnMove = false;
          this.updateInkCursor();
        }
        if (e.cancelable !== false) {
          e.preventDefault();
        }
        if (e.pointerType === 'touch') {
          if (
            (this.activeEditingLabel || this.activeEditingTextId) &&
            !this.isTextEditingJustStarted &&
            !(this._lastPenActiveTime && (Date.now() - this._lastPenActiveTime < 450)) &&
            (!this.activePointers || this.activePointers.size <= 1)
          ) {
            if (this.activeEditingLabel) {
              const dlRect = this.dropLineInputEl ? this.dropLineInputEl.getBoundingClientRect() : null;
              if (!dlRect || e.clientX < dlRect.left || e.clientX > dlRect.right || e.clientY < dlRect.top || e.clientY > dlRect.bottom) {
                this.commitEditingDropLineLabel();
              }
            }
            if (this.activeEditingTextId) {
              const txtRect = this.canvasTextInputEl ? this.canvasTextInputEl.getBoundingClientRect() : null;
              if (!txtRect || e.clientX < txtRect.left || e.clientX > txtRect.right || e.clientY < txtRect.top || e.clientY > txtRect.bottom) {
                this.commitEditingTextLabel();
              }
            }
          }
          if (this._shouldIgnoreCanvasTouchPointer(e)) {
            if (
              !this.isStudentAudioVideoOnlyMode &&
              !this._isAudioReplayActive &&
              this.activeInkTool !== 'eraser' &&
              !isClickableUI(e.target) &&
              !isAnyModalOrOverlayBlockingCanvas() &&
              !this._pinchState &&
              !this._pinchWasActiveInGesture &&
              (!this.activePointers || this.activePointers.size <= 1) &&
              !(this._lastPenActiveTime && (Date.now() - this._lastPenActiveTime < 450))
            ) {
              const tPos = getPos(e);
              const hitStk = this.findBoardStickerAtScreenPos(tPos);
              if (hitStk && hitStk.sticker) {
                this._tappingBoardSticker = {
                  sticker: hitStk.sticker,
                  startX: tPos.x,
                  startY: tPos.y,
                  moved: false,
                  pointerId: (e.pointerId !== undefined) ? e.pointerId : null,
                  pinchSeq: this._pinchGestureSeq || 0
                };
              }
            }
            return;
          }
        }
        if (isClickableUI(e.target) || isAnyModalOrOverlayBlockingCanvas()) {
          return;
        }
        if (this._uiPointerIds && e.pointerId !== undefined) {
          this._uiPointerIds.delete(e.pointerId);
        }
        const nowT = Date.now();
        lastPointerDownTime = nowT;
        const isEffectivePen = (e.pointerType === 'pen');

        if (e.pointerType === 'touch') {
          this.isPointerDownOnCanvas = true;
          this._pointerDownStart = { time: nowT, x: e.clientX, y: e.clientY };
          this._activePenHadContactSignal = false;
          if (!this.isStylusPalmRejectionActive()) {
            this._activeDrawingPointerId = e.pointerId;
            this._activeDrawingPointerType = 'touch';
          }
          handleDown(e);
          return;
        }
        if (isEffectivePen || e.pointerType === 'mouse' || !e.pointerType) {
          if (e.cancelable !== false) {
            e.preventDefault();
          }
          if (isBlockedMouseCanvasButton(e)) {
            if (this._uiPointerIds && e.pointerId !== undefined) {
              this._uiPointerIds.add(e.pointerId);
            }
            return;
          }
          if (isEffectivePen) {
            this._markStylusPenDetected();
            this._lastPenActiveTime = nowT;
          }
          if (this.activePointers) {
            this.activePointers.clear();
          }
          this._pinchWasActiveInGesture = false;
          if (this.isPanning || this.isBoardPanning || this._pinchState) {
            this.isPanning = false;
            this.isBoardPanning = false;
            this._pinchState = null;
            this._pinchHadActiveMoveInGesture = false;
            this._activePanPointerId = null;
            this._hasSceneFreeze = false;
          }
          this.isPointerDownOnCanvas = true;
          this._pointerDownStart = { time: nowT, x: e.clientX, y: e.clientY };
          this._activeDrawingPointerId = e.pointerId;
          this._activeDrawingPointerType = isEffectivePen ? 'pen' : (e.pointerType || 'mouse');
          this._activePenHadContactSignal = isEffectivePen
            ? Boolean((typeof e.buttons === 'number' && e.buttons > 0) || (typeof e.pressure === 'number' && e.pressure > 0))
            : false;
          handleDown(e);
          return;
        }
      }, { passive: false });

      window.addEventListener('pointermove', (e) => {
        if (this.isPdfModalOpen) return;
        if (e.target === this.canvas && e.cancelable !== false) {
          e.preventDefault();
        }
        // 🌟 [활성 펜 필기·도넛 스와이프 중 0.001ms 직통 패스트패스]:
        // 현재 드로잉/스와이프 중인 펜의 pointerId와 일치하는 이벤트는 메뉴/UI DOM 히트테스트를 100% 생략하고 즉시 handleMove로 직행합니다!
        if (
          (this.isDrawingInk || this.isStylusDrawing || (this.isQuickDonutPaletteOpen && this._quickDonutIsSwipeSelecting)) &&
          this._activeDrawingPointerId !== null &&
          this._activeDrawingPointerId !== undefined &&
          e.pointerId === this._activeDrawingPointerId
        ) {
          const nowT = Date.now();
          lastPointerMoveTime = nowT;
          this._isPointerInsideWindow = true;
          this._lastPointerEvent = e;
          if (
            e.pointerType === 'pen' &&
            this._activePenHadContactSignal &&
            e.isTrusted !== false &&
            typeof e.buttons === 'number' &&
            e.buttons === 0 &&
            !(typeof e.pressure === 'number' && e.pressure > 0)
          ) {
            this.isPointerDownOnCanvas = false;
            this._activeDrawingPointerId = null;
            this._activeDrawingPointerType = null;
            this._activePenHadContactSignal = false;
            handleUp({ type: 'pointercancel', pointerType: 'pen', clientX: 0, clientY: 0 });
            return;
          }
          if (e.pointerType === 'touch' && this.activePointers && this.activePointers.has(e.pointerId)) {
            const prevPt = this.activePointers.get(e.pointerId);
            if (prevPt) {
              const downX = typeof prevPt.downX === 'number' ? prevPt.downX : e.clientX;
              const downY = typeof prevPt.downY === 'number' ? prevPt.downY : e.clientY;
              const stepDist = Math.hypot(e.clientX - prevPt.x, e.clientY - prevPt.y);
              prevPt.x = e.clientX;
              prevPt.y = e.clientY;
              prevPt.maxTravel = Math.max(
                typeof prevPt.maxTravel === 'number' ? prevPt.maxTravel : 0,
                Math.hypot(e.clientX - downX, e.clientY - downY)
              );
              if (stepDist >= 3.5) prevPt.time = nowT;
            }
          }
          if (e.pointerType === 'pen') {
            this._lastPenActiveTime = nowT;
          }
          handleMove(e);
          return;
        }
        if (e.pointerType === 'touch') {
          const isUiTouchMove = Boolean(this._uiPointerIds && e.pointerId !== undefined && this._uiPointerIds.has(e.pointerId));
          const isCanvasOrPinchTouchMove = !isUiTouchMove || Boolean(this._pinchState) || Boolean(this.activePointers && this.activePointers.size >= 2);
          if (isCanvasOrPinchTouchMove && this._shouldIgnoreCanvasTouchPointer(e)) {
            if (this._tappingBoardSticker && (this._pinchState || this._pinchWasActiveInGesture || (this.activePointers && this.activePointers.size >= 2))) {
              this._tappingBoardSticker = null;
            } else if (this._tappingBoardSticker && (this._tappingBoardSticker.pointerId === null || this._tappingBoardSticker.pointerId === e.pointerId)) {
              const mvPos = getPos(e);
              if (Math.hypot(mvPos.x - this._tappingBoardSticker.startX, mvPos.y - this._tappingBoardSticker.startY) > 10) {
                this._tappingBoardSticker.moved = true;
              }
            }
            if (e.cancelable !== false) e.preventDefault();
            if (this._pinchState || (this.activePointers && this.activePointers.size >= 2)) {
              e.stopPropagation();
            }
            return;
          }
        }
        const isEffectivePen = (e.pointerType === 'pen');
        const isPenContacting = isEffectivePen && Boolean(
          this.isPointerDownOnCanvas ||
          (typeof e.buttons === 'number' && e.buttons > 0) ||
          (typeof e.pressure === 'number' && e.pressure > 0) ||
          this.isDrawingInk ||
          this.isStylusDrawing ||
          this._isDrawingCardInk ||
          this.isLassoSelecting ||
          this.isDrawingSticker ||
          this._isAimingDropLine ||
          this.draggedHandleIdx !== null ||
          this.isDraggingCurve
        );
        this._isPointerInsideWindow = true;
        this._lastPointerEvent = e;
        if (this.isWaitingForFilePicker) {
          return;
        }

        // 🚀 [그래프 핸들/곡선/분할선/올가미 실시간 드래그 중 0.001ms 직통 패스트패스 (PC & 아이패드 공용)]:
        // 터치 팜리젝션/핀치 판정을 통과한 이후, 현재 그래프나 분할선을 잡고 드래그하는 중에는
        // 매 프레임 6개 모달 DOM 조회(isAnyModalOrOverlayBlockingCanvas)와 UI 포인터 검사를 생략하고 즉시 handleMove로 직행!
        if (
          this.draggedHandleIdx !== null ||
          this.isDraggingCurve ||
          this.activePwDragIdx !== null ||
          this._isDraggingArcEditHandle ||
          this.isDraggingLassoSelection ||
          this.isResizingLassoSelection ||
          this.isRotatingLassoSelection
        ) {
          if (
            this._activeDrawingPointerId !== null &&
            this._activeDrawingPointerId !== undefined &&
            e.pointerId !== undefined &&
            e.pointerId !== this._activeDrawingPointerId
          ) {
            return;
          }
          const nowT = Date.now();
          lastPointerMoveTime = nowT;
          if (isEffectivePen) {
            this._markStylusPenDetected();
            this._lastPenActiveTime = nowT;
          }
          handleMove(e);
          return;
        }

        if (this._isInteractingWithPipCard || this._isDraggingOrResizingAnyCard) {
          if (isEffectivePen) {
            this._markStylusPenDetected();
            if (isPenContacting) this._lastPenActiveTime = Date.now();
          }
          if (this.virtualStylusEl && !this.isAudioPlaying && !this._isAudioReplayActive && !this.isStudentAudioVideoOnlyMode) {
            this.virtualStylusEl.style.display = 'none';
          }
          return;
        }
        if (this.isDraggingPillRemote || isAnyModalOrOverlayBlockingCanvas()) {
          if (this.virtualStylusEl && !this.isAudioPlaying && !this._isAudioReplayActive && !this.isStudentAudioVideoOnlyMode) {
            this.virtualStylusEl.style.display = 'none';
          }
          return;
        }
        if (!this.isPanning && !this.isBoardPanning && this._uiPointerIds && e.pointerId !== undefined && this._uiPointerIds.has(e.pointerId) && !this.isDrawingSticker && !this._tappingBoardSticker) {
          const isHoveringWithoutButton = (e.pointerType === 'mouse' || !e.pointerType) && !e.buttons;
          const isPenOnCanvas = (isEffectivePen && e.target === this.canvas && !isClickableUI(e.target));
          if (isHoveringWithoutButton || isPenOnCanvas) {
            this._uiPointerIds.delete(e.pointerId);
          } else {
            if (isEffectivePen) {
              this._markStylusPenDetected();
              if (isPenContacting) this._lastPenActiveTime = Date.now();
            }
            if (e.target && e.target.closest && e.target.closest('.problem-card-body') && !this.isPointerOverMenu(e)) {
              const cPos = getPos(e);
              this.updateStylusPenPosition(cPos.x, cPos.y, e);
              return;
            }
            if (this.virtualStylusEl && !this.isAudioPlaying && !this._isAudioReplayActive) this.virtualStylusEl.style.display = 'none';
            return;
          }
        }
        if (
          !this.isDrawingInk &&
          !this.isStylusDrawing &&
          !this._isDraggingArcEditHandle &&
          !this.isLassoSelecting &&
          !this.isDrawingSticker &&
          !this._tappingBoardSticker &&
          !this._isAimingDropLine &&
          !this.isPanning &&
          !this.isBoardPanning &&
          !this.isDraggingCurve &&
          this.draggedHandleIdx === null &&
          !this.isDraggingLassoSelection &&
          !this.isResizingLassoSelection &&
          !this.isRotatingLassoSelection
        ) {
          const clearHoverSnapIfNeeded = () => {
            if (this._quickShapeHoverSuppressGate) {
              this._quickShapeHoverSuppressGate = null;
            }
            if (this._hoverShapeSnapAnchor || this._hoverArcEditHandle) {
              this._hoverShapeSnapAnchor = null;
              this._hoverArcEditHandle = false;
              if (this.canvas && this.canvas.classList) {
                this.canvas.classList.remove('is-arc-handle-hover');
              }
              if (typeof this.renderQuickShapeOverlay === 'function') {
                this.renderQuickShapeOverlay();
              }
            }
          };
          const overMenuOrBlockedCard = this.isPointerOverMenu(e);
          if (overMenuOrBlockedCard) {
            clearHoverSnapIfNeeded();
            if (this.virtualStylusEl && !this.isAudioPlaying && !this._isAudioReplayActive) this.virtualStylusEl.style.display = 'none';
            return;
          }
          if (e.target && e.target.closest && e.target.closest('.problem-card-body')) {
            clearHoverSnapIfNeeded();
            const cPos = getPos(e);
            this.updateStylusPenPosition(cPos.x, cPos.y, e);
            return;
          }
          if (isClickableUI(e.target)) {
            clearHoverSnapIfNeeded();
            if (this.virtualStylusEl && !this.isAudioPlaying && !this._isAudioReplayActive) this.virtualStylusEl.style.display = 'none';
            return;
          }
        }
        const nowT = Date.now();
        lastPointerMoveTime = nowT;

        if (isEffectivePen) {
          this._markStylusPenDetected();
          if (isPenContacting) this._lastPenActiveTime = nowT;
        }

        if (this._hasActiveCanvasPrimaryInteraction() && this._activeDrawingPointerId !== null && this._activeDrawingPointerId !== undefined) {
          if (e.pointerId !== undefined && e.pointerId !== this._activeDrawingPointerId) {
            return;
          }
        }
        if ((this.isPanning || this.isBoardPanning) && e.pointerType === 'touch' && this._activePanPointerId !== null && this._activePanPointerId !== undefined && e.pointerId !== this._activePanPointerId) {
          return;
        }

        if (this._needsInkCursorRefreshOnMove) {
          this._needsInkCursorRefreshOnMove = false;
          this.updateInkCursor();
        }
        handleMove(e);
      }, { capture: true, passive: false });

      const finishPointer = (e) => {
        const wasUiPointer = Boolean(this._uiPointerIds && e.pointerId !== undefined && this._uiPointerIds.has(e.pointerId));
        if (this._uiPointerIds && e.pointerId !== undefined) {
          this._uiPointerIds.delete(e.pointerId);
        }
        if (this.isPdfModalOpen) return;
        const hasTrackedTouchOrPinch = Boolean(
          this._pinchState ||
          this._pinchWasActiveInGesture ||
          (e.pointerType === 'touch' && this.activePointers && e.pointerId !== undefined && this.activePointers.has(e.pointerId))
        );
        if (e.pointerType === 'touch') {
          if (wasUiPointer && !hasTrackedTouchOrPinch && !this._tappingBoardSticker) {
            return;
          }
          if (this._shouldIgnoreCanvasTouchPointer(e)) {
            if (this._tappingBoardSticker && (this._tappingBoardSticker.pointerId === null || this._tappingBoardSticker.pointerId === e.pointerId)) {
              const tapInfo = this._tappingBoardSticker;
              this._tappingBoardSticker = null;
              const isValidSingleStickerTap = Boolean(
                e.type !== 'pointercancel' &&
                !tapInfo.moved &&
                tapInfo.sticker &&
                (tapInfo.pinchSeq === undefined || (this._pinchGestureSeq || 0) === tapInfo.pinchSeq) &&
                !this._pinchState &&
                !this._pinchWasActiveInGesture &&
                !(this._lastPenActiveTime && (Date.now() - this._lastPenActiveTime < 450))
              );
              if (isValidSingleStickerTap) {
                tapInfo.sticker.revealed = !tapInfo.sticker.revealed;
                if ((this.isAudioRecording || this.isLiveBroadcasting)) this._recordAudioWorkspaceStateIfNeeded(true);
                this.render();
              }
            }
            this.isPointerDownOnCanvas = false;
            if (this._activeDrawingPointerId === e.pointerId) {
              this._activeDrawingPointerId = null;
              this._activeDrawingPointerType = null;
              this._activePenHadContactSignal = false;
            }
            if (this._activePanPointerId === e.pointerId) {
              this._activePanPointerId = null;
            }
            return;
          }
        }
        const hasActiveCanvasOp = this._hasActiveCanvasPrimaryInteraction();
        if (
          (wasUiPointer || (!this.isPointerDownOnCanvas && isBlockedMouseCanvasButton(e))) &&
          !hasTrackedTouchOrPinch &&
          !hasActiveCanvasOp &&
          !this._tappingBoardSticker &&
          !this.isPanning &&
          !this.isBoardPanning
        ) {
          return;
        }
        const isEffectivePen = (e.pointerType === 'pen');
        const nowT = Date.now();
        if (isEffectivePen) {
          // 비접촉 공중 호버 pointercancel(pen)이 _lastPenActiveTime을 오발동시켜 진행 중인 두 손가락 이동·핀치를 끊는 현상 차단
          const hadRealPenContact = Boolean(
            this.isPointerDownOnCanvas ||
            hasActiveCanvasOp ||
            this._isDrawingCardInk ||
            (e.type === 'pointerup' && typeof e.pressure === 'number' && e.pressure > 0)
          );
          if (hadRealPenContact) {
            this._lastPenActiveTime = nowT;
          }
        }

        if (hasActiveCanvasOp && this._activeDrawingPointerId !== null && this._activeDrawingPointerId !== undefined) {
          if (e.pointerId !== undefined && e.pointerId !== this._activeDrawingPointerId) {
            return;
          }
        }
        if ((this.isPanning || this.isBoardPanning) && e.pointerType === 'touch' && this._activePanPointerId !== null && this._activePanPointerId !== undefined && e.pointerId !== this._activePanPointerId) {
          return;
        }

        const hadCanvasPointerDown = Boolean(this.isPointerDownOnCanvas);
        this.isPointerDownOnCanvas = false;
        this._activeDrawingPointerId = null;
        this._activeDrawingPointerType = null;
        this._activePenHadContactSignal = false;
        this._activePanPointerId = null;

        if (e.pointerId !== undefined && this.canvas && this.canvas.releasePointerCapture) {
          try {
            if (!this.canvas.hasPointerCapture || this.canvas.hasPointerCapture(e.pointerId)) {
              this.canvas.releasePointerCapture(e.pointerId);
            }
          } catch (err) { }
        }

        lastPointerUpTime = nowT;
        if (
          hadCanvasPointerDown ||
          hasTrackedTouchOrPinch ||
          this._hasActiveCanvasPrimaryInteraction() ||
          this._tappingBoardSticker ||
          this.isPanning ||
          this.isBoardPanning ||
          !isClickableUI(e.target)
        ) {
          handleUp(e);
        }
      };

      window.addEventListener('pointerup', finishPointer, true);
      window.addEventListener('pointercancel', finishPointer, true);
    }

    // 마우스 이벤트 호환성 레이어 (PointerEvent 미지원 환경 및 MouseEvent 시뮬레이션 지원)
    this.canvas.addEventListener('mousedown', (e) => {
      if (!isClickableUI(e.target)) {
        e.preventDefault();
      }
      if (window.PointerEvent && e.isTrusted) return;
      if (isClickableUI(e.target)) return;
      if (isBlockedMouseCanvasButton(e)) return;
      if (Date.now() - lastPointerDownTime < 350) return;
      this.isPointerDownOnCanvas = true;
      this._pointerDownStart = { time: Date.now(), x: e.clientX, y: e.clientY };
      handleDown(e);
    });
    window.addEventListener('mousemove', (e) => {
      if (window.PointerEvent && e.isTrusted) return;
      if (Date.now() - lastPointerMoveTime < 40) return;
      handleMove(e);
    });
    window.addEventListener('mouseup', (e) => {
      if (window.PointerEvent && e.isTrusted) return;
      const hadCanvasDown = Boolean(this.isPointerDownOnCanvas);
      this.isPointerDownOnCanvas = false;
      if (Date.now() - lastPointerUpTime < 350) return;
      if (!hadCanvasDown && isBlockedMouseCanvasButton(e) && !this.isDrawingInk && !this.isDrawingSticker && !this._tappingBoardSticker && !this.isPanning && !this.isBoardPanning) {
        return;
      }
      if (this.isDrawingInk || this.isDrawingSticker || this._tappingBoardSticker || !isClickableUI(e.target)) {
        handleUp(e);
      }
    });

    // 🛡️ [캔버스 순수 TouchEvent 실드]:
    this.canvas.addEventListener('touchstart', (e) => {
      if (e.target === this.canvas && e.cancelable !== false) {
        e.preventDefault();
      }
    }, { passive: false });

    this.canvas.addEventListener('touchend', (e) => {
      if (e.target === this.canvas && e.cancelable !== false) {
        e.preventDefault();
      }
    }, { passive: false });

    this.canvas.addEventListener('touchmove', (e) => {
      if (e.cancelable !== false) {
        e.preventDefault();
      }
    }, { passive: false });

    this._refreshLiveQuickShapeModifier = () => {
      if (this._isDraggingArcEditHandle && this._lastArcHandleRawScreen) {
        const pendingArcMod = (typeof this._getActivePendingArcEditStroke === 'function')
          ? this._getActivePendingArcEditStroke()
          : null;
        const metaMod = pendingArcMod ? this._ensureArcEndpointsMeta(pendingArcMod) : null;
        if (pendingArcMod && metaMod && typeof this._computeArcShapeFromScreenHandle === 'function') {
          const isBoardArcMod = (pendingArcMod.target || 'board') === 'board';
          const s1 = isBoardArcMod ? this.boardToScreen(metaMod.start.x, metaMod.start.y) : this.mathToScreen(metaMod.start.x, metaMod.start.y);
          const s2 = isBoardArcMod ? this.boardToScreen(metaMod.end.x, metaMod.end.y) : this.mathToScreen(metaMod.end.x, metaMod.end.y);
          const prevET = pendingArcMod.shape && Array.isArray(pendingArcMod.shape.endTrack) ? pendingArcMod.shape.endTrack : undefined;
          const prevAT = pendingArcMod.shape && Array.isArray(pendingArcMod.shape.arcTrack) ? pendingArcMod.shape.arcTrack : undefined;
          const arcResMod = this._computeArcShapeFromScreenHandle(s1, s2, this._lastArcHandleRawScreen, isBoardArcMod, metaMod.p, Boolean(this.isAltPressed || this.useMagneticSnap === false));
          if (arcResMod && arcResMod.shape) {
            if (prevET) arcResMod.shape.endTrack = prevET;
            if (prevAT) arcResMod.shape.arcTrack = prevAT;
            pendingArcMod.shape = arcResMod.shape;
            this._arcEditSnapKind = arcResMod.snapKind || 'arc';
            this._arcEditLabel = arcResMod.label || '';
            this.requestRender();
          }
        }
        return;
      }
      if (
        this.isDrawingInk &&
        this.currentInkStroke &&
        this._inkHoldDetected &&
        this.currentInkStroke.shape
      ) {
        if (
          this.currentInkStroke._isQuickShapeStroke &&
          this.currentInkStroke._instantShapeType &&
          this._shiftLineStartScreen &&
          (this._quickShapeRawMoveScreen || this._quickShapeLastScreen) &&
          typeof this._computeInstantMainShape === 'function'
        ) {
          const rawCur = this._quickShapeRawMoveScreen || this._quickShapeLastScreen;
          const isBoardMod = (this.currentInkStroke.target || 'board') === 'board';
          let effCur = rawCur;
          let snappedMod = null;
          if (!this.isAltPressed && typeof this._findNearestQuickShapeAnchor === 'function') {
            const candMod = this._findNearestQuickShapeAnchor(rawCur, { altKey: false }, this.currentInkStroke);
            if (candMod && Math.hypot(candMod.x - this._shiftLineStartScreen.x, candMod.y - this._shiftLineStartScreen.y) >= 3.0) {
              snappedMod = candMod;
              effCur = { x: candMod.x, y: candMod.y };
            }
          }
          this._activeShapeEndSnap = snappedMod;
          this._quickShapeLastScreen = { x: effCur.x, y: effCur.y };
          const prevTrackMod = this.currentInkStroke.shape ? this.currentInkStroke.shape.endTrack : undefined;
          const prevSnapMod = this.currentInkStroke.shape ? this.currentInkStroke.shape.snapped : null;
          const shapePMod = (typeof this.currentInkStroke.shapePressure === 'number') ? this.currentInkStroke.shapePressure : 0.5;
          const nextShapeMod = this._computeInstantMainShape(
            this.currentInkStroke._instantShapeType,
            this._shiftLineStartScreen,
            effCur,
            isBoardMod,
            Boolean(this.isShiftPressed),
            Boolean(this.isCtrlPressed),
            shapePMod,
            prevSnapMod,
            Boolean(snappedMod),
            Boolean(this.isAltPressed)
          );
          if (nextShapeMod) {
            if (Array.isArray(prevTrackMod)) nextShapeMod.endTrack = prevTrackMod;
            this.currentInkStroke.shape = nextShapeMod;
            this.requestRender();
          }
          return;
        }
        if (this._lastMoveEventScreenPos && typeof this._updateHeldShape === 'function') {
          this._updateHeldShape(this._lastMoveEventScreenPos, Boolean(this.isAltPressed));
          this.requestRender();
        }
      }
    };

    // 키보드 단축키: 개인 맞춤 단축키 엔진(handleCustomShortcutKeyDown), 스페이스/쉬프트 팬 이동, ESC 복귀, 방향키 미세조정
    window.addEventListener('keydown', (e) => {
      if (e.defaultPrevented) return;
      if (this.isShortcutSettingsModalOpen && this.isShortcutSettingsModalOpen()) {
        return;
      }
      if ((typeof this._isSmartNoteViewerOverlayOpen === 'function' && this._isSmartNoteViewerOverlayOpen()) || this.isStudentAudioVideoOnlyMode || this._isAudioReplayActive || this._isStudentLiveViewerActive) {
        return;
      }

      const activeEl = document.activeElement;
      const isInput = activeEl && (
        (activeEl.tagName === 'INPUT' && !['range', 'checkbox', 'radio', 'button', 'color', 'file'].includes((activeEl.type || '').toLowerCase())) ||
        activeEl.tagName === 'TEXTAREA' ||
        activeEl.tagName === 'SELECT' ||
        activeEl.isContentEditable
      );

      if (typeof document !== 'undefined' && document.body && document.body.classList.contains('viewer-graph-touch-mode')) {
        if (e.key === 'Escape' && !isInput) {
          e.preventDefault();
          if (typeof this.exitViewerGraphTouchModeToViewer === 'function') {
            this.exitViewerGraphTouchModeToViewer();
          }
          return;
        }
      }

      // 🛡️ [최상위 모달 열림 시 키보드 완전 격리 & ESC 역순 1겹 순차 닫기]:
      if (typeof document !== 'undefined' && (document.getElementById('modalCloudDupResolve') || document.getElementById('modalAutoBackupRestore'))) {
        return;
      }
      const hasTopSmartModal = Boolean(
        typeof document !== 'undefined' &&
        (document.querySelector('.smart-modal-backdrop.show') || document.querySelector('.pricing-login-notice-backdrop.show'))
      );
      if (hasTopSmartModal) {
        if (e.key === 'Escape') {
          if (isInput) {
            if (activeEl && typeof activeEl.blur === 'function') {
              try { activeEl.blur(); } catch (_) { }
            }
            return;
          }
          const mTossRes = document.getElementById('modalTossPaymentResult');
          if (mTossRes && mTossRes.classList.contains('show')) {
            e.preventDefault();
            if (mTossRes.querySelector('#btnConfirmTossPaymentResultModal')) {
              mTossRes.classList.remove('show');
            }
            return;
          }
          const mLoginNotice = document.getElementById('modalPricingLoginNotice');
          if (mLoginNotice && mLoginNotice.classList.contains('show')) {
            e.preventDefault();
            mLoginNotice.classList.remove('show');
            return;
          }
          const mPromo = document.getElementById('modalPromoBannerSettings');
          if (mPromo && mPromo.classList.contains('show')) {
            e.preventDefault();
            mPromo.classList.remove('show');
            return;
          }
          const mPro = document.getElementById('modalProPricing');
          if (mPro && mPro.classList.contains('show')) {
            e.preventDefault();
            mPro.classList.remove('show');
            return;
          }
          const mGuide = document.getElementById('modalGuideNotice');
          if (mGuide && mGuide.classList.contains('show')) {
            e.preventDefault();
            mGuide.classList.remove('show');
            return;
          }
          const modalCloud = document.getElementById('modalCloudHub');
          if (modalCloud && modalCloud.classList.contains('show')) {
            e.preventDefault();
            const moveMenu = document.getElementById('cloudMoveDropdownMenu');
            if (moveMenu && moveMenu.style.display !== 'none') {
              moveMenu.style.display = 'none';
              return;
            }
            const newFolderRow = document.getElementById('cloudNewFolderInlineRow');
            if (newFolderRow && newFolderRow.style.display !== 'none') {
              const inpNewFolder = document.getElementById('inputNewCloudFolderName');
              if (inpNewFolder) inpNewFolder.value = '';
              this._newFolderParentPath = '';
              newFolderRow.style.display = 'none';
              return;
            }
            if (this._renamingCloudFolderPath || this._renamingCloudItemId) {
              this._renamingCloudFolderPath = null;
              this._renamingCloudItemId = null;
              if (typeof this.renderMyLibraryList === 'function') {
                this.renderMyLibraryList();
              }
              return;
            }
            if (typeof this.closeCloudHubModal === 'function') {
              this.closeCloudHubModal({ restoreShareModalIfFromExport: true });
            } else {
              this._returnToShareModalAfterCloudSave = false;
              this._pendingExportCloudFilter = null;
              if (typeof this.closeCloudItemSharePopover === 'function') {
                this.closeCloudItemSharePopover();
              }
              modalCloud.classList.remove('show');
            }
            return;
          }
          const modalShare = document.getElementById('modalShare');
          if (modalShare && modalShare.classList.contains('show')) {
            if (!this._isPromptingPartialSave) {
              e.preventDefault();
              modalShare.classList.remove('show');
            }
            return;
          }
        }
        return;
      }

      // 📑 [PDF 뷰어 모달 열림 중 전용 단축키 컨텍스트 격리]:
      // 최상위 안내/결제 모달이 떠 있지 않은 상태에서 PDF 뷰어가 열려 있을 때는
      // 뒤쪽 숨겨진 메인 칠판의 단축키(펜·도형·올가미·칠판 Undo·극점 이동 등)가 절대 오작동하지 않도록 PDF 전용 핸들러로 100% 격리합니다!
      if (this.isPdfModalOpen) {
        const mTossTop = document.getElementById('modalTossPaymentResult');
        const mLoginNoticeTop = document.getElementById('modalPricingLoginNotice');
        const mProTop = document.getElementById('modalProPricing');
        const mGuideTop = document.getElementById('modalGuideNotice');
        const hasOverlayAbovePdf = Boolean(
          (mTossTop && mTossTop.classList.contains('show')) ||
          (mLoginNoticeTop && mLoginNoticeTop.classList.contains('show')) ||
          (mProTop && mProTop.classList.contains('show')) ||
          (mGuideTop && mGuideTop.classList.contains('show'))
        );
        if (!hasOverlayAbovePdf) {
          if (isInput) {
            if (e.key === 'Escape' && activeEl && typeof activeEl.blur === 'function') {
              try { activeEl.blur(); } catch (_) { }
            }
            return;
          }
          if (typeof this.handlePdfModalKeyDown === 'function') {
            this.handlePdfModalKeyDown(e);
          }
          return;
        }
      }
      if (typeof this._hasBlockingTopModalOpen === 'function' && this._hasBlockingTopModalOpen()) return;

      // 스페이스바 누름 감지 (필기 모드 중 팬 이동 지원 & 포커스된 버튼/슬라이더 자동 클릭·크기 축소 원천 차단)
      if ((e.code === 'Space' || e.key === ' ' || e.key === 'Spacebar') && !isInput && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        if (activeEl && activeEl !== document.body && typeof activeEl.blur === 'function') {
          try { activeEl.blur(); } catch (err) { }
        }
        if (!this.isSpacePressed) {
          this.isSpacePressed = true;
          document.body.classList.add('space-pan-ready');
          if (this.virtualStylusEl && !this.isAudioPlaying && !this._isAudioReplayActive) {
            this.virtualStylusEl.style.display = 'none';
          }
          this.updateInkCursor();
        }
        return;
      }

      const refreshLiveQuickShapeModifier = () => {
        if (typeof this._refreshLiveQuickShapeModifier === 'function') {
          this._refreshLiveQuickShapeModifier();
        }
      };

      // Shift / Ctrl / Alt 키 누름 감지 (선택 모드에서는 Shift 화면 이동 커서, 도형 모드 드래그 중에는 실시간 정방향/중심고정/전 자석 해제 전환)
      if ((e.key === 'Shift' || e.code === 'ShiftLeft' || e.code === 'ShiftRight') && !isInput && !this.isShiftPressed) {
        this.isShiftPressed = true;
        if (this.isInkMode && this.activeInkTool === 'select') {
          this.canvas.style.cursor = 'move';
        }
        refreshLiveQuickShapeModifier();
      }
      if ((e.key === 'Control' || e.key === 'Meta' || e.code === 'ControlLeft' || e.code === 'ControlRight' || e.code === 'MetaLeft' || e.code === 'MetaRight') && !isInput && !this.isCtrlPressed) {
        this.isCtrlPressed = true;
        this._refreshLassoVisualForCtrlToggle(true);
        refreshLiveQuickShapeModifier();
      }
      if ((e.key === 'Alt' || e.code === 'AltLeft' || e.code === 'AltRight') && !isInput) {
        if (this.isInkMode || this.isDrawingInk || this._isDraggingArcEditHandle) {
          e.preventDefault();
        }
        if (!this.isAltPressed) {
          this.isAltPressed = true;
          if (this._hoverShapeSnapAnchor) {
            this._hoverShapeSnapAnchor = null;
            if (typeof this.renderQuickShapeOverlay === 'function') {
              this.renderQuickShapeOverlay();
            }
          }
          refreshLiveQuickShapeModifier();
        }
      }

      // ESC 키: 칠판 미니 팝오버 우선 해제 ➔ 도형 모드 해제 ➔ 서랍(추가창) 닫기 ➔ PDF 크롭모드/모달 닫기 ➔ 올가미 선택 해제
      if (e.key === 'Escape' && !isInput) {
        const resetPop = document.getElementById('railResetBoardPopover');
        if (resetPop && resetPop.style.display !== 'none' && typeof this.closeRailResetPopover === 'function') {
          e.preventDefault();
          this.closeRailResetPopover();
          return;
        }
        const addTargetPop = document.getElementById('railAddTargetPopover');
        if (addTargetPop && addTargetPop.style.display !== 'none' && typeof this.closeRailAddTargetPopover === 'function') {
          e.preventDefault();
          this.closeRailAddTargetPopover();
          return;
        }
        const pwPop = document.getElementById('pwRegionPopover');
        if (pwPop && pwPop.style.display !== 'none') {
          e.preventDefault();
          pwPop.style.display = 'none';
          this._openPwRegionIdx = null;
          return;
        }
        if ((this.quickShapeMode || this._pendingArcEditStroke) && !this.isPdfModalOpen) {
          e.preventDefault();
          if (typeof this.commitPendingArcEditStroke === 'function') {
            this.commitPendingArcEditStroke();
          }
          this.setQuickShapeMode(null);
          return;
        }
        if (!this.isDrawerCollapsed && typeof this.closeDrawer === 'function') {
          e.preventDefault();
          this.closeDrawer();
          return;
        }
        if (this.isPdfCropModeActive) {
          e.preventDefault();
          this.togglePdfCropMode(false);
          return;
        }
        if (this.isPdfModalOpen) {
          e.preventDefault();
          this.closePdfModal();
          return;
        }
        const isEscLassoBlocked = Boolean(
          (typeof this._hasBlockingTopModalOpen === 'function' && this._hasBlockingTopModalOpen()) ||
          this.activeEditingTextId ||
          this.activeEditingLabel ||
          (typeof document !== 'undefined' && document.body && document.body.classList.contains('viewer-graph-touch-mode'))
        );
        if (!isEscLassoBlocked && this.isInkMode && this._activeCardLasso && Array.isArray(this._activeCardLasso.selectedStrokes) && this._activeCardLasso.selectedStrokes.length > 0) {
          e.preventDefault();
          if (typeof this._finishLassoFlipAnimImmediate === 'function') {
            this._finishLassoFlipAnimImmediate();
          }
          if (typeof this.clearCardLassoSelection === 'function') {
            this.clearCardLassoSelection();
          }
          return;
        }
        if (!isEscLassoBlocked && this.isInkMode && ((this.selectedInkStrokes && this.selectedInkStrokes.length > 0) || (this.selectedTextLabels && this.selectedTextLabels.length > 0))) {
          e.preventDefault();
          if (typeof this._finishLassoFlipAnimImmediate === 'function') {
            this._finishLassoFlipAnimImmediate();
          }
          if (typeof this._clearMainLassoSelectionSilent === 'function') {
            this._clearMainLassoSelectionSilent();
          } else {
            this.selectedInkStrokes = [];
            this.selectedTextLabels = [];
            this.lassoBoundingBox = null;
            this.lassoPoints = [];
            if (this.canvas && this.canvas.classList) {
              this.canvas.classList.remove('is-hover-selection', 'is-hover-resize-nwse', 'is-hover-resize-nesw', 'is-hover-rotate', 'is-rotating');
            }
          }
          this.render();
          return;
        }
      }

      // PDF 모달 열림 시 전용 단축키: PageUp/PageDown (페이지 이동)
      if (this.isPdfModalOpen && !isInput) {
        if (e.key === 'PageUp' || e.key === '[') {
          e.preventDefault();
          this.scrollToPdfPage(this.pdfCurrentPage - 1);
          return;
        }
        if (e.key === 'PageDown' || e.key === ']') {
          e.preventDefault();
          this.scrollToPdfPage(this.pdfCurrentPage + 1);
          return;
        }
      }

      // Escape 키로 필기 모드 / 수선 모드 / 텍스트 모드 / N축 모드 / 판서 모드 원터치 빠져나오기
      if (e.key === 'Escape') {
        if (!isInput) {
          if (this.isPdfToGraphCropMode) {
            e.preventDefault();
            this.cancelPdfBoardToGraphCrop();
            return;
          }
          if (this.isGraphSnapMode) {
            e.preventDefault();
            this.toggleGraphSnapMode(false);
            return;
          }
          if (this.isDropLineMode) {
            e.preventDefault();
            this.toggleDropLineMode(false);
            return;
          }
          if (this.isGraphCovered && typeof this._hasAnyActivePipCardSelectionOrMode === 'function' && this._hasAnyActivePipCardSelectionOrMode()) {
            const hasPipDl = Boolean(
              (this.pipGraphLiveSnap && this.pipGraphLiveSnap.isPipDropLineMode) ||
              (Array.isArray(this.extraGraphCards) && this.extraGraphCards.some(c => {
                const s = c && typeof this._getMutablePipCardSnapshot === 'function' ? this._getMutablePipCardSnapshot(c) : (c && c.pipLiveSnap);
                return Boolean(s && s.isPipDropLineMode);
              }))
            );
            if (hasPipDl && typeof this.deselectAllPipGraphCards === 'function') {
              e.preventDefault();
              this.deselectAllPipGraphCards();
              return;
            }
          }
          if (this.isTextToolMode) {
            e.preventDefault();
            this.toggleTextToolMode(false);
            return;
          }
        }
      }

      const isLassoKeyBlocked = Boolean(
        (typeof this._hasBlockingTopModalOpen === 'function' && this._hasBlockingTopModalOpen()) ||
        this.activeEditingTextId ||
        this.activeEditingLabel ||
        (typeof document !== 'undefined' && document.body && document.body.classList.contains('viewer-graph-touch-mode'))
      );

      if (
        this._isNudgingLassoWithArrows &&
        !['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Shift'].includes(e.key) &&
        typeof this.finishLassoArrowNudgeSession === 'function'
      ) {
        this.finishLassoArrowNudgeSession({ force: true, skipRender: true });
      }

      // 🪢 [올가미 선택 영역(메인 칠판·좌표평면·통PDF·카드 내부) 키보드 방향키(↑↓←→) 미세조정 최우선]
      if (
        !isInput &&
        !isLassoKeyBlocked &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey &&
        ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key) &&
        typeof this._hasActiveAnyLassoSelection === 'function' &&
        this._hasActiveAnyLassoSelection() &&
        typeof this.nudgeActiveLassoSelectionByArrow === 'function' &&
        this.nudgeActiveLassoSelectionByArrow(e.key, Boolean(e.shiftKey))
      ) {
        e.preventDefault();
        return;
      }

      // 🪟 [창모드 그래프 카드 핸들/곡선 선택 중 키보드 방향키(↑↓←→) 미세조정 & Tab 핸들 전환 & Escape 해제 최우선]
      if (!isInput && typeof this._handlePipCardKeyDown === 'function' && this._handlePipCardKeyDown(e)) {
        return;
      }

      // 🖥️ [PC 전용 스크린 판서 모드]: 열려 있는 서랍·모달·올가미·카드 선택이 모두 정리된 상태에서 ESC 입력 시 즉시 스크린 판서 종료
      if (e.key === 'Escape' && !isInput && this.isScreenAnnotateMode && typeof this.exitScreenAnnotateMode === 'function') {
        e.preventDefault();
        this.exitScreenAnnotateMode();
        return;
      }

      if (isInput) return;

      // ✂️ [구간 분할선 선택 중 키보드 좌우 화살표(←, →) 미세조정 우선]
      if (this.usePiecewise && this.selectedPwBoundaryIdx !== null && this.piecewiseBoundaries) {
        if (['ArrowLeft', 'ArrowRight', 'Escape'].includes(e.key) && !e.ctrlKey && !e.metaKey && !e.altKey) {
          // 아래 구간 분할 미세조정 블록에서 처리
        } else if (!isInput && typeof this.handleCustomShortcutKeyDown === 'function' && this.handleCustomShortcutKeyDown(e)) {
          return;
        }
      } else if (this.activeGraph && (this.selectedHandleIdx !== null || this.isCurveSelected) && ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Escape', 'Tab'].includes(e.key) && !e.ctrlKey && !e.metaKey && !e.altKey) {
        // 선택된 극점 핸들 또는 곡선 방향키 미세조정 우선
      } else if (!isInput && typeof this.handleCustomShortcutKeyDown === 'function' && this.handleCustomShortcutKeyDown(e)) {
        return;
      }

      // ✂️ [대표님 핵심 기획: 구간 분할선 키보드 좌우 화살표(←, →) 미세조정]
      if (this.usePiecewise && this.selectedPwBoundaryIdx !== null && this.piecewiseBoundaries) {
        if (['ArrowLeft', 'ArrowRight'].includes(e.key)) {
          e.preventDefault();
          if (!this._arrowPreSnap) {
            this._arrowPreSnap = this.getHistorySnapshot();
          }
          const pwStep = e.shiftKey ? 0.2 : 0.05;
          const idx = this.selectedPwBoundaryIdx;
          if (idx >= 0 && idx < this.piecewiseBoundaries.length) {
            let newX = this.piecewiseBoundaries[idx] + (e.key === 'ArrowRight' ? pwStep : -pwStep);
            const minX = idx > 0 ? this.piecewiseBoundaries[idx - 1] + 0.25 : -this.xSpan * 2;
            const maxX = idx < this.piecewiseBoundaries.length - 1 ? this.piecewiseBoundaries[idx + 1] - 0.25 : this.xSpan * 2;
            newX = Math.max(minX, Math.min(maxX, newX));
            newX = parseFloat(newX.toFixed(2));
            this.piecewiseBoundaries[idx] = newX;
            if (idx === 0) this.pwK = newX;
            this.updatePwDescBadge();
            this.render();
            return;
          }
        } else if (e.key === 'Escape') {
          this.selectedPwBoundaryIdx = null;
          this.render();
          return;
        }
      }

      if (!this.activeGraph) return;

      if (e.key === 'Tab' && (this.selectedHandleIdx !== null || this.isCurveSelected) && Array.isArray(this.activeGraph.handles)) {
        const visibleIdxs = [];
        this.activeGraph.handles.forEach((h, idx) => {
          if (h && !h.hidden) visibleIdxs.push(idx);
        });
        if (visibleIdxs.length > 0) {
          e.preventDefault();
          const curPos = visibleIdxs.indexOf(this.selectedHandleIdx);
          const dir = e.shiftKey ? -1 : 1;
          const nextPos = curPos === -1 ? 0 : (curPos + dir + visibleIdxs.length) % visibleIdxs.length;
          this.selectedHandleIdx = visibleIdxs[nextPos];
          this.isCurveSelected = true;
          this.startPulseLoop();
          this.render();
          return;
        }
      }

      const step = e.shiftKey ? 0.2 : 0.04;

      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) {
        if (!this._arrowPreSnap) {
          this._arrowPreSnap = this.getHistorySnapshot();
        }
      }

      if (this.selectedHandleIdx !== null) {
        if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) {
          e.preventDefault();
          const h = this.activeGraph.handles[this.selectedHandleIdx];
          if (!h) return;
          let newX = h.x;
          let newY = h.y;
          if (this.activeGraph.isTransposedYX) {
            if (e.key === 'ArrowUp') newX += step;
            else if (e.key === 'ArrowDown') newX -= step;
            else if (e.key === 'ArrowLeft') newY -= step;
            else if (e.key === 'ArrowRight') newY += step;
          } else {
            if (e.key === 'ArrowUp') newY += step;
            else if (e.key === 'ArrowDown') newY -= step;
            else if (e.key === 'ArrowLeft') newX -= step;
            else if (e.key === 'ArrowRight') newX += step;
          }

          // [대표님 핵심 기획]: 키보드 방향키 조작 시에는 자석 효과 및 모핑을 100% 완전 바이패스!
          this.axisSnapActiveX = false;
          this.axisSnapActiveY = false;
          this.symmetrySnapActive = false;
          this.snapActiveX = false;
          this.snapActiveY = false;
          this.snappedPoints = [];

          this.dragActiveHandle(this.selectedHandleIdx, newX, newY, true, true);
          this.syncControls();
          this.render();
        } else if (e.key === 'Escape') {
          this.selectedHandleIdx = null;
          this.render();
        }
      } else if (this.isCurveSelected) {
        let dx = 0, dy = 0;
        if (e.key === 'ArrowUp') dy += step;
        else if (e.key === 'ArrowDown') dy -= step;
        else if (e.key === 'ArrowLeft') dx -= step;
        else if (e.key === 'ArrowRight') dx += step;
        else if (e.key === 'Escape') {
          this.isCurveSelected = false;
          if (this.canvas && this.canvas.classList) {
            this.canvas.classList.remove('is-hover-curve-handle', 'is-hover-selection');
          }
          this.renderLayerList();
          this.syncCurveContextBar();
          this.render();
          return;
        }

        if (dx !== 0 || dy !== 0) {
          e.preventDefault();
          // 키보드로 몸통 이동 시 자석 스냅 잔상 리셋
          this.axisSnapActiveX = false;
          this.axisSnapActiveY = false;
          this.symmetrySnapActive = false;
          this.snapActiveX = false;
          this.snapActiveY = false;
          this.snappedPoints = [];

          if (this.isShapeCenterLocked(this.activeGraph)) {
            this.showCenterLockHint();
          } else {
            const ox = (this.activeGraph.freezeOffset && typeof this.activeGraph.freezeOffset.x === 'number') ? this.activeGraph.freezeOffset.x : 0;
            const oy = (this.activeGraph.freezeOffset && typeof this.activeGraph.freezeOffset.y === 'number') ? this.activeGraph.freezeOffset.y : 0;
            const hasTransforms = Boolean(this.activeGraph.isAbsolute || (this.activeGraph.transforms && this.activeGraph.transforms.length > 0) || this.activeGraph.isFrozen || this.activeGraph.frozenInvertH || this.activeGraph.frozenInvertV || this.activeGraph.frozenAbsolute || ox !== 0 || oy !== 0);
            const effDx = this.activeGraph.isTransposedYX ? dy : dx;
            const effDy = this.activeGraph.isTransposedYX ? dx : dy;

            if (hasTransforms) {
              if (!this.activeGraph.freezeOffset) this.activeGraph.freezeOffset = { x: 0, y: 0 };
              this.activeGraph.freezeOffset.x = Math.round((this.activeGraph.freezeOffset.x + effDx) * 100) / 100;
              this.activeGraph.freezeOffset.y = Math.round((this.activeGraph.freezeOffset.y + effDy) * 100) / 100;
              if (this.activeGraph.isAbsolute && this.activeGraph.isAbsPristine) {
                this.activeGraph.isAbsPristine = false;
                this.syncCurveContextBar();
                this.syncControls();
              }

              // 🔗 [역함수 대칭 연동: dx ↔ dy 스왑 평행이동 (y=x 전치 완벽 호환)]
              const partner = this.getLinkedPartner(this.activeGraph);
              if (partner) {
                const pEffDx = partner.isTransposedYX ? dx : dy;
                const pEffDy = partner.isTransposedYX ? dy : dx;
                if (!partner.freezeOffset) partner.freezeOffset = { x: 0, y: 0 };
                partner.freezeOffset.x = Math.round((partner.freezeOffset.x + pEffDx) * 100) / 100;
                partner.freezeOffset.y = Math.round((partner.freezeOffset.y + pEffDy) * 100) / 100;
              }
            } else {
              this.activeGraph.handles.forEach(h => {
                h.x += effDx;
                h.y += effDy;
              });

              // 🔗 [역함수 대칭 연동: 일반 함수 핸들 dx ↔ dy 스왑 평행이동 (y=x 전치 완벽 호환)]
              const partner = this.getLinkedPartner(this.activeGraph);
              if (partner && partner.handles) {
                const pEffDx = partner.isTransposedYX ? dx : dy;
                const pEffDy = partner.isTransposedYX ? dy : dx;
                partner.handles.forEach(h => {
                  h.x += pEffDx;
                  h.y += pEffDy;
                });
              }
            }
          }
          this.syncControls();
          this.render();
        }
      }
    });

    window.addEventListener('keyup', (e) => {
      if ((typeof this._isSmartNoteViewerOverlayOpen === 'function' && this._isSmartNoteViewerOverlayOpen()) || this.isStudentAudioVideoOnlyMode || this._isAudioReplayActive || this._isStudentLiveViewerActive) {
        if (this.isSpacePressed || this.isShiftPressed) {
          this.isSpacePressed = false;
          this.isShiftPressed = false;
          document.body.classList.remove('space-pan-ready', 'space-pan-dragging');
        }
        return;
      }
      if (e.code === 'Space' || e.key === ' ' || e.key === 'Spacebar') {
        const activeEl = document.activeElement;
        const isTextInput = activeEl && (
          (activeEl.tagName === 'INPUT' && !['range', 'checkbox', 'radio', 'button', 'color', 'file'].includes((activeEl.type || '').toLowerCase())) ||
          activeEl.tagName === 'TEXTAREA' ||
          activeEl.tagName === 'SELECT' ||
          activeEl.isContentEditable
        );
        if (!isTextInput && (this.isSpacePressed || !(typeof this._hasBlockingTopModalOpen === 'function' && this._hasBlockingTopModalOpen()))) {
          e.preventDefault();
          if (activeEl && activeEl !== document.body && typeof activeEl.blur === 'function') {
            try { activeEl.blur(); } catch (err) { }
          }
        }
        this.isSpacePressed = false;
        document.body.classList.remove('space-pan-ready');
        if (!this.isPointerDownOnCanvas) {
          this.isPanning = false;
          this.isBoardPanning = false;
          document.body.classList.remove('space-pan-dragging');
        }
        this.updateInkCursor();
      }
      if (e.key === 'Shift' || e.code === 'ShiftLeft' || e.code === 'ShiftRight') {
        this.isShiftPressed = false;
        if (this.isInkMode) {
          this.updateInkCursor();
        }
        if (
          this.isDrawingInk &&
          this.currentInkStroke &&
          this.currentInkStroke._isQuickShapeStroke &&
          this.currentInkStroke._instantShapeType &&
          this._shiftLineStartScreen &&
          (this._quickShapeRawMoveScreen || this._quickShapeLastScreen) &&
          typeof this._computeInstantMainShape === 'function'
        ) {
          const rawUpS = this._quickShapeRawMoveScreen || this._quickShapeLastScreen;
          const isBoardUpMod = (this.currentInkStroke.target || 'board') === 'board';
          const prevTrackUpMod = this.currentInkStroke.shape ? this.currentInkStroke.shape.endTrack : undefined;
          const shapePUpMod = (typeof this.currentInkStroke.shapePressure === 'number') ? this.currentInkStroke.shapePressure : 0.5;
          const nextShapeUpMod = this._computeInstantMainShape(
            this.currentInkStroke._instantShapeType,
            this._shiftLineStartScreen,
            this._activeShapeEndSnap ? { x: this._activeShapeEndSnap.x, y: this._activeShapeEndSnap.y } : rawUpS,
            isBoardUpMod,
            false,
            Boolean(this.isCtrlPressed),
            shapePUpMod,
            null,
            Boolean(this._activeShapeEndSnap),
            Boolean(this.isAltPressed)
          );
          if (nextShapeUpMod) {
            if (Array.isArray(prevTrackUpMod)) nextShapeUpMod.endTrack = prevTrackUpMod;
            this.currentInkStroke.shape = nextShapeUpMod;
            this.requestRender();
          }
        }
      }
      if (e.key === 'Control' || e.key === 'Meta' || e.code === 'ControlLeft' || e.code === 'ControlRight' || e.code === 'MetaLeft' || e.code === 'MetaRight') {
        this.isCtrlPressed = false;
        this._refreshLassoVisualForCtrlToggle(false);
        if (
          this.isDrawingInk &&
          this.currentInkStroke &&
          this.currentInkStroke._isQuickShapeStroke &&
          this.currentInkStroke._instantShapeType &&
          this._shiftLineStartScreen &&
          (this._quickShapeRawMoveScreen || this._quickShapeLastScreen) &&
          typeof this._computeInstantMainShape === 'function'
        ) {
          const rawUpC = this._quickShapeRawMoveScreen || this._quickShapeLastScreen;
          const isBoardUpMod = (this.currentInkStroke.target || 'board') === 'board';
          const prevTrackUpMod = this.currentInkStroke.shape ? this.currentInkStroke.shape.endTrack : undefined;
          const prevSnapUpMod = this.currentInkStroke.shape ? this.currentInkStroke.shape.snapped : null;
          const shapePUpMod = (typeof this.currentInkStroke.shapePressure === 'number') ? this.currentInkStroke.shapePressure : 0.5;
          const nextShapeUpMod = this._computeInstantMainShape(
            this.currentInkStroke._instantShapeType,
            this._shiftLineStartScreen,
            this._activeShapeEndSnap ? { x: this._activeShapeEndSnap.x, y: this._activeShapeEndSnap.y } : rawUpC,
            isBoardUpMod,
            Boolean(this.isShiftPressed),
            false,
            shapePUpMod,
            prevSnapUpMod,
            Boolean(this._activeShapeEndSnap),
            Boolean(this.isAltPressed)
          );
          if (nextShapeUpMod) {
            if (Array.isArray(prevTrackUpMod)) nextShapeUpMod.endTrack = prevTrackUpMod;
            this.currentInkStroke.shape = nextShapeUpMod;
            this.requestRender();
          }
        }
      }
      if (e.key === 'Alt' || e.code === 'AltLeft' || e.code === 'AltRight') {
        if (this.isInkMode || this.isDrawingInk || this._isDraggingArcEditHandle) {
          e.preventDefault();
        }
        this.isAltPressed = false;
        if (this._isDraggingArcEditHandle && this._lastArcHandleRawScreen) {
          const pendingArcUp = (typeof this._getActivePendingArcEditStroke === 'function')
            ? this._getActivePendingArcEditStroke()
            : null;
          const metaUp = pendingArcUp ? this._ensureArcEndpointsMeta(pendingArcUp) : null;
          if (pendingArcUp && metaUp && typeof this._computeArcShapeFromScreenHandle === 'function') {
            const isBoardArcUp = (pendingArcUp.target || 'board') === 'board';
            const s1 = isBoardArcUp ? this.boardToScreen(metaUp.start.x, metaUp.start.y) : this.mathToScreen(metaUp.start.x, metaUp.start.y);
            const s2 = isBoardArcUp ? this.boardToScreen(metaUp.end.x, metaUp.end.y) : this.mathToScreen(metaUp.end.x, metaUp.end.y);
            const prevET = pendingArcUp.shape && Array.isArray(pendingArcUp.shape.endTrack) ? pendingArcUp.shape.endTrack : undefined;
            const prevAT = pendingArcUp.shape && Array.isArray(pendingArcUp.shape.arcTrack) ? pendingArcUp.shape.arcTrack : undefined;
            const arcResUp = this._computeArcShapeFromScreenHandle(s1, s2, this._lastArcHandleRawScreen, isBoardArcUp, metaUp.p, Boolean(this.useMagneticSnap === false));
            if (arcResUp && arcResUp.shape) {
              if (prevET) arcResUp.shape.endTrack = prevET;
              if (prevAT) arcResUp.shape.arcTrack = prevAT;
              pendingArcUp.shape = arcResUp.shape;
              this._arcEditSnapKind = arcResUp.snapKind || 'arc';
              this._arcEditLabel = arcResUp.label || '';
              this.requestRender();
            }
          }
        } else if (
          this.isDrawingInk &&
          this.currentInkStroke &&
          this._inkHoldDetected &&
          this.currentInkStroke.shape
        ) {
          if (
            this.currentInkStroke._isQuickShapeStroke &&
            this.currentInkStroke._instantShapeType &&
            this._shiftLineStartScreen &&
            (this._quickShapeRawMoveScreen || this._quickShapeLastScreen) &&
            typeof this._computeInstantMainShape === 'function'
          ) {
            const rawUpA = this._quickShapeRawMoveScreen || this._quickShapeLastScreen;
            const isBoardUpMod = (this.currentInkStroke.target || 'board') === 'board';
            let effUpA = rawUpA;
            let snappedUpA = null;
            if (typeof this._findNearestQuickShapeAnchor === 'function') {
              const candUpA = this._findNearestQuickShapeAnchor(rawUpA, { altKey: false }, this.currentInkStroke);
              if (candUpA && Math.hypot(candUpA.x - this._shiftLineStartScreen.x, candUpA.y - this._shiftLineStartScreen.y) >= 3.0) {
                snappedUpA = candUpA;
                effUpA = { x: candUpA.x, y: candUpA.y };
              }
            }
            this._activeShapeEndSnap = snappedUpA;
            this._quickShapeLastScreen = { x: effUpA.x, y: effUpA.y };
            const prevTrackUpMod = this.currentInkStroke.shape ? this.currentInkStroke.shape.endTrack : undefined;
            const shapePUpMod = (typeof this.currentInkStroke.shapePressure === 'number') ? this.currentInkStroke.shapePressure : 0.5;
            const nextShapeUpMod = this._computeInstantMainShape(
              this.currentInkStroke._instantShapeType,
              this._shiftLineStartScreen,
              effUpA,
              isBoardUpMod,
              Boolean(this.isShiftPressed),
              Boolean(this.isCtrlPressed),
              shapePUpMod,
              null,
              Boolean(snappedUpA),
              false
            );
            if (nextShapeUpMod) {
              if (Array.isArray(prevTrackUpMod)) nextShapeUpMod.endTrack = prevTrackUpMod;
              this.currentInkStroke.shape = nextShapeUpMod;
              this.requestRender();
            }
          } else if (this._lastMoveEventScreenPos && typeof this._updateHeldShape === 'function') {
            this._updateHeldShape(this._lastMoveEventScreenPos, false);
            this.requestRender();
          }
        }
      }
      if (
        ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key) &&
        (this._isNudgingLassoWithArrows || (this._pressedLassoArrowKeys && this._pressedLassoArrowKeys.size > 0)) &&
        typeof this.finishLassoArrowNudgeSession === 'function'
      ) {
        this.finishLassoArrowNudgeSession({ releasedKey: e.key });
      }
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key) && this._pipArrowModifiedCardRef) {
        const modifiedRef = this._pipArrowModifiedCardRef;
        this._pipArrowModifiedCardRef = null;
        const snap = this._getMutablePipCardSnapshot(modifiedRef);
        if (snap) {
          this._savePipCardSnapshot(modifiedRef, snap);
        }
        this.scheduleBakePipGraphCardToImg(modifiedRef, 120);
        if ((this.isAudioRecording || this.isLiveBroadcasting)) {
          this._recordAudioWorkspaceStateIfNeeded(true);
        }
      }
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key) && this._arrowPreSnap) {
        const isViewerTouchArrow = Boolean(typeof document !== 'undefined' && document.body && document.body.classList.contains('viewer-graph-touch-mode'));
        if (!isViewerTouchArrow) {
          const afterSnap = this.getHistorySnapshot();
          if (this._arrowPreSnap !== afterSnap) {
            this.undoStack.push(this._arrowPreSnap);
            if (this.undoStack.length > this.maxHistory) this.undoStack.shift();
            this.redoStack = [];
            this.updateUndoRedoUI();
          }
        }
        this._arrowPreSnap = null;
      }
    });

    const cleanupActivePointersOnWindowBlurOrHide = () => {
      if (this.isWaitingForFilePicker) return;
      if (this.activePointers && this.activePointers.size > 0) {
        this.activePointers.clear();
      }
      if (this._uiPointerIds && this._uiPointerIds.size > 0) {
        this._uiPointerIds.clear();
      }
      const hadPinch = Boolean(this._pinchState || this._pinchWasActiveInGesture);
      this._pinchState = null;
      this._pinchWasActiveInGesture = false;
      this._pinchHadActiveMoveInGesture = false;
      if (this._isDraggingOrResizingAnyCard) {
        this._cancelAllActiveCardDrags();
      }
      const hadActiveCanvasSession = Boolean(
        this._hasActiveCanvasPrimaryInteraction() ||
        this._tappingBoardSticker ||
        this.isPanning ||
        this.isBoardPanning
      );
      this.isPointerDownOnCanvas = false;
      this._activeDrawingPointerId = null;
      this._activeDrawingPointerType = null;
      this._activePenHadContactSignal = false;
      this._activePanPointerId = null;
      if (hadActiveCanvasSession) {
        handleUp({ type: 'pointercancel', pointerType: 'pen', clientX: 0, clientY: 0 });
      } else if (hadPinch) {
        this._hasSceneFreeze = false;
        if (this.isGraphCovered) {
          this.updateProblemCardPosition(false);
        }
        this.requestRender();
      }
    };

    window.addEventListener('blur', () => {
      if (
        (this._isNudgingLassoWithArrows || (this._pressedLassoArrowKeys && this._pressedLassoArrowKeys.size > 0)) &&
        typeof this.finishLassoArrowNudgeSession === 'function'
      ) {
        this.finishLassoArrowNudgeSession({ force: true });
      }
      cleanupActivePointersOnWindowBlurOrHide();
      this.isSpacePressed = false;
      this.isShiftPressed = false;
      this.isCtrlPressed = false;
      this.isAltPressed = false;
      this._quickShapeHoverSuppressGate = null;
      if (this._hoverShapeSnapAnchor) {
        this._hoverShapeSnapAnchor = null;
        if (typeof this.renderQuickShapeOverlay === 'function') {
          this.renderQuickShapeOverlay();
        }
      }
      document.body.classList.remove('space-pan-ready', 'space-pan-dragging');
      this.updateInkCursor();
      this._refreshLassoVisualForCtrlToggle(false);
    });

    if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
      document.addEventListener('visibilitychange', () => {
        if (document.hidden) {
          cleanupActivePointersOnWindowBlurOrHide();
        }
      });
    }

    // 휠 줌 및 칠판 무한 패닝
    this.canvas.addEventListener('wheel', (e) => {
      if (this.isScreenAnnotateMode) return;
      this._quickShapeHoverSuppressGate = null;
      e.preventDefault();

      // 🌟 [대표님 1층 vs 2층 레이어 철학]:
      // 2층(this.isGraphCovered === true, 그래프 스샷 찍고 넘어간 새 판서 레이어)일 때만 휠 굴림으로 칠판 전체 이동!
      // 1층(!this.isGraphCovered, 실시간 그래프 편집 레이어)에서는 휠을 굴리면 원래대로 그래프 좌표축이 확대/축소(Zoom)!
      if (this.isGraphCovered && !this.pdfPageBoardData) {
        // 🌟 [대표님 피드백 반영]: 판서 모드에서 휠을 굴리면 문제/그래프 카드는 그대로 두고 판서(글씨·도형)만 마우스 커서 기준으로 확대/축소!
        const pos = getPos(e);
        const factor = e.deltaY < 0 ? 1.12 : (1 / 1.12);
        this._isWheelZooming = true;
        if (this._wheelZoomIdleTimer) clearTimeout(this._wheelZoomIdleTimer);
        const finishWheelZoomWhenIdle = () => {
          this._wheelZoomIdleTimer = null;
          if (
            (typeof this.isActivelyWritingOrInteracting === 'function' && this.isActivelyWritingOrInteracting()) ||
            this.isDrawingInk ||
            this._isDrawingCardInk ||
            this.isStylusDrawing
          ) {
            this._wheelZoomIdleTimer = setTimeout(finishWheelZoomWhenIdle, 110);
            return;
          }
          this._isWheelZooming = false;
          this.requestRender();
        };
        this._wheelZoomIdleTimer = setTimeout(finishWheelZoomWhenIdle, 110);
        this.setBoardZoom((this.boardZoom || 1.0) * factor, pos.x, pos.y);
        this.requestRender();
        return;
      }

      if (this.isGraphCovered && !this.pdfPageBoardData) return;

      if (this.useViewfinder && e.shiftKey) {
        const delta = e.deltaY < 0 ? 30 : -30;
        this.vfScreenW = Math.max(220, Math.min(this.screenWidth - 40, this.vfScreenW + delta));
        const sl = document.getElementById('sliderVfWidth');
        if (sl) sl.value = this.vfScreenW;
        const lbl = document.getElementById('lblVfWidth');
        if (lbl) lbl.textContent = `${Math.round(this.vfScreenW)} px`;
        this.render();
        return;
      }

      const pos = getPos(e);
      this._zoomMousePos = { x: pos.x, y: pos.y };

      const factor = e.deltaY < 0 ? 1.15 : (1 / 1.15);
      if (this.targetZoom === undefined || this.targetZoom === null) {
        this.targetZoom = this.zoomLevel;
      }
      const minWheelZ = (this.isGraphCovered && this.pdfPageBoardData) ? 1.0 : 0.5;
      this.targetZoom = Math.max(minWheelZ, Math.min(3.5, this.targetZoom * factor));

      if (!this._isZoomAnimating) {
        this._isZoomAnimating = true;

        const animateZoom = () => {
          const continuing = this.stepZoomLerp();
          if (continuing) {
            requestAnimationFrame(animateZoom);
          }
        };

        requestAnimationFrame(animateZoom);
      }
    }, { passive: false });
  }

  // 🌟 [피그마/지오지브라급 Zoom-to-Cursor 부드러운 Lerp 수렴 물리 엔진] 🌟
  stepZoomLerp() {
    if (!this._isZoomAnimating) return false;
    const isViewerTouchZoom = Boolean(typeof document !== 'undefined' && document.body && document.body.classList.contains('viewer-graph-touch-mode'));
    const diff = this.targetZoom - this.zoomLevel;
    if (Math.abs(diff) < 0.001) {
      // 수렴 완료
      const oldZoom = this.zoomLevel;
      const newZoom = this.targetZoom;
      if (this._zoomMousePos && oldZoom > 0) {
        const ratio = newZoom / oldZoom;
        const boardOffsetX = (!isViewerTouchZoom && this.hasActiveProblemCard() && this.graphs && this.graphs.length > 0) ? (this.boardPanX || 0) : 0;
        const boardOffsetY = (!isViewerTouchZoom && this.hasActiveProblemCard() && this.graphs && this.graphs.length > 0) ? (this.boardPanY || 0) : 0;
        const cx = this.screenWidth / 2 + this.panX + boardOffsetX;
        const cy = this.screenHeight / 2 + this.panY + boardOffsetY;
        const deltaX = (this._zoomMousePos.x - cx) * (1 - ratio);
        const deltaY = (this._zoomMousePos.y - cy) * (1 - ratio);
        this.panX += deltaX;
        this.panY += deltaY;
        this.panOffset = { x: this.panX, y: this.panY };
      }
      this.zoomLevel = this.targetZoom;
      this._isZoomAnimating = false;

      const slZoom = document.getElementById('sliderZoom');
      if (slZoom) slZoom.value = this.zoomLevel;
      const lblZoom = document.getElementById('lblZoom');
      if (lblZoom) lblZoom.textContent = `${Math.round(this.zoomLevel * 100)}%`;
      const lblInkZoom = document.getElementById('lblInkZoom');
      if (lblInkZoom) lblInkZoom.textContent = `${Math.round(this.zoomLevel * 100)}%`;
      const lblLeftZoom = document.getElementById('lblLeftZoom');
      if (lblLeftZoom) lblLeftZoom.textContent = `${Math.round(this.zoomLevel * 100)}%`;
      this._inkBakeDirty = true;
      this.requestRender();
      return false;
    }

    const oldZoom = this.zoomLevel;
    const step = diff * 0.25;
    const newZoom = oldZoom + step;

    if (this._zoomMousePos && oldZoom > 0) {
      const ratio = newZoom / oldZoom;
      const boardOffsetX = (!isViewerTouchZoom && this.hasActiveProblemCard() && this.graphs && this.graphs.length > 0) ? (this.boardPanX || 0) : 0;
      const boardOffsetY = (!isViewerTouchZoom && this.hasActiveProblemCard() && this.graphs && this.graphs.length > 0) ? (this.boardPanY || 0) : 0;
      const cx = this.screenWidth / 2 + this.panX + boardOffsetX;
      const cy = this.screenHeight / 2 + this.panY + boardOffsetY;
      const deltaX = (this._zoomMousePos.x - cx) * (1 - ratio);
      const deltaY = (this._zoomMousePos.y - cy) * (1 - ratio);
      this.panX += deltaX;
      this.panY += deltaY;
      this.panOffset = { x: this.panX, y: this.panY };
    }

    this.zoomLevel = newZoom;

    const slZoom = document.getElementById('sliderZoom');
    if (slZoom) slZoom.value = this.zoomLevel;
    const lblZoom = document.getElementById('lblZoom');
    if (lblZoom) lblZoom.textContent = `${Math.round(this.zoomLevel * 100)}%`;
    const lblInkZoom = document.getElementById('lblInkZoom');
    if (lblInkZoom) lblInkZoom.textContent = `${Math.round(this.zoomLevel * 100)}%`;
    const lblLeftZoom = document.getElementById('lblLeftZoom');
    if (lblLeftZoom) lblLeftZoom.textContent = `${Math.round(this.zoomLevel * 100)}%`;
    this._inkBakeDirty = true;
    this.requestRender();
    return true;
  }

  _applyPendingLassoInteractionStep() {
    if (!this._pendingLassoMove) return false;
    const pm = this._pendingLassoMove;
    this._pendingLassoMove = null;

    if (pm.mode === 'rotate' && this.isRotatingLassoSelection && this.lassoRotateStart) {
      const rs = this.lassoRotateStart;
      const rawDelta = Math.atan2(pm.y - rs.cy, pm.x - rs.cx) - rs.startPointerAngle;
      const snapRes = (typeof this._snapLassoRotationAngle === 'function')
        ? this._snapLassoRotationAngle(rawDelta, Boolean(pm.shiftKey))
        : { angle: rawDelta, snapped: false, deg: Math.round((rawDelta * 180) / Math.PI) };
      rs.curAngle = snapRes.angle;
      rs.deg = snapRes.deg;
      rs.snapped = snapRes.snapped;

      const cosA = Math.cos(snapRes.angle);
      const sinA = Math.sin(snapRes.angle);
      const rotScreenPt = (sp) => ({
        x: rs.cx + (sp.x - rs.cx) * cosA - (sp.y - rs.cy) * sinA,
        y: rs.cy + (sp.x - rs.cx) * sinA + (sp.y - rs.cy) * cosA
      });

      if (this.selectedInkStrokes && rs.strokesSnap && typeof this._transformSingleStrokeFromSnapshot === 'function') {
        for (let idx = 0; idx < this.selectedInkStrokes.length; idx++) {
          const stroke = this.selectedInkStrokes[idx];
          const snap = rs.strokesSnap[idx];
          if (!stroke || !snap) continue;
          this._transformSingleStrokeFromSnapshot(stroke, snap, rotScreenPt, { angleRad: snapRes.angle });
        }
      }

      if (this.selectedTextLabels && rs.textsSnap) {
        for (let idx = 0; idx < this.selectedTextLabels.length; idx++) {
          const t = this.selectedTextLabels[idx];
          const snapT = rs.textsSnap[idx];
          if (!t || !snapT) continue;
          const sp = rotScreenPt(this.mathToScreen(snapT.mathX, snapT.mathY));
          const nm = this.screenToMath(sp.x, sp.y);
          t.mathX = nm.x;
          t.mathY = nm.y;
        }
      }

      if (rs.lassoPointsSnap && rs.lassoPointsSnap.length > 0) {
        this.lassoPoints = rs.lassoPointsSnap.map(pt => rotScreenPt(pt));
      }

      this.lassoBoundingBox = this.calculateStrokesBoundingBox(this.selectedInkStrokes, this.selectedTextLabels);
      if ((this.isAudioRecording || this.isLiveBroadcasting) && typeof this._updateAudioLassoTransformOp === 'function') {
        this._updateAudioLassoTransformOp({ angle: snapRes.angle });
      }
      if (this.selectedInkStrokes && this.selectedInkStrokes.length > 0 && !this._lassoExcludedBakeSet) {
        this._inkBakeDirty = true;
      }
      return true;
    }

    if (pm.mode === 'resize' && this.isResizingLassoSelection && this.lassoResizeStart) {
      const rs = this.lassoResizeStart;
      const initVx = rs.startCornerX - rs.anchorX;
      const initVy = rs.startCornerY - rs.anchorY;
      const curVx = pm.x - rs.anchorX;
      const curVy = pm.y - rs.anchorY;
      const denom = Math.max(100, initVx * initVx + initVy * initVy);
      const rawScale = (curVx * initVx + curVy * initVy) / denom;
      const scale = Math.max(0.22, Math.min(4.5, rawScale));

      const scaleScreenPt = (sp) => ({
        x: rs.anchorX + (sp.x - rs.anchorX) * scale,
        y: rs.anchorY + (sp.y - rs.anchorY) * scale
      });

      if (this.selectedInkStrokes && rs.strokesSnap) {
        for (let idx = 0; idx < this.selectedInkStrokes.length; idx++) {
          const stroke = this.selectedInkStrokes[idx];
          const snap = rs.strokesSnap[idx];
          if (!stroke || !snap) continue;
          const isBoard = (stroke.target || 'board') === 'board';
          const toScr = (pt) => isBoard ? this.boardToScreen(pt.x, pt.y) : this.mathToScreen(pt.x, pt.y);
          const fromScr = (sp) => isBoard ? this.screenToBoard(sp.x, sp.y) : this.screenToMath(sp.x, sp.y);

          stroke.size = Math.max(1.0, Math.min(28.0, parseFloat(((snap.size || 4.2) * scale).toFixed(2))));
          if (stroke.isHighlighter) {
            const baseHlSize = (Number(snap.highlighterSize) > 0)
              ? Number(snap.highlighterSize)
              : Math.max(10, (Number(snap.size) || 4.2) * 2.6);
            stroke.highlighterSize = Math.max(4.0, Math.min(72.0, parseFloat((baseHlSize * scale).toFixed(2))));
          }

          if (snap.points && stroke.points) {
            stroke.points = snap.points.map(pt => {
              const sp = scaleScreenPt(toScr(pt));
              const np = fromScr(sp);
              return pt.t !== undefined
                ? { x: np.x, y: np.y, p: pt.p, t: pt.t }
                : { x: np.x, y: np.y, p: pt.p };
            });
          }
          delete stroke._rawBounds;
          delete stroke._savedCardShape;

          if (snap.shape && stroke.shape) {
            if (snap.shape.type === 'line') {
              stroke.shape.start = fromScr(scaleScreenPt(toScr(snap.shape.start)));
              stroke.shape.end = fromScr(scaleScreenPt(toScr(snap.shape.end)));
            } else if (snap.shape.type === 'circle') {
              stroke.shape.center = fromScr(scaleScreenPt(toScr(snap.shape.center)));
              stroke.shape.radius = snap.shape.radius * scale;
            } else if (snap.shape.type === 'ellipse') {
              stroke.shape.center = fromScr(scaleScreenPt(toScr(snap.shape.center)));
              stroke.shape.rx = snap.shape.rx * scale;
              stroke.shape.ry = snap.shape.ry * scale;
            } else if (snap.shape.type === 'rect') {
              const p1 = fromScr(scaleScreenPt(toScr(snap.shape.min)));
              const p2 = fromScr(scaleScreenPt(toScr(snap.shape.max)));
              stroke.shape.min = { x: Math.min(p1.x, p2.x), y: Math.min(p1.y, p2.y) };
              stroke.shape.max = { x: Math.max(p1.x, p2.x), y: Math.max(p1.y, p2.y) };
            } else if (snap.shape.pts) {
              stroke.shape.pts = snap.shape.pts.map(pt => fromScr(scaleScreenPt(toScr(pt))));
            }
          }
        }
      }

      if (this.selectedTextLabels && rs.textsSnap) {
        const curUnitScale = typeof this.getCurrentMathUnitScale === 'function' ? this.getCurrentMathUnitScale() : 90;
        for (let idx = 0; idx < this.selectedTextLabels.length; idx++) {
          const t = this.selectedTextLabels[idx];
          const snapT = rs.textsSnap[idx];
          if (!t || !snapT) continue;
          const sp = scaleScreenPt(this.mathToScreen(snapT.mathX, snapT.mathY));
          const nm = this.screenToMath(sp.x, sp.y);
          t.mathX = nm.x;
          t.mathY = nm.y;
          t.fontSize = Math.round(Math.max(6, Math.min(96, (snapT.fontSize || 20) * scale)));
          t.baseUnitScale = snapT.baseUnitScale || curUnitScale;
        }
      }

      if (rs.lassoPointsSnap && rs.lassoPointsSnap.length > 0) {
        this.lassoPoints = rs.lassoPointsSnap.map(pt => scaleScreenPt(pt));
      }

      this.lassoBoundingBox = this.calculateStrokesBoundingBox(this.selectedInkStrokes, this.selectedTextLabels);
      if ((this.isAudioRecording || this.isLiveBroadcasting) && typeof this._updateAudioLassoTransformOp === 'function') {
        this._updateAudioLassoTransformOp({ scale });
      }
      if (this.selectedInkStrokes && this.selectedInkStrokes.length > 0 && !this._lassoExcludedBakeSet) {
        this._inkBakeDirty = true;
      }
      return true;
    }

    if (pm.mode === 'drag' && this.isDraggingLassoSelection && this.lassoDragStart) {
      const mCurrent = this.screenToMath(pm.x, pm.y);
      const deltaX = mCurrent.x - this.lassoDragStart.m.x;
      const deltaY = mCurrent.y - this.lassoDragStart.m.y;
      const deltaScreenX = pm.x - this.lassoDragStart.screenX;
      const deltaScreenY = pm.y - this.lassoDragStart.screenY;

      if (this.selectedInkStrokes && this.selectedInkStrokes.length > 0) {
        const bz = this.boardZoom || 1.0;
        const deltaBoardX = deltaScreenX / bz;
        const deltaBoardY = deltaScreenY / bz;
        for (let si = 0; si < this.selectedInkStrokes.length; si++) {
          const stroke = this.selectedInkStrokes[si];
          if (!stroke) continue;
          const isBoard = (stroke.target || 'board') === 'board';
          const dx = isBoard ? deltaBoardX : deltaX;
          const dy = isBoard ? deltaBoardY : deltaY;
          delete stroke._savedCardShape;
          if (stroke.shape) {
            const sh = stroke.shape;
            if (sh.type === 'line') {
              sh.start.x += dx; sh.start.y += dy;
              sh.end.x += dx; sh.end.y += dy;
            } else if (sh.type === 'circle' || sh.type === 'ellipse') {
              sh.center.x += dx; sh.center.y += dy;
            } else if (sh.type === 'rect') {
              sh.min.x += dx; sh.min.y += dy;
              sh.max.x += dx; sh.max.y += dy;
            } else if (sh.pts && sh.pts.length > 0) {
              for (let pi = 0; pi < sh.pts.length; pi++) {
                sh.pts[pi].x += dx;
                sh.pts[pi].y += dy;
              }
            }
          }
          const pts = stroke.points;
          if (pts && pts.length > 0) {
            for (let pi = 0; pi < pts.length; pi++) {
              pts[pi].x += dx;
              pts[pi].y += dy;
            }
            const rb = stroke._rawBounds;
            if (rb && rb.len === pts.length) {
              rb.minX += dx; rb.maxX += dx;
              rb.minY += dy; rb.maxY += dy;
              rb.fx = pts[0].x; rb.fy = pts[0].y;
              const midPt = pts[pts.length >> 1];
              rb.mx = midPt.x; rb.my = midPt.y;
              const lastPt = pts[pts.length - 1];
              rb.lx = lastPt.x; rb.ly = lastPt.y;
            }
          }
        }
      }

      if (this.selectedTextLabels && this.selectedTextLabels.length > 0) {
        for (let ti = 0; ti < this.selectedTextLabels.length; ti++) {
          const t = this.selectedTextLabels[ti];
          if (!t) continue;
          t.mathX += deltaX;
          t.mathY += deltaY;
        }
      }

      if (this.lassoPoints && this.lassoPoints.length > 0) {
        for (let li = 0; li < this.lassoPoints.length; li++) {
          const pt = this.lassoPoints[li];
          pt.x += deltaScreenX;
          pt.y += deltaScreenY;
        }
      }

      this.lassoDragStart.screenX = pm.x;
      this.lassoDragStart.screenY = pm.y;
      this.lassoDragStart.m = mCurrent;

      const curViewSig = (typeof this._getLassoViewSignature === 'function') ? this._getLassoViewSignature() : '';
      if (this.lassoBoundingBox && (!curViewSig || this._lassoBBoxViewSig === curViewSig)) {
        this.lassoBoundingBox.minX += deltaScreenX;
        this.lassoBoundingBox.maxX += deltaScreenX;
        this.lassoBoundingBox.minY += deltaScreenY;
        this.lassoBoundingBox.maxY += deltaScreenY;
      } else {
        this.lassoBoundingBox = this.calculateStrokesBoundingBox(this.selectedInkStrokes, this.selectedTextLabels);
      }

      if ((this.isAudioRecording || this.isLiveBroadcasting) && typeof this._updateAudioLassoTransformOp === 'function') {
        this._updateAudioLassoTransformOp({ screenX: pm.x, screenY: pm.y });
      }
      if (this.selectedInkStrokes && this.selectedInkStrokes.length > 0 && !this._lassoExcludedBakeSet) {
        this._inkBakeDirty = true;
      }
      return true;
    }

    return false;
  }

  // --- [🚀 초고속 60/144 FPS VSync 스케줄러: 드래그 랙 & 스터터링 100% 박멸] ---
  requestRender() {
    if (this._renderPending) return;
    this._renderPending = true;
    requestAnimationFrame(() => {
      this._renderPending = false;
      if (this._pinchState && this._pinchState._hasPendingMove) {
        this._applyPendingTwoFingerPinchStep();
      }
      if (this._pendingLassoMove) {
        this._applyPendingLassoInteractionStep();
      }
      this.render();
    });
  }

  // --- [초고속 무결점 렌더링 파이프라인 (5개 겹쳐도 0.1ms 미만)] ---
  render(targetCtx = this.ctx, width = this.screenWidth, height = this.screenHeight, isExport = false) {
    if (this._isDeserializingSlide && !isExport && !this._isRenderingGraphSnapshot && targetCtx === this.ctx) return;
    if (this.isPdfModalOpen && !isExport && !this._isRenderingGraphSnapshot && targetCtx === this.ctx) return;
    if (!isExport && !this._isRenderingGraphSnapshot && !this._isRenderingViewerCompositeTile && targetCtx === this.ctx && typeof this._isSmartNoteViewerOverlayOpen === 'function' && this._isSmartNoteViewerOverlayOpen()) return;
    if (!isExport && !this._isRenderingGraphSnapshot && targetCtx === this.ctx) {
      this._hasLiveTipPatch = false;
      if (this._pendingLassoMove) {
        this._applyPendingLassoInteractionStep();
      }
    }
    const ctx = targetCtx;
    const curTheme = this.canvasThemes[this.currentThemeKey] || this.canvasThemes.dark_charcoal;

    // 🌟 [iCanScreen 급 0.01ms 초저지연 필기 패스트패스 (Scene Freeze Fast-Path)] 🌟
    // 펜이나 형광펜으로 실제 필기 드로잉 중인 동안에는:
    // 520단계 함수 수식 연산(drawAllCurves), 격자(drawGuides), 축(drawAxes), 수선(drawDropLines), 텍스트 라벨을 매 프레임 다시 계산하지 않고,
    // 펜이 닿는 순간 동결해 둔 `sceneFreezeCanvas` 텍스처를 0.01ms 만에 Blit한 뒤 현재 긋고 있는 단 1개의 획만 그립니다!
    const liveFreezeStroke = (this.isDrawingInk && this.currentInkStroke)
      ? this.currentInkStroke
      : (this._isDraggingArcEditHandle ? this._pendingArcEditStroke : null);
    if (
      this._hasSceneFreeze &&
      this.sceneFreezeCanvas &&
      liveFreezeStroke &&
      !isExport &&
      !this._isRenderingGraphSnapshot &&
      targetCtx === this.ctx
    ) {
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      if (this.isScreenAnnotateMode) {
        ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
      }
      ctx.drawImage(this.sceneFreezeCanvas, 0, 0);
      ctx.restore();

      const isPdfClip = Boolean(this.isGraphCovered && this.pdfPageBoardData && this._lastPdfPageScreenRect && this._lastPdfPageScreenRect.w > 2);
      if (isPdfClip) {
        ctx.save();
        ctx.beginPath();
        const pr = this._lastPdfPageScreenRect;
        ctx.rect(pr.x, pr.y, pr.w, pr.h);
        ctx.clip();
      }

      this.renderSingleStroke(ctx, liveFreezeStroke, null, true);

      if (isPdfClip) {
        ctx.restore();
      }

      // 다크 칠판 위 흰색 문제 카드 및 고정 문제 스탬프 영역 스마트 오토 컨트라스트
      const isLight = curTheme.isLight || this.isMonochromeMode;
      if (
        !isLight &&
        !this.isMonochromeMode &&
        typeof this._isWhiteBoardContrastStroke === 'function' &&
        this._isWhiteBoardContrastStroke(liveFreezeStroke)
      ) {
        const cardRects = (typeof this._getVisibleWhiteProblemCardScreenRects === 'function')
          ? this._getVisibleWhiteProblemCardScreenRects(false)
          : [];
        if (cardRects.length > 0) {
          ctx.save();
          ctx.beginPath();
          for (let rIdx = 0; rIdx < cardRects.length; rIdx++) {
            const r = cardRects[rIdx];
            ctx.rect(r.x, r.y, r.w, r.h);
          }
          ctx.clip();
          this.renderSingleStroke(ctx, liveFreezeStroke, '#0f172a', true);
          ctx.restore();
        }
      }
      if (typeof this.renderQuickShapeOverlay === 'function') {
        this.renderQuickShapeOverlay();
      }
      return;
    }

    if (!isExport && !this._isRenderingGraphSnapshot && targetCtx === this.ctx) {
      this._canvasHasLowResCameraFrame = Boolean(
        this.isPanning ||
        this.isBoardPanning ||
        this._pinchState ||
        this._isZoomAnimating ||
        this._isWheelZooming
      );
    }

    if (this.isGraphCovered && !isExport && !this._isRenderingGraphSnapshot && targetCtx === this.ctx) {
      this.updateProblemCardPosition(true);
    }

    if ((this.isAudioRecording || this.isLiveBroadcasting) && !isExport && !this._isRenderingGraphSnapshot && targetCtx === this.ctx) {
      this._recordAudioWorkspaceStateIfNeeded();
    }

    if (isExport) {
      if (this.exportTransparent) {
        ctx.clearRect(0, 0, width, height);
      } else {
        const bg = this.isMonochromeMode ? '#ffffff' : curTheme.bg;
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, width, height);
      }
    } else if (this.isScreenAnnotateMode && !this._isRenderingGraphSnapshot && targetCtx === this.ctx) {
      // [PC 전용 스크린 판서]: OS 뒷배경(한글·PPT·바탕화면)이 유리창처럼 비치도록 투명 클리어
      ctx.clearRect(0, 0, width, height);
    } else {
      // 🌟 [대표님 긴급 해결: 화면 깜빡임 100% 원천 박멸 (Zero-Flicker Architecture)] 🌟
      // PDF 통모드(페이지 모드)일 때는 종이 바깥 영역을 책상 베젤 색상으로 구분하여 PDF 용지 경계를 선명하게 표시!
      const isPdfPageDesk = Boolean(this.isGraphCovered && this.pdfPageBoardData && !this._isRenderingGraphSnapshot);
      const bg = isPdfPageDesk
        ? ((curTheme.isLight || this.isMonochromeMode) ? '#e2e8f0' : '#0b0f19')
        : (this.isMonochromeMode ? '#ffffff' : curTheme.bg);
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, width, height);
    }

    // 0.4. [📋 칠판 배경 속지 레이어 (무지 / 모눈 / 가로줄 / 도트): 판서 모드에서 칠판 이동·줌과 1:1 연동!]
    if (this.isGraphCovered && !this.isScreenAnnotateMode && !this.pdfPageBoardData && !this._isRenderingGraphSnapshot) {
      this.drawBoardPaperBackground(ctx, width, height, curTheme);
    }

    // 0.5. [📌 크롭된 PDF 문제 캔버스 내부 레이어 (2층): 그래프 및 펜/형광펜 필기 아래에 깔려 문제 위 자유 판서 100% 보장!]
    this.drawProblemCardLayer(ctx, isExport);

    const expFilter = (isExport && this._activeExportFilter)
      ? this._activeExportFilter
      : { includeProblem: true, includeGraph: true, includeInk: true };

    const isViewerGraphTouch = Boolean(typeof document !== 'undefined' && document.body && document.body.classList.contains('viewer-graph-touch-mode'));

    // 0.6. [📄 PDF 페이지 통째 칠판 레이어 (0.5층): 개념서/교재 페이지 위 자유 확대·축소·판서 및 실시간 그래프/스샷 카드 완벽 호환!]
    if (!isExport && targetCtx === this.ctx && this._pdfReplayUnderlayActive && (!this.isGraphCovered || !this.pdfPageBoardData || this._isRenderingGraphSnapshot || isViewerGraphTouch)) {
      if (typeof this._hidePdfReplayUnderlay === 'function') this._hidePdfReplayUnderlay();
    }
    if (this.pdfPageBoardData && !this._isRenderingGraphSnapshot && !isViewerGraphTouch) {
      if (expFilter.includeProblem !== false) {
        this.drawPdfPageBoardLayer(ctx, isExport);
      } else {
        const { mathW, mathH } = this.pdfPageBoardData;
        const cx = this.pdfPageBoardData.centerX || 0;
        const cy = this.pdfPageBoardData.centerY || 0;
        const tl = this.mathToScreen(cx - mathW / 2, cy + mathH / 2);
        const br = this.mathToScreen(cx + mathW / 2, cy - mathH / 2);
        this._lastPdfPageScreenRect = {
          x: Math.min(tl.x, br.x),
          y: Math.min(tl.y, br.y),
          w: Math.abs(br.x - tl.x),
          h: Math.abs(br.y - tl.y)
        };
      }
    }

    // 🌟 [2-Layer 아키텍처 & 정사각형 좌표평면 (Square Coordinate Plane)] 🌟
    if (!isExport) {
      this.syncGraphSnapBarUI();
      if (
        !this._isRenderingGraphSnapshot &&
        targetCtx === this.ctx &&
        !this._isApplyingAudioTimelineState &&
        this._openPwRegionIdx !== null &&
        typeof this._closePwRegionPopover === 'function' &&
        (this.isGraphCovered || this.isCleanView || !this.usePiecewise || (this.isInkMode && this.activeInkTool !== 'select'))
      ) {
        this._closePwRegionPopover();
      }
    }

    // 🌟 [칠판 덮개(isGraphCovered) 활성 시 밑의 실시간 그래프 작업실을 100% 덮고 백지 칠판/PDF 페이지만 표출!] 🌟
    // PDF 통모드(this.pdfPageBoardData)에서는 필기와 카드가 반드시 PDF 용지 영역(_lastPdfPageScreenRect) 내부로 클리핑됩니다!
    if (this.isGraphCovered && !this._isRenderingGraphSnapshot) {
      const pdfClipRect = (this.pdfPageBoardData && this._lastPdfPageScreenRect && this._lastPdfPageScreenRect.w > 2)
        ? this._lastPdfPageScreenRect
        : null;
      if (isExport) {
        if (pdfClipRect) {
          ctx.save();
          ctx.beginPath();
          ctx.rect(pdfClipRect.x, pdfClipRect.y, pdfClipRect.w, pdfClipRect.h);
          ctx.clip();
        }
        this.drawFloatingCardsForExport(ctx, expFilter);
        if (expFilter.includeInk !== false || expFilter.includeGraph !== false || expFilter.includeProblem !== false) {
          if (this.pdfPageBoardData) {
            this.drawInkStrokes(ctx, true, 'graph');
          }
          this.drawInkStrokes(ctx, true, 'board');
          this.drawBoardStickers(ctx, true);
        }
        if (pdfClipRect) {
          ctx.restore();
        }
        return;
      }
      if (!isExport) {
        this.syncCurveContextBar();
        if (pdfClipRect) {
          ctx.save();
          ctx.beginPath();
          ctx.rect(pdfClipRect.x, pdfClipRect.y, pdfClipRect.w, pdfClipRect.h);
          ctx.clip();
        }
        if (this.pdfPageBoardData) {
          this.drawInkStrokes(ctx, false, 'graph');
        }
        this.drawInkStrokes(ctx, false, 'board');
        this.drawBoardStickers(ctx, false);
        if (pdfClipRect) {
          ctx.restore();
        }
        this.drawMainLaserStrokes(ctx);
        this.drawLassoOverlay(ctx);
        if (targetCtx === this.ctx && typeof this.renderQuickShapeOverlay === 'function') {
          this.renderQuickShapeOverlay();
        }
        return;
      }
    }

    // 🌟 실시간 그래프 작업 중에는 그 어떤 좌우/상하 잘림(막)도 없이 100% 전체화면 무제한 렌더링!
    // 오직 스샷 캡처 순간(_isRenderingGraphSnapshot)에만 드래그 박스 테두리에 맞춰 화살촉(▶, ▲)을 배치합니다.
    const squareBounds = this._isRenderingGraphSnapshot
      ? this._snapshotCropBounds
      : null;

    if (!isExport || expFilter.includeGraph !== false) {
      if (squareBounds) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(squareBounds.minX, squareBounds.minY, squareBounds.w, squareBounds.h);
        ctx.clip();
      }

      // 1. 점선 그리드 가이드 (정사각형 내부에만 단정하게 표시)
      if (this.showGuides && !this.isCleanView) {
        this.drawGuides(ctx, squareBounds, isExport);
      }

      // 1.5. y = x 항등직선 대칭 기준선 (역함수 모드)
      if (this.showInverseGuide && !this.isCleanView) {
        this.drawInverseGuide(ctx);
      }

      const hasGraphs = Boolean(this.graphs && this.graphs.length > 0);

      // 2. 점근선 렌더링 (모든 관련 그래프 점근선 표시)
      if (hasGraphs && this.showAsymptotes) {
        this.drawAllAsymptotes(ctx, isExport);
      }

      // 3. 좌표축 & 화살표 (정사각형 끝단에 화살촉 및 x·y 이름표 칼같이 배치!)
      if (this.showAxes) {
        this.drawAxes(ctx, squareBounds, isExport);
      }

      // 3.5. 그리드 눈금 숫자 표시 (확대·축소에 비례하여 크기가 함께 조절되는 단정한 좌표 숫자)
      if (this.showGridNumbers && !this.isCleanView) {
        this.drawGridNumbers(ctx, squareBounds, isExport);
      }

      // 4. 대칭의 중심 (활성 그래프 변곡점/점근선교점 등 은은한 십자선 마커)
      if (hasGraphs && !this.isCleanView) {
        this.drawSymmetryCenters(ctx, isExport);
      }

      // 5. 다중 곡선 렌더링 (정사각형 범위 내에서만 깔끔하게 렌더링되어 우측 판서 공간 침범 제로!)
      if (hasGraphs) {
        this.drawAllCurves(ctx, isExport);
      }

      // 5.2. [대표님 킬러 기획: ✂️ 구간별 합성 함수 (Piecewise) 경계선 가이드 & 끝점 동그라미(●/○)]
      if (this.usePiecewise) {
        this.drawPiecewiseBoundaries(ctx, isExport);
      }

      // 5.8. [📍 교재 보조 수선 & 축 좌표 라벨 시스템 - 1클릭 x·y 수선 & 가위 삭둑 & 수식 라벨]
      if ((this.dropLines && this.dropLines.length > 0) || this.isDropLineMode) {
        this.drawDropLines(ctx, isExport);
      }

      if (squareBounds) {
        ctx.restore(); // 정사각형 그래프 클리핑 해제 -> 이후 요소(교점, 수식 라벨, 필기, 핸들러)는 전체화면 무제한 렌더링!
      }

      // 5.5. [⚡ 실시간 교점판독기 - 교점/접점 반짝임 & 화면 밖 추적]
      if (hasGraphs && this.useIntersectionDetector) {
        if (!this.isDrawingInk) {
          this.updateIntersections();
        }
        this.drawIntersections(ctx, isExport);
      }

      // 5.9. [🔤 캔버스 자유 수식 텍스트 라벨 (함수 이름표 y=f(x) & 축 이름표)]
      if (this.textLabels && this.textLabels.length > 0) {
        this.drawTextLabels(ctx, isExport);
      }
    }

    // 🌟 [실시간 그래프 작업실 및 뷰어 그래프 확대 조작 모드 전용 필기 렌더링 (PDF 페이지 위에서 그래프 스샷 캡처 순간에는 배경 필기 생략)] 🌟
    if (!(this._isRenderingGraphSnapshot && this.pdfPageBoardData) && (!isExport || expFilter.includeInk !== false || expFilter.includeGraph !== false || expFilter.includeProblem !== false)) {
      this.drawInkStrokes(ctx, isExport, 'graph');
      if (!isViewerGraphTouch) {
        this.drawBoardStickers(ctx, isExport);
      }
    }

    // 🌟 [내보내기/복사 시 화면에 떠 있는 문제 카드 & 그래프 카드 합성] 🌟
    if (isExport && !this._isRenderingGraphSnapshot && !(this.useViewfinder && !this.isGraphCovered)) {
      this.drawFloatingCardsForExport(ctx, expFilter);
    }

    // 🌟 [전역 레이저 포인터 잔상 & 올가미(Lasso) 점선 오버레이 최상단 렌더링] 🌟
    if (!isExport && !this._isRenderingGraphSnapshot) {
      this.drawMainLaserStrokes(ctx);
      this.drawLassoOverlay(ctx);
    }

    // 6. 인터랙티브 조작 핸들 & 캡처영역 (내보내기 시, 스샷 촬영 시 및 클린뷰 시에는 숨김)
    if (!isExport && !this.isCleanView && !this._isRenderingGraphSnapshot) {
      // 🌟 [대표님 핵심 기획]: 필기 버튼(펜/형광펜/지우개)을 누르자마자 핸들러 즉시 증발!
      // 펜으로 글씨를 긋는 도중이거나 필기 도구가 켜져 있을 때는 조작 핸들을 화면에서 100% 프리징(숨김)!
      // 오직 선택 도구(select)이거나 일반 마우스 모드일 때만 그래프 선택 시 핸들러 노출!
      const isWritingTool = (this.isInkMode && this.activeInkTool !== 'select');
      const allowLassoCurveHandles = Boolean(
        !this.isGraphCovered &&
        this.isInkMode &&
        this.activeInkTool === 'lasso' &&
        this.isCurveSelected
      );
      if (isWritingTool && !allowLassoCurveHandles) {
        this.selectedHandleIdx = null;
        this.draggedHandleIdx = null;
      }
      if (!this.isDrawingInk && (!isWritingTool || allowLassoCurveHandles)) {
        this.drawHandles(ctx);
        if (!isWritingTool && this.useViewfinder) {
          this.drawViewfinder(ctx);
        }
      }
      // 🌟 [우측 하단 작은 사이즈 조절기(◢) & 위치 이동(✥) 컨트롤 배지] 🌟
      this.drawCompactStageControls(ctx);
    }
    if (!isExport && !this._isRenderingGraphSnapshot && targetCtx === this.ctx && typeof this.renderQuickShapeOverlay === 'function') {
      this.renderQuickShapeOverlay();
    }
  }

  _ensureMainLaserLoop() {
    if (this._mainLaserRafId) return;
    const step = () => {
      this._mainLaserRafId = null;
      this.render();
      const hasActiveLive = Array.isArray(this.mainLaserStrokes) && this.mainLaserStrokes.length > 0;
      if (hasActiveLive && !this._mainLaserRafId) {
        this._mainLaserRafId = requestAnimationFrame(step);
      }
    };
    this._mainLaserRafId = requestAnimationFrame(step);
  }

  drawMainLaserStrokes(ctx) {
    const HOLD_MS = 1650;
    const FADE_MS = 750;
    const nowPerf = performance.now();

    const drawSmoothScreenLaser = (screenPts, life) => {
      if (!screenPts || screenPts.length === 0 || life <= 0.01) return;
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.shadowBlur = 0;
      ctx.globalAlpha = life;
      ctx.strokeStyle = '#dc2626';
      ctx.fillStyle = '#dc2626';
      ctx.lineWidth = 2.6;
      if (screenPts.length === 1) {
        ctx.beginPath();
        ctx.arc(screenPts[0].x, screenPts[0].y, 1.4, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.beginPath();
        ctx.moveTo(screenPts[0].x, screenPts[0].y);
        if (screenPts.length === 2) {
          ctx.lineTo(screenPts[1].x, screenPts[1].y);
        } else {
          const firstMx = (screenPts[0].x + screenPts[1].x) * 0.5;
          const firstMy = (screenPts[0].y + screenPts[1].y) * 0.5;
          ctx.lineTo(firstMx, firstMy);
          for (let i = 1; i < screenPts.length - 1; i++) {
            const mx = (screenPts[i].x + screenPts[i + 1].x) * 0.5;
            const my = (screenPts[i].y + screenPts[i + 1].y) * 0.5;
            ctx.quadraticCurveTo(screenPts[i].x, screenPts[i].y, mx, my);
          }
          const last = screenPts[screenPts.length - 1];
          ctx.lineTo(last.x, last.y);
        }
        ctx.stroke();
      }
      ctx.restore();
    };

    // 1) 음성/화면 재생 모드일 때 녹화된 메인 칠판 레이저 스트로크 재현
    if (this._isAudioReplayActive && this.audioSyncData && Array.isArray(this.audioSyncData.laserStrokes)) {
      const playMs = this.audioPlayCurrentMs || 0;
      const mainLasers = this.audioSyncData.laserStrokes.filter(ls => ls && ls.cardKey === 'main_canvas');
      for (let i = 0; i < mainLasers.length; i++) {
        const ls = mainLasers[i];
        const tStart = ls.tStart || 0;
        const tEnd = (typeof ls.tEnd === 'number' && ls.tEnd >= tStart) ? ls.tEnd : (tStart + 120);
        const holdUntil = (typeof ls.holdUntil === 'number' && ls.holdUntil >= tEnd) ? ls.holdUntil : (tEnd + HOLD_MS);
        if (playMs < tStart || playMs > holdUntil + FADE_MS) continue;
        let life = 1.0;
        if (playMs > holdUntil) {
          const fadeRatio = Math.min(1, (playMs - holdUntil) / FADE_MS);
          life = Math.pow(1 - fadeRatio, 1.45);
        }
        if (life <= 0.01) continue;
        const rep = this.getPartialStrokeForReplay(ls, playMs, 'video');
        if (!rep || !rep.stroke || !rep.stroke.points || rep.stroke.points.length === 0) continue;
        const isBoard = Boolean(ls.isBoard);
        const sPts = rep.stroke.points.map(pt => isBoard ? this.boardToScreen(pt.x, pt.y) : this.mathToScreen(pt.x, pt.y));
        if (rep.isCurrentlyWriting && rep.tipPoint) {
          const tipS = isBoard ? this.boardToScreen(rep.tipPoint.x, rep.tipPoint.y) : this.mathToScreen(rep.tipPoint.x, rep.tipPoint.y);
          this._activeReplayTipScreen = {
            x: tipS.x,
            y: tipS.y,
            color: '#dc2626',
            isHighlighter: false,
            isLaser: true
          };
        }
        drawSmoothScreenLaser(sPts, life);
      }
    }

    // 2) 실시간 메인 칠판 레이저 스트로크 렌더링 및 소멸 정리
    if (!Array.isArray(this.mainLaserStrokes) || this.mainLaserStrokes.length === 0) return;
    this.mainLaserStrokes = this.mainLaserStrokes.filter(st => {
      if (!st || !st.points || st.points.length === 0) return false;
      if (!st.finished) return true;
      return (nowPerf - (st.finishedAt || nowPerf)) < (HOLD_MS + FADE_MS);
    });

    this.mainLaserStrokes.forEach(st => {
      let life = 1.0;
      if (st.finished) {
        const elapsed = Math.max(0, nowPerf - (st.finishedAt || nowPerf));
        if (elapsed > HOLD_MS) {
          const t = Math.min(1, (elapsed - HOLD_MS) / FADE_MS);
          life = Math.pow(1 - t, 1.45);
        }
      }
      if (life <= 0.01) return;
      const isBoard = Boolean(st.isBoard);
      const sPts = st.points.map(pt => isBoard ? this.boardToScreen(pt.x, pt.y) : this.mathToScreen(pt.x, pt.y));
      drawSmoothScreenLaser(sPts, life);
    });
  }

  // --- [⚡ 실시간 교점판독기: 교점 데이터 갱신 엔진] ---
  updateIntersections() {
    if (!this.useIntersectionDetector || this.isGraphCovered) {
      this.detectedIntersections = [];
      return;
    }

    const g1 = this.activeGraph;
    if (!g1 || !g1.handles || g1.handles.length === 0) {
      this.detectedIntersections = [];
      return;
    }

    // 🚀 [0.00ms 수학 시그니처 캐싱 & 패닝 중 O(K) 경계 투영 분리]:
    // 함수 자체가 변하지 않는 카메라 평행이동(isPanning) 중에는 5000스텝 수치해석(findIntersections)을 재실행하지 않고,
    // 스캔 범위(1.5*spanX 마진) 내 캐시된 정밀 교점 좌표에 대해 화면 안/밖 투영(O(K))만 0.001ms 만에 갱신!
    const isFastDrag = Boolean(
      this.isDraggingCurve ||
      this.draggedHandleIdx !== null ||
      this.activePwDragIdx !== null
    );
    const screenMargin = 32;
    const ptScreenMin = this.screenToMath(screenMargin, this.screenHeight - screenMargin);
    const ptScreenMax = this.screenToMath(this.screenWidth - screenMargin, screenMargin);
    const screenRect = {
      xmin: Math.min(ptScreenMin.x, ptScreenMax.x),
      xmax: Math.max(ptScreenMin.x, ptScreenMax.x),
      ymin: Math.min(ptScreenMin.y, ptScreenMax.y),
      ymax: Math.max(ptScreenMin.y, ptScreenMax.y)
    };

    const mathSigParts = [
      isFastDrag ? 1 : 0,
      this.activeGraphIdx,
      this.showXAxis !== false ? 1 : 0,
      this.usePiecewise ? 1 : 0,
      this.isPiecewisePeriodic ? 1 : 0,
      this.periodicStepY || 0,
      (this.piecewiseBoundaries || []).join(','),
      (this.piecewiseFuncMap || []).join(',')
    ];
    for (let i = 0; i < this.graphs.length; i++) {
      const g = this.graphs[i];
      if (!g) continue;
      const ox = (g.freezeOffset && typeof g.freezeOffset.x === 'number') ? g.freezeOffset.x : 0;
      const oy = (g.freezeOffset && typeof g.freezeOffset.y === 'number') ? g.freezeOffset.y : 0;
      const hSig = (g.handles || []).map(h => `${h.x.toFixed(4)}:${h.y.toFixed(4)}:${h.type}:${h.hidden ? 1 : 0}`).join(';');
      const tSig = (g.transforms || []).map(t => `${t.type || ''}:${t.offset ? t.offset.x : 0}:${t.offset ? t.offset.y : 0}:${t.invertH ? 1 : 0}:${t.invertV ? 1 : 0}:${(t.abs || t.absolute) ? 1 : 0}`).join(';');
      mathSigParts.push(`${g.id}|${g.type}|${g.generalExpr || ''}|${g.color}|${g.isTransposedYX ? 1 : 0}|${g.isAbsolute ? 1 : 0}|${g.isFrozen ? 1 : 0}|${g.frozenInvertH ? 1 : 0}|${g.frozenInvertV ? 1 : 0}|${g.frozenAbsolute ? 1 : 0}|${g.isIndependent ? 1 : 0}|${ox.toFixed(4)},${oy.toFixed(4)}|${hSig}|${tSig}`);
    }
    const mathSig = mathSigParts.join('||');
    const viewSig = `${Math.round(this.screenWidth || 0)},${Math.round(this.screenHeight || 0)},${Math.round((this.panX || 0) * 100)},${Math.round((this.panY || 0) * 100)},${Math.round((this.zoomLevel || 1) * 1000)},${Math.round((this.xSpan || 8.5) * 1000)},${Math.round((this.ySpan || 6.0) * 1000)}`;
    const cacheSig = `${mathSig}||${viewSig}`;
    if (this._intersectionCacheSig === cacheSig && Array.isArray(this._intersectionCacheList)) {
      this.detectedIntersections = this._intersectionCacheList;
      return;
    }

    const projectRootsToScreenRect = (rootsArr) => {
      const { xmin, xmax, ymin, ymax } = screenRect;
      for (let i = 0; i < rootsArr.length; i++) {
        const pt = rootsArr[i];
        const isOffX = pt.x < xmin || pt.x > xmax;
        const isOffY = pt.y < ymin || pt.y > ymax;
        pt.isOffscreen = isOffX || isOffY;
        if (pt.isOffscreen) {
          let bX = pt.x;
          let bY = pt.y;
          let side = 'right';
          if (pt.x < xmin) { bX = xmin; side = 'left'; }
          else if (pt.x > xmax) { bX = xmax; side = 'right'; }
          if (pt.y < ymin) {
            bY = ymin;
            if (pt.x >= xmin && pt.x <= xmax) side = 'bottom';
          } else if (pt.y > ymax) {
            bY = ymax;
            if (pt.x >= xmin && pt.x <= xmax) side = 'top';
          }
          pt.borderX = bX;
          pt.borderY = bY;
          pt.side = side;
        }
      }
    };

    const curSpanX = Math.max(1e-4, screenRect.xmax - screenRect.xmin);
    const isZoomingCameraNow = Boolean(
      this._pinchState ||
      this._isZoomAnimating ||
      this._isWheelZooming
    );
    if (
      this._intersectionMathCacheSig === mathSig &&
      Array.isArray(this._intersectionCacheList) &&
      (
        isZoomingCameraNow ||
        (
          typeof this._intersectionScanMinX === 'number' &&
          typeof this._intersectionScanMaxX === 'number' &&
          typeof this._intersectionScanSpanX === 'number' &&
          Math.abs(curSpanX - this._intersectionScanSpanX) <= curSpanX * 0.35 &&
          screenRect.xmin >= this._intersectionScanMinX + curSpanX * 0.15 &&
          screenRect.xmax <= this._intersectionScanMaxX - curSpanX * 0.15
        )
      )
    ) {
      projectRootsToScreenRect(this._intersectionCacheList);
      if (!isZoomingCameraNow) {
        this._intersectionCacheSig = cacheSig;
      }
      this.detectedIntersections = this._intersectionCacheList;
      return;
    }

    const rangeX = { xmin: screenRect.xmin, xmax: screenRect.xmax };
    const allRoots = [];

    // 비교 대상: 다른 그래프 레이어들 (없으면 x축 y=0 기준선)
    const otherGraphs = this.graphs.filter((_, i) => i !== this.activeGraphIdx);

    if (otherGraphs.length > 0) {
      // [대표님 핵심 기획: 구간별 합성 함수 vs 독립 관찰 곡선(직선 등) 지능형 실시간 교점 탐색]
      const isPwActive = this.usePiecewise && this.graphs.length >= 1;
      const g1Idx = this.activeGraphIdx;
      const isG1Indep = Boolean(g1.isIndependent);

      // 이미 계산된 쌍을 추적하여 중복 방지
      const processedPairs = new Set();

      const checkAndAddRoots = (mainG, mainIdx, targetG, targetIdx) => {
        const pairKey = mainIdx < targetIdx ? `${mainIdx}-${targetIdx}` : `${targetIdx}-${mainIdx}`;
        if (processedPairs.has(pairKey)) return;
        processedPairs.add(pairKey);

        const wMain = this._wrapGraphForScreenIntersections(mainG);
        const wTarget = this._wrapGraphForScreenIntersections(targetG);
        const roots = this.engine.findIntersections(wMain, wTarget, rangeX, screenRect, isFastDrag);
        roots.forEach(r => {
          if (isPwActive) {
            const isMainVisible = mainG.isIndependent ? true : this.isInsidePiece(mainIdx, r.x);
            const isTargetVisible = targetG.isIndependent ? true : this.isInsidePiece(targetIdx, r.x);
            if (!isMainVisible || !isTargetVisible) {
              return;
            }
          }
          r.targetName = this.meta[targetG.type]?.name || '함수';
          r.targetColor = targetG.color;
          allRoots.push(r);
        });
      };

      // 1. 기본: activeGraph(g1)와 다른 모든 otherG의 교점
      otherGraphs.forEach(otherG => {
        const otherGIdx = this.graphs.indexOf(otherG);
        checkAndAddRoots(g1, g1Idx, otherG, otherGIdx);
      });

      // 2. [에듀테크 킬러]: g1이 구간 참여 함수이고 화면에 독립 관찰 곡선(직선 등)이 존재하는 경우,
      //    구간을 함께 이루는 다른 형제 조각들(siblingG)과 해당 독립 곡선 사이의 교점도 자동 통합 수집!
      if (isPwActive && !isG1Indep) {
        const indepGraphs = this.graphs.filter(g => g.isIndependent);
        if (indepGraphs.length > 0) {
          const siblingGraphs = this.graphs.filter((g, i) => !g.isIndependent && i !== g1Idx);
          indepGraphs.forEach(indepG => {
            const indepIdx = this.graphs.indexOf(indepG);
            siblingGraphs.forEach(sibG => {
              const sibIdx = this.graphs.indexOf(sibG);
              checkAndAddRoots(sibG, sibIdx, indepG, indepIdx);
            });
          });
        }
      }
    } else if (this.showXAxis !== false) {
      // 단일 그래프일 때는 x축과의 교점(실근) 판독 (x축이 표시되어 있을 때만)
      const wG1 = this._wrapGraphForScreenIntersections(g1);
      const roots = this.engine.findIntersections(wG1, null, rangeX, screenRect, isFastDrag);
      roots.forEach(r => {
        if (this.usePiecewise && this.graphs.length >= 1 && !g1.isIndependent) {
          if (!this.isInsidePiece(this.activeGraphIdx, r.x)) {
            return;
          }
        }
        r.targetName = 'x축';
        r.targetColor = '#ffffff';
        allRoots.push(r);
      });
    }

    // 중복 검출 제거 (화면 배율에 비례: 기본 가시폭 30 기준 0.025와 동일한 감도)
    const dedupeEps = Math.max(1e-6, (rangeX.xmax - rangeX.xmin) * 0.0008);
    const deduped = [];
    allRoots.forEach(r => {
      const exist = deduped.find(d => Math.abs(d.x - r.x) < dedupeEps && Math.abs(d.y - r.y) < dedupeEps);
      if (!exist) {
        deduped.push(r);
      } else {
        if (r.type === 'tangent' && exist.type !== 'overlap') exist.type = 'tangent';
        if (r.type === 'overlap') exist.type = 'overlap';
      }
    });

    this._intersectionMathCacheSig = mathSig;
    this._intersectionScanSpanX = curSpanX;
    this._intersectionScanMinX = Math.min(-18.0, rangeX.xmin - curSpanX * 1.5);
    this._intersectionScanMaxX = Math.max(18.0, rangeX.xmax + curSpanX * 1.5);
    this._intersectionCacheSig = cacheSig;
    this._intersectionCacheList = deduped;
    this.detectedIntersections = deduped;
  }

  // --- [⚡ 실시간 교점판독기: 반짝거리는 펄스 링, 화면 밖 끝단 지시자, 플로팅 카운터 렌더링] ---
  drawIntersections(ctx, isExport = false) {
    // [대표님 지침]: 스샷/내보내기(isExport)에서는 교점을 보여줄 필요 없음 (오직 실시간 수업용)
    if (!this.useIntersectionDetector || isExport) return;

    const curTheme = this.canvasThemes[this.currentThemeKey] || this.canvasThemes.dark_charcoal;
    const isLight = Boolean(curTheme.isLight || this.isMonochromeMode);
    const pulseFactor = 0.5 + 0.5 * Math.sin(this.intersectionAnimPhase); // 0.0 ~ 1.0 부드러운 맥동

    let onScreenCount = 0;
    let offScreenCount = 0;
    let tangentCount = 0;
    let overlapCount = 0;

    ctx.save();

    this.detectedIntersections.forEach(pt => {
      if (pt.type === 'tangent') tangentCount++;
      if (pt.type === 'overlap') overlapCount++;

      if (!pt.isOffscreen) {
        onScreenCount++;
        // --- [A. 화면 내부 교점: 반짝거리는 펄스 링 & 핀 마커 (테마별 고대비 컬러 자동 분기)] ---
        const s = this.mathToScreen(pt.x, pt.y);

        // 🌟 [대표님 피드백 반영]:
        // - 밝은(화이트) 바탕: 은은하고 세련된 아메시스트 보라(#7c3aed, 접점은 오키드 퍼플 #c026d3) + 화이트 마이크로 후광
        // - 어두운(다크) 바탕: 별처럼 반짝이는 골드 옐로우(#feca57, 접점은 네온 오렌지 #ff9f43)
        const mainColor = isLight
          ? (pt.type === 'tangent' ? '#c026d3' : '#7c3aed')
          : (pt.type === 'tangent' ? '#ff9f43' : '#feca57');
        const ringColor = isLight
          ? (pt.type === 'tangent' ? 'rgba(192, 38, 211, 0.78)' : 'rgba(124, 58, 237, 0.78)')
          : mainColor;
        const glowColor = isLight
          ? (pt.type === 'tangent' ? 'rgba(192, 38, 211, 0.35)' : 'rgba(139, 92, 246, 0.35)')
          : mainColor;

        // 1. 반짝이는 외부 펄스 링 (Twinkle Pulse Ring)
        const ringR = 5.0 + pulseFactor * 4.2; // 5.0 ~ 9.2px
        ctx.save();
        if (isLight) {
          // 밝은 배경에서는 은은한 라벤더 오라(Aura) 채우기를 살짝 깔아 시인성과 고급스러움 극대화
          ctx.fillStyle = pt.type === 'tangent'
            ? `rgba(192, 38, 211, ${0.10 + pulseFactor * 0.08})`
            : `rgba(124, 58, 237, ${0.10 + pulseFactor * 0.08})`;
          ctx.beginPath();
          ctx.arc(s.x, s.y, ringR, 0, Math.PI * 2);
          ctx.fill();
        }
        const skipHeavyIntersectionGlow = Boolean(
          !isExport &&
          (this._pinchState || this.isPanning || this._isZoomAnimating || this._isWheelZooming)
        );
        ctx.strokeStyle = ringColor;
        ctx.fillStyle = mainColor;
        if (skipHeavyIntersectionGlow) {
          ctx.shadowBlur = 0;
        } else {
          ctx.shadowColor = glowColor;
          ctx.shadowBlur = isLight ? (3 + pulseFactor * 4) : (4 + pulseFactor * 5);
        }
        ctx.lineWidth = isLight ? 1.5 : 1.3;

        ctx.beginPath();
        ctx.arc(s.x, s.y, ringR, 0, Math.PI * 2);
        ctx.stroke();

        // 2. 내부 중심 마커 (접점은 다이아몬드, 관통은 원형 점)
        if (pt.type === 'tangent') {
          const dR = 3.2;
          ctx.beginPath();
          ctx.moveTo(s.x, s.y - dR);
          ctx.lineTo(s.x + dR, s.y);
          ctx.lineTo(s.x, s.y + dR);
          ctx.lineTo(s.x - dR, s.y);
          ctx.closePath();
          if (isLight) {
            ctx.strokeStyle = '#ffffff';
            ctx.lineWidth = 2.0;
            ctx.stroke();
          }
          ctx.fill();
        } else {
          ctx.beginPath();
          ctx.arc(s.x, s.y, isLight ? 2.8 : 2.4, 0, Math.PI * 2);
          if (isLight) {
            ctx.strokeStyle = '#ffffff';
            ctx.lineWidth = 1.8;
            ctx.stroke();
          }
          ctx.fill();
        }
        ctx.restore();

      } else {
        offScreenCount++;
        // --- [B. 대표님 킬러 기획: 화면 가장자리/바깥 교점 -> 화면 끝단 테두리에서 반짝거림!] ---
        const borderScreen = this.mathToScreen(pt.borderX, pt.borderY);
        const pad = 20;
        const clampedX = Math.max(pad, Math.min(this.screenWidth - pad, borderScreen.x));
        const clampedY = Math.max(pad, Math.min(this.screenHeight - pad, borderScreen.y));

        const offAccent = isLight ? '#7c3aed' : '#ff6b6b';
        const offGlow = isLight ? 'rgba(124, 58, 237, 0.35)' : 'rgba(255, 107, 107, 0.6)';

        const skipOffIntersectionGlow = Boolean(
          !isExport &&
          (this._pinchState || this.isPanning || this._isZoomAnimating || this._isWheelZooming)
        );
        ctx.save();
        ctx.strokeStyle = offAccent;
        ctx.fillStyle = offAccent;
        if (skipOffIntersectionGlow) {
          ctx.shadowBlur = 0;
        } else {
          ctx.shadowColor = offGlow;
          ctx.shadowBlur = 4 + pulseFactor * 5;
        }

        // 끝단 펄스 링
        const ringR = 4.2 + pulseFactor * 4.0;
        ctx.beginPath();
        ctx.arc(clampedX, clampedY, ringR, 0, Math.PI * 2);
        ctx.lineWidth = isLight ? 1.4 : 1.2;
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(clampedX, clampedY, 2.3, 0, Math.PI * 2);
        ctx.fill();

        // 방향 화살표 배지 (예: '◀ 화면 밖')
        let arrow = '◀';
        if (pt.side === 'right') arrow = '▶';
        else if (pt.side === 'top') arrow = '▲';
        else if (pt.side === 'bottom') arrow = '▼';

        const offLabel = `${arrow} 화면 밖`;
        ctx.font = 'bold 9px system-ui, -apple-system, sans-serif';
        const textW = ctx.measureText(offLabel).width;
        let bx = clampedX + (pt.side === 'right' ? -textW - 14 : 10);
        let by = clampedY - 8;
        if (bx < 10) bx = 10;
        if (bx + textW + 8 > this.screenWidth - 10) bx = this.screenWidth - textW - 18;

        ctx.fillStyle = isLight ? 'rgba(245, 243, 255, 0.96)' : 'rgba(28, 16, 22, 0.88)';
        ctx.strokeStyle = isLight ? 'rgba(124, 58, 237, 0.55)' : 'rgba(255, 107, 107, 0.7)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.roundRect(bx, by, textW + 8, 16, 3);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = isLight ? '#6d28d9' : '#ff6b6b';
        ctx.textBaseline = 'middle';
        ctx.fillText(offLabel, bx + 4, by + 8);
        ctx.restore();
      }
    });

    ctx.restore();

    // [대표님 지침]: 수업 시선 분산 및 순간적 오차 방지를 위해 화면 상단 교점 개수 종합 플로팅 배지는 비활성화.
    // 강사가 캔버스 위의 반짝이는 교점 마커들을 직접 직관적으로 눈으로 판독하도록 함.
  }

  // 🌟 [문제 카드 활성 시: 경계선 없는 자유 비율 칠판 일체형 컴팩트 스테이지 계산] 🌟
  // 대표님 기획: 정사각형에 국한되지 않고 가로길게 / 세로길게 자유 비율 지원!
  // 문제가 플로팅되어 있으므로 그래프를 문제 바로 밑이나 문제 뒤로 겹쳐서 배치하는 것도 100% 완전 자유 허용!
  // 🌟 [교재 삽도형 정사각형 좌표평면 바운딩 엔진 (Square Graph Bounds)] 🌟
  // 창 테두리나 별도 윈도우(레이어) 없이, 좌표평면 중심(cx, cy) 기준으로
  // 가로·세로 1:1 정사각형 영역 안에서만 축과 그래프 선이 단정하게 그려지도록 바운딩을 제공합니다.
  // 🌟 [y축(원점) 기준 좌우 1:1 대칭 스팬 엔진 (Origin-Symmetric Horizontal Span)] 🌟
  // 상하(위아래)는 자르지 않아 답답한 '네모칸' 느낌을 100% 없애고,
  // 원점이 화면 중앙에 있을 때는 좌우 100% 전체화면(데스모스 스타일),
  // 그래프를 왼쪽이나 오른쪽으로 밀면 y축 기준 1:1 좌우 대칭 길이만큼만 x축(▶)과 곡선을 그려
  // 반대편에 광활하고 깨끗한 빈 판서 공간을 자동으로 열어줍니다!
  getSquareGraphBounds() {
    return {
      minX: 0,
      maxX: this.screenWidth,
      minY: 0,
      maxY: this.screenHeight,
      x: 0,
      y: 0,
      w: this.screenWidth,
      h: this.screenHeight,
      isCustomized: false
    };
  }

  getCompactGraphStage() {
    return this.getSquareGraphBounds();
  }

  isInsideCompactStage(pos) {
    if (!pos || !this.graphs || this.graphs.length === 0) return false;
    const sq = this.getSquareGraphBounds();
    return (
      pos.x >= sq.minX &&
      pos.x <= sq.maxX &&
      pos.y >= sq.minY &&
      pos.y <= sq.maxY
    );
  }

  // 🌟 [판서 모드 전용 좌표 변환 & 독립 줌 엔진: 문제/그래프 카드는 그대로 두고 판서 글씨·도형만 확대/축소!] 🌟
  boardToScreen(bx, by) {
    const bz = this.boardZoom || 1.0;
    return {
      x: bx * bz + (this.boardZoomOffsetX || 0) + (this.boardPanX || 0),
      y: by * bz + (this.boardZoomOffsetY || 0) + (this.boardPanY || 0)
    };
  }

  screenToBoard(sx, sy) {
    const bz = this.boardZoom || 1.0;
    return {
      x: (sx - (this.boardPanX || 0) - (this.boardZoomOffsetX || 0)) / bz,
      y: (sy - (this.boardPanY || 0) - (this.boardZoomOffsetY || 0)) / bz
    };
  }

  setBoardZoom(nextZoom, pivotScreenX = null, pivotScreenY = null) {
    const oldZoom = this.boardZoom || 1.0;
    const clamped = Math.max(1.0, Math.min(3.5, Math.round(nextZoom * 100) / 100));
    if (Math.abs(clamped - oldZoom) < 0.001) return clamped;
    const px = (typeof pivotScreenX === 'number') ? pivotScreenX : ((this.screenWidth || window.innerWidth) / 2);
    const py = (typeof pivotScreenY === 'number') ? pivotScreenY : ((this.screenHeight || window.innerHeight) / 2);
    const bx = (px - (this.boardPanX || 0) - (this.boardZoomOffsetX || 0)) / oldZoom;
    const by = (py - (this.boardPanY || 0) - (this.boardZoomOffsetY || 0)) / oldZoom;
    this.boardZoom = clamped;
    this.boardZoomOffsetX = px - (this.boardPanX || 0) - bx * clamped;
    this.boardZoomOffsetY = py - (this.boardPanY || 0) - by * clamped;
    this._inkBakeDirty = true;
    this._hasSceneFreeze = false;
    this.updateProblemCardPosition(true);
    return clamped;
  }

  // 🌟 [굿노트 / iPadOS PDF 표준 통일 핀치 물리 곡선 + 100% 자석 걸림턱(Magnetic Detent) 엔진]
  // - 가상 간격 쿠션(+65px) + 0.95 댐핑으로 손가락 간격이 좁을 때(50~80px) 배율이 급전직하하는 과민 현상을 원천 제거
  // - 확대 상태(>105%)에서 오므릴 때는 100%(기준 화면)에서 1차로 착! 멈추고, 100% 상태에서 한 번 더 오므릴 때 50%까지 부드럽게 축소
  // - 축소 상태(<95%, 전체 보기)에서 벌릴 때는 100%~112% 구간을 자석 걸림턱으로 잡아주며 더 벌리면 단절(0px 점프) 없이 연속 확대
  _computeStandardPinchZoom(smoothDist, startDist, startZoom, minZoom = 0.5, maxZoom = 3.5, detentZoom = 1.0) {
    const VIRTUAL_SPAN_CUSHION_PX = 65;
    const DAMPING_EXPONENT = 0.95;
    const safeSmooth = Math.max(24, Number(smoothDist) || 24);
    const safeStart = Math.max(24, Number(startDist) || 24);
    const baseZoom = Math.max(0.1, Number(startZoom) || 1.0);
    const ratio = Math.pow(
      (safeSmooth + VIRTUAL_SPAN_CUSHION_PX) / (safeStart + VIRTUAL_SPAN_CUSHION_PX),
      DAMPING_EXPONENT
    );
    const rawZoom = baseZoom * ratio;
    let adjustedZoom = rawZoom;

    if (typeof detentZoom === 'number' && detentZoom > 0 && minZoom < detentZoom - 0.02 && maxZoom > detentZoom + 0.02) {
      if (baseZoom > detentZoom * 1.05) {
        if (rawZoom <= detentZoom) {
          adjustedZoom = detentZoom;
        }
      } else if (baseZoom < detentZoom * 0.95) {
        const upperRelease = detentZoom * 1.12;
        if (rawZoom >= detentZoom && rawZoom <= upperRelease) {
          adjustedZoom = detentZoom;
        } else if (rawZoom > upperRelease) {
          adjustedZoom = detentZoom + (rawZoom - upperRelease);
        }
      }
    }

    return Math.max(minZoom, Math.min(maxZoom, adjustedZoom));
  }

  _hasActiveCanvasPrimaryInteraction() {
    return Boolean(
      this.isDrawingInk ||
      this.isStylusDrawing ||
      (this.isQuickDonutPaletteOpen && this._quickDonutIsSwipeSelecting) ||
      this._isDraggingArcEditHandle ||
      this.isLassoSelecting ||
      this.isDraggingLassoSelection ||
      this.isResizingLassoSelection ||
      this.isRotatingLassoSelection ||
      this.isDrawingSticker ||
      this._isAimingDropLine ||
      this.isGraphSnapDragging ||
      this.isPdfToGraphCropDragging ||
      this.draggedHandleIdx !== null ||
      this.isDraggingCurve ||
      this.activePwDragIdx !== null ||
      this.isDraggingTextLabel ||
      this.isResizingVf ||
      this.isResizingStage ||
      this.isMovingStage
    );
  }

  _abortTouchCanvasInteractionForPinch() {
    if (this._activeDrawingPointerType === 'pen' || this._activeDrawingPointerType === 'mouse') {
      return false;
    }
    if (typeof this._stopQuickDonutHoldWatch === 'function') {
      this._stopQuickDonutHoldWatch();
    }
    this._pendingEraserDownPos = null;
    const nowT = Date.now();
    let firstPt = null;
    if (this.activePointers) {
      if (
        this._activeDrawingPointerId !== null &&
        this._activeDrawingPointerId !== undefined &&
        this.activePointers.has(this._activeDrawingPointerId)
      ) {
        firstPt = this.activePointers.get(this._activeDrawingPointerId);
      } else {
        for (const v of this.activePointers.values()) {
          if (!firstPt || (v.downTime || v.time || 0) < (firstPt.downTime || firstPt.time || 0)) {
            firstPt = v;
          }
        }
      }
    }
    const downStart = this._pointerDownStart;
    const downAge = firstPt
      ? Math.max(0, nowT - (firstPt.downTime || firstPt.time || nowT))
      : (downStart ? Math.max(0, nowT - (downStart.time || nowT)) : 0);
    let travelPx = (firstPt && typeof firstPt.maxTravel === 'number') ? firstPt.maxTravel : 0;
    if (this._liveBezierScreenPts && this._liveBezierScreenPts.length >= 2) {
      const p0 = this._liveBezierScreenPts[0];
      for (let i = 1; i < this._liveBezierScreenPts.length; i++) {
        const d = Math.hypot(this._liveBezierScreenPts[i].x - p0.x, this._liveBezierScreenPts[i].y - p0.y);
        if (d > travelPx) travelPx = d;
      }
    }
    if (this._shiftLineStartScreen && (this._quickShapeRawMoveScreen || this._quickShapeLastScreen)) {
      const qCur = this._quickShapeRawMoveScreen || this._quickShapeLastScreen;
      const dq = Math.hypot(qCur.x - this._shiftLineStartScreen.x, qCur.y - this._shiftLineStartScreen.y);
      if (dq > travelPx) travelPx = dq;
    }
    if (downStart && this._lastRawInkScreenPos && this.canvasRect) {
      const startSx = downStart.x - this.canvasRect.left;
      const startSy = downStart.y - this.canvasRect.top;
      const dr = Math.hypot(this._lastRawInkScreenPos.x - startSx, this._lastRawInkScreenPos.y - startSy);
      if (dr > travelPx) travelPx = dr;
    }
    const isShortLandingTouch = (downAge <= 210 && travelPx < 22);

    if (this.isDrawingInk || this._isTemporaryStylusEraser) {
      if (this.activeInkTool === 'eraser' || this._isTemporaryStylusEraser) {
        this._clearInkHoldTimer();
        this._restoreLiveTipPatch();
        this.isDrawingInk = false;
        this.isStylusDrawing = false;
        this._isTemporaryStylusEraser = false;
        this._hasSceneFreeze = false;
        this._lastEraserScreenPos = null;
        this._erasedInCurrentStroke = false;
        this._currentEraseUndoEntry = null;
        if (this.virtualStylusEl) this.virtualStylusEl.classList.remove('drawing');
        this.requestRender();
      } else if (this.activeInkTool === 'laser' && this.currentMainLaserStroke) {
        if (isShortLandingTouch) {
          if (Array.isArray(this.mainLaserStrokes)) {
            const lIdx = this.mainLaserStrokes.indexOf(this.currentMainLaserStroke);
            if (lIdx !== -1) this.mainLaserStrokes.splice(lIdx, 1);
          }
          if (this.currentMainLaserStroke._recLaserStroke && Array.isArray(this.audioLaserStrokes)) {
            const rIdx = this.audioLaserStrokes.indexOf(this.currentMainLaserStroke._recLaserStroke);
            if (rIdx !== -1) this.audioLaserStrokes.splice(rIdx, 1);
          }
          this.currentMainLaserStroke = null;
          this.isDrawingInk = false;
          this.isStylusDrawing = false;
          this._hasSceneFreeze = false;
          if (this.virtualStylusEl) this.virtualStylusEl.classList.remove('drawing');
          this.requestRender();
        } else if (typeof this._triggerCanvasPointerCancelUp === 'function') {
          this._triggerCanvasPointerCancelUp('touch');
        }
      } else if (this.currentInkStroke) {
        if (isShortLandingTouch) {
          if (Array.isArray(this.inkStrokes)) {
            const badIdx = this.inkStrokes.indexOf(this.currentInkStroke);
            if (badIdx !== -1) this.inkStrokes.splice(badIdx, 1);
          }
          this._clearInkHoldTimer();
          this._restoreLiveTipPatch();
          this.currentInkStroke = null;
          this.isDrawingInk = false;
          this.isStylusDrawing = false;
          this._hasSceneFreeze = false;
          this._needPostStrokeSceneRefresh = false;
          this._pcMainStrokeFairer = null;
          this._liveBezierScreenPts = null;
          this._lastInkScreenPos = null;
          this._prevRawInkScreenPos = null;
          this._lastRawInkScreenPos = null;
          this._lastMoveEventScreenPos = null;
          this._lastInkSampleTs = null;
          this._lastInkAcceptedTs = null;
          this._inkHoldDetected = false;
          this._inkHoldLastScreenPos = null;
          this._inkHoldTrackState = null;
          this._lastSignificantMoveTime = 0;
          this._shiftLineStartScreen = null;
          this._quickShapeLastScreen = null;
          this._quickShapeRawMoveScreen = null;
          this._rawQuickShapeDownScreen = null;
          this._activeShapeStartSnap = null;
          this._activeShapeEndSnap = null;
          this._hoverShapeSnapAnchor = null;
          if (typeof this._clearQuickShapeSnapPulse === 'function') {
            this._clearQuickShapeSnapPulse();
          }
          if (typeof this.renderQuickShapeOverlay === 'function') {
            this.renderQuickShapeOverlay();
          }
          if (this.virtualStylusEl) this.virtualStylusEl.classList.remove('drawing');
          this.requestRender();
        } else if (typeof this._triggerCanvasPointerCancelUp === 'function') {
          this._triggerCanvasPointerCancelUp('touch');
        }
      } else {
        this._clearInkHoldTimer();
        this.isDrawingInk = false;
        this.isStylusDrawing = false;
        this._hasSceneFreeze = false;
        if (this.virtualStylusEl) this.virtualStylusEl.classList.remove('drawing');
      }
    }

    if (this._hasActiveCanvasPrimaryInteraction() || this._tappingBoardSticker) {
      if (typeof this._triggerCanvasPointerCancelUp === 'function') {
        this._triggerCanvasPointerCancelUp('touch');
      }
    }

    this.isPanning = false;
    this.isBoardPanning = false;
    this.boardPanStart = null;
    if (typeof document !== 'undefined' && document.body) {
      document.body.classList.remove('space-pan-dragging');
    }
    this.isPointerDownOnCanvas = false;
    this._activeDrawingPointerId = null;
    this._activeDrawingPointerType = null;
    this._activePenHadContactSignal = false;
    this._activePanPointerId = null;
    return true;
  }

  _startCanvasTwoFingerPinch(p1, p2) {
    // 🛡️ 전용 스타일러스(pen) / 마우스(mouse) 필기·조작 중이거나 미해제 활성 필기/올가미 중일 때는 핀치를 시작하지 않음!
    if (
      this.isDrawingInk ||
      this.isStylusDrawing ||
      this.isLassoSelecting ||
      this.isDraggingLassoSelection ||
      this.isResizingLassoSelection ||
      this.isRotatingLassoSelection ||
      ((this._activeDrawingPointerType === 'pen' || this._activeDrawingPointerType === 'mouse') && this._hasActiveCanvasPrimaryInteraction())
    ) {
      return;
    }
    if (typeof this._stopQuickDonutHoldWatch === 'function') {
      this._stopQuickDonutHoldWatch();
    }
    this._pendingEraserDownPos = null;
    this.draggedHandleIdx = null;
    this.isDraggingCurve = false;
    this._curveDragEligible = false;
    this.activePwDragIdx = null;
    this.isDraggingTextLabel = false;
    this.draggedTextLabelId = null;
    this.isResizingStage = false;
    this.isMovingStage = false;
    this.isResizingVf = false;
    this._isAimingDropLine = false;
    this.isPdfToGraphCropDragging = false;
    this.isGraphSnapDragging = false;
    this._preDragState = null;
    this.downInfo = null;
    this.isPanning = false;
    this.isBoardPanning = false;
    this._isDraggingArcEditHandle = false;
    this._hasSceneFreeze = false;
    this._activeShapeStartSnap = null;
    this._activeShapeEndSnap = null;
    this._hoverShapeSnapAnchor = null;
    this._quickShapeHoverSuppressGate = null;
    if (typeof this._clearQuickShapeSnapPulse === 'function') {
      this._clearQuickShapeSnapPulse();
    }
    if (this.canvas && this.canvas.classList) {
      this.canvas.classList.remove('is-arc-handle-dragging');
    }

    const cRect = this.canvasRect || (this.canvas ? this.canvas.getBoundingClientRect() : { left: 0, top: 0 });
    const x1 = p1.x - cRect.left;
    const y1 = p1.y - cRect.top;
    const x2 = p2.x - cRect.left;
    const y2 = p2.y - cRect.top;
    const midX = (x1 + x2) / 2;
    const midY = (y1 + y2) / 2;
    const dist = Math.max(24, Math.hypot(x2 - x1, y2 - y1));
    this._pinchState = {
      id1: p1.id,
      id2: p2.id,
      gestureUnlocked: false,
      panUnlocked: false,
      zoomUnlocked: false,
      initX1: x1,
      initY1: y1,
      initX2: x2,
      initY2: y2,
      initMidX: midX,
      initMidY: midY,
      initDist: dist,
      startDist: dist,
      prevDist: dist,
      startZoom: this.zoomLevel || 1.0,
      startBoardZoom: this.boardZoom || 1.0,
      startBoardZoomOffsetX: this.boardZoomOffsetX || 0,
      startBoardZoomOffsetY: this.boardZoomOffsetY || 0,
      startMidX: midX,
      startMidY: midY,
      prevMidX: midX,
      prevMidY: midY,
      startPanX: this.panX || 0,
      startPanY: this.panY || 0,
      startBoardPanX: this.boardPanX || 0,
      startBoardPanY: this.boardPanY || 0,
      latestP1: { id: p1.id, x: p1.x, y: p1.y },
      latestP2: { id: p2.id, x: p2.x, y: p2.y },
      _hasPendingMove: false
    };
  }

  _moveCanvasTwoFingerPinch(p1, p2) {
    // 🛡️ _pinchState가 없거나 필기 중일 때는 절대 move 이벤트에서 핀치를 자동 생성하지 않음!
    if (!this._pinchState || this.isDrawingInk || this.isStylusDrawing || this.isLassoSelecting) {
      return;
    }
    // 포인터 배열 순서가 바뀌었더라도 ID 쌍이 같으면 정렬하고, 포인터 ID 자체가 바뀐 경우에만 기준점을 부드럽게 재설정!
    let ptA = p1;
    let ptB = p2;
    if (
      p1.id !== undefined && p2.id !== undefined &&
      this._pinchState.id1 !== undefined && this._pinchState.id2 !== undefined
    ) {
      if (p1.id === this._pinchState.id2 && p2.id === this._pinchState.id1) {
        ptA = p2;
        ptB = p1;
      } else if (p1.id !== this._pinchState.id1 || p2.id !== this._pinchState.id2) {
        this._startCanvasTwoFingerPinch(p1, p2);
        return;
      }
    }

    this._pinchState.latestP1 = { id: ptA.id, x: ptA.x, y: ptA.y };
    this._pinchState.latestP2 = { id: ptB.id, x: ptB.x, y: ptB.y };
    if (!this._pinchState.gestureUnlocked) {
      const cRect = this.canvasRect || (this.canvas ? this.canvas.getBoundingClientRect() : { left: 0, top: 0 });
      const midX = ((ptA.x - cRect.left) + (ptB.x - cRect.left)) * 0.5;
      const midY = ((ptA.y - cRect.top) + (ptB.y - cRect.top)) * 0.5;
      const dist = Math.max(24, Math.hypot(ptB.x - ptA.x, ptB.y - ptA.y));
      const allowPinchZoom = (this.enableTwoFingerPinchZoom !== false);
      if (Math.hypot(midX - this._pinchState.initMidX, midY - this._pinchState.initMidY) < 5 && (!allowPinchZoom || Math.abs(dist - this._pinchState.initDist) < 5)) {
        return;
      }
    }
    this._pinchState._hasPendingMove = true;
    this.requestRender();
  }

  _applyPendingTwoFingerPinchStep() {
    const st = this._pinchState;
    if (!st || !st._hasPendingMove || !st.latestP1 || !st.latestP2) return false;
    st._hasPendingMove = false;
    if (this.isDrawingInk || this.isStylusDrawing || this.isLassoSelecting) return false;
    if (this._pendingIncrementalBakeStrokes && this._pendingIncrementalBakeStrokes.length > 0 && typeof this._flushPendingIncrementalBakes === 'function') {
      this._flushPendingIncrementalBakes();
    }

    const cRect = this.canvasRect || (this.canvas ? this.canvas.getBoundingClientRect() : { left: 0, top: 0 });
    const x1 = st.latestP1.x - cRect.left;
    const y1 = st.latestP1.y - cRect.top;
    const x2 = st.latestP2.x - cRect.left;
    const y2 = st.latestP2.y - cRect.top;
    const rawMidX = (x1 + x2) * 0.5;
    const rawMidY = (y1 + y2) * 0.5;
    const rawDist = Math.max(24, Math.hypot(x2 - x1, y2 - y1));
    const allowPinchZoom = (this.enableTwoFingerPinchZoom !== false);

    // 🌟 [iPadOS 순정 1:1 손끝 고정 물리 수식 (Zero-Lag · Zero-Slip)]:
    // - 가짜 +65px 쿠션 · 0.95 댐핑 · 100% 영구 정지벽 · 28px 평행잠금 · 0.68 고무줄 EMA 필터를 전면 제거!
    // - 초기 5px 정지 손날 노이즈만 통과하면 기준점을 현재 위치에 0.00px 무점프 고정하고,
    //   이후에는 alpha = 1.0(정지 중 <0.55px 센서 노이즈만 데드밴드) 및 effDist / startDist 순정 1:1 비례로
    //   두 손가락 끝점 밑의 글씨가 1px도 미끄러지지 않고 손끝에 본드처럼 밀착 추종합니다!
    if (!st.gestureUnlocked) {
      const panTravelFromInit = Math.hypot(rawMidX - st.initMidX, rawMidY - st.initMidY);
      const distDeltaFromInit = Math.abs(rawDist - st.initDist);
      if (panTravelFromInit < 5 && (!allowPinchZoom || distDeltaFromInit < 5)) {
        return false;
      }
      st.gestureUnlocked = true;
      st.panUnlocked = true;
      st.zoomUnlocked = allowPinchZoom;
      st.startDist = rawDist;
      st.prevDist = rawDist;
      st.startMidX = rawMidX;
      st.startMidY = rawMidY;
      st.prevMidX = rawMidX;
      st.prevMidY = rawMidY;
      st.startZoom = this.zoomLevel || 1.0;
      st.startBoardZoom = this.boardZoom || 1.0;
      st.startBoardZoomOffsetX = this.boardZoomOffsetX || 0;
      st.startBoardZoomOffsetY = this.boardZoomOffsetY || 0;
      st.startPanX = this.panX || 0;
      st.startPanY = this.panY || 0;
      st.startBoardPanX = this.boardPanX || 0;
      st.startBoardPanY = this.boardPanY || 0;
    }

    this._pinchHadActiveMoveInGesture = true;

    const prevMidX = (typeof st.prevMidX === 'number') ? st.prevMidX : rawMidX;
    const prevMidY = (typeof st.prevMidY === 'number') ? st.prevMidY : rawMidY;
    const midStep = Math.hypot(rawMidX - prevMidX, rawMidY - prevMidY);
    const midX = (midStep < 0.55) ? prevMidX : rawMidX;
    const midY = (midStep < 0.55) ? prevMidY : rawMidY;
    st.prevMidX = midX;
    st.prevMidY = midY;

    const prevDist = (typeof st.prevDist === 'number') ? st.prevDist : rawDist;
    const curDist = (Math.abs(rawDist - prevDist) < 0.55) ? prevDist : rawDist;
    st.prevDist = curDist;

    const dx = midX - st.startMidX;
    const dy = midY - st.startMidY;

    // 🔒 환경설정 [두 손가락 확대·축소] OFF 시: 배율은 일절 변경하지 않고 순정 1:1 두 손가락 화면 이동만 수행
    if (!allowPinchZoom) {
      if (this.isGraphCovered && !this.pdfPageBoardData) {
        this.boardPanX = st.startBoardPanX + dx;
        this.boardPanY = st.startBoardPanY + dy;
      } else {
        this.panX = st.startPanX + dx;
        this.panY = st.startPanY + dy;
      }
      this._inkBakeDirty = true;
      return true;
    }

    const distDelta = curDist - st.startDist;
    const deadzonePx = 2.5;
    const effDelta = Math.abs(distDelta) <= deadzonePx
      ? 0
      : (distDelta - Math.sign(distDelta) * deadzonePx);
    const effDist = Math.max(24, st.startDist + effDelta);
    const MAX_Z = 3.5;

    if (this.isGraphCovered && !this.pdfPageBoardData) {
      // 2층 영역캡처 판서 칠판: 100% ~ 350% (100% 기준 화면 바닥 안착)
      const MIN_BOARD_Z = 1.0;
      const oldBZ = Math.max(0.1, st.startBoardZoom || 1.0);
      const rawBZ = oldBZ * (effDist / st.startDist);
      const nextBZ = Math.max(MIN_BOARD_Z, Math.min(MAX_Z, rawBZ));

      this.boardPanX = st.startBoardPanX + dx;
      this.boardPanY = st.startBoardPanY + dy;

      const startBx = (st.startMidX - st.startBoardPanX - (st.startBoardZoomOffsetX || 0)) / oldBZ;
      const startBy = (st.startMidY - st.startBoardPanY - (st.startBoardZoomOffsetY || 0)) / oldBZ;
      this.boardZoom = nextBZ;
      this.boardZoomOffsetX = midX - this.boardPanX - startBx * nextBZ;
      this.boardZoomOffsetY = midY - this.boardPanY - startBy * nextBZ;

      // 최소(100%)/최대(350%) 배율 한계 도달 후 반대 방향으로 손가락을 되돌릴 때 유격 0px 즉시 반응
      if (rawBZ !== nextBZ) {
        st.startDist = curDist;
        st.startMidX = midX;
        st.startMidY = midY;
        st.startBoardZoom = nextBZ;
        st.startBoardPanX = this.boardPanX;
        st.startBoardPanY = this.boardPanY;
        st.startBoardZoomOffsetX = this.boardZoomOffsetX;
        st.startBoardZoomOffsetY = this.boardZoomOffsetY;
      }

      this._inkBakeDirty = true;
    } else {
      // 통PDF 페이지 보드(100% ~ 350%) vs 1층 실시간 함수 그래프(50% ~ 350%) 분리 적용
      const isViewerGraphTouch = Boolean(
        typeof document !== 'undefined' &&
        document.body &&
        document.body.classList.contains('viewer-graph-touch-mode')
      );
      const minLayerZ = (this.isGraphCovered && this.pdfPageBoardData && !isViewerGraphTouch) ? 1.0 : 0.5;
      const oldZoom = Math.max(0.1, st.startZoom || 1.0);
      const rawZoom = oldZoom * (effDist / st.startDist);
      const nextZoom = Math.max(minLayerZ, Math.min(MAX_Z, rawZoom));

      this.zoomLevel = nextZoom;
      this.targetZoom = nextZoom;
      this._isZoomAnimating = false;
      const pct = Math.round(nextZoom * 100);
      if (st._lastDomZoomPct !== pct) {
        st._lastDomZoomPct = pct;
        const slZoom = document.getElementById('sliderZoom');
        const lblZoom = document.getElementById('lblZoom');
        const lblInkZoom = document.getElementById('lblInkZoom');
        const lblLeftZoom = document.getElementById('lblLeftZoom');
        if (slZoom) slZoom.value = nextZoom;
        if (lblZoom) lblZoom.textContent = `${pct}%`;
        if (lblInkZoom) lblInkZoom.textContent = `${pct}%`;
        if (lblLeftZoom) lblLeftZoom.textContent = `${pct}%`;
      }

      const ratio = nextZoom / oldZoom;
      const sw = this.screenWidth || window.innerWidth;
      const sh = this.screenHeight || window.innerHeight;
      const cx = sw / 2 + st.startPanX;
      const cy = sh / 2 + st.startPanY;
      const zoomDeltaX = (st.startMidX - cx) * (1 - ratio);
      const zoomDeltaY = (st.startMidY - cy) * (1 - ratio);
      this.panX = st.startPanX + dx + zoomDeltaX;
      this.panY = st.startPanY + dy + zoomDeltaY;

      if (rawZoom !== nextZoom) {
        st.startDist = curDist;
        st.startMidX = midX;
        st.startMidY = midY;
        st.startZoom = nextZoom;
        st.startPanX = this.panX;
        st.startPanY = this.panY;
      }

      this._inkBakeDirty = true;
    }
    return true;
  }

  zoomByStep(delta) {
    const nowStep = performance.now();
    const isRapidStepBurst = Boolean(this._lastZoomByStepAt && (nowStep - this._lastZoomByStepAt) <= 340);
    this._lastZoomByStepAt = nowStep;
    if (isRapidStepBurst) {
      this._isWheelZooming = true;
      if (this._wheelZoomIdleTimer) clearTimeout(this._wheelZoomIdleTimer);
      const finishStepZoomWhenIdle = () => {
        this._wheelZoomIdleTimer = null;
        if (
          (typeof this.isActivelyWritingOrInteracting === 'function' && this.isActivelyWritingOrInteracting()) ||
          this.isDrawingInk ||
          this._isDrawingCardInk ||
          this.isStylusDrawing
        ) {
          this._wheelZoomIdleTimer = setTimeout(finishStepZoomWhenIdle, 130);
          return;
        }
        this._isWheelZooming = false;
        this.requestRender();
      };
      this._wheelZoomIdleTimer = setTimeout(finishStepZoomWhenIdle, 130);
    }
    if (this.isGraphCovered && !this.pdfPageBoardData) {
      const currBZ = this.boardZoom || 1.0;
      let nextBZ = Math.round((currBZ + delta) * 100) / 100;
      if (delta > 0 && currBZ < 0.99 && nextBZ >= 0.96) nextBZ = 1.0;
      else if (delta < 0 && currBZ > 1.01 && nextBZ <= 1.04) nextBZ = 1.0;
      this.setBoardZoom(nextBZ);
      this.render();
      return;
    }
    const currZ = Math.max(0.05, Number(this.zoomLevel) || 1.0);
    let nextZ = Math.round((currZ + delta) * 100) / 100;
    if (delta > 0 && currZ < 0.99 && nextZ >= 0.96) nextZ = 1.0;
    else if (delta < 0 && currZ > 1.01 && nextZ <= 1.04) nextZ = 1.0;
    this.setZoomLevel(nextZ);
    if (this.isGraphCovered && this.pdfPageBoardData) {
      const actualNextZ = Math.max(0.05, Number(this.zoomLevel) || 1.0);
      if (Math.abs(actualNextZ - currZ) > 1e-6) {
        const ratio = actualNextZ / currZ;
        this.panX = (this.panX || 0) * ratio;
        this.panY = (this.panY || 0) * ratio;
        this.panOffset = { x: this.panX, y: this.panY };
      }
    }
    this.render();
  }

  // 🌟 [통합 줌 배율 제어 및 UI 실시간 동기화] 🌟
  setZoomLevel(val, options = null) {
    const defaultMinZ = (this.isGraphCovered && this.pdfPageBoardData) ? 1.0 : 0.5;
    const minZ = (options && options.allowSubMin) ? 0.15 : defaultMinZ;
    this.zoomLevel = Math.max(minZ, Math.min(3.5, Math.round(val * 100) / 100));
    this.targetZoom = this.zoomLevel;
    this._inkBakeDirty = true;
    const slZoom = document.getElementById('sliderZoom');
    if (slZoom) slZoom.value = this.zoomLevel;
    const lblZoom = document.getElementById('lblZoom');
    if (lblZoom) lblZoom.textContent = `${Math.round(this.zoomLevel * 100)}%`;
    const lblInkZoom = document.getElementById('lblInkZoom');
    if (lblInkZoom) lblInkZoom.textContent = `${Math.round(this.zoomLevel * 100)}%`;
    const lblLeftZoom = document.getElementById('lblLeftZoom');
    if (lblLeftZoom) lblLeftZoom.textContent = `${Math.round(this.zoomLevel * 100)}%`;
  }

  getCompactStageHandleAt(pos) {
    return null;
  }

  drawCompactStageControls(ctx) {
    // 2-Layer 아키텍처 전환으로 별도 미니창 테두리 및 우하단 배지([ ✥ | − | + | ◢ ]) 완전 제거
    return;
  }

  drawAxes(ctx, bounds = null, isExport = false) {
    const orig = this.mathToScreen(0, 0);
    const curTheme = this.canvasThemes[this.currentThemeKey] || this.canvasThemes.dark_charcoal;
    const isTransparentExport = Boolean(isExport && this.exportTransparent);
    const darkTransparentContrast = Boolean(isTransparentExport && !curTheme.isLight && !this.isMonochromeMode);
    const axisColor = this.isMonochromeMode
      ? '#000000'
      : (darkTransparentContrast ? '#1e293b' : curTheme.axis);
    const isPip = Boolean(this._isRenderingGraphSnapshot);
    const pipScale = isPip ? 0.78 : 1.0;
    // 🌟 [대표님 피드백 반영]: 데스모스 스타일의 샤프하고 세련된 축 두께 (창모드에서는 0.78배 축소)
    const rawAxisLw = (typeof this.axisLineWidth === 'number') ? this.axisLineWidth : 1.8;
    const axisLw = rawAxisLw * pipScale;

    // 컴팩트 바운딩 활성 시 축의 시작/끝 좌표를 컴팩트 영역으로 깔끔하게 재단!
    // 교재 제작 모드(bounds === null)일 때는 기존처럼 모니터 전체화면(0 ~ screenWidth/Height) 100% 유지!
    const xStart = bounds ? bounds.minX : 0;
    const xEnd = bounds ? bounds.maxX : this.screenWidth;
    const yBottom = bounds ? bounds.maxY : this.screenHeight;
    const yTop = bounds ? bounds.minY : 0;

    // [대표님 기획]: 수능·평가원 조판 표준 비율로 화살촉 크기를 슬림해진 축선에 맞추어 세련되게 계산
    const arrowSize = Math.max(isPip ? 9 : 12, Math.round((rawAxisLw * 3.4 + 5) * pipScale));
    const arrowHalfWidth = arrowSize * 0.44;

    ctx.save();
    ctx.lineCap = 'round';

    const showX = this.showXAxis !== false;
    const showY = this.showYAxis !== false;
    if (!showX && !showY) {
      ctx.restore();
      return;
    }

    // X축 (y=0)
    if (showX && orig.y >= yTop && orig.y <= yBottom && xEnd > xStart + 20) {
      ctx.beginPath();
      ctx.moveTo(xStart, orig.y);
      ctx.lineTo(xEnd, orig.y);
      ctx.strokeStyle = axisColor;
      ctx.lineWidth = axisLw;
      ctx.shadowBlur = 0;
      ctx.stroke();

      // X축 화살표 (재단된 우측 끝단 xEnd에 칼같이 부착!)
      if (this.showArrows) {
        ctx.fillStyle = axisColor;
        ctx.beginPath();
        ctx.moveTo(xEnd, orig.y);
        ctx.lineTo(xEnd - arrowSize, orig.y - arrowHalfWidth);
        ctx.lineTo(xEnd - arrowSize, orig.y + arrowHalfWidth);
        ctx.closePath();
        ctx.fill();
      }
    }

    // Y축 (x=0)
    if (showY && orig.x >= xStart && orig.x <= xEnd && yBottom > yTop + 20) {
      ctx.beginPath();
      ctx.moveTo(orig.x, yBottom);
      ctx.lineTo(orig.x, yTop);
      ctx.strokeStyle = axisColor;
      ctx.lineWidth = axisLw;
      ctx.shadowBlur = 0;
      ctx.stroke();

      // Y축 화살표 (재단된 상단 끝단 yTop에 칼같이 부착!)
      if (this.showArrows) {
        ctx.fillStyle = axisColor;
        ctx.beginPath();
        ctx.moveTo(orig.x, yTop);
        ctx.lineTo(orig.x - arrowHalfWidth, yTop + arrowSize);
        ctx.lineTo(orig.x + arrowHalfWidth, yTop + arrowSize);
        ctx.closePath();
        ctx.fill();
      }
    }

    // [수능·평가원 표준 축 이름표 (x/t, y, 원점 O) 렌더링 - 출판용 STIX/Times 이탤릭 & Halo 외곽선 엔진]
    if (this.showAxisLabels) {
      let fontFam = "'STIX Two Text', 'Times New Roman', 'Cambria Math', serif";
      if (this.dropLineFontFamily === 'pretendard') fontFam = "'Pretendard', -apple-system, sans-serif";
      else if (this.dropLineFontFamily === 'batang') fontFam = "'KoPubWorld Batang', 'Batang', serif";

      const zRatio = Math.max(0.45, Math.min(2.2, this.zoomLevel || 1.0)) * pipScale;
      const fSize = Math.max(8, Math.round((this.axisLabelFontSize || 17) * zRatio * 10) / 10);
      const originFSize = Math.max(7.5, Math.round(fSize * 0.95 * 10) / 10);
      const axisPad = Math.max(3, Math.round(6 * zRatio));
      const haloLw = Math.max(2, Math.min(4.5, 3.5 * zRatio));
      const haloColor = this.isMonochromeMode ? '#ffffff' : (curTheme.bg || (curTheme.isLight ? '#ffffff' : '#1e1e2e'));

      // 1. X축 이름표 (예: x, t, k)
      if (showX && this.axisLabelX && orig.y >= yTop && orig.y <= yBottom) {
        ctx.save();
        ctx.font = `italic 600 ${fSize}px ${fontFam}`;
        ctx.fillStyle = axisColor;
        ctx.strokeStyle = haloColor;
        ctx.lineWidth = haloLw;
        ctx.lineJoin = 'round';
        ctx.textAlign = 'right';
        ctx.textBaseline = 'top';
        const labelXPos = xEnd - arrowSize - axisPad;
        const labelYPos = Math.min(yBottom - fSize - 4, Math.max(yTop + 4, orig.y + axisPad));
        if (!isTransparentExport) ctx.strokeText(this.axisLabelX, labelXPos, labelYPos);
        ctx.fillText(this.axisLabelX, labelXPos, labelYPos);
        ctx.restore();
      }

      // 2. Y축 이름표 (예: y)
      if (showY && this.axisLabelY && orig.x >= xStart && orig.x <= xEnd) {
        ctx.save();
        ctx.font = `italic 600 ${fSize}px ${fontFam}`;
        ctx.fillStyle = axisColor;
        ctx.strokeStyle = haloColor;
        ctx.lineWidth = haloLw;
        ctx.lineJoin = 'round';
        ctx.textAlign = 'right';
        ctx.textBaseline = 'top';
        const labelXPos = Math.max(xStart + fSize, orig.x - axisPad);
        const labelYPos = yTop + arrowSize + Math.max(2, Math.round(4 * zRatio));
        if (!isTransparentExport) ctx.strokeText(this.axisLabelY, labelXPos, labelYPos);
        ctx.fillText(this.axisLabelY, labelXPos, labelYPos);
        ctx.restore();
      }

      // 3. 원점 O (두 축이 모두 표시되어 교차할 때만 표시)
      if (showX && showY && orig.x >= xStart + 15 && orig.x <= xEnd - 15 && orig.y >= yTop + 15 && orig.y <= yBottom - 15) {
        ctx.save();
        ctx.font = `italic 600 ${originFSize}px ${fontFam}`;
        ctx.fillStyle = axisColor;
        ctx.strokeStyle = haloColor;
        ctx.lineWidth = haloLw;
        ctx.lineJoin = 'round';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        if (!isTransparentExport) ctx.strokeText('O', orig.x + axisPad, orig.y + axisPad);
        ctx.fillText('O', orig.x + axisPad, orig.y + axisPad);
        ctx.restore();
      }
    }

    // [대표님 지침]: 이동/조작 시 축 위에 찍히던 불필요한 하늘색 스냅 마커(◉) 렌더링 완전 제거

    ctx.restore();
  }

  drawGuides(ctx, bounds = null, isExport = false) {
    const curTheme = this.canvasThemes[this.currentThemeKey] || this.canvasThemes.dark_charcoal;
    const darkTransparentContrast = Boolean(isExport && this.exportTransparent && !curTheme.isLight && !this.isMonochromeMode);
    ctx.save();
    ctx.strokeStyle = this.isMonochromeMode
      ? 'rgba(0, 0, 0, 0.08)'
      : (darkTransparentContrast ? 'rgba(30, 41, 59, 0.14)' : curTheme.grid);
    ctx.lineWidth = 1;
    ctx.setLineDash([3, 4]);

    const orig = this.mathToScreen(0, 0);
    const mLeft = this.screenToMath(0, 0).x;
    const mRight = this.screenToMath(this.screenWidth, 0).x;
    const mBottom = this.screenToMath(0, this.screenHeight).y;
    const mTop = this.screenToMath(0, 0).y;

    const spanX = (isExport && typeof this._exportBaseSpanX === 'number' && this._exportBaseSpanX > 0)
      ? this._exportBaseSpanX
      : (mRight - mLeft);
    let step = 1;
    if (spanX > 90) step = 5;
    else if (spanX > 45) step = 2;

    const startX = Math.floor(mLeft / step) * step;
    const endX = Math.ceil(mRight / step) * step;

    // 1. 수직 격자선 단일 패스 배칭 & 원점 위상 고정 (모아레 진동 원천 차단)
    ctx.lineDashOffset = -(orig.y % 7);
    ctx.beginPath();
    for (let xVal = startX; xVal <= endX; xVal += step) {
      if (Math.abs(xVal) < 1e-4 && this.showYAxis !== false) continue; // y축이 그려질 때만 생략
      const s = this.mathToScreen(xVal, 0);
      ctx.moveTo(s.x, 0);
      ctx.lineTo(s.x, this.screenHeight);
    }
    ctx.stroke();

    const startY = Math.floor(mBottom / step) * step;
    const endY = Math.ceil(mTop / step) * step;

    // 2. 수평 격자선 단일 패스 배칭 & 원점 위상 고정
    ctx.lineDashOffset = -(orig.x % 7);
    ctx.beginPath();
    for (let yVal = startY; yVal <= endY; yVal += step) {
      if (Math.abs(yVal) < 1e-4 && this.showXAxis !== false) continue; // x축이 그려질 때만 생략
      const s = this.mathToScreen(0, yVal);
      ctx.moveTo(0, s.y);
      ctx.lineTo(this.screenWidth, s.y);
    }
    ctx.stroke();

    ctx.restore();
  }

  drawGridNumbers(ctx, bounds = null, isExport = false) {
    const orig = this.mathToScreen(0, 0);
    const curTheme = this.canvasThemes[this.currentThemeKey] || this.canvasThemes.dark_charcoal;
    const isTransparentExport = Boolean(isExport && this.exportTransparent);
    const isLight = curTheme.isLight || this.isMonochromeMode || isTransparentExport;
    const textColor = this.isMonochromeMode
      ? '#000000'
      : (isLight ? 'rgba(45, 52, 54, 0.78)' : 'rgba(255, 255, 255, 0.78)');
    const tickColor = this.isMonochromeMode
      ? '#000000'
      : (isLight ? 'rgba(45, 52, 54, 0.52)' : 'rgba(255, 255, 255, 0.52)');
    const haloColor = this.isMonochromeMode
      ? '#ffffff'
      : (curTheme.bg || (curTheme.isLight ? '#ffffff' : '#1e272e'));

    const xStart = bounds ? bounds.minX : 0;
    const xEnd = bounds ? bounds.maxX : this.screenWidth;
    const yTop = bounds ? bounds.minY : 0;
    const yBottom = bounds ? bounds.maxY : this.screenHeight;

    const mLeft = this.screenToMath(xStart, 0).x;
    const mRight = this.screenToMath(xEnd, 0).x;
    const mBottom = this.screenToMath(0, yBottom).y;
    const mTop = this.screenToMath(0, yTop).y;

    const fullSpanX = (isExport && typeof this._exportBaseSpanX === 'number' && this._exportBaseSpanX > 0)
      ? this._exportBaseSpanX
      : (this.screenToMath(this.screenWidth, 0).x - this.screenToMath(0, 0).x);
    let step = 1;
    if (fullSpanX > 90) step = 5;
    else if (fullSpanX > 45) step = 2;

    // 🌟 확대·축소(zoomLevel)에 비례하여 눈금 숫자 크기와 여백이 함께 커졌다 작아짐! (창모드에서는 0.82배 축소)
    const z = (this.zoomLevel || 1.0) * (this._isRenderingGraphSnapshot ? 0.82 : 1.0);
    const fontPx = Math.max(6.5, Math.min(26, 11 * z));
    const tickHalf = Math.max(2, Math.min(6, 3 * z));
    const offsetPx = Math.max(3, Math.min(11, 5 * z));
    const haloLw = Math.max(2, Math.min(4.5, 2.8 * z));

    const axisLw = (typeof this.axisLineWidth === 'number') ? this.axisLineWidth : 1.8;
    const arrowMargin = Math.max(16, Math.round(axisLw * 3.4 + 10));

    let fontFam = "'Pretendard', -apple-system, BlinkMacSystemFont, sans-serif";
    if (this.dropLineFontFamily === 'batang') fontFam = "'KoPubWorld Batang', 'Batang', serif";

    ctx.save();
    ctx.font = `500 ${fontPx.toFixed(1)}px ${fontFam}`;
    ctx.fillStyle = textColor;
    ctx.strokeStyle = haloColor;
    ctx.lineWidth = haloLw;
    ctx.lineJoin = 'round';

    const renderedX = [];
    const renderedY = [];

    const startX = Math.floor(mLeft / step) * step;
    const endX = Math.ceil(mRight / step) * step;

    // 1. X축 눈금 및 숫자 표시 (y = 0 축 아래쪽 — x축이 표시되어 있을 때만)
    if (this.showXAxis !== false && orig.y >= yTop && orig.y <= yBottom) {
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      for (let xVal = startX; xVal <= endX; xVal += step) {
        if (Math.abs(xVal) < 1e-4) continue;
        const s = this.mathToScreen(xVal, 0);
        if (s.x < xStart + 10 || s.x > xEnd - arrowMargin) continue;

        ctx.save();
        ctx.strokeStyle = tickColor;
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.moveTo(s.x, orig.y - tickHalf);
        ctx.lineTo(s.x, orig.y + tickHalf);
        ctx.stroke();
        ctx.restore();

        const labelStr = String(Math.round(xVal * 1000) / 1000);
        const labelY = orig.y + offsetPx;
        if (labelY + fontPx <= yBottom - 2) {
          if (!isTransparentExport) ctx.strokeText(labelStr, s.x, labelY);
          ctx.fillText(labelStr, s.x, labelY);
          renderedX.push(Number(labelStr));
        }
      }
    }

    const startY = Math.floor(mBottom / step) * step;
    const endY = Math.ceil(mTop / step) * step;

    // 2. Y축 눈금 및 숫자 표시 (x = 0 축 왼쪽 — y축이 표시되어 있을 때만)
    if (this.showYAxis !== false && orig.x >= xStart && orig.x <= xEnd) {
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      for (let yVal = startY; yVal <= endY; yVal += step) {
        if (Math.abs(yVal) < 1e-4) continue;
        const s = this.mathToScreen(0, yVal);
        if (s.y < yTop + arrowMargin || s.y > yBottom - 10) continue;

        ctx.save();
        ctx.strokeStyle = tickColor;
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.moveTo(orig.x - tickHalf, s.y);
        ctx.lineTo(orig.x + tickHalf, s.y);
        ctx.stroke();
        ctx.restore();

        const labelStr = String(Math.round(yVal * 1000) / 1000);
        const labelX = orig.x - offsetPx;
        if (labelX - fontPx >= xStart + 2) {
          if (!isTransparentExport) ctx.strokeText(labelStr, labelX, s.y);
          ctx.fillText(labelStr, labelX, s.y);
          renderedY.push(Number(labelStr));
        }
      }
    }

    this._lastRenderedGridNumbers = {
      fontPx: Number(fontPx.toFixed(2)),
      zoomLevel: z,
      step,
      xLabels: renderedX,
      yLabels: renderedY
    };

    ctx.restore();
  }

  // --- [🔄 y = x 대칭 역함수 엔진 & 대칭 가이드라인] ---
  drawInverseGuide(ctx) {
    const curTheme = this.canvasThemes[this.currentThemeKey] || this.canvasThemes.dark_charcoal;
    const guideColor = this.isMonochromeMode ? 'rgba(0, 0, 0, 0.45)' : (curTheme.isLight ? 'rgba(108, 92, 231, 0.65)' : 'rgba(255, 234, 167, 0.65)');

    // 화면 네 모서리의 수학 좌표 범위 구하기
    const pBL = this.screenToMath(0, this.screenHeight);
    const pTR = this.screenToMath(this.screenWidth, 0);

    // y = x 직선의 시작점과 끝점 계산 (화면 밖 넉넉하게 확장)
    const minCoord = Math.min(pBL.x, pBL.y) - 5;
    const maxCoord = Math.max(pTR.x, pTR.y) + 5;

    const sStart = this.mathToScreen(minCoord, minCoord);
    const sEnd = this.mathToScreen(maxCoord, maxCoord);

    ctx.save();
    ctx.strokeStyle = guideColor;
    ctx.lineWidth = 1.4;
    ctx.setLineDash([6, 5]);

    ctx.beginPath();
    ctx.moveTo(sStart.x, sStart.y);
    ctx.lineTo(sEnd.x, sEnd.y);
    ctx.stroke();

    ctx.restore();
  }

  // ========================================================
  // [📍 교재 보조 수선(Drop Lines) & 축 좌표 라벨 시스템 엔진]
  // ========================================================

  toggleDropLineMode(forceState) {
    const wasDropLineMode = Boolean(this.isDropLineMode);
    const nextDropLineMode = forceState !== undefined ? Boolean(forceState) : !wasDropLineMode;
    if (this.isGraphCovered && !this._isRenderingGraphSnapshot && nextDropLineMode) {
      return;
    }
    if (this.showXAxis === false && this.showYAxis === false && nextDropLineMode) {
      this.showToast('💡 보조 수선을 사용하려면 설정에서 x축 또는 y축을 켜주세요.');
      return;
    }
    this.isDropLineMode = nextDropLineMode;
    const btn = document.getElementById('btnQuickDropLine');
    if (btn) btn.classList.toggle('active', this.isDropLineMode);
    const container = this.canvas.parentElement;
    if (container) container.classList.toggle('drop-line-active', this.isDropLineMode);

    if (!this.isDropLineMode) {
      this.dropLineHoverCandidate = null;
      this._isAimingDropLine = false;
      const restoreTool = wasDropLineMode ? this._preDropLineInkTool : null;
      this._preDropLineInkTool = null;
      if (restoreTool && restoreTool !== 'select' && this.isInkMode && this.activeInkTool === 'select' && !this.isGraphSnapMode) {
        const keepTextMode = Boolean(this.isTextToolMode);
        this.setActiveInkTool(restoreTool);
        if (keepTextMode && !this.isTextToolMode) {
          this.isTextToolMode = true;
          const btnTxt = document.getElementById('btnQuickText');
          if (btnTxt) btnTxt.classList.add('active');
          if (container) container.classList.add('text-tool-active');
        }
      }
    } else if (!wasDropLineMode) {
      if (this.isGraphSnapMode && typeof this.toggleGraphSnapMode === 'function') {
        this.toggleGraphSnapMode(false);
      }
      if (this.isTextToolMode) {
        this.isTextToolMode = false;
        const btnTxt = document.getElementById('btnQuickText');
        if (btnTxt) btnTxt.classList.remove('active');
        const cEl = this.canvas && this.canvas.parentElement;
        if (cEl) cEl.classList.remove('text-tool-active');
      }
      this.isCurveSelected = false;
      this.selectedHandleIdx = null;
      this.draggedHandleIdx = null;
      this.isDraggingCurve = false;
      this.curveDragStart = null;
      if (this.isInkMode && this.activeInkTool && this.activeInkTool !== 'select') {
        this._preDropLineInkTool = this.activeInkTool;
        this._isSwitchingForDropLine = true;
        try {
          this.setActiveInkTool('select');
        } finally {
          this._isSwitchingForDropLine = false;
        }
      } else {
        this._preDropLineInkTool = null;
      }
      this.collectDropLineCandidates();
    } else {
      this.collectDropLineCandidates();
    }
    this.updateInkCursor();
    this.render();
    this.showToast(this.isDropLineMode ? '📍 보조 수선 도구 켜짐 (극점·교점 클릭 시 수선 생성)' : '📍 보조 수선 도구 꺼짐');
  }

  sanitizeMathLabel(text) {
    if (!text) return '';
    let s = text.trim();

    // 1. LaTeX 매크로 치환 (\alpha, \beta, etc.)
    const latexGreek = [
      { pattern: /(?:\\{1,2})alpha\b/gi, sym: 'α' },
      { pattern: /(?:\\{1,2})beta\b/gi, sym: 'β' },
      { pattern: /(?:\\{1,2})gamma\b/gi, sym: 'γ' },
      { pattern: /(?:\\{1,2})delta\b/gi, sym: 'δ' },
      { pattern: /(?:\\{1,2})theta\b/gi, sym: 'θ' },
      { pattern: /(?:\\{1,2})pi\b/gi, sym: 'π' },
      { pattern: /(?:\\{1,2})phi\b/gi, sym: 'φ' },
      { pattern: /(?:\\{1,2})lambda\b/gi, sym: 'λ' },
      { pattern: /(?:\\{1,2})mu\b/gi, sym: 'μ' },
      { pattern: /(?:\\{1,2})sigma\b/gi, sym: 'σ' },
      { pattern: /(?:\\{1,2})omega\b/gi, sym: 'ω' },
      { pattern: /(?:\\{1,2})infty\b/gi, sym: '∞' },
      { pattern: /(?:\\{1,2})times\b/gi, sym: '×' }
    ];
    for (const item of latexGreek) {
      s = s.replace(item.pattern, item.sym);
    }

    // 2. 단독 영문자 매칭 (단어 경계)
    const wordGreek = [
      { pattern: /\balpha\b/gi, sym: 'α' },
      { pattern: /\bbeta\b/gi, sym: 'β' },
      { pattern: /\btheta\b/gi, sym: 'θ' },
      { pattern: /\bpi\b/gi, sym: 'π' },
      { pattern: /\bgamma\b/gi, sym: 'γ' },
      { pattern: /\bdelta\b/gi, sym: 'δ' },
      { pattern: /\blambda\b/gi, sym: 'λ' },
      { pattern: /\bphi\b/gi, sym: 'φ' },
      { pattern: /\bomega\b/gi, sym: 'ω' }
    ];
    for (const item of wordGreek) {
      s = s.replace(item.pattern, item.sym);
    }

    // 3. 기호 및 연산자 치환
    s = s.replace(/<=/g, '≤').replace(/>=/g, '≥').replace(/!=/g, '≠');
    s = s.replace(/-/g, '−'); // 유니코드 정규 수학 마이너스 (U+2212)

    // 4. 아래첨자 치환 (_0 -> ₀ 등)
    s = s.replace(/_0/g, '₀').replace(/_1/g, '₁').replace(/_2/g, '₂').replace(/_3/g, '₃')
      .replace(/_k/g, 'ₖ').replace(/_n/g, 'ₙ').replace(/_t/g, 'ₜ').replace(/_x/g, 'ₓ');

    return s;
  }

  // [📍 화면 렌더링과 100% 동일한 구간분할/주기함수 반영 곡선 Y값 평가 헬퍼]
  _wrapGraphForScreenIntersections(g) {
    if (!g) return g;
    if (this.usePiecewise && this.isPiecewisePeriodic && this.piecewiseBoundaries && this.piecewiseBoundaries.length >= 2 && !g.isIndependent) {
      const b0 = this.piecewiseBoundaries[0];
      const bLast = this.piecewiseBoundaries[this.piecewiseBoundaries.length - 1];
      const T = bLast - b0;
      if (T > 1e-4) {
        const stepY = this.periodicStepY || 0;
        const eng = this.engine;
        return Object.assign({}, g, {
          _periodicEval: (mx) => {
            const curCycleK = Math.floor((mx - b0) / T);
            let xBase = mx - curCycleK * T;
            if (xBase >= bLast - 1e-6) xBase = b0;
            if (xBase < b0) xBase = b0;
            return eng.evaluatePipeline(g, xBase) + curCycleK * stepY;
          }
        });
      }
    }
    return g;
  }

  evaluateGraphAtForScreen(g, gIdx, mx) {
    if (!g) return NaN;
    if (this.usePiecewise && this.graphs && this.graphs.length >= 1 && !g.isIndependent && gIdx !== null && gIdx !== undefined) {
      if (!this.isInsidePiece(gIdx, mx)) {
        return NaN;
      }
    }
    let evalX = mx;
    let yOffset = 0;
    if (this.usePiecewise && this.isPiecewisePeriodic && this.piecewiseBoundaries && this.piecewiseBoundaries.length >= 2 && !g.isIndependent) {
      const b0 = this.piecewiseBoundaries[0];
      const bLast = this.piecewiseBoundaries[this.piecewiseBoundaries.length - 1];
      const T = bLast - b0;
      if (T > 1e-4) {
        const curCycleK = Math.floor((mx - b0) / T);
        let xBase = mx - curCycleK * T;
        if (xBase >= bLast - 1e-6) xBase = b0;
        if (xBase < b0) xBase = b0;
        evalX = xBase;
        yOffset = curCycleK * (this.periodicStepY || 0);
      }
    }
    return this.engine.evaluatePipeline(g, evalX) + yOffset;
  }

  collectDropLineCandidates() {
    // 🚀 [0.00ms 초고속 캐싱]: 마우스 호버(pointermove) 때마다 5000스텝 수치해석(findIntersections)을 재실행하여
    // 포인터가 마우스를 뒤따라오며 렉이 걸리던 현상을 원천 차단!
    const mLeft = this.screenToMath(0, 0).x;
    const mRight = this.screenToMath(this.screenWidth || 1440, 0).x;
    const mBottom = this.screenToMath(0, this.screenHeight || 900).y;
    const mTop = this.screenToMath(0, 0).y;
    const scanMinX = Math.min(-22, Math.min(mLeft, mRight) - 4);
    const scanMaxX = Math.max(22, Math.max(mLeft, mRight) + 4);
    const scanMinY = Math.min(-22, Math.min(mBottom, mTop) - 4);
    const scanMaxY = Math.max(22, Math.max(mBottom, mTop) + 4);

    const sigParts = [
      this.usePiecewise ? 1 : 0,
      this.isPiecewisePeriodic ? 1 : 0,
      this.periodicStepY || 0,
      (this.piecewiseBoundaries || []).join(','),
      (this.piecewiseFuncMap || []).join(','),
      this.currentThemeKey || '',
      this.isMonochromeMode ? 1 : 0,
      this.showXAxis !== false ? 1 : 0,
      this.showYAxis !== false ? 1 : 0,
      Math.round(scanMinX),
      Math.round(scanMaxX),
      Math.round(scanMinY),
      Math.round(scanMaxY)
    ];
    if (this.graphs) {
      for (let i = 0; i < this.graphs.length; i++) {
        const g = this.graphs[i];
        if (!g) continue;
        const ox = (g.freezeOffset && typeof g.freezeOffset.x === 'number') ? g.freezeOffset.x : 0;
        const oy = (g.freezeOffset && typeof g.freezeOffset.y === 'number') ? g.freezeOffset.y : 0;
        const hSig = (g.handles || []).map(h => `${h.x.toFixed(4)}:${h.y.toFixed(4)}:${h.type}:${h.hidden ? 1 : 0}`).join(';');
        const tSig = (g.transforms || []).map(t => `${t.type || ''}:${t.offset ? t.offset.x : 0}:${t.offset ? t.offset.y : 0}:${t.invertH ? 1 : 0}:${t.invertV ? 1 : 0}:${(t.abs || t.absolute) ? 1 : 0}`).join(';');
        sigParts.push(`${g.id}|${g.type}|${g.color}|${g.isTransposedYX ? 1 : 0}|${g.isAbsolute ? 1 : 0}|${g.isFrozen ? 1 : 0}|${g.frozenInvertH ? 1 : 0}|${g.frozenInvertV ? 1 : 0}|${g.frozenAbsolute ? 1 : 0}|${g.isIndependent ? 1 : 0}|${g.customExpr || ''}|${ox.toFixed(4)},${oy.toFixed(4)}|${hSig}|${tSig}`);
      }
    }
    const cacheSig = sigParts.join('||');
    if (this._dropLineCandCacheKey === cacheSig && this._dropLineCandCacheList) {
      return this._dropLineCandCacheList;
    }

    const candidates = [];
    const seen = new Set();
    const addCand = (x, y, name, color = '#00d2d3', layerId = null, handleIndex = null, candKey = null, extra = null) => {
      if (isNaN(x) || isNaN(y) || !isFinite(x) || !isFinite(y)) return;
      const key = `${Math.round(x * 1000) / 1000},${Math.round(y * 1000) / 1000}`;
      if (seen.has(key)) {
        if (extra && extra.preferOverIntercept) {
          const existIdx = candidates.findIndex(c => `${Math.round(c.x * 1000) / 1000},${Math.round(c.y * 1000) / 1000}` === key);
          if (existIdx >= 0 && (candidates[existIdx].name === 'x절편' || candidates[existIdx].name === 'y절편')) {
            candidates[existIdx] = {
              x, y, name, color, layerId, handleIndex, candKey: candKey || key,
              type: 'candidate', isCandidate: true,
              isIntersection: Boolean(extra && extra.isIntersection),
              layerIds: (extra && extra.layerIds) ? extra.layerIds : (layerId ? [layerId] : [])
            };
          }
        }
        return;
      }
      seen.add(key);
      candidates.push({
        x, y, name, color, layerId, handleIndex, candKey: candKey || key,
        type: 'candidate', isCandidate: true,
        isIntersection: Boolean(extra && extra.isIntersection),
        layerIds: (extra && extra.layerIds) ? extra.layerIds : (layerId ? [layerId] : [])
      });
    };

    const offCurveCenterTypes = new Set(['exp_basic', 'log_basic', 'rational_basic', 'killer_log_frac', 'geom_circle', 'general_expr']);

    // 1. 모든 그래프의 실제 곡선 위 특이점 핸들러(극점, 변곡점, 꼭짓점, 시작점, 대칭중심, 평면도형 꼭짓점 등)
    this.graphs.forEach((g, gIdx) => {
      if (!g || !g.handles) return;
      if (g.type === 'geom_circle' || g.type === 'geom_triangle' || g.type === 'geom_quad') {
        if (g.type === 'geom_circle' && g.handles.length >= 1) {
          const cp = this.engine.getHandleWorldPos(g, g.handles[0]);
          addCand(cp.x, cp.y, '중심', g.color, g.id, 0, `${g.id}_h_0`);
          if (g.handles.length >= 2) {
            const rp = this.engine.getHandleWorldPos(g, g.handles[1]);
            const rad = Math.hypot(rp.x - cp.x, rp.y - cp.y);
            if (rad > 1e-4 && isFinite(rad)) {
              addCand(cp.x + rad, cp.y, '우측 끝', g.color, g.id, null, `${g.id}_circ_0`);
              addCand(cp.x - rad, cp.y, '좌측 끝', g.color, g.id, null, `${g.id}_circ_1`);
              addCand(cp.x, cp.y + rad, '최고점', g.color, g.id, null, `${g.id}_circ_2`);
              addCand(cp.x, cp.y - rad, '최저점', g.color, g.id, null, `${g.id}_circ_3`);
              if (this.showXAxis !== false && Math.abs(cp.y) <= rad + 1e-7) {
                const dx = Math.sqrt(Math.max(0, rad * rad - cp.y * cp.y));
                if (dx < 1e-5) addCand(cp.x, 0, 'x절편', g.color, g.id, null, `${g.id}_root_0`);
                else {
                  addCand(cp.x - dx, 0, 'x절편', g.color, g.id, null, `${g.id}_root_0`);
                  addCand(cp.x + dx, 0, 'x절편', g.color, g.id, null, `${g.id}_root_1`);
                }
              }
              if (this.showYAxis !== false && Math.abs(cp.x) <= rad + 1e-7) {
                const dy = Math.sqrt(Math.max(0, rad * rad - cp.x * cp.x));
                if (dy < 1e-5) addCand(0, cp.y, 'y절편', g.color, g.id, null, `${g.id}_yint_0`);
                else {
                  addCand(0, cp.y - dy, 'y절편', g.color, g.id, null, `${g.id}_yint_0`);
                  addCand(0, cp.y + dy, 'y절편', g.color, g.id, null, `${g.id}_yint_1`);
                }
              }
            }
          }
        } else {
          const verts = g.handles.map((h, hIdx) => {
            const wp = this.engine.getHandleWorldPos(g, h);
            addCand(wp.x, wp.y, h.name || '꼭짓점', g.color, g.id, hIdx, `${g.id}_h_${hIdx}`);
            return wp;
          });
          const nV = verts.length;
          for (let k = 0; k < nV; k++) {
            const a = verts[k];
            const b = verts[(k + 1) % nV];
            if (this.showXAxis !== false && ((a.y <= 0 && b.y >= 0) || (a.y >= 0 && b.y <= 0)) && Math.abs(b.y - a.y) > 1e-7) {
              const t0 = (0 - a.y) / (b.y - a.y);
              if (t0 >= -1e-6 && t0 <= 1 + 1e-6) {
                addCand(a.x + t0 * (b.x - a.x), 0, 'x절편', g.color, g.id, null, `${g.id}_root_${k}`);
              }
            }
            if (this.showYAxis !== false && ((a.x <= 0 && b.x >= 0) || (a.x >= 0 && b.x <= 0)) && Math.abs(b.x - a.x) > 1e-7) {
              const t0 = (0 - a.x) / (b.x - a.x);
              if (t0 >= -1e-6 && t0 <= 1 + 1e-6) {
                addCand(0, a.y + t0 * (b.y - a.y), 'y절편', g.color, g.id, null, `${g.id}_yint_${k}`);
              }
            }
          }
        }
        return;
      }
      const isTrans = Boolean(g.isTransposedYX);
      const isDegenerateVerticalLinear = g.type === '1st_linear' && g.handles.length >= 2 &&
        Math.abs(g.handles[1].x - g.handles[0].x) < 1e-4;
      if (isDegenerateVerticalLinear) {
        const wp0 = this.engine.getHandleWorldPos(g, g.handles[0]);
        addCand(wp0.x, wp0.y, g.handles[0].name || '기준점', g.color, g.id, 0, `${g.id}_h_0`);
        if (!isTrans && this.showXAxis !== false) {
          addCand(wp0.x, 0, 'x절편', g.color, g.id, null, `${g.id}_root_0`);
        } else if (isTrans && this.showYAxis !== false) {
          addCand(0, wp0.y, 'y절편', g.color, g.id, null, `${g.id}_yint_0`);
        }
        return;
      }
      const paramMin = isTrans ? scanMinY : scanMinX;
      const paramMax = isTrans ? scanMaxY : scanMaxX;
      const mapInnerX = (innerX) => this.engine.baseXToWorldX(g, innerX);
      const evalParam = (pVal) => isTrans
        ? this.engine.evaluatePipeline(g, pVal)
        : this.evaluateGraphAtForScreen(g, gIdx, pVal);
      const emitGraphCand = (pVal, outVal, labelName, handleIdx, candKey) => {
        if (isTrans) addCand(outVal, pVal, labelName, g.color, g.id, handleIdx, candKey);
        else addCand(pVal, outVal, labelName, g.color, g.id, handleIdx, candKey);
      };

      // 🌊 [삼각함수(sin, cos, tan) 주기별 모든 극대(최대)·극소(최소)·대칭중심 자석 스냅 지원]
      if ((g.type === 'sin_1period' || g.type === 'cos_1period') && g.handles.length >= 1) {
        const h0 = g.handles[0];
        const h1 = g.handles.length >= 2 ? g.handles[1] : null;
        let dx = h1 ? (h1.x - h0.x) : (g.type === 'sin_1period' ? (Math.PI / 2) : (2.0 * Math.PI));
        if (Math.abs(dx) < 1e-4) dx = dx >= 0 ? 1e-4 : -1e-4;
        const qStep = (g.type === 'sin_1period') ? dx : (dx / 4.0);
        if (Math.abs(qStep) >= 0.05) {
          const invMin = this.engine.worldXToBaseX(g, paramMin);
          const invMax = this.engine.worldXToBaseX(g, paramMax);
          const kA = (invMin - h0.x) / qStep;
          const kB = (invMax - h0.x) / qStep;
          const kMin = Math.max(-80, Math.floor(Math.min(kA, kB)) - 1);
          const kMax = Math.min(80, Math.ceil(Math.max(kA, kB)) + 1);
          const eps = Math.max(0.01, Math.min(0.25, Math.abs(qStep) * 0.15));

          // (1) 마루(극대)·골(극소)을 먼저 등록하여 최우선 스냅 보장
          for (let pass = 0; pass < 2; pass++) {
            for (let k = kMin; k <= kMax; k++) {
              const isCrestOrTrough = (g.type === 'sin_1period')
                ? (Math.abs(k % 2) === 1)
                : (k % 2 === 0);
              if (pass === 0 && !isCrestOrTrough) continue;
              if (pass === 1 && isCrestOrTrough) continue;

              const candX = mapInnerX(h0.x + k * qStep);
              if (candX < paramMin || candX > paramMax) continue;
              if (!isTrans && this.usePiecewise && !g.isIndependent && !this.isInsidePiece(gIdx, candX)) continue;

              const evalY = evalParam(candX);
              if (isNaN(evalY) || !isFinite(evalY) || Math.abs(evalY) > 100) continue;

              const yL = evalParam(candX - eps);
              const yR = evalParam(candX + eps);
              let labelName = '특이점';
              if (isCrestOrTrough) {
                if (!isNaN(yL) && !isNaN(yR)) {
                  const midNeighbor = (yL + yR) * 0.5;
                  if (Math.abs(evalY - midNeighbor) < 1e-5) {
                    labelName = '대칭중심';
                  } else {
                    labelName = isTrans ? '극점' : ((evalY >= midNeighbor) ? '극대' : '극소');
                  }
                } else {
                  labelName = '극점';
                }
              } else {
                // 중심선 교차점 (단, |f(x)| 절댓값 꺾임으로 인해 첨점 극소/극대가 된 경우 극소/극대로 표기)
                if (!isNaN(yL) && !isNaN(yR)) {
                  if (evalY < yL - 1e-4 && evalY < yR - 1e-4) {
                    labelName = isTrans ? '극점' : '극소';
                  } else if (evalY > yL + 1e-4 && evalY > yR + 1e-4) {
                    labelName = isTrans ? '극점' : '극대';
                  } else {
                    labelName = '대칭중심';
                  }
                } else {
                  labelName = '대칭중심';
                }
              }
              emitGraphCand(candX, evalY, labelName, null, `${g.id}_trig_q_${k}`);
            }
          }
        }
      } else if (g.type === 'tan_1period' && g.handles.length >= 1) {
        const h0 = g.handles[0];
        const h1 = g.handles.length >= 2 ? g.handles[1] : null;
        let dx = h1 ? (h1.x - h0.x) : 0.785;
        if (Math.abs(dx) < 1e-4) dx = dx >= 0 ? 1e-4 : -1e-4;
        const pStep = dx * 4.0;
        if (Math.abs(pStep) >= 0.1) {
          const invMin = this.engine.worldXToBaseX(g, paramMin);
          const invMax = this.engine.worldXToBaseX(g, paramMax);
          const kA = (invMin - h0.x) / pStep;
          const kB = (invMax - h0.x) / pStep;
          const kMin = Math.max(-60, Math.floor(Math.min(kA, kB)) - 1);
          const kMax = Math.min(60, Math.ceil(Math.max(kA, kB)) + 1);
          for (let k = kMin; k <= kMax; k++) {
            const candX = mapInnerX(h0.x + k * pStep);
            if (candX < paramMin || candX > paramMax) continue;
            if (!isTrans && this.usePiecewise && !g.isIndependent && !this.isInsidePiece(gIdx, candX)) continue;
            const evalY = evalParam(candX);
            if (isNaN(evalY) || !isFinite(evalY) || Math.abs(evalY) > 100) continue;
            emitGraphCand(candX, evalY, '대칭중심', null, `${g.id}_tan_p_${k}`);
          }
        }
      } else {
        g.handles.forEach((h, hIdx) => {
          const isMeaningfulHiddenOrigin = (hIdx === 0 && (g.type === 'killer_exp_linear' || g.type === 'killer_exp_quad'));
          if ((h.hidden && !isMeaningfulHiddenOrigin) || h.type === 'point' || h.type === 'asymptote') return;
          // 점근선 교점(곡선 밖 허공의 기준점)은 곡선 위 수선 타겟에서 제외하여 엉뚱한 허공으로 튀는 현상 방지!
          if (h.type === 'center' && offCurveCenterTypes.has(g.type)) return;

          const candX = mapInnerX(h.x);
          const evalY = evalParam(candX);
          if (isNaN(evalY) || !isFinite(evalY) || Math.abs(evalY) > 100) return;

          let labelName = isMeaningfulHiddenOrigin
            ? (g.type === 'killer_exp_quad' ? '접점' : '통과점')
            : (h.name || '특이점');
          if (isTrans && (labelName === '극대' || labelName === '극소')) labelName = '극점';
          emitGraphCand(candX, evalY, labelName, hIdx, `${g.id}_h_${hIdx}`);
        });
      }

      // 기함수 분수형(ax/(x²+b))의 대칭 극소점 보강
      if (g.type === 'killer_frac_odd' && g.handles.length >= 2) {
        const symInnerX = 2.0 * g.handles[0].x - g.handles[1].x;
        const symX = mapInnerX(symInnerX);
        const symY = evalParam(symX);
        if (!isNaN(symY) && isFinite(symY)) {
          emitGraphCand(symX, symY, isTrans ? '극점' : '극소', null, `${g.id}_sym_min`);
        }
      }

      // 로그 분수형(a·lnx/x)의 점근선 교차 통과점(x0 + p/e, y0) 보강
      if (g.type === 'killer_log_frac' && g.handles.length >= 2) {
        let p = g.handles[1].x - g.handles[0].x;
        if (Math.abs(p) < 0.1) p = p >= 0 ? 0.1 : -0.1;
        const passInnerX = g.handles[0].x + p / Math.E;
        const passX = mapInnerX(passInnerX);
        const passY = evalParam(passX);
        if (!isNaN(passY) && isFinite(passY) && Math.abs(passY) <= 100) {
          emitGraphCand(passX, passY, '통과점', null, `${g.id}_log_pass`);
        }
      }

      // 2. y절편 (x = 0)
      if (this.showYAxis !== false) {
        try {
          if (isTrans) {
            const nG = { ...g, isTransposedYX: false };
            const yRoots = this.engine.findFunctionIntersections(nG, null, { xmin: scanMinY, xmax: scanMaxY }, null);
            if (yRoots && yRoots.length > 0) {
              yRoots.forEach((r, rIdx) => {
                if (Math.abs(r.x) < 60) {
                  addCand(0, r.x, 'y절편', g.color, g.id, null, `${g.id}_yint_${rIdx}`);
                }
              });
            }
          } else {
            const y0 = this.evaluateGraphAtForScreen(g, gIdx, 0);
            if (!isNaN(y0) && isFinite(y0) && Math.abs(y0) < 50) {
              addCand(0, y0, 'y절편', g.color, g.id, null, `${g.id}_y0`);
            }
          }
        } catch (err) { }
      }

      // 3. x절편 (y = 0)
      if (this.showXAxis !== false) {
        try {
          const wG = this._wrapGraphForScreenIntersections(g);
          const roots = this.engine.findIntersections(wG, null, { xmin: scanMinX, xmax: scanMaxX }, null);
          if (roots && roots.length > 0) {
            roots.forEach((r, rIdx) => {
              if (!isTrans && this.usePiecewise && !g.isIndependent && !this.isInsidePiece(gIdx, r.x)) return;
              addCand(r.x, 0, 'x절편', g.color, g.id, null, `${g.id}_root_${rIdx}`);
            });
          }
        } catch (err) { }
      }
    });

    // 3.5. 구간분할(✂️ usePiecewise) 경계 끝점 (● / ○) 후보 보강 (일반/주기 반복 완벽 대응)
    if (this.usePiecewise && Array.isArray(this.piecewiseBoundaries) && this.piecewiseBoundaries.length > 0 && this.graphs.length > 0) {
      const boundaries = this.piecewiseBoundaries;
      const nB = boundaries.length;
      const nG = this.graphs.length;
      const funcMap = this.piecewiseFuncMap || [];
      const isValidPwGraph = (gr) => Boolean(
        gr && !gr.isIndependent && !gr.isTransposedYX && !(typeof gr.type === 'string' && gr.type.startsWith('geom_'))
      );
      const resolveMappedGraph = (regionIdx) => {
        const gIdx = funcMap[regionIdx] !== undefined ? funcMap[regionIdx] : (nG > 0 ? (regionIdx % nG) : -1);
        const gr = (gIdx >= 0 && gIdx < nG) ? this.graphs[gIdx] : null;
        return isValidPwGraph(gr) ? gr : null;
      };

      if (this.isPiecewisePeriodic && nB >= 2) {
        const b0 = boundaries[0];
        const bLast = boundaries[nB - 1];
        const T = bLast - b0;
        if (T > 1e-4) {
          const q = this.periodicStepY || 0;
          const kMin = Math.max(-40, Math.floor((scanMinX - b0) / T));
          const kMax = Math.min(40, Math.ceil((scanMaxX - b0) / T));
          const gFirst = resolveMappedGraph(1);
          const gLast = resolveMappedGraph(nB - 1);
          const baseYStart = gFirst ? this.engine.evaluatePipeline(gFirst, b0) : NaN;
          const baseYEnd = gLast ? this.engine.evaluatePipeline(gLast, bLast) : NaN;

          for (let k = kMin; k <= kMax; k++) {
            const seamX = b0 + k * T;
            if (seamX >= scanMinX && seamX <= scanMaxX) {
              if (gLast && !isNaN(baseYEnd) && isFinite(baseYEnd)) {
                const yL = baseYEnd + (k - 1) * q;
                if (Math.abs(yL) <= 100) {
                  addCand(seamX, yL, '구간경계', gLast.color, gLast.id, null, `${gLast.id}_pw_ps_${k}_L`, { preferOverIntercept: true });
                }
              }
              if (gFirst && !isNaN(baseYStart) && isFinite(baseYStart)) {
                const yR = baseYStart + k * q;
                if (Math.abs(yR) <= 100) {
                  addCand(seamX, yR, '구간경계', gFirst.color, gFirst.id, null, `${gFirst.id}_pw_ps_${k}_R`, { preferOverIntercept: true });
                }
              }
            }
            for (let i = 1; i < nB - 1; i++) {
              const bi = boundaries[i];
              const innerX = bi + k * T;
              if (innerX < scanMinX || innerX > scanMaxX) continue;
              const gL = resolveMappedGraph(i);
              const gR = resolveMappedGraph(i + 1);
              if (gL) {
                const yL = this.engine.evaluatePipeline(gL, bi) + k * q;
                if (!isNaN(yL) && isFinite(yL) && Math.abs(yL) <= 100) {
                  addCand(innerX, yL, '구간경계', gL.color, gL.id, null, `${gL.id}_pw_pi_${i}_${k}_L`, { preferOverIntercept: true });
                }
              }
              if (gR) {
                const yR = this.engine.evaluatePipeline(gR, bi) + k * q;
                if (!isNaN(yR) && isFinite(yR) && Math.abs(yR) <= 100) {
                  addCand(innerX, yR, '구간경계', gR.color, gR.id, null, `${gR.id}_pw_pi_${i}_${k}_R`, { preferOverIntercept: true });
                }
              }
            }
          }
        }
      } else {
        for (let bIdx = 0; bIdx < nB; bIdx++) {
          const bVal = boundaries[bIdx];
          if (typeof bVal !== 'number' || isNaN(bVal) || !isFinite(bVal)) continue;
          const gL = resolveMappedGraph(bIdx);
          const gR = resolveMappedGraph(bIdx + 1);
          if (gL) {
            const yL = this.engine.evaluatePipeline(gL, bVal);
            if (!isNaN(yL) && isFinite(yL) && Math.abs(yL) <= 100) {
              addCand(bVal, yL, '구간경계', gL.color, gL.id, null, `${gL.id}_pw_b_${bIdx}_L`, { preferOverIntercept: true });
            }
          }
          if (gR) {
            const yR = this.engine.evaluatePipeline(gR, bVal);
            if (!isNaN(yR) && isFinite(yR) && Math.abs(yR) <= 100) {
              addCand(bVal, yR, '구간경계', gR.color, gR.id, null, `${gR.id}_pw_b_${bIdx}_R`, { preferOverIntercept: true });
            }
          }
        }
      }
    }

    // 4. 다중 그래프 간의 실시간 교점 (두 부모의 layerIds 모두 보존)
    if (this.graphs.length >= 2) {
      const scanRect = { xmin: scanMinX, xmax: scanMaxX, ymin: scanMinY, ymax: scanMaxY };
      for (let i = 0; i < this.graphs.length; i++) {
        for (let j = i + 1; j < this.graphs.length; j++) {
          try {
            const wGi = this._wrapGraphForScreenIntersections(this.graphs[i]);
            const wGj = this._wrapGraphForScreenIntersections(this.graphs[j]);
            const roots = this.engine.findIntersections(wGi, wGj, { xmin: scanMinX, xmax: scanMaxX }, scanRect);
            if (roots && roots.length > 0) {
              roots.forEach((r, rIdx) => {
                if (this.usePiecewise) {
                  if (!this.graphs[i].isIndependent && !this.isInsidePiece(i, r.x)) return;
                  if (!this.graphs[j].isIndependent && !this.isInsidePiece(j, r.x)) return;
                }
                addCand(
                  r.x, r.y, '교점', ((this.canvasThemes[this.currentThemeKey] || this.canvasThemes.white_paper).isLight || this.isMonochromeMode) ? '#7c3aed' : '#feca57', this.graphs[i].id, null,
                  `cross_${this.graphs[i].id}_${this.graphs[j].id}_${rIdx}`,
                  { isIntersection: true, layerIds: [this.graphs[i].id, this.graphs[j].id] }
                );
              });
            }
          } catch (err) { }
        }
      }
    }

    this._dropLineCandCacheKey = cacheSig;
    this._dropLineCandCacheList = candidates;
    return candidates;
  }

  findNearestDropLineCandidate(screenPos, maxDist = 11) {
    const candidates = this.collectDropLineCandidates();
    let best = null;
    let bestDist = maxDist;
    candidates.forEach(cand => {
      const s = this.mathToScreen(cand.x, cand.y);
      const d = Math.hypot(s.x - screenPos.x, s.y - screenPos.y);
      if (d < bestDist) {
        bestDist = d;
        best = { ...cand, screenX: s.x, screenY: s.y, dist: d };
      }
    });
    return best;
  }

  // [📍 특이점 또는 일반 그래프(곡선) 위의 2D 직교 최단거리 점 통합 탐색]
  findNearestDropLineTarget(screenPos, maxDist = 24) {
    if (!this.graphs || this.graphs.length === 0) return null;

    // 1단계: 극점·꼭짓점·절편·교점 등 캐싱된 특이점 자석 스냅을 최우선 검사 (0.005ms 초고속 즉시 반환!)
    const featureSnapRadius = Math.min(maxDist, (this._isAimingDropLine || maxDist > 28) ? 14 : 11);
    const cand = this.findNearestDropLineCandidate(screenPos, featureSnapRadius);
    if (cand) return cand;

    // 2단계: 화면 공간(Screen Space)에서 마우스 포인터와 곡선 사이의 '진짜 2D 직교 최단거리 점' 탐색 (2px 간격 샘플링 + 황금분할 정밀 보간)
    let bestCurvePoint = null;
    let bestCurveDist = maxDist;

    const evalScreenPoint = (g, gIdx, sx) => {
      const mx = this.screenToMath(sx, screenPos.y).x;
      const my = this.evaluateGraphAtForScreen(g, gIdx, mx);
      if (isNaN(my) || !isFinite(my) || Math.abs(my) > 100) return null;
      const s = this.mathToScreen(mx, my);
      const d = Math.hypot(s.x - screenPos.x, s.y - screenPos.y);
      return { mx, my, sx: s.x, sy: s.y, d };
    };

    const evalScreenPointTrans = (g, sy) => {
      const my = this.screenToMath(screenPos.x, sy).y;
      const mx = this.engine.evaluatePipeline(g, my);
      if (isNaN(mx) || !isFinite(mx) || Math.abs(mx) > 100) return null;
      const s = this.mathToScreen(mx, my);
      const d = Math.hypot(s.x - screenPos.x, s.y - screenPos.y);
      return { mx, my, sx: s.x, sy: s.y, d };
    };

    const refineInterval = (evalFn, leftCoord, rightCoord) => {
      let a = leftCoord;
      let b = rightCoord;
      const phi = (Math.sqrt(5) - 1) / 2;
      let x1 = b - phi * (b - a);
      let x2 = a + phi * (b - a);
      let p1 = evalFn(x1);
      let p2 = evalFn(x2);
      for (let iter = 0; iter < 8; iter++) {
        const d1 = p1 ? p1.d : Infinity;
        const d2 = p2 ? p2.d : Infinity;
        if (d1 < d2) {
          b = x2;
          x2 = x1;
          p2 = p1;
          x1 = b - phi * (b - a);
          p1 = evalFn(x1);
        } else {
          a = x1;
          x1 = x2;
          p1 = p2;
          x2 = a + phi * (b - a);
          p2 = evalFn(x2);
        }
      }
      const mid = evalFn((a + b) * 0.5);
      let best = mid;
      if (p1 && (!best || p1.d < best.d)) best = p1;
      if (p2 && (!best || p2.d < best.d)) best = p2;
      return best;
    };

    const searchRadiusPx = Math.ceil(maxDist);
    this.graphs.forEach((g, gIdx) => {
      if (!g) return;
      if (g.type === 'geom_circle' || g.type === 'geom_triangle' || g.type === 'geom_quad') {
        try {
          if (g.type === 'geom_circle' && g.handles && g.handles.length >= 2) {
            const cp = this.engine.getHandleWorldPos(g, g.handles[0]);
            const rp = this.engine.getHandleWorldPos(g, g.handles[1]);
            const rad = Math.hypot(rp.x - cp.x, rp.y - cp.y);
            if (rad > 1e-4 && isFinite(rad)) {
              const mCur = this.screenToMath(screenPos.x, screenPos.y);
              const baseAng = Math.atan2(mCur.y - cp.y, mCur.x - cp.x);
              const evalCirc = (ang) => {
                const mx = cp.x + rad * Math.cos(ang);
                const my = cp.y + rad * Math.sin(ang);
                const s = this.mathToScreen(mx, my);
                return { mx, my, sx: s.x, sy: s.y, d: Math.hypot(s.x - screenPos.x, s.y - screenPos.y), ang };
              };
              let bestC = evalCirc(baseAng);
              const refinedC = refineInterval(evalCirc, baseAng - 0.35, baseAng + 0.35);
              if (refinedC && refinedC.d < bestC.d) bestC = refinedC;
              if (bestC && bestC.d < bestCurveDist) {
                bestCurveDist = bestC.d;
                bestCurvePoint = {
                  x: bestC.mx,
                  y: bestC.my,
                  name: '원 위 점',
                  color: g.color || '#00d2d3',
                  layerId: g.id,
                  handleIndex: null,
                  candKey: `${g.id}_cpt_${Math.round(bestC.ang * 100) / 100}`,
                  type: 'geom_circle_pt',
                  anchorAngle: bestC.ang,
                  isCandidate: false,
                  screenX: bestC.sx,
                  screenY: bestC.sy,
                  dist: bestC.d
                };
              }
            }
          } else if (g.handles && g.handles.length >= 3) {
            const verts = g.handles.map(h => this.engine.getHandleWorldPos(g, h));
            const nV = verts.length;
            for (let k = 0; k < nV; k++) {
              const va = verts[k];
              const vb = verts[(k + 1) % nV];
              const sa = this.mathToScreen(va.x, va.y);
              const sb = this.mathToScreen(vb.x, vb.y);
              const vx = sb.x - sa.x;
              const vy = sb.y - sa.y;
              const lenSq = vx * vx + vy * vy;
              let tProj = lenSq > 1e-6 ? ((screenPos.x - sa.x) * vx + (screenPos.y - sa.y) * vy) / lenSq : 0;
              tProj = Math.max(0, Math.min(1, tProj));
              const sx = sa.x + tProj * vx;
              const sy = sa.y + tProj * vy;
              const d = Math.hypot(sx - screenPos.x, sy - screenPos.y);
              if (d < bestCurveDist) {
                bestCurveDist = d;
                const mx = va.x + tProj * (vb.x - va.x);
                const my = va.y + tProj * (vb.y - va.y);
                bestCurvePoint = {
                  x: mx,
                  y: my,
                  name: '변 위 점',
                  color: g.color || '#00d2d3',
                  layerId: g.id,
                  handleIndex: null,
                  candKey: `${g.id}_edge_${k}_${Math.round(tProj * 100)}`,
                  type: 'geom_edge',
                  edgeIdx: k,
                  edgeT: tProj,
                  isCandidate: false,
                  screenX: sx,
                  screenY: sy,
                  dist: d
                };
              }
            }
          }
        } catch (err) { }
        return;
      }
      if (g.type === '1st_linear' && g.handles && g.handles.length >= 2 && Math.abs(g.handles[1].x - g.handles[0].x) < 1e-4) {
        const wp0 = this.engine.getHandleWorldPos(g, g.handles[0]);
        if (!g.isTransposedYX) {
          const sxLine = this.mathToScreen(wp0.x, 0).x;
          const d = Math.abs(sxLine - screenPos.x);
          if (d < bestCurveDist) {
            const my = this.screenToMath(sxLine, screenPos.y).y;
            const s = this.mathToScreen(wp0.x, my);
            bestCurveDist = d;
            bestCurvePoint = {
              x: wp0.x,
              y: my,
              name: '직선 점',
              color: g.color || '#00d2d3',
              layerId: g.id,
              handleIndex: null,
              candKey: `${g.id}_vline_${Math.round(my * 100) / 100}`,
              type: 'vert_line',
              isCandidate: false,
              screenX: s.x,
              screenY: s.y,
              dist: d
            };
          }
        } else {
          const syLine = this.mathToScreen(0, wp0.y).y;
          const d = Math.abs(syLine - screenPos.y);
          if (d < bestCurveDist) {
            const mx = this.screenToMath(screenPos.x, syLine).x;
            const s = this.mathToScreen(mx, wp0.y);
            bestCurveDist = d;
            bestCurvePoint = {
              x: mx,
              y: wp0.y,
              name: '직선 점',
              color: g.color || '#00d2d3',
              layerId: g.id,
              handleIndex: null,
              candKey: `${g.id}_hline_${Math.round(mx * 100) / 100}`,
              type: 'horiz_line',
              isCandidate: false,
              screenX: s.x,
              screenY: s.y,
              dist: d
            };
          }
        }
        return;
      }
      try {
        let localBest = null;
        let prevSample = null;
        let prevCoord = null;
        const crossingIntervals = [];
        const isTrans = Boolean(g.isTransposedYX);
        const evalFn = isTrans ? ((sy) => evalScreenPointTrans(g, sy)) : ((sx) => evalScreenPoint(g, gIdx, sx));

        for (let delta = -searchRadiusPx; delta <= searchRadiusPx; delta += 2) {
          const sCoord = (isTrans ? screenPos.y : screenPos.x) + delta;
          const pt = evalFn(sCoord);
          if (prevCoord !== null && ((prevSample === null) !== (pt === null))) {
            // 정의역 경계(무리함수 시작점·반원 끝점 등) 정밀 이분 탐색
            let validC = pt ? sCoord : prevCoord;
            let nullC = pt ? prevCoord : sCoord;
            let bestBoundPt = pt || prevSample;
            for (let bIt = 0; bIt < 10; bIt++) {
              const midC = (validC + nullC) * 0.5;
              const midPt = evalFn(midC);
              if (midPt) {
                validC = midC;
                bestBoundPt = midPt;
              } else {
                nullC = midC;
              }
            }
            if (bestBoundPt && (!localBest || bestBoundPt.d < localBest.d)) {
              localBest = bestBoundPt;
            }
            crossingIntervals.push([Math.min(validC, pt ? sCoord : prevCoord), Math.max(validC, pt ? sCoord : prevCoord)]);
          }
          if (pt) {
            if (!localBest || pt.d < localBest.d) {
              localBest = pt;
            }
            if (prevSample) {
              if (isTrans) {
                const dxPrev = prevSample.sx - screenPos.x;
                const dxCurr = pt.sx - screenPos.x;
                if ((dxPrev * dxCurr <= 0) && Math.abs(prevSample.sx - pt.sx) < this.screenWidth * 1.5) {
                  crossingIntervals.push([prevSample.sy, pt.sy]);
                }
              } else {
                const dyPrev = prevSample.sy - screenPos.y;
                const dyCurr = pt.sy - screenPos.y;
                if ((dyPrev * dyCurr <= 0) && Math.abs(prevSample.sy - pt.sy) < this.screenHeight * 1.5) {
                  crossingIntervals.push([prevSample.sx, pt.sx]);
                }
              }
            }
          }
          prevSample = pt;
          prevCoord = sCoord;
        }

        if (localBest) {
          const baseC = isTrans ? localBest.sy : localBest.sx;
          const refined = refineInterval(evalFn, baseC - 2.2, baseC + 2.2);
          if (refined && refined.d < localBest.d) {
            localBest = refined;
          }
        }
        for (let cIdx = 0; cIdx < crossingIntervals.length; cIdx++) {
          const [cLeft, cRight] = crossingIntervals[cIdx];
          const refinedCross = refineInterval(evalFn, cLeft, cRight);
          if (refinedCross && (!localBest || refinedCross.d < localBest.d)) {
            localBest = refinedCross;
          }
        }

        if (localBest && localBest.d < bestCurveDist) {
          bestCurveDist = localBest.d;
          const paramCoord = isTrans ? localBest.my : localBest.mx;
          bestCurvePoint = {
            x: localBest.mx,
            y: localBest.my,
            name: '곡선 점',
            color: g.color || '#00d2d3',
            layerId: g.id,
            handleIndex: null,
            candKey: `${g.id}_pt_${Math.round(paramCoord * 100) / 100}`,
            type: 'curve',
            isCandidate: false,
            screenX: localBest.sx,
            screenY: localBest.sy,
            dist: localBest.d
          };
        }
      } catch (err) { }
    });

    // 곡선 위의 직교 최단거리 점이 특이점 바로 옆(9px 이내)이고 마우스도 곡선에 밀착해 있다면 특이점으로 매끄럽게 스냅
    if (bestCurvePoint && bestCurvePoint.dist <= 12) {
      const curveSnapCand = this.findNearestDropLineCandidate(
        { x: bestCurvePoint.screenX, y: bestCurvePoint.screenY },
        9
      );
      if (curveSnapCand) return curveSnapCand;
    }

    return bestCurvePoint;
  }

  // [📍 그래프 변형 시 수선 동적 추적 (Dynamic Tracking) 엔진]
  updateDropLinesTracking() {
    if (!this.dropLines || this.dropLines.length === 0) return;
    if (!this.graphs || this.graphs.length === 0) {
      this.dropLines = [];
      return;
    }

    // [📍 종속 보조 수선 자동 정화]: 원그래프 삭제 시 종속 수선 삭제, 단 교점은 남은 부모 그래프가 이어받기!
    const shouldKeepDropLine = (item) => {
      if (!item || !item.binding) return Boolean(item);
      const b = item.binding;

      // 교점 수선인 경우
      if (b.isIntersection || b.name === '교점') {
        const ids = b.layerIds || (b.layerId ? [b.layerId] : []);
        const surviving = this.graphs.find(g => ids.includes(g.id));
        if (surviving) {
          // 남은 그래프로 바인딩 갱신
          if (b.layerId !== surviving.id) {
            b.layerId = surviving.id;
            b.type = 'curve';
            b.anchorX = surviving.isTransposedYX ? item.sourceY : item.sourceX;
            b.anchorBaseX = this.engine.worldXToBaseX(surviving, b.anchorX);
          }
          return true;
        }
        return false; // 두 부모 모두 사라지면 제거
      }

      // 단독 종속 수선인 경우
      if (b.layerId && !this.graphs.some(g => g.id === b.layerId)) {
        return false;
      }
      return true;
    };
    let hasOrphanDropLine = false;
    for (let i = 0; i < this.dropLines.length; i++) {
      if (!shouldKeepDropLine(this.dropLines[i])) {
        hasOrphanDropLine = true;
        break;
      }
    }
    if (hasOrphanDropLine) {
      this.dropLines = this.dropLines.filter(shouldKeepDropLine);
    }
    if (this.dropLines.length === 0) return;

    const isFastDrag = Boolean(
      !this._isRenderingGraphSnapshot &&
      (this.isDraggingCurve || this.draggedHandleIdx !== null || this.activePwDragIdx !== null)
    );
    const sigParts = [
      isFastDrag ? 1 : 0,
      this.usePiecewise ? 1 : 0,
      this.isPiecewisePeriodic ? 1 : 0,
      this.periodicStepY || 0,
      (this.piecewiseBoundaries || []).join(','),
      (this.piecewiseFuncMap || []).join(',')
    ];
    for (let i = 0; i < this.graphs.length; i++) {
      const g = this.graphs[i];
      if (!g) continue;
      const ox = (g.freezeOffset && typeof g.freezeOffset.x === 'number') ? g.freezeOffset.x : 0;
      const oy = (g.freezeOffset && typeof g.freezeOffset.y === 'number') ? g.freezeOffset.y : 0;
      const hSig = (g.handles || []).map(h => `${h.x.toFixed(4)}:${h.y.toFixed(4)}:${h.type}:${h.hidden ? 1 : 0}`).join(';');
      const tSig = (g.transforms || []).map(t => `${t.type || ''}:${t.offset ? t.offset.x : 0}:${t.offset ? t.offset.y : 0}:${t.invertH ? 1 : 0}:${t.invertV ? 1 : 0}:${(t.abs || t.absolute) ? 1 : 0}`).join(';');
      sigParts.push(`${g.id}|${g.type}|${g.generalExpr || ''}|${g.isTransposedYX ? 1 : 0}|${g.isAbsolute ? 1 : 0}|${g.isFrozen ? 1 : 0}|${g.frozenInvertH ? 1 : 0}|${g.frozenInvertV ? 1 : 0}|${g.frozenAbsolute ? 1 : 0}|${g.isIndependent ? 1 : 0}|${ox.toFixed(4)},${oy.toFixed(4)}|${hSig}|${tSig}`);
    }
    for (let i = 0; i < this.dropLines.length; i++) {
      const dl = this.dropLines[i];
      if (!dl) continue;
      const b = dl.binding;
      if (!b) {
        sigParts.push(`${dl.id || i}:free`);
      } else {
        sigParts.push(`${dl.id || i}:${b.type || ''}:${b.layerId || ''}:${Array.isArray(b.layerIds) ? b.layerIds.join(',') : ''}:${b.handleIndex ?? ''}:${b.name || ''}:${b.candKey || ''}:${b.anchorX ?? ''}:${b.anchorBaseX ?? ''}:${b.anchorAngle ?? ''}:${b.edgeIdx ?? ''}:${b.edgeT ?? ''}:${b.isIntersection ? 1 : 0}`);
      }
    }
    const trackSig = sigParts.join('||');
    if (this.dropLines._lastTrackSig === trackSig) {
      return;
    }

    const offCurveCenterTypes = new Set(['exp_basic', 'log_basic', 'rational_basic', 'killer_log_frac', 'geom_circle', 'general_expr']);

    this.dropLines.forEach(item => {
      if (!item.binding) return;
      const b = item.binding;

      // (0) 다중 그래프 교점(교점)에 바인딩된 경우 실시간 교점 재추적
      if (b.isIntersection && Array.isArray(b.layerIds) && b.layerIds.length >= 2) {
        const gIdxA = this.graphs.findIndex(gr => gr && gr.id === b.layerIds[0]);
        const gIdxB = this.graphs.findIndex(gr => gr && gr.id === b.layerIds[1]);
        if (gIdxA >= 0 && gIdxB >= 0) {
          const gA = this.graphs[gIdxA];
          const gB = this.graphs[gIdxB];
          const roots = this.engine.findIntersections(
            this._wrapGraphForScreenIntersections(gA),
            this._wrapGraphForScreenIntersections(gB),
            { xmin: item.sourceX - 30, xmax: item.sourceX + 30 },
            { xmin: item.sourceX - 30, xmax: item.sourceX + 30, ymin: item.sourceY - 30, ymax: item.sourceY + 30 },
            isFastDrag
          ) || [];
          const validRoots = roots.filter(r => {
            if (!this.usePiecewise) return true;
            const visA = (gA.isIndependent || gA.isTransposedYX) ? true : this.isInsidePiece(gIdxA, r.x);
            const visB = (gB.isIndependent || gB.isTransposedYX) ? true : this.isInsidePiece(gIdxB, r.x);
            return visA && visB;
          });
          if (validRoots.length > 0) {
            let best = validRoots[0];
            let bestDist = Math.hypot(best.x - item.sourceX, best.y - item.sourceY);
            for (let rIdx = 1; rIdx < validRoots.length; rIdx++) {
              const d = Math.hypot(validRoots[rIdx].x - item.sourceX, validRoots[rIdx].y - item.sourceY);
              if (d < bestDist) {
                bestDist = d;
                best = validRoots[rIdx];
              }
            }
            item.sourceX = best.x;
            item.sourceY = best.y;
          }
          return;
        }
      }

      // 1. 바인딩된 그래프 탐색
      const gIdx = this.graphs.findIndex(graph => graph && graph.id === b.layerId);
      const g = gIdx >= 0 ? this.graphs[gIdx] : null;
      if (!g) return;

      const isTrans = Boolean(g.isTransposedYX);
      const isGeom = typeof g.type === 'string' && g.type.startsWith('geom_');
      const isDegenerateVerticalLinear = g.type === '1st_linear' && Array.isArray(g.handles) && g.handles.length >= 2 &&
        Math.abs(g.handles[1].x - g.handles[0].x) < 1e-4;
      const mapInnerX = (innerX) => this.engine.baseXToWorldX(g, innerX);
      const evalParam = (pVal) => isTrans
        ? this.engine.evaluatePipeline(g, pVal)
        : this.evaluateGraphAtForScreen(g, gIdx, pVal);
      const assignTrackedPos = (pVal, outVal) => {
        if (isTrans) {
          item.sourceX = outVal;
          item.sourceY = pVal;
        } else {
          item.sourceX = pVal;
          item.sourceY = outVal;
        }
      };

      // (A) 특정 핸들러(극점, 변곡점, 꼭짓점, 시작점, 도형 꼭짓점 등)에 바인딩된 경우
      if (b.type === 'candidate' && b.handleIndex !== null && b.handleIndex !== undefined) {
        if (g.handles && g.handles[b.handleIndex]) {
          if (isGeom || isDegenerateVerticalLinear) {
            const wp = this.engine.getHandleWorldPos(g, g.handles[b.handleIndex]);
            item.sourceX = wp.x;
            item.sourceY = wp.y;
          } else {
            const h = g.handles[b.handleIndex];
            const newX = mapInnerX(h.x);
            const isOffCurveCenter = (h.type === 'asymptote') || (h.type === 'center' && offCurveCenterTypes.has(g.type));
            const fallbackY = this.engine.baseYToWorldY(g, h.y, true);
            let evalY = isOffCurveCenter
              ? this.engine.baseYToWorldY(g, h.y, false)
              : evalParam(newX);
            if (isNaN(evalY) || !isFinite(evalY)) {
              evalY = fallbackY;
            }
            assignTrackedPos(newX, evalY);
          }
        }
      }
      // (A-1) x절편에 바인딩된 경우 실시간 영점 추적
      else if (b.type === 'candidate' && (b.name === 'x절편' || (typeof b.candKey === 'string' && b.candKey.includes('_root_')))) {
        if (isGeom && g.type === 'geom_circle' && g.handles && g.handles.length >= 2) {
          const cp = this.engine.getHandleWorldPos(g, g.handles[0]);
          const rp = this.engine.getHandleWorldPos(g, g.handles[1]);
          const rad = Math.hypot(rp.x - cp.x, rp.y - cp.y);
          if (Math.abs(cp.y) <= rad + 1e-7) {
            const dx = Math.sqrt(Math.max(0, rad * rad - cp.y * cp.y));
            const xA = cp.x - dx;
            const xB = cp.x + dx;
            item.sourceX = (Math.abs(xA - item.sourceX) <= Math.abs(xB - item.sourceX)) ? xA : xB;
            item.sourceY = 0;
          }
        } else if (isGeom && g.handles && g.handles.length >= 3) {
          const verts = g.handles.map(h => this.engine.getHandleWorldPos(g, h));
          let bestX = null;
          let bestD = Infinity;
          for (let k = 0; k < verts.length; k++) {
            const va = verts[k];
            const vb = verts[(k + 1) % verts.length];
            if (((va.y <= 0 && vb.y >= 0) || (va.y >= 0 && vb.y <= 0)) && Math.abs(vb.y - va.y) > 1e-7) {
              const t0 = (0 - va.y) / (vb.y - va.y);
              if (t0 >= -1e-6 && t0 <= 1 + 1e-6) {
                const rx = va.x + t0 * (vb.x - va.x);
                const d = Math.abs(rx - item.sourceX);
                if (d < bestD) { bestD = d; bestX = rx; }
              }
            }
          }
          if (bestX !== null) { item.sourceX = bestX; item.sourceY = 0; }
        } else if (isDegenerateVerticalLinear && !isTrans) {
          item.sourceX = this.engine.getHandleWorldPos(g, g.handles[0]).x;
          item.sourceY = 0;
        } else if (isTrans) {
          const x0 = this.engine.evaluatePipeline(g, 0);
          if (!isNaN(x0) && isFinite(x0)) {
            item.sourceX = x0;
            item.sourceY = 0;
          }
        } else {
          const roots = this.engine.findIntersections(
            this._wrapGraphForScreenIntersections(g),
            null,
            { xmin: item.sourceX - 30, xmax: item.sourceX + 30 },
            null,
            isFastDrag
          ) || [];
          const validRoots = roots.filter(r => (!this.usePiecewise || g.isIndependent || this.isInsidePiece(gIdx, r.x)));
          if (validRoots.length > 0) {
            let best = validRoots[0];
            let bestDist = Math.abs(best.x - item.sourceX);
            for (let rIdx = 1; rIdx < validRoots.length; rIdx++) {
              const d = Math.abs(validRoots[rIdx].x - item.sourceX);
              if (d < bestDist) {
                bestDist = d;
                best = validRoots[rIdx];
              }
            }
            item.sourceX = best.x;
            item.sourceY = 0;
          }
        }
      }
      // (A-2) 삼각함수(sin, cos, tan) 주기별 극대·극소·대칭중심, 원 끝점 및 기함수 분수형 대칭 극소점에 바인딩된 경우
      else if (b.type === 'candidate' && typeof b.candKey === 'string') {
        const trigMatch = b.candKey.match(/_trig_q_(-?\d+)$/);
        const tanMatch = b.candKey.match(/_tan_p_(-?\d+)$/);
        const circMatch = b.candKey.match(/_circ_([0-3])$/);
        if (circMatch && g.type === 'geom_circle' && g.handles && g.handles.length >= 2) {
          const cp = this.engine.getHandleWorldPos(g, g.handles[0]);
          const rp = this.engine.getHandleWorldPos(g, g.handles[1]);
          const rad = Math.hypot(rp.x - cp.x, rp.y - cp.y);
          const ci = parseInt(circMatch[1], 10);
          if (rad > 1e-4 && isFinite(rad)) {
            if (ci === 0) { item.sourceX = cp.x + rad; item.sourceY = cp.y; }
            else if (ci === 1) { item.sourceX = cp.x - rad; item.sourceY = cp.y; }
            else if (ci === 2) { item.sourceX = cp.x; item.sourceY = cp.y + rad; }
            else if (ci === 3) { item.sourceX = cp.x; item.sourceY = cp.y - rad; }
          }
        } else if (trigMatch && (g.type === 'sin_1period' || g.type === 'cos_1period') && g.handles && g.handles.length >= 1) {
          const k = parseInt(trigMatch[1], 10);
          const h0 = g.handles[0];
          const h1 = g.handles.length >= 2 ? g.handles[1] : null;
          let dx = h1 ? (h1.x - h0.x) : (g.type === 'sin_1period' ? (Math.PI / 2) : (2.0 * Math.PI));
          if (Math.abs(dx) < 1e-4) dx = dx >= 0 ? 1e-4 : -1e-4;
          const qStep = (g.type === 'sin_1period') ? dx : (dx / 4.0);
          const newX = mapInnerX(h0.x + k * qStep);
          const evalY = evalParam(newX);
          if (!isNaN(evalY) && isFinite(evalY)) {
            assignTrackedPos(newX, evalY);
          }
        } else if (tanMatch && g.type === 'tan_1period' && g.handles && g.handles.length >= 1) {
          const k = parseInt(tanMatch[1], 10);
          const h0 = g.handles[0];
          const h1 = g.handles.length >= 2 ? g.handles[1] : null;
          let dx = h1 ? (h1.x - h0.x) : 0.785;
          if (Math.abs(dx) < 1e-4) dx = dx >= 0 ? 1e-4 : -1e-4;
          const pStep = dx * 4.0;
          const newX = mapInnerX(h0.x + k * pStep);
          const evalY = evalParam(newX);
          if (!isNaN(evalY) && isFinite(evalY)) {
            assignTrackedPos(newX, evalY);
          }
        } else if (b.candKey.endsWith('_sym_min') && g.type === 'killer_frac_odd' && g.handles && g.handles.length >= 2) {
          const symInnerX = 2.0 * g.handles[0].x - g.handles[1].x;
          const newX = mapInnerX(symInnerX);
          const evalY = evalParam(newX);
          if (!isNaN(evalY) && isFinite(evalY)) {
            assignTrackedPos(newX, evalY);
          }
        } else if (b.candKey.endsWith('_log_pass') && g.type === 'killer_log_frac' && g.handles && g.handles.length >= 2) {
          let p = g.handles[1].x - g.handles[0].x;
          if (Math.abs(p) < 0.1) p = p >= 0 ? 0.1 : -0.1;
          const passInnerX = g.handles[0].x + p / Math.E;
          const newX = mapInnerX(passInnerX);
          const evalY = evalParam(newX);
          if (!isNaN(evalY) && isFinite(evalY)) {
            assignTrackedPos(newX, evalY);
          }
        } else if (/_pw_(?:b_\d+_(?:L|R)|ps_-?\d+_(?:L|R)|pi_\d+_-?\d+_(?:L|R))$/.test(b.candKey)) {
          if (this.usePiecewise && Array.isArray(this.piecewiseBoundaries) && this.piecewiseBoundaries.length > 0 && !g.isIndependent && !isTrans) {
            const pwStdMatch = b.candKey.match(/_pw_b_(\d+)_(L|R)$/);
            const pwSeamMatch = b.candKey.match(/_pw_ps_(-?\d+)_(L|R)$/);
            const pwInnerMatch = b.candKey.match(/_pw_pi_(\d+)_(-?\d+)_(L|R)$/);
            const boundaries = this.piecewiseBoundaries;
            const nB = boundaries.length;
            if (pwStdMatch) {
              const bIdx = parseInt(pwStdMatch[1], 10);
              if (bIdx >= 0 && bIdx < nB) {
                const bVal = boundaries[bIdx];
                const evalY = this.engine.evaluatePipeline(g, bVal);
                if (!isNaN(evalY) && isFinite(evalY)) {
                  item.sourceX = bVal;
                  item.sourceY = evalY;
                }
              }
            } else if (pwSeamMatch && this.isPiecewisePeriodic && nB >= 2) {
              const k = parseInt(pwSeamMatch[1], 10);
              const side = pwSeamMatch[2];
              const b0 = boundaries[0];
              const bLast = boundaries[nB - 1];
              const T = bLast - b0;
              const q = this.periodicStepY || 0;
              if (T > 1e-4) {
                const seamX = b0 + k * T;
                const baseEval = this.engine.evaluatePipeline(g, side === 'L' ? bLast : b0);
                if (!isNaN(baseEval) && isFinite(baseEval)) {
                  item.sourceX = seamX;
                  item.sourceY = baseEval + (side === 'L' ? (k - 1) * q : k * q);
                }
              }
            } else if (pwInnerMatch && this.isPiecewisePeriodic && nB >= 2) {
              const i = parseInt(pwInnerMatch[1], 10);
              const k = parseInt(pwInnerMatch[2], 10);
              const b0 = boundaries[0];
              const bLast = boundaries[nB - 1];
              const T = bLast - b0;
              const q = this.periodicStepY || 0;
              if (T > 1e-4 && i >= 1 && i < nB - 1) {
                const bi = boundaries[i];
                const baseEval = this.engine.evaluatePipeline(g, bi);
                if (!isNaN(baseEval) && isFinite(baseEval)) {
                  item.sourceX = bi + k * T;
                  item.sourceY = baseEval + k * q;
                }
              }
            }
          }
        } else if (b.name === 'y절편' || b.candKey.includes('_yint_')) {
          if (isGeom && g.type === 'geom_circle' && g.handles && g.handles.length >= 2) {
            const cp = this.engine.getHandleWorldPos(g, g.handles[0]);
            const rp = this.engine.getHandleWorldPos(g, g.handles[1]);
            const rad = Math.hypot(rp.x - cp.x, rp.y - cp.y);
            if (Math.abs(cp.x) <= rad + 1e-7) {
              const dy = Math.sqrt(Math.max(0, rad * rad - cp.x * cp.x));
              const yA = cp.y - dy;
              const yB = cp.y + dy;
              item.sourceX = 0;
              item.sourceY = (Math.abs(yA - item.sourceY) <= Math.abs(yB - item.sourceY)) ? yA : yB;
            }
          } else if (isGeom && g.handles && g.handles.length >= 3) {
            const verts = g.handles.map(h => this.engine.getHandleWorldPos(g, h));
            let bestY = null;
            let bestD = Infinity;
            for (let k = 0; k < verts.length; k++) {
              const va = verts[k];
              const vb = verts[(k + 1) % verts.length];
              if (((va.x <= 0 && vb.x >= 0) || (va.x >= 0 && vb.x <= 0)) && Math.abs(vb.x - va.x) > 1e-7) {
                const t0 = (0 - va.x) / (vb.x - va.x);
                if (t0 >= -1e-6 && t0 <= 1 + 1e-6) {
                  const ry = va.y + t0 * (vb.y - va.y);
                  const d = Math.abs(ry - item.sourceY);
                  if (d < bestD) { bestD = d; bestY = ry; }
                }
              }
            }
            if (bestY !== null) { item.sourceX = 0; item.sourceY = bestY; }
          } else if (isDegenerateVerticalLinear && isTrans) {
            item.sourceX = 0;
            item.sourceY = this.engine.getHandleWorldPos(g, g.handles[0]).y;
          } else if (isTrans) {
            const nG = { ...g, isTransposedYX: false };
            const yRoots = this.engine.findFunctionIntersections(nG, null, { xmin: item.sourceY - 30, xmax: item.sourceY + 30 }, null, isFastDrag) || [];
            if (yRoots.length > 0) {
              let best = yRoots[0];
              let bestDist = Math.abs(best.x - item.sourceY);
              for (let rIdx = 1; rIdx < yRoots.length; rIdx++) {
                const d = Math.abs(yRoots[rIdx].x - item.sourceY);
                if (d < bestDist) { bestDist = d; best = yRoots[rIdx]; }
              }
              item.sourceX = 0;
              item.sourceY = best.x;
            }
          } else {
            const y0 = this.evaluateGraphAtForScreen(g, gIdx, 0);
            if (!isNaN(y0) && isFinite(y0)) {
              item.sourceX = 0;
              item.sourceY = y0;
            }
          }
        }
      }
      // (B) 절편인 경우
      else if (b.type === 'candidate' && b.name === 'y절편') {
        if (isTrans) {
          const nG = { ...g, isTransposedYX: false };
          const yRoots = this.engine.findFunctionIntersections(nG, null, { xmin: item.sourceY - 30, xmax: item.sourceY + 30 }, null, isFastDrag) || [];
          if (yRoots.length > 0) {
            let best = yRoots[0];
            let bestDist = Math.abs(best.x - item.sourceY);
            for (let rIdx = 1; rIdx < yRoots.length; rIdx++) {
              const d = Math.abs(yRoots[rIdx].x - item.sourceY);
              if (d < bestDist) { bestDist = d; best = yRoots[rIdx]; }
            }
            item.sourceX = 0;
            item.sourceY = best.x;
          }
        } else {
          const y0 = this.evaluateGraphAtForScreen(g, gIdx, 0);
          if (!isNaN(y0) && isFinite(y0)) {
            item.sourceX = 0;
            item.sourceY = y0;
          }
        }
      }
      // (C) 평면도형(원 둘레·다각형 변)·수직/수평 직선·일반 곡선 위의 임의 점 동적 추적
      else if (b.type === 'geom_circle_pt' && g.type === 'geom_circle' && g.handles && g.handles.length >= 2) {
        const cp = this.engine.getHandleWorldPos(g, g.handles[0]);
        const rp = this.engine.getHandleWorldPos(g, g.handles[1]);
        const rad = Math.hypot(rp.x - cp.x, rp.y - cp.y);
        const ang = (typeof b.anchorAngle === 'number') ? b.anchorAngle : Math.atan2(item.sourceY - cp.y, item.sourceX - cp.x);
        if (rad > 1e-4 && isFinite(rad)) {
          item.sourceX = cp.x + rad * Math.cos(ang);
          item.sourceY = cp.y + rad * Math.sin(ang);
        }
      }
      else if (b.type === 'geom_edge' && (g.type === 'geom_triangle' || g.type === 'geom_quad') && g.handles && g.handles.length >= 3) {
        const nV = g.handles.length;
        const k = ((typeof b.edgeIdx === 'number' ? b.edgeIdx : 0) % nV + nV) % nV;
        const tProj = (typeof b.edgeT === 'number') ? Math.max(0, Math.min(1, b.edgeT)) : 0.5;
        const va = this.engine.getHandleWorldPos(g, g.handles[k]);
        const vb = this.engine.getHandleWorldPos(g, g.handles[(k + 1) % nV]);
        item.sourceX = va.x + tProj * (vb.x - va.x);
        item.sourceY = va.y + tProj * (vb.y - va.y);
      }
      else if (b.type === 'vert_line' && g.handles && g.handles.length >= 1) {
        const wp0 = this.engine.getHandleWorldPos(g, g.handles[0]);
        item.sourceX = wp0.x;
        if (typeof b.anchorY === 'number') item.sourceY = b.anchorY;
      }
      else if (b.type === 'horiz_line' && g.handles && g.handles.length >= 1) {
        const wp0 = this.engine.getHandleWorldPos(g, g.handles[0]);
        item.sourceY = wp0.y;
        if (typeof b.anchorX === 'number') item.sourceX = b.anchorX;
      }
      else if (b.type === 'curve') {
        if (typeof b.anchorBaseX !== 'number') {
          const legacyWorldParam = isTrans
            ? item.sourceY
            : (typeof b.anchorX === 'number' ? b.anchorX : item.sourceX);
          b.anchorBaseX = this.engine.worldXToBaseX(g, legacyWorldParam);
        }
        const newX = mapInnerX(b.anchorBaseX);
        const evalY = evalParam(newX);
        if (!isNaN(evalY) && isFinite(evalY)) {
          assignTrackedPos(newX, evalY);
        }
      }
    });
    try {
      Object.defineProperty(this.dropLines, '_lastTrackSig', {
        value: trackSig,
        writable: true,
        configurable: true,
        enumerable: false
      });
    } catch (_) {
      this.dropLines._lastTrackSig = trackSig;
    }
  }

  addDropLineAtPoint(x, y, target = null) {
    const allowX = this.showXAxis !== false;
    const allowY = this.showYAxis !== false;
    if (!allowX && !allowY) return null;

    const existing = this.dropLines.find(dl => Math.hypot(dl.sourceX - x, dl.sourceY - y) < 0.001);
    if (existing) {
      if ((allowX && !existing.showX) || (allowY && !existing.showY)) {
        this.pushHistoryState();
        if (allowX) existing.showX = true;
        if (allowY) existing.showY = true;
        this.render();
        this.showToast('📍 보조 수선 복원 완료');
        return existing;
      }
      this.showToast('ℹ️ 이미 해당 위치에 보조 수선이 있습니다.');
      return existing;
    }

    this.pushHistoryState();
    const boundGraph = (target && target.layerId && Array.isArray(this.graphs))
      ? this.graphs.find(gr => gr && gr.id === target.layerId)
      : null;
    const anchorParam = (boundGraph && boundGraph.isTransposedYX) ? y : x;
    const item = {
      id: 'dl_' + Date.now() + '_' + Math.random().toString(36).substr(2, 4),
      sourceX: x,
      sourceY: y,
      showX: allowX,
      showY: allowY,
      labelX: '', // 대표님 기획: 수선 그리기 시 기본 좌표 라벨 숨김 (깔끔한 수선만 표시)
      labelY: '',
      style: this.dropLineStyle || 'dashed',
      binding: target ? {
        type: target.type || (target.handleIndex !== null && target.handleIndex !== undefined ? 'candidate' : 'curve'),
        layerId: target.layerId,
        layerIds: target.layerIds || (target.layerId ? [target.layerId] : []),
        isIntersection: Boolean(target.isIntersection || target.name === '교점'),
        handleIndex: target.handleIndex,
        name: target.name,
        candKey: target.candKey,
        anchorX: anchorParam,
        anchorBaseX: (boundGraph && this.engine)
          ? this.engine.worldXToBaseX(boundGraph, anchorParam)
          : anchorParam,
        anchorY: y,
        edgeIdx: target.edgeIdx,
        edgeT: target.edgeT,
        anchorAngle: target.anchorAngle
      } : null
    };
    this.dropLines.push(item);
    this.render();
    const toastMsg = (allowX && allowY)
      ? '📍 x·y축 보조 수선 생성 완료'
      : (allowX ? '📍 x축 보조 수선 생성 완료' : '📍 y축 보조 수선 생성 완료');
    this.showToast(toastMsg);
    return item;
  }

  removeDropLine(id, which) {
    const item = this.dropLines.find(dl => dl.id === id);
    if (!item) return;
    this.pushHistoryState();
    if (which === 'x') item.showX = false;
    if (which === 'y') item.showY = false;
    if ((!item.showX || this.showXAxis === false) && (!item.showY || this.showYAxis === false)) {
      this.dropLines = this.dropLines.filter(dl => dl.id !== id);
    }
    this.render();
    this.showToast('✂️ 수선 삭제 완료');
  }

  clearAllDropLines() {
    if (!this.dropLines || this.dropLines.length === 0) return;
    this.pushHistoryState();
    this.dropLines = [];
    this.render();
    this.showToast('🗑️ 보조 수선 전체 삭제 완료');
  }

  hitTestScissors(screenPos, isTouch = false) {
    if (!screenPos) return null;
    const isPip = Boolean(this._isRenderingGraphSnapshot);
    let list = (Array.isArray(this.renderedScissors) && this.renderedScissors.length > 0)
      ? this.renderedScissors
      : null;

    // 🌟 [아이패드 창모드 가위 터치 100% 보장]:
    // bakePipGraphCardToImg 등 오프스크린 스냅샷 렌더링 직후나 초기 상태에서 renderedScissors 캐시가 비어 있더라도,
    // 현재 dropLines에서 직접 가위 좌표((S + Fx)/2, (S + Fy)/2)를 즉시 산출하여 판정 누락을 원천 차단!
    if (!list && this.isDropLineMode && Array.isArray(this.dropLines) && this.dropLines.length > 0) {
      this.updateDropLinesTracking();
      list = [];
      const baseR = isPip ? 8.0 : 9.0;
      const allowX = this.showXAxis !== false;
      const allowY = this.showYAxis !== false;
      for (const item of this.dropLines) {
        if (!item || (!item.showX && !item.showY)) continue;
        const S = this.mathToScreen(item.sourceX, item.sourceY);
        if (item.showX && allowX) {
          const Fx = this.mathToScreen(item.sourceX, 0);
          list.push({ id: item.id, which: 'x', x: (S.x + Fx.x) / 2, y: (S.y + Fx.y) / 2, r: baseR });
        }
        if (item.showY && allowY) {
          const Fy = this.mathToScreen(0, item.sourceY);
          list.push({ id: item.id, which: 'y', x: (S.x + Fy.x) / 2, y: (S.y + Fy.y) / 2, r: baseR });
        }
      }
      this.renderedScissors = list;
    }
    if (!list || list.length === 0) return null;

    const hitPad = isTouch ? 11.0 : 4.5;
    let best = null;
    let bestDist = Infinity;
    for (const s of list) {
      const d = Math.hypot(s.x - screenPos.x, s.y - screenPos.y);
      const maxR = (typeof s.r === 'number' ? s.r : (isPip ? 8.0 : 9.0)) + hitPad;
      if (d <= maxR && d < bestDist) {
        bestDist = d;
        best = s;
      }
    }
    return best;
  }

  hitTestDropLineLabel(screenPos) {
    if (!this.renderedDropLineLabels || this.renderedDropLineLabels.length === 0) return null;
    for (const lb of this.renderedDropLineLabels) {
      const b = lb.box;
      if (screenPos.x >= b.x && screenPos.x <= b.x + b.w &&
        screenPos.y >= b.y && screenPos.y <= b.y + b.h) {
        return lb;
      }
    }
    return null;
  }

  startEditingDropLineLabel(id, which, screenPos, currentText) {
    this.activeEditingLabel = { id, which };
    if (!this.dropLineInputEl) {
      this.dropLineInputEl = document.getElementById('dropLineLabelInput');
    }
    if (!this.dropLineInputEl) return;
    const input = this.dropLineInputEl;
    input.value = currentText || '';
    input.style.left = `${screenPos.x}px`;
    input.style.top = `${screenPos.y}px`;
    input.style.display = 'block';
    input.focus();
    input.select();
  }

  commitEditingDropLineLabel() {
    if (!this.activeEditingLabel) return;
    const { id, which } = this.activeEditingLabel;
    const input = this.dropLineInputEl;
    const raw = (input ? input.value : '').trim();
    const clean = this.sanitizeMathLabel(raw);
    const item = this.dropLines.find(dl => dl.id === id);
    if (item) {
      const curVal = which === 'x' ? item.labelX : item.labelY;
      if (curVal !== clean) {
        this.pushHistoryState();
        if (which === 'x') item.labelX = clean;
        else if (which === 'y') item.labelY = clean;
      }
    }
    this.activeEditingLabel = null;
    if (input) {
      if (typeof input.blur === 'function' && document.activeElement === input) input.blur();
      input.style.display = 'none';
    }
    this.render();
  }

  cancelEditingDropLineLabel() {
    this.activeEditingLabel = null;
    if (this.dropLineInputEl) {
      if (typeof this.dropLineInputEl.blur === 'function' && document.activeElement === this.dropLineInputEl) this.dropLineInputEl.blur();
      this.dropLineInputEl.style.display = 'none';
    }
    this.render();
  }

  drawDropLines(ctx, isExport = false) {
    // 🌟 [핵심 버그 수정]: bakePipGraphCardToImg 등에서 isExport = true로 호출될 때
    // 기존 화면에 렌더링된 가위 히트박스(this.renderedScissors)를 빈 배열([])로 덮어써서
    // 아이패드(무호버 환경)에서 0.26초 뒤 가위 터치가 먹통이 되던 현상을 원천 차단!
    if (!isExport) {
      this.renderedScissors = [];
      this.renderedDropLineLabels = [];
    }
    if (!this.dropLines) this.dropLines = [];

    // [📍 그래프 변형/이동 시 수선 위치 실시간 동적 추적]
    this.updateDropLinesTracking();

    const curTheme = this.canvasThemes[this.currentThemeKey] || this.canvasThemes.dark_charcoal;
    const isTransparentExport = Boolean(isExport && this.exportTransparent);
    const isLight = curTheme.isLight || this.isMonochromeMode || isTransparentExport;

    // 수선 선 및 텍스트 색상 (교재 출판용 최고급 시인성)
    const lineColor = this.isMonochromeMode ? '#000000' : (isLight ? 'rgba(30, 41, 59, 0.88)' : 'rgba(241, 245, 249, 0.82)');
    const textColor = this.isMonochromeMode ? '#000000' : (isLight ? '#0f172a' : '#f8fafc');
    const scissorsBg = isLight ? 'rgba(255, 255, 255, 0.95)' : 'rgba(15, 23, 42, 0.92)';
    const scissorsBorder = isLight ? 'rgba(0, 0, 0, 0.2)' : 'rgba(255, 255, 255, 0.25)';

    // 폰트 스택 매핑
    let fontFam = "'STIX Two Text', 'Times New Roman', 'Cambria Math', serif";
    if (this.dropLineFontFamily === 'pretendard') {
      fontFam = "'Pretendard', -apple-system, BlinkMacSystemFont, sans-serif";
    } else if (this.dropLineFontFamily === 'batang') {
      fontFam = "'KoPubWorld Batang', 'Batang', serif";
    }
    const isPip = Boolean(this._isRenderingGraphSnapshot);
    const pipScale = isPip ? 0.78 : 1.0;
    const zDropRatio = Math.max(0.45, Math.min(2.2, this.zoomLevel || 1.0)) * pipScale;
    const fontSize = Math.max(7.5, Math.round((this.dropLineFontSize || 15) * zDropRatio * 10) / 10);
    const dropPad = Math.max(3, Math.round(7 * zDropRatio));
    const dropHaloLw = Math.max(2, Math.min(4.5, 3.5 * zDropRatio));
    const dlLw = isPip ? 1.1 : 1.35;
    const dlDash = isPip ? [3, 3] : [4, 4];

    ctx.save();

    const allowX = this.showXAxis !== false;
    const allowY = this.showYAxis !== false;
    if (!allowX && !allowY) {
      ctx.restore();
      return;
    }

    // 1. 각 수선 및 라벨 그리기
    this.dropLines.forEach(item => {
      const effShowX = Boolean(item.showX && allowX);
      const effShowY = Boolean(item.showY && allowY);
      if (!effShowX && !effShowY) return;

      const S = this.mathToScreen(item.sourceX, item.sourceY);
      const Fx = this.mathToScreen(item.sourceX, 0);
      const Fy = this.mathToScreen(0, item.sourceY);

      const isDashed = (item.style || this.dropLineStyle) !== 'solid';

      // (A) x축 수선: (x0, y0) -> (x0, 0)
      if (effShowX) {
        ctx.save();
        ctx.strokeStyle = lineColor;
        ctx.lineWidth = dlLw;
        if (isDashed) {
          ctx.setLineDash(dlDash);
        } else {
          ctx.setLineDash([]);
        }
        ctx.beginPath();
        ctx.moveTo(S.x, S.y);
        ctx.lineTo(Fx.x, Fx.y);
        ctx.stroke();
        ctx.restore();

        // x축 발 좌표 라벨
        if (item.labelX) {
          const isNum = /^[−\-]?\d+(\.\d+)?$/.test(item.labelX);
          ctx.font = `${isNum ? 'normal' : 'italic'} 500 ${fontSize}px ${fontFam}`;
          ctx.fillStyle = textColor;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'top';

          const labelYPos = Fx.y + dropPad;
          const haloColor = this.isMonochromeMode ? '#ffffff' : (curTheme.bg || (curTheme.isLight ? '#ffffff' : '#1e1e2e'));
          if (!isTransparentExport) {
            ctx.save();
            ctx.strokeStyle = haloColor;
            ctx.lineWidth = dropHaloLw;
            ctx.lineJoin = 'round';
            ctx.strokeText(item.labelX, Fx.x, labelYPos);
            ctx.restore();
          }
          ctx.fillText(item.labelX, Fx.x, labelYPos);

          const metrics = ctx.measureText(item.labelX);
          const textW = Math.max(14, metrics.width);
          const box = {
            x: Fx.x - textW / 2 - 4,
            y: labelYPos - 2,
            w: textW + 8,
            h: fontSize + 4
          };
          if (!isExport && Array.isArray(this.renderedDropLineLabels)) {
            this.renderedDropLineLabels.push({
              id: item.id,
              which: 'x',
              box,
              screenPos: { x: Fx.x, y: labelYPos + fontSize / 2 },
              currentText: item.labelX
            });
          }

          // 편집 모드 호버 하이라이트
          if (!isExport && this.dropLineHoverLabel && this.dropLineHoverLabel.id === item.id && this.dropLineHoverLabel.which === 'x') {
            ctx.save();
            ctx.fillStyle = 'rgba(0, 210, 211, 0.18)';
            ctx.strokeStyle = '#00d2d3';
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.roundRect(box.x, box.y, box.w, box.h, 3);
            ctx.fill();
            ctx.stroke();
            ctx.restore();
          }
        }

        // x축 수선 중간 가위(✂️) 버튼 (오직 수선 그리기 모드 활성화 시에만 노출, 모드 해제 및 내보내기/클린뷰 100% 생략)
        if (!isExport && !this.isCleanView && this.isDropLineMode) {
          const mx = (S.x + Fx.x) / 2;
          const my = (S.y + Fx.y) / 2;
          const isScissorsHover = this.dropLineHoverScissors && this.dropLineHoverScissors.id === item.id && this.dropLineHoverScissors.which === 'x';
          const r = isPip ? (isScissorsHover ? 8.8 : 7.2) : (isScissorsHover ? 11 : 9);

          ctx.save();
          ctx.beginPath();
          ctx.arc(mx, my, r, 0, Math.PI * 2);
          ctx.fillStyle = isScissorsHover ? 'rgba(255, 107, 107, 0.95)' : scissorsBg;
          ctx.fill();
          ctx.strokeStyle = isScissorsHover ? '#ff4757' : scissorsBorder;
          ctx.lineWidth = isScissorsHover ? 1.5 : 1;
          ctx.stroke();

          // 가위 아이콘 (순수 벡터 패스)
          const scSize = isPip ? (isScissorsHover ? 9.8 : 8.6) : (isScissorsHover ? 11.8 : 10.4);
          const scCol = isScissorsHover ? '#ffffff' : (isLight ? '#1e293b' : '#e2e8f0');
          const scScale = scSize / 24;
          ctx.save();
          ctx.translate(mx - 12 * scScale, my - 12 * scScale);
          ctx.scale(scScale, scScale);
          ctx.strokeStyle = scCol;
          ctx.lineWidth = isScissorsHover ? 2.1 : 1.95;
          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';
          ctx.beginPath();
          ctx.arc(6, 6, 3, 0, Math.PI * 2);
          ctx.moveTo(9, 18);
          ctx.arc(6, 18, 3, 0, Math.PI * 2);
          ctx.moveTo(20, 4);
          ctx.lineTo(8.12, 15.88);
          ctx.moveTo(14.47, 14.48);
          ctx.lineTo(20, 20);
          ctx.moveTo(8.12, 8.12);
          ctx.lineTo(12, 12);
          ctx.stroke();
          ctx.restore();
          ctx.restore();

          this.renderedScissors.push({ id: item.id, which: 'x', x: mx, y: my, r });
        }
      }

      // (B) y축 수선: (x0, y0) -> (0, y0)
      if (effShowY) {
        ctx.save();
        ctx.strokeStyle = lineColor;
        ctx.lineWidth = dlLw;
        if (isDashed) {
          ctx.setLineDash(dlDash);
        } else {
          ctx.setLineDash([]);
        }
        ctx.beginPath();
        ctx.moveTo(S.x, S.y);
        ctx.lineTo(Fy.x, Fy.y);
        ctx.stroke();
        ctx.restore();

        // y축 발 좌표 라벨
        if (item.labelY) {
          const isNum = /^[−\-]?\d+(\.\d+)?$/.test(item.labelY);
          ctx.font = `${isNum ? 'normal' : 'italic'} 500 ${fontSize}px ${fontFam}`;
          ctx.fillStyle = textColor;
          ctx.textAlign = 'right';
          ctx.textBaseline = 'middle';

          const labelXPos = Fy.x - dropPad;
          const haloColor = this.isMonochromeMode ? '#ffffff' : (curTheme.bg || (curTheme.isLight ? '#ffffff' : '#1e1e2e'));
          if (!isTransparentExport) {
            ctx.save();
            ctx.strokeStyle = haloColor;
            ctx.lineWidth = dropHaloLw;
            ctx.lineJoin = 'round';
            ctx.strokeText(item.labelY, labelXPos, Fy.y);
            ctx.restore();
          }
          ctx.fillText(item.labelY, labelXPos, Fy.y);

          const metrics = ctx.measureText(item.labelY);
          const textW = Math.max(14, metrics.width);
          const box = {
            x: labelXPos - textW - 4,
            y: Fy.y - fontSize / 2 - 2,
            w: textW + 8,
            h: fontSize + 4
          };
          if (!isExport && Array.isArray(this.renderedDropLineLabels)) {
            this.renderedDropLineLabels.push({
              id: item.id,
              which: 'y',
              box,
              screenPos: { x: labelXPos - textW / 2, y: Fy.y },
              currentText: item.labelY
            });
          }

          // 편집 모드 호버 하이라이트
          if (!isExport && this.dropLineHoverLabel && this.dropLineHoverLabel.id === item.id && this.dropLineHoverLabel.which === 'y') {
            ctx.save();
            ctx.fillStyle = 'rgba(0, 210, 211, 0.18)';
            ctx.strokeStyle = '#00d2d3';
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.roundRect(box.x, box.y, box.w, box.h, 3);
            ctx.fill();
            ctx.stroke();
            ctx.restore();
          }
        }

        // y축 수선 중간 가위(✂️) 버튼 (오직 수선 그리기 모드 활성화 시에만 노출, 모드 해제 및 내보내기/클린뷰 100% 생략)
        if (!isExport && !this.isCleanView && this.isDropLineMode) {
          const nx = (S.x + Fy.x) / 2;
          const ny = (S.y + Fy.y) / 2;
          const isScissorsHover = this.dropLineHoverScissors && this.dropLineHoverScissors.id === item.id && this.dropLineHoverScissors.which === 'y';
          const r = isPip ? (isScissorsHover ? 8.8 : 7.2) : (isScissorsHover ? 11 : 9);

          ctx.save();
          ctx.beginPath();
          ctx.arc(nx, ny, r, 0, Math.PI * 2);
          ctx.fillStyle = isScissorsHover ? 'rgba(255, 107, 107, 0.95)' : scissorsBg;
          ctx.fill();
          ctx.strokeStyle = isScissorsHover ? '#ff4757' : scissorsBorder;
          ctx.lineWidth = isScissorsHover ? 1.5 : 1;
          ctx.stroke();

          // 가위 아이콘 (순수 벡터 패스)
          const scSize = isPip ? (isScissorsHover ? 9.8 : 8.6) : (isScissorsHover ? 11.8 : 10.4);
          const scCol = isScissorsHover ? '#ffffff' : (isLight ? '#1e293b' : '#e2e8f0');
          const scScale = scSize / 24;
          ctx.save();
          ctx.translate(nx - 12 * scScale, ny - 12 * scScale);
          ctx.scale(scScale, scScale);
          ctx.strokeStyle = scCol;
          ctx.lineWidth = isScissorsHover ? 2.1 : 1.95;
          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';
          ctx.beginPath();
          ctx.arc(6, 6, 3, 0, Math.PI * 2);
          ctx.moveTo(9, 18);
          ctx.arc(6, 18, 3, 0, Math.PI * 2);
          ctx.moveTo(20, 4);
          ctx.lineTo(8.12, 15.88);
          ctx.moveTo(14.47, 14.48);
          ctx.lineTo(20, 20);
          ctx.moveTo(8.12, 8.12);
          ctx.lineTo(12, 12);
          ctx.stroke();
          ctx.restore();
          ctx.restore();

          this.renderedScissors.push({ id: item.id, which: 'y', x: nx, y: ny, r });
        }
      }

      // (C) 시작점 마커 (단정하고 깔끔한 포인트 점)
      if (effShowX || effShowY) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(S.x, S.y, isPip ? 2.0 : 2.5, 0, Math.PI * 2);
        ctx.fillStyle = lineColor;
        ctx.fill();
        ctx.restore();
      }
    });

    // 2. 자석 스냅 타겟 조준 링 & 십자선 (보조 수선 모드일 때만 표시)
    if (!isExport && this.isDropLineMode && this.dropLineHoverCandidate) {
      const cand = this.dropLineHoverCandidate;
      const cs = this.mathToScreen(cand.x, cand.y);
      const isFeature = cand.isCandidate !== false;
      const themeColor = isFeature ? '#00d2d3' : '#a29bfe';

      ctx.save();
      // 외부 원형 펄스 링
      ctx.beginPath();
      ctx.arc(cs.x, cs.y, isPip ? (isFeature ? 7 : 6) : (isFeature ? 9 : 8), 0, Math.PI * 2);
      ctx.strokeStyle = themeColor;
      ctx.lineWidth = isPip ? 1.5 : 1.8;
      ctx.shadowColor = themeColor;
      ctx.shadowBlur = isPip ? 5 : 8;
      ctx.stroke();

      // 내부 중심점
      ctx.beginPath();
      ctx.arc(cs.x, cs.y, isPip ? 2.1 : 2.8, 0, Math.PI * 2);
      ctx.fillStyle = '#ffffff';
      ctx.fill();

      // 특이점인 경우 정밀 스나이퍼 십자선 가이드
      if (isFeature) {
        const cOuter = isPip ? 10 : 13;
        const cInner = isPip ? 4 : 5;
        ctx.beginPath();
        ctx.moveTo(cs.x - cOuter, cs.y);
        ctx.lineTo(cs.x - cInner, cs.y);
        ctx.moveTo(cs.x + cInner, cs.y);
        ctx.lineTo(cs.x + cOuter, cs.y);
        ctx.moveTo(cs.x, cs.y - cOuter);
        ctx.lineTo(cs.x, cs.y - cInner);
        ctx.moveTo(cs.x, cs.y + cInner);
        ctx.lineTo(cs.x, cs.y + cOuter);
        ctx.strokeStyle = themeColor;
        ctx.lineWidth = isPip ? 1.0 : 1.2;
        ctx.stroke();
      }

      // 미니 정보 뱃지 (대표님 기획: 신속한 스케치를 위해 좌표 숫자는 제거하고 특이점/곡선점 명칭만 깔끔하게 노출)
      const badgeText = cand.name || (isFeature ? '특이점' : '곡선 점');
      ctx.font = isPip ? 'bold 9.5px system-ui, -apple-system, sans-serif' : 'bold 11px system-ui, -apple-system, sans-serif';
      const bW = ctx.measureText(badgeText).width + (isPip ? 11 : 14);
      const bH = isPip ? 17 : 20;
      const bX = cs.x + (isPip ? 9 : 12);
      const bY = cs.y - (isPip ? 20 : 24);

      const curTheme = this.canvasThemes[this.currentThemeKey] || this.canvasThemes.white_paper;
      const isLight = curTheme.isLight || this.isMonochromeMode;

      ctx.save();
      if (isLight) {
        ctx.shadowColor = 'rgba(0, 0, 0, 0.14)';
        ctx.shadowBlur = 5;
        ctx.shadowOffsetY = 1.5;
      }
      ctx.fillStyle = isLight ? 'rgba(255, 255, 255, 0.96)' : 'rgba(15, 23, 42, 0.9)';
      ctx.strokeStyle = isLight ? 'rgba(0, 0, 0, 0.16)' : themeColor;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(bX, bY, bW, bH, 4);
      ctx.fill();
      ctx.stroke();

      ctx.shadowColor = 'transparent';
      ctx.fillStyle = isLight ? '#1e293b' : themeColor;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(badgeText, bX + 6, bY + bH / 2);
      ctx.restore();
    }

    ctx.restore();
  }

  // ========================================================
  // [🔤 캔버스 자유 수식 텍스트 라벨 (함수 이름표 & 축 이름표) 엔진]
  // ========================================================

  toggleTextToolMode(forceState) {
    const nextTextMode = forceState !== undefined ? Boolean(forceState) : !this.isTextToolMode;
    if (this.isGraphCovered && !this._isRenderingGraphSnapshot && nextTextMode) {
      return;
    }
    this.isTextToolMode = nextTextMode;
    if (this.isTextToolMode && this.isPenDashed) {
      this.isPenDashed = false;
      if (typeof this.syncPenDashUI === 'function') this.syncPenDashUI();
    }
    if (this.isTextToolMode && (this.quickShapeMode || this._pendingArcEditStroke)) {
      if (typeof this.commitPendingArcEditStroke === 'function') {
        this.commitPendingArcEditStroke(true);
      }
      this.quickShapeMode = null;
      this._hoverShapeSnapAnchor = null;
      this._quickShapeHoverSuppressGate = null;
      if (typeof this._clearQuickShapeSnapPulse === 'function') {
        this._clearQuickShapeSnapPulse();
      }
      if (typeof this.syncQuickShapeUI === 'function') this.syncQuickShapeUI();
      if (typeof this.renderQuickShapeOverlay === 'function') this.renderQuickShapeOverlay();
    }
    if (this.isTextToolMode) {
      if (typeof this._clearMainLassoSelectionSilent === 'function') {
        this._clearMainLassoSelectionSilent();
      }
      if (typeof this.clearCardLassoSelection === 'function') {
        this.clearCardLassoSelection();
      }
    }
    const btn = document.getElementById('btnQuickText');
    if (btn) btn.classList.toggle('active', this.isTextToolMode);
    const container = this.canvas.parentElement;
    if (container) container.classList.toggle('text-tool-active', this.isTextToolMode);

    // 보조 수선 모드와 상호 배타적 정리
    if (this.isTextToolMode && this.isDropLineMode) {
      this.toggleDropLineMode(false);
    }
    if (typeof this.updateInkCursor === 'function') {
      this.updateInkCursor();
    }

    this.render();
    this.showToast(this.isTextToolMode ? '🔤 텍스트 도구 켜짐 (캔버스 클릭하여 이름표 추가)' : '🔤 텍스트 도구 꺼짐');
  }

  getCurrentMathUnitScale() {
    const h = this.screenHeight || window.innerHeight || 900;
    const effSpanY = Math.max(0.05, (this.ySpan || 5) / Math.max(0.05, this.zoomLevel || 1.0));
    return (h / 2) / effSpanY;
  }

  getEffectiveTextLabelFontSize(item) {
    const baseSize = (item && item.fontSize) ? item.fontSize : (this.textLabelFontSize || 16);
    if (!item) return baseSize;
    const curUnitScale = this.getCurrentMathUnitScale();
    if (!item.baseUnitScale || item.baseUnitScale <= 0) {
      item.baseUnitScale = curUnitScale;
    }
    const ratio = curUnitScale / item.baseUnitScale;
    return Math.max(4, Math.min(180, parseFloat((baseSize * ratio).toFixed(2))));
  }

  addTextLabel(mathX, mathY, defaultText = '', autoEdit = null) {
    this.pushHistoryState();
    const newId = 'txt_' + Date.now() + '_' + Math.random().toString(36).substr(2, 4);
    const cleanText = this.sanitizeMathLabel(defaultText);
    const item = {
      id: newId,
      mathX,
      mathY,
      text: cleanText,
      fontSize: this.textLabelFontSize || 16,
      baseUnitScale: this.getCurrentMathUnitScale(),
      color: null
    };
    this.textLabels.push(item);

    const shouldEdit = autoEdit !== null ? autoEdit : (!cleanText);
    if (shouldEdit) {
      const s = this.mathToScreen(mathX, mathY);
      this.startEditingTextLabel(newId, s);
    }
    this.render();
    return item;
  }

  removeTextLabel(id) {
    const idx = this.textLabels.findIndex(t => t.id === id);
    if (idx === -1) return;
    this.pushHistoryState();
    this.textLabels.splice(idx, 1);
    if (typeof this._reconcileMainLassoSelectionWithLiveObjects === 'function') {
      this._reconcileMainLassoSelectionWithLiveObjects();
    }
    this.render();
    this.showToast('🗑️ 텍스트 라벨 삭제 완료');
  }

  clearAllTextLabels() {
    if (!this.textLabels || this.textLabels.length === 0) return;
    this.pushHistoryState();
    this.textLabels = [];
    if (typeof this._reconcileMainLassoSelectionWithLiveObjects === 'function') {
      this._reconcileMainLassoSelectionWithLiveObjects();
    }
    this.render();
    this.showToast('🗑️ 모든 텍스트 라벨 삭제 완료');
  }

  startEditingTextLabel(id, screenPos) {
    this.activeEditingTextId = id;
    this.isTextEditingJustStarted = true;
    setTimeout(() => {
      this.isTextEditingJustStarted = false;
    }, 450);

    if (!this.canvasTextInputEl) {
      this.canvasTextInputEl = document.getElementById('canvasTextInput');
    }
    if (!this.canvasTextInputEl) return;
    const input = this.canvasTextInputEl;
    const item = this.textLabels.find(t => t.id === id);
    const fSize = item ? this.getEffectiveTextLabelFontSize(item) : (this.textLabelFontSize || 20);
    input.value = item ? item.text : '';
    input.style.fontSize = `${fSize}px`;
    input.style.left = `${screenPos.x}px`;
    input.style.top = `${screenPos.y}px`;
    input.style.display = 'block';
    input.focus();
    input.select();

    // 브라우저의 마우스 클릭 이벤트 사이클이 완전히 종료된 후에도 포커스 유지 보강
    setTimeout(() => {
      if (this.activeEditingTextId === id && input.style.display !== 'none') {
        input.focus();
        input.select();
      }
    }, 25);
  }

  commitEditingTextLabel() {
    if (!this.activeEditingTextId) return;
    this.isTextEditingJustStarted = false;
    const id = this.activeEditingTextId;
    const input = this.canvasTextInputEl;
    const raw = (input ? input.value : '').trim();
    const clean = this.sanitizeMathLabel(raw);
    const item = this.textLabels.find(t => t.id === id);

    if (item) {
      if (!clean) {
        // 내용이 빈칸이면 라벨 자동 삭제
        this.textLabels = this.textLabels.filter(t => t.id !== id);
      } else if (item.text !== clean) {
        this.pushHistoryState();
        item.text = clean;
      }
    }

    this.activeEditingTextId = null;
    if (input) {
      if (typeof input.blur === 'function' && document.activeElement === input) input.blur();
      input.style.display = 'none';
    }
    this.render();
  }

  cancelEditingTextLabel() {
    if (!this.activeEditingTextId) return;
    this.isTextEditingJustStarted = false;
    const id = this.activeEditingTextId;
    const item = this.textLabels.find(t => t.id === id);
    if (item && !item.text) {
      this.textLabels = this.textLabels.filter(t => t.id !== id);
    }
    this.activeEditingTextId = null;
    if (this.canvasTextInputEl) {
      if (typeof this.canvasTextInputEl.blur === 'function' && document.activeElement === this.canvasTextInputEl) this.canvasTextInputEl.blur();
      this.canvasTextInputEl.style.display = 'none';
    }
    this.render();
  }

  hitTestTextLabel(screenPos) {
    if (this.isGraphCovered) return null;
    if (!this.renderedTextLabels || this.renderedTextLabels.length === 0) return null;
    for (let i = this.renderedTextLabels.length - 1; i >= 0; i--) {
      const entry = this.renderedTextLabels[i];
      // 1. 우상단 ✕ 삭제 버튼 히트테스트 (실제 화면에 호버 배지가 노출 중일 때만 판정)
      const cb = entry.closeBox;
      if (cb && this.hoverTextLabelId === entry.id) {
        const d = Math.hypot(screenPos.x - cb.x, screenPos.y - cb.y);
        if (d <= cb.r + 4) {
          return { id: entry.id, isClose: true };
        }
      }
      // 2. 텍스트 바운딩 박스 히트테스트
      const b = entry.box;
      if (screenPos.x >= b.x && screenPos.x <= b.x + b.w &&
        screenPos.y >= b.y && screenPos.y <= b.y + b.h) {
        return { id: entry.id, item: entry.item, box: entry.box, screenPos: entry.screenPos, isClose: false };
      }
    }
    return null;
  }

  drawTextLabels(ctx, isExport = false) {
    if (!isExport) this.renderedTextLabels = [];
    if (!this.textLabels || this.textLabels.length === 0) return;

    const curTheme = this.canvasThemes[this.currentThemeKey] || this.canvasThemes.dark_charcoal;
    const isTransparentExport = Boolean(isExport && this.exportTransparent);
    const isLight = curTheme.isLight || this.isMonochromeMode || isTransparentExport;
    const defaultTextColor = this.isMonochromeMode ? '#000000' : (isLight ? '#0f172a' : '#f8fafc');
    const haloColor = this.isMonochromeMode ? '#ffffff' : (curTheme.bg || (curTheme.isLight ? '#ffffff' : '#1e1e2e'));

    let fontFam = "'STIX Two Text', 'Times New Roman', 'Cambria Math', serif";
    if (this.dropLineFontFamily === 'pretendard') fontFam = "'Pretendard', -apple-system, sans-serif";
    else if (this.dropLineFontFamily === 'batang') fontFam = "'KoPubWorld Batang', 'Batang', serif";

    ctx.save();

    this.textLabels.forEach(item => {
      if (!item.text && (isExport || item.id !== this.activeEditingTextId)) return;

      const s = this.mathToScreen(item.mathX, item.mathY);
      const baseSize = item.fontSize || this.textLabelFontSize || 16;
      const fSize = this.getEffectiveTextLabelFontSize(item);
      const scaleRatio = fSize / Math.max(1, baseSize);

      // 현재 인라인 편집 중인 텍스트는 실시간 화면에서만 캔버스 렌더링 생략 (내보내기 시에는 반드시 출력!)
      if (!isExport && item.id === this.activeEditingTextId) return;

      let resolvedColor = this.isMonochromeMode ? '#000000' : (item.color || defaultTextColor);
      const resolvedLow = String(resolvedColor || '').toLowerCase();
      if (!this.isMonochromeMode && isLight && (resolvedLow === '#ffffff' || resolvedLow === '#fff' || resolvedLow === '#f8fafc' || resolvedLow === '#f1f5f9')) {
        resolvedColor = '#0f172a';
      } else if (!this.isMonochromeMode && !isLight && !this.isScreenAnnotateMode && (resolvedLow === '#1e293b' || resolvedLow === '#0f172a' || resolvedLow === '#000000' || resolvedLow === '#222f3e' || resolvedLow === '#2d3436')) {
        resolvedColor = '#f8fafc';
      }

      ctx.save();
      ctx.font = `italic 500 ${fSize}px ${fontFam}`;
      ctx.fillStyle = resolvedColor;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';

      // 외곽 헤일로(Halo) 후 텍스트 출력으로 시인성 극대화 (투명 배경 내보내기 시에는 흰 테두리 잔상 방지)
      if (!isTransparentExport) {
        ctx.save();
        ctx.strokeStyle = haloColor;
        ctx.lineWidth = Math.max(2, Math.min(4.5, 3.2 * scaleRatio));
        ctx.lineJoin = 'round';
        ctx.strokeText(item.text, s.x, s.y);
        ctx.restore();
      }
      ctx.fillText(item.text, s.x, s.y);

      const metrics = ctx.measureText(item.text);
      const textW = Math.max(14 * scaleRatio, metrics.width);
      const pad = Math.max(4, Math.round(10 * Math.min(1.2, scaleRatio)));
      const box = {
        x: s.x - pad,
        y: s.y - fSize / 2 - pad,
        w: textW + pad * 2,
        h: fSize + pad * 2
      };
      const closeBox = {
        x: box.x + box.w + 5,
        y: box.y + 4,
        r: 7
      };

      // 편집 화면 호버 하이라이트 (스샷/내보내기/PiP 스냅샷 렌더링 시 100% 생략)
      if (!isExport && !this._isRenderingGraphSnapshot && !this.isCleanView && this.hoverTextLabelId === item.id) {
        ctx.save();
        ctx.strokeStyle = 'rgba(162, 155, 254, 0.7)';
        ctx.lineWidth = 1;
        ctx.setLineDash([3, 3]);
        ctx.strokeRect(box.x, box.y, box.w, box.h);

        // 귀여운 ✕ 삭제 배지
        ctx.setLineDash([]);
        ctx.beginPath();
        ctx.arc(closeBox.x, closeBox.y, closeBox.r, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(255, 107, 107, 0.9)';
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.font = '9px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('✕', closeBox.x, closeBox.y);
        ctx.restore();
      }

      if (!isExport) this.renderedTextLabels.push({
        id: item.id,
        item,
        box,
        closeBox,
        screenPos: s
      });

      ctx.restore();
    });

    ctx.restore();
  }

  getLinkedPartner(g) {
    if (!g || !g.linkedInverseId) return null;
    return this.graphs.find(other => other.id === g.linkedInverseId) || null;
  }

  findInverseCandidate(src) {
    if (!src) return null;
    const isGeom = typeof src.type === 'string' && src.type.startsWith('geom_');
    if (isGeom) {
      return this.graphs.find(other => other !== src && other.type === src.type && !other.linkedInverseId) || null;
    }
    const hasFoldedAbs = Boolean(
      src.isAbsolute ||
      src.frozenAbsolute ||
      (Array.isArray(src.transforms) && src.transforms.some(t => t && t.abs))
    );
    const pureInverseMap = {
      'exp_basic': 'log_basic',
      'log_basic': 'exp_basic',
      'rational_basic': 'rational_basic',
      '1st_linear': '1st_linear'
    };
    if (!src.isTransposedYX && !hasFoldedAbs && pureInverseMap[src.type]) {
      const targetType = pureInverseMap[src.type];
      const nativeCand = this.graphs.find(
        other => other !== src && other.type === targetType && !other.isTransposedYX && !other.linkedInverseId
      );
      if (nativeCand) return nativeCand;
    }
    return this.graphs.find(
      other => other !== src && other.type === src.type && Boolean(other.isTransposedYX) !== Boolean(src.isTransposedYX) && !other.linkedInverseId
    ) || null;
  }

  toggleInverseLink(idx = this.activeGraphIdx) {
    if (idx < 0 || idx >= this.graphs.length) return;
    const g = this.graphs[idx];
    this.pushHistoryState();

    if (g.linkedInverseId) {
      const partner = this.getLinkedPartner(g);
      if (partner) partner.linkedInverseId = null;
      g.linkedInverseId = null;
      this.showToast('🔓 y=x 대칭 연동이 해제되었습니다. 이제 두 그래프를 각자 독립적으로 조작할 수 있습니다.');
    } else {
      const candidate = this.findInverseCandidate(g);
      if (candidate) {
        if (!g.id) g.id = Date.now();
        if (!candidate.id) candidate.id = Date.now() + 1;
        g.linkedInverseId = candidate.id;
        candidate.linkedInverseId = g.id;
        const gName = this.meta[g.type]?.name || '그래프';
        const cName = this.meta[candidate.type]?.name || '대칭 그래프';
        this.showToast(`🔗 ${gName}와 ${cName}가 다시 y=x 대칭 연동되었습니다!`);
      } else {
        this.showToast('ℹ️ 연동할 대칭 그래프가 없습니다. [y=x (역함수)] 버튼으로 새로 생성하세요.');
      }
    }

    this.renderLayerList();
    this.syncControls();
    this.syncCurveContextBar();
    this.render();
    if ((this.isAudioRecording || this.isLiveBroadcasting) && !this._isApplyingAudioTimelineState && typeof this._recordAudioWorkspaceStateIfNeeded === 'function') {
      this._recordAudioWorkspaceStateIfNeeded(true);
    }
  }

  cloneInverseGraph() {
    if (!this.activeGraph) {
      this.showToast('ℹ️ y=x 대칭시킬 원본 그래프를 먼저 선택하세요.');
      return;
    }
    if (this.graphs.length >= 12) {
      this.showToast('⚠️ 그래프는 최대 12개까지 동시에 추가할 수 있습니다.');
      return;
    }

    const src = this.activeGraph;
    this.pushHistoryState();

    // 기존에 연결되어 있던 이전 대칭 파트너가 있다면 깔끔히 연결 해제
    if (src.linkedInverseId) {
      const prevPartner = this.getLinkedPartner(src);
      if (prevPartner) prevPartner.linkedInverseId = null;
      src.linkedInverseId = null;
    }

    const isGeom = typeof src.type === 'string' && src.type.startsWith('geom_');
    const hasFoldedAbs = Boolean(
      src.isAbsolute ||
      src.frozenAbsolute ||
      (Array.isArray(src.transforms) && src.transforms.some(t => t && t.abs))
    );
    const pureInverseMap = {
      'exp_basic': 'log_basic',
      'log_basic': 'exp_basic',
      'rational_basic': 'rational_basic',
      '1st_linear': '1st_linear'
    };

    const srcOx = (src.freezeOffset && typeof src.freezeOffset.x === 'number') ? src.freezeOffset.x : 0;
    const srcOy = (src.freezeOffset && typeof src.freezeOffset.y === 'number') ? src.freezeOffset.y : 0;

    let targetType = src.type;
    let nextTransposed = false;
    let newHandles;
    let newFreezeOffset;
    let newTransforms;
    let newFrozenInvertH;
    let newFrozenInvertV;

    if (isGeom || (!src.isTransposedYX && !hasFoldedAbs && pureInverseMap[src.type])) {
      // [그룹 1 & 2]: 순수 1:1 초등 역함수(일차·유리·지수↔로그) 및 평면도형(원·삼각형·사각형) -> 표준 좌표계 유지 & (x, y) ↔ (y, x) 스왑
      targetType = isGeom ? src.type : pureInverseMap[src.type];
      nextTransposed = false;
      newHandles = (src.handles || []).map(h => ({
        ...h,
        x: Number(h.y),
        y: Number(h.x)
      }));
      newFreezeOffset = { x: srcOy, y: srcOx };
      newTransforms = (src.transforms || []).map(t => ({
        offset: {
          x: (t.offset && typeof t.offset.y === 'number') ? t.offset.y : 0,
          y: (t.offset && typeof t.offset.x === 'number') ? t.offset.x : 0
        },
        invertV: Boolean(t.invertH),
        invertH: Boolean(t.invertV),
        abs: Boolean(t.abs)
      }));
      newFrozenInvertH = Boolean(src.frozenInvertV);
      newFrozenInvertV = Boolean(src.frozenInvertH);
    } else {
      // [그룹 3]: 이차·무리·삼차·사차·삼각·킬러·범용수식 및 |f(x)| 접힌 그래프 -> 좌표축 전치(isTransposedYX 토글) 100% 데칼코마니 미러링!
      targetType = src.type;
      nextTransposed = !Boolean(src.isTransposedYX);
      newHandles = (src.handles || []).map(h => ({
        ...h,
        x: Number(h.x),
        y: Number(h.y)
      }));
      newFreezeOffset = { x: srcOx, y: srcOy };
      newTransforms = (src.transforms || []).map(t => ({
        offset: {
          x: (t.offset && typeof t.offset.x === 'number') ? t.offset.x : 0,
          y: (t.offset && typeof t.offset.y === 'number') ? t.offset.y : 0
        },
        invertV: Boolean(t.invertV),
        invertH: Boolean(t.invertH),
        abs: Boolean(t.abs)
      }));
      newFrozenInvertH = Boolean(src.frozenInvertH);
      newFrozenInvertV = Boolean(src.frozenInvertV);
    }

    // 색상: 색상 고정 모드면 고정 색상, 자동 배색이면 지정된 순환 컬러 배정
    const autoSeq = (Array.isArray(this.colorPalette) && this.colorPalette.length > 0)
      ? this.colorPalette
      : ['#c74440', '#2d70b3', '#388c46', '#6042a6'];
    const nextColor = (this.graphColorMode === 'fixed' && this.fixedGraphColor)
      ? this.fixedGraphColor
      : autoSeq[this.graphs.length % autoSeq.length];

    if (!src.id) src.id = Date.now() - 1;
    const newId = Date.now() + Math.floor(Math.random() * 1000) + 1;

    const newGraph = {
      id: newId,
      type: targetType,
      category: this.meta[targetType]?.category || src.category,
      handles: newHandles,
      color: nextColor,
      lineWidth: src.lineWidth || 2.8,
      isTransposedYX: nextTransposed,
      isAbsolute: Boolean(src.isAbsolute),
      isAbsPristine: Boolean(src.isAbsPristine),
      customExpr: src.customExpr,
      shapeMode: isGeom ? (src.shapeMode || 'free') : 'free',
      originCenter: isGeom ? Boolean(src.originCenter) : false,
      isFrozen: Boolean(src.isFrozen),
      freezeOffset: newFreezeOffset,
      transforms: newTransforms,
      frozenInvertH: newFrozenInvertH,
      frozenInvertV: newFrozenInvertV,
      frozenAbsolute: Boolean(src.frozenAbsolute),
      isIndependent: Boolean(this.usePiecewise || nextTransposed),
      linkedInverseId: src.id
    };

    src.linkedInverseId = newId; // 원함수에도 역함수 ID 연동!

    this.graphs.push(newGraph);
    this.activeGraphIdx = this.graphs.length - 1;
    this.selectedHandleIdx = null;
    this.isCurveSelected = true;

    // y = x 대칭 기준선 자동 On!
    this.showInverseGuide = true;
    const chkInv = document.getElementById('chkInverseGuide');
    if (chkInv) chkInv.checked = true;

    this.syncControls();
    this.renderLayerList();
    this.renderFuncList();
    this.updateIntersections();
    this.render();
    if ((this.isAudioRecording || this.isLiveBroadcasting) && !this._isApplyingAudioTimelineState && typeof this._recordAudioWorkspaceStateIfNeeded === 'function') {
      this._recordAudioWorkspaceStateIfNeeded(true);
    }

    const srcName = this.meta[src.type]?.name || '그래프';
    const tgtName = this.meta[targetType]?.name || '역함수';
    if (src.type === '2nd_quadratic' && !src.isTransposedYX && !hasFoldedAbs) {
      this.showToast('🔄 이차함수의 y=x 대칭 그래프 생성! (💡 반쪽 역함수 쌍은 [무리함수]를 y=x 대칭시키면 완성됩니다)');
    } else if (isGeom) {
      this.showToast(`🔄 ${srcName}의 y=x 대칭 도형 복제 완료!`);
    } else if (!nextTransposed && targetType !== src.type) {
      this.showToast(`🔄 ${srcName}의 y=x 대칭 역함수 (${tgtName}) 생성 완료!`);
    } else {
      this.showToast(`🔄 ${srcName}의 y=x 대칭 그래프 생성 완료!`);
    }
  }


  // 🌟 [대표님 기획: 상단 중앙 초슬림 캡슐바 및 핵심 변환 엔진]
  reflectXAxis() {
    if (!this.activeGraph) return;
    this.pushHistoryState();
    this._applyGraphSymmetry(this.activeGraph, 'x');
    this.updateIntersections();
    this.showToast('↕️ x축 대칭 완료!');
    this.render();
    if ((this.isAudioRecording || this.isLiveBroadcasting) && !this._isApplyingAudioTimelineState && typeof this._recordAudioWorkspaceStateIfNeeded === 'function') {
      this._recordAudioWorkspaceStateIfNeeded(true);
    }
  }

  reflectYAxis() {
    if (!this.activeGraph) return;
    this.pushHistoryState();
    this._applyGraphSymmetry(this.activeGraph, 'y');
    this.updateIntersections();
    this.showToast('↔️ y축 대칭 완료!');
    this.render();
    if ((this.isAudioRecording || this.isLiveBroadcasting) && !this._isApplyingAudioTimelineState && typeof this._recordAudioWorkspaceStateIfNeeded === 'function') {
      this._recordAudioWorkspaceStateIfNeeded(true);
    }
  }

  reflectOrigin() {
    if (!this.activeGraph) return;
    this.pushHistoryState();
    this._applyGraphSymmetry(this.activeGraph, 'origin');
    this.updateIntersections();
    this.showToast('🎯 원점 대칭 완료!');
    this.render();
    if ((this.isAudioRecording || this.isLiveBroadcasting) && !this._isApplyingAudioTimelineState && typeof this._recordAudioWorkspaceStateIfNeeded === 'function') {
      this._recordAudioWorkspaceStateIfNeeded(true);
    }
  }

  toggleAbsolute() {
    if (!this.activeGraph) {
      this.showToast('ℹ️ 절댓값을 적용할 그래프를 먼저 선택하세요.');
      return;
    }
    const g = this.activeGraph;
    if (typeof g.type === 'string' && g.type.startsWith('geom_')) return;
    this.pushHistoryState();
    const msg = this._applyGraphToggleAbsolute(g);
    this.syncControls();
    this.syncCurveContextBar();
    this.renderLayerList();
    this.updateIntersections();
    this.render();
    if ((this.isAudioRecording || this.isLiveBroadcasting) && !this._isApplyingAudioTimelineState && typeof this._recordAudioWorkspaceStateIfNeeded === 'function') {
      this._recordAudioWorkspaceStateIfNeeded(true);
    }
    if (msg) this.showToast(msg);
  }


  // 🌟 [대표님 기획: 교재 캡처영역 프레임 원터치 토글 (저장 전 확인용)]
  toggleViewfinder(forceVal = null) {
    const nextVal = (forceVal !== null) ? Boolean(forceVal) : !this.useViewfinder;
    this.useViewfinder = nextVal;

    const btnRail = document.getElementById('btnRailToggleVf');
    if (btnRail) btnRail.classList.toggle('active', this.useViewfinder);

    const chkVf = document.getElementById('chkVf');
    if (chkVf) chkVf.checked = this.useViewfinder;

    // 캡처 프레임을 켤 때는 칠판 시야를 가리지 않도록 서랍 자동 닫기!
    if (this.useViewfinder && typeof this.closeDrawer === 'function' && !this.isDrawerCollapsed) {
      this.closeDrawer();
    }

    this.showToast(this.useViewfinder
      ? '📷 교재 캡처 프레임 켜짐 (모서리를 드래그하여 조절하세요)'
      : '📷 교재 캡처 프레임 숨김 (전체 화면 캡처 모드)');
    this.render();
  }

  closeCurveContextSubPopovers() {
    const symPop = document.getElementById('ctxSymmetryPopover');
    const absPop = document.getElementById('ctxAbsPopover');
    const btnSymMenu = document.getElementById('ctxBtnSymmetryMenu');
    const wasOpen = Boolean((symPop && symPop.style.display !== 'none') || (absPop && absPop.style.display !== 'none'));
    if (symPop) symPop.style.display = 'none';
    if (absPop) absPop.style.display = 'none';
    if (btnSymMenu) btnSymMenu.classList.remove('active');
    if (wasOpen && (this.isAudioRecording || this.isLiveBroadcasting) && !this._isApplyingAudioTimelineState && typeof this._recordAudioWorkspaceStateIfNeeded === 'function') {
      this._recordAudioWorkspaceStateIfNeeded(true);
    }
  }

  initCurveContextBar() {
    this.curveContextBar = document.getElementById('curveContextBar');
    if (!this.curveContextBar) return;

    const btnSymMenu = document.getElementById('ctxBtnSymmetryMenu');
    const symPop = document.getElementById('ctxSymmetryPopover');
    const btnAbsMenu = document.getElementById('ctxBtnAbsMenu');
    const absPop = document.getElementById('ctxAbsPopover');

    const bindCtxBtn = (btnEl, fn) => {
      if (!btnEl) return;
      if (typeof this.bindRepeatableStepButton === 'function') {
        this.bindRepeatableStepButton(btnEl, fn, { minIntervalMs: 220 });
      } else {
        btnEl.onclick = fn;
      }
    };

    if (btnSymMenu && symPop) {
      bindCtxBtn(btnSymMenu, (e) => {
        if (e && e.stopPropagation) e.stopPropagation();
        const isOpen = symPop.style.display !== 'none';
        this.closeCurveContextSubPopovers();
        if (!isOpen) {
          symPop.style.display = 'flex';
          btnSymMenu.classList.add('active');
          if ((this.isAudioRecording || this.isLiveBroadcasting) && typeof this._recordAudioWorkspaceStateIfNeeded === 'function') {
            this._recordAudioWorkspaceStateIfNeeded(true);
          }
        }
      });
    }

    if (btnAbsMenu && absPop) {
      bindCtxBtn(btnAbsMenu, (e) => {
        if (e && e.stopPropagation) e.stopPropagation();
        const isOpen = absPop.style.display !== 'none';
        this.closeCurveContextSubPopovers();
        if (!isOpen) {
          absPop.style.display = 'flex';
          if ((this.isAudioRecording || this.isLiveBroadcasting) && typeof this._recordAudioWorkspaceStateIfNeeded === 'function') {
            this._recordAudioWorkspaceStateIfNeeded(true);
          }
        }
      });
    }

    if (!this._boundCurveCtxPopoverDismiss) {
      this._boundCurveCtxPopoverDismiss = (e) => {
        if (!this.curveContextBar || this.curveContextBar.style.display === 'none') return;
        if (!this.curveContextBar.contains(e.target)) {
          this.closeCurveContextSubPopovers();
        }
      };
      document.addEventListener('pointerdown', this._boundCurveCtxPopoverDismiss);
    }

    const btnInvertV = document.getElementById('ctxBtnInvertV');
    bindCtxBtn(btnInvertV, () => {
      this.closeCurveContextSubPopovers();
      this.reflectXAxis();
    });

    const btnInvertH = document.getElementById('ctxBtnInvertH');
    bindCtxBtn(btnInvertH, () => {
      this.closeCurveContextSubPopovers();
      this.reflectYAxis();
    });

    const btnInvertOrigin = document.getElementById('ctxBtnInvertOrigin');
    bindCtxBtn(btnInvertOrigin, () => {
      this.closeCurveContextSubPopovers();
      this.reflectOrigin();
    });

    const btnInverse = document.getElementById('ctxBtnInverse');
    bindCtxBtn(btnInverse, () => {
      this.closeCurveContextSubPopovers();
      this.cloneInverseGraph();
    });

    const btnToggleLink = document.getElementById('ctxBtnToggleLink');
    bindCtxBtn(btnToggleLink, () => {
      this.closeCurveContextSubPopovers();
      this.toggleInverseLink();
    });

    const btnToggleAbs = document.getElementById('ctxBtnToggleAbs');
    bindCtxBtn(btnToggleAbs, () => {
      this.closeCurveContextSubPopovers();
      this.toggleAbsolute();
    });

    const btnDuplicate = document.getElementById('ctxBtnDuplicate');
    bindCtxBtn(btnDuplicate, () => {
      this.closeCurveContextSubPopovers();
      this.duplicateGraph();
    });

    const btnResetFz = document.getElementById('ctxBtnResetFz');
    bindCtxBtn(btnResetFz, () => {
      this.closeCurveContextSubPopovers();
      if (!this.activeGraph) return;
      this.pushHistoryState();
      this.activeGraph.freezeOffset = { x: 0, y: 0 };
      this.activeGraph.transforms = [];
      const partner = this.getLinkedPartner(this.activeGraph);
      if (partner) {
        partner.freezeOffset = { x: 0, y: 0 };
        partner.transforms = [];
      }
      this.syncControls();
      this.showToast('↺ 곡선 위치가 초기화되었습니다.');
      this.render();
      if ((this.isAudioRecording || this.isLiveBroadcasting) && !this._isApplyingAudioTimelineState && typeof this._recordAudioWorkspaceStateIfNeeded === 'function') {
        this._recordAudioWorkspaceStateIfNeeded(true);
      }
    });

    const btnDelete = document.getElementById('ctxBtnDelete');
    bindCtxBtn(btnDelete, () => {
      this.closeCurveContextSubPopovers();
      if (this.activeGraphIdx >= 0) {
        const targetIdx = this.activeGraphIdx;
        this.isCurveSelected = false;
        this.selectedHandleIdx = null;
        if (this.canvas && this.canvas.classList) {
          this.canvas.classList.remove('is-hover-curve-handle', 'is-hover-selection');
        }
        this.removeGraph(targetIdx);
        if ((this.isAudioRecording || this.isLiveBroadcasting) && !this._isApplyingAudioTimelineState && typeof this._recordAudioWorkspaceStateIfNeeded === 'function') {
          this._recordAudioWorkspaceStateIfNeeded(true);
        }
      }
    });

    const btnClose = document.getElementById('ctxBtnClose');
    bindCtxBtn(btnClose, () => {
      this.closeCurveContextSubPopovers();
      this.isCurveSelected = false;
      this.selectedHandleIdx = null;
      if (this.canvas && this.canvas.classList) {
        this.canvas.classList.remove('is-hover-curve-handle', 'is-hover-selection');
      }
      this.renderLayerList();
      this.syncCurveContextBar();
      this.render();
      if ((this.isAudioRecording || this.isLiveBroadcasting) && !this._isApplyingAudioTimelineState && typeof this._recordAudioWorkspaceStateIfNeeded === 'function') {
        this._recordAudioWorkspaceStateIfNeeded(true);
      }
    });
  }

  syncCurveContextBar() {
    if (!this.curveContextBar && typeof document !== 'undefined') {
      this.curveContextBar = document.getElementById('curveContextBar');
    }
    if (
      (this.isPanning || this.isBoardPanning || this._pinchState || this._isZoomAnimating || this._isWheelZooming) &&
      this.curveContextBar &&
      this.curveContextBar.style.display === 'none' &&
      (this.isGraphCovered || !this.isCurveSelected)
    ) {
      return;
    }
    this._syncLineWidthSliderUI();
    if (document.body.classList.contains('viewer-graph-touch-mode')) {
      if (typeof this._renderViewerGraphCurveChips === 'function') {
        this._renderViewerGraphCurveChips();
      }
      if (this.curveContextBar) this.curveContextBar.style.display = 'none';
      return;
    }
    if (!this.curveContextBar) {
      this.curveContextBar = document.getElementById('curveContextBar');
    }
    if (!this.curveContextBar) return;

    // 🌟 [대표님 긴급 해결: 꾸욱 누르고 있는 동안(Down/Hold/Drag)에는 상단 캡슐 바가 절대 위에서 내려오지 않음] 🌟
    const shouldShow = Boolean(
      !this.isGraphCovered &&
      !this.isGraphSnapMode &&
      !this.isPointerDownOnCanvas &&
      this.isCurveSelected &&
      this.activeGraph &&
      (!this.isInkMode || this.activeInkTool === 'select' || this.activeInkTool === 'lasso')
    );

    if (!shouldShow) {
      const wasVisible = (this.curveContextBar.style.display !== 'none');
      this.closeCurveContextSubPopovers();
      this.curveContextBar.style.display = 'none';
      if (wasVisible && (this.isAudioRecording || this.isLiveBroadcasting) && !this._isApplyingAudioTimelineState) {
        this._recordAudioWorkspaceStateIfNeeded(true);
      }
      return;
    }

    const wasHidden = (this.curveContextBar.style.display === 'none');
    this.curveContextBar.style.display = 'flex';
    if (wasHidden && (this.isAudioRecording || this.isLiveBroadcasting) && !this._isApplyingAudioTimelineState) {
      this._recordAudioWorkspaceStateIfNeeded(true);
    }
    const g = this.activeGraph;

    const dot = document.getElementById('ctxBarDot');
    if (dot) dot.style.background = this.resolveGraphDisplayColor(g.color || '#00d2d3');

    const name = document.getElementById('ctxBarName');
    if (name) {
      name.textContent = `f${this.activeGraphIdx + 1}`;
    }

    const isGeom = typeof g.type === 'string' && g.type.startsWith('geom_');
    const isAbsActive = !isGeom && Boolean(g.isAbsolute && g.isAbsPristine);
    const btnAbsMenu = document.getElementById('ctxBtnAbsMenu');
    if (btnAbsMenu) {
      btnAbsMenu.style.display = isGeom ? 'none' : '';
      btnAbsMenu.classList.toggle('active', isAbsActive);
    }
    const btnAbs = document.getElementById('ctxBtnToggleAbs');
    if (btnAbs) {
      btnAbs.classList.toggle('active', isAbsActive);
      btnAbs.title = '';
    }

    const btnLink = document.getElementById('ctxBtnToggleLink');
    if (btnLink) {
      btnLink.style.display = g.linkedInverseId ? 'inline-flex' : 'none';
    }

  }

  duplicateGraph(idx = this.activeGraphIdx) {
    if (idx < 0 || idx >= this.graphs.length) return;
    if (this.graphs.length >= 12) {
      this.showToast('⚠️ 그래프는 최대 12개까지 동시에 추가할 수 있습니다.');
      return;
    }

    this.pushHistoryState();
    const src = this.graphs[idx];

    // 색상 팔레트 배정 (색상 고정 모드면 고정 색상 유지, 자동 배색이면 지정된 순환 컬러 배정)
    const autoSeq = (Array.isArray(this.colorPalette) && this.colorPalette.length > 0)
      ? this.colorPalette
      : ['#c74440', '#2d70b3', '#388c46', '#6042a6'];
    const nextColor = (this.graphColorMode === 'fixed' && this.fixedGraphColor)
      ? this.fixedGraphColor
      : autoSeq[this.graphs.length % autoSeq.length];

    // 🌟 [대표님 기획: 복제 시 x축 평행이동 오프셋]: 원본과 겹치지 않게 x축 방향으로만 약간(+1.5) 평행이동 상태로 생성!
    // 일반 함수(및 연동 해제된 역함수: 로그·무리·유리 등)는 핸들 좌표를 직접 +1.5 이동시켜 곡선과 핸들·점근선이 100% 일치하게 생성!
    const srcOx = (src.freezeOffset && typeof src.freezeOffset.x === 'number') ? src.freezeOffset.x : 0;
    const srcOy = (src.freezeOffset && typeof src.freezeOffset.y === 'number') ? src.freezeOffset.y : 0;
    const hasOuterTransforms = Boolean(
      src.isAbsolute ||
      src.isFrozen ||
      src.frozenInvertH ||
      src.frozenInvertV ||
      src.frozenAbsolute ||
      (src.transforms && src.transforms.length > 0)
    );

    let newHandles;
    let newFreezeOffset;
    if (hasOuterTransforms) {
      newHandles = (src.handles || []).map(h => ({ ...h }));
      newFreezeOffset = src.isTransposedYX
        ? { x: srcOx, y: parseFloat((srcOy + 1.5).toFixed(3)) }
        : { x: parseFloat((srcOx + 1.5).toFixed(3)), y: srcOy };
    } else {
      newHandles = (src.handles || []).map(h => ({
        ...h,
        x: parseFloat((h.x + srcOx + (src.isTransposedYX ? 0 : 1.5)).toFixed(3)),
        y: parseFloat((h.y + srcOy + (src.isTransposedYX ? 1.5 : 0)).toFixed(3))
      }));
      newFreezeOffset = { x: 0, y: 0 };
    }

    const newGraph = {
      id: Date.now(),
      type: src.type,
      category: src.category,
      handles: newHandles,
      color: nextColor,
      lineWidth: src.lineWidth || 2.8,
      isTransposedYX: Boolean(src.isTransposedYX),
      isAbsolute: Boolean(src.isAbsolute),
      isAbsPristine: Boolean(src.isAbsPristine),
      customExpr: src.customExpr,
      shapeMode: src.shapeMode || 'free',
      originCenter: Boolean(src.originCenter),
      isFrozen: Boolean(src.isFrozen),
      freezeOffset: newFreezeOffset,
      transforms: (src.transforms || []).map(t => ({
        offset: { ...(t.offset || { x: 0, y: 0 }) },
        invertV: Boolean(t.invertV),
        invertH: Boolean(t.invertH),
        abs: Boolean(t.abs)
      })),
      frozenInvertH: Boolean(src.frozenInvertH),
      frozenInvertV: Boolean(src.frozenInvertV),
      frozenAbsolute: Boolean(src.frozenAbsolute),
      isIndependent: Boolean(this.usePiecewise || src.isTransposedYX),
      linkedInverseId: null
    };

    this.graphs.push(newGraph);
    this.activeGraphIdx = this.graphs.length - 1;
    this.selectedHandleIdx = null;
    this.isCurveSelected = true;

    this.syncControls();
    this.renderLayerList();
    this.renderFuncList();
    this.updateIntersections();
    this.render();
    if ((this.isAudioRecording || this.isLiveBroadcasting) && !this._isApplyingAudioTimelineState && typeof this._recordAudioWorkspaceStateIfNeeded === 'function') {
      this._recordAudioWorkspaceStateIfNeeded(true);
    }

    const name = this.meta[src.type]?.name || '함수';
    this.showToast(`📋 f${idx + 1}(x) (${name}) 복제 완료!`);
  }

  drawAllAsymptotes(ctx, isExport = false) {
    const asymTypes = [
      'exp_basic', 'log_basic', 'rational_basic', 'tan_1period',
      'killer_frac_odd', 'killer_exp_linear', 'killer_exp_quad', 'killer_log_frac'
    ];
    this.graphs.forEach(g => {
      if (g && asymTypes.includes(g.type)) {
        this.drawSingleAsymptote(ctx, g, isExport);
      }
    });
  }

  drawSingleAsymptote(ctx, g, isExport = false) {
    if (!g || !Array.isArray(g.handles) || g.handles.length === 0) return;
    const isPip = Boolean(this._isRenderingGraphSnapshot);
    const curTheme = this.canvasThemes[this.currentThemeKey] || this.canvasThemes.dark_charcoal;
    const isTransparentExport = Boolean(isExport && this.exportTransparent);
    const asymColor = this.resolveGraphDisplayColor(g.color || '#2563eb', Boolean(curTheme.isLight || isTransparentExport));
    ctx.save();
    ctx.strokeStyle = asymColor;
    ctx.globalAlpha = this.isMonochromeMode ? 0.75 : 0.55;
    ctx.lineWidth = isPip ? 1.0 : 1.2;
    ctx.setLineDash(isPip ? [4, 4] : [5, 5]);

    const wx0 = this.engine.baseXToWorldX(g, g.handles[0].x);
    const wy0 = this.engine.baseYToWorldY(g, g.handles[0].y, true);
    const isTrans = Boolean(g.isTransposedYX);
    const drawHorizAsym = (mathY) => {
      const sy = this.mathToScreen(0, mathY).y;
      ctx.beginPath();
      ctx.moveTo(0, sy);
      ctx.lineTo(this.screenWidth, sy);
      ctx.stroke();
    };
    const drawVertAsym = (mathX) => {
      const sx = this.mathToScreen(mathX, 0).x;
      ctx.beginPath();
      ctx.moveTo(sx, 0);
      ctx.lineTo(sx, this.screenHeight);
      ctx.stroke();
    };

    if (g.type === 'exp_basic' || g.type === 'killer_frac_odd' || g.type === 'killer_exp_linear' || g.type === 'killer_exp_quad') {
      if (isTrans) drawVertAsym(wy0);
      else drawHorizAsym(wy0);
    } else if (g.type === 'log_basic' || g.type === 'killer_log_frac') {
      if (isTrans) drawHorizAsym(wx0);
      else drawVertAsym(wx0);
      if (g.type === 'killer_log_frac') {
        if (isTrans) drawVertAsym(wy0);
        else drawHorizAsym(wy0);
      }
    } else if (g.type === 'rational_basic') {
      if (isTrans) {
        drawHorizAsym(wx0);
        drawVertAsym(wy0);
      } else {
        drawVertAsym(wx0);
        drawHorizAsym(wy0);
      }
    } else if (g.type === 'tan_1period') {
      const x0 = wx0;
      const x1 = g.handles.length >= 2
        ? this.engine.baseXToWorldX(g, g.handles[1].x)
        : this.engine.baseXToWorldX(g, g.handles[0].x + 0.785);
      let dx = x1 - x0;
      if (Math.abs(dx) < 1e-4) dx = dx >= 0 ? 1e-4 : -1e-4;
      const omega = Math.PI / (4.0 * Math.abs(dx));
      const halfPeriod = Math.PI / (2.0 * omega);
      const period = Math.PI / omega;

      const boundA = isTrans ? this.screenToMath(0, this.screenHeight).y : this.screenToMath(0, 0).x;
      const boundB = isTrans ? this.screenToMath(0, 0).y : this.screenToMath(this.screenWidth, 0).x;
      const minBound = Math.min(boundA, boundB);
      const maxBound = Math.max(boundA, boundB);

      const kMin = Math.floor((minBound - x0 - halfPeriod) / period) - 1;
      const kMax = Math.ceil((maxBound - x0 - halfPeriod) / period) + 1;

      for (let k = kMin; k <= kMax; k++) {
        const asyP = x0 + halfPeriod + k * period;
        if (asyP >= minBound && asyP <= maxBound) {
          if (isTrans) drawHorizAsym(asyP);
          else drawVertAsym(asyP);
        }
      }
    }
    ctx.restore();
  }

  drawPillBadge(ctx, text, cx, cy, options = {}) {
    ctx.save();
    ctx.font = options.font || 'bold 11px system-ui, -apple-system, sans-serif';
    const metrics = ctx.measureText(text);
    const textWidth = metrics.width;
    const padX = options.padX !== undefined ? options.padX : 8;
    const pillH = options.height || 20;
    const pillW = textWidth + padX * 2;
    const radius = pillH / 2;
    const x = cx - pillW / 2;
    const y = cy - pillH / 2;

    ctx.beginPath();
    if (typeof ctx.roundRect === 'function') {
      ctx.roundRect(x, y, pillW, pillH, radius);
    } else {
      ctx.rect(x, y, pillW, pillH);
    }
    const curTheme = this.canvasThemes[this.currentThemeKey] || this.canvasThemes.white_paper;
    const isLight = curTheme.isLight || this.isMonochromeMode;

    if (isLight || options.shadow) {
      ctx.shadowColor = isLight ? 'rgba(0, 0, 0, 0.16)' : 'rgba(0, 0, 0, 0.45)';
      ctx.shadowBlur = 6;
      ctx.shadowOffsetX = 0;
      ctx.shadowOffsetY = 2;
    }

    ctx.fillStyle = options.bg || (isLight ? 'rgba(255, 255, 255, 0.95)' : 'rgba(15, 23, 42, 0.88)');
    ctx.fill();
    ctx.strokeStyle = options.border || (isLight ? 'rgba(0, 0, 0, 0.16)' : 'rgba(0, 210, 211, 0.6)');
    ctx.lineWidth = options.borderWidth || 1.2;
    ctx.stroke();

    ctx.shadowColor = 'transparent';
    ctx.fillStyle = options.color || (isLight ? '#1e293b' : '#00d2d3');
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, cx, cy);
    ctx.restore();
  }

  // --- [대칭의 중심: 모든 함수가 황금색 기준점 핸들(handles)로 일관되게 통합되어 기존 십자(+) 마커 제거] ---
  drawSymmetryCenters(ctx, isExport = false) {
    return;
  }

  // --- [다중 곡선 렌더링 (모든 레이어 중첩)] ---
  drawAllCurves(ctx, isExport = false) {
    this.graphs.forEach((g, idx) => {
      const isActive = (idx === this.activeGraphIdx);
      this.drawSingleCurve(ctx, g, isActive, isExport, idx);
    });
  }

  drawSingleCurve(ctx, g, isActive, isExport = false, gIdx = 0) {
    ctx.save();
    const curTheme = this.canvasThemes[this.currentThemeKey] || this.canvasThemes.dark_charcoal;
    const isTransparentExport = Boolean(isExport && this.exportTransparent);
    // 밝은 배경(화이트/포스트잇)·투명배경 내보내기 시 고대비 교재 색상 보존 & 다크 칠판 시 분필 톤 발색 보정
    const curveColor = this.resolveGraphDisplayColor(g.color || '#2563eb', Boolean(curTheme.isLight || isTransparentExport));
    ctx.strokeStyle = curveColor;
    const isPip = Boolean(this._isRenderingGraphSnapshot);
    const baseCurveLw = (g.lineWidth || 2.8) * (isPip ? 0.78 : 1.0);
    ctx.lineWidth = (isActive && this.isCurveSelected && !isExport) ? baseCurveLw + (isPip ? 0.35 : 0.6) : baseCurveLw;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    const isDragging = !!(this.isDraggingCurve || this.draggedHandleIdx !== null || this.isPanning || this._isResizingPipCard || this.activePwDragIdx !== null || this.isResizingVf);

    // 활성 곡선 선택 시 네온 글로우 발광 (드래그 중에는 저사양 PC 프레임 보존을 위해 블러 바이패스, 흑백 모드 시 블러 없음)
    if (!this.isMonochromeMode && isActive && this.isCurveSelected && !isExport && !isDragging) {
      ctx.shadowColor = curveColor;
      ctx.shadowBlur = isPip ? 6 : 10;
    } else {
      ctx.shadowBlur = 0;
    }

    const mapGeomPt = (h) => this.mathToScreen(
      this.engine.baseXToWorldX(g, h.x),
      this.engine.baseYToWorldY(g, h.y, true)
    );

    const drawGeomVertexLabels = (polyPts, labels) => {
      const n = polyPts.length;
      if (n < 3) return;
      const isInsidePoly = (px, py) => {
        let inside = false;
        for (let i = 0, j = n - 1; i < n; j = i++) {
          const xi = polyPts[i].x, yi = polyPts[i].y;
          const xj = polyPts[j].x, yj = polyPts[j].y;
          const dy = yj - yi;
          if (((yi > py) !== (yj > py)) && (px < (xj - xi) * (py - yi) / (Math.abs(dy) > 1e-9 ? dy : 1e-9) + xi)) {
            inside = !inside;
          }
        }
        return inside;
      };

      let cx = 0, cy = 0;
      for (let i = 0; i < n; i++) {
        cx += polyPts[i].x;
        cy += polyPts[i].y;
      }
      cx /= n;
      cy /= n;

      const distPx = isPip ? 13.5 : 17;
      const fallbackDirs = [
        { x: -Math.SQRT1_2, y: Math.SQRT1_2 },
        { x: Math.SQRT1_2, y: Math.SQRT1_2 },
        { x: Math.SQRT1_2, y: -Math.SQRT1_2 },
        { x: -Math.SQRT1_2, y: -Math.SQRT1_2 }
      ];

      ctx.save();
      ctx.shadowBlur = 0;
      ctx.font = isPip ? 'bold 10px system-ui, -apple-system, sans-serif' : 'bold 11px system-ui, -apple-system, sans-serif';
      ctx.fillStyle = curveColor;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      for (let i = 0; i < n; i++) {
        const p = polyPts[i];
        if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y)) continue;
        const pPrev = polyPts[(i - 1 + n) % n];
        const pNext = polyPts[(i + 1) % n];

        const e1x = pPrev.x - p.x, e1y = pPrev.y - p.y;
        const e2x = pNext.x - p.x, e2y = pNext.y - p.y;
        const len1 = Math.hypot(e1x, e1y);
        const len2 = Math.hypot(e2x, e2y);

        let ox = 0, oy = 0;
        if (len1 > 1e-3 && len2 > 1e-3) {
          const u1x = e1x / len1, u1y = e1y / len1;
          const u2x = e2x / len2, u2y = e2y / len2;
          const bx = -(u1x + u2x);
          const by = -(u1y + u2y);
          const bLen = Math.hypot(bx, by);
          if (bLen > 1e-3) {
            ox = bx / bLen;
            oy = by / bLen;
          } else {
            ox = -u1y;
            oy = u1x;
          }
        } else if (len1 > 1e-3) {
          ox = -e1x / len1;
          oy = -e1y / len1;
        } else if (len2 > 1e-3) {
          ox = -e2x / len2;
          oy = -e2y / len2;
        } else {
          const rx = p.x - cx, ry = p.y - cy;
          const rLen = Math.hypot(rx, ry);
          if (rLen > 1e-3) {
            ox = rx / rLen;
            oy = ry / rLen;
          } else {
            const fb = fallbackDirs[i % 4];
            ox = fb.x;
            oy = fb.y;
          }
        }

        if (isInsidePoly(p.x + ox * 3, p.y + oy * 3) && !isInsidePoly(p.x - ox * 3, p.y - oy * 3)) {
          ox = -ox;
          oy = -oy;
        }

        ctx.fillText(labels[i] || '', p.x + ox * distPx, p.y + oy * distPx);
      }
      ctx.restore();
    };

    // [📐 평면도형 특수 케이스: 원 (Circle)]
    if (g.type === 'geom_circle' && g.handles.length >= 2) {
      const s0 = mapGeomPt(g.handles[0]);
      const s1 = mapGeomPt(g.handles[1]);
      const rPx = Math.hypot(s1.x - s0.x, s1.y - s0.y);

      ctx.beginPath();
      ctx.arc(s0.x, s0.y, rPx, 0, Math.PI * 2);
      ctx.fillStyle = this.hexToRgba(curveColor, 0.08);
      ctx.fill();
      ctx.stroke();

      // 원 중심 십자 마커
      if (!isExport) {
        ctx.save();
        ctx.strokeStyle = this.hexToRgba(curveColor, 0.6);
        ctx.lineWidth = 1.2;
        const cs = 5;
        ctx.beginPath();
        ctx.moveTo(s0.x - cs, s0.y); ctx.lineTo(s0.x + cs, s0.y);
        ctx.moveTo(s0.x, s0.y - cs); ctx.lineTo(s0.x, s0.y + cs);
        ctx.stroke();
        ctx.restore();
      }

      ctx.restore();
      return;
    }

    // [📐 평면도형 특수 케이스: 삼각형 (Triangle)]
    if (g.type === 'geom_triangle' && g.handles.length >= 3) {
      const pts = g.handles.map(mapGeomPt);

      // 삼각형 꼭짓점 드래그 중 가로·세로 정렬 점선 보조선 (draggedHandleIdx 생명주기 직결 · 잔상 0%)
      if (
        !isExport &&
        !this.isCleanView &&
        this.useMagneticSnap !== false &&
        g === this.activeGraph &&
        this.draggedHandleIdx !== null &&
        this.draggedHandleIdx >= 0 &&
        this.draggedHandleIdx < 3
      ) {
        const dIdx = this.draggedHandleIdx;
        const i1 = (dIdx + 1) % 3;
        const i2 = (dIdx + 2) % 3;
        const wpCur = this.engine.getHandleWorldPos(g, g.handles[dIdx]);
        const wp1 = this.engine.getHandleWorldPos(g, g.handles[i1]);
        const wp2 = this.engine.getHandleWorldPos(g, g.handles[i2]);
        const pCur = pts[dIdx];
        const s1 = pts[i1];
        const s2 = pts[i2];
        if (
          wpCur && wp1 && wp2 && pCur && s1 && s2 &&
          Number.isFinite(wpCur.x) && Number.isFinite(wpCur.y) &&
          Number.isFinite(wp1.x) && Number.isFinite(wp1.y) &&
          Number.isFinite(wp2.x) && Number.isFinite(wp2.y)
        ) {
          const eps = 1e-4;
          const onYAxis = (this.showAxes !== false) && (this.showYAxis !== false) && Math.abs(wpCur.x) < eps;
          const onXAxis = (this.showAxes !== false) && (this.showXAxis !== false) && Math.abs(wpCur.y) < eps;
          let vMinY = pCur.y, vMaxY = pCur.y, hasVertAlign = false;
          let hMinX = pCur.x, hMaxX = pCur.x, hasHorizAlign = false;

          const otherPairs = [{ wp: wp1, sp: s1 }, { wp: wp2, sp: s2 }];
          for (let i = 0; i < otherPairs.length; i++) {
            const { wp, sp } = otherPairs[i];
            if (Math.abs(wpCur.x - wp.x) < eps) {
              hasVertAlign = true;
              if (sp.y < vMinY) vMinY = sp.y;
              if (sp.y > vMaxY) vMaxY = sp.y;
            }
            if (Math.abs(wpCur.y - wp.y) < eps) {
              hasHorizAlign = true;
              if (sp.x < hMinX) hMinX = sp.x;
              if (sp.x > hMaxX) hMaxX = sp.x;
            }
          }

          // 수평/수직 밑변의 중점(이등변·정삼각형 높이 대칭축) 정렬 시 높이 방향 점선 병합
          if (Math.abs(wp1.y - wp2.y) < eps && Math.abs(wp2.x - wp1.x) > 0.3) {
            const midWX = 0.5 * (wp1.x + wp2.x);
            if (Math.abs(wpCur.x - midWX) < eps) {
              const midSY = 0.5 * (s1.y + s2.y);
              hasVertAlign = true;
              if (midSY < vMinY) vMinY = midSY;
              if (midSY > vMaxY) vMaxY = midSY;
            }
          }
          if (Math.abs(wp1.x - wp2.x) < eps && Math.abs(wp2.y - wp1.y) > 0.3) {
            const midWY = 0.5 * (wp1.y + wp2.y);
            if (Math.abs(wpCur.y - midWY) < eps) {
              const midSX = 0.5 * (s1.x + s2.x);
              hasHorizAlign = true;
              if (midSX < hMinX) hMinX = midSX;
              if (midSX > hMaxX) hMaxX = midSX;
            }
          }

          if (onYAxis || hasVertAlign || onXAxis || hasHorizAlign) {
            const pad = isPip ? 16 : 24;
            ctx.save();
            ctx.shadowBlur = 0;
            ctx.strokeStyle = this.isMonochromeMode
              ? 'rgba(15, 23, 42, 0.55)'
              : (curTheme.isLight ? 'rgba(217, 119, 6, 0.85)' : 'rgba(251, 191, 36, 0.85)');
            ctx.lineWidth = isPip ? 1.15 : 1.35;
            ctx.setLineDash(isPip ? [4, 3.5] : [5, 4]);

            if (onYAxis || hasVertAlign) {
              ctx.beginPath();
              if (onYAxis) {
                ctx.moveTo(pCur.x, 0);
                ctx.lineTo(pCur.x, this.screenHeight);
              } else {
                ctx.moveTo(pCur.x, vMinY - pad);
                ctx.lineTo(pCur.x, vMaxY + pad);
              }
              ctx.stroke();
            }

            if (onXAxis || hasHorizAlign) {
              ctx.beginPath();
              if (onXAxis) {
                ctx.moveTo(0, pCur.y);
                ctx.lineTo(this.screenWidth, pCur.y);
              } else {
                ctx.moveTo(hMinX - pad, pCur.y);
                ctx.lineTo(hMaxX + pad, pCur.y);
              }
              ctx.stroke();
            }
            ctx.restore();
          }
        }
      }

      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      ctx.lineTo(pts[1].x, pts[1].y);
      ctx.lineTo(pts[2].x, pts[2].y);
      ctx.closePath();
      ctx.fillStyle = this.hexToRgba(curveColor, 0.08);
      ctx.fill();
      ctx.stroke();

      // 꼭짓점 라벨 (A, B, C)
      if (!isExport) {
        drawGeomVertexLabels(pts.slice(0, 3), ['A', 'B', 'C']);
      }

      ctx.restore();
      return;
    }

    // [📐 평면도형 특수 케이스: 사각형 (Quadrilateral)]
    if (g.type === 'geom_quad' && g.handles.length >= 4) {
      const pts = g.handles.map(mapGeomPt);

      // 단일 사각형 꼭짓점 드래그 중 가로·세로 정렬 점선 보조선 (draggedHandleIdx 생명주기 직결 · 잔상 0%)
      if (
        !isExport &&
        !this.isCleanView &&
        this.useMagneticSnap !== false &&
        g === this.activeGraph &&
        this.draggedHandleIdx !== null &&
        this.draggedHandleIdx >= 0 &&
        this.draggedHandleIdx < 4 &&
        (!g.shapeMode || g.shapeMode === 'free') &&
        !g.originCenter
      ) {
        const dIdx = this.draggedHandleIdx;
        const wpCur = this.engine.getHandleWorldPos(g, g.handles[dIdx]);
        const pCur = pts[dIdx];
        if (wpCur && pCur && Number.isFinite(wpCur.x) && Number.isFinite(wpCur.y)) {
          const eps = 1e-4;
          const onYAxis = (this.showAxes !== false) && (this.showYAxis !== false) && Math.abs(wpCur.x) < eps;
          const onXAxis = (this.showAxes !== false) && (this.showXAxis !== false) && Math.abs(wpCur.y) < eps;
          let vMinY = pCur.y, vMaxY = pCur.y, hasVertAlign = false;
          let hMinX = pCur.x, hMaxX = pCur.x, hasHorizAlign = false;

          for (let i = 0; i < 4; i++) {
            if (i === dIdx) continue;
            const wpOther = this.engine.getHandleWorldPos(g, g.handles[i]);
            const pOther = pts[i];
            if (!wpOther || !pOther || !Number.isFinite(wpOther.x) || !Number.isFinite(wpOther.y)) continue;
            if (Math.abs(wpCur.x - wpOther.x) < eps) {
              hasVertAlign = true;
              if (pOther.y < vMinY) vMinY = pOther.y;
              if (pOther.y > vMaxY) vMaxY = pOther.y;
            }
            if (Math.abs(wpCur.y - wpOther.y) < eps) {
              hasHorizAlign = true;
              if (pOther.x < hMinX) hMinX = pOther.x;
              if (pOther.x > hMaxX) hMaxX = pOther.x;
            }
          }

          if (onYAxis || hasVertAlign || onXAxis || hasHorizAlign) {
            const pad = isPip ? 16 : 24;
            ctx.save();
            ctx.shadowBlur = 0;
            ctx.strokeStyle = this.isMonochromeMode
              ? 'rgba(15, 23, 42, 0.55)'
              : (curTheme.isLight ? 'rgba(217, 119, 6, 0.85)' : 'rgba(251, 191, 36, 0.85)');
            ctx.lineWidth = isPip ? 1.15 : 1.35;
            ctx.setLineDash(isPip ? [4, 3.5] : [5, 4]);

            if (onYAxis || hasVertAlign) {
              ctx.beginPath();
              if (onYAxis) {
                ctx.moveTo(pCur.x, 0);
                ctx.lineTo(pCur.x, this.screenHeight);
              } else {
                ctx.moveTo(pCur.x, vMinY - pad);
                ctx.lineTo(pCur.x, vMaxY + pad);
              }
              ctx.stroke();
            }

            if (onXAxis || hasHorizAlign) {
              ctx.beginPath();
              if (onXAxis) {
                ctx.moveTo(0, pCur.y);
                ctx.lineTo(this.screenWidth, pCur.y);
              } else {
                ctx.moveTo(hMinX - pad, pCur.y);
                ctx.lineTo(hMaxX + pad, pCur.y);
              }
              ctx.stroke();
            }
            ctx.restore();
          }
        }
      }

      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      ctx.lineTo(pts[1].x, pts[1].y);
      ctx.lineTo(pts[2].x, pts[2].y);
      ctx.lineTo(pts[3].x, pts[3].y);
      ctx.closePath();
      ctx.fillStyle = this.hexToRgba(curveColor, 0.08);
      ctx.fill();
      ctx.stroke();

      // 꼭짓점 라벨 (A, B, C, D)
      if (!isExport) {
        drawGeomVertexLabels(pts.slice(0, 4), ['A', 'B', 'C', 'D']);
      }

      ctx.restore();
      return;
    }

    const isTrans = Boolean(g.isTransposedYX);
    const isPwActive = !isTrans && this.usePiecewise && this.graphs.length >= 1 && !g.isIndependent;

    // [일차함수 특수 케이스: 완전 수직선 (x = x0) 또는 전치 수평선 (y = x0)]
    if (g.type === '1st_linear' && g.handles.length >= 2) {
      const wx0 = this.engine.baseXToWorldX(g, g.handles[0].x);
      const wx1 = this.engine.baseXToWorldX(g, g.handles[1].x);
      if (Math.abs(wx1 - wx0) < 1e-4) {
        if (isTrans) {
          const sy = this.mathToScreen(0, wx0).y;
          ctx.beginPath();
          ctx.moveTo(0, sy);
          ctx.lineTo(this.screenWidth, sy);
          ctx.stroke();
        } else if (!isPwActive || this.isInsidePiece(gIdx, wx0)) {
          const sx = this.mathToScreen(wx0, 0).x;
          ctx.beginPath();
          ctx.moveTo(sx, 0);
          ctx.lineTo(sx, this.screenHeight);
          ctx.stroke();
        }
        ctx.restore();
        return;
      }
    }

    // [대표님 킬러 기획: 선택된 바로 그 함수만 원래 숨겨진 개형을 은은한 점선(Ghost)으로 짠! 표시]
    // 캔버스 빈 공간을 클릭하여 선택 해제하면 점선이 싹 사라지고 깔끔한 완성본 삽도로 자동 복귀!
    const shouldShowGhost = !isExport && !this.isCleanView && isPwActive && (isActive && (this.isCurveSelected || this.selectedHandleIdx !== null));

    // [특수 고밀도 렌더러 공통 디스패처 (Piecewise 2-패스 완벽 통합)]
    const renderSpecialWithPiecewise = (rendererFn) => {
      if (!isPwActive) {
        rendererFn(null);
      } else {
        if (shouldShowGhost) {
          ctx.save();
          ctx.setLineDash([4, 4]);
          ctx.globalAlpha = 0.28;
          ctx.lineWidth = Math.max(1.0, g.lineWidth * 0.85);
          rendererFn(false);
          ctx.restore();
        }
        ctx.save();
        ctx.setLineDash([]);
        ctx.globalAlpha = 1.0;
        rendererFn(true);
        ctx.restore();
      }
    };

    const hasComplexOuter = Boolean(
      g.isFrozen ||
      g.frozenInvertH ||
      g.frozenInvertV ||
      g.frozenAbsolute ||
      (g.transforms && g.transforms.length > 0)
    );

    const resetGraphScreenPts = (graphObj) => {
      if (!graphObj) return;
      if (!Object.prototype.hasOwnProperty.call(graphObj, '_screenPts') || Object.prototype.propertyIsEnumerable.call(graphObj, '_screenPts')) {
        try {
          Object.defineProperty(graphObj, '_screenPts', { value: [], writable: true, enumerable: false, configurable: true });
        } catch (e) { }
      } else {
        graphObj._screenPts = [];
      }
      const camSig = `${this.panX}|${this.panY}|${this.zoomLevel}|${this.xSpan}|${this.ySpan}`;
      try {
        Object.defineProperty(graphObj, '_screenPtsW', { value: this.screenWidth, writable: true, enumerable: false, configurable: true });
        Object.defineProperty(graphObj, '_screenPtsH', { value: this.screenHeight, writable: true, enumerable: false, configurable: true });
        Object.defineProperty(graphObj, '_screenPtsCam', { value: camSig, writable: true, enumerable: false, configurable: true });
      } catch (e) {
        graphObj._screenPtsW = this.screenWidth;
        graphObj._screenPtsH = this.screenHeight;
        graphObj._screenPtsCam = camSig;
      }
    };
    if (isExport && this._isRenderingGraphSnapshot && g && Array.isArray(g._screenPts) && g._screenPts.length > 0) {
      g._screenPts = [];
    }

    // [유리함수 특수 케이스: 프리징/전치 아닐 때 상하단 화면 끝 관통 2-브랜치 렌더링 (주기·전치 시 traceCurve 샘플러로 통일)]
    if (!isTrans && !this.isPiecewisePeriodic && !hasComplexOuter && g.type === 'rational_basic' && g.handles.length >= 2) {
      if (!isExport) resetGraphScreenPts(g);
      renderSpecialWithPiecewise((filter) => this.drawRationalCurve(ctx, g, gIdx, filter, isExport));
      ctx.restore();
      return;
    }

    // [로그함수 특수 케이스: 프리징/전치 아닐 때 수직 점근선 상하단 관통 고밀도 렌더링]
    if (!isTrans && !this.isPiecewisePeriodic && !hasComplexOuter && g.type === 'log_basic' && g.handles.length >= 2) {
      if (!isExport) resetGraphScreenPts(g);
      renderSpecialWithPiecewise((filter) => this.drawLogCurve(ctx, g, gIdx, filter, isExport));
      ctx.restore();
      return;
    }

    // [탄젠트 특수 케이스: 프리징/전치 아닐 때 주기별 점근선 상하단 관통 고밀도 렌더링]
    if (!isTrans && !this.isPiecewisePeriodic && !hasComplexOuter && g.type === 'tan_1period' && g.handles.length >= 1) {
      if (!isExport) resetGraphScreenPts(g);
      renderSpecialWithPiecewise((filter) => this.drawTangentCurve(ctx, g, gIdx, filter, isExport));
      ctx.restore();
      return;
    }

    // [무리함수 특수 케이스: 프리징/전치 아닐 때 시작점 칼고정 고정밀 렌더링]
    if (!isTrans && !this.isPiecewisePeriodic && !hasComplexOuter && g.type === 'sqrt_basic' && g.handles.length >= 2) {
      if (!isExport) resetGraphScreenPts(g);
      renderSpecialWithPiecewise((filter) => this.drawSqrtCurve(ctx, g, gIdx, filter, isExport));
      ctx.restore();
      return;
    }

    // 🚀 [초고밀도 렌더링 & 절댓값 첨점(Cusp) 칼고정 엔진 (y=x 전치 완벽 지원)]:
    const isPipDrag = Boolean(isDragging && this._isRenderingGraphSnapshot);
    const steps = isExport ? 1500 : (isPipDrag ? 320 : (isDragging ? 600 : 840));
    const mLeft = this.screenToMath(0, 0).x;
    const mRight = this.screenToMath(this.screenWidth, 0).x;
    const mBottom = this.screenToMath(0, this.screenHeight).y;
    const mTop = this.screenToMath(0, 0).y;
    const paramStart = isTrans ? mBottom : mLeft;
    const paramEnd = isTrans ? mTop : mRight;
    const viewSpanY = isTrans ? Math.max(1, Math.abs(mRight - mLeft)) : Math.max(1, Math.abs(mTop - mBottom));
    const yCutoff = isTrans
      ? Math.max(100, Math.max(Math.abs(mLeft), Math.abs(mRight)) * 2.5 + 50)
      : Math.max(100, Math.max(Math.abs(mTop), Math.abs(mBottom)) * 2.5 + 50);
    const stepSize = (paramEnd - paramStart) / steps;
    const paramToScreen = (pVal, outVal) => isTrans ? this.mathToScreen(outVal, pVal) : this.mathToScreen(pVal, outVal);

    if (!isExport) {
      resetGraphScreenPts(g);
    }

    const hasTransformAbs = Boolean(g.transforms && g.transforms.some(t => t && t.abs));
    const isAbsActive = Boolean(g.isAbsolute || (g.isFrozen && g.frozenAbsolute) || g.frozenAbsolute || hasTransformAbs);

    // 절댓값(Math.abs) 적용 직전의 '부호 있는(Signed) 내부 함수값 배열'을 반환하는 헬퍼:
    const getSignedFoldValues = (evalX) => {
      const oy = (g.freezeOffset && typeof g.freezeOffset.y === 'number') ? g.freezeOffset.y : 0;
      const baseX = this.engine.worldXToBaseX(g, evalX);
      const folds = [];
      let y = this.engine.evaluate(g.type, g.handles, baseX);
      if (g.isAbsolute) {
        folds.push(y);
        y = Math.abs(y);
      }
      if (g.transforms && g.transforms.length > 0) {
        for (const t of g.transforms) {
          if (t.offset && typeof t.offset.y === 'number') y += t.offset.y;
          if (t.invertV) y = -y;
          if (t.abs) {
            folds.push(y);
            y = Math.abs(y);
          }
        }
        if (g.frozenInvertV) y = -y;
        y += oy;
        if (g.frozenAbsolute) {
          folds.push(y);
        }
        return folds;
      }
      if (g.frozenInvertV) y = -y;
      y += oy;
      if (g.frozenAbsolute) {
        folds.push(y);
      }
      return folds;
    };

    const bisectFoldRoot = (xA, xB, fA, fB, stageIdx) => {
      let xLow = xA, xHigh = xB;
      let yLow = fA, yHigh = fB;
      const denom0 = Math.abs(yLow) + Math.abs(yHigh);
      let xZero = denom0 > 1e-14 ? (xLow + (Math.abs(yLow) / denom0) * (xHigh - xLow)) : (0.5 * (xLow + xHigh));
      for (let iter = 0; iter < 16; iter++) {
        const fArr = getSignedFoldValues(xZero);
        const yMid = fArr[stageIdx];
        if (yMid === undefined || isNaN(yMid) || Math.abs(yMid) < 1e-12) break;
        if ((yLow > 0 && yMid < 0) || (yLow < 0 && yMid > 0)) {
          xHigh = xZero;
          yHigh = yMid;
        } else {
          xLow = xZero;
          yLow = yMid;
        }
        const denom = Math.abs(yLow) + Math.abs(yHigh);
        const secant = denom > 1e-14 ? (xLow + (Math.abs(yLow) / denom) * (xHigh - xLow)) : (0.5 * (xLow + xHigh));
        xZero = (iter % 2 === 0 && secant > Math.min(xLow, xHigh) && secant < Math.max(xLow, xHigh))
          ? secant
          : (0.5 * (xLow + xHigh));
      }
      return xZero;
    };

    // 그래프의 극점·꼭짓점 등 핸들 매개변수 좌표도 샘플링에 고정하여 축소 시 극점이 들썩거리는 현상까지 원천 방지
    const pinnedHandleXs = [];
    if (g.handles && g.handles.length > 0 && !(isPwActive && this.isPiecewisePeriodic)) {
      const minVisX = Math.min(paramStart, paramEnd);
      const maxVisX = Math.max(paramStart, paramEnd);
      for (let hIdx = 0; hIdx < g.handles.length; hIdx++) {
        const hx = this.engine.baseXToWorldX(g, g.handles[hIdx].x);
        if (hx > minVisX && hx < maxVisX) pinnedHandleXs.push(hx);
      }
    }

    const isPeriodicPw = Boolean(!isTrans && this.usePiecewise && this.isPiecewisePeriodic && this.piecewiseBoundaries && this.piecewiseBoundaries.length >= 2 && !g.isIndependent);
    const pwB0 = isPeriodicPw ? this.piecewiseBoundaries[0] : 0;
    const pwBLast = isPeriodicPw ? this.piecewiseBoundaries[this.piecewiseBoundaries.length - 1] : 0;
    const pwT = isPeriodicPw ? (pwBLast - pwB0) : 0;
    const pwStepY = this.periodicStepY || 0;

    const evalAtWorldX = (targetMx) => {
      let evalX = targetMx;
      let yOffset = 0;
      let curCycleK = 0;
      if (isPeriodicPw && pwT > 1e-4) {
        curCycleK = Math.floor((targetMx - pwB0) / pwT);
        let xBase = targetMx - curCycleK * pwT;
        if (xBase >= pwBLast - 1e-6) xBase = pwB0;
        if (xBase < pwB0) xBase = pwB0;
        evalX = xBase;
        yOffset = curCycleK * pwStepY;
      }
      const y = this.engine.evaluatePipeline(g, evalX) + yOffset;
      const valid = !isNaN(y) && isFinite(y) && Math.abs(y) <= yCutoff;
      return { evalX, yOffset, curCycleK, y, valid };
    };

    const bisectDomainEdge = (validX, invalidX) => {
      let vX = validX;
      let invX = invalidX;
      for (let b = 0; b < 18; b++) {
        const mid = 0.5 * (vX + invX);
        const res = evalAtWorldX(mid);
        if (res.valid) vX = mid;
        else invX = mid;
      }
      return vX;
    };

    const traceCurve = (filterInside = null) => {
      ctx.beginPath();
      let started = false;
      let prevRawY = null;
      let prevMx = null;
      let prevEvalX = null;
      let prevFolds = null;
      let prevCycleK = null;
      let prevGridMx = null;
      let prevGridInPiece = false;
      let prevGridValid = false;
      let prevGridCycleK = null;
      const collectPts = !isExport && (filterInside === null || filterInside === true);

      const breakSegment = () => {
        if (started) {
          ctx.stroke();
          ctx.beginPath();
          if (collectPts && g._screenPts.length > 0 && g._screenPts[g._screenPts.length - 1] !== null) {
            g._screenPts.push(null);
          }
        }
        started = false;
        prevRawY = null;
        prevMx = null;
        prevEvalX = null;
        prevFolds = null;
      };

      const emitScreenPoint = (targetMx, targetEvalX, yOff) => {
        const yVal = this.engine.evaluatePipeline(g, targetEvalX) + yOff;
        if (isNaN(yVal) || !isFinite(yVal) || Math.abs(yVal) > yCutoff) return;
        const sp = paramToScreen(targetMx, yVal);
        if (!started) {
          ctx.moveTo(sp.x, sp.y);
          started = true;
        } else {
          ctx.lineTo(sp.x, sp.y);
        }
        if (collectPts) g._screenPts.push({ x: sp.x, y: sp.y });
      };

      const emitWorldPoint = (targetMx) => {
        const res = evalAtWorldX(targetMx);
        if (!res.valid) return;
        const sp = paramToScreen(targetMx, res.y);
        if (!started) {
          ctx.moveTo(sp.x, sp.y);
          started = true;
        } else {
          ctx.lineTo(sp.x, sp.y);
        }
        if (collectPts) g._screenPts.push({ x: sp.x, y: sp.y });
      };

      for (let i = 0; i <= steps; i++) {
        const mx = paramStart + i * stepSize;

        // Piecewise 구간 필터 적용 (경계선 끝점 정밀 밀착 보간 포함)
        if (!isTrans && filterInside !== null) {
          const inPiece = (this.isInsidePiece(gIdx, mx) === filterInside);
          if (!inPiece) {
            if (started && prevMx !== null) {
              let lo = prevMx, hi = mx;
              for (let b = 0; b < 14; b++) {
                const mid = 0.5 * (lo + hi);
                if (this.isInsidePiece(gIdx, mid) === filterInside) lo = mid;
                else hi = mid;
              }
              emitWorldPoint(lo);
            }
            breakSegment();
            prevGridMx = mx;
            prevGridInPiece = false;
            prevGridValid = false;
            continue;
          } else if (!prevGridInPiece && prevGridMx !== null) {
            let lo = prevGridMx, hi = mx;
            for (let b = 0; b < 14; b++) {
              const mid = 0.5 * (lo + hi);
              if (this.isInsidePiece(gIdx, mid) === filterInside) hi = mid;
              else lo = mid;
            }
            emitWorldPoint(hi);
          }
        }

        const curRes = evalAtWorldX(mx);
        const { evalX, yOffset, curCycleK, y: rawY, valid: curValid } = curRes;

        if (started && prevCycleK !== null && curCycleK !== prevCycleK) {
          breakSegment();
        }
        prevCycleK = curCycleK;

        if (!curValid) {
          if (started && prevMx !== null && (prevGridCycleK === null || prevGridCycleK === curCycleK)) {
            const edgeMx = bisectDomainEdge(prevMx, mx);
            if (Math.abs(edgeMx - prevMx) > 1e-9) {
              for (let q = 5; q >= 1; q--) {
                const frac = (q / 6) * (q / 6);
                emitWorldPoint(edgeMx + (prevMx - edgeMx) * frac);
              }
              emitWorldPoint(edgeMx);
            }
          }
          breakSegment();
          prevGridMx = mx;
          prevGridInPiece = true;
          prevGridValid = false;
          prevGridCycleK = curCycleK;
          continue;
        }

        // 정의역 시작점(예: sqrt(4 - x^2), 전치 무리함수 반포물선 꼭짓점) 정밀 밀착 + 제곱근 곡률 보간
        if (!started && prevGridMx !== null && prevGridInPiece && !prevGridValid && (prevGridCycleK === null || prevGridCycleK === curCycleK)) {
          const edgeMx = bisectDomainEdge(mx, prevGridMx);
          if (Math.abs(mx - edgeMx) > 1e-9) {
            const edgeRes = evalAtWorldX(edgeMx);
            if (edgeRes.valid) {
              const spEdge = paramToScreen(edgeMx, edgeRes.y);
              ctx.moveTo(spEdge.x, spEdge.y);
              started = true;
              if (collectPts) g._screenPts.push({ x: spEdge.x, y: spEdge.y });
              prevRawY = edgeRes.y;
              prevMx = edgeMx;
              prevEvalX = edgeRes.evalX;
              prevFolds = isAbsActive ? getSignedFoldValues(edgeRes.evalX) : null;
              for (let q = 1; q < 6; q++) {
                const frac = (q / 6) * (q / 6);
                const subP = edgeMx + (mx - edgeMx) * frac;
                const subRes = evalAtWorldX(subP);
                if (subRes.valid) {
                  const spSub = paramToScreen(subP, subRes.y);
                  ctx.lineTo(spSub.x, spSub.y);
                  if (collectPts) g._screenPts.push({ x: spSub.x, y: spSub.y });
                  prevRawY = subRes.y;
                  prevMx = subP;
                  prevEvalX = subRes.evalX;
                  prevFolds = isAbsActive ? getSignedFoldValues(subRes.evalX) : null;
                }
              }
            }
          }
        }

        const curFolds = isAbsActive ? getSignedFoldValues(evalX) : null;

        // [유한 계단 불연속(floor/ceil/sign) 및 동부호/이부호 점근선(1/x^2, |1/x|, |tan(x)|, 1/x+20) 8단계 이분 판별 엔진]
        if (started && prevRawY !== null && prevMx !== null) {
          const dy = rawY - prevRawY;
          if (Math.abs(dy) > Math.max(0.08, viewSpanY * 0.015)) {
            let hasDiscontinuity = false;
            let ax = prevMx, bx = mx, ay = prevRawY, by = rawY;
            for (let bIter = 0; bIter < 8; bIter++) {
              const midX = 0.5 * (ax + bx);
              const midRes = evalAtWorldX(midX);
              if (!midRes.valid || midRes.curCycleK !== curCycleK) {
                hasDiscontinuity = true;
                break;
              }
              const my = midRes.y;
              const minEnd = Math.min(ay, by);
              const maxEnd = Math.max(ay, by);
              if ((my < minEnd - viewSpanY * 0.25) || (my > maxEnd + viewSpanY * 0.25)) {
                hasDiscontinuity = true;
                break;
              }
              if (Math.abs(my - ay) >= Math.abs(by - my)) {
                bx = midX;
                by = my;
              } else {
                ax = midX;
                ay = my;
              }
            }
            if (!hasDiscontinuity) {
              const narrowedJump = Math.abs(by - ay);
              if ((narrowedJump >= Math.abs(dy) * 0.75 && narrowedJump > 0.05) || narrowedJump > viewSpanY * 0.6) {
                hasDiscontinuity = true;
              }
            }
            if (hasDiscontinuity) {
              if (!isNaN(ay) && isFinite(ay) && Math.abs(ay) <= yCutoff && Math.abs(ax - prevMx) > 1e-9) {
                const spL = paramToScreen(ax, ay);
                ctx.lineTo(spL.x, spL.y);
                if (collectPts) g._screenPts.push({ x: spL.x, y: spL.y });
              }
              breakSegment();
              if (!isNaN(by) && isFinite(by) && Math.abs(by) <= yCutoff && Math.abs(mx - bx) > 1e-9) {
                const spR = paramToScreen(bx, by);
                ctx.moveTo(spR.x, spR.y);
                started = true;
                if (collectPts) g._screenPts.push({ x: spR.x, y: spR.y });
              }
            }
          }
        }

        // 🌟 [절댓값 부호 교차(Zero-Crossing) & 첨점(Cusp) 0.000% 칼밀착 엔진]:
        if (started && prevMx !== null && prevEvalX !== null) {
          const extraEvalPoints = [];
          const segMinMx = Math.min(prevMx, mx);
          const segMaxMx = Math.max(prevMx, mx);

          // (A) 구간 내 고정 핸들(극점·꼭짓점) 삽입
          for (let pIdx = 0; pIdx < pinnedHandleXs.length; pIdx++) {
            const hx = pinnedHandleXs[pIdx];
            if (hx > segMinMx && hx < segMaxMx) {
              extraEvalPoints.push(hx);
            }
          }

          // (B) 절댓값 꺾인 점(Zero-Crossing) 정밀 탐색 및 전후 서브샘플링
          if (isAbsActive && prevFolds && curFolds && prevFolds.length === curFolds.length) {
            const dxEval = evalX - prevEvalX;
            if (Math.abs(dxEval) > 1e-9 && Math.abs(dxEval) < 2.0) {
              for (let k = 0; k < curFolds.length; k++) {
                const f1 = prevFolds[k];
                const f2 = curFolds[k];
                if (isNaN(f1) || isNaN(f2)) continue;
                if ((f1 > 0 && f2 < 0) || (f1 < 0 && f2 > 0)) {
                  const rEval = bisectFoldRoot(prevEvalX, evalX, f1, f2, k);
                  const rMx = prevMx + (rEval - prevEvalX);
                  extraEvalPoints.push(rMx);
                } else if (Math.abs(f1) < 0.6 && Math.abs(f2) < 0.6) {
                  // 한 스텝 안에서 x축 아래로 아주 살짝 내려갔다 올라오는 미세 이중근 구간 검사
                  const midEval = 0.5 * (prevEvalX + evalX);
                  const midFolds = getSignedFoldValues(midEval);
                  const fMid = midFolds[k];
                  if (fMid !== undefined && !isNaN(fMid) && ((f1 > 0 && fMid < 0) || (f1 < 0 && fMid > 0))) {
                    const rEval1 = bisectFoldRoot(prevEvalX, midEval, f1, fMid, k);
                    const rEval2 = bisectFoldRoot(midEval, evalX, fMid, f2, k);
                    extraEvalPoints.push(prevMx + (rEval1 - prevEvalX));
                    extraEvalPoints.push(prevMx + (midEval - prevEvalX));
                    extraEvalPoints.push(prevMx + (rEval2 - prevEvalX));
                  }
                }
              }
            }
          }

          if (extraEvalPoints.length > 0) {
            extraEvalPoints.sort((a, b) => (stepSize >= 0 ? (a - b) : (b - a)));
            for (let eIdx = 0; eIdx < extraEvalPoints.length; eIdx++) {
              const subMx = extraEvalPoints[eIdx];
              if (subMx <= segMinMx + 1e-9 || subMx >= segMaxMx - 1e-9) continue;
              if (eIdx > 0 && Math.abs(subMx - extraEvalPoints[eIdx - 1]) < 1e-7) continue;
              const subEvalX = prevEvalX + (subMx - prevMx);
              emitScreenPoint(subMx, subEvalX, yOffset);
            }
          }
        }

        const s = paramToScreen(mx, rawY);

        if (!started) {
          ctx.moveTo(s.x, s.y);
          started = true;
        } else {
          ctx.lineTo(s.x, s.y);
        }
        if (collectPts) {
          g._screenPts.push({ x: s.x, y: s.y });
        }

        prevRawY = rawY;
        prevMx = mx;
        prevEvalX = evalX;
        prevFolds = curFolds;
        prevGridMx = mx;
        prevGridInPiece = true;
        prevGridValid = true;
        prevGridCycleK = curCycleK;
      }

      ctx.stroke();
    };

    if (!isPwActive) {
      // 일반 단일 패스 렌더링
      traceCurve(null);
    } else {
      // ✂️ 구간 분할 합성 2-패스 렌더링
      if (shouldShowGhost) {
        // 패스 1: 버려진 구간 (Ghost 점선) - [대표님 킬러 기획]: 선택된 함수만 원래 숨겨진 개형을 은은한 점선으로 표시!
        ctx.save();
        ctx.setLineDash([4, 4]);
        ctx.globalAlpha = 0.28;
        ctx.lineWidth = Math.max(1.0, g.lineWidth * 0.85);
        traceCurve(false);
        ctx.restore();
      }

      // 패스 2: 채택된 구간 (Active 메인 실선)
      ctx.save();
      ctx.setLineDash([]);
      ctx.globalAlpha = 1.0;
      traceCurve(true);
      ctx.restore();
    }

    ctx.restore();
  }

  // --- [특수함수 4종 공통 단일 가지 트레이서: 구간분할 경계 이분 밀착 · |f(x)| 영점 첨점 밀착 · _screenPts 정밀 캐싱] ---
  _traceSpecialCurveBranch(ctx, g, gIdx, filterInside, isExport, steps, getXAtStep, evalSignedYFn, oy = 0) {
    const collectPts = Boolean(!isExport && (filterInside === null || filterInside === true) && g && Array.isArray(g._screenPts));
    if (collectPts && g._screenPts.length > 0 && g._screenPts[g._screenPts.length - 1] !== null) {
      g._screenPts.push(null);
    }
    const clampScreenY = (sy) => Math.max(-60, Math.min(this.screenHeight + 60, sy));
    const clampHitY = (sy) => Math.max(-200, Math.min(this.screenHeight + 200, sy));
    const usePwFilter = (filterInside !== null && gIdx !== null);

    ctx.beginPath();
    let started = false;
    let prevActiveX = null;
    let prevSignedY = null;
    let prevSampleX = null;
    let prevSampleInPiece = false;

    const breakSeg = () => {
      if (started) {
        ctx.stroke();
        ctx.beginPath();
        if (collectPts && g._screenPts.length > 0 && g._screenPts[g._screenPts.length - 1] !== null) {
          g._screenPts.push(null);
        }
      }
      started = false;
      prevActiveX = null;
      prevSignedY = null;
    };

    const emitPt = (xVal, sY) => {
      const finalY = (g.isAbsolute ? Math.abs(sY) : sY) + oy;
      if (!Number.isFinite(finalY)) return;
      const sp = this.mathToScreen(xVal, finalY);
      const sy = clampScreenY(sp.y);
      if (!started) {
        ctx.moveTo(sp.x, sy);
        started = true;
      } else {
        ctx.lineTo(sp.x, sy);
      }
      if (collectPts) {
        g._screenPts.push({ x: sp.x, y: clampHitY(sp.y) });
      }
    };

    const advanceToX = (targetX) => {
      const sY = evalSignedYFn(targetX);
      if (!Number.isFinite(sY)) {
        breakSeg();
        return;
      }
      if (
        g.isAbsolute &&
        started &&
        prevActiveX !== null &&
        prevSignedY !== null &&
        ((prevSignedY > 0 && sY < 0) || (prevSignedY < 0 && sY > 0))
      ) {
        let ax = prevActiveX, bx = targetX, ay = prevSignedY;
        for (let z = 0; z < 16; z++) {
          const mid = 0.5 * (ax + bx);
          const my = evalSignedYFn(mid);
          if (!Number.isFinite(my)) break;
          if (Math.abs(my) < 1e-12) { ax = mid; bx = mid; break; }
          if ((ay > 0 && my < 0) || (ay < 0 && my > 0)) {
            bx = mid;
          } else {
            ax = mid;
            ay = my;
          }
        }
        emitPt(0.5 * (ax + bx), 0);
      }
      emitPt(targetX, sY);
      prevActiveX = targetX;
      prevSignedY = sY;
    };

    for (let i = 0; i <= steps; i++) {
      const x = getXAtStep(i);
      if (usePwFilter) {
        const inPiece = (this.isInsidePiece(gIdx, x) === filterInside);
        if (!inPiece) {
          if (prevSampleInPiece && prevSampleX !== null) {
            let lo = prevSampleX, hi = x;
            for (let b = 0; b < 14; b++) {
              const mid = 0.5 * (lo + hi);
              if (this.isInsidePiece(gIdx, mid) === filterInside) lo = mid;
              else hi = mid;
            }
            advanceToX(lo);
          }
          breakSeg();
          prevSampleX = x;
          prevSampleInPiece = false;
          continue;
        } else if (!prevSampleInPiece && prevSampleX !== null) {
          let lo = prevSampleX, hi = x;
          for (let b = 0; b < 14; b++) {
            const mid = 0.5 * (lo + hi);
            if (this.isInsidePiece(gIdx, mid) === filterInside) hi = mid;
            else lo = mid;
          }
          advanceToX(hi);
        }
        prevSampleX = x;
        prevSampleInPiece = true;
      }
      advanceToX(x);
    }
    if (started) {
      ctx.stroke();
    }
  }

  // --- [유리함수 전용 상하단 무한대 관통 2-브랜치 고밀도 렌더러 (Piecewise 완벽 호환)] ---
  drawRationalCurve(ctx, g, gIdx = null, filterInside = null, isExport = false) {
    const ox = (g.freezeOffset && typeof g.freezeOffset.x === 'number') ? g.freezeOffset.x : 0;
    const oy = (g.freezeOffset && typeof g.freezeOffset.y === 'number') ? g.freezeOffset.y : 0;
    const x0 = g.handles[0].x + ox;
    const y0 = g.handles[0].y;
    const k = (g.handles[1].x - g.handles[0].x) * (g.handles[1].y - g.handles[0].y);

    const mLeft = this.screenToMath(0, 0).x;
    const mRight = this.screenToMath(this.screenWidth, 0).x;
    const evalSignedY = (x) => y0 + k / (x - x0);

    // 브랜치 1: x < x0 (좌측 가지)
    if (mLeft < x0) {
      const endX = Math.min(x0 - 1e-4, mRight);
      const startX = mLeft;
      if (startX <= endX) {
        const steps = 400;
        this._traceSpecialCurveBranch(
          ctx, g, gIdx, filterInside, isExport, steps,
          (i) => startX + (endX - startX) * Math.pow(i / steps, 0.75),
          evalSignedY,
          oy
        );
      }
    }

    // 브랜치 2: x > x0 (우측 가지)
    if (mRight > x0) {
      const startX = Math.max(x0 + 1e-4, mLeft);
      const endX = mRight;
      if (startX <= endX) {
        const steps = 400;
        this._traceSpecialCurveBranch(
          ctx, g, gIdx, filterInside, isExport, steps,
          (i) => startX + (endX - startX) * (1 - Math.pow(1 - (i / steps), 0.75)),
          evalSignedY,
          oy
        );
      }
    }
  }

  // --- [로그함수 전용 상하단 무한대 관통 고밀도 렌더러 (Piecewise 완벽 호환)] ---
  drawLogCurve(ctx, g, gIdx = null, filterInside = null, isExport = false) {
    const ox = (g.freezeOffset && typeof g.freezeOffset.x === 'number') ? g.freezeOffset.x : 0;
    const oy = (g.freezeOffset && typeof g.freezeOffset.y === 'number') ? g.freezeOffset.y : 0;
    const x0 = g.handles[0].x + ox;
    const y0 = g.handles[0].y;
    const x1 = g.handles[1].x + ox;
    const y1 = g.handles[1].y;
    const dx = x1 - x0;
    const dy = y1 - y0;

    const mLeft = this.screenToMath(0, 0).x;
    const mRight = this.screenToMath(this.screenWidth, 0).x;
    const steps = 400;

    if (dx > 0) {
      // 정의역: x > x0
      if (mRight <= x0) return;
      const startX = Math.max(x0 + 1e-4, mLeft);
      const endX = mRight;
      if (startX >= endX) return;

      this._traceSpecialCurveBranch(
        ctx, g, gIdx, filterInside, isExport, steps,
        (i) => startX + (endX - startX) * (1 - Math.pow(1 - (i / steps), 0.75)),
        (x) => y1 + dy * Math.log2(Math.max(1e-6, (x - x0) / dx)),
        oy
      );
    } else {
      // 정의역: x < x0
      if (mLeft >= x0) return;
      const startX = mLeft;
      const endX = Math.min(x0 - 1e-4, mRight);
      if (startX >= endX) return;

      this._traceSpecialCurveBranch(
        ctx, g, gIdx, filterInside, isExport, steps,
        (i) => startX + (endX - startX) * Math.pow(i / steps, 0.75),
        (x) => y1 + dy * Math.log2(Math.max(1e-6, (x0 - x) / -dx)),
        oy
      );
    }
  }

  // --- [탄젠트함수 전용 주기별 상하단 무한대 관통 고밀도 렌더러 (Piecewise 완벽 호환)] ---
  drawTangentCurve(ctx, g, gIdx = null, filterInside = null, isExport = false) {
    const ox = (g.freezeOffset && typeof g.freezeOffset.x === 'number') ? g.freezeOffset.x : 0;
    const oy = (g.freezeOffset && typeof g.freezeOffset.y === 'number') ? g.freezeOffset.y : 0;
    const x0 = g.handles[0].x + ox;
    const y0 = g.handles[0].y;
    let dx = g.handles.length >= 2 ? (g.handles[1].x + ox) - x0 : 0.785;
    if (Math.abs(dx) < 1e-4) dx = dx >= 0 ? 1e-4 : -1e-4;
    const A = g.handles.length >= 2 ? g.handles[1].y - y0 : 1.5;
    const absOmega = Math.PI / (4.0 * Math.abs(dx));
    const signedOmega = Math.PI / (4.0 * dx);
    const period = Math.PI / absOmega;
    const halfPeriod = period / 2.0;

    const mLeft = this.screenToMath(0, 0).x;
    const mRight = this.screenToMath(this.screenWidth, 0).x;

    const kMin = Math.floor((mLeft - x0 - halfPeriod) / period) - 1;
    const kMax = Math.ceil((mRight - x0 - halfPeriod) / period) + 1;
    const stepsPerBranch = 300;
    const evalSignedY = (x) => {
      const cosVal = Math.cos(signedOmega * (x - x0));
      if (Math.abs(cosVal) < 1e-4) return NaN;
      return y0 + A * Math.tan(signedOmega * (x - x0));
    };

    for (let k = kMin; k <= kMax; k++) {
      const asyLeft = x0 + halfPeriod + k * period;
      const asyRight = asyLeft + period;

      const bStart = Math.max(mLeft, asyLeft + 1e-4);
      const bEnd = Math.min(mRight, asyRight - 1e-4);
      if (bStart >= bEnd) continue;

      this._traceSpecialCurveBranch(
        ctx, g, gIdx, filterInside, isExport, stepsPerBranch,
        (i) => bStart + (bEnd - bStart) * (i / stepsPerBranch),
        evalSignedY,
        oy
      );
    }
  }

  // --- [무리함수 전용 시작점 칼고정 & 들쭉날쭉 잘림 0% 고정밀 렌더러 (Piecewise 완벽 호환)] ---
  drawSqrtCurve(ctx, g, gIdx = null, filterInside = null, isExport = false) {
    const ox = (g.freezeOffset && typeof g.freezeOffset.x === 'number') ? g.freezeOffset.x : 0;
    const oy = (g.freezeOffset && typeof g.freezeOffset.y === 'number') ? g.freezeOffset.y : 0;
    const x0 = g.handles[0].x + ox;
    const y0 = g.handles[0].y;
    const x1 = g.handles[1].x + ox;
    const y1 = g.handles[1].y;
    let dx = x1 - x0;
    if (Math.abs(dx) < 1e-4) dx = dx >= 0 ? 1e-4 : -1e-4;
    const dy = y1 - y0;

    const mLeft = this.screenToMath(0, 0).x;
    const mRight = this.screenToMath(this.screenWidth, 0).x;
    const steps = 350;

    if (dx > 0) {
      // 1. 우측으로 뻗는 경우 (x >= x0)
      if (mRight < x0) return;
      const startX = Math.max(x0, mLeft);
      const endX = mRight;
      if (startX > endX) return;

      const isStartOnScreen = (x0 >= mLeft);
      this._traceSpecialCurveBranch(
        ctx, g, gIdx, filterInside, isExport, steps,
        (i) => {
          const t = i / steps;
          return isStartOnScreen ? (x0 + (endX - x0) * Math.pow(t, 1.8)) : (startX + (endX - startX) * t);
        },
        (x) => y0 + dy * Math.sqrt(Math.max(0, (x - x0) / dx)),
        oy
      );
    } else {
      // 2. 좌측으로 뻗는 경우 (x <= x0)
      if (mLeft > x0) return;
      const startX = mLeft;
      const endX = Math.min(x0, mRight);
      if (startX > endX) return;

      const isStartOnScreen = (x0 <= mRight);
      this._traceSpecialCurveBranch(
        ctx, g, gIdx, filterInside, isExport, steps,
        (i) => {
          const t = i / steps;
          return isStartOnScreen ? (startX + (x0 - startX) * (1 - Math.pow(1 - t, 1.8))) : (startX + (endX - startX) * t);
        },
        (x) => y0 + dy * Math.sqrt(Math.max(0, (x0 - x) / -dx)),
        oy
      );
    }
  }

  // --- [인터랙티브 조작 핸들 (오직 그래프가 선택되었을 때만 정갈하게 표시)] ---
  drawHandles(ctx) {
    if (this.isCleanView) return;
    // [대표님 기획]: 그래프가 명시적으로 선택되었거나(isCurveSelected) 핸들 조작 중일 때만 핸들 노출!
    if (!this.isCurveSelected && this.selectedHandleIdx === null && this.draggedHandleIdx === null) {
      return;
    }
    const g = this.activeGraph;
    if (!g || !g.handles) return;
    // 🔒 [구간 분할 잠금 상태에서도 핸들러는 그대로 표시하여 개별 함수 모양(극점·기울기) 조절 허용!]

    g.handles.forEach((h, idx) => {
      if (h.hidden) return; // 숨겨진 핸들은 노출하지 않음

      const wp = this.engine.getHandleWorldPos(g, h);
      const s = this.mathToScreen(wp.x, wp.y);
      const isDragging = this.draggedHandleIdx === idx;
      const isPip = Boolean(this._isRenderingGraphSnapshot);
      const isActivelyDraggingInPip = Boolean(isPip && (this.isDraggingCurve || this.draggedHandleIdx !== null || this.isPanning || this._isResizingPipCard));
      const radius = isPip ? (isDragging ? 5.6 : 4.4) : (isDragging ? 8.5 : 6.5);

      // 선택된 점 깜빡임 펄스 링 (키보드 방향키 미세조정 상태)
      if (this.selectedHandleIdx === idx) {
        const pulse = (Math.sin(Date.now() / 150) + 1) / 2;
        ctx.beginPath();
        ctx.arc(s.x, s.y, radius + (isPip ? 3.5 : 5) + pulse * (isPip ? 4 : 6), 0, Math.PI * 2);
        ctx.fillStyle = `rgba(254, 202, 87, ${0.2 + pulse * 0.4})`;
        ctx.strokeStyle = '#feca57';
        ctx.lineWidth = isPip ? 1.5 : 2.0;
        ctx.fill();
        ctx.stroke();
      }

      // 🌟 [핸들 테마 연동: 라이트 모드 3D 엠보싱 링 & 다크 모드 네온 아우라] 🌟
      const curTheme = this.canvasThemes[this.currentThemeKey] || this.canvasThemes.white_paper;
      const isLight = curTheme.isLight || this.isMonochromeMode;

      ctx.save();

      const isTranslationAnchor = (h.type === 'center' || h.type === 'inflection' || h.type === 'vertex' || h.type === 'asymptote');
      let fillColor;
      if (isLight) {
        // [라이트 테마]: 고대비 3D 엠보싱 색상 (극대=딥레드, 극소=로열블루, 기준점/변곡/중심/꼭짓점=황금앰버)
        fillColor = isTranslationAnchor
          ? '#d97706'
          : (h.type === 'max'
            ? '#dc2626'
            : (h.type === 'min'
              ? '#2563eb'
              : '#ffffff'));
      } else {
        // [다크 테마]: 발광 네온 색상
        fillColor = isTranslationAnchor
          ? '#feca57'
          : (h.type === 'max'
            ? '#ff6b6b'
            : (h.type === 'min'
              ? '#54a0ff'
              : '#ffffff'));
      }

      if (isLight) {
        // 🌟 [라이트 모드 3D 엠보싱 렌더링]:
        // (1) 부드러운 드롭 섀도우 (종이 위에 볼록 솟아오른 물리적 핀 효과 — 창모드 드래그 중에는 iPad WebKit 가우시안 블러 부하 방지를 위해 생략 후 손을 떼면 즉시 복원)
        if (!isActivelyDraggingInPip) {
          ctx.shadowColor = 'rgba(15, 23, 42, 0.24)';
          ctx.shadowBlur = isPip ? (isDragging ? 5 : 3) : (isDragging ? 8 : 4.5);
          ctx.shadowOffsetX = 0;
          ctx.shadowOffsetY = isPip ? (isDragging ? 2 : 1) : (isDragging ? 3 : 1.5);
        }

        // (2) 외부 베이스 원 채우기
        ctx.beginPath();
        ctx.arc(s.x, s.y, radius, 0, Math.PI * 2);
        ctx.fillStyle = fillColor;
        ctx.fill();

        // (3) 순백색 내부 림 (또렷한 3D 입체감 부여)
        ctx.shadowColor = 'transparent';
        ctx.beginPath();
        ctx.arc(s.x, s.y, radius, 0, Math.PI * 2);
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = isPip ? (isDragging ? 2.1 : 1.7) : (isDragging ? 3.0 : 2.4);
        ctx.stroke();

        // (4) 외곽 윤곽선 (흰 종이 위에서도 핸들의 경계가 칼같이 선명하도록 보정)
        ctx.beginPath();
        ctx.arc(s.x, s.y, radius + (isPip ? 0.9 : 1.2), 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(30, 41, 59, 0.42)';
        ctx.lineWidth = isPip ? 0.85 : 1.0;
        ctx.stroke();

        // (5) 호버 또는 드래그 시 반응형 외곽 후광 (Aura Ring)
        if (isDragging) {
          ctx.beginPath();
          ctx.arc(s.x, s.y, radius + (isPip ? 4.2 : 6), 0, Math.PI * 2);
          ctx.strokeStyle = 'rgba(37, 99, 235, 0.55)';
          ctx.lineWidth = isPip ? 1.2 : 1.5;
          ctx.stroke();
        }
      } else {
        // 🌟 [다크 모드 네온 렌더링]:
        ctx.beginPath();
        ctx.arc(s.x, s.y, radius + (isPip ? (isDragging ? 4.2 : 2.8) : (isDragging ? 6 : 4)), 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(0, 210, 211, 0.22)';
        ctx.fill();

        ctx.beginPath();
        ctx.arc(s.x, s.y, radius, 0, Math.PI * 2);
        ctx.fillStyle = fillColor;
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = isPip ? 1.8 : 2.5;
        ctx.fill();
        ctx.stroke();
      }

      ctx.restore();

      // 3. 🌟 [대표님 특화: 극점 드래그 시 실시간 좌표 & 특이점 명칭 팝업 배지] 🌟
      if (isDragging) {
        const hName = (h.type === 'max')
          ? '극대'
          : ((h.type === 'min')
            ? '극소'
            : ((h.type === 'inflection')
              ? '변곡점'
              : ((h.type === 'center' || h.type === 'asymptote')
                ? (h.name || '대칭중심')
                : (h.type === 'vertex' ? (h.name || '꼭짓점') : (h.name || '점')))));
        const fmtCoord = (v) => (Math.abs(v) < 0.005 ? 0 : v).toFixed(2);
        const coordText = `${hName} (${fmtCoord(wp.x)}, ${fmtCoord(wp.y)})`;
        const tipY = s.y - radius - (isPip ? 12 : 16);
        this.drawPillBadge(ctx, coordText, s.x, tipY, {
          font: isPip ? 'bold 9.5px system-ui, -apple-system, sans-serif' : 'bold 11px system-ui, -apple-system, sans-serif',
          height: isPip ? 18 : 22,
          padX: isPip ? 6.5 : 9,
          bg: isLight ? 'rgba(255, 255, 255, 0.96)' : 'rgba(15, 23, 42, 0.94)',
          border: isLight ? 'rgba(37, 99, 235, 0.55)' : 'rgba(0, 210, 211, 0.7)',
          color: isLight ? '#1e293b' : '#ffffff',
          shadow: !isActivelyDraggingInPip
        });
      }
    });

    // [대표님 기획]: 사차함수 극소 높이 일치 시 수평 점선 가이드는 화면 간섭 및 오작동 방지를 위해 생략, 자석 스냅 손맛(철컥)만 유지
  }

  startPulseLoop() {
    if (this.pulseAnimId) return;
    let lastIdlePulseMs = 0;
    const loop = (nowTs) => {
      if (this.selectedHandleIdx !== null) {
        if (!this.isActivelyWritingOrInteracting()) {
          const ts = typeof nowTs === 'number' ? nowTs : performance.now();
          if (ts - lastIdlePulseMs >= 30) {
            lastIdlePulseMs = ts;
            this.requestRender();
          }
        }
        this.pulseAnimId = requestAnimationFrame(loop);
      } else {
        this.pulseAnimId = null;
        this.requestRender();
      }
    };
    this.pulseAnimId = requestAnimationFrame(loop);
  }

  // --- [PNG 바이너리에 300/600 DPI (pHYs 청크) 주입 엔진] ---
  injectDpiToBlob(blob, dpi = this.exportDPI) {
    return new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = () => {
        const buffer = reader.result;
        const bytes = new Uint8Array(buffer);

        // PNG 시그니처 확인 (8바이트: 89 50 4E 47 0D 0A 1A 0A)
        if (bytes.length < 33 || bytes[0] !== 0x89 || bytes[1] !== 0x50 || bytes[2] !== 0x4E || bytes[3] !== 0x47) {
          resolve(blob);
          return;
        }

        // 1 meter = 39.3701 inches -> pixels per meter (ppm)
        const ppm = Math.round(dpi / 0.0254);

        // pHYs 청크 데이터 (4바이트 type 'pHYs' + 9바이트 data)
        const physData = new Uint8Array(13);
        physData[0] = 0x70; physData[1] = 0x48; physData[2] = 0x59; physData[3] = 0x73; // 'pHYs'
        // ppmX (Big-endian)
        physData[4] = (ppm >>> 24) & 0xff;
        physData[5] = (ppm >>> 16) & 0xff;
        physData[6] = (ppm >>> 8) & 0xff;
        physData[7] = ppm & 0xff;
        // ppmY (Big-endian)
        physData[8] = (ppm >>> 24) & 0xff;
        physData[9] = (ppm >>> 16) & 0xff;
        physData[10] = (ppm >>> 8) & 0xff;
        physData[11] = ppm & 0xff;
        physData[12] = 1; // 1 = meter

        // CRC32 연산
        const crcTable = [];
        for (let n = 0; n < 256; n++) {
          let c = n;
          for (let k = 0; k < 8; k++) {
            c = ((c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1));
          }
          crcTable[n] = c;
        }
        let crc = 0xffffffff;
        for (let i = 0; i < physData.length; i++) {
          crc = crcTable[(crc ^ physData[i]) & 0xff] ^ (crc >>> 8);
        }
        crc = (crc ^ 0xffffffff) >>> 0;

        // 전체 pHYs 청크 생성 (4 length + 13 data + 4 crc = 21바이트)
        const physChunk = new Uint8Array(21);
        physChunk[0] = 0; physChunk[1] = 0; physChunk[2] = 0; physChunk[3] = 9;
        physChunk.set(physData, 4);
        physChunk[17] = (crc >>> 24) & 0xff;
        physChunk[18] = (crc >>> 16) & 0xff;
        physChunk[19] = (crc >>> 8) & 0xff;
        physChunk[20] = crc & 0xff;

        // IHDR 청크 바로 뒤(33바이트 지점)에 pHYs 청크 삽입
        const insertPos = 33;
        const newBytes = new Uint8Array(bytes.length + physChunk.length);
        newBytes.set(bytes.subarray(0, insertPos), 0);
        newBytes.set(physChunk, insertPos);
        newBytes.set(bytes.subarray(insertPos), insertPos + physChunk.length);

        resolve(new Blob([newBytes], { type: 'image/png' }));
      };
      reader.readAsArrayBuffer(blob);
    });
  }

  // --- [내보내기/복사 시 화면에 떠 있는 문제 카드 & 그래프 보관 카드 합성 엔진 (요소 필터 완벽 연동)] ---
  drawFloatingCardsForExport(ctx, filterOpts = null) {
    if (!ctx || typeof document === 'undefined') return;
    const effFilter = filterOpts || this._activeExportFilter || { includeProblem: true, includeGraph: true, includeInk: true };
    const incProb = effFilter.includeProblem !== false;
    const incGraph = effFilter.includeGraph !== false;
    const incInk = effFilter.includeInk !== false;

    const canvasRect = this.canvas ? this.canvas.getBoundingClientRect() : { left: 0, top: 0 };
    const selectors = [];
    if (incProb) {
      selectors.push('#problemCardWidget', '.extra-problem-card-widget');
    }
    if (incGraph) {
      selectors.push('#graphCardWidget', '.extra-graph-card-widget');
    }
    if (selectors.length === 0) return;

    const cardEls = Array.from(document.querySelectorAll(selectors.join(', '))).filter(el => {
      if (!el || el.style.display === 'none') return false;
      const cs = window.getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden') return false;
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0;
    });

    if (cardEls.length === 0) return;

    cardEls.sort((a, b) => {
      const zA = parseInt(a.style.zIndex || window.getComputedStyle(a).zIndex, 10) || 150;
      const zB = parseInt(b.style.zIndex || window.getComputedStyle(b).zIndex, 10) || 150;
      return zA - zB;
    });

    const isLight = document.body.classList.contains('theme-light') || this.isMonochromeMode;

    cardEls.forEach(el => {
      if (effFilter.onlyCardEl && el !== effFilter.onlyCardEl) return;
      const isMin = el.classList.contains('minimized');
      const titleEl = el.querySelector('.card-title-text');
      const titleText = titleEl ? titleEl.textContent.trim() : '';
      const headerEl = el.querySelector('.problem-card-header');
      const bodyEl = el.querySelector('.problem-card-body');
      const imgEl = el.querySelector('.problem-card-img');

      const offX = (this._exportCropOffset && this._exportCropOffset.x) || 0;
      const offY = (this._exportCropOffset && this._exportCropOffset.y) || 0;

      if (isMin && headerEl) {
        const hRect = headerEl.getBoundingClientRect();
        if (hRect.width > 0 && hRect.height > 0) {
          const hx = hRect.left - canvasRect.left - offX;
          const hy = hRect.top - canvasRect.top - offY;
          const hw = hRect.width;
          const hh = hRect.height;

          ctx.save();
          ctx.fillStyle = isLight ? '#f8fafc' : '#0f172a';
          ctx.strokeStyle = isLight ? '#cbd5e1' : '#334155';
          ctx.lineWidth = 1;
          ctx.beginPath();
          if (ctx.roundRect) ctx.roundRect(hx, hy, hw, hh, 8);
          else ctx.rect(hx, hy, hw, hh);
          ctx.fill();
          ctx.stroke();

          ctx.fillStyle = isLight ? '#1e293b' : '#f1f5f9';
          ctx.font = '700 12px "Pretendard", -apple-system, sans-serif';
          ctx.textBaseline = 'middle';
          ctx.textAlign = 'left';
          ctx.fillText('▸ ' + titleText, hx + 10, hy + hh / 2);
          ctx.restore();
        }
      }

      const isGraphCard = Boolean(
        el.id === 'graphCardWidget' ||
        el.classList.contains('extra-graph-card-widget') ||
        el.classList.contains('graph-card-widget')
      );
      const exportCardRef = isGraphCard
        ? ((el.id === 'graphCardWidget')
          ? 'primary'
          : (Array.isArray(this.extraGraphCards) ? this.extraGraphCards.find(c => c && c.el === el) : null))
        : null;
      const exportPipSnap = (isGraphCard && exportCardRef && typeof this._getMutablePipCardSnapshot === 'function')
        ? this._getMutablePipCardSnapshot(exportCardRef)
        : null;
      const isLiveTkExportVec = Boolean(
        exportPipSnap &&
        this._isToolkitCard(exportPipSnap) &&
        typeof this._canRenderToolkitCardLiveVector === 'function' &&
        this._canRenderToolkitCardLiveVector(exportPipSnap)
      );
      const adaptExportCardNeutralInk = Boolean(
        exportPipSnap &&
        (
          (!this._isToolkitCard(exportPipSnap) && Array.isArray(exportPipSnap.graphs) && exportPipSnap.graphs.length > 0) ||
          isLiveTkExportVec
        )
      );
      const liveGraphCvs = (isGraphCard && bodyEl)
        ? bodyEl.querySelector('.graph-card-live-canvas, .pip-graph-live-canvas')
        : null;
      const hasValidLiveGraphCvs = Boolean(
        adaptExportCardNeutralInk &&
        liveGraphCvs &&
        liveGraphCvs.style.display !== 'none' &&
        liveGraphCvs.width > 4 &&
        liveGraphCvs.height > 4
      );
      const primaryStudioSource = (isGraphCard && !adaptExportCardNeutralInk && el.id === 'graphCardWidget' && this.graphCardImage)
        ? ((
          typeof HTMLCanvasElement !== 'undefined' &&
          this.graphCardImage instanceof HTMLCanvasElement &&
          !this.graphCardImage._evicted &&
          this.graphCardImage.width > 4 &&
          this.graphCardImage.height > 4
        ) ? this.graphCardImage : ((
          this.graphCardImage.complete &&
          this.graphCardImage.naturalWidth > 4 &&
          this.graphCardImage.naturalHeight > 4
        ) ? this.graphCardImage : null))
        : null;
      const extraStudioSource = (isGraphCard && !adaptExportCardNeutralInk && el.id !== 'graphCardWidget' && exportCardRef && typeof exportCardRef === 'object' && exportCardRef.sourceCanvas && !exportCardRef.sourceCanvas._evicted && exportCardRef.sourceCanvas.width > 4 && exportCardRef.sourceCanvas.height > 4)
        ? exportCardRef.sourceCanvas
        : null;
      const studioSource = primaryStudioSource || extraStudioSource;
      const hasValidStudioSource = Boolean(studioSource);
      const hasValidExportCropCvs = Boolean(el._exportHiResCropCanvas && el._exportHiResCropCanvas.width > 4 && el._exportHiResCropCanvas.height > 4);
      const hasValidImg = Boolean(imgEl && imgEl.complete && imgEl.naturalWidth > 0);

      if (!isMin && bodyEl && (hasValidLiveGraphCvs || hasValidStudioSource || hasValidExportCropCvs || hasValidImg)) {
        const bRect = bodyEl.getBoundingClientRect();
        if (bRect.width > 0 && bRect.height > 0) {
          const bx = bRect.left - canvasRect.left - offX;
          const by = bRect.top - canvasRect.top - offY;
          const bw = bRect.width;
          const studioW = studioSource ? (studioSource.naturalWidth || studioSource.width || 0) : 0;
          const studioH = studioSource ? (studioSource.naturalHeight || studioSource.height || 0) : 0;
          const natAspect = hasValidExportCropCvs
            ? (el._exportHiResCropCanvas._fullCropAspect || (bRect.height / bRect.width))
            : (hasValidLiveGraphCvs
              ? (bRect.height / bRect.width)
              : ((studioW > 4 && studioH > 4)
                ? (studioH / studioW)
                : ((imgEl && imgEl.naturalHeight > 4 && imgEl.naturalWidth > 4)
                  ? (imgEl.naturalHeight / imgEl.naturalWidth)
                  : (bRect.height / bRect.width))));
          const bh = Math.max(1, Math.round(bw * natAspect));

          ctx.save();
          ctx.fillStyle = isGraphCard ? (isLight ? '#ffffff' : '#13151a') : '#ffffff';
          ctx.strokeStyle = isLight ? '#cbd5e1' : '#475569';
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          if (ctx.roundRect) ctx.roundRect(bx, by, bw, bh, isGraphCard ? 0 : 8);
          else ctx.rect(bx, by, bw, bh);
          if (!adaptExportCardNeutralInk) {
            ctx.fill();
          }

          ctx.save();
          ctx.clip();
          ctx.imageSmoothingEnabled = true;
          ctx.imageSmoothingQuality = 'high';
          const bzCard = (typeof this._getCardCurrentStageScale === 'function')
            ? Math.max(0.25, this._getCardCurrentStageScale(el))
            : Math.max(0.25, this.boardZoom || 1.0);
          const unzoomedW = Math.max(1, bw / bzCard);
          const unzoomedH = Math.max(1, bh / bzCard);
          let cleanPipCanvas = null;
          if (isGraphCard && exportCardRef && exportPipSnap) {
            const pipSnap = exportPipSnap;
            const isNormalVecPip = Boolean(!this._isToolkitCard(pipSnap) && Array.isArray(pipSnap.graphs) && pipSnap.graphs.length > 0 && typeof this._withPipCardGraphState === 'function');
            if (isNormalVecPip || isLiveTkExportVec) {
              let ctxExportScale = 2.5;
              if (typeof ctx.getTransform === 'function') {
                const tr = ctx.getTransform();
                if (tr && Number.isFinite(tr.a) && Number.isFinite(tr.b)) {
                  const m = Math.hypot(tr.a, tr.b);
                  if (m > 0.1) ctxExportScale = m;
                }
              }
              const pipScale = Math.min(
                8.5,
                3840 / Math.max(1, unzoomedW, unzoomedH),
                Math.max(3.0, ctxExportScale * bzCard)
              );
              cleanPipCanvas = document.createElement('canvas');
              cleanPipCanvas.width = Math.max(1, Math.round(unzoomedW * pipScale));
              cleanPipCanvas.height = Math.max(1, Math.round(unzoomedH * pipScale));
              const pCtx = cleanPipCanvas.getContext('2d');
              if (pCtx) {
                pCtx.save();
                pCtx.scale(pipScale, pipScale);
                if (isNormalVecPip) {
                  this._withPipCardGraphState(pipSnap, unzoomedW, unzoomedH, () => {
                    const pipTheme = (this.canvasThemes && this.canvasThemes[this.currentThemeKey]) || { bg: '#ffffff', isLight: true };
                    pCtx.fillStyle = this.isMonochromeMode ? '#ffffff' : (pipTheme.bg || '#ffffff');
                    pCtx.fillRect(0, 0, unzoomedW, unzoomedH);
                    if (this.showGuides) this.drawGuides(pCtx, this._snapshotCropBounds, true);
                    if (this.showInverseGuide) this.drawInverseGuide(pCtx);
                    if (this.showAsymptotes) this.drawAllAsymptotes(pCtx, true);
                    if (this.showAxes) this.drawAxes(pCtx, this._snapshotCropBounds, true);
                    if (this.showAxes && this.showGridNumbers) this.drawGridNumbers(pCtx, this._snapshotCropBounds, true);
                    this.drawAllCurves(pCtx, true);
                    if (this.usePiecewise && this.graphs.length >= 1) {
                      this.drawPiecewiseBoundaries(pCtx, true);
                    }
                    this.drawDropLines(pCtx, true);
                    this.drawTextLabels(pCtx, true);
                  });
                } else {
                  const okTk = (typeof this._renderToolkitCardOnCanvas === 'function')
                    ? this._renderToolkitCardOnCanvas(pCtx, pipSnap, unzoomedW, unzoomedH)
                    : false;
                  if (!okTk) {
                    pCtx.restore();
                    try { cleanPipCanvas.width = 1; cleanPipCanvas.height = 1; } catch (_) { }
                    cleanPipCanvas = null;
                  }
                }
                if (cleanPipCanvas) pCtx.restore();
              }
            }
          }
          const hiResSource = (el._exportHiResCropCanvas && el._exportHiResCropCanvas.width > 4 ? el._exportHiResCropCanvas : null) || cleanPipCanvas || (hasValidLiveGraphCvs
            ? liveGraphCvs
            : (studioSource || ((
              el.id === 'problemCardWidget' &&
              this.problemCardImage &&
              typeof HTMLCanvasElement !== 'undefined' &&
              this.problemCardImage instanceof HTMLCanvasElement &&
              !this.problemCardImage._evicted &&
              this.problemCardImage.width > 4 &&
              this.problemCardImage.height > 4
            ) ? this.problemCardImage : (
              el.id === 'problemCardWidget' &&
              this.problemCardImage &&
              this.problemCardImage.complete &&
              this.problemCardImage.naturalWidth > 4 &&
              this.problemCardImage.naturalHeight > 4
            ) ? this.problemCardImage : (
              el.classList.contains('extra-problem-card-widget') &&
              Array.isArray(this.extraProblemCards)
                ? (() => {
                  const found = this.extraProblemCards.find(
                    c => c && c.el === el && c.sourceCanvas && !c.sourceCanvas._evicted && c.sourceCanvas.width > 4 && c.sourceCanvas.height > 4
                  );
                  return (found && found.sourceCanvas) ? found.sourceCanvas : imgEl;
                })()
                : imgEl
            ))));
          ctx.save();
          if (this.isMonochromeMode && !cleanPipCanvas) {
            ctx.filter = 'grayscale(100%) contrast(108%)';
          }
          const subRect = (hasValidExportCropCvs && el._exportHiResCropCanvas._subRect) ? el._exportHiResCropCanvas._subRect : null;
          if (subRect) {
            if (hasValidImg) {
              ctx.drawImage(imgEl, bx, by, bw, bh);
            }
            ctx.drawImage(
              el._exportHiResCropCanvas,
              bx + subRect.uL * bw,
              by + subRect.uT * bh,
              subRect.uW * bw,
              subRect.uH * bh
            );
          } else if (hiResSource) {
            ctx.drawImage(hiResSource, bx, by, bw, bh);
          }
          ctx.restore();
          if (cleanPipCanvas) {
            try { cleanPipCanvas.width = 1; cleanPipCanvas.height = 1; } catch (e) { }
          }
          if (incInk) {
            const cardStrokes = (el.id === 'problemCardWidget')
              ? (this.problemInkStrokes || [])
              : (el.id === 'graphCardWidget'
                ? (this.graphInkStrokes || [])
                : (el._cardInkStrokes || []));
            if (Array.isArray(cardStrokes) && cardStrokes.length > 0) {
              const isProbCard = (el.id === 'problemCardWidget' || el.classList.contains('extra-problem-card-widget'));
              const cardThemeObj = (this.canvasThemes && this.canvasThemes[this.currentThemeKey]) || { isLight: true };
              const cardSurfaceLight = Boolean(isProbCard || cardThemeObj.isLight || this.isMonochromeMode);
              let sizeScale;
              if (isProbCard) {
                const refW = (el.id === 'problemCardWidget') ? 520 : 480;
                sizeScale = Math.max(0.6, unzoomedW / refW) * bzCard;
              } else {
                sizeScale = (typeof this.getPipCardFinePenScale === 'function'
                  ? this.getPipCardFinePenScale(exportCardRef, unzoomedW, unzoomedH)
                  : 0.54) * bzCard;
              }
              for (let pass = 0; pass < 2; pass++) {
                const wantHl = (pass === 0);
                cardStrokes.forEach(st => {
                  if (!st || !st.points || st.points.length === 0) return;
                  if (Boolean(st.isHighlighter) !== wantHl) return;
                  ctx.save();
                  if (wantHl && cardSurfaceLight && !this.isMonochromeMode) {
                    ctx.globalCompositeOperation = 'multiply';
                  }
                  let col = st.color || '#1e293b';
                  if (this.isMonochromeMode) {
                    col = st.isHighlighter ? '#cbd5e1' : '#000000';
                  } else if (st.isHighlighter) {
                    col = this.resolveHighlighterStrokeColor(col, cardSurfaceLight);
                  } else if (isProbCard && (col.toLowerCase() === '#ffffff' || col.toLowerCase() === '#fff')) {
                    col = '#0f172a';
                  } else if (adaptExportCardNeutralInk) {
                    const cLow = col.toLowerCase();
                    if (cardSurfaceLight && (cLow === '#ffffff' || cLow === '#fff' || cLow === '#f8fafc')) {
                      col = '#1e293b';
                    } else if (!cardSurfaceLight && (cLow === '#1e293b' || cLow === '#0f172a' || cLow === '#000000' || cLow === '#222f3e' || cLow === '#2d3436')) {
                      col = '#f8fafc';
                    }
                  }
                  ctx.strokeStyle = col;
                  ctx.fillStyle = col;
                  ctx.lineCap = 'round';
                  ctx.lineJoin = 'round';
                  const baseSize = (st.size || 3.5) * sizeScale;
                  const ghostMul = (typeof st._ghostAlpha === 'number') ? st._ghostAlpha : 1.0;
                  const hlAlphaExp = (st.isHighlighter && typeof this.resolveHighlighterAlpha === 'function')
                    ? this.resolveHighlighterAlpha(col, cardSurfaceLight)
                    : 0.36;
                  ctx.globalAlpha = (st.isHighlighter ? hlAlphaExp : 1.0) * ghostMul;
                  const hlW = st.highlighterSize ? (st.highlighterSize * sizeScale) : Math.max(8, baseSize * 2.8);
                  ctx.lineWidth = st.isHighlighter ? Math.max(3, hlW) : Math.max(isProbCard ? 1.5 : 0.85, baseSize);
                  if (st.isShape && st.cardShape && this.drawCardRecognizedShape(ctx, st, bx, by, bw, bh, baseSize)) {
                    ctx.restore();
                    return;
                  }
                  const rawPts = st.points.map(pt => ({
                    x: bx + pt.nx * bw,
                    y: by + pt.ny * bh,
                    p: pt.p !== undefined ? pt.p : 0.5
                  }));
                  const pts = (st.isShape || st._inPlaceStreamlined || rawPts.length <= 1) ? rawPts : [rawPts[0]];
                  if (!st.isShape && !st._inPlaceStreamlined && rawPts.length > 1) {
                    for (let i = 1; i < rawPts.length - 1; i++) {
                      const prev = pts[pts.length - 1];
                      const curr = rawPts[i];
                      pts.push({
                        x: prev.x * 0.22 + curr.x * 0.78,
                        y: prev.y * 0.22 + curr.y * 0.78,
                        p: prev.p * 0.22 + curr.p * 0.78
                      });
                    }
                    pts.push(rawPts[rawPts.length - 1]);
                  }
                  const penStyle = st.isHighlighter ? 'ballpen' : (st.penStyle || 'ballpen');
                  this.drawPenStyledPointArray(ctx, pts, st.isHighlighter ? ctx.lineWidth : baseSize, penStyle, 0, Boolean(st.isHighlighter), Boolean(st.isDashed));
                  ctx.restore();
                });
              }
            }
          }
          if (!this._omitStickersForViewerSnapshot && !effFilter.omitCardStickers) {
            const cardStickers = this.getCardStickersArray(el);
            if (Array.isArray(cardStickers) && cardStickers.length > 0) {
              cardStickers.forEach(stk => {
                if (!stk || stk.revealed) return;
                const sx = bx + stk.nx * bw;
                const sy = by + stk.ny * bh;
                const sw = stk.nw * bw;
                const sh = stk.nh * bh;
                if (sw < 4 || sh < 4) return;
                ctx.save();
                const grad = ctx.createLinearGradient(sx, sy, sx + sw, sy + sh);
                grad.addColorStop(0, '#fef08a');
                grad.addColorStop(0.68, '#fde047');
                grad.addColorStop(1, '#facc15');
                ctx.beginPath();
                if (ctx.roundRect) ctx.roundRect(sx, sy, sw, sh, 6);
                else ctx.rect(sx, sy, sw, sh);
                ctx.fillStyle = grad;
                ctx.fill();
                ctx.lineWidth = 1.4;
                ctx.strokeStyle = '#eab308';
                ctx.stroke();
                ctx.restore();
              });
            }
          }
          ctx.restore();

          if (!isGraphCard && !el.classList.contains('pip-locked-mode') && !el.classList.contains('pip-stealth-locked')) {
            ctx.stroke();
          }
          ctx.restore();
        }
      }
    });
  }

  // --- [📈 스캔된 직사각형 이미지 내부의 개별 그래프(#1, #2...) 터치 핫스팟 좌표 추출] ---
  extractGraphHotspotsForBounds(smartBounds = null, filterOpts = null) {
    const effFilter = filterOpts || this._activeExportFilter || { includeProblem: true, includeGraph: true, includeInk: true };
    if (effFilter.includeGraph === false) return [];

    const cropX = smartBounds ? smartBounds.x : 0;
    const cropY = smartBounds ? smartBounds.y : 0;
    const cropW = Math.max(1, smartBounds ? smartBounds.width : (this.screenWidth || window.innerWidth));
    const cropH = Math.max(1, smartBounds ? smartBounds.height : (this.screenHeight || window.innerHeight));
    const canvasRect = this.canvas ? this.canvas.getBoundingClientRect() : { left: 0, top: 0 };

    const hotspots = [];
    const floatingCardRects = [];
    const toClippedNormRect = (left, top, right, bottom) => {
      const x1 = Math.max(0, Math.min(1, (left - cropX) / cropW));
      const y1 = Math.max(0, Math.min(1, (top - cropY) / cropH));
      const x2 = Math.max(0, Math.min(1, (right - cropX) / cropW));
      const y2 = Math.max(0, Math.min(1, (bottom - cropY) / cropH));
      const nw = x2 - x1;
      const nh = y2 - y1;
      if (nw < 0.02 || nh < 0.02) return null;
      return { nx: x1, ny: y1, nw, nh };
    };
    const computeOverlapRatio = (a, b) => {
      const ix = Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left));
      const iy = Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
      const inter = ix * iy;
      if (inter <= 0) return 0;
      const areaA = Math.max(1, (a.right - a.left) * (a.bottom - a.top));
      return inter / areaA;
    };

    // 1. 판서 모드에 떠 있는 기본 그래프 보관 카드
    const gWidget = document.getElementById('graphCardWidget');
    if (gWidget && gWidget.style.display !== 'none' && !gWidget.classList.contains('minimized')) {
      const bodyEl = gWidget.querySelector('.problem-card-body');
      const livePrimarySnap = typeof this._getMutablePipCardSnapshot === 'function'
        ? this._getMutablePipCardSnapshot('primary')
        : null;
      if (livePrimarySnap) {
        if (bodyEl) {
          const cw = Math.max(160, Math.round(parseFloat(gWidget.style.width) || bodyEl.clientWidth || 430));
          const ch = Math.max(60, Math.round(parseFloat(bodyEl.style.height) || bodyEl.clientHeight || (cw * (this.graphCardAspect || 0.82))));
          livePrimarySnap._isPipCardSnapshot = true;
          livePrimarySnap._pipCardW = cw;
          livePrimarySnap._pipCardH = ch;
        }
        if (typeof this._buildFullGraphInkStrokesFromPipCard === 'function') {
          livePrimarySnap.graphInkStrokes = (effFilter.includeInk === false)
            ? []
            : this._compactStrokesArray(this._buildFullGraphInkStrokesFromPipCard('primary'));
        }
        this._savePipCardSnapshot('primary', livePrimarySnap);
      }
      const snap = this.primaryGraphCardSnapshot || (this.graphCardData && this.graphCardData.graphSnapshot) || (this._coveredGraphStateBackup ? JSON.stringify(this._coveredGraphStateBackup) : null);
      if (bodyEl && snap) {
        const bRect = bodyEl.getBoundingClientRect();
        if (bRect.width > 0 && bRect.height > 0) {
          const left = bRect.left - canvasRect.left;
          const top = bRect.top - canvasRect.top;
          const right = bRect.right - canvasRect.left;
          const bottom = bRect.bottom - canvasRect.top;
          const norm = toClippedNormRect(left, top, right, bottom);
          if (norm) {
            floatingCardRects.push({ left, top, right, bottom });
            hotspots.push({
              id: 'graph_card_1',
              caseIdx: 1,
              label: '',
              nx: norm.nx,
              ny: norm.ny,
              nw: norm.nw,
              nh: norm.nh,
              graphSnapshot: typeof snap === 'string' ? snap : JSON.stringify(snap)
            });
          }
        }
      }
    }

    // 2. 판서 모드에 떠 있는 추가 그래프 보관 카드
    if (Array.isArray(this.extraGraphCards) && this.extraGraphCards.length > 0) {
      this.extraGraphCards.forEach((c, idx) => {
        if (!c || !c.el || c.el.style.display === 'none' || c.isMin || c.el.classList.contains('minimized')) return;
        const bodyEl = c.el.querySelector('.problem-card-body');
        const liveExtraSnap = typeof this._getMutablePipCardSnapshot === 'function'
          ? this._getMutablePipCardSnapshot(c)
          : null;
        if (liveExtraSnap) {
          if (bodyEl) {
            const cw = Math.max(160, Math.round(parseFloat(c.el.style.width) || bodyEl.clientWidth || 430));
            const ch = Math.max(60, Math.round(parseFloat(bodyEl.style.height) || bodyEl.clientHeight || (cw * (c.aspect || 0.82))));
            liveExtraSnap._isPipCardSnapshot = true;
            liveExtraSnap._pipCardW = cw;
            liveExtraSnap._pipCardH = ch;
          }
          if (typeof this._buildFullGraphInkStrokesFromPipCard === 'function') {
            liveExtraSnap.graphInkStrokes = (effFilter.includeInk === false)
              ? []
              : this._compactStrokesArray(this._buildFullGraphInkStrokesFromPipCard(c));
          }
          this._savePipCardSnapshot(c, liveExtraSnap);
        }
        const snap = c.graphSnapshot;
        if (bodyEl && snap) {
          const bRect = bodyEl.getBoundingClientRect();
          if (bRect.width > 0 && bRect.height > 0) {
            const left = bRect.left - canvasRect.left;
            const top = bRect.top - canvasRect.top;
            const right = bRect.right - canvasRect.left;
            const bottom = bRect.bottom - canvasRect.top;
            const norm = toClippedNormRect(left, top, right, bottom);
            if (norm) {
              floatingCardRects.push({ left, top, right, bottom });
              hotspots.push({
                id: `graph_card_${c.caseIdx || idx + 2}`,
                caseIdx: c.caseIdx || idx + 2,
                label: '',
                nx: norm.nx,
                ny: norm.ny,
                nw: norm.nw,
                nh: norm.nh,
                graphSnapshot: typeof snap === 'string' ? snap : JSON.stringify(snap)
              });
            }
          }
        }
      });
    }

    // 2.5. [캔버스에 고정(S)]으로 찍어 둔 벡터 그래프 스탬프 및 합성함수 스탬프 핫스팟 추출
    if (this.isGraphCovered && Array.isArray(this.inkStrokes) && this.inkStrokes.length > 0) {
      const stampEntries = [];
      this.inkStrokes.forEach((st, stIdx) => {
        if (!st || !st.isGraphStamp || st.isProblemStamp || !st.graphStamp || !Array.isArray(st.points) || st.points.length < 2) return;
        const onActiveSurface = this.pdfPageBoardData
          ? Boolean(st.onPdfBoard)
          : (!st.onPdfBoard && (st.target || 'board') === 'board');
        if (!onActiveSurface) return;

        const gs = st.graphStamp;
        const isVectorStamp = Boolean(gs.kind === 'vector' && gs.snap && Array.isArray(gs.snap.graphs) && gs.snap.graphs.length > 0);
        const tkStampMeta = this._isToolkitCard(gs) ? this._getToolkitCardMeta(gs) : null;
        const isToolkitStamp = Boolean(tkStampMeta && tkStampMeta.state);
        if (!isVectorStamp && !isToolkitStamp) return;

        const p0 = this.pdfPageBoardData ? this.mathToScreen(st.points[0].x, st.points[0].y) : this.boardToScreen(st.points[0].x, st.points[0].y);
        const p1 = this.pdfPageBoardData ? this.mathToScreen(st.points[1].x, st.points[1].y) : this.boardToScreen(st.points[1].x, st.points[1].y);
        const left = Math.min(p0.x, p1.x);
        const right = Math.max(p0.x, p1.x);
        const top = Math.min(p0.y, p1.y);
        const bottom = Math.max(p0.y, p1.y);
        if ((right - left) < 24 || (bottom - top) < 24) return;

        const rectObj = { left, top, right, bottom };
        if (floatingCardRects.some(fr => computeOverlapRatio(rectObj, fr) >= 0.72)) return;
        const norm = toClippedNormRect(left, top, right, bottom);
        if (!norm) return;

        let snapPayload = null;
        if (isVectorStamp) {
          const snapCopy = JSON.parse(JSON.stringify(gs.snap));
          const cw = Math.max(160, Math.round(gs.logicalW || snapCopy._pipCardW || 430));
          const ch = Math.max(60, Math.round(gs.logicalH || snapCopy._pipCardH || 353));
          snapCopy._isPipCardSnapshot = true;
          snapCopy._pipCardW = cw;
          snapCopy._pipCardH = ch;
          if (effFilter.includeInk === false) {
            snapCopy.graphInkStrokes = [];
          } else if (Array.isArray(gs.cardStrokes) && gs.cardStrokes.length > 0 && typeof this._convertCardStrokeListToFullGraphInkStrokes === 'function') {
            snapCopy.graphInkStrokes = this._compactStrokesArray(
              this._convertCardStrokeListToFullGraphInkStrokes(JSON.parse(JSON.stringify(gs.cardStrokes)), snapCopy, cw, ch)
            );
          } else if (!Array.isArray(snapCopy.graphInkStrokes)) {
            snapCopy.graphInkStrokes = [];
          }
          snapPayload = JSON.stringify(snapCopy);
        } else if (isToolkitStamp) {
          snapPayload = JSON.stringify({
            isToolkitCard: true,
            toolkitCard: tkStampMeta,
            isNAxisStudioCard: tkStampMeta.toolId === 'n_axis_composite',
            isPipLocked: true,
            graphs: [],
            nAxisStudioState: tkStampMeta.toolId === 'n_axis_composite' ? tkStampMeta.state : undefined
          });
        }
        if (!snapPayload) return;

        const nextHs = {
          id: `graph_stamp_${st.id || stIdx}`,
          caseIdx: hotspots.length + stampEntries.length + 1,
          label: '',
          nx: norm.nx,
          ny: norm.ny,
          nw: norm.nw,
          nh: norm.nh,
          graphSnapshot: snapPayload
        };
        const dupIdx = stampEntries.findIndex(prev => computeOverlapRatio(prev.rect, rectObj) >= 0.72 && computeOverlapRatio(rectObj, prev.rect) >= 0.72);
        if (dupIdx !== -1) {
          stampEntries[dupIdx] = { rect: rectObj, hs: nextHs };
        } else {
          stampEntries.push({ rect: rectObj, hs: nextHs });
        }
      });
      stampEntries.forEach(entry => hotspots.push(entry.hs));
    }

    // 3. 실시간 그래프 모드(!isGraphCovered)에서 공유한 경우 전체 그래프 영역을 #1 핫스팟으로 등록
    if (hotspots.length === 0 && !this.isGraphCovered && this.graphs && this.graphs.length > 0) {
      hotspots.push({
        id: 'graph_live_1',
        caseIdx: 1,
        label: '#1',
        nx: 0.04,
        ny: 0.04,
        nw: 0.92,
        nh: 0.92,
        graphSnapshot: this.getPureGraphSnapshot()
      });
    }

    return hotspots;
  }

  // --- [🟨 스캔된 직사각형 이미지 내부의 가림막 스티커(칠판 + 문제/그래프 카드) 터치 핫스팟 추출] ---
  extractStickerHotspotsForBounds(smartBounds = null, filterOpts = null) {
    const effFilter = filterOpts || this._activeExportFilter || { includeProblem: true, includeGraph: true, includeInk: true };
    const incProb = effFilter.includeProblem !== false;
    const incGraph = effFilter.includeGraph !== false;
    const incInk = effFilter.includeInk !== false;

    const cropX = smartBounds ? smartBounds.x : 0;
    const cropY = smartBounds ? smartBounds.y : 0;
    const cropW = Math.max(1, smartBounds ? smartBounds.width : (this.screenWidth || window.innerWidth));
    const cropH = Math.max(1, smartBounds ? smartBounds.height : (this.screenHeight || window.innerHeight));
    const canvasRect = this.canvas ? this.canvas.getBoundingClientRect() : { left: 0, top: 0 };

    const stickerHotspots = [];

    // 1. 칠판/그래프 캔버스 위 스티커
    if (Array.isArray(this.boardStickers) && this.boardStickers.length > 0) {
      this.boardStickers.forEach((stk) => {
        if (!stk) return;
        const allowStk = (stk.fromProblemStamp || stk.onPdfBoard)
          ? incProb
          : (((stk.isStampedCardSticker && !stk.fromProblemStamp) || stk.target === 'graph')
            ? incGraph
            : incInk);
        if (!allowStk) return;
        const r = this.getBoardStickerScreenRect(stk);
        if (!r || r.w < 4 || r.h < 4) return;
        stickerHotspots.push({
          id: stk.id,
          nx: Math.max(0, Math.min(0.99, (r.x - cropX) / cropW)),
          ny: Math.max(0, Math.min(0.99, (r.y - cropY) / cropH)),
          nw: Math.max(0.01, Math.min(1.0, r.w / cropW)),
          nh: Math.max(0.01, Math.min(1.0, r.h / cropH)),
          revealed: Boolean(stk.revealed),
          color: stk.color || '#facc15'
        });
      });
    }

    // 2. 문제 카드 및 그래프 보관 카드 위 스티커
    const selectors = [];
    if (incProb) selectors.push('#problemCardWidget', '.extra-problem-card-widget');
    if (incGraph && this.isGraphCovered) selectors.push('#graphCardWidget', '.extra-graph-card-widget');
    if (typeof document !== 'undefined' && selectors.length > 0) {
      const cardEls = Array.from(document.querySelectorAll(selectors.join(', '))).filter(el => {
        if (!el || el.style.display === 'none' || el.classList.contains('minimized')) return false;
        const cs = window.getComputedStyle(el);
        return cs.display !== 'none' && cs.visibility !== 'hidden';
      });
      cardEls.forEach((el) => {
        const bodyEl = el.querySelector('.problem-card-body');
        if (!bodyEl) return;
        const bRect = bodyEl.getBoundingClientRect();
        if (bRect.width <= 0 || bRect.height <= 0) return;
        const arr = this.getCardStickersArray(el);
        if (!Array.isArray(arr) || arr.length === 0) return;
        const bx = bRect.left - canvasRect.left;
        const by = bRect.top - canvasRect.top;
        arr.forEach((stk) => {
          if (!stk) return;
          const sx = bx + stk.nx * bRect.width;
          const sy = by + stk.ny * bRect.height;
          const sw = stk.nw * bRect.width;
          const sh = stk.nh * bRect.height;
          stickerHotspots.push({
            id: stk.id,
            nx: Math.max(0, Math.min(0.99, (sx - cropX) / cropW)),
            ny: Math.max(0, Math.min(0.99, (sy - cropY) / cropH)),
            nw: Math.max(0.01, Math.min(1.0, sw / cropW)),
            nh: Math.max(0.01, Math.min(1.0, sh / cropH)),
            revealed: Boolean(stk.revealed),
            color: stk.color || '#facc15'
          });
        });
      });
    }

    return stickerHotspots;
  }

  // --- [📐 선택된 요소(문제·그래프·필기) 영역만 자동 감지하는 직사각형 바운딩 박스 계산 엔진] ---
  getSmartExportBounds(filterOpts = null) {
    // 🌟 [대표님 핵심 기획: PDF 통모드(페이지 모드)는 뷰어·내보내기 시 100% 원본 PDF 페이지 사이즈로 1:1 고정!] 🌟
    // 통모드에서 뷰어로 보거나 PNG/PDF로 저장할 때 페이지 바깥 여백이 붙거나 페이지마다 비율이 달라지지 않도록,
    // 무조건 원본 PDF 페이지 사각형(mathW × mathH) 그대로 스캔하여 정품 PDF와 100% 동일한 규격을 보장합니다!
    if (this.isGraphCovered && this.pdfPageBoardData && this.pdfPageBoardData.mathW && this.pdfPageBoardData.mathH) {
      const cx = this.pdfPageBoardData.centerX || 0;
      const cy = this.pdfPageBoardData.centerY || 0;
      const pTL = this.mathToScreen(cx - this.pdfPageBoardData.mathW / 2, cy + this.pdfPageBoardData.mathH / 2);
      const pBR = this.mathToScreen(cx + this.pdfPageBoardData.mathW / 2, cy - this.pdfPageBoardData.mathH / 2);
      const pageX = Math.round(Math.min(pTL.x, pBR.x));
      const pageY = Math.round(Math.min(pTL.y, pBR.y));
      const pageW = Math.max(10, Math.round(Math.abs(pBR.x - pTL.x)));
      const pageH = Math.max(10, Math.round(Math.abs(pBR.y - pTL.y)));
      return { x: pageX, y: pageY, width: pageW, height: pageH, w: pageW, h: pageH };
    }

    const effFilter = filterOpts || this._activeExportFilter || { includeProblem: true, includeGraph: true, includeInk: true };
    const incProb = effFilter.includeProblem !== false;
    const incGraph = effFilter.includeGraph !== false;
    const incInk = effFilter.includeInk !== false;

    const activeTarget = (this.isGraphCovered && !this.pdfPageBoardData) ? 'board' : 'graph';
    const activeStrokes = (incInk || incGraph || incProb) ? (this.inkStrokes || []).filter(s => {
      if (!s) return false;
      if (s.isProblemStamp ? !incProb : (s.isGraphStamp ? !incGraph : !incInk)) return false;
      if (this.pdfPageBoardData) return Boolean(s.onPdfBoard);
      if ((s.target || 'board') !== activeTarget) return false;
      if (activeTarget === 'graph' && Boolean(s.onPdfBoard)) return false;
      return true;
    }) : [];

    const canvasRect = this.canvas ? this.canvas.getBoundingClientRect() : { left: 0, top: 0 };
    const selectors = [];
    if (incProb) selectors.push('#problemCardWidget', '.extra-problem-card-widget');
    if (incGraph) selectors.push('#graphCardWidget', '.extra-graph-card-widget');

    const cardEls = (typeof document !== 'undefined' && selectors.length > 0)
      ? Array.from(document.querySelectorAll(selectors.join(', '))).filter(el => {
        if (!el || el.style.display === 'none') return false;
        const cs = window.getComputedStyle(el);
        if (cs.display === 'none' || cs.visibility === 'hidden') return false;
        const r = el.getBoundingClientRect();
        return r.width > 0 && r.height > 0;
      })
      : [];

    const hasPdfBoard = Boolean(incProb && this.pdfPageBoardData);
    const hasLiveGraph = Boolean(incGraph && !this.isGraphCovered && this.graphs && this.graphs.length > 0);
    const activeBoardStickers = (this.boardStickers || []).filter(stk => {
      if (!stk) return false;
      const allowStk = (stk.fromProblemStamp || stk.onPdfBoard)
        ? incProb
        : (((stk.isStampedCardSticker && !stk.fromProblemStamp) || stk.target === 'graph')
          ? incGraph
          : incInk);
      if (!allowStk) return false;
      return Boolean(this.getBoardStickerScreenRect(stk));
    });

    if (activeStrokes.length === 0 && activeBoardStickers.length === 0 && cardEls.length === 0 && !hasPdfBoard && !hasLiveGraph) {
      return null;
    }

    const isBoardMode = Boolean(this.isGraphCovered && !this.pdfPageBoardData);
    const safeBz = isBoardMode ? Math.max(0.2, Math.min(4.0, this.boardZoom || 1.0)) : 1.0;

    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    let rawMinX = Infinity, rawMinY = Infinity, rawMaxX = -Infinity, rawMaxY = -Infinity;
    const expand = (x, y, pad = 0) => {
      if (!Number.isFinite(x) || !Number.isFinite(y)) return;
      if (x < rawMinX) rawMinX = x;
      if (y < rawMinY) rawMinY = y;
      if (x > rawMaxX) rawMaxX = x;
      if (y > rawMaxY) rawMaxY = y;
      if (x - pad < minX) minX = x - pad;
      if (y - pad < minY) minY = y - pad;
      if (x + pad > maxX) maxX = x + pad;
      if (y + pad > maxY) maxY = y + pad;
    };

    // 1. 선택된 필기 획 스캔 (본문에서 멀리 동떨어진 허공에 스쳐 찍힌 초미세 단일 오터치 점은 크롭 확장에서 제외)
    const bz = this.boardZoom || 1.0;
    const strokeBoundsList = [];
    activeStrokes.forEach(s => {
      const isBoard = (s.target || 'board') === 'board';
      const sScale = isBoard ? safeBz : 1.0;
      const basePad = s.isGraphStamp ? 4 : Math.max(8, (s.size || 4) * (s.isHighlighter ? 2.5 : 1.5));
      const pad = basePad * sScale;
      let sMinX = Infinity, sMinY = Infinity, sMaxX = -Infinity, sMaxY = -Infinity;
      const expandStroke = (x, y) => {
        if (!Number.isFinite(x) || !Number.isFinite(y)) return;
        if (x < sMinX) sMinX = x;
        if (y < sMinY) sMinY = y;
        if (x > sMaxX) sMaxX = x;
        if (y > sMaxY) sMaxY = y;
      };
      if (s.shape) {
        const sh = s.shape;
        if (sh.type === 'line' && sh.start && sh.end) {
          const s1 = isBoard ? this.boardToScreen(sh.start.x, sh.start.y) : this.mathToScreen(sh.start.x, sh.start.y);
          const s2 = isBoard ? this.boardToScreen(sh.end.x, sh.end.y) : this.mathToScreen(sh.end.x, sh.end.y);
          expandStroke(s1.x, s1.y);
          expandStroke(s2.x, s2.y);
        } else if (sh.type === 'circle' && sh.center) {
          const sc = isBoard ? this.boardToScreen(sh.center.x, sh.center.y) : this.mathToScreen(sh.center.x, sh.center.y);
          const sr = isBoard ? (sh.radius * bz) : Math.abs(this.mathToScreen(sh.center.x + sh.radius, sh.center.y).x - sc.x);
          expandStroke(sc.x - sr, sc.y - sr);
          expandStroke(sc.x + sr, sc.y + sr);
        } else if (sh.type === 'ellipse' && sh.center) {
          const sc = isBoard ? this.boardToScreen(sh.center.x, sh.center.y) : this.mathToScreen(sh.center.x, sh.center.y);
          const srx = isBoard ? (sh.rx * bz) : Math.abs(this.mathToScreen(sh.center.x + sh.rx, sh.center.y).x - sc.x);
          const sry = isBoard ? (sh.ry * bz) : Math.abs(this.mathToScreen(sh.center.x, sh.center.y + sh.ry).y - sc.y);
          expandStroke(sc.x - srx, sc.y - sry);
          expandStroke(sc.x + srx, sc.y + sry);
        } else if (sh.type === 'rect' && sh.min && sh.max) {
          const rs1 = isBoard ? this.boardToScreen(sh.min.x, sh.min.y) : this.mathToScreen(sh.min.x, sh.min.y);
          const rs2 = isBoard ? this.boardToScreen(sh.max.x, sh.max.y) : this.mathToScreen(sh.max.x, sh.max.y);
          expandStroke(rs1.x, rs1.y);
          expandStroke(rs2.x, rs2.y);
        } else if (sh.pts && sh.pts.length > 0) {
          sh.pts.forEach(pt => {
            const sp = isBoard ? this.boardToScreen(pt.x, pt.y) : this.mathToScreen(pt.x, pt.y);
            expandStroke(sp.x, sp.y);
          });
        }
      }
      if (s.points && s.points.length > 0) {
        s.points.forEach(pt => {
          const sp = isBoard ? this.boardToScreen(pt.x, pt.y) : this.mathToScreen(pt.x, pt.y);
          expandStroke(sp.x, sp.y);
        });
      }
      if (Number.isFinite(sMinX) && Number.isFinite(sMinY) && Number.isFinite(sMaxX) && Number.isFinite(sMaxY)) {
        const rawW = sMaxX - sMinX;
        const rawH = sMaxY - sMinY;
        const isTinyDot = Boolean(
          !s.shape &&
          !s.isProblemStamp &&
          !s.isGraphStamp &&
          !s.isHighlighter &&
          Array.isArray(s.points) &&
          s.points.length <= 6 &&
          rawW <= 5 * sScale &&
          rawH <= 5 * sScale
        );
        strokeBoundsList.push({ sMinX, sMinY, sMaxX, sMaxY, pad, isTinyDot });
      }
    });

    strokeBoundsList.forEach(sb => {
      if (!sb.isTinyDot) {
        expand(sb.sMinX, sb.sMinY, sb.pad);
        expand(sb.sMaxX, sb.sMaxY, sb.pad);
      }
    });

    activeBoardStickers.forEach(stk => {
      const r = this.getBoardStickerScreenRect(stk);
      if (r && r.w > 0 && r.h > 0) {
        expand(r.x, r.y, 8);
        expand(r.x + r.w, r.y + r.h, 8);
      }
    });

    // 1.5. PDF 페이지 통째 칠판 모드가 활성화된 경우
    if (hasPdfBoard && this.pdfPageBoardData.mathW && this.pdfPageBoardData.mathH) {
      const cx = this.pdfPageBoardData.centerX || 0;
      const cy = this.pdfPageBoardData.centerY || 0;
      const pTL = this.mathToScreen(cx - this.pdfPageBoardData.mathW / 2, cy + this.pdfPageBoardData.mathH / 2);
      const pBR = this.mathToScreen(cx + this.pdfPageBoardData.mathW / 2, cy - this.pdfPageBoardData.mathH / 2);
      expand(pTL.x, pTL.y, 8);
      expand(pBR.x, pBR.y, 8);
    }

    // 2. 선택된 문제 카드 & 그래프 보관 카드 영역 스캔
    cardEls.forEach(el => {
      if (effFilter.onlyCardEl && el !== effFilter.onlyCardEl) return;
      const isMin = el.classList.contains('minimized');
      const headerEl = el.querySelector('.problem-card-header');
      const bodyEl = el.querySelector('.problem-card-body');
      if (isMin && headerEl) {
        const hr = headerEl.getBoundingClientRect();
        if (hr.width > 0 && hr.height > 0) {
          expand(hr.left - canvasRect.left, hr.top - canvasRect.top, 4);
          expand(hr.right - canvasRect.left, hr.bottom - canvasRect.top, 4);
        }
      }
      if (!isMin && bodyEl) {
        const br = bodyEl.getBoundingClientRect();
        if (br.width > 0 && br.height > 0) {
          expand(br.left - canvasRect.left, br.top - canvasRect.top, 4);
          expand(br.right - canvasRect.left, br.bottom - canvasRect.top, 4);
        }
      }
    });

    // 3. 실시간 그래프 레이어일 때 함수 핸들/원점/구간경계/수선/라벨 포함
    if (incGraph && !this.isGraphCovered) {
      if (this.graphs && this.graphs.length > 0) {
        if (this.showAxes) {
          const orig = this.mathToScreen(0, 0);
          expand(orig.x, orig.y, 110);
        }
        this.graphs.forEach(g => {
          if (!g) return;
          const ox = (g.freezeOffset && typeof g.freezeOffset.x === 'number') ? g.freezeOffset.x : 0;
          const oy = (g.freezeOffset && typeof g.freezeOffset.y === 'number') ? g.freezeOffset.y : 0;
          const getWorld = (h) => (this.engine && typeof this.engine.getHandleWorldPos === 'function')
            ? this.engine.getHandleWorldPos(g, h)
            : { x: (h.x || 0) + ox, y: (h.y || 0) + oy };
          if (g.handles && g.handles.length > 0) {
            g.handles.forEach(h => {
              if (!h) return;
              const wPos = getWorld(h);
              if (wPos && Number.isFinite(wPos.x) && Number.isFinite(wPos.y)) {
                const s = this.mathToScreen(wPos.x, wPos.y);
                expand(s.x, s.y, 150);
              }
            });
            if (g.type === 'geom_circle' && g.handles.length >= 2 && g.handles[0] && g.handles[1]) {
              const w0 = getWorld(g.handles[0]);
              const w1 = getWorld(g.handles[1]);
              if (w0 && w1 && Number.isFinite(w0.x) && Number.isFinite(w0.y) && Number.isFinite(w1.x) && Number.isFinite(w1.y)) {
                const s0 = this.mathToScreen(w0.x, w0.y);
                const s1 = this.mathToScreen(w1.x, w1.y);
                const rPx = Math.hypot(s1.x - s0.x, s1.y - s0.y);
                if (Number.isFinite(rPx) && rPx > 0) {
                  expand(s0.x - rPx, s0.y - rPx, 60);
                  expand(s0.x + rPx, s0.y + rPx, 60);
                }
              }
            }
          }
        });
      }
      if (this.usePiecewise && this.piecewiseBoundaries && this.piecewiseBoundaries.length > 0) {
        const origY = this.mathToScreen(0, 0).y;
        this.piecewiseBoundaries.forEach(bx => {
          const sx = this.mathToScreen(bx, 0).x;
          expand(sx, origY, 110);
        });
      }
      if (this.dropLines && this.dropLines.length > 0) {
        this.dropLines.forEach(dl => {
          const s = this.mathToScreen(dl.sourceX, dl.sourceY);
          const fx = this.mathToScreen(dl.sourceX, 0);
          const fy = this.mathToScreen(0, dl.sourceY);
          expand(s.x, s.y, 45);
          expand(fx.x, fx.y, 45);
          expand(fy.x, fy.y, 45);
        });
      }
      if (this.textLabels && this.textLabels.length > 0) {
        this.textLabels.forEach(tl => {
          const s = this.mathToScreen(tl.mathX, tl.mathY);
          expand(s.x, s.y, 60);
        });
      }
    }

    if (strokeBoundsList.length > 0) {
      const hasCoreContent = Number.isFinite(minX) && Number.isFinite(minY) && Number.isFinite(maxX) && Number.isFinite(maxY);
      const coreMinX = minX, coreMinY = minY, coreMaxX = maxX, coreMaxY = maxY;
      const strayGapThreshold = 280 * safeBz;
      strokeBoundsList.forEach(sb => {
        if (!sb.isTinyDot) return;
        if (!hasCoreContent) {
          expand(sb.sMinX, sb.sMinY, sb.pad);
          expand(sb.sMaxX, sb.sMaxY, sb.pad);
          return;
        }
        const cx = (sb.sMinX + sb.sMaxX) * 0.5;
        const cy = (sb.sMinY + sb.sMaxY) * 0.5;
        const dx = Math.max(0, coreMinX - cx, cx - coreMaxX);
        const dy = Math.max(0, coreMinY - cy, cy - coreMaxY);
        if (Math.hypot(dx, dy) <= strayGapThreshold) {
          expand(sb.sMinX, sb.sMinY, sb.pad);
          expand(sb.sMaxX, sb.sMaxY, sb.pad);
        }
      });
    }

    if (!Number.isFinite(minX) || !Number.isFinite(minY) || !Number.isFinite(maxX) || !Number.isFinite(maxY)) {
      return null;
    }

    const PAD = hasPdfBoard ? 14 : Math.max(12, Math.round(36 * safeBz));
    const PAD_BOTTOM = hasPdfBoard ? 14 : (isBoardMode ? Math.max(24, Math.round(72 * safeBz)) : PAD);
    const viewerOverlayEl = (typeof document !== 'undefined') ? document.getElementById('smartNoteViewerOverlay') : null;
    const isViewerSnapActive = Boolean(viewerOverlayEl && viewerOverlayEl.style.display !== 'none');
    const baseW = (isViewerSnapActive && this._restoredAuthorStageW >= 800)
      ? Math.round(this._restoredAuthorStageW)
      : Math.max(800, Math.round(this.screenWidth || window.innerWidth || 1280));
    const baseH = (isViewerSnapActive && this._restoredAuthorStageH >= 500)
      ? Math.round(this._restoredAuthorStageH)
      : Math.max(500, Math.round(this.screenHeight || window.innerHeight || 720));

    const contentLeft = Math.floor(minX - PAD);
    const contentTop = Math.floor(minY - PAD);
    const contentRight = Math.ceil(maxX + PAD);
    const contentBottom = Math.ceil(maxY + PAD_BOTTOM);

    // 🌟 [통PDF 모드(hasPdfBoard)]: A4 세로 PDF 페이지(및 페이지 밖 필기/카드) 영역에 딱 맞춰 크롭하여
    //    모바일 세로 화면에서도 좌우 불필요한 모니터 여백 없이 100% 꽉 차게 보이도록 처리!
    if (hasPdfBoard) {
      const cropX = Math.floor(contentLeft);
      const cropY = Math.floor(contentTop);
      const cropW = Math.min(8000, Math.max(200, Math.ceil(contentRight - contentLeft)));
      const cropH = Math.min(8000, Math.max(200, Math.ceil(contentBottom - contentTop)));
      return { x: cropX, y: cropY, width: cropW, height: cropH, w: cropW, h: cropH };
    }

    // 🌟 [대표님 핵심 원칙 2줄 정석화]:
    // 1) 초기 100% 홈 모니터 화면(0 ~ baseW, 0 ~ baseH) 안에 모든 요소(점 하나·문제카드·필기)가 들어있다면
    //    바깥 여백(PAD) 오판 없이 순수 좌표 기준으로 100% 초기 모니터 비율(homeLeft~homeRight, homeTop~homeBottom) 그대로 보장!
    // 2) 초기 모니터 경계 밖으로 넘어갔을 때만 군더더기 센터링 없이 실제 카드+필기 직사각형 그대로 크롭!
    const minW = isBoardMode ? Math.max(200, Math.round(baseW * safeBz)) : baseW;
    const minH = isBoardMode ? Math.max(140, Math.round(baseH * safeBz)) : baseH;
    const homeOrigin = isBoardMode ? this.boardToScreen(0, 0) : { x: 0, y: 0 };
    const homeLeft = homeOrigin.x;
    const homeTop = homeOrigin.y;
    const homeRight = homeLeft + minW;
    const homeBottom = homeTop + minH;

    const tol = Math.max(4, Math.round(6 * safeBz));
    const overlapsHomeScreen = (
      Number.isFinite(rawMinX) &&
      rawMinX <= homeRight + tol &&
      rawMaxX >= homeLeft - tol &&
      rawMinY <= homeBottom + tol &&
      rawMaxY >= homeTop - tol
    );
    const isInsideHomeScreen = (
      overlapsHomeScreen &&
      rawMinX >= homeLeft - tol &&
      rawMaxX <= homeRight + tol &&
      rawMinY >= homeTop - tol &&
      rawMaxY <= homeBottom + tol
    );

    let cropLeft, cropRight, cropTop, cropBottom;
    if (overlapsHomeScreen) {
      cropLeft = (rawMinX >= homeLeft - tol) ? homeLeft : Math.min(homeLeft, contentLeft);
      cropRight = (rawMaxX <= homeRight + tol) ? homeRight : Math.max(homeRight, contentRight);
      cropTop = (rawMinY >= homeTop - tol) ? homeTop : Math.min(homeTop, contentTop);
      cropBottom = (rawMaxY <= homeBottom + tol) ? homeBottom : Math.max(homeBottom, contentBottom);
    } else {
      cropLeft = contentLeft;
      cropRight = contentRight;
      cropTop = contentTop;
      cropBottom = contentBottom;
    }

    const maxExportSpan = Math.max(8000, Math.round(8000 * safeBz));
    const cropX = Math.round(cropLeft);
    const cropY = Math.round(cropTop);
    const cropW = Math.min(maxExportSpan, Math.max(60, Math.round(cropRight - cropLeft)));
    const cropH = Math.min(maxExportSpan, Math.max(60, Math.round(cropBottom - cropTop)));

    return {
      x: cropX,
      y: cropY,
      width: cropW,
      height: cropH,
      w: cropW,
      h: cropH,
      isHomeScreen: Boolean(isInsideHomeScreen),
      logicalW: Math.max(1, Math.round(cropW / safeBz)),
      logicalH: Math.max(1, Math.round(cropH / safeBz))
    };
  }

  // --- [선택된 요소 직사각형 자동 스캔 오프스크린 렌더링 엔진] ---
  getExportCanvas(filterOpts = null, precomputedBounds = undefined, customScale = null) {
    if (typeof this._commitActiveGraphInlineEditors === 'function') {
      this._commitActiveGraphInlineEditors();
    }
    const dpi = this.exportDPI || 300;
    const exportCanvas = document.createElement('canvas');
    const prevFilter = this._activeExportFilter;
    this._activeExportFilter = filterOpts || this.exportFilter || { includeProblem: true, includeGraph: true, includeInk: true };

    try {
      const useVfCrop = Boolean(precomputedBounds === undefined && this.useViewfinder && !this.isGraphCovered);
      let smartBounds;
      if (precomputedBounds !== undefined) {
        smartBounds = precomputedBounds;
      } else if (useVfCrop) {
        const vf = this.getVfScreenRect();
        smartBounds = { x: vf.x, y: vf.y, width: vf.w, height: vf.h, w: vf.w, h: vf.h };
      } else {
        smartBounds = this.getSmartExportBounds(this._activeExportFilter);
      }
      const isBoardExport = Boolean(this.isGraphCovered && !this.pdfPageBoardData && !useVfCrop);
      const boardZoomNorm = isBoardExport ? Math.max(0.2, Math.min(4.0, this.boardZoom || 1.0)) : 1.0;
      const defaultScale = useVfCrop
        ? (((this.vfTargetWIn || 2.5) * dpi) / Math.max(1, smartBounds.width))
        : (((dpi >= 600) ? 3.5 : 2.8) / boardZoomNorm);
      const scaleFactor = customScale || defaultScale;
      const sw = smartBounds ? smartBounds.width : this.screenWidth;
      const sh = smartBounds ? smartBounds.height : this.screenHeight;
      const isIOSCanvas = (typeof this.isIOSOrIPad === 'function') && this.isIOSOrIPad();
      const maxPx = isIOSCanvas ? 4032 : 8192;
      const maxArea = isIOSCanvas ? 15500000 : 33554432;
      const areaCap = Math.sqrt(maxArea / Math.max(1, sw * sh));
      const effScale = Math.min(scaleFactor, maxPx / Math.max(1, sw), maxPx / Math.max(1, sh), areaCap);
      const pxW = Math.max(1, Math.round(sw * effScale));
      const pxH = Math.max(1, Math.round(sh * effScale));
      exportCanvas.width = pxW;
      exportCanvas.height = pxH;
      const expCtx = exportCanvas.getContext('2d');

      if (smartBounds) {
        const cropX = smartBounds.x;
        const cropY = smartBounds.y;
        const baseSpanX = Math.abs(this.screenToMath(this.screenWidth, 0).x - this.screenToMath(0, 0).x);
        const backup = {
          sw: this.screenWidth,
          sh: this.screenHeight,
          panX: this.panX,
          panY: this.panY,
          xSpan: this.xSpan,
          ySpan: this.ySpan,
          lockAspect: this.lockAspect,
          boardPanX: this.boardPanX,
          boardPanY: this.boardPanY,
          boardZoom: this.boardZoom,
          boardZoomOffsetX: this.boardZoomOffsetX,
          boardZoomOffsetY: this.boardZoomOffsetY,
          exportCropOffset: this._exportCropOffset,
          exportBaseSpanX: this._exportBaseSpanX
        };

        try {
          const origX = backup.sw / 2 + backup.panX;
          const origY = backup.sh / 2 + backup.panY;

          this.screenWidth = sw;
          this.screenHeight = sh;
          this.panX = (origX - cropX) - sw / 2;
          this.panY = (origY - cropY) - sh / 2;
          this.ySpan = backup.ySpan * (sh / Math.max(1, backup.sh));
          if (!backup.lockAspect) {
            this.xSpan = backup.xSpan * (sw / Math.max(1, backup.sw));
          }
          this.lockAspect = backup.lockAspect;
          this.boardPanX = (backup.boardPanX || 0) - cropX;
          this.boardPanY = (backup.boardPanY || 0) - cropY;
          this._exportCropOffset = { x: cropX, y: cropY };
          this._exportBaseSpanX = baseSpanX;

          expCtx.save();
          expCtx.scale(effScale, effScale);
          this.render(expCtx, sw, sh, true);
          expCtx.restore();
        } finally {
          this.screenWidth = backup.sw;
          this.screenHeight = backup.sh;
          this.panX = backup.panX;
          this.panY = backup.panY;
          this.xSpan = backup.xSpan;
          this.ySpan = backup.ySpan;
          this.lockAspect = backup.lockAspect;
          this.boardPanX = backup.boardPanX;
          this.boardPanY = backup.boardPanY;
          this.boardZoom = backup.boardZoom;
          this.boardZoomOffsetX = backup.boardZoomOffsetX;
          this.boardZoomOffsetY = backup.boardZoomOffsetY;
          this._exportCropOffset = backup.exportCropOffset;
          this._exportBaseSpanX = backup.exportBaseSpanX;
        }
      } else {
        expCtx.save();
        expCtx.scale(effScale, effScale);
        this.render(expCtx, sw, sh, true);
        expCtx.restore();
      }

      return { canvas: exportCanvas, width: pxW, height: pxH, dpi };
    } finally {
      this._activeExportFilter = prevFilter;
    }
  }

  async _getExportCanvasWithVectorCrops(filterOpts = null, precomputedBounds = undefined, customScale = null) {
    if (typeof this._commitActiveGraphInlineEditors === 'function') {
      this._commitActiveGraphInlineEditors();
    }
    const activeFilter = filterOpts || this.exportFilter || { includeProblem: true, includeGraph: true, includeInk: true };
    const canTempMountFilteredSlide = Boolean(
      !this._isCapturingExportSnapshots &&
      !this.isAudioRecording &&
      !this._isAudioReplayActive &&
      typeof this.serializeFullSlideState === 'function' &&
      typeof this.deserializeFullSlideState === 'function' &&
      typeof this._applyExportFilterToSlideData === 'function'
    );
    const needRestoreProblemFromGraph = Boolean(
      canTempMountFilteredSlide &&
      !this.isGraphCovered &&
      activeFilter.includeGraph === false &&
      activeFilter.includeProblem !== false &&
      (
        this.problemCardData ||
        (Array.isArray(this.extraProblemCards) && this.extraProblemCards.length > 0) ||
        this.pdfPageBoardData ||
        (this._suspendedPdfBoardState && this._suspendedPdfBoardState.pdfPageBoardData) ||
        (Array.isArray(this.inkStrokes) && this.inkStrokes.some(s => s && s.isProblemStamp))
      )
    );
    const needRestoreGraphFromBoard = Boolean(
      canTempMountFilteredSlide &&
      this.isGraphCovered &&
      activeFilter.includeProblem === false &&
      activeFilter.includeInk === false &&
      activeFilter.includeGraph !== false &&
      !this._hasPrimaryGraphCard &&
      (!Array.isArray(this.extraGraphCards) || this.extraGraphCards.length === 0) &&
      !(Array.isArray(this.inkStrokes) && this.inkStrokes.some(s => s && s.isGraphStamp && !s.isProblemStamp)) &&
      this._coveredGraphStateBackup &&
      Array.isArray(this._coveredGraphStateBackup.graphs) &&
      this._coveredGraphStateBackup.graphs.length > 0
    );

    let tmpBackupSlide = null;
    let tmpInkPrefs = null;
    let tmpSlideMeta = null;
    const prevTempCapFlag = this._isCapturingExportSnapshots;
    if (needRestoreProblemFromGraph || needRestoreGraphFromBoard) {
      tmpInkPrefs = (typeof this._captureInkColorPrefsBackup === 'function') ? this._captureInkColorPrefsBackup() : null;
      tmpSlideMeta = { loadedRef: this._loadedSlideRef, fastSig: this._loadedSlideFastSig, dirty: this._slideDirty };
      tmpBackupSlide = this.serializeFullSlideState('export_filter_tmp_backup');
      if (typeof this._saveLiveUndoStackToSlide === 'function') {
        this._saveLiveUndoStackToSlide(tmpBackupSlide);
      }
      this._isCapturingExportSnapshots = true;
    }

    let cleanupCropOv = null;
    try {
      if (tmpBackupSlide) {
        const filteredSlide = this._applyExportFilterToSlideData(tmpBackupSlide, activeFilter);
        this.deserializeFullSlideState(filteredSlide);
        await this._waitForSlideImagesReady();
      }

      const useVfCrop = Boolean(precomputedBounds === undefined && this.useViewfinder && !this.isGraphCovered);
      let smartBounds;
      if (precomputedBounds !== undefined) {
        smartBounds = precomputedBounds;
      } else if (useVfCrop) {
        const vf = this.getVfScreenRect();
        smartBounds = { x: vf.x, y: vf.y, width: vf.w, height: vf.h, w: vf.w, h: vf.h };
      } else {
        smartBounds = this.getSmartExportBounds(activeFilter);
      }

      if (activeFilter.includeProblem !== false && typeof this._prepareViewerPdfCropVectorOverrides === 'function') {
        const dpi = this.exportDPI || 300;
        const isBoardExport = Boolean(this.isGraphCovered && !this.pdfPageBoardData && !useVfCrop);
        const boardZoomNorm = isBoardExport ? Math.max(0.2, Math.min(4.0, this.boardZoom || 1.0)) : 1.0;
        const defaultScale = useVfCrop
          ? (((this.vfTargetWIn || 2.5) * dpi) / Math.max(1, smartBounds ? smartBounds.width : 1))
          : (((dpi >= 600) ? 3.5 : 2.8) / boardZoomNorm);
        const scaleFactor = customScale || defaultScale;
        const sw = smartBounds ? smartBounds.width : this.screenWidth;
        const sh = smartBounds ? smartBounds.height : this.screenHeight;
        const isIOSCanvas = (typeof this.isIOSOrIPad === 'function') && this.isIOSOrIPad();
        const maxPx = isIOSCanvas ? 4032 : 8192;
        const maxArea = isIOSCanvas ? 15500000 : 33554432;
        const areaCap = Math.sqrt(maxArea / Math.max(1, sw * sh));
        const effScale = Math.min(scaleFactor, maxPx / Math.max(1, sw), maxPx / Math.max(1, sh), areaCap);
        const vecScale = Math.min(isIOSCanvas ? 3.2 : 4.2, Math.max(2.4, effScale * 1.35));
        try {
          cleanupCropOv = await this._prepareViewerPdfCropVectorOverrides({
            activeFilter,
            cropX: smartBounds ? (smartBounds.x || 0) : 0,
            cropY: smartBounds ? (smartBounds.y || 0) : 0,
            vecScaleX: vecScale,
            vecScaleY: vecScale,
            maxSideCap: isIOSCanvas ? 3072 : 4096,
            maxAreaCap: isIOSCanvas ? 6800000 : 11000000
          });
        } catch (_) {
          cleanupCropOv = null;
        }
      }

      return this.getExportCanvas(filterOpts, smartBounds, customScale);
    } finally {
      if (typeof cleanupCropOv === 'function') {
        try { cleanupCropOv(); } catch (_) { }
      }
      if (tmpBackupSlide) {
        this._isCapturingExportSnapshots = prevTempCapFlag;
        try { this.deserializeFullSlideState(tmpBackupSlide); } catch (_) { }
        if (typeof this._applyReplayVisualThemeAndPaper === 'function' && (tmpBackupSlide.themeKey !== undefined || tmpBackupSlide.boardPaperType !== undefined || tmpBackupSlide.isMonochromeMode !== undefined)) {
          try { this._applyReplayVisualThemeAndPaper(tmpBackupSlide.themeKey, tmpBackupSlide.boardPaperType, tmpBackupSlide.isMonochromeMode); } catch (_) { }
        }
        if (tmpInkPrefs && typeof this._restoreInkColorPrefsBackup === 'function') {
          this._restoreInkColorPrefsBackup(tmpInkPrefs);
        }
        if (tmpSlideMeta) {
          this._loadedSlideRef = tmpSlideMeta.loadedRef;
          this._loadedSlideFastSig = tmpSlideMeta.fastSig;
          this._slideDirty = tmpSlideMeta.dirty;
        }
      }
    }
  }

  async copyToClipboard(filterOpts = null) {
    if (typeof this._commitActiveGraphInlineEditors === 'function') {
      this._commitActiveGraphInlineEditors();
    }
    try {
      const buildHighDpiPngBlob = async () => {
        await this._waitForSlideImagesReady();
        const exp = await this._getExportCanvasWithVectorCrops(filterOpts);
        const rawBlob = await new Promise((res) => exp.canvas.toBlob(res, 'image/png'));
        try { exp.canvas.width = 1; exp.canvas.height = 1; } catch (e) { }
        if (!rawBlob) throw new Error('PNG_BLOB_FAILED');
        return await this.injectDpiToBlob(rawBlob, exp.dpi);
      };

      // Safari / iPadOS 사용자 제스처(Transient Activation) 보존을 위해 Promise 기반 ClipboardItem을 동기 등록
      if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.write === 'function' && typeof ClipboardItem !== 'undefined') {
        try {
          const blobPromise = buildHighDpiPngBlob();
          await navigator.clipboard.write([
            new ClipboardItem({ 'image/png': blobPromise })
          ]);
          return true;
        } catch (syncClipErr) {
          try {
            const resolvedBlob = await buildHighDpiPngBlob();
            await navigator.clipboard.write([
              new ClipboardItem({ 'image/png': resolvedBlob })
            ]);
            return true;
          } catch (fallbackClipErr) {
            await this.downloadPNG(filterOpts);
            return false;
          }
        }
      }

      await this.downloadPNG(filterOpts);
      return false;
    } catch (err) {
      console.error(err);
      return false;
    }
  }

  async downloadPNG(filterOpts = null, customFileName = null) {
    if (typeof this._commitActiveGraphInlineEditors === 'function') {
      this._commitActiveGraphInlineEditors();
    }
    try {
      await this._waitForSlideImagesReady();
    } catch (e) { }
    const exp = await this._getExportCanvasWithVectorCrops(filterOpts);
    return new Promise((resolve) => {
      exp.canvas.toBlob(async (rawBlob) => {
        try { exp.canvas.width = 1; exp.canvas.height = 1; } catch (e) { }
        if (!rawBlob) { resolve(false); return; }
        try {
          const highDpiBlob = await this.injectDpiToBlob(rawBlob, exp.dpi);
          const _d = new Date();
          const _ts = `${String(_d.getFullYear()).slice(-2)}${String(_d.getMonth() + 1).padStart(2, '0')}${String(_d.getDate()).padStart(2, '0')}_${String(_d.getHours()).padStart(2, '0')}${String(_d.getMinutes()).padStart(2, '0')}`;
          const pngFileName = customFileName || `Graphly_${_ts}.png`;
          if (typeof this._deliverBlobDownloadSafe === 'function') {
            const dlRes = await this._deliverBlobDownloadSafe(highDpiBlob, pngFileName, 'image/png');
            resolve(Boolean(dlRes && dlRes.ok));
            return;
          }
          const url = URL.createObjectURL(highDpiBlob);
          const link = document.createElement('a');
          link.download = pngFileName;
          link.href = url;
          link.click();
          setTimeout(() => URL.revokeObjectURL(url), 1000);
          resolve(true);
        } catch (err) {
          console.error(err);
          resolve(false);
        }
      }, 'image/png');
    });
  }

  _extractPdfJpegPageFromCanvas(srcCanvas, bgColor = '#ffffff') {
    if (!srcCanvas) return null;
    const pxW = Math.max(1, srcCanvas.width || 1200);
    const pxH = Math.max(1, srcCanvas.height || 800);
    const compCanvas = document.createElement('canvas');
    compCanvas.width = pxW;
    compCanvas.height = pxH;
    let jpegDataUrl = '';
    try {
      const compCtx = compCanvas.getContext('2d');
      compCtx.fillStyle = bgColor || '#ffffff';
      compCtx.fillRect(0, 0, pxW, pxH);
      compCtx.drawImage(srcCanvas, 0, 0);
      jpegDataUrl = compCanvas.toDataURL('image/jpeg', 0.96);
    } finally {
      try { compCanvas.width = 1; compCanvas.height = 1; } catch (_) { }
    }
    const b64 = jpegDataUrl.split(',')[1] || '';
    const binStr = atob(b64);
    const jpegBytes = new Uint8Array(binStr.length);
    for (let k = 0; k < binStr.length; k++) {
      jpegBytes[k] = binStr.charCodeAt(k);
    }
    return { pxW, pxH, jpegBytes };
  }

  // 🌟 [다중 슬라이드 단일 파일(Multi-Page PDF 1.4) 통합 빌더]:
  // 슬라이드 10장을 내보낼 때 낱장 PNG 10개로 흩어지지 않고, 모든 슬라이드를 1개의 고화질 다중 페이지 PDF 문서(.pdf)로 묶어줍니다!
  buildMultiPagePdfBlobFromCanvases(canvasItems = []) {
    if (!Array.isArray(canvasItems) || canvasItems.length === 0) return null;
    const encoder = new TextEncoder();
    const chunks = [];
    let offset = 0;

    const pushBytes = (bytes) => {
      chunks.push(bytes);
      offset += bytes.byteLength;
    };
    const pushStr = (str) => {
      pushBytes(encoder.encode(str));
    };

    // PDF 1.4 헤더 + 바이너리 마커
    pushBytes(new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34, 0x0a, 0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]));

    const xrefOffsets = [0];
    // Object 1: Catalog
    xrefOffsets[1] = offset;
    pushStr('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');

    // Object 2: Pages
    const kidsRef = canvasItems.map((_, idx) => `${3 + idx * 3} 0 R`).join(' ');
    xrefOffsets[2] = offset;
    pushStr(`2 0 obj\n<< /Type /Pages /Kids [${kidsRef}] /Count ${canvasItems.length} >>\nendobj\n`);

    for (let idx = 0; idx < canvasItems.length; idx++) {
      const item = canvasItems[idx];
      let pxW = 1200;
      let pxH = 800;
      let jpegBytes = null;

      if (item && item.jpegBytes instanceof Uint8Array && item.pxW > 0 && item.pxH > 0) {
        pxW = item.pxW;
        pxH = item.pxH;
        jpegBytes = item.jpegBytes;
      } else {
        const srcCanvas = item && item.canvas ? item.canvas : item;
        const bgColor = (item && item.bgColor) ? item.bgColor : '#ffffff';
        const extracted = this._extractPdfJpegPageFromCanvas(srcCanvas, bgColor);
        if (extracted) {
          pxW = extracted.pxW;
          pxH = extracted.pxH;
          jpegBytes = extracted.jpegBytes;
        } else {
          jpegBytes = new Uint8Array(0);
        }
      }

      const pageObjId = 3 + idx * 3;
      const contentObjId = 4 + idx * 3;
      const imgObjId = 5 + idx * 3;
      const ptW = Math.max(72, Math.round(pxW * 0.5));
      const ptH = Math.max(72, Math.round(pxH * 0.5));

      xrefOffsets[pageObjId] = offset;
      pushStr(
        `${pageObjId} 0 obj\n` +
        `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${ptW} ${ptH}] ` +
        `/Resources << /XObject << /Im0 ${imgObjId} 0 R >> >> /Contents ${contentObjId} 0 R >>\n` +
        `endobj\n`
      );

      const contentStream = `q\n${ptW} 0 0 ${ptH} 0 0 cm\n/Im0 Do\nQ\n`;
      const contentBytes = encoder.encode(contentStream);
      xrefOffsets[contentObjId] = offset;
      pushStr(`${contentObjId} 0 obj\n<< /Length ${contentBytes.byteLength} >>\nstream\n`);
      pushBytes(contentBytes);
      pushStr(`\nendstream\nendobj\n`);

      xrefOffsets[imgObjId] = offset;
      pushStr(
        `${imgObjId} 0 obj\n` +
        `<< /Type /XObject /Subtype /Image /Width ${pxW} /Height ${pxH} ` +
        `/ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpegBytes.byteLength} >>\n` +
        `stream\n`
      );
      pushBytes(jpegBytes);
      pushStr(`\nendstream\nendobj\n`);
    }

    const xrefStart = offset;
    const totalObjs = 2 + canvasItems.length * 3;
    pushStr(`xref\n0 ${totalObjs + 1}\n0000000000 65535 f \n`);
    for (let id = 1; id <= totalObjs; id++) {
      pushStr(`${String(xrefOffsets[id]).padStart(10, '0')} 00000 n \n`);
    }
    pushStr(`trailer\n<< /Size ${totalObjs + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`);

    return new Blob(chunks, { type: 'application/pdf' });
  }

  _parseCssColorForPdf(colorStr) {
    if (!colorStr || typeof colorStr !== 'string') return { r: 0.118, g: 0.161, b: 0.231, a: 1 };
    const s = colorStr.trim().toLowerCase();
    if (s === 'transparent') return { r: 0, g: 0, b: 0, a: 0 };
    if (s === '#fff' || s === '#ffffff') return { r: 1, g: 1, b: 1, a: 1 };
    if (s === '#000' || s === '#000000') return { r: 0, g: 0, b: 0, a: 1 };
    if (s.startsWith('#')) {
      const hex = s.slice(1);
      if (hex.length === 3) {
        const r = parseInt(hex[0] + hex[0], 16) / 255;
        const g = parseInt(hex[1] + hex[1], 16) / 255;
        const b = parseInt(hex[2] + hex[2], 16) / 255;
        return { r: r || 0, g: g || 0, b: b || 0, a: 1 };
      }
      if (hex.length >= 6) {
        const r = parseInt(hex.slice(0, 2), 16) / 255;
        const g = parseInt(hex.slice(2, 4), 16) / 255;
        const b = parseInt(hex.slice(4, 6), 16) / 255;
        const a = hex.length >= 8 ? (parseInt(hex.slice(6, 8), 16) / 255) : 1;
        return { r: r || 0, g: g || 0, b: b || 0, a: Number.isFinite(a) ? a : 1 };
      }
    }
    const rgbMatch = s.match(/^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)$/);
    if (rgbMatch) {
      return {
        r: Math.max(0, Math.min(1, parseFloat(rgbMatch[1]) / 255)),
        g: Math.max(0, Math.min(1, parseFloat(rgbMatch[2]) / 255)),
        b: Math.max(0, Math.min(1, parseFloat(rgbMatch[3]) / 255)),
        a: rgbMatch[4] !== undefined ? Math.max(0, Math.min(1, parseFloat(rgbMatch[4]))) : 1
      };
    }
    return { r: 0.118, g: 0.161, b: 0.231, a: 1 };
  }

  _createPdfCanvas2DRecorder(initialMatrixOps = '') {
    const self = this;
    const fmt = (v) => (Number.isFinite(v) ? (+v.toFixed(3)).toString() : '0');
    const chunks = initialMatrixOps ? [initialMatrixOps] : [];
    const extGStates = new Map(); // key -> { name, ca, CA, BM }
    let gsSeq = 0;

    const getOrCreateGsName = (alpha, bm) => {
      const clampedA = Math.max(0, Math.min(1, +alpha.toFixed(3)));
      const key = `${clampedA}|${bm}`;
      let entry = extGStates.get(key);
      if (!entry) {
        entry = {
          name: `GSv${gsSeq++}`,
          ca: clampedA,
          CA: clampedA,
          BM: bm
        };
        extGStates.set(key, entry);
      }
      return entry.name;
    };

    const makeDefaultState = () => ({
      lineWidth: 1.5,
      lineCap: 'round',
      lineJoin: 'round',
      strokeStyle: '#1e293b',
      fillStyle: '#1e293b',
      globalAlpha: 1.0,
      globalCompositeOperation: 'source-over',
      shadowBlur: 0,
      shadowColor: 'transparent',
      shadowOffsetX: 0,
      shadowOffsetY: 0,
      lineDash: [],
      appliedGs: ''
    });

    let st = makeDefaultState();
    const stateStack = [];
    let pathOps = [];
    let curX = 0;
    let curY = 0;
    let subStartX = 0;
    let subStartY = 0;

    const appendArcBeziers = (cx, cy, rx, ry, rot = 0, a0 = 0, a1 = Math.PI * 2, ccw = false, moveFirst = true) => {
      let sweep = a1 - a0;
      if (!ccw && sweep < 0) sweep += Math.PI * 2;
      else if (ccw && sweep > 0) sweep -= Math.PI * 2;
      if (Math.abs(sweep) >= Math.PI * 2 - 1e-4) {
        sweep = ccw ? -Math.PI * 2 : Math.PI * 2;
      }
      const segs = Math.max(1, Math.ceil(Math.abs(sweep) / (Math.PI * 0.5)));
      const dTheta = sweep / segs;
      const k = (4 / 3) * Math.tan(dTheta / 4);
      const cosR = Math.cos(rot);
      const sinR = Math.sin(rot);
      const mapPt = (ux, uy) => ({
        x: cx + ux * rx * cosR - uy * ry * sinR,
        y: cy + ux * rx * sinR + uy * ry * cosR
      });
      for (let i = 0; i < segs; i++) {
        const th0 = a0 + i * dTheta;
        const th1 = th0 + dTheta;
        const c0 = Math.cos(th0), s0 = Math.sin(th0);
        const c1 = Math.cos(th1), s1 = Math.sin(th1);
        const p0 = mapPt(c0, s0);
        const cp1 = mapPt(c0 - k * s0, s0 + k * c0);
        const cp2 = mapPt(c1 + k * s1, s1 - k * c1);
        const p1 = mapPt(c1, s1);
        if (i === 0) {
          if (moveFirst && pathOps.length === 0) {
            pathOps.push(`${fmt(p0.x)} ${fmt(p0.y)} m`);
            subStartX = p0.x;
            subStartY = p0.y;
          } else {
            pathOps.push(`${fmt(p0.x)} ${fmt(p0.y)} l`);
          }
        }
        pathOps.push(`${fmt(cp1.x)} ${fmt(cp1.y)} ${fmt(cp2.x)} ${fmt(cp2.y)} ${fmt(p1.x)} ${fmt(p1.y)} c`);
        curX = p1.x;
        curY = p1.y;
      }
    };

    const emitGraphicsStateFor = (rgba, isStroke) => {
      const effAlpha = Math.max(0, Math.min(1, (st.globalAlpha !== undefined ? st.globalAlpha : 1) * rgba.a));
      if (effAlpha <= 0.002) return false;
      const bm = (st.globalCompositeOperation === 'multiply') ? 'Multiply' : 'Normal';
      const gsName = getOrCreateGsName(effAlpha, bm);
      if (st.appliedGs !== gsName) {
        chunks.push(`/${gsName} gs`);
        st.appliedGs = gsName;
      }
      if (isStroke) {
        const capCode = st.lineCap === 'round' ? 1 : (st.lineCap === 'square' ? 2 : 0);
        const joinCode = st.lineJoin === 'round' ? 1 : (st.lineJoin === 'bevel' ? 2 : 0);
        const dashStr = (Array.isArray(st.lineDash) && st.lineDash.length > 0)
          ? `[${st.lineDash.map(fmt).join(' ')}] 0 d`
          : '[] 0 d';
        chunks.push(
          `${fmt(rgba.r)} ${fmt(rgba.g)} ${fmt(rgba.b)} RG`,
          `${fmt(Math.max(0.15, st.lineWidth || 1))} w`,
          `${capCode} J ${joinCode} j`,
          dashStr
        );
      } else {
        chunks.push(`${fmt(rgba.r)} ${fmt(rgba.g)} ${fmt(rgba.b)} rg`);
      }
      return true;
    };

    const recorder = {
      _isPdfVectorRecorder: true,
      get lineWidth() { return st.lineWidth; },
      set lineWidth(v) { if (Number.isFinite(v)) st.lineWidth = v; },
      get lineCap() { return st.lineCap; },
      set lineCap(v) { st.lineCap = v || 'round'; },
      get lineJoin() { return st.lineJoin; },
      set lineJoin(v) { st.lineJoin = v || 'round'; },
      get strokeStyle() { return st.strokeStyle; },
      set strokeStyle(v) { if (typeof v === 'string') st.strokeStyle = v; },
      get fillStyle() { return st.fillStyle; },
      set fillStyle(v) { if (typeof v === 'string') st.fillStyle = v; },
      get globalAlpha() { return st.globalAlpha; },
      set globalAlpha(v) { if (Number.isFinite(v)) st.globalAlpha = v; },
      get globalCompositeOperation() { return st.globalCompositeOperation; },
      set globalCompositeOperation(v) { st.globalCompositeOperation = v || 'source-over'; },
      get shadowBlur() { return st.shadowBlur; },
      set shadowBlur(v) { st.shadowBlur = v || 0; },
      get shadowColor() { return st.shadowColor; },
      set shadowColor(v) { st.shadowColor = v || 'transparent'; },
      get shadowOffsetX() { return st.shadowOffsetX; },
      set shadowOffsetX(v) { st.shadowOffsetX = v || 0; },
      get shadowOffsetY() { return st.shadowOffsetY; },
      set shadowOffsetY(v) { st.shadowOffsetY = v || 0; },

      save() {
        stateStack.push({ ...st, lineDash: Array.isArray(st.lineDash) ? [...st.lineDash] : [] });
        chunks.push('q');
      },
      restore() {
        if (stateStack.length > 0) {
          st = stateStack.pop();
          chunks.push('Q');
        }
      },
      scale(sx, sy) {
        chunks.push(`${fmt(sx)} 0 0 ${fmt(sy)} 0 0 cm`);
      },
      translate(tx, ty) {
        chunks.push(`1 0 0 1 ${fmt(tx)} ${fmt(ty)} cm`);
      },
      transform(a, b, c, d, e, f) {
        chunks.push(`${fmt(a)} ${fmt(b)} ${fmt(c)} ${fmt(d)} ${fmt(e)} ${fmt(f)} cm`);
      },
      setLineDash(arr) {
        st.lineDash = Array.isArray(arr) ? arr.filter((n) => Number.isFinite(n) && n >= 0) : [];
      },
      getLineDash() {
        return [...(st.lineDash || [])];
      },
      beginPath() {
        pathOps = [];
        curX = 0;
        curY = 0;
        subStartX = 0;
        subStartY = 0;
      },
      moveTo(x, y) {
        pathOps.push(`${fmt(x)} ${fmt(y)} m`);
        curX = x;
        curY = y;
        subStartX = x;
        subStartY = y;
      },
      lineTo(x, y) {
        if (pathOps.length === 0) {
          pathOps.push(`${fmt(x)} ${fmt(y)} m`);
          subStartX = x;
          subStartY = y;
        } else {
          pathOps.push(`${fmt(x)} ${fmt(y)} l`);
        }
        curX = x;
        curY = y;
      },
      quadraticCurveTo(cx, cy, x, y) {
        if (pathOps.length === 0) {
          pathOps.push(`${fmt(cx)} ${fmt(cy)} m`);
          curX = cx;
          curY = cy;
          subStartX = cx;
          subStartY = cy;
        }
        const cp1x = curX + (2 / 3) * (cx - curX);
        const cp1y = curY + (2 / 3) * (cy - curY);
        const cp2x = x + (2 / 3) * (cx - x);
        const cp2y = y + (2 / 3) * (cy - y);
        pathOps.push(`${fmt(cp1x)} ${fmt(cp1y)} ${fmt(cp2x)} ${fmt(cp2y)} ${fmt(x)} ${fmt(y)} c`);
        curX = x;
        curY = y;
      },
      bezierCurveTo(c1x, c1y, c2x, c2y, x, y) {
        if (pathOps.length === 0) {
          pathOps.push(`${fmt(c1x)} ${fmt(c1y)} m`);
          subStartX = c1x;
          subStartY = c1y;
        }
        pathOps.push(`${fmt(c1x)} ${fmt(c1y)} ${fmt(c2x)} ${fmt(c2y)} ${fmt(x)} ${fmt(y)} c`);
        curX = x;
        curY = y;
      },
      arc(cx, cy, r, a0 = 0, a1 = Math.PI * 2, ccw = false) {
        if (!(r > 0)) return;
        appendArcBeziers(cx, cy, r, r, 0, a0, a1, ccw, true);
      },
      ellipse(cx, cy, rx, ry, rot = 0, a0 = 0, a1 = Math.PI * 2, ccw = false) {
        if (!(rx > 0 && ry > 0)) return;
        appendArcBeziers(cx, cy, rx, ry, rot, a0, a1, ccw, true);
      },
      rect(x, y, w, h) {
        pathOps.push(`${fmt(x)} ${fmt(y)} ${fmt(w)} ${fmt(h)} re`);
        curX = x;
        curY = y;
        subStartX = x;
        subStartY = y;
      },
      roundRect(x, y, w, h, radii = 0) {
        const rawR = Array.isArray(radii) ? Number(radii[0]) || 0 : Number(radii) || 0;
        const r = Math.max(0, Math.min(rawR, Math.abs(w) * 0.5, Math.abs(h) * 0.5));
        if (r <= 0.1) {
          this.rect(x, y, w, h);
          return;
        }
        const k = 0.55228475 * r;
        const x1 = x + w;
        const y1 = y + h;
        pathOps.push(
          `${fmt(x + r)} ${fmt(y)} m`,
          `${fmt(x1 - r)} ${fmt(y)} l`,
          `${fmt(x1 - r + k)} ${fmt(y)} ${fmt(x1)} ${fmt(y + r - k)} ${fmt(x1)} ${fmt(y + r)} c`,
          `${fmt(x1)} ${fmt(y1 - r)} l`,
          `${fmt(x1)} ${fmt(y1 - r + k)} ${fmt(x1 - r + k)} ${fmt(y1)} ${fmt(x1 - r)} ${fmt(y1)} c`,
          `${fmt(x + r)} ${fmt(y1)} l`,
          `${fmt(x + r - k)} ${fmt(y1)} ${fmt(x)} ${fmt(y1 - r + k)} ${fmt(x)} ${fmt(y1 - r)} c`,
          `${fmt(x)} ${fmt(y + r)} l`,
          `${fmt(x)} ${fmt(y + r - k)} ${fmt(x + r - k)} ${fmt(y)} ${fmt(x + r)} ${fmt(y)} c`,
          'h'
        );
        curX = x + r;
        curY = y;
      },
      closePath() {
        if (pathOps.length > 0) {
          pathOps.push('h');
          curX = subStartX;
          curY = subStartY;
        }
      },
      clip() {
        if (pathOps.length > 0) {
          chunks.push(pathOps.join('\n'), 'W n');
          pathOps = [];
        }
      },
      stroke() {
        if (pathOps.length === 0) return;
        const rgba = self._parseCssColorForPdf(st.strokeStyle);
        if (emitGraphicsStateFor(rgba, true)) {
          chunks.push(pathOps.join('\n'), 'S');
        }
      },
      fill() {
        if (pathOps.length === 0) return;
        const rgba = self._parseCssColorForPdf(st.fillStyle);
        if (emitGraphicsStateFor(rgba, false)) {
          chunks.push(pathOps.join('\n'), 'f');
        }
      },
      fillRect(x, y, w, h) {
        const rgba = self._parseCssColorForPdf(st.fillStyle);
        if (emitGraphicsStateFor(rgba, false)) {
          chunks.push(`${fmt(x)} ${fmt(y)} ${fmt(w)} ${fmt(h)} re f`);
        }
      },
      strokeRect(x, y, w, h) {
        const rgba = self._parseCssColorForPdf(st.strokeStyle);
        if (emitGraphicsStateFor(rgba, true)) {
          chunks.push(`${fmt(x)} ${fmt(y)} ${fmt(w)} ${fmt(h)} re S`);
        }
      },
      emitRaw(opStr) {
        if (opStr) chunks.push(opStr);
      },
      getStreamString() {
        return chunks.join('\n') + '\n';
      },
      getExtGStates() {
        return extGStates;
      }
    };
    return recorder;
  }

  _getPdfPageVisualTransformMeta(pdfPage) {
    const cb = pdfPage.getCropBox ? pdfPage.getCropBox() : pdfPage.getMediaBox();
    const cbX = Number(cb.x) || 0;
    const cbY = Number(cb.y) || 0;
    const cbW = Math.max(1, Number(cb.width) || 595);
    const cbH = Math.max(1, Number(cb.height) || 842);
    const rawRot = (pdfPage.getRotation && pdfPage.getRotation().angle) || 0;
    const rot = ((Math.round(rawRot / 90) * 90) % 360 + 360) % 360;
    if (rot === 90) {
      return { visW: cbH, visH: cbW, rot, cbX, cbY, cbW, cbH, mA: 0, mB: 1, mC: 1, mD: 0, mE: cbX, mF: cbY };
    }
    if (rot === 180) {
      return { visW: cbW, visH: cbH, rot, cbX, cbY, cbW, cbH, mA: -1, mB: 0, mC: 0, mD: 1, mE: cbX + cbW, mF: cbY };
    }
    if (rot === 270) {
      return { visW: cbH, visH: cbW, rot, cbX, cbY, cbW, cbH, mA: 0, mB: -1, mC: -1, mD: 0, mE: cbX + cbW, mF: cbY + cbH };
    }
    return { visW: cbW, visH: cbH, rot: 0, cbX, cbY, cbW, cbH, mA: 1, mB: 0, mC: 0, mD: -1, mE: cbX, mF: cbY + cbH };
  }

  _parseSlideHistoryObjForExport(slide) {
    if (!slide || !slide.historyJson) return null;
    if (typeof slide.historyJson === 'object') return slide.historyJson;
    try {
      return JSON.parse(slide.historyJson);
    } catch (_) {
      return null;
    }
  }

  async buildHybridVectorPdfBlobFromSlides(slides, filterOpts = null) {
    if (!Array.isArray(slides) || slides.length === 0) return null;
    if (typeof this._ensurePdfLibLoaded !== 'function') return null;

    let PDFLib = null;
    try {
      PDFLib = await this._ensurePdfLibLoaded();
    } catch (_) {
      return null;
    }
    if (!PDFLib || !PDFLib.PDFDocument) return null;

    const effFilter = filterOpts || { includeProblem: true, includeGraph: true, includeInk: true };
    const incProb = effFilter.includeProblem !== false;
    const incGraph = effFilter.includeGraph !== false;
    const incInk = effFilter.includeInk !== false;

    if (typeof this._extractAndQueueEmbeddedPdfFromSlidesSync === 'function') {
      this._extractAndQueueEmbeddedPdfFromSlidesSync(slides);
    }
    if (typeof this._mountEmbeddedPdfFromSlidesIfPresent === 'function') {
      await this._mountEmbeddedPdfFromSlidesIfPresent(slides).catch(() => { });
    }

    const outDoc = await PDFLib.PDFDocument.create();
    const loadedSrcDocs = new Map(); // uid -> PDFLib.PDFDocument
    const getLoadedSrcDoc = async (uid) => {
      if (!uid || !this._pdfBytesByDocUid || !this._pdfBytesByDocUid.has(uid)) return null;
      if (loadedSrcDocs.has(uid)) return loadedSrcDocs.get(uid);
      try {
        const doc = await PDFLib.PDFDocument.load(this._pdfBytesByDocUid.get(uid), { password: '', ignoreEncryption: true });
        loadedSrcDocs.set(uid, doc);
        return doc;
      } catch (_) {
        return null;
      }
    };

    const classifySlide = (sl) => {
      if (!sl) return { mode: 'skip' };
      const hObj = this._parseSlideHistoryObjForExport(sl);
      const strokes = (hObj && Array.isArray(hObj.inkStrokes)) ? hObj.inkStrokes : [];
      const textLabels = (hObj && Array.isArray(hObj.textLabels)) ? hObj.textLabels : [];
      const stickers = (hObj && Array.isArray(hObj.boardStickers)) ? hObj.boardStickers : [];
      const hasRelevantTextLabels = incInk && textLabels.length > 0;
      const relevantStrokes = strokes.filter((st) => {
        if (!st) return false;
        if (st.isProblemStamp) return incProb;
        if (st.isGraphStamp) return incGraph;
        return incInk;
      });
      const hasAnyStamp = relevantStrokes.some((st) => Boolean(st && (st.isGraphStamp || st.isProblemStamp)));
      const hasSoftBlurStroke = false;
      const unrevealedStickers = stickers.filter((stk) => {
        if (!stk || stk.revealed) return false;
        if (stk.fromProblemStamp || stk.onPdfBoard) return incProb;
        if ((stk.isStampedCardSticker && !stk.fromProblemStamp) || stk.target === 'graph') return incGraph;
        return incInk;
      });
      const hasFloatingProbCards = incProb && Boolean(sl.primaryProblemCard || (Array.isArray(sl.extraProblems) && sl.extraProblems.length > 0));
      const hasFloatingGraphCards = incGraph && Boolean(sl.primaryGraphCard || (Array.isArray(sl.extraGraphs) && sl.extraGraphs.length > 0));

      const pbd = sl.pdfPageBoardData;
      const hasBackedPdfBoard = Boolean(
        incProb &&
        !sl.isMonochromeMode &&
        sl.isGraphCovered !== false &&
        pbd &&
        pbd.pdfDocUid &&
        this._pdfBytesByDocUid &&
        this._pdfBytesByDocUid.has(pbd.pdfDocUid)
      );

      if (hasBackedPdfBoard) {
        if (
          !hasFloatingProbCards &&
          !hasFloatingGraphCards &&
          !hasAnyStamp &&
          !hasRelevantTextLabels &&
          !hasSoftBlurStroke &&
          relevantStrokes.length === 0 &&
          unrevealedStickers.length === 0
        ) {
          return { mode: 'pdf_pure_copy', pbd, hObj };
        }
        if (
          !hasFloatingProbCards &&
          !hasFloatingGraphCards &&
          !hasAnyStamp &&
          !hasRelevantTextLabels &&
          !hasSoftBlurStroke &&
          relevantStrokes.every((st) => st && st.target === 'graph') &&
          unrevealedStickers.every((stk) => stk && stk.target === 'graph')
        ) {
          return { mode: 'pdf_vector_ink', pbd, hObj, relevantStrokes, unrevealedStickers };
        }
        return { mode: 'pdf_hybrid_cards', pbd, hObj, relevantStrokes, unrevealedStickers, hasRelevantTextLabels, hasSoftBlurStroke };
      }

      // Crop 문제 카드 전용 라이트 화이트보드 벡터 슬라이드 판별
      const slThemeKey = sl.themeKey || 'white_paper';
      const slTheme = (this.canvasThemes && this.canvasThemes[slThemeKey]) || { isLight: true };
      const isCleanLightBoard = Boolean(
        sl.isGraphCovered !== false &&
        slTheme.isLight &&
        !sl.isMonochromeMode &&
        (!sl.boardPaperType || sl.boardPaperType === 'blank') &&
        !hasRelevantTextLabels &&
        !hasSoftBlurStroke
      );
      if (isCleanLightBoard && incProb) {
        const pCard = sl.primaryProblemCard;
        const pRef = pCard && (pCard.pdfCropRef || (pCard.problemCardData && pCard.problemCardData.pdfCropRef));
        const extraArr = Array.isArray(sl.extraProblems) ? sl.extraProblems : [];
        const allProbsHaveVecRef = (
          (!pCard || Boolean(pRef && pRef.pdfDocUid && this._pdfBytesByDocUid && this._pdfBytesByDocUid.has(pRef.pdfDocUid))) &&
          extraArr.every((ep) => !ep || Boolean(ep.pdfCropRef && ep.pdfCropRef.pdfDocUid && this._pdfBytesByDocUid && this._pdfBytesByDocUid.has(ep.pdfCropRef.pdfDocUid)))
        );
        const allStampsHaveVecRef = relevantStrokes.every((st) => {
          if (!st || (!st.isProblemStamp && !st.isGraphStamp)) return true;
          if (!st.isProblemStamp) return false;
          const sr = st.graphStamp && st.graphStamp.pdfCropRef;
          return Boolean(sr && sr.pdfDocUid && this._pdfBytesByDocUid && this._pdfBytesByDocUid.has(sr.pdfDocUid));
        });
        const hasAtLeastOneCropRef = Boolean(
          pRef ||
          extraArr.some((ep) => ep && ep.pdfCropRef) ||
          relevantStrokes.some((st) => st && st.isProblemStamp && st.graphStamp && st.graphStamp.pdfCropRef)
        );
        if (hasAtLeastOneCropRef && allProbsHaveVecRef && allStampsHaveVecRef) {
          return { mode: 'crop_board_vector', hObj, relevantStrokes, unrevealedStickers };
        }
      }

      return { mode: 'raster_jpeg' };
    };

    const plans = slides.map(classifySlide);

    // 🌟 [핵심 최적화]: 동일 원본 PDF 문서의 copyPages를 문서당 단 1회 배치 호출하여 폰트/리소스 중복 복제를 0%로 원천 차단!
    const copyReqsByUid = new Map(); // uid -> [{ slideIdx, zeroIdx }]
    for (let i = 0; i < plans.length; i++) {
      const pl = plans[i];
      if (pl.mode === 'pdf_pure_copy' || pl.mode === 'pdf_vector_ink' || pl.mode === 'pdf_hybrid_cards') {
        const uid = pl.pbd.pdfDocUid;
        const srcDoc = await getLoadedSrcDoc(uid);
        if (!srcDoc) {
          plans[i] = { mode: 'raster_jpeg' };
          continue;
        }
        const maxP = srcDoc.getPageCount();
        const srcPageNum = Math.max(1, Number(pl.pbd.pdfSourcePageNum) || Number(pl.pbd.pageNum) || 1);
        const zeroIdx = Math.max(0, Math.min(maxP - 1, srcPageNum - 1));
        if (!copyReqsByUid.has(uid)) copyReqsByUid.set(uid, []);
        copyReqsByUid.get(uid).push({ slideIdx: i, zeroIdx });
      }
    }

    const preCopiedPageBySlide = new Map();
    for (const [uid, reqs] of copyReqsByUid.entries()) {
      const srcDoc = loadedSrcDocs.get(uid);
      if (!srcDoc) continue;
      const copiedList = await outDoc.copyPages(srcDoc, reqs.map((r) => r.zeroIdx));
      for (let j = 0; j < reqs.length; j++) {
        preCopiedPageBySlide.set(reqs[j].slideIdx, copiedList[j]);
      }
    }

    // Crop 문제 카드/도장의 원본 PDF 벡터 Form XObject 일괄 임베드 캐시
    const embeddedCropByKey = new Map();
    const cropEmbedReqsByUid = new Map();
    const registerCropRefForBatch = async (rawRef) => {
      const norm = (typeof this._normalizePdfCropRef === 'function') ? this._normalizePdfCropRef(rawRef) : null;
      if (!norm) return;
      const key = this._getCropRefCacheKey(norm);
      if (!key || embeddedCropByKey.has(key)) return;
      const srcDoc = await getLoadedSrcDoc(norm.pdfDocUid);
      if (!srcDoc) return;
      const maxP = srcDoc.getPageCount();
      const zeroIdx = Math.max(0, Math.min(maxP - 1, norm.pageNum - 1));
      const srcPage = srcDoc.getPage(zeroIdx);
      const meta = this._getPdfPageVisualTransformMeta(srcPage);
      if (meta.rot !== 0) return; // 회전 페이지는 안전하게 런타임 고화질 이미지 폴백
      const nc = norm.normCrop;
      const bbox = {
        left: meta.cbX + nc.nx * meta.cbW,
        right: meta.cbX + (nc.nx + nc.nw) * meta.cbW,
        bottom: meta.cbY + meta.cbH * (1 - (nc.ny + nc.nh)),
        top: meta.cbY + meta.cbH * (1 - nc.ny)
      };
      embeddedCropByKey.set(key, null);
      if (!cropEmbedReqsByUid.has(norm.pdfDocUid)) cropEmbedReqsByUid.set(norm.pdfDocUid, []);
      cropEmbedReqsByUid.get(norm.pdfDocUid).push({ key, srcPage, bbox });
    };

    for (let i = 0; i < plans.length; i++) {
      if (plans[i].mode === 'crop_board_vector' || plans[i].mode === 'pdf_hybrid_cards') {
        if (typeof this._forEachPdfCropRefInSlide === 'function') {
          const collected = [];
          this._forEachPdfCropRefInSlide(slides[i], (r) => collected.push(r));
          for (let k = 0; k < collected.length; k++) {
            await registerCropRefForBatch(collected[k]);
          }
        }
      }
    }
    for (const [, list] of cropEmbedReqsByUid.entries()) {
      if (!list.length) continue;
      try {
        const embeddedArr = await outDoc.embedPages(
          list.map((it) => it.srcPage),
          list.map((it) => it.bbox)
        );
        for (let j = 0; j < list.length; j++) {
          embeddedCropByKey.set(list[j].key, embeddedArr[j]);
        }
      } catch (_) { }
    }
    for (let i = 0; i < plans.length; i++) {
      if (plans[i].mode === 'crop_board_vector' && typeof this._forEachPdfCropRefInSlide === 'function') {
        let missingAnyEmbed = false;
        this._forEachPdfCropRefInSlide(slides[i], (r) => {
          const k = this._getCropRefCacheKey(r);
          if (!k || !embeddedCropByKey.get(k)) {
            missingAnyEmbed = true;
          }
        });
        if (missingAnyEmbed) {
          plans[i] = { mode: 'raster_jpeg' };
        }
      }
    }

    const attachRecorderToPage = (pdfPage, recorder) => {
      const streamText = recorder.getStreamString();
      if (!streamText || !streamText.trim()) return;
      for (const gs of recorder.getExtGStates().values()) {
        const gsRef = outDoc.context.register(outDoc.context.obj({
          Type: 'ExtGState',
          ca: gs.ca,
          CA: gs.CA,
          BM: gs.BM
        }));
        pdfPage.node.setExtGState(PDFLib.PDFName.of(gs.name), gsRef);
      }
      const streamRef = outDoc.context.register(outDoc.context.flateStream(streamText));
      pdfPage.node.addContentStream(streamRef);
    };

    const wrapCopiedPageBaseStream = (pdfPage) => {
      const qStart = outDoc.context.register(outDoc.context.flateStream('q\n'));
      const qEnd = outDoc.context.register(outDoc.context.flateStream('\nQ\n'));
      pdfPage.node.wrapContentStreams(qStart, qEnd);
    };

    const drawStickersToRecorder = (rec, stickersArr) => {
      if (!Array.isArray(stickersArr) || stickersArr.length === 0) return;
      for (let i = 0; i < stickersArr.length; i++) {
        const stk = stickersArr[i];
        if (!stk || stk.revealed) continue;
        const isBoard = (stk.target || 'board') === 'board';
        const p1 = isBoard ? this.boardToScreen(stk.x1, stk.y1) : this.mathToScreen(stk.x1, stk.y1);
        const p2 = isBoard ? this.boardToScreen(stk.x2, stk.y2) : this.mathToScreen(stk.x2, stk.y2);
        if (!p1 || !p2 || !Number.isFinite(p1.x) || !Number.isFinite(p2.x)) continue;
        const rx = Math.min(p1.x, p2.x);
        const ry = Math.min(p1.y, p2.y);
        const rw = Math.abs(p2.x - p1.x);
        const rh = Math.abs(p2.y - p1.y);
        if (rw < 4 || rh < 4) continue;
        rec.save();
        rec.globalAlpha = 1.0;
        rec.globalCompositeOperation = 'source-over';
        rec.fillStyle = stk.color || '#fde047';
        rec.strokeStyle = '#eab308';
        rec.lineWidth = 1.5;
        rec.beginPath();
        rec.roundRect(rx, ry, rw, rh, Math.min(7, rw / 3, rh / 3));
        rec.fill();
        rec.stroke();
        rec.restore();
      }
    };

    const drawCardStickersToRecorder = (rec, cardStickers, w, h) => {
      if (!Array.isArray(cardStickers) || cardStickers.length === 0) return;
      for (let i = 0; i < cardStickers.length; i++) {
        const stk = cardStickers[i];
        if (!stk || stk.revealed) continue;
        const sx = (Number(stk.nx) || 0) * w;
        const sy = (Number(stk.ny) || 0) * h;
        const sw = (Number(stk.nw) || 0) * w;
        const sh = (Number(stk.nh) || 0) * h;
        if (sw < 4 || sh < 4) continue;
        rec.save();
        rec.globalAlpha = 1.0;
        rec.globalCompositeOperation = 'source-over';
        rec.fillStyle = stk.color || '#fde047';
        rec.strokeStyle = '#eab308';
        rec.lineWidth = 1.4;
        rec.beginPath();
        rec.roundRect(sx, sy, sw, sh, Math.min(6, sw / 3, sh / 3));
        rec.fill();
        rec.stroke();
        rec.restore();
      }
    };

    let backupWorkspace = null;
    let backupInkPrefs = null;
    let backupSlideMeta = null;
    const ensureWorkspaceBackedUp = () => {
      if (!backupInkPrefs && typeof this._captureInkColorPrefsBackup === 'function') {
        backupInkPrefs = this._captureInkColorPrefsBackup();
      }
      if (!backupSlideMeta) {
        backupSlideMeta = { loadedRef: this._loadedSlideRef, fastSig: this._loadedSlideFastSig, dirty: this._slideDirty };
      }
      if (!backupWorkspace && typeof this.serializeFullSlideState === 'function') {
        backupWorkspace = this.serializeFullSlideState('pdf_vec_export_backup');
        if (typeof this._saveLiveUndoStackToSlide === 'function') {
          this._saveLiveUndoStackToSlide(backupWorkspace);
        }
      }
    };

    const addRasterJpegFallbackPage = async (sl) => {
      ensureWorkspaceBackedUp();
      const prevCapFlag = this._isCapturingExportSnapshots;
      this._isCapturingExportSnapshots = true;
      let exp = null;
      try {
        this.deserializeFullSlideState(sl);
        await this._waitForSlideImagesReady();
        exp = await this._getExportCanvasWithVectorCrops(effFilter);
      } finally {
        this._isCapturingExportSnapshots = prevCapFlag;
      }
      const curTheme = this.canvasThemes[this.currentThemeKey] || this.canvasThemes.white_paper;
      const bgColor = (!this.isMonochromeMode && curTheme && curTheme.bg) ? curTheme.bg : '#ffffff';
      try {
        const extracted = this._extractPdfJpegPageFromCanvas(exp.canvas, bgColor);
        if (extracted && extracted.jpegBytes && extracted.jpegBytes.byteLength > 0) {
          const jpgImg = await outDoc.embedJpg(extracted.jpegBytes);
          const ptW = Math.max(72, Math.round(extracted.pxW * 0.5));
          const ptH = Math.max(72, Math.round(extracted.pxH * 0.5));
          const p = outDoc.addPage([ptW, ptH]);
          p.drawImage(jpgImg, { x: 0, y: 0, width: ptW, height: ptH });
        }
      } finally {
        if (exp && exp.canvas) {
          try { exp.canvas.width = 1; exp.canvas.height = 1; } catch (_) { }
        }
      }
    };

    const prevHybridLoopCapFlag = this._isCapturingExportSnapshots;
    this._isCapturingExportSnapshots = true;
    try {
      for (let i = 0; i < slides.length; i++) {
        const sl = slides[i];
        const pl = plans[i];
        if (!sl || pl.mode === 'skip') continue;

        // 1) 무필기 순수 통PDF 슬라이드: 0ms 원본 벡터 직통 복사!
        if (pl.mode === 'pdf_pure_copy') {
          const cp = preCopiedPageBySlide.get(i);
          if (cp) {
            outDoc.addPage(cp);
            continue;
          }
        }

        // 2) 통PDF + 순수 벡터 필기/형광펜/점선/도형/스티커 슬라이드: 캔버스 래스터화 0회, 100% 네이티브 PDF 벡터 합성!
        if (pl.mode === 'pdf_vector_ink') {
          const cp = preCopiedPageBySlide.get(i);
          if (cp) {
            outDoc.addPage(cp);
            wrapCopiedPageBaseStream(cp);
            const meta = this._getPdfPageVisualTransformMeta(cp);
            const pbd = pl.pbd;
            const hObj = pl.hObj;
            const shRef = (hObj && typeof hObj.authorStageH === 'number' && hObj.authorStageH >= 400)
              ? hObj.authorStageH
              : (this.screenHeight || 900);
            const z0 = (hObj && typeof hObj.zoomLevel === 'number' && hObj.zoomLevel > 0) ? hObj.zoomLevel : 1.0;
            const ySpan0 = (hObj && typeof hObj.ySpan === 'number' && hObj.ySpan > 0) ? hObj.ySpan : (pbd.baseYSpan || 8.4);
            const unitScale = (shRef / 2) / Math.max(0.05, ySpan0 / z0);
            const sw = Math.max(10, pbd.mathW * unitScale);
            const sh = Math.max(10, pbd.mathH * unitScale);
            const sxToPt = meta.visW / sw;
            const syToPt = meta.visH / sh;
            const initOps = [
              'q',
              `${meta.mA} ${meta.mB} ${meta.mC} ${meta.mD} ${+meta.mE.toFixed(3)} ${+meta.mF.toFixed(3)} cm`,
              `${+sxToPt.toFixed(6)} 0 0 ${+syToPt.toFixed(6)} 0 0 cm`,
              `0 0 ${+sw.toFixed(2)} ${+sh.toFixed(2)} re W n`
            ].join('\n');
            const rec = this._createPdfCanvas2DRecorder(initOps);

            const savedState = {
              sw: this.screenWidth,
              sh: this.screenHeight,
              panX: this.panX,
              panY: this.panY,
              xSpan: this.xSpan,
              ySpan: this.ySpan,
              zoomLevel: this.zoomLevel,
              boardPanX: this.boardPanX,
              boardPanY: this.boardPanY,
              boardZoom: this.boardZoom,
              boardZoomOffsetX: this.boardZoomOffsetX,
              boardZoomOffsetY: this.boardZoomOffsetY,
              lockAspect: this.lockAspect,
              isMono: this.isMonochromeMode,
              themeKey: this.currentThemeKey,
              pbd: this.pdfPageBoardData,
              filter: this._activeExportFilter
            };
            try {
              this.screenWidth = sw;
              this.screenHeight = sh;
              this.panX = -(pbd.centerX || 0) * unitScale;
              this.panY = (pbd.centerY || 0) * unitScale;
              this.ySpan = (sh / 2) / unitScale * z0;
              this.zoomLevel = z0;
              this.boardPanX = (hObj && hObj.boardPanX) || 0;
              this.boardPanY = (hObj && hObj.boardPanY) || 0;
              this.boardZoom = (hObj && hObj.boardZoom) || 1.0;
              this.boardZoomOffsetX = (hObj && hObj.boardZoomOffsetX) || 0;
              this.boardZoomOffsetY = (hObj && hObj.boardZoomOffsetY) || 0;
              this.lockAspect = true;
              this.isMonochromeMode = Boolean(sl.isMonochromeMode);
              this.currentThemeKey = sl.themeKey || 'white_paper';
              this.pdfPageBoardData = pbd;
              this._activeExportFilter = effFilter;

              for (let pass = 1; pass <= 3; pass += 2) {
                for (let k = 0; k < pl.relevantStrokes.length; k++) {
                  const st = pl.relevantStrokes[k];
                  if (!st || this._getStrokeRenderPass(st) !== pass) continue;
                  this.renderSingleStroke(rec, st, null, false);
                }
              }
              drawStickersToRecorder(rec, pl.unrevealedStickers);
            } finally {
              this.screenWidth = savedState.sw;
              this.screenHeight = savedState.sh;
              this.panX = savedState.panX;
              this.panY = savedState.panY;
              this.xSpan = savedState.xSpan;
              this.ySpan = savedState.ySpan;
              this.zoomLevel = savedState.zoomLevel;
              this.boardPanX = savedState.boardPanX;
              this.boardPanY = savedState.boardPanY;
              this.boardZoom = savedState.boardZoom;
              this.boardZoomOffsetX = savedState.boardZoomOffsetX;
              this.boardZoomOffsetY = savedState.boardZoomOffsetY;
              this.lockAspect = savedState.lockAspect;
              this.isMonochromeMode = savedState.isMono;
              this.currentThemeKey = savedState.themeKey;
              this.pdfPageBoardData = savedState.pbd;
              this._activeExportFilter = savedState.filter;
            }
            rec.emitRaw('Q');
            attachRecorderToPage(cp, rec);
            continue;
          }
        }

        // 3) 통PDF 위 플로팅 그래프/문제 카드 복합 슬라이드: 배경 통PDF 벡터 보존 + 카드 국소 영역만 삽입 + 벡터 필기!
        if (pl.mode === 'pdf_hybrid_cards' && !pl.hasRelevantTextLabels && !pl.hasSoftBlurStroke) {
          const cp = preCopiedPageBySlide.get(i);
          if (cp) {
            const meta = this._getPdfPageVisualTransformMeta(cp);
            ensureWorkspaceBackedUp();
            this.deserializeFullSlideState(sl);
            await this._waitForSlideImagesReady({ skipPdfBoardRaster: true });
            const pbd = this.pdfPageBoardData;
            const tl = this.mathToScreen((pbd.centerX || 0) - pbd.mathW / 2, (pbd.centerY || 0) + pbd.mathH / 2);
            const br = this.mathToScreen((pbd.centerX || 0) + pbd.mathW / 2, (pbd.centerY || 0) - pbd.mathH / 2);
            const pageX = Math.min(tl.x, br.x);
            const pageY = Math.min(tl.y, br.y);
            const pageW = Math.abs(br.x - tl.x);
            const pageH = Math.abs(br.y - tl.y);
            const sb = this.getSmartExportBounds(effFilter);
            const cardsStayOnPaper = Boolean(
              meta.rot === 0 &&
              pageW > 10 &&
              pageH > 10 &&
              sb &&
              sb.x >= pageX - 6 &&
              sb.y >= pageY - 6 &&
              (sb.x + sb.width) <= (pageX + pageW + 6) &&
              (sb.y + sb.height) <= (pageY + pageH + 6) &&
              !pl.relevantStrokes.some((st) => st && (st.isGraphStamp || st.isProblemStamp))
            );
            if (cardsStayOnPaper) {
              outDoc.addPage(cp);
              wrapCopiedPageBaseStream(cp);
              const sxToPt = meta.visW / pageW;
              const syToPt = meta.visH / pageH;

              // 플로팅 카드 국소 삽입 (그래프 카드는 국소 고화질 JPEG, 벡터 Crop 문제 카드는 벡터 Form XObject)
              const cRect = this.canvas ? this.canvas.getBoundingClientRect() : { left: 0, top: 0 };
              const cardSelectors = [];
              if (incProb) cardSelectors.push('#problemCardWidget', '.extra-problem-card-widget');
              if (incGraph) cardSelectors.push('#graphCardWidget', '.extra-graph-card-widget');
              const domCards = cardSelectors.length > 0
                ? Array.from(document.querySelectorAll(cardSelectors.join(', '))).filter((el) => el && el.style.display !== 'none' && !el.classList.contains('minimized'))
                : [];
              domCards.sort((a, b) => (parseInt(a.style.zIndex, 10) || 150) - (parseInt(b.style.zIndex, 10) || 150));

              for (let cIdx = 0; cIdx < domCards.length; cIdx++) {
                const el = domCards[cIdx];
                const bodyEl = el.querySelector('.problem-card-body');
                if (!bodyEl) continue;
                const bRect = bodyEl.getBoundingClientRect();
                if (!(bRect.width > 4 && bRect.height > 4)) continue;
                const relX = bRect.left - cRect.left - pageX;
                const relY = bRect.top - cRect.top - pageY;
                const relW = bRect.width;
                const relH = bRect.height;

                const isGraphCard = el.id === 'graphCardWidget' || el.classList.contains('extra-graph-card-widget') || el.classList.contains('graph-card-widget');
                let placedVectorCrop = false;
                if (!isGraphCard) {
                  const ref = (el.id === 'problemCardWidget')
                    ? (this.problemCardData && this.problemCardData.pdfCropRef)
                    : (el._pdfCropRef || null);
                  const embCrop = ref ? embeddedCropByKey.get(this._getCropRefCacheKey(ref)) : null;
                  if (embCrop) {
                    const pdfX = meta.cbX + relX * sxToPt;
                    const pdfW = relW * sxToPt;
                    const pdfH = relH * syToPt;
                    const pdfY = meta.cbY + meta.cbH - (relY + relH) * syToPt;
                    cp.drawRectangle({ x: pdfX, y: pdfY, width: pdfW, height: pdfH, color: PDFLib.rgb(1, 1, 1), borderColor: PDFLib.rgb(0.8, 0.835, 0.882), borderWidth: 0.8 });
                    cp.drawPage(embCrop, { x: pdfX, y: pdfY, width: pdfW, height: pdfH });
                    placedVectorCrop = true;
                  }
                }
                if (!placedVectorCrop) {
                  let cleanupHybridCardOv = null;
                  if (!isGraphCard && typeof this._prepareViewerPdfCropVectorOverrides === 'function') {
                    try {
                      cleanupHybridCardOv = await this._prepareViewerPdfCropVectorOverrides({
                        activeFilter: { includeProblem: true, includeGraph: false, includeInk: false },
                        cropX: 0,
                        cropY: 0,
                        vecScaleX: 3.0,
                        vecScaleY: 3.0
                      });
                    } catch (_) {
                      cleanupHybridCardOv = null;
                    }
                  }
                  try {
                    const cardScale = 2.6;
                    const locCv = document.createElement('canvas');
                    locCv.width = Math.max(4, Math.round(relW * cardScale));
                    locCv.height = Math.max(4, Math.round(relH * cardScale));
                    const lCtx = locCv.getContext('2d', { alpha: false }) || locCv.getContext('2d');
                    if (lCtx) {
                      lCtx.fillStyle = '#ffffff';
                      lCtx.fillRect(0, 0, locCv.width, locCv.height);
                      lCtx.save();
                      lCtx.scale(cardScale, cardScale);
                      lCtx.translate(-(pageX + relX), -(pageY + relY));
                      this.drawFloatingCardsForExport(lCtx, {
                        onlyCardEl: el,
                        omitCardStickers: true,
                        includeProblem: !isGraphCard,
                        includeGraph: isGraphCard,
                        includeInk: false
                      });
                      lCtx.restore();
                      const cardJpg = this._extractPdfJpegPageFromCanvas(locCv, '#ffffff');
                      try { locCv.width = 1; locCv.height = 1; } catch (_) { }
                      if (cardJpg && cardJpg.jpegBytes && cardJpg.jpegBytes.byteLength > 0) {
                        const embJpg = await outDoc.embedJpg(cardJpg.jpegBytes);
                        const pdfX = meta.cbX + relX * sxToPt;
                        const pdfW = relW * sxToPt;
                        const pdfH = relH * syToPt;
                        const pdfY = meta.cbY + meta.cbH - (relY + relH) * syToPt;
                        cp.drawImage(embJpg, { x: pdfX, y: pdfY, width: pdfW, height: pdfH });
                      }
                    }
                  } finally {
                    if (typeof cleanupHybridCardOv === 'function') {
                      try { cleanupHybridCardOv(); } catch (_) { }
                    }
                  }
                }
                // 카드 내부 벡터 필기(cardInkStrokes) 및 가림막 스티커 합성
                const cardStrokes = incInk
                  ? ((el.id === 'problemCardWidget')
                    ? (this.problemInkStrokes || [])
                    : ((el.id === 'graphCardWidget') ? (this.graphInkStrokes || []) : (el._cardInkStrokes || [])))
                  : [];
                const cardStickers = (typeof this.getCardStickersArray === 'function') ? (this.getCardStickersArray(el) || []) : [];
                const hasUnrevCardStickers = cardStickers.some((stk) => stk && !stk.revealed);
                if ((Array.isArray(cardStrokes) && cardStrokes.length > 0) || hasUnrevCardStickers) {
                  const bzCard = (typeof this._getCardCurrentStageScale === 'function')
                    ? Math.max(0.25, this._getCardCurrentStageScale(el))
                    : 1.0;
                  const unzoomedW = Math.max(1, relW / bzCard);
                  const unzoomedH = Math.max(1, relH / bzCard);
                  const exportCardRef = isGraphCard
                    ? ((el.id === 'graphCardWidget') ? 'primary' : (Array.isArray(this.extraGraphCards) ? this.extraGraphCards.find((c) => c && c.el === el) : null))
                    : null;
                  const sizeScale = !isGraphCard
                    ? Math.max(0.6, unzoomedW / ((el.id === 'problemCardWidget') ? 520 : 480))
                    : ((typeof this.getPipCardFinePenScale === 'function')
                      ? this.getPipCardFinePenScale(exportCardRef, unzoomedW, unzoomedH)
                      : 0.54);
                  const isLightCardBg = !isGraphCard || Boolean((this.canvasThemes && this.canvasThemes[this.currentThemeKey] && this.canvasThemes[this.currentThemeKey].isLight) || this.isMonochromeMode);
                  const cInit = [
                    'q',
                    `${meta.mA} ${meta.mB} ${meta.mC} ${meta.mD} ${+meta.mE.toFixed(3)} ${+meta.mF.toFixed(3)} cm`,
                    `${+(sxToPt * bzCard).toFixed(6)} 0 0 ${+(syToPt * bzCard).toFixed(6)} ${+(relX * sxToPt).toFixed(3)} ${+(relY * syToPt).toFixed(3)} cm`,
                    `0 0 ${+unzoomedW.toFixed(2)} ${+unzoomedH.toFixed(2)} re W n`
                  ].join('\n');
                  const cRec = this._createPdfCanvas2DRecorder(cInit);
                  const pdfPipSnap1 = (isGraphCard && exportCardRef && typeof this._getMutablePipCardSnapshot === 'function')
                    ? this._getMutablePipCardSnapshot(exportCardRef)
                    : null;
                  const adaptPdfCardNeutral1 = Boolean(
                    pdfPipSnap1 &&
                    (
                      (!this._isToolkitCard(pdfPipSnap1) && Array.isArray(pdfPipSnap1.graphs) && pdfPipSnap1.graphs.length > 0) ||
                      (this._isToolkitCard(pdfPipSnap1) && typeof this._canRenderToolkitCardLiveVector === 'function' && this._canRenderToolkitCardLiveVector(pdfPipSnap1))
                    )
                  );
                  const cardOpts = { isProbCard: !isGraphCard, adaptNeutralInkToTheme: adaptPdfCardNeutral1, applyStreamline: true, minPenWidth: isGraphCard ? 0.85 : 1.5, minHlWidth: 3, defaultHlMin: 8 };
                  for (let pass = 0; pass < 2; pass++) {
                    const wantHl = (pass === 0);
                    for (let sIdx = 0; sIdx < cardStrokes.length; sIdx++) {
                      const cs = cardStrokes[sIdx];
                      if (!cs || Boolean(cs.isHighlighter) !== wantHl) continue;
                      if (wantHl && isLightCardBg) cRec.globalCompositeOperation = 'multiply';
                      this._renderSingleCardInkStroke(cRec, cs, unzoomedW, unzoomedH, sizeScale, cardOpts);
                      cRec.globalCompositeOperation = 'source-over';
                    }
                  }
                  if (hasUnrevCardStickers) {
                    drawCardStickersToRecorder(cRec, cardStickers, unzoomedW, unzoomedH);
                  }
                  cRec.emitRaw('Q');
                  attachRecorderToPage(cp, cRec);
                }
              }

              // 페이지 위 메인 벡터 필기 & 블라인드 스티커 합성
              if ((incInk && pl.relevantStrokes.length > 0) || pl.unrevealedStickers.length > 0) {
                const initOps = [
                  'q',
                  `${meta.mA} ${meta.mB} ${meta.mC} ${meta.mD} ${+meta.mE.toFixed(3)} ${+meta.mF.toFixed(3)} cm`,
                  `${+sxToPt.toFixed(6)} 0 0 ${+syToPt.toFixed(6)} ${+(-pageX * sxToPt).toFixed(3)} ${+(-pageY * syToPt).toFixed(3)} cm`,
                  `${+pageX.toFixed(2)} ${+pageY.toFixed(2)} ${+pageW.toFixed(2)} ${+pageH.toFixed(2)} re W n`
                ].join('\n');
                const rec = this._createPdfCanvas2DRecorder(initOps);
                const prevF = this._activeExportFilter;
                this._activeExportFilter = effFilter;
                try {
                  for (let pass = 1; pass <= 3; pass += 2) {
                    for (let k = 0; k < pl.relevantStrokes.length; k++) {
                      const st = pl.relevantStrokes[k];
                      if (!st || this._getStrokeRenderPass(st) !== pass) continue;
                      this.renderSingleStroke(rec, st, null, false);
                    }
                  }
                  drawStickersToRecorder(rec, pl.unrevealedStickers);
                } finally {
                  this._activeExportFilter = prevF;
                }
                rec.emitRaw('Q');
                attachRecorderToPage(cp, rec);
              }
              continue;
            }
          }
        }

        // 4) 라이트 칠판 + 벡터 Crop 문제 카드/도장 슬라이드: 원본 PDF 클리핑 XObject + 순수 벡터 판서!
        if (pl.mode === 'crop_board_vector') {
          ensureWorkspaceBackedUp();
          this.deserializeFullSlideState(sl);
          await this._waitForSlideImagesReady();
          const sb = this.getSmartExportBounds(effFilter);
          if (sb && sb.width > 20 && sb.height > 20) {
            const cropX = sb.x;
            const cropY = sb.y;
            const sw = sb.width;
            const sh = sb.height;
            const ptScale = 0.75;
            const ptW = Math.max(72, +(sw * ptScale).toFixed(2));
            const ptH = Math.max(72, +(sh * ptScale).toFixed(2));
            const outPage = outDoc.addPage([ptW, ptH]);
            outPage.drawRectangle({ x: 0, y: 0, width: ptW, height: ptH, color: PDFLib.rgb(1, 1, 1) });

            const backupCam = {
              sw: this.screenWidth,
              sh: this.screenHeight,
              panX: this.panX,
              panY: this.panY,
              boardPanX: this.boardPanX,
              boardPanY: this.boardPanY,
              exportCropOffset: this._exportCropOffset,
              filter: this._activeExportFilter
            };
            const cRect = this.canvas ? this.canvas.getBoundingClientRect() : { left: 0, top: 0 };

            // 4-1. 칠판에 박제된 문제 도장(isProblemStamp) 벡터 배치
            for (let k = 0; k < pl.relevantStrokes.length; k++) {
              const st = pl.relevantStrokes[k];
              if (!st || !st.isProblemStamp || !st.graphStamp || !st.graphStamp.pdfCropRef || !Array.isArray(st.points) || st.points.length < 2) continue;
              const embCrop = embeddedCropByKey.get(this._getCropRefCacheKey(st.graphStamp.pdfCropRef));
              if (!embCrop) continue;
              const p0 = this.boardToScreen(st.points[0].x, st.points[0].y);
              const p1 = this.boardToScreen(st.points[1].x, st.points[1].y);
              const bx = Math.min(p0.x, p1.x) - cropX;
              const by = Math.min(p0.y, p1.y) - cropY;
              const bw = Math.abs(p1.x - p0.x);
              const bh = Math.abs(p1.y - p0.y);
              if (!(bw > 4 && bh > 4)) continue;
              const pdfX = bx * ptScale;
              const pdfW = bw * ptScale;
              const pdfH = bh * ptScale;
              const pdfY = ptH - (by + bh) * ptScale;
              outPage.drawRectangle({ x: pdfX, y: pdfY, width: pdfW, height: pdfH, color: PDFLib.rgb(1, 1, 1), borderColor: PDFLib.rgb(0.8, 0.835, 0.882), borderWidth: 0.75 });
              outPage.drawPage(embCrop, { x: pdfX, y: pdfY, width: pdfW, height: pdfH });
              const stampStrokes = (incInk && Array.isArray(st.graphStamp.cardStrokes)) ? st.graphStamp.cardStrokes : [];
              const stampStickers = Array.isArray(st.graphStamp.cardStickers) ? st.graphStamp.cardStickers : [];
              const hasStampStickers = stampStickers.some((stk) => stk && !stk.revealed);
              if (stampStrokes.length > 0 || hasStampStickers) {
                const logW = Math.max(40, st.graphStamp.logicalW || bw);
                const logH = Math.max(40, st.graphStamp.logicalH || bh);
                const sizeScale = Math.max(0.6, logW / (st.graphStamp.refCardW || 520));
                const sInit = [
                  'q',
                  `1 0 0 -1 0 ${+ptH.toFixed(3)} cm`,
                  `${+((bw / logW) * ptScale).toFixed(6)} 0 0 ${+((bh / logH) * ptScale).toFixed(6)} ${+(bx * ptScale).toFixed(3)} ${+(by * ptScale).toFixed(3)} cm`,
                  `0 0 ${+logW.toFixed(2)} ${+logH.toFixed(2)} re W n`
                ].join('\n');
                const sRec = this._createPdfCanvas2DRecorder(sInit);
                const sOpts = { isProbCard: true, applyStreamline: true, minPenWidth: 1.5, minHlWidth: 3, defaultHlMin: 8 };
                for (let pass = 0; pass < 2; pass++) {
                  const wantHl = (pass === 0);
                  for (let ci = 0; ci < stampStrokes.length; ci++) {
                    const cs = stampStrokes[ci];
                    if (!cs || Boolean(cs.isHighlighter) !== wantHl) continue;
                    if (wantHl) sRec.globalCompositeOperation = 'multiply';
                    this._renderSingleCardInkStroke(sRec, cs, logW, logH, sizeScale, sOpts);
                    sRec.globalCompositeOperation = 'source-over';
                  }
                }
                if (hasStampStickers) {
                  drawCardStickersToRecorder(sRec, stampStickers, logW, logH);
                }
                sRec.emitRaw('Q');
                attachRecorderToPage(outPage, sRec);
              }
            }

            // 4-2. 플로팅 문제 카드(벡터 Form XObject) 및 그래프 카드(국소 고화질 JPEG) 배치
            const cardSelectors = [];
            if (incProb) cardSelectors.push('#problemCardWidget', '.extra-problem-card-widget');
            if (incGraph) cardSelectors.push('#graphCardWidget', '.extra-graph-card-widget');
            const domCards = cardSelectors.length > 0
              ? Array.from(document.querySelectorAll(cardSelectors.join(', '))).filter((el) => el && el.style.display !== 'none' && !el.classList.contains('minimized'))
              : [];
            domCards.sort((a, b) => (parseInt(a.style.zIndex, 10) || 150) - (parseInt(b.style.zIndex, 10) || 150));

            for (let cIdx = 0; cIdx < domCards.length; cIdx++) {
              const el = domCards[cIdx];
              const bodyEl = el.querySelector('.problem-card-body');
              if (!bodyEl) continue;
              const bRect = bodyEl.getBoundingClientRect();
              if (!(bRect.width > 4 && bRect.height > 4)) continue;
              const bx = bRect.left - cRect.left - cropX;
              const by = bRect.top - cRect.top - cropY;
              const bw = bRect.width;
              const bh = bRect.height;
              const pdfX = bx * ptScale;
              const pdfW = bw * ptScale;
              const pdfH = bh * ptScale;
              const pdfY = ptH - (by + bh) * ptScale;
              const isGraphCard = el.id === 'graphCardWidget' || el.classList.contains('extra-graph-card-widget') || el.classList.contains('graph-card-widget');

              let placedVec = false;
              if (!isGraphCard) {
                const ref = (el.id === 'problemCardWidget')
                  ? (this.problemCardData && this.problemCardData.pdfCropRef)
                  : (el._pdfCropRef || null);
                const embCrop = ref ? embeddedCropByKey.get(this._getCropRefCacheKey(ref)) : null;
                if (embCrop) {
                  outPage.drawRectangle({ x: pdfX, y: pdfY, width: pdfW, height: pdfH, color: PDFLib.rgb(1, 1, 1), borderColor: PDFLib.rgb(0.8, 0.835, 0.882), borderWidth: 0.75 });
                  outPage.drawPage(embCrop, { x: pdfX, y: pdfY, width: pdfW, height: pdfH });
                  placedVec = true;
                }
              }
              if (!placedVec) {
                const cardScale = 2.6;
                const locCv = document.createElement('canvas');
                locCv.width = Math.max(4, Math.round(bw * cardScale));
                locCv.height = Math.max(4, Math.round(bh * cardScale));
                const lCtx = locCv.getContext('2d', { alpha: false }) || locCv.getContext('2d');
                if (lCtx) {
                  lCtx.fillStyle = '#ffffff';
                  lCtx.fillRect(0, 0, locCv.width, locCv.height);
                  lCtx.save();
                  lCtx.scale(cardScale, cardScale);
                  lCtx.translate(-(cropX + bx), -(cropY + by));
                  this.drawFloatingCardsForExport(lCtx, {
                    onlyCardEl: el,
                    omitCardStickers: true,
                    includeProblem: !isGraphCard,
                    includeGraph: isGraphCard,
                    includeInk: false
                  });
                  lCtx.restore();
                  const cardJpg = this._extractPdfJpegPageFromCanvas(locCv, '#ffffff');
                  try { locCv.width = 1; locCv.height = 1; } catch (_) { }
                  if (cardJpg && cardJpg.jpegBytes && cardJpg.jpegBytes.byteLength > 0) {
                    const embJpg = await outDoc.embedJpg(cardJpg.jpegBytes);
                    outPage.drawImage(embJpg, { x: pdfX, y: pdfY, width: pdfW, height: pdfH });
                  }
                }
              }
              const cardStrokes = incInk
                ? ((el.id === 'problemCardWidget')
                  ? (this.problemInkStrokes || [])
                  : ((el.id === 'graphCardWidget') ? (this.graphInkStrokes || []) : (el._cardInkStrokes || [])))
                : [];
              const cardStickers = (typeof this.getCardStickersArray === 'function') ? (this.getCardStickersArray(el) || []) : [];
              const hasUnrevCardStickers = cardStickers.some((stk) => stk && !stk.revealed);
              if ((Array.isArray(cardStrokes) && cardStrokes.length > 0) || hasUnrevCardStickers) {
                const bzCard = (typeof this._getCardCurrentStageScale === 'function')
                  ? Math.max(0.25, this._getCardCurrentStageScale(el))
                  : 1.0;
                const unzoomedW = Math.max(1, bw / bzCard);
                const unzoomedH = Math.max(1, bh / bzCard);
                const exportCardRef = isGraphCard
                  ? ((el.id === 'graphCardWidget') ? 'primary' : (Array.isArray(this.extraGraphCards) ? this.extraGraphCards.find((c) => c && c.el === el) : null))
                  : null;
                const sizeScale = !isGraphCard
                  ? Math.max(0.6, unzoomedW / ((el.id === 'problemCardWidget') ? 520 : 480))
                  : ((typeof this.getPipCardFinePenScale === 'function')
                    ? this.getPipCardFinePenScale(exportCardRef, unzoomedW, unzoomedH)
                    : 0.54);
                const isLightCardBg = !isGraphCard || Boolean((this.canvasThemes && this.canvasThemes[this.currentThemeKey] && this.canvasThemes[this.currentThemeKey].isLight) || this.isMonochromeMode);
                const cInit = [
                  'q',
                  `1 0 0 -1 0 ${+ptH.toFixed(3)} cm`,
                  `${+(ptScale * bzCard).toFixed(6)} 0 0 ${+(ptScale * bzCard).toFixed(6)} ${+(bx * ptScale).toFixed(3)} ${+(by * ptScale).toFixed(3)} cm`,
                  `0 0 ${+unzoomedW.toFixed(2)} ${+unzoomedH.toFixed(2)} re W n`
                ].join('\n');
                const cRec = this._createPdfCanvas2DRecorder(cInit);
                const pdfPipSnap2 = (isGraphCard && exportCardRef && typeof this._getMutablePipCardSnapshot === 'function')
                  ? this._getMutablePipCardSnapshot(exportCardRef)
                  : null;
                const adaptPdfCardNeutral2 = Boolean(
                  pdfPipSnap2 &&
                  (
                    (!this._isToolkitCard(pdfPipSnap2) && Array.isArray(pdfPipSnap2.graphs) && pdfPipSnap2.graphs.length > 0) ||
                    (this._isToolkitCard(pdfPipSnap2) && typeof this._canRenderToolkitCardLiveVector === 'function' && this._canRenderToolkitCardLiveVector(pdfPipSnap2))
                  )
                );
                const cardOpts = { isProbCard: !isGraphCard, adaptNeutralInkToTheme: adaptPdfCardNeutral2, applyStreamline: true, minPenWidth: isGraphCard ? 0.85 : 1.5, minHlWidth: 3, defaultHlMin: 8 };
                for (let pass = 0; pass < 2; pass++) {
                  const wantHl = (pass === 0);
                  for (let ci = 0; ci < cardStrokes.length; ci++) {
                    const cs = cardStrokes[ci];
                    if (!cs || Boolean(cs.isHighlighter) !== wantHl) continue;
                    if (wantHl && isLightCardBg) cRec.globalCompositeOperation = 'multiply';
                    this._renderSingleCardInkStroke(cRec, cs, unzoomedW, unzoomedH, sizeScale, cardOpts);
                    cRec.globalCompositeOperation = 'source-over';
                  }
                }
                if (hasUnrevCardStickers) {
                  drawCardStickersToRecorder(cRec, cardStickers, unzoomedW, unzoomedH);
                }
                cRec.emitRaw('Q');
                attachRecorderToPage(outPage, cRec);
              }
            }

            // 4-3. 칠판 메인 벡터 판서 & 블라인드 스티커 합성
            try {
              this.screenWidth = sw;
              this.screenHeight = sh;
              this.boardPanX = (backupCam.boardPanX || 0) - cropX;
              this.boardPanY = (backupCam.boardPanY || 0) - cropY;
              this._exportCropOffset = { x: cropX, y: cropY };
              this._activeExportFilter = effFilter;

              const bInit = [
                'q',
                `1 0 0 -1 0 ${+ptH.toFixed(3)} cm`,
                `${ptScale} 0 0 ${ptScale} 0 0 cm`,
                `0 0 ${+sw.toFixed(2)} ${+sh.toFixed(2)} re W n`
              ].join('\n');
              const bRec = this._createPdfCanvas2DRecorder(bInit);
              for (let pass = 1; pass <= 3; pass += 2) {
                for (let k = 0; k < pl.relevantStrokes.length; k++) {
                  const st = pl.relevantStrokes[k];
                  if (!st || st.isGraphStamp || st.isProblemStamp || this._getStrokeRenderPass(st) !== pass) continue;
                  this.renderSingleStroke(bRec, st, null, false);
                }
              }
              drawStickersToRecorder(bRec, pl.unrevealedStickers);
              bRec.emitRaw('Q');
              attachRecorderToPage(outPage, bRec);
            } finally {
              this.screenWidth = backupCam.sw;
              this.screenHeight = backupCam.sh;
              this.panX = backupCam.panX;
              this.panY = backupCam.panY;
              this.boardPanX = backupCam.boardPanX;
              this.boardPanY = backupCam.boardPanY;
              this._exportCropOffset = backupCam.exportCropOffset;
              this._activeExportFilter = backupCam.filter;
            }
            continue;
          }
        }

        // 5) 다크 칠판·전체화면 실시간 그래프·모노크롬 필터 등 기타 슬라이드: 고화질 JPEG 페이지 합성
        await addRasterJpegFallbackPage(sl);
      }

      if (outDoc.getPageCount() === 0) return null;
      const pdfBytes = await outDoc.save();
      return new Blob([pdfBytes], { type: 'application/pdf' });
    } finally {
      this._isCapturingExportSnapshots = prevHybridLoopCapFlag;
      if (backupWorkspace && typeof this.deserializeFullSlideState === 'function') {
        try { this.deserializeFullSlideState(backupWorkspace); } catch (_) { }
        if (typeof this._applyReplayVisualThemeAndPaper === 'function' && (backupWorkspace.themeKey !== undefined || backupWorkspace.boardPaperType !== undefined || backupWorkspace.isMonochromeMode !== undefined)) {
          try { this._applyReplayVisualThemeAndPaper(backupWorkspace.themeKey, backupWorkspace.boardPaperType, backupWorkspace.isMonochromeMode); } catch (_) { }
        }
      }
      if (backupInkPrefs && typeof this._restoreInkColorPrefsBackup === 'function') {
        this._restoreInkColorPrefsBackup(backupInkPrefs);
      }
      if (backupSlideMeta) {
        this._loadedSlideRef = backupSlideMeta.loadedRef;
        this._loadedSlideFastSig = backupSlideMeta.fastSig;
        this._slideDirty = backupSlideMeta.dirty;
      }
    }
  }

  async downloadViewerSlidesAsSinglePdf(pkg = this._viewerPkg) {
    if (!pkg || !Array.isArray(pkg.playlistSlides) || pkg.playlistSlides.length === 0) return false;
    if (typeof this._restoreDeduplicatedSlideSnapshots === 'function') {
      this._restoreDeduplicatedSlideSnapshots(pkg);
    }
    const slides = pkg.playlistSlides;
    const activeViewerIdx = typeof this._viewerSlideIdx === 'number' ? this._viewerSlideIdx : 0;
    try {
      const hybridBlob = await this.buildHybridVectorPdfBlobFromSlides(slides, pkg.exportFilter || null);
      if (hybridBlob && hybridBlob.size > 64) {
        if (typeof this._syncSmartViewerThemeForSlide === 'function' && slides[activeViewerIdx]) {
          this._syncSmartViewerThemeForSlide(slides[activeViewerIdx]);
        }
        const pdfFileName = `Graphly_Note_${slides.length}p_${Date.now()}.pdf`;
        if (typeof this._deliverBlobDownloadSafe === 'function') {
          const dlRes = await this._deliverBlobDownloadSafe(hybridBlob, pdfFileName, 'application/pdf');
          if (dlRes && dlRes.ok) {
            this.showToast(`📄 전체 캔버스(${slides.length}장)가 선명한 벡터 통합 PDF 파일로 저장되었습니다!`);
            return true;
          }
          return false;
        }
        const url = URL.createObjectURL(hybridBlob);
        const link = document.createElement('a');
        link.download = pdfFileName;
        link.href = url;
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 2000);
        this.showToast(`📄 전체 캔버스(${slides.length}장)가 선명한 벡터 통합 PDF 파일로 저장되었습니다!`);
        return true;
      }
    } catch (vecErr) {
      console.warn('하이브리드 벡터 PDF 빌드 폴백:', vecErr);
    }
    const pageItems = [];
    let backupCurrent = null;
    let backupInkPrefs = null;
    try {
      for (let i = 0; i < slides.length; i++) {
        const sl = slides[i];
        let dataUrl = (sl && sl._viewerBlobUrl)
          ? sl._viewerBlobUrl
          : ((sl && sl.viewerSnapshotDataUrl === '__SAME_AS_PDF_BOARD__' && sl.pdfPageBoardData)
            ? sl.pdfPageBoardData.dataUrl
            : (sl ? sl.viewerSnapshotDataUrl : ''));
        let tempGeneratedForPdf = false;
        if (!dataUrl && sl) {
          if (typeof this._isPureUnannotatedPdfPageSlide === 'function' && this._isPureUnannotatedPdfPageSlide(sl, pkg.exportFilter || null) && sl.pdfPageBoardData && sl.pdfPageBoardData.dataUrl) {
            dataUrl = sl.pdfPageBoardData.dataUrl;
            sl.viewerSnapshotDataUrl = dataUrl;
          } else {
            if (!backupInkPrefs && typeof this._captureInkColorPrefsBackup === 'function') {
              backupInkPrefs = this._captureInkColorPrefsBackup();
            }
            if (!backupCurrent && typeof this.serializeFullSlideState === 'function') {
              backupCurrent = this.serializeFullSlideState('viewer_pdf_backup');
              if (typeof this._saveLiveUndoStackToSlide === 'function') {
                this._saveLiveUndoStackToSlide(backupCurrent);
              }
            }
            const prevViewerCapFlag = this._isCapturingExportSnapshots;
            this._isCapturingExportSnapshots = true;
            let snap;
            try {
              this.deserializeFullSlideState(sl);
              await this._waitForSlideImagesReady();
              let cleanupViewerPdfOv = null;
              if (typeof this._prepareViewerPdfCropVectorOverrides === 'function') {
                const effF = pkg.exportFilter || { includeProblem: true, includeGraph: true, includeInk: true };
                const sbPdf = this.getSmartExportBounds(effF);
                try {
                  cleanupViewerPdfOv = await this._prepareViewerPdfCropVectorOverrides({
                    activeFilter: effF,
                    cropX: sbPdf ? (sbPdf.x || 0) : 0,
                    cropY: sbPdf ? (sbPdf.y || 0) : 0,
                    vecScaleX: 3.0,
                    vecScaleY: 3.0
                  });
                } catch (_) {
                  cleanupViewerPdfOv = null;
                }
              }
              try {
                snap = this.captureCurrentSlideViewerSnapshot(pkg.exportFilter || null, false);
              } finally {
                if (typeof cleanupViewerPdfOv === 'function') {
                  try { cleanupViewerPdfOv(); } catch (_) { }
                }
              }
            } finally {
              this._isCapturingExportSnapshots = prevViewerCapFlag;
            }
            dataUrl = snap.dataUrl;
            if (Math.abs(i - activeViewerIdx) <= 6) {
              sl.viewerSnapshotDataUrl = dataUrl;
              sl.viewerSnapshotWidth = snap.width;
              sl.viewerSnapshotHeight = snap.height;
              sl._viewerDynamicSnapGenerated = true;
            } else {
              tempGeneratedForPdf = true;
            }
            if (snap && snap.canvas) {
              try { snap.canvas.width = 1; snap.canvas.height = 1; } catch (e) { }
            }
          }
        }
        const slTheme = (sl && !sl.isMonochromeMode && sl.themeKey && this.canvasThemes && this.canvasThemes[sl.themeKey])
          ? this.canvasThemes[sl.themeKey]
          : null;
        const slideBgColor = (slTheme && slTheme.bg) ? slTheme.bg : '#ffffff';
        if (dataUrl) {
          const c = await new Promise((resolve) => {
            const im = new Image();
            im.onload = () => {
              const off = document.createElement('canvas');
              off.width = Math.max(1, im.naturalWidth || 1200);
              off.height = Math.max(1, im.naturalHeight || 800);
              off.getContext('2d').drawImage(im, 0, 0);
              resolve(off);
            };
            im.onerror = () => resolve(null);
            im.src = dataUrl;
          });
          if (c) {
            try {
              const pageObj = this._extractPdfJpegPageFromCanvas(c, slideBgColor);
              if (pageObj) pageItems.push(pageObj);
            } finally {
              try { c.width = 1; c.height = 1; } catch (e) { }
            }
          }
          if (tempGeneratedForPdf) {
            dataUrl = '';
          }
        }
      }
      if (pageItems.length === 0) return false;
      const pdfBlob = this.buildMultiPagePdfBlobFromCanvases(pageItems);
      if (!pdfBlob) return false;
      const pdfFileName = `Graphly_Note_${pageItems.length}p_${Date.now()}.pdf`;
      if (typeof this._deliverBlobDownloadSafe === 'function') {
        const dlRes = await this._deliverBlobDownloadSafe(pdfBlob, pdfFileName, 'application/pdf');
        if (dlRes && dlRes.ok) {
          this.showToast(`📄 전체 캔버스(${pageItems.length}장)가 단 하나의 통합 PDF 파일로 저장되었습니다!`);
          return true;
        }
        return false;
      }
      const url = URL.createObjectURL(pdfBlob);
      const link = document.createElement('a');
      link.download = pdfFileName;
      link.href = url;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
      this.showToast(`📄 전체 캔버스(${pageItems.length}장)가 단 하나의 통합 PDF 파일로 저장되었습니다!`);
      return true;
    } finally {
      if (backupCurrent && typeof this.deserializeFullSlideState === 'function') {
        try { this.deserializeFullSlideState(backupCurrent); } catch (e) { }
      }
      if (backupInkPrefs && typeof this._restoreInkColorPrefsBackup === 'function') {
        this._restoreInkColorPrefsBackup(backupInkPrefs);
      }
      if (typeof this._syncSmartViewerThemeForSlide === 'function' && slides[activeViewerIdx]) {
        this._syncSmartViewerThemeForSlide(slides[activeViewerIdx]);
      }
    }
  }

  async downloadExportImages(scope = 'current', filterOpts = null) {
    if (typeof this._commitActiveGraphInlineEditors === 'function') {
      this._commitActiveGraphInlineEditors();
    }
    if ((this.isAudioRecording || this._stoppingAudioRecordingPromise) && typeof this.stopAudioRecording === 'function') {
      await (this._stoppingAudioRecordingPromise || this.stopAudioRecording({ silentToast: true })).catch(() => { });
    }
    if (Array.isArray(this._pendingSlideAudioFinalizers) && this._pendingSlideAudioFinalizers.length > 0) {
      await Promise.all([...this._pendingSlideAudioFinalizers]).catch(() => { });
    }
    const effScope = scope || this.exportScope || 'current';
    const effFilter = filterOpts || this.exportFilter || { includeProblem: true, includeGraph: true, includeInk: true };
    const targetSlides = this._getFilteredSlidesForExport('수업 노트', effScope, effFilter);
    const scopeLabel = (effScope === 'range')
      ? '선택 캔버스'
      : (effScope === 'all' && targetSlides.length > 1 ? '전체 캔버스' : '현재 캔버스');

    if (targetSlides.length >= 1) {
      try {
        const hybridBlob = await this.buildHybridVectorPdfBlobFromSlides(targetSlides, effFilter);
        if (hybridBlob && hybridBlob.size > 64) {
          const pdfFileName = `Graphly_Note_${targetSlides.length}p_${Date.now()}.pdf`;
          if (typeof this._deliverBlobDownloadSafe === 'function') {
            const dlRes = await this._deliverBlobDownloadSafe(hybridBlob, pdfFileName, 'application/pdf');
            if (dlRes && dlRes.ok) {
              this.showToast(`📄 ${scopeLabel}(${targetSlides.length}장)가 선명한 벡터 통합 PDF 파일로 저장되었습니다!`);
              return hybridBlob;
            }
            return null;
          }
          const url = URL.createObjectURL(hybridBlob);
          const link = document.createElement('a');
          link.download = pdfFileName;
          link.href = url;
          link.click();
          setTimeout(() => URL.revokeObjectURL(url), 2000);
          this.showToast(`📄 ${scopeLabel}(${targetSlides.length}장)가 선명한 벡터 통합 PDF 파일로 저장되었습니다!`);
          return hybridBlob;
        }
      } catch (vecErr) {
        console.warn('편집기 하이브리드 벡터 PDF 빌드 폴백:', vecErr);
      }
      const backupInkPrefs = typeof this._captureInkColorPrefsBackup === 'function'
        ? this._captureInkColorPrefsBackup()
        : null;
      const backupSlideMeta = { loadedRef: this._loadedSlideRef, fastSig: this._loadedSlideFastSig, dirty: this._slideDirty };
      const backupCurrent = this.serializeFullSlideState('backup');
      if (typeof this._saveLiveUndoStackToSlide === 'function') {
        this._saveLiveUndoStackToSlide(backupCurrent);
      }
      const pageItems = [];
      try {
        const prevExportLoopFlag = this._isCapturingExportSnapshots;
        this._isCapturingExportSnapshots = true;
        try {
          for (let i = 0; i < targetSlides.length; i++) {
            this.deserializeFullSlideState(targetSlides[i]);
            await this._waitForSlideImagesReady();
            const exp = await this._getExportCanvasWithVectorCrops(effFilter);
            const curTheme = this.canvasThemes[this.currentThemeKey] || this.canvasThemes.white_paper;
            const bgColor = (!this.isMonochromeMode && curTheme && curTheme.bg) ? curTheme.bg : '#ffffff';
            try {
              const pageObj = this._extractPdfJpegPageFromCanvas(exp.canvas, bgColor);
              if (pageObj) pageItems.push(pageObj);
            } finally {
              if (exp && exp.canvas) {
                try { exp.canvas.width = 1; exp.canvas.height = 1; } catch (e) { }
              }
            }
          }
        } finally {
          this._isCapturingExportSnapshots = prevExportLoopFlag;
        }
        const pdfBlob = this.buildMultiPagePdfBlobFromCanvases(pageItems);
        if (pdfBlob) {
          const pdfFileName = `Graphly_Note_${targetSlides.length}p_${Date.now()}.pdf`;
          if (typeof this._deliverBlobDownloadSafe === 'function') {
            const dlRes = await this._deliverBlobDownloadSafe(pdfBlob, pdfFileName, 'application/pdf');
            if (dlRes && dlRes.ok) {
              this.showToast(`📄 ${scopeLabel}(${targetSlides.length}장)가 단 하나의 통합 PDF 파일로 저장되었습니다!`);
              return pdfBlob;
            }
            return null;
          }
          const url = URL.createObjectURL(pdfBlob);
          const link = document.createElement('a');
          link.download = pdfFileName;
          link.href = url;
          link.click();
          setTimeout(() => URL.revokeObjectURL(url), 2000);
          this.showToast(`📄 ${scopeLabel}(${targetSlides.length}장)가 단 하나의 통합 PDF 파일로 저장되었습니다!`);
          return pdfBlob;
        }
      } finally {
        try { this.deserializeFullSlideState(backupCurrent); } catch (e) { }
        if (typeof this._applyReplayVisualThemeAndPaper === 'function' && backupCurrent && (backupCurrent.themeKey !== undefined || backupCurrent.boardPaperType !== undefined || backupCurrent.isMonochromeMode !== undefined)) {
          try { this._applyReplayVisualThemeAndPaper(backupCurrent.themeKey, backupCurrent.boardPaperType, backupCurrent.isMonochromeMode); } catch (e) { }
        }
        if (backupInkPrefs && typeof this._restoreInkColorPrefsBackup === 'function') {
          this._restoreInkColorPrefsBackup(backupInkPrefs);
        }
        this._loadedSlideRef = backupSlideMeta.loadedRef;
        this._loadedSlideFastSig = backupSlideMeta.fastSig;
        this._slideDirty = backupSlideMeta.dirty;
      }
    }
    await this._waitForSlideImagesReady();
    await this.downloadPNG(effFilter);
    return null;
  }
  }.prototype);
  delete _desc.constructor;
  Object.defineProperties(GraphApp.prototype, _desc);
}
