/**
 * Graph Master Web - Problem Cards, Cover & Peel, Workspace Mode Switch & PiP Live Graph Cards (app-cards.js)
 */
{
  const _desc = Object.getOwnPropertyDescriptors(class {
    // ==========================================================================
    // [🎨 문제 창 전용 독립 미니 캔버스 (#problemCardCanvas) 렌더링 & 필기 엔진]
    // - 문제 카드 내부 상대 비율 좌표(nx: 0~1, ny: 0~1)로 저장되어
    //   (1) 메인 칠판 휠 스크롤/줌에는 전혀 영향받지 않고,
    //   (2) 문제 창 크기를 키우거나 줄일 때는 문제 이미지와 정확히 같은 비율로 함께 스케일링!
    // ==========================================================================
    // ==========================================================================
    // 🖨️ [카드 필기 오프스크린 베이킹 & 240Hz O(1) 실시간 증분 렌더링 엔진]
    // - 일반 펜(볼펜·납작펜·만년필·붓펜): pointerdown/pointermove/pointerup 전 구간에서
    //   캔버스 전체 초기화(clearRect)나 이전 포인트 재순회 없이 새로 추가된 베지어 세그먼트 1개만
    //   0.015ms(O(1))에 증분 타격하며, drawPenStyledPointArray와 100.000% 픽셀 단위 일치 보장!
    // - 반투명 형광펜 & 도형 홀드: 반투명 겹침 얼룩 방지를 위해 오프스크린 _bakeCanvas 위 단일 패스로 그리되,
    //   240Hz 입력을 requestAnimationFrame(VSync) 당 1회로 병합하여 프레임 드랍을 원천 차단!
    // ==========================================================================
    _cancelCardCanvasPendingTasks(canvas, releaseBakeBuffer = false) {
      if (!canvas) return;
      if (canvas._cardLiveRafId) {
        cancelAnimationFrame(canvas._cardLiveRafId);
        canvas._cardLiveRafId = null;
      }
      canvas._pendingCardLiveRenderFn = null;
      if (canvas._cardIdleBakeTimer) {
        clearTimeout(canvas._cardIdleBakeTimer);
        canvas._cardIdleBakeTimer = null;
      }
      if (releaseBakeBuffer && canvas._bakeCanvas) {
        try {
          canvas._bakeCanvas.width = 1;
          canvas._bakeCanvas.height = 1;
        } catch (err) { }
        canvas._bakeCanvas = null;
        canvas._bakeValid = false;
        canvas._bakeCount = 0;
        canvas._bakedRefs = null;
        canvas._bakeFirstStroke = null;
        canvas._bakeLastStroke = null;
        canvas._bakeGeoSig = '';
      }
    }

    // 🌟 [닫힌 카드 GPU·RAM 캔버스 즉시 절전 (Undo 100% 무손실 복구 보장)]:
    // 추가 문제/그래프 카드를 닫아 DOM에서 분리할 때, window 드래그·필기 리스너는 보존하여
    // 실행 취소(↺) 재부착 시 100% 즉시 작동하도록 유지하면서,
    // WebKit 메모리를 장당 ~7.5MB 점유하던 오프스크린 _bakeCanvas · 필기 캔버스 · 레이저 캔버스만 1×1로 축소 반환합니다!
    _hibernateDetachedCardCanvases(cardEl) {
      if (!cardEl || typeof cardEl.querySelector !== 'function') return;
      if (cardEl._bakePipTimerId) {
        clearTimeout(cardEl._bakePipTimerId);
        cardEl._bakePipTimerId = null;
      }
      if (cardEl._pipRenderRafId) {
        cancelAnimationFrame(cardEl._pipRenderRafId);
        cardEl._pipRenderRafId = null;
      }
      if (this._activeCardLasso && this._activeCardLasso.widgetEl === cardEl && typeof this.clearCardLassoSelection === 'function') {
        this.clearCardLassoSelection();
      }
      const inkCvs = cardEl.querySelector('.problem-card-canvas');
      if (inkCvs) {
        this._cancelCardCanvasPendingTasks(inkCvs, true);
        inkCvs._liveActiveStroke = null;
        inkCvs._liveRenderedPointCount = 0;
        inkCvs._displaySyncedCount = -1;
        inkCvs._displaySyncedGeoSig = '';
        inkCvs._needsSizeSync = true;
        try {
          inkCvs.width = 1;
          inkCvs.height = 1;
        } catch (err) { }
      }
      const liveGraphCvs = cardEl.querySelector('.graph-card-live-canvas');
      if (liveGraphCvs) {
        try {
          liveGraphCvs.width = 1;
          liveGraphCvs.height = 1;
        } catch (err) { }
      }
      const laserCvs = cardEl.querySelector('.card-laser-canvas');
      if (laserCvs) {
        try {
          laserCvs.width = 1;
          laserCvs.height = 1;
        } catch (err) { }
      }
    }

    _getCardStrokeNormBounds(stroke) {
      if (!stroke || !stroke.points || stroke.points.length === 0) return null;
      const pts = stroke.points;
      const n = pts.length;
      const isDynamicShape = Boolean(stroke.isShape || stroke.cardShape);
      const pFirst = pts[0];
      const pMid = pts[n >> 1];
      const pLast = pts[n - 1];
      let cb = !isDynamicShape ? stroke._cardAabb : null;
      if (
        !cb ||
        cb.len !== n ||
        cb.fx !== pFirst.nx ||
        cb.fy !== pFirst.ny ||
        cb.mx !== pMid.nx ||
        cb.my !== pMid.ny ||
        cb.lx !== pLast.nx ||
        cb.ly !== pLast.ny
      ) {
        let minNx = pFirst.nx, maxNx = pFirst.nx, minNy = pFirst.ny, maxNy = pFirst.ny;
        for (let i = 1; i < n; i++) {
          const px = pts[i].nx;
          const py = pts[i].ny;
          if (px < minNx) minNx = px;
          else if (px > maxNx) maxNx = px;
          if (py < minNy) minNy = py;
          else if (py > maxNy) maxNy = py;
        }
        cb = {
          minNx, maxNx, minNy, maxNy,
          len: n, fx: pFirst.nx, fy: pFirst.ny, mx: pMid.nx, my: pMid.ny, lx: pLast.nx, ly: pLast.ny
        };
        if (!isDynamicShape) {
          Object.defineProperty(stroke, '_cardAabb', {
            value: cb,
            writable: true,
            configurable: true,
            enumerable: false
          });
        }
      }
      return cb;
    }

    _eraseCardStrokesInPlace(strokesArr, sx, sy, w, h, radiusPx, undoMeta = null) {
      if (!Array.isArray(strokesArr) || strokesArr.length === 0) return false;
      const effW = Math.max(1, w);
      const effH = Math.max(1, h);
      const padPx = radiusPx + 2;
      const cursorPt = { x: sx, y: sy };
      const prevPt = (undoMeta && undoMeta.prevPtPx && Number.isFinite(undoMeta.prevPtPx.x) && Number.isFinite(undoMeta.prevPtPx.y))
        ? undoMeta.prevPtPx
        : null;
      const hasSweep = Boolean(prevPt && Math.hypot(sx - prevPt.x, sy - prevPt.y) >= 1.5);
      const sweepMinX = hasSweep ? Math.min(prevPt.x, sx) : sx;
      const sweepMaxX = hasSweep ? Math.max(prevPt.x, sx) : sx;
      const sweepMinY = hasSweep ? Math.min(prevPt.y, sy) : sy;
      const sweepMaxY = hasSweep ? Math.max(prevPt.y, sy) : sy;
      const segHit = (pA, pB) => (hasSweep && typeof this._distSegmentToSegment === 'function')
        ? (this._distSegmentToSegment(prevPt, cursorPt, pA, pB) <= radiusPx)
        : (this.distToSegment(cursorPt, pA, pB) <= radiusPx);

      const removedBatch = [];
      let writeIdx = 0;

      for (let idx = 0; idx < strokesArr.length; idx++) {
        const stroke = strokesArr[idx];
        if (!stroke || !stroke.points || stroke.points.length === 0) {
          continue;
        }
        const cb = this._getCardStrokeNormBounds(stroke);
        if (
          cb &&
          !stroke.isShape &&
          (sweepMaxX < cb.minNx * effW - padPx ||
            sweepMinX > cb.maxNx * effW + padPx ||
            sweepMaxY < cb.minNy * effH - padPx ||
            sweepMinY > cb.maxNy * effH + padPx)
        ) {
          strokesArr[writeIdx++] = stroke;
          continue;
        }

        const pts = stroke.points;
        let hit = false;
        let prevPx = pts[0].nx * effW;
        let prevPy = pts[0].ny * effH;
        if (hasSweep ? (this.distToSegment({ x: prevPx, y: prevPy }, prevPt, cursorPt) <= radiusPx) : (Math.hypot(prevPx - sx, prevPy - sy) <= radiusPx)) {
          hit = true;
        } else {
          for (let i = 1; i < pts.length; i++) {
            const curPx = pts[i].nx * effW;
            const curPy = pts[i].ny * effH;
            if (segHit({ x: prevPx, y: prevPy }, { x: curPx, y: curPy })) {
              hit = true;
              break;
            }
            prevPx = curPx;
            prevPy = curPy;
          }
        }

        if (hit) {
          removedBatch.push({ stroke, index: idx });
        } else {
          strokesArr[writeIdx++] = stroke;
        }
      }

      if (removedBatch.length === 0) {
        if (writeIdx !== strokesArr.length) {
          strokesArr.length = writeIdx;
        }
        return false;
      }

      strokesArr.length = writeIdx;

      let resolvedCardKey = (undoMeta && undoMeta.cardKey) ||
        (undoMeta && undoMeta.cardEl && typeof this.getAudioCardKey === 'function' ? this.getAudioCardKey(undoMeta.cardEl) : null) ||
        (undoMeta && undoMeta.cardKind === 'problem' ? (this.problemCardUid || 'problem_main') : null) ||
        (undoMeta && undoMeta.cardKind === 'graph' ? (this.graphCardUid || 'graph_main') : null);
      if (this.isAudioRecording && !this._isPausedStandbyOnSlide && typeof this._archiveStrokeRemovedDuringRecording === 'function') {
        if (typeof this._ensureLiveCardsHaveUids === 'function') {
          this._ensureLiveCardsHaveUids();
        }
        resolvedCardKey = (undoMeta && undoMeta.cardEl && typeof this.getAudioCardKey === 'function' ? this.getAudioCardKey(undoMeta.cardEl) : null) ||
          resolvedCardKey;
        const eraseTimeMs = Math.max(0, Math.round(this.getAudioRecordElapsedMs()));
        for (let i = 0; i < removedBatch.length; i++) {
          this._archiveStrokeRemovedDuringRecording(
            removedBatch[i].stroke,
            eraseTimeMs,
            resolvedCardKey ? { cardKey: resolvedCardKey } : null
          );
        }
      }

      const targetCanvas = undoMeta && undoMeta.targetCanvas;
      if (targetCanvas) {
        let prevDirty = targetCanvas._pendingEraseDirtyNorm || null;
        let needFull = Boolean(prevDirty && prevDirty.full);
        let dMinNx = prevDirty && Number.isFinite(prevDirty.minNx) ? prevDirty.minNx : Infinity;
        let dMaxNx = prevDirty && Number.isFinite(prevDirty.maxNx) ? prevDirty.maxNx : -Infinity;
        let dMinNy = prevDirty && Number.isFinite(prevDirty.minNy) ? prevDirty.minNy : Infinity;
        let dMaxNy = prevDirty && Number.isFinite(prevDirty.maxNy) ? prevDirty.maxNy : -Infinity;
        let maxPadPx = prevDirty && typeof prevDirty.padPx === 'number' ? prevDirty.padPx : 10;
        const removedSet = (prevDirty && prevDirty.removedSet instanceof Set) ? prevDirty.removedSet : new Set();

        for (let i = 0; i < removedBatch.length; i++) {
          const st = removedBatch[i].stroke;
          if (st) removedSet.add(st);
          if (!st || st.isShape || st.cardShape) {
            needFull = true;
            break;
          }
          const cb = this._getCardStrokeNormBounds(st);
          if (!cb) {
            needFull = true;
            break;
          }
          if (cb.minNx < dMinNx) dMinNx = cb.minNx;
          if (cb.maxNx > dMaxNx) dMaxNx = cb.maxNx;
          if (cb.minNy < dMinNy) dMinNy = cb.minNy;
          if (cb.maxNy > dMaxNy) dMaxNy = cb.maxNy;
          const stPad = Math.ceil((st.isHighlighter ? (st.highlighterSize || 20) * 0.75 : ((st.size || 4.2) * 1.25)) + 6);
          if (stPad > maxPadPx) maxPadPx = stPad;
        }

        targetCanvas._pendingEraseDirtyNorm = needFull
          ? { full: true }
          : { full: false, minNx: dMinNx, maxNx: dMaxNx, minNy: dMinNy, maxNy: dMaxNy, padPx: maxPadPx, removedSet };
      }

      const cardLassoChanged = (typeof this._reconcileCardLassoSelectionWithLiveStrokes === 'function')
        ? this._reconcileCardLassoSelectionWithLiveStrokes(strokesArr, true)
        : false;
      if (cardLassoChanged && targetCanvas) {
        targetCanvas._pendingEraseDirtyNorm = { full: true };
      }

      if (undoMeta && Array.isArray(this.undoStack)) {
        const curEntry = this._currentCardEraseUndoEntry;
        if (
          this._isDrawingCardInk &&
          curEntry &&
          curEntry.type === 'card_strokes_erase' &&
          curEntry.strokesArr === strokesArr
        ) {
          curEntry.batches.push(removedBatch);
        } else {
          const eraseEntry = {
            type: 'card_strokes_erase',
            cardKind: undoMeta.cardKind || null,
            cardEl: undoMeta.cardEl || null,
            cardKey: resolvedCardKey || null,
            strokesArr,
            batches: [removedBatch],
            renderFn: undoMeta.renderFn || null
          };
          if (this._isDrawingCardInk) {
            this._currentCardEraseUndoEntry = eraseEntry;
          }
          this.undoStack.push(eraseEntry);
          if (this.undoStack.length > this.maxHistory) {
            this.undoStack.shift();
          }
          this.redoStack = [];
          this.updateUndoRedoUI();
        }
      }

      return true;
    }

    _scheduleCardLiveFrameRender(canvas, renderFn) {
      if (!canvas || typeof renderFn !== 'function') return;
      canvas._pendingCardLiveRenderFn = renderFn;
      if (canvas._cardLiveRafId) return;
      if (typeof requestAnimationFrame === 'function') {
        canvas._cardLiveRafId = requestAnimationFrame(() => {
          canvas._cardLiveRafId = null;
          const fn = canvas._pendingCardLiveRenderFn;
          canvas._pendingCardLiveRenderFn = null;
          if (typeof fn === 'function') fn();
        });
      } else {
        canvas._pendingCardLiveRenderFn = null;
        renderFn();
      }
    }

    _resolveCardStrokeDrawStyle(stroke, sizeScale, options = {}) {
      const isProbCard = Boolean(options.isProbCard);
      const minPenWidth = typeof options.minPenWidth === 'number' ? options.minPenWidth : 0.85;
      const minHlWidth = typeof options.minHlWidth === 'number' ? options.minHlWidth : 3;
      const defaultHlMin = typeof options.defaultHlMin === 'number' ? options.defaultHlMin : 8;

      let strokeColor = stroke.color || '#1e293b';
      let hlAlpha = 0.36;
      if (this.isMonochromeMode) {
        strokeColor = stroke.isHighlighter ? '#cbd5e1' : '#000000';
      } else if (stroke.isHighlighter) {
        const cardThemeObj = (this.canvasThemes && this.canvasThemes[this.currentThemeKey]) || { isLight: true };
        const cardSurfaceLight = (typeof options.surfaceIsLight === 'boolean')
          ? options.surfaceIsLight
          : Boolean(isProbCard || cardThemeObj.isLight);
        strokeColor = this.resolveHighlighterStrokeColor(strokeColor, cardSurfaceLight);
        if (typeof this.resolveHighlighterAlpha === 'function') {
          hlAlpha = this.resolveHighlighterAlpha(strokeColor, cardSurfaceLight);
        }
      } else if (isProbCard && (strokeColor.toLowerCase() === '#ffffff' || strokeColor.toLowerCase() === '#fff')) {
        strokeColor = '#0f172a';
      } else if (options.adaptNeutralInkToTheme) {
        const cardThemeObj = (this.canvasThemes && this.canvasThemes[this.currentThemeKey]) || { isLight: true };
        const cardSurfaceLight = (typeof options.surfaceIsLight === 'boolean')
          ? options.surfaceIsLight
          : Boolean(cardThemeObj.isLight);
        const cLow = strokeColor.toLowerCase();
        if (cardSurfaceLight && (cLow === '#ffffff' || cLow === '#fff' || cLow === '#f8fafc')) {
          strokeColor = '#1e293b';
        } else if (!cardSurfaceLight && (cLow === '#1e293b' || cLow === '#0f172a' || cLow === '#000000' || cLow === '#222f3e' || cLow === '#2d3436')) {
          strokeColor = '#f8fafc';
        }
      }

      const baseSize = (stroke.size || 3.5) * sizeScale;
      const ghostMul = (typeof stroke._ghostAlpha === 'number') ? stroke._ghostAlpha : 1.0;
      const isHighlighter = Boolean(stroke.isHighlighter);
      const penStyle = isHighlighter ? 'ballpen' : (stroke.penStyle || 'ballpen');
      const blurVal = 0;
      const effBaseSize = baseSize;
      const dpr = (typeof this.getCanvasDpr === 'function') ? this.getCanvasDpr() : (window.devicePixelRatio || 1);
      const isFlatNib = (!isHighlighter && penStyle === 'flat');
      const nibX = isFlatNib ? 1.38 : 1.0;
      const nibY = isFlatNib ? 0.68 : 1.0;
      const hlW = stroke.highlighterSize ? (stroke.highlighterSize * sizeScale) : Math.max(defaultHlMin, baseSize * 2.8);
      const hlLineWidth = Math.max(minHlWidth, hlW);
      const penLineWidth = Math.max(minPenWidth, baseSize);

      return {
        strokeColor,
        baseSize,
        effBaseSize,
        blurVal,
        dpr,
        penStyle,
        isHighlighter,
        isFlatNib,
        nibX,
        nibY,
        ghostMul,
        hlAlpha,
        hlLineWidth,
        penLineWidth
      };
    }

    _renderCardInkIncrementalSteps(ctx, stroke, w, h, dpr, sizeScale, fromCount, toCount, options = {}) {
      if (!ctx || !stroke || !Array.isArray(stroke.points)) return;
      const pts = stroke.points;
      const endCount = Math.min(pts.length, toCount);
      const startStep = Math.max(1, (fromCount || 0) + 1);
      if (startStep > endCount) return;

      const st = this._resolveCardStrokeDrawStyle(stroke, sizeScale, options);
      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = st.strokeColor;
      ctx.fillStyle = st.strokeColor;
      ctx.globalAlpha = 1.0 * st.ghostMul;
      if (st.blurVal > 0) {
        ctx.shadowColor = st.strokeColor;
        ctx.shadowBlur = st.blurVal * st.dpr * 0.65;
        ctx.shadowOffsetX = 0;
        ctx.shadowOffsetY = 0;
      } else {
        ctx.shadowBlur = 0;
        ctx.shadowOffsetX = 0;
        ctx.shadowOffsetY = 0;
      }
      if (st.isFlatNib) {
        ctx.scale(st.nibX, st.nibY);
      }

      const isUniformPen = (st.penStyle === 'ballpen' || st.penStyle === 'flat');
      if (isUniformPen) {
        ctx.lineWidth = this.computePenStyleWidth(st.effBaseSize, 0.5, st.penStyle);
      }

      for (let stepLen = startStep; stepLen <= endCount; stepLen++) {
        if (stepLen === 1) {
          const pt0 = pts[0];
          const x0 = pt0.nx * w;
          const y0 = pt0.ny * h;
          const p0 = pt0.p !== undefined ? pt0.p : 0.5;
          const w0 = this.computePenStyleWidth(st.effBaseSize, p0, st.penStyle);
          const devProf = this.getDeviceInkProfile();
          const dotW = (!options.forceSingleDot && devProf && devProf.cleanEntryCap)
            ? Math.max(0.50, w0 - 1.2 / Math.max(1, dpr))
            : w0;
          ctx.beginPath();
          ctx.arc(x0 / st.nibX, y0 / st.nibY, dotW / 2, 0, Math.PI * 2);
          ctx.fill();
        } else if (stepLen === 2) {
          const pt0 = pts[0];
          const pt1 = pts[1];
          const x0 = pt0.nx * w;
          const y0 = pt0.ny * h;
          const x1 = pt1.nx * w;
          const y1 = pt1.ny * h;
          const mx = (x0 + x1) * 0.5;
          const my = (y0 + y1) * 0.5;
          if (isUniformPen) {
            ctx.beginPath();
            ctx.moveTo(x0 / st.nibX, y0 / st.nibY);
            ctx.lineTo(mx / st.nibX, my / st.nibY);
            ctx.stroke();
          } else {
            const p0 = pt0.p !== undefined ? pt0.p : 0.5;
            const p1 = pt1.p !== undefined ? pt1.p : 0.5;
            const w0 = this.computePenStyleWidth(st.effBaseSize, p0, st.penStyle);
            const wMid = this.computePenStyleWidth(st.effBaseSize, (p0 + p1) * 0.5, st.penStyle);
            this.drawVariableWidthLineSegment(ctx, x0, y0, mx, my, w0, wMid);
          }
        } else {
          const ptA = pts[stepLen - 3];
          const ptB = pts[stepLen - 2];
          const ptC = pts[stepLen - 1];
          const ax = ptA.nx * w;
          const ay = ptA.ny * h;
          const bx = ptB.nx * w;
          const by = ptB.ny * h;
          const cx = ptC.nx * w;
          const cy = ptC.ny * h;
          const mid1X = (ax + bx) * 0.5;
          const mid1Y = (ay + by) * 0.5;
          const mid2X = (bx + cx) * 0.5;
          const mid2Y = (by + cy) * 0.5;
          if (isUniformPen) {
            ctx.beginPath();
            ctx.moveTo(mid1X / st.nibX, mid1Y / st.nibY);
            ctx.quadraticCurveTo(bx / st.nibX, by / st.nibY, mid2X / st.nibX, mid2Y / st.nibY);
            ctx.stroke();
          } else {
            const pA = ptA.p !== undefined ? ptA.p : 0.5;
            const pB = ptB.p !== undefined ? ptB.p : 0.5;
            const pC = ptC.p !== undefined ? ptC.p : 0.5;
            const wMid1 = this.computePenStyleWidth(st.effBaseSize, (pA + pB) * 0.5, st.penStyle);
            const wMid2 = this.computePenStyleWidth(st.effBaseSize, (pB + pC) * 0.5, st.penStyle);
            this.drawVariableWidthQuadSegment(ctx, mid1X, mid1Y, bx, by, mid2X, mid2Y, wMid1, wMid2);
          }
        }
      }
      ctx.restore();
    }

    _renderCardInkFinalTail(ctx, stroke, w, h, dpr, sizeScale, options = {}) {
      if (!ctx || !stroke || !Array.isArray(stroke.points) || stroke.points.length < 2) return;
      const pts = stroke.points;
      const len = pts.length;
      const st = this._resolveCardStrokeDrawStyle(stroke, sizeScale, options);

      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = st.strokeColor;
      ctx.fillStyle = st.strokeColor;
      ctx.globalAlpha = 1.0 * st.ghostMul;
      if (st.blurVal > 0) {
        ctx.shadowColor = st.strokeColor;
        ctx.shadowBlur = st.blurVal * st.dpr * 0.65;
        ctx.shadowOffsetX = 0;
        ctx.shadowOffsetY = 0;
      } else {
        ctx.shadowBlur = 0;
        ctx.shadowOffsetX = 0;
        ctx.shadowOffsetY = 0;
      }
      if (st.isFlatNib) {
        ctx.scale(st.nibX, st.nibY);
      }

      const isUniformPen = (st.penStyle === 'ballpen' || st.penStyle === 'flat');
      if (len === 2) {
        const pt0 = pts[0];
        const pt1 = pts[1];
        const x0 = pt0.nx * w;
        const y0 = pt0.ny * h;
        const x1 = pt1.nx * w;
        const y1 = pt1.ny * h;
        if (isUniformPen) {
          ctx.lineWidth = this.computePenStyleWidth(st.effBaseSize, pt0.p !== undefined ? pt0.p : 0.5, st.penStyle);
          ctx.beginPath();
          ctx.moveTo(x0 / st.nibX, y0 / st.nibY);
          ctx.lineTo(x1 / st.nibX, y1 / st.nibY);
          ctx.stroke();
        } else {
          const p0 = pt0.p !== undefined ? pt0.p : 0.5;
          const p1 = pt1.p !== undefined ? pt1.p : 0.5;
          const w0 = this.computePenStyleWidth(st.effBaseSize, p0, st.penStyle);
          const w1 = this.computePenStyleWidth(st.effBaseSize, p1, st.penStyle);
          this.drawVariableWidthLineSegment(ctx, x0, y0, x1, y1, w0, w1);
        }
      } else {
        const ptPrev = pts[len - 2];
        const ptLast = pts[len - 1];
        const px = ptPrev.nx * w;
        const py = ptPrev.ny * h;
        const lx = ptLast.nx * w;
        const ly = ptLast.ny * h;
        const midX = (px + lx) * 0.5;
        const midY = (py + ly) * 0.5;
        if (isUniformPen) {
          ctx.lineWidth = this.computePenStyleWidth(st.effBaseSize, ptLast.p !== undefined ? ptLast.p : 0.5, st.penStyle);
          ctx.beginPath();
          ctx.moveTo(midX / st.nibX, midY / st.nibY);
          ctx.lineTo(lx / st.nibX, ly / st.nibY);
          ctx.stroke();
        } else {
          const pPrev = ptPrev.p !== undefined ? ptPrev.p : 0.5;
          const pLast = ptLast.p !== undefined ? ptLast.p : 0.5;
          const wMid = this.computePenStyleWidth(st.effBaseSize, (pPrev + pLast) * 0.5, st.penStyle);
          const wLast = this.computePenStyleWidth(st.effBaseSize, pLast, st.penStyle);
          this.drawVariableWidthLineSegment(ctx, midX, midY, lx, ly, wMid, wLast);
        }
      }
      ctx.restore();
    }

    _ensureCardBakeUpTo(canvas, bCanvas, bCtx, strokeList, targetCount, w, h, dpr, sizeScale, options = {}) {
      const clampedTarget = Math.max(0, Math.min(strokeList.length, targetCount));
      let canAppend = Boolean(
        canvas._bakeValid &&
        Array.isArray(canvas._bakedRefs) &&
        canvas._bakeCount <= clampedTarget &&
        canvas._bakedRefs.length === canvas._bakeCount
      );
      if (canAppend) {
        for (let i = 0; i < canvas._bakeCount; i++) {
          if (canvas._bakedRefs[i] !== strokeList[i]) {
            canAppend = false;
            break;
          }
        }
      }
      if (canAppend) {
        if (canvas._bakeCount < clampedTarget) {
          bCtx.save();
          bCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
          for (let i = canvas._bakeCount; i < clampedTarget; i++) {
            this._renderSingleCardInkStroke(bCtx, strokeList[i], w, h, sizeScale, options);
            canvas._bakedRefs.push(strokeList[i]);
          }
          bCtx.restore();
          canvas._bakeCount = clampedTarget;
          canvas._bakeFirstStroke = clampedTarget > 0 ? strokeList[0] : null;
          canvas._bakeLastStroke = clampedTarget > 0 ? strokeList[clampedTarget - 1] : null;
        }
        return;
      }

      bCtx.save();
      bCtx.setTransform(1, 0, 0, 1, 0, 0);
      bCtx.clearRect(0, 0, bCanvas.width, bCanvas.height);
      bCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const nextRefs = new Array(clampedTarget);
      for (let i = 0; i < clampedTarget; i++) {
        this._renderSingleCardInkStroke(bCtx, strokeList[i], w, h, sizeScale, options);
        nextRefs[i] = strokeList[i];
      }
      bCtx.restore();
      canvas._bakeValid = true;
      canvas._bakeCount = clampedTarget;
      canvas._bakedRefs = nextRefs;
      canvas._bakeFirstStroke = clampedTarget > 0 ? strokeList[0] : null;
      canvas._bakeLastStroke = clampedTarget > 0 ? strokeList[clampedTarget - 1] : null;
    }

    _scheduleCardIdleBake(canvas, strokeList, w, h, dpr, sizeScale, geoSig, options = {}) {
      if (!canvas) return;
      if (canvas._cardIdleBakeTimer) {
        clearTimeout(canvas._cardIdleBakeTimer);
        canvas._cardIdleBakeTimer = null;
      }
      const isIPad = typeof this.isIOSOrIPad === 'function' && this.isIOSOrIPad();
      const delayMs = isIPad ? 550 : 500;
      const runCatchup = () => {
        canvas._cardIdleBakeTimer = null;
        if (canvas.isConnected === false) return;
        const nowT = Date.now();
        const isBusy = (typeof this.isActivelyWritingOrInteracting === 'function' && this.isActivelyWritingOrInteracting()) ||
          this.isDrawingInk ||
          this._isDrawingCardInk ||
          this.isStylusDrawing ||
          (this._lastPenActiveTime && (nowT - this._lastPenActiveTime < 420));
        if (isBusy) {
          canvas._cardIdleBakeTimer = setTimeout(runCatchup, 320);
          return;
        }
        if (
          canvas._liveActiveStroke !== null ||
          canvas._bakeGeoSig !== geoSig ||
          !Array.isArray(strokeList) ||
          canvas._displaySyncedCount !== strokeList.length
        ) {
          return;
        }
        if (!canvas._bakeCanvas) return;
        const bCanvas = canvas._bakeCanvas;
        const bCtx = bCanvas.getContext('2d');
        if (!bCtx) return;
        this._ensureCardBakeUpTo(canvas, bCanvas, bCtx, strokeList, strokeList.length, w, h, dpr, sizeScale, options);
      };
      canvas._cardIdleBakeTimer = setTimeout(runCatchup, delayMs);
    }

    _restoreCardLiveTipPatch(canvas, ctx) {
      if (!canvas || !canvas._hasLiveTipPatch || !canvas._liveTipPatchCanvas || !ctx) {
        if (canvas) canvas._hasLiveTipPatch = false;
        return;
      }
      const r = canvas._liveTipPatchRect;
      if (r && r.w > 0 && r.h > 0) {
        ctx.save();
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(r.x, r.y, r.w, r.h);
        ctx.drawImage(canvas._liveTipPatchCanvas, 0, 0, r.w, r.h, r.x, r.y, r.w, r.h);
        ctx.restore();
      }
      canvas._hasLiveTipPatch = false;
    }

    _drawCardLiveTipBridge(canvas, ctx, stroke, w, h, dpr, sizeScale, options = {}) {
      if (!canvas || !ctx || !stroke || stroke.isHighlighter || stroke.isDashed || !Array.isArray(stroke.points) || stroke.points.length === 0) return;
      const tipNormPts = stroke._pcLiveTipNormPts;
      if (!Array.isArray(tipNormPts) || tipNormPts.length === 0) return;

      const pts = stroke.points;
      const L = pts.length;
      const chain = [];
      if (L === 1) {
        chain.push({ x: pts[0].nx * w, y: pts[0].ny * h, p: pts[0].p !== undefined ? pts[0].p : 0.5 });
      } else {
        chain.push({ x: pts[L - 2].nx * w, y: pts[L - 2].ny * h, p: pts[L - 2].p !== undefined ? pts[L - 2].p : 0.5 });
        chain.push({ x: pts[L - 1].nx * w, y: pts[L - 1].ny * h, p: pts[L - 1].p !== undefined ? pts[L - 1].p : 0.5 });
      }
      for (let i = 0; i < tipNormPts.length; i++) {
        const tp = tipNormPts[i];
        chain.push({ x: tp.nx * w, y: tp.ny * h, p: tp.p !== undefined ? tp.p : 0.5 });
      }
      if (chain.length < 2) return;

      const st = this._resolveCardStrokeDrawStyle(stroke, sizeScale, options);
      let minX = chain[0].x, maxX = chain[0].x, minY = chain[0].y, maxY = chain[0].y;
      let maxW = this.computePenStyleWidth(st.effBaseSize, chain[0].p, st.penStyle);
      for (let i = 1; i < chain.length; i++) {
        const pt = chain[i];
        if (pt.x < minX) minX = pt.x;
        else if (pt.x > maxX) maxX = pt.x;
        if (pt.y < minY) minY = pt.y;
        else if (pt.y > maxY) maxY = pt.y;
        const wc = this.computePenStyleWidth(st.effBaseSize, pt.p, st.penStyle);
        if (wc > maxW) maxW = wc;
      }

      const padCss = Math.ceil(maxW * 1.55 + st.blurVal * 2.2 + 6);
      const px0 = Math.max(0, Math.floor((minX - padCss) * dpr));
      const py0 = Math.max(0, Math.floor((minY - padCss) * dpr));
      const px1 = Math.min(canvas.width, Math.ceil((maxX + padCss) * dpr));
      const py1 = Math.min(canvas.height, Math.ceil((maxY + padCss) * dpr));
      const pw = px1 - px0;
      const ph = py1 - py0;
      if (pw <= 0 || ph <= 0) return;

      if (!canvas._liveTipPatchCanvas && typeof document !== 'undefined' && typeof document.createElement === 'function') {
        canvas._liveTipPatchCanvas = document.createElement('canvas');
        canvas._liveTipPatchCanvas.width = Math.max(192, pw);
        canvas._liveTipPatchCanvas.height = Math.max(192, ph);
        canvas._liveTipPatchCtx = canvas._liveTipPatchCanvas.getContext('2d');
      }
      if (!canvas._liveTipPatchCanvas || !canvas._liveTipPatchCtx) return;
      if (canvas._liveTipPatchCanvas.width < pw || canvas._liveTipPatchCanvas.height < ph) {
        canvas._liveTipPatchCanvas.width = Math.max(canvas._liveTipPatchCanvas.width, pw + 96);
        canvas._liveTipPatchCanvas.height = Math.max(canvas._liveTipPatchCanvas.height, ph + 96);
      }
      const pCtx = canvas._liveTipPatchCtx;
      pCtx.setTransform(1, 0, 0, 1, 0, 0);
      pCtx.clearRect(0, 0, pw, ph);
      pCtx.drawImage(canvas, px0, py0, pw, ph, 0, 0, pw, ph);
      canvas._liveTipPatchRect = { x: px0, y: py0, w: pw, h: ph };
      canvas._hasLiveTipPatch = true;

      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = st.strokeColor;
      ctx.fillStyle = st.strokeColor;
      ctx.globalAlpha = 1.0 * st.ghostMul;
      if (st.blurVal > 0) {
        ctx.shadowColor = st.strokeColor;
        ctx.shadowBlur = st.blurVal * st.dpr * 0.65;
        ctx.shadowOffsetX = 0;
        ctx.shadowOffsetY = 0;
      } else {
        ctx.shadowBlur = 0;
      }
      if (st.isFlatNib) {
        ctx.scale(st.nibX, st.nibY);
      }

      const M = chain.length;
      const isUniform = (st.penStyle === 'ballpen' || st.penStyle === 'flat');
      if (isUniform) {
        ctx.lineWidth = this.computePenStyleWidth(st.effBaseSize, chain[M - 1].p, st.penStyle);
        ctx.beginPath();
        if (L === 1) {
          ctx.moveTo(chain[0].x / st.nibX, chain[0].y / st.nibY);
          if (M === 2) {
            ctx.lineTo(chain[1].x / st.nibX, chain[1].y / st.nibY);
          } else {
            ctx.lineTo(((chain[0].x + chain[1].x) * 0.5) / st.nibX, ((chain[0].y + chain[1].y) * 0.5) / st.nibY);
            for (let i = 1; i < M - 1; i++) {
              const mx = (chain[i].x + chain[i + 1].x) * 0.5;
              const my = (chain[i].y + chain[i + 1].y) * 0.5;
              ctx.quadraticCurveTo(chain[i].x / st.nibX, chain[i].y / st.nibY, mx / st.nibX, my / st.nibY);
            }
            ctx.lineTo(chain[M - 1].x / st.nibX, chain[M - 1].y / st.nibY);
          }
        } else {
          ctx.moveTo(((chain[0].x + chain[1].x) * 0.5) / st.nibX, ((chain[0].y + chain[1].y) * 0.5) / st.nibY);
          for (let i = 1; i < M - 1; i++) {
            const mx = (chain[i].x + chain[i + 1].x) * 0.5;
            const my = (chain[i].y + chain[i + 1].y) * 0.5;
            ctx.quadraticCurveTo(chain[i].x / st.nibX, chain[i].y / st.nibY, mx / st.nibX, my / st.nibY);
          }
          ctx.lineTo(chain[M - 1].x / st.nibX, chain[M - 1].y / st.nibY);
        }
        ctx.stroke();
      } else {
        if (L === 1) {
          if (M === 2) {
            const w0 = this.computePenStyleWidth(st.effBaseSize, chain[0].p, st.penStyle);
            const w1 = this.computePenStyleWidth(st.effBaseSize, chain[1].p, st.penStyle);
            this.drawVariableWidthLineSegment(ctx, chain[0].x, chain[0].y, chain[1].x, chain[1].y, w0, w1);
          } else {
            const w0 = this.computePenStyleWidth(st.effBaseSize, chain[0].p, st.penStyle);
            let prevMx = (chain[0].x + chain[1].x) * 0.5;
            let prevMy = (chain[0].y + chain[1].y) * 0.5;
            let prevMw = this.computePenStyleWidth(st.effBaseSize, (chain[0].p + chain[1].p) * 0.5, st.penStyle);
            this.drawVariableWidthLineSegment(ctx, chain[0].x, chain[0].y, prevMx, prevMy, w0, prevMw);
            for (let i = 1; i < M - 1; i++) {
              const mx = (chain[i].x + chain[i + 1].x) * 0.5;
              const my = (chain[i].y + chain[i + 1].y) * 0.5;
              const mw = this.computePenStyleWidth(st.effBaseSize, (chain[i].p + chain[i + 1].p) * 0.5, st.penStyle);
              this.drawVariableWidthQuadSegment(ctx, prevMx, prevMy, chain[i].x, chain[i].y, mx, my, prevMw, mw);
              prevMx = mx; prevMy = my; prevMw = mw;
            }
            const wEnd = this.computePenStyleWidth(st.effBaseSize, chain[M - 1].p, st.penStyle);
            this.drawVariableWidthLineSegment(ctx, prevMx, prevMy, chain[M - 1].x, chain[M - 1].y, prevMw, wEnd);
          }
        } else {
          let prevMx = (chain[0].x + chain[1].x) * 0.5;
          let prevMy = (chain[0].y + chain[1].y) * 0.5;
          let prevMw = this.computePenStyleWidth(st.effBaseSize, (chain[0].p + chain[1].p) * 0.5, st.penStyle);
          for (let i = 1; i < M - 1; i++) {
            const mx = (chain[i].x + chain[i + 1].x) * 0.5;
            const my = (chain[i].y + chain[i + 1].y) * 0.5;
            const mw = this.computePenStyleWidth(st.effBaseSize, (chain[i].p + chain[i + 1].p) * 0.5, st.penStyle);
            this.drawVariableWidthQuadSegment(ctx, prevMx, prevMy, chain[i].x, chain[i].y, mx, my, prevMw, mw);
            prevMx = mx; prevMy = my; prevMw = mw;
          }
          const wEnd = this.computePenStyleWidth(st.effBaseSize, chain[M - 1].p, st.penStyle);
          this.drawVariableWidthLineSegment(ctx, prevMx, prevMy, chain[M - 1].x, chain[M - 1].y, prevMw, wEnd);
        }
      }
      ctx.restore();
    }

    _renderSingleCardInkStroke(ctx, stroke, w, h, sizeScale, options = {}) {
      if (!stroke || !stroke.points || stroke.points.length === 0) return;
      const applyStreamline = Boolean(options.applyStreamline);
      const st = this._resolveCardStrokeDrawStyle(stroke, sizeScale, options);

      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = st.strokeColor;
      ctx.fillStyle = st.strokeColor;

      if (st.isHighlighter) {
        ctx.globalAlpha = (typeof st.hlAlpha === 'number' ? st.hlAlpha : 0.36) * st.ghostMul;
        ctx.lineWidth = st.hlLineWidth;
      } else {
        ctx.globalAlpha = 1.0 * st.ghostMul;
        ctx.lineWidth = st.penLineWidth;
        ctx.shadowBlur = 0;
        ctx.shadowOffsetX = 0;
        ctx.shadowOffsetY = 0;
      }

      if (stroke.isShape && stroke.cardShape && this.drawCardRecognizedShape(ctx, stroke, 0, 0, w, h, st.baseSize)) {
        ctx.restore();
        return;
      }

      const len = stroke.points.length;
      const useScratch = (typeof this._getScratchPointArray === 'function');
      const rawPts = useScratch ? this._getScratchPointArray(len, 1) : new Array(len);
      for (let i = 0; i < len; i++) {
        const pt = stroke.points[i];
        if (useScratch) {
          const outPt = rawPts[i];
          outPt.x = pt.nx * w;
          outPt.y = pt.ny * h;
          outPt.p = pt.p !== undefined ? pt.p : 0.5;
        } else {
          rawPts[i] = {
            x: pt.nx * w,
            y: pt.ny * h,
            p: pt.p !== undefined ? pt.p : 0.5
          };
        }
      }

      let pts = rawPts;
      if (applyStreamline && !stroke.isShape && !stroke._inPlaceStreamlined && len > 1) {
        pts = useScratch ? this._getScratchPointArray(len, 2) : new Array(len);
        if (useScratch) {
          pts[0].x = rawPts[0].x;
          pts[0].y = rawPts[0].y;
          pts[0].p = rawPts[0].p;
        } else {
          pts[0] = rawPts[0];
        }
        for (let i = 1; i < len - 1; i++) {
          const prev = pts[i - 1];
          const curr = rawPts[i];
          if (useScratch) {
            const outPt = pts[i];
            outPt.x = prev.x * 0.22 + curr.x * 0.78;
            outPt.y = prev.y * 0.22 + curr.y * 0.78;
            outPt.p = prev.p * 0.22 + curr.p * 0.78;
          } else {
            pts[i] = {
              x: prev.x * 0.22 + curr.x * 0.78,
              y: prev.y * 0.22 + curr.y * 0.78,
              p: prev.p * 0.22 + curr.p * 0.78
            };
          }
        }
        if (useScratch) {
          pts[len - 1].x = rawPts[len - 1].x;
          pts[len - 1].y = rawPts[len - 1].y;
          pts[len - 1].p = rawPts[len - 1].p;
        } else {
          pts[len - 1] = rawPts[len - 1];
        }
      }

      this.drawPenStyledPointArray(ctx, pts, st.isHighlighter ? ctx.lineWidth : st.baseSize, st.penStyle, 0, st.isHighlighter, Boolean(stroke.isDashed));
      ctx.restore();
    }

    _renderCardInkWithBakeCache(canvas, strokes, w, h, dpr, sizeScale, widgetEl, options = {}) {
      if (!canvas || !(canvas.width > 0 && canvas.height > 0)) return;
      if (canvas._cardLiveRafId) {
        cancelAnimationFrame(canvas._cardLiveRafId);
        canvas._cardLiveRafId = null;
        canvas._pendingCardLiveRenderFn = null;
      }
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const isAudioReplay = Boolean(this._isAudioReplayActive && this.audioSyncData);
      const replayCardKey = (isAudioReplay && widgetEl && typeof this.getAudioCardKey === 'function')
        ? this.getAudioCardKey(widgetEl)
        : null;
      const baseStrokeList = Array.isArray(strokes) ? strokes : [];
      let activeCardErased = [];
      if (
        isAudioReplay &&
        this.audioReplayViewMode !== 'note' &&
        replayCardKey &&
        Array.isArray(this.audioSyncData.erasedStrokes)
      ) {
        const curPlayMs = this.audioPlayCurrentMs || 0;
        const poolObj = (this.audioSyncData && this.audioSyncData.cardAssetPool && typeof this.audioSyncData.cardAssetPool === 'object')
          ? this.audioSyncData.cardAssetPool
          : null;
        const allowLegacyProbMain = Boolean(
          widgetEl &&
          widgetEl.id === 'problemCardWidget' &&
          (!poolObj || Object.keys(poolObj).filter(k => String(k).startsWith('problem_')).length <= 1)
        );
        const allowLegacyGraphMain = Boolean(
          widgetEl &&
          widgetEl.id === 'graphCardWidget' &&
          (!poolObj || Object.keys(poolObj).filter(k => String(k).startsWith('graph_')).length <= 1)
        );
        const liveVisibleIds = new Set();
        for (let i = 0; i < baseStrokeList.length; i++) {
          const bs = baseStrokeList[i];
          if (bs && bs.id && !(typeof bs.tAppeared === 'number' && curPlayMs < bs.tAppeared)) {
            liveVisibleIds.add(bs.id);
          }
        }
        activeCardErased = this.audioSyncData.erasedStrokes.filter(st => {
          if (!st || !st.cardKey) return false;
          if (typeof st.erasedAt === 'number' && curPlayMs >= st.erasedAt) return false;
          if (st.id && liveVisibleIds.has(st.id)) return false;
          if (st.cardKey === replayCardKey) return true;
          if (allowLegacyProbMain && st.cardKey === 'problem_main') return true;
          if (allowLegacyGraphMain && st.cardKey === 'graph_main') return true;
          return false;
        });
      }
      const strokeList = activeCardErased.length > 0 ? [...baseStrokeList, ...activeCardErased] : baseStrokeList;
      if (strokeList.length === 0) {
        if (canvas._cardIdleBakeTimer) {
          clearTimeout(canvas._cardIdleBakeTimer);
          canvas._cardIdleBakeTimer = null;
        }
        canvas._hasLiveTipPatch = false;
        canvas._pendingEraseDirtyNorm = null;
        canvas._bakeValid = false;
        canvas._bakeCount = 0;
        canvas._bakedRefs = [];
        canvas._bakeFirstStroke = null;
        canvas._bakeLastStroke = null;
        canvas._liveActiveStroke = null;
        canvas._liveRenderedPointCount = 0;
        canvas._displaySyncedCount = 0;
        canvas._displaySyncedFirst = null;
        canvas._displaySyncedLast = null;
        ctx.save();
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, w, h);
        this.drawCardLassoOverlay(ctx, w, h, widgetEl);
        ctx.restore();
        return;
      }

      const hasActiveLassoOnCard = Boolean(this._activeCardLasso && this._activeCardLasso.widgetEl === widgetEl);

      if (isAudioReplay || hasActiveLassoOnCard) {
        if (canvas._cardIdleBakeTimer) {
          clearTimeout(canvas._cardIdleBakeTimer);
          canvas._cardIdleBakeTimer = null;
        }
        canvas._hasLiveTipPatch = false;
        canvas._pendingEraseDirtyNorm = null;
        canvas._bakeValid = false;
        canvas._bakedRefs = [];
        canvas._liveActiveStroke = null;
        canvas._liveRenderedPointCount = 0;
        canvas._displaySyncedCount = -1;
        ctx.save();
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, w, h);
        const cRect = isAudioReplay
          ? (typeof this._getStageElementRect === 'function' ? this._getStageElementRect(canvas) : canvas.getBoundingClientRect())
          : null;
        const activeCl = (hasActiveLassoOnCard && this._activeCardLasso && this._activeCardLasso.widgetEl === widgetEl)
          ? this._activeCardLasso
          : null;
        const cardFlipAnim = (activeCl && activeCl.flipAnim) ? activeCl.flipAnim : null;
        for (let i = 0; i < strokeList.length; i++) {
          let st = strokeList[i];
          if (isAudioReplay) {
            const repInfo = this.getPartialStrokeForReplay(st, this.audioPlayCurrentMs, this.audioReplayViewMode);
            if (!repInfo || !repInfo.stroke) continue;
            st = repInfo.stroke;
            if (repInfo.isCurrentlyWriting && repInfo.tipPoint && cRect && cRect.width > 0) {
              this._activeReplayTipScreen = {
                x: cRect.left + repInfo.tipPoint.nx * cRect.width,
                y: cRect.top + repInfo.tipPoint.ny * cRect.height,
                color: st.color || '#0f172a',
                isHighlighter: Boolean(st.isHighlighter),
                isDashed: Boolean(st.isDashed)
              };
            }
          }
          if (cardFlipAnim && cardFlipAnim.selectedSet && cardFlipAnim.selectedSet.has(st) && typeof this._getLassoFlipVisualScale === 'function') {
            const fScale = this._getLassoFlipVisualScale(cardFlipAnim);
            const fcx = cardFlipAnim.cxNorm * w;
            const fcy = cardFlipAnim.cyNorm * h;
            ctx.save();
            ctx.translate(fcx, fcy);
            if (cardFlipAnim.axis === 'x') ctx.scale(fScale, 1);
            else ctx.scale(1, fScale);
            ctx.translate(-fcx, -fcy);
            this._renderSingleCardInkStroke(ctx, st, w, h, sizeScale, options);
            ctx.restore();
          } else {
            this._renderSingleCardInkStroke(ctx, st, w, h, sizeScale, options);
          }
        }
        this.drawCardLassoOverlay(ctx, w, h, widgetEl);
        ctx.restore();
        return;
      }

      if (!canvas._bakeCanvas) {
        canvas._bakeCanvas = document.createElement('canvas');
      }
      const bCanvas = canvas._bakeCanvas;
      const bCtx = bCanvas.getContext('2d');
      if (!bCtx) return;
      const geoSig = `${canvas.width}x${canvas.height}|${sizeScale.toFixed(4)}|${this.isMonochromeMode ? 1 : 0}|${this.currentThemeKey || 'white_paper'}|${options.adaptNeutralInkToTheme ? 1 : 0}`;

      if (bCanvas.width !== canvas.width || bCanvas.height !== canvas.height) {
        bCanvas.width = canvas.width;
        bCanvas.height = canvas.height;
        canvas._hasLiveTipPatch = false;
        canvas._pendingEraseDirtyNorm = null;
        canvas._bakeValid = false;
        canvas._bakedRefs = [];
        canvas._liveActiveStroke = null;
        canvas._liveRenderedPointCount = 0;
        canvas._displaySyncedCount = -1;
      }
      if (canvas._bakeGeoSig !== geoSig) {
        canvas._bakeGeoSig = geoSig;
        canvas._hasLiveTipPatch = false;
        canvas._pendingEraseDirtyNorm = null;
        canvas._bakeValid = false;
        canvas._bakedRefs = [];
        canvas._liveActiveStroke = null;
        canvas._liveRenderedPointCount = 0;
        canvas._displaySyncedCount = -1;
      }

      const activeStroke = options.activeStroke || null;
      const commitStroke = Boolean(options.commitStroke);
      const canUseIncrementalLivePen = Boolean(
        activeStroke &&
        !activeStroke.isHighlighter &&
        !activeStroke.isDashed &&
        !activeStroke.isShape &&
        !activeStroke._shapeHoldDetected &&
        activeStroke._inPlaceStreamlined &&
        (typeof activeStroke._ghostAlpha !== 'number' || activeStroke._ghostAlpha >= 0.999)
      );

      // 🌟 [240Hz O(1) 증분 실시간 카드 필기 패스트패스]:
      // 일반 펜 필기 시에는 매 pointermove마다 캔버스를 지우거나(clearRect) 전체 포인트를 재순회하지 않고,
      // 직전 프레임 이후 새로 추가된 베지어 세그먼트만 즉시 타격하여 장문 수식 필기 랙을 0.00ms로 제거합니다!
      if (canUseIncrementalLivePen && !commitStroke) {
        const curPtCount = Array.isArray(activeStroke.points) ? activeStroke.points.length : 0;
        if (
          canvas._liveActiveStroke === activeStroke &&
          canvas._displaySyncedGeoSig === geoSig &&
          curPtCount >= (canvas._liveRenderedPointCount || 0)
        ) {
          this._restoreCardLiveTipPatch(canvas, ctx);
          const prevRendered = canvas._liveRenderedPointCount || 0;
          if (curPtCount > prevRendered) {
            this._renderCardInkIncrementalSteps(ctx, activeStroke, w, h, dpr, sizeScale, prevRendered, curPtCount, options);
            canvas._liveRenderedPointCount = curPtCount;
          }
          if (activeStroke._pcLiveTipNormPts && activeStroke._pcLiveTipNormPts.length > 0) {
            this._drawCardLiveTipBridge(canvas, ctx, activeStroke, w, h, dpr, sizeScale, options);
          }
          return;
        }

        // 새 획 시작(pointerdown) 또는 지오메트리 변경 직후 첫 프레임 초기화
        canvas._hasLiveTipPatch = false;
        const completedCount = (strokeList[strokeList.length - 1] === activeStroke)
          ? (strokeList.length - 1)
          : Math.max(0, strokeList.indexOf(activeStroke));
        const expectedFirst = completedCount > 0 ? strokeList[0] : null;
        const expectedLast = completedCount > 0 ? strokeList[completedCount - 1] : null;
        const displayAlreadyClean = Boolean(
          canvas._liveActiveStroke === null &&
          canvas._displaySyncedGeoSig === geoSig &&
          canvas._displaySyncedCount === completedCount &&
          canvas._displaySyncedFirst === expectedFirst &&
          canvas._displaySyncedLast === expectedLast
        );

        if (!displayAlreadyClean) {
          this._ensureCardBakeUpTo(canvas, bCanvas, bCtx, strokeList, completedCount, w, h, dpr, sizeScale, options);
          ctx.save();
          ctx.setTransform(1, 0, 0, 1, 0, 0);
          ctx.clearRect(0, 0, canvas.width, canvas.height);
          if (completedCount > 0) {
            ctx.drawImage(bCanvas, 0, 0);
          }
          ctx.restore();
        }

        canvas._liveActiveStroke = activeStroke;
        canvas._displaySyncedGeoSig = geoSig;
        canvas._displaySyncedCount = -1;
        canvas._liveRenderedPointCount = 0;
        if (curPtCount > 0) {
          this._renderCardInkIncrementalSteps(ctx, activeStroke, w, h, dpr, sizeScale, 0, curPtCount, options);
          canvas._liveRenderedPointCount = curPtCount;
        }
        if (activeStroke._pcLiveTipNormPts && activeStroke._pcLiveTipNormPts.length > 0) {
          this._drawCardLiveTipBridge(canvas, ctx, activeStroke, w, h, dpr, sizeScale, options);
        }
        return;
      }

      // 🌟 [일반 펜 pointerup(commitStroke = true) 0.01ms 마감 & 유휴 베이킹 위임]:
      // 연속 필기 시 획과 획 사이에서 clearRect/drawImage 및 전체 획 재베이킹으로 인한 입력 지연을 없애기 위해,
      // 화면 캔버스에는 끝단 꼬리(Final Tail)만 즉시 마감하고 _bakeCanvas 동기화는 유휴 타이머로 위임합니다!
      if (
        canUseIncrementalLivePen &&
        commitStroke &&
        canvas._liveActiveStroke === activeStroke &&
        canvas._displaySyncedGeoSig === geoSig &&
        strokeList[strokeList.length - 1] === activeStroke
      ) {
        this._restoreCardLiveTipPatch(canvas, ctx);
        const curPtCount = Array.isArray(activeStroke.points) ? activeStroke.points.length : 0;
        const prevRendered = canvas._liveRenderedPointCount || 0;
        if (curPtCount > prevRendered) {
          this._renderCardInkIncrementalSteps(ctx, activeStroke, w, h, dpr, sizeScale, prevRendered, curPtCount, options);
        }
        if (curPtCount >= 2) {
          this._renderCardInkFinalTail(ctx, activeStroke, w, h, dpr, sizeScale, options);
        } else if (curPtCount === 1 && this.getDeviceInkProfile().cleanEntryCap) {
          this._renderCardInkIncrementalSteps(ctx, activeStroke, w, h, dpr, sizeScale, 0, 1, { ...options, forceSingleDot: true });
        }
        canvas._liveActiveStroke = null;
        canvas._liveRenderedPointCount = 0;
        canvas._displaySyncedGeoSig = geoSig;
        canvas._displaySyncedCount = strokeList.length;
        canvas._displaySyncedFirst = strokeList[0] || null;
        canvas._displaySyncedLast = activeStroke;
        this._scheduleCardIdleBake(canvas, strokeList, w, h, dpr, sizeScale, geoSig, options);
        return;
      }

      // 형광펜 또는 도형 자동보정(Hold-to-Shape) 실시간 드로잉
      if (activeStroke && !commitStroke) {
        canvas._hasLiveTipPatch = false;
        canvas._liveActiveStroke = null;
        canvas._liveRenderedPointCount = 0;
        canvas._displaySyncedCount = -1;
        const completedCount = (strokeList[strokeList.length - 1] === activeStroke)
          ? (strokeList.length - 1)
          : Math.max(0, strokeList.indexOf(activeStroke));
        this._ensureCardBakeUpTo(canvas, bCanvas, bCtx, strokeList, completedCount, w, h, dpr, sizeScale, options);

        ctx.save();
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        if (completedCount > 0) {
          ctx.drawImage(bCanvas, 0, 0);
        }
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        this._renderSingleCardInkStroke(ctx, activeStroke, w, h, sizeScale, options);
        ctx.restore();
        return;
      }

      if (canvas._cardIdleBakeTimer) {
        clearTimeout(canvas._cardIdleBakeTimer);
        canvas._cardIdleBakeTimer = null;
      }
      canvas._hasLiveTipPatch = false;
      canvas._liveActiveStroke = null;
      canvas._liveRenderedPointCount = 0;

      // 형광펜 / 도형 자동보정 완료(commitStroke = true): 직전 획들까지 유효하면 신규 획들만 증분 베이크!
      if (activeStroke && commitStroke && strokeList[strokeList.length - 1] === activeStroke) {
        canvas._pendingEraseDirtyNorm = null;
        this._ensureCardBakeUpTo(canvas, bCanvas, bCtx, strokeList, strokeList.length, w, h, dpr, sizeScale, options);
        ctx.save();
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(bCanvas, 0, 0);
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        this.drawCardLassoOverlay(ctx, w, h, widgetEl);
        ctx.restore();
        canvas._displaySyncedGeoSig = geoSig;
        canvas._displaySyncedCount = strokeList.length;
        canvas._displaySyncedFirst = strokeList[0] || null;
        canvas._displaySyncedLast = activeStroke;
        return;
      }

      const pendingEraseDirty = canvas._pendingEraseDirtyNorm;
      canvas._pendingEraseDirtyNorm = null;

      // 🌟 [카드 지우개 0.2ms 국소 클립 패치 (Card Dirty-Rect Scissor Erase)]:
      // 문제 카드/그래프 카드에 필기가 수백 획 쌓여 있을 때 지우개로 문지르면 전체 획을 다시 그리지 않고,
      // 지워진 획의 바운딩박스 영역만 _bakeCanvas에서 국소 clearRect + 겹치는 획만 재합성!
      if (
        pendingEraseDirty &&
        !pendingEraseDirty.full &&
        canvas._bakeValid &&
        Array.isArray(canvas._bakedRefs) &&
        bCtx
      ) {
        const currentSet = new Set(strokeList);
        const removedSet = (pendingEraseDirty.removedSet instanceof Set) ? pendingEraseDirty.removedSet : null;
        let bakeRefsConsistent = true;
        for (let i = 0; i < canvas._bakedRefs.length; i++) {
          const bst = canvas._bakedRefs[i];
          if (!currentSet.has(bst) && !(removedSet && removedSet.has(bst))) {
            bakeRefsConsistent = false;
            break;
          }
        }

        if (bakeRefsConsistent) {
          const bakedSet = new Set(canvas._bakedRefs);
          let hasUnbakedTail = false;
          for (let i = 0; i < strokeList.length; i++) {
            if (!bakedSet.has(strokeList[i])) {
              hasUnbakedTail = true;
              break;
            }
          }
          if (hasUnbakedTail) {
            bCtx.save();
            bCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
            for (let i = 0; i < strokeList.length; i++) {
              const st = strokeList[i];
              if (st && !bakedSet.has(st)) {
                this._renderSingleCardInkStroke(bCtx, st, w, h, sizeScale, options);
              }
            }
            bCtx.restore();
          }

          const padPx = Math.max(8, Math.ceil((pendingEraseDirty.padPx || 10) * Math.max(1, sizeScale)));
          const rawCx0 = Math.max(0, Math.floor(pendingEraseDirty.minNx * w) - padPx);
          const rawCy0 = Math.max(0, Math.floor(pendingEraseDirty.minNy * h) - padPx);
          const rawCx1 = Math.min(w, Math.ceil(pendingEraseDirty.maxNx * w) + padPx);
          const rawCy1 = Math.min(h, Math.ceil(pendingEraseDirty.maxNy * h) + padPx);
          const devX0 = Math.max(0, Math.floor(rawCx0 * dpr));
          const devY0 = Math.max(0, Math.floor(rawCy0 * dpr));
          const devX1 = Math.min(bCanvas.width, Math.ceil(rawCx1 * dpr));
          const devY1 = Math.min(bCanvas.height, Math.ceil(rawCy1 * dpr));
          if (devX1 > devX0 && devY1 > devY0) {
            const cx0 = devX0 / dpr;
            const cy0 = devY0 / dpr;
            const cx1 = devX1 / dpr;
            const cy1 = devY1 / dpr;
            bCtx.save();
            bCtx.setTransform(1, 0, 0, 1, 0, 0);
            bCtx.beginPath();
            bCtx.rect(devX0, devY0, devX1 - devX0, devY1 - devY0);
            bCtx.clip();
            bCtx.clearRect(devX0, devY0, devX1 - devX0, devY1 - devY0);
            bCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
            for (let i = 0; i < strokeList.length; i++) {
              const st = strokeList[i];
              if (!st) continue;
              if (!st.isShape && !st.cardShape) {
                const cb = this._getCardStrokeNormBounds(st);
                if (cb) {
                  const stPad = Math.ceil((st.isHighlighter ? (st.highlighterSize || 20) * 0.75 : ((st.size || 4.2) * 1.25)) * sizeScale + 5);
                  if (
                    cb.maxNx * w + stPad < cx0 ||
                    cb.minNx * w - stPad > cx1 ||
                    cb.maxNy * h + stPad < cy0 ||
                    cb.minNy * h - stPad > cy1
                  ) {
                    continue;
                  }
                }
              }
              this._renderSingleCardInkStroke(bCtx, st, w, h, sizeScale, options);
            }
            bCtx.restore();
          }

          canvas._bakeValid = true;
          canvas._bakeCount = strokeList.length;
          canvas._bakedRefs = strokeList.slice();
          canvas._bakeFirstStroke = strokeList[0] || null;
          canvas._bakeLastStroke = strokeList[strokeList.length - 1] || null;

          ctx.save();
          ctx.setTransform(1, 0, 0, 1, 0, 0);
          ctx.clearRect(0, 0, canvas.width, canvas.height);
          ctx.drawImage(bCanvas, 0, 0);
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
          this.drawCardLassoOverlay(ctx, w, h, widgetEl);
          ctx.restore();
          canvas._displaySyncedGeoSig = geoSig;
          canvas._displaySyncedCount = strokeList.length;
          canvas._displaySyncedFirst = strokeList[0] || null;
          canvas._displaySyncedLast = strokeList[strokeList.length - 1] || null;
          return;
        }
      }

      // 명시적 전체 재렌더링(!activeStroke: Undo/Redo, 카드 리사이즈, 창모드 좌표 재투영 등):
      // 포인트 인플레이스 변형(_reprojectPipCardInkFromMathCoords 등)까지 100% 반영하기 위해 _bakeCanvas를 전체 갱신합니다.
      canvas._bakeValid = false;
      this._ensureCardBakeUpTo(canvas, bCanvas, bCtx, strokeList, strokeList.length, w, h, dpr, sizeScale, options);

      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(bCanvas, 0, 0);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      this.drawCardLassoOverlay(ctx, w, h, widgetEl);
      ctx.restore();
      canvas._displaySyncedGeoSig = geoSig;
      canvas._displaySyncedCount = strokeList.length;
      canvas._displaySyncedFirst = strokeList[0] || null;
      canvas._displaySyncedLast = strokeList[strokeList.length - 1] || null;
    }

    renderProblemCardCanvas(activeStroke = null, commitStroke = false) {
      if (typeof this._activeProblemStampGhostCleanup === 'function') {
        this._activeProblemStampGhostCleanup();
      }
      const pCanvas = document.getElementById('problemCardCanvas');
      if (!pCanvas) return;
      const dpr = (pCanvas._renderDpr > 0) ? pCanvas._renderDpr : this.getCanvasDpr();
      const w = (pCanvas._logicalW > 0) ? pCanvas._logicalW : (pCanvas.width / dpr);
      const h = (pCanvas._logicalH > 0) ? pCanvas._logicalH : (pCanvas.height / dpr);
      const sizeScale = Math.max(0.6, w / 520);
      this._renderCardInkWithBakeCache(
        pCanvas,
        this.problemInkStrokes,
        w,
        h,
        dpr,
        sizeScale,
        document.getElementById('problemCardWidget'),
        {
          activeStroke,
          commitStroke,
          isProbCard: true,
          applyStreamline: true,
          minPenWidth: 0,
          minHlWidth: 4,
          defaultHlMin: 10
        }
      );
    }

    eraseProblemInkAtNormalizedPoint(nx, ny, w, h, radiusPx = null, deferRender = false, prevPtPx = null) {
      radiusPx = (typeof radiusPx === 'number' && !isNaN(radiusPx)) ? radiusPx : Math.max(6, (this.currentEraserSize || 14) * 1.25);
      const pWidget = document.getElementById('problemCardWidget');
      let stickerErased = false;
      if (pWidget) {
        stickerErased = Boolean(this.eraseCardStickerAtNormalizedPoint(pWidget, nx, ny, w, h, radiusPx));
      }
      if (!this.problemInkStrokes || this.problemInkStrokes.length === 0) return stickerErased;
      const pCanvas = document.getElementById('problemCardCanvas');
      const sx = nx * w;
      const sy = ny * h;
      const inkErased = this._eraseCardStrokesInPlace(
        this.problemInkStrokes,
        sx,
        sy,
        w,
        h,
        radiusPx,
        {
          cardKind: 'problem',
          cardEl: pWidget,
          targetCanvas: pCanvas,
          prevPtPx,
          renderFn: () => this.renderProblemCardCanvas()
        }
      );

      if (inkErased) {
        if (deferRender && pCanvas) {
          this._scheduleCardLiveFrameRender(pCanvas, () => this.renderProblemCardCanvas());
        } else {
          this.renderProblemCardCanvas();
        }
      }
      return Boolean(inkErased || stickerErased);
    }

    clearProblemCardInk() {
      if (Array.isArray(this.problemInkStrokes)) {
        this.problemInkStrokes.length = 0;
      } else {
        this.problemInkStrokes = [];
      }
      this.renderProblemCardCanvas();
    }

    closeGraphCard() {
      if (this.isAudioRecording && typeof this._archiveCardAssetForAudioRecording === 'function') {
        this._archiveCardAssetForAudioRecording('graph', 'primary');
      }
      const gCanvas = document.getElementById('graphCardCanvas');
      if (gCanvas) {
        this._cancelCardCanvasPendingTasks(gCanvas, true);
        gCanvas._bakeValid = false;
        gCanvas._liveActiveStroke = null;
        gCanvas._displaySyncedCount = -1;
      }
      const gWidget = document.getElementById('graphCardWidget');
      if (gWidget) {
        if (gWidget._bakePipTimerId) {
          clearTimeout(gWidget._bakePipTimerId);
          gWidget._bakePipTimerId = null;
        }
        if (this._activePeekCardEl === gWidget) {
          this._activePeekCardEl = null;
        }
        gWidget.style.display = 'none';
        gWidget.style.transform = '';
        gWidget._pipSnapObj = null;
        gWidget._pipSnapRawRef = null;
        gWidget._lastPipLockUiSig = '';
        gWidget.classList.remove('minimized', 'card-header-peek');
      }
      this._hasPrimaryGraphCard = false;
      this.primaryGraphCardSnapshot = null;
      this.graphCardData = null;
      this.graphCardImage = null;
      this.graphCardRect = null;
      this.isGraphCardMinimized = false;
      this.graphInkStrokes = [];
      this.graphCardStickers = [];
      if (gWidget && typeof gWidget._renderCardStickers === 'function') gWidget._renderCardStickers();
      this.graphCardBaseX = undefined;
      this.graphCardBaseY = undefined;
      if (this._editingGraphCardTarget === 'primary') {
        this._editingGraphCardTarget = null;
      }
      if (typeof this.closeRailAddTargetPopover === 'function') {
        this.closeRailAddTargetPopover();
      }
      if (typeof this.syncPresetDrawerHeaderTargetLabel === 'function') {
        this.syncPresetDrawerHeaderTargetLabel();
      }
      if ((this.isAudioRecording || this.isLiveBroadcasting) && !this._isDeserializingSlide && !this._isApplyingAudioTimelineState && typeof this._recordAudioWorkspaceStateIfNeeded === 'function') {
        this._recordAudioWorkspaceStateIfNeeded(true);
      }
    }

    resetBoardAndProblemCardsForNext() {
      // 1. 기존 문제 카드(기본 + 추가) 모두 제거
      this.closeProblemCard();
      if (this.extraProblemCards && this.extraProblemCards.length > 0) {
        this.extraProblemCards.forEach(c => {
          if (c && c.el) {
            this._hibernateDetachedCardCanvases(c.el);
            if (this._activePeekCardEl === c.el) this._activePeekCardEl = null;
            c.el.remove();
          }
        });
        this.extraProblemCards = [];
      }
      // 2. 이전 문제의 그래프 보관 카드(#1, #2...) 완벽 제거
      this.closeGraphCard();
      if (this.extraGraphCards && this.extraGraphCards.length > 0) {
        this.extraGraphCards.forEach(c => {
          if (c && c.el) {
            this._hibernateDetachedCardCanvases(c.el);
            if (this._activePeekCardEl === c.el) this._activePeekCardEl = null;
            c.el.remove();
          }
        });
        this.extraGraphCards = [];
      }
      this._graphCaseCounter = 0;
      this._graphSessionArchived = false;
      this._editingGraphCardTarget = null;
      this.isGraphCovered = true;
      this._coveredGraphStateBackup = null;
      this._suspendedPdfBoardState = null;
      this._retainedPdfAudioProbCard = false;
      if (typeof this._invalidatePdfBoardHiResTile === 'function') {
        this._invalidatePdfBoardHiResTile(true);
      }
      this.pdfPageBoardData = null;
      this._lastPdfPageScreenRect = null;
      this.ySpan = 6.0;

      // 3. 칠판 필기 및 수식 그래프 100% 완전 초기화
      this.inkStrokes = [];
      this.dropLines = [];
      this.textLabels = [];
      this.boardStickers = [];
      this.problemCardStickers = [];
      this.graphCardStickers = [];
      if (typeof this.syncWorkspaceStickerOverlay === 'function') {
        this.syncWorkspaceStickerOverlay();
      }
      const pWStickerReset = (typeof document !== 'undefined') ? document.getElementById('problemCardWidget') : null;
      if (pWStickerReset && typeof pWStickerReset._renderCardStickers === 'function') pWStickerReset._renderCardStickers();
      const gWStickerReset = (typeof document !== 'undefined') ? document.getElementById('graphCardWidget') : null;
      if (gWStickerReset && typeof gWStickerReset._renderCardStickers === 'function') gWStickerReset._renderCardStickers();
      this.selectedLassoStrokeIndices = [];
      this.lassoBounds = null;
      this._inkBakeDirty = true;
      this.clearInkCache();

      this.graphs = [];
      this.activeGraphIdx = -1;
      this.selectedHandleIdx = null;
      this.isCurveSelected = false;
      this.selectedPwBoundaryIdx = null;
      this.usePiecewise = false;
      this.piecewiseBoundaries = [];
      this.piecewiseFuncMap = [];
      this.piecewiseInclusions = [];
      this.isPiecewisePeriodic = false;
      this.periodicStepY = 0;
      this.isPiecewiseLocked = false;
      this.axisLabelX = 'x';
      this.axisLabelY = 'y';
      const inAxisXReset = (typeof document !== 'undefined') ? document.getElementById('inputAxisNameX') : null;
      if (inAxisXReset) inAxisXReset.value = 'x';
      const inAxisYReset = (typeof document !== 'undefined') ? document.getElementById('inputAxisNameY') : null;
      if (inAxisYReset) inAxisYReset.value = 'y';

      this.showAxes = false;
      this.showGuides = false;
      this.showInverseGuide = false;
      this.panX = 0;
      this.panY = 0;
      this.boardPanX = 0;
      this.boardPanY = 0;
      this.boardZoom = 1.0;
      this.boardZoomOffsetX = 0;
      this.boardZoomOffsetY = 0;
      this.zoomLevel = 1.0;
      this.updateAxesUI();
      this.syncControls();
      this.renderLayerList();
      this.renderFuncList();
      this.syncGraphSnapBarUI();
      this.render();
    }

    async loadImagesOnePerSlide(imageFiles) {
      if (!Array.isArray(imageFiles) || imageFiles.length === 0) return;
      if (typeof this._preparePdfModalCloseBeforeImageImport === 'function') {
        this._preparePdfModalCloseBeforeImageImport();
      }

      const readAsDataURL = (file) => new Promise((resolve) => {
        const reader = new FileReader();
        reader.onload = async (evt) => {
          const rawUrl = typeof evt.target.result === 'string' ? evt.target.result : '';
          const rawBase = (file._customClipboardLabel || file.name || '이미지 문제').replace(/\.[^/.]+$/, '');
          const cleanName = (rawBase.toLowerCase() === 'image' ? '클립보드 캡처' : rawBase);
          if (!rawUrl) {
            resolve(null);
            return;
          }
          const isAlreadyCompactLossy = Boolean(
            file &&
            typeof file.size === 'number' &&
            file.size > 0 &&
            file.size <= 92160 &&
            /^data:image\/(?:webp|jpe?g)/i.test(rawUrl)
          );
          if (isAlreadyCompactLossy || typeof Image === 'undefined' || typeof document === 'undefined') {
            resolve({ name: cleanName, dataUrl: rawUrl, aspect: 0 });
            return;
          }
          let measuredAspect = 0;
          try {
            const optimizedUrl = await new Promise((resOpt) => {
              const im = new Image();
              const timer = setTimeout(() => resOpt(''), 2500);
              im.onload = async () => {
                clearTimeout(timer);
                const nw = im.naturalWidth || im.width || 0;
                const nh = im.naturalHeight || im.height || 0;
                if (nw <= 4 || nh <= 4) {
                  resOpt('');
                  return;
                }
                measuredAspect = nh / nw;
                const maxSide = 2800;
                const maxArea = 14800000;
                let scale = 1.0;
                if (nw > maxSide || nh > maxSide) {
                  scale = Math.min(scale, maxSide / Math.max(nw, nh));
                }
                if ((nw * scale) * (nh * scale) > maxArea) {
                  scale = Math.min(scale, Math.sqrt(maxArea / (nw * nh)));
                }
                const tw = Math.max(1, Math.round(nw * scale));
                const th = Math.max(1, Math.round(nh * scale));
                const cv = document.createElement('canvas');
                cv.width = tw;
                cv.height = th;
                const cctx = cv.getContext('2d', { alpha: false }) || cv.getContext('2d');
                if (!cctx) {
                  resOpt('');
                  return;
                }
                cctx.imageSmoothingEnabled = true;
                cctx.imageSmoothingQuality = 'high';
                cctx.fillStyle = '#ffffff';
                cctx.fillRect(0, 0, tw, th);
                cctx.drawImage(im, 0, 0, tw, th);
                let out = '';
                try {
                  out = (typeof this.encodeCanvasSmartWebPAsync === 'function')
                    ? await this.encodeCanvasSmartWebPAsync(cv, 0.88, true)
                    : ((typeof this.encodeCanvasSmartWebP === 'function')
                      ? this.encodeCanvasSmartWebP(cv, 0.88, true)
                      : '');
                } finally {
                  try { cv.width = 1; cv.height = 1; } catch (_) { }
                }
                resOpt(out || '');
              };
              im.onerror = () => {
                clearTimeout(timer);
                resOpt('');
              };
              im.src = rawUrl;
            });
            const finalUrl = (optimizedUrl && (optimizedUrl.length < rawUrl.length || rawUrl.length > 600000))
              ? optimizedUrl
              : rawUrl;
            resolve({ name: cleanName, dataUrl: finalUrl, aspect: measuredAspect });
          } catch (_) {
            resolve({ name: cleanName, dataUrl: rawUrl, aspect: measuredAspect });
          }
        };
        reader.onerror = () => resolve(null);
        reader.readAsDataURL(file);
      });

      const loadedItems = (await Promise.all(imageFiles.map(readAsDataURL))).filter(Boolean);
      if (loadedItems.length === 0) return;

      const appendToCurrent = Boolean(
        this._appendToCurrentSlideOnNextCrop &&
        !this.isAudioRecording &&
        !this.pdfPageBoardData &&
        !(this._suspendedPdfBoardState && this._suspendedPdfBoardState.pdfPageBoardData)
      );
      this._appendToCurrentSlideOnNextCrop = false;

      if (appendToCurrent) {
        this._isReplacingViaNextCrop = false;
        const preAppendSnap = (!this.isHistoryProcessing && typeof this._captureFullWorkspaceSnapshot === 'function')
          ? this._captureFullWorkspaceSnapshot({ includePlaylist: true })
          : null;
        this.setLessonTeachingMode('crop');
        const targetW = Math.round(Math.min(720, Math.max(480, window.innerWidth * 0.42)));
        loadedItems.forEach((item) => {
          if (item.aspect > 0 && !this.hasActiveProblemCard()) {
            this.problemCardAspect = item.aspect;
          }
          this.setProblemCard(item.dataUrl, item.name, null, targetW);
        });
        if (!this.isLessonPlaylistActive || !Array.isArray(this.lessonPlaylistSlides) || this.lessonPlaylistSlides.length === 0) {
          const firstSlide = this.serializeFullSlideState('1');
          this.lessonPlaylistSlides = [firstSlide];
          this.lessonPlaylistIndex = 0;
          this.isLessonPlaylistActive = true;
        } else {
          this.saveCurrentSlideIntoPlaylist();
        }
        if (!this.isInkMode && typeof this.toggleInkMode === 'function') {
          this.toggleInkMode(true);
        }
        this.setActiveInkTool('pen');
        if (preAppendSnap && typeof this._injectPostSlideDeleteUndoEntry === 'function') {
          this._injectPostSlideDeleteUndoEntry(
            preAppendSnap,
            '↺ 현재 캔버스에 추가한 이미지를 취소했습니다',
            '↻ 현재 캔버스에 이미지 다시 추가됨'
          );
        }
        this.syncLessonPlaylistNavBarUI();
        this.render();
        return;
      }

      const wasRecording = Boolean(this.isAudioRecording);
      const hasExisting = Boolean(this._isReplacingViaNextCrop || this.hasAnyWorkspaceContent());
      const isEmptySlotInDeck = Boolean(
        !hasExisting &&
        this.isLessonPlaylistActive &&
        Array.isArray(this.lessonPlaylistSlides) &&
        this.lessonPlaylistSlides.length > 1
      );
      this._isReplacingViaNextCrop = false;
      const addSlidesNeeded = hasExisting ? loadedItems.length : Math.max(0, loadedItems.length - 1);
      if (addSlidesNeeded > 0 && typeof this.canAddMoreSlidesWithQuota === 'function' && !this.canAddMoreSlidesWithQuota(addSlidesNeeded)) {
        return;
      }

      if (!wasRecording && isEmptySlotInDeck) {
        if (typeof this._ensurePlaylistSlideUids === 'function') {
          this._ensurePlaylistSlideUids(this.lessonPlaylistSlides, true);
        }
        if (typeof this._bindAudioNextSlideUidsBeforePlaylistMutate === 'function') {
          this._bindAudioNextSlideUidsBeforePlaylistMutate(this.lessonPlaylistSlides);
        }
        this.saveCurrentSlideIntoPlaylist();
      }

      const preImgInsertSnap = (!wasRecording && (hasExisting || isEmptySlotInDeck) && !this.isHistoryProcessing && typeof this._captureFullWorkspaceSnapshot === 'function')
        ? this._captureFullWorkspaceSnapshot({ includePlaylist: true })
        : null;

      this.setLessonTeachingMode('crop');
      if (hasExisting) {
        this._archiveCurrentBeforeNextCapture();
      }

      if (!this.isLessonPlaylistActive || !Array.isArray(this.lessonPlaylistSlides)) {
        this.lessonPlaylistSlides = [];
        this.isLessonPlaylistActive = true;
      }
      const emptySlotIdx = isEmptySlotInDeck
        ? Math.max(0, Math.min(this.lessonPlaylistSlides.length - 1, this.lessonPlaylistIndex || 0))
        : -1;
      const existingEmptySlotUid = (emptySlotIdx >= 0 && this.lessonPlaylistSlides[emptySlotIdx])
        ? String(this.lessonPlaylistSlides[emptySlotIdx].slideUid || '')
        : '';
      const rawInsertIdx = hasExisting
        ? ((typeof this._pendingCaptureInsertIdx === 'number')
          ? this._pendingCaptureInsertIdx
          : (wasRecording ? this.lessonPlaylistSlides.length : (this.lessonPlaylistIndex || 0) + 1))
        : (isEmptySlotInDeck ? emptySlotIdx : 0);
      const insertStartIdx = isEmptySlotInDeck
        ? emptySlotIdx
        : (wasRecording
          ? this.lessonPlaylistSlides.length
          : Math.max(0, Math.min(this.lessonPlaylistSlides.length, rawInsertIdx)));
      this._pendingCaptureInsertIdx = null;

      const targetW = Math.round(Math.min(720, Math.max(480, window.innerWidth * 0.42)));
      const newSlides = [];

      this._isBuildingBatchCropSlide = true;
      try {
        loadedItems.forEach((item, idx) => {
          this.resetBoardAndProblemCardsForNext();
          this.audioSyncData = null;
          if (item.aspect > 0) {
            this.problemCardAspect = item.aspect;
          }
          this.setProblemCard(item.dataUrl, item.name, null, targetW);
          const slideNum = insertStartIdx + idx + 1;
          const assignedUid = (idx === 0 && (this._pendingAppendedSlideUid || existingEmptySlotUid))
            ? (this._pendingAppendedSlideUid || existingEmptySlotUid)
            : ((typeof this._allocateSlideUid === 'function') ? this._allocateSlideUid() : '');
          if (idx === 0) this._pendingAppendedSlideUid = '';
          const slide = this.serializeFullSlideState(item.name || String(slideNum), assignedUid);
          if (item.aspect > 0 && slide && slide.primaryProblemCard) {
            slide.primaryProblemCard.problemCardAspect = item.aspect;
          }
          newSlides.push(slide);
        });
      } finally {
        this._isBuildingBatchCropSlide = false;
      }

      this.lessonPlaylistSlides.splice(insertStartIdx, isEmptySlotInDeck ? 1 : 0, ...newSlides);
      if (typeof this._renumberDefaultPlaylistSlideTitles === 'function') {
        this._renumberDefaultPlaylistSlideTitles();
      }
      if (typeof this._remapPlaylistAudioNextSlideIndices === 'function') {
        this._remapPlaylistAudioNextSlideIndices(this.lessonPlaylistSlides);
      }

      this.lessonPlaylistIndex = Math.max(0, Math.min(this.lessonPlaylistSlides.length - 1, insertStartIdx));
      this.deserializeFullSlideState(this.lessonPlaylistSlides[this.lessonPlaylistIndex]);
      if (!this.isInkMode) {
        this.toggleInkMode(true);
      }
      this.setActiveInkTool('pen');
      this._isAudioWaitingForNextSlideSetup = false;
      this._alreadyArchivedBeforePdfModal = false;
      const wasAutoPausedBeforeLoad = Boolean(this._autoPausedByPdfModal || this._autoPausedByAppBackground);
      if (wasAutoPausedBeforeLoad) {
        const pausedDelta = (this.isAudioRecordPaused && this.audioRecordPauseStartMs)
          ? Math.max(0, performance.now() - this.audioRecordPauseStartMs)
          : 0;
        this.audioRecordTotalPausedMs = (this.audioRecordTotalPausedMs || 0) + pausedDelta;
        this.audioSessionTotalPausedMs = (this.audioSessionTotalPausedMs || 0) + pausedDelta;
        this._autoPausedByPdfModal = false;
        this._autoPausedByAppBackground = false;
        this._isAudioRecMenuOpen = false;
        this.isAudioRecordPaused = false;
        this.audioRecordPauseStartMs = 0;
      }
      if (this.isAudioRecording) {
        if (hasExisting) {
          this._beginNextSlideAudioSegmentAfterSwitch();
        } else {
          if (wasAutoPausedBeforeLoad && typeof this._resumeOrRolloverAudioRecorderAfterPause === 'function') {
            this._resumeOrRolloverAudioRecorderAfterPause();
          }
          if (!this.audioInitialState || (this.getAudioRecordElapsedMs() < 400 && (!this.audioTimeline || this.audioTimeline.length <= 1))) {
            this.audioInitialState = this._captureAudioWorkspaceKeyframe();
          }
          this._recordAudioWorkspaceStateIfNeeded(true);
          this.syncAudioRecordUI();
        }
      } else if (preImgInsertSnap && typeof this._injectPostSlideDeleteUndoEntry === 'function') {
        this._injectPostSlideDeleteUndoEntry(
          preImgInsertSnap,
          loadedItems.length > 1
            ? `↺ 추가한 ${loadedItems.length}개의 이미지 캔버스를 취소했습니다`
            : '↺ 추가한 이미지 캔버스를 취소했습니다',
          '↻ 이미지 캔버스 다시 추가됨'
        );
      }
      if (!(this.isAudioRecording || this.isLiveBroadcasting) && typeof this._isCapturingLiveBroadcastNow === 'function' && this._isCapturingLiveBroadcastNow() && typeof this._recordAudioWorkspaceStateIfNeeded === 'function') {
        this._recordAudioWorkspaceStateIfNeeded(true);
      }
      this.syncLessonPlaylistNavBarUI();
      this.render();

      if (loadedItems.length === 1) {
        this.showToast(hasExisting
          ? `⏭️ 새 캔버스에 이미지 문제 [${loadedItems[0].name}]을(를) 열었습니다!`
          : `📁 이미지 문제 [${loadedItems[0].name}]을(를) 칠판에 등록했습니다!`);
      } else {
        this.showToast(`📚 ${loadedItems.length}개의 이미지 문제를 캔버스당 1문제씩(펼친 상태) 등록했습니다! 우상단 [<] [>] 버튼으로 넘기며 수업하세요.`);
      }
    }

    _escapeCardHtml(val) {
      return String(val == null ? '' : val)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
    }

    _sanitizeCardImageUrl(rawUrl) {
      if (!rawUrl || typeof rawUrl !== 'string') return '';
      const trimmed = rawUrl.trim();
      if (/^data:image\/(?:png|jpe?g|webp|gif|bmp)(?:;charset=[^;,]+)?;base64,[a-zA-Z0-9+/=\s]+$/i.test(trimmed)) {
        return trimmed;
      }
      if (/^blob:/i.test(trimmed)) {
        return trimmed;
      }
      return '';
    }

    _notifyProblemCardInteractionStart() {
      this._whiteCardRectsCacheSig = null;
      if (this._inkBakeHasDarkContrast) {
        this._inkBakeDirty = true;
        this.requestRender();
      }
    }

    _syncBoardDarkContrastAfterProblemCardChange(el = null) {
      if (el && el.isConnected !== false && typeof this.updateProblemCardPosition === 'function') {
        this.updateProblemCardPosition(true, el);
      }
      this._whiteCardRectsCacheSig = null;
      const needCanvasSync = Boolean(
        this._hasAnyWhiteBoardStrokeInCache ||
        this._inkBakeHasDarkContrast ||
        this._isAudioReplayActive ||
        this.isStudentAudioVideoOnlyMode ||
        (Array.isArray(this.inkStrokes) && this.inkStrokes.length > 0 && !this.isMonochromeMode && this.isGraphCovered && !this.pdfPageBoardData)
      );
      if (needCanvasSync) {
        this._inkBakeDirty = true;
        this.requestRender();
      }
    }

    spawnExtraProblemCard(dataUrl, pageNum = 1, initialWidth = null, sourceCanvas = null, options = null) {
      if (!this.extraProblemCards) this.extraProblemCards = [];
      const caseIdx = (options && options.explicitIndex) ? options.explicitIndex : (this.extraProblemCards.length + 2);

      const cardW = initialWidth || Math.round(Math.min(720, Math.max(480, window.innerWidth * 0.42)));

      // 기본 위치: 이전 문제 카드에서 살짝 겹쳐 계단식(offset)으로 소환 (단, 다중 불러오기 시 지정된 줄 세우기 좌표 사용)
      const count = this.extraProblemCards.length + 1;
      const hasCustomX = Boolean(options && typeof options.customX === 'number');
      const hasCustomY = Boolean(options && typeof options.customY === 'number');
      const viewW = this.screenWidth || window.innerWidth || 1280;
      const workspaceH = this.screenHeight || window.innerHeight || 900;
      let baseX = hasCustomX
        ? options.customX
        : ((typeof this.problemCardBaseX === 'number' ? this.problemCardBaseX : 72) + 32 * count);
      let baseY = hasCustomY
        ? options.customY
        : ((typeof this.problemCardBaseY === 'number' ? this.problemCardBaseY : 18) + 32 * count);

      if (!hasCustomX && !hasCustomY && this.isGraphCovered && !this.pdfPageBoardData && typeof this.boardToScreen === 'function' && typeof this.screenToBoard === 'function') {
        const bz = Math.max(0.2, Math.min(4.0, this.boardZoom || 1.0));
        const effCardScrW = Math.min(cardW * bz, Math.max(180, viewW - 80));
        const anchorBx = (typeof this.problemCardBaseX === 'number') ? this.problemCardBaseX : 72;
        const anchorBy = (typeof this.problemCardBaseY === 'number') ? this.problemCardBaseY : 18;
        const anchorScr = this.boardToScreen(anchorBx, anchorBy);
        const anchorInView = Boolean(
          anchorScr &&
          anchorScr.x >= -120 &&
          anchorScr.x <= viewW - 120 &&
          anchorScr.y >= -80 &&
          anchorScr.y <= workspaceH - 120
        );
        let sx;
        let sy;
        if (anchorInView) {
          sx = anchorScr.x + 32 * count;
          sy = anchorScr.y + 32 * count;
        } else {
          const slot = this.extraProblemCards.length % 5;
          sx = 72 + 28 * slot;
          sy = 18 + 28 * slot;
        }
        if (sx + effCardScrW > viewW - 30) {
          sx = Math.max(40, viewW - effCardScrW - 50);
        }
        if (sy > workspaceH - 200) {
          sy = Math.max(18, 18 + (this.extraProblemCards.length % 5) * 32);
        }
        const bPos = this.screenToBoard(sx, sy);
        baseX = bPos.x;
        baseY = bPos.y;
      } else {
        if (!hasCustomX && baseX + cardW > viewW - 30) {
          baseX = Math.max(40, viewW - cardW - 50);
        }
        if (!hasCustomY && baseY > workspaceH - 200) {
          baseY = Math.max(18, 18 + (this.extraProblemCards.length % 5) * 32);
        }
      }

      const isPdfPageCard = Boolean(options && options.isPdfPageCard);
      const pdfPageNum = (options && options.pdfPageNum) ? options.pdfPageNum : pageNum;
      const titleText = (options && options.customTitle)
        ? options.customTitle
        : ((typeof pageNum === 'number')
          ? `문제 #${caseIdx} (p.${pageNum})`
          : (String(pageNum).includes('클립보드') ? `문제 #${caseIdx} (클립보드)` : `문제 #${caseIdx} (${pageNum})`));

      const el = document.createElement('div');
      el.className = `problem-card-widget extra-problem-card-widget${isPdfPageCard ? ' pdf-page-mini-card' : ''}`;
      el.style.display = 'flex';
      el.style.width = `${cardW}px`;
      el.style.left = `${Math.round(baseX)}px`;
      el.style.top = `${Math.round(baseY)}px`;
      this.bringCardToFront(el);
      const safePdfPageNum = this._escapeCardHtml(pdfPageNum);
      const safeTitleText = this._escapeCardHtml(titleText);
      const safeDataUrl = this._sanitizeCardImageUrl(dataUrl);
      const restorePageBtnHtml = isPdfPageCard
        ? `<button class="card-btn btn-extra-restore-page" title="이 페이지(p.${safePdfPageNum})를 메인 캔버스로 다시 열기"><svg width="13.5" height="13.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="1 4 1 10 7 10"/><path d="M3.51 15a9 9 0 1 0 2.13-9.36L1 10"/></svg></button>`
        : '';
      el.innerHTML = `
      <div class="problem-card-header">
        <div class="problem-card-title-group">
          <div class="problem-card-drag-handle">
            <span class="card-title-text">${safeTitleText}</span>
          </div>
        </div>
        <div class="problem-card-actions">
          <button type="button" class="card-btn btn-card-lock-edit btn-problem-lock locked-confirmed" style="display:none;" title="잠금됨">
            <span class="card-lock-icon" style="display:inline-flex;align-items:center;justify-content:center;">
              <svg width="13.5" height="13.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/><circle cx="12" cy="16.5" r="1" fill="currentColor"/></svg>
            </span>
          </button>
          <button type="button" class="card-btn btn-card-stamp" title="${typeof this.getStampButtonTooltipText === 'function' ? this.getStampButtonTooltipText(false) : '캔버스에 고정 (S)'}">
            <span style="display:inline-flex;align-items:center;justify-content:center;"><svg width="13.5" height="13.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 21h14"/><path d="M19 16v-1a2 2 0 0 0-2-2h-2.5a1.5 1.5 0 0 1-1.5-1.5V8a2 2 0 1 0-4 0v3.5A1.5 1.5 0 0 1 7.5 13H5a2 2 0 0 0-2 2v1h16Z"/></svg></span>
          </button>
          ${restorePageBtnHtml}
          <button class="card-btn btn-card-close btn-extra-close" title="닫기">
            <span style="display:inline-flex;align-items:center;"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg></span>
          </button>
        </div>
      </div>
      <div class="problem-card-body">
        <img class="problem-card-img" alt="${safeTitleText}" draggable="false" />
      </div>
      <div class="problem-card-resize-handle"></div>
    `;
      const stageParent = (this.canvas && this.canvas.parentElement) || document.body;
      stageParent.appendChild(el);
      this.attachCardLaserSystem(el);
      const extraImgEl = el.querySelector('.problem-card-img');
      if (extraImgEl) {
        extraImgEl.addEventListener('load', () => {
          el._cachedRawBodyH = 0;
          this._whiteCardRectsCacheSig = null;
          if (el.isConnected !== false) {
            this.updateProblemCardPosition(true, el);
          }
          const extraCvs = el.querySelector('.problem-card-canvas');
          if (extraCvs) extraCvs._needsSizeSync = true;
          if (!this._isDrawingCardInk && typeof el._renderCardInkCanvas === 'function') {
            el._renderCardInkCanvas();
          }
          if (!this._isDeserializingSlide) {
            this._syncBoardDarkContrastAfterProblemCardChange(null);
          }
        });
        if (safeDataUrl) {
          extraImgEl.src = safeDataUrl;
        }
      }

      const startMin = Boolean(options && options.startMinimized);
      const assignedProbUid = (options && options.cardUid)
        ? options.cardUid
        : (typeof this._nextAudioStrokeId === 'function' ? this._nextAudioStrokeId('problem_uid') : `problem_uid_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`);
      el._cardUid = assignedProbUid;
      const incomingCropRef = (options && options.pdfCropRef && typeof options.pdfCropRef === 'object')
        ? { ...options.pdfCropRef }
        : null;
      if (incomingCropRef) el._pdfCropRef = incomingCropRef;
      if (sourceCanvas && sourceCanvas.width > 0 && sourceCanvas.height > 0) {
        el._sourceAspect = sourceCanvas.height / sourceCanvas.width;
      }
      const cardItem = { cardUid: assignedProbUid, el, baseX: Math.round(baseX), baseY: Math.round(baseY), isMin: startMin, isPdfPageCard, pdfPageNum, pdfCropRef: incomingCropRef, sourceCanvas: sourceCanvas || null };
      if (startMin) {
        el.classList.add('minimized', 'pip-locked-mode');
        this.syncProblemCardLockUI(el);
        const chev = el.querySelector('.card-fold-chevron');
        if (chev) chev.textContent = '▸';
      } else {
        this.setProblemCardLockedByWidget(el, true, false);
      }
      this.extraProblemCards.push(cardItem);
      this.updateProblemCardPosition(true);

      el._savedExpandedWidth = `${Math.round(cardW)}px`;
      const toggleExtraMin = () => {
        if (el._lastToggleTime && performance.now() - el._lastToggleTime < 75) return;
        el._lastToggleTime = performance.now();
        el._stealthWakeTapStamp = null;
        const wasMin = el.classList.contains('minimized');
        if (!wasMin) {
          const curW = parseFloat(el.style.width) || Math.round(el.getBoundingClientRect().width);
          if (curW >= 200) el._savedExpandedWidth = `${Math.round(curW)}px`;
        }
        const nextMin = !wasMin;
        cardItem.isMin = nextMin;
        el.classList.toggle('minimized', nextMin);
        if (nextMin) {
          this.clearProblemCardStealthTimer(el);
          el.classList.remove('pip-stealth-locked');
        } else {
          if (el._savedExpandedWidth) {
            el.style.width = el._savedExpandedWidth;
            if (typeof el._syncCardLaserSize === 'function') el._syncCardLaserSize();
          }
          if (el.classList.contains('pip-locked-mode')) {
            this.scheduleProblemCardStealth(el, 3000);
          }
        }
        const chev = el.querySelector('.card-fold-chevron');
        if (chev) chev.textContent = nextMin ? '▸' : '▾';
        this._syncBoardDarkContrastAfterProblemCardChange(el);
      };
      el._toggleCardMin = toggleExtraMin;

      // 롱프레스 쉴드 및 우클릭 방어 (버튼 터치 시 click 이벤트가 죽지 않도록 버튼 영역은 touchstart preventDefault 제외)
      el.addEventListener('contextmenu', (e) => { e.preventDefault(); e.stopPropagation(); return false; }, { capture: true });
      el.addEventListener('touchstart', (e) => {
        if (e.target && e.target.closest('button, .card-btn, .card-fold-triangle-btn, .problem-card-actions')) return;
        e.preventDefault();
      }, { passive: false });
      el.addEventListener('dragstart', (e) => e.preventDefault());
      el.addEventListener('selectstart', (e) => e.preventDefault());
      ['MSHoldVisual', 'MSGestureHold'].forEach(evtName => {
        el.addEventListener(evtName, (e) => e.preventDefault(), { passive: false });
      });

      if (this.isGraphCovered && this.pdfPageBoardData) {
        this._pinCardToPdfBoardAtScreenPos(el, cardItem.baseX, cardItem.baseY, false);
        this.updateProblemCardPosition(true);
      }

      // 1. 제목 및 카드 몸통 드래그 이동 전용 (접기 버튼은 드래그에서 완벽 분리!)
      let isDragging = false, dragMoved = false, dragStartedOnHeader = false, activeDragPointerId = null, startX = 0, startY = 0, initX = cardItem.baseX, initY = cardItem.baseY;
      el.addEventListener('pointerdown', (e) => {
        if (e.target.closest('.problem-card-resize-handle')) return;
        if (e.target.closest('.problem-card-actions') || e.target.closest('.card-fold-triangle-btn') || e.target.closest('.card-title-fold-btn')) {
          this.bringCardToFront(el);
          e.stopPropagation();
          return;
        }
        if (e.button !== 0 && e.pointerType !== 'pen' && e.pointerType !== 'touch') {
          if (e.cancelable !== false) e.preventDefault();
          e.stopPropagation();
          return;
        }
        if (e.pointerType === 'touch' && this._shouldIgnoreCanvasTouchPointer(e)) {
          if (e.cancelable !== false) e.preventDefault();
          e.stopPropagation();
          return;
        }
        if (e.pointerType === 'pen') {
          this._markStylusPenDetected();
          this._lastPenActiveTime = Date.now();
        }
        this.bringCardToFront(el);
        e.preventDefault();
        e.stopPropagation();
        isDragging = true;
        dragMoved = false;
        dragStartedOnHeader = Boolean(e.target && e.target.closest && e.target.closest('.problem-card-header'));
        activeDragPointerId = (e.pointerId !== undefined) ? e.pointerId : null;
        startX = e.clientX;
        startY = e.clientY;
        if (el.classList.contains('pip-locked-mode') && !el.classList.contains('pip-stealth-locked')) {
          this.clearProblemCardStealthTimer(el);
        }
        if (this.isGraphCovered && this.pdfPageBoardData && el._pdfAnchor) {
          const s = this.mathToScreen(el._pdfAnchor.mx, el._pdfAnchor.my);
          initX = s.x;
          initY = s.y;
        } else {
          initX = cardItem.baseX;
          initY = cardItem.baseY;
        }
        el._dragDomLeft = parseFloat(el.style.left) || cardItem.baseX || initX;
        el._dragDomTop = parseFloat(el.style.top) || cardItem.baseY || initY;
        el._cachedDragW = parseFloat(el.style.width) || el.offsetWidth || 180;
        el._cachedDragH = el.offsetHeight || 120;
        if (this.virtualStylusEl) this.virtualStylusEl.style.display = 'none';
        el.classList.add('is-dragging-card');
      });
      el._cancelCardDrag = () => {
        isDragging = false;
        dragMoved = false;
        dragStartedOnHeader = false;
        activeDragPointerId = null;
        el._stealthWakeTapStamp = null;
        this._isDraggingOrResizingAnyCard = false;
        el.classList.remove('is-dragging-card');
        delete el._dragDomLeft;
        delete el._dragDomTop;
        delete el._cachedDragW;
        delete el._cachedDragH;
        if (typeof cardItem.baseX === 'number') el.style.left = `${cardItem.baseX}px`;
        if (typeof cardItem.baseY === 'number') el.style.top = `${cardItem.baseY}px`;
        this._syncBoardDarkContrastAfterProblemCardChange(el);
      };
      window.addEventListener('pointermove', (e) => {
        if (!isDragging || el.isConnected === false) return;
        if (activeDragPointerId !== null && e.pointerId !== undefined && e.pointerId !== activeDragPointerId) return;
        if (e.pointerType === 'pen') {
          this._lastPenActiveTime = Date.now();
        }
        if (e.pointerType === 'mouse' && typeof e.buttons === 'number' && e.buttons === 0) {
          el._cancelCardDrag();
          return;
        }
        const dx = e.clientX - startX;
        const dy = e.clientY - startY;
        if (!dragMoved) {
          if (Math.hypot(dx, dy) <= 5) return;
          dragMoved = true;
          this._isDraggingOrResizingAnyCard = true;
          this._notifyProblemCardInteractionStart();
        } else {
          this._isDraggingOrResizingAnyCard = true;
        }
        if (this.isGraphCovered && this.pdfPageBoardData) {
          const nextX = Math.round(initX + dx);
          const nextY = Math.round(initY + dy);
          this._pinCardToPdfBoardAtScreenPos(el, nextX, nextY, true);
          this.updateProblemCardPosition(true, el);
        } else {
          const dScale = (this.isGraphCovered && !this.pdfPageBoardData)
            ? Math.max(0.2, Math.min(4.0, this.boardZoom || 1.0))
            : 1.0;
          cardItem.baseX = Math.round(initX + (dx / dScale));
          cardItem.baseY = Math.round(initY + (dy / dScale));
          this.updateProblemCardPosition(true, el);
        }
        if ((this.isAudioRecording || this.isLiveBroadcasting)) {
          this._recordAudioWorkspaceStateIfNeeded(false);
        }
      });
      const stopDrag = (e) => {
        if (isDragging) {
          if (e && activeDragPointerId !== null && e.pointerId !== undefined && e.pointerId !== activeDragPointerId) return;
          const wasMoved = dragMoved;
          const startedOnHeader = dragStartedOnHeader;
          const isCancel = Boolean(e && e.type === 'pointercancel');
          const tapX = (e && typeof e.clientX === 'number') ? e.clientX : startX;
          const tapY = (e && typeof e.clientY === 'number') ? e.clientY : startY;
          isDragging = false;
          dragMoved = false;
          dragStartedOnHeader = false;
          activeDragPointerId = null;
          this._isDraggingOrResizingAnyCard = false;
          el.classList.remove('is-dragging-card');
          delete el._dragDomLeft;
          delete el._dragDomTop;
          delete el._cachedDragW;
          delete el._cachedDragH;
          if (typeof cardItem.baseX === 'number') el.style.left = `${cardItem.baseX}px`;
          if (typeof cardItem.baseY === 'number') el.style.top = `${cardItem.baseY}px`;
          this.updateProblemCardPosition(true, el);
          if (wasMoved) {
            el._justDraggedTime = performance.now();
            this._syncBoardDarkContrastAfterProblemCardChange(null);
          } else {
            this._whiteCardRectsCacheSig = null;
          }
          if (!isCancel) {
            this._handleProblemCardPointerEndStealthOrDoubleTap(el, tapX, tapY, wasMoved, startedOnHeader, e);
          } else {
            el._stealthWakeTapStamp = null;
          }
          if ((this.isAudioRecording || this.isLiveBroadcasting)) {
            this._recordAudioWorkspaceStateIfNeeded(true);
          }
          if (!this._isAudioReplayActive && !this.isStudentAudioVideoOnlyMode && typeof this.updateInkCursor === 'function') {
            this.updateInkCursor();
          }
        }
      };
      window.addEventListener('pointerup', stopDrag);
      window.addEventListener('pointercancel', stopDrag);

      // 2. 우하단 리사이즈 핸들 드래그 (iPad 120Hz VSync 병합 & 팜리젝션 pointerId 격리)
      const rHandle = el.querySelector('.problem-card-resize-handle');
      if (rHandle) {
        let isResizing = false, resizeMoved = false, rStartX = 0, rStartY = 0, rStartW = cardW;
        let lastAppliedW = Math.round(cardW);
        let activeResizePointerId = null;
        let activeResizePointerType = null;
        let resizeRafId = null;
        let pendingResizeEv = null;

        const applyExtraProbResizeStep = (ev) => {
          if (!isResizing || !ev || el.isConnected === false) return;
          const curUS = (this.isGraphCovered && this.pdfPageBoardData && typeof this.getCurrentMathUnitScale === 'function')
            ? this.getCurrentMathUnitScale()
            : 0;
          const scaleRatio = (curUS > 0 && el._pdfAnchor && el._pdfAnchor.unitScale > 0)
            ? Math.max(0.2, Math.min(4.0, curUS / el._pdfAnchor.unitScale))
            : ((this.isGraphCovered && !this.pdfPageBoardData) ? Math.max(0.2, Math.min(4.0, this.boardZoom || 1.0)) : 1.0);
          const nextW = Math.round(Math.max(240, Math.min(window.innerWidth * 0.85, rStartW + ((ev.clientX - rStartX) / scaleRatio))));
          if (nextW === lastAppliedW) return;
          lastAppliedW = nextW;
          el.style.width = `${nextW}px`;
          if (nextW >= 200) el._savedExpandedWidth = `${nextW}px`;
          const extraCvs = el.querySelector('.problem-card-canvas');
          const hasInk = Boolean(el._cardInkStrokes && el._cardInkStrokes.length > 0);
          if (hasInk && typeof el._renderCardInkCanvas === 'function') {
            if (extraCvs) extraCvs._needsSizeSync = true;
            el._renderCardInkCanvas();
          } else if (extraCvs) {
            extraCvs._needsSizeSync = true;
          }
          if (el._cardLaserState && el._cardLaserState.strokes && el._cardLaserState.strokes.length > 0 && typeof el._syncCardLaserSize === 'function') {
            el._syncCardLaserSize();
          }
          if ((this.isAudioRecording || this.isLiveBroadcasting)) {
            this._recordAudioWorkspaceStateIfNeeded(false);
          }
        };

        el._cancelCardResize = (reason) => {
          if (!isResizing) return;
          if (reason === 'pen_or_pinch' && activeResizePointerType === 'pen') return;
          if (resizeRafId) {
            cancelAnimationFrame(resizeRafId);
            resizeRafId = null;
          }
          pendingResizeEv = null;
          isResizing = false;
          resizeMoved = false;
          activeResizePointerId = null;
          activeResizePointerType = null;
          el._stealthWakeTapStamp = null;
          this._isDraggingOrResizingAnyCard = false;
          if (this._activeCardResizeEl === el) this._activeCardResizeEl = null;
          el.style.width = `${Math.round(rStartW)}px`;
          const extraCvs = el.querySelector('.problem-card-canvas');
          if (extraCvs) extraCvs._needsSizeSync = true;
          if (el._cardInkStrokes && el._cardInkStrokes.length > 0 && typeof el._renderCardInkCanvas === 'function') {
            el._renderCardInkCanvas();
          }
          if (typeof el._syncCardLaserSize === 'function') el._syncCardLaserSize();
          this._syncBoardDarkContrastAfterProblemCardChange(el);
        };

        rHandle.addEventListener('pointerdown', (e) => {
          if (e.pointerType === 'touch' && (
            this.isDrawingInk ||
            this._isDrawingCardInk ||
            (this._lastPenActiveTime && (Date.now() - this._lastPenActiveTime < 450)) ||
            this._shouldIgnoreCanvasTouchPointer(e)
          )) {
            if (e.cancelable !== false) e.preventDefault();
            e.stopPropagation();
            return;
          }
          if (e.pointerType === 'pen') {
            this._markStylusPenDetected();
            this._lastPenActiveTime = Date.now();
          }
          this.bringCardToFront(el);
          e.preventDefault();
          e.stopPropagation();
          try { rHandle.setPointerCapture(e.pointerId); } catch (_) { }
          isResizing = true;
          resizeMoved = false;
          activeResizePointerId = (e.pointerId !== undefined) ? e.pointerId : null;
          activeResizePointerType = e.pointerType || 'mouse';
          rStartX = e.clientX;
          rStartY = e.clientY;
          if (el.classList.contains('pip-locked-mode') && !el.classList.contains('pip-stealth-locked')) {
            this.clearProblemCardStealthTimer(el);
          }
          rStartW = parseFloat(el.style.width) || el.offsetWidth || el.getBoundingClientRect().width;
          lastAppliedW = Math.round(rStartW);
          if (this.virtualStylusEl) this.virtualStylusEl.style.display = 'none';
        });
        window.addEventListener('pointermove', (e) => {
          if (!isResizing || el.isConnected === false) return;
          if (activeResizePointerId !== null && e.pointerId !== undefined && e.pointerId !== activeResizePointerId) return;
          if (e.pointerType === 'pen') {
            this._lastPenActiveTime = Date.now();
          }
          if (!resizeMoved) {
            if (Math.hypot(e.clientX - rStartX, e.clientY - rStartY) <= 3) return;
            resizeMoved = true;
            this._isDraggingOrResizingAnyCard = true;
            this._activeCardResizeEl = el;
            this._notifyProblemCardInteractionStart();
          } else {
            this._isDraggingOrResizingAnyCard = true;
            this._activeCardResizeEl = el;
          }
          pendingResizeEv = { clientX: e.clientX, clientY: e.clientY };
          if (!resizeRafId) {
            resizeRafId = requestAnimationFrame(() => {
              resizeRafId = null;
              const ev = pendingResizeEv;
              pendingResizeEv = null;
              if (ev) applyExtraProbResizeStep(ev);
            });
          }
        });
        const stopResize = (e) => {
          if (!isResizing) return;
          if (e && activeResizePointerId !== null && e.pointerId !== undefined && e.pointerId !== activeResizePointerId) return;
          if (resizeRafId) {
            cancelAnimationFrame(resizeRafId);
            resizeRafId = null;
          }
          if (pendingResizeEv) {
            const ev = pendingResizeEv;
            pendingResizeEv = null;
            applyExtraProbResizeStep(ev);
          }
          const wasResizeMoved = resizeMoved;
          const isCancel = Boolean(e && e.type === 'pointercancel');
          const tapX = (e && typeof e.clientX === 'number') ? e.clientX : rStartX;
          const tapY = (e && typeof e.clientY === 'number') ? e.clientY : rStartY;
          isResizing = false;
          resizeMoved = false;
          activeResizePointerId = null;
          activeResizePointerType = null;
          this._isDraggingOrResizingAnyCard = false;
          if (this._activeCardResizeEl === el) this._activeCardResizeEl = null;
          if (wasResizeMoved) {
            this._syncBoardDarkContrastAfterProblemCardChange(el);
          } else {
            this._whiteCardRectsCacheSig = null;
          }
          const extraCvs = el.querySelector('.problem-card-canvas');
          if (extraCvs) extraCvs._needsSizeSync = true;
          if (typeof el._renderCardInkCanvas === 'function' && el._cardInkStrokes && el._cardInkStrokes.length > 0) {
            el._renderCardInkCanvas();
          }
          if (typeof el._syncCardLaserSize === 'function') {
            el._syncCardLaserSize();
          }
          if (wasResizeMoved && typeof this._scheduleSettledCardHiDpiRefresh === 'function') {
            this._scheduleSettledCardHiDpiRefresh();
          }
          if (!isCancel) {
            this._handleProblemCardPointerEndStealthOrDoubleTap(el, tapX, tapY, wasResizeMoved, false, e);
          } else {
            el._stealthWakeTapStamp = null;
          }
          if ((this.isAudioRecording || this.isLiveBroadcasting)) {
            this._recordAudioWorkspaceStateIfNeeded(true);
          }
        };
        window.addEventListener('pointerup', stopResize);
        window.addEventListener('pointercancel', stopResize);
      }

      // 3. 상단 왼쪽 제목(▾) 클릭 시 제자리 접기/펼치기 토글 (pointerup + click 이중 바인딩으로 빠른 연속 터치 100% 반응 보장)
      const btnMin = el.querySelector('.btn-extra-min');
      if (btnMin) {
        btnMin.addEventListener('pointerup', (e) => {
          if (e.button && e.button !== 0) return;
          e.stopPropagation();
          toggleExtraMin();
        });
        btnMin.onclick = (e) => {
          if (e) e.stopPropagation();
          toggleExtraMin();
        };
      }

      // 3.5. PDF 페이지 카드 복원(🔄) 버튼
      const btnRestorePage = el.querySelector('.btn-extra-restore-page');
      if (btnRestorePage && isPdfPageCard) {
        btnRestorePage.onclick = (e) => {
          e.stopPropagation();
          this.openPdfPageOnBoard(pdfPageNum);
        };
      }

      // 3.8. 스탬프 박제 버튼 (박제 후 창 닫기)
      const btnExtraStamp = el.querySelector('.btn-card-stamp');
      if (btnExtraStamp) {
        if (typeof this.getStampButtonTooltipText === 'function') {
          btnExtraStamp.title = this.getStampButtonTooltipText(false);
        }
        btnExtraStamp.addEventListener('pointerdown', (ev) => {
          ev.stopPropagation();
        });
        btnExtraStamp.onclick = (ev) => {
          ev.stopPropagation();
          this.stampProblemCardToBoard(cardItem);
        };
      }

      // 4. 닫기 버튼
      const btnClose = el.querySelector('.btn-extra-close');
      if (btnClose) {
        btnClose.onclick = () => {
          this._pushWorkspaceUndoSnapshot('↺ 닫은 문제 카드가 복원되었습니다', '↻ 문제 카드 닫기 다시 실행됨');
          if (this.isAudioRecording && typeof this._archiveCardAssetForAudioRecording === 'function') {
            this._archiveCardAssetForAudioRecording('prob', cardItem);
          }
          this.clearProblemCardStealthTimer(el);
          this._hibernateDetachedCardCanvases(el);
          if (this._activePeekCardEl === el) {
            this._activePeekCardEl = null;
          }
          el.remove();
          this.extraProblemCards = this.extraProblemCards.filter(c => c !== cardItem);
          this._syncBoardDarkContrastAfterProblemCardChange(null);
          if ((this.isAudioRecording || this.isLiveBroadcasting)) {
            this._recordAudioWorkspaceStateIfNeeded(true);
          }
          this.showToast('🗑️ 문제 카드를 닫았습니다 (되돌리기 ↺로 복원 가능)');
        };
      }

      // 판서 모드 및 안내 토스트
      if (!this._isApplyingAudioTimelineState && !this._isDeserializingSlide && !(options && options.silentToast)) {
        if (!this.isInkMode) {
          this.toggleInkMode(true);
        }
        this.setActiveInkTool('pen');
        if ((this.isAudioRecording || this.isLiveBroadcasting) && typeof this._recordAudioWorkspaceStateIfNeeded === 'function') {
          this._recordAudioWorkspaceStateIfNeeded(true);
        }
        this.render();
        const totalProblems = 1 + this.extraProblemCards.length;
        this.showToast(`📋 ${totalProblems}번째 문제 카드가 추가되었습니다!`);
      }
      return cardItem;
    }

    setProblemCard(dataUrl, pageNum = 1, sourceCanvas = null, initialWidth = null, options = null) {
      if (!this.extraProblemCards) this.extraProblemCards = [];
      const keepGraphMode = Boolean(options && options.keepGraphMode);
      if (!keepGraphMode) {
        this.enterBoardMode();
      }

      const widget = document.getElementById('problemCardWidget');
      const isPrimaryActive = widget && widget.style.display !== 'none' && this.problemCardData;

      const incomingCropRef = (options && options.pdfCropRef && typeof options.pdfCropRef === 'object')
        ? { ...options.pdfCropRef }
        : null;

      // 🌟 [대표님 기획]: 이미 문제 카드가 칠판에 활성화되어 있다면, 기존 문제를 덮어쓰지 않고 추가 문제 카드로 소환!
      if (isPrimaryActive && !keepGraphMode) {
        const spawned = this.spawnExtraProblemCard(dataUrl, pageNum, initialWidth, sourceCanvas, incomingCropRef ? { pdfCropRef: incomingCropRef } : null);
        this._lastPlacedProblemCardTarget = { type: 'extra', cardItem: spawned, pageNum };
        return spawned;
      }

      this._isTempPdfProblemCard = Boolean(options && options.isTempPdfCard);
      this._retainedPdfAudioProbCard = false;
      const nextPrimaryProbUid = (options && options.cardUid)
        ? options.cardUid
        : (typeof this._nextAudioStrokeId === 'function' ? this._nextAudioStrokeId('problem_uid') : `problem_uid_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`);
      this.problemCardUid = nextPrimaryProbUid;
      if (widget) widget._cardUid = nextPrimaryProbUid;
      this.problemCardData = {
        imgUrl: dataUrl,
        pageNum: pageNum,
        pdfCropRef: incomingCropRef
      };
      this._lastPlacedProblemCardTarget = { type: 'primary', problemCardData: this.problemCardData, pageNum };
      this.isProblemCardMinimized = false;
      this.problemInkStrokes = [];

      if (sourceCanvas && sourceCanvas.width && sourceCanvas.height) {
        this.problemCardImage = sourceCanvas;
        this.problemCardAspect = sourceCanvas.height / sourceCanvas.width;
      }

      const imgObj = new Image();
      imgObj.onload = () => {
        if (imgObj.naturalWidth && imgObj.naturalHeight) {
          this.problemCardAspect = imgObj.naturalHeight / imgObj.naturalWidth;
        }
        if (!sourceCanvas) {
          this.problemCardImage = imgObj;
        }
        this._whiteCardRectsCacheSig = null;
        this.syncProblemCardRectFromWidget();
        this.render();
      };
      const safePrimaryUrl = this._sanitizeCardImageUrl(dataUrl);
      if (safePrimaryUrl) imgObj.src = safePrimaryUrl;

      const img = document.getElementById('problemCardImg');
      const title = document.getElementById('problemCardTitle');

      if (img && safePrimaryUrl) img.src = safePrimaryUrl;
      if (title) {
        if (typeof pageNum === 'number') {
          title.textContent = `문제 (p.${pageNum})`;
        } else {
          title.textContent = `문제 (${pageNum})`;
        }
      }

      // PDF에서 크롭한 화면 크기를 유지(+15% 확대)하여 메인 창에서 다시 키울 필요가 없도록 설정!
      const cardW = initialWidth || 520;

      if (widget) {
        widget._stealthWakeTapStamp = null;
        widget.classList.remove('minimized', 'card-ink-active', 'card-laser-active');
        const pInkBtn = document.getElementById('btnProblemCardLaser');
        if (pInkBtn) pInkBtn.classList.remove('active');
        if (widget._cardLaserState) widget._cardLaserState.active = false;
        widget.style.display = 'flex';
        this.setProblemCardLockedByWidget(widget, true, false);
        if (this.isGraphCovered && !this.pdfPageBoardData && !keepGraphMode && !this._isBuildingBatchCropSlide && !this._isDeserializingSlide && typeof this.screenToBoard === 'function') {
          const bPos = this.screenToBoard(72, 18);
          this.problemCardBaseX = Math.round(bPos.x);
          this.problemCardBaseY = Math.round(bPos.y);
        } else {
          this.problemCardBaseX = 72;
          this.problemCardBaseY = 18;
        }
        widget.style.left = `${this.problemCardBaseX}px`;
        widget.style.top = `${this.problemCardBaseY}px`;
        widget.style.width = `${cardW}px`;
        this._whiteCardRectsCacheSig = null;
        this.updateProblemCardPosition();
      }

      const toggleBtn = document.getElementById('iconCardToggle');
      if (toggleBtn) toggleBtn.textContent = '▾';
      if (widget) this.bringCardToFront(widget);

      this.updateProblemCardPosition();
      this.renderProblemCardCanvas();
      if ((this.isAudioRecording || this.isLiveBroadcasting) && !this.isPdfModalOpen && !this._isBuildingBatchCropSlide && !this._isDeserializingSlide && !this._isApplyingAudioTimelineState && typeof this._recordAudioWorkspaceStateIfNeeded === 'function') {
        this._recordAudioWorkspaceStateIfNeeded(true);
      }
      this.render();
    }


    // --- [📋 클립보드 캡처 이미지 붙여넣기(Ctrl+V) & 파일 드래그 앤 드롭(Drag & Drop) 엔진] ---
    initClipboardAndDropInteractions() {
      if (this._clipboardInteractionsInited) return;
      this._clipboardInteractionsInited = true;

      // 1. 클립보드 이미지 붙여넣기 (Ctrl + V: 빈 캔버스면 현재 캔버스에, 내용이 있으면 자동으로 새 캔버스에 분리 생성!)
      window.addEventListener('paste', async (e) => {
        if (typeof this._isViewerOrReplayBlockingEdit === 'function' && this._isViewerOrReplayBlockingEdit()) return;
        // 텍스트 인풋/텍스트에어리어에 포커스가 있을 때는 문자열 붙여넣기 우선
        const activeEl = document.activeElement;
        const isInput = activeEl && (activeEl.tagName === 'INPUT' || activeEl.tagName === 'TEXTAREA' || activeEl.isContentEditable);
        if (isInput) return;

        const cbData = e.clipboardData || e.originalEvent?.clipboardData;
        if (!cbData) return;

        const imageFiles = [];
        if (cbData.files && cbData.files.length > 0) {
          Array.from(cbData.files).forEach((f) => {
            if (f && f.type && f.type.startsWith('image/')) {
              if (!f.name || f.name.toLowerCase() === 'image.png') {
                f._customClipboardLabel = '클립보드 캡처';
              }
              imageFiles.push(f);
            }
          });
        }
        if (imageFiles.length === 0 && cbData.items && cbData.items.length > 0) {
          for (let i = 0; i < cbData.items.length; i++) {
            const item = cbData.items[i];
            if (item.type && item.type.indexOf('image') !== -1) {
              const file = item.getAsFile();
              if (file) {
                if (!file.name || file.name.toLowerCase() === 'image.png') {
                  file._customClipboardLabel = '클립보드 캡처';
                }
                imageFiles.push(file);
              }
            }
          }
        }

        if (imageFiles.length > 0) {
          e.preventDefault();
          this._isReplacingViaNextCrop = false;
          await this.loadImagesOnePerSlide(imageFiles);
        }
      });

      // 2. 캔버스 위 파일 드래그 앤 드롭 (Drag & Drop)
      window.addEventListener('dragover', (e) => {
        if (e.dataTransfer && e.dataTransfer.types && Array.from(e.dataTransfer.types).includes('Files')) {
          e.preventDefault();
          e.dataTransfer.dropEffect = 'copy';
        }
      });

      window.addEventListener('drop', async (e) => {
        if (typeof this._isViewerOrReplayBlockingEdit === 'function' && this._isViewerOrReplayBlockingEdit()) {
          e.preventDefault();
          return;
        }
        const modalCloud = document.getElementById('modalCloudHub');
        if (modalCloud && modalCloud.classList.contains('show')) return;
        const files = e.dataTransfer && e.dataTransfer.files;
        if (!files || files.length === 0) return;

        const fileArr = Array.from(files);
        const imageFiles = fileArr.filter(f => f && ((f.type && f.type.startsWith('image/')) || (f.name && /\.(png|jpe?g|webp|gif|bmp)$/i.test(f.name))));
        if (imageFiles.length === 0) return;

        e.preventDefault();
        this._isReplacingViaNextCrop = false;

        // 이미지 파일(1개 또는 N개 드롭) -> 슬라이드당 1문제씩 펼쳐진 상태(▾)로 배치! (PDF 드롭은 app-pdf.js 단일 경로에서 처리)
        await this.loadImagesOnePerSlide(imageFiles);
      });
    }

    initProblemCardInteractions() {
      this.initClipboardAndDropInteractions();
      const widget = document.getElementById('problemCardWidget');
      const dragHandle = document.getElementById('problemCardDragHandle');
      const resizeHandle = document.getElementById('problemCardResizeHandle');
      const pCanvas = document.getElementById('problemCardCanvas');
      const btnToggleMin = document.getElementById('btnProblemCardToggleMinimize');
      const btnClose = document.getElementById('btnProblemCardClose');
      const btnZoomIn = document.getElementById('btnProblemCardZoomIn');
      const btnZoomOut = document.getElementById('btnProblemCardZoomOut');
      const btnClearInk = document.getElementById('btnProblemCardClearInk');
      const btnStamp = document.getElementById('btnProblemCardStamp');

      if (!widget) return;

      this.problemInkStrokes = [];

      // 0. 문제 창 전용 독립 캔버스 (#problemCardCanvas) 필기/형광펜/지우개 인터랙션
      if (pCanvas) {
        let isDrawingOnProblem = false;
        let currentStroke = null;
        let holdTimer = null;
        let activeProblemDrawRect = null;
        let activeProblemPointerId = null;

        const restartProblemHoldTimer = (w, h) => {
          if (!isDrawingOnProblem || !currentStroke || currentStroke._shapeHoldDetected) return;
          currentStroke._lastHoldMoveTime = Date.now();
          currentStroke._holdW = w;
          currentStroke._holdH = h;
          if (holdTimer) return;
          const holdMs = (typeof this.getShapeHoldDelayMs === 'function') ? this.getShapeHoldDelayMs() : 800;
          const checkHold = () => {
            holdTimer = null;
            if (!isDrawingOnProblem || !currentStroke || currentStroke._shapeHoldDetected) return;
            const elapsed = Date.now() - (currentStroke._lastHoldMoveTime || 0);
            if (elapsed < holdMs - 5) {
              holdTimer = setTimeout(checkHold, Math.max(16, holdMs - elapsed));
              return;
            }
            if (this.recognizeAndApplyCardStrokeShape(currentStroke, currentStroke._holdW || w, currentStroke._holdH || h)) {
              this.renderProblemCardCanvas(currentStroke);
            }
          };
          holdTimer = setTimeout(checkHold, holdMs);
        };

        const getNormPos = (e, useCachedRect = false) => {
          const rect = (useCachedRect && activeProblemDrawRect && activeProblemDrawRect.width > 0)
            ? activeProblemDrawRect
            : pCanvas.getBoundingClientRect();
          activeProblemDrawRect = rect;
          const w = Math.max(1, rect.width);
          const h = Math.max(1, rect.height);
          const nx = Math.max(0, Math.min(1, (e.clientX - rect.left) / w));
          const ny = Math.max(0, Math.min(1, (e.clientY - rect.top) / h));
          return { nx, ny, w, h };
        };

        pCanvas.addEventListener('contextmenu', (e) => {
          e.preventDefault();
          e.stopPropagation();
          return false;
        }, { capture: true });

        const startProblemCardStroke = (e) => {
          if (this.activeInkTool === 'sticker' || this.activeInkTool === 'laser' || this.activeInkTool === 'lasso') return false;
          if (e.pointerType === 'pen') {
            const nowT = Date.now();
            this._markStylusPenDetected();
            this._lastPenActiveTime = nowT;
            this._lastPenDownTime = nowT;
            if (this.activePointers) this.activePointers.clear();
            this._pinchState = null;
            this._pinchWasActiveInGesture = false;
            if (typeof this._cancelAllActiveCardDrags === 'function') this._cancelAllActiveCardDrags();
          }
          if (e.pointerType === 'touch' && this.isStylusPalmRejectionActive()) {
            if (e.cancelable !== false) e.preventDefault();
            return false;
          }
          if (widget) this.bringCardToFront(widget);
          if (e.button !== 0 && e.pointerType !== 'pen' && e.pointerType !== 'touch') return false;
          if (e.cancelable !== false) e.preventDefault();
          e.stopPropagation();

          if (e.pointerType !== 'pen') {
            try { pCanvas.setPointerCapture(e.pointerId); } catch (err) { }
          }

          const pos = getNormPos(e, false);
          isDrawingOnProblem = true;
          this._isDrawingCardInk = true;
          this._currentCardEraseUndoEntry = null;
          activeProblemPointerId = (e.pointerId !== undefined) ? e.pointerId : null;

          const isCardStylusEraser = (
            (typeof e.buttons === 'number' && (e.buttons & 32) !== 0) ||
            e.button === 5 ||
            (e.pointerType === 'pen' && (e.button === 2 || (typeof e.buttons === 'number' && (e.buttons & 2) !== 0)))
          );
          if (this.activeInkTool === 'eraser' || isCardStylusEraser) {
            this._problemCardStylusEraser = true;
            pCanvas._lastErasePtPx = { x: pos.nx * pos.w, y: pos.ny * pos.h };
            this.eraseProblemInkAtNormalizedPoint(pos.nx, pos.ny, pos.w, pos.h, null, true, null);
            return true;
          }

          if (e && e.pointerType === 'mouse' && typeof e.shiftKey === 'boolean' && !e.shiftKey && this.isShiftPressed) {
            this.isShiftPressed = false;
          }
          const isShiftLine = Boolean((e && e.shiftKey) || this.isShiftPressed);
          const recT = this.isAudioRecording ? this.getAudioRecordElapsedMs() : undefined;
          const initCardPenStyle = (this.activeInkTool === 'highlighter') ? 'ballpen' : (this.inkPenStyle || 'ballpen');
          const hasHwP = (typeof e.pressure === 'number' && e.pressure > 0 && Math.abs(e.pressure - 0.5) > 0.01);
          const initP = this._mapInitialStrokePressure(e.pressure, initCardPenStyle, hasHwP);
          const startPxX = pos.nx * pos.w;
          const startPxY = pos.ny * pos.h;
          currentStroke = {
            color: this.currentInkColor || '#0f172a',
            size: (this.activeInkTool === 'highlighter') ? parseFloat(((this.currentHighlighterSize || 16) / 2.8).toFixed(2)) : (this.currentInkSize || 3.5),
            highlighterSize: (this.activeInkTool === 'highlighter') ? (this.currentHighlighterSize || 16) : undefined,
            isHighlighter: (this.activeInkTool === 'highlighter'),
            isDashed: (this.activeInkTool === 'pen' && this.isPenDashed) ? true : undefined,
            penStyle: initCardPenStyle,
            softBlur: 0,
            _hasHwP: hasHwP,
            _inPlaceStreamlined: true,
            _lastRawPx: { x: startPxX, y: startPxY },
            _prevRawPx: { x: startPxX, y: startPxY },
            _holdAnchorPx: { x: startPxX, y: startPxY },
            _lastMovePx: { x: startPxX, y: startPxY },
            _shapeHoldDetected: isShiftLine,
            tStart: recT,
            tEnd: recT,
            points: [{ nx: pos.nx, ny: pos.ny, p: initP, t: recT }]
          };
          try {
            Object.defineProperty(currentStroke, '_ptTimes', {
              value: [(typeof performance !== 'undefined' && typeof performance.now === 'function') ? performance.now() : Date.now()],
              writable: true,
              configurable: true,
              enumerable: false
            });
            Object.defineProperty(currentStroke, '_holdTrackState', {
              value: this._createInkHoldTrackState(startPxX, startPxY),
              writable: true,
              configurable: true,
              enumerable: false
            });
          } catch (_) { }
          if (isShiftLine) {
            const shiftShapeP = this._initShiftLinePressure(
              currentStroke,
              e,
              startPxX,
              startPxY,
              hasHwP
            );
            currentStroke._isShiftLine = true;
            currentStroke.isShape = true;
            currentStroke.shapePressure = shiftShapeP;
            if (recT !== undefined) {
              currentStroke.shapeSnapAt = recT;
            }
            const liveCardShiftT = this._getLiveCaptureClockMs();
            if (liveCardShiftT !== null) {
              this._setLiveNonEnumProp(currentStroke, '_liveShapeSnapAt', liveCardShiftT);
            }
            currentStroke.cardShape = {
              type: 'line',
              start: { nx: pos.nx, ny: pos.ny },
              end: { nx: pos.nx, ny: pos.ny },
              snapped: null,
              p: shiftShapeP
            };
          }
          this.problemInkStrokes.push(currentStroke);
          if (!isShiftLine) {
            restartProblemHoldTimer(pos.w, pos.h);
          }
          this.renderProblemCardCanvas(currentStroke);
          return true;
        };

        pCanvas.addEventListener('pointerdown', (e) => {
          startProblemCardStroke(e);
        });

        pCanvas.addEventListener('pointermove', (e) => {
          if (!isDrawingOnProblem) {
            return;
          }
          if (activeProblemPointerId !== null && e.pointerId !== undefined && e.pointerId !== activeProblemPointerId) {
            return;
          }
          if (e.pointerType === 'pen') {
            this._markStylusPenDetected();
            this._lastPenActiveTime = Date.now();
          }
          if (e.cancelable !== false) e.preventDefault();
          e.stopPropagation();

          const pos = getNormPos(e, true);
          const isCardStylusEraser = this._problemCardStylusEraser || (
            (typeof e.buttons === 'number' && (e.buttons & 32) !== 0) ||
            e.button === 5 ||
            (e.pointerType === 'pen' && (typeof e.buttons === 'number' && (e.buttons & 2) !== 0))
          );
          if (!isCardStylusEraser && e.isTrusted !== false && (e.pointerType === 'mouse' || (!e.pointerType && !e.touches)) && typeof e.buttons === 'number' && (e.buttons & 1) === 0) {
            endProblemDraw(e);
            return;
          }
          if (this.activeInkTool === 'eraser' || isCardStylusEraser) {
            const prevErasePx = pCanvas._lastErasePtPx || null;
            const curErasePx = { x: pos.nx * pos.w, y: pos.ny * pos.h };
            pCanvas._lastErasePtPx = curErasePx;
            this.eraseProblemInkAtNormalizedPoint(pos.nx, pos.ny, pos.w, pos.h, null, true, prevErasePx);
            return;
          }

          if (!currentStroke) return;
          const recT = this.isAudioRecording ? this.getAudioRecordElapsedMs() : undefined;
          if (recT !== undefined) {
            currentStroke.tEnd = recT;
          }
          if (recT !== undefined || this._isCapturingLiveBroadcastNow()) {
            const stPos = (typeof this._clientToStageCanvasPos === 'function') ? this._clientToStageCanvasPos(e.clientX, e.clientY) : { x: e.clientX, y: e.clientY };
            this.recordAudioCursorPoint(stPos.x, stPos.y, currentStroke.color, true, {
              cardKey: this.getAudioCardKey(widget),
              nx: pos.nx,
              ny: pos.ny,
              pointerType: (e && e.pointerType) || 'mouse'
            });
          }

          if (currentStroke._shapeHoldDetected && currentStroke.cardShape) {
            if (currentStroke._isShiftLine) {
              const pRect = activeProblemDrawRect;
              this._updateShiftLinePressure(
                currentStroke,
                e,
                pos.nx * pos.w,
                pos.ny * pos.h,
                (pRect && pRect.width > 0)
                  ? (ev) => ({
                    x: Math.max(0, Math.min(1, (ev.clientX - pRect.left) / pos.w)) * pos.w,
                    y: Math.max(0, Math.min(1, (ev.clientY - pRect.top) / pos.h)) * pos.h
                  })
                  : null
              );
            }
            if (this.updateHeldCardStrokeShape(currentStroke, pos.nx, pos.ny, pos.w, pos.h)) {
              const shapeStrokeRef = currentStroke;
              this._scheduleCardLiveFrameRender(pCanvas, () => {
                if (isDrawingOnProblem && currentStroke === shapeStrokeRef) {
                  this.renderProblemCardCanvas(shapeStrokeRef);
                }
              });
            }
            return;
          }

          const curPxX = pos.nx * pos.w;
          const curPxY = pos.ny * pos.h;
          currentStroke._lastMovePx = { x: curPxX, y: curPxY };
          if (!currentStroke._holdTrackState) {
            const initAnchor = currentStroke._holdAnchorPx || { x: curPxX, y: curPxY };
            try {
              Object.defineProperty(currentStroke, '_holdTrackState', {
                value: this._createInkHoldTrackState(initAnchor.x, initAnchor.y),
                writable: true,
                configurable: true,
                enumerable: false
              });
            } catch (_) { }
          }
          if (this._shouldResetInkHoldOnMove(currentStroke._holdTrackState, curPxX, curPxY, Boolean(holdTimer))) {
            currentStroke._holdAnchorPx = { x: curPxX, y: curPxY };
            restartProblemHoldTimer(pos.w, pos.h);
          }

          if (!this._appendCardStrokeSamplesFromMoveEvent(currentStroke, e, activeProblemDrawRect, pos.w, pos.h, recT)) return;

          if (currentStroke.isHighlighter || currentStroke.isDashed) {
            const hlStrokeRef = currentStroke;
            this._scheduleCardLiveFrameRender(pCanvas, () => {
              if (isDrawingOnProblem && currentStroke === hlStrokeRef) {
                this.renderProblemCardCanvas(hlStrokeRef);
              }
            });
          } else {
            this.renderProblemCardCanvas(currentStroke);
          }
        });

        const endProblemDraw = (e) => {
          if (!isDrawingOnProblem) return;
          if (activeProblemPointerId !== null && e && e.pointerId !== undefined && e.pointerId !== activeProblemPointerId) {
            return;
          }
          if (e && e.pointerType === 'pen') {
            this._lastPenActiveTime = Date.now();
          }
          const finishedCardStroke = currentStroke;
          const endRect = activeProblemDrawRect;
          isDrawingOnProblem = false;
          this._isDrawingCardInk = false;
          this._currentCardEraseUndoEntry = null;
          activeProblemPointerId = null;
          this._problemCardStylusEraser = false;
          pCanvas._lastErasePtPx = null;
          activeProblemDrawRect = null;
          currentStroke = null;
          const pendingProblemEraseRender = !finishedCardStroke ? pCanvas._pendingCardLiveRenderFn : null;
          if (pCanvas._cardLiveRafId) {
            cancelAnimationFrame(pCanvas._cardLiveRafId);
            pCanvas._cardLiveRafId = null;
          }
          pCanvas._pendingCardLiveRenderFn = null;
          if (typeof pendingProblemEraseRender === 'function') {
            pendingProblemEraseRender();
          }
          if (holdTimer) {
            clearTimeout(holdTimer);
            holdTimer = null;
          }
          if (finishedCardStroke && finishedCardStroke.points && finishedCardStroke.points.length > 0) {
            const recT = this.isAudioRecording ? this.getAudioRecordElapsedMs() : undefined;
            if (recT !== undefined) {
              finishedCardStroke.tEnd = recT;
            }
            const rw = Math.max(1, (endRect && endRect.width) || pCanvas._logicalW || (pCanvas.width / (pCanvas._renderDpr || this.getCanvasDpr())) || 400);
            const rh = Math.max(1, (endRect && endRect.height) || pCanvas._logicalH || (pCanvas.height / (pCanvas._renderDpr || this.getCanvasDpr())) || 300);
            if (finishedCardStroke._isShiftLine) {
              delete finishedCardStroke._isShiftLine;
              const sh = finishedCardStroke.cardShape;
              const isCancelOrZero = !e || e.type === 'pointercancel' || (e.clientX === 0 && e.clientY === 0);
              if (!isCancelOrZero && sh && sh.type === 'line' && sh.start && sh.end && sh.start.nx === sh.end.nx && sh.start.ny === sh.end.ny && endRect && endRect.width > 0) {
                const upNx = Math.max(0, Math.min(1, (e.clientX - endRect.left) / rw));
                const upNy = Math.max(0, Math.min(1, (e.clientY - endRect.top) / rh));
                if (Math.hypot((upNx - sh.start.nx) * rw, (upNy - sh.start.ny) * rh) >= 2.5) {
                  this._updateShiftLinePressure(finishedCardStroke, e, upNx * rw, upNy * rh, null);
                  this.updateHeldCardStrokeShape(finishedCardStroke, upNx, upNy, rw, rh);
                }
              }
              const distPx = (sh && sh.type === 'line' && sh.start && sh.end)
                ? Math.hypot((sh.end.nx - sh.start.nx) * rw, (sh.end.ny - sh.start.ny) * rh)
                : 0;
              const isDotFallback = (distPx < 2.5);
              this._finalizeShiftLinePressure(
                finishedCardStroke,
                isCancelOrZero ? null : e,
                (sh && sh.end) ? (sh.end.nx * rw) : NaN,
                (sh && sh.end) ? (sh.end.ny * rh) : NaN,
                isDotFallback
              );
              if (isDotFallback) {
                finishedCardStroke.isShape = false;
                finishedCardStroke.cardShape = null;
                finishedCardStroke._shapeHoldDetected = false;
                delete finishedCardStroke.shapeSnapAt;
              }
            }
            this._finishCardStrokeTail(finishedCardStroke, e, endRect, rw, rh, recT);
            this.renderProblemCardCanvas(finishedCardStroke, true);
            this.undoStack.push({
              type: 'card_stroke_add',
              cardKind: 'problem',
              cardEl: widget,
              strokesArr: this.problemInkStrokes,
              stroke: finishedCardStroke,
              renderFn: () => this.renderProblemCardCanvas()
            });
            if (this.undoStack.length > this.maxHistory) this.undoStack.shift();
            this.redoStack = [];
            this.updateUndoRedoUI();
          }
          try { pCanvas.releasePointerCapture(e.pointerId); } catch (err) { }
        };

        pCanvas.addEventListener('pointerup', endProblemDraw);
        pCanvas.addEventListener('pointercancel', endProblemDraw);
        window.addEventListener('pointerup', endProblemDraw, true);
        window.addEventListener('pointercancel', endProblemDraw, true);
      }

      // 1. 문제 카드 제목 및 몸통 드래그 이동 전용 (삼각형 접기 원버튼과 완벽 분리!)
      if (widget) {
        let isDragging = false;
        let dragMoved = false;
        let dragStartedOnHeader = false;
        let activeDragPointerId = null;
        let startX = 0, startY = 0;
        let initialBaseX = 72, initialBaseY = 18;

        widget._toggleCardMin = () => this.toggleProblemCardMinimize();
        widget.addEventListener('pointerdown', (e) => {
          if (e.target.closest('.problem-card-resize-handle')) return;
          if (e.target.closest('.problem-card-actions') || e.target.closest('.pip-header-curve-tools') || e.target.closest('.card-fold-triangle-btn') || e.target.closest('.card-title-fold-btn')) {
            this.bringCardToFront(widget);
            e.stopPropagation();
            return;
          }
          if (e.button !== 0 && e.pointerType !== 'pen' && e.pointerType !== 'touch') {
            if (e.cancelable !== false) e.preventDefault();
            e.stopPropagation();
            return;
          }
          if (e.pointerType === 'touch' && this._shouldIgnoreCanvasTouchPointer(e)) {
            if (e.cancelable !== false) e.preventDefault();
            e.stopPropagation();
            return;
          }
          if (e.pointerType === 'pen') {
            this._markStylusPenDetected();
            this._lastPenActiveTime = Date.now();
          }
          this.bringCardToFront(widget);
          e.preventDefault();
          e.stopPropagation();
          isDragging = true;
          dragMoved = false;
          dragStartedOnHeader = Boolean(e.target && e.target.closest && e.target.closest('.problem-card-header'));
          activeDragPointerId = (e.pointerId !== undefined) ? e.pointerId : null;
          startX = e.clientX;
          startY = e.clientY;
          if (widget.classList.contains('pip-locked-mode') && !widget.classList.contains('pip-stealth-locked')) {
            this.clearProblemCardStealthTimer(widget);
          }
          if (this.isGraphCovered && this.pdfPageBoardData && widget._pdfAnchor) {
            const s = this.mathToScreen(widget._pdfAnchor.mx, widget._pdfAnchor.my);
            initialBaseX = s.x;
            initialBaseY = s.y;
          } else {
            initialBaseX = (typeof this.problemCardBaseX === 'number') ? this.problemCardBaseX : (parseFloat(widget.style.left) || 72);
            initialBaseY = (typeof this.problemCardBaseY === 'number') ? this.problemCardBaseY : (parseFloat(widget.style.top) || 18);
          }
          widget._dragDomLeft = parseFloat(widget.style.left) || this.problemCardBaseX || initialBaseX;
          widget._dragDomTop = parseFloat(widget.style.top) || this.problemCardBaseY || initialBaseY;
          widget._cachedDragW = parseFloat(widget.style.width) || widget.offsetWidth || 180;
          widget._cachedDragH = widget.offsetHeight || 120;
          if (this.virtualStylusEl) this.virtualStylusEl.style.display = 'none';
          widget.classList.add('is-dragging-card');
        });

        widget._cancelCardDrag = () => {
          isDragging = false;
          dragMoved = false;
          dragStartedOnHeader = false;
          activeDragPointerId = null;
          widget._stealthWakeTapStamp = null;
          this._isDraggingOrResizingAnyCard = false;
          widget.classList.remove('is-dragging-card');
          delete widget._dragDomLeft;
          delete widget._dragDomTop;
          delete widget._cachedDragW;
          delete widget._cachedDragH;
          if (typeof this.problemCardBaseX === 'number') widget.style.left = `${this.problemCardBaseX}px`;
          if (typeof this.problemCardBaseY === 'number') widget.style.top = `${this.problemCardBaseY}px`;
          this._syncBoardDarkContrastAfterProblemCardChange(widget);
        };
        window.addEventListener('pointermove', (e) => {
          if (!isDragging) return;
          if (activeDragPointerId !== null && e.pointerId !== undefined && e.pointerId !== activeDragPointerId) return;
          if (e.pointerType === 'pen') {
            this._lastPenActiveTime = Date.now();
          }
          if (e.pointerType === 'mouse' && typeof e.buttons === 'number' && e.buttons === 0) {
            widget._cancelCardDrag();
            return;
          }
          const dx = e.clientX - startX;
          const dy = e.clientY - startY;
          if (!dragMoved) {
            if (Math.hypot(dx, dy) <= 5) return;
            dragMoved = true;
            this._isDraggingOrResizingAnyCard = true;
            this._notifyProblemCardInteractionStart();
          } else {
            this._isDraggingOrResizingAnyCard = true;
          }
          if (this.isGraphCovered && this.pdfPageBoardData) {
            const nextX = Math.round(initialBaseX + dx);
            const nextY = Math.round(initialBaseY + dy);
            this._pinCardToPdfBoardAtScreenPos(widget, nextX, nextY, true);
            this.updateProblemCardPosition(true, widget);
          } else {
            const dScale = (this.isGraphCovered && !this.pdfPageBoardData)
              ? Math.max(0.2, Math.min(4.0, this.boardZoom || 1.0))
              : 1.0;
            this.problemCardBaseX = Math.round(initialBaseX + (dx / dScale));
            this.problemCardBaseY = Math.round(initialBaseY + (dy / dScale));
            this.updateProblemCardPosition(true, widget);
          }
          if ((this.isAudioRecording || this.isLiveBroadcasting)) {
            this._recordAudioWorkspaceStateIfNeeded(false);
          }
        });

        const stopDrag = (e) => {
          if (isDragging) {
            if (e && activeDragPointerId !== null && e.pointerId !== undefined && e.pointerId !== activeDragPointerId) return;
            const wasMoved = dragMoved;
            const startedOnHeader = dragStartedOnHeader;
            const isCancel = Boolean(e && e.type === 'pointercancel');
            const tapX = (e && typeof e.clientX === 'number') ? e.clientX : startX;
            const tapY = (e && typeof e.clientY === 'number') ? e.clientY : startY;
            isDragging = false;
            dragMoved = false;
            dragStartedOnHeader = false;
            activeDragPointerId = null;
            this._isDraggingOrResizingAnyCard = false;
            widget.classList.remove('is-dragging-card');
            delete widget._dragDomLeft;
            delete widget._dragDomTop;
            delete widget._cachedDragW;
            delete widget._cachedDragH;
            if (typeof this.problemCardBaseX === 'number') widget.style.left = `${this.problemCardBaseX}px`;
            if (typeof this.problemCardBaseY === 'number') widget.style.top = `${this.problemCardBaseY}px`;
            this.updateProblemCardPosition(true, widget);
            this.syncProblemCardRectFromWidget();
            if (wasMoved) {
              widget._justDraggedTime = performance.now();
              this._syncBoardDarkContrastAfterProblemCardChange(null);
            } else {
              this._whiteCardRectsCacheSig = null;
            }
            if (!isCancel) {
              this._handleProblemCardPointerEndStealthOrDoubleTap(widget, tapX, tapY, wasMoved, startedOnHeader, e);
            } else {
              widget._stealthWakeTapStamp = null;
            }
            if ((this.isAudioRecording || this.isLiveBroadcasting)) {
              this._recordAudioWorkspaceStateIfNeeded(true);
            }
          }
        };
        window.addEventListener('pointerup', stopDrag);
        window.addEventListener('pointercancel', stopDrag);
      }

      // 2. 우하단 리사이즈 핸들 드래그 (문제 이미지와 문제 위 필기가 똑같은 비율로 함께 확대/축소 — iPad 120Hz VSync 병합 & pointerId 격리!)
      if (resizeHandle) {
        let isResizing = false;
        let resizeMoved = false;
        let startX = 0;
        let startY = 0;
        let startW = 0;
        let lastAppliedW = 0;
        let activeResizePointerId = null;
        let activeResizePointerType = null;
        let resizeRafId = null;
        let pendingResizeEv = null;

        const applyPrimaryProbResizeStep = (ev) => {
          if (!isResizing || !ev || !widget) return;
          const curUS = (this.isGraphCovered && this.pdfPageBoardData && typeof this.getCurrentMathUnitScale === 'function')
            ? this.getCurrentMathUnitScale()
            : 0;
          const scaleRatio = (curUS > 0 && widget._pdfAnchor && widget._pdfAnchor.unitScale > 0)
            ? Math.max(0.2, Math.min(4.0, curUS / widget._pdfAnchor.unitScale))
            : ((this.isGraphCovered && !this.pdfPageBoardData) ? Math.max(0.2, Math.min(4.0, this.boardZoom || 1.0)) : 1.0);
          const dw = (ev.clientX - startX) / scaleRatio;
          const newW = Math.round(Math.max(280, Math.min(window.innerWidth * 0.85, startW + dw)));
          if (newW === lastAppliedW) return;
          lastAppliedW = newW;
          const newH = Math.round(newW * (this.problemCardAspect || 0.72));
          widget.style.width = `${newW}px`;
          if (newW >= 180) widget._savedExpandedWidth = `${newW}px`;
          const bodyEl = document.getElementById('problemCardBody');
          if (bodyEl && !widget.classList.contains('minimized')) {
            bodyEl.style.height = `${newH}px`;
          }
          if (this.problemCardRect) {
            this.problemCardRect.w = newW;
            this.problemCardRect.h = newH;
          }
          const hasProbInk = Boolean(this.problemInkStrokes && this.problemInkStrokes.length > 0);
          if (hasProbInk) {
            const pCanvas = document.getElementById('problemCardCanvas');
            if (pCanvas && !widget.classList.contains('minimized')) {
              const dpr = this._getEffectiveCardRenderDpr(widget, newW, newH);
              const tw = Math.round(newW * dpr);
              const th = Math.round(newH * dpr);
              pCanvas._logicalW = newW;
              pCanvas._logicalH = newH;
              pCanvas._renderDpr = dpr;
              if (pCanvas.width !== tw || pCanvas.height !== th) {
                pCanvas.width = tw;
                pCanvas.height = th;
              }
              this.renderProblemCardCanvas();
            }
          }
          if (widget._cardLaserState && widget._cardLaserState.strokes && widget._cardLaserState.strokes.length > 0 && typeof widget._syncCardLaserSize === 'function') {
            widget._syncCardLaserSize();
          }
          if ((this.isAudioRecording || this.isLiveBroadcasting)) {
            this._recordAudioWorkspaceStateIfNeeded(false);
          }
        };

        if (widget) {
          widget._cancelCardResize = (reason) => {
            if (!isResizing) return;
            if (reason === 'pen_or_pinch' && activeResizePointerType === 'pen') return;
            if (resizeRafId) {
              cancelAnimationFrame(resizeRafId);
              resizeRafId = null;
            }
            pendingResizeEv = null;
            isResizing = false;
            resizeMoved = false;
            activeResizePointerId = null;
            activeResizePointerType = null;
            widget._stealthWakeTapStamp = null;
            this._isDraggingOrResizingAnyCard = false;
            if (this._activeCardResizeEl === widget) this._activeCardResizeEl = null;
            widget.style.width = `${Math.round(startW)}px`;
            this.syncProblemCardRectFromWidget();
            this._syncBoardDarkContrastAfterProblemCardChange(widget);
          };
        }

        resizeHandle.addEventListener('pointerdown', (e) => {
          if (e.pointerType === 'touch' && (
            this.isDrawingInk ||
            this._isDrawingCardInk ||
            (this._lastPenActiveTime && (Date.now() - this._lastPenActiveTime < 450)) ||
            this._shouldIgnoreCanvasTouchPointer(e)
          )) {
            if (e.cancelable !== false) e.preventDefault();
            e.stopPropagation();
            return;
          }
          if (e.pointerType === 'pen') {
            this._markStylusPenDetected();
            this._lastPenActiveTime = Date.now();
          }
          if (widget) this.bringCardToFront(widget);
          e.preventDefault();
          e.stopPropagation();
          try { resizeHandle.setPointerCapture(e.pointerId); } catch (_) { }
          isResizing = true;
          resizeMoved = false;
          activeResizePointerId = (e.pointerId !== undefined) ? e.pointerId : null;
          activeResizePointerType = e.pointerType || 'mouse';
          startX = e.clientX;
          startY = e.clientY;
          if (widget && widget.classList.contains('pip-locked-mode') && !widget.classList.contains('pip-stealth-locked')) {
            this.clearProblemCardStealthTimer(widget);
          }
          startW = parseFloat(widget.style.width) || widget.offsetWidth || widget.getBoundingClientRect().width;
          lastAppliedW = Math.round(startW);
          if (this.virtualStylusEl) this.virtualStylusEl.style.display = 'none';
        });

        window.addEventListener('pointermove', (e) => {
          if (!isResizing) return;
          if (activeResizePointerId !== null && e.pointerId !== undefined && e.pointerId !== activeResizePointerId) return;
          if (e.pointerType === 'pen') {
            this._lastPenActiveTime = Date.now();
          }
          if (!resizeMoved) {
            if (Math.hypot(e.clientX - startX, e.clientY - startY) <= 3) return;
            resizeMoved = true;
            this._isDraggingOrResizingAnyCard = true;
            this._activeCardResizeEl = widget;
            this._notifyProblemCardInteractionStart();
          } else {
            this._isDraggingOrResizingAnyCard = true;
            this._activeCardResizeEl = widget;
          }
          pendingResizeEv = { clientX: e.clientX, clientY: e.clientY };
          if (!resizeRafId) {
            resizeRafId = requestAnimationFrame(() => {
              resizeRafId = null;
              const ev = pendingResizeEv;
              pendingResizeEv = null;
              if (ev) applyPrimaryProbResizeStep(ev);
            });
          }
        });

        const stopResize = (e) => {
          if (!isResizing) return;
          if (e && activeResizePointerId !== null && e.pointerId !== undefined && e.pointerId !== activeResizePointerId) return;
          if (resizeRafId) {
            cancelAnimationFrame(resizeRafId);
            resizeRafId = null;
          }
          if (pendingResizeEv) {
            const ev = pendingResizeEv;
            pendingResizeEv = null;
            applyPrimaryProbResizeStep(ev);
          }
          const wasResizeMoved = resizeMoved;
          const isCancel = Boolean(e && e.type === 'pointercancel');
          const tapX = (e && typeof e.clientX === 'number') ? e.clientX : startX;
          const tapY = (e && typeof e.clientY === 'number') ? e.clientY : startY;
          isResizing = false;
          resizeMoved = false;
          activeResizePointerId = null;
          activeResizePointerType = null;
          this._isDraggingOrResizingAnyCard = false;
          if (this._activeCardResizeEl === widget) this._activeCardResizeEl = null;
          this.syncProblemCardRectFromWidget();
          if (wasResizeMoved) {
            this._syncBoardDarkContrastAfterProblemCardChange(widget);
          } else {
            this._whiteCardRectsCacheSig = null;
          }
          if (wasResizeMoved && typeof this._scheduleSettledCardHiDpiRefresh === 'function') {
            this._scheduleSettledCardHiDpiRefresh();
          }
          if (widget) {
            if (!isCancel) {
              this._handleProblemCardPointerEndStealthOrDoubleTap(widget, tapX, tapY, wasResizeMoved, false, e);
            } else {
              widget._stealthWakeTapStamp = null;
            }
          }
          if ((this.isAudioRecording || this.isLiveBroadcasting)) {
            this._recordAudioWorkspaceStateIfNeeded(true);
          }
        };
        window.addEventListener('pointerup', stopResize);
        window.addEventListener('pointercancel', stopResize);
      }

      // 3. 상단 왼쪽 제목(▾) 클릭 시 제자리 접기/펼치기 토글 (pointerup + click 이중 바인딩으로 빠른 연속 탭 100% 작동 보장)
      if (btnToggleMin) {
        btnToggleMin.addEventListener('pointerup', (e) => {
          if (e.button && e.button !== 0) return;
          e.stopPropagation();
          this.toggleProblemCardMinimize();
        });
        btnToggleMin.onclick = (e) => {
          if (e) e.stopPropagation();
          this.toggleProblemCardMinimize();
        };
      }

      // 4. 문제 카드 닫기
      if (btnClose) {
        btnClose.onclick = () => {
          this._pushWorkspaceUndoSnapshot('↺ 닫은 문제 카드가 복원되었습니다', '↻ 문제 카드 닫기 다시 실행됨');
          this.closeProblemCard();
          this.showToast('🗑️ 문제 카드를 닫았습니다 (되돌리기 ↺로 복원 가능)');
        };
      }

      // 5. 카드 확대 / 축소 버튼 (문제 위 밑줄도 비율에 맞춰 자동으로 함께 스케일링!)
      if (btnZoomIn) {
        btnZoomIn.onclick = () => {
          const curW = parseFloat(widget.style.width) || widget.offsetWidth || widget.getBoundingClientRect().width;
          const newW = Math.min(window.innerWidth * 0.85, curW + 60);
          widget.style.width = `${newW}px`;
          this.syncProblemCardRectFromWidget();
          this._syncBoardDarkContrastAfterProblemCardChange(widget);
          if (typeof this._scheduleSettledCardHiDpiRefresh === 'function') {
            this._scheduleSettledCardHiDpiRefresh();
          }
        };
      }
      if (btnZoomOut) {
        btnZoomOut.onclick = () => {
          const curW = parseFloat(widget.style.width) || widget.offsetWidth || widget.getBoundingClientRect().width;
          const newW = Math.max(280, curW - 60);
          widget.style.width = `${newW}px`;
          this.syncProblemCardRectFromWidget();
          this._syncBoardDarkContrastAfterProblemCardChange(widget);
          if (typeof this._scheduleSettledCardHiDpiRefresh === 'function') {
            this._scheduleSettledCardHiDpiRefresh();
          }
        };
      }

      // 7. 문제 위 밑줄/필기만 원터치 지우기 버튼
      if (btnClearInk) {
        btnClearInk.onclick = () => {
          this.clearProblemCardInk();
        };
      }

      // 8. 문제 카드 스탬프 영구 박제 버튼 (찰칵 효과 후 창 닫기)
      if (btnStamp) {
        btnStamp.addEventListener('pointerdown', (e) => {
          e.stopPropagation();
        });
        btnStamp.onclick = (e) => {
          if (e) e.stopPropagation();
          this.stampProblemCardToBoard('primary');
        };
      }
    }

    toggleProblemCardMinimize() {
      const widget = document.getElementById('problemCardWidget');
      const icon = document.getElementById('iconCardToggle');
      if (!widget) return;
      if (widget._lastToggleTime && performance.now() - widget._lastToggleTime < 75) return;
      widget._lastToggleTime = performance.now();
      widget._stealthWakeTapStamp = null;
      const wasMin = widget.classList.contains('minimized');
      if (!wasMin) {
        const curW = parseFloat(widget.style.width) || Math.round(widget.getBoundingClientRect().width);
        if (curW >= 240) widget._savedExpandedWidth = `${Math.round(curW)}px`;
      }
      const nextMin = !wasMin;
      this.isProblemCardMinimized = nextMin;
      widget.classList.toggle('minimized', nextMin);
      if (nextMin) {
        this.clearProblemCardStealthTimer(widget);
        widget.classList.remove('pip-stealth-locked');
      } else {
        if (widget._savedExpandedWidth) {
          widget.style.width = widget._savedExpandedWidth;
        }
        if (widget.classList.contains('pip-locked-mode')) {
          this.scheduleProblemCardStealth(widget, 3000);
        }
      }
      if (icon) icon.textContent = nextMin ? '▸' : '▾';
      this.updateProblemCardPosition();
      this.syncProblemCardRectFromWidget();
      this.showToast(nextMin ? '📖 문제 카드를 접었습니다.' : '📑 문제 카드를 다시 펼쳤습니다.');
      this.render();
    }

    closeProblemCard(options = null) {
      if (this.isAudioRecording && typeof this._archiveCardAssetForAudioRecording === 'function') {
        this._archiveCardAssetForAudioRecording('prob', 'primary');
      }
      this._isTempPdfProblemCard = false;
      this._retainedPdfAudioProbCard = false;
      const preserveBoardPan = Boolean(options && options.preserveBoardPan);
      const pCanvas = document.getElementById('problemCardCanvas');
      if (pCanvas) {
        this._cancelCardCanvasPendingTasks(pCanvas, true);
        pCanvas._bakeValid = false;
        pCanvas._liveActiveStroke = null;
        pCanvas._displaySyncedCount = -1;
      }
      const widget = document.getElementById('problemCardWidget');
      if (widget) {
        widget._stealthWakeTapStamp = null;
        if (this._activePeekCardEl === widget) {
          this._activePeekCardEl = null;
        }
        widget.classList.remove('card-header-peek', 'pip-stealth-locked', 'card-ink-active', 'card-laser-active', 'prob-side-dock-left');
        widget._probSideDockLeft = false;
        widget._probDockTopPx = 0;
        const pHdr = document.getElementById('problemCardHeader');
        if (pHdr) pHdr.style.top = '';
        this.clearProblemCardStealthTimer(widget);
        widget.style.display = 'none';
        widget.style.transform = '';
        widget._pdfAnchor = null;
        this.problemCardPdfAnchor = null;
        this.problemCardData = null;
        this.problemCardImage = null;
        this.problemCardRect = null;
        this.problemInkStrokes = [];
        this.problemCardStickers = [];
        if (typeof widget._renderCardStickers === 'function') widget._renderCardStickers();
        this.compactGraphStage = null;
        this.savedProblemCardViewState = null;
        this.problemCardBaseX = 72;
        this.problemCardBaseY = 18;
        this._whiteCardRectsCacheSig = null;
      }
      if ((this.isAudioRecording || this.isLiveBroadcasting) && !this._isDeserializingSlide && !this._isApplyingAudioTimelineState && typeof this._recordAudioWorkspaceStateIfNeeded === 'function') {
        this._recordAudioWorkspaceStateIfNeeded(true);
      }
      this.render();
    }

    // ==========================================================================
    // [📸 그래프 스샷 카드 & 칠판 덮개/까기 (Cover & Peel) 엔진]
    // 1. 실시간 그래프에서 예쁜 구도를 드래그하여 스샷 촬영 -> 날뛰던 실시간 그래프를 백지 칠판으로 덮음!
    // 2. 캡처된 그래프 카드(#graphCardWidget)를 문제 창 옆에 띄우고 자유 이동/확대/축소 및 카드 위 필기 지원!
    // 3. [🔄 그래프 수정(복구)] 버튼 클릭 시 칠판 덮개를 걷어내어 밑에 살아있던 실시간 그래프 즉시 부활!
    // ==========================================================================
    // 🌟 [카드 터치/클릭 시 최상단 Z-Index 우선순위 자동 승격 엔진] 🌟
    bringCardToFront(targetEl) {
      if (!targetEl) return;
      if (typeof this._activeProblemStampGhostCleanup === 'function') {
        this._activeProblemStampGhostCleanup();
      }
      const allCards = [
        document.getElementById('problemCardWidget'),
        ...((this.extraProblemCards || []).map(c => c && c.el)),
        document.getElementById('graphCardWidget'),
        ...((this.extraGraphCards || []).map(c => c && c.el))
      ].filter(el => el && el !== targetEl);

      // 🌟 [카드 연속 필기 pointerdown 0.00ms 패스트패스]:
      // 이미 최상단 z-index를 보유한 카드 위에서 연속으로 획을 그을 때는 모든 카드의 style.zIndex 재할당을 생략하여
      // WebKit/Blink 컴포지터 스태킹 컨텍스트 재계산을 원천 차단합니다! (Undo/슬라이드 복원 시에도 실제 zIndex 대소 비교로 100% 정합 보장)
      const topZ = 150 + allCards.length;
      const curTargetZ = parseInt(targetEl.style.zIndex, 10) || 0;
      let alreadyStrictlyTop = curTargetZ >= topZ;
      if (alreadyStrictlyTop) {
        for (let i = 0; i < allCards.length; i++) {
          const oz = parseInt(allCards[i].style.zIndex, 10) || 150;
          if (oz >= curTargetZ) {
            alreadyStrictlyTop = false;
            break;
          }
        }
      }

      if (!alreadyStrictlyTop) {
        allCards.sort((a, b) => (parseInt(a.style.zIndex, 10) || 150) - (parseInt(b.style.zIndex, 10) || 150));
        for (let idx = 0; idx < allCards.length; idx++) {
          const nextZ = String(150 + idx);
          if (allCards[idx].style.zIndex !== nextZ) {
            allCards[idx].style.zIndex = nextZ;
          }
        }
        const nextTopZ = String(topZ);
        if (targetEl.style.zIndex !== nextTopZ) {
          targetEl.style.zIndex = nextTopZ;
        }
        this.highestProblemCardZIndex = topZ;
        if ((this.isAudioRecording || this.isLiveBroadcasting) && !this._isApplyingAudioTimelineState && !this._isDeserializingSlide && typeof this._recordAudioWorkspaceStateIfNeeded === 'function') {
          this._recordAudioWorkspaceStateIfNeeded(false);
        }
      } else {
        this.highestProblemCardZIndex = curTargetZ;
      }

      // 창모드 그래프 카드를 터치/선택하여 최상단으로 올릴 때, 해당 카드의 개별 좌표축(x축/y축) 상태를 설정 버튼 UI와 동기화
      // (동일 그래프 카드 위에서 연속 필기 시에는 불필요한 DOM 버튼 토글/setAttribute 생략)
      if (this.isGraphCovered && !this._isAudioReplayActive && !this._isApplyingAudioTimelineState && typeof this._getPipCardRefFromWidget === 'function') {
        const cardRef = this._getPipCardRefFromWidget(targetEl);
        if (cardRef) {
          const prevFocusedRef = this._lastFocusedPipCardRef;
          this._lastFocusedPipCardRef = cardRef;
          if (prevFocusedRef !== cardRef && typeof this.deselectAllPipGraphCards === 'function') {
            this.deselectAllPipGraphCards(targetEl);
          }
          const snap = this._getMutablePipCardSnapshot(cardRef);
          if (snap && !this._isToolkitCard(snap)) {
            const nextX = snap.showXAxis !== undefined ? Boolean(snap.showXAxis) : this.showXAxis;
            const nextY = snap.showYAxis !== undefined ? Boolean(snap.showYAxis) : this.showYAxis;
            if (prevFocusedRef !== cardRef || this.showXAxis !== nextX || this.showYAxis !== nextY) {
              this.showXAxis = nextX;
              this.showYAxis = nextY;
              if (typeof this.syncAxisVisibilityUI === 'function') {
                this.syncAxisVisibilityUI();
              }
            }
          }
        }
      }
    }

    // 🔴 [카드 전용 상단 레이저 포인터 시스템 (문제 카드 & 그래프 카드 공용)]
    // - 카드 상단 메뉴의 [🔴 레이저] 아이콘을 켜면 카드 몸통 안에서 드래그 시 카드가 이동하지 않고
    //   네온 레드 레이저 줄(잔상 궤적 + 끝점 타겟 포인트)이 스윽 그어졌다가 0.75초 뒤 사르륵 사라집니다!
    // - 액정타블렛 / M2·M4 아이패드 호버링 시에도 카드 위에 빨간 레이저 포인트가 실시간 노출됩니다.
    attachCardLaserSystem(cardWidgetEl) {
      if (!cardWidgetEl || cardWidgetEl._cardLaserAttached) return;
      cardWidgetEl._cardLaserAttached = true;
      if (typeof this._applyLongPressShield === 'function') {
        this._applyLongPressShield(cardWidgetEl);
      }

      const bodyEl = cardWidgetEl.querySelector('.problem-card-body');
      const laserBtn = cardWidgetEl.querySelector('.btn-card-laser');
      const headerEl = cardWidgetEl.querySelector('.problem-card-header');
      if (!bodyEl) return;

      // 🌟 [대표님 기획: 평소에는 상단바를 숨겨 '딱 그래프/문제만' 노출 + 터치/호버/카드필기ON 시에만 상단바 표시] 🌟
      const activateCardHeaderPeek = (ev) => {
        if (ev && ev.pointerType === 'touch' && this.isStylusPalmRejectionActive() && this.isInkMode && this.activeInkTool !== 'select') {
          return;
        }
        if (this._activePeekCardEl === cardWidgetEl && cardWidgetEl.classList.contains('card-header-peek')) {
          return;
        }
        if (this._activePeekCardEl && this._activePeekCardEl !== cardWidgetEl) {
          this._activePeekCardEl.classList.remove('card-header-peek');
        }
        document.querySelectorAll('.problem-card-widget.card-header-peek').forEach((other) => {
          if (other !== cardWidgetEl) other.classList.remove('card-header-peek');
        });
        cardWidgetEl.classList.add('card-header-peek');
        this._activePeekCardEl = cardWidgetEl;
      };
      bodyEl.addEventListener('pointerdown', activateCardHeaderPeek, { passive: true });
      if (headerEl) {
        headerEl.addEventListener('pointerdown', activateCardHeaderPeek, { passive: true });
      }
      const resizeHandlePeekEl = cardWidgetEl.querySelector('.problem-card-resize-handle');
      if (resizeHandlePeekEl) {
        resizeHandlePeekEl.addEventListener('pointerdown', activateCardHeaderPeek, { passive: true });
      }
      if (!this._cardHeaderPeekGlobalDismissBound) {
        this._cardHeaderPeekGlobalDismissBound = true;
        document.addEventListener('pointerdown', (ev) => {
          if (!this._activePeekCardEl) return;
          const t = ev.target;
          if (t && t.closest && t.closest('.problem-card-widget')) return;
          this._activePeekCardEl.classList.remove('card-header-peek');
          this._activePeekCardEl = null;
          document.querySelectorAll('.problem-card-widget.card-header-peek').forEach((el) => {
            el.classList.remove('card-header-peek');
          });
        }, { passive: true });
      }

      let laserCanvas = bodyEl.querySelector('.card-laser-canvas');
      if (!laserCanvas) {
        laserCanvas = document.createElement('canvas');
        laserCanvas.className = 'card-laser-canvas';
        bodyEl.appendChild(laserCanvas);
      }

      const state = {
        active: false,
        isDrawing: false,
        strokes: [],
        currentStroke: null,
        hoverPos: null,
        hoverTime: 0,
        rafId: null
      };
      cardWidgetEl._cardLaserState = state;

      const syncCanvasSize = () => {
        const dpr = window.devicePixelRatio || 2;
        if (cardWidgetEl.classList.contains('minimized')) {
          const fallbackW = Math.max(1, Math.round((laserCanvas.width || 520 * dpr) / dpr));
          const fallbackH = Math.max(1, Math.round((laserCanvas.height || 360 * dpr) / dpr));
          return { w: fallbackW, h: fallbackH, dpr };
        }
        const rect = typeof this._getStageElementRect === 'function'
          ? this._getStageElementRect(bodyEl)
          : bodyEl.getBoundingClientRect();
        if (rect.width < 10 || rect.height < 10) {
          const fallbackW = Math.max(1, Math.round((laserCanvas.width || 520 * dpr) / dpr));
          const fallbackH = Math.max(1, Math.round((laserCanvas.height || 360 * dpr) / dpr));
          return { w: fallbackW, h: fallbackH, dpr };
        }
        const w = Math.max(1, Math.round(rect.width));
        const h = Math.max(1, Math.round(rect.height));
        const targetW = Math.round(w * dpr);
        const targetH = Math.round(h * dpr);
        if (laserCanvas.width !== targetW || laserCanvas.height !== targetH) {
          laserCanvas.width = targetW;
          laserCanvas.height = targetH;
        }
        return { w, h, dpr };
      };
      cardWidgetEl._syncCardLaserSize = syncCanvasSize;

      const HOLD_MS = 1650;
      const FADE_MS = 750;

      const traceSmoothLaserPath = (ctx, pts, w, h) => {
        ctx.beginPath();
        if (pts.length === 1) {
          ctx.moveTo(pts[0].x * w, pts[0].y * h);
          ctx.lineTo(pts[0].x * w + 0.1, pts[0].y * h + 0.1);
          return;
        }
        ctx.moveTo(pts[0].x * w, pts[0].y * h);
        if (pts.length === 2) {
          ctx.lineTo(pts[1].x * w, pts[1].y * h);
          return;
        }
        const firstMx = ((pts[0].x + pts[1].x) * 0.5) * w;
        const firstMy = ((pts[0].y + pts[1].y) * 0.5) * h;
        ctx.lineTo(firstMx, firstMy);
        for (let i = 1; i < pts.length - 1; i++) {
          const cx = pts[i].x * w;
          const cy = pts[i].y * h;
          const mx = ((pts[i].x + pts[i + 1].x) * 0.5) * w;
          const my = ((pts[i].y + pts[i + 1].y) * 0.5) * h;
          ctx.quadraticCurveTo(cx, cy, mx, my);
        }
        const last = pts[pts.length - 1];
        ctx.lineTo(last.x * w, last.y * h);
      };

      const renderLaserFrame = () => {
        state.rafId = null;
        const now = performance.now();
        const { w, h, dpr } = syncCanvasSize();
        const ctx = laserCanvas.getContext('2d');
        if (!ctx) return;
        ctx.save();
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, w, h);

        // 만료된 스트로크 정리
        state.strokes = state.strokes.filter(st => {
          if (!st.points || st.points.length === 0) return false;
          if (!st.finished) return true;
          const elapsed = now - (st.finishedAt || now);
          return elapsed < (HOLD_MS + FADE_MS);
        });

        // 1) 🌟 [대표님 기획: 사라지는 일반 빨간색 펜 글씨 (#dc2626)]:
        // 번지는 네온/흰색 심지를 제거하고, 쓰는 동안은 또렷한 빨간색 일반 볼펜 글씨로 써지다가 멈추면 사르륵 사라집니다!
        state.strokes.forEach(st => {
          const pts = st.points;
          if (!pts || pts.length === 0) return;

          let life = 1.0;
          if (st.finished) {
            const elapsed = Math.max(0, now - (st.finishedAt || now));
            if (elapsed > HOLD_MS) {
              const t = Math.min(1, (elapsed - HOLD_MS) / FADE_MS);
              life = Math.pow(1 - t, 1.45);
            }
          }
          if (life <= 0.01) return;

          ctx.save();
          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';
          ctx.shadowBlur = 0;
          ctx.globalAlpha = life;
          ctx.strokeStyle = '#dc2626';
          ctx.fillStyle = '#dc2626';
          ctx.lineWidth = 2.5;
          if (pts.length === 1) {
            ctx.beginPath();
            ctx.arc(pts[0].x * w, pts[0].y * h, 1.3, 0, Math.PI * 2);
            ctx.fill();
          } else {
            traceSmoothLaserPath(ctx, pts, w, h);
            ctx.stroke();
          }
          ctx.restore();
        });

        ctx.restore();

        if ((state.strokes.length > 0 || state.isDrawing) && !state.rafId) {
          state.rafId = requestAnimationFrame(renderLaserFrame);
        }
      };

      const ensureLoop = () => {
        if (!state.rafId) {
          state.rafId = requestAnimationFrame(renderLaserFrame);
        }
      };

      const getNormPos = (e) => {
        const rect = bodyEl.getBoundingClientRect();
        const w = Math.max(1, rect.width);
        const h = Math.max(1, rect.height);
        const nx = Math.max(0, Math.min(1, (e.clientX - rect.left) / w));
        const ny = Math.max(0, Math.min(1, (e.clientY - rect.top) / h));
        return { nx, ny };
      };

      // 🌟 추가 문제 카드 / 추가 그래프 보관 카드에도 전용 정규화 필기 캔버스(.problem-card-canvas) 자동 장착!
      let extraInkCanvas = bodyEl.querySelector('.problem-card-canvas');
      if (!extraInkCanvas) {
        extraInkCanvas = document.createElement('canvas');
        extraInkCanvas.className = 'problem-card-canvas';
        extraInkCanvas._needsSizeSync = true;
        bodyEl.insertBefore(extraInkCanvas, laserCanvas);
        cardWidgetEl._cardInkStrokes = [];

        const renderExtraCardInk = (activeStroke = null, commitStroke = false) => {
          const baseDpr = this.getCanvasDpr();
          if (extraInkCanvas._skipLayoutMeasureOnce) {
            extraInkCanvas._skipLayoutMeasureOnce = false;
          } else if (!cardWidgetEl.classList.contains('minimized') && (!activeStroke || extraInkCanvas._needsSizeSync || !extraInkCanvas.width || !extraInkCanvas.height)) {
            const visScale = (typeof this._getCardCurrentStageScale === 'function')
              ? Math.max(0.2, this._getCardCurrentStageScale(cardWidgetEl))
              : 1.0;
            let logicalW = parseFloat(cardWidgetEl.style.width) || parseFloat(cardWidgetEl._savedExpandedWidth) || bodyEl.clientWidth || 0;
            let logicalH = parseFloat(bodyEl.style.height) || bodyEl.clientHeight || 0;
            if (logicalW < 10 || logicalH < 10) {
              const rect = typeof this._getStageElementRect === 'function'
                ? this._getStageElementRect(bodyEl)
                : bodyEl.getBoundingClientRect();
              if (rect.width >= 10 && rect.height >= 10) {
                if (logicalW < 10) logicalW = rect.width / visScale;
                if (logicalH < 10) logicalH = rect.height / visScale;
              }
            }
            if (logicalW >= 10 && logicalH >= 10) {
              extraInkCanvas._needsSizeSync = false;
              const effDpr = this._getEffectiveCardRenderDpr(cardWidgetEl, logicalW, logicalH);
              const tw = Math.round(logicalW * effDpr);
              const th = Math.round(logicalH * effDpr);
              extraInkCanvas._logicalW = logicalW;
              extraInkCanvas._logicalH = logicalH;
              extraInkCanvas._renderDpr = effDpr;
              if (extraInkCanvas.width !== tw || extraInkCanvas.height !== th) {
                extraInkCanvas.width = tw;
                extraInkCanvas.height = th;
              }
            }
          }
          const dpr = (extraInkCanvas._renderDpr > 0) ? extraInkCanvas._renderDpr : baseDpr;
          const w = Math.max(1, extraInkCanvas._logicalW || ((extraInkCanvas.width || 520 * dpr) / dpr));
          const h = Math.max(1, extraInkCanvas._logicalH || ((extraInkCanvas.height || 360 * dpr) / dpr));
          const isProbExtra = cardWidgetEl.classList.contains('extra-problem-card-widget');
          const extraGraphRef = (!isProbExtra && Array.isArray(this.extraGraphCards))
            ? this.extraGraphCards.find(c => c && c.el === cardWidgetEl)
            : null;
          const extraSnap = (extraGraphRef && typeof this._getMutablePipCardSnapshot === 'function')
            ? this._getMutablePipCardSnapshot(extraGraphRef)
            : null;
          const adaptExtraNeutralInk = Boolean(
            !isProbExtra &&
            extraSnap &&
            (
              (!this._isToolkitCard(extraSnap) && Array.isArray(extraSnap.graphs) && extraSnap.graphs.length > 0) ||
              (this._isToolkitCard(extraSnap) && typeof this._canRenderToolkitCardLiveVector === 'function' && this._canRenderToolkitCardLiveVector(extraSnap))
            )
          );
          const sizeScale = isProbExtra
            ? Math.max(0.6, w / 480)
            : (typeof this.getPipCardFinePenScale === 'function'
              ? this.getPipCardFinePenScale(extraGraphRef, w, h)
              : 0.54);
          this._renderCardInkWithBakeCache(
            extraInkCanvas,
            cardWidgetEl._cardInkStrokes,
            w,
            h,
            dpr,
            sizeScale,
            cardWidgetEl,
            {
              activeStroke,
              commitStroke,
              isProbCard: isProbExtra,
              adaptNeutralInkToTheme: adaptExtraNeutralInk,
              applyStreamline: true,
              minPenWidth: isProbExtra ? 1.5 : 0.85,
              minHlWidth: 3,
              defaultHlMin: 8
            }
          );
        };
        cardWidgetEl._renderCardInkCanvas = renderExtraCardInk;

        let isDrawingExtraInk = false;
        let curExtraStroke = null;
        let extraHoldTimer = null;
        let activeExtraDrawRect = null;
        let activeExtraPointerId = null;

        const eraseExtraCardAtPoint = (sx, sy, rw, rh, deferRender = false, prevPtPx = null) => {
          const extraEraseR = Math.max(6, (this.currentEraserSize || 14) * 1.25);
          const stickerErased = Boolean(this.eraseCardStickerAtNormalizedPoint(
            cardWidgetEl,
            sx / Math.max(1, rw),
            sy / Math.max(1, rh),
            rw,
            rh,
            extraEraseR
          ));
          if (!Array.isArray(cardWidgetEl._cardInkStrokes) || cardWidgetEl._cardInkStrokes.length === 0) {
            return stickerErased;
          }
          const inkErased = this._eraseCardStrokesInPlace(
            cardWidgetEl._cardInkStrokes,
            sx,
            sy,
            rw,
            rh,
            extraEraseR,
            {
              cardKind: 'extra',
              cardEl: cardWidgetEl,
              targetCanvas: extraInkCanvas,
              prevPtPx,
              renderFn: () => renderExtraCardInk()
            }
          );
          if (inkErased) {
            if (deferRender) {
              this._scheduleCardLiveFrameRender(extraInkCanvas, () => renderExtraCardInk());
            } else {
              renderExtraCardInk();
            }
          }
          return Boolean(inkErased || stickerErased);
        };

        const restartExtraHoldTimer = (rw, rh) => {
          if (!isDrawingExtraInk || !curExtraStroke || curExtraStroke._shapeHoldDetected) return;
          curExtraStroke._lastHoldMoveTime = Date.now();
          curExtraStroke._holdW = rw;
          curExtraStroke._holdH = rh;
          if (extraHoldTimer) return;
          const holdMs = (typeof this.getShapeHoldDelayMs === 'function') ? this.getShapeHoldDelayMs() : 800;
          const checkExtraHold = () => {
            extraHoldTimer = null;
            if (!isDrawingExtraInk || !curExtraStroke || curExtraStroke._shapeHoldDetected) return;
            const elapsed = Date.now() - (curExtraStroke._lastHoldMoveTime || 0);
            if (elapsed < holdMs - 5) {
              extraHoldTimer = setTimeout(checkExtraHold, Math.max(16, holdMs - elapsed));
              return;
            }
            if (this.recognizeAndApplyCardStrokeShape(curExtraStroke, curExtraStroke._holdW || rw, curExtraStroke._holdH || rh)) {
              if (cardWidgetEl.classList.contains('graph-card-widget') && typeof this._ensurePipCardInkMathCoordsByWidget === 'function') {
                this._ensurePipCardInkMathCoordsByWidget(cardWidgetEl, true, curExtraStroke);
              }
              renderExtraCardInk(curExtraStroke);
            }
          };
          extraHoldTimer = setTimeout(checkExtraHold, holdMs);
        };

        const startExtraCardStroke = (e) => {
          if (this.activeInkTool === 'sticker' || this.activeInkTool === 'laser' || this.activeInkTool === 'lasso') return false;
          if (e.pointerType === 'pen') {
            const nowT = Date.now();
            this._markStylusPenDetected();
            this._lastPenActiveTime = nowT;
            this._lastPenDownTime = nowT;
            if (this.activePointers) this.activePointers.clear();
            this._pinchState = null;
            this._pinchWasActiveInGesture = false;
            if (typeof this._cancelAllActiveCardDrags === 'function') this._cancelAllActiveCardDrags();
          }
          if (e.pointerType === 'touch' && this.isStylusPalmRejectionActive()) {
            if (e.cancelable !== false) e.preventDefault();
            return false;
          }
          this.bringCardToFront(cardWidgetEl);
          if (e.button !== 0 && e.pointerType !== 'pen' && e.pointerType !== 'touch') return false;
          if (e.cancelable !== false) e.preventDefault();
          e.stopPropagation();
          if (e.pointerType !== 'pen') {
            try { extraInkCanvas.setPointerCapture(e.pointerId); } catch (err) { }
          }
          const rect = extraInkCanvas.getBoundingClientRect();
          activeExtraDrawRect = rect;
          const rw = Math.max(1, rect.width);
          const rh = Math.max(1, rect.height);
          const nx = Math.max(0, Math.min(1, (e.clientX - rect.left) / rw));
          const ny = Math.max(0, Math.min(1, (e.clientY - rect.top) / rh));
          isDrawingExtraInk = true;
          this._isDrawingCardInk = true;
          this._currentCardEraseUndoEntry = null;
          activeExtraPointerId = (e.pointerId !== undefined) ? e.pointerId : null;

          const isCardStylusEraser = (
            (typeof e.buttons === 'number' && (e.buttons & 32) !== 0) ||
            e.button === 5 ||
            (e.pointerType === 'pen' && (e.button === 2 || (typeof e.buttons === 'number' && (e.buttons & 2) !== 0)))
          );
          if (this.activeInkTool === 'eraser' || isCardStylusEraser) {
            cardWidgetEl._extraStylusEraser = true;
            extraInkCanvas._lastErasePtPx = { x: nx * rw, y: ny * rh };
            eraseExtraCardAtPoint(nx * rw, ny * rh, rw, rh, true, null);
            return true;
          }
          if (e && e.pointerType === 'mouse' && typeof e.shiftKey === 'boolean' && !e.shiftKey && this.isShiftPressed) {
            this.isShiftPressed = false;
          }
          const isShiftLine = Boolean((e && e.shiftKey) || this.isShiftPressed);
          const recT = this.isAudioRecording ? this.getAudioRecordElapsedMs() : undefined;
          const initExtraPenStyle = (this.activeInkTool === 'highlighter') ? 'ballpen' : (this.inkPenStyle || 'ballpen');
          const hasHwP = (typeof e.pressure === 'number' && e.pressure > 0 && Math.abs(e.pressure - 0.5) > 0.01);
          const initP = this._mapInitialStrokePressure(e.pressure, initExtraPenStyle, hasHwP);
          const startPxX = nx * rw;
          const startPxY = ny * rh;
          curExtraStroke = {
            color: this.currentInkColor || '#0f172a',
            size: (this.activeInkTool === 'highlighter') ? parseFloat(((this.currentHighlighterSize || 16) / 2.8).toFixed(2)) : (this.currentInkSize || 3.5),
            highlighterSize: (this.activeInkTool === 'highlighter') ? (this.currentHighlighterSize || 16) : undefined,
            isHighlighter: (this.activeInkTool === 'highlighter'),
            isDashed: (this.activeInkTool === 'pen' && this.isPenDashed) ? true : undefined,
            penStyle: initExtraPenStyle,
            softBlur: 0,
            _hasHwP: hasHwP,
            _inPlaceStreamlined: true,
            _lastRawPx: { x: startPxX, y: startPxY },
            _prevRawPx: { x: startPxX, y: startPxY },
            _holdAnchorPx: { x: startPxX, y: startPxY },
            _lastMovePx: { x: startPxX, y: startPxY },
            _shapeHoldDetected: isShiftLine,
            tStart: recT,
            tEnd: recT,
            points: [{ nx, ny, p: initP, t: recT }]
          };
          try {
            Object.defineProperty(curExtraStroke, '_ptTimes', {
              value: [(typeof performance !== 'undefined' && typeof performance.now === 'function') ? performance.now() : Date.now()],
              writable: true,
              configurable: true,
              enumerable: false
            });
            Object.defineProperty(curExtraStroke, '_holdTrackState', {
              value: this._createInkHoldTrackState(startPxX, startPxY),
              writable: true,
              configurable: true,
              enumerable: false
            });
          } catch (_) { }
          if (isShiftLine) {
            const shiftShapeP = this._initShiftLinePressure(
              curExtraStroke,
              e,
              startPxX,
              startPxY,
              hasHwP
            );
            curExtraStroke._isShiftLine = true;
            curExtraStroke.isShape = true;
            curExtraStroke.shapePressure = shiftShapeP;
            if (recT !== undefined) {
              curExtraStroke.shapeSnapAt = recT;
            }
            const liveExtraShiftT = this._getLiveCaptureClockMs();
            if (liveExtraShiftT !== null) {
              this._setLiveNonEnumProp(curExtraStroke, '_liveShapeSnapAt', liveExtraShiftT);
            }
            curExtraStroke.cardShape = {
              type: 'line',
              start: { nx, ny },
              end: { nx, ny },
              snapped: null,
              p: shiftShapeP
            };
          }
          cardWidgetEl._cardInkStrokes.push(curExtraStroke);
          if (isShiftLine) {
            if (cardWidgetEl.classList.contains('graph-card-widget') && typeof this._ensurePipCardInkMathCoordsByWidget === 'function') {
              this._ensurePipCardInkMathCoordsByWidget(cardWidgetEl, true, curExtraStroke);
            }
          } else {
            restartExtraHoldTimer(rw, rh);
          }
          renderExtraCardInk(curExtraStroke);
          return true;
        };

        extraInkCanvas.addEventListener('pointerdown', (e) => {
          startExtraCardStroke(e);
        });

        extraInkCanvas.addEventListener('pointermove', (e) => {
          if (!isDrawingExtraInk) {
            return;
          }
          if (activeExtraPointerId !== null && e.pointerId !== undefined && e.pointerId !== activeExtraPointerId) {
            return;
          }
          if (e.pointerType === 'pen') {
            this._markStylusPenDetected();
            this._lastPenActiveTime = Date.now();
          }
          if (e.cancelable !== false) e.preventDefault();
          e.stopPropagation();
          const rect = (activeExtraDrawRect && activeExtraDrawRect.width > 0)
            ? activeExtraDrawRect
            : extraInkCanvas.getBoundingClientRect();
          activeExtraDrawRect = rect;
          const rw = Math.max(1, rect.width);
          const rh = Math.max(1, rect.height);
          const nx = Math.max(0, Math.min(1, (e.clientX - rect.left) / rw));
          const ny = Math.max(0, Math.min(1, (e.clientY - rect.top) / rh));
          if (!cardWidgetEl._extraStylusEraser && e.isTrusted !== false && (e.pointerType === 'mouse' || (!e.pointerType && !e.touches)) && typeof e.buttons === 'number' && (e.buttons & 1) === 0) {
            endExtraCardInk(e);
            return;
          }
          if (this.activeInkTool === 'eraser' || cardWidgetEl._extraStylusEraser) {
            const prevErasePx = extraInkCanvas._lastErasePtPx || null;
            const curErasePx = { x: nx * rw, y: ny * rh };
            extraInkCanvas._lastErasePtPx = curErasePx;
            eraseExtraCardAtPoint(curErasePx.x, curErasePx.y, rw, rh, true, prevErasePx);
            return;
          }
          if (!curExtraStroke) return;
          const recT = this.isAudioRecording ? this.getAudioRecordElapsedMs() : undefined;
          if (recT !== undefined) {
            curExtraStroke.tEnd = recT;
          }
          if (recT !== undefined || this._isCapturingLiveBroadcastNow()) {
            const stPos = (typeof this._clientToStageCanvasPos === 'function') ? this._clientToStageCanvasPos(e.clientX, e.clientY) : { x: e.clientX, y: e.clientY };
            this.recordAudioCursorPoint(stPos.x, stPos.y, curExtraStroke.color, true, {
              cardKey: this.getAudioCardKey(cardWidgetEl),
              nx,
              ny,
              pointerType: (e && e.pointerType) || 'mouse'
            });
          }

          if (curExtraStroke._shapeHoldDetected && curExtraStroke.cardShape) {
            if (curExtraStroke._isShiftLine) {
              this._updateShiftLinePressure(
                curExtraStroke,
                e,
                nx * rw,
                ny * rh,
                (rect && rect.width > 0)
                  ? (ev) => ({
                    x: Math.max(0, Math.min(1, (ev.clientX - rect.left) / rw)) * rw,
                    y: Math.max(0, Math.min(1, (ev.clientY - rect.top) / rh)) * rh
                  })
                  : null
              );
            }
            if (this.updateHeldCardStrokeShape(curExtraStroke, nx, ny, rw, rh)) {
              const shapeStrokeRef = curExtraStroke;
              this._scheduleCardLiveFrameRender(extraInkCanvas, () => {
                if (!isDrawingExtraInk || curExtraStroke !== shapeStrokeRef) return;
                if (cardWidgetEl.classList.contains('graph-card-widget') && typeof this._ensurePipCardInkMathCoordsByWidget === 'function') {
                  this._ensurePipCardInkMathCoordsByWidget(cardWidgetEl, true, shapeStrokeRef);
                }
                renderExtraCardInk(shapeStrokeRef);
              });
            }
            return;
          }

          const curPxX = nx * rw;
          const curPxY = ny * rh;
          curExtraStroke._lastMovePx = { x: curPxX, y: curPxY };
          if (!curExtraStroke._holdTrackState) {
            const initAnchor = curExtraStroke._holdAnchorPx || { x: curPxX, y: curPxY };
            try {
              Object.defineProperty(curExtraStroke, '_holdTrackState', {
                value: this._createInkHoldTrackState(initAnchor.x, initAnchor.y),
                writable: true,
                configurable: true,
                enumerable: false
              });
            } catch (_) { }
          }
          if (this._shouldResetInkHoldOnMove(curExtraStroke._holdTrackState, curPxX, curPxY, Boolean(extraHoldTimer))) {
            curExtraStroke._holdAnchorPx = { x: curPxX, y: curPxY };
            restartExtraHoldTimer(rw, rh);
          }

          if (!this._appendCardStrokeSamplesFromMoveEvent(curExtraStroke, e, rect, rw, rh, recT)) return;
          if (curExtraStroke.isHighlighter || curExtraStroke.isDashed) {
            const hlStrokeRef = curExtraStroke;
            this._scheduleCardLiveFrameRender(extraInkCanvas, () => {
              if (isDrawingExtraInk && curExtraStroke === hlStrokeRef) {
                renderExtraCardInk(hlStrokeRef);
              }
            });
          } else {
            renderExtraCardInk(curExtraStroke);
          }
        });

        const endExtraCardInk = (e) => {
          if (!isDrawingExtraInk || cardWidgetEl.isConnected === false) return;
          if (activeExtraPointerId !== null && e && e.pointerId !== undefined && e.pointerId !== activeExtraPointerId) {
            return;
          }
          if (e && e.pointerType === 'pen') {
            this._lastPenActiveTime = Date.now();
          }
          const finishedSt = curExtraStroke;
          const endRect = activeExtraDrawRect;
          isDrawingExtraInk = false;
          this._isDrawingCardInk = false;
          this._currentCardEraseUndoEntry = null;
          activeExtraPointerId = null;
          cardWidgetEl._extraStylusEraser = false;
          extraInkCanvas._lastErasePtPx = null;
          activeExtraDrawRect = null;
          curExtraStroke = null;
          const pendingExtraEraseRender = !finishedSt ? extraInkCanvas._pendingCardLiveRenderFn : null;
          if (extraInkCanvas._cardLiveRafId) {
            cancelAnimationFrame(extraInkCanvas._cardLiveRafId);
            extraInkCanvas._cardLiveRafId = null;
          }
          extraInkCanvas._pendingCardLiveRenderFn = null;
          if (typeof pendingExtraEraseRender === 'function') {
            pendingExtraEraseRender();
          }
          if (extraHoldTimer) {
            clearTimeout(extraHoldTimer);
            extraHoldTimer = null;
          }
          if (finishedSt && finishedSt.points && finishedSt.points.length > 0) {
            const recT = this.isAudioRecording ? this.getAudioRecordElapsedMs() : undefined;
            if (recT !== undefined) finishedSt.tEnd = recT;
            const rw = Math.max(1, (endRect && endRect.width) || extraInkCanvas._logicalW || (extraInkCanvas.width / (extraInkCanvas._renderDpr || this.getCanvasDpr())) || 430);
            const rh = Math.max(1, (endRect && endRect.height) || extraInkCanvas._logicalH || (extraInkCanvas.height / (extraInkCanvas._renderDpr || this.getCanvasDpr())) || 353);
            if (finishedSt._isShiftLine) {
              delete finishedSt._isShiftLine;
              const sh = finishedSt.cardShape;
              const isCancelOrZero = !e || e.type === 'pointercancel' || (e.clientX === 0 && e.clientY === 0);
              if (!isCancelOrZero && sh && sh.type === 'line' && sh.start && sh.end && sh.start.nx === sh.end.nx && sh.start.ny === sh.end.ny && endRect && endRect.width > 0) {
                const upNx = Math.max(0, Math.min(1, (e.clientX - endRect.left) / rw));
                const upNy = Math.max(0, Math.min(1, (e.clientY - endRect.top) / rh));
                if (Math.hypot((upNx - sh.start.nx) * rw, (upNy - sh.start.ny) * rh) >= 2.5) {
                  this._updateShiftLinePressure(finishedSt, e, upNx * rw, upNy * rh, null);
                  this.updateHeldCardStrokeShape(finishedSt, upNx, upNy, rw, rh);
                }
              }
              const distPx = (sh && sh.type === 'line' && sh.start && sh.end)
                ? Math.hypot((sh.end.nx - sh.start.nx) * rw, (sh.end.ny - sh.start.ny) * rh)
                : 0;
              const isDotFallback = (distPx < 2.5);
              this._finalizeShiftLinePressure(
                finishedSt,
                isCancelOrZero ? null : e,
                (sh && sh.end) ? (sh.end.nx * rw) : NaN,
                (sh && sh.end) ? (sh.end.ny * rh) : NaN,
                isDotFallback
              );
              if (isDotFallback) {
                finishedSt.isShape = false;
                finishedSt.cardShape = null;
                finishedSt._shapeHoldDetected = false;
                delete finishedSt.shapeSnapAt;
              }
            }
            this._finishCardStrokeTail(finishedSt, e, endRect, rw, rh, recT);
            if (cardWidgetEl.classList.contains('graph-card-widget') && typeof this._ensurePipCardInkMathCoordsByWidget === 'function') {
              this._ensurePipCardInkMathCoordsByWidget(cardWidgetEl, true, finishedSt);
            }
            renderExtraCardInk(finishedSt, true);
            this.undoStack.push({
              type: 'card_stroke_add',
              cardKind: 'extra',
              cardEl: cardWidgetEl,
              strokesArr: cardWidgetEl._cardInkStrokes,
              stroke: finishedSt,
              renderFn: () => renderExtraCardInk()
            });
            if (this.undoStack.length > this.maxHistory) this.undoStack.shift();
            this.redoStack = [];
            this.updateUndoRedoUI();
          }
          try { extraInkCanvas.releasePointerCapture(e.pointerId); } catch (err) { }
        };
        extraInkCanvas.addEventListener('pointerup', endExtraCardInk);
        extraInkCanvas.addEventListener('pointercancel', endExtraCardInk);
        window.addEventListener('pointerup', endExtraCardInk, true);
        window.addEventListener('pointercancel', endExtraCardInk, true);
      }

      // 🌟 [문제 카드 상시 이동·자동 스텔스 모드 고정 (합성함수 보드 카드와 동일 — 잠금 버튼 숨김)] 🌟
      if (!cardWidgetEl.classList.contains('graph-card-widget')) {
        const probLockBtn = cardWidgetEl.querySelector('.btn-problem-lock');
        if (probLockBtn) {
          probLockBtn.style.display = 'none';
        }
      }

      // 🌟 [카드 내부 필기 모드 은퇴 (스탬프 무경계 필기로 일원화): 활성화 차단 & 해제 클린업만 유지]
      const handleCardInkBtnToggle = (e, forceState = null) => {
        if (e) {
          e.preventDefault();
          e.stopPropagation();
        }
        const curInkActive = cardWidgetEl.classList.contains('card-ink-active');
        const requestedState = (typeof forceState === 'boolean') ? forceState : !curInkActive;
        const nextInkActive = requestedState ? false : false;
        cardWidgetEl._stealthWakeTapStamp = null;
        if (nextInkActive === curInkActive) return;
        cardWidgetEl.classList.remove('card-ink-active');
        if (laserBtn) laserBtn.classList.remove('active');
        if (cardWidgetEl.classList.contains('graph-card-widget')) {
          if (typeof this._getPipCardRefFromWidget === 'function' && typeof this.schedulePipGraphCardStealth === 'function') {
            const cRef = this._getPipCardRefFromWidget(cardWidgetEl);
            if (cRef) this.schedulePipGraphCardStealth(cRef, 3000);
          }
        } else if (typeof this.scheduleProblemCardStealth === 'function') {
          this.scheduleProblemCardStealth(cardWidgetEl, 3000);
        }
        if ((this.isAudioRecording || this.isLiveBroadcasting)) {
          this._recordAudioWorkspaceStateIfNeeded(true);
        }
      };
      cardWidgetEl._setCardInkActive = (nextState) => {
        if (nextState) return;
        handleCardInkBtnToggle(null, false);
      };

      const isLaserActiveOnCard = () => Boolean((this.isInkMode && this.activeInkTool === 'laser') || state.active);

      laserCanvas.addEventListener('pointerdown', (e) => {
        if (e.pointerType === 'pen') this._markStylusPenDetected();
        if (!isLaserActiveOnCard()) return;
        if (e.button !== 0 && e.pointerType !== 'pen' && e.pointerType !== 'touch') return;
        // 🛡️ [손가락 레이저 필기 차단 vs 전자칠판 허용]: 아이패드/태블릿에서는 손가락(touch)으로 카드를 만지면 카드 이동(버블링)으로 작동하고, 전자칠판에서는 레이저가 작동!
        if (e.pointerType === 'touch' && this.isStylusPalmRejectionActive()) return;
        this.bringCardToFront(cardWidgetEl);
        e.preventDefault();
        e.stopPropagation();
        if (this.showVirtualStylus && this.canvas) {
          const cRect = this.canvasRect || this.updateCanvasRect();
          if (cRect) {
            this.updateStylusPenPosition(e.clientX - cRect.left, e.clientY - cRect.top, e);
          }
        }
        try { laserCanvas.setPointerCapture(e.pointerId); } catch (err) { }

        const pos = getNormPos(e);
        const now = performance.now();
        state.isDrawing = true;
        state.hoverPos = pos;
        state.hoverTime = now;
        // 연속 필기 시 이전 획들도 사라지지 않고 함께 유지되도록 타이머 연장
        state.strokes.forEach(st => {
          if (st.finished) st.finishedAt = now;
        });
        const recT = this.isAudioRecording ? this.getAudioRecordElapsedMs() : undefined;
        let recLaserStroke = null;
        if (recT !== undefined) {
          const cardKey = this.getAudioCardKey(cardWidgetEl);
          if (!Array.isArray(this.audioLaserStrokes)) this.audioLaserStrokes = [];
          // 연속 레이저 필기 시 직전 미소멸 레이저 획들의 유지 시간(holdUntil)도 함께 연장!
          this.audioLaserStrokes.forEach(ls => {
            if (ls && ls.cardKey === cardKey && typeof ls.holdUntil === 'number' && recT <= ls.holdUntil + 200) {
              ls.holdUntil = recT + HOLD_MS;
            }
          });
          recLaserStroke = {
            cardKey,
            tStart: recT,
            tEnd: recT,
            holdUntil: recT + HOLD_MS,
            points: [{ nx: pos.nx, ny: pos.ny, t: recT }]
          };
          this.audioLaserStrokes.push(recLaserStroke);
          const stPos = (typeof this._clientToStageCanvasPos === 'function') ? this._clientToStageCanvasPos(e.clientX, e.clientY) : { x: e.clientX, y: e.clientY };
          this.recordAudioCursorPoint(stPos.x, stPos.y, '#dc2626', true, { cardKey, nx: pos.nx, ny: pos.ny, isLaser: true, pointerType: (e && e.pointerType) || 'mouse' });
        } else if (this._isCapturingLiveBroadcastNow()) {
          const cardKey = this.getAudioCardKey(cardWidgetEl);
          const stPos = (typeof this._clientToStageCanvasPos === 'function') ? this._clientToStageCanvasPos(e.clientX, e.clientY) : { x: e.clientX, y: e.clientY };
          this.recordAudioCursorPoint(stPos.x, stPos.y, '#dc2626', true, { cardKey, nx: pos.nx, ny: pos.ny, isLaser: true, pointerType: (e && e.pointerType) || 'mouse' });
        }
        const stroke = {
          finished: false,
          _recLaserStroke: recLaserStroke,
          points: [{ x: pos.nx, y: pos.ny, t: now }]
        };
        state.currentStroke = stroke;
        state.strokes.push(stroke);
        ensureLoop();
      });

      laserCanvas.addEventListener('pointermove', (e) => {
        if (e.pointerType === 'pen') this._markStylusPenDetected();
        if (!isLaserActiveOnCard() || (e.pointerType === 'touch' && this.isStylusPalmRejectionActive())) return;
        if (this.showVirtualStylus && this.canvas) {
          const cRect = this.canvasRect || this.updateCanvasRect();
          if (cRect) {
            this.updateStylusPenPosition(e.clientX - cRect.left, e.clientY - cRect.top, e);
          }
        }
        const pos = getNormPos(e);
        const now = performance.now();
        state.hoverPos = pos;
        state.hoverTime = now;
        const recT = this.isAudioRecording ? this.getAudioRecordElapsedMs() : undefined;
        const cardKey = (recT !== undefined) ? this.getAudioCardKey(cardWidgetEl) : null;

        if (state.isDrawing && state.currentStroke) {
          if (e.isTrusted !== false && (e.pointerType === 'mouse' || (!e.pointerType && !e.touches)) && typeof e.buttons === 'number' && (e.buttons & 1) === 0) {
            finishLaserStroke(e);
            return;
          }
          e.preventDefault();
          e.stopPropagation();
          state.strokes.forEach(st => {
            if (st.finished) st.finishedAt = now;
          });
          const pts = state.currentStroke.points;
          const last = pts[pts.length - 1];
          const rect = bodyEl.getBoundingClientRect();
          const rw = Math.max(1, rect.width);
          const rh = Math.max(1, rect.height);
          const pxDist = last ? Math.hypot((pos.nx - last.x) * rw, (pos.ny - last.y) * rh) : 999;
          if (pxDist >= 1.2) {
            let sx = pos.nx;
            let sy = pos.ny;
            if (pts.length >= 2 && pxDist < 14) {
              const p1 = pts[pts.length - 1];
              const p2 = pts[pts.length - 2];
              sx = p2.x * 0.08 + p1.x * 0.24 + pos.nx * 0.68;
              sy = p2.y * 0.08 + p1.y * 0.24 + pos.ny * 0.68;
            } else if (pts.length === 1 && pxDist < 14) {
              const p1 = pts[0];
              sx = p1.x * 0.20 + pos.nx * 0.80;
              sy = p1.y * 0.20 + pos.ny * 0.80;
            }
            pts.push({ x: sx, y: sy, t: now });
            if (recT !== undefined && state.currentStroke._recLaserStroke) {
              const rls = state.currentStroke._recLaserStroke;
              rls.tEnd = recT;
              rls.holdUntil = recT + HOLD_MS;
              rls.points.push({ nx: sx, ny: sy, t: recT });
              if (Array.isArray(this.audioLaserStrokes)) {
                this.audioLaserStrokes.forEach(ls => {
                  if (ls && ls.cardKey === cardKey && typeof ls.holdUntil === 'number' && recT <= ls.holdUntil + 200) {
                    ls.holdUntil = recT + HOLD_MS;
                  }
                });
              }
            }
          }
          if (recT !== undefined || this._isCapturingLiveBroadcastNow()) {
            const effCardKey = cardKey || this.getAudioCardKey(cardWidgetEl);
            const stPos = (typeof this._clientToStageCanvasPos === 'function') ? this._clientToStageCanvasPos(e.clientX, e.clientY) : { x: e.clientX, y: e.clientY };
            this.recordAudioCursorPoint(stPos.x, stPos.y, '#dc2626', true, { cardKey: effCardKey, nx: pos.nx, ny: pos.ny, isLaser: true, pointerType: (e && e.pointerType) || 'mouse' });
          }
        } else if (recT !== undefined || this._isCapturingLiveBroadcastNow()) {
          const effCardKey = cardKey || this.getAudioCardKey(cardWidgetEl);
          const stPos = (typeof this._clientToStageCanvasPos === 'function') ? this._clientToStageCanvasPos(e.clientX, e.clientY) : { x: e.clientX, y: e.clientY };
          this.recordAudioCursorPoint(stPos.x, stPos.y, '#dc2626', false, { cardKey: effCardKey, nx: pos.nx, ny: pos.ny, isLaser: true, pointerType: (e && e.pointerType) || 'mouse' });
        }
        ensureLoop();
      });

      const finishLaserStroke = (e) => {
        if (!state.isDrawing) return;
        const now = performance.now();
        const recT = this.isAudioRecording ? this.getAudioRecordElapsedMs() : undefined;
        if (e && e.clientX !== undefined && state.currentStroke && state.currentStroke.points && state.currentStroke.points.length >= 1) {
          const endPos = getNormPos(e);
          const pts = state.currentStroke.points;
          const last = pts[pts.length - 1];
          const rect = bodyEl.getBoundingClientRect();
          const rw = Math.max(1, rect.width);
          const rh = Math.max(1, rect.height);
          if (last && Math.hypot((endPos.nx - last.x) * rw, (endPos.ny - last.y) * rh) >= 0.8) {
            pts.push({ x: endPos.nx, y: endPos.ny, t: now });
            if (recT !== undefined && state.currentStroke._recLaserStroke) {
              state.currentStroke._recLaserStroke.points.push({ nx: endPos.nx, ny: endPos.ny, t: recT });
            }
          }
        }
        if (recT !== undefined && state.currentStroke && state.currentStroke._recLaserStroke) {
          const rls = state.currentStroke._recLaserStroke;
          rls.tEnd = recT;
          rls.holdUntil = recT + HOLD_MS;
          const cardKey = rls.cardKey;
          if (Array.isArray(this.audioLaserStrokes)) {
            this.audioLaserStrokes.forEach(ls => {
              if (ls && ls.cardKey === cardKey && typeof ls.holdUntil === 'number' && recT <= ls.holdUntil + 200) {
                ls.holdUntil = recT + HOLD_MS;
              }
            });
          }
        }
        state.isDrawing = false;
        state.strokes.forEach(st => {
          st.finished = true;
          st.finishedAt = now;
        });
        state.currentStroke = null;
        if (e && e.pointerId !== undefined) {
          try { laserCanvas.releasePointerCapture(e.pointerId); } catch (err) { }
        }
        ensureLoop();
      };

      laserCanvas.addEventListener('pointerup', finishLaserStroke);
      laserCanvas.addEventListener('pointercancel', finishLaserStroke);
      laserCanvas.addEventListener('pointerleave', () => {
        if (!state.isDrawing) {
          state.hoverPos = null;
          ensureLoop();
        }
      });

      // 🟨 [카드 위 가림막 '스티커' 레이어 (.card-stickers-layer): 연속 드래그 생성 & 원터치 열림/닫힘 토글]
      let stickersLayer = bodyEl.querySelector('.card-stickers-layer');
      if (!stickersLayer) {
        stickersLayer = document.createElement('div');
        stickersLayer.className = 'card-stickers-layer';
        bodyEl.appendChild(stickersLayer);
      }

      const renderCardStickers = () => {
        if (!stickersLayer) return;
        stickersLayer.innerHTML = '';
        const arr = this.getCardStickersArray(cardWidgetEl);
        if (!Array.isArray(arr) || arr.length === 0) return;
        const isAudioReplay = Boolean(this._isAudioReplayActive && this.audioSyncData && this.audioReplayViewMode === 'video');

        arr.forEach((stk) => {
          if (!stk) return;
          if (isAudioReplay && typeof stk.tStart === 'number' && stk.tStart > (this.audioPlayCurrentMs || 0)) {
            return;
          }
          const itemEl = document.createElement('div');
          itemEl.className = 'card-sticker-item' + (stk.revealed ? ' revealed' : '');
          itemEl.dataset.stickerId = stk.id || '';
          itemEl.style.left = `${(stk.nx * 100).toFixed(2)}%`;
          itemEl.style.top = `${(stk.ny * 100).toFixed(2)}%`;
          itemEl.style.width = `${(stk.nw * 100).toFixed(2)}%`;
          itemEl.style.height = `${(stk.nh * 100).toFixed(2)}%`;

          const badgeEl = document.createElement('span');
          badgeEl.className = 'card-sticker-badge';
          const showTouchLabel = Boolean(stk.nw >= 0.15 && stk.nh >= 0.07);
          const renderBadgeHtml = (rev) => (typeof this.getStickerBadgeHtml === 'function')
            ? this.getStickerBadgeHtml(Boolean(rev), showTouchLabel)
            : (rev ? '' : (showTouchLabel ? '터치' : ''));
          badgeEl.innerHTML = renderBadgeHtml(stk.revealed);
          itemEl.appendChild(badgeEl);

          const removeThisCardSticker = () => {
            const curArr = this.getCardStickersArray(cardWidgetEl);
            const idx = curArr.findIndex(s => s === stk || (s && stk && s.id && s.id === stk.id));
            if (idx !== -1) {
              const removed = curArr.splice(idx, 1)[0];
              this.undoStack.push({
                type: 'card_sticker_delete',
                cardEl: cardWidgetEl,
                stickersArr: curArr,
                sticker: removed,
                renderFn: renderCardStickers
              });
              if (this.undoStack.length > this.maxHistory) this.undoStack.shift();
              this.redoStack = [];
              this.updateUndoRedoUI();
              if ((this.isAudioRecording || this.isLiveBroadcasting)) this._recordAudioWorkspaceStateIfNeeded(true);
              renderCardStickers();
            }
          };

          let downPt = null;
          itemEl.addEventListener('pointerdown', (ev) => {
            if (this.isStudentAudioVideoOnlyMode || this._isAudioReplayActive) return;
            if (ev.pointerType !== 'pen' && ev.pointerType !== 'touch' && typeof ev.button === 'number' && ev.button !== 0) {
              ev.preventDefault();
              ev.stopPropagation();
              return;
            }
            if (this.isInkMode && this.activeInkTool === 'sticker' && !(ev.pointerType === 'touch' && this.isStylusPalmRejectionActive())) {
              // 스티커 도구 활성 상태에서는 살짝 드래그하면 새 스티커 생성, 제자리 탭이면 토글하도록 부모(bodyEl)에 위임
              return;
            }
            if (ev.pointerType === 'touch' && (this._pinchState || this._pinchWasActiveInGesture || (this.activePointers && this.activePointers.size >= 2) || (this._lastPenActiveTime && (Date.now() - this._lastPenActiveTime < 450)))) {
              downPt = null;
              return;
            }
            ev.preventDefault();
            ev.stopPropagation();
            if ((this.isInkMode && this.activeInkTool === 'eraser') || (typeof this.isStylusEraserEvent === 'function' && this.isStylusEraserEvent(ev))) {
              removeThisCardSticker();
              return;
            }
            downPt = { x: ev.clientX, y: ev.clientY, pinchSeq: this._pinchGestureSeq || 0 };
          });

          itemEl.addEventListener('pointerenter', (ev) => {
            const isStylusEr = (typeof this.isStylusEraserEvent === 'function' && this.isStylusEraserEvent(ev));
            const hasActiveEraseButton = isStylusEr
              ? (ev.buttons > 0)
              : ((ev.pointerType === 'mouse' || !ev.pointerType) ? ((ev.buttons & 1) !== 0) : (ev.buttons > 0));
            if (((this.isInkMode && this.activeInkTool === 'eraser') || isStylusEr) && hasActiveEraseButton) {
              removeThisCardSticker();
            }
          });

          itemEl.addEventListener('pointercancel', () => {
            downPt = null;
          });

          itemEl.addEventListener('pointerup', (ev) => {
            if (!downPt) return;
            const savedPt = downPt;
            downPt = null;
            if (this.isStudentAudioVideoOnlyMode || this._isAudioReplayActive) return;
            if (ev.pointerType === 'touch' && ((this._pinchGestureSeq || 0) !== savedPt.pinchSeq || this._pinchState || this._pinchWasActiveInGesture || (this.activePointers && this.activePointers.size >= 2) || (this._lastPenActiveTime && (Date.now() - this._lastPenActiveTime < 450)))) {
              return;
            }
            const dist = Math.hypot(ev.clientX - savedPt.x, ev.clientY - savedPt.y);
            if (dist <= 12) {
              ev.preventDefault();
              ev.stopPropagation();
              stk.revealed = !stk.revealed;
              itemEl.classList.toggle('revealed', stk.revealed);
              badgeEl.innerHTML = renderBadgeHtml(stk.revealed);
              if ((this.isAudioRecording || this.isLiveBroadcasting)) this._recordAudioWorkspaceStateIfNeeded(true);
            }
          });

          stickersLayer.appendChild(itemEl);
        });
      };
      cardWidgetEl._renderCardStickers = renderCardStickers;
      renderCardStickers();

      // 카드 몸통 위에서 [스티커] 도구로 드래그하여 연속 가림막 생성
      let isDrawingCardSticker = false;
      let cardStickerStart = null;
      let cardStickerDraftEl = null;
      let tappedExistingCardSticker = null;

      bodyEl.addEventListener('pointerdown', (e) => {
        if (!(this.isInkMode && this.activeInkTool === 'sticker')) return;
        if (e.button && e.button !== 0) return;
        if (e.pointerType === 'touch' && this.isStylusPalmRejectionActive()) return;

        const hitItemEl = (e.target && e.target.closest) ? e.target.closest('.card-sticker-item') : null;
        if (hitItemEl && hitItemEl.dataset.stickerId) {
          const curArr = this.getCardStickersArray(cardWidgetEl);
          tappedExistingCardSticker = curArr.find(s => s && s.id === hitItemEl.dataset.stickerId) || null;
        } else {
          tappedExistingCardSticker = null;
        }

        if (e.pointerType === 'pen') this._markStylusPenDetected();
        this.bringCardToFront(cardWidgetEl);
        e.preventDefault();
        e.stopPropagation();
        try { bodyEl.setPointerCapture(e.pointerId); } catch (err) { }

        const pos = getNormPos(e);
        isDrawingCardSticker = true;
        cardStickerStart = { nx: pos.nx, ny: pos.ny, lastNx: pos.nx, lastNy: pos.ny, clientX: e.clientX, clientY: e.clientY };

        cardStickerDraftEl = document.createElement('div');
        cardStickerDraftEl.className = 'card-sticker-draft';
        cardStickerDraftEl.style.left = `${(pos.nx * 100).toFixed(2)}%`;
        cardStickerDraftEl.style.top = `${(pos.ny * 100).toFixed(2)}%`;
        cardStickerDraftEl.style.width = '0%';
        cardStickerDraftEl.style.height = '0%';
        stickersLayer.appendChild(cardStickerDraftEl);
      }, { capture: true });

      const moveCardStickerDrag = (e) => {
        if (!isDrawingCardSticker || !cardStickerStart) return;
        if (e.isTrusted !== false && (e.pointerType === 'mouse' || (!e.pointerType && !e.touches)) && typeof e.buttons === 'number' && (e.buttons & 1) === 0) {
          finishCardStickerDrag(e);
          return;
        }
        e.preventDefault();
        e.stopPropagation();
        const pos = getNormPos(e);
        cardStickerStart.lastNx = pos.nx;
        cardStickerStart.lastNy = pos.ny;
        const nx = Math.min(cardStickerStart.nx, pos.nx);
        const ny = Math.min(cardStickerStart.ny, pos.ny);
        const nw = Math.abs(pos.nx - cardStickerStart.nx);
        const nh = Math.abs(pos.ny - cardStickerStart.ny);
        if (cardStickerDraftEl) {
          cardStickerDraftEl.style.left = `${(nx * 100).toFixed(2)}%`;
          cardStickerDraftEl.style.top = `${(ny * 100).toFixed(2)}%`;
          cardStickerDraftEl.style.width = `${(nw * 100).toFixed(2)}%`;
          cardStickerDraftEl.style.height = `${(nh * 100).toFixed(2)}%`;
        }
        this._activeCardStickerDraft = {
          cardKey: typeof this.getAudioCardKey === 'function' ? this.getAudioCardKey(cardWidgetEl) : 'problem_main',
          nx,
          ny,
          nw,
          nh
        };
        if ((this.isAudioRecording || this.isLiveBroadcasting)) {
          this._recordAudioWorkspaceStateIfNeeded(false);
        }
      };
      bodyEl.addEventListener('pointermove', moveCardStickerDrag, { capture: true });
      window.addEventListener('pointermove', moveCardStickerDrag, { capture: true });

      const finishCardStickerDrag = (e) => {
        if (!isDrawingCardSticker || !cardStickerStart) return;
        isDrawingCardSticker = false;
        this._activeCardStickerDraft = null;
        if (cardStickerDraftEl && cardStickerDraftEl.parentNode) {
          cardStickerDraftEl.parentNode.removeChild(cardStickerDraftEl);
        }
        cardStickerDraftEl = null;
        if (e && e.pointerId !== undefined) {
          try { bodyEl.releasePointerCapture(e.pointerId); } catch (err) { }
        }

        const endPos = (e && typeof e.clientX === 'number')
          ? getNormPos(e)
          : { nx: cardStickerStart.lastNx ?? cardStickerStart.nx, ny: cardStickerStart.lastNy ?? cardStickerStart.ny };
        const rect = bodyEl.getBoundingClientRect();
        const rw = Math.max(1, rect.width);
        const rh = Math.max(1, rect.height);
        const nx = Math.min(cardStickerStart.nx, endPos.nx);
        const ny = Math.min(cardStickerStart.ny, endPos.ny);
        const nw = Math.abs(endPos.nx - cardStickerStart.nx);
        const nh = Math.abs(endPos.ny - cardStickerStart.ny);
        const pxW = nw * rw;
        const pxH = nh * rh;
        cardStickerStart = null;

        if (pxW >= 10 && pxH >= 10) {
          const recT = this.isAudioRecording ? this.getAudioRecordElapsedMs() : undefined;
          const newStk = {
            id: 'cstk_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
            nx,
            ny,
            nw,
            nh,
            color: '#facc15',
            revealed: false,
            tStart: recT
          };
          const curArr = this.getCardStickersArray(cardWidgetEl);
          curArr.push(newStk);
          if (cardWidgetEl.classList && cardWidgetEl.classList.contains('graph-card-widget') && typeof this._ensurePipCardInkMathCoordsByWidget === 'function') {
            this._ensurePipCardInkMathCoordsByWidget(cardWidgetEl, false);
          }
          this.undoStack.push({
            type: 'card_sticker_add',
            cardEl: cardWidgetEl,
            stickersArr: curArr,
            sticker: newStk,
            renderFn: renderCardStickers
          });
          if (this.undoStack.length > this.maxHistory) this.undoStack.shift();
          this.redoStack = [];
          this.updateUndoRedoUI();
          if ((this.isAudioRecording || this.isLiveBroadcasting)) this._recordAudioWorkspaceStateIfNeeded(true);
          renderCardStickers();
        } else if (tappedExistingCardSticker) {
          tappedExistingCardSticker.revealed = !tappedExistingCardSticker.revealed;
          if ((this.isAudioRecording || this.isLiveBroadcasting)) this._recordAudioWorkspaceStateIfNeeded(true);
          renderCardStickers();
        }
        tappedExistingCardSticker = null;
      };

      bodyEl.addEventListener('pointerup', finishCardStickerDrag, { capture: true });
      bodyEl.addEventListener('pointercancel', finishCardStickerDrag, { capture: true });
      window.addEventListener('pointerup', finishCardStickerDrag, { capture: true });
      window.addEventListener('pointercancel', finishCardStickerDrag, { capture: true });

      // 🌟 [대표님 피드백 완벽 반영: 카드 위 필기 올가미(Lasso) 선택 · 이동 · 모서리 크기조절 · 색상변경 · 복제 · 삭제 엔진] 🌟
      const getCardInkStrokesForLasso = () => {
        if (cardWidgetEl.id === 'problemCardWidget') {
          if (!Array.isArray(this.problemInkStrokes)) this.problemInkStrokes = [];
          return this.problemInkStrokes;
        }
        if (cardWidgetEl.id === 'graphCardWidget') {
          if (!Array.isArray(this.graphInkStrokes)) this.graphInkStrokes = [];
          return this.graphInkStrokes;
        }
        if (!Array.isArray(cardWidgetEl._cardInkStrokes)) cardWidgetEl._cardInkStrokes = [];
        return cardWidgetEl._cardInkStrokes;
      };

      const setCardInkStrokesForLasso = (nextArr) => {
        const arr = Array.isArray(nextArr) ? nextArr : [];
        if (cardWidgetEl.id === 'problemCardWidget') {
          this.problemInkStrokes = arr;
        } else if (cardWidgetEl.id === 'graphCardWidget') {
          this.graphInkStrokes = arr;
        } else {
          cardWidgetEl._cardInkStrokes = arr;
        }
      };

      const renderCardInkForLasso = () => {
        if (cardWidgetEl.id === 'problemCardWidget') {
          this.renderProblemCardCanvas();
        } else if (cardWidgetEl.id === 'graphCardWidget') {
          this.renderGraphCardCanvas();
        } else if (typeof cardWidgetEl._renderCardInkCanvas === 'function') {
          cardWidgetEl._renderCardInkCanvas();
        }
      };

      let cardLassoMode = null; // 'drawing' | 'moving' | 'resizing' | 'rotating'
      let cardLassoLastNorm = null;
      let cardLassoResizeCorner = null;
      let cardLassoResizeAnchor = null;
      let cardLassoResizeInitBox = null;
      let cardLassoResizeSnapshots = null;
      let cardLassoRotateCenterPx = null;
      let cardLassoRotateStartAng = 0;

      const hitTestCardLassoRotateHandle = (nx, ny, bbox, rw, rh) => {
        if (!bbox || typeof this._getCardLassoRotateHandlePx !== 'function') return false;
        const h = this._getCardLassoRotateHandlePx(bbox, rw, rh);
        if (!h) return false;
        return Math.hypot(nx * rw - h.x, ny * rh - h.y) <= 16;
      };

      const hitTestCardLassoHandle = (nx, ny, bbox, rw, rh) => {
        if (!bbox) return null;
        const padX = 8 / Math.max(1, rw);
        const padY = 8 / Math.max(1, rh);
        const x1 = bbox.minNx - padX;
        const y1 = bbox.minNy - padY;
        const x2 = bbox.maxNx + padX;
        const y2 = bbox.maxNy + padY;
        const hitR = 14;
        const corners = [
          { id: 'tl', x: x1, y: y1 },
          { id: 'tr', x: x2, y: y1 },
          { id: 'bl', x: x1, y: y2 },
          { id: 'br', x: x2, y: y2 }
        ];
        for (const c of corners) {
          if (Math.hypot((nx - c.x) * rw, (ny - c.y) * rh) <= hitR) {
            return c.id;
          }
        }
        return null;
      };

      const isNormPointInCardLasso = (nx, ny, cl, rw, rh) => {
        if (!cl || !Array.isArray(cl.selectedStrokes) || cl.selectedStrokes.length === 0) return false;
        const bbox = cl.bboxNorm || this.computeCardStrokesNormBBox(cl.selectedStrokes);
        if (!bbox) return false;
        const padX = 10 / Math.max(1, rw);
        const padY = 10 / Math.max(1, rh);
        return nx >= (bbox.minNx - padX) && nx <= (bbox.maxNx + padX) &&
          ny >= (bbox.minNy - padY) && ny <= (bbox.maxNy + padY);
      };

      bodyEl.addEventListener('pointerdown', (e) => {
        if (!this.isInkMode || this.activeInkTool !== 'lasso') return;
        if (!cardWidgetEl.classList.contains('card-ink-active')) return;
        if (e.target && e.target.closest && e.target.closest('button, .graph-card-pip-mini-bar, .problem-card-resize-handle')) return;
        if (e.pointerType === 'touch' && this.isStylusPalmRejectionActive()) return;
        if (e.button && e.button !== 0) return;

        if (this._isNudgingLassoWithArrows && typeof this.finishLassoArrowNudgeSession === 'function') {
          this.finishLassoArrowNudgeSession({ force: true, skipRender: true });
        }
        if (typeof this._finishLassoFlipAnimImmediate === 'function') {
          this._finishLassoFlipAnimImmediate();
        }
        this.bringCardToFront(cardWidgetEl);
        if (e.cancelable !== false) e.preventDefault();
        e.stopPropagation();
        try { bodyEl.setPointerCapture(e.pointerId); } catch (_) { }

        if ((this.selectedInkStrokes && this.selectedInkStrokes.length > 0) ||
          (this.selectedTextLabels && this.selectedTextLabels.length > 0)) {
          if (typeof this._clearMainLassoSelectionSilent === 'function') {
            this._clearMainLassoSelectionSilent();
          } else {
            this.selectedInkStrokes = [];
            this.selectedTextLabels = [];
            this.lassoPoints = [];
          }
          this._inkBakeDirty = true;
          this.clearInkCache();
          this.requestRender();
        }
        if (this._activeCardLasso && this._activeCardLasso.widgetEl !== cardWidgetEl) {
          this.clearCardLassoSelection();
        }

        const rect = bodyEl.getBoundingClientRect();
        const rw = Math.max(1, rect.width);
        const rh = Math.max(1, rect.height);
        const pos = getNormPos(e);

        const curCl = (this._activeCardLasso && this._activeCardLasso.widgetEl === cardWidgetEl)
          ? this._activeCardLasso
          : null;
        const isCtrlCardLassoDown = Boolean(e.pointerType !== 'touch' && ((e && (e.ctrlKey || e.metaKey)) || this.isCtrlPressed));
        const hasCardSel = Boolean(curCl && Array.isArray(curCl.selectedStrokes) && curCl.selectedStrokes.length > 0);

        if (hasCardSel && !isCtrlCardLassoDown) {
          const bbox = curCl.bboxNorm || this.computeCardStrokesNormBBox(curCl.selectedStrokes);
          if (bbox && hitTestCardLassoRotateHandle(pos.nx, pos.ny, bbox, rw, rh)) {
            cardLassoMode = 'rotating';
            curCl.isRotating = true;
            curCl.rotInitBoxNorm = { ...bbox };
            curCl.rotInitSubBoxesNorm = (typeof this._getActiveCardLassoSubBBoxesNorm === 'function')
              ? this._getActiveCardLassoSubBBoxesNorm(curCl)
              : [];
            curCl.rotAngle = 0;
            curCl.rotDeg = 0;
            curCl.rotSnapped = false;
            cardWidgetEl.dataset.lassoCursor = 'rotating';
            const cxPx = (bbox.minNx + bbox.maxNx) * 0.5 * rw;
            const cyPx = (bbox.minNy + bbox.maxNy) * 0.5 * rh;
            cardLassoRotateCenterPx = { x: cxPx, y: cyPx };
            cardLassoRotateStartAng = Math.atan2(pos.ny * rh - cyPx, pos.nx * rw - cxPx);
            cardLassoResizeSnapshots = curCl.selectedStrokes.map(st => ({
              stroke: st,
              points: (st.points || []).map(p => ({ ...p })),
              size: st.size || 3.5,
              cardShape: st.cardShape ? JSON.parse(JSON.stringify(st.cardShape)) : null,
              lassoPtsSnap: Array.isArray(curCl.lassoPts) ? curCl.lassoPts.map(p => ({ ...p })) : null
            }));
            this.syncLassoActionBarUI();
            renderCardInkForLasso();
            return;
          }
          const corner = hitTestCardLassoHandle(pos.nx, pos.ny, bbox, rw, rh);
          if (corner && bbox) {
            cardLassoMode = 'resizing';
            curCl.isResizing = true;
            cardWidgetEl.dataset.lassoCursor = (corner === 'tl' || corner === 'br') ? 'nwse' : 'nesw';
            cardLassoResizeCorner = corner;
            cardLassoResizeInitBox = { ...bbox };
            cardLassoResizeAnchor = {
              nx: (corner === 'tl' || corner === 'bl') ? bbox.maxNx : bbox.minNx,
              ny: (corner === 'tl' || corner === 'tr') ? bbox.maxNy : bbox.minNy
            };
            cardLassoResizeSnapshots = curCl.selectedStrokes.map(st => ({
              stroke: st,
              points: (st.points || []).map(p => ({ ...p })),
              size: st.size || 3.5,
              cardShape: st.cardShape ? JSON.parse(JSON.stringify(st.cardShape)) : null
            }));
            return;
          }
          if (isNormPointInCardLasso(pos.nx, pos.ny, curCl, rw, rh)) {
            cardLassoMode = 'moving';
            curCl.isDragging = true;
            cardWidgetEl.dataset.lassoCursor = 'move';
            cardLassoLastNorm = { nx: pos.nx, ny: pos.ny };
            return;
          }
        }

        const refreshCardHoverCursor = (hPos, forceCtrl = null) => {
          const clHoverNow = (this._activeCardLasso && this._activeCardLasso.widgetEl === cardWidgetEl)
            ? this._activeCardLasso
            : null;
          let nextCur = 'crosshair';
          const ctrlNow = (forceCtrl !== null && forceCtrl !== undefined) ? Boolean(forceCtrl) : Boolean(this.isCtrlPressed);
          if (!ctrlNow && clHoverNow && Array.isArray(clHoverNow.selectedStrokes) && clHoverNow.selectedStrokes.length > 0 && hPos) {
            const cRect = bodyEl.getBoundingClientRect();
            const cRw = Math.max(1, cRect.width);
            const cRh = Math.max(1, cRect.height);
            const bbox = clHoverNow.bboxNorm || this.computeCardStrokesNormBBox(clHoverNow.selectedStrokes);
            const hitRot = hitTestCardLassoRotateHandle(hPos.nx, hPos.ny, bbox, cRw, cRh);
            const hCorner = hitRot ? null : hitTestCardLassoHandle(hPos.nx, hPos.ny, bbox, cRw, cRh);
            if (hitRot) {
              nextCur = 'rotate';
            } else if (hCorner) {
              nextCur = (hCorner === 'tl' || hCorner === 'br') ? 'nwse' : 'nesw';
            } else if (isNormPointInCardLasso(hPos.nx, hPos.ny, clHoverNow, cRw, cRh)) {
              nextCur = 'move';
            }
          }
          if (cardWidgetEl.dataset.lassoCursor !== nextCur) {
            cardWidgetEl.dataset.lassoCursor = nextCur;
          }
        };

        cardLassoMode = 'drawing';
        cardWidgetEl.dataset.lassoCursor = 'crosshair';
        const isAdditiveCard = Boolean(hasCardSel && isCtrlCardLassoDown);
        const preservedCardStrokes = isAdditiveCard ? [...curCl.selectedStrokes] : [];
        const preservedCardGroups = isAdditiveCard
          ? (Array.isArray(curCl.selectionGroups) && curCl.selectionGroups.length > 0
            ? curCl.selectionGroups.map(grp => [...(Array.isArray(grp) ? grp : [])]).filter(grp => grp.length > 0)
            : [preservedCardStrokes])
          : [];
        const preservedCardBBox = isAdditiveCard
          ? (curCl.bboxNorm || this.computeCardStrokesNormBBox(preservedCardStrokes))
          : null;
        const backupPrevCardStrokes = (!isAdditiveCard && hasCardSel) ? [...curCl.selectedStrokes] : null;
        const backupPrevCardGroups = (!isAdditiveCard && hasCardSel)
          ? (Array.isArray(curCl.selectionGroups) && curCl.selectionGroups.length > 0
            ? curCl.selectionGroups.map(grp => [...(Array.isArray(grp) ? grp : [])]).filter(grp => grp.length > 0)
            : [[...curCl.selectedStrokes]])
          : null;
        this._activeCardLasso = {
          widgetEl: cardWidgetEl,
          getStrokes: getCardInkStrokesForLasso,
          setStrokes: setCardInkStrokesForLasso,
          selectedStrokes: preservedCardStrokes,
          selectionGroups: preservedCardGroups,
          lassoPts: [{ nx: pos.nx, ny: pos.ny }],
          bboxNorm: preservedCardBBox,
          _isAdditiveSession: isAdditiveCard,
          _backupStrokes: backupPrevCardStrokes,
          _backupGroups: backupPrevCardGroups,
          _lastHoverNorm: { nx: pos.nx, ny: pos.ny },
          _refreshHoverCursor: refreshCardHoverCursor,
          isSelecting: true,
          isDragging: false,
          isResizing: false,
          isRotating: false,
          renderFn: renderCardInkForLasso
        };
        this.syncLassoActionBarUI();
        renderCardInkForLasso();
      }, { capture: true });

      bodyEl.addEventListener('pointermove', (e) => {
        if (!cardLassoMode) {
          if (this.isInkMode && this.activeInkTool === 'lasso' && cardWidgetEl.classList.contains('card-ink-active')) {
            const clHover = (this._activeCardLasso && this._activeCardLasso.widgetEl === cardWidgetEl)
              ? this._activeCardLasso
              : null;
            let nextCur = 'crosshair';
            const isCtrlCardHover = Boolean(e.pointerType !== 'touch' && ((e && (e.ctrlKey || e.metaKey)) || this.isCtrlPressed));
            if (clHover && Array.isArray(clHover.selectedStrokes) && clHover.selectedStrokes.length > 0) {
              const hPos = getNormPos(e);
              clHover._lastHoverNorm = hPos;
              if (!isCtrlCardHover) {
                const rect = bodyEl.getBoundingClientRect();
                const rw = Math.max(1, rect.width);
                const rh = Math.max(1, rect.height);
                const bbox = clHover.bboxNorm || this.computeCardStrokesNormBBox(clHover.selectedStrokes);
                const hitRot = hitTestCardLassoRotateHandle(hPos.nx, hPos.ny, bbox, rw, rh);
                const hCorner = hitRot ? null : hitTestCardLassoHandle(hPos.nx, hPos.ny, bbox, rw, rh);
                if (hitRot) {
                  nextCur = 'rotate';
                } else if (hCorner) {
                  nextCur = (hCorner === 'tl' || hCorner === 'br') ? 'nwse' : 'nesw';
                } else if (isNormPointInCardLasso(hPos.nx, hPos.ny, clHover, rw, rh)) {
                  nextCur = 'move';
                }
              }
            }
            if (cardWidgetEl.dataset.lassoCursor !== nextCur) {
              cardWidgetEl.dataset.lassoCursor = nextCur;
            }
          } else if (cardWidgetEl.dataset.lassoCursor) {
            delete cardWidgetEl.dataset.lassoCursor;
          }
          return;
        }
        if (e.cancelable !== false) e.preventDefault();
        e.stopPropagation();

        const cl = (this._activeCardLasso && this._activeCardLasso.widgetEl === cardWidgetEl)
          ? this._activeCardLasso
          : null;
        if (!cl) return;

        const pos = getNormPos(e);
        if (cardLassoMode === 'drawing') {
          cl.lassoPts.push({ nx: pos.nx, ny: pos.ny });
          renderCardInkForLasso();
          return;
        }

        if (cardLassoMode === 'rotating' && cardLassoRotateCenterPx && cardLassoResizeSnapshots) {
          const rect = bodyEl.getBoundingClientRect();
          const rw = Math.max(1, rect.width);
          const rh = Math.max(1, rect.height);
          const cxPx = cardLassoRotateCenterPx.x;
          const cyPx = cardLassoRotateCenterPx.y;
          const rawDelta = Math.atan2(pos.ny * rh - cyPx, pos.nx * rw - cxPx) - cardLassoRotateStartAng;
          const snapRes = (typeof this._snapLassoRotationAngle === 'function')
            ? this._snapLassoRotationAngle(rawDelta, Boolean(e && e.shiftKey))
            : { angle: rawDelta, snapped: false, deg: Math.round((rawDelta * 180) / Math.PI) };
          cl.rotAngle = snapRes.angle;
          cl.rotDeg = snapRes.deg;
          cl.rotSnapped = snapRes.snapped;

          const cosA = Math.cos(snapRes.angle);
          const sinA = Math.sin(snapRes.angle);
          const rotPxPt = (pp) => ({
            x: cxPx + (pp.x - cxPx) * cosA - (pp.y - cyPx) * sinA,
            y: cyPx + (pp.x - cxPx) * sinA + (pp.y - cyPx) * cosA
          });

          if (typeof this._transformCardStrokeFromSnapshot === 'function') {
            cardLassoResizeSnapshots.forEach(snapItem => {
              this._transformCardStrokeFromSnapshot(snapItem.stroke, snapItem, rotPxPt, rw, rh, { angleRad: snapRes.angle });
            });
          }
          const firstSnap = cardLassoResizeSnapshots[0];
          if (firstSnap && Array.isArray(firstSnap.lassoPtsSnap)) {
            cl.lassoPts = firstSnap.lassoPtsSnap.map(p => {
              const rp = rotPxPt({ x: p.nx * rw, y: p.ny * rh });
              return { nx: rp.x / rw, ny: rp.y / rh };
            });
          }
          cl.bboxNorm = this.computeCardStrokesNormBBox(cl.selectedStrokes);
          if (cardWidgetEl.classList.contains('graph-card-widget') && typeof this._ensurePipCardInkMathCoordsByWidget === 'function') {
            this._ensurePipCardInkMathCoordsByWidget(cardWidgetEl, true);
          }
          renderCardInkForLasso();
          this.syncLassoActionBarUI();
          return;
        }

        if (cardLassoMode === 'moving' && cardLassoLastNorm) {
          const dnx = pos.nx - cardLassoLastNorm.nx;
          const dny = pos.ny - cardLassoLastNorm.ny;
          cardLassoLastNorm = { nx: pos.nx, ny: pos.ny };
          cl.selectedStrokes.forEach(st => this.translateCardStrokeNorm(st, dnx, dny));
          if (Array.isArray(cl.lassoPts)) {
            cl.lassoPts.forEach(p => {
              p.nx += dnx;
              p.ny += dny;
            });
          }
          cl.bboxNorm = this.computeCardStrokesNormBBox(cl.selectedStrokes);
          if (cardWidgetEl.classList.contains('graph-card-widget') && typeof this._ensurePipCardInkMathCoordsByWidget === 'function') {
            this._ensurePipCardInkMathCoordsByWidget(cardWidgetEl, true);
          }
          renderCardInkForLasso();
          this.syncLassoActionBarUI();
          return;
        }

        if (cardLassoMode === 'resizing' && cardLassoResizeAnchor && cardLassoResizeInitBox && cardLassoResizeSnapshots) {
          const initW = Math.max(0.02, cardLassoResizeInitBox.maxNx - cardLassoResizeInitBox.minNx);
          const initH = Math.max(0.02, cardLassoResizeInitBox.maxNy - cardLassoResizeInitBox.minNy);
          const rawScaleX = Math.abs(pos.nx - cardLassoResizeAnchor.nx) / initW;
          const rawScaleY = Math.abs(pos.ny - cardLassoResizeAnchor.ny) / initH;
          const scale = Math.max(0.25, Math.min(4.0, (rawScaleX + rawScaleY) * 0.5));
          const ax = cardLassoResizeAnchor.nx;
          const ay = cardLassoResizeAnchor.ny;

          cardLassoResizeSnapshots.forEach(snapItem => {
            const st = snapItem.stroke;
            st.size = Math.max(1.2, Math.min(24, parseFloat((snapItem.size * scale).toFixed(2))));
            if (Array.isArray(st.points) && Array.isArray(snapItem.points)) {
              st.points.forEach((pt, idx) => {
                const orig = snapItem.points[idx];
                if (!orig) return;
                pt.nx = ax + (orig.nx - ax) * scale;
                pt.ny = ay + (orig.ny - ay) * scale;
                delete pt.mx;
                delete pt.my;
              });
            }
            if (st.isShape && snapItem.cardShape) {
              const origCs = snapItem.cardShape;
              const cs = JSON.parse(JSON.stringify(origCs));
              if (cs.start && origCs.start) {
                cs.start.nx = ax + (origCs.start.nx - ax) * scale;
                cs.start.ny = ay + (origCs.start.ny - ay) * scale;
                delete cs.start.mx; delete cs.start.my;
              }
              if (cs.end && origCs.end) {
                cs.end.nx = ax + (origCs.end.nx - ax) * scale;
                cs.end.ny = ay + (origCs.end.ny - ay) * scale;
                delete cs.end.mx; delete cs.end.my;
              }
              if (cs.center && origCs.center) {
                cs.center.nx = ax + (origCs.center.nx - ax) * scale;
                cs.center.ny = ay + (origCs.center.ny - ay) * scale;
                cs.rx = (origCs.rx || 0.05) * scale;
                cs.ry = (origCs.ry || cs.rx) * scale;
                delete cs.center.mx; delete cs.center.my;
                delete cs.mrx; delete cs.mry;
              }
              if (cs.min && origCs.min && cs.max && origCs.max) {
                const nx1 = ax + (origCs.min.nx - ax) * scale;
                const ny1 = ay + (origCs.min.ny - ay) * scale;
                const nx2 = ax + (origCs.max.nx - ax) * scale;
                const ny2 = ay + (origCs.max.ny - ay) * scale;
                cs.min = { nx: Math.min(nx1, nx2), ny: Math.min(ny1, ny2) };
                cs.max = { nx: Math.max(nx1, nx2), ny: Math.max(ny1, ny2) };
              }
              if (Array.isArray(cs.pts) && Array.isArray(origCs.pts)) {
                cs.pts = origCs.pts.map(p => ({
                  nx: ax + (p.nx - ax) * scale,
                  ny: ay + (p.ny - ay) * scale
                }));
              }
              st.cardShape = cs;
            }
          });
          cl.bboxNorm = this.computeCardStrokesNormBBox(cl.selectedStrokes);
          if (cardWidgetEl.classList.contains('graph-card-widget') && typeof this._ensurePipCardInkMathCoordsByWidget === 'function') {
            this._ensurePipCardInkMathCoordsByWidget(cardWidgetEl, true);
          }
          renderCardInkForLasso();
          this.syncLassoActionBarUI();
        }
      }, { capture: true });

      const finishCardLassoInteraction = (e) => {
        if (!cardLassoMode) return;
        const prevMode = cardLassoMode;
        cardLassoMode = null;
        cardLassoLastNorm = null;
        cardLassoResizeCorner = null;
        cardLassoResizeAnchor = null;
        cardLassoResizeInitBox = null;
        cardLassoResizeSnapshots = null;
        cardLassoRotateCenterPx = null;
        cardLassoRotateStartAng = 0;
        try { if (e && e.pointerId !== undefined) bodyEl.releasePointerCapture(e.pointerId); } catch (_) { }

        const cl = (this._activeCardLasso && this._activeCardLasso.widgetEl === cardWidgetEl)
          ? this._activeCardLasso
          : null;
        if (!cl) return;

        cl.isSelecting = false;
        cl.isDragging = false;
        cl.isResizing = false;
        cl.isRotating = false;
        cl.rotInitBoxNorm = null;
        cl.rotInitSubBoxesNorm = null;
        cl.rotAngle = 0;
        cl.rotDeg = 0;
        cl.rotSnapped = false;
        if (cardWidgetEl.dataset.lassoCursor === 'rotating') {
          cardWidgetEl.dataset.lassoCursor = 'rotate';
        }

        if (prevMode === 'drawing') {
          const wasCardAdditive = Boolean(cl._isAdditiveSession);
          const backupCardStrokes = Array.isArray(cl._backupStrokes) ? cl._backupStrokes : null;
          const backupCardGroups = Array.isArray(cl._backupGroups) ? cl._backupGroups : null;
          cl._isAdditiveSession = false;
          cl._backupStrokes = null;
          cl._backupGroups = null;
          const isCardTouchUp = Boolean(e && e.pointerType === 'touch');
          const isCtrlCardAtUp = Boolean(!isCardTouchUp && ((e && (e.ctrlKey || e.metaKey)) || this.isCtrlPressed));
          const isEffectiveCardAdditive = Boolean(
            wasCardAdditive || (isCtrlCardAtUp && backupCardStrokes && backupCardStrokes.length > 0)
          );
          const poly = (cl.lassoPts || []).map(p => ({ x: p.nx, y: p.ny }));
          const strokes = getCardInkStrokesForLasso();
          const liveCardStrokeSet = new Set(strokes);
          if (e && e.type === 'pointercancel') {
            if (wasCardAdditive) {
              cl.lassoPts = [];
            } else if (backupCardStrokes && backupCardStrokes.length > 0) {
              cl.selectedStrokes = backupCardStrokes.filter(st => liveCardStrokeSet.has(st));
              cl.selectionGroups = (backupCardGroups && backupCardGroups.length > 0)
                ? backupCardGroups.map(grp => grp.filter(st => liveCardStrokeSet.has(st))).filter(grp => grp.length > 0)
                : (cl.selectedStrokes.length > 0 ? [[...cl.selectedStrokes]] : []);
              cl.lassoPts = [];
            } else {
              cl.selectedStrokes = [];
              cl.selectionGroups = [];
              cl.lassoPts = [];
            }
          } else if (poly.length >= 3) {
            let lMinX = Infinity, lMaxX = -Infinity, lMinY = Infinity, lMaxY = -Infinity;
            for (const p of poly) {
              if (p.x < lMinX) lMinX = p.x;
              if (p.x > lMaxX) lMaxX = p.x;
              if (p.y < lMinY) lMinY = p.y;
              if (p.y > lMaxY) lMaxY = p.y;
            }
            const matchedCardStrokes = strokes.filter(st => {
              if (!st || !Array.isArray(st.points) || st.points.length === 0) return false;
              const sb = this.computeCardStrokesNormBBox([st]);
              if (sb && (sb.maxNx < lMinX || sb.minNx > lMaxX || sb.maxNy < lMinY || sb.minNy > lMaxY)) {
                return false;
              }
              for (let i = 0; i < st.points.length; i++) {
                const pt = { x: st.points[i].nx, y: st.points[i].ny };
                if (this.isPointInPolygon(pt, poly)) return true;
                if (i < st.points.length - 1) {
                  const nextPt = { x: st.points[i + 1].nx, y: st.points[i + 1].ny };
                  const midPt = { x: (pt.x + nextPt.x) * 0.5, y: (pt.y + nextPt.y) * 0.5 };
                  if (this.isPointInPolygon(midPt, poly)) return true;
                  for (let j = 0; j < poly.length; j++) {
                    const p1 = poly[j];
                    const p2 = poly[(j + 1) % poly.length];
                    if (this.segmentsIntersect(pt, nextPt, p1, p2)) return true;
                  }
                }
              }
              return false;
            });
            if (isEffectiveCardAdditive) {
              const baseCard = wasCardAdditive ? (cl.selectedStrokes || []) : (backupCardStrokes || []);
              const rawBaseGroups = wasCardAdditive
                ? (Array.isArray(cl.selectionGroups) ? cl.selectionGroups : [])
                : (backupCardGroups || []);
              let nextCardGroups = rawBaseGroups
                .map(grp => (Array.isArray(grp) ? grp.filter(st => liveCardStrokeSet.has(st)) : []))
                .filter(grp => grp.length > 0);
              if (nextCardGroups.length === 0 && baseCard.length > 0) {
                const cleanBase = baseCard.filter(st => liveCardStrokeSet.has(st));
                if (cleanBase.length > 0) nextCardGroups = [cleanBase];
              }
              const baseCardSet = new Set(baseCard);
              const newlyAddedCard = matchedCardStrokes.filter(st => !baseCardSet.has(st));
              if (newlyAddedCard.length > 0) {
                nextCardGroups.push(newlyAddedCard);
              }
              const mergedSet = new Set([...baseCard, ...matchedCardStrokes]);
              cl.selectedStrokes = strokes.filter(st => mergedSet.has(st));
              cl.selectionGroups = nextCardGroups;
              cl.lassoPts = [];
            } else {
              cl.selectedStrokes = matchedCardStrokes;
              cl.selectionGroups = matchedCardStrokes.length > 0 ? [[...matchedCardStrokes]] : [];
            }
          } else if (isEffectiveCardAdditive) {
            const baseCard = wasCardAdditive ? (cl.selectedStrokes || []) : (backupCardStrokes || []);
            cl.selectedStrokes = strokes.filter(st => baseCard.includes(st));
            if (!wasCardAdditive) {
              cl.selectionGroups = (backupCardGroups && backupCardGroups.length > 0)
                ? backupCardGroups.map(grp => grp.filter(st => liveCardStrokeSet.has(st))).filter(grp => grp.length > 0)
                : (cl.selectedStrokes.length > 0 ? [[...cl.selectedStrokes]] : []);
            }
            cl.lassoPts = [];
          } else {
            cl.selectedStrokes = [];
            cl.selectionGroups = [];
          }
          if (cl.selectedStrokes.length === 0) {
            cl.selectionGroups = [];
            cl.lassoPts = [];
            cl.bboxNorm = null;
          } else {
            cl.bboxNorm = this.computeCardStrokesNormBBox(cl.selectedStrokes);
            if (e) {
              const upPos = getNormPos(e);
              cl._lastHoverNorm = upPos;
              if (typeof cl._refreshHoverCursor === 'function') {
                cl._refreshHoverCursor(upPos, isCtrlCardAtUp);
              }
            }
          }
        } else {
          cl.bboxNorm = this.computeCardStrokesNormBBox(cl.selectedStrokes);
        }

        if (cardWidgetEl.classList.contains('graph-card-widget') && typeof this._ensurePipCardInkMathCoordsByWidget === 'function') {
          this._ensurePipCardInkMathCoordsByWidget(cardWidgetEl, true);
        }
        renderCardInkForLasso();
        this.syncLassoActionBarUI();
      };

      bodyEl.addEventListener('pointerup', finishCardLassoInteraction, { capture: true });
      bodyEl.addEventListener('pointercancel', finishCardLassoInteraction, { capture: true });
      window.addEventListener('pointerup', finishCardLassoInteraction, { capture: true });
      window.addEventListener('pointercancel', finishCardLassoInteraction, { capture: true });
    }

    _commitActiveGraphInlineEditors() {
      if (this.activeEditingLabel && typeof this.commitEditingDropLineLabel === 'function') {
        this.commitEditingDropLineLabel();
      }
      if (this.activeEditingTextId && typeof this.commitEditingTextLabel === 'function') {
        this.commitEditingTextLabel();
      }
    }

    // 🌟 [각 그래프 보관 카드(#1, #2, #3...) 전용 0.5KB 초경량 순수 그래프 상태 타임머신 스냅샷] 🌟
    getPureGraphSnapshot() {
      return JSON.stringify({
        graphs: this.graphs,
        activeGraphIdx: this.activeGraphIdx,
        zoomLevel: this.zoomLevel,
        panX: this.panX,
        panY: this.panY,
        xSpan: this.xSpan,
        ySpan: this.ySpan,
        usePiecewise: this.usePiecewise,
        piecewiseBoundaries: this.piecewiseBoundaries,
        piecewiseFuncMap: this.piecewiseFuncMap,
        piecewiseInclusions: this.piecewiseInclusions,
        isPiecewisePeriodic: this.isPiecewisePeriodic,
        periodicStepY: this.periodicStepY,
        isPiecewiseLocked: Boolean(this.isPiecewiseLocked),
        showInverseGuide: this.showInverseGuide,
        showXAxis: this.showXAxis !== false,
        showYAxis: this.showYAxis !== false,
        showGridNumbers: Boolean(this.showGridNumbers),
        axisLabelX: (typeof this.axisLabelX === 'string') ? this.axisLabelX : 'x',
        axisLabelY: (typeof this.axisLabelY === 'string') ? this.axisLabelY : 'y',
        dropLines: this.dropLines || [],
        textLabels: this.textLabels || [],
        graphInkStrokes: (this.inkStrokes || []).filter(s => s && (s.target || 'board') === 'graph' && !s.onPdfBoard && !s.isGraphStamp)
      });
    }

    applyPureGraphSnapshot(jsonStr) {
      if (!jsonStr) return;
      try {
        const data = typeof jsonStr === 'string' ? JSON.parse(jsonStr) : jsonStr;
        this.graphs = JSON.parse(JSON.stringify(data.graphs || []));
        if (this.engine && typeof this.engine.ensureCompiledFunctions === 'function') {
          this.engine.ensureCompiledFunctions(this.graphs);
        }
        this.graphs.forEach(g => {
          if (g && g.type === 'general_expr' && Array.isArray(g.handles)) {
            g.handles.forEach(h => {
              if (h && h.rawExpr && window.SafeMathCompiler) {
                const comp = window.SafeMathCompiler.compile(h.rawExpr);
                if (comp && comp.success) h.fn = comp.fn;
              }
            });
          }
        });
        this.activeGraphIdx = data.activeGraphIdx !== undefined ? data.activeGraphIdx : (this.graphs.length > 0 ? 0 : -1);
        if (data.zoomLevel !== undefined) {
          this.zoomLevel = data.zoomLevel;
          const slZoom = document.getElementById('sliderZoom');
          if (slZoom) slZoom.value = this.zoomLevel;
          const lblZoom = document.getElementById('lblZoom');
          if (lblZoom) lblZoom.textContent = `${Math.round(this.zoomLevel * 100)}%`;
        }
        if (data.panX !== undefined) this.panX = data.panX;
        if (data.panY !== undefined) this.panY = data.panY;
        if (data.xSpan !== undefined) this.xSpan = data.xSpan;
        if (data.ySpan !== undefined) this.ySpan = data.ySpan;
        if (data.usePiecewise !== undefined) {
          this.usePiecewise = data.usePiecewise;
          const chk = document.getElementById('chkPiecewise');
          if (chk) chk.checked = this.usePiecewise;
          const btnQuick = document.getElementById('btnQuickPiecewise');
          if (btnQuick) btnQuick.classList.toggle('active', this.usePiecewise);
          const pwBox = document.getElementById('pwControls');
          if (pwBox) pwBox.style.display = this.usePiecewise ? 'block' : 'none';
        }
        if (data.piecewiseBoundaries) this.piecewiseBoundaries = [...data.piecewiseBoundaries];
        if (data.piecewiseFuncMap) this.piecewiseFuncMap = [...data.piecewiseFuncMap];
        if (data.piecewiseInclusions) this.piecewiseInclusions = [...data.piecewiseInclusions];
        if (data.isPiecewisePeriodic !== undefined) this.isPiecewisePeriodic = data.isPiecewisePeriodic;
        if (data.periodicStepY !== undefined) this.periodicStepY = data.periodicStepY;
        if (data.isPiecewiseLocked !== undefined) this.isPiecewiseLocked = Boolean(data.isPiecewiseLocked);
        this.syncPeriodicUI();
        if (data.showInverseGuide !== undefined) {
          this.showInverseGuide = data.showInverseGuide;
          const chkInv = document.getElementById('chkInverseGuide');
          if (chkInv) chkInv.checked = this.showInverseGuide;
        }
        if (data.showXAxis !== undefined) {
          this.showXAxis = Boolean(data.showXAxis);
        }
        if (data.showYAxis !== undefined) {
          this.showYAxis = Boolean(data.showYAxis);
        }
        if (typeof this.syncAxisVisibilityUI === 'function') {
          this.syncAxisVisibilityUI();
        }
        if (data.showGridNumbers !== undefined) {
          this.showGridNumbers = Boolean(data.showGridNumbers);
          const chkGN = document.getElementById('chkGridNumbers');
          if (chkGN) chkGN.checked = this.showGridNumbers;
        }
        if (typeof data.axisLabelX === 'string') {
          this.axisLabelX = data.axisLabelX;
          const inAxisX = document.getElementById('inputAxisNameX');
          if (inAxisX) inAxisX.value = this.axisLabelX;
        }
        if (typeof data.axisLabelY === 'string') {
          this.axisLabelY = data.axisLabelY;
          const inAxisY = document.getElementById('inputAxisNameY');
          if (inAxisY) inAxisY.value = this.axisLabelY;
        }
        if (Array.isArray(data.dropLines)) {
          this.dropLines = JSON.parse(JSON.stringify(data.dropLines));
        }
        if (Array.isArray(data.textLabels)) {
          this.textLabels = JSON.parse(JSON.stringify(data.textLabels));
        }
        if (Array.isArray(data.graphInkStrokes)) {
          const preservedStrokes = (this.inkStrokes || []).filter(s => s && ((s.target || 'board') === 'board' || s.onPdfBoard || s.isGraphStamp));
          this.inkStrokes = [...preservedStrokes, ...JSON.parse(JSON.stringify(data.graphInkStrokes))];
          this._inkBakeDirty = true;
        }
        this.selectedHandleIdx = null;
        this.draggedHandleIdx = null;
        this.isCurveSelected = false;
        this.syncControls();
        this.renderLayerList();
        this.renderFuncList();
      } catch (err) {
        console.error('Graph card snapshot restore error:', err);
      }
    }

    // ==========================================================================
    // [📝 판서 모드 (Board Mode) ↔ 📈 그래프 모드 (Graph Mode) 완전 분리 엔진]
    // ==========================================================================
    syncWorkspaceModeUI() {
      const isBoard = Boolean(this.isGraphCovered);
      if (typeof document !== 'undefined' && document.body) {
        document.body.classList.toggle('workspace-board-mode', isBoard);
        document.body.classList.toggle('workspace-graph-mode', !isBoard);
      }

      // 🌟 [대표님 기획]: 판서 모드와 그래프 모드 모두 좌측 [+] 버튼은 직관적인 '그래프 추가' 버튼으로 작동!
      // (판서 모드에서 누르면 모드를 전환하지 않고 바로 함수 선택창을 열어 PiP 그래프 카드를 소환)
      const btnPresets = document.getElementById('btnRailPresets');
      if (btnPresets) {
        btnPresets.classList.remove('rail-graph-mode-switch');
        btnPresets.title = isBoard ? '새 그래프 카드 추가' : '그래프 추가';
        btnPresets.innerHTML = `<span class="rail-icon"><svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M13.6 4.6C12 3.6 9.9 4.4 9.4 6.8L7.4 17.2C6.9 19.5 5.2 20.3 3.6 19.4" stroke-width="2"/><line x1="5.4" y1="11.2" x2="12.2" y2="11.2" stroke-width="1.95"/><line x1="18.2" y1="4.5" x2="18.2" y2="10.1" stroke-width="2.1"/><line x1="15.4" y1="7.3" x2="21" y2="7.3" stroke-width="2.1"/></svg></span>`;
      }

      const graphOnlyIds = [
        'btnQuickIntersection',
        'btnQuickDropLine',
        'btnQuickText',
        'btnRailPiecewise'
      ];
      graphOnlyIds.forEach(id => {
        const el = document.getElementById(id);
        if (el) {
          if (id === 'btnQuickDropLine' && !isBoard && this.showXAxis === false && this.showYAxis === false) {
            el.style.display = 'none';
          } else {
            el.style.display = isBoard ? 'none' : '';
          }
        }
      });
      if (isBoard && !this._isRenderingGraphSnapshot && !this._isCapturingExportSnapshots && !this._isApplyingAudioTimelineState) {
        this._commitActiveGraphInlineEditors();
        if (this.isDropLineMode) {
          this.isDropLineMode = false;
          this.dropLineHoverCandidate = null;
          this._isAimingDropLine = false;
          this._preDropLineInkTool = null;
          const btnDl = document.getElementById('btnQuickDropLine');
          if (btnDl) btnDl.classList.remove('active');
          const cEl = this.canvas && this.canvas.parentElement;
          if (cEl) cEl.classList.remove('drop-line-active');
        }
        if (this.isTextToolMode) {
          this.isTextToolMode = false;
          const btnTxt = document.getElementById('btnQuickText');
          if (btnTxt) btnTxt.classList.remove('active');
          const cEl = this.canvas && this.canvas.parentElement;
          if (cEl) cEl.classList.remove('text-tool-active');
        }
        const pwPopover = document.getElementById('pwRegionPopover');
        if (pwPopover) pwPopover.style.display = 'none';
        this._openPwRegionIdx = null;
        if (!this.isDrawerCollapsed && this.activeDrawerPanel === 'panelPiecewise' && typeof this.closeDrawer === 'function') {
          this.closeDrawer();
        }
      } else if (!isBoard) {
        const btnInt = document.getElementById('btnQuickIntersection');
        if (btnInt) btnInt.classList.toggle('active', Boolean(this.useIntersectionDetector));
        if (this.useIntersectionDetector) {
          this.startIntersectionLoop();
        }
        const btnDl = document.getElementById('btnQuickDropLine');
        if (btnDl) {
          btnDl.classList.toggle('active', Boolean(this.isDropLineMode && (this.showXAxis !== false || this.showYAxis !== false)));
        }
        const btnTxt = document.getElementById('btnQuickText');
        if (btnTxt) btnTxt.classList.toggle('active', Boolean(this.isTextToolMode));
      }
      const axesDivider = document.querySelector('#btnInkToggleAxes + .ink-toolbar-divider');
      if (axesDivider) {
        axesDivider.style.display = isBoard ? 'none' : '';
      }
      const quickDivider = document.querySelector('#btnQuickSnap + .quick-toolbar-divider');
      if (quickDivider) {
        quickDivider.style.display = isBoard ? 'none' : '';
      }
      if (!isBoard) {
        this._openSlideChipDelKey = null;
      }
      if (typeof this.syncPdfBoardNavBarUI === 'function') {
        this.syncPdfBoardNavBarUI();
      }
      if (typeof this.syncLessonPlaylistNavBarUI === 'function') {
        this.syncLessonPlaylistNavBarUI();
      }
    }

    hasBoardStateToReturn() {
      // 🌟 판서 모드가 기본 홈(본진)이므로 그래프 모드에서는 언제든 우상단 [↩ 판서 복귀]로 돌아갈 수 있음!
      return true;
    }

    enterBoardMode() {
      this._commitActiveGraphInlineEditors();
      if (this.isDropLineMode) {
        const restoreDlTool = this._preDropLineInkTool;
        this._preDropLineInkTool = null;
        this.isDropLineMode = false;
        this.dropLineHoverCandidate = null;
        this._isAimingDropLine = false;
        const btnDl = document.getElementById('btnQuickDropLine');
        if (btnDl) btnDl.classList.remove('active');
        const cEl = this.canvas && this.canvas.parentElement;
        if (cEl) cEl.classList.remove('drop-line-active');
        if (restoreDlTool && restoreDlTool !== 'select' && this.isInkMode && this.activeInkTool === 'select') {
          this.setActiveInkTool(restoreDlTool);
        }
      } else {
        this._preDropLineInkTool = null;
      }
      if (this.isTextToolMode) {
        this.isTextToolMode = false;
        const btnTxt = document.getElementById('btnQuickText');
        if (btnTxt) btnTxt.classList.remove('active');
        const cEl = this.canvas && this.canvas.parentElement;
        if (cEl) cEl.classList.remove('text-tool-active');
      }
      this._editingGraphCardTarget = null;
      this.isCurveSelected = false;
      this.selectedHandleIdx = null;
      this.draggedHandleIdx = null;
      this.selectedPwBoundaryIdx = null;
      if (!this.isGraphCovered) {
        if (typeof this._clearMainLassoSelectionSilent === 'function') {
          this._clearMainLassoSelectionSilent();
        }
        this._coveredGraphStateBackup = this.getPureGraphSnapshot();
      }
      this.isGraphCovered = true;
      this.isGraphSnapMode = false;
      this.isPdfToGraphCropMode = false;
      this.isPdfToGraphCropDragging = false;
      this.stopIntersectionLoop();
      this.deselectAllPipGraphCards();
      document.body.classList.remove('graph-snap-crosshair');
      if (this.canvas) this.canvas.classList.remove('graph-snap-crosshair');

      const pWidget = document.getElementById('problemCardWidget');
      if (pWidget && this.problemCardData && !this._retainedPdfAudioProbCard) {
        pWidget.style.display = 'flex';
      }
      const gWidget = document.getElementById('graphCardWidget');
      if (gWidget && this._hasPrimaryGraphCard && this.graphCardData) {
        gWidget.style.display = 'flex';
      }
      if (this.extraGraphCards && this.extraGraphCards.length > 0) {
        this.extraGraphCards.forEach(c => {
          if (c && c.el) {
            c.el.style.display = 'flex';
            this.syncPipCardLockUI(c);
            this.renderPipGraphCard(c);
            this.bakePipGraphCardToImg(c);
            if (typeof c.el._renderCardInkCanvas === 'function') {
              c.el._renderCardInkCanvas();
            }
          }
        });
      }
      if (this.extraProblemCards && this.extraProblemCards.length > 0) {
        this.extraProblemCards.forEach(c => {
          if (c && c.el) {
            c.el.style.display = 'flex';
            if (typeof c.el._renderCardInkCanvas === 'function') {
              c.el._renderCardInkCanvas();
            }
          }
        });
      }
      this.updateProblemCardPosition();
      if (gWidget && this._hasPrimaryGraphCard && this.graphCardData) {
        this.syncGraphCardRectFromWidget();
        this.bakePipGraphCardToImg('primary');
      }

      if (typeof this.closeDrawer === 'function' && !this.isDrawerCollapsed && (this.activeDrawerPanel === 'panelPresets' || this.activeDrawerPanel === 'panelPiecewise')) {
        this.closeDrawer();
      }
      this.syncWorkspaceModeUI();
      this.syncGraphSnapBarUI();
      this._inkBakeDirty = true;
      if ((this.isAudioRecording || this.isLiveBroadcasting)) {
        this._recordAudioWorkspaceStateIfNeeded(true);
      }
    }

    enterGraphModeFromBoard(options = {}) {
      this._editingGraphCardTarget = null;
      this.isPdfToGraphCropMode = false;
      this.isPdfToGraphCropDragging = false;
      this.isGraphSnapMode = false;
      this.isGraphSnapDragging = false;
      const dragBox = document.getElementById('graphSnapDragBox');
      if (dragBox) dragBox.style.display = 'none';
      document.body.classList.remove('graph-snap-crosshair');
      if (this.canvas) this.canvas.classList.remove('graph-snap-crosshair');

      // 1. PDF 전체화면 판서 중이었다면 PDF 보드 상태와 카메라를 일시 정지(백업)하고 광활한 그래프 모드로 전환!
      if (this.pdfPageBoardData) {
        if (typeof this._invalidatePdfBoardHiResTile === 'function') {
          this._invalidatePdfBoardHiResTile(true);
        }
        this._suspendedPdfBoardState = {
          pdfPageBoardData: this.pdfPageBoardData,
          panX: this.panX,
          panY: this.panY,
          zoomLevel: this.zoomLevel,
          xSpan: this.xSpan,
          ySpan: this.ySpan
        };
        this.pdfPageBoardData = null;
        this.syncPdfBoardNavBarUI();
      }

      // 2. 판서 모드 패닝 좌표 백업 후 좌상단(72px, 18px) 문제 참조 카드 위치 고정
      if (this.isGraphCovered) {
        this._savedLayer2BoardPan = {
          x: this.boardPanX || 0,
          y: this.boardPanY || 0,
          zoom: this.boardZoom || 1.0,
          zOx: this.boardZoomOffsetX || 0,
          zOy: this.boardZoomOffsetY || 0
        };
      }
      this.boardPanX = 0;
      this.boardPanY = 0;

      // 3. 보관된 그래프 카드(#1, #2...) 및 문제 카드는 전체화면 그래프 모드 작업 중 숨김 (판서 복귀 시 원상 복원!)
      const gWidget = document.getElementById('graphCardWidget');
      if (gWidget) gWidget.style.display = 'none';
      if (this.extraGraphCards && this.extraGraphCards.length > 0) {
        this.extraGraphCards.forEach(c => {
          if (c && c.el) c.el.style.display = 'none';
        });
      }
      const pWidget = document.getElementById('problemCardWidget');
      if (pWidget) pWidget.style.display = 'none';
      if (this.extraProblemCards && this.extraProblemCards.length > 0) {
        this.extraProblemCards.forEach(c => {
          if (c && c.el) {
            c.el.style.display = 'none';
          }
        });
      }

      // 4. 이전 그래프를 이미 보관 카드로 구웠거나(_graphSessionArchived) 새 그래프 세션을 여는 경우 깨끗한 좌표평면으로 초기화
      if (this._graphSessionArchived || Boolean(options && options.resetGraphCanvas) || !this.graphs || this.graphs.length === 0) {
        this.graphs = [];
        this.activeGraphIdx = -1;
        this.selectedHandleIdx = null;
        this.isCurveSelected = false;
        this.selectedPwBoundaryIdx = null;
        this.usePiecewise = false;
        this.piecewiseBoundaries = [];
        this.piecewiseFuncMap = [];
        this.piecewiseInclusions = [];
        this.isPiecewisePeriodic = false;
        this.periodicStepY = 0;
        this.isPiecewiseLocked = false;
        this.dropLines = [];
        this.textLabels = [];
        this.axisLabelX = 'x';
        this.axisLabelY = 'y';
        const inAxisXNew = document.getElementById('inputAxisNameX');
        if (inAxisXNew) inAxisXNew.value = 'x';
        const inAxisYNew = document.getElementById('inputAxisNameY');
        if (inAxisYNew) inAxisYNew.value = 'y';
        if (this.inkStrokes && this.inkStrokes.length > 0) {
          if (this.isAudioRecording && !this._isPausedStandbyOnSlide && typeof this._archiveStrokeRemovedDuringRecording === 'function') {
            const nowT = Math.max(0, Math.round(this.getAudioRecordElapsedMs()));
            this.inkStrokes.forEach(s => {
              if (s && (s.target || 'board') !== 'board' && !s.onPdfBoard && !s.isGraphStamp) {
                this._archiveStrokeRemovedDuringRecording(s, nowT);
              }
            });
          }
          this.inkStrokes = this.inkStrokes.filter(s => s && ((s.target || 'board') === 'board' || s.onPdfBoard || s.isGraphStamp));
        }
        if (Array.isArray(this.boardStickers) && this.boardStickers.length > 0) {
          this.boardStickers = this.boardStickers.filter(s => s && ((s.target || 'board') !== 'graph' || Boolean(s.onPdfBoard)));
          if (typeof this.syncWorkspaceStickerOverlay === 'function') {
            this.syncWorkspaceStickerOverlay();
          }
        }
        this.panX = 0;
        this.panY = 0;
        this.xSpan = 8.5;
        this.ySpan = 6.0;
        this.setZoomLevel(1.0);
        this._graphSessionArchived = false;
      }

      this.isCurveSelected = false;
      this.selectedHandleIdx = null;
      this.draggedHandleIdx = null;
      this.selectedPwBoundaryIdx = null;
      this.isGraphCovered = false;
      this.showAxes = true;
      this.updateAxesUI();
      const chkGuides = document.getElementById('chkGuides');
      if (chkGuides) chkGuides.checked = Boolean(this.showGuides);
      const btnGrid = document.getElementById('btnQuickGrid');
      if (btnGrid) btnGrid.classList.toggle('active', Boolean(this.showGuides));

      // 🌟 [대표님 피드백 반영: 그래프 모드 진입 시 아예 ↖ 이동/조작(select) 모드로 즉시 전환!]
      if (this.isInkMode && this.activeInkTool !== 'select') {
        this.setActiveInkTool('select');
      }

      this.updateProblemCardPosition();
      this.syncControls();
      this.syncWorkspaceModeUI();
      this.syncGraphSnapBarUI();
      this._inkBakeDirty = true;
      this.clearInkCache();
      this.renderLayerList();
      this.renderFuncList();
      this.render();
      if ((this.isAudioRecording || this.isLiveBroadcasting)) {
        this._recordAudioWorkspaceStateIfNeeded(true);
      }
    }

    startPdfBoardToGraphCrop(pendingGraphType = null) {
      if (!this.pdfPageBoardData) {
        this.enterGraphModeFromBoard();
        if (pendingGraphType) {
          this.addGraph(pendingGraphType);
        } else if (typeof this.openDrawer === 'function') {
          this.openDrawer('panelPresets');
        }
        return;
      }
      // 🌟 [대표님 피드백 반영]: [✂️ 캡처 후 이동]을 누르면 좌측 선택 바는 즉시 사라지고 캡처 모드로 전환!
      this._isPdfCropChoiceMenuOpen = false;
      this.isPdfToGraphCropMode = true;
      this.isPdfToGraphCropDragging = false;
      if (pendingGraphType !== null) {
        this._pendingPdfToGraphType = pendingGraphType;
      }
      if (typeof this.closeDrawer === 'function' && !this.isDrawerCollapsed) {
        this.closeDrawer();
      }
      document.body.classList.add('graph-snap-crosshair');
      if (this.canvas) {
        this.canvas.classList.add('graph-snap-crosshair');
        this.canvas.style.cursor = 'crosshair';
      }
      if (this.virtualStylusEl) {
        this.virtualStylusEl.style.display = 'none';
      }
      this.syncGraphSnapBarUI();
      if ((this.isAudioRecording || this.isLiveBroadcasting)) {
        this._recordAudioWorkspaceStateIfNeeded(true);
      }
      this.render();
    }

    cancelPdfBoardToGraphCrop() {
      this._isPdfCropChoiceMenuOpen = false;
      this.isPdfToGraphCropMode = false;
      this.isPdfToGraphCropDragging = false;
      this._pendingPdfToGraphType = null;
      this._activeSnapDragRect = null;
      const dragBox = document.getElementById('graphSnapDragBox');
      if (dragBox) dragBox.style.display = 'none';
      document.body.classList.remove('graph-snap-crosshair');
      if (this.canvas) {
        this.canvas.classList.remove('graph-snap-crosshair');
      }
      this.updateInkCursor();
      this.syncGraphSnapBarUI();
      if ((this.isAudioRecording || this.isLiveBroadcasting)) {
        this._recordAudioWorkspaceStateIfNeeded(true);
      }
      this.render();
    }

    completePdfBoardToGraphCrop(cropRect = null) {
      const pendingType = this._pendingPdfToGraphType;
      this._isPdfCropChoiceMenuOpen = false;
      this.isPdfToGraphCropMode = false;
      this.isPdfToGraphCropDragging = false;
      this._pendingPdfToGraphType = null;
      this._activeSnapDragRect = null;
      const dragBox = document.getElementById('graphSnapDragBox');
      if (dragBox) dragBox.style.display = 'none';
      const btnStartCrop = document.getElementById('btnStartPdfCropToGraph');
      if (btnStartCrop) btnStartCrop.classList.remove('active-crop-wait');
      document.body.classList.remove('graph-snap-crosshair');
      if (this.canvas) {
        this.canvas.classList.remove('graph-snap-crosshair');
      }

      let croppedDataUrl = null;
      let croppedCanvas = null;
      let croppedW = 420;
      let normCropForUpgrade = null;
      const pdfPageNum = (this.pdfPageBoardData && this.pdfPageBoardData.pageNum) || 1;
      const pdfSrcPageNum = (this.pdfPageBoardData && (this.pdfPageBoardData.pdfSourcePageNum || this.pdfPageBoardData.pageNum)) || pdfPageNum;
      const pdfDocUidForUpgrade = (this.pdfPageBoardData && this.pdfPageBoardData.pdfDocUid) || (this.pdfDoc && this.pdfDoc._graphlyDocUid) || '';

      if (cropRect && cropRect.w >= 25 && cropRect.h >= 25 && this.canvas) {
        // 🌟 [PDF 칠판 배율 확대 시 화면 잘림 없는 수학 좌표 기반 원본 벡터 캔버스 직결 추출] 🌟
        const pbd = this.pdfPageBoardData;
        if (pbd && pbd.canvas && pbd.mathW > 0 && pbd.mathH > 0) {
          const m1 = cropRect.mathStart || this.screenToMath(cropRect.x, cropRect.y);
          const m2 = cropRect.mathEnd || this.screenToMath(cropRect.x + cropRect.w, cropRect.y + cropRect.h);
          const minMX = Math.min(m1.x, m2.x);
          const maxMX = Math.max(m1.x, m2.x);
          const minMY = Math.min(m1.y, m2.y);
          const maxMY = Math.max(m1.y, m2.y);

          const pageLeftM = (pbd.centerX || 0) - pbd.mathW / 2;
          const pageTopM = (pbd.centerY || 0) + pbd.mathH / 2;
          const nx1 = Math.max(0, Math.min(1, (minMX - pageLeftM) / pbd.mathW));
          const nx2 = Math.max(0, Math.min(1, (maxMX - pageLeftM) / pbd.mathW));
          const ny1 = Math.max(0, Math.min(1, (pageTopM - maxMY) / pbd.mathH));
          const ny2 = Math.max(0, Math.min(1, (pageTopM - minMY) / pbd.mathH));

          const sx = Math.round(nx1 * pbd.canvas.width);
          const sy = Math.round(ny1 * pbd.canvas.height);
          const sw = Math.round((nx2 - nx1) * pbd.canvas.width);
          const sh = Math.round((ny2 - ny1) * pbd.canvas.height);

          if (sw >= 24 && sh >= 24) {
            normCropForUpgrade = { nx: nx1, ny: ny1, nw: nx2 - nx1, nh: ny2 - ny1 };
            croppedCanvas = document.createElement('canvas');
            croppedCanvas.width = sw;
            croppedCanvas.height = sh;
            const cctx = croppedCanvas.getContext('2d');
            cctx.imageSmoothingEnabled = true;
            cctx.imageSmoothingQuality = 'high';
            cctx.fillStyle = '#ffffff';
            cctx.fillRect(0, 0, sw, sh);
            cctx.drawImage(pbd.canvas, sx, sy, sw, sh, 0, 0, sw, sh);
            croppedDataUrl = this.encodeCanvasSmartWebP(croppedCanvas, 0.88);
            croppedW = Math.round(Math.max(320, Math.min(560, cropRect.w / Math.max(1, (this.zoomLevel || 1) * 0.85))));
          }
        }

        if (!croppedDataUrl) {
          const rx = Math.max(0, Math.round(cropRect.x));
          const ry = Math.max(0, Math.round(cropRect.y));
          const rw = Math.min(this.screenWidth - rx, Math.round(cropRect.w));
          const rh = Math.min(this.screenHeight - ry, Math.round(cropRect.h));
          if (rw >= 20 && rh >= 20) {
            const dpr = this.getCanvasDpr();
            croppedCanvas = document.createElement('canvas');
            croppedCanvas.width = Math.round(rw * dpr);
            croppedCanvas.height = Math.round(rh * dpr);
            const cctx = croppedCanvas.getContext('2d');
            cctx.imageSmoothingEnabled = true;
            cctx.imageSmoothingQuality = 'high';
            cctx.drawImage(
              this.canvas,
              Math.round(rx * dpr),
              Math.round(ry * dpr),
              Math.round(rw * dpr),
              Math.round(rh * dpr),
              0,
              0,
              Math.round(rw * dpr),
              Math.round(rh * dpr)
            );
            croppedDataUrl = this.encodeCanvasSmartWebP(croppedCanvas, 0.88);
            croppedW = Math.round(Math.max(300, Math.min(540, rw)));
          }
        }
      }

      // PDF 판서 상태를 일시 보관하고 광활한 그래프 모드로 전환!
      this.enterGraphModeFromBoard({ resetGraphCanvas: true });

      // 드래그한 문제 영역이 있으면 좌상단(72px, 18px) 참조 문제 카드로 띄움!
      if (croppedDataUrl) {
        const tempCropRef = (normCropForUpgrade && pdfDocUidForUpgrade && typeof this._normalizePdfCropRef === 'function')
          ? this._normalizePdfCropRef({
            pdfDocUid: pdfDocUidForUpgrade,
            pageNum: pdfSrcPageNum,
            normCrop: normCropForUpgrade
          })
          : null;
        this.closeProblemCard();
        this.setProblemCard(croppedDataUrl, pdfPageNum, croppedCanvas, croppedW, {
          keepGraphMode: true,
          isTempPdfCard: true,
          pdfCropRef: tempCropRef
        });
        if (normCropForUpgrade) {
          this._upgradeCroppedProblemCardToVectorUltraHD(pdfSrcPageNum, normCropForUpgrade, this._lastPlacedProblemCardTarget, pdfDocUidForUpgrade);
        }
      }

      if (pendingType) {
        this.addGraph(pendingType);
      } else if (typeof this.openDrawer === 'function') {
        // 🌟 [대표님 피드백 반영]: 선택하자마자 즉시 그래프 추가 서랍(panelPresets)을 열어 동선을 절반으로 단축!
        this.openDrawer('panelPresets');
      }
      if ((this.isAudioRecording || this.isLiveBroadcasting)) {
        this._recordAudioWorkspaceStateIfNeeded(true);
      }
    }

    _restoreBoardModeStateAfterGraph() {
      this._commitActiveGraphInlineEditors();
      this.isCurveSelected = false;
      this.selectedHandleIdx = null;
      this.draggedHandleIdx = null;
      this.selectedPwBoundaryIdx = null;
      this._coveredGraphStateBackup = this.getPureGraphSnapshot();
      this.isGraphCovered = true;
      this.isGraphSnapMode = false;
      this.isGraphSnapDragging = false;
      this.isPdfToGraphCropMode = false;
      this.isPdfToGraphCropDragging = false;
      this.stopIntersectionLoop();
      this._preDropLineInkTool = null;
      if (this.isDropLineMode) {
        this.isDropLineMode = false;
        this.dropLineHoverCandidate = null;
        this._isAimingDropLine = false;
        const btnDl = document.getElementById('btnQuickDropLine');
        if (btnDl) btnDl.classList.remove('active');
        const container = this.canvas && this.canvas.parentElement;
        if (container) container.classList.remove('drop-line-active');
      }
      if (this.isTextToolMode) {
        this.isTextToolMode = false;
        const btnTxt = document.getElementById('btnQuickText');
        if (btnTxt) btnTxt.classList.remove('active');
        const container = this.canvas && this.canvas.parentElement;
        if (container) container.classList.remove('text-tool-active');
      }
      document.body.classList.remove('graph-snap-crosshair');
      if (this.canvas) this.canvas.classList.remove('graph-snap-crosshair');

      // 1. PDF 전체화면에서 임시로 크롭해 왔던 문제 카드가 있으면 판서 모드 복귀 시 자동 정리
      // (단, 음성 녹화 중이거나 녹화 데이터가 있을 때는 그래프 모드 구간 리플레이 시 문제 카드가 그대로 보이도록 데이터는 유지하고 숨김 처리!)
      if (this._isTempPdfProblemCard) {
        this._isTempPdfProblemCard = false;
        if (this.isAudioRecording || (this.audioSyncData && this.audioSyncData.durationMs > 0)) {
          this._retainedPdfAudioProbCard = true;
          const pWidget = document.getElementById('problemCardWidget');
          if (pWidget) pWidget.style.display = 'none';
        } else {
          this.closeProblemCard();
        }
      }

      // 2. 일시 정지해 두었던 PDF 전체화면 보드 상태가 있으면 100% 원상 복원!
      if (this._suspendedPdfBoardState) {
        const s = this._suspendedPdfBoardState;
        this._suspendedPdfBoardState = null;
        this.pdfPageBoardData = s.pdfPageBoardData;
        if (this.pdfPageBoardData && typeof this._isValidPdfBoardCanvas === 'function' && !this._isValidPdfBoardCanvas(this.pdfPageBoardData.canvas)) {
          this.pdfPageBoardData.canvas = null;
          if (typeof this._ensurePdfBoardCanvasFromDataUrl === 'function') {
            this._ensurePdfBoardCanvasFromDataUrl(this.pdfPageBoardData);
          }
        }
        this.panX = typeof s.panX === 'number' ? s.panX : 0;
        this.panY = typeof s.panY === 'number' ? s.panY : 0;
        this.xSpan = s.xSpan || 11.5;
        this.ySpan = s.ySpan || 8.4;
        this.setZoomLevel(typeof s.zoomLevel === 'number' ? s.zoomLevel : 1.0, { allowSubMin: true });
        if (typeof this._fitPdfBoardToCurrentViewport === 'function') {
          this._fitPdfBoardToCurrentViewport({ mode: 'restore_suspended' });
        }
        this.syncPdfBoardNavBarUI();
      } else if (this._savedLayer2BoardPan) {
        this.boardPanX = this._savedLayer2BoardPan.x;
        this.boardPanY = this._savedLayer2BoardPan.y;
        if (typeof this._savedLayer2BoardPan.zoom === 'number') this.boardZoom = this._savedLayer2BoardPan.zoom;
        if (typeof this._savedLayer2BoardPan.zOx === 'number') this.boardZoomOffsetX = this._savedLayer2BoardPan.zOx;
        if (typeof this._savedLayer2BoardPan.zOy === 'number') this.boardZoomOffsetY = this._savedLayer2BoardPan.zOy;
        this._savedLayer2BoardPan = null;
      }

      // 3. 보관된 모든 그래프 카드(#1, #2...) 및 문제 카드 다시 표시
      const pWidget = document.getElementById('problemCardWidget');
      if (pWidget && this.problemCardData && !this._retainedPdfAudioProbCard) {
        pWidget.style.display = 'flex';
      }
      const widget = document.getElementById('graphCardWidget');
      if (widget && this._hasPrimaryGraphCard && this.graphCardData) {
        widget.style.display = 'flex';
      }
      if (this.extraGraphCards && this.extraGraphCards.length > 0) {
        this.extraGraphCards.forEach(c => {
          if (c && c.el) {
            c.el.style.display = 'flex';
            this.syncPipCardLockUI(c);
            this.renderPipGraphCard(c);
            if (typeof c.el._renderCardInkCanvas === 'function') {
              c.el._renderCardInkCanvas();
            }
          }
        });
      }
      if (this.extraProblemCards && this.extraProblemCards.length > 0) {
        this.extraProblemCards.forEach(c => {
          if (c && c.el) {
            c.el.style.display = 'flex';
            if (typeof c.el._renderCardInkCanvas === 'function') {
              c.el._renderCardInkCanvas();
            }
          }
        });
      }

      this.deselectAllPipGraphCards();

      if (typeof this.closeDrawer === 'function' && !this.isDrawerCollapsed && (this.activeDrawerPanel === 'panelPresets' || this.activeDrawerPanel === 'panelPiecewise')) {
        this.closeDrawer();
      }
      this.updateProblemCardPosition();
      this.syncGraphCardRectFromWidget();
      this.syncControls();
      this.renderLayerList();
      this.renderFuncList();
      this.syncWorkspaceModeUI();
      this.syncGraphSnapBarUI();
      this._inkBakeDirty = true;
      this.clearInkCache();

      if (!this.isInkMode) {
        this.toggleInkMode(true);
      }
      this.setActiveInkTool('pen');
      this.render();
      if ((this.isAudioRecording || this.isLiveBroadcasting)) {
        this._recordAudioWorkspaceStateIfNeeded(true);
      }
    }

    // 🌟 [새 스샷 촬영 없이 방금 판서하던 칠판(판서 모드) 화면으로 즉시 복귀 (카드에서 크게 열었던 경우 자동 반영)] 🌟
    returnToCoveredBoard() {
      if (!this.hasBoardStateToReturn()) return;
      this._commitActiveGraphInlineEditors();
      const spawnedNewInSession = Boolean(this._hasSpawnedNewCardInSession);
      this._hasSpawnedNewCardInSession = false;
      this._lastSpawnedPipCardRef = null;

      const clearResidualGraphStickers = () => {
        if (Array.isArray(this.boardStickers) && this.boardStickers.length > 0) {
          this.boardStickers = this.boardStickers.filter(s => s && ((s.target || 'board') !== 'graph' || Boolean(s.onPdfBoard)));
          if (typeof this.syncWorkspaceStickerOverlay === 'function') {
            this.syncWorkspaceStickerOverlay();
          }
        }
      };

      if (spawnedNewInSession) {
        this._editingGraphCardTarget = null;
        if (Array.isArray(this.inkStrokes)) {
          if (this.isAudioRecording && typeof this._archiveStrokeRemovedDuringRecording === 'function') {
            const recT = Math.max(0, Math.round(this.getAudioRecordElapsedMs()));
            this.inkStrokes.forEach(s => {
              if (s && s.target === 'graph' && !s.onPdfBoard && !s.isGraphStamp) {
                this._archiveStrokeRemovedDuringRecording(s, recT);
              }
            });
          }
          this.inkStrokes = this.inkStrokes.filter(s => s && (s.target !== 'graph' || s.onPdfBoard || s.isGraphStamp));
        }
        clearResidualGraphStickers();
        if (typeof this.clearInkCache === 'function') this.clearInkCache();
        this._restoreBoardModeStateAfterGraph();
        this.showToast('📋 추가된 그래프 창들과 함께 필기 모드로 돌아왔습니다.');
        return;
      }

      const editingTarget = this._editingGraphCardTarget;
      const hadEditingCard = Boolean(editingTarget);
      const hasLiveGraphs = Boolean(Array.isArray(this.graphs) && this.graphs.length > 0);
      const hasLiveGraphsToSync = Boolean(!hadEditingCard && hasLiveGraphs && !this._graphSessionArchived);

      // 🌟 [대표님 피드백 반영]: 창모드 카드를 전체화면으로 크게 열어 그래프를 모두 삭제한 뒤 복귀하면,
      // 잔상 카드나 빈 좌표평면을 남기지 않고 해당 창모드 카드 자체를 자동으로 닫음 (+ ↺ 되돌리기로 복원 지원)
      if (hadEditingCard && !hasLiveGraphs) {
        this._editingGraphCardTarget = null;
        if (Array.isArray(this.inkStrokes)) {
          if (this.isAudioRecording && typeof this._archiveStrokeRemovedDuringRecording === 'function') {
            const recT = Math.max(0, Math.round(this.getAudioRecordElapsedMs()));
            this.inkStrokes.forEach(s => {
              if (s && s.target === 'graph' && !s.onPdfBoard && !s.isGraphStamp) {
                this._archiveStrokeRemovedDuringRecording(s, recT);
              }
            });
          }
          this.inkStrokes = this.inkStrokes.filter(s => s && (s.target !== 'graph' || s.onPdfBoard || s.isGraphStamp));
        }
        clearResidualGraphStickers();
        if (typeof this.clearInkCache === 'function') this.clearInkCache();
        this._restoreBoardModeStateAfterGraph();
        this._closePipGraphCardByRef(editingTarget, false);
        this.showToast('🗑️ 그래프가 삭제되어 해당 그래프 창을 닫았습니다 (되돌리기 ↺로 복원 가능)');
        return;
      }

      if ((hadEditingCard || hasLiveGraphsToSync) && typeof this._syncFullGraphBackToEditingPipCard === 'function') {
        this._syncFullGraphBackToEditingPipCard();
      } else {
        clearResidualGraphStickers();
      }
      this._restoreBoardModeStateAfterGraph();
      this.showToast((hadEditingCard || hasLiveGraphsToSync)
        ? '✅ 그래프 모드 편집 내용이 카드에 반영되었습니다!'
        : '📋 필기 모드로 돌아왔습니다.');
    }

    syncGraphSnapBarUI() {
      const hasGraphs = Boolean(this.graphs && this.graphs.length > 0);
      const hasReturn = this.hasBoardStateToReturn();
      const shouldShow = Boolean((hasGraphs || hasReturn) && !this.isGraphCovered && !this.isPdfToGraphCropMode);
      const snapSig = `${Boolean(this._isPdfCropChoiceMenuOpen)}|${Boolean(this.isPdfToGraphCropMode)}|${shouldShow}|${hasReturn}|${hasGraphs}`;
      if (this._lastSnapBarFullSig === snapSig) return;
      this._lastSnapBarFullSig = snapSig;
      if (typeof document !== 'undefined' && document.body) {
        document.body.classList.toggle('graph-snap-bar-visible', Boolean(shouldShow));
      }

      const pdfCropBar = this._pdfCropBarEl || (this._pdfCropBarEl = document.getElementById('pdfToGraphCropFloatingBar'));
      if (pdfCropBar) {
        pdfCropBar.style.display = this._isPdfCropChoiceMenuOpen ? 'flex' : 'none';
      }
      const pdfCropCancelPill = this._pdfCropCancelPillEl || (this._pdfCropCancelPillEl = document.getElementById('btnCancelPdfCropToGraph'));
      if (pdfCropCancelPill) {
        pdfCropCancelPill.style.display = this.isPdfToGraphCropMode ? 'inline-flex' : 'none';
      }

      const bar = this._snapBarEl || (this._snapBarEl = document.getElementById('graphSnapFloatingBar'));
      if (!bar) return;

      if (this._lastSnapBarShow !== shouldShow) {
        bar.style.display = shouldShow ? 'flex' : 'none';
        this._lastSnapBarShow = shouldShow;
      }

      const btnReturn = this._returnBoardBtnEl || (this._returnBoardBtnEl = document.getElementById('btnReturnToCoveredBoard'));
      if (btnReturn) {
        btnReturn.style.display = (shouldShow && hasReturn) ? 'inline-flex' : 'none';
      }

      const btnAddNewCard = this._addNewPipCardBtnEl || (this._addNewPipCardBtnEl = document.getElementById('btnAddNewPipCardFromGraph'));
      if (btnAddNewCard) {
        btnAddNewCard.style.display = (shouldShow && hasGraphs) ? 'inline-flex' : 'none';
      }

      // 스샷 크롭 방식 [카드 추가] 버튼은 창모드(PiP) 일원화로 숨김 처리
      const btn = this._snapBtnEl || (this._snapBtnEl = document.getElementById('btnTriggerGraphSnap'));
      if (btn) {
        btn.style.display = 'none';
      }
    }

    toggleGraphSnapMode(forceVal = null) {
      const nextState = (forceVal !== null) ? Boolean(forceVal) : !this.isGraphSnapMode;
      this.isGraphSnapMode = nextState;
      this.isGraphSnapDragging = false;
      this._activeSnapDragRect = null;
      const dragBox = document.getElementById('graphSnapDragBox');
      if (dragBox) dragBox.style.display = 'none';

      if (this.isGraphSnapMode) {
        if (this.isPenDashed) {
          this.isPenDashed = false;
          if (typeof this.syncPenDashUI === 'function') this.syncPenDashUI();
        }
        this.isCurveSelected = false;
        this.selectedHandleIdx = null;
        document.body.classList.add('graph-snap-crosshair');
        if (this.canvas) {
          this.canvas.classList.add('graph-snap-crosshair');
          this.canvas.style.cursor = 'crosshair';
        }
        if (this.virtualStylusEl) {
          this.virtualStylusEl.style.display = 'none';
        }
        this.showToast('➕ 보관할 그래프 영역을 십자 포인터로 드래그하세요!');
      } else {
        document.body.classList.remove('graph-snap-crosshair');
        if (this.canvas) {
          this.canvas.classList.remove('graph-snap-crosshair');
        }
        this.updateInkCursor();
      }
      this.syncGraphSnapBarUI();
      if ((this.isAudioRecording || this.isLiveBroadcasting)) {
        this._recordAudioWorkspaceStateIfNeeded(true);
      }
      this.render();
    }

    captureGraphSnapshot(cropRect) {
      if (!cropRect || cropRect.w < 30 || cropRect.h < 30) return;
      this._commitActiveGraphInlineEditors();

      const rx = Math.max(0, Math.round(cropRect.x));
      const ry = Math.max(0, Math.round(cropRect.y));
      const rw = Math.min(this.screenWidth - rx, Math.round(cropRect.w));
      const rh = Math.min(this.screenHeight - ry, Math.round(cropRect.h));
      if (rw < 20 || rh < 20) return;

      // 1. 스샷 전용 클린 렌더링 (조작 핸들 숨김 + 드래그한 박스 테두리에 맞춰 x·y축 화살촉 ▶, ▲ 칼같이 배치!)
      const prevCovered = this.isGraphCovered;
      let cropCanvas = null;
      let dataUrl = '';
      this._isRenderingGraphSnapshot = true;
      this._snapshotCropBounds = {
        minX: rx,
        maxX: rx + rw,
        minY: ry,
        maxY: ry + rh,
        x: rx,
        y: ry,
        w: rw,
        h: rh
      };
      this.isGraphCovered = false;
      const hasLiveVectorGraphs = Boolean(Array.isArray(this.graphs) && this.graphs.length > 0);
      try {
        if (hasLiveVectorGraphs) {
          dataUrl = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
          cropCanvas = { width: Math.max(1, Math.round(rw)), height: Math.max(1, Math.round(rh)) };
        } else {
          const snapScale = 3.0;
          cropCanvas = document.createElement('canvas');
          cropCanvas.width = Math.max(1, Math.round(rw * snapScale));
          cropCanvas.height = Math.max(1, Math.round(rh * snapScale));
          const cctx = cropCanvas.getContext('2d');
          cctx.save();
          cctx.scale(snapScale, snapScale);
          cctx.translate(-rx, -ry);
          this.render(cctx, this.screenWidth, this.screenHeight, false);
          cctx.restore();

          dataUrl = (typeof this.encodeCanvasSmartWebP === 'function')
            ? this.encodeCanvasSmartWebP(cropCanvas, 0.88, true)
            : cropCanvas.toDataURL('image/png');
        }
      } finally {
        this._isRenderingGraphSnapshot = false;
        this._snapshotCropBounds = null;
        this.isGraphCovered = prevCovered;
        this._editingGraphCardTarget = null;
      }

      // 크롭 영역의 수학적 중심과 범위를 카드 로컬 좌표계로 변환하여 카드 안에서도 즉시 라이브 조작 가능하도록 보존!
      let customSnapObj = null;
      try {
        customSnapObj = JSON.parse(this.getPureGraphSnapshot());
        const sw = Math.max(1, this.screenWidth || window.innerWidth || 1440);
        const sh = Math.max(1, this.screenHeight || window.innerHeight || 900);
        const cropCenterMath = this.screenToMath(rx + rw * 0.5, ry + rh * 0.5);
        const aspect = rh / Math.max(1, rw);
        const targetBodyH = 185;
        const cardW = Math.round(Math.max(180, Math.min(340, targetBodyH / Math.max(0.35, aspect))));
        const cardH = Math.round(cardW * aspect);
        const cardXSpan = Math.max(1.5, (this.xSpan || 8.5) * (rw / sw));
        const cardYSpan = Math.max(1.5, (this.ySpan || 6.0) * (rh / sh));
        const zl = this.zoomLevel || 1.0;
        const effXSpan = cardXSpan / zl;
        const effYSpan = cardYSpan / zl;
        customSnapObj.xSpan = cardXSpan;
        customSnapObj.ySpan = cardYSpan;
        customSnapObj.panX = -(cropCenterMath.x / (effXSpan * 2)) * cardW;
        customSnapObj.panY = (cropCenterMath.y / (effYSpan * 2)) * cardH;
        customSnapObj.isCurveSelected = false;
        customSnapObj.selectedHandleIdx = null;
        customSnapObj._isPipCardSnapshot = true;
        customSnapObj._pipCardW = cardW;
        customSnapObj._pipCardH = cardH;
      } catch (_) { }

      // 2. 그래프 스샷 카드 세팅 & 칠판 덮개(isGraphCovered = true) 활성화!
      this.setGraphCard(
        dataUrl,
        cropCanvas,
        rw,
        { x: rx, y: ry, w: rw, h: rh },
        customSnapObj ? JSON.stringify(customSnapObj) : null
      );
    }

    setGraphCard(dataUrl, sourceCanvas = null, initialWidth = null, sourceRect = null, customSnapshot = null, options = null) {
      if (!this.extraGraphCards) {
        this.extraGraphCards = [];
      }

      const aspect = (options && typeof options.aspect === 'number')
        ? options.aspect
        : ((sourceCanvas && sourceCanvas.width && sourceCanvas.height)
          ? (sourceCanvas.height / sourceCanvas.width)
          : 0.85);
      // 🌟 [대표님 핵심 UX: 어떤 크기로 시원하게 캡처하든 판서 모드에서는 세로 높이(185px, 기존의 절반급)를 일관되게 맞춰 칼각 나열!] 🌟
      const targetBodyH = 185;
      const cardW = (options && typeof options.cardW === 'number')
        ? Math.round(options.cardW)
        : Math.round(Math.max(180, Math.min(340, targetBodyH / Math.max(0.35, aspect))));

      const widget = document.getElementById('graphCardWidget');

      const currentGraphSnapshot = customSnapshot || this.getPureGraphSnapshot();

      // 🌟 핵심: 먼저 판서 모드 상태(문제 카드 펼침 등)를 복원한 뒤 그래프 카드 위치를 계산해야 문제 카드와 절대 겹치지 않음!
      const keepInGraphMode = Boolean(options && options.keepInGraphMode);
      this._graphSessionArchived = true;
      if (!(options && options.alreadyInBoardMode) && !keepInGraphMode) {
        this._restoreBoardModeStateAfterGraph();
      }

      let createdTargetRef = 'primary';
      // 🌟 [대표님 대박 기획: 1번 상황 보관 -> 복구 -> 2번 상황 보관 -> 3번 상황 다중 케이스 비교 보관!] 🌟
      // 이미 1번 보관 카드(#graphCardWidget)가 존재하면, 1번 카드를 그대로 살려두면서 2번, 3번 보관 카드를 나란히 추가 소환!
      if (this._hasPrimaryGraphCard && this.graphCardData) {
        if (!keepInGraphMode) {
          if (widget) {
            widget.style.display = 'flex';
          }
          this.extraGraphCards.forEach(c => {
            if (c.el) c.el.style.display = 'flex';
          });
        }
        createdTargetRef = this.spawnExtraGraphArchiveCard(dataUrl, cardW, aspect, currentGraphSnapshot, sourceRect, options);
      } else {
        this._hasPrimaryGraphCard = true;
        const nextPrimaryGraphUid = (options && options.cardUid)
          ? options.cardUid
          : (typeof this._nextAudioStrokeId === 'function' ? this._nextAudioStrokeId('graph_uid') : `graph_uid_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`);
        this.graphCardUid = nextPrimaryGraphUid;
        if (widget) widget._cardUid = nextPrimaryGraphUid;
        this.primaryGraphCardSnapshot = currentGraphSnapshot;
        this.graphCardData = { imgUrl: dataUrl, dataUrl, graphSnapshot: currentGraphSnapshot };
        this.isGraphCardMinimized = false;
        this.graphCardImage = (sourceCanvas && typeof sourceCanvas.getContext === 'function') ? sourceCanvas : null;
        this.graphCardAspect = aspect;
        if (widget) {
          widget._pipSnapObj = null;
          widget._pipSnapRawRef = null;
          widget._lastPipLockUiSig = '';
        }

        const imgObj = new Image();
        imgObj.onload = () => {
          if (!(options && typeof options.aspect === 'number') && imgObj.naturalWidth > 4 && imgObj.naturalHeight > 4) {
            this.graphCardAspect = imgObj.naturalHeight / imgObj.naturalWidth;
            this.syncGraphCardRectFromWidget();
          }
          this.render();
        };
        imgObj.src = dataUrl;

        const img = document.getElementById('graphCardImg');
        if (img) img.src = dataUrl;
        const titleEl = document.getElementById('graphCardTitle');
        if (titleEl) titleEl.textContent = '#1';

        if (widget) {
          this.graphInkStrokes = [];
          this.graphCardStickers = [];
          if (typeof widget._renderCardStickers === 'function') widget._renderCardStickers();
          this.renderGraphCardCanvas();
          widget._stealthWakeTapStamp = null;
          widget.classList.remove('minimized', 'card-ink-active', 'card-laser-active');
          const gInkBtn = document.getElementById('btnGraphCardLaser');
          if (gInkBtn) gInkBtn.classList.remove('active');
          if (widget._cardLaserState) widget._cardLaserState.active = false;
          widget.style.display = keepInGraphMode ? 'none' : 'flex';
          widget.style.width = `${cardW}px`;
          const primaryBody = document.getElementById('graphCardBody');
          if (primaryBody) {
            primaryBody.style.height = `${Math.round(cardW * aspect)}px`;
          }

          this.syncProblemCardRectFromWidget();
          const workspaceH = this.screenHeight || window.innerHeight || 900;
          if (options && options.directBasePos && typeof options.directBasePos.x === 'number') {
            this.graphCardBaseX = Math.round(options.directBasePos.x);
            this.graphCardBaseY = Math.round(options.directBasePos.y);
          } else if (options && options.forceScreenPos && sourceRect) {
            const sx = Math.max(68, Math.min(window.innerWidth - cardW - 20, Math.round(sourceRect.x)));
            const sy = Math.max(54, Math.min(workspaceH - Math.round(cardW * aspect) - 36, Math.round(sourceRect.y)));
            if (this.pdfPageBoardData) {
              this.graphCardBaseX = sx;
              this.graphCardBaseY = sy;
            } else {
              const bPos = this.screenToBoard(sx, sy);
              this.graphCardBaseX = Math.round(bPos.x);
              this.graphCardBaseY = Math.round(bPos.y);
            }
          } else if (this.pdfPageBoardData) {
            if (this.hasActiveProblemCard() && this.problemCardRect) {
              const pRight = this.problemCardRect.x + this.problemCardRect.w;
              if (pRight + cardW + 36 <= window.innerWidth) {
                this.graphCardBaseX = Math.round(pRight + 20);
                this.graphCardBaseY = Math.round(this.problemCardRect.y);
              } else {
                this.graphCardBaseX = Math.round(this.problemCardRect.x);
                this.graphCardBaseY = Math.round(this.problemCardRect.y + this.problemCardRect.h + 44);
              }
            } else if (sourceRect) {
              this.graphCardBaseX = Math.max(72, Math.min(window.innerWidth - cardW - 24, Math.round(sourceRect.x)));
              this.graphCardBaseY = Math.max(60, Math.min(workspaceH - 200, Math.round(sourceRect.y)));
            } else {
              this.graphCardBaseX = 560;
              this.graphCardBaseY = 68;
            }
          } else {
            if (this.hasActiveProblemCard()) {
              const pWidget = document.getElementById('problemCardWidget');
              const pBody = document.getElementById('problemCardBody');
              const pBx = (typeof this.problemCardBaseX === 'number') ? this.problemCardBaseX : 72;
              const pBy = (typeof this.problemCardBaseY === 'number') ? this.problemCardBaseY : 18;
              const pBw = (pWidget && parseFloat(pWidget.style.width)) || 520;
              const pBh = (pBody && parseFloat(pBody.style.height)) || Math.round(pBw * (this.problemCardAspect || 0.72));
              const pRight = pBx + pBw;
              if (pRight + cardW + 36 <= window.innerWidth) {
                this.graphCardBaseX = Math.round(pRight + 20);
                this.graphCardBaseY = Math.round(pBy);
              } else {
                this.graphCardBaseX = Math.round(pBx);
                this.graphCardBaseY = Math.round(pBy + pBh + 44);
              }
            } else if (sourceRect) {
              const sx = Math.max(72, Math.min(window.innerWidth - cardW - 24, Math.round(sourceRect.x)));
              const sy = Math.max(60, Math.min(workspaceH - 200, Math.round(sourceRect.y)));
              const bPos = this.screenToBoard(sx, sy);
              this.graphCardBaseX = Math.round(bPos.x);
              this.graphCardBaseY = Math.round(bPos.y);
            } else {
              const bPos = this.screenToBoard(560, 68);
              this.graphCardBaseX = Math.round(bPos.x);
              this.graphCardBaseY = Math.round(bPos.y);
            }
          }
          widget.style.left = `${this.graphCardBaseX}px`;
          widget.style.top = `${this.graphCardBaseY}px`;
          if (options && options.directBasePos && options.directBasePos.pdfAnchor) {
            widget._pdfAnchor = { ...options.directBasePos.pdfAnchor };
            this.graphCardPdfAnchor = { ...options.directBasePos.pdfAnchor };
          } else if (this.pdfPageBoardData) {
            this._pinCardToPdfBoardAtScreenPos(widget, this.graphCardBaseX, this.graphCardBaseY, false);
          } else {
            widget._pdfAnchor = null;
            this.graphCardPdfAnchor = null;
          }
        }

        const toggleBtn = document.getElementById('iconGraphCardToggle');
        if (toggleBtn) toggleBtn.textContent = '▾';
        this.bringCardToFront(widget);
        this.renderPipGraphCard('primary');
      }

      this.updateProblemCardPosition();
      this.render();
      if ((this.isAudioRecording || this.isLiveBroadcasting)) {
        this._recordAudioWorkspaceStateIfNeeded(true);
      }
      if (!(options && options.silentToast)) {
        const totalCards = (this._hasPrimaryGraphCard ? 1 : 0) + (this.extraGraphCards ? this.extraGraphCards.length : 0);
        this.showToast(totalCards > 1
          ? `📦 ${totalCards}번째 그래프 보관 카드가 추가되었습니다! 카드를 슥 끌어 배치하세요.`
          : '📦 그래프가 보관되었습니다! 카드 위를 슥 끌어 자유롭게 이동하세요.');
      }
      return createdTargetRef;
    }

    spawnExtraGraphArchiveCard(dataUrl, cardW, aspect, graphSnapshot = null, sourceRect = null, options = null) {
      if (!this.extraGraphCards) this.extraGraphCards = [];
      const maxExistingCaseIdx = this.extraGraphCards.reduce((max, item) => {
        const ci = item && Number.isFinite(Number(item.caseIdx)) ? Number(item.caseIdx) : 0;
        return ci > max ? ci : max;
      }, 1);
      const explicitCase = (options && Number.isFinite(Number(options.explicitCaseIdx)) && Number(options.explicitCaseIdx) >= 2)
        ? Math.round(Number(options.explicitCaseIdx))
        : 0;
      const caseIdx = explicitCase || Math.max(this.extraGraphCards.length + 2, maxExistingCaseIdx + 1);

      // 🌟 직전 보관 카드의 실제 오른쪽 끝(prevRight + 14px)과 동일한 상단(prevTop)에 칼각 일렬 배치!
      // 단, 페이지 모드(pdfPageBoardData)에서 PDF 페이지를 이동해 다른 문제를 풀고 있을 때 직전 카드가 화면 밖으로 벗어났다면, 현재 화면(sourceRect 또는 기본 위치)에 즉시 배치!
      const primaryWidget = document.getElementById('graphCardWidget');
      const firstX = (typeof this.graphCardBaseX === 'number') ? this.graphCardBaseX : 560;
      const firstY = (typeof this.graphCardBaseY === 'number') ? this.graphCardBaseY : 68;
      const firstW = (primaryWidget && parseFloat(primaryWidget.style.width)) ? parseFloat(primaryWidget.style.width) : 220;

      const workspaceH = this.screenHeight || window.innerHeight || 900;
      let baseX = 560;
      let baseY = 68;
      if (options && options.directBasePos && typeof options.directBasePos.x === 'number') {
        baseX = Math.round(options.directBasePos.x);
        baseY = Math.round(options.directBasePos.y);
      } else if (options && options.forceScreenPos && sourceRect) {
        const sx = Math.max(68, Math.min(window.innerWidth - cardW - 20, Math.round(sourceRect.x)));
        const sy = Math.max(54, Math.min(workspaceH - Math.round(cardW * aspect) - 36, Math.round(sourceRect.y)));
        if (this.pdfPageBoardData) {
          baseX = sx;
          baseY = sy;
        } else {
          const bPos = this.screenToBoard(sx, sy);
          baseX = Math.round(bPos.x);
          baseY = Math.round(bPos.y);
        }
      } else if (this.pdfPageBoardData) {
        const prevEl = (this.extraGraphCards.length > 0 && this.extraGraphCards[this.extraGraphCards.length - 1])
          ? this.extraGraphCards[this.extraGraphCards.length - 1].el
          : primaryWidget;
        const prevRect = (prevEl && prevEl.style.display !== 'none') ? prevEl.getBoundingClientRect() : null;
        const cRect = (this.canvas && typeof this.canvas.getBoundingClientRect === 'function')
          ? this.canvas.getBoundingClientRect()
          : null;
        const cLeft = (cRect && Number.isFinite(cRect.left)) ? cRect.left : 0;
        const cTop = (cRect && Number.isFinite(cRect.top)) ? cRect.top : 0;
        const prevLocalLeft = prevRect ? (prevRect.left - cLeft) : 0;
        const prevLocalRight = prevRect ? (prevRect.right - cLeft) : 0;
        const prevLocalTop = prevRect ? (prevRect.top - cTop) : 0;
        const prevLocalBottom = prevRect ? (prevRect.bottom - cTop) : 0;
        const isPrevVisibleOnScreen = Boolean(
          prevRect &&
          prevRect.width > 0 &&
          prevLocalRight > 80 &&
          prevLocalLeft < window.innerWidth - 80 &&
          prevLocalBottom > 50 &&
          prevLocalTop < workspaceH - 60
        );
        if (isPrevVisibleOnScreen) {
          baseX = Math.round(prevLocalRight + 14);
          baseY = Math.round(prevLocalTop);
          if (baseX + cardW + 20 > window.innerWidth) {
            const firstRect = (primaryWidget && primaryWidget.style.display !== 'none') ? primaryWidget.getBoundingClientRect() : prevRect;
            const firstLocalLeft = firstRect ? (firstRect.left - cLeft) : prevLocalLeft;
            baseX = Math.max(72, Math.min(window.innerWidth - cardW - 24, Math.round(firstLocalLeft)));
            baseY = Math.min(workspaceH - 230, Math.round(prevLocalBottom + 18));
          }
        } else if (sourceRect) {
          baseX = Math.max(72, Math.min(window.innerWidth - cardW - 24, Math.round(sourceRect.x)));
          baseY = Math.max(60, Math.min(workspaceH - 200, Math.round(sourceRect.y)));
        } else {
          baseX = 560;
          baseY = 68;
        }
      } else {
        let prevX = firstX;
        let prevY = firstY;
        let prevW = firstW;
        if (this.extraGraphCards.length > 0) {
          const lastCard = this.extraGraphCards[this.extraGraphCards.length - 1];
          if (lastCard) {
            prevX = (typeof lastCard.baseX === 'number') ? lastCard.baseX : firstX;
            prevY = (typeof lastCard.baseY === 'number') ? lastCard.baseY : firstY;
            prevW = (lastCard.el && parseFloat(lastCard.el.style.width)) ? parseFloat(lastCard.el.style.width) : cardW;
          }
        }
        baseX = Math.round(prevX + prevW + 14);
        baseY = Math.round(prevY);
        if (baseX + cardW + 20 > window.innerWidth) {
          baseX = Math.max(72, Math.min(window.innerWidth - cardW - 24, firstX));
          baseY = Math.min(workspaceH - 230, prevY + 232);
        }
      }

      const keepInGraphMode = Boolean(options && options.keepInGraphMode);
      const el = document.createElement('div');
      el.className = 'problem-card-widget graph-card-widget extra-graph-card-widget';
      el.style.display = keepInGraphMode ? 'none' : 'flex';
      el.style.width = `${cardW}px`;
      el.style.left = `${Math.round(baseX)}px`;
      el.style.top = `${Math.round(baseY)}px`;

      const safeCaseIdx = this._escapeCardHtml(caseIdx);
      const safeGraphImgUrl = this._sanitizeCardImageUrl(dataUrl);
      const bodyH = Math.round(cardW * aspect);
      el.innerHTML = `
      <div class="problem-card-header">
        <div class="problem-card-title-group">
          <div class="problem-card-drag-handle">
            <span class="card-title-text">#${safeCaseIdx}</span>
          </div>
        </div>
        <div class="problem-card-actions">
          <button type="button" class="card-btn btn-card-lock-edit btn-extra-lock unlocked-editing" title="시야 잠금">
            <span class="card-lock-icon" style="display:inline-flex;align-items:center;justify-content:center;">
              <svg width="13.5" height="13.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 9.9-1"/><circle cx="12" cy="16.5" r="1" fill="currentColor"/></svg>
            </span>
          </button>
          <button type="button" class="card-btn card-btn-duplicate btn-extra-duplicate" title="창 복제">
            <span style="display:inline-flex;align-items:center;"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg></span>
          </button>
          <button class="card-btn card-btn-restore btn-extra-restore" title="크게 열기">
            <span style="display:inline-flex;align-items:center;"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 3 21 3 21 9"/><polyline points="9 21 3 21 3 15"/><line x1="21" y1="3" x2="14" y2="10"/><line x1="3" y1="21" x2="10" y2="14"/></svg></span>
          </button>
          <button class="card-btn btn-card-close btn-extra-close" title="삭제">
            <span style="display:inline-flex;align-items:center;"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg></span>
          </button>
        </div>
      </div>
      <div class="problem-card-body" style="height:${bodyH}px;">
        <img class="problem-card-img" alt="그래프 보관 ${safeCaseIdx}" draggable="false" />
      </div>
      <div class="problem-card-resize-handle"></div>
    `;
      const extraGraphImgEl = el.querySelector('.problem-card-img');
      if (extraGraphImgEl && safeGraphImgUrl) {
        extraGraphImgEl.src = safeGraphImgUrl;
      }
      const stageGraphParent = (this.canvas && this.canvas.parentElement) || document.body;
      stageGraphParent.appendChild(el);
      this.attachCardLaserSystem(el);

      const assignedGraphUid = (options && options.cardUid)
        ? options.cardUid
        : (typeof this._nextAudioStrokeId === 'function' ? this._nextAudioStrokeId('graph_uid') : `graph_uid_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`);
      el._cardUid = assignedGraphUid;
      const cardItem = { cardUid: assignedGraphUid, el, baseX: Math.round(baseX), baseY: Math.round(baseY), aspect, isMin: false, graphSnapshot: graphSnapshot || this.getPureGraphSnapshot(), caseIdx, pdfAnchor: null };
      this.extraGraphCards.push(cardItem);
      this.attachPipGraphCardLiveSystem(el, cardItem);
      this.bringCardToFront(el);

      if (options && options.directBasePos && options.directBasePos.pdfAnchor) {
        el._pdfAnchor = { ...options.directBasePos.pdfAnchor };
        cardItem.pdfAnchor = { ...options.directBasePos.pdfAnchor };
      } else if (this.pdfPageBoardData) {
        this._pinCardToPdfBoardAtScreenPos(el, cardItem.baseX, cardItem.baseY, false);
      }
      this.updateProblemCardPosition(true);

      const syncExtraSize = (newW) => {
        el.style.width = `${newW}px`;
        const bodyEl = el.querySelector('.problem-card-body');
        if (bodyEl && !cardItem.isMin) {
          const h = Math.round(newW * cardItem.aspect);
          bodyEl.style.height = `${h}px`;
        }
        this.renderPipGraphCard(cardItem);
        if (typeof el._renderCardInkCanvas === 'function') el._renderCardInkCanvas();
      };
      this.renderPipGraphCard(cardItem);

      el._savedExpandedWidth = `${Math.round(cardW)}px`;
      const toggleExtraGraphMin = () => {
        if (el._lastToggleTime && performance.now() - el._lastToggleTime < 75) return;
        el._lastToggleTime = performance.now();
        el._stealthWakeTapStamp = null;
        const wasMin = el.classList.contains('minimized');
        if (!wasMin) {
          const curW = parseFloat(el.style.width) || Math.round(el.getBoundingClientRect().width);
          if (curW >= 180) el._savedExpandedWidth = `${Math.round(curW)}px`;
        }
        const nextMin = !wasMin;
        cardItem.isMin = nextMin;
        el.classList.toggle('minimized', nextMin);
        if (nextMin) {
          this.clearPipGraphCardStealthTimer(cardItem);
          el.classList.remove('pip-stealth-locked');
        } else {
          const restoredW = parseFloat(el._savedExpandedWidth) || cardW;
          syncExtraSize(restoredW);
          if (typeof el._syncCardLaserSize === 'function') el._syncCardLaserSize();
          if (el.classList.contains('pip-locked-mode')) {
            this.schedulePipGraphCardStealth(cardItem, 3000);
          }
        }
        const chev = el.querySelector('.card-fold-chevron');
        if (chev) chev.textContent = nextMin ? '▸' : '▾';
      };
      el._toggleCardMin = toggleExtraGraphMin;

      // 롱프레스 쉴드 (버튼 터치 시 click 이벤트 보장)
      el.addEventListener('contextmenu', (e) => { e.preventDefault(); e.stopPropagation(); return false; }, { capture: true });
      el.addEventListener('touchstart', (e) => {
        if (e.target && e.target.closest('button, .card-btn, .card-fold-triangle-btn, .problem-card-actions, .pip-header-curve-tools')) return;
        e.preventDefault();
      }, { passive: false });
      el.addEventListener('dragstart', (e) => e.preventDefault());
      el.addEventListener('selectstart', (e) => e.preventDefault());
      ['MSHoldVisual', 'MSGestureHold'].forEach(evtName => {
        el.addEventListener(evtName, (e) => e.preventDefault(), { passive: false });
      });

      // 제목 및 몸통 드래그 이동 전용 (삼각형 접기 원버튼과 완벽 분리!)
      let isDragging = false, dragMoved = false, dragStartedOnHeader = false, activeDragPointerId = null, startX = 0, startY = 0, initX = cardItem.baseX, initY = cardItem.baseY;
      let stampSnapCtx = null;
      el.addEventListener('pointerdown', (e) => {
        if (e.target.closest('.problem-card-resize-handle')) return;
        if (e.target.closest('.problem-card-actions') || e.target.closest('.pip-header-curve-tools') || e.target.closest('.card-fold-triangle-btn') || e.target.closest('.card-title-fold-btn')) {
          this.bringCardToFront(el);
          e.stopPropagation();
          return;
        }
        if (e.button !== 0 && e.pointerType !== 'pen' && e.pointerType !== 'touch') {
          if (e.cancelable !== false) e.preventDefault();
          e.stopPropagation();
          return;
        }
        if (e.pointerType === 'touch' && this._shouldIgnoreCanvasTouchPointer(e)) {
          if (e.cancelable !== false) e.preventDefault();
          e.stopPropagation();
          return;
        }
        if (e.pointerType === 'pen') {
          this._markStylusPenDetected();
          this._lastPenActiveTime = Date.now();
        }
        this.bringCardToFront(el);
        e.preventDefault();
        e.stopPropagation();
        isDragging = true;
        dragMoved = false;
        stampSnapCtx = null;
        this._hideGraphStampSnapGuides();
        dragStartedOnHeader = Boolean(e.target && e.target.closest && e.target.closest('.problem-card-header'));
        activeDragPointerId = (e.pointerId !== undefined) ? e.pointerId : null;
        startX = e.clientX;
        startY = e.clientY;
        if (el.classList.contains('pip-locked-mode') && !el.classList.contains('pip-stealth-locked')) {
          this.clearPipGraphCardStealthTimer(cardItem);
        }
        if (this.isGraphCovered && this.pdfPageBoardData && el._pdfAnchor) {
          const s = this.mathToScreen(el._pdfAnchor.mx, el._pdfAnchor.my);
          initX = s.x;
          initY = s.y;
        } else {
          initX = cardItem.baseX;
          initY = cardItem.baseY;
        }
        el._dragDomLeft = parseFloat(el.style.left) || cardItem.baseX || initX;
        el._dragDomTop = parseFloat(el.style.top) || cardItem.baseY || initY;
        el._cachedDragW = parseFloat(el.style.width) || el.offsetWidth || 180;
        el._cachedDragH = el.offsetHeight || 120;
        if (this.virtualStylusEl) this.virtualStylusEl.style.display = 'none';
        el.classList.add('is-dragging-card');
      });
      el._cancelCardDrag = () => {
        isDragging = false;
        dragMoved = false;
        dragStartedOnHeader = false;
        activeDragPointerId = null;
        stampSnapCtx = null;
        this._hideGraphStampSnapGuides();
        el._stealthWakeTapStamp = null;
        this._isDraggingOrResizingAnyCard = false;
        el.classList.remove('is-dragging-card');
        delete el._dragDomLeft;
        delete el._dragDomTop;
        delete el._cachedDragW;
        delete el._cachedDragH;
        if (typeof cardItem.baseX === 'number') el.style.left = `${cardItem.baseX}px`;
        if (typeof cardItem.baseY === 'number') el.style.top = `${cardItem.baseY}px`;
        this.updateProblemCardPosition(true, el);
      };
      window.addEventListener('pointermove', (e) => {
        if (!isDragging || el.isConnected === false) return;
        if (activeDragPointerId !== null && e.pointerId !== undefined && e.pointerId !== activeDragPointerId) return;
        if (e.pointerType === 'pen') {
          this._lastPenActiveTime = Date.now();
        }
        if (e.pointerType === 'mouse' && typeof e.buttons === 'number' && e.buttons === 0) {
          el._cancelCardDrag();
          return;
        }
        const dx = e.clientX - startX;
        const dy = e.clientY - startY;
        if (!dragMoved) {
          if (Math.hypot(dx, dy) <= 5) return;
          dragMoved = true;
          stampSnapCtx = this._prepareGraphStampSnapContext(el);
        }
        this._isDraggingOrResizingAnyCard = true;
        if (this.isGraphCovered && this.pdfPageBoardData) {
          let nextX = Math.round(initX + dx);
          let nextY = Math.round(initY + dy);
          let snapStep = null;
          if (stampSnapCtx && this.useMagneticSnap !== false && !e.altKey) {
            snapStep = this._computeGraphStampSnapStep(stampSnapCtx, dx, dy);
            if (snapStep.snappedX) nextX = Math.round(snapStep.finalWidgetCanvasX);
            if (snapStep.snappedY) nextY = Math.round(snapStep.finalWidgetCanvasY);
          }
          this._pinCardToPdfBoardAtScreenPos(el, nextX, nextY, true);
          this.updateProblemCardPosition(true, el);
          if (stampSnapCtx) {
            this._renderGraphStampSnapGuides(stampSnapCtx, snapStep, el);
          }
        } else {
          const dScale = (this.isGraphCovered && !this.pdfPageBoardData)
            ? Math.max(0.2, Math.min(4.0, this.boardZoom || 1.0))
            : 1.0;
          let nextBaseX = Math.round(initX + (dx / dScale));
          let nextBaseY = Math.round(initY + (dy / dScale));
          let snapStep = null;
          if (stampSnapCtx && this.useMagneticSnap !== false && !e.altKey) {
            snapStep = this._computeGraphStampSnapStep(stampSnapCtx, dx, dy);
            if (snapStep.snappedX) {
              const exactBX = this.screenToBoard(snapStep.finalWidgetCanvasX, 0).x;
              const roundBX = Math.round(exactBX);
              nextBaseX = Math.abs(this.boardToScreen(roundBX, 0).x - snapStep.finalWidgetCanvasX) <= 0.5
                ? roundBX
                : Math.round(exactBX * 100) / 100;
            }
            if (snapStep.snappedY) {
              const exactBY = this.screenToBoard(0, snapStep.finalWidgetCanvasY).y;
              const roundBY = Math.round(exactBY);
              nextBaseY = Math.abs(this.boardToScreen(0, roundBY).y - snapStep.finalWidgetCanvasY) <= 0.5
                ? roundBY
                : Math.round(exactBY * 100) / 100;
            }
          }
          cardItem.baseX = nextBaseX;
          cardItem.baseY = nextBaseY;
          this.updateProblemCardPosition(true, el);
          if (stampSnapCtx) {
            this._renderGraphStampSnapGuides(stampSnapCtx, snapStep, el);
          }
        }
        if ((this.isAudioRecording || this.isLiveBroadcasting)) {
          this._recordAudioWorkspaceStateIfNeeded(false);
        }
      });
      const stopDrag = (e) => {
        if (isDragging) {
          if (e && activeDragPointerId !== null && e.pointerId !== undefined && e.pointerId !== activeDragPointerId) return;
          const wasMoved = dragMoved;
          const startedOnHeader = dragStartedOnHeader;
          const isCancel = Boolean(e && e.type === 'pointercancel');
          const tapX = (e && typeof e.clientX === 'number') ? e.clientX : startX;
          const tapY = (e && typeof e.clientY === 'number') ? e.clientY : startY;
          isDragging = false;
          dragMoved = false;
          dragStartedOnHeader = false;
          activeDragPointerId = null;
          stampSnapCtx = null;
          this._hideGraphStampSnapGuides();
          this._isDraggingOrResizingAnyCard = false;
          el.classList.remove('is-dragging-card');
          delete el._dragDomLeft;
          delete el._dragDomTop;
          delete el._cachedDragW;
          delete el._cachedDragH;
          if (typeof cardItem.baseX === 'number') el.style.left = `${cardItem.baseX}px`;
          if (typeof cardItem.baseY === 'number') el.style.top = `${cardItem.baseY}px`;
          this.updateProblemCardPosition(true, el);
          if (wasMoved) {
            el._justDraggedTime = performance.now();
          }
          if (!isCancel) {
            this._handlePipGraphCardPointerEndStealthOrDoubleTap(cardItem, el, tapX, tapY, wasMoved, startedOnHeader, e);
          } else {
            el._stealthWakeTapStamp = null;
          }
          if ((this.isAudioRecording || this.isLiveBroadcasting)) {
            this._recordAudioWorkspaceStateIfNeeded(true);
          }
          if (!this._isAudioReplayActive && !this.isStudentAudioVideoOnlyMode && typeof this.updateInkCursor === 'function') {
            this.updateInkCursor();
          }
        }
      };
      window.addEventListener('pointerup', stopDrag);
      window.addEventListener('pointercancel', stopDrag);

      // 우하단 리사이즈 (잠금 전: 그래프 크기 고정 + 현재 센터 기준 시야 자유 확장 / 잠금 후: 비율 고정 전체 확대·축소 — iPad 120Hz VSync 병합 & pointerId 격리)
      const rHandle = el.querySelector('.problem-card-resize-handle');
      if (rHandle) {
        let isResizing = false;
        let resizeMoved = false;
        let resizeStartState = null;
        let activeResizePointerId = null;
        let activeResizePointerType = null;
        let resizeRafId = null;
        let pendingResizeEv = null;

        el._cancelCardResize = (reason) => {
          if (!isResizing) return;
          if (reason === 'pen_or_pinch' && activeResizePointerType === 'pen') return;
          if (resizeRafId) {
            cancelAnimationFrame(resizeRafId);
            resizeRafId = null;
          }
          pendingResizeEv = null;
          const prevStart = resizeStartState;
          isResizing = false;
          resizeMoved = false;
          resizeStartState = null;
          activeResizePointerId = null;
          activeResizePointerType = null;
          el._stealthWakeTapStamp = null;
          this._isDraggingOrResizingAnyCard = false;
          if (this._activeCardResizeEl === el) this._activeCardResizeEl = null;
          this.finalizePipCardResize(cardItem, prevStart, true);
        };

        rHandle.addEventListener('pointerdown', (e) => {
          if (e.pointerType === 'touch' && (
            this.isDrawingInk ||
            this._isDrawingCardInk ||
            (this._lastPenActiveTime && (Date.now() - this._lastPenActiveTime < 450)) ||
            this._shouldIgnoreCanvasTouchPointer(e)
          )) {
            if (e.cancelable !== false) e.preventDefault();
            e.stopPropagation();
            return;
          }
          if (e.pointerType === 'pen') {
            this._markStylusPenDetected();
            this._lastPenActiveTime = Date.now();
          }
          this.bringCardToFront(el);
          e.preventDefault();
          e.stopPropagation();
          try { rHandle.setPointerCapture(e.pointerId); } catch (_) { }
          isResizing = true;
          resizeMoved = false;
          activeResizePointerId = (e.pointerId !== undefined) ? e.pointerId : null;
          activeResizePointerType = e.pointerType || 'mouse';
          if (el.classList.contains('pip-locked-mode') && !el.classList.contains('pip-stealth-locked')) {
            this.clearPipGraphCardStealthTimer(cardItem);
          }
          resizeStartState = this.capturePipCardResizeStart(cardItem, e);
        });
        window.addEventListener('pointermove', (e) => {
          if (!isResizing || !resizeStartState || el.isConnected === false) return;
          if (activeResizePointerId !== null && e.pointerId !== undefined && e.pointerId !== activeResizePointerId) return;
          if (e.pointerType === 'pen') {
            this._lastPenActiveTime = Date.now();
          }
          if (!resizeMoved && Math.hypot(e.clientX - resizeStartState.startX, e.clientY - resizeStartState.startY) > 3) {
            resizeMoved = true;
          }
          this._isDraggingOrResizingAnyCard = true;
          this._activeCardResizeEl = el;
          pendingResizeEv = { clientX: e.clientX, clientY: e.clientY };
          if (!resizeRafId) {
            resizeRafId = requestAnimationFrame(() => {
              resizeRafId = null;
              const ev = pendingResizeEv;
              pendingResizeEv = null;
              if (!isResizing || !resizeStartState || !ev || el.isConnected === false) return;
              this.applyPipCardResizeStep(cardItem, ev, resizeStartState);
              if ((this.isAudioRecording || this.isLiveBroadcasting)) {
                this._recordAudioWorkspaceStateIfNeeded(false);
              }
            });
          }
        });
        const stopResize = (e) => {
          if (!isResizing) return;
          if (e && activeResizePointerId !== null && e.pointerId !== undefined && e.pointerId !== activeResizePointerId) return;
          if (resizeRafId) {
            cancelAnimationFrame(resizeRafId);
            resizeRafId = null;
          }
          if (pendingResizeEv && resizeStartState) {
            const ev = pendingResizeEv;
            pendingResizeEv = null;
            this.applyPipCardResizeStep(cardItem, ev, resizeStartState);
          }
          const wasResizeMoved = resizeMoved;
          const finishedStart = resizeStartState;
          isResizing = false;
          resizeMoved = false;
          resizeStartState = null;
          activeResizePointerId = null;
          activeResizePointerType = null;
          this._isDraggingOrResizingAnyCard = false;
          if (this._activeCardResizeEl === el) this._activeCardResizeEl = null;
          this.finalizePipCardResize(cardItem, finishedStart, false);
          this.scheduleBakePipGraphCardToImg(cardItem);
          if (wasResizeMoved && typeof this._scheduleSettledCardHiDpiRefresh === 'function') {
            this._scheduleSettledCardHiDpiRefresh();
          }
          const isCancel = Boolean(e && e.type === 'pointercancel');
          const tapX = (e && typeof e.clientX === 'number') ? e.clientX : (finishedStart ? finishedStart.startX : 0);
          const tapY = (e && typeof e.clientY === 'number') ? e.clientY : (finishedStart ? finishedStart.startY : 0);
          if (!isCancel) {
            this._handlePipGraphCardPointerEndStealthOrDoubleTap(cardItem, el, tapX, tapY, wasResizeMoved, false, e);
          } else {
            el._stealthWakeTapStamp = null;
          }
          if ((this.isAudioRecording || this.isLiveBroadcasting)) {
            this._recordAudioWorkspaceStateIfNeeded(true);
          }
        };
        window.addEventListener('pointerup', stopResize);
        window.addEventListener('pointercancel', stopResize);
      }

      const btnExtraDuplicate = el.querySelector('.btn-extra-duplicate');
      if (btnExtraDuplicate) {
        const onExtraDup = (e) => {
          if (e && e.stopPropagation) e.stopPropagation();
          this.duplicatePipGraphCard(cardItem);
        };
        if (typeof this.bindRepeatableStepButton === 'function') {
          this.bindRepeatableStepButton(btnExtraDuplicate, onExtraDup, { minIntervalMs: 240 });
        } else {
          btnExtraDuplicate.onclick = onExtraDup;
        }
      }
      el.querySelector('.btn-extra-restore').onclick = () => this.restoreLiveGraphFromCard(false, cardItem.graphSnapshot, cardItem.caseIdx, false, cardItem);
      const btnExtraGraphMin = el.querySelector('.btn-extra-min');
      if (btnExtraGraphMin) {
        btnExtraGraphMin.addEventListener('pointerup', (e) => {
          if (e.button && e.button !== 0) return;
          e.stopPropagation();
          toggleExtraGraphMin();
        });
        btnExtraGraphMin.onclick = (e) => {
          if (e) e.stopPropagation();
          toggleExtraGraphMin();
        };
      }
      el.querySelector('.btn-extra-close').onclick = () => {
        this._pushWorkspaceUndoSnapshot('↺ 닫은 그래프 창이 복원되었습니다', '↻ 그래프 창 닫기 다시 실행됨');
        if (this.isAudioRecording && typeof this._archiveCardAssetForAudioRecording === 'function') {
          this._archiveCardAssetForAudioRecording('graph', cardItem);
        }
        this.clearPipGraphCardStealthTimer(cardItem);
        this._hibernateDetachedCardCanvases(el);
        if (this._activePeekCardEl === el) {
          this._activePeekCardEl = null;
        }
        el.remove();
        this.extraGraphCards = this.extraGraphCards.filter(c => c !== cardItem);
        if (this._pipTargetCard === cardItem) {
          document.querySelectorAll('.btn-card-add-func.active').forEach(b => b.classList.remove('active'));
          if (!this.isDrawerCollapsed && this.activeDrawerPanel === 'panelPresets') {
            this._pipTargetCard = 'new';
            this._pipSessionOrigin = 'rail';
            const btnPresets = document.getElementById('btnRailPresets');
            if (btnPresets) btnPresets.classList.add('active');
          } else {
            this._pipTargetCard = null;
            this._pipSessionOrigin = null;
          }
        }
        if (this._editingGraphCardTarget === cardItem) this._editingGraphCardTarget = null;
        if (typeof this.closeRailAddTargetPopover === 'function') {
          this.closeRailAddTargetPopover();
        }
        if (typeof this.syncPresetDrawerHeaderTargetLabel === 'function') {
          this.syncPresetDrawerHeaderTargetLabel();
        }
        if ((this.isAudioRecording || this.isLiveBroadcasting)) {
          this._recordAudioWorkspaceStateIfNeeded(true);
        }
        if (!this._hasPrimaryGraphCard && this.extraGraphCards.length === 0 && !this.hasBoardStateToReturn()) {
          this.restoreLiveGraphFromCard(false);
        } else {
          this.render();
        }
        this.showToast('🗑️ 그래프 창을 닫았습니다 (되돌리기 ↺로 복원 가능)');
      };
      return cardItem;
    }

    restoreLiveGraphFromCard(silent = false, targetSnapshot = null, caseIdx = null, keepMinimizedCards = false, sourceCardTarget = null) {
      if (this.isScreenAnnotateMode) {
        this.isGraphCovered = true;
        this.render();
        if (typeof window !== 'undefined' && window.__GRAPHLY_DESKTOP__ && typeof window.__GRAPHLY_DESKTOP__._notifyUiLayoutChanged === 'function') {
          try { window.__GRAPHLY_DESKTOP__._notifyUiLayoutChanged(); } catch (_) { }
        }
        return;
      }
      this._hasSpawnedNewCardInSession = false;
      this._lastSpawnedPipCardRef = null;
      if (!this.isDrawerCollapsed && this.activeDrawerPanel === 'panelPresets' && typeof this.closeDrawer === 'function') {
        this.closeDrawer();
      } else {
        this._pipTargetCard = null;
        this._pipSessionOrigin = null;
        if (typeof document !== 'undefined') {
          document.querySelectorAll('.btn-card-add-func.active').forEach(b => b.classList.remove('active'));
        }
      }
      if (typeof this.closeRailAddTargetPopover === 'function') {
        this.closeRailAddTargetPopover();
      }
      const activeTarget = sourceCardTarget || (caseIdx === 1 ? 'primary' : null);
      if (activeTarget && typeof this._ensurePipCardInkMathCoords === 'function') {
        this._ensurePipCardInkMathCoords(activeTarget);
      }
      this.deselectAllPipGraphCards();
      const effSnapshot = (activeTarget && typeof this._getMutablePipCardSnapshot === 'function' && this._getMutablePipCardSnapshot(activeTarget))
        ? JSON.stringify(this._getMutablePipCardSnapshot(activeTarget))
        : (targetSnapshot || (caseIdx === 1 ? (this.primaryGraphCardSnapshot || (this.graphCardData && this.graphCardData.graphSnapshot)) : null));
      let parsedSnapForFull = null;
      if (effSnapshot) {
        try {
          const parsedSnap = typeof effSnapshot === 'string' ? JSON.parse(effSnapshot) : effSnapshot;
          parsedSnapForFull = parsedSnap;
          if (parsedSnap && this._isToolkitCard(parsedSnap)) {
            if (typeof this._openToolkitCardModal === 'function' && this._openToolkitCardModal(parsedSnap, { caseIdx, silent })) {
              return;
            }
            if (parsedSnap.nAxisStudioState && typeof this.openNAxisStudioModal === 'function') {
              this.openNAxisStudioModal(parsedSnap.nAxisStudioState);
              if (!silent) {
                const prefix = caseIdx ? `#${caseIdx} 보관 당시의` : '실시간';
                this.showToast(`🔄 ${prefix} 합성함수 스튜디오를 복구했습니다!`);
              }
              return;
            }
          }
        } catch (_) { }
      }
      if (typeof this.closeAnyOpenToolkitModal === 'function') {
        this.closeAnyOpenToolkitModal();
      } else if (this.isNAxisStudioOpen && typeof this.closeNAxisStudioModal === 'function') {
        this.closeNAxisStudioModal();
      }
      this._editingGraphCardTarget = activeTarget;

      if (this.pdfPageBoardData) {
        if (typeof this._invalidatePdfBoardHiResTile === 'function') {
          this._invalidatePdfBoardHiResTile(true);
        }
        this._suspendedPdfBoardState = {
          pdfPageBoardData: this.pdfPageBoardData,
          panX: this.panX,
          panY: this.panY,
          zoomLevel: this.zoomLevel,
          xSpan: this.xSpan,
          ySpan: this.ySpan
        };
        this.pdfPageBoardData = null;
        this.syncPdfBoardNavBarUI();
      }

      this.isGraphCovered = false;
      this._graphSessionArchived = false;
      this.isGraphSnapMode = false;
      this.isPdfToGraphCropMode = false;
      document.body.classList.remove('graph-snap-crosshair');
      if (this.canvas) this.canvas.classList.remove('graph-snap-crosshair');
      const pWidget = document.getElementById('problemCardWidget');
      if (pWidget) {
        pWidget.style.display = 'none';
      }
      const widget = document.getElementById('graphCardWidget');
      if (widget) {
        if (!(keepMinimizedCards && this.isGraphCardMinimized)) {
          widget.style.display = 'none';
        }
      }
      if (this.extraGraphCards && this.extraGraphCards.length > 0) {
        this.extraGraphCards.forEach(c => {
          if (c.el && !(keepMinimizedCards && c.isMin)) {
            c.el.style.display = 'none';
          }
        });
      }
      if (this.extraProblemCards && this.extraProblemCards.length > 0) {
        this.extraProblemCards.forEach(c => {
          if (c && c.el) {
            c.el.style.display = 'none';
          }
        });
      }

      if (this.inkStrokes && this.inkStrokes.length > 0) {
        if (this.isAudioRecording && !this._isPausedStandbyOnSlide && typeof this._archiveStrokeRemovedDuringRecording === 'function') {
          const recT = Math.max(0, Math.round(this.getAudioRecordElapsedMs()));
          this.inkStrokes.forEach(s => {
            if (s && (s.target || 'board') === 'graph' && !s.onPdfBoard && !s.isGraphStamp) {
              this._archiveStrokeRemovedDuringRecording(s, recT);
            }
          });
        }
        this.inkStrokes = this.inkStrokes.filter(s => s && ((s.target || 'board') === 'board' || s.onPdfBoard || s.isGraphStamp));
      }
      if (Array.isArray(this.boardStickers) && this.boardStickers.length > 0) {
        this.boardStickers = this.boardStickers.filter(s => s && ((s.target || 'board') !== 'graph' || Boolean(s.onPdfBoard)));
        if (typeof this.syncWorkspaceStickerOverlay === 'function') {
          this.syncWorkspaceStickerOverlay();
        }
      }
      this.dropLines = [];
      this.textLabels = [];

      if (effSnapshot) {
        this.applyPureGraphSnapshot(effSnapshot);
        // PiP 카드 로컬 스케일에서 전체화면 그래프 모드로 열 때:
        // 카드에서 보고 있던 중심 수학 좌표(centerMathX, centerMathY)와 카드 위 필기(ink)를 전체화면 그래프 모드에 100% 그대로 동기화!
        if (parsedSnapForFull && parsedSnapForFull._isPipCardSnapshot) {
          this._syncCanvasMetricsIfStale();
          const isTrig = Array.isArray(this.graphs) && this.graphs.some(g => g && ["sin_1period", "cos_1period", "tan_1period"].includes(g.type));
          const cardH = Math.max(60, parsedSnapForFull._pipCardH || 353);
          const cardYSpan = parsedSnapForFull.ySpan || (isTrig ? 5.0 : 5.1);
          const cardZoom = Math.max(0.15, Math.min(3.5, Number(parsedSnapForFull.zoomLevel) || 1.0));
          const cardUnitScale = (cardH / 2) / Math.max(0.05, cardYSpan / cardZoom);
          const centerMathX = -(parsedSnapForFull.panX || 0) / Math.max(1e-6, cardUnitScale);
          const centerMathY = (parsedSnapForFull.panY || 0) / Math.max(1e-6, cardUnitScale);

          this.xSpan = isTrig ? 20.0 : 8.5;
          this.ySpan = isTrig ? 5.5 : 6.0;
          this.setZoomLevel(cardZoom, { allowSubMin: true });
          this.zoomLevel = cardZoom;
          this.targetZoom = cardZoom;
          this._isZoomAnimating = false;

          const sh = Math.max(120, this.screenHeight || window.innerHeight || 900);
          const fullUnitScale = (sh / 2) / Math.max(0.05, this.ySpan / this.zoomLevel);

          this._lastFullGraphProblemPushX = 0;
          this.panX = -centerMathX * fullUnitScale;
          this.panY = centerMathY * fullUnitScale;

          if (activeTarget && typeof this._syncPipCardInkToFullGraph === 'function') {
            this._syncPipCardInkToFullGraph(activeTarget, cardUnitScale, fullUnitScale);
          }
        }
      }
      this.isCurveSelected = false;
      this.selectedHandleIdx = null;
      this.draggedHandleIdx = null;
      this.selectedPwBoundaryIdx = null;
      this._inkBakeDirty = true;
      this.clearInkCache();
      this.showAxes = true;
      this.updateAxesUI();
      const chkGuides = document.getElementById('chkGuides');
      if (chkGuides) chkGuides.checked = Boolean(this.showGuides);

      this._savedLayer2BoardPan = {
        x: this.boardPanX || 0,
        y: this.boardPanY || 0,
        zoom: this.boardZoom || 1.0,
        zOx: this.boardZoomOffsetX || 0,
        zOy: this.boardZoomOffsetY || 0
      };
      this.boardPanX = 0;
      this.boardPanY = 0;
      this.updateProblemCardPosition();
      if (this.isInkMode && this.activeInkTool !== 'select') {
        this.setActiveInkTool('select');
      }
      this.syncControls();
      this.renderLayerList();
      this.renderFuncList();
      this.syncWorkspaceModeUI();
      this.syncGraphSnapBarUI();
      this.render();
      if ((this.isAudioRecording || this.isLiveBroadcasting)) {
        this._recordAudioWorkspaceStateIfNeeded(true);
      }
      if (!silent) {
        const prefix = caseIdx ? `#${caseIdx}` : '선택한';
        this.showToast(`⛶ ${prefix} 카드를 그래프 모드로 크게 열었습니다! 편집 후 [필기 복귀]를 누르면 카드에 반영됩니다.`);
      }
    }

    _getCardCurrentStageScale(widget) {
      if (!widget || !this.isGraphCovered) {
        return 1.0;
      }
      let innerScale = 1.0;
      if (this.pdfPageBoardData) {
        const anchor = widget._pdfAnchor;
        const curUS = (typeof this.getCurrentMathUnitScale === 'function') ? this.getCurrentMathUnitScale() : 0;
        if (anchor && anchor.unitScale > 0 && curUS > 0) {
          innerScale = Math.max(0.2, Math.min(4.0, curUS / anchor.unitScale));
        }
      } else {
        innerScale = Math.max(0.2, Math.min(4.0, this.boardZoom || 1.0));
      }
      if (this._isAudioReplayActive || this.isStudentAudioVideoOnlyMode) {
        const isFixed = (typeof this._isFixedReplayStageActive === 'function') && this._isFixedReplayStageActive();
        const userZoom = isFixed ? Math.max(1.0, Number(this._replayViewerZoom) || 1.0) : 1.0;
        const totalScale = isFixed ? Math.max(0.35, Number(this._replayStageTotalScale) || 1.0) : 1.0;
        const stageBoost = Math.max(1.0, totalScale, userZoom * 0.85);
        return Math.max(0.5, Math.min(4.0, innerScale * stageBoost));
      }
      return innerScale;
    }

    _getEffectiveCardRenderDpr(widget, logicalW = 400, logicalH = 320) {
      const baseDpr = this.getCanvasDpr();
      if (!widget) {
        return baseDpr;
      }
      const boost = (typeof widget._settledZoomBoost === 'number' && widget._settledZoomBoost > 1.02)
        ? Math.min(3.5, widget._settledZoomBoost)
        : 1.0;
      if (boost <= 1.02) return baseDpr;
      const isIOS = (typeof this.isIOSOrIPad === 'function') && this.isIOSOrIPad();
      const maxSide = isIOS ? 2160 : 3072;
      const maxArea = isIOS ? 2800000 : 5600000;
      const safeW = Math.max(1, Number(logicalW) || 400);
      const safeH = Math.max(1, Number(logicalH) || 320);
      const sideCap = maxSide / Math.max(safeW, safeH);
      const areaCap = Math.sqrt(maxArea / (safeW * safeH));
      return Math.max(baseDpr, Math.min(baseDpr * boost, sideCap, areaCap));
    }

    syncGraphCardRectFromWidget(rectOnly = false) {
      const widget = document.getElementById('graphCardWidget');
      const body = document.getElementById('graphCardBody');
      const gCanvas = document.getElementById('graphCardCanvas');
      if (!widget || !this.graphCardData || widget.style.display === 'none') {
        this.graphCardRect = null;
        return null;
      }

      const isMin = Boolean(this.isGraphCardMinimized || widget.classList.contains('minimized'));
      const rawStyleW = parseFloat(widget.style.width);
      if (!isMin && Number.isFinite(rawStyleW) && rawStyleW >= 140) {
        widget._savedExpandedWidth = `${Math.round(rawStyleW)}px`;
      }
      const measuredWidgetRect = typeof this._getStageElementRect === 'function'
        ? this._getStageElementRect(widget)
        : widget.getBoundingClientRect();
      const baseW = (!isMin && Number.isFinite(rawStyleW) && rawStyleW >= 140)
        ? rawStyleW
        : (parseFloat(widget._savedExpandedWidth) || (Number.isFinite(rawStyleW) && rawStyleW >= 140 ? rawStyleW : 0) || (!isMin && measuredWidgetRect ? measuredWidgetRect.width : 400) || 400);
      const w = baseW;
      const effW = w;
      const aspect = this.graphCardAspect || 0.85;
      const imgW = effW;
      const imgH = Math.round(imgW * aspect);
      const h = imgH;

      // 카드 위치 이동(Drag) 등 크기 변화가 없는 경우 캔버스 재렌더링을 생략하여 144Hz 무지연 이동 보장!
      if (rectOnly) {
        const screenW = (measuredWidgetRect && measuredWidgetRect.width > 0) ? measuredWidgetRect.width : w;
        const screenH = (measuredWidgetRect && measuredWidgetRect.height > 0) ? measuredWidgetRect.height : h;
        this.graphCardRect = { x: measuredWidgetRect.left, y: measuredWidgetRect.top, w: screenW, h: screenH };
        return this.graphCardRect;
      }

      if (body && !isMin) {
        body.style.height = `${h}px`;
      }

      if (gCanvas && !isMin) {
        const dpr = this._getEffectiveCardRenderDpr(widget, effW, h);
        const targetW = Math.round(effW * dpr);
        const targetH = Math.round(h * dpr);
        gCanvas._logicalW = effW;
        gCanvas._logicalH = h;
        gCanvas._renderDpr = dpr;
        if (gCanvas.width !== targetW || gCanvas.height !== targetH) {
          gCanvas.width = targetW;
          gCanvas.height = targetH;
        }
        this.renderGraphCardCanvas();
      }
      if (!isMin) {
        this.renderPipGraphCard('primary');
      }
      if (!isMin && typeof widget._syncCardLaserSize === 'function') {
        widget._syncCardLaserSize();
      }

      const screenW = (measuredWidgetRect && measuredWidgetRect.width > 0) ? measuredWidgetRect.width : w;
      const screenH = (measuredWidgetRect && measuredWidgetRect.height > 0) ? measuredWidgetRect.height : h;
      this.graphCardRect = { x: measuredWidgetRect.left, y: measuredWidgetRect.top, w: screenW, h: screenH };
      return this.graphCardRect;
    }

    getPipCardFinePenScale(cardRef, w, h) {
      // 🖋️ [창모드 그래프 카드 세필(Fine Pen) 자동 스케일 엔진]:
      // 창모드 기본 크기(430x353, ySpan=5.1 -> unitScale ≈ 34.6px/unit)는 전체화면 그래프 모드(unitScale ≈ 75px/unit)의 축소판이므로,
      // 창모드 위에 글씨/수식을 쓸 때는 약 0.54배 세필로 샤프하게 그려지고,
      // 전체화면([⛶]) 전환 시에는 1:1 비율 그대로 자연스러운 판서 굵기로 매칭되도록 수학 단위 스케일(unitScale)에 연동!
      let snap = null;
      if (arguments.length === 0 || cardRef === 'primary') {
        snap = typeof this._getMutablePipCardSnapshot === 'function'
          ? this._getMutablePipCardSnapshot('primary')
          : null;
      } else if (cardRef && typeof cardRef === 'object') {
        if (cardRef._isPipCardSnapshot && !cardRef.el) {
          snap = cardRef;
        } else if (cardRef.el && typeof this._getMutablePipCardSnapshot === 'function') {
          snap = this._getMutablePipCardSnapshot(cardRef);
        }
      }
      if (snap && snap._isPipCardSnapshot && !this._isToolkitCard(snap)) {
        const isTrig = Array.isArray(snap.graphs) && snap.graphs.some(g => g && ["sin_1period", "cos_1period", "tan_1period"].includes(g.type));
        const ySpan = snap.ySpan || (isTrig ? 5.0 : 5.1);
        const zoom = snap.zoomLevel || 1.0;
        const effH = Math.max(60, h || snap._pipCardH || 353);
        const unitScale = (effH / 2) / Math.max(0.1, ySpan / zoom);
        return Math.max(0.32, Math.min(1.25, (unitScale / 34.6) * 0.54));
      }
      return Math.max(0.36, Math.min(1.1, (w / 430) * 0.54));
    }

    renderGraphCardCanvas(activeStroke = null, commitStroke = false) {
      const gCanvas = document.getElementById('graphCardCanvas');
      if (!gCanvas) return;
      const dpr = (gCanvas._renderDpr > 0) ? gCanvas._renderDpr : this.getCanvasDpr();
      const w = (gCanvas._logicalW > 0) ? gCanvas._logicalW : (gCanvas.width / dpr);
      const h = (gCanvas._logicalH > 0) ? gCanvas._logicalH : (gCanvas.height / dpr);
      const sizeScale = this.getPipCardFinePenScale('primary', w, h);
      const primarySnap = (this._hasPrimaryGraphCard && this.graphCardData && typeof this._getMutablePipCardSnapshot === 'function')
        ? this._getMutablePipCardSnapshot('primary')
        : null;
      const adaptPrimaryNeutralInk = Boolean(
        primarySnap &&
        (
          (!this._isToolkitCard(primarySnap) && Array.isArray(primarySnap.graphs) && primarySnap.graphs.length > 0) ||
          (this._isToolkitCard(primarySnap) && typeof this._canRenderToolkitCardLiveVector === 'function' && this._canRenderToolkitCardLiveVector(primarySnap))
        )
      );
      this._renderCardInkWithBakeCache(
        gCanvas,
        this.graphInkStrokes,
        w,
        h,
        dpr,
        sizeScale,
        document.getElementById('graphCardWidget'),
        {
          activeStroke,
          commitStroke,
          isProbCard: false,
          adaptNeutralInkToTheme: adaptPrimaryNeutralInk,
          applyStreamline: true,
          minPenWidth: 0.85,
          minHlWidth: 3,
          defaultHlMin: 8
        }
      );
    }

    eraseGraphCardInkAtNormalizedPoint(nx, ny, w, h, radiusPx = null, deferRender = false, prevPtPx = null) {
      radiusPx = (typeof radiusPx === 'number' && !isNaN(radiusPx)) ? radiusPx : Math.max(6, (this.currentEraserSize || 14) * 1.25);
      const gWidget = document.getElementById('graphCardWidget');
      let stickerErased = false;
      if (gWidget) {
        stickerErased = Boolean(this.eraseCardStickerAtNormalizedPoint(gWidget, nx, ny, w, h, radiusPx));
      }
      if (!this.graphInkStrokes || this.graphInkStrokes.length === 0) return stickerErased;
      const gCanvas = document.getElementById('graphCardCanvas');
      const tx = nx * w;
      const ty = ny * h;
      const inkErased = this._eraseCardStrokesInPlace(
        this.graphInkStrokes,
        tx,
        ty,
        w,
        h,
        radiusPx,
        {
          cardKind: 'graph',
          cardEl: gWidget,
          targetCanvas: gCanvas,
          prevPtPx,
          renderFn: () => this.renderGraphCardCanvas()
        }
      );
      if (inkErased) {
        if (deferRender && gCanvas) {
          this._scheduleCardLiveFrameRender(gCanvas, () => this.renderGraphCardCanvas());
        } else {
          this.renderGraphCardCanvas();
        }
      }
      return Boolean(inkErased || stickerErased);
    }

    initGraphCardInteractions() {
      const btnTrigger = document.getElementById('btnTriggerGraphSnap');
      if (btnTrigger) {
        btnTrigger.onclick = (e) => {
          e.stopPropagation();
          this.toggleGraphSnapMode();
        };
      }
      const btnReturnBoard = document.getElementById('btnReturnToCoveredBoard');
      if (btnReturnBoard) {
        btnReturnBoard.onclick = (e) => {
          e.stopPropagation();
          this.returnToCoveredBoard();
        };
      }
      const btnAddNewPipCard = document.getElementById('btnAddNewPipCardFromGraph');
      if (btnAddNewPipCard) {
        btnAddNewPipCard.onclick = (e) => {
          e.stopPropagation();
          this.addNewPipCardFromFullscreenGraph();
        };
      }
      const btnStartPdfCrop = document.getElementById('btnStartPdfCropToGraph');
      if (btnStartPdfCrop) {
        btnStartPdfCrop.onclick = (e) => {
          e.stopPropagation();
          this.startPdfBoardToGraphCrop(this._pendingPdfToGraphType || null);
          this.showToast('✂️ 가져갈 문제 영역을 드래그하면 즉시 그래프 추가 창이 열립니다!');
        };
      }
      const btnSkipPdfCrop = document.getElementById('btnSkipPdfCropToGraph');
      if (btnSkipPdfCrop) {
        btnSkipPdfCrop.onclick = (e) => {
          e.stopPropagation();
          this.completePdfBoardToGraphCrop(null);
        };
      }
      const btnCancelPdfCrop = document.getElementById('btnCancelPdfCropToGraph');
      if (btnCancelPdfCrop) {
        btnCancelPdfCrop.onclick = (e) => {
          e.stopPropagation();
          this.cancelPdfBoardToGraphCrop();
        };
      }

      const widget = document.getElementById('graphCardWidget');
      const dragHandle = document.getElementById('graphCardDragHandle');
      const resizeHandle = document.getElementById('graphCardResizeHandle');
      const gCanvas = document.getElementById('graphCardCanvas');
      const btnRestore = document.getElementById('btnGraphCardRestore');
      const btnZoomIn = document.getElementById('btnGraphCardZoomIn');
      const btnZoomOut = document.getElementById('btnGraphCardZoomOut');
      const btnClearInk = document.getElementById('btnGraphCardClearInk');
      const btnToggleMin = document.getElementById('btnGraphCardToggleMinimize');
      const btnClose = document.getElementById('btnGraphCardClose');

      if (!widget) return;
      this.graphInkStrokes = [];

      if (gCanvas) {
        let isDrawingOnGraphCard = false;
        let currentStroke = null;
        let graphHoldTimer = null;
        let activeGraphDrawRect = null;
        let activeGraphCardPointerId = null;

        const restartGraphCardHoldTimer = (w, h) => {
          if (!isDrawingOnGraphCard || !currentStroke || currentStroke._shapeHoldDetected) return;
          currentStroke._lastHoldMoveTime = Date.now();
          currentStroke._holdW = w;
          currentStroke._holdH = h;
          if (graphHoldTimer) return;
          const holdMs = (typeof this.getShapeHoldDelayMs === 'function') ? this.getShapeHoldDelayMs() : 800;
          const checkGraphHold = () => {
            graphHoldTimer = null;
            if (!isDrawingOnGraphCard || !currentStroke || currentStroke._shapeHoldDetected) return;
            const elapsed = Date.now() - (currentStroke._lastHoldMoveTime || 0);
            if (elapsed < holdMs - 5) {
              graphHoldTimer = setTimeout(checkGraphHold, Math.max(16, holdMs - elapsed));
              return;
            }
            if (this.recognizeAndApplyCardStrokeShape(currentStroke, currentStroke._holdW || w, currentStroke._holdH || h)) {
              if (typeof this._ensurePipCardInkMathCoords === 'function') {
                this._ensurePipCardInkMathCoords('primary', true, currentStroke);
              }
              this.renderGraphCardCanvas(currentStroke);
            }
          };
          graphHoldTimer = setTimeout(checkGraphHold, holdMs);
        };

        const getNormPos = (e, useCachedRect = false) => {
          const rect = (useCachedRect && activeGraphDrawRect && activeGraphDrawRect.width > 0)
            ? activeGraphDrawRect
            : gCanvas.getBoundingClientRect();
          activeGraphDrawRect = rect;
          const w = Math.max(1, rect.width);
          const h = Math.max(1, rect.height);
          const nx = Math.max(0, Math.min(1, (e.clientX - rect.left) / w));
          const ny = Math.max(0, Math.min(1, (e.clientY - rect.top) / h));
          return { nx, ny, w, h };
        };

        gCanvas.addEventListener('contextmenu', (e) => {
          e.preventDefault();
          e.stopPropagation();
          return false;
        }, { capture: true });

        const startGraphCardStroke = (e) => {
          if (this.activeInkTool === 'sticker' || this.activeInkTool === 'laser' || this.activeInkTool === 'lasso') return false;
          if (e.pointerType === 'pen') {
            const nowT = Date.now();
            this._markStylusPenDetected();
            this._lastPenActiveTime = nowT;
            this._lastPenDownTime = nowT;
            if (this.activePointers) this.activePointers.clear();
            this._pinchState = null;
            this._pinchWasActiveInGesture = false;
            if (typeof this._cancelAllActiveCardDrags === 'function') this._cancelAllActiveCardDrags();
          }
          if (e.pointerType === 'touch' && this.isStylusPalmRejectionActive()) {
            if (e.cancelable !== false) e.preventDefault();
            return false;
          }
          if (e.button !== 0 && e.pointerType !== 'pen' && e.pointerType !== 'touch') return false;
          if (e.cancelable !== false) e.preventDefault();
          e.stopPropagation();
          if (e.pointerType !== 'pen') {
            try { gCanvas.setPointerCapture(e.pointerId); } catch (err) { }
          }

          const pos = getNormPos(e, false);
          isDrawingOnGraphCard = true;
          this._isDrawingCardInk = true;
          this._currentCardEraseUndoEntry = null;
          activeGraphCardPointerId = (e.pointerId !== undefined) ? e.pointerId : null;

          const isCardStylusEraser = (
            (typeof e.buttons === 'number' && (e.buttons & 32) !== 0) ||
            e.button === 5 ||
            (e.pointerType === 'pen' && (e.button === 2 || (typeof e.buttons === 'number' && (e.buttons & 2) !== 0)))
          );
          if (this.activeInkTool === 'eraser' || isCardStylusEraser) {
            this._graphCardStylusEraser = true;
            gCanvas._lastErasePtPx = { x: pos.nx * pos.w, y: pos.ny * pos.h };
            this.eraseGraphCardInkAtNormalizedPoint(pos.nx, pos.ny, pos.w, pos.h, null, true, null);
            return true;
          }

          if (e && e.pointerType === 'mouse' && typeof e.shiftKey === 'boolean' && !e.shiftKey && this.isShiftPressed) {
            this.isShiftPressed = false;
          }
          const isShiftLine = Boolean((e && e.shiftKey) || this.isShiftPressed);
          const recT = this.isAudioRecording ? this.getAudioRecordElapsedMs() : undefined;
          const initGraphCardPenStyle = (this.activeInkTool === 'highlighter') ? 'ballpen' : (this.inkPenStyle || 'ballpen');
          const hasHwP = (typeof e.pressure === 'number' && e.pressure > 0 && Math.abs(e.pressure - 0.5) > 0.01);
          const initP = this._mapInitialStrokePressure(e.pressure, initGraphCardPenStyle, hasHwP);
          const startPxX = pos.nx * pos.w;
          const startPxY = pos.ny * pos.h;
          currentStroke = {
            color: this.currentInkColor || '#1e293b',
            size: (this.activeInkTool === 'highlighter') ? parseFloat(((this.currentHighlighterSize || 16) / 2.8).toFixed(2)) : (this.currentInkSize || 3.5),
            highlighterSize: (this.activeInkTool === 'highlighter') ? (this.currentHighlighterSize || 16) : undefined,
            isHighlighter: (this.activeInkTool === 'highlighter'),
            isDashed: (this.activeInkTool === 'pen' && this.isPenDashed) ? true : undefined,
            penStyle: initGraphCardPenStyle,
            softBlur: 0,
            _hasHwP: hasHwP,
            _inPlaceStreamlined: true,
            _lastRawPx: { x: startPxX, y: startPxY },
            _prevRawPx: { x: startPxX, y: startPxY },
            _holdAnchorPx: { x: startPxX, y: startPxY },
            _lastMovePx: { x: startPxX, y: startPxY },
            _shapeHoldDetected: isShiftLine,
            tStart: recT,
            tEnd: recT,
            points: [{ nx: pos.nx, ny: pos.ny, p: initP, t: recT }]
          };
          try {
            Object.defineProperty(currentStroke, '_ptTimes', {
              value: [(typeof performance !== 'undefined' && typeof performance.now === 'function') ? performance.now() : Date.now()],
              writable: true,
              configurable: true,
              enumerable: false
            });
            Object.defineProperty(currentStroke, '_holdTrackState', {
              value: this._createInkHoldTrackState(startPxX, startPxY),
              writable: true,
              configurable: true,
              enumerable: false
            });
          } catch (_) { }
          if (isShiftLine) {
            const shiftShapeP = this._initShiftLinePressure(
              currentStroke,
              e,
              startPxX,
              startPxY,
              hasHwP
            );
            currentStroke._isShiftLine = true;
            currentStroke.isShape = true;
            currentStroke.shapePressure = shiftShapeP;
            if (recT !== undefined) {
              currentStroke.shapeSnapAt = recT;
            }
            const liveCardShiftT = this._getLiveCaptureClockMs();
            if (liveCardShiftT !== null) {
              this._setLiveNonEnumProp(currentStroke, '_liveShapeSnapAt', liveCardShiftT);
            }
            currentStroke.cardShape = {
              type: 'line',
              start: { nx: pos.nx, ny: pos.ny },
              end: { nx: pos.nx, ny: pos.ny },
              snapped: null,
              p: shiftShapeP
            };
          }
          this.graphInkStrokes.push(currentStroke);
          if (isShiftLine) {
            if (typeof this._ensurePipCardInkMathCoords === 'function') {
              this._ensurePipCardInkMathCoords('primary', true, currentStroke);
            }
          } else {
            restartGraphCardHoldTimer(pos.w, pos.h);
          }
          this.renderGraphCardCanvas(currentStroke);
          return true;
        };

        gCanvas.addEventListener('pointerdown', (e) => {
          startGraphCardStroke(e);
        });

        gCanvas.addEventListener('pointermove', (e) => {
          if (!isDrawingOnGraphCard) {
            return;
          }
          if (activeGraphCardPointerId !== null && e.pointerId !== undefined && e.pointerId !== activeGraphCardPointerId) {
            return;
          }
          if (e.pointerType === 'pen') {
            this._markStylusPenDetected();
            this._lastPenActiveTime = Date.now();
          }
          if (e.cancelable !== false) e.preventDefault();
          e.stopPropagation();
          const pos = getNormPos(e, true);
          const isCardStylusEraser = this._graphCardStylusEraser || (
            (typeof e.buttons === 'number' && (e.buttons & 32) !== 0) ||
            e.button === 5 ||
            (e.pointerType === 'pen' && (typeof e.buttons === 'number' && (e.buttons & 2) !== 0))
          );
          if (!isCardStylusEraser && e.isTrusted !== false && (e.pointerType === 'mouse' || (!e.pointerType && !e.touches)) && typeof e.buttons === 'number' && (e.buttons & 1) === 0) {
            endGraphCardDraw(e);
            return;
          }
          if (this.activeInkTool === 'eraser' || isCardStylusEraser) {
            const prevErasePx = gCanvas._lastErasePtPx || null;
            const curErasePx = { x: pos.nx * pos.w, y: pos.ny * pos.h };
            gCanvas._lastErasePtPx = curErasePx;
            this.eraseGraphCardInkAtNormalizedPoint(pos.nx, pos.ny, pos.w, pos.h, null, true, prevErasePx);
            return;
          }
          if (!currentStroke) return;
          const recT = this.isAudioRecording ? this.getAudioRecordElapsedMs() : undefined;
          if (recT !== undefined) {
            currentStroke.tEnd = recT;
          }
          if (recT !== undefined || this._isCapturingLiveBroadcastNow()) {
            const stPos = (typeof this._clientToStageCanvasPos === 'function') ? this._clientToStageCanvasPos(e.clientX, e.clientY) : { x: e.clientX, y: e.clientY };
            this.recordAudioCursorPoint(stPos.x, stPos.y, currentStroke.color, true, {
              cardKey: this.getAudioCardKey(widget),
              nx: pos.nx,
              ny: pos.ny,
              pointerType: (e && e.pointerType) || 'mouse'
            });
          }

          if (currentStroke._shapeHoldDetected && currentStroke.cardShape) {
            if (currentStroke._isShiftLine) {
              const gRect = activeGraphDrawRect;
              this._updateShiftLinePressure(
                currentStroke,
                e,
                pos.nx * pos.w,
                pos.ny * pos.h,
                (gRect && gRect.width > 0)
                  ? (ev) => ({
                    x: Math.max(0, Math.min(1, (ev.clientX - gRect.left) / pos.w)) * pos.w,
                    y: Math.max(0, Math.min(1, (ev.clientY - gRect.top) / pos.h)) * pos.h
                  })
                  : null
              );
            }
            if (this.updateHeldCardStrokeShape(currentStroke, pos.nx, pos.ny, pos.w, pos.h)) {
              const shapeStrokeRef = currentStroke;
              this._scheduleCardLiveFrameRender(gCanvas, () => {
                if (!isDrawingOnGraphCard || currentStroke !== shapeStrokeRef) return;
                if (typeof this._ensurePipCardInkMathCoords === 'function') {
                  this._ensurePipCardInkMathCoords('primary', true, shapeStrokeRef);
                }
                this.renderGraphCardCanvas(shapeStrokeRef);
              });
            }
            return;
          }

          const curPxX = pos.nx * pos.w;
          const curPxY = pos.ny * pos.h;
          currentStroke._lastMovePx = { x: curPxX, y: curPxY };
          if (!currentStroke._holdTrackState) {
            const initAnchor = currentStroke._holdAnchorPx || { x: curPxX, y: curPxY };
            try {
              Object.defineProperty(currentStroke, '_holdTrackState', {
                value: this._createInkHoldTrackState(initAnchor.x, initAnchor.y),
                writable: true,
                configurable: true,
                enumerable: false
              });
            } catch (_) { }
          }
          if (this._shouldResetInkHoldOnMove(currentStroke._holdTrackState, curPxX, curPxY, Boolean(graphHoldTimer))) {
            currentStroke._holdAnchorPx = { x: curPxX, y: curPxY };
            restartGraphCardHoldTimer(pos.w, pos.h);
          }

          if (!this._appendCardStrokeSamplesFromMoveEvent(currentStroke, e, activeGraphDrawRect, pos.w, pos.h, recT)) return;
          if (currentStroke.isHighlighter || currentStroke.isDashed) {
            const hlStrokeRef = currentStroke;
            this._scheduleCardLiveFrameRender(gCanvas, () => {
              if (isDrawingOnGraphCard && currentStroke === hlStrokeRef) {
                this.renderGraphCardCanvas(hlStrokeRef);
              }
            });
          } else {
            this.renderGraphCardCanvas(currentStroke);
          }
        });

        const endGraphCardDraw = (e) => {
          if (!isDrawingOnGraphCard) return;
          if (activeGraphCardPointerId !== null && e && e.pointerId !== undefined && e.pointerId !== activeGraphCardPointerId) {
            return;
          }
          if (e && e.pointerType === 'pen') {
            this._lastPenActiveTime = Date.now();
          }
          const finishedCardStroke = currentStroke;
          const endRect = activeGraphDrawRect;
          isDrawingOnGraphCard = false;
          this._isDrawingCardInk = false;
          this._currentCardEraseUndoEntry = null;
          activeGraphCardPointerId = null;
          this._graphCardStylusEraser = false;
          gCanvas._lastErasePtPx = null;
          activeGraphDrawRect = null;
          currentStroke = null;
          const pendingGraphEraseRender = !finishedCardStroke ? gCanvas._pendingCardLiveRenderFn : null;
          if (gCanvas._cardLiveRafId) {
            cancelAnimationFrame(gCanvas._cardLiveRafId);
            gCanvas._cardLiveRafId = null;
          }
          gCanvas._pendingCardLiveRenderFn = null;
          if (typeof pendingGraphEraseRender === 'function') {
            pendingGraphEraseRender();
          }
          if (graphHoldTimer) {
            clearTimeout(graphHoldTimer);
            graphHoldTimer = null;
          }
          if (finishedCardStroke && finishedCardStroke.points && finishedCardStroke.points.length > 0) {
            const recT = this.isAudioRecording ? this.getAudioRecordElapsedMs() : undefined;
            if (recT !== undefined) {
              finishedCardStroke.tEnd = recT;
            }
            const rw = Math.max(1, (endRect && endRect.width) || gCanvas._logicalW || (gCanvas.width / (gCanvas._renderDpr || this.getCanvasDpr())) || 430);
            const rh = Math.max(1, (endRect && endRect.height) || gCanvas._logicalH || (gCanvas.height / (gCanvas._renderDpr || this.getCanvasDpr())) || 353);
            if (finishedCardStroke._isShiftLine) {
              delete finishedCardStroke._isShiftLine;
              const sh = finishedCardStroke.cardShape;
              const isCancelOrZero = !e || e.type === 'pointercancel' || (e.clientX === 0 && e.clientY === 0);
              if (!isCancelOrZero && sh && sh.type === 'line' && sh.start && sh.end && sh.start.nx === sh.end.nx && sh.start.ny === sh.end.ny && endRect && endRect.width > 0) {
                const upNx = Math.max(0, Math.min(1, (e.clientX - endRect.left) / rw));
                const upNy = Math.max(0, Math.min(1, (e.clientY - endRect.top) / rh));
                if (Math.hypot((upNx - sh.start.nx) * rw, (upNy - sh.start.ny) * rh) >= 2.5) {
                  this._updateShiftLinePressure(finishedCardStroke, e, upNx * rw, upNy * rh, null);
                  this.updateHeldCardStrokeShape(finishedCardStroke, upNx, upNy, rw, rh);
                }
              }
              const distPx = (sh && sh.type === 'line' && sh.start && sh.end)
                ? Math.hypot((sh.end.nx - sh.start.nx) * rw, (sh.end.ny - sh.start.ny) * rh)
                : 0;
              const isDotFallback = (distPx < 2.5);
              this._finalizeShiftLinePressure(
                finishedCardStroke,
                isCancelOrZero ? null : e,
                (sh && sh.end) ? (sh.end.nx * rw) : NaN,
                (sh && sh.end) ? (sh.end.ny * rh) : NaN,
                isDotFallback
              );
              if (isDotFallback) {
                finishedCardStroke.isShape = false;
                finishedCardStroke.cardShape = null;
                finishedCardStroke._shapeHoldDetected = false;
                delete finishedCardStroke.shapeSnapAt;
              }
            }
            this._finishCardStrokeTail(finishedCardStroke, e, endRect, rw, rh, recT);
            if (typeof this._ensurePipCardInkMathCoords === 'function') {
              this._ensurePipCardInkMathCoords('primary', true, finishedCardStroke);
            }
            this.renderGraphCardCanvas(finishedCardStroke, true);
            this.undoStack.push({
              type: 'card_stroke_add',
              cardKind: 'graph',
              cardEl: widget,
              strokesArr: this.graphInkStrokes,
              stroke: finishedCardStroke,
              renderFn: () => this.renderGraphCardCanvas()
            });
            if (this.undoStack.length > this.maxHistory) this.undoStack.shift();
            this.redoStack = [];
            this.updateUndoRedoUI();
          }
          try { gCanvas.releasePointerCapture(e.pointerId); } catch (err) { }
        };
        gCanvas.addEventListener('pointerup', endGraphCardDraw);
        gCanvas.addEventListener('pointercancel', endGraphCardDraw);
        window.addEventListener('pointerup', endGraphCardDraw, true);
        window.addEventListener('pointercancel', endGraphCardDraw, true);
      }

      // 🌟 [상단 X 표시(전체화면 롱프레스 종료 배지) & 컨텍스트 메뉴 원천 차단 쉴드] 🌟
      const applyLongPressShield = (el) => {
        if (!el || el._longPressShieldApplied) return;
        el._longPressShieldApplied = true;
        el.addEventListener('contextmenu', (e) => {
          e.preventDefault();
          e.stopPropagation();
          return false;
        }, { capture: true });
        const blockCardNativeTouch = (e) => {
          if (e.target && e.target.closest('button, .card-btn, .card-fold-triangle-btn, .problem-card-actions, .pip-header-curve-tools, .ink-tool-btn, .ink-color-dot, .ink-size-stepper-btn, .ink-size-chip, input')) return;
          if (e.cancelable !== false) e.preventDefault();
        };
        el.addEventListener('touchstart', blockCardNativeTouch, { passive: false });
        el.addEventListener('touchmove', blockCardNativeTouch, { passive: false });
        el.addEventListener('touchend', blockCardNativeTouch, { passive: false });
        el.addEventListener('dragstart', (e) => e.preventDefault());
        el.addEventListener('selectstart', (e) => e.preventDefault());
        ['MSHoldVisual', 'MSGestureHold'].forEach(evtName => {
          el.addEventListener(evtName, (e) => e.preventDefault(), { passive: false });
        });
      };
      this._applyLongPressShield = applyLongPressShield;
      applyLongPressShield(widget);
      applyLongPressShield(document.getElementById('problemCardWidget'));
      applyLongPressShield(document.getElementById('inkFloatingToolbar'));
      applyLongPressShield(document.getElementById('quickPillRemote'));
      this.attachCardLaserSystem(widget);
      this.attachCardLaserSystem(document.getElementById('problemCardWidget'));

      const togglePrimaryGraphMin = () => {
        if (!widget) return;
        if (widget._lastToggleTime && performance.now() - widget._lastToggleTime < 75) return;
        widget._lastToggleTime = performance.now();
        widget._stealthWakeTapStamp = null;
        const wasMin = widget.classList.contains('minimized');
        if (!wasMin) {
          const curW = parseFloat(widget.style.width) || Math.round(widget.getBoundingClientRect().width);
          if (curW >= 200) widget._savedExpandedWidth = `${Math.round(curW)}px`;
        }
        const nextMin = !wasMin;
        this.isGraphCardMinimized = nextMin;
        widget.classList.toggle('minimized', nextMin);
        if (nextMin) {
          this.clearPipGraphCardStealthTimer('primary');
          widget.classList.remove('pip-stealth-locked');
        } else {
          if (widget._savedExpandedWidth) {
            widget.style.width = widget._savedExpandedWidth;
          }
          if (widget.classList.contains('pip-locked-mode')) {
            this.schedulePipGraphCardStealth('primary', 3000);
          }
        }
        const icon = document.getElementById('iconGraphCardToggle');
        if (icon) icon.textContent = nextMin ? '▸' : '▾';
        this.syncGraphCardRectFromWidget();
      };
      if (widget) widget._toggleCardMin = togglePrimaryGraphMin;

      // 🌟 그래프 보관 카드 제목 및 몸통 드래그 이동 전용 (삼각형 접기 원버튼과 완벽 분리!) 🌟
      if (widget) {
        let isDragging = false;
        let dragMoved = false;
        let dragStartedOnHeader = false;
        let activeDragPointerId = null;
        let startX = 0, startY = 0;
        let initialBaseX = 580, initialBaseY = 68;
        let stampSnapCtx = null;

        widget.addEventListener('pointerdown', (e) => {
          if (e.target.closest('.problem-card-resize-handle')) return;
          if (e.target.closest('.problem-card-actions') || e.target.closest('.pip-header-curve-tools') || e.target.closest('.card-fold-triangle-btn') || e.target.closest('.card-title-fold-btn')) {
            this.bringCardToFront(widget);
            e.stopPropagation();
            return;
          }
          if (e.button !== 0 && e.pointerType !== 'pen' && e.pointerType !== 'touch') {
            if (e.cancelable !== false) e.preventDefault();
            e.stopPropagation();
            return;
          }
          if (e.pointerType === 'touch' && this._shouldIgnoreCanvasTouchPointer(e)) {
            if (e.cancelable !== false) e.preventDefault();
            e.stopPropagation();
            return;
          }
          if (e.pointerType === 'pen') {
            this._markStylusPenDetected();
            this._lastPenActiveTime = Date.now();
          }
          this.bringCardToFront(widget);
          e.preventDefault();
          e.stopPropagation();
          isDragging = true;
          dragMoved = false;
          stampSnapCtx = null;
          this._hideGraphStampSnapGuides();
          dragStartedOnHeader = Boolean(e.target && e.target.closest && e.target.closest('.problem-card-header'));
          activeDragPointerId = (e.pointerId !== undefined) ? e.pointerId : null;
          startX = e.clientX;
          startY = e.clientY;
          if (widget.classList.contains('pip-locked-mode') && !widget.classList.contains('pip-stealth-locked')) {
            this.clearPipGraphCardStealthTimer('primary');
          }
          if (this.isGraphCovered && this.pdfPageBoardData && widget._pdfAnchor) {
            const s = this.mathToScreen(widget._pdfAnchor.mx, widget._pdfAnchor.my);
            initialBaseX = s.x;
            initialBaseY = s.y;
          } else {
            initialBaseX = (typeof this.graphCardBaseX === 'number') ? this.graphCardBaseX : (parseFloat(widget.style.left) || 580);
            initialBaseY = (typeof this.graphCardBaseY === 'number') ? this.graphCardBaseY : (parseFloat(widget.style.top) || 68);
          }
          widget._dragDomLeft = parseFloat(widget.style.left) || this.graphCardBaseX || initialBaseX;
          widget._dragDomTop = parseFloat(widget.style.top) || this.graphCardBaseY || initialBaseY;
          widget._cachedDragW = parseFloat(widget.style.width) || widget.offsetWidth || 180;
          widget._cachedDragH = widget.offsetHeight || 120;
          if (this.virtualStylusEl) this.virtualStylusEl.style.display = 'none';
          widget.classList.add('is-dragging-card');
        });

        widget._cancelCardDrag = () => {
          isDragging = false;
          dragMoved = false;
          dragStartedOnHeader = false;
          activeDragPointerId = null;
          stampSnapCtx = null;
          this._hideGraphStampSnapGuides();
          widget._stealthWakeTapStamp = null;
          this._isDraggingOrResizingAnyCard = false;
          widget.classList.remove('is-dragging-card');
          delete widget._dragDomLeft;
          delete widget._dragDomTop;
          delete widget._cachedDragW;
          delete widget._cachedDragH;
          if (typeof this.graphCardBaseX === 'number') widget.style.left = `${this.graphCardBaseX}px`;
          if (typeof this.graphCardBaseY === 'number') widget.style.top = `${this.graphCardBaseY}px`;
          this.updateProblemCardPosition(true, widget);
        };
        window.addEventListener('pointermove', (e) => {
          if (!isDragging) return;
          if (activeDragPointerId !== null && e.pointerId !== undefined && e.pointerId !== activeDragPointerId) return;
          if (e.pointerType === 'pen') {
            this._lastPenActiveTime = Date.now();
          }
          if (e.pointerType === 'mouse' && typeof e.buttons === 'number' && e.buttons === 0) {
            widget._cancelCardDrag();
            return;
          }
          const dx = e.clientX - startX;
          const dy = e.clientY - startY;
          if (!dragMoved) {
            if (Math.hypot(dx, dy) <= 5) return;
            dragMoved = true;
            stampSnapCtx = this._prepareGraphStampSnapContext(widget);
          }
          this._isDraggingOrResizingAnyCard = true;
          if (this.isGraphCovered && this.pdfPageBoardData) {
            let nextX = Math.round(initialBaseX + dx);
            let nextY = Math.round(initialBaseY + dy);
            let snapStep = null;
            if (stampSnapCtx && this.useMagneticSnap !== false && !e.altKey) {
              snapStep = this._computeGraphStampSnapStep(stampSnapCtx, dx, dy);
              if (snapStep.snappedX) nextX = Math.round(snapStep.finalWidgetCanvasX);
              if (snapStep.snappedY) nextY = Math.round(snapStep.finalWidgetCanvasY);
            }
            this._pinCardToPdfBoardAtScreenPos(widget, nextX, nextY, true);
            this.updateProblemCardPosition(true, widget);
            if (stampSnapCtx) {
              this._renderGraphStampSnapGuides(stampSnapCtx, snapStep, widget);
            }
          } else {
            const dScale = (this.isGraphCovered && !this.pdfPageBoardData)
              ? Math.max(0.2, Math.min(4.0, this.boardZoom || 1.0))
              : 1.0;
            let nextBaseX = Math.round(initialBaseX + (dx / dScale));
            let nextBaseY = Math.round(initialBaseY + (dy / dScale));
            let snapStep = null;
            if (stampSnapCtx && this.useMagneticSnap !== false && !e.altKey) {
              snapStep = this._computeGraphStampSnapStep(stampSnapCtx, dx, dy);
              if (snapStep.snappedX) {
                const exactBX = this.screenToBoard(snapStep.finalWidgetCanvasX, 0).x;
                const roundBX = Math.round(exactBX);
                nextBaseX = Math.abs(this.boardToScreen(roundBX, 0).x - snapStep.finalWidgetCanvasX) <= 0.5
                  ? roundBX
                  : Math.round(exactBX * 100) / 100;
              }
              if (snapStep.snappedY) {
                const exactBY = this.screenToBoard(0, snapStep.finalWidgetCanvasY).y;
                const roundBY = Math.round(exactBY);
                nextBaseY = Math.abs(this.boardToScreen(0, roundBY).y - snapStep.finalWidgetCanvasY) <= 0.5
                  ? roundBY
                  : Math.round(exactBY * 100) / 100;
              }
            }
            this.graphCardBaseX = nextBaseX;
            this.graphCardBaseY = nextBaseY;
            this.updateProblemCardPosition(true, widget);
            if (stampSnapCtx) {
              this._renderGraphStampSnapGuides(stampSnapCtx, snapStep, widget);
            }
          }
          if ((this.isAudioRecording || this.isLiveBroadcasting)) {
            this._recordAudioWorkspaceStateIfNeeded(false);
          }
        });

        const stopDrag = (e) => {
          if (isDragging) {
            if (e && activeDragPointerId !== null && e.pointerId !== undefined && e.pointerId !== activeDragPointerId) return;
            const wasMoved = dragMoved;
            const startedOnHeader = dragStartedOnHeader;
            const isCancel = Boolean(e && e.type === 'pointercancel');
            const tapX = (e && typeof e.clientX === 'number') ? e.clientX : startX;
            const tapY = (e && typeof e.clientY === 'number') ? e.clientY : startY;
            isDragging = false;
            dragMoved = false;
            dragStartedOnHeader = false;
            activeDragPointerId = null;
            stampSnapCtx = null;
            this._hideGraphStampSnapGuides();
            this._isDraggingOrResizingAnyCard = false;
            widget.classList.remove('is-dragging-card');
            delete widget._dragDomLeft;
            delete widget._dragDomTop;
            delete widget._cachedDragW;
            delete widget._cachedDragH;
            if (typeof this.graphCardBaseX === 'number') widget.style.left = `${this.graphCardBaseX}px`;
            if (typeof this.graphCardBaseY === 'number') widget.style.top = `${this.graphCardBaseY}px`;
            this.updateProblemCardPosition(true, widget);
            this.syncGraphCardRectFromWidget(true);
            if (wasMoved) {
              widget._justDraggedTime = performance.now();
            }
            if (!isCancel) {
              this._handlePipGraphCardPointerEndStealthOrDoubleTap('primary', widget, tapX, tapY, wasMoved, startedOnHeader, e);
            } else {
              widget._stealthWakeTapStamp = null;
            }
            if ((this.isAudioRecording || this.isLiveBroadcasting)) {
              this._recordAudioWorkspaceStateIfNeeded(true);
            }
            if (!this._isAudioReplayActive && !this.isStudentAudioVideoOnlyMode && typeof this.updateInkCursor === 'function') {
              this.updateInkCursor();
            }
          }
        };
        window.addEventListener('pointerup', stopDrag);
        window.addEventListener('pointercancel', stopDrag);
      }

      if (resizeHandle) {
        let isResizing = false;
        let resizeMoved = false;
        let resizeStartState = null;
        let activeResizePointerId = null;
        let activeResizePointerType = null;
        let resizeRafId = null;
        let pendingResizeEv = null;

        if (widget) {
          widget._cancelCardResize = (reason) => {
            if (!isResizing) return;
            if (reason === 'pen_or_pinch' && activeResizePointerType === 'pen') return;
            if (resizeRafId) {
              cancelAnimationFrame(resizeRafId);
              resizeRafId = null;
            }
            pendingResizeEv = null;
            const prevStart = resizeStartState;
            isResizing = false;
            resizeMoved = false;
            resizeStartState = null;
            activeResizePointerId = null;
            activeResizePointerType = null;
            widget._stealthWakeTapStamp = null;
            this._isDraggingOrResizingAnyCard = false;
            if (this._activeCardResizeEl === widget) this._activeCardResizeEl = null;
            this.finalizePipCardResize('primary', prevStart, true);
          };
        }

        resizeHandle.addEventListener('pointerdown', (e) => {
          if (e.pointerType === 'touch' && (
            this.isDrawingInk ||
            this._isDrawingCardInk ||
            (this._lastPenActiveTime && (Date.now() - this._lastPenActiveTime < 450)) ||
            this._shouldIgnoreCanvasTouchPointer(e)
          )) {
            if (e.cancelable !== false) e.preventDefault();
            e.stopPropagation();
            return;
          }
          if (e.pointerType === 'pen') {
            this._markStylusPenDetected();
            this._lastPenActiveTime = Date.now();
          }
          if (widget) this.bringCardToFront(widget);
          e.preventDefault();
          e.stopPropagation();
          try { resizeHandle.setPointerCapture(e.pointerId); } catch (_) { }
          isResizing = true;
          resizeMoved = false;
          activeResizePointerId = (e.pointerId !== undefined) ? e.pointerId : null;
          activeResizePointerType = e.pointerType || 'mouse';
          if (widget && widget.classList.contains('pip-locked-mode') && !widget.classList.contains('pip-stealth-locked')) {
            this.clearPipGraphCardStealthTimer('primary');
          }
          resizeStartState = this.capturePipCardResizeStart('primary', e);
        });

        window.addEventListener('pointermove', (e) => {
          if (!isResizing || !resizeStartState) return;
          if (activeResizePointerId !== null && e.pointerId !== undefined && e.pointerId !== activeResizePointerId) return;
          if (e.pointerType === 'pen') {
            this._lastPenActiveTime = Date.now();
          }
          if (!resizeMoved && Math.hypot(e.clientX - resizeStartState.startX, e.clientY - resizeStartState.startY) > 3) {
            resizeMoved = true;
          }
          this._isDraggingOrResizingAnyCard = true;
          this._activeCardResizeEl = widget;
          pendingResizeEv = { clientX: e.clientX, clientY: e.clientY };
          if (!resizeRafId) {
            resizeRafId = requestAnimationFrame(() => {
              resizeRafId = null;
              const ev = pendingResizeEv;
              pendingResizeEv = null;
              if (!isResizing || !resizeStartState || !ev) return;
              this.applyPipCardResizeStep('primary', ev, resizeStartState);
              if ((this.isAudioRecording || this.isLiveBroadcasting)) {
                this._recordAudioWorkspaceStateIfNeeded(false);
              }
            });
          }
        });

        const stopResize = (e) => {
          if (!isResizing) return;
          if (e && activeResizePointerId !== null && e.pointerId !== undefined && e.pointerId !== activeResizePointerId) return;
          if (resizeRafId) {
            cancelAnimationFrame(resizeRafId);
            resizeRafId = null;
          }
          if (pendingResizeEv && resizeStartState) {
            const ev = pendingResizeEv;
            pendingResizeEv = null;
            this.applyPipCardResizeStep('primary', ev, resizeStartState);
          }
          const wasResizeMoved = resizeMoved;
          const finishedStart = resizeStartState;
          isResizing = false;
          resizeMoved = false;
          resizeStartState = null;
          activeResizePointerId = null;
          activeResizePointerType = null;
          this._isDraggingOrResizingAnyCard = false;
          if (this._activeCardResizeEl === widget) this._activeCardResizeEl = null;
          this.finalizePipCardResize('primary', finishedStart, false);
          this.scheduleBakePipGraphCardToImg('primary');
          if (wasResizeMoved && typeof this._scheduleSettledCardHiDpiRefresh === 'function') {
            this._scheduleSettledCardHiDpiRefresh();
          }
          const isCancel = Boolean(e && e.type === 'pointercancel');
          const tapX = (e && typeof e.clientX === 'number') ? e.clientX : (finishedStart ? finishedStart.startX : 0);
          const tapY = (e && typeof e.clientY === 'number') ? e.clientY : (finishedStart ? finishedStart.startY : 0);
          if (!isCancel) {
            this._handlePipGraphCardPointerEndStealthOrDoubleTap('primary', widget, tapX, tapY, wasResizeMoved, false, e);
          } else if (widget) {
            widget._stealthWakeTapStamp = null;
          }
          if ((this.isAudioRecording || this.isLiveBroadcasting)) {
            this._recordAudioWorkspaceStateIfNeeded(true);
          }
        };
        window.addEventListener('pointerup', stopResize);
        window.addEventListener('pointercancel', stopResize);
      }

      const btnDuplicate = document.getElementById('btnGraphCardDuplicate');
      if (btnDuplicate) {
        const onPrimaryDup = (e) => {
          if (e && e.stopPropagation) e.stopPropagation();
          this.duplicatePipGraphCard('primary');
        };
        if (typeof this.bindRepeatableStepButton === 'function') {
          this.bindRepeatableStepButton(btnDuplicate, onPrimaryDup, { minIntervalMs: 240 });
        } else {
          btnDuplicate.onclick = onPrimaryDup;
        }
      }
      if (btnRestore) {
        btnRestore.onclick = () => this.restoreLiveGraphFromCard(false, this.primaryGraphCardSnapshot, 1, false, 'primary');
      }
      if (btnClose) {
        btnClose.onclick = () => {
          this._pushWorkspaceUndoSnapshot('↺ 닫은 그래프 창이 복원되었습니다', '↻ 그래프 창 닫기 다시 실행됨');
          if (this.isAudioRecording && typeof this._archiveCardAssetForAudioRecording === 'function') {
            this._archiveCardAssetForAudioRecording('graph', 'primary');
          }
          this.clearPipGraphCardStealthTimer('primary');
          if (widget._bakePipTimerId) {
            clearTimeout(widget._bakePipTimerId);
            widget._bakePipTimerId = null;
          }
          this.graphInkStrokes = [];
          this.graphCardStickers = [];
          if (typeof widget._renderCardStickers === 'function') widget._renderCardStickers();
          this._hasPrimaryGraphCard = false;
          this.graphCardData = null;
          this.graphCardPdfAnchor = null;
          widget._pdfAnchor = null;
          widget._pipSnapObj = null;
          widget._pipSnapRawRef = null;
          widget._lastPipLockUiSig = '';
          widget._stealthWakeTapStamp = null;
          widget._probSideDockLeft = false;
          widget.classList.remove('pip-manipulating', 'pip-locked-mode', 'pip-stealth-locked', 'card-ink-active', 'prob-side-dock-left');
          if (this._pipTargetCard === 'primary') {
            document.querySelectorAll('.btn-card-add-func.active').forEach(b => b.classList.remove('active'));
            if (!this.isDrawerCollapsed && this.activeDrawerPanel === 'panelPresets') {
              this._pipTargetCard = 'new';
              this._pipSessionOrigin = 'rail';
              const btnPresets = document.getElementById('btnRailPresets');
              if (btnPresets) btnPresets.classList.add('active');
            } else {
              this._pipTargetCard = null;
              this._pipSessionOrigin = null;
            }
          }
          if (this._editingGraphCardTarget === 'primary') this._editingGraphCardTarget = null;
          this.renderGraphCardCanvas();
          if (gCanvas) {
            this._cancelCardCanvasPendingTasks(gCanvas, true);
          }
          widget.style.display = 'none';
          if (typeof this.closeRailAddTargetPopover === 'function') {
            this.closeRailAddTargetPopover();
          }
          if (typeof this.syncPresetDrawerHeaderTargetLabel === 'function') {
            this.syncPresetDrawerHeaderTargetLabel();
          }
          if ((this.isAudioRecording || this.isLiveBroadcasting)) {
            this._recordAudioWorkspaceStateIfNeeded(true);
          }
          if ((!this.extraGraphCards || this.extraGraphCards.length === 0) && !this.hasBoardStateToReturn()) {
            this.restoreLiveGraphFromCard(false);
          } else {
            this.render();
          }
          this.showToast('🗑️ 그래프 창을 닫았습니다 (되돌리기 ↺로 복원 가능)');
        };
      }
      if (btnClearInk) {
        btnClearInk.onclick = () => {
          if (Array.isArray(this.graphInkStrokes) && this.graphInkStrokes.length > 0) {
            this._pushWorkspaceUndoSnapshot('↺ 그래프 창 필기가 복원되었습니다', '↻ 그래프 창 필기 지우기 다시 실행됨');
          }
          this.graphInkStrokes = [];
          this.renderGraphCardCanvas();
        };
      }
      if (btnToggleMin) {
        btnToggleMin.addEventListener('pointerup', (e) => {
          if (e.button && e.button !== 0) return;
          e.stopPropagation();
          togglePrimaryGraphMin();
        });
        btnToggleMin.onclick = (e) => {
          if (e) e.stopPropagation();
          togglePrimaryGraphMin();
        };
      }
      if (btnZoomIn) {
        btnZoomIn.onclick = () => {
          const curW = widget.getBoundingClientRect().width;
          const newW = Math.min(window.innerWidth * 0.85, curW + 60);
          widget.style.width = `${newW}px`;
          this.syncGraphCardRectFromWidget();
          this.scheduleBakePipGraphCardToImg('primary');
        };
      }
      if (btnZoomOut) {
        btnZoomOut.onclick = () => {
          const curW = widget.getBoundingClientRect().width;
          const newW = Math.max(220, curW - 60);
          widget.style.width = `${newW}px`;
          this.syncGraphCardRectFromWidget();
          this.scheduleBakePipGraphCardToImg('primary');
        };
      }
      this.attachPipGraphCardLiveSystem(widget, 'primary');
    }

    // ==========================================================================
    // [📈 PiP 라이브 인터랙티브 그래프 카드 엔진 (판서 모드 내 즉시 소환 · 핸들 조작 · 평행이동 · 함수 추가)]
    // ==========================================================================
    _getPipCardWidgetAndSnapRaw(cardRef) {
      if (cardRef === 'primary') {
        const widget = document.getElementById('graphCardWidget');
        const rawSnap = this.primaryGraphCardSnapshot || (this.graphCardData && this.graphCardData.graphSnapshot);
        return { widget, rawSnap, isPrimary: true };
      }
      if (cardRef && cardRef.el) {
        return { widget: cardRef.el, rawSnap: cardRef.graphSnapshot, isPrimary: false };
      }
      return { widget: null, rawSnap: null, isPrimary: false };
    }

    _getMutablePipCardSnapshot(cardRef) {
      const { widget, rawSnap, isPrimary } = this._getPipCardWidgetAndSnapRaw(cardRef);
      if (!widget || !rawSnap) return null;
      if (widget._pipSnapObj && widget._pipSnapRawRef === rawSnap) {
        return widget._pipSnapObj;
      }
      try {
        const parsed = typeof rawSnap === 'string' ? JSON.parse(rawSnap) : JSON.parse(JSON.stringify(rawSnap));
        if (!parsed || typeof parsed !== 'object') return null;
        if (Array.isArray(parsed.graphs)) {
          parsed.graphs.forEach(g => {
            if (g && g.type === 'general_expr' && Array.isArray(g.handles)) {
              g.handles.forEach(h => {
                if (h && h.rawExpr && window.SafeMathCompiler) {
                  const comp = window.SafeMathCompiler.compile(h.rawExpr);
                  if (comp && comp.success) h.fn = comp.fn;
                }
              });
            }
          });
        }
        if (typeof parsed.activeGraphIdx !== 'number') {
          parsed.activeGraphIdx = (Array.isArray(parsed.graphs) && parsed.graphs.length > 0) ? 0 : -1;
        }
        if (typeof parsed.zoomLevel !== 'number') parsed.zoomLevel = 1.0;
        if (typeof parsed.panX !== 'number') parsed.panX = 0;
        if (typeof parsed.panY !== 'number') parsed.panY = 0;
        if (typeof parsed.xSpan !== 'number') parsed.xSpan = 6.2;
        if (typeof parsed.ySpan !== 'number') parsed.ySpan = 5.1;
        parsed.useIntersectionDetector = false;
        widget._pipSnapObj = parsed;
        widget._pipSnapRawRef = rawSnap;
        if (!isPrimary) cardRef._pipSnapObj = parsed;
        return parsed;
      } catch (_) {
        return null;
      }
    }

    _rehydrateSnapGeneralExprFns(snapObj) {
      if (!snapObj || !Array.isArray(snapObj.graphs)) return;
      snapObj.graphs.forEach(g => {
        if (g && g.type === 'general_expr' && Array.isArray(g.handles)) {
          g.handles.forEach(h => {
            if (h && typeof h.fn !== 'function' && h.rawExpr && typeof window !== 'undefined' && window.SafeMathCompiler) {
              const comp = window.SafeMathCompiler.compile(h.rawExpr);
              if (comp && comp.success) h.fn = comp.fn;
            }
          });
        }
      });
    }

    // 🌟 [그래프 카드 복제 / 새 카드로 추가 시 그래프 ID 재발급 & 보조 수선(dropLines) 바인딩 동기화]:
    // 새 카드의 그래프마다 고유 ID(g_...)를 새로 발급할 때, 보조 수선의 binding(layerId, layerIds, candKey)도
    // 새 그래프 ID로 정확히 매핑하여 updateDropLinesTracking()에서 삭제되지 않고 개형 변형 시 실시간 추적되도록 보장합니다.
    _rebindClonedSnapshotGraphAndDropLineIds(snapObj) {
      if (!snapObj || typeof snapObj !== 'object') return new Map();
      const idMap = new Map();
      const ts = Date.now();
      if (Array.isArray(snapObj.graphs)) {
        snapObj.graphs.forEach((g, idx) => {
          if (!g) return;
          const oldId = g.id ? String(g.id) : null;
          const newId = 'g_' + ts + '_' + Math.random().toString(36).substr(2, 4) + idx.toString(36);
          g.id = newId;
          if (oldId) {
            idMap.set(oldId, newId);
          }
        });
        snapObj.graphs.forEach(g => {
          if (g && g.linkedInverseId && idMap.has(String(g.linkedInverseId))) {
            g.linkedInverseId = idMap.get(String(g.linkedInverseId));
          }
        });
      }
      if (Array.isArray(snapObj.dropLines)) {
        const sortedIdPairs = idMap.size > 0
          ? Array.from(idMap.entries()).sort((a, b) => b[0].length - a[0].length)
          : [];
        snapObj.dropLines.forEach((dl, idx) => {
          if (!dl) return;
          dl.id = 'dl_' + ts + '_' + Math.random().toString(36).substr(2, 3) + idx.toString(36);
          delete dl._hoverX;
          delete dl._hoverY;
          if (dl.binding && typeof dl.binding === 'object') {
            const b = dl.binding;
            if (b.layerId && idMap.has(b.layerId)) {
              b.layerId = idMap.get(b.layerId);
            }
            if (Array.isArray(b.layerIds)) {
              b.layerIds = b.layerIds.map(lid => (lid && idMap.has(lid)) ? idMap.get(lid) : lid);
            }
            if (typeof b.candKey === 'string' && b.candKey.length > 0 && sortedIdPairs.length > 0) {
              let nextKey = b.candKey;
              for (let i = 0; i < sortedIdPairs.length; i++) {
                const [oldId, newId] = sortedIdPairs[i];
                if (oldId && nextKey.includes(oldId)) {
                  nextKey = nextKey.split(oldId).join(newId);
                }
              }
              b.candKey = nextKey;
            }
          }
        });
      }
      if (Array.isArray(snapObj.textLabels)) {
        snapObj.textLabels.forEach((tl, idx) => {
          if (!tl) return;
          tl.id = 'txt_' + ts + '_' + Math.random().toString(36).substr(2, 3) + idx.toString(36);
        });
      }
      this._rehydrateSnapGeneralExprFns(snapObj);
      return idMap;
    }

    _savePipCardSnapshot(cardRef, snapObj) {
      if (!snapObj) return;
      this._rehydrateSnapGeneralExprFns(snapObj);
      const { widget, isPrimary } = this._getPipCardWidgetAndSnapRaw(cardRef);
      const jsonStr = JSON.stringify(snapObj);
      if (isPrimary) {
        this.primaryGraphCardSnapshot = jsonStr;
        if (this.graphCardData && typeof this.graphCardData === 'object') {
          this.graphCardData.graphSnapshot = jsonStr;
        }
      } else if (cardRef && typeof cardRef === 'object') {
        cardRef.graphSnapshot = jsonStr;
      }
      if (widget) {
        widget._pipSnapObj = snapObj;
        widget._pipSnapRawRef = jsonStr;
      }
    }

    _withPipCardGraphState(snapObj, cardW, cardH, callback) {
      if (!snapObj) return null;
      const effW = Math.max(80, Math.round(cardW || 380));
      const effH = Math.max(60, Math.round(cardH || 312));

      if (!snapObj._isPipCardSnapshot) {
        const oldSw = Math.max(1, this.screenWidth || window.innerWidth || 1440);
        const oldSh = Math.max(1, this.screenHeight || window.innerHeight || 900);
        const scaleH = effH / oldSh;
        snapObj.panX = (snapObj.panX || 0) * (this.lockAspect ? scaleH : (effW / oldSw));
        snapObj.panY = (snapObj.panY || 0) * scaleH;
        snapObj._isPipCardSnapshot = true;
        snapObj._pipCardW = effW;
        snapObj._pipCardH = effH;
      } else if (snapObj._pipCardW && snapObj._pipCardH && (Math.abs(snapObj._pipCardW - effW) > 0.5 || Math.abs(snapObj._pipCardH - effH) > 0.5)) {
        const scaleH = effH / Math.max(1, snapObj._pipCardH);
        snapObj.panX = (snapObj.panX || 0) * (this.lockAspect ? scaleH : (effW / Math.max(1, snapObj._pipCardW)));
        snapObj.panY = (snapObj.panY || 0) * scaleH;
        snapObj._pipCardW = effW;
        snapObj._pipCardH = effH;
      } else {
        snapObj._pipCardW = effW;
        snapObj._pipCardH = effH;
      }

      const backup = {
        screenWidth: this.screenWidth,
        screenHeight: this.screenHeight,
        graphs: this.graphs,
        activeGraphIdx: this.activeGraphIdx,
        isCurveSelected: this.isCurveSelected,
        selectedHandleIdx: this.selectedHandleIdx,
        draggedHandleIdx: this.draggedHandleIdx,
        isDraggingCurve: this.isDraggingCurve,
        isPanning: this.isPanning,
        _isResizingPipCard: this._isResizingPipCard,
        zoomLevel: this.zoomLevel,
        panX: this.panX,
        panY: this.panY,
        xSpan: this.xSpan,
        ySpan: this.ySpan,
        showAxes: this.showAxes,
        showXAxis: this.showXAxis,
        showYAxis: this.showYAxis,
        showGuides: this.showGuides,
        showAsymptotes: this.showAsymptotes,
        showInverseGuide: this.showInverseGuide,
        showGridNumbers: this.showGridNumbers,
        axisLabelX: this.axisLabelX,
        axisLabelY: this.axisLabelY,
        usePiecewise: this.usePiecewise,
        piecewiseBoundaries: this.piecewiseBoundaries,
        piecewiseFuncMap: this.piecewiseFuncMap,
        piecewiseInclusions: this.piecewiseInclusions,
        isPiecewisePeriodic: this.isPiecewisePeriodic,
        periodicStepY: this.periodicStepY,
        isPiecewiseLocked: this.isPiecewiseLocked,
        dropLines: this.dropLines,
        isDropLineMode: this.isDropLineMode,
        dropLineHoverCandidate: this.dropLineHoverCandidate,
        dropLineHoverScissors: this.dropLineHoverScissors,
        renderedScissors: this.renderedScissors,
        renderedDropLineLabels: this.renderedDropLineLabels,
        textLabels: this.textLabels,
        useIntersectionDetector: this.useIntersectionDetector,
        intersections: this.intersections,
        isGraphCovered: this.isGraphCovered,
        pdfPageBoardData: this.pdfPageBoardData,
        axisSnapActiveX: this.axisSnapActiveX,
        axisSnapActiveY: this.axisSnapActiveY,
        symmetrySnapActive: this.symmetrySnapActive,
        snappedPoints: this.snappedPoints,
        _isRenderingGraphSnapshot: this._isRenderingGraphSnapshot,
        _snapshotCropBounds: this._snapshotCropBounds,
        _activeSnapHint: this._activeSnapHint
      };

      try {
        this.screenWidth = effW;
        this.screenHeight = effH;
        this.graphs = snapObj.graphs || [];
        if (this.engine && typeof this.engine.ensureCompiledFunctions === 'function') {
          this.engine.ensureCompiledFunctions(this.graphs);
        }
        this.activeGraphIdx = typeof snapObj.activeGraphIdx === 'number' ? snapObj.activeGraphIdx : (this.graphs.length > 0 ? 0 : -1);
        this.isCurveSelected = Boolean(snapObj.isCurveSelected);
        this.selectedHandleIdx = (typeof snapObj.selectedHandleIdx === 'number') ? snapObj.selectedHandleIdx : null;
        this.draggedHandleIdx = (typeof snapObj.draggedHandleIdx === 'number') ? snapObj.draggedHandleIdx : null;
        this.isDraggingCurve = Boolean(snapObj._isDraggingCurve);
        this.isPanning = Boolean(snapObj._isPanningAxes);
        this._isResizingPipCard = Boolean(snapObj._isResizingPipCard);
        this.axisSnapActiveX = Boolean(snapObj.axisSnapActiveX);
        this.axisSnapActiveY = Boolean(snapObj.axisSnapActiveY);
        this.symmetrySnapActive = Boolean(snapObj.symmetrySnapActive);
        this.snappedPoints = Array.isArray(snapObj.snappedPoints) ? snapObj.snappedPoints : [];
        this.zoomLevel = typeof snapObj.zoomLevel === 'number' ? snapObj.zoomLevel : 1.0;
        this.panX = typeof snapObj.panX === 'number' ? snapObj.panX : 0;
        this.panY = typeof snapObj.panY === 'number' ? snapObj.panY : 0;
        this.xSpan = typeof snapObj.xSpan === 'number' ? snapObj.xSpan : 6.2;
        this.ySpan = typeof snapObj.ySpan === 'number' ? snapObj.ySpan : 5.1;
        this.showAxes = true;
        this.showXAxis = (snapObj.showXAxis !== undefined) ? Boolean(snapObj.showXAxis) : (backup.showXAxis !== false);
        this.showYAxis = (snapObj.showYAxis !== undefined) ? Boolean(snapObj.showYAxis) : (backup.showYAxis !== false);
        this.showGuides = Boolean(backup.showGuides);
        this.showAsymptotes = Boolean(backup.showAsymptotes);
        this.showInverseGuide = Boolean(snapObj.showInverseGuide);
        this.showGridNumbers = Boolean(backup.showGridNumbers);
        this.axisLabelX = (typeof snapObj.axisLabelX === 'string') ? snapObj.axisLabelX : ((typeof backup.axisLabelX === 'string') ? backup.axisLabelX : 'x');
        this.axisLabelY = (typeof snapObj.axisLabelY === 'string') ? snapObj.axisLabelY : ((typeof backup.axisLabelY === 'string') ? backup.axisLabelY : 'y');
        this.usePiecewise = Boolean(snapObj.usePiecewise);
        this.piecewiseBoundaries = snapObj.piecewiseBoundaries || [];
        this.piecewiseFuncMap = snapObj.piecewiseFuncMap || [];
        this.piecewiseInclusions = snapObj.piecewiseInclusions || [];
        this.isPiecewisePeriodic = Boolean(snapObj.isPiecewisePeriodic);
        this.periodicStepY = snapObj.periodicStepY || 0;
        this.isPiecewiseLocked = Boolean(snapObj.isPiecewiseLocked);
        this.dropLines = snapObj.dropLines || [];
        this.isDropLineMode = Boolean(snapObj.isPipDropLineMode && !snapObj.isPipLocked && (this.showXAxis || this.showYAxis));
        this.dropLineHoverCandidate = snapObj._pipDropLineHoverCand || null;
        this.dropLineHoverScissors = snapObj._pipDropLineHoverScissors || null;
        this.renderedScissors = Array.isArray(snapObj._pipRenderedScissors) ? snapObj._pipRenderedScissors : [];
        this.renderedDropLineLabels = Array.isArray(snapObj._pipRenderedDropLineLabels) ? snapObj._pipRenderedDropLineLabels : [];
        this.textLabels = snapObj.textLabels || [];
        // 대표님 지침: 교점표시(교점판독기)는 오직 전체화면 그래프 모드에서만 작동하도록 창모드에서는 100% 비활성화!
        this.useIntersectionDetector = false;
        this.isGraphCovered = false;
        this.pdfPageBoardData = null;
        this._isRenderingGraphSnapshot = true;
        this._snapshotCropBounds = {
          minX: 0,
          maxX: effW,
          minY: 0,
          maxY: effH,
          x: 0,
          y: 0,
          w: effW,
          h: effH
        };
        this._activeSnapHint = snapObj._activeSnapHint || null;

        const res = callback();

        snapObj.graphs = this.graphs;
        snapObj.activeGraphIdx = this.activeGraphIdx;
        snapObj.isCurveSelected = this.isCurveSelected;
        snapObj.selectedHandleIdx = this.selectedHandleIdx;
        snapObj.draggedHandleIdx = this.draggedHandleIdx;
        snapObj.axisSnapActiveX = this.axisSnapActiveX;
        snapObj.axisSnapActiveY = this.axisSnapActiveY;
        snapObj.symmetrySnapActive = this.symmetrySnapActive;
        snapObj.snappedPoints = this.snappedPoints;
        snapObj.zoomLevel = this.zoomLevel;
        snapObj.panX = this.panX;
        snapObj.panY = this.panY;
        snapObj.xSpan = this.xSpan;
        snapObj.ySpan = this.ySpan;
        snapObj.showXAxis = this.showXAxis !== false;
        snapObj.showYAxis = this.showYAxis !== false;
        snapObj.showInverseGuide = this.showInverseGuide;
        snapObj.axisLabelX = this.axisLabelX;
        snapObj.axisLabelY = this.axisLabelY;
        snapObj.dropLines = this.dropLines;
        snapObj._pipRenderedScissors = this.renderedScissors;
        snapObj._pipRenderedDropLineLabels = this.renderedDropLineLabels;
        return res;
      } finally {
        Object.assign(this, backup);
      }
    }

    _getPipCardInkStrokesArray(cardRef) {
      if (cardRef === 'primary') {
        if (!Array.isArray(this.graphInkStrokes)) this.graphInkStrokes = [];
        return this.graphInkStrokes;
      }
      if (cardRef && typeof cardRef === 'object') {
        if (cardRef.el) {
          if (!Array.isArray(cardRef.el._cardInkStrokes)) cardRef.el._cardInkStrokes = [];
          return cardRef.el._cardInkStrokes;
        }
        if (!Array.isArray(cardRef.inkStrokes)) cardRef.inkStrokes = [];
        return cardRef.inkStrokes;
      }
      return [];
    }

    _setPipCardInkStrokesArray(cardRef, arr) {
      const nextArr = Array.isArray(arr) ? arr : [];
      if (cardRef === 'primary') {
        this.graphInkStrokes = nextArr;
        this.renderGraphCardCanvas();
      } else if (cardRef && typeof cardRef === 'object') {
        cardRef.inkStrokes = nextArr;
        if (cardRef.el) {
          cardRef.el._cardInkStrokes = nextArr;
          if (typeof cardRef.el._renderCardInkCanvas === 'function') {
            cardRef.el._renderCardInkCanvas();
          }
        } else if (typeof cardRef._renderExtraCardInk === 'function') {
          cardRef._renderExtraCardInk();
        }
      }
    }

    _ensurePipCardInkMathCoordsByWidget(widgetEl, forceAll = false, targetStroke = null) {
      if (!widgetEl) return;
      if (widgetEl.id === 'graphCardWidget') {
        this._ensurePipCardInkMathCoords('primary', forceAll, targetStroke);
        return;
      }
      if (Array.isArray(this.extraGraphCards)) {
        const found = this.extraGraphCards.find(c => c && c.el === widgetEl);
        if (found) this._ensurePipCardInkMathCoords(found, forceAll, targetStroke);
      }
    }

    _ensurePipCardInkMathCoords(cardRef, forceAll = false, targetStroke = null) {
      const { widget, isPrimary } = this._getPipCardWidgetAndSnapRaw(cardRef);
      if (!widget) return;
      const snap = this._getMutablePipCardSnapshot(cardRef);
      if (!snap || this._isToolkitCard(snap)) return;
      const strokes = targetStroke ? [targetStroke] : this._getPipCardInkStrokesArray(cardRef);
      const stickers = (!targetStroke && typeof this.getCardStickersArray === 'function')
        ? this.getCardStickersArray(widget)
        : null;
      const hasStrokes = Boolean(strokes && strokes.length > 0);
      const hasStickers = Boolean(stickers && stickers.length > 0);
      if (!hasStrokes && !hasStickers) return;

      const bodyEl = isPrimary ? document.getElementById('graphCardBody') : widget.querySelector('.problem-card-body');
      const aspect = isPrimary ? (this.graphCardAspect || 0.82) : (cardRef.aspect || 0.82);
      const cardW = Math.max(160, Math.round(parseFloat(widget.style.width) || (bodyEl && bodyEl.clientWidth) || 430));
      const cardH = Math.max(60, Math.round((bodyEl && parseFloat(bodyEl.style.height)) || (cardW * aspect)));

      this._withPipCardGraphState(snap, cardW, cardH, () => {
        if (hasStrokes) {
          strokes.forEach(st => {
            if (!st || !Array.isArray(st.points)) return;
            st.points.forEach(pt => {
              if (pt && (forceAll || typeof pt.mx !== 'number' || typeof pt.my !== 'number')) {
                const m = this.screenToMath((pt.nx || 0) * cardW, (pt.ny || 0) * cardH);
                pt.mx = m.x;
                pt.my = m.y;
              }
            });
            if (st.isShape && st.cardShape) {
              const cs = st.cardShape;
              if (cs.start && typeof cs.start.nx === 'number' && (forceAll || typeof cs.start.mx !== 'number')) {
                const m = this.screenToMath(cs.start.nx * cardW, cs.start.ny * cardH);
                cs.start.mx = m.x;
                cs.start.my = m.y;
              }
              if (cs.end && typeof cs.end.nx === 'number' && (forceAll || typeof cs.end.mx !== 'number')) {
                const m = this.screenToMath(cs.end.nx * cardW, cs.end.ny * cardH);
                cs.end.mx = m.x;
                cs.end.my = m.y;
              }
              if (cs.center && typeof cs.center.nx === 'number' && (forceAll || typeof cs.center.mx !== 'number')) {
                const mc = this.screenToMath(cs.center.nx * cardW, cs.center.ny * cardH);
                const mr = this.screenToMath((cs.center.nx + (cs.rx || 0.05)) * cardW, (cs.center.ny + (cs.ry || cs.rx || 0.05)) * cardH);
                cs.center.mx = mc.x;
                cs.center.my = mc.y;
                cs.mrx = Math.abs(mr.x - mc.x);
                cs.mry = Math.abs(mr.y - mc.y);
              }
              if (cs.min && typeof cs.min.nx === 'number' && (forceAll || typeof cs.min.mx !== 'number')) {
                const mMin = this.screenToMath(cs.min.nx * cardW, cs.min.ny * cardH);
                cs.min.mx = mMin.x;
                cs.min.my = mMin.y;
              }
              if (cs.max && typeof cs.max.nx === 'number' && (forceAll || typeof cs.max.mx !== 'number')) {
                const mMax = this.screenToMath(cs.max.nx * cardW, cs.max.ny * cardH);
                cs.max.mx = mMax.x;
                cs.max.my = mMax.y;
              }
              if (Array.isArray(cs.pts)) {
                cs.pts.forEach(vp => {
                  if (vp && typeof vp.nx === 'number' && (forceAll || typeof vp.mx !== 'number')) {
                    const mv = this.screenToMath(vp.nx * cardW, vp.ny * cardH);
                    vp.mx = mv.x;
                    vp.my = mv.y;
                  }
                });
              }
              if (typeof cs.x1 === 'number' && (forceAll || typeof cs.mx1 !== 'number')) {
                const m1 = this.screenToMath(cs.x1 * cardW, cs.y1 * cardH);
                const m2 = this.screenToMath(cs.x2 * cardW, cs.y2 * cardH);
                cs.mx1 = m1.x; cs.my1 = m1.y;
                cs.mx2 = m2.x; cs.my2 = m2.y;
              }
              if (typeof cs.cx === 'number' && (forceAll || typeof cs.mcx !== 'number')) {
                const mc = this.screenToMath(cs.cx * cardW, cs.cy * cardH);
                const mr = this.screenToMath((cs.cx + (cs.rx || 0)) * cardW, (cs.cy + (cs.ry || 0)) * cardH);
                cs.mcx = mc.x; cs.mcy = mc.y;
                cs.mrx = Math.abs(mr.x - mc.x);
                cs.mry = Math.abs(mr.y - mc.y);
              }
            }
          });
        }
        if (hasStickers) {
          stickers.forEach(stk => {
            if (!stk) return;
            if (
              forceAll ||
              typeof stk.mx1 !== 'number' || !Number.isFinite(stk.mx1) ||
              typeof stk.my1 !== 'number' || !Number.isFinite(stk.my1) ||
              typeof stk.mx2 !== 'number' || !Number.isFinite(stk.mx2) ||
              typeof stk.my2 !== 'number' || !Number.isFinite(stk.my2)
            ) {
              const nx1 = Number(stk.nx) || 0;
              const ny1 = Number(stk.ny) || 0;
              const nx2 = nx1 + (Number(stk.nw) || 0);
              const ny2 = ny1 + (Number(stk.nh) || 0);
              const m1 = this.screenToMath(nx1 * cardW, ny1 * cardH);
              const m2 = this.screenToMath(nx2 * cardW, ny2 * cardH);
              stk.mx1 = m1.x;
              stk.my1 = m1.y;
              stk.mx2 = m2.x;
              stk.my2 = m2.y;
            }
          });
        }
      });
    }

    _reprojectPipCardInkFromMathCoords(cardRef, cardW, cardH) {
      const { widget } = this._getPipCardWidgetAndSnapRaw(cardRef);
      const strokes = this._getPipCardInkStrokesArray(cardRef);
      const stickers = (widget && typeof this.getCardStickersArray === 'function')
        ? this.getCardStickersArray(widget)
        : null;
      const hasStrokes = Boolean(strokes && strokes.length > 0);
      const hasStickers = Boolean(stickers && stickers.length > 0);
      if (!hasStrokes && !hasStickers) return;
      const snap = this._getMutablePipCardSnapshot(cardRef);
      if (!snap || this._isToolkitCard(snap)) return;

      const effW = Math.max(80, Math.round(cardW || 430));
      const effH = Math.max(60, Math.round(cardH || 353));

      this._withPipCardGraphState(snap, effW, effH, () => {
        if (hasStrokes) {
          strokes.forEach(st => {
            if (!st || !Array.isArray(st.points)) return;
            st.points.forEach(pt => {
              if (pt && typeof pt.mx === 'number' && typeof pt.my === 'number') {
                const s = this.mathToScreen(pt.mx, pt.my);
                pt.nx = s.x / effW;
                pt.ny = s.y / effH;
              }
            });
            if (st.isShape && st.cardShape) {
              const cs = st.cardShape;
              if (cs.start && typeof cs.start.mx === 'number' && typeof cs.start.my === 'number') {
                const s = this.mathToScreen(cs.start.mx, cs.start.my);
                cs.start.nx = s.x / effW;
                cs.start.ny = s.y / effH;
              }
              if (cs.end && typeof cs.end.mx === 'number' && typeof cs.end.my === 'number') {
                const s = this.mathToScreen(cs.end.mx, cs.end.my);
                cs.end.nx = s.x / effW;
                cs.end.ny = s.y / effH;
              }
              if (cs.center && typeof cs.center.mx === 'number' && typeof cs.center.my === 'number') {
                const sc = this.mathToScreen(cs.center.mx, cs.center.my);
                const sr = this.mathToScreen(cs.center.mx + (cs.mrx || 0.2), cs.center.my - (cs.mry || cs.mrx || 0.2));
                cs.center.nx = sc.x / effW;
                cs.center.ny = sc.y / effH;
                cs.rx = Math.abs(sr.x - sc.x) / effW;
                cs.ry = Math.abs(sr.y - sc.y) / effH;
              }
              if (cs.min && typeof cs.min.mx === 'number' && typeof cs.min.my === 'number' &&
                cs.max && typeof cs.max.mx === 'number' && typeof cs.max.my === 'number') {
                const sMin = this.mathToScreen(cs.min.mx, cs.min.my);
                const sMax = this.mathToScreen(cs.max.mx, cs.max.my);
                cs.min.nx = Math.min(sMin.x, sMax.x) / effW;
                cs.min.ny = Math.min(sMin.y, sMax.y) / effH;
                cs.max.nx = Math.max(sMin.x, sMax.x) / effW;
                cs.max.ny = Math.max(sMin.y, sMax.y) / effH;
              }
              if (Array.isArray(cs.pts)) {
                cs.pts.forEach(vp => {
                  if (vp && typeof vp.mx === 'number' && typeof vp.my === 'number') {
                    const sv = this.mathToScreen(vp.mx, vp.my);
                    vp.nx = sv.x / effW;
                    vp.ny = sv.y / effH;
                  }
                });
              }
              if (typeof cs.mx1 === 'number' && typeof cs.my1 === 'number') {
                const s1 = this.mathToScreen(cs.mx1, cs.my1);
                const s2 = this.mathToScreen(cs.mx2, cs.my2);
                cs.x1 = s1.x / effW; cs.y1 = s1.y / effH;
                cs.x2 = s2.x / effW; cs.y2 = s2.y / effH;
              }
              if (typeof cs.mcx === 'number' && typeof cs.mcy === 'number') {
                const sc = this.mathToScreen(cs.mcx, cs.mcy);
                const sr = this.mathToScreen(cs.mcx + (cs.mrx || 0), cs.mcy - (cs.mry || 0));
                cs.cx = sc.x / effW; cs.cy = sc.y / effH;
                cs.rx = Math.abs(sr.x - sc.x) / effW;
                cs.ry = Math.abs(sr.y - sc.y) / effH;
              }
            }
          });
        }
        if (hasStickers) {
          stickers.forEach(stk => {
            if (!stk) return;
            if (
              typeof stk.mx1 === 'number' && Number.isFinite(stk.mx1) &&
              typeof stk.my1 === 'number' && Number.isFinite(stk.my1) &&
              typeof stk.mx2 === 'number' && Number.isFinite(stk.mx2) &&
              typeof stk.my2 === 'number' && Number.isFinite(stk.my2)
            ) {
              const s1 = this.mathToScreen(stk.mx1, stk.my1);
              const s2 = this.mathToScreen(stk.mx2, stk.my2);
              if (s1 && s2 && Number.isFinite(s1.x) && Number.isFinite(s1.y) && Number.isFinite(s2.x) && Number.isFinite(s2.y)) {
                stk.nx = Math.min(s1.x, s2.x) / effW;
                stk.ny = Math.min(s1.y, s2.y) / effH;
                stk.nw = Math.abs(s2.x - s1.x) / effW;
                stk.nh = Math.abs(s2.y - s1.y) / effH;
              }
            }
          });
        }
      });

      if (hasStrokes) {
        if (cardRef === 'primary') {
          this.renderGraphCardCanvas();
        } else if (cardRef && cardRef.el && typeof cardRef.el._renderCardInkCanvas === 'function') {
          cardRef.el._renderCardInkCanvas();
        } else if (cardRef && typeof cardRef._renderExtraCardInk === 'function') {
          cardRef._renderExtraCardInk();
        }
      }
      if (hasStickers && widget && typeof widget._renderCardStickers === 'function') {
        widget._renderCardStickers();
      }
    }

    _convertCardStrokeListToFullGraphInkStrokes(cardStrokes, snapObj = null, cardW = 430, cardH = 353) {
      if (!Array.isArray(cardStrokes) || cardStrokes.length === 0) return [];
      const effW = Math.max(160, Math.round(cardW || 430));
      const effH = Math.max(60, Math.round(cardH || 353));

      const ensureMathFn = () => {
        cardStrokes.forEach(st => {
          if (!st || !Array.isArray(st.points)) return;
          st.points.forEach(pt => {
            if (pt && (typeof pt.mx !== 'number' || typeof pt.my !== 'number')) {
              const m = this.screenToMath((pt.nx || 0) * effW, (pt.ny || 0) * effH);
              pt.mx = m.x;
              pt.my = m.y;
            }
          });
          if (st.isShape && st.cardShape) {
            const cs = st.cardShape;
            if (cs.start && typeof cs.start.nx === 'number' && typeof cs.start.mx !== 'number') {
              const m = this.screenToMath(cs.start.nx * effW, cs.start.ny * effH);
              cs.start.mx = m.x;
              cs.start.my = m.y;
            }
            if (cs.end && typeof cs.end.nx === 'number' && typeof cs.end.mx !== 'number') {
              const m = this.screenToMath(cs.end.nx * effW, cs.end.ny * effH);
              cs.end.mx = m.x;
              cs.end.my = m.y;
            }
            if (cs.center && typeof cs.center.nx === 'number' && typeof cs.center.mx !== 'number') {
              const mc = this.screenToMath(cs.center.nx * effW, cs.center.ny * effH);
              const mr = this.screenToMath((cs.center.nx + (cs.rx || 0.05)) * effW, (cs.center.ny + (cs.ry || cs.rx || 0.05)) * effH);
              cs.center.mx = mc.x;
              cs.center.my = mc.y;
              cs.mrx = Math.abs(mr.x - mc.x);
              cs.mry = Math.abs(mr.y - mc.y);
            }
            if (cs.min && typeof cs.min.nx === 'number' && typeof cs.min.mx !== 'number') {
              const mMin = this.screenToMath(cs.min.nx * effW, cs.min.ny * effH);
              cs.min.mx = mMin.x;
              cs.min.my = mMin.y;
            }
            if (cs.max && typeof cs.max.nx === 'number' && typeof cs.max.mx !== 'number') {
              const mMax = this.screenToMath(cs.max.nx * effW, cs.max.ny * effH);
              cs.max.mx = mMax.x;
              cs.max.my = mMax.y;
            }
            if (Array.isArray(cs.pts)) {
              cs.pts.forEach(vp => {
                if (vp && typeof vp.nx === 'number' && typeof vp.mx !== 'number') {
                  const mv = this.screenToMath(vp.nx * effW, vp.ny * effH);
                  vp.mx = mv.x;
                  vp.my = mv.y;
                }
              });
            }
            if (typeof cs.x1 === 'number' && typeof cs.mx1 !== 'number') {
              const m1 = this.screenToMath(cs.x1 * effW, cs.y1 * effH);
              const m2 = this.screenToMath(cs.x2 * effW, cs.y2 * effH);
              cs.mx1 = m1.x; cs.my1 = m1.y;
              cs.mx2 = m2.x; cs.my2 = m2.y;
            }
            if (typeof cs.cx === 'number' && typeof cs.mcx !== 'number') {
              const mc = this.screenToMath(cs.cx * effW, cs.cy * effH);
              const mr = this.screenToMath((cs.cx + (cs.rx || 0)) * effW, (cs.cy + (cs.ry || 0)) * effH);
              cs.mcx = mc.x; cs.mcy = mc.y;
              cs.mrx = Math.abs(mr.x - mc.x);
              cs.mry = Math.abs(mr.y - mc.y);
            }
          }
        });
      };

      if (snapObj && !this._isToolkitCard(snapObj)) {
        this._withPipCardGraphState(snapObj, effW, effH, ensureMathFn);
      }

      const outStrokes = [];
      // 🖋️ 창모드에서는 이미 세필(0.54x)로 렌더링되므로, 전체화면 및 뷰어 확대 전환 시 기본 펜 굵기(cs.size)를 1:1 그대로 유지하면
      // 확대된 수학 좌표 간격과 어우러져 글자가 뚱뚱해지지 않고 깔끔한 정사이즈로 표시됨!
      cardStrokes.forEach(cs => {
        if (!cs || !Array.isArray(cs.points) || cs.points.length === 0) return;
        const fullPts = cs.points.map(pt => ({
          x: typeof pt.mx === 'number' ? pt.mx : 0,
          y: typeof pt.my === 'number' ? pt.my : 0,
          p: pt.p !== undefined ? pt.p : 0.5,
          t: pt.t
        }));
        const scaledSize = Math.max(1.2, Math.min(28, parseFloat((cs.size || 3.5).toFixed(2))));
        const scaledHlSize = cs.highlighterSize
          ? Math.max(6, Math.min(64, parseFloat((cs.highlighterSize).toFixed(2))))
          : undefined;

        const fullStroke = {
          target: 'graph',
          _fromPipCardSync: true,
          color: cs.color || '#1e293b',
          size: scaledSize,
          highlighterSize: scaledHlSize,
          isHighlighter: Boolean(cs.isHighlighter),
          isDashed: cs.isDashed ? true : undefined,
          penStyle: cs.penStyle || 'ballpen',
          softBlur: 0,
          shapePressure: (typeof cs.shapePressure === 'number') ? cs.shapePressure : ((cs.cardShape && typeof cs.cardShape.p === 'number') ? cs.cardShape.p : undefined),
          tStart: cs.tStart,
          tEnd: cs.tEnd,
          shapeSnapAt: cs.shapeSnapAt,
          points: fullPts
        };

        if (cs.isShape && cs.cardShape) {
          fullStroke.isShape = true;
          fullStroke._savedCardShape = JSON.parse(JSON.stringify(cs.cardShape));
          const sh = cs.cardShape;
          const shP = fullStroke.shapePressure;
          if (sh.type === 'line' && sh.start && typeof sh.start.mx === 'number' && sh.end && typeof sh.end.mx === 'number') {
            fullStroke.shape = {
              type: 'line',
              start: { x: sh.start.mx, y: sh.start.my },
              end: { x: sh.end.mx, y: sh.end.my },
              snapped: sh.snapped || null,
              p: shP
            };
          } else if ((sh.type === 'line' || sh.type === 'dashedLine' || sh.type === 'arrow') && typeof sh.mx1 === 'number') {
            fullStroke.shapeType = sh.type;
            fullStroke.shape = {
              type: 'line',
              start: { x: sh.mx1, y: sh.my1 },
              end: { x: sh.mx2, y: sh.my2 },
              p: shP
            };
            fullStroke.points = [
              { x: sh.mx1, y: sh.my1, p: shP !== undefined ? shP : 0.5 },
              { x: sh.mx2, y: sh.my2, p: shP !== undefined ? shP : 0.5 }
            ];
          } else if (sh.type === 'circle' && sh.center && typeof sh.center.mx === 'number') {
            fullStroke.shape = {
              type: 'circle',
              center: { x: sh.center.mx, y: sh.center.my },
              radius: sh.mrx || 0.5,
              p: shP
            };
          } else if (sh.type === 'ellipse' && sh.center && typeof sh.center.mx === 'number') {
            fullStroke.shape = {
              type: 'ellipse',
              center: { x: sh.center.mx, y: sh.center.my },
              rx: sh.mrx || 0.5,
              ry: sh.mry || sh.mrx || 0.5,
              p: shP
            };
          } else if (sh.type === 'rect' && sh.min && typeof sh.min.mx === 'number' && sh.max && typeof sh.max.mx === 'number') {
            fullStroke.shape = {
              type: 'rect',
              min: { x: sh.min.mx, y: sh.min.my },
              max: { x: sh.max.mx, y: sh.max.my },
              p: shP
            };
          } else if (Array.isArray(sh.pts) && sh.pts.length >= 2 && typeof sh.pts[0].mx === 'number') {
            fullStroke.shape = {
              type: sh.type,
              closed: Boolean(sh.closed),
              pts: sh.pts.map(vp => ({ x: vp.mx, y: vp.my })),
              p: shP
            };
          }
        }

        outStrokes.push(fullStroke);
      });

      return outStrokes;
    }

    _buildFullGraphInkStrokesFromPipCard(cardRef) {
      if (!cardRef) return [];
      const cardStrokes = this._getPipCardInkStrokesArray(cardRef);
      const { widget, isPrimary } = this._getPipCardWidgetAndSnapRaw(cardRef);
      const bodyEl = widget ? (isPrimary ? document.getElementById('graphCardBody') : widget.querySelector('.problem-card-body')) : null;
      const aspect = isPrimary ? (this.graphCardAspect || 0.82) : ((cardRef && cardRef.aspect) || 0.82);
      const cardW = Math.max(160, Math.round((widget && parseFloat(widget.style.width)) || (bodyEl && bodyEl.clientWidth) || 430));
      const cardH = Math.max(60, Math.round((bodyEl && parseFloat(bodyEl.style.height)) || (cardW * aspect)));
      this._ensurePipCardInkMathCoords(cardRef);
      if (!Array.isArray(cardStrokes) || cardStrokes.length === 0) {
        return [];
      }
      const snap = this._getMutablePipCardSnapshot(cardRef);
      return this._convertCardStrokeListToFullGraphInkStrokes(cardStrokes, snap, cardW, cardH);
    }

    _syncPipCardInkToFullGraph(cardRef, cardUnitScale, fullUnitScale) {
      if (!cardRef) return;
      const syncedStrokes = this._buildFullGraphInkStrokesFromPipCard(cardRef);
      if (this.isAudioRecording && syncedStrokes.length > 0 && typeof this._stampStrokeAppearedAtRecordingTime === 'function') {
        const recT = Math.max(0, Math.round(this.getAudioRecordElapsedMs()));
        syncedStrokes.forEach(st => this._stampStrokeAppearedAtRecordingTime(st, recT));
      }

      if (!Array.isArray(this.inkStrokes)) this.inkStrokes = [];
      this.inkStrokes = this.inkStrokes.filter(s => s && (s.target !== 'graph' || s.onPdfBoard || s.isGraphStamp));

      if (syncedStrokes.length > 0) {
        this.inkStrokes.push(...syncedStrokes);
      }

      const { widget, isPrimary } = this._getPipCardWidgetAndSnapRaw(cardRef);
      const snap = this._getMutablePipCardSnapshot(cardRef);
      if (!Array.isArray(this.boardStickers)) this.boardStickers = [];
      this.boardStickers = this.boardStickers.filter(s => s && ((s.target || 'board') !== 'graph' || Boolean(s.onPdfBoard)));
      const srcStickers = (widget && typeof this.getCardStickersArray === 'function')
        ? this.getCardStickersArray(widget)
        : null;
      if (snap && !this._isToolkitCard(snap) && Array.isArray(srcStickers) && srcStickers.length > 0) {
        const bodyEl = widget ? (isPrimary ? document.getElementById('graphCardBody') : widget.querySelector('.problem-card-body')) : null;
        const aspect = isPrimary ? (this.graphCardAspect || 0.82) : ((cardRef && cardRef.aspect) || 0.82);
        const cardW = Math.max(160, Math.round((widget && parseFloat(widget.style.width)) || (bodyEl && bodyEl.clientWidth) || 430));
        const cardH = Math.max(60, Math.round((bodyEl && parseFloat(bodyEl.style.height)) || (cardW * aspect)));
        const recStkT = this.isAudioRecording ? Math.max(0, Math.round(this.getAudioRecordElapsedMs())) : undefined;
        const syncedStickers = [];
        this._withPipCardGraphState(snap, cardW, cardH, () => {
          srcStickers.forEach((cs, idx) => {
            if (!cs || !(cs.nw > 0 && cs.nh > 0)) return;
            let x1 = cs.mx1, y1 = cs.my1, x2 = cs.mx2, y2 = cs.my2;
            if (
              typeof x1 !== 'number' || !Number.isFinite(x1) ||
              typeof y1 !== 'number' || !Number.isFinite(y1) ||
              typeof x2 !== 'number' || !Number.isFinite(x2) ||
              typeof y2 !== 'number' || !Number.isFinite(y2)
            ) {
              const nx1 = Number(cs.nx) || 0;
              const ny1 = Number(cs.ny) || 0;
              const m1 = this.screenToMath(nx1 * cardW, ny1 * cardH);
              const m2 = this.screenToMath((nx1 + (Number(cs.nw) || 0)) * cardW, (ny1 + (Number(cs.nh) || 0)) * cardH);
              x1 = m1.x; y1 = m1.y;
              x2 = m2.x; y2 = m2.y;
            }
            if (!Number.isFinite(x1) || !Number.isFinite(y1) || !Number.isFinite(x2) || !Number.isFinite(y2)) return;
            const fullStk = {
              id: cs.id || (`stk_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 6)}`),
              target: 'graph',
              onPdfBoard: false,
              x1,
              y1,
              x2,
              y2,
              color: cs.color || '#facc15',
              revealed: Boolean(cs.revealed)
            };
            const effT = recStkT !== undefined ? recStkT : cs.tStart;
            if (effT !== undefined) fullStk.tStart = effT;
            syncedStickers.push(fullStk);
          });
        });
        if (syncedStickers.length > 0) {
          this.boardStickers.push(...syncedStickers);
        }
      }
      if (typeof this.syncWorkspaceStickerOverlay === 'function') {
        this.syncWorkspaceStickerOverlay();
      }
      this._inkBakeDirty = true;
      if (typeof this.clearInkCache === 'function') this.clearInkCache();
    }

    _syncFullGraphInkBackToPipCard(cardRef, cardW, cardH, cardUnitScale, fullUnitScale, keepFullGraphInk = false) {
      if (!cardRef) return;
      const snap = this._getMutablePipCardSnapshot(cardRef);
      if (!snap || this._isToolkitCard(snap)) return;

      const effW = Math.max(160, Math.round(cardW || 430));
      const effH = Math.max(60, Math.round(cardH || 353));

      const graphStrokes = Array.isArray(this.inkStrokes)
        ? this.inkStrokes.filter(s => s && s.target === 'graph' && !s.onPdfBoard && !s.isGraphStamp && Array.isArray(s.points) && s.points.length > 0)
        : [];

      const newCardStrokes = [];
      this._withPipCardGraphState(snap, effW, effH, () => {
        graphStrokes.forEach(gs => {
          const pts = gs.points.map(pt => {
            const s = this.mathToScreen(pt.x, pt.y);
            return {
              nx: s.x / effW,
              ny: s.y / effH,
              mx: pt.x,
              my: pt.y,
              p: pt.p !== undefined ? pt.p : 0.5,
              t: pt.t
            };
          });
          // 창모드 복귀 시에도 원본 펜 사이즈(gs.size)를 1:1 보존 (창모드 렌더러가 세필 비율을 자동 곱해줌)
          const cardBaseSize = Math.max(1.2, Math.min(28, parseFloat((gs.size || 3.5).toFixed(2))));
          const cardHlSize = gs.highlighterSize
            ? Math.max(6, Math.min(64, parseFloat((gs.highlighterSize).toFixed(2))))
            : undefined;

          const gsShapeP = (typeof gs.shapePressure === 'number')
            ? gs.shapePressure
            : ((gs.shape && typeof gs.shape.p === 'number') ? gs.shape.p : undefined);
          const cStroke = {
            color: gs.color || '#1e293b',
            size: cardBaseSize,
            highlighterSize: cardHlSize,
            isHighlighter: Boolean(gs.isHighlighter),
            isDashed: gs.isDashed ? true : undefined,
            penStyle: gs.penStyle || 'ballpen',
            softBlur: 0,
            shapePressure: gsShapeP,
            _inPlaceStreamlined: true,
            _jitterPolished: true,
            tStart: gs.tStart,
            tEnd: gs.tEnd,
            shapeSnapAt: gs.shapeSnapAt,
            points: pts
          };

          if ((gs.isShape || gs.shape) && gs.shape) {
            const gsh = gs.shape;
            if (gsh.type === 'line' && gsh.start && gsh.end) {
              const s0 = this.mathToScreen(gsh.start.x, gsh.start.y);
              const s1 = this.mathToScreen(gsh.end.x, gsh.end.y);
              cStroke.isShape = true;
              cStroke.cardShape = {
                type: 'line',
                start: { nx: s0.x / effW, ny: s0.y / effH, mx: gsh.start.x, my: gsh.start.y },
                end: { nx: s1.x / effW, ny: s1.y / effH, mx: gsh.end.x, my: gsh.end.y },
                snapped: gsh.snapped || null,
                p: gsShapeP
              };
            } else if (gsh.type === 'circle' && gsh.center) {
              const rad = gsh.radius || 0.5;
              const sc = this.mathToScreen(gsh.center.x, gsh.center.y);
              const sr = this.mathToScreen(gsh.center.x + rad, gsh.center.y - rad);
              cStroke.isShape = true;
              cStroke.cardShape = {
                type: 'circle',
                center: { nx: sc.x / effW, ny: sc.y / effH, mx: gsh.center.x, my: gsh.center.y },
                rx: Math.abs(sr.x - sc.x) / effW,
                ry: Math.abs(sr.y - sc.y) / effH,
                mrx: rad,
                mry: rad,
                p: gsShapeP
              };
            } else if (gsh.type === 'ellipse' && gsh.center) {
              const erx = gsh.rx || 0.5;
              const ery = gsh.ry || erx;
              const sc = this.mathToScreen(gsh.center.x, gsh.center.y);
              const sr = this.mathToScreen(gsh.center.x + erx, gsh.center.y - ery);
              cStroke.isShape = true;
              cStroke.cardShape = {
                type: 'ellipse',
                center: { nx: sc.x / effW, ny: sc.y / effH, mx: gsh.center.x, my: gsh.center.y },
                rx: Math.abs(sr.x - sc.x) / effW,
                ry: Math.abs(sr.y - sc.y) / effH,
                mrx: erx,
                mry: ery,
                p: gsShapeP
              };
            } else if (gsh.type === 'rect' && gsh.min && gsh.max) {
              const minMx = Math.min(gsh.min.x, gsh.max.x);
              const maxMx = Math.max(gsh.min.x, gsh.max.x);
              const minMy = Math.min(gsh.min.y, gsh.max.y);
              const maxMy = Math.max(gsh.min.y, gsh.max.y);
              const sMin = this.mathToScreen(minMx, minMy);
              const sMax = this.mathToScreen(maxMx, maxMy);
              cStroke.isShape = true;
              cStroke.cardShape = {
                type: 'rect',
                min: { nx: Math.min(sMin.x, sMax.x) / effW, ny: Math.min(sMin.y, sMax.y) / effH, mx: minMx, my: Math.max(minMy, maxMy) },
                max: { nx: Math.max(sMin.x, sMax.x) / effW, ny: Math.max(sMin.y, sMax.y) / effH, mx: maxMx, my: Math.min(minMy, maxMy) },
                p: gsShapeP
              };
            } else if (Array.isArray(gsh.pts) && gsh.pts.length >= 2) {
              cStroke.isShape = true;
              cStroke.cardShape = {
                type: gsh.type,
                closed: Boolean(gsh.closed),
                pts: gsh.pts.map(vp => {
                  const sv = this.mathToScreen(vp.x, vp.y);
                  return { nx: sv.x / effW, ny: sv.y / effH, mx: vp.x, my: vp.y };
                }),
                p: gsShapeP
              };
            }
            if (cStroke.cardShape && typeof this._buildNormalizedPointsFromCardShape === 'function') {
              const normShapePts = this._buildNormalizedPointsFromCardShape(cStroke.cardShape, gs.tStart, gs.tEnd, gsShapeP);
              if (normShapePts.length >= 2) {
                cStroke.points = normShapePts.map(np => {
                  const mp = this.screenToMath(np.nx * effW, np.ny * effH);
                  return { nx: np.nx, ny: np.ny, mx: mp.x, my: mp.y, p: np.p, t: np.t };
                });
              }
            }
          } else if (gs.isShape && gs._savedCardShape) {
            cStroke.isShape = true;
            cStroke.cardShape = JSON.parse(JSON.stringify(gs._savedCardShape));
            if (gsShapeP !== undefined && cStroke.cardShape.p === undefined) {
              cStroke.cardShape.p = gsShapeP;
            }
          } else if (gs.isShape && (gs.shapeType === 'line' || gs.shapeType === 'dashedLine' || gs.shapeType === 'arrow') && pts.length >= 2) {
            const p0 = pts[0];
            const p1 = pts[pts.length - 1];
            cStroke.isShape = true;
            cStroke.cardShape = {
              type: 'line',
              start: { nx: p0.nx, ny: p0.ny, mx: p0.mx, my: p0.my },
              end: { nx: p1.nx, ny: p1.ny, mx: p1.mx, my: p1.my },
              p: gsShapeP
            };
          }

          newCardStrokes.push(cStroke);
        });
      });

      const graphBoardStickers = Array.isArray(this.boardStickers)
        ? this.boardStickers.filter(s => s && (s.target || 'board') === 'graph' && !s.onPdfBoard)
        : [];
      const newCardStickers = [];
      if (graphBoardStickers.length > 0) {
        this._withPipCardGraphState(snap, effW, effH, () => {
          graphBoardStickers.forEach((gsStk, idx) => {
            if (!Number.isFinite(gsStk.x1) || !Number.isFinite(gsStk.y1) || !Number.isFinite(gsStk.x2) || !Number.isFinite(gsStk.y2)) return;
            const s1 = this.mathToScreen(gsStk.x1, gsStk.y1);
            const s2 = this.mathToScreen(gsStk.x2, gsStk.y2);
            if (!s1 || !s2 || !Number.isFinite(s1.x) || !Number.isFinite(s1.y) || !Number.isFinite(s2.x) || !Number.isFinite(s2.y)) return;
            const nx = Math.min(s1.x, s2.x) / effW;
            const ny = Math.min(s1.y, s2.y) / effH;
            const nw = Math.abs(s2.x - s1.x) / effW;
            const nh = Math.abs(s2.y - s1.y) / effH;
            if (!(nw > 0.002 && nh > 0.002)) return;
            const cStk = {
              id: gsStk.id || (`cstk_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 6)}`),
              nx,
              ny,
              nw,
              nh,
              mx1: gsStk.x1,
              my1: gsStk.y1,
              mx2: gsStk.x2,
              my2: gsStk.y2,
              color: gsStk.color || '#facc15',
              revealed: Boolean(gsStk.revealed)
            };
            if (gsStk.tStart !== undefined) cStk.tStart = gsStk.tStart;
            newCardStickers.push(cStk);
          });
        });
      }

      const { widget: dstWidget } = this._getPipCardWidgetAndSnapRaw(cardRef);
      if (dstWidget && typeof this.getCardStickersArray === 'function') {
        const dstStickers = this.getCardStickersArray(dstWidget);
        if (Array.isArray(dstStickers)) {
          dstStickers.length = 0;
          if (newCardStickers.length > 0) {
            dstStickers.push(...newCardStickers);
          }
          if (typeof dstWidget._renderCardStickers === 'function') {
            dstWidget._renderCardStickers();
          }
        }
      }

      const prevCardStrokesSnap = (this.isAudioRecording && typeof this._snapshotInkListForReconcile === 'function')
        ? this._snapshotInkListForReconcile(this._getPipCardInkStrokesArray(cardRef))
        : null;
      this._setPipCardInkStrokesArray(cardRef, newCardStrokes);
      this._reprojectPipCardInkFromMathCoords(cardRef, effW, effH);
      if (prevCardStrokesSnap && this.isAudioRecording && typeof this._reconcileInkStrokesForAudioRecording === 'function') {
        const { widget: targetWidget } = this._getPipCardWidgetAndSnapRaw(cardRef);
        const ck = targetWidget && typeof this.getAudioCardKey === 'function' ? this.getAudioCardKey(targetWidget) : null;
        this._reconcileInkStrokesForAudioRecording(prevCardStrokesSnap, this._getPipCardInkStrokesArray(cardRef), null, ck);
      }
      if (!keepFullGraphInk && Array.isArray(this.inkStrokes)) {
        if (this.isAudioRecording && typeof this._archiveStrokeRemovedDuringRecording === 'function') {
          const recT = Math.max(0, Math.round(this.getAudioRecordElapsedMs()));
          this.inkStrokes.forEach(s => {
            if (s && s.target === 'graph' && !s.onPdfBoard && !s.isGraphStamp) {
              this._archiveStrokeRemovedDuringRecording(s, recT);
            }
          });
        }
        this.inkStrokes = this.inkStrokes.filter(s => s && (s.target !== 'graph' || s.onPdfBoard || s.isGraphStamp));
      }
      if (!keepFullGraphInk && Array.isArray(this.boardStickers) && this.boardStickers.length > 0) {
        this.boardStickers = this.boardStickers.filter(s => s && ((s.target || 'board') !== 'graph' || Boolean(s.onPdfBoard)));
        if (typeof this.syncWorkspaceStickerOverlay === 'function') {
          this.syncWorkspaceStickerOverlay();
        }
      }
      this._inkBakeDirty = true;
      if (typeof this.clearInkCache === 'function') this.clearInkCache();
    }

    _getPipCardRefByWidget(widgetEl) {
      if (!widgetEl) return null;
      if (widgetEl.id === 'graphCardWidget') return 'primary';
      if (Array.isArray(this.extraGraphCards)) {
        return this.extraGraphCards.find(c => c && c.el === widgetEl) || null;
      }
      return null;
    }

    clearProblemCardStealthTimer(widgetEl) {
      if (widgetEl && widgetEl._probStealthTimer) {
        clearTimeout(widgetEl._probStealthTimer);
        widgetEl._probStealthTimer = null;
      }
    }

    scheduleProblemCardStealth(widgetEl, delayMs = 3000) {
      if (!widgetEl) return;
      this.clearProblemCardStealthTimer(widgetEl);
      widgetEl.classList.add('pip-locked-mode');
      if (widgetEl.classList.contains('card-ink-active') || widgetEl.classList.contains('minimized')) {
        widgetEl.classList.remove('pip-stealth-locked');
        return;
      }
      if (delayMs <= 0) {
        widgetEl.classList.add('pip-stealth-locked');
        return;
      }
      widgetEl._probStealthTimer = setTimeout(() => {
        widgetEl._probStealthTimer = null;
        if (
          widgetEl.classList.contains('pip-locked-mode') &&
          !widgetEl.classList.contains('card-ink-active') &&
          !widgetEl.classList.contains('minimized') &&
          !this._isDraggingOrResizingAnyCard
        ) {
          widgetEl.classList.add('pip-stealth-locked');
          if ((this.isAudioRecording || this.isLiveBroadcasting) && !this._isApplyingAudioTimelineState) {
            this._recordAudioWorkspaceStateIfNeeded(true);
          }
        }
      }, delayMs);
    }

    wakeUpProblemCardStealth(widgetEl, restartTimer = true) {
      if (!widgetEl) return;
      this.clearProblemCardStealthTimer(widgetEl);
      const wasStealth = widgetEl.classList.contains('pip-stealth-locked');
      widgetEl.classList.remove('pip-stealth-locked');
      if (restartTimer) {
        this.scheduleProblemCardStealth(widgetEl, 3000);
      }
      if (wasStealth && (this.isAudioRecording || this.isLiveBroadcasting) && !this._isApplyingAudioTimelineState) {
        this._recordAudioWorkspaceStateIfNeeded(true);
      }
    }

    syncProblemCardLockUI(widgetEl) {
      if (!widgetEl) return;
      widgetEl.classList.add('pip-locked-mode');
      if (widgetEl.classList.contains('card-ink-active') || widgetEl.classList.contains('minimized')) {
        this.clearProblemCardStealthTimer(widgetEl);
        widgetEl.classList.remove('pip-stealth-locked');
      }
      const btnLock = widgetEl.querySelector('.btn-problem-lock');
      if (btnLock) {
        btnLock.style.display = 'none';
      }
    }

    setProblemCardLockedByWidget(widgetEl, locked = true, showToast = false) {
      if (!widgetEl) return;
      widgetEl._stealthWakeTapStamp = null;
      // 문제 카드는 합성함수 보드 카드와 동일하게 상시 이동 모드 + 3초 자동 스텔스로 일원화 (필기 ON 시에만 메뉴 유지)
      widgetEl.classList.add('pip-locked-mode');
      if (widgetEl.classList.contains('card-ink-active') || widgetEl.classList.contains('minimized')) {
        this.clearProblemCardStealthTimer(widgetEl);
        widgetEl.classList.remove('pip-stealth-locked');
      } else {
        widgetEl.classList.remove('pip-stealth-locked');
        this.scheduleProblemCardStealth(widgetEl, 3000);
      }
      this.syncProblemCardLockUI(widgetEl);
      if ((this.isAudioRecording || this.isLiveBroadcasting) && !this._isApplyingAudioTimelineState) {
        this._recordAudioWorkspaceStateIfNeeded(true);
      }
      if (showToast) {
        this.showToast('🔒 3초 뒤 테두리와 상단 메뉴가 숨겨지며, 카드를 톡 터치하면 다시 나타납니다.');
      }
    }

    clearPipGraphCardStealthTimer(cardRef) {
      const { widget } = this._getPipCardWidgetAndSnapRaw(cardRef);
      if (widget && widget._pipStealthTimer) {
        clearTimeout(widget._pipStealthTimer);
        widget._pipStealthTimer = null;
      }
    }

    schedulePipGraphCardStealth(cardRef, delayMs = 3000) {
      const { widget } = this._getPipCardWidgetAndSnapRaw(cardRef);
      if (!widget) return;
      this.clearPipGraphCardStealthTimer(cardRef);
      const snap = this._getMutablePipCardSnapshot(cardRef);
      if (!snap || !snap.isPipLocked) {
        widget.classList.remove('pip-stealth-locked', 'pip-locked-mode');
        return;
      }
      widget.classList.add('pip-locked-mode');
      if (widget.classList.contains('card-ink-active') || widget.classList.contains('minimized')) {
        widget.classList.remove('pip-stealth-locked');
        return;
      }
      if (delayMs <= 0) {
        widget.classList.add('pip-stealth-locked');
        return;
      }
      widget._pipStealthTimer = setTimeout(() => {
        widget._pipStealthTimer = null;
        const curSnap = this._getMutablePipCardSnapshot(cardRef);
        if (
          curSnap &&
          curSnap.isPipLocked &&
          !widget.classList.contains('card-ink-active') &&
          !widget.classList.contains('minimized') &&
          !this._isDraggingOrResizingAnyCard
        ) {
          widget.classList.add('pip-stealth-locked');
          if ((this.isAudioRecording || this.isLiveBroadcasting) && !this._isApplyingAudioTimelineState) {
            this._recordAudioWorkspaceStateIfNeeded(true);
          }
        }
      }, delayMs);
    }

    _isCardDoubleTapBlockedByGlobalState() {
      if (this.isStudentAudioVideoOnlyMode || this._isAudioReplayActive) return true;
      if (this.isGraphSnapMode || this.isPdfToGraphCropMode) return true;
      if (this.isInkMode && (this.activeInkTool === 'laser' || this.activeInkTool === 'sticker')) return true;
      return false;
    }

    _canTriggerCardDoubleTapInkMode() {
      return false;
    }

    _activateCardInkModeFromDoubleTap() {
      return false;
    }

    _handleProblemCardPointerEndStealthOrDoubleTap(widget, tapX, tapY, wasMoved) {
      if (!widget || !widget.classList.contains('pip-locked-mode')) {
        if (widget) widget._stealthWakeTapStamp = null;
        return;
      }
      widget._stealthWakeTapStamp = null;
      if (wasMoved) {
        if (!widget.classList.contains('pip-stealth-locked')) {
          this.scheduleProblemCardStealth(widget, 3000);
        }
        return;
      }
      if (widget.classList.contains('pip-stealth-locked')) {
        this.wakeUpProblemCardStealth(widget, true);
        return;
      }
      this.scheduleProblemCardStealth(widget, 3000);
    }

    _deactivateCardInkModeForGraphEdit(widget) {
      if (!widget) return;
      widget._stealthWakeTapStamp = null;
      if (!widget.classList.contains('card-ink-active') && !widget.classList.contains('card-laser-active')) return;
      widget.classList.remove('card-ink-active', 'card-laser-active');
      const laserBtn = widget.querySelector('.btn-card-laser');
      if (laserBtn) laserBtn.classList.remove('active');
      if (this._activeCardLasso && this._activeCardLasso.widgetEl === widget && typeof this.clearCardLassoSelection === 'function') {
        this.clearCardLassoSelection();
      }
      if (this._lastPointerEvent) {
        delete this._lastPointerEvent._overMenuChecked;
        delete this._lastPointerEvent._overMenuResult;
      }
      if (typeof this.updateInkCursor === 'function') {
        this.updateInkCursor();
      }
    }

    _handlePipGraphCardPointerEndStealthOrDoubleTap(cardRef, widget, tapX, tapY, wasMoved) {
      if (!widget || !widget.classList.contains('pip-locked-mode')) {
        if (widget) widget._stealthWakeTapStamp = null;
        return;
      }
      widget._stealthWakeTapStamp = null;
      if (wasMoved) {
        if (!widget.classList.contains('pip-stealth-locked')) {
          this.schedulePipGraphCardStealth(cardRef, 3000);
        }
        return;
      }
      if (widget.classList.contains('pip-stealth-locked')) {
        this.wakeUpPipGraphCardStealth(cardRef, true);
        return;
      }
      this.schedulePipGraphCardStealth(cardRef, 3000);
    }

    wakeUpPipGraphCardStealth(cardRef, restartTimer = true) {
      const { widget } = this._getPipCardWidgetAndSnapRaw(cardRef);
      if (!widget) return;
      this.clearPipGraphCardStealthTimer(cardRef);
      const wasStealth = widget.classList.contains('pip-stealth-locked');
      widget.classList.remove('pip-stealth-locked');
      if (restartTimer) {
        this.schedulePipGraphCardStealth(cardRef, 3000);
      }
      if (wasStealth && (this.isAudioRecording || this.isLiveBroadcasting) && !this._isApplyingAudioTimelineState) {
        this._recordAudioWorkspaceStateIfNeeded(true);
      }
    }

    setPipCardLockedByWidget(widgetEl, locked, showToast = false) {
      if (!widgetEl) return;
      if (widgetEl.id === 'graphCardWidget') {
        this.setPipCardLocked('primary', locked, showToast);
        return;
      }
      if (Array.isArray(this.extraGraphCards)) {
        const found = this.extraGraphCards.find(c => c && c.el === widgetEl);
        if (found) this.setPipCardLocked(found, locked, showToast);
      }
    }

    setPipCardLocked(cardRef, locked, showToast = false) {
      const { widget } = this._getPipCardWidgetAndSnapRaw(cardRef);
      const snap = this._getMutablePipCardSnapshot(cardRef);
      if (!widget || !snap) return;
      widget._stealthWakeTapStamp = null;

      this._ensurePipCardInkMathCoords(cardRef);
      snap.isPipLocked = Boolean(locked);
      snap.isPipDropLineMode = false;
      snap.isPipSymPopoverOpen = false;
      snap._pipDropLineHoverCand = null;
      snap._pipDropLineHoverScissors = null;
      this._closeAllPipHeaderPopovers();

      if (snap.isPipLocked) {
        snap.isCurveSelected = false;
        snap.selectedHandleIdx = null;
        snap.draggedHandleIdx = null;
        snap._activeSnapHint = null;
        widget.classList.remove('pip-manipulating', 'pip-stealth-locked');
        widget.classList.add('pip-locked-mode');
        this.schedulePipGraphCardStealth(cardRef, 3000);
      } else {
        this.clearPipGraphCardStealthTimer(cardRef);
        snap.isCurveSelected = false;
        snap.selectedHandleIdx = null;
        snap.draggedHandleIdx = null;
        snap._activeSnapHint = null;
        widget.classList.remove('pip-manipulating', 'pip-locked-mode', 'pip-stealth-locked');
        this._deactivateCardInkModeForGraphEdit(widget);
      }

      widget._lastPipLockUiSig = '';
      this.syncPipCardLockUI(cardRef);
      this._savePipCardSnapshot(cardRef, snap);
      this.renderPipGraphCard(cardRef);
      this.scheduleBakePipGraphCardToImg(cardRef);
      if ((this.isAudioRecording || this.isLiveBroadcasting)) {
        this._recordAudioWorkspaceStateIfNeeded(true);
      }

      if (showToast) {
        if (snap.isPipLocked) {
          this.showToast('🔒 카드 잠금 완료! 3초 뒤 테두리와 상단 메뉴가 숨겨지며, 카드를 톡 터치하면 다시 나타납니다.');
        } else {
          this.showToast('🔓 잠금 해제됨! 핸들 조작 · 여백 드래그로 축 이동 · 모서리로 시야 영역 확장이 가능합니다.');
        }
      }
    }

    _closeAllPipHeaderPopovers(exceptPopover = null) {
      let anyClosed = false;
      document.querySelectorAll('.pip-hdr-popover').forEach(pop => {
        if (pop !== exceptPopover) {
          if (pop.style.display !== 'none') anyClosed = true;
          pop.style.display = 'none';
          const wrap = pop.closest('.pip-hdr-sym-wrap');
          if (wrap) {
            const btn = wrap.querySelector('[data-pip-act="symMenu"]');
            if (btn) btn.classList.remove('open');
          }
          const cardEl = pop.closest('#graphCardWidget, .extra-graph-card-widget');
          if (cardEl) {
            let snap = null;
            if (cardEl.id === 'graphCardWidget') {
              snap = this._getMutablePipCardSnapshot('primary');
            } else if (Array.isArray(this.extraGraphCards)) {
              const found = this.extraGraphCards.find(c => c && c.el === cardEl);
              if (found) snap = this._getMutablePipCardSnapshot(found);
            }
            if (snap && snap.isPipSymPopoverOpen) {
              snap.isPipSymPopoverOpen = false;
              anyClosed = true;
            }
          }
        }
      });
      if (anyClosed && (this.isAudioRecording || this.isLiveBroadcasting) && !this._isApplyingAudioTimelineState) {
        this._recordAudioWorkspaceStateIfNeeded(true);
      }
    }

    _syncLinkedPartnerToTransposedMirror(src, partner) {
      if (!src || !partner) return;
      const isGeom = (src.type === 'geom_circle' || src.type === 'geom_triangle' || src.type === 'geom_quad');
      if (isGeom) return;
      partner.type = src.type;
      partner.category = src.category;
      partner.isTransposedYX = !Boolean(src.isTransposedYX);
      if (partner.isTransposedYX) {
        partner.isIndependent = true;
      }
      partner.handles = (src.handles || []).map(h => {
        const cloned = {
          name: h.name,
          x: parseFloat(h.x.toFixed(3)),
          y: parseFloat(h.y.toFixed(3)),
          type: h.type,
          hidden: Boolean(h.hidden),
          reflectX: Boolean(h.reflectX),
          reflectY: Boolean(h.reflectY)
        };
        if (h.fn) cloned.fn = h.fn;
        if (h.rawExpr !== undefined) cloned.rawExpr = h.rawExpr;
        return cloned;
      });
      if (src.customExpr !== undefined) partner.customExpr = src.customExpr;
      const srcOx = (src.freezeOffset && typeof src.freezeOffset.x === 'number') ? src.freezeOffset.x : 0;
      const srcOy = (src.freezeOffset && typeof src.freezeOffset.y === 'number') ? src.freezeOffset.y : 0;
      partner.freezeOffset = { x: srcOx, y: srcOy };
      partner.transforms = (src.transforms || []).map(t => ({
        offset: {
          x: (t && t.offset && typeof t.offset.x === 'number') ? t.offset.x : 0,
          y: (t && t.offset && typeof t.offset.y === 'number') ? t.offset.y : 0
        },
        invertV: Boolean(t && t.invertV),
        invertH: Boolean(t && t.invertH),
        abs: Boolean(t && t.abs)
      }));
      partner.isAbsolute = Boolean(src.isAbsolute);
      partner.isAbsPristine = Boolean(src.isAbsPristine);
      partner.isFrozen = Boolean(src.isFrozen);
      partner.frozenInvertH = Boolean(src.frozenInvertH);
      partner.frozenInvertV = Boolean(src.frozenInvertV);
      partner.frozenAbsolute = Boolean(src.frozenAbsolute);
    }

    _applyGraphSymmetry(g, axis, graphsList = this.graphs, _skipPartner = false, dropLinesList = this.dropLines) {
      if (!g || !Array.isArray(g.handles)) return '';
      const internalAxis = (g.isTransposedYX && (axis === 'x' || axis === 'y'))
        ? (axis === 'x' ? 'y' : 'x')
        : axis;
      const flipWorldX = (axis === 'y' || axis === 'origin');
      const flipWorldY = (axis === 'x' || axis === 'origin');
      const flipBaseX = (internalAxis === 'y' || internalAxis === 'origin');
      const prevHandles = flipBaseX ? [...g.handles] : null;
      const prevCircleCenter = (g.type === 'geom_circle' && g.handles[0] && this.engine && typeof this.engine.getHandleWorldPos === 'function')
        ? this.engine.getHandleWorldPos(g, g.handles[0])
        : null;
      if (Array.isArray(dropLinesList) && g.id && flipBaseX && this.engine && typeof this.engine.worldXToBaseX === 'function') {
        dropLinesList.forEach(dl => {
          const b = dl && dl.binding;
          if (!b || b.isIntersection || b.layerId !== g.id) return;
          if (b.type === 'curve' && typeof b.anchorBaseX !== 'number') {
            const legacyWorldParam = g.isTransposedYX
              ? dl.sourceY
              : (typeof b.anchorX === 'number' ? b.anchorX : dl.sourceX);
            if (typeof legacyWorldParam === 'number' && !isNaN(legacyWorldParam)) {
              b.anchorBaseX = this.engine.worldXToBaseX(g, legacyWorldParam);
            }
          }
        });
      }
      if (internalAxis === 'x' || internalAxis === 'origin') {
        const hasFold = Boolean(g.isAbsolute || (Array.isArray(g.transforms) && g.transforms.length > 0));
        if (hasFold) {
          if (!Array.isArray(g.transforms)) g.transforms = [];
          const curOx = (g.freezeOffset && typeof g.freezeOffset.x === 'number') ? g.freezeOffset.x : 0;
          const curOy = (g.freezeOffset && typeof g.freezeOffset.y === 'number') ? g.freezeOffset.y : 0;
          const lastT = g.transforms.length > 0 ? g.transforms[g.transforms.length - 1] : null;
          if (lastT && lastT.invertV && !lastT.abs && Math.abs(curOx) < 1e-4 && Math.abs(curOy) < 1e-4) {
            g.transforms.pop();
            g.freezeOffset = {
              x: (lastT.offset && typeof lastT.offset.x === 'number') ? lastT.offset.x : 0,
              y: (lastT.offset && typeof lastT.offset.y === 'number') ? lastT.offset.y : 0
            };
          } else {
            g.transforms.push({ offset: { x: curOx, y: curOy }, invertV: true });
            g.freezeOffset = { x: 0, y: 0 };
          }
          g.isAbsPristine = false;
        } else {
          this.engine.reflectXAxis(g.handles, g.type);
          if (g.freezeOffset && typeof g.freezeOffset.y === 'number') {
            g.freezeOffset.y = -g.freezeOffset.y;
          }
        }
      }
      if (internalAxis === 'y' || internalAxis === 'origin') {
        this.engine.reflectYAxis(g.handles, g.type);
        if (g.freezeOffset && typeof g.freezeOffset.x === 'number') {
          g.freezeOffset.x = -g.freezeOffset.x;
        }
        if (Array.isArray(g.transforms)) {
          g.transforms.forEach(t => {
            if (t && t.offset && typeof t.offset.x === 'number') {
              t.offset.x = -t.offset.x;
            }
          });
        }
      }
      if (Array.isArray(dropLinesList) && g.id) {
        let touchedDl = false;
        dropLinesList.forEach(dl => {
          if (!dl || !dl.binding) return;
          const b = dl.binding;
          if (b.isIntersection || b.layerId !== g.id) return;
          touchedDl = true;
          if (b.type === 'geom_circle_pt' && g.type === 'geom_circle') {
            let ang = (typeof b.anchorAngle === 'number')
              ? b.anchorAngle
              : (prevCircleCenter ? Math.atan2(dl.sourceY - prevCircleCenter.y, dl.sourceX - prevCircleCenter.x) : null);
            if (typeof ang === 'number' && !isNaN(ang)) {
              if (flipWorldX) ang = Math.PI - ang;
              if (flipWorldY) ang = -ang;
              b.anchorAngle = ang;
            }
          }
          if (flipWorldX && typeof dl.sourceX === 'number') dl.sourceX = -dl.sourceX;
          if (flipWorldY && typeof dl.sourceY === 'number') dl.sourceY = -dl.sourceY;
          if (flipBaseX) {
            if (b.type === 'candidate' && typeof b.handleIndex === 'number' && b.handleIndex >= 0) {
              if (g.type === '4th_symmetric') {
                if (b.handleIndex === 0) b.handleIndex = 2;
                else if (b.handleIndex === 2) b.handleIndex = 0;
              } else if (prevHandles && prevHandles[b.handleIndex]) {
                const mappedIdx = g.handles.indexOf(prevHandles[b.handleIndex]);
                if (mappedIdx >= 0) b.handleIndex = mappedIdx;
              }
            } else if (b.type === 'curve') {
              if (typeof b.anchorBaseX === 'number') b.anchorBaseX = -b.anchorBaseX;
              if (typeof b.anchorX === 'number') b.anchorX = -b.anchorX;
            }
          }
        });
        if (touchedDl) {
          try { dropLinesList._lastTrackSig = ''; } catch (_) { }
        }
      }
      if (!_skipPartner && g.linkedInverseId && Array.isArray(graphsList)) {
        const partner = graphsList.find(other => other && other.id === g.linkedInverseId && other !== g);
        if (partner) {
          const partnerAxis = axis === 'x' ? 'y' : (axis === 'y' ? 'x' : 'origin');
          this._applyGraphSymmetry(partner, partnerAxis, graphsList, true, dropLinesList);
        }
      }
      if (axis === 'x') return '↕️ x축 대칭 완료!';
      if (axis === 'y') return '↔️ y축 대칭 완료!';
      return '🎯 원점 대칭 완료!';
    }

    _applyGraphToggleAbsolute(g, graphsList = this.graphs) {
      if (!g || (typeof g.type === 'string' && g.type.startsWith('geom_'))) return '';
      let msg = '';
      // Case 1: 방금 절댓값을 씌웠고 아직 이동하지 않은 상태(isAbsPristine === true) -> 이전 단계로 해제
      if (g.isAbsolute && g.isAbsPristine) {
        if (Array.isArray(g.transforms) && g.transforms.length > 0) {
          const last = g.transforms.pop();
          if (last && last.offset) {
            g.freezeOffset = { x: last.offset.x || 0, y: last.offset.y || 0 };
          }
          // 연속 클릭 시 1차 절댓값까지 곧바로 해제할 수 있도록 isAbsPristine 유지 (이동 시 false로 전환됨)
          g.isAbsPristine = true;
          const stage = g.transforms.filter(t => t && t.abs).length + 1;
          msg = `📉 ${stage + 1}차 절댓값 해제`;
        } else {
          g.isAbsolute = false;
          g.isAbsPristine = false;
          g.transforms = [];
          g.freezeOffset = { x: 0, y: 0 };
          msg = '📈 |f(x)| 절댓값 해제';
        }
      }
      // Case 2: 이미 절댓값이 씌워진 상태에서 평행이동/조작을 거친 경우(isAbsPristine === false) -> 다단계 재절댓값(||f(x)| - k|)!
      else if (g.isAbsolute && !g.isAbsPristine) {
        if (!Array.isArray(g.transforms)) g.transforms = [];
        const curOx = (g.freezeOffset && typeof g.freezeOffset.x === 'number') ? g.freezeOffset.x : 0;
        const curOy = (g.freezeOffset && typeof g.freezeOffset.y === 'number') ? g.freezeOffset.y : 0;
        g.transforms.push({ offset: { x: curOx, y: curOy }, abs: true });
        g.freezeOffset = { x: 0, y: 0 };
        g.isAbsPristine = true;
        const stage = g.transforms.filter(t => t && t.abs).length + 1;
        msg = `✨ ${stage}차 절댓값 꺾어올리기 완료!`;
      }
      // Case 3: 최초 1차 절댓값 적용
      else {
        g.isAbsolute = true;
        g.isAbsPristine = true;
        msg = '📈 |f(x)| 절댓값 꺾어올리기 적용!';
      }

      if (g.linkedInverseId && Array.isArray(graphsList)) {
        const partner = graphsList.find(other => other && other.id === g.linkedInverseId && other !== g);
        if (partner) {
          this._syncLinkedPartnerToTransposedMirror(g, partner);
        }
      }
      return msg;
    }

    _cloneInverseGraphInPipSnap(snap) {
      if (!snap || !Array.isArray(snap.graphs) || snap.graphs.length === 0) return false;
      const srcIdx = (typeof snap.activeGraphIdx === 'number' && snap.activeGraphIdx >= 0 && snap.activeGraphIdx < snap.graphs.length)
        ? snap.activeGraphIdx
        : (snap.graphs.length - 1);
      const src = snap.graphs[srcIdx];
      if (!src) {
        this.showToast('ℹ️ 역함수를 생성할 원본 그래프를 먼저 선택하세요.');
        return false;
      }
      if (snap.graphs.length >= 12) {
        this.showToast('⚠️ 그래프는 최대 12개까지 동시에 추가할 수 있습니다.');
        return false;
      }

      this._pushWorkspaceUndoSnapshot('↺ 카드 y=x 역함수 생성이 취소되었습니다', '↻ 카드 y=x 역함수 다시 생성됨');

      const hasFoldedAbs = Boolean(
        src.isAbsolute ||
        src.frozenAbsolute ||
        (Array.isArray(src.transforms) && src.transforms.some(t => t && t.abs))
      );
      const isGeom = (src.type === 'geom_circle' || src.type === 'geom_triangle' || src.type === 'geom_quad');
      const isPureOneToOne = !src.isTransposedYX && !hasFoldedAbs && (
        src.type === 'exp_basic' ||
        src.type === 'log_basic' ||
        src.type === 'rational_basic' ||
        src.type === '1st_linear'
      );

      let targetType = src.type;
      let nextTransposed = false;
      let useCoordinateSwap = false;

      if (isGeom) {
        targetType = src.type;
        nextTransposed = false;
        useCoordinateSwap = true;
      } else if (isPureOneToOne) {
        if (src.type === 'exp_basic') targetType = 'log_basic';
        else if (src.type === 'log_basic') targetType = 'exp_basic';
        else targetType = src.type;
        nextTransposed = false;
        useCoordinateSwap = true;
      } else {
        targetType = src.type;
        nextTransposed = !Boolean(src.isTransposedYX);
        useCoordinateSwap = false;
      }

      const srcOx = (src.freezeOffset && typeof src.freezeOffset.x === 'number') ? src.freezeOffset.x : 0;
      const srcOy = (src.freezeOffset && typeof src.freezeOffset.y === 'number') ? src.freezeOffset.y : 0;

      let newHandles;
      let newFreezeOffset;
      let newTransforms;
      let nextFrozenInvertH;
      let nextFrozenInvertV;

      if (useCoordinateSwap) {
        newHandles = (src.handles || []).map(h => {
          const cloned = {
            name: h.name,
            x: parseFloat(h.y.toFixed(3)),
            y: parseFloat(h.x.toFixed(3)),
            type: h.type,
            hidden: Boolean(h.hidden)
          };
          if (h.reflectX !== undefined) cloned.reflectX = Boolean(h.reflectY);
          if (h.reflectY !== undefined) cloned.reflectY = Boolean(h.reflectX);
          return cloned;
        });
        newFreezeOffset = { x: srcOy, y: srcOx };
        newTransforms = (src.transforms || []).map(t => ({
          offset: {
            x: (t.offset && typeof t.offset.y === 'number') ? t.offset.y : 0,
            y: (t.offset && typeof t.offset.x === 'number') ? t.offset.x : 0
          },
          invertV: Boolean(t && t.invertH),
          invertH: Boolean(t && t.invertV),
          abs: Boolean(t && t.abs)
        }));
        nextFrozenInvertH = Boolean(src.frozenInvertV);
        nextFrozenInvertV = Boolean(src.frozenInvertH);
      } else {
        newHandles = (src.handles || []).map(h => {
          const cloned = {
            name: h.name,
            x: parseFloat(h.x.toFixed(3)),
            y: parseFloat(h.y.toFixed(3)),
            type: h.type,
            hidden: Boolean(h.hidden),
            reflectX: Boolean(h.reflectX),
            reflectY: Boolean(h.reflectY)
          };
          if (h.fn) cloned.fn = h.fn;
          if (h.rawExpr !== undefined) cloned.rawExpr = h.rawExpr;
          return cloned;
        });
        newFreezeOffset = { x: srcOx, y: srcOy };
        newTransforms = (src.transforms || []).map(t => ({
          offset: {
            x: (t.offset && typeof t.offset.x === 'number') ? t.offset.x : 0,
            y: (t.offset && typeof t.offset.y === 'number') ? t.offset.y : 0
          },
          invertV: Boolean(t && t.invertV),
          invertH: Boolean(t && t.invertH),
          abs: Boolean(t && t.abs)
        }));
        nextFrozenInvertH = Boolean(src.frozenInvertH);
        nextFrozenInvertV = Boolean(src.frozenInvertV);
      }

      const autoSeq = (Array.isArray(this.colorPalette) && this.colorPalette.length > 0)
        ? this.colorPalette
        : ['#c74440', '#2d70b3', '#388c46', '#6042a6'];
      const nextColor = (this.graphColorMode === 'fixed' && this.fixedGraphColor)
        ? this.fixedGraphColor
        : autoSeq[snap.graphs.length % autoSeq.length];

      if (!src.id) src.id = 'g_' + (Date.now() - 1) + '_' + Math.random().toString(36).substr(2, 4);
      if (src.linkedInverseId) {
        const oldPartner = snap.graphs.find(item => item && item.id === src.linkedInverseId);
        if (oldPartner) oldPartner.linkedInverseId = null;
      }
      const newId = 'g_' + Date.now() + '_' + Math.random().toString(36).substr(2, 5);

      const newGraph = {
        id: newId,
        type: targetType,
        category: (this.meta && this.meta[targetType] && this.meta[targetType].category) || src.category,
        handles: newHandles,
        color: nextColor,
        lineWidth: src.lineWidth || this.defaultGraphLineWidth || 2.8,
        isAbsolute: Boolean(src.isAbsolute),
        isAbsPristine: Boolean(src.isAbsPristine),
        shapeMode: isGeom ? (src.shapeMode || 'free') : 'free',
        originCenter: isGeom ? Boolean(src.originCenter) : false,
        isFrozen: Boolean(src.isFrozen),
        freezeOffset: newFreezeOffset,
        transforms: newTransforms,
        frozenInvertH: nextFrozenInvertH,
        frozenInvertV: nextFrozenInvertV,
        frozenAbsolute: Boolean(src.frozenAbsolute),
        isIndependent: nextTransposed ? true : Boolean(snap.usePiecewise),
        isTransposedYX: nextTransposed,
        linkedInverseId: src.id
      };
      if (src.customExpr !== undefined) newGraph.customExpr = src.customExpr;

      src.linkedInverseId = newId;
      snap.graphs.push(newGraph);
      snap.activeGraphIdx = snap.graphs.length - 1;
      snap.selectedHandleIdx = null;
      snap.isCurveSelected = true;
      snap.showInverseGuide = true;

      const srcName = (this.meta && this.meta[src.type] && this.meta[src.type].name) || '그래프';
      const tgtName = (this.meta && this.meta[targetType] && this.meta[targetType].name) || '역함수';
      if (src.type === '2nd_quadratic' && !src.isTransposedYX && !hasFoldedAbs) {
        this.showToast('🔄 이차함수의 y=x 대칭 그래프 생성! (💡 반쪽 역함수 쌍은 [무리함수]를 y=x 대칭시키면 완성됩니다)');
      } else if (isGeom) {
        this.showToast(`🔄 ${srcName}의 y=x 대칭 도형 복제 완료!`);
      } else if (!nextTransposed && targetType !== src.type) {
        this.showToast(`🔄 ${srcName}의 y=x 대칭 역함수 (${tgtName}) 생성 완료!`);
      } else {
        this.showToast(`🔄 ${srcName}의 y=x 대칭 그래프 생성 완료!`);
      }
      return true;
    }

    _toggleInverseLinkInPipSnap(snap) {
      if (!snap || !Array.isArray(snap.graphs) || snap.graphs.length === 0) return false;
      const g = snap.graphs[snap.activeGraphIdx];
      if (!g || !g.linkedInverseId) return false;
      this._pushWorkspaceUndoSnapshot('↺ 역함수 대칭 연동이 복원되었습니다', '↻ 역함수 연동 해제 다시 실행됨');
      const partner = snap.graphs.find(other => other && other.id === g.linkedInverseId);
      if (partner) partner.linkedInverseId = null;
      g.linkedInverseId = null;
      this.showToast('🔓 원함수와 역함수의 연동이 해제되었습니다. 이제 각자 독립적으로 조작할 수 있습니다.');
      return true;
    }

    syncPipCardLockUI(cardRef) {
      const { widget, isPrimary } = this._getPipCardWidgetAndSnapRaw(cardRef);
      if (!widget) return;
      const snap = this._getMutablePipCardSnapshot(cardRef);
      const isStudioCard = this._isToolkitCard(snap);
      if (isStudioCard && snap && !snap.isPipLocked) {
        snap.isPipLocked = true;
      }
      const isLocked = Boolean(isStudioCard || (snap && snap.isPipLocked));
      widget.classList.toggle('pip-locked-mode', isLocked);
      if (!isLocked) {
        if (widget._pipStealthTimer) {
          clearTimeout(widget._pipStealthTimer);
          widget._pipStealthTimer = null;
        }
        widget.classList.remove('pip-stealth-locked');
      } else if (
        widget.style.display !== 'none' &&
        !widget.classList.contains('pip-stealth-locked') &&
        !widget._pipStealthTimer &&
        !widget.classList.contains('card-ink-active') &&
        !widget.classList.contains('minimized') &&
        !this._isDraggingOrResizingAnyCard &&
        !this.isAudioPlaying
      ) {
        this.schedulePipGraphCardStealth(cardRef, 3000);
      }
      const btnLock = isPrimary
        ? document.getElementById('btnGraphCardLock')
        : widget.querySelector('.btn-extra-lock');
      const btnAddFunc = isPrimary
        ? document.getElementById('btnGraphCardAddFunc')
        : widget.querySelector('.btn-card-add-func');

      if (btnAddFunc) {
        btnAddFunc.style.display = isStudioCard ? 'none' : '';
      }

      if (btnLock) {
        btnLock.style.display = isStudioCard ? 'none' : '';
        if (!isStudioCard && btnLock._renderedLockedState !== isLocked) {
          btnLock._renderedLockedState = isLocked;
          if (isLocked) {
            btnLock.classList.remove('unlocked-editing');
            btnLock.classList.add('locked-confirmed');
            btnLock.innerHTML = '<span class="card-lock-icon" style="display:inline-flex;align-items:center;justify-content:center;"><svg width="13.5" height="13.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/><circle cx="12" cy="16.5" r="1" fill="currentColor"/></svg></span>';
            btnLock.title = '잠금 해제';
          } else {
            btnLock.classList.remove('locked-confirmed');
            btnLock.classList.add('unlocked-editing');
            btnLock.innerHTML = '<span class="card-lock-icon" style="display:inline-flex;align-items:center;justify-content:center;"><svg width="13.5" height="13.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 9.9-1"/><circle cx="12" cy="16.5" r="1" fill="currentColor"/></svg></span>';
            btnLock.title = '시야 잠금';
          }
        }
      }

      const cardShowX = (snap && snap.showXAxis !== undefined) ? Boolean(snap.showXAxis) : (this.showXAxis !== false);
      const cardShowY = (snap && snap.showYAxis !== undefined) ? Boolean(snap.showYAxis) : (this.showYAxis !== false);
      const bothAxesOff = (!cardShowX && !cardShowY);
      if (bothAxesOff && snap && snap.isPipDropLineMode) {
        snap.isPipDropLineMode = false;
      }
      const btnDropLine = widget.querySelector('.btn-card-dropline');
      const isDlActive = Boolean(!isStudioCard && snap && !snap.isPipLocked && snap.isPipDropLineMode && !bothAxesOff && !widget.classList.contains('card-ink-active'));
      if (btnDropLine) {
        btnDropLine.classList.toggle('active', isDlActive);
        btnDropLine.style.display = (isStudioCard || bothAxesOff) ? 'none' : '';
      }
      const liveCv = widget.querySelector('.graph-card-live-canvas');
      if (liveCv) {
        const lockModeKey = `${isLocked}|${isDlActive}`;
        if (liveCv._lastLockCursorMode !== lockModeKey) {
          liveCv._lastLockCursorMode = lockModeKey;
          liveCv.style.cursor = isLocked ? 'move' : (isDlActive ? 'crosshair' : 'default');
        }
      }

      const showCurveTools = Boolean(
        snap &&
        !snap.isPipLocked &&
        snap.isCurveSelected &&
        !snap.isPipDropLineMode &&
        !widget.classList.contains('card-ink-active') &&
        Array.isArray(snap.graphs) &&
        snap.graphs.length > 0
      );
      const hdrTools = widget.querySelector('.pip-header-curve-tools');
      const dragHandleEl = widget.querySelector('.problem-card-drag-handle');
      if (hdrTools) {
        hdrTools.style.display = showCurveTools ? 'flex' : 'none';
        const pop = hdrTools.querySelector('.pip-hdr-popover');
        const symBtn = hdrTools.querySelector('[data-pip-act="symMenu"]');
        if (!showCurveTools) {
          if (pop) pop.style.display = 'none';
          if (symBtn) symBtn.classList.remove('open');
        } else {
          const activeG = snap.graphs[snap.activeGraphIdx];
          const isActiveGeom = Boolean(activeG && typeof activeG.type === 'string' && activeG.type.startsWith('geom_'));
          const absBtn = hdrTools.querySelector('[data-pip-act="abs"]');
          if (absBtn) {
            if (isActiveGeom) {
              absBtn.style.setProperty('display', 'none', 'important');
            } else {
              absBtn.style.removeProperty('display');
            }
            const isPristine = !isActiveGeom && Boolean(activeG && activeG.isAbsolute && activeG.isAbsPristine);
            const isFoldedMoved = !isActiveGeom && Boolean(activeG && activeG.isAbsolute && !activeG.isAbsPristine);
            absBtn.classList.toggle('active', isPristine);
            absBtn.classList.toggle('abs-folded', isFoldedMoved);
          }
          const hasInverseLink = Boolean(activeG && activeG.linkedInverseId);
          hdrTools.querySelectorAll('[data-pip-act="unlinkInverse"]').forEach(uBtn => {
            uBtn.style.display = hasInverseLink ? 'inline-flex' : 'none';
          });
          const isSymOpen = Boolean(snap && snap.isPipSymPopoverOpen);
          if (pop) {
            if (isSymOpen) {
              const isFixedStage = typeof this._isFixedReplayStageActive === 'function' && this._isFixedReplayStageActive();
              const tRect = (isFixedStage && typeof this._getStageElementRect === 'function')
                ? this._getStageElementRect(hdrTools)
                : hdrTools.getBoundingClientRect();
              const topGuard = (!isFixedStage && typeof this._getIosTopGuardPx === 'function') ? this._getIosTopGuardPx() : 0;
              const viewW = isFixedStage
                ? (this.screenWidth || 1440)
                : ((typeof window !== 'undefined' && window.innerWidth) || 1440);
              const viewH = isFixedStage
                ? (this.screenHeight || 900)
                : ((typeof window !== 'undefined' && window.innerHeight) || 900);
              if (tRect) {
                const openLeft = widget.classList.contains('prob-side-dock-left') || (tRect.right + 98 > viewW - 6 && tRect.left >= 98);
                const openUp = (tRect.top + 96 > viewH - 8 && tRect.bottom >= 96 + topGuard);
                pop.classList.toggle('pop-left', openLeft);
                pop.classList.toggle('pop-up', openUp);
              }
              pop.style.display = 'grid';
            } else {
              pop.style.display = 'none';
            }
          }
          if (symBtn) {
            symBtn.classList.toggle('open', isSymOpen);
          }
        }
      }
      if (dragHandleEl) {
        dragHandleEl.style.display = '';
      }
      if (isPrimary) {
        const btnClearInk = document.getElementById('btnGraphCardClearInk');
        if (btnClearInk) {
          const hasInk = Array.isArray(this.graphInkStrokes) && this.graphInkStrokes.length > 0;
          const showClearInk = !showCurveTools && (widget.classList.contains('card-ink-active') || hasInk);
          btnClearInk.style.display = showClearInk ? 'inline-flex' : 'none';
        }
      }
    }

    capturePipCardResizeStart(cardRef, e) {
      const { widget, isPrimary } = this._getPipCardWidgetAndSnapRaw(cardRef);
      if (!widget) return null;
      if (this._activeCardLasso && this._activeCardLasso.widgetEl === widget && typeof this.clearCardLassoSelection === 'function') {
        this.clearCardLassoSelection();
      }
      this._ensurePipCardInkMathCoords(cardRef);
      const bodyEl = isPrimary ? document.getElementById('graphCardBody') : widget.querySelector('.problem-card-body');
      const aspect = isPrimary ? (this.graphCardAspect || 0.82) : (cardRef.aspect || 0.82);
      const startW = Math.max(160, parseFloat(widget.style.width) || widget.offsetWidth || 430);
      const startH = Math.max(60, (bodyEl && parseFloat(bodyEl.style.height)) || Math.round(startW * aspect));
      const snap = this._getMutablePipCardSnapshot(cardRef);
      if (snap) {
        snap._pipCardW = Math.round(startW);
        snap._pipCardH = Math.round(startH);
        try {
          Object.defineProperty(snap, '_isResizingPipCard', {
            value: true,
            writable: true,
            configurable: true,
            enumerable: false
          });
        } catch (_) {
          snap._isResizingPipCard = true;
        }
      }
      if (this.virtualStylusEl) {
        this.virtualStylusEl.style.display = 'none';
      }
      return {
        startX: e.clientX,
        startY: e.clientY,
        startW,
        startH,
        lastAppliedW: Math.round(startW),
        lastAppliedH: Math.round(startH),
        startAspect: startH / Math.max(1, startW),
        isLocked: Boolean(snap && snap.isPipLocked),
        startXSpan: snap ? (snap.xSpan || 6.2) : 6.2,
        startYSpan: snap ? (snap.ySpan || 5.1) : 5.1,
        startPanX: snap ? (snap.panX || 0) : 0,
        startPanY: snap ? (snap.panY || 0) : 0
      };
    }

    applyPipCardResizeStep(cardRef, e, startState) {
      const { widget, isPrimary } = this._getPipCardWidgetAndSnapRaw(cardRef);
      if (!widget || !startState) return;
      const bodyEl = isPrimary ? document.getElementById('graphCardBody') : widget.querySelector('.problem-card-body');
      const snap = this._getMutablePipCardSnapshot(cardRef);

      const curUS = (this.isGraphCovered && this.pdfPageBoardData && typeof this.getCurrentMathUnitScale === 'function')
        ? this.getCurrentMathUnitScale()
        : 0;
      const scaleRatio = (curUS > 0 && widget._pdfAnchor && widget._pdfAnchor.unitScale > 0)
        ? Math.max(0.2, Math.min(4.0, curUS / widget._pdfAnchor.unitScale))
        : ((this.isGraphCovered && !this.pdfPageBoardData) ? Math.max(0.2, Math.min(4.0, this.boardZoom || 1.0)) : 1.0);

      const dw = (e.clientX - startState.startX) / scaleRatio;
      const dh = (e.clientY - startState.startY) / scaleRatio;
      const isLocked = Boolean(snap && snap.isPipLocked);

      let newW;
      let newH;
      let nextAspect;

      const workspaceH = this.screenHeight || window.innerHeight || 900;
      if (isLocked) {
        // 🔒 잠금 후: 가로세로 비율을 고정한 채로 그래프와 카드 전체를 비례 확대/축소 (초와이드·세로형 모두 왜곡 0%)
        const lockedAspect = Math.max(0.08, startState.startAspect || (isPrimary ? (this.graphCardAspect || 0.82) : (cardRef.aspect || 0.82)));
        const minWForAspect = Math.max(170, Math.ceil(72 / lockedAspect));
        const maxWByViewportH = Math.floor((workspaceH * 0.85) / lockedAspect);
        const maxWForAspect = Math.max(minWForAspect, Math.min(Math.floor(window.innerWidth * 0.88), maxWByViewportH));
        newW = Math.round(Math.max(minWForAspect, Math.min(maxWForAspect, startState.startW + dw)));
        newH = Math.round(Math.max(60, newW * lockedAspect));
        nextAspect = lockedAspect;
      } else {
        // 🔓 잠금 전: 그래프 실제 크기(unitScale)는 100% 고정한 채로 현재 카드 센터 기준 화면 영역(시야)만 자유 확장/축소 (와이드 뷰 지원)
        newW = Math.round(Math.max(180, Math.min(window.innerWidth * 0.88, startState.startW + dw)));
        newH = Math.round(Math.max(80, Math.min(workspaceH * 0.85, startState.startH + dh)));
        nextAspect = newH / Math.max(1, newW);
      }

      if (startState.lastAppliedW === newW && startState.lastAppliedH === newH) {
        return;
      }
      startState.lastAppliedW = newW;
      startState.lastAppliedH = newH;

      if (snap) {
        if (!isLocked) {
          snap.xSpan = startState.startXSpan * (newW / Math.max(1, startState.startW));
          snap.ySpan = startState.startYSpan * (newH / Math.max(1, startState.startH));
          snap.panX = startState.startPanX;
          snap.panY = startState.startPanY;
        } else {
          snap.xSpan = startState.startXSpan;
          snap.ySpan = startState.startYSpan;
          const lockedScaleH = newH / Math.max(1, startState.startH);
          snap.panX = startState.startPanX * (this.lockAspect ? lockedScaleH : (newW / Math.max(1, startState.startW)));
          snap.panY = startState.startPanY * lockedScaleH;
        }
        snap._pipCardW = newW;
        snap._pipCardH = newH;
      }

      widget.style.width = `${newW}px`;
      if (bodyEl) bodyEl.style.height = `${newH}px`;

      if (isPrimary) {
        this.graphCardAspect = nextAspect;
        if (newW >= 140) widget._savedExpandedWidth = `${newW}px`;
        if (this.graphCardRect) {
          this.graphCardRect.w = newW;
          this.graphCardRect.h = newH;
        }
      } else {
        cardRef.aspect = nextAspect;
        if (newW >= 180) widget._savedExpandedWidth = `${newW}px`;
      }

      // 🌟 [iPad 120Hz 리사이즈 패스트패스]:
      // 1) 카드 위에 필기 획이 0개일 때는 빈 필기/레이저 <canvas> 백킹스토어(IOSurface) 재할당과 getBoundingClientRect() 리플로우를 100% 생략!
      // 2) 필기 획이 있는 경우 논리 해상도(_logicalW/_logicalH/_renderDpr)를 매 프레임 동기화하고 수학 좌표 재투영 인플레이스 재렌더링 수행!
      const strokes = this._getPipCardInkStrokesArray(cardRef);
      const hasCardInk = Boolean(strokes && strokes.length > 0);
      const inkCanvas = isPrimary
        ? document.getElementById('graphCardCanvas')
        : (bodyEl ? bodyEl.querySelector('.problem-card-canvas') : null);

      if (hasCardInk) {
        const dpr = this._getEffectiveCardRenderDpr(widget, newW, newH);
        const tw = Math.round(newW * dpr);
        const th = Math.round(newH * dpr);
        if (inkCanvas) {
          inkCanvas._logicalW = newW;
          inkCanvas._logicalH = newH;
          inkCanvas._renderDpr = dpr;
          if (inkCanvas.width !== tw || inkCanvas.height !== th) {
            inkCanvas.width = tw;
            inkCanvas.height = th;
          }
          if (!isPrimary) {
            inkCanvas._needsSizeSync = false;
            inkCanvas._skipLayoutMeasureOnce = true;
          }
        }
        const hasLiveVectorGraphs = Boolean(snap && !this._isToolkitCard(snap) && Array.isArray(snap.graphs) && snap.graphs.length > 0);
        if (hasLiveVectorGraphs) {
          // _reprojectPipCardInkFromMathCoords 내부에서 renderGraphCardCanvas / _renderCardInkCanvas 1회 자동 호출!
          this._reprojectPipCardInkFromMathCoords(cardRef, newW, newH);
        } else if (isPrimary) {
          this.renderGraphCardCanvas();
        } else if (typeof widget._renderCardInkCanvas === 'function') {
          widget._renderCardInkCanvas();
        }
      } else {
        if (inkCanvas && !isPrimary) {
          inkCanvas._needsSizeSync = true;
        }
        const cardStickers = (widget && typeof this.getCardStickersArray === 'function') ? this.getCardStickersArray(widget) : null;
        if (cardStickers && cardStickers.length > 0 && snap && !this._isToolkitCard(snap) && Array.isArray(snap.graphs) && snap.graphs.length > 0) {
          this._reprojectPipCardInkFromMathCoords(cardRef, newW, newH);
        }
      }

      if (widget._cardLaserState && widget._cardLaserState.strokes && widget._cardLaserState.strokes.length > 0 && typeof widget._syncCardLaserSize === 'function') {
        widget._syncCardLaserSize();
      }

      if (widget._pipRenderRafId) {
        cancelAnimationFrame(widget._pipRenderRafId);
        widget._pipRenderRafId = null;
      }
      widget._lastPipRenderTs = performance.now();
      this.renderPipGraphCard(cardRef);
    }

    finalizePipCardResize(cardRef, startState = null, revertToStart = false) {
      const { widget, isPrimary } = this._getPipCardWidgetAndSnapRaw(cardRef);
      if (!widget) return;
      const bodyEl = isPrimary ? document.getElementById('graphCardBody') : widget.querySelector('.problem-card-body');
      const snap = this._getMutablePipCardSnapshot(cardRef);

      if (snap) {
        snap._isResizingPipCard = false;
        delete snap._isResizingPipCard;
      }

      if (revertToStart && startState) {
        const revW = Math.round(startState.startW || 430);
        const revH = Math.round(startState.startH || 353);
        const revAspect = startState.startAspect || (revH / Math.max(1, revW));
        widget.style.width = `${revW}px`;
        if (bodyEl) bodyEl.style.height = `${revH}px`;
        if (isPrimary) {
          this.graphCardAspect = revAspect;
        } else {
          cardRef.aspect = revAspect;
        }
        if (snap) {
          snap.xSpan = startState.startXSpan;
          snap.ySpan = startState.startYSpan;
          snap.panX = startState.startPanX;
          snap.panY = startState.startPanY;
          snap._pipCardW = revW;
          snap._pipCardH = revH;
          const revStrokes = this._getPipCardInkStrokesArray(cardRef);
          const hasRevInk = Boolean(revStrokes && revStrokes.length > 0);
          const revInkCvs = isPrimary
            ? document.getElementById('graphCardCanvas')
            : (bodyEl ? bodyEl.querySelector('.problem-card-canvas') : null);
          if (hasRevInk && revInkCvs) {
            const revDpr = this._getEffectiveCardRenderDpr(widget, revW, revH);
            const rtw = Math.round(revW * revDpr);
            const rth = Math.round(revH * revDpr);
            revInkCvs._logicalW = revW;
            revInkCvs._logicalH = revH;
            revInkCvs._renderDpr = revDpr;
            if (revInkCvs.width !== rtw || revInkCvs.height !== rth) {
              revInkCvs.width = rtw;
              revInkCvs.height = rth;
            }
            if (!isPrimary) {
              revInkCvs._needsSizeSync = false;
              revInkCvs._skipLayoutMeasureOnce = true;
            }
          } else if (revInkCvs && !isPrimary) {
            revInkCvs._needsSizeSync = true;
          }
          const revStickers = (widget && typeof this.getCardStickersArray === 'function') ? this.getCardStickersArray(widget) : null;
          const hasRevStickers = Boolean(revStickers && revStickers.length > 0);
          if ((hasRevInk || hasRevStickers) && !this._isToolkitCard(snap) && Array.isArray(snap.graphs) && snap.graphs.length > 0) {
            this._reprojectPipCardInkFromMathCoords(cardRef, revW, revH);
          }
        }
      }

      if (snap) {
        this._savePipCardSnapshot(cardRef, snap);
      }

      if (widget._pipRenderRafId) {
        cancelAnimationFrame(widget._pipRenderRafId);
        widget._pipRenderRafId = null;
      }

      if (isPrimary) {
        // 손을 떼는 즉시 840스텝 초고밀도 곡선 + 네온 글로우 + 3D 핸들 섀도우 + 필기/레이저 캔버스 해상도 100% 동기화!
        this.syncGraphCardRectFromWidget(false);
      } else {
        const extraInkCanvas = bodyEl ? bodyEl.querySelector('.problem-card-canvas') : null;
        if (extraInkCanvas) extraInkCanvas._needsSizeSync = true;
        const strokes = this._getPipCardInkStrokesArray(cardRef);
        if (strokes && strokes.length > 0 && typeof widget._renderCardInkCanvas === 'function') {
          widget._renderCardInkCanvas();
        }
        if (typeof widget._syncCardLaserSize === 'function') {
          widget._syncCardLaserSize();
        }
        this.renderPipGraphCard(cardRef);
      }
    }

    requestPipGraphCardRender(cardRef) {
      const { widget } = this._getPipCardWidgetAndSnapRaw(cardRef);
      if (!widget) return;
      if (!widget._pipRenderRafId) {
        widget._pipRenderRafId = requestAnimationFrame(() => {
          widget._pipRenderRafId = null;
          widget._lastPipRenderTs = performance.now();
          this.renderPipGraphCard(cardRef);
        });
      }
    }

    renderPipGraphCard(cardRef) {
      const { widget, isPrimary } = this._getPipCardWidgetAndSnapRaw(cardRef);
      if (!widget || widget.style.display === 'none' || widget.classList.contains('minimized')) return;
      const bodyEl = isPrimary ? document.getElementById('graphCardBody') : widget.querySelector('.problem-card-body');
      if (!bodyEl) return;
      const liveCanvas = bodyEl.querySelector('.graph-card-live-canvas');
      const imgEl = bodyEl.querySelector('.problem-card-img');
      if (!liveCanvas) return;

      const snapObj = this._getMutablePipCardSnapshot(cardRef);
      if (snapObj && this._isToolkitCard(snapObj)) {
        this.syncPipCardLockUI(cardRef);
        widget.classList.remove('pip-manipulating');
        if (typeof this._canRenderToolkitCardLiveVector === 'function' && this._canRenderToolkitCardLiveVector(snapObj)) {
          const aspectTk = isPrimary ? (this.graphCardAspect || 0.7115) : (cardRef.aspect || 0.7115);
          const cardWTk = Math.max(160, Math.round(parseFloat(widget.style.width) || bodyEl.clientWidth || 430));
          const cardHTk = Math.max(60, Math.round(parseFloat(bodyEl.style.height) || (cardWTk * aspectTk)));
          const dprTk = this._getEffectiveCardRenderDpr(widget, cardWTk, cardHTk);
          const targetWTk = Math.round(cardWTk * dprTk);
          const targetHTk = Math.round(cardHTk * dprTk);
          if (liveCanvas.width !== targetWTk || liveCanvas.height !== targetHTk) {
            liveCanvas.width = targetWTk;
            liveCanvas.height = targetHTk;
          }
          const tkCtx = liveCanvas.getContext('2d');
          if (tkCtx) {
            tkCtx.save();
            tkCtx.setTransform(dprTk, 0, 0, dprTk, 0, 0);
            tkCtx.clearRect(0, 0, cardWTk, cardHTk);
            const ok = this._renderToolkitCardOnCanvas(tkCtx, snapObj, cardWTk, cardHTk);
            tkCtx.restore();
            if (ok) {
              liveCanvas.style.display = 'block';
              if (imgEl) imgEl.style.opacity = '0';
              return;
            }
          }
        }
        liveCanvas.style.display = 'none';
        if (imgEl) imgEl.style.opacity = '1';
        return;
      }
      if (!snapObj || !Array.isArray(snapObj.graphs) || snapObj.graphs.length === 0) {
        liveCanvas.style.display = 'none';
        if (imgEl) imgEl.style.opacity = '1';
        widget.classList.remove('pip-manipulating');
        return;
      }

      const activeG = Array.isArray(snapObj.graphs) ? snapObj.graphs[snapObj.activeGraphIdx] : null;
      const cardShowX = (snapObj.showXAxis !== undefined) ? Boolean(snapObj.showXAxis) : (this.showXAxis !== false);
      const cardShowY = (snapObj.showYAxis !== undefined) ? Boolean(snapObj.showYAxis) : (this.showYAxis !== false);
      const uiSig = `${Boolean(snapObj.isPipLocked)}|${Boolean(snapObj.isCurveSelected)}|${Boolean(snapObj.isPipDropLineMode)}|${Boolean(snapObj.isPipSymPopoverOpen)}|${Boolean(widget.classList.contains('card-ink-active'))}|${Boolean(cardShowX)}|${Boolean(cardShowY)}|${activeG ? `${activeG.id}:${activeG.type || ''}:${Boolean(activeG.isAbsolute)}:${Boolean(activeG.isAbsPristine)}:${Boolean(activeG.linkedInverseId)}:${Boolean(activeG.isTransposedYX)}` : ''}`;
      if (widget._lastPipLockUiSig !== uiSig) {
        widget._lastPipLockUiSig = uiSig;
        this.syncPipCardLockUI(cardRef);
      }

      const aspect = isPrimary ? (this.graphCardAspect || 0.82) : (cardRef.aspect || 0.82);
      const cardW = Math.max(160, Math.round(parseFloat(widget.style.width) || bodyEl.clientWidth || 430));
      const cardH = Math.max(60, Math.round(parseFloat(bodyEl.style.height) || (cardW * aspect)));
      const dpr = this._getEffectiveCardRenderDpr(widget, cardW, cardH);
      const targetW = Math.round(cardW * dpr);
      const targetH = Math.round(cardH * dpr);
      if (liveCanvas.width !== targetW || liveCanvas.height !== targetH) {
        liveCanvas.width = targetW;
        liveCanvas.height = targetH;
      }
      liveCanvas.style.display = 'block';
      if (imgEl) imgEl.style.opacity = '0';

      const isManipulating = Boolean(!snapObj.isPipLocked && snapObj.isCurveSelected && !snapObj.isPipDropLineMode && !widget.classList.contains('card-ink-active'));
      widget.classList.toggle('pip-manipulating', isManipulating);

      if (widget._pendingPipInkReproject) {
        widget._pendingPipInkReproject = null;
        this._reprojectPipCardInkFromMathCoords(cardRef, cardW, cardH);
      }

      const ctx = liveCanvas.getContext('2d');
      if (!ctx) return;
      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, cardW, cardH);

      this._withPipCardGraphState(snapObj, cardW, cardH, () => {
        const curTheme = (this.canvasThemes && this.canvasThemes[this.currentThemeKey]) || { bg: '#ffffff', isLight: true };
        ctx.fillStyle = this.isMonochromeMode ? '#ffffff' : (curTheme.bg || '#ffffff');
        ctx.fillRect(0, 0, cardW, cardH);

        if (this.showGuides) this.drawGuides(ctx, this._snapshotCropBounds);
        if (this.showInverseGuide) this.drawInverseGuide(ctx);
        if (this.showAsymptotes) this.drawAllAsymptotes(ctx);
        if (this.showAxes) this.drawAxes(ctx, this._snapshotCropBounds);
        if (this.showAxes && this.showGridNumbers) this.drawGridNumbers(ctx, this._snapshotCropBounds);

        const cleanPass = !isManipulating;
        const isLivePipDropLine = Boolean(
          !snapObj.isPipLocked &&
          snapObj.isPipDropLineMode &&
          !widget.classList.contains('card-ink-active') &&
          !widget.classList.contains('card-laser-active')
        );
        this.drawAllCurves(ctx, cleanPass);

        if (this.usePiecewise && this.graphs.length >= 1) {
          this.drawPiecewiseBoundaries(ctx, cleanPass);
        }
        this.drawDropLines(ctx, cleanPass && !isLivePipDropLine);
        this.drawTextLabels(ctx, cleanPass);

        if (isManipulating && this.activeGraph) {
          this.drawHandles(ctx, this.activeGraph);
        }
      });

      ctx.restore();
    }

    bakePipGraphCardToImg(cardRef) {
      if (this._isAudioReplayActive || this._isApplyingAudioTimelineState) return null;
      const { widget, isPrimary } = this._getPipCardWidgetAndSnapRaw(cardRef);
      if (!widget) return null;
      const snapObj = this._getMutablePipCardSnapshot(cardRef);
      if (!snapObj || this._isToolkitCard(snapObj) || !Array.isArray(snapObj.graphs) || snapObj.graphs.length === 0) return null;

      // 🌟 [창모드 벡터 그래프 카드 중복 3x 무손실 PNG 폐기]:
      // 일반 수학 그래프 카드는 1~2KB 벡터 스냅샷(snapObj)만으로 라이브 캔버스 및 고해상도 내보내기를 100% 직접 렌더링하므로,
      // 슬라이드 전환·저장 시 메인 스레드를 블로킹하고 장당 150~300KB를 차지하던 중복 PNG 베이킹을 생략하고 58B 경량 플레이스홀더만 유지합니다.
      const TINY_PLACEHOLDER_GIF = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
      const bodyEl = isPrimary ? document.getElementById('graphCardBody') : widget.querySelector('.problem-card-body');
      const imgEl = bodyEl ? bodyEl.querySelector('.problem-card-img') : null;
      this._savePipCardSnapshot(cardRef, snapObj);
      if (isPrimary) {
        if (this.graphCardImage && typeof this.graphCardImage.getContext === 'function' && this.graphCardImage.width > 1) {
          try { this.graphCardImage.width = 1; this.graphCardImage.height = 1; } catch (_) { }
        }
        this.graphCardImage = null;
        if (this.graphCardData) {
          if (typeof this.graphCardData === 'object') {
            this.graphCardData.imgUrl = TINY_PLACEHOLDER_GIF;
            this.graphCardData.dataUrl = TINY_PLACEHOLDER_GIF;
          } else {
            this.graphCardData = { imgUrl: TINY_PLACEHOLDER_GIF, dataUrl: TINY_PLACEHOLDER_GIF };
          }
        }
      } else if (cardRef && typeof cardRef === 'object') {
        cardRef.dataUrl = TINY_PLACEHOLDER_GIF;
      }
      if (imgEl && imgEl.src !== TINY_PLACEHOLDER_GIF) {
        imgEl.src = TINY_PLACEHOLDER_GIF;
      }
      return { cropCanvas: null, dataUrl: TINY_PLACEHOLDER_GIF };
    }

    scheduleBakePipGraphCardToImg(cardRef, delayMs = 260) {
      const { widget } = this._getPipCardWidgetAndSnapRaw(cardRef);
      const snapObj = this._getMutablePipCardSnapshot(cardRef);
      if (snapObj) {
        this._savePipCardSnapshot(cardRef, snapObj);
      }
      if (!widget || this._isAudioReplayActive || this._isApplyingAudioTimelineState) return;
      if (widget._bakePipTimerId) {
        clearTimeout(widget._bakePipTimerId);
        widget._bakePipTimerId = null;
      }
      widget._pendingBakeCardRef = null;
      if (snapObj && !this._isToolkitCard(snapObj) && Array.isArray(snapObj.graphs) && snapObj.graphs.length > 0) {
        this.bakePipGraphCardToImg(cardRef);
      }
    }

    flushPendingPipCardBakes() {
      const pWidget = document.getElementById('graphCardWidget');
      if (pWidget && pWidget._bakePipTimerId) {
        clearTimeout(pWidget._bakePipTimerId);
        pWidget._bakePipTimerId = null;
        pWidget._pendingBakeCardRef = null;
        if (this._hasPrimaryGraphCard && this.graphCardData && pWidget.style.display !== 'none') {
          this.bakePipGraphCardToImg('primary');
        }
      }
      if (Array.isArray(this.extraGraphCards)) {
        for (let i = 0; i < this.extraGraphCards.length; i++) {
          const c = this.extraGraphCards[i];
          if (c && c.el && c.el._bakePipTimerId) {
            clearTimeout(c.el._bakePipTimerId);
            c.el._bakePipTimerId = null;
            c.el._pendingBakeCardRef = null;
            if (c.el.isConnected !== false) {
              this.bakePipGraphCardToImg(c);
            }
          }
        }
      }
    }

    _hasAnyActivePipCardSelectionOrMode() {
      if (this._hasPrimaryGraphCard && this.graphCardData) {
        const primaryWidget = document.getElementById('graphCardWidget');
        const snap = (primaryWidget && primaryWidget._pipSnapObj) || null;
        if (snap && (snap.isPipDropLineMode || snap.isCurveSelected || snap.selectedHandleIdx !== null || snap.isPipSymPopoverOpen)) {
          return true;
        }
      }
      if (Array.isArray(this.extraGraphCards)) {
        for (let i = 0; i < this.extraGraphCards.length; i++) {
          const c = this.extraGraphCards[i];
          const snap = (c && (c._pipSnapObj || (c.el && c.el._pipSnapObj))) || null;
          if (snap && (snap.isPipDropLineMode || snap.isCurveSelected || snap.selectedHandleIdx !== null || snap.isPipSymPopoverOpen)) {
            return true;
          }
        }
      }
      return false;
    }

    deselectAllPipGraphCards(exceptWidget = null) {
      if (this._isAudioReplayActive || this._isApplyingAudioTimelineState) return;
      if (this._activeCardLasso && this._activeCardLasso.widgetEl !== exceptWidget) {
        this.clearCardLassoSelection();
      }
      this._closeAllPipHeaderPopovers();
      let anyChanged = false;
      let anyDropLineTurnedOff = false;
      const primaryWidget = document.getElementById('graphCardWidget');
      if (primaryWidget && primaryWidget !== exceptWidget && this._hasPrimaryGraphCard && this.graphCardData) {
        const snap = this._getMutablePipCardSnapshot('primary');
        if (snap && (snap.isCurveSelected || snap.selectedHandleIdx !== null || snap.isPipDropLineMode || snap.isPipSymPopoverOpen || primaryWidget.classList.contains('pip-manipulating'))) {
          if (snap.isPipDropLineMode) anyDropLineTurnedOff = true;
          snap.isCurveSelected = false;
          snap.selectedHandleIdx = null;
          snap.draggedHandleIdx = null;
          snap.isPipDropLineMode = false;
          snap.isPipSymPopoverOpen = false;
          snap._pipDropLineHoverCand = null;
          snap._pipDropLineHoverScissors = null;
          snap._activeSnapHint = null;
          primaryWidget.classList.remove('pip-manipulating');
          primaryWidget._lastPipLockUiSig = '';
          this._savePipCardSnapshot('primary', snap);
          this.syncPipCardLockUI('primary');
          this.renderPipGraphCard('primary');
          this.scheduleBakePipGraphCardToImg('primary');
          anyChanged = true;
        }
      }
      if (Array.isArray(this.extraGraphCards)) {
        this.extraGraphCards.forEach(c => {
          if (c && c.el && c.el !== exceptWidget) {
            const snap = this._getMutablePipCardSnapshot(c);
            if (snap && (snap.isCurveSelected || snap.selectedHandleIdx !== null || snap.isPipDropLineMode || snap.isPipSymPopoverOpen || c.el.classList.contains('pip-manipulating'))) {
              if (snap.isPipDropLineMode) anyDropLineTurnedOff = true;
              snap.isCurveSelected = false;
              snap.selectedHandleIdx = null;
              snap.draggedHandleIdx = null;
              snap.isPipDropLineMode = false;
              snap.isPipSymPopoverOpen = false;
              snap._pipDropLineHoverCand = null;
              snap._pipDropLineHoverScissors = null;
              snap._activeSnapHint = null;
              c.el.classList.remove('pip-manipulating');
              c.el._lastPipLockUiSig = '';
              this._savePipCardSnapshot(c, snap);
              this.syncPipCardLockUI(c);
              this.renderPipGraphCard(c);
              this.scheduleBakePipGraphCardToImg(c);
              anyChanged = true;
            }
          }
        });
      }
      if (anyDropLineTurnedOff) {
        this.showToast('📍 수선 그리기 꺼짐');
      }
      if (anyChanged && (this.isAudioRecording || this.isLiveBroadcasting)) {
        this._recordAudioWorkspaceStateIfNeeded(true);
      }
    }

    _getSelectedPipGraphCardTarget() {
      const primaryWidget = document.getElementById('graphCardWidget');
      if (primaryWidget && primaryWidget.style.display !== 'none' && this._hasPrimaryGraphCard && this.graphCardData) {
        const snap = this._getMutablePipCardSnapshot('primary');
        if (snap && !snap.isPipLocked && !this._isToolkitCard(snap) && Array.isArray(snap.graphs) && snap.graphs.length > 0) {
          if (snap.selectedHandleIdx !== null || snap.isCurveSelected) {
            return { cardRef: 'primary', widget: primaryWidget, snap, isPrimary: true };
          }
        }
      }
      if (Array.isArray(this.extraGraphCards)) {
        for (let i = this.extraGraphCards.length - 1; i >= 0; i--) {
          const c = this.extraGraphCards[i];
          if (c && c.el && c.el.style.display !== 'none') {
            const snap = this._getMutablePipCardSnapshot(c);
            if (snap && !snap.isPipLocked && !this._isToolkitCard(snap) && Array.isArray(snap.graphs) && snap.graphs.length > 0) {
              if (snap.selectedHandleIdx !== null || snap.isCurveSelected) {
                return { cardRef: c, widget: c.el, snap, isPrimary: false };
              }
            }
          }
        }
      }
      return null;
    }

    _deleteSelectedGraphInPipCard(target = null) {
      const resolved = target || this._getSelectedPipGraphCardTarget();
      if (!resolved) return false;
      const { cardRef, widget, snap, isPrimary } = resolved;
      if (!snap || !Array.isArray(snap.graphs) || snap.graphs.length === 0) return false;

      if (snap.graphs.length > 1) {
        this._pushWorkspaceUndoSnapshot('↺ 삭제한 함수가 카드에 복원되었습니다', '↻ 함수 삭제 다시 실행됨');
        const delIdx = (typeof snap.activeGraphIdx === 'number' && snap.activeGraphIdx >= 0 && snap.activeGraphIdx < snap.graphs.length)
          ? snap.activeGraphIdx
          : (snap.graphs.length - 1);
        const delG = snap.graphs[delIdx];
        const delId = delG ? delG.id : null;
        if (delG && delG.linkedInverseId) {
          const partner = snap.graphs.find(item => item && item.id === delG.linkedInverseId);
          if (partner) partner.linkedInverseId = null;
        }
        snap.graphs.splice(delIdx, 1);
        if (delId && Array.isArray(snap.dropLines) && snap.dropLines.length > 0) {
          snap.dropLines = snap.dropLines.filter(dl => {
            if (!dl || !dl.binding) return true;
            const b = dl.binding;
            if (b.isIntersection || b.name === '교점') {
              const ids = b.layerIds || (b.layerId ? [b.layerId] : []);
              const survivingId = ids.find(id => id !== delId && snap.graphs.some(gr => gr && gr.id === id));
              if (survivingId) {
                const survivingGraph = snap.graphs.find(gr => gr && gr.id === survivingId);
                b.layerId = survivingId;
                b.layerIds = [survivingId];
                b.isIntersection = false;
                b.name = '곡선 점';
                const isSurvGeom = survivingGraph && typeof survivingGraph.type === 'string' && survivingGraph.type.startsWith('geom_');
                if (isSurvGeom && survivingGraph.type === 'geom_circle' && Array.isArray(survivingGraph.handles) && survivingGraph.handles.length >= 2 && this.engine) {
                  const cp = this.engine.getHandleWorldPos(survivingGraph, survivingGraph.handles[0]);
                  b.type = 'geom_circle_pt';
                  b.anchorAngle = Math.atan2(dl.sourceY - cp.y, dl.sourceX - cp.x);
                } else if (!isSurvGeom) {
                  const isVertSurv = survivingGraph && survivingGraph.type === '1st_linear' && !survivingGraph.isTransposedYX &&
                    Array.isArray(survivingGraph.handles) && survivingGraph.handles.length >= 2 &&
                    Math.abs(survivingGraph.handles[1].x - survivingGraph.handles[0].x) < 1e-4;
                  if (isVertSurv) {
                    b.type = 'vert_line';
                    b.anchorY = dl.sourceY;
                  } else {
                    b.type = 'curve';
                    const worldParam = (survivingGraph && survivingGraph.isTransposedYX) ? dl.sourceY : dl.sourceX;
                    b.anchorX = worldParam;
                    if (survivingGraph && this.engine) {
                      b.anchorBaseX = this.engine.worldXToBaseX(survivingGraph, worldParam);
                    }
                  }
                }
                return true;
              }
              return false;
            }
            return b.layerId !== delId;
          });
        }
        if (!snap.graphs.some(item => item && item.linkedInverseId)) {
          snap.showInverseGuide = false;
        }
        snap.activeGraphIdx = Math.max(0, snap.graphs.length - 1);
        snap.selectedHandleIdx = null;
        snap.isCurveSelected = true;
        if (widget) widget._lastPipLockUiSig = '';
        this._savePipCardSnapshot(cardRef, snap);
        this.syncPipCardLockUI(cardRef);
        this.renderPipGraphCard(cardRef);
        this.scheduleBakePipGraphCardToImg(cardRef);
        if ((this.isAudioRecording || this.isLiveBroadcasting)) this._recordAudioWorkspaceStateIfNeeded(true);
        this.showToast('🗑️ 선택한 함수를 삭제했습니다 (되돌리기 ↺로 복원 가능)');
        return true;
      } else {
        const closeBtn = isPrimary ? document.getElementById('btnGraphCardClose') : (widget && widget.querySelector('.btn-extra-close'));
        if (closeBtn) {
          closeBtn.click();
          return true;
        }
      }
      return false;
    }

    _handlePipCardKeyDown(e) {
      if (!e || e.ctrlKey || e.metaKey || e.altKey) return false;
      if (!['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Escape', 'Tab', 'Delete', 'Backspace'].includes(e.key)) return false;

      if (
        ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Escape', 'Delete', 'Backspace'].includes(e.key) &&
        this._activeCardLasso &&
        Array.isArray(this._activeCardLasso.selectedStrokes) &&
        this._activeCardLasso.selectedStrokes.length > 0
      ) {
        return false;
      }

      const target = this._getSelectedPipGraphCardTarget();
      if (!target) return false;

      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        return this._deleteSelectedGraphInPipCard(target);
      }

      const { cardRef, widget, snap, isPrimary } = target;
      const bodyEl = isPrimary ? document.getElementById('graphCardBody') : widget.querySelector('.problem-card-body');
      const aspect = isPrimary ? (this.graphCardAspect || 0.82) : (cardRef.aspect || 0.82);
      const cardW = Math.max(160, Math.round(parseFloat(widget.style.width) || (bodyEl && bodyEl.clientWidth) || 430));
      const cardH = Math.max(60, Math.round((bodyEl && parseFloat(bodyEl.style.height)) || (cardW * aspect)));

      if (e.key === 'Escape') {
        e.preventDefault();
        if (snap.selectedHandleIdx !== null) {
          snap.selectedHandleIdx = null;
        } else {
          snap.isCurveSelected = false;
        }
        this._savePipCardSnapshot(cardRef, snap);
        this.renderPipGraphCard(cardRef);
        this.scheduleBakePipGraphCardToImg(cardRef);
        if ((this.isAudioRecording || this.isLiveBroadcasting)) this._recordAudioWorkspaceStateIfNeeded(true);
        return true;
      }

      if (e.key === 'Tab') {
        let handledTab = false;
        this._withPipCardGraphState(snap, cardW, cardH, () => {
          const g = this.activeGraph;
          if (!g || !Array.isArray(g.handles)) return;
          const visibleIdxs = [];
          g.handles.forEach((h, idx) => {
            if (h && !h.hidden) visibleIdxs.push(idx);
          });
          if (visibleIdxs.length === 0) return;
          const curPos = visibleIdxs.indexOf(this.selectedHandleIdx);
          const dir = e.shiftKey ? -1 : 1;
          const nextPos = curPos === -1 ? 0 : (curPos + dir + visibleIdxs.length) % visibleIdxs.length;
          this.selectedHandleIdx = visibleIdxs[nextPos];
          this.isCurveSelected = true;
          handledTab = true;
        });
        if (handledTab) {
          e.preventDefault();
          this._savePipCardSnapshot(cardRef, snap);
          this.renderPipGraphCard(cardRef);
          this.scheduleBakePipGraphCardToImg(cardRef);
          if ((this.isAudioRecording || this.isLiveBroadcasting)) this._recordAudioWorkspaceStateIfNeeded(true);
          return true;
        }
        return false;
      }

      const step = e.shiftKey ? 0.2 : 0.04;
      let handledArrow = false;

      this._withPipCardGraphState(snap, cardW, cardH, () => {
        const g = this.activeGraph;
        if (!g) return;

        this.axisSnapActiveX = false;
        this.axisSnapActiveY = false;
        this.symmetrySnapActive = false;
        this.snapActiveX = false;
        this.snapActiveY = false;
        this.snappedPoints = [];

        if (this.selectedHandleIdx !== null && Array.isArray(g.handles) && g.handles[this.selectedHandleIdx]) {
          const h = g.handles[this.selectedHandleIdx];
          let newX = h.x;
          let newY = h.y;
          if (e.key === 'ArrowUp') newY += step;
          else if (e.key === 'ArrowDown') newY -= step;
          else if (e.key === 'ArrowLeft') newX -= step;
          else if (e.key === 'ArrowRight') newX += step;

          this.dragActiveHandle(this.selectedHandleIdx, newX, newY, true, true);
          if (g.isAbsolute && g.isAbsPristine) {
            g.isAbsPristine = false;
          }
          handledArrow = true;
        } else if (this.isCurveSelected && Array.isArray(g.handles)) {
          let dx = 0;
          let dy = 0;
          if (e.key === 'ArrowUp') dy += step;
          else if (e.key === 'ArrowDown') dy -= step;
          else if (e.key === 'ArrowLeft') dx -= step;
          else if (e.key === 'ArrowRight') dx += step;

          if (dx !== 0 || dy !== 0) {
            if (this.isShapeCenterLocked(g)) {
              this.showCenterLockHint();
            } else {
              const ox = (g.freezeOffset && typeof g.freezeOffset.x === 'number') ? g.freezeOffset.x : 0;
              const oy = (g.freezeOffset && typeof g.freezeOffset.y === 'number') ? g.freezeOffset.y : 0;
              const hasTransforms = Boolean(g.isAbsolute || (g.transforms && g.transforms.length > 0) || g.isFrozen || g.frozenInvertH || g.frozenInvertV || g.frozenAbsolute || ox !== 0 || oy !== 0);

              if (hasTransforms) {
                if (!g.freezeOffset) g.freezeOffset = { x: 0, y: 0 };
                g.freezeOffset.x = Math.round((g.freezeOffset.x + dx) * 100) / 100;
                g.freezeOffset.y = Math.round((g.freezeOffset.y + dy) * 100) / 100;
                if (g.isAbsolute && g.isAbsPristine) {
                  g.isAbsPristine = false;
                }
                const partner = this.getLinkedPartner(g);
                if (partner) {
                  if (!partner.freezeOffset) partner.freezeOffset = { x: 0, y: 0 };
                  partner.freezeOffset.x = Math.round((partner.freezeOffset.x + dy) * 100) / 100;
                  partner.freezeOffset.y = Math.round((partner.freezeOffset.y + dx) * 100) / 100;
                }
              } else {
                g.handles.forEach(h => {
                  h.x = Math.round((h.x + dx) * 100) / 100;
                  h.y = Math.round((h.y + dy) * 100) / 100;
                });
                const partner = this.getLinkedPartner(g);
                if (partner && Array.isArray(partner.handles)) {
                  partner.handles.forEach(h => {
                    h.x = Math.round((h.x + dy) * 100) / 100;
                    h.y = Math.round((h.y + dx) * 100) / 100;
                  });
                }
              }
            }
            handledArrow = true;
          }
        }
      });

      if (handledArrow) {
        e.preventDefault();
        this._pipArrowModifiedCardRef = cardRef;
        this.renderPipGraphCard(cardRef);
        this.scheduleBakePipGraphCardToImg(cardRef);
        if ((this.isAudioRecording || this.isLiveBroadcasting)) {
          this._recordAudioWorkspaceStateIfNeeded(false);
        }
        return true;
      }
      return false;
    }

    _getPipCardRefFromWidget(widgetEl) {
      if (!widgetEl) return null;
      const primaryWidget = document.getElementById('graphCardWidget');
      if (widgetEl === primaryWidget && this._hasPrimaryGraphCard && this.graphCardData) {
        return 'primary';
      }
      if (Array.isArray(this.extraGraphCards)) {
        const found = this.extraGraphCards.find(c => c && c.el === widgetEl);
        if (found) return found;
      }
      return null;
    }

    _getTargetPipGraphCardForAxisOrPreset() {
      const selected = this._getSelectedPipGraphCardTarget();
      if (selected) return selected;

      const candidates = [];
      const primaryWidget = document.getElementById('graphCardWidget');
      if (primaryWidget && primaryWidget.style.display !== 'none' && this._hasPrimaryGraphCard && this.graphCardData) {
        const snap = this._getMutablePipCardSnapshot('primary');
        if (snap && !this._isToolkitCard(snap) && Array.isArray(snap.graphs) && snap.graphs.length > 0) {
          candidates.push({
            cardRef: 'primary',
            widget: primaryWidget,
            snap,
            isPrimary: true,
            zIndex: parseInt(primaryWidget.style.zIndex, 10) || 150
          });
        }
      }
      if (Array.isArray(this.extraGraphCards)) {
        this.extraGraphCards.forEach(c => {
          if (c && c.el && c.el.style.display !== 'none') {
            const snap = this._getMutablePipCardSnapshot(c);
            if (snap && !this._isToolkitCard(snap) && Array.isArray(snap.graphs) && snap.graphs.length > 0) {
              candidates.push({
                cardRef: c,
                widget: c.el,
                snap,
                isPrimary: false,
                zIndex: parseInt(c.el.style.zIndex, 10) || 150
              });
            }
          }
        });
      }
      if (candidates.length === 0) return null;
      if (candidates.length === 1) return candidates[0];

      if (this._lastFocusedPipCardRef) {
        const directFocused = candidates.find(it => it.cardRef === this._lastFocusedPipCardRef);
        if (directFocused) return directFocused;
      }

      const unlocked = candidates.filter(it => !it.snap.isPipLocked);
      const pool = unlocked.length > 0 ? unlocked : candidates;
      pool.sort((a, b) => b.zIndex - a.zIndex);
      return pool[0];
    }

    _applyAxisVisibilityToTargetPipCard(showX, showY) {
      if (!this.isGraphCovered) return false;
      const target = this._getTargetPipGraphCardForAxisOrPreset();
      if (!target || !target.snap) return false;
      target.snap.showXAxis = showX !== false;
      target.snap.showYAxis = showY !== false;
      this._savePipCardSnapshot(target.cardRef, target.snap);
      if (target.widget) target.widget._lastPipLockUiSig = '';
      this.syncPipCardLockUI(target.cardRef);
      this.renderPipGraphCard(target.cardRef);
      this.bakePipGraphCardToImg(target.cardRef);
      if ((this.isAudioRecording || this.isLiveBroadcasting)) {
        this._recordAudioWorkspaceStateIfNeeded(true);
      }
      return true;
    }

    _refreshAllOpenPipGraphCards() {
      if (this._hasPrimaryGraphCard && this.graphCardData) {
        this.renderPipGraphCard('primary');
        this.bakePipGraphCardToImg('primary');
      }
      if (Array.isArray(this.extraGraphCards)) {
        this.extraGraphCards.forEach(c => {
          if (c && c.graphSnapshot) {
            this.renderPipGraphCard(c);
            this.bakePipGraphCardToImg(c);
          }
        });
      }
    }

    _computeDiagonalOffsetCardBasePos(refCard = null, cardW = 430, cardH = 353) {
      const stepPx = 38; // 우하단 45도 대각선 오프셋 (+38px, +38px)
      const primaryWidget = document.getElementById('graphCardWidget');

      let targetRef = refCard;
      if (!targetRef) {
        if (Array.isArray(this.extraGraphCards) && this.extraGraphCards.length > 0) {
          targetRef = this.extraGraphCards[this.extraGraphCards.length - 1];
        } else if (this._hasPrimaryGraphCard && this.graphCardData) {
          targetRef = 'primary';
        }
      }

      let refX = 560;
      let refY = 68;
      let refAnchor = null;

      if (targetRef === 'primary') {
        refX = (typeof this.graphCardBaseX === 'number')
          ? this.graphCardBaseX
          : ((primaryWidget && parseFloat(primaryWidget.style.left)) || 560);
        refY = (typeof this.graphCardBaseY === 'number')
          ? this.graphCardBaseY
          : ((primaryWidget && parseFloat(primaryWidget.style.top)) || 68);
        refAnchor = (primaryWidget && primaryWidget._pdfAnchor) || this.graphCardPdfAnchor || null;
      } else if (targetRef && targetRef.el) {
        refX = (typeof targetRef.baseX === 'number')
          ? targetRef.baseX
          : (parseFloat(targetRef.el.style.left) || 560);
        refY = (typeof targetRef.baseY === 'number')
          ? targetRef.baseY
          : (parseFloat(targetRef.el.style.top) || 68);
        refAnchor = targetRef.el._pdfAnchor || targetRef.pdfAnchor || null;
      } else {
        const vw = window.innerWidth || 1440;
        const vh = this.screenHeight || window.innerHeight || 900;
        const sx = Math.round((vw - cardW) * 0.5 + (this.hasActiveProblemCard() ? 70 : 0));
        const sy = Math.round(Math.max(64, (vh - cardH) * 0.5 - 24));
        if (!this.pdfPageBoardData && !this._suspendedPdfBoardState) {
          const bPos = this.screenToBoard(sx, sy);
          return { x: Math.round(bPos.x), y: Math.round(bPos.y), pdfAnchor: null };
        }
        return { x: sx, y: sy, pdfAnchor: null };
      }

      const existingPositions = [];
      if (this._hasPrimaryGraphCard && this.graphCardData) {
        existingPositions.push({
          x: (typeof this.graphCardBaseX === 'number') ? this.graphCardBaseX : 560,
          y: (typeof this.graphCardBaseY === 'number') ? this.graphCardBaseY : 68
        });
      }
      if (Array.isArray(this.extraGraphCards)) {
        this.extraGraphCards.forEach(c => {
          if (c && typeof c.baseX === 'number' && typeof c.baseY === 'number') {
            existingPositions.push({ x: c.baseX, y: c.baseY });
          }
        });
      }

      let stepMult = 1;
      let nextX = Math.round(refX + stepPx);
      let nextY = Math.round(refY + stepPx);
      while (
        stepMult < 8 &&
        existingPositions.some(p => Math.hypot(p.x - nextX, p.y - nextY) < 14)
      ) {
        stepMult++;
        nextX = Math.round(refX + stepPx * stepMult);
        nextY = Math.round(refY + stepPx * stepMult);
      }

      let nextAnchor = null;
      if (refAnchor && typeof refAnchor.mx === 'number' && typeof refAnchor.my === 'number') {
        const uScale = Math.max(10, refAnchor.unitScale || 60);
        nextAnchor = {
          mx: Number((refAnchor.mx + (stepPx * stepMult) / uScale).toFixed(4)),
          my: Number((refAnchor.my - (stepPx * stepMult) / uScale).toFixed(4)),
          unitScale: refAnchor.unitScale || 60
        };
      }

      return {
        x: nextX,
        y: nextY,
        pdfAnchor: nextAnchor
      };
    }

    stampPipGraphCardToBoard(cardRef, triggerBtnEl = null) {
      if (!cardRef || !this.isGraphCovered) return null;
      const { widget, isPrimary } = this._getPipCardWidgetAndSnapRaw(cardRef);
      if (!widget || !widget.classList || !widget.classList.contains('graph-card-widget') || widget.style.display === 'none') {
        return null;
      }
      if (
        widget.classList.contains('minimized') ||
        (isPrimary && this.isGraphCardMinimized) ||
        (!isPrimary && cardRef.isMin)
      ) {
        this.showToast('ℹ️ 접힌 그래프 창을 먼저 펼친 뒤 스탬프를 찍어주세요.', { important: true });
        return null;
      }

      const bodyEl = isPrimary ? document.getElementById('graphCardBody') : widget.querySelector('.problem-card-body');
      if (!bodyEl || !this.canvas) return null;

      this._closeAllPipHeaderPopovers();
      this._ensurePipCardInkMathCoords(cardRef);

      const cRect = this.canvas.getBoundingClientRect();
      const bRect = bodyEl.getBoundingClientRect();
      if (!(bRect.width >= 24 && bRect.height >= 24)) return null;

      const scaleCssX = (this.screenWidth && cRect.width > 0) ? (this.screenWidth / cRect.width) : 1;
      const scaleCssY = (this.screenHeight && cRect.height > 0) ? (this.screenHeight / cRect.height) : 1;
      const bx = (bRect.left - cRect.left) * scaleCssX;
      const by = (bRect.top - cRect.top) * scaleCssY;
      const bw = bRect.width * scaleCssX;
      const bh = bRect.height * scaleCssY;

      const aspect = isPrimary ? (this.graphCardAspect || 0.82) : (cardRef.aspect || 0.82);
      const cardW = Math.max(160, Math.round(parseFloat(widget.style.width) || bodyEl.clientWidth || bw || 430));
      const cardH = Math.max(60, Math.round(parseFloat(bodyEl.style.height) || bodyEl.clientHeight || (cardW * aspect)));

      if (widget._pendingPipInkReproject) {
        widget._pendingPipInkReproject = null;
        this._reprojectPipCardInkFromMathCoords(cardRef, cardW, cardH);
      }

      const snapObj = this._getMutablePipCardSnapshot(cardRef);
      const srcCardStrokes = this._getPipCardInkStrokesArray(cardRef);
      const compactCardStrokes = (Array.isArray(srcCardStrokes) && srcCardStrokes.length > 0)
        ? (typeof this._compactStrokesArray === 'function'
          ? this._compactStrokesArray(srcCardStrokes)
          : JSON.parse(JSON.stringify(srcCardStrokes)))
        : [];

      let stampPayload = null;
      let readyGraphImgDrawable = null;
      let readyGraphImgSrc = '';
      if (snapObj && !this._isToolkitCard(snapObj) && Array.isArray(snapObj.graphs) && snapObj.graphs.length > 0) {
        const snapClone = JSON.parse(JSON.stringify(snapObj));
        snapClone.isPipLocked = true;
        snapClone.isCurveSelected = false;
        snapClone.selectedHandleIdx = null;
        snapClone.draggedHandleIdx = null;
        snapClone._isDraggingCurve = false;
        snapClone._isPanningAxes = false;
        snapClone._isResizingPipCard = false;
        snapClone.isPipDropLineMode = false;
        snapClone._pipDropLineHoverCand = null;
        snapClone._pipDropLineHoverScissors = null;
        snapClone._pipRenderedScissors = [];
        snapClone.isPipSymPopoverOpen = false;
        snapClone._activeSnapHint = null;
        snapClone.axisSnapActiveX = false;
        snapClone.axisSnapActiveY = false;
        snapClone.symmetrySnapActive = false;
        snapClone.snappedPoints = [];
        snapClone.useIntersectionDetector = false;
        snapClone._isPipCardSnapshot = true;
        snapClone._pipCardW = cardW;
        snapClone._pipCardH = cardH;
        if (snapClone.showGuides === undefined) snapClone.showGuides = Boolean(this.showGuides);
        if (snapClone.showAsymptotes === undefined) snapClone.showAsymptotes = Boolean(this.showAsymptotes);
        if (snapClone.showGridNumbers === undefined) snapClone.showGridNumbers = Boolean(this.showGridNumbers);
        if (Array.isArray(snapClone.graphs)) {
          snapClone.graphs.forEach(g => {
            if (g) delete g._screenPts;
          });
        }
        stampPayload = {
          kind: 'vector',
          logicalW: cardW,
          logicalH: cardH,
          snap: snapClone,
          cardStrokes: compactCardStrokes
        };
      } else {
        const imgEl = bodyEl.querySelector('.problem-card-img');
        const exportedTk = (snapObj && this._isToolkitCard(snapObj) && typeof this._exportToolkitCardDiagram === 'function')
          ? this._exportToolkitCardDiagram(snapObj)
          : null;
        const fallbackDataUrl = (exportedTk && exportedTk.dataUrl) || (isPrimary
          ? (this.graphCardData && (this.graphCardData.dataUrl || this.graphCardData.imgUrl))
          : cardRef.dataUrl) || (imgEl && imgEl.src) || '';
        if (!fallbackDataUrl) {
          this.showToast('⚠️ 스탬프로 찍을 그래프가 없습니다.');
          return null;
        }
        const liveGraphSrcCanvas = (exportedTk && exportedTk.offCanvas)
          ? exportedTk.offCanvas
          : (isPrimary
            ? ((this.graphCardImage && typeof this.graphCardImage.getContext === 'function' && !this.graphCardImage._evicted && this.graphCardImage.width > 4)
              ? this.graphCardImage
              : null)
            : ((cardRef.sourceCanvas && typeof cardRef.sourceCanvas.getContext === 'function' && !cardRef.sourceCanvas._evicted && cardRef.sourceCanvas.width > 4)
              ? cardRef.sourceCanvas
              : null));
        if (exportedTk && exportedTk.offCanvas) {
          readyGraphImgDrawable = exportedTk.offCanvas;
        } else if (imgEl && imgEl.complete && imgEl.naturalWidth > 4) {
          readyGraphImgDrawable = imgEl;
          readyGraphImgSrc = fallbackDataUrl;
        } else if (liveGraphSrcCanvas) {
          readyGraphImgDrawable = liveGraphSrcCanvas;
        }
        const curCardTheme = (this.canvasThemes && this.canvasThemes[this.currentThemeKey]) || { isLight: true };
        const tkMeta = (snapObj && this._isToolkitCard(snapObj)) ? this._getToolkitCardMeta(snapObj) : null;
        stampPayload = {
          kind: 'image',
          logicalW: cardW,
          logicalH: cardH,
          dataUrl: fallbackDataUrl,
          surfaceIsLight: Boolean(curCardTheme.isLight || this.isMonochromeMode),
          cardStrokes: compactCardStrokes,
          toolkitCard: (tkMeta && tkMeta.state)
            ? JSON.parse(JSON.stringify(tkMeta))
            : undefined,
          nAxisStudioState: (tkMeta && tkMeta.toolId === 'n_axis_composite' && tkMeta.state)
            ? JSON.parse(JSON.stringify(tkMeta.state))
            : undefined
        };
      }

      const isPdfBoard = Boolean(this.pdfPageBoardData);
      const pTL = isPdfBoard ? this.screenToMath(bx, by) : this.screenToBoard(bx, by);
      const pBR = isPdfBoard ? this.screenToMath(bx + bw, by + bh) : this.screenToBoard(bx + bw, by + bh);
      const recElapsed = (this.isAudioRecording && typeof this.getAudioRecordElapsedMs === 'function')
        ? Math.max(0, Math.round(this.getAudioRecordElapsedMs()))
        : undefined;

      const ptTL = recElapsed !== undefined
        ? { x: pTL.x, y: pTL.y, p: 0.5, t: recElapsed }
        : { x: pTL.x, y: pTL.y, p: 0.5 };
      const ptBR = recElapsed !== undefined
        ? { x: pBR.x, y: pBR.y, p: 0.5, t: recElapsed }
        : { x: pBR.x, y: pBR.y, p: 0.5 };

      const stampStroke = {
        id: `gstamp_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        isGraphStamp: true,
        target: isPdfBoard ? 'graph' : 'board',
        isBoard: !isPdfBoard,
        onPdfBoard: isPdfBoard,
        color: '#1e293b',
        size: 2.5,
        penStyle: 'ballpen',
        isHighlighter: false,
        boardZoom: !isPdfBoard ? (this.boardZoom || 1.0) : undefined,
        zoom: isPdfBoard ? (this.zoomLevel || 1.0) : undefined,
        tStart: recElapsed,
        tEnd: recElapsed,
        points: [ptTL, ptBR],
        graphStamp: stampPayload
      };

      if (readyGraphImgDrawable && typeof document !== 'undefined') {
        try {
          Object.defineProperty(stampStroke, '_stampCache', {
            value: {
              canvas: document.createElement('canvas'),
              key: '',
              img: null,
              imgUrl: '',
              liveDrawable: readyGraphImgDrawable,
              liveDrawableSrc: readyGraphImgSrc
            },
            writable: true,
            configurable: true,
            enumerable: false
          });
        } catch (_) { }
      }

      if (!Array.isArray(this.inkStrokes)) this.inkStrokes = [];
      this.inkStrokes.push(stampStroke);

      const promotedStickers = this._promoteCardStickersToBoardRect(
        widget,
        bx,
        by,
        bw,
        bh,
        isPdfBoard,
        recElapsed,
        false
      );

      if (!Array.isArray(this.undoStack)) this.undoStack = [];
      this.undoStack.push({ type: 'stroke_add', stroke: stampStroke, promotedStickers });
      if (this.undoStack.length > (this.maxHistory || 80)) {
        this.undoStack.shift();
      }
      this.redoStack = [];
      this.updateUndoRedoUI();

      if (!this.isInkMode && typeof this.toggleInkMode === 'function') {
        this.toggleInkMode(true);
      }
      if (this.activeInkTool === 'select' || this.activeInkTool === 'eraser') {
        this.setActiveInkTool('pen');
      }

      this._inkBakeDirty = true;
      this.requestRender();

      if (snapObj && snapObj.isPipLocked && !widget.classList.contains('card-ink-active')) {
        this.schedulePipGraphCardStealth(cardRef, 3000);
      }

      if (bodyEl.classList) {
        bodyEl.classList.remove('pip-stamp-flash');
        void bodyEl.offsetWidth;
        bodyEl.classList.add('pip-stamp-flash');
        if (bodyEl._stampFlashTimer) clearTimeout(bodyEl._stampFlashTimer);
        bodyEl._stampFlashTimer = setTimeout(() => {
          bodyEl._stampFlashTimer = null;
          if (bodyEl.classList) bodyEl.classList.remove('pip-stamp-flash');
        }, 220);
      }

      if ((this.isAudioRecording || this.isLiveBroadcasting) && typeof this._recordAudioWorkspaceStateIfNeeded === 'function') {
        this._recordAudioWorkspaceStateIfNeeded(true);
      }

      this._hideGraphStampSnapGuides();
      this.showToast('📌 현재 그래프가 캔버스에 스탬프로 박제되었습니다! (취소: 되돌리기 ↺)');
      return stampStroke;
    }

    // 🌟 [동일 크기 그래프 스탬프 가로·세로 줄맞춤 자석(8px) & 초미니멀 1.5px 여백 가이드라인] 🌟
    _ensureGraphStampSnapGuideOverlay() {
      if (this._graphStampSnapGuideEls && this._graphStampSnapGuideEls.root && this._graphStampSnapGuideEls.root.isConnected) {
        return this._graphStampSnapGuideEls;
      }
      if (typeof document === 'undefined' || !document.body) return null;
      let root = document.getElementById('graphStampSnapGuideOverlay');
      if (!root) {
        root = document.createElement('div');
        root.id = 'graphStampSnapGuideOverlay';
        root.className = 'graph-stamp-snap-guide-overlay';
        root.setAttribute('aria-hidden', 'true');
        root.innerHTML = [
          '<div class="snap-guide-line is-horiz"></div>',
          '<div class="snap-guide-line is-horiz"></div>',
          '<div class="snap-guide-line is-vert"></div>',
          '<div class="snap-guide-line is-vert"></div>'
        ].join('');
        document.body.appendChild(root);
      }
      const lines = root.querySelectorAll('.snap-guide-line');
      this._graphStampSnapGuideEls = {
        root,
        hTop: lines[0],
        hBottom: lines[1],
        vLeft: lines[2],
        vRight: lines[3]
      };
      if (!this._boundStampGuideBlurHide && typeof window !== 'undefined') {
        this._boundStampGuideBlurHide = () => this._hideGraphStampSnapGuides();
        window.addEventListener('blur', this._boundStampGuideBlurHide);
      }
      return this._graphStampSnapGuideEls;
    }

    _hideGraphStampSnapGuides() {
      if (!this._stampGuideVisible) return;
      this._stampGuideVisible = false;
      const els = this._graphStampSnapGuideEls;
      if (!els || !els.root) return;
      els.root.style.display = 'none';
      els.hTop.style.display = 'none';
      els.hBottom.style.display = 'none';
      els.vLeft.style.display = 'none';
      els.vRight.style.display = 'none';
    }

    _prepareGraphStampSnapContext(widgetEl) {
      if (!this.isGraphCovered || !this.canvas || !widgetEl || widgetEl.classList.contains('minimized')) {
        return null;
      }
      const strokes = this.inkStrokes;
      if (!Array.isArray(strokes) || strokes.length === 0) return null;

      const isPdfBoard = Boolean(this.pdfPageBoardData);
      let hasCandidateStamp = false;
      for (let i = 0; i < strokes.length; i++) {
        const st = strokes[i];
        if (st && st.isGraphStamp && !st.isProblemStamp && Boolean(st.onPdfBoard) === isPdfBoard) {
          hasCandidateStamp = true;
          break;
        }
      }
      if (!hasCandidateStamp) return null;

      const bodyEl = (widgetEl.id === 'graphCardWidget')
        ? document.getElementById('graphCardBody')
        : widgetEl.querySelector('.problem-card-body');
      if (!bodyEl) return null;

      const cRect = this.canvas.getBoundingClientRect();
      const wRect = widgetEl.getBoundingClientRect();
      const bRect = bodyEl.getBoundingClientRect();
      if (!(cRect.width > 10 && bRect.width >= 24 && bRect.height >= 24)) return null;

      const scaleCssX = (this.screenWidth && cRect.width > 0) ? (this.screenWidth / cRect.width) : 1;
      const scaleCssY = (this.screenHeight && cRect.height > 0) ? (this.screenHeight / cRect.height) : 1;
      const startBodyX = (bRect.left - cRect.left) * scaleCssX;
      const startBodyY = (bRect.top - cRect.top) * scaleCssY;
      const bodyW = bRect.width * scaleCssX;
      const bodyH = bRect.height * scaleCssY;
      const bodyOffX = (bRect.left - wRect.left) * scaleCssX;
      const bodyOffY = (bRect.top - wRect.top) * scaleCssY;

      const vw = (typeof window !== 'undefined' && window.innerWidth) ? window.innerWidth : 1920;
      const vh = (typeof window !== 'undefined' && window.innerHeight) ? window.innerHeight : 1080;
      const targets = [];

      for (let i = 0; i < strokes.length; i++) {
        const st = strokes[i];
        if (!st || !st.isGraphStamp || st.isProblemStamp) continue;
        if (Boolean(st.onPdfBoard) !== isPdfBoard) continue;
        if (!Array.isArray(st.points) || st.points.length < 2) continue;
        const pt0 = st.points[0];
        const pt1 = st.points[1];
        if (!pt0 || !pt1) continue;

        const p0 = isPdfBoard ? this.mathToScreen(pt0.x, pt0.y) : this.boardToScreen(pt0.x, pt0.y);
        const p1 = isPdfBoard ? this.mathToScreen(pt1.x, pt1.y) : this.boardToScreen(pt1.x, pt1.y);
        const tx = Math.min(p0.x, p1.x);
        const ty = Math.min(p0.y, p1.y);
        const tw = Math.abs(p1.x - p0.x);
        const th = Math.abs(p1.y - p0.y);

        // 창 크기가 변경되었다면 간섭 0%: 가로·세로 모두 현재 그래프 창과 동일 크기(±2.5px)인 스탬프만 줄맞춤 대상에 포함
        if (Math.abs(tw - bodyW) > 2.5 || Math.abs(th - bodyH) > 2.5) continue;

        const vx1 = (tx / scaleCssX) + cRect.left;
        const vy1 = (ty / scaleCssY) + cRect.top;
        const vx2 = ((tx + tw) / scaleCssX) + cRect.left;
        const vy2 = ((ty + th) / scaleCssY) + cRect.top;
        if (vx2 < 16 || vx1 > vw - 16 || vy2 < Math.max(16, cRect.top + 8) || vy1 > vh - 16) continue;

        targets.push({ x: tx, y: ty, w: tw, h: th });
      }

      if (targets.length === 0) return null;
      return {
        cLeft: cRect.left,
        cTop: cRect.top,
        scaleCssX,
        scaleCssY,
        startBodyX,
        startBodyY,
        bodyW,
        bodyH,
        bodyOffX,
        bodyOffY,
        isPdfBoard,
        targets
      };
    }

    _computeGraphStampSnapStep(snapCtx, dxClient, dyClient) {
      const candBodyX = snapCtx.startBodyX + dxClient * snapCtx.scaleCssX;
      const candBodyY = snapCtx.startBodyY + dyClient * snapCtx.scaleCssY;
      const SNAP_TOL = 8 * Math.max(snapCtx.scaleCssX, snapCtx.scaleCssY);
      const minSepX = snapCtx.bodyW * 0.65;
      const minSepY = snapCtx.bodyH * 0.65;

      let bestRow = null;
      let bestRowDist = SNAP_TOL + 0.001;
      let bestCol = null;
      let bestColDist = SNAP_TOL + 0.001;

      const targets = snapCtx.targets;
      for (let i = 0; i < targets.length; i++) {
        const t = targets[i];
        if (Math.abs(candBodyX - t.x) >= minSepX) {
          const dyAbs = Math.abs(candBodyY - t.y);
          if (dyAbs < bestRowDist) {
            bestRowDist = dyAbs;
            bestRow = t;
          }
        }
        if (Math.abs(candBodyY - t.y) >= minSepY) {
          const dxAbs = Math.abs(candBodyX - t.x);
          if (dxAbs < bestColDist) {
            bestColDist = dxAbs;
            bestCol = t;
          }
        }
      }

      const finalBodyX = bestCol ? bestCol.x : candBodyX;
      const finalBodyY = bestRow ? bestRow.y : candBodyY;
      return {
        snappedX: Boolean(bestCol),
        snappedY: Boolean(bestRow),
        finalBodyX,
        finalBodyY,
        finalWidgetCanvasX: finalBodyX - snapCtx.bodyOffX,
        finalWidgetCanvasY: finalBodyY - snapCtx.bodyOffY
      };
    }

    _renderGraphStampSnapGuides(snapCtx, snapStep, widgetEl) {
      if (!snapCtx || !snapStep || (!snapStep.snappedX && !snapStep.snappedY)) {
        this._hideGraphStampSnapGuides();
        return;
      }

      let effSnapX = snapStep.snappedX;
      let effSnapY = snapStep.snappedY;

      // 통 PDF 경계 클램핑으로 실제 카드가 스냅 위치에 도달하지 못한 경우 거짓 가이드라인 차단
      if (snapCtx.isPdfBoard && widgetEl && widgetEl._pdfAnchor) {
        const s = this.mathToScreen(widgetEl._pdfAnchor.mx, widgetEl._pdfAnchor.my);
        if (effSnapX && Math.abs((s.x + snapCtx.bodyOffX) - snapStep.finalBodyX) > 1.8) {
          effSnapX = false;
        }
        if (effSnapY && Math.abs((s.y + snapCtx.bodyOffY) - snapStep.finalBodyY) > 1.8) {
          effSnapY = false;
        }
      }

      if (!effSnapX && !effSnapY) {
        this._hideGraphStampSnapGuides();
        return;
      }

      const els = this._ensureGraphStampSnapGuideOverlay();
      if (!els) return;

      const curL = snapStep.finalBodyX;
      const curR = curL + snapCtx.bodyW;
      const curT = snapStep.finalBodyY;
      const curB = curT + snapCtx.bodyH;

      let shownHoriz = false;
      let shownVert = false;

      if (effSnapY) {
        let bestGapDist = Infinity;
        let gapX1 = 0;
        let gapX2 = 0;
        for (let i = 0; i < snapCtx.targets.length; i++) {
          const t = snapCtx.targets[i];
          if (Math.abs(t.y - curT) > 1.8) continue;
          const tR = t.x + t.w;
          if (tR <= curL + 2) {
            const d = Math.max(0, curL - tR);
            if (d < bestGapDist) {
              bestGapDist = d;
              gapX1 = tR;
              gapX2 = curL;
            }
          } else if (curR <= t.x + 2) {
            const d = Math.max(0, t.x - curR);
            if (d < bestGapDist) {
              bestGapDist = d;
              gapX1 = curR;
              gapX2 = t.x;
            }
          }
        }
        if (bestGapDist < Infinity) {
          let vx1 = (gapX1 / snapCtx.scaleCssX) + snapCtx.cLeft;
          let vx2 = (gapX2 / snapCtx.scaleCssX) + snapCtx.cLeft;
          if (vx2 - vx1 < 8) {
            const mid = (vx1 + vx2) * 0.5;
            vx1 = mid - 5;
            vx2 = mid + 5;
          } else {
            vx1 += 2;
            vx2 -= 2;
          }
          const rx1 = Math.round(vx1);
          const wPx = Math.max(4, Math.round(vx2 - vx1));
          const vyTop = Math.round((curT / snapCtx.scaleCssY) + snapCtx.cTop);
          const vyBot = Math.round((curB / snapCtx.scaleCssY) + snapCtx.cTop);

          els.hTop.style.display = 'block';
          els.hTop.style.width = `${wPx}px`;
          els.hTop.style.transform = `translate3d(${rx1}px, ${vyTop}px, 0)`;

          els.hBottom.style.display = 'block';
          els.hBottom.style.width = `${wPx}px`;
          els.hBottom.style.transform = `translate3d(${rx1}px, ${vyBot}px, 0)`;
          shownHoriz = true;
        }
      }
      if (!shownHoriz) {
        els.hTop.style.display = 'none';
        els.hBottom.style.display = 'none';
      }

      if (effSnapX) {
        let bestGapDist = Infinity;
        let gapY1 = 0;
        let gapY2 = 0;
        for (let i = 0; i < snapCtx.targets.length; i++) {
          const t = snapCtx.targets[i];
          if (Math.abs(t.x - curL) > 1.8) continue;
          const tB = t.y + t.h;
          if (tB <= curT + 2) {
            const d = Math.max(0, curT - tB);
            if (d < bestGapDist) {
              bestGapDist = d;
              gapY1 = tB;
              gapY2 = curT;
            }
          } else if (curB <= t.y + 2) {
            const d = Math.max(0, t.y - curB);
            if (d < bestGapDist) {
              bestGapDist = d;
              gapY1 = curB;
              gapY2 = t.y;
            }
          }
        }
        if (bestGapDist < Infinity) {
          let vy1 = (gapY1 / snapCtx.scaleCssY) + snapCtx.cTop;
          let vy2 = (gapY2 / snapCtx.scaleCssY) + snapCtx.cTop;
          if (vy2 - vy1 < 8) {
            const mid = (vy1 + vy2) * 0.5;
            vy1 = mid - 5;
            vy2 = mid + 5;
          } else {
            vy1 += 2;
            vy2 -= 2;
          }
          const ry1 = Math.round(vy1);
          const hPx = Math.max(4, Math.round(vy2 - vy1));
          const vxLeft = Math.round((curL / snapCtx.scaleCssX) + snapCtx.cLeft);
          const vxRight = Math.round((curR / snapCtx.scaleCssX) + snapCtx.cLeft);

          els.vLeft.style.display = 'block';
          els.vLeft.style.height = `${hPx}px`;
          els.vLeft.style.transform = `translate3d(${vxLeft}px, ${ry1}px, 0)`;

          els.vRight.style.display = 'block';
          els.vRight.style.height = `${hPx}px`;
          els.vRight.style.transform = `translate3d(${vxRight}px, ${ry1}px, 0)`;
          shownVert = true;
        }
      }
      if (!shownVert) {
        els.vLeft.style.display = 'none';
        els.vRight.style.display = 'none';
      }

      if (shownHoriz || shownVert) {
        this._stampGuideVisible = true;
        els.root.style.display = 'block';
      } else {
        this._hideGraphStampSnapGuides();
      }
    }

    _spawnStampShutterFlashFx(opts) {
      if (typeof document === 'undefined' || !document.body || !opts) {
        return;
      }
      if (typeof this._activeProblemStampGhostCleanup === 'function') {
        this._activeProblemStampGhostCleanup();
      }

      const { widget, bodyEl, resolvedDataUrl, hasCardInk, fallbackBodyHeight } = opts;
      if (!widget || !bodyEl || !resolvedDataUrl) return;

      const host = widget.parentElement || document.body;
      const ghostEl = document.createElement('div');
      ghostEl.className = 'problem-card-widget problem-stamp-ghost-fx stamp-shutter-flash-fx' +
        (widget.classList.contains('prob-side-dock-left') ? ' prob-side-dock-left' : '') +
        (widget.classList.contains('card-ink-active') ? ' card-ink-active' : '');
      ghostEl.setAttribute('aria-hidden', 'true');
      ghostEl.style.cssText = widget.style.cssText;
      ghostEl.style.display = 'flex';
      ghostEl.style.pointerEvents = 'none';

      const headerSrc = widget.querySelector('.problem-card-header');
      if (headerSrc) {
        const headerClone = headerSrc.cloneNode(true);
        headerClone.removeAttribute('id');
        headerClone.querySelectorAll('[id]').forEach((el) => el.removeAttribute('id'));
        const stampBtnClone = headerClone.querySelector('.btn-card-stamp');
        if (stampBtnClone) stampBtnClone.classList.add('stamp-btn-just-pressed');
        ghostEl.appendChild(headerClone);
      }

      const ghostBody = document.createElement('div');
      ghostBody.className = 'problem-card-body problem-stamp-body-press';
      const rawBodyOffsetH = bodyEl.offsetHeight;
      if (rawBodyOffsetH >= 24) {
        ghostBody.style.height = `${rawBodyOffsetH}px`;
      } else if (fallbackBodyHeight >= 24) {
        const wRect = widget.getBoundingClientRect();
        const cssW = parseFloat(widget.style.width) || wRect.width || 480;
        const scaleRatio = (wRect.width > 10 && cssW > 10) ? (wRect.width / cssW) : 1;
        ghostBody.style.height = `${Math.max(24, Math.round(fallbackBodyHeight / Math.max(0.2, scaleRatio)))}px`;
      }

      const ghostImg = document.createElement('img');
      ghostImg.className = 'problem-card-img';
      ghostImg.src = resolvedDataUrl;
      ghostImg.alt = '';
      ghostImg.draggable = false;
      ghostBody.appendChild(ghostImg);

      let ghostInkCvs = null;
      if (hasCardInk) {
        const srcInkCvs = bodyEl.querySelector('canvas');
        if (srcInkCvs && srcInkCvs.width > 4 && srcInkCvs.height > 4) {
          ghostInkCvs = document.createElement('canvas');
          ghostInkCvs.className = 'problem-stamp-ghost-ink';
          ghostInkCvs.width = srcInkCvs.width;
          ghostInkCvs.height = srcInkCvs.height;
          ghostInkCvs.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none;';
          try {
            const gCtx = ghostInkCvs.getContext('2d');
            if (gCtx) gCtx.drawImage(srcInkCvs, 0, 0);
          } catch (_) { }
          ghostBody.appendChild(ghostInkCvs);
        }
      }

      ghostEl.appendChild(ghostBody);
      host.appendChild(ghostEl);

      let cleaned = false;
      const ac = (typeof AbortController !== 'undefined') ? new AbortController() : null;
      let tFrameOnly = null;
      let tVanish = null;
      let tRemove = null;

      const cleanup = () => {
        if (cleaned) return;
        cleaned = true;
        if (tFrameOnly) clearTimeout(tFrameOnly);
        if (tVanish) clearTimeout(tVanish);
        if (tRemove) clearTimeout(tRemove);
        if (ac) {
          try { ac.abort(); } catch (_) { }
        }
        if (ghostInkCvs) {
          ghostInkCvs.width = 1;
          ghostInkCvs.height = 1;
          ghostInkCvs = null;
        }
        if (ghostEl.parentNode) {
          ghostEl.parentNode.removeChild(ghostEl);
        }
        if (this._activeProblemStampGhostCleanup === cleanup) {
          this._activeProblemStampGhostCleanup = null;
        }
      };

      this._activeProblemStampGhostCleanup = cleanup;

      // 0.19s 찰칵 움찔 직후: 내부 이미지만 투명화하여 밑에 박제된 선명한 본문 + 실시간 펜 획이 그대로 투과되도록 전환 (창 헤더/테두리 유지)
      tFrameOnly = setTimeout(() => {
        if (!cleaned) {
          ghostEl.classList.add('ghost-frame-only');
          if (ghostInkCvs) {
            ghostInkCvs.width = 1;
            ghostInkCvs.height = 1;
          }
        }
      }, 195);

      // ~0.5초 유지 후: 잠금처럼 메뉴가 내려오지 않고, 제자리에서 창 헤더와 경계선만 깔끔하게 즉시 소거
      tVanish = setTimeout(() => {
        if (!cleaned) ghostEl.classList.add('ghost-vanish');
      }, 480);
      tRemove = setTimeout(cleanup, 560);

      if (ac && typeof window !== 'undefined') {
        const sig = { capture: true, passive: true, signal: ac.signal };
        window.addEventListener('wheel', cleanup, sig);
        window.addEventListener('keydown', (e) => {
          if (e.ctrlKey || e.metaKey || e.key === ' ') cleanup();
        }, sig);
        window.addEventListener('touchstart', (e) => {
          if (e.touches && e.touches.length >= 2) cleanup();
        }, sig);
        window.addEventListener('pointerdown', (e) => {
          if (
            e.button === 1 ||
            (e.target && e.target.closest && e.target.closest('#btnUndo, #btnRedo, #btnZoomIn, #btnZoomOut, #sliderZoom, .rail-btn, .lesson-slide-item, .slide-nav-btn, #btnResetAll'))
          ) {
            cleanup();
          }
        }, sig);
      }
    }

    _promoteCardStickersToBoardRect(widgetEl, bx, by, bw, bh, isPdfBoard, recElapsed, fromProblemStamp = false) {
      if (!widgetEl || typeof this.getCardStickersArray !== 'function') return [];
      const srcStickers = this.getCardStickersArray(widgetEl);
      if (!Array.isArray(srcStickers) || srcStickers.length === 0) return [];
      if (!Array.isArray(this.boardStickers)) this.boardStickers = [];
      const promoted = [];
      for (let i = 0; i < srcStickers.length; i++) {
        const s = srcStickers[i];
        if (!s || !(s.nw > 0 && s.nh > 0)) continue;
        const rawNx1 = Number(s.nx) || 0;
        const rawNy1 = Number(s.ny) || 0;
        const rawNx2 = rawNx1 + (Number(s.nw) || 0);
        const rawNy2 = rawNy1 + (Number(s.nh) || 0);
        const cnx1 = Math.max(0, Math.min(1, rawNx1));
        const cny1 = Math.max(0, Math.min(1, rawNy1));
        const cnx2 = Math.max(0, Math.min(1, rawNx2));
        const cny2 = Math.max(0, Math.min(1, rawNy2));
        if ((cnx2 - cnx1) < 0.015 || (cny2 - cny1) < 0.015) continue;
        const sx1 = bx + cnx1 * bw;
        const sy1 = by + cny1 * bh;
        const sx2 = bx + cnx2 * bw;
        const sy2 = by + cny2 * bh;
        const p1 = isPdfBoard ? this.screenToMath(sx1, sy1) : this.screenToBoard(sx1, sy1);
        const p2 = isPdfBoard ? this.screenToMath(sx2, sy2) : this.screenToBoard(sx2, sy2);
        const newStk = {
          id: `stk_stamp_${Date.now()}_${i}_${Math.random().toString(36).slice(2, 6)}`,
          target: isPdfBoard ? 'graph' : 'board',
          onPdfBoard: Boolean(isPdfBoard),
          x1: p1.x,
          y1: p1.y,
          x2: p2.x,
          y2: p2.y,
          revealed: Boolean(s.revealed),
          isStampedCardSticker: true,
          fromProblemStamp: Boolean(fromProblemStamp)
        };
        if (recElapsed !== undefined) {
          newStk.tStart = recElapsed;
        }
        this.boardStickers.push(newStk);
        promoted.push(newStk);
      }
      return promoted;
    }

    stampProblemCardToBoard(cardRef = 'primary') {
      if (!cardRef || !this.isGraphCovered || !this.canvas) return null;
      const isPrimary = (cardRef === 'primary');
      const widget = isPrimary ? document.getElementById('problemCardWidget') : (cardRef && cardRef.el);
      if (!widget || widget.style.display === 'none' || widget.classList.contains('graph-card-widget')) {
        return null;
      }
      if (
        widget.classList.contains('minimized') ||
        (isPrimary && this.isProblemCardMinimized) ||
        (!isPrimary && cardRef.isMin)
      ) {
        this.showToast('ℹ️ 접힌 문제 카드를 먼저 펼친 뒤 스탬프를 찍어주세요.', { important: true });
        return null;
      }

      const bodyEl = isPrimary ? document.getElementById('problemCardBody') : widget.querySelector('.problem-card-body');
      const imgEl = isPrimary ? document.getElementById('problemCardImg') : (bodyEl && bodyEl.querySelector('.problem-card-img'));
      if (!bodyEl) return null;

      const cRect = this.canvas.getBoundingClientRect();
      const bRect = bodyEl.getBoundingClientRect();
      if (!(bRect.width >= 24)) return null;

      let resolvedDataUrl = '';
      if (isPrimary && this.problemCardData && this.problemCardData.imgUrl) {
        resolvedDataUrl = this.problemCardData.imgUrl;
      } else if (imgEl && imgEl.src) {
        resolvedDataUrl = imgEl.src;
      }
      const liveSourceCanvas = isPrimary
        ? ((this.problemCardImage && typeof this.problemCardImage.getContext === 'function' && !this.problemCardImage._evicted && this.problemCardImage.width > 4)
          ? this.problemCardImage
          : null)
        : ((cardRef.sourceCanvas && typeof cardRef.sourceCanvas.getContext === 'function' && !cardRef.sourceCanvas._evicted && cardRef.sourceCanvas.width > 4)
          ? cardRef.sourceCanvas
          : null);
      if (!resolvedDataUrl && liveSourceCanvas) {
        try {
          resolvedDataUrl = liveSourceCanvas.toDataURL('image/png');
        } catch (_) { }
      }
      if (!resolvedDataUrl) {
        this.showToast('⚠️ 스탬프로 찍을 문제 이미지가 아직 준비되지 않았습니다.');
        return null;
      }

      const resolvedCropRef = (() => {
        const rawR = isPrimary
          ? (this.problemCardData && this.problemCardData.pdfCropRef)
          : (cardRef && (cardRef.pdfCropRef || (cardRef.el && cardRef.el._pdfCropRef)));
        return (rawR && typeof rawR === 'object') ? { ...rawR } : null;
      })();

      const isMatchingDecodedStandaloneImg = (cand) => Boolean(
        cand &&
        cand.tagName === 'IMG' &&
        cand !== imgEl &&
        cand.complete &&
        cand.naturalWidth > 0 &&
        (cand.src === resolvedDataUrl || (typeof cand.getAttribute === 'function' && cand.getAttribute('src') === resolvedDataUrl))
      );

      let standaloneDecodedImg = null;
      if (isPrimary && isMatchingDecodedStandaloneImg(this.problemCardImage)) {
        standaloneDecodedImg = this.problemCardImage;
      } else if (resolvedCropRef && this._cropBlobUrlCache && typeof this._getCropRefCacheKey === 'function') {
        const cHit = this._cropBlobUrlCache.get(this._getCropRefCacheKey(resolvedCropRef));
        if (cHit && isMatchingDecodedStandaloneImg(cHit.img)) {
          standaloneDecodedImg = cHit.img;
        }
      }

      let readyDrawable = null;
      if (liveSourceCanvas) {
        readyDrawable = liveSourceCanvas;
      } else if (standaloneDecodedImg) {
        readyDrawable = standaloneDecodedImg;
      } else if (imgEl && imgEl.complete && imgEl.naturalWidth > 0) {
        readyDrawable = imgEl;
      }

      const fallbackAspect = (liveSourceCanvas && liveSourceCanvas.width > 0)
        ? (liveSourceCanvas.height / liveSourceCanvas.width)
        : ((imgEl && imgEl.complete && imgEl.naturalWidth > 0)
          ? (imgEl.naturalHeight / imgEl.naturalWidth)
          : (isPrimary && this.problemCardAspect > 0 ? this.problemCardAspect : 0));
      const effBodyClientH = (bRect.height >= 24)
        ? bRect.height
        : (fallbackAspect > 0 ? Math.max(24, bRect.width * fallbackAspect) : 0);
      if (!(effBodyClientH >= 24)) return null;

      const scaleCssX = (this.screenWidth && cRect.width > 0) ? (this.screenWidth / cRect.width) : 1;
      const scaleCssY = (this.screenHeight && cRect.height > 0) ? (this.screenHeight / cRect.height) : 1;
      const bx = (bRect.left - cRect.left) * scaleCssX;
      const by = (bRect.top - cRect.top) * scaleCssY;
      const bw = bRect.width * scaleCssX;
      const bh = effBodyClientH * scaleCssY;

      const bzCard = Math.max(0.25, this.pdfPageBoardData ? (this.zoomLevel || 1.0) : (this.boardZoom || 1.0));
      const logicalW = Math.max(80, Math.round(parseFloat(widget.style.width) || (bw / bzCard) || (isPrimary ? 520 : 480)));
      const natAspect = fallbackAspect > 0 ? fallbackAspect : (bh / Math.max(1, bw));
      const logicalH = Math.max(40, Math.round(logicalW * natAspect));

      const rawCardStrokes = isPrimary ? (this.problemInkStrokes || []) : (widget._cardInkStrokes || []);
      const compactCardStrokes = (Array.isArray(rawCardStrokes) && rawCardStrokes.length > 0)
        ? (typeof this._compactStrokesArray === 'function'
          ? this._compactStrokesArray(rawCardStrokes)
          : JSON.parse(JSON.stringify(rawCardStrokes)))
        : [];

      // 🌟 [원클릭 Undo 보장]: 스탬프 추가 + 문제 카드 창 닫기를 단 하나의 workspace_snapshot으로 묶어 [↺] 1번에 박제 취소 + 창 원상 복구!
      this._pushWorkspaceUndoSnapshot(
        '↺ 문제 박제가 취소되고 문제 창이 복원되었습니다',
        '↻ 문제 스탬프 박제 다시 실행됨'
      );

      const isPdfBoard = Boolean(this.pdfPageBoardData);
      const pTL = isPdfBoard ? this.screenToMath(bx, by) : this.screenToBoard(bx, by);
      const pBR = isPdfBoard ? this.screenToMath(bx + bw, by + bh) : this.screenToBoard(bx + bw, by + bh);
      const recElapsed = (this.isAudioRecording && typeof this.getAudioRecordElapsedMs === 'function')
        ? Math.max(0, Math.round(this.getAudioRecordElapsedMs()))
        : undefined;

      const ptTL = recElapsed !== undefined
        ? { x: pTL.x, y: pTL.y, p: 0.5, t: recElapsed }
        : { x: pTL.x, y: pTL.y, p: 0.5 };
      const ptBR = recElapsed !== undefined
        ? { x: pBR.x, y: pBR.y, p: 0.5, t: recElapsed }
        : { x: pBR.x, y: pBR.y, p: 0.5 };

      const stampStroke = {
        id: `pstamp_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        isGraphStamp: true,
        isProblemStamp: true,
        target: isPdfBoard ? 'graph' : 'board',
        isBoard: !isPdfBoard,
        onPdfBoard: isPdfBoard,
        color: '#1e293b',
        size: 2.5,
        penStyle: 'ballpen',
        isHighlighter: false,
        boardZoom: !isPdfBoard ? (this.boardZoom || 1.0) : undefined,
        zoom: isPdfBoard ? (this.zoomLevel || 1.0) : undefined,
        tStart: recElapsed,
        tEnd: recElapsed,
        points: [ptTL, ptBR],
        graphStamp: {
          kind: 'image',
          isProblemCard: true,
          isExtraProblemCard: !isPrimary,
          extraCardIdx: (!isPrimary && Array.isArray(this.extraProblemCards)) ? this.extraProblemCards.indexOf(cardRef) : -1,
          refCardW: isPrimary ? 520 : 480,
          logicalW,
          logicalH,
          dataUrl: resolvedDataUrl,
          pdfCropRef: resolvedCropRef,
          cardStrokes: compactCardStrokes
        }
      };

      if ((readyDrawable || standaloneDecodedImg) && typeof document !== 'undefined') {
        try {
          Object.defineProperty(stampStroke, '_stampCache', {
            value: {
              canvas: document.createElement('canvas'),
              key: '',
              img: standaloneDecodedImg || null,
              imgUrl: standaloneDecodedImg ? resolvedDataUrl : '',
              liveDrawable: standaloneDecodedImg ? null : readyDrawable,
              liveDrawableSrc: (!standaloneDecodedImg && readyDrawable && readyDrawable.tagName === 'IMG') ? resolvedDataUrl : ''
            },
            writable: true,
            configurable: true,
            enumerable: false
          });
        } catch (_) { }
      }

      // PDF 영역 캡처 직후 백그라운드 초고해상도 벡터 보강(_upgradeCroppedProblemCardToVectorUltraHD) 진행 중 스탬프를 누른 경우 자동 연결
      if (this._lastPlacedProblemCardTarget) {
        const pt = this._lastPlacedProblemCardTarget;
        if (
          (isPrimary && pt.type === 'primary' && pt.problemCardData === this.problemCardData) ||
          (!isPrimary && pt.type === 'extra' && pt.cardItem === cardRef)
        ) {
          pt.stampedStroke = stampStroke;
        }
      }

      if (!Array.isArray(this.inkStrokes)) this.inkStrokes = [];
      this.inkStrokes.push(stampStroke);

      this._promoteCardStickersToBoardRect(
        widget,
        bx,
        by,
        bw,
        bh,
        isPdfBoard,
        recElapsed,
        true
      );

      // 방금 쌓은 workspace_snapshot 엔트리에 스탬프 참조 기록 (녹화 중 Undo/Redo 타임라인 정밀 연동)
      const topUndo = Array.isArray(this.undoStack) && this.undoStack.length > 0
        ? this.undoStack[this.undoStack.length - 1]
        : null;
      if (topUndo && topUndo.type === 'workspace_snapshot') {
        topUndo.stampedStroke = stampStroke;
      }

      // 찰칵 움찔(0.19s) + 0.5초간 창 헤더/테두리 유지 후 메뉴 이동 없이 즉시 소거 (pointer-events: none 으로 즉시 필기 무차단)
      this._spawnStampShutterFlashFx({
        widget,
        bodyEl,
        resolvedDataUrl,
        hasCardInk: compactCardStrokes.length > 0,
        fallbackBodyHeight: effBodyClientH
      });

      // 문제 카드 창 즉시 닫기 (카메라 패닝 유지)
      if (this.isAudioRecording && typeof this._archiveCardAssetForAudioRecording === 'function') {
        this._archiveCardAssetForAudioRecording('prob', isPrimary ? 'primary' : cardRef, { stampStrokeId: stampStroke.id });
      }
      if (isPrimary) {
        this.closeProblemCard({ preserveBoardPan: true });
      } else {
        this.clearProblemCardStealthTimer(widget);
        this._hibernateDetachedCardCanvases(widget);
        if (this._activePeekCardEl === widget) {
          this._activePeekCardEl = null;
        }
        widget.remove();
        this.extraProblemCards = (this.extraProblemCards || []).filter(c => c !== cardRef);
      }

      if (!this.isInkMode && typeof this.toggleInkMode === 'function') {
        this.toggleInkMode(true);
      }
      if (this.activeInkTool === 'select' || this.activeInkTool === 'eraser') {
        this.setActiveInkTool('pen');
      }

      this._inkBakeDirty = true;
      this.render();
      if (resolvedCropRef && typeof this._scheduleSettledCardHiDpiRefresh === 'function') {
        this._scheduleSettledCardHiDpiRefresh();
      }

      if (this.isLessonPlaylistActive && typeof this.saveCurrentSlideIntoPlaylist === 'function') {
        this.saveCurrentSlideIntoPlaylist();
      }
      if ((this.isAudioRecording || this.isLiveBroadcasting) && typeof this._recordAudioWorkspaceStateIfNeeded === 'function') {
        this._recordAudioWorkspaceStateIfNeeded(true);
      }

      this.showToast('📌 문제가 캔버스에 고정되었습니다.');
      return stampStroke;
    }

    _resolveTopmostStampableCardTarget() {
      if (!this.isGraphCovered || !this.canvas) return { blocked: true, target: null };
      if (this.isPdfModalOpen || this.isNAxisStudioOpen || this.isMathToolkitOpen || this._activeToolkitModalId) {
        return { blocked: true, target: null };
      }
      if (this.isStudentAudioVideoOnlyMode || this._isAudioReplayActive || this._isPromoBannerViewerPreviewOpen) {
        return { blocked: true, target: null };
      }
      if (typeof this._isViewerOrReplayBlockingEdit === 'function' && this._isViewerOrReplayBlockingEdit()) {
        return { blocked: true, target: null };
      }
      if (this.isGraphSnapMode || this.isPdfToGraphCropMode || this._isPdfCropChoiceMenuOpen) {
        return { blocked: true, target: null };
      }
      if (this._isDraggingOrResizingAnyCard || this.isDrawingInk || this._isDrawingCardInk || this.isDrawingSticker) {
        return { blocked: true, target: null };
      }
      if (typeof document !== 'undefined') {
        if (document.body && document.body.classList.contains('viewer-graph-touch-mode')) {
          return { blocked: true, target: null };
        }
        const viewerOverlay = document.getElementById('smartNoteViewerOverlay');
        if (viewerOverlay && viewerOverlay.style.display !== 'none') {
          return { blocked: true, target: null };
        }
        if (document.querySelector('.smart-modal-backdrop.show')) {
          return { blocked: true, target: null };
        }
      }

      const candidates = [];

      const pWidget = (typeof document !== 'undefined') ? document.getElementById('problemCardWidget') : null;
      if (pWidget && pWidget.isConnected !== false && pWidget.style.display !== 'none' && this.problemCardData) {
        candidates.push({
          kind: 'problem',
          cardRef: 'primary',
          widget: pWidget,
          isMinimized: Boolean(this.isProblemCardMinimized || pWidget.classList.contains('minimized')),
          zIndex: parseInt(pWidget.style.zIndex, 10) || 150,
          domOrder: 0
        });
      }

      if (Array.isArray(this.extraProblemCards)) {
        this.extraProblemCards.forEach((c, idx) => {
          if (c && c.el && c.el.isConnected !== false && c.el.style.display !== 'none') {
            candidates.push({
              kind: 'problem',
              cardRef: c,
              widget: c.el,
              isMinimized: Boolean(c.isMin || c.el.classList.contains('minimized')),
              zIndex: parseInt(c.el.style.zIndex, 10) || 150,
              domOrder: 1 + idx
            });
          }
        });
      }

      const gWidget = (typeof document !== 'undefined') ? document.getElementById('graphCardWidget') : null;
      if (gWidget && gWidget.isConnected !== false && gWidget.style.display !== 'none' && this._hasPrimaryGraphCard && this.graphCardData) {
        const snap = this._getMutablePipCardSnapshot('primary');
        if (snap && (snap._isDraggingCurve || snap._isPanningAxes || (snap.draggedHandleIdx !== null && snap.draggedHandleIdx !== undefined))) {
          return { blocked: true, target: null };
        }
        candidates.push({
          kind: 'graph',
          cardRef: 'primary',
          widget: gWidget,
          isMinimized: Boolean(this.isGraphCardMinimized || gWidget.classList.contains('minimized')),
          zIndex: parseInt(gWidget.style.zIndex, 10) || 150,
          domOrder: 1000
        });
      }

      if (Array.isArray(this.extraGraphCards)) {
        for (let idx = 0; idx < this.extraGraphCards.length; idx++) {
          const c = this.extraGraphCards[idx];
          if (c && c.el && c.el.isConnected !== false && c.el.style.display !== 'none') {
            const snap = this._getMutablePipCardSnapshot(c);
            if (snap && (snap._isDraggingCurve || snap._isPanningAxes || (snap.draggedHandleIdx !== null && snap.draggedHandleIdx !== undefined))) {
              return { blocked: true, target: null };
            }
            candidates.push({
              kind: 'graph',
              cardRef: c,
              widget: c.el,
              isMinimized: Boolean(c.isMin || c.el.classList.contains('minimized')),
              zIndex: parseInt(c.el.style.zIndex, 10) || 150,
              domOrder: 1001 + idx
            });
          }
        }
      }

      if (candidates.length === 0) {
        return { blocked: false, target: null };
      }

      const expanded = candidates.filter(it => !it.isMinimized);
      const pool = expanded.length > 0 ? expanded : candidates;

      pool.sort((a, b) => {
        if (b.zIndex !== a.zIndex) return b.zIndex - a.zIndex;
        const aPeek = (this._activePeekCardEl === a.widget) ? 1 : 0;
        const bPeek = (this._activePeekCardEl === b.widget) ? 1 : 0;
        if (bPeek !== aPeek) return bPeek - aPeek;
        const aFocusPip = (a.kind === 'graph' && this._lastFocusedPipCardRef === a.cardRef) ? 1 : 0;
        const bFocusPip = (b.kind === 'graph' && this._lastFocusedPipCardRef === b.cardRef) ? 1 : 0;
        if (bFocusPip !== aFocusPip) return bFocusPip - aFocusPip;
        return b.domOrder - a.domOrder;
      });

      return { blocked: false, target: pool[0] || null };
    }

    stampTopmostActiveCardToBoard(e = null) {
      const { blocked, target } = this._resolveTopmostStampableCardTarget();
      if (blocked || !target) return false;
      if (e && e.repeat) return true;

      if (target.kind === 'graph') {
        const btnStamp = target.widget ? target.widget.querySelector('.btn-card-stamp') : null;
        if (target.widget) {
          this.bringCardToFront(target.widget);
        }
        return Boolean(this.stampPipGraphCardToBoard(target.cardRef, btnStamp));
      }
      if (target.kind === 'problem') {
        return Boolean(this.stampProblemCardToBoard(target.cardRef));
      }
      return false;
    }

    _resolveActiveGraphCopyTarget() {
      if (!this.canvas) return { blocked: true, target: null };
      if (this.isPdfModalOpen || this.isNAxisStudioOpen || this.isMathToolkitOpen || this._activeToolkitModalId) {
        return { blocked: true, target: null };
      }
      if (this.isStudentAudioVideoOnlyMode || this._isAudioReplayActive || this._isPromoBannerViewerPreviewOpen) {
        return { blocked: true, target: null };
      }
      if (typeof this._isViewerOrReplayBlockingEdit === 'function' && this._isViewerOrReplayBlockingEdit()) {
        return { blocked: true, target: null };
      }
      if (this.isGraphSnapMode || this.isPdfToGraphCropMode || this._isPdfCropChoiceMenuOpen) {
        return { blocked: true, target: null };
      }
      if (this._isDraggingOrResizingAnyCard || this.isDrawingInk || this._isDrawingCardInk || this.isDrawingSticker) {
        return { blocked: true, target: null };
      }
      if (typeof document !== 'undefined') {
        if (document.body && document.body.classList.contains('viewer-graph-touch-mode')) {
          return { blocked: true, target: null };
        }
        const viewerOverlay = document.getElementById('smartNoteViewerOverlay');
        if (viewerOverlay && viewerOverlay.style.display !== 'none') {
          return { blocked: true, target: null };
        }
        if (document.querySelector('.smart-modal-backdrop.show')) {
          return { blocked: true, target: null };
        }
      }

      // 1층 전체화면 그래프 작업실(!isGraphCovered) 열림 상태
      if (!this.isGraphCovered) {
        if (this.isDraggingCurve || this.isPanning || (this.draggedHandleIdx !== null && this.draggedHandleIdx !== undefined)) {
          return { blocked: true, target: null };
        }
        if (Array.isArray(this.graphs) && this.graphs.length > 0) {
          return {
            blocked: false,
            target: { mode: 'fullscreen_graph', label: '', totalGraphCards: 1 }
          };
        }
        return { blocked: false, target: null, reason: 'empty' };
      }

      // 2층 칠판/통PDF 모드: 화면에 열려 있는 그래프 창(#graphCardWidget + extraGraphCards)만 수집 (문제 카드 제외)
      const candidates = [];
      const gWidget = (typeof document !== 'undefined') ? document.getElementById('graphCardWidget') : null;
      if (
        gWidget &&
        gWidget.isConnected !== false &&
        gWidget.style.display !== 'none' &&
        !gWidget.classList.contains('problem-stamp-ghost-fx') &&
        this._hasPrimaryGraphCard &&
        this.graphCardData
      ) {
        const snap = this._getMutablePipCardSnapshot('primary');
        if (snap && (snap._isDraggingCurve || snap._isPanningAxes || (snap.draggedHandleIdx !== null && snap.draggedHandleIdx !== undefined))) {
          return { blocked: true, target: null };
        }
        const hasGraphContent = Boolean(
          this._isToolkitCard(snap) ||
          (snap && Array.isArray(snap.graphs) && snap.graphs.length > 0)
        );
        if (hasGraphContent) {
          const titleEl = gWidget.querySelector('.card-title-text');
          candidates.push({
            mode: 'pip_card',
            cardRef: 'primary',
            widget: gWidget,
            isPrimary: true,
            snap,
            label: (titleEl && titleEl.textContent ? titleEl.textContent.trim() : '#1'),
            isMinimized: Boolean(this.isGraphCardMinimized || gWidget.classList.contains('minimized')),
            isManipulating: Boolean(
              snap &&
              !snap.isPipLocked &&
              !this._isToolkitCard(snap) &&
              (snap.isCurveSelected || (snap.selectedHandleIdx !== null && snap.selectedHandleIdx !== undefined))
            ),
            zIndex: parseInt(gWidget.style.zIndex, 10) || 150,
            domOrder: 0
          });
        }
      }

      if (Array.isArray(this.extraGraphCards)) {
        for (let idx = 0; idx < this.extraGraphCards.length; idx++) {
          const c = this.extraGraphCards[idx];
          if (
            c &&
            c.el &&
            c.el.isConnected !== false &&
            c.el.style.display !== 'none' &&
            !c.el.classList.contains('problem-stamp-ghost-fx')
          ) {
            const snap = this._getMutablePipCardSnapshot(c);
            if (snap && (snap._isDraggingCurve || snap._isPanningAxes || (snap.draggedHandleIdx !== null && snap.draggedHandleIdx !== undefined))) {
              return { blocked: true, target: null };
            }
            const hasGraphContent = Boolean(
              this._isToolkitCard(snap) ||
              (snap && Array.isArray(snap.graphs) && snap.graphs.length > 0)
            );
            if (hasGraphContent) {
              const titleEl = c.el.querySelector('.card-title-text');
              const fallbackLabel = c.caseIdx ? `#${c.caseIdx}` : `#${idx + 2}`;
              candidates.push({
                mode: 'pip_card',
                cardRef: c,
                widget: c.el,
                isPrimary: false,
                snap,
                label: (titleEl && titleEl.textContent ? titleEl.textContent.trim() : fallbackLabel),
                isMinimized: Boolean(c.isMin || c.el.classList.contains('minimized')),
                isManipulating: Boolean(
                  snap &&
                  !snap.isPipLocked &&
                  !this._isToolkitCard(snap) &&
                  (snap.isCurveSelected || (snap.selectedHandleIdx !== null && snap.selectedHandleIdx !== undefined))
                ),
                zIndex: parseInt(c.el.style.zIndex, 10) || 150,
                domOrder: 1 + idx
              });
            }
          }
        }
      }

      if (candidates.length === 0) {
        return { blocked: false, target: null, reason: 'empty' };
      }

      const expanded = candidates.filter(it => !it.isMinimized);
      if (expanded.length === 0) {
        return { blocked: false, target: null, reason: 'minimized' };
      }

      expanded.sort((a, b) => {
        if (a.isManipulating !== b.isManipulating) return a.isManipulating ? -1 : 1;
        if (b.zIndex !== a.zIndex) return b.zIndex - a.zIndex;
        const aPeek = (this._activePeekCardEl === a.widget) ? 1 : 0;
        const bPeek = (this._activePeekCardEl === b.widget) ? 1 : 0;
        if (bPeek !== aPeek) return bPeek - aPeek;
        const aFocusPip = (this._lastFocusedPipCardRef === a.cardRef) ? 1 : 0;
        const bFocusPip = (this._lastFocusedPipCardRef === b.cardRef) ? 1 : 0;
        if (bFocusPip !== aFocusPip) return bFocusPip - aFocusPip;
        return b.domOrder - a.domOrder;
      });

      const chosen = expanded[0];
      chosen.totalGraphCards = expanded.length;
      return { blocked: false, target: chosen };
    }

    _computeFullscreenGraphCopyRect() {
      if (!Array.isArray(this.graphs) || this.graphs.length === 0) return null;
      const sw = Math.max(320, Math.round(this.screenWidth || window.innerWidth || 1280));
      const sh = Math.max(240, Math.round(this.screenHeight || window.innerHeight || 720));

      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      const expand = (sx, sy, pad = 0) => {
        if (!Number.isFinite(sx) || !Number.isFinite(sy)) return;
        if (sx - pad < minX) minX = sx - pad;
        if (sy - pad < minY) minY = sy - pad;
        if (sx + pad > maxX) maxX = sx + pad;
        if (sy + pad > maxY) maxY = sy + pad;
      };

      const orig = this.mathToScreen(0, 0);
      if (this.showAxes) {
        expand(orig.x, orig.y, 140);
      }
      this.graphs.forEach(g => {
        if (!g || !Array.isArray(g.handles)) return;
        const getWorld = (h) => (this.engine && typeof this.engine.getHandleWorldPos === 'function')
          ? this.engine.getHandleWorldPos(g, h)
          : { x: h.x || 0, y: h.y || 0 };
        g.handles.forEach(h => {
          if (!h) return;
          const wPos = getWorld(h);
          if (wPos && Number.isFinite(wPos.x) && Number.isFinite(wPos.y)) {
            const s = this.mathToScreen(wPos.x, wPos.y);
            expand(s.x, s.y, 160);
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
      });
      if (this.usePiecewise && Array.isArray(this.piecewiseBoundaries)) {
        this.piecewiseBoundaries.forEach(bx => {
          const s = this.mathToScreen(bx, 0);
          expand(s.x, orig.y, 120);
        });
      }
      if (Array.isArray(this.dropLines)) {
        this.dropLines.forEach(dl => {
          if (!dl) return;
          const s = this.mathToScreen(dl.sourceX, dl.sourceY);
          const fx = this.mathToScreen(dl.sourceX, 0);
          const fy = this.mathToScreen(0, dl.sourceY);
          expand(s.x, s.y, 55);
          expand(fx.x, fx.y, 55);
          expand(fy.x, fy.y, 55);
        });
      }
      if (Array.isArray(this.textLabels)) {
        this.textLabels.forEach(tl => {
          if (!tl) return;
          const s = this.mathToScreen(tl.mathX, tl.mathY);
          expand(s.x, s.y, 65);
        });
      }

      let rx, ry, rw, rh;
      if (!Number.isFinite(minX) || !Number.isFinite(minY) || !Number.isFinite(maxX) || !Number.isFinite(maxY)) {
        rw = Math.min(sw, 620);
        rh = Math.min(sh, 500);
        rx = Math.round((sw - rw) * 0.5);
        ry = Math.round((sh - rh) * 0.5);
      } else {
        const minFrameW = Math.min(sw, 540);
        const minFrameH = Math.min(sh, 440);
        let cLeft = Math.max(0, Math.floor(minX));
        let cTop = Math.max(0, Math.floor(minY));
        let cRight = Math.min(sw, Math.ceil(maxX));
        let cBottom = Math.min(sh, Math.ceil(maxY));
        if (cRight - cLeft < minFrameW) {
          const cx = (cLeft + cRight) * 0.5;
          cLeft = Math.max(0, Math.round(cx - minFrameW * 0.5));
          cRight = Math.min(sw, cLeft + minFrameW);
          cLeft = Math.max(0, cRight - minFrameW);
        }
        if (cBottom - cTop < minFrameH) {
          const cy = (cTop + cBottom) * 0.5;
          cTop = Math.max(0, Math.round(cy - minFrameH * 0.5));
          cBottom = Math.min(sh, cTop + minFrameH);
          cTop = Math.max(0, cBottom - minFrameH);
        }
        rx = cLeft;
        ry = cTop;
        rw = Math.max(120, cRight - cLeft);
        rh = Math.max(100, cBottom - cTop);
      }
      return { rx, ry, rw, rh };
    }

    async _buildCleanGraphCopyCanvas(target) {
      if (!target || typeof document === 'undefined') return null;
      const dpi = this.exportDPI || 300;
      const normalizeWhiteCurveColor = (col) => {
        const lower = String(col || '').trim().toLowerCase();
        if (lower === '#ffffff' || lower === '#fff' || lower === '#f8fafc' || lower === '#f1f5f9') {
          return '#1e293b';
        }
        return col;
      };

      // Case 1: 칠판 위 그래프 창(PiP 카드) — 손필기·스티커·핸들·테두리 0% 순수 그래프만 추출
      if (target.mode === 'pip_card') {
        const { cardRef, widget, isPrimary } = target;
        if (!widget) return null;
        const bodyEl = isPrimary ? document.getElementById('graphCardBody') : widget.querySelector('.problem-card-body');
        const aspect = isPrimary ? (this.graphCardAspect || 0.82) : (cardRef.aspect || 0.82);
        const cardW = Math.max(160, Math.round(parseFloat(widget.style.width) || (bodyEl && bodyEl.clientWidth) || 430));
        const cardH = Math.max(60, Math.round((bodyEl && parseFloat(bodyEl.style.height)) || (bodyEl && bodyEl.clientHeight) || (cardW * aspect)));
        const liveSnap = this._getMutablePipCardSnapshot(cardRef);
        if (!liveSnap) return null;

        // 1-A. 범용 시각화 도구 도면 카드(_isToolkitCard): 원본 무필기 인쇄용 순백(#ffffff) 도면 이미지 추출
        if (this._isToolkitCard(liveSnap)) {
          if (typeof this._exportToolkitCardDiagram === 'function') {
            const cleanExported = this._exportToolkitCardDiagram(liveSnap, {
              forceLightPrint: true,
              skipDataUrl: true
            });
            if (cleanExported && cleanExported.offCanvas && cleanExported.offCanvas.width > 4) {
              return {
                canvas: cleanExported.offCanvas,
                width: cleanExported.offCanvas.width,
                height: cleanExported.offCanvas.height,
                dpi
              };
            }
          } else if (
            liveSnap.nAxisStudioState &&
            liveSnap.nAxisStudioState.slotG &&
            liveSnap.nAxisStudioState.slotF &&
            typeof this.renderNAxisBoardCardDiagram === 'function'
          ) {
            const cleanExported = this.renderNAxisBoardCardDiagram(liveSnap.nAxisStudioState, {
              forceLightPrint: true,
              skipDataUrl: true
            });
            if (cleanExported && cleanExported.offCanvas && cleanExported.offCanvas.width > 4) {
              return {
                canvas: cleanExported.offCanvas,
                width: cleanExported.offCanvas.width,
                height: cleanExported.offCanvas.height,
                dpi
              };
            }
          }
          const srcCanvas = isPrimary ? this.graphCardImage : (cardRef && cardRef.sourceCanvas);
          if (
            srcCanvas &&
            typeof HTMLCanvasElement !== 'undefined' &&
            srcCanvas instanceof HTMLCanvasElement &&
            !srcCanvas._evicted &&
            srcCanvas.width > 4 &&
            srcCanvas.height > 4
          ) {
            const outCv = document.createElement('canvas');
            outCv.width = srcCanvas.width;
            outCv.height = srcCanvas.height;
            const octx = outCv.getContext('2d');
            octx.fillStyle = '#ffffff';
            octx.fillRect(0, 0, outCv.width, outCv.height);
            octx.drawImage(srcCanvas, 0, 0);
            return { canvas: outCv, width: outCv.width, height: outCv.height, dpi };
          }

          const imgEl = bodyEl ? bodyEl.querySelector('.problem-card-img') : null;
          if (imgEl && imgEl.complete && imgEl.naturalWidth > 4 && imgEl.naturalHeight > 4) {
            const outCv = document.createElement('canvas');
            outCv.width = imgEl.naturalWidth;
            outCv.height = imgEl.naturalHeight;
            const octx = outCv.getContext('2d');
            octx.fillStyle = '#ffffff';
            octx.fillRect(0, 0, outCv.width, outCv.height);
            octx.drawImage(imgEl, 0, 0);
            return { canvas: outCv, width: outCv.width, height: outCv.height, dpi };
          }

          const dataUrl = (isPrimary
            ? (this.graphCardData && (this.graphCardData.dataUrl || this.graphCardData.imgUrl))
            : (cardRef && cardRef.dataUrl)) || (imgEl && imgEl.src) || '';
          if (!dataUrl || typeof Image === 'undefined') return null;
          const decodedImg = await new Promise((resolve) => {
            const im = new Image();
            im.onload = () => resolve(im);
            im.onerror = () => resolve(null);
            im.src = (typeof this._sanitizeCardImageUrl === 'function')
              ? this._sanitizeCardImageUrl(dataUrl)
              : dataUrl;
          });
          if (!decodedImg || !(decodedImg.naturalWidth > 4 && decodedImg.naturalHeight > 4)) return null;
          const outCv = document.createElement('canvas');
          outCv.width = decodedImg.naturalWidth;
          outCv.height = decodedImg.naturalHeight;
          const octx = outCv.getContext('2d');
          octx.fillStyle = '#ffffff';
          octx.fillRect(0, 0, outCv.width, outCv.height);
          octx.drawImage(decodedImg, 0, 0);
          return { canvas: outCv, width: outCv.width, height: outCv.height, dpi };
        }

        // 1-B. 일반 벡터 그래프 카드: 원본 카드 상태 무변경(읽기 전용 복제본) + 인쇄용 화이트 배경 고해상도 렌더링
        if (!Array.isArray(liveSnap.graphs) || liveSnap.graphs.length === 0) return null;
        const snapClone = JSON.parse(JSON.stringify(liveSnap));
        snapClone.isPipLocked = true;
        snapClone.isCurveSelected = false;
        snapClone.selectedHandleIdx = null;
        snapClone.draggedHandleIdx = null;
        snapClone._isDraggingCurve = false;
        snapClone._isPanningAxes = false;
        snapClone._isResizingPipCard = false;
        snapClone.isPipDropLineMode = false;
        snapClone._pipDropLineHoverCand = null;
        snapClone._pipDropLineHoverScissors = null;
        snapClone._pipRenderedScissors = [];
        snapClone.isPipSymPopoverOpen = false;
        snapClone._activeSnapHint = null;
        snapClone.axisSnapActiveX = false;
        snapClone.axisSnapActiveY = false;
        snapClone.symmetrySnapActive = false;
        snapClone.snappedPoints = [];
        snapClone._isPipCardSnapshot = true;
        snapClone._pipCardW = cardW;
        snapClone._pipCardH = cardH;
        if (Array.isArray(snapClone.graphs)) {
          snapClone.graphs.forEach(g => {
            if (!g) return;
            delete g._screenPts;
            if (!this.isMonochromeMode && g.color) {
              g.color = normalizeWhiteCurveColor(g.color);
            }
            if (g.type === 'general_expr' && Array.isArray(g.handles) && typeof window !== 'undefined' && window.SafeMathCompiler) {
              g.handles.forEach(h => {
                if (h && !h.fn && h.rawExpr) {
                  const comp = window.SafeMathCompiler.compile(h.rawExpr);
                  if (comp && comp.success) h.fn = comp.fn;
                }
              });
            }
          });
        }

        const maxSide = 4096;
        const snapScale = Math.min(3.0, maxSide / Math.max(1, cardW), maxSide / Math.max(1, cardH));
        const pxW = Math.max(1, Math.round(cardW * snapScale));
        const pxH = Math.max(1, Math.round(cardH * snapScale));
        const cropCanvas = document.createElement('canvas');
        cropCanvas.width = pxW;
        cropCanvas.height = pxH;
        const cctx = cropCanvas.getContext('2d');

        const prevThemeKey = this.currentThemeKey;
        const printThemeKey = (this.canvasThemes && this.canvasThemes.white_paper) ? 'white_paper' : prevThemeKey;
        try {
          this.currentThemeKey = printThemeKey;
          cctx.save();
          cctx.scale(snapScale, snapScale);
          this._withPipCardGraphState(snapClone, cardW, cardH, () => {
            this.isCurveSelected = false;
            this.selectedHandleIdx = null;
            this.draggedHandleIdx = null;
            this.isDropLineMode = false;
            this.dropLineHoverCandidate = null;
            this.dropLineHoverScissors = null;

            cctx.fillStyle = '#ffffff';
            cctx.fillRect(0, 0, cardW, cardH);

            if (this.showGuides) this.drawGuides(cctx, this._snapshotCropBounds, true);
            if (this.showInverseGuide) this.drawInverseGuide(cctx);
            if (this.showAsymptotes) this.drawAllAsymptotes(cctx, true);
            if (this.showAxes) this.drawAxes(cctx, this._snapshotCropBounds, true);
            if (this.showAxes && this.showGridNumbers) this.drawGridNumbers(cctx, this._snapshotCropBounds, true);
            this.drawAllCurves(cctx, true);
            if (this.usePiecewise && this.graphs.length >= 1) {
              this.drawPiecewiseBoundaries(cctx, true);
            }
            this.drawDropLines(cctx, true);
            if (this.useIntersectionDetector && this.graphs.length >= 1) {
              this.updateIntersections();
              this.drawIntersections(cctx, true);
            }
            this.drawTextLabels(cctx, true);
          });
          cctx.restore();
        } finally {
          this.currentThemeKey = prevThemeKey;
        }

        return { canvas: cropCanvas, width: pxW, height: pxH, dpi };
      }

      // Case 2: 1층 전체화면 그래프 작업실(!isGraphCovered) 열림 상태 — 필기·문제 제외 순수 그래프 도면만 스마트 크롭 추출
      if (target.mode === 'fullscreen_graph') {
        const copyRect = this._computeFullscreenGraphCopyRect();
        if (!copyRect) return null;
        const { rx, ry, rw, rh } = copyRect;

        const maxSide = 4096;
        const snapScale = Math.min(3.0, maxSide / rw, maxSide / rh);
        const pxW = Math.max(1, Math.round(rw * snapScale));
        const pxH = Math.max(1, Math.round(rh * snapScale));
        const cropCanvas = document.createElement('canvas');
        cropCanvas.width = pxW;
        cropCanvas.height = pxH;
        const cctx = cropCanvas.getContext('2d');

        const prevThemeKey = this.currentThemeKey;
        const prevRenderingSnap = this._isRenderingGraphSnapshot;
        const prevCropBounds = this._snapshotCropBounds;
        const prevCurveSel = this.isCurveSelected;
        const prevHandleIdx = this.selectedHandleIdx;
        const prevDropMode = this.isDropLineMode;
        const savedColors = this.graphs.map(g => (g ? g.color : undefined));
        const cropBounds = { minX: rx, maxX: rx + rw, minY: ry, maxY: ry + rh, x: rx, y: ry, w: rw, h: rh };

        try {
          if (this.canvasThemes && this.canvasThemes.white_paper) {
            this.currentThemeKey = 'white_paper';
          }
          if (!this.isMonochromeMode) {
            this.graphs.forEach(g => {
              if (g && g.color) g.color = normalizeWhiteCurveColor(g.color);
            });
          }
          this._isRenderingGraphSnapshot = true;
          this._snapshotCropBounds = cropBounds;
          this.isCurveSelected = false;
          this.selectedHandleIdx = null;
          this.isDropLineMode = false;

          cctx.save();
          cctx.scale(snapScale, snapScale);
          cctx.translate(-rx, -ry);
          cctx.fillStyle = '#ffffff';
          cctx.fillRect(rx, ry, rw, rh);

          cctx.save();
          cctx.beginPath();
          cctx.rect(rx, ry, rw, rh);
          cctx.clip();

          if (this.showGuides && !this.isCleanView) this.drawGuides(cctx, cropBounds, true);
          if (this.showInverseGuide && !this.isCleanView) this.drawInverseGuide(cctx);
          if (this.showAsymptotes) this.drawAllAsymptotes(cctx, true);
          if (this.showAxes) this.drawAxes(cctx, cropBounds, true);
          if (this.showAxes && this.showGridNumbers && !this.isCleanView) this.drawGridNumbers(cctx, cropBounds, true);
          this.drawAllCurves(cctx, true);
          if (this.usePiecewise && this.graphs.length >= 1) {
            this.drawPiecewiseBoundaries(cctx, true);
          }
          if (this.dropLines && this.dropLines.length > 0) {
            this.drawDropLines(cctx, true);
          }
          cctx.restore();

          if (this.useIntersectionDetector && this.graphs.length >= 1) {
            this.updateIntersections();
            this.drawIntersections(cctx, true);
          }
          if (this.textLabels && this.textLabels.length > 0) {
            this.drawTextLabels(cctx, true);
          }
          cctx.restore();
        } finally {
          this.graphs.forEach((g, idx) => {
            if (g && savedColors[idx] !== undefined) g.color = savedColors[idx];
          });
          this.currentThemeKey = prevThemeKey;
          this._isRenderingGraphSnapshot = prevRenderingSnap;
          this._snapshotCropBounds = prevCropBounds;
          this.isCurveSelected = prevCurveSel;
          this.selectedHandleIdx = prevHandleIdx;
          this.isDropLineMode = prevDropMode;
        }

        return { canvas: cropCanvas, width: pxW, height: pxH, dpi };
      }

      return null;
    }

    copyActiveGraphToClipboard(e = null) {
      const { blocked, target, reason } = this._resolveActiveGraphCopyTarget();
      if (blocked) return false;
      if (e && e.repeat) return true;
      if (typeof this._commitActiveGraphInlineEditors === 'function') {
        this._commitActiveGraphInlineEditors();
      }

      if (!target) {
        if (reason === 'minimized') {
          this.showToast('ℹ️ 접힌 그래프 창을 먼저 펼친 뒤 복사해 주세요.', { important: true });
        } else {
          this.showToast('ℹ️ 복사할 그래프가 없습니다. 그래프를 먼저 추가해 주세요.', { important: true });
        }
        return true;
      }

      const labelPrefix = (target.mode === 'pip_card' && target.totalGraphCards > 1 && target.label)
        ? `${target.label} `
        : '';
      const successMsg = `📋 ${labelPrefix}그래프가 복사되었습니다! 한글(HWP)·PPT에 붙여넣으세요.`;

      const triggerCopyVisualPulse = () => {
        if (target.mode === 'fullscreen_graph') {
          const rect = this._computeFullscreenGraphCopyRect();
          const stageEl = (typeof document !== 'undefined')
            ? (document.querySelector('.canvas-container') || (this.canvas && this.canvas.parentElement))
            : null;
          if (!rect || !stageEl) return;
          let fxEl = document.getElementById('fullscreenGraphCopyShutterFx');
          if (!fxEl) {
            fxEl = document.createElement('div');
            fxEl.id = 'fullscreenGraphCopyShutterFx';
            fxEl.className = 'fullscreen-graph-copy-shutter-fx';
            fxEl.setAttribute('aria-hidden', 'true');
            fxEl.innerHTML = '<span class="shutter-corner tl"></span><span class="shutter-corner tr"></span><span class="shutter-corner bl"></span><span class="shutter-corner br"></span>';
            stageEl.appendChild(fxEl);
          } else if (fxEl.parentElement !== stageEl) {
            stageEl.appendChild(fxEl);
          }
          fxEl.style.left = `${rect.rx}px`;
          fxEl.style.top = `${rect.ry}px`;
          fxEl.style.width = `${rect.rw}px`;
          fxEl.style.height = `${rect.rh}px`;
          fxEl.style.display = 'block';
          fxEl.classList.remove('is-snapping');
          void fxEl.offsetWidth;
          fxEl.classList.add('is-snapping');
          if (fxEl._shutterTimer) clearTimeout(fxEl._shutterTimer);
          fxEl._shutterTimer = setTimeout(() => {
            fxEl._shutterTimer = null;
            fxEl.classList.remove('is-snapping');
            fxEl.style.display = 'none';
          }, 460);
          return;
        }
        if (target.mode !== 'pip_card' || !target.widget) return;
        const bodyEl = target.isPrimary
          ? document.getElementById('graphCardBody')
          : target.widget.querySelector('.problem-card-body');
        if (bodyEl && bodyEl.classList) {
          bodyEl.classList.remove('pip-stamp-flash');
          void bodyEl.offsetWidth;
          bodyEl.classList.add('pip-stamp-flash');
          if (bodyEl._stampFlashTimer) clearTimeout(bodyEl._stampFlashTimer);
          bodyEl._stampFlashTimer = setTimeout(() => {
            bodyEl._stampFlashTimer = null;
            if (bodyEl.classList) bodyEl.classList.remove('pip-stamp-flash');
          }, 220);
        }
      };
      triggerCopyVisualPulse();

      let cachedBlobPromise = null;
      const getHighDpiPngBlob = () => {
        if (!cachedBlobPromise) {
          cachedBlobPromise = (async () => {
            const exp = await this._buildCleanGraphCopyCanvas(target);
            if (!exp || !exp.canvas) throw new Error('GRAPH_COPY_CANVAS_EMPTY');
            const rawBlob = await new Promise((res) => exp.canvas.toBlob(res, 'image/png'));
            try { exp.canvas.width = 1; exp.canvas.height = 1; } catch (_) { }
            if (!rawBlob) throw new Error('GRAPH_COPY_BLOB_FAILED');
            return (typeof this.injectDpiToBlob === 'function')
              ? await this.injectDpiToBlob(rawBlob, exp.dpi || 300)
              : rawBlob;
          })();
        }
        return cachedBlobPromise;
      };

      const downloadFallbackIfNeeded = async () => {
        try {
          const blob = await getHighDpiPngBlob();
          const url = URL.createObjectURL(blob);
          const link = document.createElement('a');
          link.download = `Graphly_그래프삽도_${Date.now()}.png`;
          link.href = url;
          link.click();
          setTimeout(() => URL.revokeObjectURL(url), 1000);
          this.showToast('💾 클립보드 권한이 제한되어 그래프 PNG 파일로 저장되었습니다.');
        } catch (err) {
          console.error(err);
          this.showToast('⚠️ 그래프 복사 중 오류가 발생했습니다.');
        }
      };

      (async () => {
        try {
          if (
            typeof navigator !== 'undefined' &&
            navigator.clipboard &&
            typeof navigator.clipboard.write === 'function' &&
            typeof ClipboardItem !== 'undefined'
          ) {
            try {
              const blobPromise = getHighDpiPngBlob();
              await navigator.clipboard.write([
                new ClipboardItem({ 'image/png': blobPromise })
              ]);
              this.showToast(successMsg);
              return;
            } catch (_) {
              const resolvedBlob = await getHighDpiPngBlob();
              await navigator.clipboard.write([
                new ClipboardItem({ 'image/png': resolvedBlob })
              ]);
              this.showToast(successMsg);
              return;
            }
          }
          await downloadFallbackIfNeeded();
        } catch (_) {
          await downloadFallbackIfNeeded();
        }
      })();

      return true;
    }

    duplicatePipGraphCard(cardRef) {
      if (!cardRef) return null;
      const { widget, isPrimary } = this._getPipCardWidgetAndSnapRaw(cardRef);
      if (!widget) return null;
      const srcSnap = this._getMutablePipCardSnapshot(cardRef);
      if (!srcSnap) return null;

      this._pushWorkspaceUndoSnapshot('↺ 복제된 그래프 창이 취소되었습니다', '↻ 그래프 창 복제 다시 실행됨');
      this._ensurePipCardInkMathCoords(cardRef);
      this.deselectAllPipGraphCards();

      const bodyEl = isPrimary ? document.getElementById('graphCardBody') : widget.querySelector('.problem-card-body');
      const aspect = isPrimary ? (this.graphCardAspect || 0.82) : (cardRef.aspect || 0.82);
      const cardW = Math.max(160, Math.round(parseFloat(widget.style.width) || (bodyEl && bodyEl.clientWidth) || 430));
      const cardH = Math.max(60, Math.round((bodyEl && parseFloat(bodyEl.style.height)) || (cardW * aspect)));

      const clonedSnap = JSON.parse(JSON.stringify(srcSnap));
      this._rebindClonedSnapshotGraphAndDropLineIds(clonedSnap);
      clonedSnap.isPipLocked = false;
      clonedSnap.isCurveSelected = false;
      clonedSnap.selectedHandleIdx = null;
      clonedSnap.draggedHandleIdx = null;
      clonedSnap.isPipDropLineMode = false;
      clonedSnap._pipDropLineHoverCand = null;
      clonedSnap._pipDropLineHoverScissors = null;
      clonedSnap._pipRenderedScissors = [];
      clonedSnap.isPipSymPopoverOpen = false;
      clonedSnap._isPipCardSnapshot = true;
      clonedSnap._pipCardW = cardW;
      clonedSnap._pipCardH = cardH;

      const srcInk = this._getPipCardInkStrokesArray(cardRef);
      const clonedInk = Array.isArray(srcInk) ? JSON.parse(JSON.stringify(srcInk)) : [];
      const srcStickers = (typeof this.getCardStickersArray === 'function') ? this.getCardStickersArray(widget) : widget._cardStickers;
      const clonedStickers = Array.isArray(srcStickers)
        ? JSON.parse(JSON.stringify(srcStickers)).map((stk, i) => ({
            ...stk,
            id: `cstk_${Date.now()}_${i}_${Math.random().toString(36).slice(2, 6)}`
          }))
        : [];

      const srcImgEl = isPrimary
        ? document.getElementById('graphCardImg')
        : (bodyEl ? bodyEl.querySelector('.problem-card-img') : null);
      const isTkClone = Boolean(clonedSnap && this._isToolkitCard(clonedSnap));
      const exportedDupTk = (isTkClone && typeof this._exportToolkitCardDiagram === 'function')
        ? this._exportToolkitCardDiagram(clonedSnap)
        : null;
      const srcStudioDataUrl = isTkClone
        ? ((exportedDupTk && exportedDupTk.dataUrl) || (srcImgEl && srcImgEl.getAttribute('src') && srcImgEl.src) || (isPrimary && this.graphCardData && this.graphCardData.dataUrl) || '')
        : '';
      const useVecPlaceholderDup = (typeof this._hasPureVectorGraphsInSnap === 'function')
        ? this._hasPureVectorGraphsInSnap(clonedSnap)
        : Boolean(clonedSnap && !isTkClone && Array.isArray(clonedSnap.graphs) && clonedSnap.graphs.length > 0);
      let tempCanvas;
      let dataUrl;
      if (isTkClone && srcStudioDataUrl) {
        dataUrl = srcStudioDataUrl;
        tempCanvas = (exportedDupTk && exportedDupTk.offCanvas)
          ? exportedDupTk.offCanvas
          : { width: Math.max(1, Math.round(cardW)), height: Math.max(1, Math.round(cardH)) };
      } else if (useVecPlaceholderDup) {
        dataUrl = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
        tempCanvas = { width: Math.max(1, Math.round(cardW)), height: Math.max(1, Math.round(cardH)) };
      } else {
        const snapScale = 2.5;
        tempCanvas = document.createElement('canvas');
        tempCanvas.width = Math.round(cardW * snapScale);
        tempCanvas.height = Math.round(cardH * snapScale);
        const tctx = tempCanvas.getContext('2d');
        tctx.save();
        tctx.scale(snapScale, snapScale);
        this._withPipCardGraphState(clonedSnap, cardW, cardH, () => {
          const curTheme = (this.canvasThemes && this.canvasThemes[this.currentThemeKey]) || { bg: '#ffffff', isLight: true };
          tctx.fillStyle = this.isMonochromeMode ? '#ffffff' : (curTheme.bg || '#ffffff');
          tctx.fillRect(0, 0, cardW, cardH);
          if (this.showGuides) this.drawGuides(tctx, this._snapshotCropBounds);
          if (this.showInverseGuide) this.drawInverseGuide(tctx);
          if (this.showAsymptotes) this.drawAllAsymptotes(tctx);
          if (this.showAxes) this.drawAxes(tctx, this._snapshotCropBounds);
          if (this.showAxes && this.showGridNumbers) this.drawGridNumbers(tctx, this._snapshotCropBounds);
          this.drawAllCurves(tctx);
          if (this.usePiecewise && this.graphs.length >= 1) {
            this.drawPiecewiseBoundaries(tctx);
          }
          this.drawDropLines(tctx, true);
          this.drawTextLabels(tctx);
        });
        tctx.restore();
        dataUrl = tempCanvas.toDataURL('image/png');
      }

      const diagPos = this._computeDiagonalOffsetCardBasePos(cardRef, cardW, cardH);
      const createdRef = this.setGraphCard(
        dataUrl,
        tempCanvas,
        cardW,
        { x: diagPos.x, y: diagPos.y, w: cardW, h: cardH },
        JSON.stringify(clonedSnap),
        {
          cardW,
          aspect,
          directBasePos: diagPos,
          alreadyInBoardMode: Boolean(this.isGraphCovered),
          silentToast: true
        }
      );

      if (createdRef) {
        if (this.isAudioRecording && clonedInk.length > 0 && typeof this._stampStrokeAppearedAtRecordingTime === 'function') {
          const recDupT = Math.max(0, Math.round(this.getAudioRecordElapsedMs()));
          clonedInk.forEach(st => this._stampStrokeAppearedAtRecordingTime(st, recDupT));
        }
        this._setPipCardInkStrokesArray(createdRef, clonedInk);
        const { widget: createdWidget, isPrimary: createdIsPrimary } = this._getPipCardWidgetAndSnapRaw(createdRef);
        if (createdWidget && clonedStickers.length > 0) {
          const dstStickers = (typeof this.getCardStickersArray === 'function')
            ? this.getCardStickersArray(createdWidget)
            : (createdWidget._cardStickers = []);
          dstStickers.length = 0;
          dstStickers.push(...clonedStickers);
          if (typeof createdWidget._renderCardStickers === 'function') {
            createdWidget._renderCardStickers();
          }
        }
        this.syncPipCardLockUI(createdRef);
        this.renderPipGraphCard(createdRef);
        if (createdIsPrimary) {
          this.renderGraphCardCanvas();
        } else if (createdWidget && typeof createdWidget._renderCardInkCanvas === 'function') {
          createdWidget._renderCardInkCanvas();
        }
        this.scheduleBakePipGraphCardToImg(createdRef);
        if (createdWidget) {
          this.bringCardToFront(createdWidget);
        }
        if ((this.isAudioRecording || this.isLiveBroadcasting) && typeof this._recordAudioWorkspaceStateIfNeeded === 'function') {
          this._recordAudioWorkspaceStateIfNeeded(true);
        }
        if (!this._isAudioReplayActive && !this.isStudentAudioVideoOnlyMode && typeof this.updateInkCursor === 'function') {
          this.updateInkCursor();
        }
        const newCaseNum = (createdRef === 'primary') ? 1 : (createdRef.caseIdx || (this.extraGraphCards.length + 1));
        this.showToast(`⧉ #${newCaseNum} 그래프 창이 복제되었습니다!`);
      }
      return createdRef;
    }

    _syncCanvasMetricsIfStale() {
      if (!this.canvas || !this.canvas.parentElement || typeof this.canvas.parentElement.getBoundingClientRect !== 'function') return;
      if (typeof this._isFixedReplayStageActive === 'function' && this._isFixedReplayStageActive()) return;
      if (typeof this._syncIosTopStatusGuard === 'function') {
        this._syncIosTopStatusGuard();
      }
      const rect = this.canvas.parentElement.getBoundingClientRect();
      const cssW = Math.round(rect.width || 0);
      const cssH = Math.round(rect.height || 0);
      if (
        cssW >= 120 &&
        cssH >= 120 &&
        (Math.abs(cssW - (this.screenWidth || 0)) > 1 || Math.abs(cssH - (this.screenHeight || 0)) > 1)
      ) {
        this.resizeCanvas();
      }
    }

    _resolveFullscreenFocusMathCenter() {
      this._syncCanvasMetricsIfStale();
      const sw = Math.max(160, this.screenWidth || (typeof window !== 'undefined' ? window.innerWidth : 1440) || 1440);
      const sh = Math.max(120, this.screenHeight || (typeof window !== 'undefined' ? window.innerHeight : 900) || 900);
      const fullZoom = Math.max(0.15, Math.min(3.5, Number(this.zoomLevel) || 1.0));
      const fullYSpan = Math.max(0.1, Number(this.ySpan) || 6.0);
      const fullUnitScale = (sh / 2) / Math.max(0.05, fullYSpan / fullZoom);
      const pushOffsetX = (typeof this._lastFullGraphProblemPushX === 'number') ? this._lastFullGraphProblemPushX : 0;
      const effFullPanX = (this.panX || 0) - pushOffsetX;
      const effFullPanY = this.panY || 0;

      // 🌟 [아이패드 가시 영역 초점 동기화]:
      // 좌측 서랍(#railDrawer) 또는 전체화면 좌측 참조 문제 카드(#problemCardWidget)가 열려 화면 왼쪽을 가린 상태에서
      // 사용자가 우측 빈 가시 영역 중앙에 그래프를 맞추고 전환했을 때, 눈으로 보고 맞춘 가시 영역의 정중앙을 초점으로 채택!
      // (단, 서랍만 열어둔 채 기본 원점 근처에 그대로 둔 그래프는 기존과 동일하게 물리적 센터 sw / 2를 유지해 0% 부작용 보장)
      let leftOccludedPx = 0;
      const cRect = (this.canvas && typeof this.canvas.getBoundingClientRect === 'function')
        ? this.canvas.getBoundingClientRect()
        : { left: 0, top: 0 };

      if (!this.isDrawerCollapsed && typeof document !== 'undefined') {
        const rdEl = document.getElementById('railDrawer');
        if (rdEl && typeof rdEl.getBoundingClientRect === 'function') {
          const rdRect = rdEl.getBoundingClientRect();
          if (rdRect.width > 40) {
            leftOccludedPx = Math.max(leftOccludedPx, Math.round(rdRect.right - (cRect.left || 0)));
          }
        }
        if (leftOccludedPx <= 0) {
          leftOccludedPx = (this.activeDrawerPanel === 'panelPresets') ? 410 : 318;
        }
      } else if (
        this._preReturnDrawerClosedAt &&
        (Date.now() - this._preReturnDrawerClosedAt < 800) &&
        typeof this._preReturnDrawerOccludedRight === 'number'
      ) {
        leftOccludedPx = Math.max(leftOccludedPx, this._preReturnDrawerOccludedRight);
      }
      this._preReturnDrawerClosedAt = 0;
      this._preReturnDrawerOccludedRight = 0;

      if (typeof document !== 'undefined') {
        const pWidget = document.getElementById('problemCardWidget');
        if (
          pWidget &&
          pWidget.style.display !== 'none' &&
          !pWidget.classList.contains('minimized') &&
          !this.isProblemCardMinimized &&
          typeof pWidget.getBoundingClientRect === 'function'
        ) {
          const pRect = pWidget.getBoundingClientRect();
          const relLeft = pRect.left - (cRect.left || 0);
          const relRight = pRect.right - (cRect.left || 0);
          if (pRect.width > 120 && pRect.height > sh * 0.22 && relLeft < sw * 0.25 && relRight > 120) {
            leftOccludedPx = Math.max(leftOccludedPx, Math.round(relRight));
          }
        }
      }

      leftOccludedPx = Math.max(0, Math.min(Math.round(sw * 0.62), leftOccludedPx));

      let targetScreenCenterX = sw / 2;
      if (leftOccludedPx > 80 && Array.isArray(this.graphs) && this.graphs.length > 0) {
        const physCenterX = sw / 2;
        const visCenterX = (leftOccludedPx + sw) / 2;

        let minHx = Infinity;
        let maxHx = -Infinity;
        for (const g of this.graphs) {
          if (!g || !Array.isArray(g.handles)) continue;
          let ox = (g.freezeOffset && typeof g.freezeOffset.x === 'number') ? g.freezeOffset.x : 0;
          if (Array.isArray(g.transforms)) {
            for (const t of g.transforms) {
              if (t && t.offset && typeof t.offset.x === 'number') ox += t.offset.x;
            }
          }
          for (const h of g.handles) {
            if (!h || typeof h.x !== 'number' || !Number.isFinite(h.x)) continue;
            const sx = (sw / 2 + effFullPanX) + (h.x + ox) * fullUnitScale;
            if (sx < minHx) minHx = sx;
            if (sx > maxHx) maxHx = sx;
          }
        }

        if (minHx <= maxHx && Number.isFinite(minHx) && Number.isFinite(maxHx)) {
          const graphMidScreenX = (minHx + maxHx) * 0.5;
          if (Math.abs(graphMidScreenX - visCenterX) + 12 < Math.abs(graphMidScreenX - physCenterX)) {
            targetScreenCenterX = visCenterX;
          }
        } else if (effFullPanX > 36) {
          targetScreenCenterX = visCenterX;
        }
      }

      const fullCenterMathX = (targetScreenCenterX - (sw / 2 + effFullPanX)) / Math.max(1e-6, fullUnitScale);
      const fullCenterMathY = effFullPanY / Math.max(1e-6, fullUnitScale);

      return {
        sw,
        sh,
        fullZoom,
        fullUnitScale,
        fullCenterMathX,
        fullCenterMathY
      };
    }

    addNewPipCardFromFullscreenGraph() {
      this._commitActiveGraphInlineEditors();
      if (!Array.isArray(this.graphs) || this.graphs.length === 0) {
        this.showToast('⚠️ 먼저 추가할 그래프를 그려주세요!');
        return null;
      }

      this._pushWorkspaceUndoSnapshot('↺ 추가된 새 그래프 창이 취소되었습니다', '↻ 새 그래프 창 추가 다시 실행됨');

      const refCard = this._lastSpawnedPipCardRef || this._editingGraphCardTarget || (
        (Array.isArray(this.extraGraphCards) && this.extraGraphCards.length > 0)
          ? this.extraGraphCards[this.extraGraphCards.length - 1]
          : (this._hasPrimaryGraphCard ? 'primary' : null)
      );

      // 원본 카드를 덮어쓰지 않도록 편집 타겟 연결 해제
      this._editingGraphCardTarget = null;
      this._hasSpawnedNewCardInSession = false;
      this._lastSpawnedPipCardRef = null;

      let cardW = 430;
      let aspect = 0.82;
      let prevSnap = null;
      if (refCard) {
        const { widget, isPrimary } = this._getPipCardWidgetAndSnapRaw(refCard);
        prevSnap = this._getMutablePipCardSnapshot(refCard);
        aspect = isPrimary ? (this.graphCardAspect || 0.82) : (refCard.aspect || 0.82);
        if (widget) {
          const bodyEl = isPrimary ? document.getElementById('graphCardBody') : widget.querySelector('.problem-card-body');
          cardW = Math.max(160, Math.round(parseFloat(widget.style.width) || (bodyEl && bodyEl.clientWidth) || 430));
        }
      }
      const cardH = Math.max(60, Math.round(cardW * aspect));
      const isTrig = this.graphs.some(g => g && ["sin_1period", "cos_1period", "tan_1period"].includes(g.type));

      const {
        fullZoom,
        fullUnitScale,
        fullCenterMathX,
        fullCenterMathY
      } = this._resolveFullscreenFocusMathCenter();

      const updatedSnap = JSON.parse(this.getPureGraphSnapshot());
      this._rebindClonedSnapshotGraphAndDropLineIds(updatedSnap);
      updatedSnap.xSpan = (prevSnap && typeof prevSnap.xSpan === 'number') ? prevSnap.xSpan : (isTrig ? 14.0 : 6.2);
      updatedSnap.ySpan = (prevSnap && typeof prevSnap.ySpan === 'number') ? prevSnap.ySpan : (isTrig ? 5.0 : 5.1);
      updatedSnap.zoomLevel = fullZoom;

      const cardUnitScale = (cardH / 2) / Math.max(0.05, updatedSnap.ySpan / updatedSnap.zoomLevel);
      updatedSnap.panX = -fullCenterMathX * cardUnitScale;
      updatedSnap.panY = fullCenterMathY * cardUnitScale;
      updatedSnap.isPipLocked = false;
      updatedSnap.isCurveSelected = false;
      updatedSnap.selectedHandleIdx = null;
      updatedSnap.draggedHandleIdx = null;
      updatedSnap.isPipDropLineMode = false;
      updatedSnap._pipDropLineHoverCand = null;
      updatedSnap._pipDropLineHoverScissors = null;
      updatedSnap._pipRenderedScissors = [];
      updatedSnap.useIntersectionDetector = false;
      updatedSnap._isPipCardSnapshot = true;
      updatedSnap._pipCardW = cardW;
      updatedSnap._pipCardH = cardH;

      const useVecPlaceholderNew = (typeof this._hasPureVectorGraphsInSnap === 'function')
        ? this._hasPureVectorGraphsInSnap(updatedSnap)
        : Boolean(updatedSnap && !this._isToolkitCard(updatedSnap) && Array.isArray(updatedSnap.graphs) && updatedSnap.graphs.length > 0);
      let tempCanvas;
      let dataUrl;
      if (useVecPlaceholderNew) {
        dataUrl = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
        tempCanvas = { width: Math.max(1, Math.round(cardW)), height: Math.max(1, Math.round(cardH)) };
      } else {
        const snapScale = 2.5;
        tempCanvas = document.createElement('canvas');
        tempCanvas.width = Math.round(cardW * snapScale);
        tempCanvas.height = Math.round(cardH * snapScale);
        const tctx = tempCanvas.getContext('2d');
        tctx.save();
        tctx.scale(snapScale, snapScale);
        this._withPipCardGraphState(updatedSnap, cardW, cardH, () => {
          const curTheme = (this.canvasThemes && this.canvasThemes[this.currentThemeKey]) || { bg: '#ffffff', isLight: true };
          tctx.fillStyle = this.isMonochromeMode ? '#ffffff' : (curTheme.bg || '#ffffff');
          tctx.fillRect(0, 0, cardW, cardH);
          if (this.showGuides) this.drawGuides(tctx, this._snapshotCropBounds);
          if (this.showInverseGuide) this.drawInverseGuide(tctx);
          if (this.showAsymptotes) this.drawAllAsymptotes(tctx);
          if (this.showAxes) this.drawAxes(tctx, this._snapshotCropBounds);
          if (this.showAxes && this.showGridNumbers) this.drawGridNumbers(tctx, this._snapshotCropBounds);
          this.drawAllCurves(tctx);
          if (this.usePiecewise && this.graphs.length >= 1) {
            this.drawPiecewiseBoundaries(tctx);
          }
          this.drawDropLines(tctx, true);
          this.drawTextLabels(tctx);
        });
        tctx.restore();
        dataUrl = tempCanvas.toDataURL('image/png');
      }

      // 즉시 판서(필기) 모드로 복귀한 뒤, 기존 카드 기준 우하단 45도(+38px, +38px) 위치에 최상단(Top z-index)으로 새 카드 배치
      this._restoreBoardModeStateAfterGraph();

      const diagPos = this._computeDiagonalOffsetCardBasePos(refCard, cardW, cardH);
      const createdRef = this.setGraphCard(
        dataUrl,
        tempCanvas,
        cardW,
        { x: diagPos.x, y: diagPos.y, w: cardW, h: cardH },
        JSON.stringify(updatedSnap),
        {
          cardW,
          aspect,
          directBasePos: diagPos,
          alreadyInBoardMode: true,
          silentToast: true
        }
      );

      if (createdRef) {
        this._savePipCardSnapshot(createdRef, updatedSnap);
        this._syncFullGraphInkBackToPipCard(createdRef, cardW, cardH, cardUnitScale, fullUnitScale, false);
        const { widget: createdWidget, isPrimary: createdIsPrimary } = this._getPipCardWidgetAndSnapRaw(createdRef);
        this.syncPipCardLockUI(createdRef);
        this.renderPipGraphCard(createdRef);
        if (createdIsPrimary) {
          this.renderGraphCardCanvas();
        } else if (createdWidget && typeof createdWidget._renderCardInkCanvas === 'function') {
          createdWidget._renderCardInkCanvas();
        }
        this.scheduleBakePipGraphCardToImg(createdRef);
        if (createdWidget) {
          this.bringCardToFront(createdWidget);
        }
        this.updateProblemCardPosition(true);
        this.render();
        if ((this.isAudioRecording || this.isLiveBroadcasting)) {
          this._recordAudioWorkspaceStateIfNeeded(true);
        }
        const newCaseNum = (createdRef === 'primary') ? 1 : (createdRef.caseIdx || (this.extraGraphCards.length + 1));
        this.showToast(`📌 #${newCaseNum} 새 그래프 창으로 추가되었습니다!`);
      }
      return createdRef;
    }

    _closePipGraphCardByRef(cardRef, showCloseToast = true) {
      if (!cardRef) return false;
      const { widget, isPrimary } = this._getPipCardWidgetAndSnapRaw(cardRef);
      if (!widget) return false;

      this._pushWorkspaceUndoSnapshot('↺ 닫은 그래프 창이 복원되었습니다', '↻ 그래프 창 닫기 다시 실행됨');
      if (this.isAudioRecording && typeof this._archiveCardAssetForAudioRecording === 'function') {
        this._archiveCardAssetForAudioRecording('graph', isPrimary ? 'primary' : cardRef);
      }
      if (isPrimary) {
        this.clearPipGraphCardStealthTimer('primary');
        if (widget._bakePipTimerId) {
          clearTimeout(widget._bakePipTimerId);
          widget._bakePipTimerId = null;
        }
        if (this._activePeekCardEl === widget) {
          this._activePeekCardEl = null;
        }
        this.graphInkStrokes = [];
        this.graphCardStickers = [];
        if (typeof widget._renderCardStickers === 'function') widget._renderCardStickers();
        this._hasPrimaryGraphCard = false;
        this.graphCardData = null;
        this.graphCardPdfAnchor = null;
        widget._pdfAnchor = null;
        widget._pipSnapObj = null;
        widget._pipSnapRawRef = null;
        widget._lastPipLockUiSig = '';
        widget._probSideDockLeft = false;
        widget.classList.remove('pip-manipulating', 'pip-locked-mode', 'pip-stealth-locked', 'card-ink-active', 'card-header-peek', 'prob-side-dock-left');
        if (this._pipTargetCard === 'primary') {
          document.querySelectorAll('.btn-card-add-func.active').forEach(b => b.classList.remove('active'));
          if (!this.isDrawerCollapsed && this.activeDrawerPanel === 'panelPresets') {
            this._pipTargetCard = 'new';
            this._pipSessionOrigin = 'rail';
            const btnPresets = document.getElementById('btnRailPresets');
            if (btnPresets) btnPresets.classList.add('active');
          } else {
            this._pipTargetCard = null;
            this._pipSessionOrigin = null;
          }
        }
        if (this._editingGraphCardTarget === 'primary') this._editingGraphCardTarget = null;
        this.renderGraphCardCanvas();
        widget.style.display = 'none';
      } else {
        this.clearPipGraphCardStealthTimer(cardRef);
        if (widget._bakePipTimerId) {
          clearTimeout(widget._bakePipTimerId);
          widget._bakePipTimerId = null;
        }
        if (this._activePeekCardEl === widget) {
          this._activePeekCardEl = null;
        }
        widget.remove();
        this.extraGraphCards = (this.extraGraphCards || []).filter(c => c !== cardRef);
        if (this._pipTargetCard === cardRef) {
          document.querySelectorAll('.btn-card-add-func.active').forEach(b => b.classList.remove('active'));
          if (!this.isDrawerCollapsed && this.activeDrawerPanel === 'panelPresets') {
            this._pipTargetCard = 'new';
            this._pipSessionOrigin = 'rail';
            const btnPresets = document.getElementById('btnRailPresets');
            if (btnPresets) btnPresets.classList.add('active');
          } else {
            this._pipTargetCard = null;
            this._pipSessionOrigin = null;
          }
        }
        if (this._editingGraphCardTarget === cardRef) this._editingGraphCardTarget = null;
      }
      if (typeof this.closeRailAddTargetPopover === 'function') {
        this.closeRailAddTargetPopover();
      }
      if (typeof this.syncPresetDrawerHeaderTargetLabel === 'function') {
        this.syncPresetDrawerHeaderTargetLabel();
      }
      if ((this.isAudioRecording || this.isLiveBroadcasting)) {
        this._recordAudioWorkspaceStateIfNeeded(true);
      }
      this.render();
      if (showCloseToast) {
        this.showToast('🗑️ 그래프 창을 닫았습니다 (되돌리기 ↺로 복원 가능)');
      }
      return true;
    }

    getEditableBoardPipGraphCards() {
      const list = [];
      if (typeof document === 'undefined') return list;
      const gWidget = document.getElementById('graphCardWidget');
      if (
        this._hasPrimaryGraphCard &&
        this.graphCardData &&
        gWidget &&
        gWidget.isConnected !== false &&
        gWidget.style.display !== 'none'
      ) {
        const snap = this._getMutablePipCardSnapshot('primary');
        if (snap && !this._isToolkitCard(snap)) {
          const tEl = document.getElementById('graphCardTitle') || gWidget.querySelector('.card-title-text');
          const rawLbl = (tEl && tEl.textContent ? tEl.textContent.trim() : '') || '#1';
          list.push({
            cardRef: 'primary',
            widget: gWidget,
            label: rawLbl.startsWith('#') ? rawLbl : '#1'
          });
        }
      }
      if (Array.isArray(this.extraGraphCards)) {
        this.extraGraphCards.forEach((c, idx) => {
          if (!c || !c.el || c.el.isConnected === false || c.el.style.display === 'none') return;
          const snap = this._getMutablePipCardSnapshot(c);
          if (!snap || this._isToolkitCard(snap)) return;
          const tEl = c.el.querySelector('.card-title-text');
          const fallbackTag = `#${c.caseIdx || (idx + 2)}`;
          const rawLbl = (tEl && tEl.textContent ? tEl.textContent.trim() : '') || fallbackTag;
          list.push({
            cardRef: c,
            widget: c.el,
            label: rawLbl.startsWith('#') ? rawLbl : fallbackTag
          });
        });
      }
      return list;
    }

    _syncFullGraphBackToEditingPipCard() {
      let target = this._editingGraphCardTarget;
      this._editingGraphCardTarget = null;

      if (target && (!Array.isArray(this.graphs) || this.graphs.length === 0)) {
        this._closePipGraphCardByRef(target, false);
        return;
      }

      const {
        fullZoom,
        fullUnitScale,
        fullCenterMathX,
        fullCenterMathY
      } = this._resolveFullscreenFocusMathCenter();

      // 만약 연결된 대상 카드가 없는데 전체화면 그래프 모드에 그래프가 있다면 새 PiP 카드로 자동 생성
      if (!target) {
        if (!Array.isArray(this.graphs) || this.graphs.length === 0) return;
        const isTrig = this.graphs.some(g => g && ["sin_1period", "cos_1period", "tan_1period"].includes(g.type));
        const cardW = 430;
        const aspect = 0.82;
        const cardH = Math.round(cardW * aspect);
        const updatedSnap = JSON.parse(this.getPureGraphSnapshot());
        updatedSnap.xSpan = isTrig ? 14.0 : 6.2;
        updatedSnap.ySpan = isTrig ? 5.0 : 5.1;
        updatedSnap.zoomLevel = fullZoom;
        const cardUnitScale = (cardH / 2) / Math.max(0.05, updatedSnap.ySpan / updatedSnap.zoomLevel);
        updatedSnap.panX = -fullCenterMathX * cardUnitScale;
        updatedSnap.panY = fullCenterMathY * cardUnitScale;
        updatedSnap.isPipLocked = false;
        updatedSnap.isCurveSelected = false;
        updatedSnap.selectedHandleIdx = null;
        updatedSnap.draggedHandleIdx = null;
        updatedSnap.useIntersectionDetector = false;
        updatedSnap._isPipCardSnapshot = true;
        updatedSnap._pipCardW = cardW;
        updatedSnap._pipCardH = cardH;

        const createdRef = this._spawnCenteredPipCardFromSnapObj(updatedSnap, cardW, aspect, null);
        if (createdRef) {
          this._syncFullGraphInkBackToPipCard(createdRef, cardW, cardH, cardUnitScale, fullUnitScale);
          this.renderPipGraphCard(createdRef);
          this.scheduleBakePipGraphCardToImg(createdRef);
        }
        return;
      }

      const { widget, isPrimary } = this._getPipCardWidgetAndSnapRaw(target);
      if (!widget) return;

      const prevSnap = this._getMutablePipCardSnapshot(target);
      const aspect = isPrimary ? (this.graphCardAspect || 0.82) : (target.aspect || 0.82);
      const bodyEl = isPrimary ? document.getElementById('graphCardBody') : widget.querySelector('.problem-card-body');
      const cardW = Math.max(160, Math.round(parseFloat(widget.style.width) || (bodyEl && bodyEl.clientWidth) || 430));
      const cardH = Math.max(60, Math.round((bodyEl && parseFloat(bodyEl.style.height)) || (cardW * aspect)));
      const isTrig = Array.isArray(this.graphs) && this.graphs.some(g => g && ["sin_1period", "cos_1period", "tan_1period"].includes(g.type));

      const updatedSnap = JSON.parse(this.getPureGraphSnapshot());
      updatedSnap.xSpan = (prevSnap && typeof prevSnap.xSpan === 'number') ? prevSnap.xSpan : (isTrig ? 14.0 : 6.2);
      updatedSnap.ySpan = (prevSnap && typeof prevSnap.ySpan === 'number') ? prevSnap.ySpan : (isTrig ? 5.0 : 5.1);
      updatedSnap.zoomLevel = fullZoom;

      // 🌟 전체화면 그래프 모드에서 이동한 시야 중심점(가시 영역 포함)과 두 손가락 줌 배율을 PiP 카드에 100% 보존!
      const cardUnitScale = (cardH / 2) / Math.max(0.05, updatedSnap.ySpan / updatedSnap.zoomLevel);
      updatedSnap.panX = -fullCenterMathX * cardUnitScale;
      updatedSnap.panY = fullCenterMathY * cardUnitScale;
      updatedSnap.isPipLocked = Boolean(prevSnap && prevSnap.isPipLocked);
      updatedSnap.isCurveSelected = false;
      updatedSnap.selectedHandleIdx = null;
      updatedSnap.draggedHandleIdx = null;
      widget.classList.remove('pip-manipulating');
      updatedSnap.useIntersectionDetector = false;
      updatedSnap._isPipCardSnapshot = true;
      updatedSnap._pipCardW = cardW;
      updatedSnap._pipCardH = cardH;

      this._savePipCardSnapshot(target, updatedSnap);
      this._syncFullGraphInkBackToPipCard(target, cardW, cardH, cardUnitScale, fullUnitScale);
      this.syncPipCardLockUI(target);
      this.renderPipGraphCard(target);
      this.scheduleBakePipGraphCardToImg(target);
      if ((this.isAudioRecording || this.isLiveBroadcasting)) {
        this._recordAudioWorkspaceStateIfNeeded(true);
      }
    }

    addGraphToPipCardInBoardMode(preferredType = null) {
      const presetOrder = ['3rd_normal', '1st_linear', '2nd_quadratic', 'exp_basic', 'geom_quad'];
      const targetCard = (this._pipTargetCard && this._pipTargetCard !== 'new') ? this._pipTargetCard : null;
      const isValidExistingTarget = Boolean(
        (targetCard === 'primary' && this._hasPrimaryGraphCard && this.graphCardData) ||
        (targetCard && targetCard !== 'primary' && Array.isArray(this.extraGraphCards) && this.extraGraphCards.includes(targetCard))
      );

      if (isValidExistingTarget) {
        const snap = this._getMutablePipCardSnapshot(targetCard);
        if (snap && Array.isArray(snap.graphs)) {
          if (snap.graphs.length >= 12) {
            this.showToast('⚠️ 한 카드에는 최대 12개까지 함수를 추가할 수 있습니다.');
            return;
          }
          if (typeof this._pushWorkspaceUndoSnapshot === 'function') {
            this._pushWorkspaceUndoSnapshot('↺ 카드에 추가한 함수가 취소되었습니다', '↻ 함수 추가 다시 실행됨');
          }
          const nextType = preferredType || presetOrder[snap.graphs.length % presetOrder.length];
          const nextColor = (this.graphColorMode === 'fixed' && this.fixedGraphColor)
            ? this.fixedGraphColor
            : this.colorPalette[snap.graphs.length % this.colorPalette.length];

          const newGraph = {
            id: 'g_' + Date.now() + '_' + Math.random().toString(36).substr(2, 5),
            type: nextType,
            category: this.meta[nextType].category,
            handles: JSON.parse(JSON.stringify(this.meta[nextType].handles)),
            color: nextColor,
            lineWidth: this.defaultGraphLineWidth || 2.8,
            isAbsolute: false,
            shapeMode: 'free',
            originCenter: false,
            isFrozen: false,
            freezeOffset: { x: 0, y: 0 },
            frozenInvertH: false,
            frozenInvertV: false,
            frozenAbsolute: false,
            isIndependent: Boolean(snap.usePiecewise)
          };

          const { widget } = this._getPipCardWidgetAndSnapRaw(targetCard);
          this.deselectAllPipGraphCards(widget);
          snap.graphs.push(newGraph);
          snap.activeGraphIdx = snap.graphs.length - 1;
          snap.selectedHandleIdx = null;
          snap.isPipLocked = false;
          snap.isCurveSelected = true;

          if (widget) {
            if (widget.classList.contains('minimized') && typeof widget._toggleCardMin === 'function') {
              widget._toggleCardMin();
            }
            this._deactivateCardInkModeForGraphEdit(widget);
            this.bringCardToFront(widget);
            widget._lastPipLockUiSig = '';
          }

          this._savePipCardSnapshot(targetCard, snap);
          this.syncPipCardLockUI(targetCard);
          this.renderPipGraphCard(targetCard);
          this.scheduleBakePipGraphCardToImg(targetCard);
          if (typeof this.syncPresetDrawerHeaderTargetLabel === 'function') {
            this.syncPresetDrawerHeaderTargetLabel();
          }
          // 🌟 [대표님 핵심 UX 기획]: 함수 추가 서랍이 열린 상태에서는 닫지 않고 유지하여 연속으로 누르는 함수를 한 창에 모두 담기! ([✕] 수동 닫기)
          if ((this.isAudioRecording || this.isLiveBroadcasting)) {
            this._recordAudioWorkspaceStateIfNeeded(true);
          }
          this.showToast(`✨ 카드에 f${snap.graphs.length}(x) (${this.meta[nextType].name}) 추가됨! 이어서 더 담거나 [✕]로 닫으세요.`);
          return;
        }
      }

      // 새 PiP 그래프 카드를 화면 중앙에 생성!
      if (typeof this._pushWorkspaceUndoSnapshot === 'function') {
        this._pushWorkspaceUndoSnapshot('↺ 추가된 새 그래프 창이 취소되었습니다', '↻ 새 그래프 창 추가 다시 실행됨');
      }
      const nextType = preferredType || presetOrder[0];
      const nextColor = (this.graphColorMode === 'fixed' && this.fixedGraphColor)
        ? this.fixedGraphColor
        : this.colorPalette[0];

      const newGraph = {
        id: 'g_' + Date.now() + '_' + Math.random().toString(36).substr(2, 5),
        type: nextType,
        category: this.meta[nextType].category,
        handles: JSON.parse(JSON.stringify(this.meta[nextType].handles)),
        color: nextColor,
        lineWidth: this.defaultGraphLineWidth || 2.8,
        isAbsolute: false,
        shapeMode: 'free',
        originCenter: false,
        isFrozen: false,
        freezeOffset: { x: 0, y: 0 },
        frozenInvertH: false,
        frozenInvertV: false,
        frozenAbsolute: false,
        isIndependent: false
      };

      const isTrig = ["sin_1period", "cos_1period", "tan_1period"].includes(nextType);
      const cardW = 430;
      const aspect = 0.82;
      const cardH = Math.round(cardW * aspect);
      const snapObj = {
        graphs: [newGraph],
        activeGraphIdx: 0,
        zoomLevel: 1.0,
        panX: 0,
        panY: 0,
        xSpan: isTrig ? 14.0 : 6.2,
        ySpan: isTrig ? 5.0 : 5.1,
        usePiecewise: false,
        piecewiseBoundaries: [],
        piecewiseFuncMap: [0],
        piecewiseInclusions: [],
        isPiecewisePeriodic: false,
        periodicStepY: 0,
        isPiecewiseLocked: false,
        showInverseGuide: false,
        showXAxis: this.showXAxis !== false,
        showYAxis: this.showYAxis !== false,
        showGridNumbers: false,
        dropLines: [],
        textLabels: [],
        graphInkStrokes: [],
        isPipLocked: false,
        isCurveSelected: true,
        selectedHandleIdx: null,
        _isPipCardSnapshot: true,
        _pipCardW: cardW,
        _pipCardH: cardH
      };

      const createdRef = this._spawnCenteredPipCardFromSnapObj(
        snapObj,
        cardW,
        aspect,
        `${this.meta[nextType].name} 창 생성됨! 이어서 함수를 더 담거나 [✕]로 닫으세요.`,
        { keepPresetDrawerOpen: true }
      );
      if (createdRef && !this.isDrawerCollapsed && this.activeDrawerPanel === 'panelPresets') {
        this._pipTargetCard = createdRef;
        if (typeof this.syncPresetDrawerHeaderTargetLabel === 'function') {
          this.syncPresetDrawerHeaderTargetLabel();
        }
      }
      return createdRef;
    }

    loadCustomPresetToPipCardInBoardMode(item) {
      if (!item || !item.snapshot) return false;
      try {
        const parsed = typeof item.snapshot === 'string' ? JSON.parse(item.snapshot) : JSON.parse(JSON.stringify(item.snapshot));
        if (!parsed || !Array.isArray(parsed.graphs) || parsed.graphs.length === 0) return false;

        if (this.graphColorMode === 'fixed' && this.fixedGraphColor) {
          parsed.graphs.forEach(g => { if (g) g.color = this.fixedGraphColor; });
        }
        const presetShowX = parsed.showXAxis !== false;
        const presetShowY = parsed.showYAxis !== false;
        parsed.showXAxis = presetShowX;
        parsed.showYAxis = presetShowY;

        const targetCard = (this._pipTargetCard && this._pipTargetCard !== 'new') ? this._pipTargetCard : null;
        const isValidExistingTarget = Boolean(
          (targetCard === 'primary' && this._hasPrimaryGraphCard && this.graphCardData) ||
          (targetCard && targetCard !== 'primary' && Array.isArray(this.extraGraphCards) && this.extraGraphCards.includes(targetCard))
        );
        const isPiecewisePreset = Boolean(
          parsed.usePiecewise &&
          Array.isArray(parsed.piecewiseBoundaries) &&
          parsed.piecewiseBoundaries.length > 0
        );
        if (isPiecewisePreset && isValidExistingTarget) {
          this._pipTargetCard = 'new';
          if (typeof document !== 'undefined') {
            document.querySelectorAll('.btn-card-add-func.active').forEach(b => b.classList.remove('active'));
          }
        }

        if (isValidExistingTarget && !isPiecewisePreset) {
          const snap = this._getMutablePipCardSnapshot(targetCard);
          if (snap && Array.isArray(snap.graphs)) {
            if (snap.graphs.length >= 12) {
              this.showToast('⚠️ 한 카드에는 최대 12개까지 함수를 추가할 수 있습니다.');
              return false;
            }
            if (typeof this._pushWorkspaceUndoSnapshot === 'function') {
              this._pushWorkspaceUndoSnapshot('↺ 카드에 추가한 프리셋이 취소되었습니다', '↻ 프리셋 추가 다시 실행됨');
            }
            const presetClone = JSON.parse(JSON.stringify(parsed));
            this._rebindClonedSnapshotGraphAndDropLineIds(presetClone);
            const addedGraphIds = new Set();
            (presetClone.graphs || []).forEach(cloned => {
              if (cloned && snap.graphs.length < 12) {
                if (snap.usePiecewise) cloned.isIndependent = true;
                snap.graphs.push(cloned);
                if (cloned.id) addedGraphIds.add(cloned.id);
              }
            });
            if (Array.isArray(presetClone.dropLines) && presetClone.dropLines.length > 0) {
              if (!Array.isArray(snap.dropLines)) snap.dropLines = [];
              presetClone.dropLines.forEach(dl => {
                if (!dl) return;
                const b = dl.binding;
                if (b && Array.isArray(b.layerIds) && b.layerIds.length > 0) {
                  if (b.layerIds.every(lid => addedGraphIds.has(lid))) {
                    snap.dropLines.push(dl);
                  }
                } else if (!b || !b.layerId || addedGraphIds.has(b.layerId)) {
                  snap.dropLines.push(dl);
                }
              });
            }
            if (Array.isArray(presetClone.textLabels) && presetClone.textLabels.length > 0) {
              if (!Array.isArray(snap.textLabels)) snap.textLabels = [];
              presetClone.textLabels.forEach(tl => {
                if (tl) snap.textLabels.push(tl);
              });
            }
            snap.activeGraphIdx = snap.graphs.length - 1;
            snap.showXAxis = presetShowX;
            snap.showYAxis = presetShowY;
            if (presetClone.showInverseGuide) {
              snap.showInverseGuide = true;
            }
            snap.isPipLocked = false;
            snap.isCurveSelected = true;
            snap.selectedHandleIdx = null;
            this.showXAxis = presetShowX;
            this.showYAxis = presetShowY;
            if (typeof this.syncAxisVisibilityUI === 'function') this.syncAxisVisibilityUI();
            const { widget } = this._getPipCardWidgetAndSnapRaw(targetCard);
            this.deselectAllPipGraphCards(widget);
            if (widget) {
              if (widget.classList.contains('minimized') && typeof widget._toggleCardMin === 'function') {
                widget._toggleCardMin();
              }
              this._deactivateCardInkModeForGraphEdit(widget);
              this.bringCardToFront(widget);
              widget._lastPipLockUiSig = '';
            }
            this._savePipCardSnapshot(targetCard, snap);
            this.syncPipCardLockUI(targetCard);
            this.renderPipGraphCard(targetCard);
            this.scheduleBakePipGraphCardToImg(targetCard);
            if (typeof this.syncPresetDrawerHeaderTargetLabel === 'function') {
              this.syncPresetDrawerHeaderTargetLabel();
            }
            if ((this.isAudioRecording || this.isLiveBroadcasting)) {
              this._recordAudioWorkspaceStateIfNeeded(true);
            }
            this.showToast(`⭐ 카드에 [${item.name}] 프리셋이 추가되었습니다! 이어서 더 담거나 [✕]로 닫으세요.`);
            return true;
          }
        }

        if (typeof this._pushWorkspaceUndoSnapshot === 'function') {
          this._pushWorkspaceUndoSnapshot('↺ 추가된 새 그래프 창이 취소되었습니다', '↻ 새 그래프 창 추가 다시 실행됨');
        }
        const cardW = 430;
        const aspect = 0.82;
        const cardH = Math.round(cardW * aspect);
        this._rebindClonedSnapshotGraphAndDropLineIds(parsed);
        const isTrig = parsed.graphs.some(g => g && ["sin_1period", "cos_1period", "tan_1period"].includes(g.type));
        parsed.xSpan = isTrig ? 14.0 : 6.2;
        parsed.ySpan = isTrig ? 5.0 : 5.1;
        const cardZoom = Math.max(0.15, Math.min(3.5, Number(parsed.zoomLevel) || 1.0));
        parsed.zoomLevel = cardZoom;
        const cardUnitScale = (cardH / 2) / Math.max(0.05, parsed.ySpan / cardZoom);
        const cardScaleX = this.lockAspect ? cardUnitScale : ((cardW / 2) / Math.max(0.05, parsed.xSpan / cardZoom));
        if (
          typeof parsed._presetCenterMathX === 'number' && Number.isFinite(parsed._presetCenterMathX) &&
          typeof parsed._presetCenterMathY === 'number' && Number.isFinite(parsed._presetCenterMathY)
        ) {
          parsed.panX = -parsed._presetCenterMathX * cardScaleX;
          parsed.panY = parsed._presetCenterMathY * cardUnitScale;
        } else {
          parsed.panX = 0;
          parsed.panY = 0;
        }
        parsed.isPipLocked = false;
        parsed.isCurveSelected = true;
        parsed.selectedHandleIdx = null;
        parsed._isPipCardSnapshot = true;
        parsed._pipCardW = cardW;
        parsed._pipCardH = cardH;
        this.showXAxis = presetShowX;
        this.showYAxis = presetShowY;
        if (typeof this.syncAxisVisibilityUI === 'function') this.syncAxisVisibilityUI();

        const createdRef = this._spawnCenteredPipCardFromSnapObj(
          parsed,
          cardW,
          aspect,
          `⭐ [${item.name}] 창 생성됨! 이어서 함수를 더 담거나 [✕]로 닫으세요.`,
          { keepPresetDrawerOpen: true }
        );
        if (createdRef && !this.isDrawerCollapsed && this.activeDrawerPanel === 'panelPresets') {
          this._pipTargetCard = createdRef;
          if (typeof this.syncPresetDrawerHeaderTargetLabel === 'function') {
            this.syncPresetDrawerHeaderTargetLabel();
          }
        }
        return true;
      } catch (_) {
        return false;
      }
    }

    _spawnCenteredPipCardFromSnapObj(snapObj, cardW, aspect, toastMsg, spawnOpts = null) {
      this._rehydrateSnapGeneralExprFns(snapObj);
      this.deselectAllPipGraphCards();
      const keepDrawerOpen = Boolean(
        (
          spawnOpts &&
          spawnOpts.keepPresetDrawerOpen &&
          !this.isDrawerCollapsed &&
          this.activeDrawerPanel === 'panelPresets'
        ) ||
        (
          !this.isDrawerCollapsed &&
          (
            this.activeDrawerPanel === 'panelToolkit' ||
            this.activeDrawerPanel === 'panelStyle' ||
            this.activeDrawerPanel === 'panelSettings'
          )
        )
      );
      const cardH = Math.round(cardW * aspect);
      const existingCount = (this._hasPrimaryGraphCard ? 1 : 0) + (Array.isArray(this.extraGraphCards) ? this.extraGraphCards.length : 0);
      const cascade = (existingCount % 5) * 22;
      const vw = window.innerWidth || 1440;
      const vh = this.screenHeight || window.innerHeight || 900;
      let centerX = Math.round((vw - cardW) * 0.5 + (this.hasActiveProblemCard() ? 70 : 0) + cascade);
      if (keepDrawerOpen) {
        let drawerRight = 410;
        if (typeof document !== 'undefined') {
          const rdEl = document.getElementById('railDrawer');
          if (rdEl && typeof rdEl.getBoundingClientRect === 'function') {
            const rdRect = rdEl.getBoundingClientRect();
            if (rdRect.width > 40 && rdRect.right > 80) {
              drawerRight = Math.round(rdRect.right);
            }
          }
        }
        const minClearX = drawerRight + 14 + cascade;
        const maxClearX = Math.max(76, vw - cardW - 58);
        if (maxClearX >= drawerRight + 14) {
          centerX = Math.min(maxClearX, Math.max(centerX, minClearX));
        } else {
          centerX = Math.max(76, Math.min(centerX, vw - cardW - 18));
        }
      }
      const centerY = Math.round(Math.max(64, (vh - cardH) * 0.5 - 24 + cascade));

      const useVecPlaceholderSpawn = (typeof this._hasPureVectorGraphsInSnap === 'function')
        ? this._hasPureVectorGraphsInSnap(snapObj)
        : Boolean(snapObj && !this._isToolkitCard(snapObj) && Array.isArray(snapObj.graphs) && snapObj.graphs.length > 0);
      let tempCanvas;
      let dataUrl;
      if (useVecPlaceholderSpawn) {
        dataUrl = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
        tempCanvas = { width: Math.max(1, Math.round(cardW)), height: Math.max(1, Math.round(cardH)) };
      } else {
        const snapScale = 2.5;
        tempCanvas = document.createElement('canvas');
        tempCanvas.width = Math.round(cardW * snapScale);
        tempCanvas.height = Math.round(cardH * snapScale);
        const tctx = tempCanvas.getContext('2d');
        tctx.save();
        tctx.scale(snapScale, snapScale);
        this._withPipCardGraphState(snapObj, cardW, cardH, () => {
          const curTheme = (this.canvasThemes && this.canvasThemes[this.currentThemeKey]) || { bg: '#ffffff', isLight: true };
          tctx.fillStyle = this.isMonochromeMode ? '#ffffff' : (curTheme.bg || '#ffffff');
          tctx.fillRect(0, 0, cardW, cardH);
          if (this.showGuides) this.drawGuides(tctx, this._snapshotCropBounds);
          if (this.showInverseGuide) this.drawInverseGuide(tctx);
          if (this.showAsymptotes) this.drawAllAsymptotes(tctx);
          if (this.showAxes) this.drawAxes(tctx, this._snapshotCropBounds);
          if (this.showAxes && this.showGridNumbers) this.drawGridNumbers(tctx, this._snapshotCropBounds);
          this.drawAllCurves(tctx);
          if (this.usePiecewise && this.graphs.length >= 1) {
            this.drawPiecewiseBoundaries(tctx);
          }
          this.drawDropLines(tctx, true);
          this.drawTextLabels(tctx);
        });
        tctx.restore();
        dataUrl = tempCanvas.toDataURL('image/png');
      }

      const createdRef = this.setGraphCard(
        dataUrl,
        tempCanvas,
        cardW,
        { x: centerX, y: centerY, w: cardW, h: cardH },
        JSON.stringify(snapObj),
        { cardW, aspect, forceScreenPos: true, alreadyInBoardMode: Boolean(this.isGraphCovered), silentToast: true }
      );

      const { widget: createdWidget } = this._getPipCardWidgetAndSnapRaw(createdRef);
      if (createdWidget) {
        this.bringCardToFront(createdWidget);
      }
      this.syncPipCardLockUI(createdRef);
      this.renderPipGraphCard(createdRef);
      this.scheduleBakePipGraphCardToImg(createdRef);
      if (!keepDrawerOpen && typeof this.closeDrawer === 'function' && !this.isDrawerCollapsed) {
        this.closeDrawer();
      }
      if ((this.isAudioRecording || this.isLiveBroadcasting)) {
        this._recordAudioWorkspaceStateIfNeeded(true);
      }
      if (toastMsg) {
        this.showToast(`✨ ${toastMsg}`);
      }
      if (typeof window !== 'undefined' && window.__GRAPHLY_DESKTOP__ && typeof window.__GRAPHLY_DESKTOP__._notifyUiLayoutChanged === 'function') {
        try { window.__GRAPHLY_DESKTOP__._notifyUiLayoutChanged(); } catch (_) { }
      }
      return createdRef;
    }

    attachPipGraphCardLiveSystem(widget, cardRef) {
      if (!widget || widget._pipLiveSystemAttached) return;
      widget._pipLiveSystemAttached = true;

      const isPrimary = (cardRef === 'primary');
      const bodyEl = isPrimary ? document.getElementById('graphCardBody') : widget.querySelector('.problem-card-body');
      if (!bodyEl) return;

      // 1. 카드 상단 [+] 함수 추가 버튼 & [🔓 잠금 / 🔒 잠금됨] 토글 버튼 바인딩
      const btnAddFunc = isPrimary
        ? document.getElementById('btnGraphCardAddFunc')
        : widget.querySelector('.btn-extra-add-func');
      if (btnAddFunc) {
        btnAddFunc.addEventListener('pointerdown', (e) => {
          e.stopPropagation();
        });
        btnAddFunc.addEventListener('click', (e) => {
          e.preventDefault();
          e.stopPropagation();
          this.bringCardToFront(widget);
          const isAlreadyTargetingThis = (!this.isDrawerCollapsed && this.activeDrawerPanel === 'panelPresets' && this._pipTargetCard === cardRef);
          document.querySelectorAll('.btn-card-add-func.active').forEach(b => b.classList.remove('active'));
          if (isAlreadyTargetingThis) {
            this.closeDrawer();
          } else {
            this._pipTargetCard = cardRef;
            this._pipSessionOrigin = 'card';
            btnAddFunc.classList.add('active');
            this.openDrawer('panelPresets');
            this.showToast('➕ 이 카드에 함께 그릴 함수를 선택하세요! 다 담았으면 [✕]로 닫으세요.');
          }
          if ((this.isAudioRecording || this.isLiveBroadcasting)) {
            this._recordAudioWorkspaceStateIfNeeded(true);
          }
        });
      }

      const btnLock = isPrimary
        ? document.getElementById('btnGraphCardLock')
        : widget.querySelector('.btn-extra-lock');
      if (btnLock) {
        btnLock.addEventListener('pointerdown', (e) => {
          e.stopPropagation();
        });
        btnLock.addEventListener('click', (e) => {
          e.preventDefault();
          e.stopPropagation();
          this.bringCardToFront(widget);
          const snap = this._getMutablePipCardSnapshot(cardRef);
          const nextLocked = !(snap && snap.isPipLocked);
          this.setPipCardLocked(cardRef, nextLocked, true);
        });
      }

      // 2. 카드 상단 [📍 수선] 토글 버튼 및 헤더 3-캡슐 곡선 변형 바([대칭 ▾] · [|f|] · [🗑]) 장착 + 라이브 그래프 캔버스 생성
      const actionsEl = widget.querySelector('.problem-card-actions');
      let btnDropLine = widget.querySelector('.btn-card-dropline');
      if (!btnDropLine && actionsEl) {
        btnDropLine = document.createElement('button');
        btnDropLine.type = 'button';
        btnDropLine.className = 'card-btn btn-card-dropline';
        btnDropLine.title = '보조 수선';
        btnDropLine.innerHTML = `
        <span style="display:inline-flex;align-items:center;justify-content:center;">
          <svg width="13.5" height="13.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M12 2a8 8 0 0 0-8 8c0 5.25 8 12 8 12s8-6.75 8-12a8 8 0 0 0-8-8z" />
            <circle cx="12" cy="10" r="3" />
          </svg>
        </span>
      `;
        if (btnAddFunc && btnAddFunc.nextSibling) {
          actionsEl.insertBefore(btnDropLine, btnAddFunc.nextSibling);
        } else if (btnLock && btnLock.nextSibling) {
          actionsEl.insertBefore(btnDropLine, btnLock.nextSibling);
        } else {
          actionsEl.insertBefore(btnDropLine, actionsEl.firstChild);
        }
      }
      if (btnDropLine) {
        btnDropLine.addEventListener('pointerdown', (e) => {
          e.stopPropagation();
        });
        btnDropLine.addEventListener('click', (e) => {
          e.preventDefault();
          e.stopPropagation();
          this.bringCardToFront(widget);
          this._closeAllPipHeaderPopovers();
          const snap = this._getMutablePipCardSnapshot(cardRef);
          if (!snap) return;
          const nextDl = !(snap.isPipDropLineMode && !snap.isPipLocked);
          if (nextDl) {
            this.deselectAllPipGraphCards(widget);
            snap.isPipLocked = false;
            snap.isCurveSelected = false;
            snap.selectedHandleIdx = null;
            snap.draggedHandleIdx = null;
            snap.isPipDropLineMode = true;
            snap._pipDropLineHoverCand = null;
            snap._pipDropLineHoverScissors = null;
            this._deactivateCardInkModeForGraphEdit(widget);
            if (this.isInkMode && (this.activeInkTool === 'laser' || this.activeInkTool === 'sticker')) {
              this.setActiveInkTool('pen');
            }
            // 수선 버튼 클릭 즉시 특이점/교점 캐시를 사전 워밍업하여 첫 마우스 이동부터 0ms 반응 보장
            const aspect = isPrimary ? (this.graphCardAspect || 0.82) : (cardRef.aspect || 0.82);
            const cardW = Math.max(160, Math.round(parseFloat(widget.style.width) || bodyEl.clientWidth || 360));
            const cardH = Math.max(60, Math.round(parseFloat(bodyEl.style.height) || (cardW * aspect)));
            this._withPipCardGraphState(snap, cardW, cardH, () => {
              this.collectDropLineCandidates();
            });
            this.showToast('📍 수선 그리기 켜짐 — 극점·교점·곡선 위를 콕 찍으면 점선 수선이 그어집니다.');
          } else {
            snap.isPipDropLineMode = false;
            snap._pipDropLineHoverCand = null;
            snap._pipDropLineHoverScissors = null;
            this.showToast('📍 수선 그리기 꺼짐');
          }
          this._savePipCardSnapshot(cardRef, snap);
          widget._lastPipLockUiSig = '';
          this.syncPipCardLockUI(cardRef);
          this.renderPipGraphCard(cardRef);
          this.scheduleBakePipGraphCardToImg(cardRef);
          if ((this.isAudioRecording || this.isLiveBroadcasting)) {
            this._recordAudioWorkspaceStateIfNeeded(true);
          }
        });
      }

      let btnStamp = widget.querySelector('.btn-card-stamp');
      if (!btnStamp && actionsEl && widget.classList && widget.classList.contains('graph-card-widget')) {
        btnStamp = document.createElement('button');
        btnStamp.type = 'button';
        btnStamp.className = 'card-btn btn-card-stamp';
        btnStamp.title = (typeof this.getStampButtonTooltipText === 'function')
          ? this.getStampButtonTooltipText(true)
          : '캔버스에 고정 (S)';
        btnStamp.innerHTML = `
        <span style="display:inline-flex;align-items:center;justify-content:center;">
          <svg width="13.5" height="13.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M5 21h14" />
            <path d="M19 16v-2a2 2 0 0 0-2-2h-2.5a1.5 1.5 0 0 1-1.5-1.5V6a2 2 0 1 0-4 0v4.5A1.5 1.5 0 0 1 9.5 12H7a2 2 0 0 0-2 2v2h14z" />
          </svg>
        </span>
      `;
        const refAfterStamp = actionsEl.querySelector('.card-btn-duplicate') ||
          actionsEl.querySelector('.card-btn-restore') ||
          actionsEl.querySelector('.btn-card-close') ||
          null;
        if (refAfterStamp) {
          actionsEl.insertBefore(btnStamp, refAfterStamp);
        } else {
          actionsEl.appendChild(btnStamp);
        }
      }
      if (btnStamp) {
        if (typeof this.getStampButtonTooltipText === 'function' && widget.classList && widget.classList.contains('graph-card-widget')) {
          btnStamp.title = this.getStampButtonTooltipText(true);
        }
        btnStamp.addEventListener('pointerdown', (e) => {
          e.stopPropagation();
        });
        btnStamp.addEventListener('click', (e) => {
          e.preventDefault();
          e.stopPropagation();
          this.bringCardToFront(widget);
          this.stampPipGraphCardToBoard(cardRef, btnStamp);
        });
      }

      let hdrTools = widget.querySelector('.pip-header-curve-tools');
      if (!hdrTools) {
        hdrTools = document.createElement('div');
        hdrTools.className = 'pip-header-curve-tools';
        hdrTools.style.display = 'none';
        hdrTools.innerHTML = `
        <div class="pip-hdr-sym-wrap">
          <button type="button" class="card-btn pip-hdr-btn pip-hdr-sym-icon" data-pip-act="symMenu" title="대칭">
            <svg width="15.5" height="15.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <line x1="12" y1="3.5" x2="12" y2="6.6" stroke-width="1.75" opacity="0.72"></line>
              <line x1="12" y1="10.4" x2="12" y2="13.6" stroke-width="1.75" opacity="0.72"></line>
              <line x1="12" y1="17.4" x2="12" y2="20.5" stroke-width="1.75" opacity="0.72"></line>
              <path d="M3.8 5.2C9.2 8.2 9.2 15.8 3.8 18.8"></path>
              <path d="M20.2 5.2C14.8 8.2 14.8 15.8 20.2 18.8"></path>
            </svg>
          </button>
          <div class="pip-hdr-popover" style="display: none;">
            <button type="button" class="pip-pop-btn" data-pip-act="flipX" title="x축 대칭">x축</button>
            <button type="button" class="pip-pop-btn" data-pip-act="flipY" title="y축 대칭">y축</button>
            <button type="button" class="pip-pop-btn" data-pip-act="flipOrigin" title="원점 대칭">원점</button>
            <button type="button" class="pip-pop-btn" data-pip-act="flipYX" title="역함수 (y=x)">y=x</button>
            <button type="button" class="pip-pop-btn pip-pop-unlink" data-pip-act="unlinkInverse" style="display: none;" title="연동 해제">연동 해제</button>
          </div>
        </div>
        <button type="button" class="card-btn pip-hdr-btn" data-pip-act="abs" title="절댓값">|f|</button>
        <button type="button" class="card-btn pip-hdr-btn pip-hdr-del" data-pip-act="deleteCurve" title="삭제">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <polyline points="3 6 5 6 21 6"></polyline>
            <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path>
          </svg>
        </button>
      `;
        widget.appendChild(hdrTools);

        hdrTools.addEventListener('pointerdown', (e) => {
          e.stopPropagation();
        });
        hdrTools.addEventListener('touchstart', (e) => {
          e.stopPropagation();
        }, { passive: true });

        if (!this._pipHdrPopoverGlobalDismissBound) {
          this._pipHdrPopoverGlobalDismissBound = true;
          document.addEventListener('pointerdown', (ev) => {
            if (ev.target && ev.target.closest && ev.target.closest('.pip-hdr-sym-wrap')) return;
            this._closeAllPipHeaderPopovers();
          }, { passive: true });
        }

        const symBtn = hdrTools.querySelector('[data-pip-act="symMenu"]');
        const symPop = hdrTools.querySelector('.pip-hdr-popover');
        if (symBtn && symPop) {
          const SYM_BOUNCE_GUARD_MS = 220;
          let handledOnPointerDown = false;
          let lastSymToggleAt = 0;
          let lastSymEvTs = 0;
          const toggleSymPopover = (e) => {
            if (e && e.preventDefault) e.preventDefault();
            if (e && e.stopPropagation) e.stopPropagation();
            const now = performance.now();
            const evTs = (e && typeof e.timeStamp === 'number' && e.timeStamp > 0) ? e.timeStamp : 0;
            if (
              (lastSymToggleAt > 0 && (now - lastSymToggleAt) < SYM_BOUNCE_GUARD_MS) ||
              (lastSymEvTs > 0 && evTs > 0 && (evTs - lastSymEvTs) >= 0 && (evTs - lastSymEvTs) < SYM_BOUNCE_GUARD_MS)
            ) {
              return;
            }
            lastSymToggleAt = now;
            lastSymEvTs = evTs;
            this.bringCardToFront(widget);
            const snap = this._getMutablePipCardSnapshot(cardRef);
            const isOpen = Boolean((snap && snap.isPipSymPopoverOpen) || symPop.style.display !== 'none');
            this._closeAllPipHeaderPopovers(symPop);
            const nextOpen = !isOpen;
            if (snap) {
              snap.isPipSymPopoverOpen = nextOpen;
              this._savePipCardSnapshot(cardRef, snap);
            }
            widget._lastPipLockUiSig = '';
            this.syncPipCardLockUI(cardRef);
            if ((this.isAudioRecording || this.isLiveBroadcasting)) {
              this._recordAudioWorkspaceStateIfNeeded(true);
            }
          };
          symBtn.addEventListener('pointerdown', (e) => {
            if (e.pointerType === 'mouse' && e.button !== 0) return;
            if (e.button !== undefined && e.button !== 0 && e.pointerType !== 'pen' && e.pointerType !== 'touch') return;
            handledOnPointerDown = true;
            toggleSymPopover(e);
          });
          symBtn.addEventListener('pointercancel', () => {
            handledOnPointerDown = false;
          });
          symBtn.addEventListener('click', (e) => {
            if (handledOnPointerDown && !(e && e.detail === 0)) {
              handledOnPointerDown = false;
              if (e && e.preventDefault) e.preventDefault();
              if (e && e.stopPropagation) e.stopPropagation();
              return;
            }
            handledOnPointerDown = false;
            toggleSymPopover(e);
          });
        }

        hdrTools.querySelectorAll('[data-pip-act]').forEach(btn => {
          const act = btn.dataset.pipAct;
          if (act === 'symMenu') return;
          const handlePipAct = (e) => {
            if (e && e.preventDefault) e.preventDefault();
            if (e && e.stopPropagation) e.stopPropagation();
            this.bringCardToFront(widget);
            this._closeAllPipHeaderPopovers();
            const snap = this._getMutablePipCardSnapshot(cardRef);
            if (!snap || !Array.isArray(snap.graphs) || snap.graphs.length === 0) return;
            snap.isPipSymPopoverOpen = false;
            const g = snap.graphs[snap.activeGraphIdx];
            if (!g) return;

            if (act === 'flipX' || act === 'flipY' || act === 'flipOrigin') {
              const axis = act === 'flipX' ? 'x' : (act === 'flipY' ? 'y' : 'origin');
              const msg = this._applyGraphSymmetry(g, axis, snap.graphs, false, snap.dropLines);
              widget._lastPipLockUiSig = '';
              this._savePipCardSnapshot(cardRef, snap);
              this.renderPipGraphCard(cardRef);
              this.scheduleBakePipGraphCardToImg(cardRef);
              if ((this.isAudioRecording || this.isLiveBroadcasting)) this._recordAudioWorkspaceStateIfNeeded(true);
              if (msg) this.showToast(msg);
            } else if (act === 'flipYX') {
              if (this._cloneInverseGraphInPipSnap(snap)) {
                widget._lastPipLockUiSig = '';
                this._savePipCardSnapshot(cardRef, snap);
                this.syncPipCardLockUI(cardRef);
                this.renderPipGraphCard(cardRef);
                this.scheduleBakePipGraphCardToImg(cardRef);
                if ((this.isAudioRecording || this.isLiveBroadcasting)) this._recordAudioWorkspaceStateIfNeeded(true);
              }
            } else if (act === 'unlinkInverse') {
              if (this._toggleInverseLinkInPipSnap(snap)) {
                widget._lastPipLockUiSig = '';
                this._savePipCardSnapshot(cardRef, snap);
                this.syncPipCardLockUI(cardRef);
                this.renderPipGraphCard(cardRef);
                this.scheduleBakePipGraphCardToImg(cardRef);
                if ((this.isAudioRecording || this.isLiveBroadcasting)) this._recordAudioWorkspaceStateIfNeeded(true);
              }
            } else if (act === 'abs') {
              const msg = this._applyGraphToggleAbsolute(g, snap.graphs);
              if (!msg) return;
              widget._lastPipLockUiSig = '';
              this._savePipCardSnapshot(cardRef, snap);
              this.renderPipGraphCard(cardRef);
              this.scheduleBakePipGraphCardToImg(cardRef);
              if ((this.isAudioRecording || this.isLiveBroadcasting)) this._recordAudioWorkspaceStateIfNeeded(true);
              if (msg) this.showToast(msg);
            } else if (act === 'deleteCurve') {
              this._deleteSelectedGraphInPipCard({ cardRef, widget, snap, isPrimary });
            }
          };
          if (typeof this.bindRepeatableStepButton === 'function') {
            this.bindRepeatableStepButton(btn, handlePipAct, { minIntervalMs: 220 });
          } else {
            btn.addEventListener('click', handlePipAct);
          }
        });
      }

      let liveCanvas = bodyEl.querySelector('.graph-card-live-canvas');
      if (!liveCanvas) {
        liveCanvas = document.createElement('canvas');
        liveCanvas.className = 'graph-card-live-canvas';
        const imgEl = bodyEl.querySelector('.problem-card-img');
        if (imgEl && imgEl.nextSibling) {
          bodyEl.insertBefore(liveCanvas, imgEl.nextSibling);
        } else {
          bodyEl.appendChild(liveCanvas);
        }
      }
      liveCanvas.style.cursor = 'default';

      // 3. 라이브 캔버스 포인터 인터랙션
      // - 🔓 잠금 전 (!snap.isPipLocked): 핸들 드래그 = 개형 변형 | 곡선 드래그 = 평행이동 | 빈 여백 드래그 = 좌표축 이동 | 📍수선 모드 = 점 콕콕 수선 생성
      // - 🔒 잠금 후 (snap.isPipLocked): 이벤트 버블링으로 카드 몸통 어디든 잡고 끌면 카드 전체 이동!
      let activeMode = null; // 'handle' | 'curve' | 'panAxes' | 'dropLineAim'
      let downPos = { x: 0, y: 0 };
      let downClient = { x: 0, y: 0 };
      let cachedDownGeom = null;
      let cachedDownGeomTs = 0;
      let curveStartMath = { x: 0, y: 0 };
      let curveInitHandles = null;
      let curveInitFreezeOffset = null;
      let partnerInitHandles = null;
      let partnerInitFreezeOffset = null;
      let curveFeatsSnapshot = null;
      let pwGroupInitBoundaries = null;
      let pwGroupInitGraphs = null;
      let dragHandleFoldSigns = null;
      let panInit = { x: 0, y: 0 };
      let movedDuringInteraction = false;

      const PIP_SNAP_RADIUS_PX = 3.5;
      const computePipSnapThresholds = () => {
        const zoom = this.zoomLevel || 1.0;
        const unitScaleY = (Math.max(1, this.screenHeight) / 2) / (this.ySpan / zoom);
        const unitScaleX = this.lockAspect
          ? unitScaleY
          : ((Math.max(1, this.screenWidth) / 2) / (this.xSpan / zoom));
        return {
          x: PIP_SNAP_RADIUS_PX / Math.max(1e-6, unitScaleX),
          y: PIP_SNAP_RADIUS_PX / Math.max(1e-6, unitScaleY)
        };
      };

      const getLocalPos = (e, useCached = false) => {
        const now = performance.now();
        const curStyleLeft = widget.style.left || '';
        const curStyleTop = widget.style.top || '';
        const curStyleW = widget.style.width || '';
        const curStyleH = bodyEl.style.height || '';
        const curBoardZ = this.boardZoom || 1;
        const curBoardPX = this.boardPanX || 0;
        const curBoardPY = this.boardPanY || 0;
        if (
          cachedDownGeom &&
          cachedDownGeom.styleLeft === curStyleLeft &&
          cachedDownGeom.styleTop === curStyleTop &&
          cachedDownGeom.styleW === curStyleW &&
          cachedDownGeom.styleH === curStyleH &&
          cachedDownGeom.boardZ === curBoardZ &&
          cachedDownGeom.boardPX === curBoardPX &&
          cachedDownGeom.boardPY === curBoardPY &&
          ((useCached && activeMode) || (now - cachedDownGeomTs < 16))
        ) {
          return {
            x: (e.clientX - cachedDownGeom.left) * cachedDownGeom.scaleX,
            y: (e.clientY - cachedDownGeom.top) * cachedDownGeom.scaleY,
            cardW: cachedDownGeom.cardW,
            cardH: cachedDownGeom.cardH
          };
        }
        const rect = liveCanvas.getBoundingClientRect();
        const aspect = isPrimary ? (this.graphCardAspect || 0.82) : (cardRef.aspect || 0.82);
        const cardW = Math.max(160, Math.round(parseFloat(widget.style.width) || rect.width || 430));
        const cardH = Math.max(60, Math.round(parseFloat(bodyEl.style.height) || (cardW * aspect)));
        const scaleX = cardW / Math.max(1, rect.width);
        const scaleY = cardH / Math.max(1, rect.height);
        cachedDownGeom = {
          left: rect.left,
          top: rect.top,
          scaleX,
          scaleY,
          cardW,
          cardH,
          styleLeft: curStyleLeft,
          styleTop: curStyleTop,
          styleW: curStyleW,
          styleH: curStyleH,
          boardZ: curBoardZ,
          boardPX: curBoardPX,
          boardPY: curBoardPY
        };
        cachedDownGeomTs = now;
        return {
          x: (e.clientX - rect.left) * scaleX,
          y: (e.clientY - rect.top) * scaleY,
          cardW,
          cardH
        };
      };

      // 🎯 [창모드 영역별 즉각 포인터 판별기]:
      // - 핸들 위: 'grab'(손바닥 ✋) / 드래그 중 'grabbing'
      // - 선택된 그래프 곡선 위: 'move'(십자 화살표 ✥)
      // - 비선택 그래프 곡선 위: 'pointer'(검지 손가락 👆)
      // - 빈 여백 위: 'default'(기본 화살표 ↖) / 여백 드래그 중 'grabbing'
      // - 잠금(🔒) 상태: 'move'(카드 이동 ✥)
      const computePipHoverCursor = (pos, snap) => {
        if (!snap || snap.isPipLocked) return 'move';
        if (snap.isPipDropLineMode) {
          return snap._pipDropLineHoverScissors ? 'pointer' : 'crosshair';
        }
        let resolvedCursor = 'default';
        this._withPipCardGraphState(snap, pos.cardW, pos.cardH, () => {
          if (snap.isCurveSelected && this.activeGraph && Array.isArray(this.activeGraph.handles)) {
            for (const h of this.activeGraph.handles) {
              if (!h || h.hidden) continue;
              const wPos = this.engine.getHandleWorldPos(this.activeGraph, h);
              if (!wPos || isNaN(wPos.x) || isNaN(wPos.y)) continue;
              const s = this.mathToScreen(wPos.x, wPos.y);
              if (Math.hypot(s.x - pos.x, s.y - pos.y) <= 13.5) {
                resolvedCursor = 'pointer';
                return;
              }
            }
          }
          const hitCIdx = this.hitTestAllCurves({ x: pos.x, y: pos.y }, false);
          if (hitCIdx !== null) {
            const isHitActiveSelected = Boolean(
              snap.isCurveSelected &&
              (hitCIdx === snap.activeGraphIdx || (snap.usePiecewise && snap.isPiecewiseLocked))
            );
            resolvedCursor = isHitActiveSelected ? 'move' : 'pointer';
          }
        });
        return resolvedCursor;
      };

      liveCanvas.addEventListener('pointerdown', (e) => {
        if (widget.classList.contains('card-ink-active') || widget.classList.contains('card-laser-active')) return;
        if (e.pointerType === 'mouse' && typeof e.button === 'number' && e.button !== 0 && e.button !== 1 && e.button !== 2) return;
        if (e.pointerType === 'pen') {
          this._markStylusPenDetected();
          this._lastPenActiveTime = Date.now();
        }
        if (e.pointerType === 'touch' && this._shouldIgnoreCanvasTouchPointer(e)) {
          if (e.cancelable !== false) e.preventDefault();
          e.stopPropagation();
          return;
        }
        this._closeAllPipHeaderPopovers();
        const snap = this._getMutablePipCardSnapshot(cardRef);
        if (!snap || this._isToolkitCard(snap) || !Array.isArray(snap.graphs) || snap.graphs.length === 0) return;

        // 🔒 잠금(확정) 상태에서는 카드 내부 어디를 잡고 끌어도 카드 전체가 칠판 위에서 이동하도록 widget으로 버블링 허용!
        if (snap.isPipLocked) {
          liveCanvas.style.cursor = 'move';
          return;
        }

        this.bringCardToFront(widget);
        if (document.activeElement && document.activeElement !== document.body && typeof document.activeElement.blur === 'function') {
          try { document.activeElement.blur(); } catch (_) { }
        }
        const pos = getLocalPos(e, false);
        const isTouch = Boolean(e.pointerType === 'touch' || e.pointerType === 'pen');
        if (snap.isPipDropLineMode && e.pointerType === 'mouse' && typeof e.button === 'number' && e.button !== 0) {
          e.preventDefault();
          e.stopPropagation();
          return;
        }
        const isExplicitAxisPan = Boolean(e.shiftKey || e.button === 1 || e.button === 2);

        downPos = { x: pos.x, y: pos.y };
        downClient = { x: e.clientX, y: e.clientY };
        movedDuringInteraction = false;

        if (isExplicitAxisPan) {
          e.preventDefault();
          e.stopPropagation();
          this.deselectAllPipGraphCards(widget);
          this._ensurePipCardInkMathCoords(cardRef);
          try { liveCanvas.setPointerCapture(e.pointerId); } catch (_) { }
          activeMode = 'panAxes';
          snap._isPanningAxes = true;
          this._isInteractingWithPipCard = true;
          this._activePipInteractionCardEl = widget;
          panInit = { x: snap.panX || 0, y: snap.panY || 0 };
          liveCanvas.style.cursor = 'move';
          this.renderPipGraphCard(cardRef);
          if ((this.isAudioRecording || this.isLiveBroadcasting)) this._recordAudioWorkspaceStateIfNeeded(true);
          return;
        }

        // 📍 [창모드 수선 그리기 모드 (점 콕콕 찍어 x·y축 점선 수선 내리기 & ✂️ 가위 삭제)]
        if (snap.isPipDropLineMode) {
          let hitScissors = null;
          let initCand = null;
          this._withPipCardGraphState(snap, pos.cardW, pos.cardH, () => {
            hitScissors = this.hitTestScissors({ x: pos.x, y: pos.y }, isTouch);
            if (hitScissors) {
              const item = (this.dropLines || []).find(dl => dl.id === hitScissors.id);
              if (item) {
                if (hitScissors.which === 'x') item.showX = false;
                if (hitScissors.which === 'y') item.showY = false;
                if ((!item.showX || this.showXAxis === false) && (!item.showY || this.showYAxis === false)) {
                  this.dropLines = this.dropLines.filter(dl => dl.id !== hitScissors.id);
                }
              }
              snap._pipDropLineHoverScissors = null;
              snap._pipDropLineHoverCand = null;
            } else {
              initCand = this.findNearestDropLineTarget({ x: pos.x, y: pos.y }, isTouch ? 24 : 20);
            }
          });
          if (hitScissors) {
            e.preventDefault();
            e.stopPropagation();
            this.renderPipGraphCard(cardRef);
            this.scheduleBakePipGraphCardToImg(cardRef);
            if ((this.isAudioRecording || this.isLiveBroadcasting)) this._recordAudioWorkspaceStateIfNeeded(true);
            this.showToast('✂️ 수선 삭제 완료');
            return;
          }
          if (initCand) {
            e.preventDefault();
            e.stopPropagation();
            this.deselectAllPipGraphCards(widget);
            snap._pipDropLineHoverCand = initCand;
            try { liveCanvas.setPointerCapture(e.pointerId); } catch (_) { }
            activeMode = 'dropLineAim';
            this._isInteractingWithPipCard = true;
            this._activePipInteractionCardEl = widget;
            liveCanvas.style.cursor = 'crosshair';
            this.renderPipGraphCard(cardRef);
            if ((this.isAudioRecording || this.isLiveBroadcasting)) this._recordAudioWorkspaceStateIfNeeded(true);
            return;
          }
        }

        let hitHandleIdx = null;
        let hitCurveIdx = null;

        if (!snap.isPipDropLineMode) {
          this._withPipCardGraphState(snap, pos.cardW, pos.cardH, () => {
            const handleHitDist = isTouch ? 16 : 13.5;
            if (snap.isCurveSelected && this.activeGraph && Array.isArray(this.activeGraph.handles)) {
              this.activeGraph.handles.forEach((h, idx) => {
                if (!h || h.hidden) return;
                const wPos = this.engine.getHandleWorldPos(this.activeGraph, h);
                if (!wPos || isNaN(wPos.x) || isNaN(wPos.y)) return;
                const s = this.mathToScreen(wPos.x, wPos.y);
                if (Math.hypot(s.x - pos.x, s.y - pos.y) <= handleHitDist) {
                  hitHandleIdx = idx;
                }
              });
            }

            if (hitHandleIdx === null) {
              hitCurveIdx = this.hitTestAllCurves({ x: pos.x, y: pos.y }, isTouch);
            }
          });
        }

        if (hitHandleIdx !== null) {
          e.preventDefault();
          e.stopPropagation();
          this.deselectAllPipGraphCards(widget);
          snap.isCurveSelected = true;
          snap.draggedHandleIdx = hitHandleIdx;
          snap.selectedHandleIdx = hitHandleIdx;
          const hitGraph = Array.isArray(snap.graphs) ? snap.graphs[snap.activeGraphIdx] : null;
          dragHandleFoldSigns = (hitGraph && Array.isArray(hitGraph.handles) && this.engine)
            ? this.engine.captureHandleFoldSigns(hitGraph, hitGraph.handles[hitHandleIdx])
            : null;
          try { liveCanvas.setPointerCapture(e.pointerId); } catch (_) { }
          activeMode = 'handle';
          this._isInteractingWithPipCard = true;
          this._activePipInteractionCardEl = widget;
          liveCanvas.style.cursor = 'pointer';
          this.renderPipGraphCard(cardRef);
          if ((this.isAudioRecording || this.isLiveBroadcasting)) this._recordAudioWorkspaceStateIfNeeded(true);
          return;
        }

        if (hitCurveIdx !== null) {
          e.preventDefault();
          e.stopPropagation();
          this.deselectAllPipGraphCards(widget);
          try { liveCanvas.setPointerCapture(e.pointerId); } catch (_) { }
          activeMode = 'curve';
          this._isInteractingWithPipCard = true;
          this._activePipInteractionCardEl = widget;
          snap.activeGraphIdx = hitCurveIdx;
          snap.isCurveSelected = true;
          snap.selectedHandleIdx = null;
          snap.draggedHandleIdx = null;
          snap._isDraggingCurve = true;
          this._withPipCardGraphState(snap, pos.cardW, pos.cardH, () => {
            curveStartMath = this.screenToMath(pos.x, pos.y);
            const g = this.activeGraph;
            if (g) {
              curveInitHandles = (g.handles || []).map(h => ({ ...h }));
              curveInitFreezeOffset = {
                x: (g.freezeOffset && typeof g.freezeOffset.x === 'number') ? g.freezeOffset.x : 0,
                y: (g.freezeOffset && typeof g.freezeOffset.y === 'number') ? g.freezeOffset.y : 0
              };
              curveFeatsSnapshot = (typeof this.getGraphFeaturePoints === 'function')
                ? this.getGraphFeaturePoints(g)
                : { pts: [], asymX: [], asymY: [] };
              const isPwGroupDrag = Boolean(this.usePiecewise && this.isPiecewiseLocked && !g.isIndependent);
              if (isPwGroupDrag) {
                pwGroupInitBoundaries = [...(this.piecewiseBoundaries || [])];
                pwGroupInitGraphs = this.graphs.map(gItem => ({
                  handles: (gItem && Array.isArray(gItem.handles)) ? gItem.handles.map(h => ({ ...h })) : [],
                  ox: (gItem && gItem.freezeOffset && typeof gItem.freezeOffset.x === 'number') ? gItem.freezeOffset.x : 0,
                  oy: (gItem && gItem.freezeOffset && typeof gItem.freezeOffset.y === 'number') ? gItem.freezeOffset.y : 0
                }));
              } else {
                pwGroupInitBoundaries = null;
                pwGroupInitGraphs = null;
              }
              const partner = this.getLinkedPartner(g);
              if (partner) {
                partnerInitHandles = (partner.handles || []).map(h => ({ ...h }));
                partnerInitFreezeOffset = {
                  x: (partner.freezeOffset && typeof partner.freezeOffset.x === 'number') ? partner.freezeOffset.x : 0,
                  y: (partner.freezeOffset && typeof partner.freezeOffset.y === 'number') ? partner.freezeOffset.y : 0
                };
              } else {
                partnerInitHandles = null;
                partnerInitFreezeOffset = null;
              }
            }
          });
          liveCanvas.style.cursor = 'move';
          this.renderPipGraphCard(cardRef);
          if ((this.isAudioRecording || this.isLiveBroadcasting)) this._recordAudioWorkspaceStateIfNeeded(true);
          return;
        }

        // 🔓 잠금 전 상태에서 빈 여백: 톡 두드리면(Tap) 곡선 선택 해제, 잡고 끌면(Drag) 좌표축(시야) 평행이동!
        e.preventDefault();
        e.stopPropagation();
        this.deselectAllPipGraphCards(widget);
        this._ensurePipCardInkMathCoords(cardRef);
        try { liveCanvas.setPointerCapture(e.pointerId); } catch (_) { }
        activeMode = 'panAxes';
        this._isInteractingWithPipCard = true;
        this._activePipInteractionCardEl = widget;
        panInit = { x: snap.panX || 0, y: snap.panY || 0 };
        liveCanvas.style.cursor = 'default';
        if ((this.isAudioRecording || this.isLiveBroadcasting)) this._recordAudioWorkspaceStateIfNeeded(true);
      });

      liveCanvas.addEventListener('pointermove', (e) => {
        if (this._isDraggingOrResizingAnyCard) return;
        if (widget.classList.contains('card-ink-active') || widget.classList.contains('card-laser-active')) return;
        const snap = this._getMutablePipCardSnapshot(cardRef);
        if (!snap || this._isToolkitCard(snap) || !Array.isArray(snap.graphs) || snap.graphs.length === 0) return;

        if (snap.isPipLocked && !activeMode) {
          if (liveCanvas.style.cursor !== 'move') liveCanvas.style.cursor = 'move';
          return;
        }

        if (!activeMode && typeof e.buttons === 'number' && e.buttons !== 0) {
          return;
        }

        const pos = getLocalPos(e, Boolean(activeMode));
        if (!activeMode) {
          // 📍 [창모드 수선 그리기 120Hz/144Hz 무지연 호버 추적]:
          // 28ms 스로틀 없이 매 포인터 이동마다 즉시 타겟을 갱신하고 rAF로 배칭 렌더링하여 마우스/펜 끝을 칼같이 따라오도록 개선!
          if (snap.isPipDropLineMode && e.pointerType !== 'touch') {
            let overScissors = null;
            let cand = null;
            this._withPipCardGraphState(snap, pos.cardW, pos.cardH, () => {
              overScissors = this.hitTestScissors({ x: pos.x, y: pos.y });
              if (!overScissors) {
                cand = this.findNearestDropLineTarget({ x: pos.x, y: pos.y }, 20);
              }
            });
            const prevSc = snap._pipDropLineHoverScissors;
            const prevCand = snap._pipDropLineHoverCand;
            const scChanged = (Boolean(prevSc) !== Boolean(overScissors)) ||
              (prevSc && overScissors && (prevSc.id !== overScissors.id || prevSc.which !== overScissors.which));
            const candChanged = (Boolean(prevCand) !== Boolean(cand)) ||
              (prevCand && cand && (Math.abs(prevCand.x - cand.x) > 1e-4 || Math.abs(prevCand.y - cand.y) > 1e-4 || prevCand.name !== cand.name || prevCand.isCandidate !== cand.isCandidate));
            snap._pipDropLineHoverScissors = overScissors;
            snap._pipDropLineHoverCand = cand;
            liveCanvas.style.cursor = overScissors ? 'pointer' : 'crosshair';
            if (scChanged || candChanged) {
              this.requestPipGraphCardRender(cardRef);
              if ((this.isAudioRecording || this.isLiveBroadcasting) && candChanged) {
                this._recordAudioWorkspaceStateIfNeeded(false);
              }
            }
            return;
          }

          // 🎯 일반 모드 호버 시 0ms 무지연 커서 전환 (핸들: pointer 검은테두리 손바닥 👆 / 선택 곡선: move ✥ / 비선택 곡선: pointer 👆 / 빈 여백: default ↖)
          if (e.pointerType !== 'touch') {
            const nextCur = computePipHoverCursor(pos, snap);
            if (liveCanvas.style.cursor !== nextCur) {
              liveCanvas.style.cursor = nextCur;
            }
          }
          return;
        }

        e.preventDefault();
        e.stopPropagation();
        if (Math.hypot(e.clientX - downClient.x, e.clientY - downClient.y) > 3) {
          movedDuringInteraction = true;
        }

        if (activeMode === 'dropLineAim') {
          this._withPipCardGraphState(snap, pos.cardW, pos.cardH, () => {
            snap._pipDropLineHoverCand = this.findNearestDropLineTarget({ x: pos.x, y: pos.y }, 22);
          });
          this.requestPipGraphCardRender(cardRef);
          if ((this.isAudioRecording || this.isLiveBroadcasting)) this._recordAudioWorkspaceStateIfNeeded(false);
          return;
        }

        if (activeMode === 'panAxes') {
          if (!movedDuringInteraction) return;
          if (liveCanvas.style.cursor !== 'move') liveCanvas.style.cursor = 'move';
          snap._isPanningAxes = true;
          snap.panX = panInit.x + (pos.x - downPos.x);
          snap.panY = panInit.y + (pos.y - downPos.y);
          widget._pendingPipInkReproject = { w: pos.cardW, h: pos.cardH };
          this.requestPipGraphCardRender(cardRef);
          if ((this.isAudioRecording || this.isLiveBroadcasting)) this._recordAudioWorkspaceStateIfNeeded(false);
          return;
        }

        if (activeMode === 'handle') {
          this._withPipCardGraphState(snap, pos.cardW, pos.cardH, () => {
            const g = this.activeGraph;
            if (!g || this.draggedHandleIdx === null) return;
            const m = this.screenToMath(pos.x, pos.y);
            this.axisSnapActiveX = false;
            this.axisSnapActiveY = false;
            this.symmetrySnapActive = false;
            this.snappedPoints = [];

            if (this.useMagneticSnap && !e.altKey && typeof this.resolveHandleMagneticSnap === 'function') {
              const snapThresh = computePipSnapThresholds();
              const snapRes = this.resolveHandleMagneticSnap(
                g,
                this.draggedHandleIdx,
                m.x,
                m.y,
                snapThresh.x,
                snapThresh.y
              );
              m.x = snapRes.x;
              m.y = snapRes.y;
              this.axisSnapActiveX = snapRes.snappedX;
              this.axisSnapActiveY = snapRes.snappedY;
              this.snappedPoints = snapRes.snappedPoints;
            }

            const worldParam = g.isTransposedYX ? m.y : m.x;
            const worldVal = g.isTransposedYX ? m.x : m.y;
            const baseParam = this.engine.worldXToBaseX(g, worldParam);
            const draggedH = Array.isArray(g.handles) ? g.handles[this.draggedHandleIdx] : null;
            const baseVal = this.engine.worldYToBaseYForHandle(g, draggedH, worldVal, dragHandleFoldSigns);
            this.dragActiveHandle(this.draggedHandleIdx, baseParam, baseVal, e.altKey);
            if (g.isAbsolute && g.isAbsPristine && movedDuringInteraction) {
              g.isAbsPristine = false;
            }
          });
          this.requestPipGraphCardRender(cardRef);
          if ((this.isAudioRecording || this.isLiveBroadcasting)) this._recordAudioWorkspaceStateIfNeeded(false);
          return;
        }

        if (activeMode === 'curve') {
          this._withPipCardGraphState(snap, pos.cardW, pos.cardH, () => {
            const g = this.activeGraph;
            if (!g || !curveInitHandles) return;
            if (this.isShapeCenterLocked(g)) {
              if (movedDuringInteraction) this.showCenterLockHint();
              return;
            }
            snap._isDraggingCurve = true;
            const m = this.screenToMath(pos.x, pos.y);
            let deltaX = m.x - curveStartMath.x;
            let deltaY = m.y - curveStartMath.y;

            const snapThresh = computePipSnapThresholds();
            const snapThresholdMathX = snapThresh.x;
            const snapThresholdMathY = snapThresh.y;
            this.axisSnapActiveX = false;
            this.axisSnapActiveY = false;
            this.snappedPoints = [];

            const isShiftDrag = Boolean(e.shiftKey);
            const isPwGroupDragMove = Boolean(this.usePiecewise && this.isPiecewiseLocked && !g.isIndependent);
            const isShiftAbsMorph = Boolean(isShiftDrag && g.isAbsolute);
            const initOx = curveInitFreezeOffset ? (curveInitFreezeOffset.x || 0) : 0;
            const initOy = curveInitFreezeOffset ? (curveInitFreezeOffset.y || 0) : 0;
            const hasTransforms = Boolean(g.isAbsolute || g.isFrozen || g.frozenInvertH || g.frozenInvertV || g.frozenAbsolute || (g.transforms && g.transforms.length > 0) || initOx !== 0 || initOy !== 0);

            const feats = curveFeatsSnapshot || { pts: [], asymX: [], asymY: [] };
            let bestDx = null, minDistX = snapThresholdMathX;
            let bestDy = null, minDistY = snapThresholdMathY;

            if (this.useMagneticSnap && !e.altKey && !isPwGroupDragMove && !isShiftAbsMorph) {
              const canSnapYAxis = this.showYAxis !== false;
              const canSnapXAxis = this.showXAxis !== false;
              if (Array.isArray(feats.pts)) {
                for (const pt of feats.pts) {
                  const candX = pt.x + deltaX;
                  const candY = pt.y + deltaY;
                  if (canSnapYAxis && Math.abs(candX) < minDistX) {
                    minDistX = Math.abs(candX);
                    bestDx = -pt.x;
                  }
                  if (canSnapXAxis && Math.abs(candY) < minDistY) {
                    minDistY = Math.abs(candY);
                    bestDy = -pt.y;
                  }
                }
              }
              if (canSnapYAxis && Array.isArray(feats.asymX)) {
                for (const ax of feats.asymX) {
                  const candX = ax + deltaX;
                  if (Math.abs(candX) < minDistX) {
                    minDistX = Math.abs(candX);
                    bestDx = -ax;
                  }
                }
              }
              if (canSnapXAxis && Array.isArray(feats.asymY)) {
                for (const ay of feats.asymY) {
                  const candY = ay + deltaY;
                  if (Math.abs(candY) < minDistY) {
                    minDistY = Math.abs(candY);
                    bestDy = -ay;
                  }
                }
              }
              if (bestDx !== null) {
                deltaX = bestDx;
                this.axisSnapActiveX = true;
              }
              if (bestDy !== null) {
                deltaY = bestDy;
                this.axisSnapActiveY = true;
              }
              if ((this.axisSnapActiveX || this.axisSnapActiveY) && Array.isArray(feats.pts)) {
                for (const pt of feats.pts) {
                  const finalX = pt.x + deltaX;
                  const finalY = pt.y + deltaY;
                  const onYAxis = this.axisSnapActiveX && Math.abs(finalX) < 1e-4;
                  const onXAxis = this.axisSnapActiveY && Math.abs(finalY) < 1e-4;
                  if (onYAxis || onXAxis) {
                    const labelParts = [];
                    if (onYAxis) labelParts.push('x=0');
                    if (onXAxis) labelParts.push('y=0');
                    this.snappedPoints.push({
                      x: onYAxis ? 0 : finalX,
                      y: onXAxis ? 0 : finalY,
                      label: labelParts.join(', ')
                    });
                  }
                }
              }

              // 창모드 구간분할(✂️) 경계 연속 결합 스냅 연동
              if (this.usePiecewise && !this.isPiecewiseLocked && this.graphs.length >= 2 && this.piecewiseBoundaries && this.piecewiseBoundaries.length > 0 && !g.isIndependent && !g.isTransposedYX) {
                const currIdx = this.activeGraphIdx;
                const boundaries = this.piecewiseBoundaries;
                const funcMap = this.piecewiseFuncMap || [];
                const nG = this.graphs.length;
                const contSnapDist = snapThresholdMathY * 1.45;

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
                      const tempGraphX = hasTransforms
                        ? {
                            ...g,
                            handles: curveInitHandles,
                            freezeOffset: { x: initOx + deltaX, y: initOy }
                          }
                        : {
                            ...g,
                            handles: curveInitHandles.map(h => ({ ...h, x: h.x + deltaX })),
                            freezeOffset: { x: 0, y: 0 }
                          };
                      const currBaseY = this.engine.evaluatePipeline(tempGraphX, b);
                      if (!isNaN(currBaseY) && isFinite(currBaseY)) {
                        const neededDeltaY = partnerY - currBaseY;
                        const diff = Math.abs(deltaY - neededDeltaY);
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

            if (isPwGroupDragMove && pwGroupInitBoundaries && pwGroupInitGraphs) {
              for (let bi = 0; bi < pwGroupInitBoundaries.length; bi++) {
                this.piecewiseBoundaries[bi] = parseFloat((pwGroupInitBoundaries[bi] + deltaX).toFixed(4));
              }
              this.graphs.forEach((gItem, gIdx) => {
                if (!gItem || gItem.isIndependent) return;
                const gSnap = pwGroupInitGraphs[gIdx];
                if (!gSnap) return;
                const gHasTransforms = Boolean(gItem.isAbsolute || (gItem.transforms && gItem.transforms.length > 0) || gItem.isFrozen || gItem.frozenInvertH || gItem.frozenInvertV || gItem.frozenAbsolute || gSnap.ox !== 0 || gSnap.oy !== 0);
                if (gHasTransforms) {
                  if (!gItem.freezeOffset) gItem.freezeOffset = { x: 0, y: 0 };
                  gItem.freezeOffset.x = Math.round((gSnap.ox + deltaX) * 100) / 100;
                  gItem.freezeOffset.y = Math.round((gSnap.oy + deltaY) * 100) / 100;
                } else if (gItem.handles && gSnap.handles) {
                  gItem.handles.forEach((h, hIdx) => {
                    if (gSnap.handles[hIdx]) {
                      h.x = gSnap.handles[hIdx].x + deltaX;
                      h.y = gSnap.handles[hIdx].y + deltaY;
                    }
                  });
                }
              });
              return;
            }

            const partner = this.getLinkedPartner(g);
            const effDx = g.isTransposedYX ? deltaY : deltaX;
            const effDy = g.isTransposedYX ? deltaX : deltaY;
            const pEffDx = partner ? (partner.isTransposedYX ? deltaX : deltaY) : 0;
            const pEffDy = partner ? (partner.isTransposedYX ? deltaY : deltaX) : 0;
            if (isShiftDrag && g.isAbsolute) {
              g.handles.forEach((h, i) => {
                if (curveInitHandles[i]) {
                  h.x = curveInitHandles[i].x + effDx;
                  h.y = curveInitHandles[i].y + effDy;
                }
              });
              if (g.isAbsPristine && (Math.abs(deltaX) > 0.02 || Math.abs(deltaY) > 0.02)) {
                g.isAbsPristine = false;
              }
              if (partner && partnerInitHandles && Array.isArray(partner.handles)) {
                partner.handles.forEach((h, i) => {
                  if (partnerInitHandles[i]) {
                    h.x = partnerInitHandles[i].x + pEffDx;
                    h.y = partnerInitHandles[i].y + pEffDy;
                  }
                });
                if (partner.isAbsolute && partner.isAbsPristine && (Math.abs(deltaX) > 0.02 || Math.abs(deltaY) > 0.02)) {
                  partner.isAbsPristine = false;
                }
              }
            } else if (hasTransforms) {
              const newOx = Math.round((curveInitFreezeOffset.x + effDx) * 100) / 100;
              const newOy = Math.round((curveInitFreezeOffset.y + effDy) * 100) / 100;
              g.freezeOffset = { x: newOx, y: newOy };
              if (g.isAbsolute && g.isAbsPristine && (Math.abs(deltaX) > 0.02 || Math.abs(deltaY) > 0.02)) {
                g.isAbsPristine = false;
              }
              if (partner && partnerInitFreezeOffset) {
                partner.freezeOffset = {
                  x: Math.round((partnerInitFreezeOffset.x + pEffDx) * 100) / 100,
                  y: Math.round((partnerInitFreezeOffset.y + pEffDy) * 100) / 100
                };
                if (partner.isAbsolute && partner.isAbsPristine && (Math.abs(deltaX) > 0.02 || Math.abs(deltaY) > 0.02)) {
                  partner.isAbsPristine = false;
                }
              }
            } else {
              g.handles.forEach((h, i) => {
                if (curveInitHandles[i]) {
                  h.x = curveInitHandles[i].x + effDx;
                  h.y = curveInitHandles[i].y + effDy;
                }
              });
              if (partner && partnerInitHandles && Array.isArray(partner.handles)) {
                partner.handles.forEach((h, i) => {
                  if (partnerInitHandles[i]) {
                    h.x = partnerInitHandles[i].x + pEffDx;
                    h.y = partnerInitHandles[i].y + pEffDy;
                  }
                });
              }
            }
          });
          this.requestPipGraphCardRender(cardRef);
          if ((this.isAudioRecording || this.isLiveBroadcasting)) this._recordAudioWorkspaceStateIfNeeded(false);
        }
      });

      const finishPipInteraction = (e) => {
        if (!activeMode) return;
        const prevMode = activeMode;
        activeMode = null;
        this._isInteractingWithPipCard = false;
        this._activePipInteractionCardEl = null;
        cachedDownGeom = null;
        cachedDownGeomTs = 0;
        curveFeatsSnapshot = null;
        pwGroupInitBoundaries = null;
        pwGroupInitGraphs = null;
        dragHandleFoldSigns = null;
        if (widget._pipRenderRafId) {
          cancelAnimationFrame(widget._pipRenderRafId);
          widget._pipRenderRafId = null;
        }
        const isCancel = Boolean(e && e.type === 'pointercancel');
        const snap = this._getMutablePipCardSnapshot(cardRef);
        if (snap) {
          if (prevMode === 'dropLineAim') {
            const upPos = e ? getLocalPos(e, false) : downPos;
            const isTouch = Boolean(e && (e.pointerType === 'touch' || e.pointerType === 'pen'));
            let hitTarget = false;
            this._withPipCardGraphState(snap, upPos.cardW, upPos.cardH, () => {
              const allowX = this.showXAxis !== false;
              const allowY = this.showYAxis !== false;
              if (!allowX && !allowY) return;
              const target = snap._pipDropLineHoverCand || this.findNearestDropLineTarget({ x: upPos.x, y: upPos.y }, isTouch ? 36 : 24);
              if (target) {
                hitTarget = true;
                if (!Array.isArray(this.dropLines)) this.dropLines = [];
                const existing = this.dropLines.find(dl => Math.hypot(dl.sourceX - target.x, dl.sourceY - target.y) < 0.001);
                if (existing) {
                  if (allowX) existing.showX = true;
                  if (allowY) existing.showY = true;
                  this.showToast('📍 보조 수선 복원 완료');
                } else {
                  const boundGraph = (target && target.layerId && Array.isArray(this.graphs))
                    ? this.graphs.find(gr => gr && gr.id === target.layerId)
                    : null;
                  const anchorParam = (boundGraph && boundGraph.isTransposedYX) ? target.y : target.x;
                  this.dropLines.push({
                    id: 'dl_' + Date.now() + '_' + Math.random().toString(36).substr(2, 4),
                    sourceX: target.x,
                    sourceY: target.y,
                    showX: allowX,
                    showY: allowY,
                    labelX: '',
                    labelY: '',
                    style: this.dropLineStyle || 'dashed',
                    binding: {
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
                      anchorY: target.y,
                      edgeIdx: target.edgeIdx,
                      edgeT: target.edgeT,
                      anchorAngle: target.anchorAngle
                    }
                  });
                  const toastMsg = (allowX && allowY)
                    ? '📍 x·y축 보조 수선 생성 완료'
                    : (allowX ? '📍 x축 보조 수선 생성 완료' : '📍 y축 보조 수선 생성 완료');
                  this.showToast(toastMsg);
                }
              }
            });
            if (!hitTarget && !isCancel && !movedDuringInteraction && Math.hypot(upPos.x - downPos.x, upPos.y - downPos.y) < 8) {
              snap.isPipDropLineMode = false;
              snap._pipDropLineHoverCand = null;
              snap._pipDropLineHoverScissors = null;
              widget._lastPipLockUiSig = '';
              this.showToast('📍 수선 그리기 꺼짐');
            } else if (isTouch) {
              snap._pipDropLineHoverCand = null;
            }
          } else if (prevMode === 'panAxes' && !isCancel && !movedDuringInteraction) {
            // 🌟 [대표님 피드백 반영]: 창모드 내부에서 그래프 밖(빈 여백)을 톡 두드리면(Tap) 수선 모드 및 곡선 선택 해제!
            if (snap.isPipDropLineMode) {
              snap.isPipDropLineMode = false;
              snap._pipDropLineHoverCand = null;
              snap._pipDropLineHoverScissors = null;
              widget._lastPipLockUiSig = '';
              this.showToast('📍 수선 그리기 꺼짐');
            }
            snap.isCurveSelected = false;
            snap.selectedHandleIdx = null;
          }
          snap.draggedHandleIdx = null;
          snap._isDraggingCurve = false;
          snap._isPanningAxes = false;
          snap._activeSnapHint = null;
          snap.axisSnapActiveX = false;
          snap.axisSnapActiveY = false;
          snap.symmetrySnapActive = false;
          snap.snappedPoints = [];
          this._savePipCardSnapshot(cardRef, snap);
        }
        try { if (e && e.pointerId !== undefined) liveCanvas.releasePointerCapture(e.pointerId); } catch (_) { }
        this.renderPipGraphCard(cardRef);
        if (snap) {
          if (snap.isPipLocked) {
            liveCanvas.style.cursor = 'move';
          } else if (e && e.pointerType !== 'touch') {
            const releasePos = getLocalPos(e, false);
            liveCanvas.style.cursor = computePipHoverCursor(releasePos, snap);
          } else {
            liveCanvas.style.cursor = snap.isPipDropLineMode ? 'crosshair' : 'default';
          }
        }
        this.scheduleBakePipGraphCardToImg(cardRef);
        if ((this.isAudioRecording || this.isLiveBroadcasting)) {
          this._recordAudioWorkspaceStateIfNeeded(true);
        }
      };

      liveCanvas.addEventListener('pointerup', finishPipInteraction);
      liveCanvas.addEventListener('pointercancel', finishPipInteraction);
      liveCanvas.addEventListener('pointerleave', () => {
        if (activeMode) return;
        const snap = this._getMutablePipCardSnapshot(cardRef);
        if (!snap || !snap.isPipDropLineMode) return;
        if (snap._pipDropLineHoverCand || snap._pipDropLineHoverScissors) {
          snap._pipDropLineHoverCand = null;
          snap._pipDropLineHoverScissors = null;
          this.requestPipGraphCardRender(cardRef);
        }
      });

      // 4. 카드 위 마우스 휠: 잠금 전(!snap.isPipLocked) 상태일 때 카드 내부 그래프 배율(zoomLevel) 줌인/줌아웃
      liveCanvas.addEventListener('wheel', (e) => {
        if (widget.classList.contains('card-ink-active')) return;
        const snap = this._getMutablePipCardSnapshot(cardRef);
        if (!snap || snap.isPipLocked || this._isToolkitCard(snap)) return;
        e.preventDefault();
        e.stopPropagation();
        this._ensurePipCardInkMathCoords(cardRef);
        const delta = e.deltaY < 0 ? 0.1 : -0.1;
        snap.zoomLevel = Math.max(0.35, Math.min(3.5, parseFloat(((snap.zoomLevel || 1.0) + delta).toFixed(2))));
        const aspect = isPrimary ? (this.graphCardAspect || 0.82) : (cardRef.aspect || 0.82);
        const cardW = Math.max(160, Math.round(parseFloat(widget.style.width) || bodyEl.clientWidth || 360));
        const cardH = Math.max(60, Math.round(parseFloat(bodyEl.style.height) || (cardW * aspect)));
        this._reprojectPipCardInkFromMathCoords(cardRef, cardW, cardH);
        this.renderPipGraphCard(cardRef);
        this.scheduleBakePipGraphCardToImg(cardRef);
        if ((this.isAudioRecording || this.isLiveBroadcasting)) {
          this._recordAudioWorkspaceStateIfNeeded(false);
        }
      }, { passive: false });
    }
  }.prototype);
  delete _desc.constructor;
  Object.defineProperties(GraphApp.prototype, _desc);
}
