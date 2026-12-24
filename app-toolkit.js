/**
 * Graphly Math Visualization Toolkit Hub & Visual N-Axis Composite Function Studio
 * - 본체 핵심 파일(app-core.js, app-canvas.js, engine.js) 무결성 100% 보존형 독립 모듈
 * - 캔버스 그래프 2개 이상 필수 연동 (카드 1장 = 가장 먼저 삽입된 대표 함수 1개, 기본 내장 프리셋 0개)
 * - 스튜디오 내 실시간 개형 핸들 드래그 & 극점 보조선 자석 스냅, 모든 해상도 하단 잘림 0px 보장
 * - [캔버스 삽입] 시 깨끗한 3개 그래프(겉함수 · 90° 회전 속함수 · 합성함수) + 좌표축을 1:1 정렬된 판서용 카드로 삽입
 */
(function () {
  if (typeof GraphApp === 'undefined') return;

  // 칠판에 삽입된 범용 시각화 도구 카드(.toolkit-studio-board-card / .n-axis-studio-board-card) 헤더 버튼 정리 및 일반 카드 100% 원복 보장
  if (typeof GraphApp.prototype.syncPipCardLockUI === 'function' && !GraphApp.prototype._nAxisLockWrapped) {
    const _origSyncPipCardLockUI = GraphApp.prototype.syncPipCardLockUI;
    GraphApp.prototype.syncPipCardLockUI = function (cardRef) {
      const res = _origSyncPipCardLockUI.call(this, cardRef);
      try {
        if (typeof this._getPipCardWidgetAndSnapRaw === 'function' && typeof this._getMutablePipCardSnapshot === 'function') {
          const { widget } = this._getPipCardWidgetAndSnapRaw(cardRef);
          const snap = this._getMutablePipCardSnapshot(cardRef);
          const isTkCard = (typeof this._isToolkitCard === 'function')
            ? this._isToolkitCard(snap)
            : Boolean(snap && (snap.toolkitCard || snap.isToolkitCard || snap.isNAxisStudioCard));
          if (widget) {
            widget.classList.toggle('toolkit-studio-board-card', isTkCard);
            widget.classList.toggle('n-axis-studio-board-card', isTkCard);
          }
        }
      } catch (_) { }
      return res;
    };
    GraphApp.prototype._nAxisLockWrapped = true;
  }

  // =========================================================================
  // 1. 시각화 도구 메뉴바(#panelToolkit) & 확장형 스튜디오 모달 생명주기 허브
  // =========================================================================
  GraphApp.prototype.getRegisteredToolkitTool = function (toolId) {
    if (!toolId || !Array.isArray(this.mathToolkitRegistry)) return null;
    return this.mathToolkitRegistry.find(t => t && t.id === toolId) || null;
  };

  GraphApp.prototype._canRenderToolkitCardLiveVector = function (snapOrObj) {
    if (typeof this._getToolkitCardMeta !== 'function') return false;
    const meta = this._getToolkitCardMeta(snapOrObj);
    if (!meta || !meta.toolId || !meta.state) return false;
    const tool = this.getRegisteredToolkitTool(meta.toolId);
    if (!tool || typeof tool.renderCard !== 'function') return false;
    if (typeof tool.canRenderCard === 'function' && !tool.canRenderCard(meta.state)) return false;
    return true;
  };

  GraphApp.prototype._renderToolkitCardOnCanvas = function (targetCtx, snapOrObj, w, h, opts = null) {
    if (!targetCtx || !(w > 2 && h > 2)) return false;
    if (!this._canRenderToolkitCardLiveVector(snapOrObj)) return false;
    const meta = this._getToolkitCardMeta(snapOrObj);
    const tool = this.getRegisteredToolkitTool(meta.toolId);
    try {
      return Boolean(tool.renderCard(targetCtx, meta.state, w, h, opts));
    } catch (_) {
      return false;
    }
  };

  GraphApp.prototype._exportToolkitCardDiagram = function (snapOrObj, opts = null) {
    if (typeof this._getToolkitCardMeta !== 'function') return null;
    const meta = this._getToolkitCardMeta(snapOrObj);
    if (!meta || !meta.toolId || !meta.state) return null;
    const tool = this.getRegisteredToolkitTool(meta.toolId);
    if (!tool) return null;
    if (typeof tool.canRenderCard === 'function' && !tool.canRenderCard(meta.state)) return null;
    try {
      if (typeof tool.exportCard === 'function') {
        return tool.exportCard(meta.state, opts);
      }
      if (typeof tool.renderCard === 'function' && typeof document !== 'undefined') {
        const baseW = 1040;
        const aspect = (typeof tool.cardAspect === 'number' && tool.cardAspect > 0.1) ? tool.cardAspect : (740 / 1040);
        const baseH = Math.max(120, Math.round(baseW * aspect));
        const dpr = 2;
        const offCv = document.createElement('canvas');
        offCv.width = baseW * dpr;
        offCv.height = baseH * dpr;
        const octx = offCv.getContext('2d');
        if (!octx) return null;
        octx.save();
        octx.scale(dpr, dpr);
        const ok = tool.renderCard(octx, meta.state, baseW, baseH, opts);
        octx.restore();
        if (!ok) return null;
        const skipDataUrl = Boolean(opts && opts.skipDataUrl);
        const outDataUrl = skipDataUrl
          ? ''
          : ((typeof this.encodeCanvasSmartWebP === 'function')
            ? this.encodeCanvasSmartWebP(offCv, 0.88, true)
            : offCv.toDataURL('image/png'));
        return { dataUrl: outDataUrl, offCanvas: offCv, aspect };
      }
    } catch (_) { }
    return null;
  };

  GraphApp.prototype._openToolkitCardModal = function (snapOrObj, opts = null) {
    if (typeof this._getToolkitCardMeta !== 'function') return false;
    const meta = this._getToolkitCardMeta(snapOrObj);
    if (!meta || !meta.toolId || !meta.state) return false;
    const tool = this.getRegisteredToolkitTool(meta.toolId);
    const toolTitle = (tool && tool.title) || meta.title || '시각화 도구';
    let opened = false;
    if (tool && typeof tool.open === 'function') {
      tool.open(meta.state, opts);
      opened = true;
    } else if (meta.toolId === 'n_axis_composite' && typeof this.openNAxisStudioModal === 'function') {
      this.openNAxisStudioModal(meta.state);
      opened = true;
    }
    if (opened && !(opts && opts.silent) && typeof this.showToast === 'function') {
      const caseIdx = opts && opts.caseIdx;
      const prefix = caseIdx ? `#${caseIdx} 보관 당시의` : '실시간';
      this.showToast(`🔄 ${prefix} ${toolTitle}를 복구했습니다!`);
    }
    return opened;
  };

  GraphApp.prototype.closeAnyOpenToolkitModal = function () {
    if (this.isNAxisStudioOpen && typeof this.closeNAxisStudioModal === 'function') {
      this.closeNAxisStudioModal();
    }
    if (typeof this._activeToolkitCloseFn === 'function') {
      const fn = this._activeToolkitCloseFn;
      this.closeToolkitModalSession();
      try { fn(); } catch (_) { }
    }
  };

  // =========================================================================
  // 1-B. 시각화 도구 리플레이 표준 브리지 (향후 모든 도구 레지스트리 등록만으로 영상화 자동 지원)
  // =========================================================================
  GraphApp.prototype._getActiveReplayableToolkitTool = function () {
    const activeId = this._activeToolkitModalId || (this.isNAxisStudioOpen ? 'n_axis_composite' : null);
    if (!activeId) return null;
    const tool = this.getRegisteredToolkitTool(activeId);
    return (tool && tool.supportsReplay) ? tool : null;
  };

  GraphApp.prototype._isToolkitActivelyAnimatingOrDragging = function () {
    const tool = this._getActiveReplayableToolkitTool();
    if (!tool || typeof tool.isActivelyAnimatingOrDragging !== 'function') return false;
    try {
      return Boolean(tool.isActivelyAnimatingOrDragging());
    } catch (_) {
      return false;
    }
  };

  GraphApp.prototype._captureActiveToolkitReplayPayload = function () {
    const tool = this._getActiveReplayableToolkitTool();
    if (!tool || typeof tool.captureReplayState !== 'function') {
      return {
        toolkitModalId: null,
        toolkitStatic: null,
        toolkitDyn: null
      };
    }
    try {
      const captured = tool.captureReplayState();
      if (captured && (captured.staticState || captured.dynState)) {
        return {
          toolkitModalId: tool.id,
          toolkitStatic: captured.staticState || null,
          toolkitDyn: captured.dynState || null
        };
      }
    } catch (_) { }
    return {
      toolkitModalId: null,
      toolkitStatic: null,
      toolkitDyn: null
    };
  };

  GraphApp.prototype._interpolateToolkitReplayKeyframes = function (kfA, kfB, merged, alpha) {
    if (!kfA || !kfB || !merged) return;
    const idA = kfA.toolkitModalId || null;
    const idB = kfB.toolkitModalId || null;
    if (!idA || idA !== idB) return;
    const tool = this.getRegisteredToolkitTool(idA);
    if (!tool || !tool.supportsReplay || typeof tool.lerpReplayState !== 'function') return;
    try {
      const interp = tool.lerpReplayState(
        kfA.toolkitStatic || null,
        kfA.toolkitDyn || null,
        kfB.toolkitStatic || null,
        kfB.toolkitDyn || null,
        alpha
      );
      if (interp) {
        if (interp.staticState !== undefined) merged.toolkitStatic = interp.staticState;
        if (interp.dynState !== undefined) merged.toolkitDyn = interp.dynState;
      }
    } catch (_) { }
  };

  // 🔍 [전 시각화 도구 모달 2.0x+ Retina 슈퍼샘플링 & 리플레이/실시간 스테이지 배율 연동 공통 DPR]:
  //   - Windows PC(devicePixelRatio=1.0)에서도 칠판 본체와 동일하게 최소 2.0x 슈퍼샘플링 보장
  //   - 고정 비율 리플레이/실시간 뷰어 스테이지(_replayStageTotalScale)가 확대되거나 전체화면 전환 시에도
  //     모달 내부 벡터 캔버스가 비트맵 늘림(blur) 없이 물리 모니터 픽셀 기준 칼화질 해상도로 즉시 재래스터화!
  GraphApp.prototype._getToolkitCanvasRenderDpr = function (logicalW = 1140, logicalH = 680, bodyScale = 1, maxDprCap = 3.5) {
    const baseDpr = (typeof this.getCanvasDpr === 'function')
      ? this.getCanvasDpr()
      : Math.min(2.5, Math.max(2.0, (typeof window !== 'undefined' && window.devicePixelRatio) || 2.0));
    const effScale = Math.max(0.25, Number(bodyScale) || 1);
    const cssW = Math.max(64, (Number(logicalW) || 960) * effScale);
    const cssH = Math.max(64, (Number(logicalH) || 640) * effScale);
    const isIOS = (typeof this.isIOSOrIPad === 'function') && this.isIOSOrIPad();
    const maxSide = isIOS ? 2880 : 3840;
    const maxArea = isIOS ? 5800000 : 10200000;
    const capSide = maxSide / Math.max(cssW, cssH);
    const capArea = Math.sqrt(maxArea / (cssW * cssH));
    const minFloor = isIOS ? 1.5 : 1.5;
    return Math.max(minFloor, Math.min(Math.max(2.0, baseDpr), capSide, capArea, maxDprCap));
  };

  GraphApp.prototype._refreshActiveReplayToolkitModalForStageScale = function () {
    const activeId = this._activeToolkitModalId || (this.isNAxisStudioOpen ? 'n_axis_composite' : null);
    if (!activeId) return;
    const kf = this._studentLiveDisplayKf || this._currentAppliedAudioKeyframe || this._lastAppliedAudioStateObj;
    if (kf && kf.toolkitModalId === activeId && typeof this._applyReplayToolkitModalKeyframe === 'function') {
      this._applyReplayToolkitModalKeyframe(kf);
    }
  };

  GraphApp.prototype._syncToolkitModalReplayMount = function (backdropEl, shouldMountInStage) {
    if (!backdropEl || typeof document === 'undefined') return;
    if (shouldMountInStage) {
      const wsEl = document.querySelector('.main-workspace');
      if (!wsEl) return;
      if (!backdropEl._origDomPlaceholder && backdropEl.parentNode && backdropEl.parentNode !== wsEl) {
        const ph = document.createComment(`toolkit-modal-anchor:${backdropEl.id || 'modal'}`);
        backdropEl.parentNode.insertBefore(ph, backdropEl);
        backdropEl._origDomPlaceholder = ph;
      }
      backdropEl.classList.add('toolkit-replay-stage-mounted');
      if (backdropEl.parentNode !== wsEl) {
        const stylusEl = document.getElementById('virtualStylusPen');
        if (stylusEl && stylusEl.parentNode === wsEl) {
          wsEl.insertBefore(backdropEl, stylusEl);
        } else {
          wsEl.appendChild(backdropEl);
        }
      }
    } else {
      backdropEl.classList.remove('toolkit-replay-stage-mounted');
      const ph = backdropEl._origDomPlaceholder;
      if (ph && ph.parentNode) {
        if (backdropEl.parentNode !== ph.parentNode || backdropEl.nextSibling !== ph) {
          ph.parentNode.insertBefore(backdropEl, ph);
        }
      } else if (document.body && backdropEl.parentNode && backdropEl.parentNode !== document.body) {
        document.body.appendChild(backdropEl);
      }
    }
  };

  GraphApp.prototype._applyReplayToolkitModalKeyframe = function (kf) {
    const wantId = (kf && typeof kf.toolkitModalId === 'string' && kf.toolkitModalId) ? kf.toolkitModalId : null;
    const curId = this._activeToolkitModalId || (this.isNAxisStudioOpen ? 'n_axis_composite' : null);
    if (!wantId && !curId && !this._toolkitModalOpenedByReplay) return;

    const inReplayStage = Boolean(
      this._isAudioReplayActive ||
      this.isStudentAudioVideoOnlyMode ||
      this._isStudentLiveViewerActive
    );

    if (curId && curId !== wantId) {
      const prevTool = this.getRegisteredToolkitTool(curId);
      if (prevTool) {
        if (typeof prevTool.closeFromReplay === 'function') {
          try { prevTool.closeFromReplay({ immediate: true }); } catch (_) { }
        }
        const prevBd = typeof prevTool.getModalBackdropElement === 'function' ? prevTool.getModalBackdropElement() : null;
        if (prevBd) this._syncToolkitModalReplayMount(prevBd, false);
      } else if (curId === 'n_axis_composite' && typeof this.closeNAxisStudioModal === 'function') {
        this.closeNAxisStudioModal({ immediate: true });
      }
      if (this._activeToolkitModalId === curId) {
        this._activeToolkitModalId = null;
      }
    }

    if (!wantId) {
      this._toolkitModalOpenedByReplay = false;
      this._activeToolkitModalId = null;
      if (Array.isArray(this.mathToolkitRegistry)) {
        this.mathToolkitRegistry.forEach(t => {
          if (!t || !t.supportsReplay) return;
          const bd = typeof t.getModalBackdropElement === 'function' ? t.getModalBackdropElement() : null;
          const isShown = Boolean(bd && (bd.classList.contains('show') || bd.classList.contains('toolkit-replay-stage-mounted') || (bd.style && bd.style.display && bd.style.display !== 'none')));
          if (isShown && typeof t.closeFromReplay === 'function') {
            try { t.closeFromReplay({ immediate: true }); } catch (_) { }
          }
          if (bd) this._syncToolkitModalReplayMount(bd, false);
        });
      }
      return;
    }

    const tool = this.getRegisteredToolkitTool(wantId);
    if (!tool || !tool.supportsReplay || typeof tool.applyReplayState !== 'function') return;
    const bdEl = typeof tool.getModalBackdropElement === 'function' ? tool.getModalBackdropElement() : null;
    if (bdEl) {
      if (bdEl.dataset && !bdEl.dataset.toolkitReplayModal) {
        bdEl.dataset.toolkitReplayModal = tool.id;
      }
      this._syncToolkitModalReplayMount(bdEl, inReplayStage);
    }
    this._toolkitModalOpenedByReplay = inReplayStage;
    this._activeToolkitModalId = wantId;
    try {
      tool.applyReplayState(kf.toolkitStatic || null, kf.toolkitDyn || null, { inReplay: inReplayStage });
    } catch (_) { }
    this._activeToolkitModalId = wantId;
  };

  GraphApp.prototype._cleanupReplayToolkitModals = function () {
    if (!this._toolkitModalOpenedByReplay && !Array.isArray(this.mathToolkitRegistry)) return;
    this._toolkitModalOpenedByReplay = false;
    if (Array.isArray(this.mathToolkitRegistry)) {
      this.mathToolkitRegistry.forEach(t => {
        if (!t || !t.supportsReplay) return;
        const bd = typeof t.getModalBackdropElement === 'function' ? t.getModalBackdropElement() : null;
        const isMounted = Boolean(bd && bd.classList && (bd.classList.contains('toolkit-replay-stage-mounted') || bd.classList.contains('show')));
        if (isMounted || this._activeToolkitModalId === t.id || (t.id === 'n_axis_composite' && this.isNAxisStudioOpen)) {
          if (typeof t.closeFromReplay === 'function') {
            try { t.closeFromReplay({ immediate: true }); } catch (_) { }
          }
          if (bd) this._syncToolkitModalReplayMount(bd, false);
        }
      });
    }
    this._activeToolkitModalId = null;
  };

  // [Step 3 표준 플러그인 브리지] 독립 MP4 변환기(/mp4/converter.js)용 활성 시각화 도구 모달 합성 위임
  // 향후 2~10호 시각화 도구 추가 시에도 converter.js 코어 수정 0줄로 자동 동영상 수록!
  GraphApp.prototype._renderActiveToolkitModalToExportCanvas = function (outCtx, exportGeom) {
    const tool = this._getActiveReplayableToolkitTool();
    if (!tool || !outCtx || !exportGeom) return false;
    const bdEl = typeof tool.getModalBackdropElement === 'function' ? tool.getModalBackdropElement() : null;
    if (!bdEl || bdEl.style.display === 'none') return false;

    const doc = exportGeom.doc || (typeof document !== 'undefined' ? document : null);
    const win = doc && doc.defaultView;
    if (win) {
      const bdCs = win.getComputedStyle(bdEl);
      if (bdCs.display === 'none') return false;
    }

    const fitScale = Number(exportGeom.fitScale) || 1;
    const offsetX = Number(exportGeom.offsetX) || 0;
    const offsetY = Number(exportGeom.offsetY) || 0;
    const outW = Number(exportGeom.outW) || 1920;
    const outH = Number(exportGeom.outH) || 1080;
    const isLight = Boolean((doc && doc.body && doc.body.classList.contains('theme-light')) || this.isMonochromeMode);

    const toOutRect = (el) => {
      if (!el) return null;
      if (win) {
        const cs = win.getComputedStyle(el);
        if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) === 0) return null;
      }
      const sr = (typeof this._getStageElementRect === 'function')
        ? this._getStageElementRect(el)
        : (typeof el.getBoundingClientRect === 'function' ? el.getBoundingClientRect() : null);
      if (!sr || !(sr.width > 1 && sr.height > 1)) return null;
      return {
        x: offsetX + sr.left * fitScale,
        y: offsetY + sr.top * fitScale,
        w: sr.width * fitScale,
        h: sr.height * fitScale,
        stageW: sr.width,
        stageH: sr.height
      };
    };

    const drawRoundBox = (x, y, w, h, r) => {
      const rad = Math.max(0, Math.min(r, w * 0.5, h * 0.5));
      outCtx.beginPath();
      if (typeof outCtx.roundRect === 'function') {
        outCtx.roundRect(x, y, w, h, rad);
      } else {
        outCtx.rect(x, y, w, h);
      }
    };

    outCtx.save();
    try {
      // 1) 전체 출력 프레임(16:9 · 9:16 확장 여백 포함) 일체형 모달 딤드 오버레이
      outCtx.fillStyle = isLight ? 'rgba(15, 23, 42, 0.38)' : 'rgba(4, 8, 16, 0.74)';
      outCtx.fillRect(0, 0, outW, outH);

      // 2) 도구 전용 MP4 프레임 렌더러가 등록되어 있으면 1:1 위임
      if (typeof tool.renderModalToExportCanvas === 'function') {
        return Boolean(tool.renderModalToExportCanvas(outCtx, {
          ...exportGeom,
          outW,
          outH,
          offsetX,
          offsetY,
          fitScale,
          isLight,
          toOutRect,
          drawRoundBox
        }));
      }

      // 3) 전용 렌더러 미구현 차기 도구용 기본 폴백 (모달 카드 프레임 + 헤더 타이틀 + 내부 <canvas> 자동 블리팅)
      const boxEl = (typeof tool.getModalBoxElement === 'function' ? tool.getModalBoxElement() : null) || bdEl.firstElementChild;
      const boxR = toOutRect(boxEl);
      if (!boxR) return false;

      outCtx.save();
      outCtx.shadowColor = isLight ? 'rgba(15, 23, 42, 0.16)' : 'rgba(0, 0, 0, 0.60)';
      outCtx.shadowBlur = 32 * fitScale;
      outCtx.shadowOffsetY = 12 * fitScale;
      drawRoundBox(boxR.x, boxR.y, boxR.w, boxR.h, 16 * fitScale);
      outCtx.fillStyle = isLight ? '#ffffff' : '#0b1120';
      outCtx.fill();
      outCtx.restore();

      outCtx.save();
      drawRoundBox(boxR.x, boxR.y, boxR.w, boxR.h, 16 * fitScale);
      outCtx.clip();

      const hdrEl = boxEl.querySelector('.smart-modal-header, .n-axis-studio-header');
      const hdrR = toOutRect(hdrEl);
      if (hdrR) {
        outCtx.fillStyle = isLight ? '#ffffff' : '#0b1120';
        outCtx.fillRect(hdrR.x, hdrR.y, hdrR.w, hdrR.h);
        outCtx.strokeStyle = isLight ? '#e2e8f0' : 'rgba(148, 163, 184, 0.14)';
        outCtx.lineWidth = Math.max(1, fitScale);
        outCtx.beginPath();
        outCtx.moveTo(hdrR.x, hdrR.y + hdrR.h);
        outCtx.lineTo(hdrR.x + hdrR.w, hdrR.y + hdrR.h);
        outCtx.stroke();

        const titleEl = hdrEl.querySelector('.modal-title-text, .n-axis-title-text');
        const titleTxt = (titleEl && titleEl.textContent ? titleEl.textContent.trim() : '') || tool.title || '';
        if (titleTxt) {
          outCtx.fillStyle = isLight ? '#0f172a' : '#f8fafc';
          outCtx.font = `700 ${Math.max(10, Math.round(14 * fitScale))}px "Pretendard", sans-serif`;
          outCtx.textBaseline = 'middle';
          outCtx.textAlign = 'left';
          outCtx.fillText(titleTxt, hdrR.x + 18 * fitScale, hdrR.y + hdrR.h * 0.5);
        }
      }

      const innerCanvases = boxEl.querySelectorAll('canvas');
      outCtx.imageSmoothingEnabled = true;
      try { outCtx.imageSmoothingQuality = 'high'; } catch (_) { }
      for (let i = 0; i < innerCanvases.length; i++) {
        const cv = innerCanvases[i];
        if (!cv || cv.width <= 1 || cv.height <= 1) continue;
        const cvR = toOutRect(cv);
        if (!cvR) continue;
        try { outCtx.drawImage(cv, cvR.x, cvR.y, cvR.w, cvR.h); } catch (_) { }
      }
      outCtx.restore();

      drawRoundBox(boxR.x, boxR.y, boxR.w, boxR.h, 16 * fitScale);
      outCtx.strokeStyle = isLight ? '#e2e8f0' : 'rgba(148, 163, 184, 0.22)';
      outCtx.lineWidth = Math.max(1, fitScale);
      outCtx.stroke();
      return true;
    } catch (_) {
      return false;
    } finally {
      outCtx.restore();
    }
  };

  GraphApp.prototype.registerMathToolkitTool = function (toolDef) {
    if (!toolDef || !toolDef.id || typeof toolDef.open !== 'function') return;
    if (!Array.isArray(this.mathToolkitRegistry)) {
      this.mathToolkitRegistry = [];
    }
    if (toolDef.supportsReplay && typeof toolDef.getModalBackdropElement === 'function') {
      try {
        const bd = toolDef.getModalBackdropElement();
        if (bd && bd.dataset) {
          bd.dataset.toolkitReplayModal = toolDef.id;
        }
      } catch (_) { }
    }
    const existingIdx = this.mathToolkitRegistry.findIndex(t => t && t.id === toolDef.id);
    if (existingIdx >= 0) {
      this.mathToolkitRegistry[existingIdx] = toolDef;
    } else {
      this.mathToolkitRegistry.push(toolDef);
    }
    if (typeof this.renderMathToolkitPanel === 'function') {
      this.renderMathToolkitPanel();
    }
  };

  GraphApp.prototype._pauseAudioForToolkitIfNeeded = function () {
    if (this.isAudioRecording && !this.isAudioRecordPaused) {
      if (typeof this._flushRecorderBootHoldIfActive === 'function') {
        this._flushRecorderBootHoldIfActive(true, true);
      }
      if (!this._isPausedStandbyOnSlide && typeof this._recordAudioWorkspaceStateIfNeeded === 'function') {
        this._recordAudioWorkspaceStateIfNeeded(true);
      }
      this._autoPausedByToolkitModal = true;
      if (typeof this._releaseAudioRecordWakeLock === 'function') this._releaseAudioRecordWakeLock();
      this.isAudioRecordPaused = true;
      this.audioRecordPauseStartMs = performance.now();
      if (this.audioMediaRecorder && this.audioMediaRecorder.state === 'recording') {
        try {
          if (typeof this.audioMediaRecorder.requestData === 'function') this.audioMediaRecorder.requestData();
        } catch (_) { }
        try { this.audioMediaRecorder.pause(); } catch (_) { }
      }
      if (typeof this.syncAudioRecordUI === 'function') this.syncAudioRecordUI();
    }
  };

  GraphApp.prototype._resumeAudioAfterToolkitIfNeeded = function () {
    if (this.isMathToolkitOpen || this.isNAxisStudioOpen || this._activeToolkitModalId) return;
    if (this.isAudioRecording && this._autoPausedByToolkitModal) {
      this._autoPausedByToolkitModal = false;
      if (this.isAudioRecordPaused) {
        const pausedDelta = Math.max(0, performance.now() - (this.audioRecordPauseStartMs || performance.now()));
        this.audioRecordTotalPausedMs = (this.audioRecordTotalPausedMs || 0) + pausedDelta;
        this.audioSessionTotalPausedMs = (this.audioSessionTotalPausedMs || 0) + pausedDelta;
        this.isAudioRecordPaused = false;
        this.audioRecordPauseStartMs = 0;
        if (typeof this._resumeOrRolloverAudioRecorderAfterPause === 'function') {
          this._resumeOrRolloverAudioRecorderAfterPause();
        } else if (this.audioMediaRecorder && this.audioMediaRecorder.state === 'paused') {
          try { this.audioMediaRecorder.resume(); } catch (_) { }
        }
      }
      if (typeof this._recordAudioWorkspaceStateIfNeeded === 'function') {
        this._recordAudioWorkspaceStateIfNeeded(true);
      }
      if (typeof this.syncAudioRecordUI === 'function') this.syncAudioRecordUI();
    }
  };

  // 추후 추가될 별도 모달형 시각화 도구들을 위한 공통 모달 세션 시작/종료 헬퍼
  GraphApp.prototype.openToolkitModalSession = function (toolId, closeCallback = null) {
    if (!this.isDrawerCollapsed && typeof this.closeDrawer === 'function') {
      this.closeDrawer();
    }
    const tool = toolId ? this.getRegisteredToolkitTool(toolId) : null;
    const canReplayTool = Boolean(tool && tool.supportsReplay);
    if (!canReplayTool) {
      this._pauseAudioForToolkitIfNeeded();
    }
    this._activeToolkitModalId = toolId || 'custom_toolkit_modal';
    this._activeToolkitCloseFn = typeof closeCallback === 'function' ? closeCallback : null;
    this.isMathToolkitOpen = true;
    if (canReplayTool && (this.isAudioRecording || this.isLiveBroadcasting) && !this._isApplyingAudioTimelineState && typeof this._recordAudioWorkspaceStateIfNeeded === 'function') {
      this._recordAudioWorkspaceStateIfNeeded(true);
    }
  };

  GraphApp.prototype.closeToolkitModalSession = function (toolId = null) {
    if (toolId && this._activeToolkitModalId && this._activeToolkitModalId !== toolId) return;
    const closedId = this._activeToolkitModalId;
    const closedTool = closedId ? this.getRegisteredToolkitTool(closedId) : null;
    const wasReplayable = Boolean(closedTool && closedTool.supportsReplay);
    this._activeToolkitModalId = null;
    this._activeToolkitCloseFn = null;
    const noticeEl = document.getElementById('modalNAxisSetupNotice');
    const isNoticeOpen = Boolean(noticeEl && noticeEl.classList.contains('show'));
    this.isMathToolkitOpen = isNoticeOpen;
    this._resumeAudioAfterToolkitIfNeeded();
    if (wasReplayable && this.isAudioRecording && !this._isApplyingAudioTimelineState) {
      if (this.isAudioRecordPaused && this._autoPausedByAppBackground) {
        this._isAudioRecMenuOpen = true;
        if (typeof this.syncAudioRecordUI === 'function') this.syncAudioRecordUI();
      } else if (typeof this._recordAudioWorkspaceStateIfNeeded === 'function') {
        this._recordAudioWorkspaceStateIfNeeded(true);
      }
    } else if (wasReplayable && this.isLiveBroadcasting && !this._isApplyingAudioTimelineState && typeof this._recordAudioWorkspaceStateIfNeeded === 'function') {
      this._recordAudioWorkspaceStateIfNeeded(true);
    }
  };

  const TOOLKIT_DRAWER_PREFS_KEY = 'graphly_toolkit_drawer_prefs_v1';

  GraphApp.prototype._getToolkitDrawerPrefs = function () {
    if (!this._toolkitDrawerPrefs || typeof this._toolkitDrawerPrefs !== 'object') {
      let orderIds = [];
      let hiddenIds = [];
      try {
        if (typeof window !== 'undefined' && window.localStorage) {
          const raw = window.localStorage.getItem(TOOLKIT_DRAWER_PREFS_KEY);
          if (raw) {
            const parsed = JSON.parse(raw);
            if (parsed && typeof parsed === 'object') {
              if (Array.isArray(parsed.orderIds)) {
                orderIds = parsed.orderIds.filter(id => typeof id === 'string' && id);
              }
              if (Array.isArray(parsed.hiddenIds)) {
                hiddenIds = parsed.hiddenIds.filter(id => typeof id === 'string' && id);
              }
            }
          }
        }
      } catch (_) { }
      this._toolkitDrawerPrefs = {
        orderIds: Array.from(new Set(orderIds)),
        hiddenIds: Array.from(new Set(hiddenIds))
      };
    }
    return this._toolkitDrawerPrefs;
  };

  GraphApp.prototype._saveToolkitDrawerPrefs = function (orderIds, hiddenIds) {
    const clean = {
      orderIds: Array.from(new Set((Array.isArray(orderIds) ? orderIds : []).filter(id => typeof id === 'string' && id))),
      hiddenIds: Array.from(new Set((Array.isArray(hiddenIds) ? hiddenIds : []).filter(id => typeof id === 'string' && id)))
    };
    this._toolkitDrawerPrefs = clean;
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem(TOOLKIT_DRAWER_PREFS_KEY, JSON.stringify(clean));
      }
    } catch (_) { }
  };

  GraphApp.prototype._captureToolkitDrawerReplayState = function () {
    if (this.isDrawerCollapsed || this.activeDrawerPanel !== 'panelToolkit') return null;
    const prefs = this._getToolkitDrawerPrefs();
    return {
      edit: Boolean(this._toolkitDrawerEditing),
      showHidden: Boolean(this._toolkitDrawerShowHidden),
      orderIds: Array.isArray(prefs.orderIds) ? [...prefs.orderIds] : [],
      hiddenIds: Array.isArray(prefs.hiddenIds) ? [...prefs.hiddenIds] : []
    };
  };

  GraphApp.prototype._getToolkitDrawerReplaySig = function () {
    if (this.isDrawerCollapsed || this.activeDrawerPanel !== 'panelToolkit') return '';
    const prefs = this._getToolkitDrawerPrefs();
    const ord = Array.isArray(prefs.orderIds) ? prefs.orderIds.join(',') : '';
    const hid = Array.isArray(prefs.hiddenIds) ? prefs.hiddenIds.join(',') : '';
    return `${this._toolkitDrawerEditing ? 1 : 0}:${this._toolkitDrawerShowHidden ? 1 : 0}:${ord}:${hid}`;
  };

  GraphApp.prototype._notifyToolkitDrawerStateChanged = function () {
    if (typeof this._recordAudioWorkspaceStateIfNeeded === 'function') {
      this._recordAudioWorkspaceStateIfNeeded(true);
    }
    if (typeof this._markHostLiveKeyframeDirty === 'function') {
      this._markHostLiveKeyframeDirty(true);
    }
  };

  GraphApp.prototype.renderMathToolkitPanel = function (opts = null) {
    const container = document.getElementById('toolkitDrawerGrid');
    if (!container) return;

    const tools = Array.isArray(this.mathToolkitRegistry) ? this.mathToolkitRegistry.filter(Boolean) : [];
    if (tools.length === 0) {
      container.innerHTML = '';
      return;
    }

    const isReplayOrViewer = Boolean(
      this._isAudioReplayActive ||
      this.isStudentAudioVideoOnlyMode ||
      this._isStudentLiveViewerActive
    );
    const replayState = (opts && opts.replayState && typeof opts.replayState === 'object')
      ? opts.replayState
      : null;

    let effEditing = false;
    let effShowHidden = false;
    let effOrderIds = [];
    let effHiddenIds = [];
    let showEditChrome = true;

    if (isReplayOrViewer) {
      if (replayState) {
        effEditing = Boolean(replayState.edit);
        effShowHidden = Boolean(replayState.showHidden);
        effOrderIds = Array.isArray(replayState.orderIds)
          ? replayState.orderIds.filter(id => typeof id === 'string' && id)
          : [];
        effHiddenIds = Array.isArray(replayState.hiddenIds)
          ? replayState.hiddenIds.filter(id => typeof id === 'string' && id)
          : [];
        showEditChrome = true;
      } else {
        // toolkitPanelState가 없는 구버전 녹화본 하위호환: 편집 OFF · 전체 도구 표시
        effEditing = false;
        effShowHidden = false;
        effOrderIds = [];
        effHiddenIds = [];
        showEditChrome = false;
      }
      const nextReplaySig = `${this.currentThemeKey || ''}|${tools.map(t => t.id).join(',')}|${replayState ? 1 : 0}|${effEditing ? 1 : 0}|${effShowHidden ? 1 : 0}|${effOrderIds.join(',')}|${effHiddenIds.join(',')}`;
      if (container.dataset && container.dataset.replaySig === nextReplaySig && container.childElementCount > 0) {
        return;
      }
      if (container.dataset) {
        container.dataset.replaySig = nextReplaySig;
      }
    } else {
      if (container.dataset && container.dataset.replaySig) {
        delete container.dataset.replaySig;
      }
      const preserveUi = Boolean(opts && opts.preserveUiState);
      if (!preserveUi) {
        this._toolkitDrawerEditing = false;
        this._toolkitDrawerShowHidden = false;
      }
      const prefs = this._getToolkitDrawerPrefs();
      effEditing = Boolean(this._toolkitDrawerEditing);
      effShowHidden = Boolean(this._toolkitDrawerShowHidden);
      effOrderIds = prefs.orderIds;
      effHiddenIds = prefs.hiddenIds;
      showEditChrome = true;
    }

    container.innerHTML = '';

    const toolMap = new Map(tools.map(t => [t.id, t]));
    const orderedTools = [];
    const placedSet = new Set();
    effOrderIds.forEach((id) => {
      const t = toolMap.get(id);
      if (t && !placedSet.has(id)) {
        orderedTools.push(t);
        placedSet.add(id);
      }
    });
    tools.forEach((t) => {
      if (t && t.id && !placedSet.has(t.id)) {
        orderedTools.push(t);
        placedSet.add(t.id);
      }
    });

    const hiddenSet = new Set(effHiddenIds.filter(id => placedSet.has(id)));
    if (hiddenSet.size >= orderedTools.length && orderedTools.length > 0) {
      hiddenSet.delete(orderedTools[0].id);
    }

    const visibleTools = orderedTools.filter(t => !hiddenSet.has(t.id));
    const hiddenTools = orderedTools.filter(t => hiddenSet.has(t.id));

    const chevronSvg = `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"/></svg>`;
    const chevronDownSvg = `<svg class="toolkit-hidden-chevron" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"/></svg>`;
    const slidersSvg = `<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><line x1="4" y1="7" x2="20" y2="7"/><line x1="4" y1="17" x2="20" y2="17"/><circle cx="9" cy="7" r="2.1"/><circle cx="15" cy="17" r="2.1"/></svg>`;
    const checkSvg = `<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.1" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>`;
    const arrowUpSvg = `<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><polyline points="18 15 12 9 6 15"/></svg>`;
    const arrowDownSvg = `<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"/></svg>`;
    const defaultIconSvg = `<svg viewBox="0 0 24 20" class="mini-func-icon" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="2" width="7" height="7" rx="1.5"/><polygon points="17.5 2 21 9 14 9"/><circle cx="6.5" cy="15" r="3"/><path d="M13 16c1.5-4 3-4 4 0 1 2.8 2.2 1 3.2-2.5"/></svg>`;

    const isInteractionLocked = () => Boolean(
      this._isAudioReplayActive ||
      this.isStudentAudioVideoOnlyMode ||
      this._isStudentLiveViewerActive
    );

    const titleRow = container.previousElementSibling;
    if (titleRow && titleRow.classList.contains('section-title')) {
      if (!showEditChrome) {
        titleRow.innerHTML = `<span>도구 선택</span>`;
      } else if (effEditing) {
        titleRow.innerHTML = `
          <span>표시 및 순서 (${visibleTools.length}/${orderedTools.length})</span>
          <button type="button" id="btnToolkitInlineEdit" class="toolkit-inline-edit-btn is-done">
            <span>완료</span>
          </button>
        `;
        const doneBtn = titleRow.querySelector('#btnToolkitInlineEdit');
        if (doneBtn) {
          doneBtn.onclick = () => {
            if (isInteractionLocked()) return;
            this._toolkitDrawerEditing = false;
            this._toolkitDrawerShowHidden = false;
            this.renderMathToolkitPanel({ preserveUiState: true });
            this._notifyToolkitDrawerStateChanged();
          };
        }
      } else {
        titleRow.innerHTML = `
          <span>도구 선택</span>
          <button type="button" id="btnToolkitInlineEdit" class="toolkit-inline-edit-btn" title="표시할 도구 및 순서 편집">
            ${slidersSvg}
            <span>편집</span>
          </button>
        `;
        const editBtn = titleRow.querySelector('#btnToolkitInlineEdit');
        if (editBtn) {
          editBtn.onclick = () => {
            if (isInteractionLocked()) return;
            this._toolkitDrawerEditing = true;
            this._toolkitDrawerShowHidden = false;
            this.renderMathToolkitPanel({ preserveUiState: true });
            this._notifyToolkitDrawerStateChanged();
          };
        }
      }
    }

    if (effEditing) {
      const curOrderIds = orderedTools.map(t => t.id);

      const quickBar = document.createElement('div');
      quickBar.className = 'toolkit-edit-quick-bar';
      quickBar.innerHTML = `
        <span>체크하여 표시</span>
        <button type="button" id="btnToolkitShowAll" class="toolkit-edit-reset-btn"${hiddenSet.size === 0 ? ' disabled' : ''}>
          <span>전체 켜기</span>
        </button>
      `;
      const showAllBtn = quickBar.querySelector('#btnToolkitShowAll');
      if (showAllBtn) {
        showAllBtn.onclick = () => {
          if (isInteractionLocked()) return;
          this._saveToolkitDrawerPrefs(curOrderIds, []);
          this.renderMathToolkitPanel({ preserveUiState: true });
          this._notifyToolkitDrawerStateChanged();
        };
      }
      container.appendChild(quickBar);

      const editGrid = document.createElement('div');
      editGrid.className = 'func-cat-grid cols-1';
      orderedTools.forEach((tool, idx) => {
        const isOff = hiddenSet.has(tool.id);
        const displayTitle = tool.drawerTitle || tool.title || '';
        const row = document.createElement('div');
        row.className = 'toolkit-edit-row' + (isOff ? ' is-off' : '');

        const toggleBtn = document.createElement('button');
        toggleBtn.type = 'button';
        toggleBtn.id = `btnTkEditToggle_${tool.id}`;
        toggleBtn.className = 'toolkit-edit-toggle-btn';
        toggleBtn.dataset.editToolId = tool.id;
        toggleBtn.title = displayTitle;
        toggleBtn.innerHTML = `
          <span class="toolkit-chk-box" aria-hidden="true">${isOff ? '' : checkSvg}</span>
          <span class="func-icon-wrap">${tool.iconSvg || defaultIconSvg}</span>
          <span class="func-name-text">${displayTitle}</span>
        `;
        toggleBtn.onclick = () => {
          if (isInteractionLocked()) return;
          const nextHidden = new Set(hiddenSet);
          if (isOff) {
            nextHidden.delete(tool.id);
          } else {
            if (visibleTools.length <= 1) {
              if (typeof this.showToast === 'function') {
                this.showToast('최소 1개의 도구는 표시되어야 합니다.');
              }
              return;
            }
            nextHidden.add(tool.id);
          }
          this._saveToolkitDrawerPrefs(curOrderIds, Array.from(nextHidden));
          this.renderMathToolkitPanel({ preserveUiState: true });
          this._notifyToolkitDrawerStateChanged();
        };

        const arrowsWrap = document.createElement('div');
        arrowsWrap.className = 'toolkit-edit-order-arrows';

        const upBtn = document.createElement('button');
        upBtn.type = 'button';
        upBtn.id = `btnTkOrderUp_${tool.id}`;
        upBtn.className = 'toolkit-order-arrow-btn';
        upBtn.title = '위로 이동';
        upBtn.disabled = idx === 0;
        upBtn.innerHTML = arrowUpSvg;
        upBtn.onclick = () => {
          if (isInteractionLocked() || idx <= 0) return;
          const nextOrder = [...curOrderIds];
          const [moved] = nextOrder.splice(idx, 1);
          nextOrder.splice(idx - 1, 0, moved);
          this._saveToolkitDrawerPrefs(nextOrder, Array.from(hiddenSet));
          this.renderMathToolkitPanel({ preserveUiState: true });
          this._notifyToolkitDrawerStateChanged();
        };

        const downBtn = document.createElement('button');
        downBtn.type = 'button';
        downBtn.id = `btnTkOrderDown_${tool.id}`;
        downBtn.className = 'toolkit-order-arrow-btn';
        downBtn.title = '아래로 이동';
        downBtn.disabled = idx === orderedTools.length - 1;
        downBtn.innerHTML = arrowDownSvg;
        downBtn.onclick = () => {
          if (isInteractionLocked() || idx >= orderedTools.length - 1) return;
          const nextOrder = [...curOrderIds];
          const [moved] = nextOrder.splice(idx, 1);
          nextOrder.splice(idx + 1, 0, moved);
          this._saveToolkitDrawerPrefs(nextOrder, Array.from(hiddenSet));
          this.renderMathToolkitPanel({ preserveUiState: true });
          this._notifyToolkitDrawerStateChanged();
        };

        arrowsWrap.appendChild(upBtn);
        arrowsWrap.appendChild(downBtn);
        row.appendChild(toggleBtn);
        row.appendChild(arrowsWrap);
        editGrid.appendChild(row);
      });
      container.appendChild(editGrid);
      return;
    }

    const buildLaunchButton = (tool, extraClass = '') => {
      const displayTitle = tool.drawerTitle || tool.title || '';
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'func-btn toolkit-tool-btn' + (extraClass ? ` ${extraClass}` : '');
      btn.dataset.toolId = tool.id;
      if (tool.desc || displayTitle) {
        btn.title = displayTitle;
      }
      btn.innerHTML = `
        <span class="func-icon-wrap">${tool.iconSvg || defaultIconSvg}</span>
        <span class="func-name-text">${displayTitle}</span>
        <span class="toolkit-open-chevron" aria-hidden="true">${chevronSvg}</span>
      `;
      btn.onclick = () => {
        if (isInteractionLocked()) return;
        if (!this.isDrawerCollapsed && typeof this.closeDrawer === 'function') {
          this.closeDrawer();
        }
        tool.open();
      };
      return btn;
    };

    let currentGrid = null;
    let currentCols = 0;

    visibleTools.forEach((tool, idx) => {
      const targetCols = tool.cols === 2 ? 2 : 1;
      if (tool.dividerBefore && idx > 0) {
        const divLine = document.createElement('div');
        divLine.className = 'func-block-divider';
        container.appendChild(divLine);
        currentGrid = null;
      }
      if (!currentGrid || currentCols !== targetCols) {
        currentGrid = document.createElement('div');
        currentGrid.className = `func-cat-grid cols-${targetCols}`;
        currentCols = targetCols;
        container.appendChild(currentGrid);
      }
      currentGrid.appendChild(buildLaunchButton(tool));
    });

    if (hiddenTools.length > 0) {
      const hiddenToggleBtn = document.createElement('button');
      hiddenToggleBtn.type = 'button';
      hiddenToggleBtn.id = 'btnToolkitToggleHidden';
      hiddenToggleBtn.className = 'toolkit-hidden-toggle-btn' + (effShowHidden ? ' expanded' : '');
      hiddenToggleBtn.innerHTML = `
        <span>숨긴 도구 ${hiddenTools.length}개</span>
        ${chevronDownSvg}
      `;
      hiddenToggleBtn.onclick = () => {
        if (isInteractionLocked()) return;
        this._toolkitDrawerShowHidden = !this._toolkitDrawerShowHidden;
        this.renderMathToolkitPanel({ preserveUiState: true });
        this._notifyToolkitDrawerStateChanged();
      };
      container.appendChild(hiddenToggleBtn);

      if (effShowHidden) {
        const hiddenGrid = document.createElement('div');
        hiddenGrid.className = 'func-cat-grid cols-1';
        hiddenTools.forEach((tool) => {
          hiddenGrid.appendChild(buildLaunchButton(tool, 'is-hidden-item'));
        });
        container.appendChild(hiddenGrid);
      }
    }

    const upcomingItems = [
      {
        title: '삼각함수 단위원',
        iconSvg: `<svg viewBox="0 0 24 20" class="mini-func-icon" fill="none" stroke="currentColor" stroke-width="1.95" stroke-linecap="round" stroke-linejoin="round"><circle cx="6.8" cy="10" r="4.6"/><path d="M6.8 10L10 6.8"/><path d="M13.2 10c1.3-4.6 3-4.6 4.3 0s3 4.6 4.3 0"/></svg>`
      },
      {
        title: '교점 개수 그래프',
        iconSvg: `<svg viewBox="0 0 24 20" class="mini-func-icon" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2.4 14.8C5.4 3.2 8.8 3.2 12 10c3.2 6.8 6.6 6.8 9.6-4.8"/><path d="M2 10h20" stroke-width="1.6" stroke-dasharray="2.2 2.2"/></svg>`
      }
    ];

    const upcomingDivider = document.createElement('div');
    upcomingDivider.className = 'func-block-divider';
    container.appendChild(upcomingDivider);

    const upcomingGrid = document.createElement('div');
    upcomingGrid.className = 'func-cat-grid cols-1';
    upcomingItems.forEach((item) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'func-btn toolkit-tool-btn is-upcoming';
      btn.disabled = true;
      btn.innerHTML = `
        <span class="func-icon-wrap">${item.iconSvg}</span>
        <span class="func-name-text">${item.title}</span>
      `;
      upcomingGrid.appendChild(btn);
    });
    container.appendChild(upcomingGrid);

    const suggestDivider = document.createElement('div');
    suggestDivider.className = 'func-block-divider';
    container.appendChild(suggestDivider);

    const suggestLink = document.createElement('a');
    suggestLink.href = 'https://pf.kakao.com/_qNxgNX/chat';
    suggestLink.target = '_blank';
    suggestLink.rel = 'noopener noreferrer';
    suggestLink.id = 'btnToolkitSuggestKakao';
    suggestLink.className = 'toolkit-suggest-kakao-link';
    suggestLink.title = '카카오톡 채널로 시각화 도구 제안하기';
    suggestLink.innerHTML = `
      <span class="toolkit-kakao-mini-dot" aria-hidden="true">
        <svg width="10.5" height="10.5" viewBox="0 0 24 24" fill="none">
          <ellipse cx="12" cy="11.3" rx="9.2" ry="7.4" fill="#3C1E1E"/>
          <path d="M7.2 16.2L6.0 20.3C5.9 20.7 6.3 20.9 6.7 20.6L10.5 17.6Z" fill="#3C1E1E"/>
        </svg>
      </span>
      <span class="func-name-text">시각화 도구 제안하기</span>
      <svg class="toolkit-suggest-ext-arrow" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <line x1="7" y1="17" x2="17" y2="7"/>
        <polyline points="7 7 17 7 17 17"/>
      </svg>
    `;
    container.appendChild(suggestLink);
  };

  GraphApp.prototype.initMathToolkitHub = function () {
    if (this._mathToolkitHubInitialized) return;
    this._mathToolkitHubInitialized = true;
    this.isMathToolkitOpen = false;
    this._activeToolkitModalId = null;
    this._activeToolkitCloseFn = null;
    if (!Array.isArray(this.mathToolkitRegistry)) {
      this.mathToolkitRegistry = [];
    }

    // 1호 정식 도구 등록: 합성함수 스튜디오
    this.registerMathToolkitTool({
      id: 'n_axis_composite',
      title: '합성함수 스튜디오',
      drawerTitle: '합성함수 그래프',
      desc: '캔버스의 두 그래프(#1, #2)를 연동해 합성함수 개형을 관찰하고 카드로 삽입합니다.',
      cardAspect: 740 / 1040,
      supportsReplay: true,
      iconSvg: `<svg viewBox="0 0 24 20" class="mini-func-icon" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M16 3h4v4"/><path d="M4 17 20 3"/><path d="M20 13v4h-4"/><path d="M14 12l6 5"/><path d="M4 3l5 4.5"/></svg>`,
      open: (initialState = null) => this.openNAxisStudioModal(initialState),
      canRenderCard: (st) => Boolean(st && typeof st === 'object' && st.slotG && st.slotF),
      renderCard: (targetCtx, st, w, h, opts) => {
        if (typeof this.renderNAxisBoardCardDiagram !== 'function') return false;
        const res = this.renderNAxisBoardCardDiagram(st, {
          ...(opts || {}),
          targetCtx,
          targetW: w,
          targetH: h,
          skipDataUrl: true
        });
        return Boolean(res && res.rendered);
      },
      exportCard: (st, opts) => {
        if (typeof this.renderNAxisBoardCardDiagram !== 'function') return null;
        return this.renderNAxisBoardCardDiagram(st, opts);
      },
      getModalBackdropElement: () => document.getElementById('modalNAxisStudio'),
      getModalBoxElement: () => {
        const m = document.getElementById('modalNAxisStudio');
        return m ? (m.querySelector('.n-axis-studio-card') || m) : null;
      },
      isActivelyAnimatingOrDragging: () => Boolean(this._isNAxisStudioActivelyAnimating && this._isNAxisStudioActivelyAnimating()),
      getActiveCursorKind: (targetEl, isPointerDown, clientX, clientY) => {
        if (typeof this._getNAxisStudioActiveCursorKind === 'function') {
          return this._getNAxisStudioActiveCursorKind(targetEl, isPointerDown, clientX, clientY);
        }
        return isPointerDown ? 'pointer' : 'arrow';
      },
      captureReplayState: () => (typeof this._captureNAxisStudioReplayState === 'function' ? this._captureNAxisStudioReplayState() : null),
      applyReplayState: (staticSt, dynSt, opts) => {
        if (typeof this._applyNAxisStudioReplayState === 'function') {
          this._applyNAxisStudioReplayState(staticSt, dynSt, opts);
        }
      },
      lerpReplayState: (stA, dynA, stB, dynB, alpha) => {
        if (typeof this._lerpNAxisStudioReplayState === 'function') {
          return this._lerpNAxisStudioReplayState(stA, dynA, stB, dynB, alpha);
        }
        return { staticState: stA, dynState: dynA };
      },
      closeFromReplay: (opts) => {
        if (typeof this.closeNAxisStudioModal === 'function') {
          this.closeNAxisStudioModal({ ...(opts || {}), fromReplay: true, immediate: true });
        }
      },
      renderModalToExportCanvas: (outCtx, helper) => {
        if (typeof this._renderNAxisStudioModalToExportCanvas === 'function') {
          return this._renderNAxisStudioModalToExportCanvas(outCtx, helper);
        }
        return false;
      }
    });

    // 2호 정식 도구 등록: 쌓기나무 스튜디오 (100% 순수 벡터 3D 블록 & 4면도 교구)
    if (typeof this.initBlockStudio3DModal === 'function') {
      this.initBlockStudio3DModal();
    }
    this.registerMathToolkitTool({
      id: 'block_studio_3d',
      title: '쌓기나무 스튜디오',
      drawerTitle: '쌓기나무',
      desc: '클릭으로 블록을 쌓고 돌려보며 위·앞·옆에서 본 모양을 확인하고 칠판 카드로 삽입합니다.',
      cardAspect: 680 / 1040,
      supportsReplay: true,
      iconSvg: `<svg viewBox="0 0 24 20" class="mini-func-icon" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 1.8L20 6.2v7.6L12 18.2 4 13.8V6.2L12 1.8z"/><path d="M12 10L20 6.2"/><path d="M12 10L4 6.2"/><path d="M12 10v8.2"/></svg>`,
      open: (initialState = null) => {
        if (typeof this.openBlockStudio3DModal === 'function') {
          this.openBlockStudio3DModal(initialState);
        }
      },
      canRenderCard: (st) => Boolean(st && typeof st === 'object' && Array.isArray(st.cols) && st.cols.length > 0),
      renderCard: (targetCtx, st, w, h, opts) => {
        if (typeof this.renderBlockStudioBoardCardDiagram !== 'function') return false;
        const res = this.renderBlockStudioBoardCardDiagram(st, {
          ...(opts || {}),
          targetCtx,
          targetW: w,
          targetH: h,
          skipDataUrl: true
        });
        return Boolean(res && res.rendered);
      },
      exportCard: (st, opts) => {
        if (typeof this.renderBlockStudioBoardCardDiagram !== 'function') return null;
        return this.renderBlockStudioBoardCardDiagram(st, opts);
      },
      getModalBackdropElement: () => document.getElementById('modalBlockStudio'),
      getModalBoxElement: () => {
        const m = document.getElementById('modalBlockStudio');
        return m ? (m.querySelector('.block-studio-card') || m) : null;
      },
      isActivelyAnimatingOrDragging: () => Boolean(this._isBlockStudioActivelyAnimating && this._isBlockStudioActivelyAnimating()),
      getActiveCursorKind: (targetEl, isPointerDown, clientX, clientY) => {
        if (typeof this._getBlockStudioActiveCursorKind === 'function') {
          return this._getBlockStudioActiveCursorKind(targetEl, isPointerDown, clientX, clientY);
        }
        return isPointerDown ? 'pointer' : 'arrow';
      },
      captureReplayState: () => (typeof this._captureBlockStudioReplayState === 'function' ? this._captureBlockStudioReplayState() : null),
      applyReplayState: (staticSt, dynSt, opts) => {
        if (typeof this._applyBlockStudioReplayState === 'function') {
          this._applyBlockStudioReplayState(staticSt, dynSt, opts);
        }
      },
      lerpReplayState: (stA, dynA, stB, dynB, alpha) => {
        if (typeof this._lerpBlockStudioReplayState === 'function') {
          return this._lerpBlockStudioReplayState(stA, dynA, stB, dynB, alpha);
        }
        return { staticState: stA, dynState: dynA };
      },
      closeFromReplay: (opts) => {
        if (typeof this.closeBlockStudio3DModal === 'function') {
          this.closeBlockStudio3DModal({ ...(opts || {}), fromReplay: true, immediate: true });
        }
      },
      renderModalToExportCanvas: (outCtx, helper) => {
        if (typeof this._renderBlockStudioModalToExportCanvas === 'function') {
          return this._renderBlockStudioModalToExportCanvas(outCtx, helper);
        }
        return false;
      }
    });

    // 3호 정식 도구 등록: 정규분포 그래프 (100% 순수 벡터 정규분포 스튜디오)
    if (typeof this.initNormalStudioModal === 'function') {
      this.initNormalStudioModal();
    }
    this.registerMathToolkitTool({
      id: 'normal_dist_studio',
      title: '정규분포 그래프',
      drawerTitle: '정규분포 그래프',
      desc: '정규분포 곡선 개형과 구간 넓이 음영을 설정하고 칠판 벡터 카드로 삽입합니다.',
      cardAspect: 458 / 760,
      supportsReplay: true,
      iconSvg: `<svg viewBox="0 0 24 20" class="mini-func-icon" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2.2 16.2C6.4 16.2 8.2 3.6 12 3.6c3.8 0 5.6 12.6 9.8 12.6"/><path d="M2 16.2h20"/><path d="M12 3.6v12.6" stroke-dasharray="2 2.2"/></svg>`,
      open: (initialState = null) => {
        if (typeof this.openNormalStudioModal === 'function') {
          this.openNormalStudioModal(initialState);
        }
      },
      canRenderCard: (st) => Boolean(st && typeof st === 'object' && st.curveX && typeof st.curveX.sigma === 'number' && st.curveX.sigma > 0),
      renderCard: (targetCtx, st, w, h, opts) => {
        if (typeof this.renderNormalStudioBoardCardDiagram !== 'function') return false;
        const res = this.renderNormalStudioBoardCardDiagram(st, {
          ...(opts || {}),
          targetCtx,
          targetW: w,
          targetH: h,
          skipDataUrl: true
        });
        return Boolean(res && res.rendered);
      },
      exportCard: (st, opts) => {
        if (typeof this.renderNormalStudioBoardCardDiagram !== 'function') return null;
        return this.renderNormalStudioBoardCardDiagram(st, opts);
      },
      getModalBackdropElement: () => document.getElementById('modalNormalStudio'),
      getModalBoxElement: () => {
        const m = document.getElementById('modalNormalStudio');
        return m ? (m.querySelector('.normal-studio-card') || m) : null;
      },
      isActivelyAnimatingOrDragging: () => Boolean(this._isNormalStudioActivelyAnimating && this._isNormalStudioActivelyAnimating()),
      getActiveCursorKind: (targetEl, isPointerDown, clientX, clientY) => {
        if (typeof this._getNormalStudioActiveCursorKind === 'function') {
          return this._getNormalStudioActiveCursorKind(targetEl, isPointerDown, clientX, clientY);
        }
        return isPointerDown ? 'pointer' : 'arrow';
      },
      captureReplayState: () => (typeof this._captureNormalStudioReplayState === 'function' ? this._captureNormalStudioReplayState() : null),
      applyReplayState: (staticSt, dynSt, opts) => {
        if (typeof this._applyNormalStudioReplayState === 'function') {
          this._applyNormalStudioReplayState(staticSt, dynSt, opts);
        }
      },
      lerpReplayState: (stA, dynA, stB, dynB, alpha) => {
        if (typeof this._lerpNormalStudioReplayState === 'function') {
          return this._lerpNormalStudioReplayState(stA, dynA, stB, dynB, alpha);
        }
        return { staticState: stA, dynState: dynA };
      },
      closeFromReplay: (opts) => {
        if (typeof this.closeNormalStudioModal === 'function') {
          this.closeNormalStudioModal({ ...(opts || {}), fromReplay: true, immediate: true });
        }
      },
      renderModalToExportCanvas: (outCtx, helper) => {
        if (typeof this._renderNormalStudioModalToExportCanvas === 'function') {
          return this._renderNormalStudioModalToExportCanvas(outCtx, helper);
        }
        return false;
      }
    });

    // 4호 정식 도구 등록: 입체도형 · 전개도 (100% 순수 벡터 3D 단면 자르기 & 전개도 스튜디오)
    if (typeof this.initSolidStudioModal === 'function') {
      this.initSolidStudioModal();
    }
    this.registerMathToolkitTool({
      id: 'solid_geom_studio',
      title: '입체도형 · 전개도',
      drawerTitle: '입체도형 · 전개도',
      desc: '다면체와 회전체의 단면을 자르거나 전개도를 펼쳐 칠판 벡터 카드로 삽입합니다.',
      cardAspect: 560 / 800,
      supportsReplay: true,
      iconSvg: `<svg viewBox="0 0 24 20" class="mini-func-icon" fill="none" stroke="currentColor" stroke-width="1.95" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2.4 19.5 14.6 12 17.6 4.5 14.6"/><path d="M12 2.4v15.2"/><path d="M4.5 14.6h15" stroke-dasharray="2 2.2"/></svg>`,
      open: (initialState = null) => {
        if (typeof this.openSolidStudioModal === 'function') {
          this.openSolidStudioModal(initialState);
        }
      },
      canRenderCard: (st) => Boolean(st && typeof st === 'object' && typeof st.shapeId === 'string' && st.shapeId),
      renderCard: (targetCtx, st, w, h, opts) => {
        if (typeof this.renderSolidStudioBoardCardDiagram !== 'function') return false;
        const res = this.renderSolidStudioBoardCardDiagram(st, {
          ...(opts || {}),
          targetCtx,
          targetW: w,
          targetH: h,
          skipDataUrl: true
        });
        return Boolean(res && res.rendered);
      },
      exportCard: (st, opts) => {
        if (typeof this.renderSolidStudioBoardCardDiagram !== 'function') return null;
        return this.renderSolidStudioBoardCardDiagram(st, opts);
      },
      getModalBackdropElement: () => document.getElementById('modalSolidStudio'),
      getModalBoxElement: () => {
        const m = document.getElementById('modalSolidStudio');
        return m ? (m.querySelector('.solid-studio-card') || m) : null;
      },
      isActivelyAnimatingOrDragging: () => Boolean(this._isSolidStudioActivelyAnimating && this._isSolidStudioActivelyAnimating()),
      getActiveCursorKind: (targetEl, isPointerDown, clientX, clientY) => {
        if (typeof this._getSolidStudioActiveCursorKind === 'function') {
          return this._getSolidStudioActiveCursorKind(targetEl, isPointerDown, clientX, clientY);
        }
        return isPointerDown ? 'pointer' : 'arrow';
      },
      captureReplayState: () => (typeof this._captureSolidStudioReplayState === 'function' ? this._captureSolidStudioReplayState() : null),
      applyReplayState: (staticSt, dynSt, opts) => {
        if (typeof this._applySolidStudioReplayState === 'function') {
          this._applySolidStudioReplayState(staticSt, dynSt, opts);
        }
      },
      lerpReplayState: (stA, dynA, stB, dynB, alpha) => {
        if (typeof this._lerpSolidStudioReplayState === 'function') {
          return this._lerpSolidStudioReplayState(stA, dynA, stB, dynB, alpha);
        }
        return { staticState: stA, dynState: dynA };
      },
      closeFromReplay: (opts) => {
        if (typeof this.closeSolidStudioModal === 'function') {
          this.closeSolidStudioModal({ ...(opts || {}), fromReplay: true, immediate: true });
        }
      },
      renderModalToExportCanvas: (outCtx, helper) => {
        if (typeof this._renderSolidStudioModalToExportCanvas === 'function') {
          return this._renderSolidStudioModalToExportCanvas(outCtx, helper);
        }
        return false;
      }
    });

    // 5호 정식 도구 등록: 수형도 (100% 순수 벡터 스마트 수형도 스튜디오)
    if (typeof this.initTreeStudioModal === 'function') {
      this.initTreeStudioModal();
    }
    this.registerMathToolkitTool({
      id: 'tree_diagram_studio',
      title: '수형도',
      drawerTitle: '수형도',
      desc: '기호 세트를 선택하고 클릭·일괄배치·우측 밀기 제스처로 수형도를 깔끔하게 작도해 칠판 벡터 카드로 삽입합니다.',
      cardAspect: 360 / 520,
      supportsReplay: true,
      iconSvg: `<svg viewBox="0 0 24 20" class="mini-func-icon" fill="none" stroke="currentColor" stroke-width="1.95" stroke-linecap="round" stroke-linejoin="round"><circle cx="4" cy="10" r="2"/><circle cx="12.5" cy="5.2" r="1.8"/><circle cx="12.5" cy="14.8" r="1.8"/><circle cx="20" cy="2.8" r="1.5"/><circle cx="20" cy="7.6" r="1.5"/><circle cx="20" cy="14.8" r="1.5"/><path d="M5.9 9.1L10.7 6.1M5.9 10.9L10.7 13.9"/><path d="M14.3 4.6L18.5 3.2M14.3 5.8L18.5 7.2M14.3 14.8H18.5"/></svg>`,
      open: (initialState = null) => {
        if (typeof this.openTreeStudioModal === 'function') {
          this.openTreeStudioModal(initialState);
        }
      },
      canRenderCard: (st) => Boolean(st && typeof st === 'object' && Array.isArray(st.roots) && st.roots.length > 0),
      renderCard: (targetCtx, st, w, h, opts) => {
        if (typeof this.renderTreeStudioBoardCardDiagram !== 'function') return false;
        const res = this.renderTreeStudioBoardCardDiagram(st, {
          ...(opts || {}),
          targetCtx,
          targetW: w,
          targetH: h,
          skipDataUrl: true
        });
        return Boolean(res && res.rendered);
      },
      exportCard: (st, opts) => {
        if (typeof this.renderTreeStudioBoardCardDiagram !== 'function') return null;
        return this.renderTreeStudioBoardCardDiagram(st, opts);
      },
      getModalBackdropElement: () => document.getElementById('modalTreeStudio'),
      getModalBoxElement: () => {
        const m = document.getElementById('modalTreeStudio');
        return m ? (m.querySelector('.tree-studio-card') || m) : null;
      },
      isActivelyAnimatingOrDragging: () => Boolean(this._isTreeStudioActivelyAnimating && this._isTreeStudioActivelyAnimating()),
      getActiveCursorKind: (targetEl, isPointerDown, clientX, clientY) => {
        if (typeof this._getTreeStudioActiveCursorKind === 'function') {
          return this._getTreeStudioActiveCursorKind(targetEl, isPointerDown, clientX, clientY);
        }
        return isPointerDown ? 'pointer' : 'arrow';
      },
      captureReplayState: () => (typeof this._captureTreeStudioReplayState === 'function' ? this._captureTreeStudioReplayState() : null),
      applyReplayState: (staticSt, dynSt, opts) => {
        if (typeof this._applyTreeStudioReplayState === 'function') {
          this._applyTreeStudioReplayState(staticSt, dynSt, opts);
        }
      },
      lerpReplayState: (stA, dynA, stB, dynB, alpha) => {
        if (typeof this._lerpTreeStudioReplayState === 'function') {
          return this._lerpTreeStudioReplayState(stA, dynA, stB, dynB, alpha);
        }
        return { staticState: stA, dynState: dynA };
      },
      closeFromReplay: (opts) => {
        if (typeof this.closeTreeStudioModal === 'function') {
          this.closeTreeStudioModal({ ...(opts || {}), fromReplay: true, immediate: true });
        }
      },
      renderModalToExportCanvas: (outCtx, helper) => {
        if (typeof this._renderTreeStudioModalToExportCanvas === 'function') {
          return this._renderTreeStudioModalToExportCanvas(outCtx, helper);
        }
        return false;
      }
    });

    // 6호 정식 도구 등록: 부등식 수직선 (100% 순수 벡터 부등식 수직선 스튜디오)
    if (typeof this.initIneqStudioModal === 'function') {
      this.initIneqStudioModal();
    }
    this.registerMathToolkitTool({
      id: 'ineq_numberline_studio',
      title: '부등식 수직선',
      drawerTitle: '부등식 수직선',
      desc: '드래그와 원탭으로 연립·미지수 부등식 수직선을 작도하고 여백이 재단된 순수 벡터 카드로 칠판에 삽입합니다.',
      cardAspect: 132 / 560,
      supportsReplay: true,
      iconSvg: `<svg viewBox="0 0 24 20" class="mini-func-icon" fill="none" stroke="currentColor" stroke-width="1.95" stroke-linecap="round" stroke-linejoin="round"><line x1="2" y1="15.5" x2="22" y2="15.5"/><polyline points="19.5 13 22 15.5 19.5 18"/><path d="M6.5 15.5V7h10v8.5"/><circle cx="6.5" cy="15.5" r="2" fill="currentColor"/><circle cx="16.5" cy="15.5" r="2" fill="none"/></svg>`,
      open: (initialState = null) => {
        if (typeof this.openIneqStudioModal === 'function') {
          this.openIneqStudioModal(initialState);
        }
      },
      canRenderCard: (st) => Boolean(st && typeof st === 'object' && Array.isArray(st.intervals) && st.intervals.length > 0),
      renderCard: (targetCtx, st, w, h, opts) => {
        if (typeof this.renderIneqStudioBoardCardDiagram !== 'function') return false;
        const res = this.renderIneqStudioBoardCardDiagram(st, {
          ...(opts || {}),
          targetCtx,
          targetW: w,
          targetH: h,
          skipDataUrl: true
        });
        return Boolean(res && res.rendered);
      },
      exportCard: (st, opts) => {
        if (typeof this.renderIneqStudioBoardCardDiagram !== 'function') return null;
        return this.renderIneqStudioBoardCardDiagram(st, opts);
      },
      getModalBackdropElement: () => document.getElementById('modalIneqStudio'),
      getModalBoxElement: () => {
        const m = document.getElementById('modalIneqStudio');
        return m ? (m.querySelector('.ineq-studio-card') || m) : null;
      },
      isActivelyAnimatingOrDragging: () => Boolean(this._isIneqStudioActivelyAnimating && this._isIneqStudioActivelyAnimating()),
      getActiveCursorKind: (targetEl, isPointerDown, clientX, clientY) => {
        if (typeof this._getIneqStudioActiveCursorKind === 'function') {
          return this._getIneqStudioActiveCursorKind(targetEl, isPointerDown, clientX, clientY);
        }
        return isPointerDown ? 'pointer' : 'arrow';
      },
      captureReplayState: () => (typeof this._captureIneqStudioReplayState === 'function' ? this._captureIneqStudioReplayState() : null),
      applyReplayState: (staticSt, dynSt, opts) => {
        if (typeof this._applyIneqStudioReplayState === 'function') {
          this._applyIneqStudioReplayState(staticSt, dynSt, opts);
        }
      },
      lerpReplayState: (stA, dynA, stB, dynB, alpha) => {
        if (typeof this._lerpIneqStudioReplayState === 'function') {
          return this._lerpIneqStudioReplayState(stA, dynA, stB, dynB, alpha);
        }
        return { staticState: stA, dynState: dynA };
      },
      closeFromReplay: (opts) => {
        if (typeof this.closeIneqStudioModal === 'function') {
          this.closeIneqStudioModal({ ...(opts || {}), fromReplay: true, immediate: true });
        }
      }
    });

    const launcherModal = document.getElementById('modalMathToolkitLauncher');
    const btnClose = document.getElementById('btnCloseMathToolkit');

    // 그래프 2개 미설정 안내 모달 바인딩
    const noticeModal = document.getElementById('modalNAxisSetupNotice');
    const lblNoticeTitle = document.getElementById('lblNAxisNoticeTitle');
    const lblNoticeDesc = document.getElementById('lblNAxisNoticeDesc');
    const boxNoticeStatus = document.getElementById('boxNAxisNoticeStatus');
    const btnCloseNotice = document.getElementById('btnCloseNAxisNotice');
    const btnCancelNotice = document.getElementById('btnCancelNAxisNotice');
    const btnOpenDrawerFromNotice = document.getElementById('btnOpenGraphDrawerFromNotice');

    if (noticeModal) {
      noticeModal.addEventListener('pointerenter', () => {
        if (this.virtualStylusEl && !this.isAudioPlaying) {
          this.virtualStylusEl.style.display = 'none';
        }
      });
    }

    const closeSetupNotice = () => {
      if (noticeModal) {
        noticeModal.classList.remove('show');
        noticeModal.style.display = 'none';
      }
      this.isMathToolkitOpen = Boolean(this._activeToolkitModalId);
      this._resumeAudioAfterToolkitIfNeeded();
    };

    const openSetupNotice = (candidates = []) => {
      if (!noticeModal) {
        this.showToast('⚠️ 먼저 합성할 함수 그래프 1번·2번을 화면에 세팅한 뒤 다시 실행해 주세요.');
        return;
      }
      if (!this.isDrawerCollapsed && typeof this.closeDrawer === 'function') {
        this.closeDrawer();
      }
      this._pauseAudioForToolkitIfNeeded();

      const count = Array.isArray(candidates) ? candidates.length : 0;
      if (count === 0) {
        if (lblNoticeTitle) lblNoticeTitle.textContent = '그래프 2개를 먼저 추가해 주세요';
        if (lblNoticeDesc) {
          lblNoticeDesc.innerHTML = '캔버스에 합성할 두 그래프(<b>#1</b>, <b>#2</b>)를 추가한 뒤 이용할 수 있습니다.';
        }
        if (boxNoticeStatus) {
          boxNoticeStatus.textContent = '현재 그래프: 0개 (최소 2개 필요)';
        }
        if (btnOpenDrawerFromNotice) {
          btnOpenDrawerFromNotice.textContent = '+ 그래프 추가 열기';
        }
      } else {
        const firstLabel = (candidates[0] && candidates[0].label) ? candidates[0].label : '#1 그래프';
        if (lblNoticeTitle) lblNoticeTitle.textContent = '그래프 1개를 더 추가해 주세요';
        if (lblNoticeDesc) {
          lblNoticeDesc.innerHTML = '두 번째 그래프를 추가하거나 기존 그래프를 <b>[복제]</b>한 뒤 다시 실행해 주세요.';
        }
        if (boxNoticeStatus) {
          boxNoticeStatus.textContent = `현재 그래프: ${firstLabel} (1개 더 필요)`;
        }
        if (btnOpenDrawerFromNotice) {
          btnOpenDrawerFromNotice.textContent = '+ 두 번째 그래프 추가';
        }
      }

      this.isMathToolkitOpen = true;
      noticeModal.style.display = 'flex';
      noticeModal.classList.add('show');
    };

    this.openNAxisSetupNoticeModal = openSetupNotice;
    this.closeNAxisSetupNoticeModal = closeSetupNotice;

    if (btnCloseNotice) btnCloseNotice.onclick = closeSetupNotice;
    if (btnCancelNotice) btnCancelNotice.onclick = closeSetupNotice;
    if (noticeModal) {
      noticeModal.addEventListener('pointerdown', (e) => {
        if (e.target === noticeModal) closeSetupNotice();
      });
    }
    if (btnOpenDrawerFromNotice) {
      btnOpenDrawerFromNotice.onclick = () => {
        closeSetupNotice();
        // 판서 모드에서 기존 1번 카드에 겹쳐 들어가지 않고 새 카드(#2)로 생성되도록 새 창 타깃 지정
        if (this.isGraphCovered) {
          this._pipTargetCard = 'new';
          this._pipSessionOrigin = 'rail';
          document.querySelectorAll('.btn-card-add-func.active').forEach(b => b.classList.remove('active'));
          if (typeof this.deselectAllPipGraphCards === 'function') {
            this.deselectAllPipGraphCards();
          }
        }
        if (typeof this.openDrawer === 'function') {
          this.openDrawer('panelPresets');
        } else {
          const btnPresets = document.getElementById('btnRailPresets');
          if (btnPresets && (this.isDrawerCollapsed || this.activeDrawerPanel !== 'panelPresets')) {
            btnPresets.click();
          }
        }
      };
    }

    const closeHub = () => {
      if (noticeModal && noticeModal.classList.contains('show')) {
        noticeModal.classList.remove('show');
        noticeModal.style.display = 'none';
      }
      if (typeof this._activeToolkitCloseFn === 'function') {
        const closeFn = this._activeToolkitCloseFn;
        this._activeToolkitModalId = null;
        this._activeToolkitCloseFn = null;
        closeFn();
      }
      this.isMathToolkitOpen = false;
      if (launcherModal) {
        launcherModal.classList.remove('show');
        launcherModal.style.display = 'none';
      }
      if (!this.isDrawerCollapsed && this.activeDrawerPanel === 'panelToolkit' && typeof this.closeDrawer === 'function') {
        this.closeDrawer();
      }
      this._resumeAudioAfterToolkitIfNeeded();
    };

    const openHub = () => {
      this.renderMathToolkitPanel();
      if (typeof this.openDrawer === 'function') {
        if (!this.isDrawerCollapsed && this.activeDrawerPanel === 'panelToolkit') {
          this.closeDrawer();
        } else {
          this.openDrawer('panelToolkit');
        }
      }
    };

    this.openMathToolkitHub = openHub;
    this.closeMathToolkitHub = closeHub;

    if (btnClose) btnClose.onclick = closeHub;
    if (launcherModal) {
      launcherModal.addEventListener('pointerdown', (e) => {
        if (e.target === launcherModal) closeHub();
      });
    }

    this.renderMathToolkitPanel();
  };
})();
