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

  // --- 구버전 보관 카드(v55 이하 수식 기반) 복원 전용 안전 수식 컴파일러 (eval / new Function 0%) ---
  function compileLegacyExprSafe(exprStr) {
    if (!exprStr || typeof exprStr !== 'string') return () => 0;
    let s = exprStr.trim();
    if (!s) return () => 0;
    s = s.replace(/[−–—]/g, '-')
      .replace(/[×·]/g, '*')
      .replace(/÷/g, '/')
      .replace(/²/g, '^2')
      .replace(/³/g, '^3')
      .replace(/⁴/g, '^4')
      .replace(/루트|√/g, 'sqrt')
      .replace(/파이|π/g, 'pi');
    let guard = 0;
    while (/\|[^|]+\|/.test(s) && guard < 10) {
      s = s.replace(/\|([^|]+)\|/g, 'abs($1)');
      guard++;
    }
    s = s.replace(/\s+/g, '');
    s = s.replace(/(asin|acos|atan|sqrt|floor|ceil|sin|cos|tan|abs|exp|ln|log)(-?\d*\.?\d*[xt])(?![a-zA-Z0-9_(])/gi, '$1($2)');
    s = s.replace(/([xt)])(\d+)(?![\d.])/gi, '$1^$2');
    s = s.replace(/(?<![a-zA-Z])log(?=\()/gi, 'log10');
    s = s.replace(/(?<![a-zA-Z])t(?![a-zA-Z])/g, 'x');
    if (typeof SafeMathCompiler !== 'undefined' && typeof SafeMathCompiler.compile === 'function') {
      const compiled = SafeMathCompiler.compile(s);
      if (compiled && compiled.success && typeof compiled.fn === 'function') {
        return (_v) => {
          const val = compiled.fn(_v);
          return (typeof val === 'number' && !isNaN(val) && isFinite(val)) ? val : NaN;
        };
      }
    }
    return () => 0;
  }

  function deepCloneJson(obj) {
    if (!obj || typeof obj !== 'object') return obj;
    try {
      return JSON.parse(JSON.stringify(obj));
    } catch (_) {
      return null;
    }
  }

  function makeFallbackGraphObj() {
    return {
      id: 'st_fallback_linear',
      type: '1st_linear',
      isAbsolute: false,
      handles: [
        { name: '기준점', x: 0.0, y: 0.0, type: 'vertex' },
        { name: '기울기', x: 1.0, y: 1.0, type: 'point' }
      ]
    };
  }

  function isValidFunctionGraph(g) {
    if (!g || typeof g.type !== 'string') return false;
    if (g.type.startsWith('geom_')) return false;
    if (g.isTransposedYX) return false; // y=x 전치 비함수 곡선 제외
    if (g.type === '1st_linear' && Array.isArray(g.handles) && g.handles.length >= 2) {
      if (Math.abs((g.handles[1].x || 0) - (g.handles[0].x || 0)) < 1e-4) {
        return false; // 수직선 x = c 제외
      }
    }
    return true;
  }

  function buildRemappedPiecewiseBundle(srcGraphs, rawBoundaries, rawFuncMap, rawInclusions, isPeriodic, stepY) {
    const allGraphs = Array.isArray(srcGraphs) ? srcGraphs : [];
    const pwGraphs = [];
    const origToPwIdx = new Map();
    allGraphs.forEach((g, origIdx) => {
      if (g && !g.isIndependent && isValidFunctionGraph(g)) {
        origToPwIdx.set(origIdx, pwGraphs.length);
        pwGraphs.push(g);
      }
    });
    if (pwGraphs.length === 0) return null;
    const boundaries = Array.isArray(rawBoundaries) ? [...rawBoundaries] : [];
    const srcMap = Array.isArray(rawFuncMap) ? rawFuncMap : [];
    const nOrig = allGraphs.length;
    const regionCount = boundaries.length + 1;
    const remappedFuncMap = [];
    for (let r = 0; r < regionCount; r++) {
      const rawIdx = (srcMap[r] !== undefined) ? srcMap[r] : (nOrig > 0 ? (r % nOrig) : -1);
      if (typeof rawIdx !== 'number' || rawIdx < 0) {
        remappedFuncMap.push(-1);
      } else if (origToPwIdx.has(rawIdx)) {
        remappedFuncMap.push(origToPwIdx.get(rawIdx));
      } else {
        remappedFuncMap.push(-1);
      }
    }
    const clonedPw = deepCloneJson(pwGraphs);
    if (typeof GraphMathEngine !== 'undefined' && typeof GraphMathEngine.ensureCompiledFunctions === 'function') {
      GraphMathEngine.ensureCompiledFunctions(clonedPw);
    }
    return {
      graphs: clonedPw,
      boundaries,
      funcMap: remappedFuncMap,
      inclusions: Array.isArray(rawInclusions) ? deepCloneJson(rawInclusions) : [],
      isPeriodic: Boolean(isPeriodic),
      stepY: typeof stepY === 'number' ? stepY : 0
    };
  }

  function evaluatePiecewiseBundleAt(bundle, mx) {
    if (!bundle || !Array.isArray(bundle.graphs) || bundle.graphs.length === 0) return NaN;
    const graphs = bundle.graphs;
    const boundaries = Array.isArray(bundle.boundaries) ? bundle.boundaries : [];
    const funcMap = Array.isArray(bundle.funcMap) ? bundle.funcMap : [];
    const inclusions = Array.isArray(bundle.inclusions) ? bundle.inclusions : [];
    let evalX = mx;
    let yOffset = 0;
    let regionIdx = 0;

    if (bundle.isPeriodic && boundaries.length >= 2) {
      const b0 = boundaries[0];
      const bLast = boundaries[boundaries.length - 1];
      const T = bLast - b0;
      if (T > 1e-4) {
        const stepY = typeof bundle.stepY === 'number' ? bundle.stepY : 0;
        const seamK = Math.round((mx - b0) / T);
        if (Math.abs(mx - (b0 + seamK * T)) <= 1e-7) {
          if (inclusions[0] === 'left') {
            evalX = bLast;
            regionIdx = boundaries.length - 1;
            yOffset = (seamK - 1) * stepY;
          } else {
            evalX = b0;
            regionIdx = 1;
            yOffset = seamK * stepY;
          }
        } else {
          const curCycleK = Math.floor((mx - b0) / T);
          evalX = mx - curCycleK * T;
          yOffset = curCycleK * stepY;
          regionIdx = 1;
          for (let i = 1; i < boundaries.length - 1; i++) {
            const inc = inclusions[i] === 'left' ? 'left' : 'right';
            const pass = (inc === 'left') ? (evalX > boundaries[i]) : (evalX >= boundaries[i]);
            if (pass) regionIdx = i + 1;
            else break;
          }
        }
      } else {
        for (let i = 0; i < boundaries.length; i++) {
          const inc = inclusions[i] === 'left' ? 'left' : 'right';
          const pass = (inc === 'left') ? (evalX > boundaries[i]) : (evalX >= boundaries[i]);
          if (pass) regionIdx = i + 1;
          else break;
        }
      }
    } else {
      for (let i = 0; i < boundaries.length; i++) {
        const inc = inclusions[i] === 'left' ? 'left' : 'right';
        const pass = (inc === 'left') ? (evalX > boundaries[i]) : (evalX >= boundaries[i]);
        if (pass) regionIdx = i + 1;
        else break;
      }
    }

    const gIdx = (funcMap[regionIdx] !== undefined)
      ? funcMap[regionIdx]
      : (graphs.length > 0 ? (regionIdx % graphs.length) : -1);
    if (typeof gIdx !== 'number' || gIdx < 0 || gIdx >= graphs.length) return NaN;
    const targetG = graphs[gIdx];
    if (!targetG || !isValidFunctionGraph(targetG)) return NaN;
    const rawY = GraphMathEngine.evaluatePipeline(targetG, evalX);
    if (typeof rawY !== 'number' || isNaN(rawY) || !isFinite(rawY)) return NaN;
    return rawY + yOffset;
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

  GraphApp.prototype.renderMathToolkitPanel = function () {
    const container = document.getElementById('toolkitDrawerGrid');
    if (!container) return;
    container.innerHTML = '';

    const tools = Array.isArray(this.mathToolkitRegistry) ? this.mathToolkitRegistry.filter(Boolean) : [];
    if (tools.length === 0) return;

    const chevronSvg = `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"/></svg>`;
    const defaultIconSvg = `<svg viewBox="0 0 24 20" class="mini-func-icon" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="2" width="7" height="7" rx="1.5"/><polygon points="17.5 2 21 9 14 9"/><circle cx="6.5" cy="15" r="3"/><path d="M13 16c1.5-4 3-4 4 0 1 2.8 2.2 1 3.2-2.5"/></svg>`;

    let currentGrid = null;
    let currentCols = 0;

    tools.forEach((tool, idx) => {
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

      const displayTitle = tool.drawerTitle || tool.title || '';
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'func-btn toolkit-tool-btn';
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
        if (!this.isDrawerCollapsed && typeof this.closeDrawer === 'function') {
          this.closeDrawer();
        }
        tool.open();
      };
      currentGrid.appendChild(btn);
    });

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

  // =========================================================================
  // 2. 현재 캔버스 그래프 후보 읽기전용 스캔
  //    - 판서 모드: 카드 1장당 가장 먼저 삽입된 대표 함수 1개씩 수집 (#1, #2, #3...)
  //    - 카드의 세로 가시 범위(Visible Y-Range)를 함께 반영하여 양끝 발산 잘림 방지
  // =========================================================================
  GraphApp.prototype.collectAvailableCanvasGraphs = function () {
    const candidates = [];
    const getFuncShortName = (g) => {
      if (!g) return '함수';
      const metaObj = (this.meta && this.meta[g.type]) || (typeof FUNC_METADATA !== 'undefined' && FUNC_METADATA[g.type]);
      let baseName = (metaObj && metaObj.name) ? metaObj.name : '함수';
      baseName = baseName.replace(/\s*\(.*?\)\s*/g, '').trim();
      const hasAbs = Boolean(g.isAbsolute || g.frozenAbsolute || (Array.isArray(g.transforms) && g.transforms.some(t => t && t.abs)));
      return hasAbs ? `|${baseName}|` : baseName;
    };

    const clampDomain = (xmin, xmax) => {
      let a = (typeof xmin === 'number' && isFinite(xmin)) ? xmin : -3.5;
      let b = (typeof xmax === 'number' && isFinite(xmax)) ? xmax : 3.5;
      if (b < a) { const tmp = a; a = b; b = tmp; }
      if (b - a < 0.8) {
        const mid = (a + b) * 0.5;
        a = mid - 1.5;
        b = mid + 1.5;
      }
      if (b - a > 40) {
        const mid = (a + b) * 0.5;
        a = mid - 20;
        b = mid + 20;
      }
      return {
        viewXMin: Number(a.toFixed(2)),
        viewXMax: Number(b.toFixed(2))
      };
    };

    // 카드/캔버스 가로폭 중 실제로 세로 화면(yMin~yMax) 안에 그래프가 그려진 알짜 정의역 추출
    const refineVisibleDomain = (rawXMin, rawXMax, rawYMin, rawYMax, evalFn, graphForHandles = null, pwBoundaries = null) => {
      const base = clampDomain(rawXMin, rawXMax);
      if (typeof rawYMin !== 'number' || typeof rawYMax !== 'number' || !isFinite(rawYMin) || !isFinite(rawYMax)) {
        return base;
      }
      const yLo = Math.min(rawYMin, rawYMax);
      const yHi = Math.max(rawYMin, rawYMax);
      const ySpan = Math.max(1.6, yHi - yLo);
      const yPad = ySpan * 0.14;

      const xLo = base.viewXMin;
      const xHi = base.viewXMax;
      const N = 260;
      let visMin = Infinity;
      let visMax = -Infinity;

      for (let i = 0; i <= N; i++) {
        const x = xLo + (i / N) * (xHi - xLo);
        const y = evalFn(x);
        if (typeof y === 'number' && isFinite(y) && y >= yLo - yPad && y <= yHi + yPad) {
          if (x < visMin) visMin = x;
          if (x > visMax) visMax = x;
        }
      }

      if (graphForHandles && Array.isArray(graphForHandles.handles) && typeof GraphMathEngine !== 'undefined') {
        graphForHandles.handles.forEach(h => {
          if (!h || h.hidden) return;
          if (graphForHandles.type === 'cos_1period' && Math.abs(h.x) > 4.5) return;
          const wp = GraphMathEngine.getHandleWorldPos(graphForHandles, h);
          if (isFinite(wp.x) && wp.x >= xLo && wp.x <= xHi) {
            if (wp.x < visMin) visMin = wp.x;
            if (wp.x > visMax) visMax = wp.x;
          }
        });
      }
      if (Array.isArray(pwBoundaries)) {
        pwBoundaries.forEach(bx => {
          if (typeof bx === 'number' && isFinite(bx) && bx >= xLo && bx <= xHi) {
            if (bx < visMin) visMin = bx;
            if (bx > visMax) visMax = bx;
          }
        });
      }

      if (!isFinite(visMin) || !isFinite(visMax) || visMax <= visMin) {
        return base;
      }
      const visSpan = Math.max(1.4, visMax - visMin);
      const padX = visSpan * 0.06;
      const finalMin = Math.max(xLo, visMin - padX);
      const finalMax = Math.min(xHi, visMax + padX);
      return clampDomain(finalMin, finalMax);
    };

    const collectSingleRepresentativeFromSnap = (snapRaw, prefixLabel, cardW, cardH, expandAllFunctions = false) => {
      if (!snapRaw || this._isToolkitCard(snapRaw) || !Array.isArray(snapRaw.graphs) || snapRaw.graphs.length === 0) return;
      const clonedSnap = deepCloneJson(snapRaw);
      if (!clonedSnap || !Array.isArray(clonedSnap.graphs)) return;

      if (typeof GraphMathEngine !== 'undefined' && typeof GraphMathEngine.ensureCompiledFunctions === 'function') {
        GraphMathEngine.ensureCompiledFunctions(clonedSnap.graphs);
      }

      let rawXMin = -4.0, rawXMax = 4.0;
      let rawYMin = -4.0, rawYMax = 4.0;
      if (typeof this._withPipCardGraphState === 'function' && cardW && cardH) {
        try {
          this._withPipCardGraphState(clonedSnap, cardW, cardH, () => {
            rawXMin = this.screenToMath(0, 0).x;
            rawXMax = this.screenToMath(cardW, 0).x;
            rawYMax = this.screenToMath(0, 0).y;
            rawYMin = this.screenToMath(0, cardH).y;
          });
        } catch (_) {
          const effSpanX = (clonedSnap.xSpan || 6.2) / (clonedSnap.zoomLevel || 1.0);
          const effSpanY = (clonedSnap.ySpan || 4.5) / (clonedSnap.zoomLevel || 1.0);
          rawXMin = -effSpanX;
          rawXMax = effSpanX;
          rawYMin = -effSpanY;
          rawYMax = effSpanY;
        }
      }

      // 1) 구간분할 카드인 경우: 비독립 조각들을 묶은 구간함수 1개를 대표 함수로 채택 (단일 카드 전개 시에는 독립 그래프도 함께 수집)
      if (clonedSnap.usePiecewise) {
        const indepGraphs = clonedSnap.graphs.filter(g => g && g.isIndependent && isValidFunctionGraph(g));
        const bundle = buildRemappedPiecewiseBundle(
          clonedSnap.graphs,
          clonedSnap.piecewiseBoundaries,
          clonedSnap.piecewiseFuncMap,
          clonedSnap.piecewiseInclusions,
          clonedSnap.isPiecewisePeriodic,
          clonedSnap.periodicStepY
        );
        if (bundle && bundle.graphs.length > 0) {
          const dom = refineVisibleDomain(
            rawXMin, rawXMax, rawYMin, rawYMax,
            (x) => evaluatePiecewiseBundleAt(bundle, x),
            null,
            bundle.boundaries
          );
          const pwLabelPrefix = (expandAllFunctions && indepGraphs.length > 0) ? '#1' : prefixLabel;
          candidates.push({
            id: `canvas_pw_${prefixLabel}`,
            kind: 'canvas_piecewise',
            label: `${pwLabelPrefix} 구간함수`,
            badgeColor: bundle.graphs[0].color || '#2563eb',
            graph: null,
            piecewiseBundle: bundle,
            viewXMin: dom.viewXMin,
            viewXMax: dom.viewXMax
          });
          if (expandAllFunctions && indepGraphs.length > 0) {
            indepGraphs.forEach((ig, idx) => {
              const gClone = deepCloneJson(ig);
              if (typeof GraphMathEngine !== 'undefined' && typeof GraphMathEngine.ensureCompiledFunctions === 'function') {
                GraphMathEngine.ensureCompiledFunctions([gClone]);
              }
              const iDom = refineVisibleDomain(
                rawXMin, rawXMax, rawYMin, rawYMax,
                (x) => GraphMathEngine.evaluatePipeline(gClone, x),
                gClone,
                null
              );
              const num = candidates.length + 1;
              candidates.push({
                id: `canvas_${prefixLabel}_ind_${idx}`,
                kind: 'canvas_graph',
                label: `#${num} ${getFuncShortName(gClone)}`,
                badgeColor: gClone.color || '#2563eb',
                graph: gClone,
                piecewiseBundle: null,
                viewXMin: iDom.viewXMin,
                viewXMax: iDom.viewXMax
              });
            });
          }
          return;
        }
      }

      // 2) 일반 그래프 카드: 카드가 2장 이상이면 대표 1개만 채택하고, 판서 모드에 카드가 1장뿐이면 내부 유효 함수들을 순서대로 전개
      const validGraphs = clonedSnap.graphs.filter(isValidFunctionGraph);
      if (validGraphs.length === 0) return;

      if (expandAllFunctions && validGraphs.length >= 2) {
        validGraphs.forEach((vg, idx) => {
          const gClone = deepCloneJson(vg);
          if (typeof GraphMathEngine !== 'undefined' && typeof GraphMathEngine.ensureCompiledFunctions === 'function') {
            GraphMathEngine.ensureCompiledFunctions([gClone]);
          }
          const dom = refineVisibleDomain(
            rawXMin, rawXMax, rawYMin, rawYMax,
            (x) => GraphMathEngine.evaluatePipeline(gClone, x),
            gClone,
            null
          );
          const num = candidates.length + 1;
          candidates.push({
            id: `canvas_${prefixLabel}_${idx}`,
            kind: 'canvas_graph',
            label: `#${num} ${getFuncShortName(gClone)}`,
            badgeColor: gClone.color || '#2563eb',
            graph: gClone,
            piecewiseBundle: null,
            viewXMin: dom.viewXMin,
            viewXMax: dom.viewXMax
          });
        });
        return;
      }

      const firstGraph = deepCloneJson(validGraphs[0]);
      if (typeof GraphMathEngine !== 'undefined' && typeof GraphMathEngine.ensureCompiledFunctions === 'function') {
        GraphMathEngine.ensureCompiledFunctions([firstGraph]);
      }
      const dom = refineVisibleDomain(
        rawXMin, rawXMax, rawYMin, rawYMax,
        (x) => GraphMathEngine.evaluatePipeline(firstGraph, x),
        firstGraph,
        null
      );
      candidates.push({
        id: `canvas_${prefixLabel}_0`,
        kind: 'canvas_graph',
        label: `${prefixLabel} ${getFuncShortName(firstGraph)}`,
        badgeColor: firstGraph.color || '#2563eb',
        graph: firstGraph,
        piecewiseBundle: null,
        viewXMin: dom.viewXMin,
        viewXMax: dom.viewXMax
      });
    };

    if (this.isGraphCovered) {
      // 판서 모드: 화면에 떠 있는 창모드(PiP) 그래프 카드 스캔 (카드가 1장뿐이고 내부에 함수가 2개 이상이면 자동 전개)
      const boardPipEntries = [];
      const primaryWidget = document.getElementById('graphCardWidget');
      if (this._hasPrimaryGraphCard && this.graphCardData && primaryWidget && primaryWidget.style.display !== 'none') {
        const snap1 = typeof this._getMutablePipCardSnapshot === 'function'
          ? this._getMutablePipCardSnapshot('primary')
          : null;
        if (snap1 && !this._isToolkitCard(snap1)) {
          const body1 = document.getElementById('graphCardBody');
          const cw1 = Math.max(160, Math.round(parseFloat(primaryWidget.style.width) || (body1 && body1.clientWidth) || 380));
          const ch1 = Math.max(120, Math.round((body1 && parseFloat(body1.style.height)) || cw1 * (this.graphCardAspect || 0.82)));
          boardPipEntries.push({ snap: snap1, tag: '#1', cw: cw1, ch: ch1 });
        }
      }
      if (Array.isArray(this.extraGraphCards)) {
        this.extraGraphCards.forEach((c, cIdx) => {
          if (!c || !c.el || c.el.style.display === 'none') return;
          const snapExtra = typeof this._getMutablePipCardSnapshot === 'function'
            ? this._getMutablePipCardSnapshot(c)
            : null;
          if (!snapExtra || this._isToolkitCard(snapExtra)) return;
          const titleEl = c.el.querySelector('.card-title-text');
          const cardTag = (titleEl && titleEl.textContent && titleEl.textContent.trim())
            ? titleEl.textContent.trim()
            : `#${c.caseIdx || (cIdx + 2)}`;
          const bodyEl = c.el.querySelector('.problem-card-body');
          const cw = Math.max(160, Math.round(parseFloat(c.el.style.width) || (bodyEl && bodyEl.clientWidth) || 380));
          const ch = Math.max(120, Math.round((bodyEl && parseFloat(bodyEl.style.height)) || cw * (c.aspect || 0.82)));
          boardPipEntries.push({ snap: snapExtra, tag: cardTag, cw, ch });
        });
      }
      const expandSingleCard = (boardPipEntries.length === 1);
      boardPipEntries.forEach((entry) => {
        collectSingleRepresentativeFromSnap(entry.snap, entry.tag, entry.cw, entry.ch, expandSingleCard);
      });
    } else if (Array.isArray(this.graphs) && this.graphs.length > 0) {
      // 전체화면 그래프 모드: 먼저 삽입된 순서대로 수집
      const sw = Math.max(320, this.screenWidth || window.innerWidth || 1440);
      const sh = Math.max(240, this.screenHeight || window.innerHeight || 900);
      const rawXMin = typeof this.screenToMath === 'function' ? this.screenToMath(0, 0).x : -5;
      const rawXMax = typeof this.screenToMath === 'function' ? this.screenToMath(sw, 0).x : 5;
      const rawYMax = typeof this.screenToMath === 'function' ? this.screenToMath(0, 0).y : 4;
      const rawYMin = typeof this.screenToMath === 'function' ? this.screenToMath(0, sh).y : -4;

      if (this.usePiecewise) {
        const bundle = buildRemappedPiecewiseBundle(
          this.graphs,
          this.piecewiseBoundaries,
          this.piecewiseFuncMap,
          this.piecewiseInclusions,
          this.isPiecewisePeriodic,
          this.periodicStepY
        );
        if (bundle && bundle.graphs.length > 0) {
          const dom = refineVisibleDomain(
            rawXMin, rawXMax, rawYMin, rawYMax,
            (x) => evaluatePiecewiseBundleAt(bundle, x),
            null,
            bundle.boundaries
          );
          candidates.push({
            id: 'canvas_full_pw',
            kind: 'canvas_piecewise',
            label: '#1 구간함수',
            badgeColor: bundle.graphs[0].color || '#2563eb',
            graph: null,
            piecewiseBundle: bundle,
            viewXMin: dom.viewXMin,
            viewXMax: dom.viewXMax
          });
        }
        const indepFull = this.graphs.filter(g => g && g.isIndependent && isValidFunctionGraph(g));
        indepFull.forEach((fg, idx) => {
          const gClone = deepCloneJson(fg);
          if (typeof GraphMathEngine !== 'undefined' && typeof GraphMathEngine.ensureCompiledFunctions === 'function') {
            GraphMathEngine.ensureCompiledFunctions([gClone]);
          }
          const dom = refineVisibleDomain(
            rawXMin, rawXMax, rawYMin, rawYMax,
            (x) => GraphMathEngine.evaluatePipeline(gClone, x),
            gClone,
            null
          );
          const num = candidates.length + 1;
          candidates.push({
            id: `canvas_full_ind_${idx}`,
            kind: 'canvas_graph',
            label: `#${num} ${getFuncShortName(gClone)}`,
            badgeColor: gClone.color || '#2563eb',
            graph: gClone,
            piecewiseBundle: null,
            viewXMin: dom.viewXMin,
            viewXMax: dom.viewXMax
          });
        });
      } else {
        const validFull = this.graphs.filter(isValidFunctionGraph);
        validFull.forEach((fg, idx) => {
          const gClone = deepCloneJson(fg);
          if (typeof GraphMathEngine !== 'undefined' && typeof GraphMathEngine.ensureCompiledFunctions === 'function') {
            GraphMathEngine.ensureCompiledFunctions([gClone]);
          }
          const dom = refineVisibleDomain(
            rawXMin, rawXMax, rawYMin, rawYMax,
            (x) => GraphMathEngine.evaluatePipeline(gClone, x),
            gClone,
            null
          );
          candidates.push({
            id: `canvas_full_${idx}`,
            kind: 'canvas_graph',
            label: `#${idx + 1} ${getFuncShortName(gClone)}`,
            badgeColor: gClone.color || '#2563eb',
            graph: gClone,
            piecewiseBundle: null,
            viewXMin: dom.viewXMin,
            viewXMax: dom.viewXMax
          });
        });
      }
    }

    return candidates;
  };

  // =========================================================================
  // 3. 100% 개형 조작형 N축 합성함수 스튜디오
  // =========================================================================
  GraphApp.prototype.initNAxisStudioModal = function () {
    this.initMathToolkitHub();

    const modal = document.getElementById('modalNAxisStudio');
    if (modal && modal.dataset) {
      modal.dataset.toolkitReplayModal = 'n_axis_composite';
    }
    const btnRail = document.getElementById('btnRailNAxis');
    const btnQuick = document.getElementById('btnQuickNAxis');
    const btnClose = document.getElementById('btnCloseNAxisStudio');
    const btnArchive = document.getElementById('btnNAxisArchiveToBoard');
    const canvas = document.getElementById('nAxisStudioCanvas');
    if (!modal || !canvas) return;

    const ctx = canvas.getContext('2d');
    const LOGICAL_W = 1140;
    const LOGICAL_H = 680;
    const midX = 560;
    const midY = 340;

    // 각 사분면 여백 상수 (제목 및 축 화살표·라벨 잘림 0px 보장)
    const TOP_QUAD_PAD_TOP = 44;
    const TOP_QUAD_PAD_BOT = 36;
    const BOT_QUAD_PAD_TOP = 46;
    const BOT_QUAD_PAD_BOT = 40;
    const LEFT_QUAD_PAD_X = 48;
    const RIGHT_QUAD_PAD_X = 48;

    let xMin = -3.0, xMax = 3.0;
    let tMin = -3.5, tMax = 3.5;
    let yMin = -4.2, yMax = 4.2;
    let currentX = 0.0;
    let isAutoPlaying = false;
    let playSpeed = 1.0;
    let autoPlayAnimId = null;

    const sliderX = document.getElementById('sliderNAxisX');
    const lblCurX = document.getElementById('lblNAxisCurX');
    const dispX = document.getElementById('dispNAxisX');
    const dispT = document.getElementById('dispNAxisT');
    const dispY = document.getElementById('dispNAxisY');
    const btnAutoPlay = document.getElementById('btnNAxisAutoPlay');
    const btnAutoFit = document.getElementById('btnNAxisAutoFit');
    const btnSwap = document.getElementById('btnNAxisSwap');

    const lblActiveG = document.getElementById('lblNAxisActiveG');
    const lblActiveF = document.getElementById('lblNAxisActiveF');
    const chipsContainerG = document.getElementById('nAxisChipsG');
    const chipsContainerF = document.getElementById('nAxisChipsF');

    let availableCanvasCandidates = [];

    function makeEmergencyFallbackSlot(label = '함수') {
      const g = makeFallbackGraphObj();
      if (typeof GraphMathEngine !== 'undefined' && typeof GraphMathEngine.ensureCompiledFunctions === 'function') {
        GraphMathEngine.ensureCompiledFunctions([g]);
      }
      return {
        kind: 'canvas_graph',
        sourceId: 'fallback_slot',
        presetKey: null,
        label,
        graph: g,
        piecewiseBundle: null,
        legacyExpr: null,
        _compiledFn: null,
        outScale: 1.0,
        outShift: 0.0,
        invertOut: false,
        absOut: false,
        viewXMin: -3.0,
        viewXMax: 3.0
      };
    }

    function makeSlotFromCanvasCandidate(cand) {
      if (!cand) return makeEmergencyFallbackSlot();
      const clonedG = cand.graph ? deepCloneJson(cand.graph) : null;
      if (clonedG && typeof GraphMathEngine !== 'undefined' && typeof GraphMathEngine.ensureCompiledFunctions === 'function') {
        GraphMathEngine.ensureCompiledFunctions([clonedG]);
      }
      const clonedPw = cand.piecewiseBundle ? deepCloneJson(cand.piecewiseBundle) : null;
      if (clonedPw && Array.isArray(clonedPw.graphs) && typeof GraphMathEngine !== 'undefined' && typeof GraphMathEngine.ensureCompiledFunctions === 'function') {
        GraphMathEngine.ensureCompiledFunctions(clonedPw.graphs);
      }
      return {
        kind: cand.kind || 'canvas_graph',
        sourceId: cand.id,
        presetKey: null,
        label: cand.label || '캔버스 함수',
        graph: clonedG,
        piecewiseBundle: clonedPw,
        legacyExpr: null,
        _compiledFn: null,
        outScale: 1.0,
        outShift: 0.0,
        invertOut: false,
        absOut: false,
        viewXMin: typeof cand.viewXMin === 'number' ? cand.viewXMin : -3.5,
        viewXMax: typeof cand.viewXMax === 'number' ? cand.viewXMax : 3.5
      };
    }

    function cloneSlot(slot) {
      const raw = deepCloneJson({
        kind: slot.kind,
        sourceId: slot.sourceId,
        presetKey: slot.presetKey || null,
        label: slot.label,
        graph: slot.graph,
        piecewiseBundle: slot.piecewiseBundle,
        legacyExpr: slot.legacyExpr || null,
        outScale: typeof slot.outScale === 'number' ? slot.outScale : 1.0,
        outShift: typeof slot.outShift === 'number' ? slot.outShift : 0.0,
        invertOut: Boolean(slot.invertOut),
        absOut: Boolean(slot.absOut),
        viewXMin: typeof slot.viewXMin === 'number' ? slot.viewXMin : -3.2,
        viewXMax: typeof slot.viewXMax === 'number' ? slot.viewXMax : 3.2
      });
      return rehydrateSlot(raw);
    }

    function rehydrateSlot(raw) {
      if (!raw || typeof raw !== 'object') return makeEmergencyFallbackSlot();
      if (raw.graph && typeof GraphMathEngine !== 'undefined' && typeof GraphMathEngine.ensureCompiledFunctions === 'function') {
        GraphMathEngine.ensureCompiledFunctions([raw.graph]);
      }
      if (raw.piecewiseBundle && Array.isArray(raw.piecewiseBundle.graphs) && typeof GraphMathEngine !== 'undefined' && typeof GraphMathEngine.ensureCompiledFunctions === 'function') {
        GraphMathEngine.ensureCompiledFunctions(raw.piecewiseBundle.graphs);
      }
      if (raw.kind === 'legacy_expr' && typeof raw.legacyExpr === 'string') {
        raw._compiledFn = compileLegacyExprSafe(raw.legacyExpr);
      } else {
        raw._compiledFn = null;
      }
      if (!raw.graph && !raw.piecewiseBundle && typeof raw._compiledFn !== 'function') {
        raw.graph = makeFallbackGraphObj();
      }
      if (typeof raw.outScale !== 'number' || !isFinite(raw.outScale)) raw.outScale = 1.0;
      if (typeof raw.outShift !== 'number' || !isFinite(raw.outShift)) raw.outShift = 0.0;
      raw.invertOut = Boolean(raw.invertOut);
      raw.absOut = Boolean(raw.absOut);
      return raw;
    }

    let slotG = makeEmergencyFallbackSlot('#1 속함수');
    let slotF = makeEmergencyFallbackSlot('#2 겉함수');

    let outerCriticalFeatures = []; // [{ t, y, label, kind }]
    let criticalSnapPoints = [];    // [{ x, label }]
    let activeSnapLabel = null;
    let activeGuideSnapInfo = null;

    // --- 슬롯 평가 파이프라인 ---
    function evalSlotRaw(slot, u) {
      if (!slot || !isFinite(u)) return NaN;
      if (slot.kind === 'canvas_piecewise' && slot.piecewiseBundle) {
        return evaluatePiecewiseBundleAt(slot.piecewiseBundle, u);
      }
      if (slot.kind === 'legacy_expr' && typeof slot._compiledFn === 'function') {
        return slot._compiledFn(u);
      }
      if (slot.graph && typeof GraphMathEngine !== 'undefined') {
        return GraphMathEngine.evaluatePipeline(slot.graph, u);
      }
      return NaN;
    }

    function evalSlot(slot, u) {
      let v = evalSlotRaw(slot, u);
      if (typeof v !== 'number' || isNaN(v) || !isFinite(v)) return NaN;
      v = v * (slot.outScale ?? 1.0) + (slot.outShift ?? 0.0);
      if (slot.invertOut) v = -v;
      if (slot.absOut) v = Math.abs(v);
      return v;
    }

    function evalG(x) { return evalSlot(slotG, x); }
    function evalF(t) { return isFinite(t) ? evalSlot(slotF, t) : NaN; }
    function evalComp(x) {
      const t = evalG(x);
      return isFinite(t) ? evalF(t) : NaN;
    }

    // --- 화면 좌표 <-> 수학 좌표 변환 ---
    function toScreenT(t) {
      const w = midX - LEFT_QUAD_PAD_X * 2;
      return LEFT_QUAD_PAD_X + ((t - tMin) / Math.max(1e-6, tMax - tMin)) * w;
    }
    function fromScreenT(sx) {
      const w = midX - LEFT_QUAD_PAD_X * 2;
      return tMin + ((sx - LEFT_QUAD_PAD_X) / Math.max(1, w)) * (tMax - tMin);
    }

    function toScreenY(y) {
      const h = midY - TOP_QUAD_PAD_TOP - TOP_QUAD_PAD_BOT;
      return TOP_QUAD_PAD_TOP + ((yMax - y) / Math.max(1e-6, yMax - yMin)) * h;
    }
    function fromScreenY(sy) {
      const h = midY - TOP_QUAD_PAD_TOP - TOP_QUAD_PAD_BOT;
      return yMax - ((sy - TOP_QUAD_PAD_TOP) / Math.max(1, h)) * (yMax - yMin);
    }

    function toScreenLeftX(x) {
      const h = (LOGICAL_H - midY) - BOT_QUAD_PAD_TOP - BOT_QUAD_PAD_BOT;
      return midY + BOT_QUAD_PAD_TOP + ((x - xMin) / Math.max(1e-6, xMax - xMin)) * h;
    }
    function fromScreenLeftX(sy) {
      const h = (LOGICAL_H - midY) - BOT_QUAD_PAD_TOP - BOT_QUAD_PAD_BOT;
      return xMin + ((sy - (midY + BOT_QUAD_PAD_TOP)) / Math.max(1, h)) * (xMax - xMin);
    }

    function toScreenRightX(x) {
      const startX = midX + RIGHT_QUAD_PAD_X;
      const w = (LOGICAL_W - midX) - RIGHT_QUAD_PAD_X * 2;
      return startX + ((x - xMin) / Math.max(1e-6, xMax - xMin)) * w;
    }

    // --- 슬롯이 직접 네이티브 핸들 조작 가능한지 여부 ---
    function canUseNativeHandles(slot) {
      if (!slot || !slot.graph || (slot.kind !== 'preset' && slot.kind !== 'canvas_graph')) return false;
      const g = slot.graph;
      if (!Array.isArray(g.handles) || g.handles.length === 0) return false;
      if (g.type === 'general_expr') return false;
      if (slot.absOut || slot.invertOut) return false;
      if (Math.abs((slot.outScale ?? 1.0) - 1.0) > 1e-4 || Math.abs(slot.outShift ?? 0.0) > 1e-4) return false;
      if (g.isFrozen || g.frozenAbsolute || (Array.isArray(g.transforms) && g.transforms.length > 0)) return false;
      if (g.isAbsolute && (g.type !== '1st_linear' || g.frozenInvertH || g.frozenInvertV)) return false;
      return true;
    }

    // --- 겉함수 f(t)의 극점·첨점·구간경계 세로 보조선 후보 추출 ---
    function computeOuterCriticalFeatures() {
      const feats = [];
      const addFeat = (tVal, label, kind = 'ext') => {
        if (!isFinite(tVal) || tVal < tMin - 1e-3 || tVal > tMax + 1e-3) return;
        const yVal = evalF(tVal);
        if (!isFinite(yVal) && kind !== 'boundary') return;
        const dup = feats.find(f => Math.abs(f.t - tVal) < Math.max(0.05, (tMax - tMin) * 0.028));
        if (!dup) {
          feats.push({ t: Number(tVal.toFixed(4)), y: isFinite(yVal) ? yVal : 0, label, kind });
        }
      };

      if (canUseNativeHandles(slotF) && slotF.graph) {
        const g = slotF.graph;
        if (g.type === '1st_linear') {
          if (g.isAbsolute && g.handles.length >= 2) {
            const dx = g.handles[1].x - g.handles[0].x;
            const dy = g.handles[1].y - g.handles[0].y;
            if (Math.abs(dx) >= 1e-4 && Math.abs(dy / dx) >= 1e-4) {
              const ox = (g.freezeOffset && typeof g.freezeOffset.x === 'number') ? g.freezeOffset.x : 0;
              const vx = g.handles[0].x - (g.handles[0].y / (dy / dx)) + ox;
              addFeat(vx, '꺾인점', 'vertex');
            }
          }
        } else {
          g.handles.forEach(h => {
            if (!h || h.hidden) return;
            if (h.type === 'max' || h.type === 'min' || h.type === 'vertex' || h.type === 'inflection') {
              const wp = GraphMathEngine.getHandleWorldPos(g, h);
              if (isFinite(wp.x)) {
                addFeat(wp.x, h.name || '특징점', h.type);
              }
            }
          });
        }
      }

      if (slotF.kind === 'canvas_piecewise' && slotF.piecewiseBundle && Array.isArray(slotF.piecewiseBundle.boundaries)) {
        slotF.piecewiseBundle.boundaries.forEach(b => {
          addFeat(b, '구간경계', 'boundary');
        });
      }

      const N = 360;
      const dt = (tMax - tMin) / N;
      for (let i = 1; i < N; i++) {
        const t0 = tMin + (i - 1) * dt;
        const t1 = tMin + i * dt;
        const t2 = tMin + (i + 1) * dt;
        const y0 = evalF(t0), y1 = evalF(t1), y2 = evalF(t2);
        if (!isFinite(y0) || !isFinite(y1) || !isFinite(y2)) continue;
        const d1 = y1 - y0;
        const d2 = y2 - y1;
        if ((d1 > 1e-6 && d2 < -1e-6) || (d1 < -1e-6 && d2 > 1e-6)) {
          const denom = (y0 - 2 * y1 + y2);
          let tPeak = t1;
          if (Math.abs(denom) > 1e-9) {
            const offset = 0.5 * (y0 - y2) / denom;
            if (Math.abs(offset) <= 1.0) tPeak = t1 + offset * dt;
          }
          addFeat(tPeak, d1 > 0 ? '극대' : '극소', 'ext');
        }
      }

      feats.sort((a, b) => a.t - b.t);
      outerCriticalFeatures = feats;
    }

    // --- 슬라이더·레이저 스크러빙용 입력 x 특징점 자석 스냅 계산 ---
    function computeCriticalSnapPoints() {
      computeOuterCriticalFeatures();
      const pts = [];
      if (0 >= xMin && 0 <= xMax) {
        pts.push({ x: 0, label: 'x = 0' });
      }
      const N = 320;
      const dx = (xMax - xMin) / N;
      const fCritT = outerCriticalFeatures.map(f => f.t);
      if (!fCritT.some(v => Math.abs(v) < 1e-3) && 0 >= tMin && 0 <= tMax) {
        fCritT.push(0);
      }

      for (let i = 1; i < N; i++) {
        const x0 = xMin + (i - 1) * dx;
        const x1 = xMin + i * dx;
        const x2 = xMin + (i + 1) * dx;
        const t0 = evalG(x0), t1 = evalG(x1), t2 = evalG(x2);
        if (!isFinite(t0) || !isFinite(t1) || !isFinite(t2)) continue;

        const d1 = t1 - t0, d2 = t2 - t1;
        if ((d1 > 1e-5 && d2 < -1e-5) || (d1 < -1e-5 && d2 > 1e-5)) {
          const denom = (t0 - 2 * t1 + t2);
          let xExt = x1;
          if (Math.abs(denom) > 1e-9) {
            const off = 0.5 * (t0 - t2) / denom;
            if (Math.abs(off) <= 1.0) xExt = x1 + off * dx;
          }
          pts.push({ x: Number(xExt.toFixed(3)), label: '속함수 극점' });
        }

        for (const ct of fCritT) {
          if ((t0 - ct) * (t1 - ct) <= 0 && Math.abs(t1 - t0) > 1e-6) {
            const ratio = (ct - t0) / (t1 - t0);
            const crossX = x0 + ratio * dx;
            const lbl = Math.abs(ct) < 1e-3 ? 'g(x) = 0' : '겉함수 극점선 도달';
            pts.push({ x: Number(crossX.toFixed(3)), label: lbl });
          }
        }
      }

      const unique = [];
      const minGap = (xMax - xMin) * 0.022;
      for (const p of pts) {
        if (!unique.some(u => Math.abs(u.x - p.x) < minGap)) {
          unique.push(p);
        }
      }
      criticalSnapPoints = unique;
    }

    function applyCriticalSnap(rawX) {
      const snapTol = (xMax - xMin) * 0.016;
      for (const cp of criticalSnapPoints) {
        if (Math.abs(rawX - cp.x) <= snapTol) {
          activeSnapLabel = cp.label;
          return cp.x;
        }
      }
      activeSnapLabel = null;
      return rawX;
    }

    let staticStudioDirty = true;
    const invalidateStaticStudioCache = () => {
      staticStudioDirty = true;
    };

    // --- 스마트 시야 맞춤 (속함수 치역 전 구간 + 겉함수 주요 극점 + 합성함수 치역 잘림 0px 수용!) ---
    function autoFitRange(syncDomainFromSlotG = false) {
      if (syncDomainFromSlotG && typeof slotG.viewXMin === 'number' && typeof slotG.viewXMax === 'number' && slotG.viewXMax > slotG.viewXMin + 0.4) {
        xMin = slotG.viewXMin;
        xMax = slotG.viewXMax;
      }
      if (sliderX) {
        sliderX.min = xMin;
        sliderX.max = xMax;
        sliderX.step = Number(((xMax - xMin) / 600).toFixed(4)) || 0.01;
      }

      const n = 240;
      const gRangeVals = [];
      for (let i = 0; i <= n; i++) {
        const x = xMin + (i / n) * (xMax - xMin);
        const t = evalG(x);
        if (isFinite(t) && Math.abs(t) < 40) gRangeVals.push(t);
      }

      const tCandidates = [...gRangeVals];
      if (slotF && slotF.graph && Array.isArray(slotF.graph.handles)) {
        slotF.graph.handles.forEach(h => {
          if (!h || h.hidden) return;
          if (slotF.graph.type === 'cos_1period' && Math.abs(h.x) > 4.5) return;
          const wp = GraphMathEngine.getHandleWorldPos(slotF.graph, h);
          if (isFinite(wp.x) && Math.abs(wp.x) < 25) tCandidates.push(wp.x);
        });
      } else if (slotF && typeof slotF.viewXMin === 'number' && typeof slotF.viewXMax === 'number') {
        tCandidates.push(slotF.viewXMin * 0.85, slotF.viewXMax * 0.85);
      }

      if (tCandidates.length > 0) {
        tCandidates.sort((a, b) => a - b);
        const isRationalG = Boolean(slotG && slotG.graph && slotG.graph.type && slotG.graph.type.startsWith('rational'));
        const loIdx = isRationalG ? Math.floor(tCandidates.length * 0.03) : 0;
        const hiIdx = isRationalG ? Math.min(tCandidates.length - 1, Math.ceil(tCandidates.length * 0.97)) : (tCandidates.length - 1);
        const minT = tCandidates[loIdx];
        const maxT = tCandidates[hiIdx];
        const spanT = Math.max(2.0, maxT - minT);
        tMin = Number((minT - spanT * 0.16).toFixed(2));
        tMax = Number((maxT + spanT * 0.16).toFixed(2));
        if (tMin > -0.8) tMin = -1.2;
        if (tMax < 0.8) tMax = 1.2;
      } else {
        tMin = -3.5;
        tMax = 3.5;
      }

      const yVals = [];
      // 1) 최종 합성함수 y = f(g(x)) 전 구간 포함 (우상단 상·하단 잘림 방지)
      for (let i = 0; i <= n; i++) {
        const x = xMin + (i / n) * (xMax - xMin);
        const y = evalComp(x);
        if (isFinite(y) && Math.abs(y) < 80) yVals.push(y);
      }
      // 2) 겉함수 핵심 정의역(여백 제외한 본체 구간) 및 핸들 y값 포함
      const coreTMin = tMin + (tMax - tMin) * 0.10;
      const coreTMax = tMax - (tMax - tMin) * 0.10;
      for (let i = 0; i <= n; i++) {
        const t = coreTMin + (i / n) * (coreTMax - coreTMin);
        const y = evalF(t);
        if (isFinite(y) && Math.abs(y) < 80) yVals.push(y);
      }
      if (slotF && slotF.graph && Array.isArray(slotF.graph.handles)) {
        slotF.graph.handles.forEach(h => {
          if (!h || h.hidden) return;
          const wp = GraphMathEngine.getHandleWorldPos(slotF.graph, h);
          if (isFinite(wp.y) && Math.abs(wp.y) < 60) yVals.push(wp.y);
        });
      }

      if (yVals.length > 0) {
        yVals.sort((a, b) => a - b);
        const isRationalF = Boolean(slotF && slotF.graph && slotF.graph.type && slotF.graph.type.startsWith('rational'));
        const loIdx = isRationalF ? Math.floor(yVals.length * 0.03) : 0;
        const hiIdx = isRationalF ? Math.min(yVals.length - 1, Math.ceil(yVals.length * 0.97)) : (yVals.length - 1);
        const minY = yVals[loIdx];
        const maxY = yVals[hiIdx];
        const spanY = Math.max(2.0, maxY - minY);
        yMin = Number((minY - spanY * 0.18).toFixed(2));
        yMax = Number((maxY + spanY * 0.18).toFixed(2));
        if (yMin > -0.8) yMin = -1.2;
        if (yMax < 0.8) yMax = 1.2;
      } else {
        yMin = -4.2;
        yMax = 4.2;
      }

      currentX = Math.max(xMin, Math.min(xMax, currentX));
      if (sliderX) sliderX.value = currentX;
      computeCriticalSnapPoints();
      invalidateStaticStudioCache();
    }

    // --- 각 슬롯(겉함수 F / 속함수 G)의 화면 조작 핸들 목록 생성 ---
    function getInteractiveHandlesForSlot(slot, role) {
      const uMin = role === 'F' ? tMin : xMin;
      const uMax = role === 'F' ? tMax : xMax;
      const vMin = role === 'F' ? yMin : tMin;
      const vMax = role === 'F' ? yMax : tMax;

      const project = (u, v) => {
        if (role === 'F') {
          return { sx: toScreenT(u), sy: toScreenY(v) };
        }
        return { sx: toScreenT(v), sy: toScreenLeftX(u) };
      };

      const isInsideQuad = (sx, sy) => {
        if (role === 'F') {
          return sx >= 16 && sx <= midX - 16 && sy >= 16 && sy <= midY - 16;
        }
        return sx >= 16 && sx <= midX - 16 && sy >= midY + 18 && sy <= LOGICAL_H - 18;
      };

      const list = [];

      if (canUseNativeHandles(slot)) {
        const g = slot.graph;
        if (g.type === '1st_linear' && g.isAbsolute) {
          if (g.handles.length >= 2) {
            const dx = g.handles[1].x - g.handles[0].x;
            const dy = g.handles[1].y - g.handles[0].y;
            if (Math.abs(dx) >= 1e-4 && Math.abs(dy / dx) >= 1e-4) {
              const m = dy / dx;
              const ox = (g.freezeOffset && typeof g.freezeOffset.x === 'number') ? g.freezeOffset.x : 0;
              const oy = (g.freezeOffset && typeof g.freezeOffset.y === 'number') ? g.freezeOffset.y : 0;
              const vx = g.handles[0].x - (g.handles[0].y / m) + ox;
              const vy = oy;
              let armU = g.handles[1].x + ox;
              if (Math.abs(armU - vx) < 0.25) {
                const armDelta = (uMax - vx >= vx - uMin)
                  ? Math.min(1.5, Math.max(0.5, (uMax - vx) * 0.45))
                  : -Math.min(1.5, Math.max(0.5, (vx - uMin) * 0.45));
                armU = vx + armDelta;
              }
              const armV = Math.abs(m * (armU - vx)) + vy;
              const p0 = project(vx, vy);
              if (isInsideQuad(p0.sx, p0.sy)) {
                list.push({
                  slotRole: role,
                  mode: 'vline_vertex',
                  idx: 0,
                  u: vx,
                  v: vy,
                  armU,
                  sx: p0.sx,
                  sy: p0.sy,
                  name: '꺾인점'
                });
              }
              const p1 = project(armU, armV);
              if (isInsideQuad(p1.sx, p1.sy)) {
                list.push({
                  slotRole: role,
                  mode: 'vline_arm',
                  idx: 1,
                  u: armU,
                  v: armV,
                  vertexU: vx,
                  vertexV: vy,
                  sx: p1.sx,
                  sy: p1.sy,
                  name: '기울기'
                });
              }
              if (list.length > 0) return list;
            }
          }
        } else {
          g.handles.forEach((h, idx) => {
            if (!h || h.hidden) return;
            const wp = GraphMathEngine.getHandleWorldPos(g, h);
            const sc = project(wp.x, wp.y);
            if (isInsideQuad(sc.sx, sc.sy)) {
              list.push({
                slotRole: role,
                mode: 'native',
                idx,
                u: wp.x,
                v: wp.y,
                sx: sc.sx,
                sy: sc.sy,
                name: h.name || '조절점'
              });
            }
          });

          if (g.type === 'cos_1period' && g.handles.length >= 2 && !list.some(item => item.idx === 1)) {
            const wp0 = GraphMathEngine.getHandleWorldPos(g, g.handles[0]);
            const ox = (g.freezeOffset && typeof g.freezeOffset.x === 'number') ? g.freezeOffset.x : 0;
            const oy = (g.freezeOffset && typeof g.freezeOffset.y === 'number') ? g.freezeOffset.y : 0;
            const peakU = wp0.x;
            const peakV = g.handles[1].y + oy;
            const scPeak = project(peakU, peakV);
            if (isInsideQuad(scPeak.sx, scPeak.sy)) {
              list.push({
                slotRole: role,
                mode: 'cos_peak',
                idx: 1,
                u: peakU,
                v: peakV,
                sx: scPeak.sx,
                sy: scPeak.sy,
                name: '진폭 조절',
                extraOx: ox,
                extraOy: oy
              });
            }
          }

          if (list.length > 0) return list;
        }
      }

      const M = 240;
      let maxU = (uMin + uMax) * 0.5, maxV = -Infinity;
      let minU = (uMin + uMax) * 0.5, minV = Infinity;
      let maxRaw = -Infinity, minRaw = Infinity;

      for (let i = 0; i <= M; i++) {
        const u = uMin + (i / M) * (uMax - uMin);
        const v = evalSlot(slot, u);
        if (!isFinite(v) || v < vMin - (vMax - vMin) * 0.5 || v > vMax + (vMax - vMin) * 0.5) continue;
        if (v > maxV) { maxV = v; maxU = u; }
        if (v < minV) { minV = v; minU = u; }

        let baseVal = evalSlotRaw(slot, u);
        if (isFinite(baseVal)) {
          if (slot.invertOut) baseVal = -baseVal;
          if (slot.absOut) baseVal = Math.abs(baseVal);
          if (baseVal > maxRaw) maxRaw = baseVal;
          if (baseVal < minRaw) minRaw = baseVal;
        }
      }

      if (isFinite(maxV) && isFinite(minV)) {
        const pMax = project(maxU, maxV);
        if (isInsideQuad(pMax.sx, pMax.sy)) {
          list.push({
            slotRole: role,
            mode: 'env_max',
            idx: 0,
            u: maxU,
            v: maxV,
            sx: pMax.sx,
            sy: pMax.sy,
            name: '최댓값 조절',
            anchorMinV: minV,
            rawMin: minRaw,
            rawMax: maxRaw
          });
        }
        if (Math.abs(maxV - minV) > 0.15) {
          const pMin = project(minU, minV);
          if (isInsideQuad(pMin.sx, pMin.sy)) {
            list.push({
              slotRole: role,
              mode: 'env_min',
              idx: 1,
              u: minU,
              v: minV,
              sx: pMin.sx,
              sy: pMin.sy,
              name: '최솟값 조절',
              anchorMaxV: maxV,
              rawMin: minRaw,
              rawMax: maxRaw
            });
          }
        }
      }
      return list;
    }

    // --- 핸들 드래그 시 자석 스냅 & 슬롯 파라미터 실시간 반영 ---
    function applyHandleDragMove(dragState, mx, my, altKey) {
      const role = dragState.slotRole;
      const slot = role === 'F' ? slotF : slotG;
      activeGuideSnapInfo = null;

      let targetU, targetV;
      if (role === 'F') {
        const clampedSx = Math.max(22, Math.min(midX - 22, mx));
        const clampedSy = Math.max(24, Math.min(midY - 22, my));
        targetU = fromScreenT(clampedSx);
        targetV = fromScreenY(clampedSy);

        if (!altKey) {
          const snapTolT = Math.abs(fromScreenT(10) - fromScreenT(0));
          const snapTolY = Math.abs(fromScreenY(0) - fromScreenY(9));
          if (Math.abs(targetU) <= snapTolT) {
            targetU = 0;
            activeGuideSnapInfo = { quad: 'F', axis: 't', val: 0, label: 't = 0 축 일치' };
          }
          if (Math.abs(targetV) <= snapTolY) {
            targetV = 0;
            activeGuideSnapInfo = { quad: 'F', axis: 'y', val: 0, label: 'x축(y=0) 접함' };
          }
        }
      } else {
        const clampedSx = Math.max(22, Math.min(midX - 22, mx));
        const clampedSy = Math.max(midY + 26, Math.min(LOGICAL_H - 22, my));
        targetV = fromScreenT(clampedSx);
        targetU = fromScreenLeftX(clampedSy);

        if (!altKey) {
          const snapTolT = Math.abs(fromScreenT(11) - fromScreenT(0));
          const snapTolX = Math.abs(fromScreenLeftX(midY + 55) - fromScreenLeftX(midY + 46));

          let bestFeat = null;
          let bestDiff = snapTolT;
          for (const feat of outerCriticalFeatures) {
            const d = Math.abs(targetV - feat.t);
            if (d <= bestDiff) {
              bestDiff = d;
              bestFeat = feat;
            }
          }
          if (bestFeat) {
            targetV = bestFeat.t;
            activeGuideSnapInfo = {
              quad: 'G',
              axis: 't',
              val: bestFeat.t,
              label: `겉함수 ${bestFeat.label}선 일치 (t = ${bestFeat.t.toFixed(2)})`
            };
          } else if (Math.abs(targetV) <= snapTolT * 0.85) {
            targetV = 0;
            activeGuideSnapInfo = { quad: 'G', axis: 't', val: 0, label: 't = 0 축 일치' };
          }

          if (Math.abs(targetU) <= snapTolX) {
            targetU = 0;
          }
        }
      }

      if (dragState.mode === 'native' && slot.graph) {
        const g = slot.graph;
        let baseU = GraphMathEngine.worldXToBaseX(g, targetU);
        const fzOy = (g.freezeOffset && typeof g.freezeOffset.y === 'number') ? g.freezeOffset.y : 0;
        let baseV = targetV - fzOy;
        if (g.frozenInvertV) baseV = -baseV;
        if (g.type === '1st_linear' && dragState.idx === 1 && g.handles[0]) {
          let dxLin = baseU - g.handles[0].x;
          if (Math.abs(dxLin) < 0.25) dxLin = dxLin >= 0 ? 0.25 : -0.25;
          baseU = g.handles[0].x + dxLin;
          GraphMathEngine.dragHandle(g.handles, g.type, dragState.idx, baseU, baseV, true, false);
        } else {
          GraphMathEngine.dragHandle(g.handles, g.type, dragState.idx, baseU, baseV, Boolean(altKey), false);
        }
      } else if (dragState.mode === 'cos_peak' && slot.graph && slot.graph.handles[1]) {
        const oy = dragState.extraOy || 0;
        slot.graph.handles[1].y = targetV - oy;
      } else if (dragState.mode === 'vline_vertex' && slot.graph) {
        const g = slot.graph;
        const dxRaw = g.handles[1].x - g.handles[0].x;
        const dyRaw = g.handles[1].y - g.handles[0].y;
        const absSlope = (Math.abs(dxRaw) >= 1e-4) ? Math.max(0.05, Math.abs(dyRaw / dxRaw)) : 1.0;
        const armDiff = (typeof dragState.armU === 'number' && typeof dragState.u === 'number')
          ? (dragState.armU - dragState.u)
          : (dxRaw >= 0 ? 1 : -1);
        const armSign = armDiff < 0 ? -1 : 1;
        const armStep = Math.max(0.5, Math.abs(armDiff));
        g.handles[0].x = 0;
        g.handles[0].y = 0;
        g.handles[1].x = armSign * armStep;
        g.handles[1].y = absSlope * armStep;
        g.freezeOffset = { x: targetU, y: targetV };
      } else if (dragState.mode === 'vline_arm' && slot.graph) {
        const g = slot.graph;
        const ox = (g.freezeOffset && typeof g.freezeOffset.x === 'number') ? g.freezeOffset.x : 0;
        const oy = (g.freezeOffset && typeof g.freezeOffset.y === 'number') ? g.freezeOffset.y : 0;
        const vU = (typeof dragState.vertexU === 'number') ? dragState.vertexU : ox;
        const vV = (typeof dragState.vertexV === 'number') ? dragState.vertexV : oy;
        let dx = targetU - vU;
        if (Math.abs(dx) < 0.25) dx = dx >= 0 ? 0.25 : -0.25;
        const dy = Math.max(0.15, targetV - vV);
        g.handles[0].x = 0;
        g.handles[0].y = 0;
        g.handles[1].x = dx;
        g.handles[1].y = dy;
        g.freezeOffset = { x: vU, y: vV };
      } else if (dragState.mode === 'env_max' || dragState.mode === 'env_min') {
        const rMin = dragState.rawMin;
        const rMax = dragState.rawMax;
        if (isFinite(rMin) && isFinite(rMax) && (rMax - rMin) > 1e-4 && !slot.absOut && !slot.invertOut) {
          if (dragState.mode === 'env_max') {
            const fixedMin = dragState.anchorMinV;
            const newMax = Math.max(fixedMin + 0.25, targetV);
            const scale = (newMax - fixedMin) / (rMax - rMin);
            const shift = fixedMin - scale * rMin;
            slot.outScale = Math.max(0.05, Math.min(20, scale));
            slot.outShift = Math.max(-30, Math.min(30, shift));
          } else {
            const fixedMax = dragState.anchorMaxV;
            const newMin = Math.min(fixedMax - 0.25, targetV);
            const scale = (fixedMax - newMin) / (rMax - rMin);
            const shift = newMin - scale * rMin;
            slot.outScale = Math.max(0.05, Math.min(20, scale));
            slot.outShift = Math.max(-30, Math.min(30, shift));
          }
        } else {
          const deltaV = targetV - dragState.initV;
          slot.outShift = (dragState.initOutShift || 0) + deltaV;
        }
      }

      if (role === 'F') {
        computeOuterCriticalFeatures();
      }
      invalidateStaticStudioCache();
    }

    // --- 불연속 안전 곡선 드로잉 ---
    function drawSafeCurveOnCtx(targetCtx, points, maxJumpPx = 240) {
      targetCtx.beginPath();
      let started = false;
      let prevSx = 0, prevSy = 0;
      for (let i = 0; i < points.length; i++) {
        const pt = points[i];
        if (!pt || !isFinite(pt.sx) || !isFinite(pt.sy)) {
          started = false;
          continue;
        }
        if (started && Math.hypot(pt.sx - prevSx, pt.sy - prevSy) > maxJumpPx) {
          started = false;
        }
        if (!started) {
          targetCtx.moveTo(pt.sx, pt.sy);
          started = true;
        } else {
          targetCtx.lineTo(pt.sx, pt.sy);
        }
        prevSx = pt.sx;
        prevSy = pt.sy;
      }
      targetCtx.stroke();
    }

    function drawArrowHeadOnCtx(targetCtx, x, y, dirX, dirY, size, color) {
      targetCtx.save();
      targetCtx.fillStyle = color;
      targetCtx.translate(x, y);
      targetCtx.rotate(Math.atan2(dirY, dirX));
      targetCtx.beginPath();
      targetCtx.moveTo(0, 0);
      targetCtx.lineTo(-size, -size * 0.55);
      targetCtx.lineTo(-size * 0.78, 0);
      targetCtx.lineTo(-size, size * 0.55);
      targetCtx.closePath();
      targetCtx.fill();
      targetCtx.restore();
    }

    function getSlotDisplayTitle(slot) {
      if (!slot) return '함수';
      let name = slot.label || '함수';
      if (slot.invertOut) name = `-${name}`;
      if (slot.absOut) name = `|${name}|`;
      return name;
    }

    let hoveredHandleInfo = null;
    let draggingHandleState = null;
    let isScrubbingCanvas = false;
    let isSliderDragging = false;

    // --- 정적 배경 오프스크린 캐시 & 무할당(Zero-Allocation) TypedArray 버퍼 ---
    const CURVE_STEPS = 480;
    const COMP_STEPS = 560;
    const bufSx = new Float32Array(CURVE_STEPS + 1);
    const bufSy = new Float32Array(CURVE_STEPS + 1);
    const bufValid = new Uint8Array(CURVE_STEPS + 1);
    const compSx = new Float32Array(COMP_STEPS + 1);
    const compSy = new Float32Array(COMP_STEPS + 1);
    const compValid = new Uint8Array(COMP_STEPS + 1);
    const staticBgCanvas = document.createElement('canvas');
    const staticBgCtx = staticBgCanvas.getContext('2d');
    let lastStaticCacheKey = '';
    let lastRenderedLblCurX = '';

    function drawSafeTypedCurveOnCtx(targetCtx, sxArr, syArr, validArr, count, maxJumpPx = 240, tipValid = false, tipSx = 0, tipSy = 0) {
      targetCtx.beginPath();
      let started = false;
      let prevSx = 0, prevSy = 0;
      for (let i = 0; i < count; i++) {
        if (!validArr[i]) {
          started = false;
          continue;
        }
        const sx = sxArr[i];
        const sy = syArr[i];
        if (started && Math.hypot(sx - prevSx, sy - prevSy) > maxJumpPx) {
          started = false;
        }
        if (!started) {
          targetCtx.moveTo(sx, sy);
          started = true;
        } else {
          targetCtx.lineTo(sx, sy);
        }
        prevSx = sx;
        prevSy = sy;
      }
      if (tipValid) {
        if (started && Math.hypot(tipSx - prevSx, tipSy - prevSy) <= maxJumpPx) {
          targetCtx.lineTo(tipSx, tipSy);
        } else {
          targetCtx.moveTo(tipSx, tipSy);
        }
      }
      targetCtx.stroke();
    }

    function drawQuadrantMathHeader(targetCtx, mathExpr, subRoleText, lx, ly, mathColor, pal) {
      targetCtx.save();
      targetCtx.textAlign = 'left';
      targetCtx.textBaseline = 'alphabetic';
      targetCtx.font = 'italic 700 14.8px "STIX Two Text", "Times New Roman", Georgia, serif';
      targetCtx.fillStyle = mathColor;
      targetCtx.fillText(mathExpr, lx, ly);
      if (subRoleText) {
        const mw = targetCtx.measureText(mathExpr).width;
        targetCtx.font = '500 11.2px Pretendard, system-ui, -apple-system, sans-serif';
        targetCtx.fillStyle = pal.textMuted;
        targetCtx.fillText(subRoleText, lx + mw + 8, ly - 0.5);
      }
      targetCtx.restore();
    }

    const getNAxisCanvasDpr = () => (
      typeof this._getToolkitCanvasRenderDpr === 'function'
        ? this._getToolkitCanvasRenderDpr(LOGICAL_W, LOGICAL_H, 1, 3.2)
        : Math.min(2.5, Math.max(2.0, window.devicePixelRatio || 2.0))
    );

    // --- 메인 4분할 스튜디오 렌더링 (오프스크린 정적 레이어 캐싱 적용: 자동 순항 <0.5ms/frame) ---
    function renderStudio() {
      if (!modal.classList.contains('show')) return;

      const dpr = getNAxisCanvasDpr();
      const targetBufW = Math.max(2, Math.round(LOGICAL_W * dpr));
      const targetBufH = Math.max(2, Math.round(LOGICAL_H * dpr));
      const effDprX = targetBufW / LOGICAL_W;
      const effDprY = targetBufH / LOGICAL_H;
      if (canvas.width !== targetBufW || canvas.height !== targetBufH) {
        canvas.width = targetBufW;
        canvas.height = targetBufH;
        staticStudioDirty = true;
      }

      const isLight = document.body.classList.contains('theme-light');
      const pal = isLight ? {
        bg: '#ffffff',
        leftMaterialBg: '#f8fafc',
        divider: '#e2e8f0',
        axis: '#cbd5e1',
        axisArrow: '#94a3b8',
        outerColor: '#c74440',
        innerColor: '#0d9488',
        compColor: '#0f172a',
        compGhost: 'rgba(15, 23, 42, 0.13)',
        guideLine: 'rgba(148, 163, 184, 0.22)',
        guideLineSnap: '#c74440',
        laserStroke: 'rgba(15, 23, 42, 0.36)',
        laserArrow: 'rgba(15, 23, 42, 0.52)',
        laserDropStroke: 'rgba(148, 163, 184, 0.36)',
        footDot: '#94a3b8',
        outerHalo: 'rgba(199, 68, 64, 0.15)',
        innerHalo: 'rgba(13, 148, 136, 0.15)',
        snapBg: 'rgba(255, 255, 255, 0.96)',
        snapBorder: '#cbd5e1',
        snapText: '#0f172a',
        textMain: '#0f172a',
        textMuted: '#64748b',
        dotStroke: '#ffffff',
        handleFill: '#ffffff'
      } : {
        bg: '#0b1120',
        leftMaterialBg: '#080d1a',
        divider: 'rgba(148, 163, 184, 0.14)',
        axis: 'rgba(148, 163, 184, 0.32)',
        axisArrow: '#64748b',
        outerColor: '#f07167',
        innerColor: '#2dd4bf',
        compColor: '#f8fafc',
        compGhost: 'rgba(248, 250, 252, 0.16)',
        guideLine: 'rgba(148, 163, 184, 0.15)',
        guideLineSnap: '#f07167',
        laserStroke: 'rgba(226, 232, 240, 0.42)',
        laserArrow: 'rgba(226, 232, 240, 0.62)',
        laserDropStroke: 'rgba(148, 163, 184, 0.28)',
        footDot: '#64748b',
        outerHalo: 'rgba(240, 113, 103, 0.18)',
        innerHalo: 'rgba(45, 212, 191, 0.18)',
        snapBg: 'rgba(15, 23, 42, 0.95)',
        snapBorder: 'rgba(203, 213, 225, 0.35)',
        snapText: '#f8fafc',
        textMain: '#f8fafc',
        textMuted: '#94a3b8',
        dotStroke: '#0f172a',
        handleFill: '#0f172a'
      };

      const topOriginY = Math.max(TOP_QUAD_PAD_TOP - 4, Math.min(midY - TOP_QUAD_PAD_BOT + 4, toScreenY(0)));
      const topOriginX = Math.max(LEFT_QUAD_PAD_X - 6, Math.min(midX - LEFT_QUAD_PAD_X + 6, toScreenT(0)));
      const botOriginX = topOriginX;
      const botOriginY = Math.max(midY + BOT_QUAD_PAD_TOP - 4, Math.min(LOGICAL_H - BOT_QUAD_PAD_BOT + 4, toScreenLeftX(0)));
      const rOriginX = Math.max(midX + RIGHT_QUAD_PAD_X - 6, Math.min(LOGICAL_W - RIGHT_QUAD_PAD_X + 6, toScreenRightX(0)));
      const rOriginY = topOriginY;

      const snapGuideKey = activeGuideSnapInfo ? `${activeGuideSnapInfo.quad}_${activeGuideSnapInfo.axis}_${activeGuideSnapInfo.val}` : '';
      const staticCacheKey = `${targetBufW}x${targetBufH}|${isLight ? 1 : 0}|${isAutoPlaying ? 1 : 0}|${xMin},${xMax},${tMin},${tMax},${yMin},${yMax}|${snapGuideKey}`;

      if (staticStudioDirty || staticCacheKey !== lastStaticCacheKey) {
        if (staticBgCanvas.width !== targetBufW || staticBgCanvas.height !== targetBufH) {
          staticBgCanvas.width = targetBufW;
          staticBgCanvas.height = targetBufH;
        }
        const sctx = staticBgCtx;
        sctx.save();
        sctx.setTransform(effDprX, 0, 0, effDprY, 0, 0);
        sctx.fillStyle = pal.bg;
        sctx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);

        // 좌측 재료 사분면(겉함수 · 속함수) 미세 톤 분리로 점선 없이도 정돈된 공간감 형성
        if (pal.leftMaterialBg !== pal.bg) {
          sctx.fillStyle = pal.leftMaterialBg;
          sctx.fillRect(0, 0, midX, LOGICAL_H);
        }

        // 4분할 정밀 1px 헤어라인 실선 구분선 (점선 노이즈 제거)
        sctx.strokeStyle = pal.divider;
        sctx.lineWidth = 1.0;
        sctx.beginPath();
        sctx.moveTo(midX, 0);
        sctx.lineTo(midX, LOGICAL_H);
        sctx.moveTo(0, midY);
        sctx.lineTo(LOGICAL_W, midY);
        sctx.stroke();

        // 좌상단 겉함수 극점/첨점 세로 매칭 보조선 (평소엔 극세 무채색 실선, 스냅 시에만 강조)
        for (const feat of outerCriticalFeatures) {
          const gx = toScreenT(feat.t);
          if (gx < 20 || gx > midX - 20) continue;
          const isSnappedHere = Boolean(
            activeGuideSnapInfo &&
            activeGuideSnapInfo.axis === 't' &&
            Math.abs(activeGuideSnapInfo.val - feat.t) < 1e-3
          );
          sctx.save();
          sctx.strokeStyle = isSnappedHere ? pal.guideLineSnap : pal.guideLine;
          sctx.lineWidth = isSnappedHere ? 1.75 : 1.0;
          if (isSnappedHere) sctx.setLineDash([4, 3]);
          const startSy = isFinite(feat.y) ? Math.max(22, Math.min(midY - 14, toScreenY(feat.y))) : 36;
          sctx.beginPath();
          sctx.moveTo(gx, startSy);
          sctx.lineTo(gx, LOGICAL_H - 22);
          sctx.stroke();
          sctx.restore();
        }

        // 1. 좌상단 (Quadrant 1): 겉함수 y = f(t)
        sctx.save();
        sctx.beginPath();
        sctx.rect(10, 35, midX - 20, midY - 43);
        sctx.clip();

        sctx.strokeStyle = pal.axis;
        sctx.lineWidth = 1.2;
        sctx.beginPath();
        sctx.moveTo(toScreenT(tMin) - 8, topOriginY);
        sctx.lineTo(toScreenT(tMax) + 12, topOriginY);
        sctx.moveTo(topOriginX, toScreenY(yMin) + 8);
        sctx.lineTo(topOriginX, toScreenY(yMax) - 8);
        sctx.stroke();
        drawArrowHeadOnCtx(sctx, toScreenT(tMax) + 14, topOriginY, 1, 0, 6.0, pal.axisArrow);
        drawArrowHeadOnCtx(sctx, topOriginX, toScreenY(yMax) - 10, 0, -1, 6.0, pal.axisArrow);

        for (let i = 0; i <= CURVE_STEPS; i++) {
          const t = tMin + (i / CURVE_STEPS) * (tMax - tMin);
          const y = evalF(t);
          if (isFinite(y)) {
            bufSx[i] = toScreenT(t);
            bufSy[i] = toScreenY(y);
            bufValid[i] = 1;
          } else {
            bufValid[i] = 0;
          }
        }
        sctx.strokeStyle = pal.outerColor;
        sctx.lineWidth = 2.45;
        sctx.lineJoin = 'round';
        sctx.lineCap = 'round';
        drawSafeTypedCurveOnCtx(sctx, bufSx, bufSy, bufValid, CURVE_STEPS + 1);
        sctx.restore();

        drawQuadrantMathHeader(sctx, 'y = f(t)', '겉함수', 18, 25, pal.outerColor, pal);
        sctx.font = 'italic 600 12.5px "STIX Two Text", "Times New Roman", serif';
        sctx.fillStyle = pal.textMuted;
        sctx.fillText('t', toScreenT(tMax) + 5, topOriginY + 15);
        sctx.fillText('y', topOriginX + 7, Math.max(41, toScreenY(yMax) - 2));

        // 2. 좌하단 (Quadrant 2): 90° 회전 속함수 t = g(x)
        sctx.save();
        sctx.beginPath();
        sctx.rect(10, midY + 35, midX - 20, LOGICAL_H - midY - 43);
        sctx.clip();

        sctx.strokeStyle = pal.axis;
        sctx.lineWidth = 1.2;
        sctx.beginPath();
        sctx.moveTo(toScreenT(tMin) - 8, botOriginY);
        sctx.lineTo(toScreenT(tMax) + 12, botOriginY);
        sctx.moveTo(botOriginX, toScreenLeftX(xMin) - 8);
        sctx.lineTo(botOriginX, toScreenLeftX(xMax) + 12);
        sctx.stroke();
        drawArrowHeadOnCtx(sctx, toScreenT(tMax) + 14, botOriginY, 1, 0, 6.0, pal.axisArrow);
        drawArrowHeadOnCtx(sctx, botOriginX, toScreenLeftX(xMax) + 14, 0, 1, 6.0, pal.axisArrow);

        for (let i = 0; i <= CURVE_STEPS; i++) {
          const x = xMin + (i / CURVE_STEPS) * (xMax - xMin);
          const t = evalG(x);
          if (isFinite(t)) {
            bufSx[i] = toScreenT(t);
            bufSy[i] = toScreenLeftX(x);
            bufValid[i] = 1;
          } else {
            bufValid[i] = 0;
          }
        }
        sctx.strokeStyle = pal.innerColor;
        sctx.lineWidth = 2.45;
        sctx.lineJoin = 'round';
        sctx.lineCap = 'round';
        drawSafeTypedCurveOnCtx(sctx, bufSx, bufSy, bufValid, CURVE_STEPS + 1);
        sctx.restore();

        drawQuadrantMathHeader(sctx, 't = g(x)', '속함수 (90° 회전)', 18, midY + 25, pal.innerColor, pal);
        sctx.font = 'italic 600 12.5px "STIX Two Text", "Times New Roman", serif';
        sctx.fillStyle = pal.textMuted;
        sctx.fillText('t', toScreenT(tMax) + 5, botOriginY + 15);
        sctx.fillText('x', botOriginX + 7, Math.min(LOGICAL_H - 9, toScreenLeftX(xMax) + 15));

        // 3. 우상단 (Quadrant 3): 최종 합성함수 y = f(g(x))
        sctx.save();
        sctx.beginPath();
        sctx.rect(midX + 10, 35, LOGICAL_W - midX - 20, midY - 43);
        sctx.clip();

        sctx.strokeStyle = pal.axis;
        sctx.lineWidth = 1.2;
        sctx.beginPath();
        sctx.moveTo(toScreenRightX(xMin) - 8, rOriginY);
        sctx.lineTo(toScreenRightX(xMax) + 12, rOriginY);
        sctx.moveTo(rOriginX, toScreenY(yMin) + 8);
        sctx.lineTo(rOriginX, toScreenY(yMax) - 8);
        sctx.stroke();
        drawArrowHeadOnCtx(sctx, toScreenRightX(xMax) + 14, rOriginY, 1, 0, 6.0, pal.axisArrow);
        drawArrowHeadOnCtx(sctx, rOriginX, toScreenY(yMax) - 10, 0, -1, 6.0, pal.axisArrow);

        for (let i = 0; i <= COMP_STEPS; i++) {
          const x = xMin + (i / COMP_STEPS) * (xMax - xMin);
          const y = evalComp(x);
          if (isFinite(y)) {
            compSx[i] = toScreenRightX(x);
            compSy[i] = toScreenY(y);
            compValid[i] = 1;
          } else {
            compValid[i] = 0;
          }
        }

        sctx.lineJoin = 'round';
        sctx.lineCap = 'round';
        sctx.strokeStyle = isAutoPlaying ? pal.compGhost : pal.compColor;
        sctx.lineWidth = isAutoPlaying ? 2.0 : 3.0;
        drawSafeTypedCurveOnCtx(sctx, compSx, compSy, compValid, COMP_STEPS + 1);
        sctx.restore();

        drawQuadrantMathHeader(sctx, 'y = f(g(x))', '합성함수', midX + 18, 25, pal.compColor, pal);
        sctx.font = 'italic 600 12.5px "STIX Two Text", "Times New Roman", serif';
        sctx.fillStyle = pal.textMuted;
        sctx.fillText('x', toScreenRightX(xMax) + 5, rOriginY + 15);
        sctx.fillText('y', rOriginX + 7, Math.max(41, toScreenY(yMax) - 2));

        sctx.restore();
        staticStudioDirty = false;
        lastStaticCacheKey = staticCacheKey;
      }

      // ====================================================================
      // 동적 레이어 합성 (정적 배경 1회 drawImage + 실시간 추적선·노드만 초고속 드로잉)
      // ====================================================================
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.drawImage(staticBgCanvas, 0, 0);
      ctx.setTransform(effDprX, 0, 0, effDprY, 0, 0);

      const tVal = evalG(currentX);
      const yVal = evalF(tVal);

      if (isAutoPlaying) {
        const spanX = Math.max(1e-6, xMax - xMin);
        const ratio = Math.max(0, Math.min(1, (currentX - xMin) / spanX));
        const cutoffCount = Math.min(COMP_STEPS + 1, Math.floor(ratio * COMP_STEPS) + 1);
        const tipOk = isFinite(yVal);
        const tipSx = tipOk ? toScreenRightX(currentX) : 0;
        const tipSy = tipOk ? toScreenY(yVal) : 0;

        ctx.save();
        ctx.beginPath();
        ctx.rect(midX + 10, 35, LOGICAL_W - midX - 20, midY - 43);
        ctx.clip();
        ctx.strokeStyle = pal.compColor;
        ctx.lineWidth = 3.1;
        ctx.lineJoin = 'round';
        ctx.lineCap = 'round';
        drawSafeTypedCurveOnCtx(ctx, compSx, compSy, compValid, cutoffCount, 240, tipOk, tipSx, tipSy);
        ctx.restore();
      }

      // 4. 1:1 직교 추적선 & 이동 점 렌더링 (실선 흐름선 + 진행 화살촉 + 정밀 노드)
      if (isFinite(tVal) && isFinite(yVal) && !draggingHandleState) {
        const sxT = toScreenT(tVal);
        const syLeftX = toScreenLeftX(currentX);
        const syTopY = toScreenY(yVal);
        const sxRightX = toScreenRightX(currentX);

        ctx.save();
        ctx.beginPath();
        ctx.rect(8, 35, LOGICAL_W - 16, LOGICAL_H - 43);
        ctx.clip();

        // 축 수선의 발 보조선 (미세 점선으로 힘을 빼서 주 흐름선 강조)
        ctx.setLineDash([2.5, 3]);
        ctx.lineWidth = 1.15;
        ctx.strokeStyle = pal.laserDropStroke;
        ctx.beginPath();
        ctx.moveTo(botOriginX, syLeftX);
        ctx.lineTo(sxT, syLeftX);
        ctx.moveTo(sxRightX, syTopY);
        ctx.lineTo(sxRightX, rOriginY);
        ctx.stroke();
        ctx.setLineDash([]);

        // 핵심 함수간 발사 투영선: 속함수 g(x) ──▲──> 겉함수 f(t) ──▶──> 최종 f(g(x))
        ctx.strokeStyle = pal.laserStroke;
        ctx.lineWidth = 1.45;
        ctx.lineJoin = 'round';
        ctx.beginPath();
        ctx.moveTo(sxT, syLeftX);
        ctx.lineTo(sxT, syTopY);
        ctx.lineTo(sxRightX, syTopY);
        ctx.stroke();

        // 시선 흐름 안내용 마이크로 화살촉 (선분이 충분히 길 때만 깔끔하게 표기)
        if (Math.abs(syLeftX - syTopY) > 46) {
          const arrowY = (syLeftX > midY + 12 && syTopY < midY - 12) ? midY : (syLeftX + syTopY) * 0.5;
          drawArrowHeadOnCtx(ctx, sxT, arrowY, 0, syTopY < syLeftX ? -1 : 1, 5.4, pal.laserArrow);
        }
        if (Math.abs(sxRightX - sxT) > 46) {
          const arrowX = (sxT < midX - 12 && sxRightX > midX + 12) ? midX : (sxT + sxRightX) * 0.5;
          drawArrowHeadOnCtx(ctx, arrowX, syTopY, sxRightX >= sxT ? 1 : -1, 0, 5.4, pal.laserArrow);
        }

        const drawTrackDot = (px, py, color, r = 4.8, ringW = 1.7) => {
          ctx.beginPath();
          ctx.arc(px, py, r, 0, Math.PI * 2);
          ctx.fillStyle = color;
          ctx.fill();
          if (ringW > 0) {
            ctx.lineWidth = ringW;
            ctx.strokeStyle = pal.dotStroke;
            ctx.stroke();
          }
        };

        drawTrackDot(botOriginX, syLeftX, pal.footDot, 2.5, 0);
        drawTrackDot(sxRightX, rOriginY, pal.footDot, 2.5, 0);
        drawTrackDot(sxT, syLeftX, pal.innerColor, 4.6, 1.7);
        drawTrackDot(sxT, syTopY, pal.outerColor, 4.6, 1.7);
        drawTrackDot(sxRightX, syTopY, pal.compColor, 5.4, 2.0);

        if (activeSnapLabel) {
          const badgeText = `${activeSnapLabel}  (x = ${currentX.toFixed(2)})`;
          ctx.font = '600 11px Pretendard, system-ui, sans-serif';
          const tw = ctx.measureText(badgeText).width;
          const bw = tw + 16;
          const bh = 22;
          const bx = Math.max(midX + 14, Math.min(LOGICAL_W - bw - 14, sxRightX - bw / 2));
          const by = Math.max(38, Math.min(midY - bh - 10, syTopY - 30));
          ctx.fillStyle = pal.snapBg;
          ctx.strokeStyle = pal.snapBorder;
          ctx.lineWidth = 1.1;
          ctx.beginPath();
          ctx.roundRect(bx, by, bw, bh, 6);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = pal.snapText;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(badgeText, bx + bw / 2, by + bh / 2 + 0.5);
          ctx.textAlign = 'left';
          ctx.textBaseline = 'alphabetic';
        }
        ctx.restore();
      }

      // 5. 개형 직접 조작 핸들 렌더링 (평소엔 3.8px 은은한 점, 호버/드래그 시 확대, 재생·스크러빙 중엔 숨김)
      const shouldShowHandles = Boolean(draggingHandleState || (!isAutoPlaying && !isScrubbingCanvas && !isSliderDragging));
      if (shouldShowHandles) {
        const handlesF = getInteractiveHandlesForSlot(slotF, 'F');
        const handlesG = getInteractiveHandlesForSlot(slotG, 'G');
        const allHandles = [...handlesF, ...handlesG];

        allHandles.forEach(h => {
          const isDraggingThis = Boolean(
            draggingHandleState &&
            draggingHandleState.slotRole === h.slotRole &&
            draggingHandleState.idx === h.idx &&
            draggingHandleState.mode === h.mode
          );
          const isHoveredThis = Boolean(
            !draggingHandleState &&
            hoveredHandleInfo &&
            hoveredHandleInfo.slotRole === h.slotRole &&
            hoveredHandleInfo.idx === h.idx &&
            hoveredHandleInfo.mode === h.mode
          );
          const strokeCol = h.slotRole === 'F' ? pal.outerColor : pal.innerColor;
          const isActiveH = isDraggingThis || isHoveredThis;
          const rad = isDraggingThis ? 6.8 : (isHoveredThis ? 6.0 : 3.8);

          ctx.save();
          if (isActiveH) {
            ctx.beginPath();
            ctx.arc(h.sx, h.sy, rad + 4.5, 0, Math.PI * 2);
            ctx.fillStyle = h.slotRole === 'F' ? pal.outerHalo : pal.innerHalo;
            ctx.fill();
          } else {
            ctx.globalAlpha = 0.78;
          }
          ctx.beginPath();
          ctx.arc(h.sx, h.sy, rad, 0, Math.PI * 2);
          ctx.fillStyle = isDraggingThis ? strokeCol : pal.handleFill;
          ctx.fill();
          ctx.lineWidth = isActiveH ? 2.1 : 1.65;
          ctx.strokeStyle = strokeCol;
          ctx.stroke();
          ctx.globalAlpha = 1.0;

          if (isActiveH) {
            const tip = h.name || '조절점';
            ctx.font = '600 11px Pretendard, system-ui, sans-serif';
            const tw = ctx.measureText(tip).width + 12;
            const bx = Math.max(14, Math.min(midX - tw - 14, h.sx - tw / 2));
            const by = Math.max(14, h.sy - 26);
            ctx.fillStyle = 'rgba(15, 23, 42, 0.90)';
            ctx.beginPath();
            ctx.roundRect(bx, by, tw, 19, 5);
            ctx.fill();
            ctx.fillStyle = '#ffffff';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(tip, bx + tw / 2, by + 9.5);
          }
          ctx.restore();
        });

        if (draggingHandleState && activeGuideSnapInfo) {
          ctx.save();
          const msg = activeGuideSnapInfo.label;
          ctx.font = '600 11.5px Pretendard, system-ui, sans-serif';
          const tw = ctx.measureText(msg).width + 20;
          const bx = Math.max(18, Math.min(midX - tw - 18, (midX - tw) / 2));
          const by = activeGuideSnapInfo.quad === 'G' ? (midY + 38) : (midY - 32);
          ctx.fillStyle = pal.snapBg;
          ctx.strokeStyle = pal.snapBorder;
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.roundRect(bx, by, tw, 23, 6);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = pal.snapText;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(msg, bx + tw / 2, by + 11.5);
          ctx.restore();
        }
      }

      ctx.restore();

      const snapSuffix = activeSnapLabel ? ` (${activeSnapLabel})` : '';
      const nextCurXText = `x = ${currentX.toFixed(2)}${snapSuffix}`;
      if (lblCurX && nextCurXText !== lastRenderedLblCurX) {
        lblCurX.textContent = nextCurXText;
        lastRenderedLblCurX = nextCurXText;
      }
      if (!isAutoPlaying) {
        if (dispX) { dispX.style.color = pal.innerColor; dispX.textContent = currentX.toFixed(2); }
        if (dispT) { dispT.style.color = pal.textMuted; dispT.textContent = isFinite(tVal) ? tVal.toFixed(2) : '-'; }
        if (dispY) { dispY.style.color = pal.compColor; dispY.textContent = isFinite(yVal) ? yVal.toFixed(2) : '-'; }
      }
    }

    // --- [캔버스 삽입 & Ctrl+C 클립보드 추출 공용]: 깨끗한 3개 그래프(겉함수 · 90° 속함수 · 합성함수) + 좌표축 판서용 다이어그램 렌더링 ---
    const renderCompositeThreeGraphBoardCardDataUrl = (stateOverride = null, opts = null) => {
      const forceLightPrint = Boolean(opts && opts.forceLightPrint);
      const skipDataUrl = Boolean(opts && opts.skipDataUrl);
      const hasOverride = Boolean(stateOverride && typeof stateOverride === 'object' && stateOverride.slotG && stateOverride.slotF);

      const useSlotG = hasOverride ? rehydrateSlot(deepCloneJson(stateOverride.slotG)) : slotG;
      const useSlotF = hasOverride ? rehydrateSlot(deepCloneJson(stateOverride.slotF)) : slotF;
      const lxMin = (hasOverride && typeof stateOverride.xMin === 'number' && typeof stateOverride.xMax === 'number' && stateOverride.xMax > stateOverride.xMin) ? stateOverride.xMin : xMin;
      const lxMax = (hasOverride && typeof stateOverride.xMin === 'number' && typeof stateOverride.xMax === 'number' && stateOverride.xMax > stateOverride.xMin) ? stateOverride.xMax : xMax;
      const ltMin = (hasOverride && typeof stateOverride.tMin === 'number' && typeof stateOverride.tMax === 'number' && stateOverride.tMax > stateOverride.tMin) ? stateOverride.tMin : tMin;
      const ltMax = (hasOverride && typeof stateOverride.tMin === 'number' && typeof stateOverride.tMax === 'number' && stateOverride.tMax > stateOverride.tMin) ? stateOverride.tMax : tMax;
      const lyMin = (hasOverride && typeof stateOverride.yMin === 'number' && typeof stateOverride.yMax === 'number' && stateOverride.yMax > stateOverride.yMin) ? stateOverride.yMin : yMin;
      const lyMax = (hasOverride && typeof stateOverride.yMin === 'number' && typeof stateOverride.yMax === 'number' && stateOverride.yMax > stateOverride.yMin) ? stateOverride.yMax : yMax;
      const lEvalG = (x) => evalSlot(useSlotG, x);
      const lEvalF = (t) => isFinite(t) ? evalSlot(useSlotF, t) : NaN;
      const lEvalComp = (x) => {
        const t = lEvalG(x);
        return isFinite(t) ? lEvalF(t) : NaN;
      };

      const cardW = 1040;
      const cardH = 740;
      const cMidX = 520;
      const cMidY = 370;
      const dpr = 2;

      const directCtx = (opts && opts.targetCtx) ? opts.targetCtx : null;
      const directW = (directCtx && typeof opts.targetW === 'number' && opts.targetW > 2) ? opts.targetW : cardW;
      const directH = (directCtx && typeof opts.targetH === 'number' && opts.targetH > 2) ? opts.targetH : cardH;

      let offCv = null;
      let octx = directCtx;
      if (!directCtx) {
        offCv = document.createElement('canvas');
        offCv.width = cardW * dpr;
        offCv.height = cardH * dpr;
        octx = offCv.getContext('2d');
      }
      if (!octx) {
        return { dataUrl: '', offCanvas: null, aspect: cardH / cardW, rendered: false };
      }

      const curTheme = (this.canvasThemes && this.canvasThemes[this.currentThemeKey]) || null;
      const isLight = forceLightPrint ? true : (curTheme ? (curTheme.isLight !== false) : document.body.classList.contains('theme-light'));
      const isMono = Boolean(this.isMonochromeMode);

      const bgCol = (forceLightPrint || isMono) ? '#ffffff' : ((curTheme && curTheme.bg) ? curTheme.bg : (isLight ? '#ffffff' : '#0f1e19'));
      const dividerCol = isMono ? 'rgba(15, 23, 42, 0.14)' : (isLight ? 'rgba(148, 163, 184, 0.30)' : 'rgba(148, 163, 184, 0.18)');
      const axisCol = isMono ? '#0f172a' : (isLight ? '#1e293b' : 'rgba(248, 250, 252, 0.85)');
      const outerCol = isMono ? '#0f172a' : (isLight ? '#c74440' : '#f07167');
      const innerCol = isMono ? '#0f172a' : (isLight ? '#0d9488' : '#2dd4bf');
      const compCol = isMono ? '#0f172a' : (isLight ? '#0f172a' : '#f8fafc');

      const padX = 54;
      const padTop = 56;
      const padBot = 50;

      // 1:1 정밀 축 정렬 매핑 함수 (직선 도구로 수직·수평선 판서 시 오차 0.000px)
      const cMapT = (t) => padX + ((t - ltMin) / Math.max(1e-6, ltMax - ltMin)) * (cMidX - padX * 2);
      const cMapY = (y) => padTop + ((lyMax - y) / Math.max(1e-6, lyMax - lyMin)) * (cMidY - padTop - padBot);
      const cMapLeftX = (x) => cMidY + padTop + ((x - lxMin) / Math.max(1e-6, lxMax - lxMin)) * ((cardH - cMidY) - padTop - padBot);
      const cMapRightX = (x) => cMidX + padX + ((x - lxMin) / Math.max(1e-6, lxMax - lxMin)) * ((cardW - cMidX) - padX * 2);

      const tOriginX = Math.max(padX - 8, Math.min(cMidX - padX + 8, cMapT(0)));
      const yOriginY = Math.max(padTop - 8, Math.min(cMidY - padBot + 8, cMapY(0)));
      const gOriginY = Math.max(cMidY + padTop - 8, Math.min(cardH - padBot + 8, cMapLeftX(0)));
      const rOriginX = Math.max(cMidX + padX - 8, Math.min(cardW - padX + 8, cMapRightX(0)));

      const showX = this.showXAxis !== false;
      const showY = this.showYAxis !== false;
      const sampleSteps = 960;

      octx.save();
      if (directCtx) {
        octx.scale(directW / cardW, directH / cardH);
      } else {
        octx.scale(dpr, dpr);
      }
      octx.fillStyle = bgCol;
      octx.fillRect(0, 0, cardW, cardH);

      // 은은한 1px 실선 십자 구획선 (점선 노이즈 제거, 필기 보조선 방해 0%)
      octx.save();
      octx.strokeStyle = dividerCol;
      octx.lineWidth = 1.0;
      octx.beginPath();
      octx.moveTo(cMidX, 18);
      octx.lineTo(cMidX, cardH - 18);
      octx.moveTo(18, cMidY);
      octx.lineTo(cardW - 18, cMidY);
      octx.stroke();
      octx.restore();

      // ------------------------------------------------------------------
      // (1) 좌상단: 겉함수 y = f(t)
      // ------------------------------------------------------------------
      octx.save();
      octx.beginPath();
      octx.rect(16, 36, cMidX - 28, cMidY - 48);
      octx.clip();

      octx.strokeStyle = axisCol;
      octx.lineWidth = 1.75;
      octx.beginPath();
      if (showX) {
        octx.moveTo(cMapT(ltMin) - 10, yOriginY);
        octx.lineTo(cMapT(ltMax) + 14, yOriginY);
      }
      if (showY) {
        octx.moveTo(tOriginX, cMapY(lyMin) + 10);
        octx.lineTo(tOriginX, cMapY(lyMax) - 10);
      }
      octx.stroke();
      if (showX) drawArrowHeadOnCtx(octx, cMapT(ltMax) + 16, yOriginY, 1, 0, 8.5, axisCol);
      if (showY) drawArrowHeadOnCtx(octx, tOriginX, cMapY(lyMax) - 12, 0, -1, 8.5, axisCol);

      const ptsF = [];
      for (let i = 0; i <= sampleSteps; i++) {
        const t = ltMin + (i / sampleSteps) * (ltMax - ltMin);
        const y = lEvalF(t);
        ptsF.push(isFinite(y) ? { sx: cMapT(t), sy: cMapY(y) } : null);
      }
      octx.strokeStyle = outerCol;
      octx.lineWidth = 3.2;
      octx.lineJoin = 'round';
      octx.lineCap = 'round';
      drawSafeCurveOnCtx(octx, ptsF, 260);
      octx.restore();

      octx.fillStyle = axisCol;
      octx.font = 'italic 600 16px "STIX Two Text", "Times New Roman", serif';
      if (showX) octx.fillText('t', cMapT(ltMax) + 8, yOriginY + 19);
      if (showY) octx.fillText('y', tOriginX + 9, Math.max(44, cMapY(lyMax) - 4));
      if (showX && showY && ltMin <= 0 && ltMax >= 0 && lyMin <= 0 && lyMax >= 0) {
        octx.font = 'italic 500 14px "STIX Two Text", "Times New Roman", serif';
        octx.fillText('O', tOriginX - 16, yOriginY + 17);
      }
      octx.fillStyle = outerCol;
      octx.font = 'italic 700 15.5px "STIX Two Text", "Times New Roman", serif';
      octx.fillText('y = f(t)', 22, 26);

      // ------------------------------------------------------------------
      // (2) 좌하단: 90° 회전 속함수 t = g(x)
      // ------------------------------------------------------------------
      octx.save();
      octx.beginPath();
      octx.rect(16, cMidY + 36, cMidX - 28, cardH - cMidY - 50);
      octx.clip();

      octx.strokeStyle = axisCol;
      octx.lineWidth = 1.75;
      octx.beginPath();
      if (showY) {
        octx.moveTo(cMapT(ltMin) - 10, gOriginY);
        octx.lineTo(cMapT(ltMax) + 14, gOriginY);
      }
      if (showX) {
        octx.moveTo(tOriginX, cMapLeftX(lxMin) - 10);
        octx.lineTo(tOriginX, cMapLeftX(lxMax) + 12);
      }
      octx.stroke();
      if (showY) drawArrowHeadOnCtx(octx, cMapT(ltMax) + 16, gOriginY, 1, 0, 8.5, axisCol);
      if (showX) drawArrowHeadOnCtx(octx, tOriginX, cMapLeftX(lxMax) + 14, 0, 1, 8.5, axisCol);

      const ptsG = [];
      for (let i = 0; i <= sampleSteps; i++) {
        const x = lxMin + (i / sampleSteps) * (lxMax - lxMin);
        const t = lEvalG(x);
        ptsG.push(isFinite(t) ? { sx: cMapT(t), sy: cMapLeftX(x) } : null);
      }
      octx.strokeStyle = innerCol;
      octx.lineWidth = 3.2;
      octx.lineJoin = 'round';
      octx.lineCap = 'round';
      drawSafeCurveOnCtx(octx, ptsG, 260);
      octx.restore();

      octx.fillStyle = axisCol;
      octx.font = 'italic 600 16px "STIX Two Text", "Times New Roman", serif';
      if (showY) octx.fillText('t', cMapT(ltMax) + 8, gOriginY + 19);
      if (showX) octx.fillText('x', tOriginX + 10, Math.min(cardH - 12, cMapLeftX(lxMax) + 18));
      if (showX && showY && ltMin <= 0 && ltMax >= 0 && lxMin <= 0 && lxMax >= 0) {
        octx.font = 'italic 500 14px "STIX Two Text", "Times New Roman", serif';
        octx.fillText('O', tOriginX - 16, gOriginY + 17);
      }
      octx.fillStyle = innerCol;
      octx.font = 'italic 700 15.5px "STIX Two Text", "Times New Roman", serif';
      octx.fillText('t = g(x)', 22, cMidY + 26);

      // ------------------------------------------------------------------
      // (3) 우상단: 최종 합성함수 y = f(g(x))
      // ------------------------------------------------------------------
      octx.save();
      octx.beginPath();
      octx.rect(cMidX + 12, 36, cardW - cMidX - 28, cMidY - 48);
      octx.clip();

      octx.strokeStyle = axisCol;
      octx.lineWidth = 1.75;
      octx.beginPath();
      if (showX) {
        octx.moveTo(cMapRightX(lxMin) - 10, yOriginY);
        octx.lineTo(cMapRightX(lxMax) + 14, yOriginY);
      }
      if (showY) {
        octx.moveTo(rOriginX, cMapY(lyMin) + 10);
        octx.lineTo(rOriginX, cMapY(lyMax) - 10);
      }
      octx.stroke();
      if (showX) drawArrowHeadOnCtx(octx, cMapRightX(lxMax) + 16, yOriginY, 1, 0, 8.5, axisCol);
      if (showY) drawArrowHeadOnCtx(octx, rOriginX, cMapY(lyMax) - 12, 0, -1, 8.5, axisCol);

      const ptsComp = [];
      for (let i = 0; i <= 1200; i++) {
        const x = lxMin + (i / 1200) * (lxMax - lxMin);
        const y = lEvalComp(x);
        ptsComp.push(isFinite(y) ? { sx: cMapRightX(x), sy: cMapY(y) } : null);
      }
      octx.strokeStyle = compCol;
      octx.lineWidth = 3.4;
      octx.lineJoin = 'round';
      octx.lineCap = 'round';
      drawSafeCurveOnCtx(octx, ptsComp, 260);
      octx.restore();

      octx.fillStyle = axisCol;
      octx.font = 'italic 600 16px "STIX Two Text", "Times New Roman", serif';
      if (showX) octx.fillText('x', cMapRightX(lxMax) + 8, yOriginY + 19);
      if (showY) octx.fillText('y', rOriginX + 9, Math.max(44, cMapY(lyMax) - 4));
      if (showX && showY && lxMin <= 0 && lxMax >= 0 && lyMin <= 0 && lyMax >= 0) {
        octx.font = 'italic 500 14px "STIX Two Text", "Times New Roman", serif';
        octx.fillText('O', rOriginX - 16, yOriginY + 17);
      }
      octx.fillStyle = compCol;
      octx.font = 'italic 700 15.5px "STIX Two Text", "Times New Roman", serif';
      octx.fillText('y = f(g(x))', cMidX + 20, 26);

      octx.restore();
      if (directCtx) {
        return {
          dataUrl: '',
          offCanvas: null,
          aspect: cardH / cardW,
          rendered: true
        };
      }
      const outDataUrl = skipDataUrl
        ? ''
        : ((typeof this.encodeCanvasSmartWebP === 'function')
          ? this.encodeCanvasSmartWebP(offCv, 0.88, true)
          : offCv.toDataURL('image/png'));
      return {
        dataUrl: outDataUrl,
        offCanvas: offCv,
        aspect: cardH / cardW,
        rendered: true
      };
    };
    this.renderNAxisBoardCardDiagram = (st, opts) => renderCompositeThreeGraphBoardCardDataUrl(st, opts);

    const ICON_STUDIO_PLAY = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><polygon points="6 4 20 12 6 20 6 4" /></svg><span>자동 재생</span>`;
    const ICON_STUDIO_PAUSE = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="6" y="4" width="4" height="16" rx="1" /><rect x="14" y="4" width="4" height="16" rx="1" /></svg><span>정지</span>`;
    const ICON_CHIP_CHECK = `<svg class="n-axis-chip-check" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12" /></svg>`;

    const setStudioChipContent = (el, text, isActive) => {
      el.innerHTML = isActive ? ICON_CHIP_CHECK : '';
      const span = document.createElement('span');
      span.textContent = text;
      el.appendChild(span);
    };

    // --- 우하단 비주얼 슬롯 칩 UI 동기화 (기본 프리셋 0개, 캔버스 세팅 함수만 표출) ---
    const isReplayLocked = () => Boolean(
      this._isAudioReplayActive ||
      this.isStudentAudioVideoOnlyMode ||
      this._isStudentLiveViewerActive ||
      this._isApplyingAudioTimelineState
    );
    const recordStudioAudioState = (force = false) => {
      if ((this.isAudioRecording || this.isLiveBroadcasting) && !isReplayLocked() && typeof this._recordAudioWorkspaceStateIfNeeded === 'function') {
        this._recordAudioWorkspaceStateIfNeeded(force);
      }
    };

    const syncSlotControllerUI = (replayChipLabels = null) => {
      if (lblActiveG) lblActiveG.textContent = getSlotDisplayTitle(slotG);
      if (lblActiveF) lblActiveF.textContent = getSlotDisplayTitle(slotF);

      const useReplayChips = Array.isArray(replayChipLabels) && replayChipLabels.length > 0;
      const chipItems = useReplayChips ? replayChipLabels : availableCanvasCandidates;

      const renderChipsFor = (container, slot, isInner) => {
        if (!container) return;
        container.innerHTML = '';

        if (chipItems.length === 0) {
          // 보관된 카드 복원 시 현재 화면에 원본 카드가 없는 경우 현재 보관된 슬롯 정보 배지만 깔끔히 표출
          const badge = document.createElement('span');
          badge.className = 'n-axis-chip n-axis-canvas-chip active';
          badge.style.cursor = 'default';
          setStudioChipContent(badge, slot.label || '보관된 함수', true);
          container.appendChild(badge);
          return;
        }

        chipItems.forEach(cand => {
          const isActive = slot.sourceId === cand.id;
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'n-axis-chip n-axis-canvas-chip' + (isActive ? ' active' : '');
          setStudioChipContent(btn, cand.label, isActive);
          if (!useReplayChips) {
            btn.addEventListener('click', () => {
              if (isReplayLocked()) return;
              const nextSlot = makeSlotFromCanvasCandidate(cand);
              if (isInner) {
                slotG = nextSlot;
                autoFitRange(true);
              } else {
                slotF = nextSlot;
                autoFitRange(false);
              }
              invalidateStaticStudioCache();
              syncSlotControllerUI();
              renderStudio();
              recordStudioAudioState(true);
            });
          }
          container.appendChild(btn);
        });
      };

      renderChipsFor(chipsContainerG, slotG, true);
      renderChipsFor(chipsContainerF, slotF, false);
    };

    let lastAutoPlayTs = 0;
    const loopAutoPlay = (now) => {
      if (!isAutoPlaying) return;
      if (isReplayLocked()) {
        autoPlayAnimId = null;
        return;
      }
      const ts = typeof now === 'number' ? now : performance.now();
      const rawDt = lastAutoPlayTs > 0 ? (ts - lastAutoPlayTs) / 1000 : (1 / 60);
      lastAutoPlayTs = ts;
      const dt = (rawDt > 0 && rawDt < 0.25) ? Math.min(rawDt, 0.05) : (1 / 60);

      const span = Math.max(0.5, xMax - xMin);
      currentX += (span / 7.0) * playSpeed * dt;
      activeSnapLabel = null;
      if (currentX > xMax) currentX = xMin + ((currentX - xMax) % span);
      if (sliderX) sliderX.value = currentX;
      renderStudio();
      recordStudioAudioState(false);
      autoPlayAnimId = requestAnimationFrame(loopAutoPlay);
    };

    const stopAutoPlay = () => {
      isAutoPlaying = false;
      lastAutoPlayTs = 0;
      if (autoPlayAnimId) {
        cancelAnimationFrame(autoPlayAnimId);
        autoPlayAnimId = null;
      }
      if (btnAutoPlay) {
        btnAutoPlay.classList.remove('is-playing');
        btnAutoPlay.innerHTML = ICON_STUDIO_PLAY;
      }
    };

    // --- 상태 직렬화 / 역직렬화 (칠판 카드 재진입 & 클라우드/파일 저장 100% 호환) ---
    const getNAxisStudioState = () => {
      const cleanSlot = (s) => ({
        kind: s.kind,
        sourceId: s.sourceId,
        presetKey: s.presetKey || null,
        label: s.label,
        graph: s.graph ? deepCloneJson(s.graph) : null,
        piecewiseBundle: s.piecewiseBundle ? deepCloneJson(s.piecewiseBundle) : null,
        legacyExpr: s.legacyExpr || null,
        outScale: s.outScale ?? 1.0,
        outShift: s.outShift ?? 0.0,
        invertOut: Boolean(s.invertOut),
        absOut: Boolean(s.absOut),
        viewXMin: s.viewXMin,
        viewXMax: s.viewXMax
      });
      return {
        version: 2,
        slotG: cleanSlot(slotG),
        slotF: cleanSlot(slotF),
        currentX: typeof currentX === 'number' ? currentX : 0.0,
        xMin,
        xMax,
        tMin,
        tMax,
        yMin,
        yMax,
        playSpeed: typeof playSpeed === 'number' ? playSpeed : 1.0,
        activeSnapLabel: activeSnapLabel || null
      };
    };

    const applyNAxisStudioState = (st) => {
      if (!st || typeof st !== 'object') return false;

      if (st.slotG && st.slotF) {
        slotG = rehydrateSlot(deepCloneJson(st.slotG));
        slotF = rehydrateSlot(deepCloneJson(st.slotF));
      } else if (typeof st.exprG === 'string' || typeof st.exprF === 'string') {
        const eg = typeof st.exprG === 'string' ? st.exprG : '2 * sin(x)';
        const ef = typeof st.exprF === 'string' ? st.exprF : 't^3 - 3*t';
        slotG = rehydrateSlot({
          kind: 'legacy_expr',
          sourceId: 'legacy_g',
          label: eg,
          graph: null,
          piecewiseBundle: null,
          legacyExpr: eg,
          outScale: 1.0,
          outShift: 0.0,
          invertOut: false,
          absOut: false,
          viewXMin: typeof st.xMin === 'number' ? st.xMin : -3.2,
          viewXMax: typeof st.xMax === 'number' ? st.xMax : 3.2
        });
        slotF = rehydrateSlot({
          kind: 'legacy_expr',
          sourceId: 'legacy_f',
          label: ef,
          graph: null,
          piecewiseBundle: null,
          legacyExpr: ef,
          outScale: 1.0,
          outShift: 0.0,
          invertOut: false,
          absOut: false,
          viewXMin: -3.5,
          viewXMax: 3.5
        });
      }

      if (typeof st.xMin === 'number' && typeof st.xMax === 'number' && st.xMax > st.xMin) {
        xMin = st.xMin;
        xMax = st.xMax;
      }
      if (sliderX) {
        sliderX.min = xMin;
        sliderX.max = xMax;
        sliderX.step = Number(((xMax - xMin) / 600).toFixed(4)) || 0.01;
      }
      if (typeof st.tMin === 'number' && typeof st.tMax === 'number' && st.tMax > st.tMin &&
        typeof st.yMin === 'number' && typeof st.yMax === 'number' && st.yMax > st.yMin) {
        tMin = st.tMin;
        tMax = st.tMax;
        yMin = st.yMin;
        yMax = st.yMax;
        computeCriticalSnapPoints();
      } else {
        autoFitRange(false);
      }

      if (typeof st.currentX === 'number' && isFinite(st.currentX)) {
        currentX = Math.max(xMin, Math.min(xMax, st.currentX));
      }
      if (sliderX) sliderX.value = currentX;

      if (typeof st.playSpeed === 'number' && isFinite(st.playSpeed)) {
        playSpeed = st.playSpeed;
        modal.querySelectorAll('.n-axis-speed-btn').forEach(b => {
          b.classList.toggle('active', Math.abs(parseFloat(b.dataset.speed) - playSpeed) < 1e-3);
        });
      }
      activeSnapLabel = st.activeSnapLabel !== undefined ? st.activeSnapLabel : null;
      invalidateStaticStudioCache();
      return true;
    };

    const studioBodyEl = modal.querySelector('.n-axis-studio-body');
    const studioHeaderEl = modal.querySelector('.n-axis-studio-header');
    let lastScaledModalW = 0;
    let lastScaledModalH = 0;
    let lastAppliedReplayStaticSig = '';
    const syncNAxisStudioScale = () => {
      if (!studioBodyEl || modal.style.display === 'none') return;
      const mW = modal.clientWidth || window.innerWidth || LOGICAL_W;
      const mH = modal.clientHeight || window.innerHeight || LOGICAL_H;
      lastScaledModalW = mW;
      lastScaledModalH = mH;
      const innerW = Math.max(240, mW - 24);
      const innerH = Math.max(180, mH - 24);
      const headerH = (studioHeaderEl && studioHeaderEl.offsetHeight) ? studioHeaderEl.offsetHeight : 48;
      const maxBodyW = Math.max(220, Math.min(LOGICAL_W, innerW * 0.98 - 2));
      const maxBodyH = Math.max(132, Math.min(LOGICAL_H, innerH * 0.98 - headerH - 2));
      const rawScale = Math.min(1, maxBodyW / LOGICAL_W, maxBodyH / LOGICAL_H);
      const bodyW = Math.max(220, Math.round(LOGICAL_W * rawScale));
      const bodyH = Math.max(132, Math.round(LOGICAL_H * rawScale));
      const exactScale = Math.min(bodyW / LOGICAL_W, bodyH / LOGICAL_H);
      studioBodyEl.style.width = `${bodyW}px`;
      studioBodyEl.style.height = `${bodyH}px`;
      studioBodyEl.style.setProperty('--n-axis-scale', exactScale.toFixed(5));
    };

    // --- 리플레이 엔진 표준 연동 (staticState + dynState 분리 직렬화·보간·적용) ---
    const r4Num = (v) => Math.round((Number(v) || 0) * 10000) / 10000;
    const cleanSlotForReplay = (s) => {
      const clonedG = s.graph ? deepCloneJson(s.graph) : null;
      if (clonedG) {
        delete clonedG._screenPts;
        if (Array.isArray(clonedG.handles)) {
          clonedG.handles.forEach(h => {
            if (!h) return;
            if (typeof h.x === 'number') h.x = r4Num(h.x);
            if (typeof h.y === 'number') h.y = r4Num(h.y);
          });
        }
        if (clonedG.freezeOffset) {
          if (typeof clonedG.freezeOffset.x === 'number') clonedG.freezeOffset.x = r4Num(clonedG.freezeOffset.x);
          if (typeof clonedG.freezeOffset.y === 'number') clonedG.freezeOffset.y = r4Num(clonedG.freezeOffset.y);
        }
      }
      return {
        kind: s.kind,
        sourceId: s.sourceId,
        presetKey: s.presetKey || null,
        label: s.label,
        graph: clonedG,
        piecewiseBundle: s.piecewiseBundle ? deepCloneJson(s.piecewiseBundle) : null,
        legacyExpr: s.legacyExpr || null,
        outScale: r4Num(s.outScale ?? 1.0),
        outShift: r4Num(s.outShift ?? 0.0),
        invertOut: Boolean(s.invertOut),
        absOut: Boolean(s.absOut),
        viewXMin: r4Num(s.viewXMin),
        viewXMax: r4Num(s.viewXMax)
      };
    };

    this._isNAxisStudioActivelyAnimating = () => Boolean(
      this.isNAxisStudioOpen && (isAutoPlaying || draggingHandleState || isScrubbingCanvas || isSliderDragging)
    );

    this._getNAxisStudioActiveCursorKind = (targetEl, isPointerDown, clientX, clientY) => {
      if (draggingHandleState) return 'grabbing';
      if (isSliderDragging) return 'pointer';
      if (isScrubbingCanvas) return 'crosshair';
      if (targetEl && typeof targetEl.closest === 'function') {
        if (targetEl.closest('button, a, label, input, select, [role="button"], .n-axis-chip, .n-axis-speed-btn')) {
          return 'pointer';
        }
        if (targetEl === canvas || targetEl.closest('#nAxisStudioCanvas')) {
          if (hoveredHandleInfo) return isPointerDown ? 'grabbing' : 'grab';
          if (isPointerDown && typeof clientX === 'number' && typeof clientY === 'number') {
            const rect = canvas.getBoundingClientRect();
            if (rect.width > 1 && rect.height > 1) {
              const mx = (clientX - rect.left) * (LOGICAL_W / rect.width);
              const my = (clientY - rect.top) * (LOGICAL_H / rect.height);
              if (hitTestStudioHandle(mx, my, true)) return 'grabbing';
            }
          }
          return 'crosshair';
        }
      }
      return 'arrow';
    };

    this._captureNAxisStudioReplayState = () => {
      if (!this.isNAxisStudioOpen) return null;
      return {
        staticState: {
          version: 2,
          slotG: cleanSlotForReplay(slotG),
          slotF: cleanSlotForReplay(slotF),
          xMin: r4Num(xMin),
          xMax: r4Num(xMax),
          tMin: r4Num(tMin),
          tMax: r4Num(tMax),
          yMin: r4Num(yMin),
          yMax: r4Num(yMax),
          chipLabels: Array.isArray(availableCanvasCandidates)
            ? availableCanvasCandidates.map(c => ({ id: c.id, label: c.label }))
            : []
        },
        dynState: {
          x: r4Num(typeof currentX === 'number' ? currentX : 0),
          auto: Boolean(isAutoPlaying),
          spd: typeof playSpeed === 'number' ? playSpeed : 1.0,
          snap: activeSnapLabel || null,
          scrub: Boolean(isScrubbingCanvas || isSliderDragging),
          dragH: draggingHandleState
            ? { role: draggingHandleState.slotRole, mode: draggingHandleState.mode, idx: draggingHandleState.idx }
            : null,
          hovH: (!draggingHandleState && hoveredHandleInfo)
            ? { role: hoveredHandleInfo.slotRole, mode: hoveredHandleInfo.mode, idx: hoveredHandleInfo.idx }
            : null,
          guide: activeGuideSnapInfo
            ? {
              quad: activeGuideSnapInfo.quad,
              axis: activeGuideSnapInfo.axis,
              val: r4Num(activeGuideSnapInfo.val),
              label: activeGuideSnapInfo.label
            }
            : null
        }
      };
    };

    this._lerpNAxisStudioReplayState = (stA, dynA, stB, dynB, alpha) => {
      const lerp = (a, b) => (typeof a === 'number' && typeof b === 'number') ? (a + (b - a) * alpha) : a;
      let outStatic = stA;
      let outDyn = dynA ? { ...dynA } : null;

      if (outDyn && dynB && typeof dynA.x === 'number' && typeof dynB.x === 'number') {
        const domainChanged = Boolean(
          stA && stB && (
            Math.abs((stA.xMin ?? 0) - (stB.xMin ?? 0)) > 1e-3 ||
            Math.abs((stA.xMax ?? 0) - (stB.xMax ?? 0)) > 1e-3
          )
        );
        if (!domainChanged) {
          if (dynA.auto && dynB.auto && dynB.x < dynA.x - 1e-3) {
            const lxMin = (stA && typeof stA.xMin === 'number') ? stA.xMin : xMin;
            const lxMax = (stA && typeof stA.xMax === 'number') ? stA.xMax : xMax;
            const span = Math.max(0.5, lxMax - lxMin);
            const wrappedDelta = (dynB.x - dynA.x) + span;
            let wx = dynA.x + wrappedDelta * alpha;
            if (wx > lxMax) wx = lxMin + ((wx - lxMax) % span);
            outDyn.x = wx;
          } else {
            outDyn.x = lerp(dynA.x, dynB.x);
          }
        }
      }

      const isHandleMotion = Boolean((dynA && dynA.dragH) || (dynB && dynB.dragH));
      if (isHandleMotion && stA && stB && stA !== stB && stA.slotG && stB.slotG && stA.slotF && stB.slotF) {
        const lerpSlot = (sA, sB) => {
          if (!sA || !sB || sA === sB || sA.kind !== sB.kind || sA.sourceId !== sB.sourceId) return sA;
          const sM = deepCloneJson(sA);
          if (!sM) return sA;
          if (typeof sA.outScale === 'number' && typeof sB.outScale === 'number') {
            sM.outScale = lerp(sA.outScale, sB.outScale);
          }
          if (typeof sA.outShift === 'number' && typeof sB.outShift === 'number') {
            sM.outShift = lerp(sA.outShift, sB.outShift);
          }
          if (sM.graph && sA.graph && sB.graph && sA.graph.type === sB.graph.type) {
            if (Array.isArray(sA.graph.handles) && Array.isArray(sB.graph.handles) && sA.graph.handles.length === sB.graph.handles.length) {
              for (let i = 0; i < sM.graph.handles.length; i++) {
                const hA = sA.graph.handles[i];
                const hB = sB.graph.handles[i];
                const hM = sM.graph.handles[i];
                if (hA && hB && hM) {
                  if (typeof hA.x === 'number' && typeof hB.x === 'number') hM.x = lerp(hA.x, hB.x);
                  if (typeof hA.y === 'number' && typeof hB.y === 'number') hM.y = lerp(hA.y, hB.y);
                }
              }
            }
            if (sA.graph.freezeOffset && sB.graph.freezeOffset) {
              sM.graph.freezeOffset = {
                x: lerp(sA.graph.freezeOffset.x || 0, sB.graph.freezeOffset.x || 0),
                y: lerp(sA.graph.freezeOffset.y || 0, sB.graph.freezeOffset.y || 0)
              };
            }
          }
          return sM;
        };
        outStatic = {
          ...stA,
          slotG: lerpSlot(stA.slotG, stB.slotG),
          slotF: lerpSlot(stA.slotF, stB.slotF)
        };
      }

      return { staticState: outStatic, dynState: outDyn };
    };

    this._applyNAxisStudioReplayState = (staticSt, dynSt, opts = null) => {
      if (autoPlayAnimId) {
        cancelAnimationFrame(autoPlayAnimId);
        autoPlayAnimId = null;
      }
      const inReplay = Boolean(opts && opts.inReplay);
      const wasOpen = Boolean(this.isNAxisStudioOpen && modal.classList.contains('show') && modal.style.display !== 'none');
      if (!wasOpen) {
        this.isNAxisStudioOpen = true;
        this._activeToolkitModalId = 'n_axis_composite';
        if (btnArchive) {
          const hideArchive = !inReplay && Boolean(typeof this._isViewerOrReplayBlockingEdit === 'function' && this._isViewerOrReplayBlockingEdit());
          btnArchive.style.display = hideArchive ? 'none' : '';
        }
        modal.style.display = 'flex';
        modal.classList.add('show');
        lastAppliedReplayStaticSig = '';
        syncNAxisStudioScale();
      } else {
        const curMW = modal.clientWidth || 0;
        const curMH = modal.clientHeight || 0;
        if (curMW > 0 && curMH > 0 && (curMW !== lastScaledModalW || curMH !== lastScaledModalH)) {
          syncNAxisStudioScale();
        }
      }

      if (staticSt && typeof staticSt === 'object') {
        const nextStaticSig = JSON.stringify(staticSt);
        if (nextStaticSig !== lastAppliedReplayStaticSig) {
          lastAppliedReplayStaticSig = nextStaticSig;
          applyNAxisStudioState(staticSt);
          if (!Array.isArray(staticSt.chipLabels) || staticSt.chipLabels.length === 0) {
            availableCanvasCandidates = this.collectAvailableCanvasGraphs();
            syncSlotControllerUI();
          } else {
            syncSlotControllerUI(staticSt.chipLabels);
          }
        }
      }

      if (dynSt && typeof dynSt === 'object') {
        const wantAuto = Boolean(dynSt.auto);
        if (isAutoPlaying !== wantAuto) {
          isAutoPlaying = wantAuto;
          if (btnAutoPlay) {
            btnAutoPlay.classList.toggle('is-playing', wantAuto);
            btnAutoPlay.innerHTML = wantAuto ? ICON_STUDIO_PAUSE : ICON_STUDIO_PLAY;
          }
        }
        if (typeof dynSt.spd === 'number' && isFinite(dynSt.spd) && Math.abs(dynSt.spd - playSpeed) > 1e-3) {
          playSpeed = dynSt.spd;
          modal.querySelectorAll('.n-axis-speed-btn').forEach(b => {
            b.classList.toggle('active', Math.abs(parseFloat(b.dataset.speed) - playSpeed) < 1e-3);
          });
        }
        if (typeof dynSt.x === 'number' && isFinite(dynSt.x)) {
          currentX = Math.max(xMin, Math.min(xMax, dynSt.x));
          if (sliderX) sliderX.value = currentX;
        }
        activeSnapLabel = dynSt.snap || null;
        activeGuideSnapInfo = dynSt.guide ? { ...dynSt.guide } : null;
        isScrubbingCanvas = Boolean(dynSt.scrub);
        isSliderDragging = false;
        draggingHandleState = dynSt.dragH
          ? { slotRole: dynSt.dragH.role, mode: dynSt.dragH.mode, idx: dynSt.dragH.idx }
          : null;
        hoveredHandleInfo = (!draggingHandleState && dynSt.hovH)
          ? { slotRole: dynSt.hovH.role, mode: dynSt.hovH.mode, idx: dynSt.hovH.idx }
          : null;
      }

      renderStudio();
    };

    // [Step 3] /mp4/ 동영상 변환기용 합성함수 스튜디오 모달 1:1 프레임 합성기
    // 실제 샌드박스 DOM 좌표(_getStageElementRect)를 읽어 그리므로 가상 펜 클릭/슬라이더/핸들 위치와 0.00px 오차 일치!
    this._renderNAxisStudioModalToExportCanvas = (outCtx, helper) => {
      if (!this.isNAxisStudioOpen || !modal || modal.style.display === 'none' || !helper) return false;
      const { fitScale, isLight, toOutRect, drawRoundBox } = helper;
      const cardEl = modal.querySelector('.n-axis-studio-card');
      const cardR = toOutRect(cardEl);
      if (!cardR) return false;

      const hdrScale = Math.max(0.25, fitScale);
      const cvsR = toOutRect(canvas);
      const deckScale = Math.max(0.2, ((cvsR ? cvsR.stageW : cardR.stageW) / LOGICAL_W) * fitScale);
      const isBtnHighlighted = (el) => Boolean(el && el.classList && (el.classList.contains('replay-ui-btn-hover') || el.classList.contains('replay-ui-btn-active')));
      const isBtnActivePress = (el) => Boolean(el && el.classList && el.classList.contains('replay-ui-btn-active'));

      const drawClippedText = (txt, x, y, maxW, align = 'center') => {
        if (!txt || !(maxW > 4)) return;
        let outTxt = String(txt);
        if (outCtx.measureText(outTxt).width > maxW) {
          while (outTxt.length > 1 && outCtx.measureText(outTxt + '…').width > maxW) {
            outTxt = outTxt.slice(0, -1);
          }
          outTxt += '…';
        }
        outCtx.textAlign = align;
        outCtx.textBaseline = 'middle';
        outCtx.fillText(outTxt, x, y);
      };

      // 1) 카드 그림자 & 배경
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

      // 2) 상단 헤더 (로고 + "합성함수 스튜디오" + [캔버스 삽입] + [✕])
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

          const lcx = logoR.x + logoR.w * 0.5;
          const lcy = logoR.y + logoR.h * 0.5;
          const ls = Math.min(logoR.w, logoR.h) * 0.25;
          outCtx.save();
          outCtx.strokeStyle = isLight ? '#0f172a' : '#e2e8f0';
          outCtx.lineWidth = Math.max(1.1, 1.5 * hdrScale);
          outCtx.lineCap = 'round';
          outCtx.lineJoin = 'round';
          outCtx.beginPath();
          outCtx.moveTo(lcx - ls, lcy + ls);
          outCtx.lineTo(lcx + ls, lcy - ls);
          outCtx.moveTo(lcx + ls * 0.15, lcy - ls);
          outCtx.lineTo(lcx + ls, lcy - ls);
          outCtx.lineTo(lcx + ls, lcy - ls * 0.15);
          outCtx.stroke();
          outCtx.restore();
        }

        const titleEl = studioHeaderEl.querySelector('.n-axis-title-text');
        const titleR = toOutRect(titleEl);
        const titleX = titleR ? titleR.x : (hdrR.x + 54 * hdrScale);
        outCtx.fillStyle = isLight ? '#0f172a' : '#f8fafc';
        outCtx.font = `700 ${Math.max(9, Math.round(14 * hdrScale))}px "Pretendard", sans-serif`;
        outCtx.textAlign = 'left';
        outCtx.textBaseline = 'middle';
        outCtx.fillText((titleEl && titleEl.textContent ? titleEl.textContent.trim() : '합성함수 스튜디오'), titleX, hdrR.y + hdrR.h * 0.5);

        // [캔버스 삽입] 버튼
        const archR = toOutRect(btnArchive);
        if (archR) {
          const hov = isBtnHighlighted(btnArchive);
          const act = isBtnActivePress(btnArchive);
          drawRoundBox(archR.x, archR.y, archR.w, archR.h, 8 * hdrScale);
          outCtx.fillStyle = isLight
            ? (hov ? '#eff6ff' : '#f8fafc')
            : (hov ? 'rgba(56, 189, 248, 0.18)' : 'rgba(255, 255, 255, 0.07)');
          outCtx.fill();
          outCtx.strokeStyle = hov
            ? (isLight ? '#3b82f6' : '#38bdf8')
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
          outCtx.font = `600 ${Math.max(8, Math.round(12.5 * hdrScale))}px "Pretendard", sans-serif`;
          outCtx.textAlign = 'left';
          outCtx.textBaseline = 'middle';
          outCtx.fillText('캔버스 삽입', archR.x + 27 * hdrScale, icY);
        }

        // [✕] 닫기 버튼
        const closeR = toOutRect(btnClose);
        if (closeR) {
          const hov = isBtnHighlighted(btnClose);
          if (hov) {
            drawRoundBox(closeR.x, closeR.y, closeR.w, closeR.h, 8 * hdrScale);
            outCtx.fillStyle = isLight ? '#f1f5f9' : 'rgba(255, 255, 255, 0.10)';
            outCtx.fill();
          }
          const cx = closeR.x + closeR.w * 0.5;
          const cy = closeR.y + closeR.h * 0.5;
          const cr = Math.min(closeR.w, closeR.h) * 0.19;
          outCtx.save();
          outCtx.strokeStyle = hov ? (isLight ? '#0f172a' : '#f8fafc') : (isLight ? '#64748b' : '#94a3b8');
          outCtx.lineWidth = Math.max(1.1, 1.55 * hdrScale);
          outCtx.lineCap = 'round';
          outCtx.beginPath();
          outCtx.moveTo(cx - cr, cy - cr);
          outCtx.lineTo(cx + cr, cy + cr);
          outCtx.moveTo(cx + cr, cy - cr);
          outCtx.lineTo(cx - cr, cy + cr);
          outCtx.stroke();
          outCtx.restore();
        }
      }

      // 3) 3사분면 합성함수 그래프 메인 캔버스 (#nAxisStudioCanvas) 고해상도 복사
      if (cvsR && canvas.width > 2 && canvas.height > 2) {
        outCtx.save();
        outCtx.imageSmoothingEnabled = true;
        try { outCtx.imageSmoothingQuality = 'high'; } catch (_) { }
        outCtx.drawImage(canvas, cvsR.x, cvsR.y, cvsR.w, cvsR.h);
        outCtx.restore();
      }

      // 4) 우하단 제4사분면 컨트롤 데크 (.n-axis-control-quadrant) 실제 DOM 좌표 1:1 합성
      const quadEl = modal.querySelector('.n-axis-control-quadrant');
      const quadR = toOutRect(quadEl);
      if (quadEl && quadR) {
        outCtx.save();
        outCtx.beginPath();
        outCtx.rect(quadR.x, quadR.y, quadR.w, quadR.h);
        outCtx.clip();

        // 4-A) 속함수 g(x) / 겉함수 f(t) 슬롯 블록 및 구분선
        const slotBlocks = quadEl.querySelectorAll('.n-axis-slot-block');
        if (slotBlocks.length >= 2) {
          const sb2R = toOutRect(slotBlocks[1]);
          if (sb2R) {
            outCtx.strokeStyle = isLight ? '#f1f5f9' : 'rgba(148, 163, 184, 0.13)';
            outCtx.lineWidth = Math.max(1, deckScale);
            outCtx.beginPath();
            outCtx.moveTo(sb2R.x, sb2R.y);
            outCtx.lineTo(sb2R.x + sb2R.w, sb2R.y);
            outCtx.stroke();
          }
        }

        const drawSlotRoleHeader = (roleEl, korLabel, mathSym, dotCol) => {
          const rRect = toOutRect(roleEl);
          if (!rRect) return;
          const cy = rRect.y + rRect.h * 0.5;
          const dotR = 3.5 * deckScale;
          const dotCx = rRect.x + dotR;
          outCtx.beginPath();
          outCtx.arc(dotCx, cy, dotR, 0, Math.PI * 2);
          outCtx.fillStyle = dotCol;
          outCtx.fill();

          const baseFontPx = Math.max(8, Math.round(13 * deckScale));
          const textX = rRect.x + 14 * deckScale;
          outCtx.fillStyle = isLight ? '#334155' : '#e2e8f0';
          outCtx.font = `600 ${baseFontPx}px "Pretendard", sans-serif`;
          outCtx.textAlign = 'left';
          outCtx.textBaseline = 'middle';
          outCtx.fillText(korLabel, textX, cy);
          const korW = outCtx.measureText(korLabel).width;
          outCtx.font = `italic 600 ${Math.max(8, Math.round(13.8 * deckScale))}px "STIX Two Text", "Times New Roman", Georgia, serif`;
          outCtx.fillText(mathSym, textX + korW, cy);
        };

        drawSlotRoleHeader(
          quadEl.querySelector('.n-axis-slot-role.inner'),
          '속함수 ',
          'g(x)',
          isLight ? '#0d9488' : '#2dd4bf'
        );
        drawSlotRoleHeader(
          quadEl.querySelector('.n-axis-slot-role.outer'),
          '겉함수 ',
          'f(t)',
          isLight ? '#c74440' : '#f07167'
        );

        // [겉·속 교체] 인라인 알약 버튼
        const swapR = toOutRect(btnSwap);
        if (swapR) {
          const hov = isBtnHighlighted(btnSwap);
          drawRoundBox(swapR.x, swapR.y, swapR.w, swapR.h, swapR.h * 0.5);
          outCtx.fillStyle = isLight
            ? (hov ? '#eff6ff' : '#f8fafc')
            : (hov ? 'rgba(56, 189, 248, 0.16)' : 'rgba(255, 255, 255, 0.04)');
          outCtx.fill();
          outCtx.strokeStyle = hov
            ? (isLight ? '#3b82f6' : '#38bdf8')
            : (isLight ? '#e2e8f0' : 'rgba(148, 163, 184, 0.22)');
          outCtx.lineWidth = Math.max(1, deckScale);
          outCtx.stroke();

          outCtx.fillStyle = hov ? (isLight ? '#0f172a' : '#f8fafc') : (isLight ? '#475569' : '#cbd5e1');
          outCtx.font = `600 ${Math.max(7.5, Math.round(11.6 * deckScale))}px "Pretendard", sans-serif`;
          drawClippedText('⇅ 겉·속 교체', swapR.x + swapR.w * 0.5, swapR.y + swapR.h * 0.5, swapR.w - 10 * deckScale);
        }

        // 함수 선택 칩 (#nAxisChipsG / #nAxisChipsF)
        const drawChipButtons = (containerEl, isInnerRole) => {
          if (!containerEl) return;
          const chips = containerEl.querySelectorAll('button');
          for (let i = 0; i < chips.length; i++) {
            const chip = chips[i];
            const cr = toOutRect(chip);
            if (!cr) continue;
            const isAct = chip.classList.contains('active');
            const hov = isBtnHighlighted(chip);

            let bgCol, bdCol, fgCol, lw;
            if (isAct) {
              if (isInnerRole) {
                bgCol = isLight ? 'rgba(13, 148, 136, 0.09)' : 'rgba(45, 212, 191, 0.14)';
                bdCol = isLight ? '#0d9488' : '#2dd4bf';
                fgCol = isLight ? '#0f766e' : '#5eead4';
              } else {
                bgCol = isLight ? 'rgba(199, 68, 64, 0.09)' : 'rgba(240, 113, 103, 0.15)';
                bdCol = isLight ? '#c74440' : '#f07167';
                fgCol = isLight ? '#9f2d2a' : '#fca5a5';
              }
              lw = Math.max(1.1, 1.5 * deckScale);
            } else if (hov) {
              bgCol = isLight ? '#f8fafc' : 'rgba(30, 41, 59, 0.78)';
              bdCol = isLight ? '#94a3b8' : 'rgba(203, 213, 225, 0.45)';
              fgCol = isLight ? '#1e293b' : '#e2e8f0';
              lw = Math.max(1, 1.15 * deckScale);
            } else {
              bgCol = isLight ? '#ffffff' : 'rgba(15, 23, 42, 0.45)';
              bdCol = isLight ? '#e2e8f0' : 'rgba(148, 163, 184, 0.20)';
              fgCol = isLight ? '#64748b' : '#94a3b8';
              lw = Math.max(1, deckScale);
            }

            outCtx.save();
            drawRoundBox(cr.x, cr.y, cr.w, cr.h, 8 * deckScale);
            outCtx.fillStyle = bgCol;
            outCtx.fill();
            outCtx.strokeStyle = bdCol;
            outCtx.lineWidth = lw;
            outCtx.stroke();
            outCtx.clip();

            const rawLabel = (chip.textContent || '').trim();
            const displayTxt = isAct ? `✓ ${rawLabel}` : rawLabel;
            outCtx.fillStyle = fgCol;
            outCtx.font = `${isAct ? 650 : 500} ${Math.max(8, Math.round(12.8 * deckScale))}px "Pretendard", sans-serif`;
            drawClippedText(displayTxt, cr.x + cr.w * 0.5, cr.y + cr.h * 0.5, cr.w - 12 * deckScale);
            outCtx.restore();
          }
        };
        drawChipButtons(chipsContainerG, true);
        drawChipButtons(chipsContainerF, false);

        // 4-B) 입력 x 탐색 슬라이더 박스 (.n-axis-slider-box)
        const sliderBoxEl = quadEl.querySelector('.n-axis-slider-box');
        const sbR = toOutRect(sliderBoxEl);
        if (sbR) {
          outCtx.strokeStyle = isLight ? '#f1f5f9' : 'rgba(148, 163, 184, 0.13)';
          outCtx.lineWidth = Math.max(1, deckScale);
          outCtx.beginPath();
          outCtx.moveTo(sbR.x, sbR.y);
          outCtx.lineTo(sbR.x + sbR.w, sbR.y);
          outCtx.stroke();

          const shEl = sliderBoxEl.querySelector('.n-axis-slider-header');
          const shR = toOutRect(shEl);
          if (shR) {
            const sy = shR.y + shR.h * 0.5;
            const sFontPx = Math.max(8, Math.round(13 * deckScale));
            outCtx.fillStyle = isLight ? '#334155' : '#cbd5e1';
            outCtx.textAlign = 'left';
            outCtx.textBaseline = 'middle';
            outCtx.font = `600 ${sFontPx}px "Pretendard", sans-serif`;
            outCtx.fillText('입력 ', shR.x, sy);
            const w1 = outCtx.measureText('입력 ').width;
            outCtx.font = `italic 600 ${Math.max(8, Math.round(13.8 * deckScale))}px "STIX Two Text", "Times New Roman", Georgia, serif`;
            outCtx.fillText('x', shR.x + w1, sy);
            const w2 = outCtx.measureText('x').width;
            outCtx.font = `600 ${sFontPx}px "Pretendard", sans-serif`;
            outCtx.fillText(' 탐색', shR.x + w1 + w2, sy);
          }

          const curXR = toOutRect(lblCurX);
          if (curXR) {
            drawRoundBox(curXR.x, curXR.y, curXR.w, curXR.h, 6 * deckScale);
            outCtx.fillStyle = isLight ? '#f8fafc' : 'rgba(15, 23, 42, 0.75)';
            outCtx.fill();
            outCtx.strokeStyle = isLight ? '#e2e8f0' : 'rgba(148, 163, 184, 0.22)';
            outCtx.lineWidth = Math.max(1, deckScale);
            outCtx.stroke();

            outCtx.fillStyle = isLight ? '#0f172a' : '#f8fafc';
            outCtx.font = `600 ${Math.max(7.5, Math.round(11.8 * deckScale))}px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace`;
            drawClippedText((lblCurX.textContent || `x = ${currentX.toFixed(2)}`).trim(), curXR.x + curXR.w * 0.5, curXR.y + curXR.h * 0.5, curXR.w - 6 * deckScale);
          }

          const slR = toOutRect(sliderX);
          if (slR) {
            const trackH = Math.max(2, 4 * deckScale);
            const trackY = slR.y + (slR.h - trackH) * 0.5;
            drawRoundBox(slR.x, trackY, slR.w, trackH, trackH * 0.5);
            outCtx.fillStyle = isLight ? '#e2e8f0' : '#334155';
            outCtx.fill();

            const minV = Number(sliderX.min);
            const maxV = Number(sliderX.max);
            const effMin = Number.isFinite(minV) ? minV : xMin;
            const effMax = Number.isFinite(maxV) ? maxV : xMax;
            const ratio = Math.max(0, Math.min(1, (currentX - effMin) / Math.max(1e-6, effMax - effMin)));
            const thumbRadius = Math.max(4, 8 * deckScale);
            const thumbX = slR.x + thumbRadius + ratio * Math.max(0, slR.w - thumbRadius * 2);
            const thumbY = slR.y + slR.h * 0.5;

            outCtx.save();
            outCtx.shadowColor = isLight ? 'rgba(15, 23, 42, 0.18)' : 'rgba(0, 0, 0, 0.42)';
            outCtx.shadowBlur = 4 * deckScale;
            outCtx.shadowOffsetY = 1 * deckScale;
            outCtx.beginPath();
            outCtx.arc(thumbX, thumbY, thumbRadius, 0, Math.PI * 2);
            outCtx.fillStyle = isLight ? '#ffffff' : '#0f172a';
            outCtx.fill();
            outCtx.restore();

            outCtx.beginPath();
            outCtx.arc(thumbX, thumbY, thumbRadius, 0, Math.PI * 2);
            outCtx.strokeStyle = isLight ? '#0f172a' : '#f8fafc';
            outCtx.lineWidth = Math.max(1.2, 2.2 * deckScale);
            outCtx.stroke();
          }
        }

        // 4-C) 하단 플레이어 액션 바 ([▶ 자동 재생 / ⏸ 정지] · [0.5x/1.0x/2.0x] · [시야 맞춤])
        const apR = toOutRect(btnAutoPlay);
        if (apR) {
          const hov = isBtnHighlighted(btnAutoPlay);
          const playing = Boolean(isAutoPlaying || btnAutoPlay.classList.contains('is-playing'));
          let bgCol, bdCol, fgCol;
          if (playing) {
            bgCol = isLight ? '#f1f5f9' : 'rgba(45, 212, 191, 0.16)';
            bdCol = isLight ? '#0f172a' : '#2dd4bf';
            fgCol = isLight ? '#0f172a' : '#5eead4';
          } else if (hov) {
            bgCol = isLight ? '#1e293b' : '#ffffff';
            bdCol = isLight ? '#1e293b' : '#ffffff';
            fgCol = isLight ? '#ffffff' : '#0f172a';
          } else {
            bgCol = isLight ? '#0f172a' : '#f1f5f9';
            bdCol = isLight ? '#0f172a' : '#f1f5f9';
            fgCol = isLight ? '#ffffff' : '#0f172a';
          }

          drawRoundBox(apR.x, apR.y, apR.w, apR.h, 9 * deckScale);
          outCtx.fillStyle = bgCol;
          outCtx.fill();
          outCtx.strokeStyle = bdCol;
          outCtx.lineWidth = Math.max(1, (playing ? 1.5 : 1) * deckScale);
          outCtx.stroke();

          const labelTxt = playing ? '⏸  일시정지' : '▶  자동 재생';
          const rawBtnTxt = (btnAutoPlay.textContent || '').trim();
          const finalPlayTxt = rawBtnTxt ? (playing ? `⏸ ${rawBtnTxt}` : `▶ ${rawBtnTxt}`) : labelTxt;
          outCtx.fillStyle = fgCol;
          outCtx.font = `650 ${Math.max(8, Math.round(13 * deckScale))}px "Pretendard", sans-serif`;
          drawClippedText(finalPlayTxt, apR.x + apR.w * 0.5, apR.y + apR.h * 0.5, apR.w - 14 * deckScale);
        }

        const speedGroupEl = quadEl.querySelector('.n-axis-speed-group');
        const sgR = toOutRect(speedGroupEl);
        if (speedGroupEl && sgR) {
          drawRoundBox(sgR.x, sgR.y, sgR.w, sgR.h, 9 * deckScale);
          outCtx.fillStyle = isLight ? '#f1f5f9' : 'rgba(255, 255, 255, 0.04)';
          outCtx.fill();
          if (!isLight) {
            outCtx.strokeStyle = 'rgba(148, 163, 184, 0.18)';
            outCtx.lineWidth = Math.max(1, deckScale);
            outCtx.stroke();
          }

          const spdBtns = speedGroupEl.querySelectorAll('.n-axis-speed-btn');
          for (let i = 0; i < spdBtns.length; i++) {
            const sb = spdBtns[i];
            const br = toOutRect(sb);
            if (!br) continue;
            const act = sb.classList.contains('active');
            const hov = isBtnHighlighted(sb);
            if (act || hov) {
              drawRoundBox(br.x, br.y, br.w, br.h, 6 * deckScale);
              outCtx.fillStyle = act
                ? (isLight ? '#ffffff' : '#1e293b')
                : (isLight ? 'rgba(255, 255, 255, 0.65)' : 'rgba(30, 41, 59, 0.55)');
              outCtx.fill();
              outCtx.strokeStyle = act
                ? (isLight ? 'rgba(15, 23, 42, 0.08)' : 'rgba(203, 213, 225, 0.28)')
                : (isLight ? '#cbd5e1' : 'rgba(203, 213, 225, 0.22)');
              outCtx.lineWidth = Math.max(1, deckScale);
              outCtx.stroke();
            }
            outCtx.fillStyle = act
              ? (isLight ? '#0f172a' : '#f8fafc')
              : (hov ? (isLight ? '#334155' : '#e2e8f0') : (isLight ? '#64748b' : '#94a3b8'));
            outCtx.font = `${act ? 700 : 500} ${Math.max(7.5, Math.round(12 * deckScale))}px "Pretendard", sans-serif`;
            drawClippedText((sb.textContent || '').trim(), br.x + br.w * 0.5, br.y + br.h * 0.5, br.w - 4 * deckScale);
          }
        }

        const afR = toOutRect(btnAutoFit);
        if (afR) {
          const hov = isBtnHighlighted(btnAutoFit);
          drawRoundBox(afR.x, afR.y, afR.w, afR.h, 9 * deckScale);
          outCtx.fillStyle = isLight
            ? (hov ? '#eff6ff' : '#ffffff')
            : (hov ? 'rgba(56, 189, 248, 0.14)' : 'rgba(255, 255, 255, 0.04)');
          outCtx.fill();
          outCtx.strokeStyle = hov
            ? (isLight ? '#3b82f6' : '#38bdf8')
            : (isLight ? '#e2e8f0' : 'rgba(148, 163, 184, 0.22)');
          outCtx.lineWidth = Math.max(1, deckScale);
          outCtx.stroke();

          outCtx.fillStyle = hov ? (isLight ? '#0f172a' : '#f8fafc') : (isLight ? '#334155' : '#cbd5e1');
          outCtx.font = `600 ${Math.max(8, Math.round(12.8 * deckScale))}px "Pretendard", sans-serif`;
          drawClippedText('⤢ 시야 맞춤', afR.x + afR.w * 0.5, afR.y + afR.h * 0.5, afR.w - 10 * deckScale);
        }

        outCtx.restore();
      }

      outCtx.restore();

      // 5) 카드 외곽 테두리 마감
      drawRoundBox(cardR.x, cardR.y, cardR.w, cardR.h, 16 * hdrScale);
      outCtx.strokeStyle = isLight ? '#e2e8f0' : 'rgba(148, 163, 184, 0.20)';
      outCtx.lineWidth = Math.max(1, hdrScale);
      outCtx.stroke();
      return true;
    };

    const openModal = (studioState = null) => {
      stopAutoPlay();
      lastAppliedReplayStaticSig = '';
      if (typeof this._syncToolkitModalReplayMount === 'function') {
        this._syncToolkitModalReplayMount(modal, false);
      }

      // 보관된 합성함수 카드에서 [크게 열기]로 진입했을 때 _editingGraphCardTarget 잔류 오염 원천 방지
      if (this._editingGraphCardTarget) {
        this._editingGraphCardTarget = null;
      }

      const isValidStateObj = Boolean(
        studioState &&
        typeof studioState === 'object' &&
        !(typeof Event !== 'undefined' && studioState instanceof Event) &&
        (studioState.slotG || typeof studioState.exprG === 'string' || typeof studioState.currentX === 'number')
      );

      availableCanvasCandidates = this.collectAvailableCanvasGraphs();

      // 보관 카드 복원이 아닐 때는 화면에 최소 2개의 함수 그래프(#1, #2)가 필수!
      if (!isValidStateObj && availableCanvasCandidates.length < 2) {
        if (typeof this.openNAxisSetupNoticeModal === 'function') {
          this.openNAxisSetupNoticeModal(availableCanvasCandidates);
        }
        return;
      }

      if (typeof this.closeNAxisSetupNoticeModal === 'function') {
        const noticeEl = document.getElementById('modalNAxisSetupNotice');
        if (noticeEl && noticeEl.classList.contains('show')) {
          noticeEl.classList.remove('show');
          noticeEl.style.display = 'none';
          this.isMathToolkitOpen = false;
        }
      }

      // N축 합성함수 스튜디오는 리플레이 표준 규격 등록 도구(supportsReplay: true)이므로 녹화를 일시정지하지 않고 전 조작 과정을 타임라인에 기록!
      if (!this.isDrawerCollapsed && typeof this.closeDrawer === 'function') {
        this.closeDrawer();
      }

      const openedFromViewer = Boolean(typeof this._isViewerOrReplayBlockingEdit === 'function' && this._isViewerOrReplayBlockingEdit());
      if (btnArchive) {
        btnArchive.style.display = openedFromViewer ? 'none' : '';
      }

      this.isNAxisStudioOpen = true;
      this._activeToolkitModalId = 'n_axis_composite';
      modal.style.display = 'flex';
      modal.classList.add('show');
      syncNAxisStudioScale();
      requestAnimationFrame(() => {
        if (this.isNAxisStudioOpen) syncNAxisStudioScale();
      });

      if (isValidStateObj) {
        applyNAxisStudioState(studioState);
      } else {
        // 2개 이상(3개 이상 포함) 세팅 완료 시 기본 #1 = 속함수 g(x), #2 = 겉함수 f(t) 자동 세팅!
        slotG = makeSlotFromCanvasCandidate(availableCanvasCandidates[0]);
        slotF = makeSlotFromCanvasCandidate(availableCanvasCandidates[1]);
        currentX = (slotG.viewXMin + slotG.viewXMax) * 0.5;
        autoFitRange(true);
      }

      invalidateStaticStudioCache();
      syncSlotControllerUI();
      renderStudio();
      recordStudioAudioState(true);
    };

    const closeModal = (closeOpts = null) => {
      const fromReplay = Boolean(closeOpts && closeOpts.fromReplay);
      const immediate = Boolean((closeOpts && closeOpts.immediate) || fromReplay || isReplayLocked());
      stopAutoPlay();
      draggingHandleState = null;
      hoveredHandleInfo = null;
      activeGuideSnapInfo = null;
      isScrubbingCanvas = false;
      isSliderDragging = false;
      lastAppliedReplayStaticSig = '';
      this.isNAxisStudioOpen = false;
      if (this._activeToolkitModalId === 'n_axis_composite') {
        this._activeToolkitModalId = null;
      }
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
      this._resumeAudioAfterToolkitIfNeeded();
      if (!fromReplay && this.isAudioRecording && !isReplayLocked()) {
        if (this.isAudioRecordPaused && this._autoPausedByAppBackground) {
          this._isAudioRecMenuOpen = true;
          if (typeof this.syncAudioRecordUI === 'function') this.syncAudioRecordUI();
        } else {
          recordStudioAudioState(true);
        }
      }
    };

    const handleStudioViewportResize = () => {
      if (this.isNAxisStudioOpen) {
        syncNAxisStudioScale();
      }
    };
    window.addEventListener('resize', handleStudioViewportResize);
    if (typeof window !== 'undefined' && window.visualViewport && typeof window.visualViewport.addEventListener === 'function') {
      window.visualViewport.addEventListener('resize', handleStudioViewportResize);
    }
    if (typeof ResizeObserver === 'function') {
      const studioRo = new ResizeObserver(handleStudioViewportResize);
      studioRo.observe(modal);
    }

    this.openNAxisStudioModal = openModal;
    this.closeNAxisStudioModal = closeModal;
    this.getNAxisStudioState = getNAxisStudioState;

    // 좌측 레일 버튼(#btnRailNAxis)은 data-panel="panelToolkit"을 통해 initRailDrawer()에서 표준 서랍 토글로 제어
    if (btnRail && !btnRail.dataset.panel) btnRail.onclick = () => this.openMathToolkitHub();
    if (btnQuick) btnQuick.onclick = () => openModal();
    if (btnClose) btnClose.onclick = () => {
      if (isReplayLocked()) return;
      closeModal();
    };

    // 🌟 [캔버스 삽입]: 깨끗한 3개 그래프(겉함수 · 90° 속함수 · 합성함수) + 좌표축을 판서용 카드로 삽입!
    if (btnArchive) {
      btnArchive.onclick = (e) => {
        e.stopPropagation();
        if (isReplayLocked()) return;
        const exported = renderCompositeThreeGraphBoardCardDataUrl();
        const curStudioState = getNAxisStudioState();
        const toolkitCardPayload = {
          toolId: 'n_axis_composite',
          title: '합성함수 스튜디오',
          state: curStudioState
        };
        let studioSnapshotStr = null;
        try {
          const baseSnap = JSON.parse(this.getPureGraphSnapshot());
          baseSnap.isToolkitCard = true;
          baseSnap.toolkitCard = toolkitCardPayload;
          baseSnap.isNAxisStudioCard = true;
          baseSnap.isPipLocked = true;
          baseSnap.graphs = [];
          baseSnap.nAxisStudioState = curStudioState;
          studioSnapshotStr = JSON.stringify(baseSnap);
        } catch (_) {
          studioSnapshotStr = JSON.stringify({
            isToolkitCard: true,
            toolkitCard: toolkitCardPayload,
            isNAxisStudioCard: true,
            isPipLocked: true,
            graphs: [],
            nAxisStudioState: curStudioState
          });
        }

        const wasInBoardMode = Boolean(this.isGraphCovered);
        if (typeof this._pushWorkspaceUndoSnapshot === 'function') {
          this._pushWorkspaceUndoSnapshot('↺ 합성함수 다이어그램 삽입 취소됨', '↻ 합성함수 다이어그램 다시 삽입됨');
        }

        closeModal();

        const vw = window.innerWidth || 1280;
        const vh = window.innerHeight || 800;
        const insertCardW = Math.round(Math.min(540, Math.max(340, vw * 0.40)));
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
        this.showToast('합성함수 3-그래프 도면을 캔버스에 삽입했습니다. 펜이나 직선으로 보조선을 그어 필기해 보세요.');
      };
    }

    // --- 포인터 조작: 개형 핸들 드래그 vs 입력 x 레이저 스크러빙 자동 분기 ---
    const getLogicalPointerPos = (e) => {
      const rect = canvas.getBoundingClientRect();
      const sx = (e.clientX - rect.left) * (LOGICAL_W / Math.max(1, rect.width));
      const sy = (e.clientY - rect.top) * (LOGICAL_H / Math.max(1, rect.height));
      return { mx: sx, my: sy };
    };

    const hitTestStudioHandle = (mx, my, isTouch) => {
      if (isAutoPlaying) return null;
      const hitRadius = isTouch ? 20 : 14;
      const allHandles = [
        ...getInteractiveHandlesForSlot(slotF, 'F'),
        ...getInteractiveHandlesForSlot(slotG, 'G')
      ];
      let best = null;
      let bestDist = hitRadius;
      for (const h of allHandles) {
        const d = Math.hypot(mx - h.sx, my - h.sy);
        if (d <= bestDist) {
          bestDist = d;
          best = h;
        }
      }
      return best;
    };

    const scrubFromLogicalPos = (mx, my) => {
      if (isAutoPlaying) return;
      let nextX = null;
      if (mx < midX && my > midY) {
        const clampedY = Math.max(midY + BOT_QUAD_PAD_TOP, Math.min(LOGICAL_H - BOT_QUAD_PAD_BOT, my));
        nextX = fromScreenLeftX(clampedY);
      } else if (mx >= midX && my <= midY) {
        const w = (LOGICAL_W - midX) - RIGHT_QUAD_PAD_X * 2;
        const clampedX = Math.max(midX + RIGHT_QUAD_PAD_X, Math.min(LOGICAL_W - RIGHT_QUAD_PAD_X, mx));
        nextX = xMin + ((clampedX - (midX + RIGHT_QUAD_PAD_X)) / Math.max(1, w)) * (xMax - xMin);
      } else if (mx < midX && my <= midY) {
        const targetT = fromScreenT(Math.max(LEFT_QUAD_PAD_X, Math.min(midX - LEFT_QUAD_PAD_X, mx)));
        let bestX = currentX, bestDiff = Infinity;
        const M = 240;
        for (let i = 0; i <= M; i++) {
          const candX = xMin + (i / M) * (xMax - xMin);
          const candT = evalG(candX);
          if (isFinite(candT)) {
            const d = Math.abs(candT - targetT) + Math.abs(candX - currentX) * 0.06;
            if (d < bestDiff) { bestDiff = d; bestX = candX; }
          }
        }
        nextX = bestX;
      }

      if (nextX !== null && isFinite(nextX)) {
        currentX = applyCriticalSnap(nextX);
        if (sliderX) sliderX.value = currentX;
        renderStudio();
      }
    };

    canvas.addEventListener('pointerdown', (e) => {
      if (isReplayLocked()) return;
      if (e.button !== 0 && e.pointerType !== 'pen' && e.pointerType !== 'touch') return;
      if (isAutoPlaying) stopAutoPlay();

      const { mx, my } = getLogicalPointerPos(e);
      const hitH = hitTestStudioHandle(mx, my, e.pointerType === 'touch' || e.pointerType === 'pen');
      if (hitH) {
        const targetSlot = hitH.slotRole === 'F' ? slotF : slotG;
        draggingHandleState = {
          ...hitH,
          initU: hitH.u,
          initV: hitH.v,
          initOutScale: targetSlot.outScale ?? 1.0,
          initOutShift: targetSlot.outShift ?? 0.0
        };
        canvas.style.cursor = 'grabbing';
        try { canvas.setPointerCapture(e.pointerId); } catch (_) { }
        renderStudio();
        recordStudioAudioState(true);
        return;
      }

      if (mx >= midX && my >= midY) return;

      isScrubbingCanvas = true;
      try { canvas.setPointerCapture(e.pointerId); } catch (_) { }
      scrubFromLogicalPos(mx, my);
      recordStudioAudioState(true);
    });

    canvas.addEventListener('pointermove', (e) => {
      if (isReplayLocked()) return;
      const { mx, my } = getLogicalPointerPos(e);
      if (draggingHandleState) {
        applyHandleDragMove(draggingHandleState, mx, my, e.altKey);
        renderStudio();
        recordStudioAudioState(false);
        return;
      }
      if (isScrubbingCanvas) {
        scrubFromLogicalPos(mx, my);
        recordStudioAudioState(false);
        return;
      }
      if (!isAutoPlaying) {
        const hitH = hitTestStudioHandle(mx, my, false);
        const prevKey = hoveredHandleInfo ? `${hoveredHandleInfo.slotRole}_${hoveredHandleInfo.mode}_${hoveredHandleInfo.idx}` : '';
        const nextKey = hitH ? `${hitH.slotRole}_${hitH.mode}_${hitH.idx}` : '';
        if (prevKey !== nextKey) {
          hoveredHandleInfo = hitH;
          canvas.style.cursor = hitH ? 'grab' : 'crosshair';
          renderStudio();
          recordStudioAudioState(true);
        }
      }
    });

    const finishPointerInteraction = (e) => {
      if (isReplayLocked()) return;
      if (draggingHandleState) {
        draggingHandleState = null;
        activeGuideSnapInfo = null;
        canvas.style.cursor = hoveredHandleInfo ? 'grab' : 'crosshair';
        computeCriticalSnapPoints();
        invalidateStaticStudioCache();
        renderStudio();
        recordStudioAudioState(true);
        try { canvas.releasePointerCapture(e.pointerId); } catch (_) { }
        return;
      }
      if (isScrubbingCanvas) {
        isScrubbingCanvas = false;
        renderStudio();
        recordStudioAudioState(true);
        try { canvas.releasePointerCapture(e.pointerId); } catch (_) { }
      }
    };
    canvas.addEventListener('pointerup', finishPointerInteraction);
    canvas.addEventListener('pointercancel', finishPointerInteraction);

    if (sliderX) {
      const endSliderDrag = () => {
        if (isReplayLocked()) return;
        if (isSliderDragging) {
          isSliderDragging = false;
          renderStudio();
          recordStudioAudioState(true);
        }
      };
      sliderX.addEventListener('pointerdown', () => {
        if (isReplayLocked()) return;
        if (!isSliderDragging) {
          isSliderDragging = true;
          renderStudio();
          recordStudioAudioState(true);
        }
      });
      sliderX.addEventListener('pointerup', endSliderDrag);
      sliderX.addEventListener('pointercancel', endSliderDrag);
      sliderX.addEventListener('change', endSliderDrag);
      sliderX.addEventListener('blur', endSliderDrag);
      sliderX.addEventListener('input', (e) => {
        if (isReplayLocked()) return;
        if (isAutoPlaying) stopAutoPlay();
        const rawX = parseFloat(e.target.value);
        if (isFinite(rawX)) {
          currentX = applyCriticalSnap(rawX);
          renderStudio();
          recordStudioAudioState(false);
        }
      });
    }

    if (btnAutoPlay) {
      btnAutoPlay.addEventListener('click', () => {
        if (isReplayLocked()) return;
        if (isAutoPlaying) {
          stopAutoPlay();
          renderStudio();
          recordStudioAudioState(true);
        } else {
          isAutoPlaying = true;
          lastAutoPlayTs = performance.now();
          btnAutoPlay.classList.add('is-playing');
          btnAutoPlay.innerHTML = ICON_STUDIO_PAUSE;
          if (currentX >= xMax - (xMax - xMin) * 0.02) currentX = xMin;
          recordStudioAudioState(true);
          loopAutoPlay(lastAutoPlayTs);
        }
      });
    }

    modal.querySelectorAll('.n-axis-speed-btn').forEach(btn => {
      btn.addEventListener('click', (e) => {
        if (isReplayLocked()) return;
        const spd = parseFloat(e.currentTarget.dataset.speed);
        if (!isNaN(spd)) {
          playSpeed = spd;
          modal.querySelectorAll('.n-axis-speed-btn').forEach(b => b.classList.toggle('active', b === e.currentTarget));
          recordStudioAudioState(true);
        }
      });
    });

    if (btnAutoFit) {
      btnAutoFit.addEventListener('click', () => {
        if (isReplayLocked()) return;
        autoFitRange(false);
        renderStudio();
        recordStudioAudioState(true);
      });
    }

    if (btnSwap) {
      btnSwap.addEventListener('click', () => {
        if (isReplayLocked()) return;
        const prevG = cloneSlot(slotG);
        const prevF = cloneSlot(slotF);
        slotG = prevF;
        slotF = prevG;
        autoFitRange(true);
        invalidateStaticStudioCache();
        syncSlotControllerUI();
        renderStudio();
        recordStudioAudioState(true);
      });
    }

    window.addEventListener('keydown', (e) => {
      if (isReplayLocked()) return;
      if (e.key === 'Escape') {
        const noticeModal = document.getElementById('modalNAxisSetupNotice');
        if (noticeModal && noticeModal.classList.contains('show') && typeof this.closeNAxisSetupNoticeModal === 'function') {
          e.preventDefault();
          this.closeNAxisSetupNoticeModal();
          return;
        }
        if (this.isNAxisStudioOpen) {
          e.preventDefault();
          closeModal();
          return;
        }
        if (typeof this._activeToolkitCloseFn === 'function') {
          e.preventDefault();
          const closeCustomFn = this._activeToolkitCloseFn;
          this.closeToolkitModalSession();
          closeCustomFn();
          return;
        }
        if (this.isMathToolkitOpen && typeof this.closeMathToolkitHub === 'function') {
          e.preventDefault();
          this.closeMathToolkitHub();
          return;
        }
      }
      if (e.code === 'Space' && this.isNAxisStudioOpen && !e.ctrlKey && !e.metaKey && !e.altKey) {
        const tag = (e.target && e.target.tagName) ? e.target.tagName.toUpperCase() : '';
        if (tag !== 'BUTTON' && tag !== 'INPUT') {
          e.preventDefault();
          if (btnAutoPlay) btnAutoPlay.click();
        }
      }
    });
  };

  // =========================================================================
  // 4. 100% 순수 벡터 3D 쌓기나무 스튜디오 (#modalBlockStudio)
  // =========================================================================
  const BLOCK_CUBE_FACES = [
    { name: 'top',    nx:  0, ny:  1, nz:  0, fill: '#fbd38d', verts: [[-0.5,0.5,-0.5],[0.5,0.5,-0.5],[0.5,0.5,0.5],[-0.5,0.5,0.5]] },
    { name: 'bottom', nx:  0, ny: -1, nz:  0, fill: '#dd8b2a', verts: [[-0.5,-0.5,0.5],[0.5,-0.5,0.5],[0.5,-0.5,-0.5],[-0.5,-0.5,-0.5]] },
    { name: 'front',  nx:  0, ny:  0, nz:  1, fill: '#f6ad55', verts: [[-0.5,-0.5,0.5],[0.5,-0.5,0.5],[0.5,0.5,0.5],[-0.5,0.5,0.5]] },
    { name: 'back',   nx:  0, ny:  0, nz: -1, fill: '#f6ad55', verts: [[0.5,-0.5,-0.5],[-0.5,-0.5,-0.5],[-0.5,0.5,-0.5],[0.5,0.5,-0.5]] },
    { name: 'right',  nx:  1, ny:  0, nz:  0, fill: '#dd8b2a', verts: [[0.5,-0.5,0.5],[0.5,-0.5,-0.5],[0.5,0.5,-0.5],[0.5,0.5,0.5]] },
    { name: 'left',   nx: -1, ny:  0, nz:  0, fill: '#dd8b2a', verts: [[-0.5,-0.5,-0.5],[-0.5,-0.5,0.5],[-0.5,0.5,0.5],[-0.5,0.5,-0.5]] }
  ];

  function drawBlockCubeFaceFast(targetCtx, bObj, cxScreen, cyScreen, s, verts, fill, stroke, lw) {
    const ux_x = bObj.ux_x * s, ux_y = bObj.ux_y * s;
    const uy_y = bObj.uy_y * s;
    const uz_x = bObj.uz_x * s, uz_y = bObj.uz_y * s;

    const v0 = verts[0], v1 = verts[1], v2 = verts[2], v3 = verts[3];
    const x0 = cxScreen + v0[0] * ux_x + v0[2] * uz_x;
    const y0 = cyScreen + v0[0] * ux_y + v0[1] * uy_y + v0[2] * uz_y;
    const x1 = cxScreen + v1[0] * ux_x + v1[2] * uz_x;
    const y1 = cyScreen + v1[0] * ux_y + v1[1] * uy_y + v1[2] * uz_y;
    const x2 = cxScreen + v2[0] * ux_x + v2[2] * uz_x;
    const y2 = cyScreen + v2[0] * ux_y + v2[1] * uy_y + v2[2] * uz_y;
    const x3 = cxScreen + v3[0] * ux_x + v3[2] * uz_x;
    const y3 = cyScreen + v3[0] * ux_y + v3[1] * uy_y + v3[2] * uz_y;

    targetCtx.beginPath();
    targetCtx.moveTo(x0, y0);
    targetCtx.lineTo(x1, y1);
    targetCtx.lineTo(x2, y2);
    targetCtx.lineTo(x3, y3);
    targetCtx.closePath();
    if (fill) {
      targetCtx.fillStyle = fill;
      targetCtx.fill();
    }
    if (stroke && lw > 0.15) {
      targetCtx.strokeStyle = stroke;
      targetCtx.lineWidth = lw;
      targetCtx.stroke();
    }
  }

  // 칠판 PiP 카드 실시간 확대/축소 · 도장(S) · Ctrl+C 클립보드 · PDF 출력 공용 1:1 등방 순수 벡터 렌더러
  GraphApp.prototype.renderBlockStudioBoardCardDiagram = function (stateObj, opts = null) {
    const baseW = 1040;
    const baseH = 680;
    const aspect = baseH / baseW;
    if (!stateObj || typeof stateObj !== 'object' || !Array.isArray(stateObj.cols) || stateObj.cols.length === 0) {
      return { dataUrl: '', offCanvas: null, aspect, rendered: false };
    }

    const forceLightPrint = Boolean(opts && opts.forceLightPrint);
    const skipDataUrl = Boolean(opts && opts.skipDataUrl);
    const directCtx = (opts && opts.targetCtx) ? opts.targetCtx : null;
    const drawW = (directCtx && typeof opts.targetW === 'number' && opts.targetW > 2) ? opts.targetW : baseW;
    const drawH = (directCtx && typeof opts.targetH === 'number' && opts.targetH > 2) ? opts.targetH : baseH;
    const dpr = 2;

    let offCv = null;
    let octx = directCtx;
    if (!directCtx) {
      if (typeof document === 'undefined') {
        return { dataUrl: '', offCanvas: null, aspect, rendered: false };
      }
      offCv = document.createElement('canvas');
      offCv.width = baseW * dpr;
      offCv.height = baseH * dpr;
      octx = offCv.getContext('2d');
    }
    if (!octx) {
      return { dataUrl: '', offCanvas: null, aspect, rendered: false };
    }

    const colMap = new Map();
    const cols = [];
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity, maxH = 0;
    for (let i = 0; i < stateObj.cols.length; i++) {
      const row = stateObj.cols[i];
      if (!Array.isArray(row) || row.length < 3) continue;
      const gx = Math.round(Number(row[0]) || 0);
      const gz = Math.round(Number(row[1]) || 0);
      const h = Math.max(0, Math.min(100, Math.round(Number(row[2]) || 0)));
      if (h <= 0) continue;
      const key = `${gx},${gz}`;
      if (colMap.has(key)) continue;
      colMap.set(key, h);
      cols.push({ gx, gz, h, depth2D: 0 });
      if (gx < minX) minX = gx;
      if (gx > maxX) maxX = gx;
      if (gz < minZ) minZ = gz;
      if (gz > maxZ) maxZ = gz;
      if (h > maxH) maxH = h;
    }
    if (cols.length === 0) {
      return { dataUrl: '', offCanvas: null, aspect, rendered: false };
    }

    const getColH = (gx, gz) => colMap.get(`${gx},${gz}`) || 0;

    const curTheme = (this.canvasThemes && this.canvasThemes[this.currentThemeKey]) || null;
    const isLight = forceLightPrint ? true : (curTheme ? (curTheme.isLight !== false) : (typeof document !== 'undefined' && document.body && document.body.classList.contains('theme-light')));
    const isMono = Boolean(this.isMonochromeMode);
    const bgCol = (forceLightPrint || isMono) ? '#ffffff' : ((curTheme && curTheme.bg) ? curTheme.bg : (isLight ? '#ffffff' : '#0f1e19'));

    const yaw = (typeof stateObj.yaw === 'number' && isFinite(stateObj.yaw)) ? stateObj.yaw : 0.58;
    const pitch = (typeof stateObj.pitch === 'number' && isFinite(stateObj.pitch)) ? stateObj.pitch : 0.52;
    const showNums = Boolean(stateObj.showTopNumbers);

    const pivotX = (minX + maxX) * 0.5;
    const pivotZ = (minZ + maxZ) * 0.5;
    const pivotY = maxH * 0.5;

    const spanX = maxX - minX + 1;
    const spanZ = maxZ - minZ + 1;
    const spanY = Math.max(1.4, maxH);

    const cosY = Math.cos(yaw), sinY = Math.sin(yaw);
    const cosP = Math.cos(pitch), sinP = Math.sin(pitch);
    const absCosP = Math.abs(cosP), absSinP = Math.abs(sinP);

    const horizDiam = Math.max(4.4, Math.hypot(spanX, spanZ) + 2.3);
    const vertNeed = Math.max(3.8, spanY * absCosP + horizDiam * absSinP + 1.7);

    const padPx = Math.max(14, Math.min(drawW, drawH) * 0.055);
    const availW = Math.max(40, drawW - padPx * 2);
    const availH = Math.max(40, drawH - padPx * 2);
    const scale = Math.max(1.2, Math.min(availW / horizDiam, availH / vertNeed));
    const cx = drawW * 0.5;
    const cy = drawH * 0.5;

    const b = {
      cx, cy, scale,
      ux_x: cosY * scale, ux_y: sinY * sinP * scale, ux_z: sinY * cosP,
      uy_x: 0,            uy_y: -cosP * scale,        uy_z: sinP,
      uz_x: -sinY * scale,uz_y: cosY * sinP * scale,  uz_z: cosY * cosP,
      vx: sinY * cosP,    vy: sinP,                   vz: cosY * cosP
    };

    const projX = (wx, wz) => b.cx + (wx - pivotX) * b.ux_x + (wz - pivotZ) * b.uz_x;
    const projY = (wx, wy, wz) => b.cy + (wx - pivotX) * b.ux_y + (wy - pivotY) * b.uy_y + (wz - pivotZ) * b.uz_y;

    octx.save();
    if (!directCtx) {
      octx.scale(dpr, dpr);
    }
    octx.beginPath();
    octx.rect(0, 0, drawW, drawH);
    octx.clip();

    octx.fillStyle = bgCol;
    octx.fillRect(0, 0, drawW, drawH);
    octx.lineJoin = 'round';

    // 바닥 기준 격자 & '▲ 앞' 방향 표식 (시점 이해 보조)
    if (b.vy > 0.02) {
      const gridStep = scale < 6 ? 5 : (scale < 14 ? 2 : 1);
      const halfSpan = Math.max(2, Math.ceil((Math.max(spanX, spanZ) * 0.5 + 1.5) / gridStep) * gridStep);
      const cX = Math.round(pivotX / gridStep) * gridStep;
      const cZ = Math.round(pivotZ / gridStep) * gridStep;
      const xMinG = cX - halfSpan - 0.5, xMaxG = cX + halfSpan + 0.5;
      const zMinG = cZ - halfSpan - 0.5, zMaxG = cZ + halfSpan + 0.5;

      octx.strokeStyle = isLight ? 'rgba(148, 163, 184, 0.34)' : 'rgba(148, 163, 184, 0.22)';
      octx.lineWidth = Math.max(0.8, Math.min(1.3, scale * 0.016));
      octx.beginPath();
      for (let i = -halfSpan; i <= halfSpan + gridStep; i += gridStep) {
        const xL = cX + i - 0.5;
        if (xL >= xMinG - 1e-4 && xL <= xMaxG + 1e-4) {
          octx.moveTo(projX(xL, zMinG), projY(xL, 0, zMinG));
          octx.lineTo(projX(xL, zMaxG), projY(xL, 0, zMaxG));
        }
        const zL = cZ + i - 0.5;
        if (zL >= zMinG - 1e-4 && zL <= zMaxG + 1e-4) {
          octx.moveTo(projX(xMinG, zL), projY(xMinG, 0, zL));
          octx.lineTo(projX(xMaxG, zL), projY(xMaxG, 0, zL));
        }
      }
      octx.stroke();

      const labelZ = maxZ + Math.max(1.2, 16 / Math.max(6, scale));
      const fontPx = Math.max(10, Math.min(15, Math.round(scale * 0.22)));
      octx.font = `800 ${fontPx}px Pretendard, -apple-system, sans-serif`;
      octx.fillStyle = isLight ? 'rgba(37, 99, 235, 0.85)' : 'rgba(96, 165, 250, 0.9)';
      octx.textAlign = 'center';
      octx.textBaseline = 'middle';
      octx.fillText('▲ 앞', projX(pivotX, labelZ), projY(pivotX, 0, labelZ));
    } else {
      const halfLine = Math.max(3, Math.max(spanX, spanZ) * 0.85 + 1.5);
      const floorY = projY(pivotX, 0, pivotZ);
      octx.strokeStyle = isLight ? 'rgba(148, 163, 184, 0.48)' : 'rgba(148, 163, 184, 0.32)';
      octx.lineWidth = 1.2;
      octx.beginPath();
      octx.moveTo(cx - halfLine * scale, floorY);
      octx.lineTo(cx + halfLine * scale, floorY);
      octx.stroke();
    }

    const activeFaces = [];
    for (let fi = 0; fi < 6; fi++) {
      const f = BLOCK_CUBE_FACES[fi];
      if (f.nx * b.vx + f.ny * b.vy + f.nz * b.vz > 1e-5) activeFaces.push(f);
    }

    for (let i = 0; i < cols.length; i++) {
      cols[i].depth2D = cols[i].gx * b.vx + cols[i].gz * b.vz;
    }
    cols.sort((a, c) => a.depth2D - c.depth2D);

    const blockStrokeLw = scale < 4 ? 0 : Math.max(0.45, Math.min(1.9, scale * 0.032));
    const upwardOrder = b.vy >= 0;
    const numFont = (showNums && b.vy > 0.12 && scale >= 11)
      ? `900 ${Math.max(9, Math.min(26, Math.round(scale * 0.4)))}px Pretendard, -apple-system, sans-serif`
      : null;
    const numAlpha = numFont ? Math.min(1, (b.vy - 0.12) / 0.18) : 0;

    for (let ci = 0; ci < cols.length; ci++) {
      const col = cols[ci];
      const gx = col.gx, gz = col.gz, hCount = col.h;
      const nFront = getColH(gx, gz + 1);
      const nBack = getColH(gx, gz - 1);
      const nRight = getColH(gx + 1, gz);
      const nLeft = getColH(gx - 1, gz);

      const colBaseX = projX(gx, gz);
      const colBaseY = projY(gx, 0, gz);

      const startL = upwardOrder ? 0 : (hCount - 1);
      const endL = upwardOrder ? hCount : -1;
      const stepL = upwardOrder ? 1 : -1;

      for (let l = startL; l !== endL; l += stepL) {
        const isTop = (l === hCount - 1);
        const wy = l + 0.5;
        const cyCube = colBaseY + wy * b.uy_y;

        for (let af = 0; af < activeFaces.length; af++) {
          const f = activeFaces[af];
          if (f.ny === 1 && !isTop) continue;
          if (f.ny === -1 && l > 0) continue;
          if (f.nz === 1 && nFront > l) continue;
          if (f.nz === -1 && nBack > l) continue;
          if (f.nx === 1 && nRight > l) continue;
          if (f.nx === -1 && nLeft > l) continue;
          drawBlockCubeFaceFast(octx, b, colBaseX, cyCube, 1, f.verts, f.fill, '#78350f', blockStrokeLw);
        }

        if (numFont && isTop) {
          const topY = cyCube + 0.5 * b.uy_y;
          octx.save();
          octx.globalAlpha = numAlpha;
          octx.font = numFont;
          octx.fillStyle = '#451a03';
          octx.textAlign = 'center';
          octx.textBaseline = 'middle';
          octx.fillText(String(hCount), colBaseX, topY + 0.5);
          octx.restore();
        }
      }
    }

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

  GraphApp.prototype.initBlockStudio3DModal = function () {
    if (this._blockStudio3DInitialized) return;
    this._blockStudio3DInitialized = true;
    this.isBlockStudioOpen = false;

    const modal = document.getElementById('modalBlockStudio');
    const canvas = document.getElementById('blockStudioCanvas');
    if (!modal || !canvas) return;
    if (modal.dataset) {
      modal.dataset.toolkitReplayModal = 'block_studio_3d';
    }

    const ctx = canvas.getContext('2d');
    const studioHeaderEl = modal.querySelector('.block-studio-header');
    const studioBodyEl = modal.querySelector('.block-studio-body');
    const leftDockEl = modal.querySelector('.block-st-left-dock');
    const viewsDockEl = modal.querySelector('.block-st-views-dock');
    const btnArchive = document.getElementById('btnBlockArchiveToBoard');
    const btnClose = document.getElementById('btnCloseBlockStudio');

    const btnAdd = document.getElementById('btnBlockModeAdd');
    const btnRemove = document.getElementById('btnBlockModeRemove');
    const btnTopNum = document.getElementById('btnBlockTopNum');
    const btnClear = document.getElementById('btnBlockClear');
    const countTagEl = document.getElementById('lblBlockCountTag');

    const btnViewIso = document.getElementById('btnBlockViewIso');
    const btnViewTop = document.getElementById('btnBlockViewTop');
    const btnViewFront = document.getElementById('btnBlockViewFront');
    const btnViewLeft = document.getElementById('btnBlockViewLeft');
    const btnViewRight = document.getElementById('btnBlockViewRight');

    modal.addEventListener('pointerenter', () => {
      if (this.virtualStylusEl && !this.isAudioPlaying) {
        this.virtualStylusEl.style.display = 'none';
      }
    });

    const MAX_STACK_HEIGHT = 100;
    const HOLD_TO_SLIDE_MS = 170;
    const SWIPE_ORBIT_THRESHOLD_PX = 9;
    const VIEW_TRANSITION_DURATION_MS = 1050;
    const DEFAULT_YAW = 0.58;
    const DEFAULT_PITCH = 0.52;

    const blocks = new Map();
    const spawnAnims = new Map();

    let columnsList = [];
    let columnsStructureDirty = true;
    let lastSortedVx = NaN;
    let lastSortedVz = NaN;

    let buildMode = 'add';
    let tempStylusEraserActive = false;
    let showTopNumbers = false;

    let camYaw = DEFAULT_YAW;
    let camPitch = DEFAULT_PITCH;
    let userZoom = 1.0;

    let boundsCache = { minX: 0, maxX: 1, minZ: 0, maxZ: 1, maxH: 2, total: 0 };
    let camPivotX = 0.5;
    let camPivotY = 1.0;
    let camPivotZ = 0.5;
    let camScale = 64;
    let isFirstFrame = true;
    let lastFrameTime = performance.now();

    let activePreset = 'iso';
    let camAnim = null;

    let viewMetrics = { cx: 0, cy: 0, scale: 64 };
    let logicalW = 1140;
    let logicalH = 680;
    let bodyScale = 1;
    let lastScaledModalW = 0;
    let lastScaledModalH = 0;
    let isPortraitCompact = false;
    let isCameraSettling = false;
    let wasAnimatingInTick = false;
    let replayRenderOverride = null;
    let lastAppliedReplayStaticSig = '';
    let hitTableDirty = true;
    let blockHitPolys = [];

    const gesture = {
      phase: 'idle',
      pointerId: null,
      pointerType: 'mouse',
      effectiveMode: 'add',
      downX: 0,
      downY: 0,
      orbitStartX: 0,
      orbitStartY: 0,
      startYaw: 0,
      startPitch: 0,
      targetCell: null,
      hoverCell: null,
      holdTimer: null
    };

    let pendingHoverEvent = null;
    let hoverRafId = null;
    let rafId = null;

    const activePointers = new Map();
    const touchPointers = new Map();
    let lastPinchDist = null;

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

    const cellKey = (gx, gz) => `${gx},${gz}`;
    const getHeight = (gx, gz) => {
      const entry = blocks.get(cellKey(gx, gz));
      return entry ? entry.h : 0;
    };
    const setHeight = (gx, gz, h) => {
      const k = cellKey(gx, gz);
      if (h <= 0) {
        blocks.delete(k);
      } else {
        const existing = blocks.get(k);
        if (existing) existing.h = h;
        else blocks.set(k, { gx, gz, h, depth2D: 0 });
      }
      columnsStructureDirty = true;
      hitTableDirty = true;
    };

    const isEraserOrSecondaryButton = (e) => {
      if (!e) return false;
      if (typeof this.isStylusEraserEvent === 'function' && this.isStylusEraserEvent(e)) return true;
      if (typeof e.buttons === 'number' && (e.buttons & 32) !== 0) return true;
      if (e.button === 5 || e.button === 2) return true;
      if (typeof e.buttons === 'number' && (e.buttons & 2) !== 0) return true;
      return false;
    };

    const getActiveEffectiveMode = () => (tempStylusEraserActive ? 'remove' : buildMode);

    const syncModeButtonsUI = () => {
      const eff = getActiveEffectiveMode();
      if (btnAdd) btnAdd.classList.toggle('on-add', eff === 'add');
      if (btnRemove) btnRemove.classList.toggle('on-remove', eff === 'remove');
    };

    const syncTopNumButtonUI = () => {
      if (btnTopNum) btnTopNum.classList.toggle('is-on', Boolean(showTopNumbers));
    };

    const syncViewCardHighlight = () => {
      if (btnViewIso) btnViewIso.classList.toggle('active', activePreset === 'iso');
      if (btnViewTop) btnViewTop.classList.toggle('active', activePreset === 'top');
      if (btnViewFront) btnViewFront.classList.toggle('active', activePreset === 'front');
      if (btnViewLeft) btnViewLeft.classList.toggle('active', activePreset === 'left');
      if (btnViewRight) btnViewRight.classList.toggle('active', activePreset === 'right');
    };

    const recomputeBoundsCache = () => {
      if (blocks.size === 0) {
        boundsCache = { minX: -1, maxX: 1, minZ: -1, maxZ: 1, maxH: 0, total: 0 };
        return;
      }
      let total = 0;
      let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity, maxH = 0;
      for (const entry of blocks.values()) {
        total += entry.h;
        if (entry.gx < minX) minX = entry.gx;
        if (entry.gx > maxX) maxX = entry.gx;
        if (entry.gz < minZ) minZ = entry.gz;
        if (entry.gz > maxZ) maxZ = entry.gz;
        if (entry.h > maxH) maxH = entry.h;
      }
      boundsCache = { minX, maxX, minZ, maxZ, maxH, total };
    };

    const syncBlockStudioScale = (forcePortrait = null) => {
      if (!studioBodyEl || modal.style.display === 'none') return;
      const mW = modal.clientWidth || window.innerWidth || 1140;
      const mH = modal.clientHeight || window.innerHeight || 728;
      lastScaledModalW = mW;
      lastScaledModalH = mH;
      const innerW = Math.max(240, mW - 24);
      const innerH = Math.max(180, mH - 24);
      const headerH = (studioHeaderEl && studioHeaderEl.offsetHeight) ? studioHeaderEl.offsetHeight : 48;
      const availW = Math.max(220, innerW * 0.98 - 2);
      const availH = Math.max(132, innerH * 0.98 - headerH - 2);

      isPortraitCompact = (typeof forcePortrait === 'boolean')
        ? forcePortrait
        : ((availW <= 560) && (availH >= availW * 0.92));
      studioBodyEl.classList.toggle('is-portrait-compact', isPortraitCompact);

      logicalW = isPortraitCompact ? 440 : 1140;
      logicalH = isPortraitCompact ? 640 : 680;
      const rawScale = Math.min(1, availW / logicalW, availH / logicalH);
      const bodyW = Math.max(180, Math.round(logicalW * rawScale));
      const bodyH = Math.max(132, Math.round(logicalH * rawScale));
      bodyScale = Math.min(bodyW / logicalW, bodyH / logicalH);

      studioBodyEl.style.width = `${bodyW}px`;
      studioBodyEl.style.height = `${bodyH}px`;
      studioBodyEl.style.setProperty('--block-st-scale', bodyScale.toFixed(5));
      hitTableDirty = true;
    };

    const computeAutoFrameTargets = (w, h) => {
      const safeLeft = isPortraitCompact ? 14 : (16 + 118 + 14);
      const safeRight = isPortraitCompact
        ? Math.max(120, w - 14)
        : Math.max(safeLeft + 120, w - (16 + 186 + 14));
      const safeTop = isPortraitCompact ? 68 : 20;
      const safeBottom = isPortraitCompact ? Math.max(150, h - 104) : Math.max(120, h - 20);

      const availW = Math.max(110, safeRight - safeLeft);
      const availH = Math.max(110, safeBottom - safeTop);
      const safeCx = (safeLeft + safeRight) * 0.5;
      const safeCy = (safeTop + safeBottom) * 0.5;

      const hasBlocks = blocks.size > 0;
      const { minX, maxX, minZ, maxZ, maxH } = boundsCache;

      const targetX = hasBlocks ? (minX + maxX) * 0.5 : 0;
      const targetZ = hasBlocks ? (minZ + maxZ) * 0.5 : 0;
      const targetY = hasBlocks ? (maxH * 0.5) : 0.75;

      const spanX = hasBlocks ? (maxX - minX + 1) : 3;
      const spanZ = hasBlocks ? (maxZ - minZ + 1) : 3;
      const spanY = hasBlocks ? Math.max(1.5, maxH) : 2;

      const marginCells = 3.6;
      const horizDiam = Math.max(isPortraitCompact ? 5.4 : 6.4, Math.hypot(spanX, spanZ) + marginCells);

      const cosP = Math.abs(Math.cos(camPitch));
      const sinP = Math.abs(Math.sin(camPitch));
      const exactProjH = spanY * cosP + horizDiam * sinP + 2.2;
      const vertNeed = Math.max(isPortraitCompact ? 5.0 : 5.8, exactProjH);

      const fitScale = Math.min(availW / horizDiam, availH / vertNeed);
      const clampedBase = Math.max(1.2, Math.min(isPortraitCompact ? 70 : 84, fitScale));
      const targetScale = Math.max(1.2, Math.min(125, clampedBase * userZoom));

      return { targetX, targetY, targetZ, targetScale, safeCx, safeCy };
    };

    const shortestAngleDelta = (from, to) => {
      let d = (to - from) % (Math.PI * 2);
      if (d > Math.PI) d -= Math.PI * 2;
      if (d < -Math.PI) d += Math.PI * 2;
      return d;
    };

    const easeInOutCubic = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

    const basis = {
      cx: 0, cy: 0, scale: 64,
      ux_x: 0, ux_y: 0, ux_z: 0,
      uy_x: 0, uy_y: 0, uy_z: 0,
      uz_x: 0, uz_y: 0, uz_z: 0,
      vx: 0, vy: 0, vz: 0
    };

    const updateBasis = () => {
      const { cx, cy, scale } = viewMetrics;
      const cosY = Math.cos(camYaw), sinY = Math.sin(camYaw);
      const cosP = Math.cos(camPitch), sinP = Math.sin(camPitch);

      basis.cx = cx; basis.cy = cy; basis.scale = scale;
      basis.ux_x = cosY * scale;  basis.ux_y = sinY * sinP * scale; basis.ux_z = sinY * cosP;
      basis.uy_x = 0;             basis.uy_y = -cosP * scale;       basis.uy_z = sinP;
      basis.uz_x = -sinY * scale; basis.uz_y = cosY * sinP * scale; basis.uz_z = cosY * cosP;
      basis.vx = sinY * cosP;     basis.vy = sinP;                  basis.vz = cosY * cosP;
    };

    const projectWorldX = (wx, wy, wz) => (
      basis.cx + (wx - camPivotX) * basis.ux_x + (wz - camPivotZ) * basis.uz_x
    );
    const projectWorldY = (wx, wy, wz) => (
      basis.cy + (wx - camPivotX) * basis.ux_y + (wy - camPivotY) * basis.uy_y + (wz - camPivotZ) * basis.uz_y
    );

    const screenToInfiniteFloor = (sx, sy) => {
      const sinP = Math.sin(camPitch);
      if (sinP < 0.12) return null;
      const { cx, cy, scale } = viewMetrics;
      const cosP = Math.cos(camPitch);
      const cosY = Math.cos(camYaw), sinY = Math.sin(camYaw);

      const x1 = (sx - cx) / scale;
      const y2 = (cy - sy) / scale;
      const ry = -camPivotY;
      const z1 = (ry * cosP - y2) / sinP;

      const rx = x1 * cosY + z1 * sinY;
      const rz = -x1 * sinY + z1 * cosY;

      const gx = Math.round(rx + camPivotX);
      const gz = Math.round(rz + camPivotZ);
      const maxReach = Math.max(40, Math.ceil(2200 / Math.max(1.5, scale)));
      if (Math.abs(gx - camPivotX) > maxReach || Math.abs(gz - camPivotZ) > maxReach) return null;
      return { gx, gz };
    };

    const ensureSortedColumns = () => {
      if (columnsStructureDirty) {
        columnsList = Array.from(blocks.values());
        columnsStructureDirty = false;
        lastSortedVx = NaN;
      }
      if (basis.vx !== lastSortedVx || basis.vz !== lastSortedVz) {
        const vx = basis.vx, vz = basis.vz;
        for (let i = 0; i < columnsList.length; i++) {
          const col = columnsList[i];
          col.depth2D = col.gx * vx + col.gz * vz;
        }
        columnsList.sort((a, b) => a.depth2D - b.depth2D);
        lastSortedVx = vx;
        lastSortedVz = vz;
      }
    };

    const padRangeToMinSpan = (minV, maxV, minSpan = 3) => {
      const span = maxV - minV + 1;
      if (span >= minSpan) return { minV, maxV, span };
      const extra = minSpan - span;
      const leftPad = Math.ceil(extra * 0.5);
      const rightPad = extra - leftPad;
      return { minV: minV - leftPad, maxV: maxV + rightPad, span: minSpan };
    };

    const prepareMiniCanvas = (id, fallbackSize) => {
      const c = document.getElementById(id);
      if (!c) return null;
      const baseDpr = (typeof this._getToolkitCanvasRenderDpr === 'function')
        ? this._getToolkitCanvasRenderDpr(240, 240, 1, 3.0)
        : Math.min(2.5, Math.max(2.0, window.devicePixelRatio || 2.0));
      const dpr = Math.min(3.0, Math.max(2.0, baseDpr));
      const cssSize = fallbackSize || c.clientWidth || 46;
      const px = Math.max(1, Math.round(cssSize * dpr));
      if (c.width !== px || c.height !== px) {
        c.width = px;
        c.height = px;
      }
      const mctx = c.getContext('2d');
      if (!mctx) return null;
      mctx.setTransform(px / cssSize, 0, 0, px / cssSize, 0, 0);
      mctx.clearRect(0, 0, cssSize, cssSize);
      return { mctx, size: cssSize };
    };

    const renderMiniIsoThumbnail = () => {
      const prep = prepareMiniCanvas('blockMiniIso', 46);
      if (!prep) return;
      const { mctx, size } = prep;
      mctx.lineJoin = 'round';

      if (blocks.size === 0) {
        const s = size * 0.44;
        const cx = size * 0.5, cy = size * 0.54;
        const cosY = Math.cos(DEFAULT_YAW), sinY = Math.sin(DEFAULT_YAW);
        const cosP = Math.cos(DEFAULT_PITCH), sinP = Math.sin(DEFAULT_PITCH);
        const mb = {
          ux_x: cosY * s, ux_y: sinY * sinP * s,
          uy_y: -cosP * s,
          uz_x: -sinY * s, uz_y: cosY * sinP * s
        };
        mctx.save();
        mctx.setLineDash([2, 2]);
        for (const f of [BLOCK_CUBE_FACES[0], BLOCK_CUBE_FACES[2], BLOCK_CUBE_FACES[4]]) {
          drawBlockCubeFaceFast(mctx, mb, cx, cy, 1, f.verts, 'rgba(148,163,184,0.14)', '#94a3b8', 1);
        }
        mctx.restore();
        return;
      }

      const { minX, maxX, minZ, maxZ, maxH } = boundsCache;
      const pX = (minX + maxX) * 0.5;
      const pZ = (minZ + maxZ) * 0.5;
      const pY = maxH * 0.5;

      const cosY = Math.cos(DEFAULT_YAW), sinY = Math.sin(DEFAULT_YAW);
      const cosP = Math.cos(DEFAULT_PITCH), sinP = Math.sin(DEFAULT_PITCH);
      const spanX = maxX - minX + 1;
      const spanZ = maxZ - minZ + 1;
      const horizD = Math.hypot(spanX, spanZ) + 0.6;
      const vertD = maxH * cosP + horizD * sinP + 0.6;
      const sc = Math.max(0.6, (size - 8) / Math.max(2.4, horizD, vertD));

      const mb = {
        ux_x: cosY * sc, ux_y: sinY * sinP * sc,
        uy_y: -cosP * sc,
        uz_x: -sinY * sc, uz_y: cosY * sinP * sc,
        vx: sinY * cosP, vy: sinP, vz: cosY * cosP
      };

      const cols = Array.from(blocks.values());
      cols.sort((a, c) => (a.gx * mb.vx + a.gz * mb.vz) - (c.gx * mb.vx + c.gz * mb.vz));

      const isoFaces = [BLOCK_CUBE_FACES[0], BLOCK_CUBE_FACES[2], BLOCK_CUBE_FACES[4]];
      const lw = sc < 4 ? 0 : Math.max(0.4, Math.min(1.1, sc * 0.06));
      const cx0 = size * 0.5, cy0 = size * 0.52;

      for (let ci = 0; ci < cols.length; ci++) {
        const col = cols[ci];
        const gx = col.gx, gz = col.gz, hCount = col.h;
        const nFront = getHeight(gx, gz + 1);
        const nRight = getHeight(gx + 1, gz);

        const baseX = cx0 + (gx - pX) * mb.ux_x + (gz - pZ) * mb.uz_x;
        const baseY = cy0 + (gx - pX) * mb.ux_y - pY * mb.uy_y + (gz - pZ) * mb.uz_y;

        for (let l = 0; l < hCount; l++) {
          const isTop = (l === hCount - 1);
          const wy = l + 0.5;
          const cyCube = baseY + wy * mb.uy_y;
          if (isTop) drawBlockCubeFaceFast(mctx, mb, baseX, cyCube, 1, isoFaces[0].verts, isoFaces[0].fill, '#78350f', lw);
          if (nFront <= l) drawBlockCubeFaceFast(mctx, mb, baseX, cyCube, 1, isoFaces[1].verts, isoFaces[1].fill, '#78350f', lw);
          if (nRight <= l) drawBlockCubeFaceFast(mctx, mb, baseX, cyCube, 1, isoFaces[2].verts, isoFaces[2].fill, '#78350f', lw);
        }
      }
    };

    const syncUI = () => {
      recomputeBoundsCache();
      const { minX, maxX, minZ, maxZ, maxH, total } = boundsCache;
      if (countTagEl) countTagEl.textContent = `${total.toLocaleString()}개`;
      syncModeButtonsUI();
      syncTopNumButtonUI();
      syncViewCardHighlight();

      const isLight = isLightUiTheme();
      const emptyGridStroke = isLight ? '#e2e8f0' : 'rgba(148, 163, 184, 0.18)';

      const colMaxH = new Map();
      const rowMaxH = new Map();
      for (const entry of blocks.values()) {
        const prevC = colMaxH.get(entry.gx) || 0;
        if (entry.h > prevC) colMaxH.set(entry.gx, entry.h);
        const prevR = rowMaxH.get(entry.gz) || 0;
        if (entry.h > prevR) rowMaxH.set(entry.gz, entry.h);
      }

      const renderBatchedCells = (prep, dim, drawFn) => {
        if (!prep) return;
        const { mctx, size } = prep;
        const pad = 4;
        const gap = dim > 18 ? 0 : (dim > 10 ? 0.8 : 1.6);
        const step = (size - pad * 2 + gap) / dim;
        const s = Math.max(0.8, step - gap);

        if (dim <= 8) {
          mctx.strokeStyle = emptyGridStroke;
          mctx.lineWidth = 0.8;
          mctx.beginPath();
          for (let r = 0; r < dim; r++) {
            for (let c = 0; c < dim; c++) {
              mctx.rect(pad + c * step, pad + r * step, s, s);
            }
          }
          mctx.stroke();
        }

        mctx.fillStyle = '#f59e0b';
        mctx.beginPath();
        drawFn((c, r) => {
          mctx.rect(pad + c * step, pad + r * step, s, s);
        });
        mctx.fill();
        if (dim <= 12) {
          mctx.strokeStyle = '#d97706';
          mctx.lineWidth = 0.9;
          mctx.stroke();
        }
      };

      const topDim = Math.max(3, maxX - minX + 1, maxZ - minZ + 1);
      const topX = padRangeToMinSpan(minX, maxX, topDim);
      const topZ = padRangeToMinSpan(minZ, maxZ, topDim);
      renderBatchedCells(prepareMiniCanvas('blockMiniTop', 66), topDim, (emit) => {
        for (const entry of blocks.values()) emit(entry.gx - topX.minV, entry.gz - topZ.minV);
      });

      const frontDim = Math.max(3, maxX - minX + 1, maxH);
      const frontX = padRangeToMinSpan(minX, maxX, frontDim);
      renderBatchedCells(prepareMiniCanvas('blockMiniFront', 66), frontDim, (emit) => {
        for (const [gx, hCol] of colMaxH.entries()) {
          const c = gx - frontX.minV;
          for (let l = 0; l < hCol; l++) emit(c, (frontDim - 1) - l);
        }
      });

      const sideDim = Math.max(3, maxZ - minZ + 1, maxH);
      const sideZ = padRangeToMinSpan(minZ, maxZ, sideDim);
      renderBatchedCells(prepareMiniCanvas('blockMiniLeft', 66), sideDim, (emit) => {
        for (const [gz, hRow] of rowMaxH.entries()) {
          const cLeft = gz - sideZ.minV;
          for (let l = 0; l < hRow; l++) emit(cLeft, (sideDim - 1) - l);
        }
      });
      renderBatchedCells(prepareMiniCanvas('blockMiniRight', 66), sideDim, (emit) => {
        for (const [gz, hRow] of rowMaxH.entries()) {
          const cRight = sideZ.maxV - gz;
          for (let l = 0; l < hRow; l++) emit(cRight, (sideDim - 1) - l);
        }
      });

      renderMiniIsoThumbnail();
    };

    const recordBlockStudioAudioState = (force = false) => {
      if (!this.isBlockStudioOpen) return;
      if ((!this.isAudioRecording && !this.isLiveBroadcasting) || isReplayLocked()) return;
      if (typeof this._recordAudioWorkspaceStateIfNeeded === 'function') {
        this._recordAudioWorkspaceStateIfNeeded(Boolean(force));
      }
    };

    const renderScene = (now = performance.now(), inReplayRender = false) => {
      if (!this.isBlockStudioOpen) return false;
      const dt = Math.min(0.05, Math.max(0.001, (now - lastFrameTime) / 1000));
      lastFrameTime = now;

      const effBodyScale = Math.max(0.2, Number(bodyScale) || 1);
      const dpr = (typeof this._getToolkitCanvasRenderDpr === 'function')
        ? this._getToolkitCanvasRenderDpr(logicalW, logicalH, effBodyScale, 3.5)
        : Math.min(2.5, Math.max(2.0, window.devicePixelRatio || 2.0));
      const cssW = Math.round(logicalW * effBodyScale) || canvas.clientWidth;
      const cssH = Math.round(logicalH * effBodyScale) || canvas.clientHeight;
      if (!cssW || !cssH) return false;
      const pxW = Math.max(1, Math.round(cssW * dpr));
      const pxH = Math.max(1, Math.round(cssH * dpr));
      if (canvas.width !== pxW || canvas.height !== pxH) {
        canvas.width = pxW;
        canvas.height = pxH;
      }

      const w = logicalW;
      const h = logicalH;
      ctx.setTransform(pxW / w, 0, 0, pxH / h, 0, 0);
      ctx.clearRect(0, 0, w, h);
      ctx.lineJoin = 'round';

      let keepAnimating = false;
      let camLerpActive = false;

      if (!inReplayRender && camAnim) {
        const t = Math.min(1, (now - camAnim.startTime) / camAnim.duration);
        const ease = easeInOutCubic(t);
        camYaw = camAnim.startYaw + camAnim.deltaYaw * ease;
        camPitch = camAnim.startPitch + (camAnim.targetPitch - camAnim.startPitch) * ease;
        if (t < 1) keepAnimating = true;
        else camAnim = null;
        hitTableDirty = true;
      }

      const frameTargets = computeAutoFrameTargets(w, h);
      const isSlidePlacing = inReplayRender
        ? Boolean(replayRenderOverride && replayRenderOverride.isSlidePlacing)
        : (gesture.phase === 'place-drag');

      if (!inReplayRender) {
        if (isFirstFrame) {
          camPivotX = frameTargets.targetX;
          camPivotY = frameTargets.targetY;
          camPivotZ = frameTargets.targetZ;
          camScale = frameTargets.targetScale;
          isFirstFrame = false;
          hitTableDirty = true;
        } else if (!isSlidePlacing) {
          const lerpFactor = 1 - Math.exp(-dt * 6.5);
          const dx = frameTargets.targetX - camPivotX;
          const dy = frameTargets.targetY - camPivotY;
          const dz = frameTargets.targetZ - camPivotZ;
          const ds = frameTargets.targetScale - camScale;

          if (Math.abs(dx * camScale) > 0.18 || Math.abs(dy * camScale) > 0.18 || Math.abs(dz * camScale) > 0.18 || Math.abs(ds) > 0.08) {
            camPivotX += dx * lerpFactor;
            camPivotY += dy * lerpFactor;
            camPivotZ += dz * lerpFactor;
            camScale += ds * lerpFactor;
            keepAnimating = true;
            camLerpActive = true;
            hitTableDirty = true;
          } else if (camPivotX !== frameTargets.targetX || camScale !== frameTargets.targetScale) {
            camPivotX = frameTargets.targetX;
            camPivotY = frameTargets.targetY;
            camPivotZ = frameTargets.targetZ;
            camScale = frameTargets.targetScale;
            hitTableDirty = true;
          }
        }
      }
      isCameraSettling = Boolean(!inReplayRender && (camAnim || camLerpActive));

      const scale = camScale;
      viewMetrics.cx = frameTargets.safeCx;
      viewMetrics.cy = frameTargets.safeCy;
      viewMetrics.scale = scale;
      updateBasis();

      const isLight = isLightUiTheme();
      const effMode = inReplayRender
        ? ((replayRenderOverride && replayRenderOverride.effMode === 'remove') ? 'remove' : 'add')
        : ((gesture.phase === 'pending' || gesture.phase === 'place-drag')
          ? gesture.effectiveMode
          : getActiveEffectiveMode());
      const activeCell = inReplayRender
        ? ((replayRenderOverride && replayRenderOverride.activeCell) || null)
        : (isSlidePlacing
          ? gesture.targetCell
          : (gesture.phase === 'pending' ? gesture.targetCell : gesture.hoverCell));

      if (basis.vy > 0.02) {
        const visibleWorldRadius = Math.ceil(Math.max(w, h) / Math.max(1.2, scale) * 0.76) + 3;
        const gridStep = scale < 5 ? 10 : (scale < 11 ? 5 : (scale < 20 ? 2 : 1));
        const rawRadius = Math.min(gridStep * 28, Math.ceil(visibleWorldRadius / gridStep) * gridStep);
        const cX = Math.round(camPivotX / gridStep) * gridStep;
        const cZ = Math.round(camPivotZ / gridStep) * gridStep;

        ctx.lineWidth = 1;
        const bands = isLight
          ? [
            { maxRatio: 0.42, style: 'rgba(148, 163, 184, 0.36)' },
            { maxRatio: 0.72, style: 'rgba(148, 163, 184, 0.21)' },
            { maxRatio: 1.05, style: 'rgba(148, 163, 184, 0.09)' }
          ]
          : [
            { maxRatio: 0.42, style: 'rgba(148, 163, 184, 0.25)' },
            { maxRatio: 0.72, style: 'rgba(148, 163, 184, 0.14)' },
            { maxRatio: 1.05, style: 'rgba(148, 163, 184, 0.06)' }
          ];
        let prevRatio = -0.01;
        const zMin = cZ - rawRadius - 0.5, zMax = cZ + rawRadius + 0.5;
        const xMin = cX - rawRadius - 0.5, xMax = cX + rawRadius + 0.5;

        for (let bIdx = 0; bIdx < bands.length; bIdx++) {
          const maxR = bands[bIdx].maxRatio;
          ctx.beginPath();
          for (let i = -rawRadius; i <= rawRadius + gridStep; i += gridStep) {
            const r = Math.abs(i) / (rawRadius + gridStep);
            if (r <= prevRatio || r > maxR) continue;
            const xLine = cX + i - 0.5;
            ctx.moveTo(projectWorldX(xLine, 0, zMin), projectWorldY(xLine, 0, zMin));
            ctx.lineTo(projectWorldX(xLine, 0, zMax), projectWorldY(xLine, 0, zMax));

            const zLine = cZ + i - 0.5;
            ctx.moveTo(projectWorldX(xMin, 0, zLine), projectWorldY(xMin, 0, zLine));
            ctx.lineTo(projectWorldX(xMax, 0, zLine), projectWorldY(xMax, 0, zLine));
          }
          ctx.strokeStyle = bands[bIdx].style;
          ctx.stroke();
          prevRatio = maxR;
        }

        if (activeCell && (effMode === 'add' || getHeight(activeCell.gx, activeCell.gz) > 0)) {
          const { gx, gz } = activeCell;
          const cxTile = projectWorldX(gx, 0.002, gz);
          const cyTile = projectWorldY(gx, 0.002, gz);
          const fill = effMode === 'add'
            ? (isSlidePlacing ? 'rgba(37, 99, 235, 0.28)' : 'rgba(37, 99, 235, 0.14)')
            : (isSlidePlacing ? 'rgba(239, 68, 68, 0.28)' : 'rgba(239, 68, 68, 0.16)');
          drawBlockCubeFaceFast(
            ctx,
            basis,
            cxTile,
            cyTile,
            1,
            [[-0.5,0,-0.5],[0.5,0,-0.5],[0.5,0,0.5],[-0.5,0,0.5]],
            fill,
            effMode === 'add' ? '#3b82f6' : '#ef4444',
            isSlidePlacing ? 2.0 : 1.3
          );
        }

        const labelX = blocks.size > 0 ? (boundsCache.minX + boundsCache.maxX) * 0.5 : camPivotX;
        const labelZ = blocks.size > 0 ? (boundsCache.maxZ + Math.max(1.25, 18 / Math.max(4, scale))) : (camPivotZ + 1.8);
        ctx.font = '800 12.5px Pretendard, -apple-system, sans-serif';
        ctx.fillStyle = isLight ? 'rgba(37, 99, 235, 0.85)' : 'rgba(96, 165, 250, 0.92)';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('▲ 앞', projectWorldX(labelX, 0, labelZ), projectWorldY(labelX, 0, labelZ));
      } else {
        const floorY = projectWorldY(camPivotX, 0, camPivotZ);
        ctx.strokeStyle = isLight ? 'rgba(148, 163, 184, 0.45)' : 'rgba(148, 163, 184, 0.32)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(0, floorY);
        ctx.lineTo(w, floorY);
        ctx.stroke();
      }

      const activeFaces = [];
      for (let fi = 0; fi < 6; fi++) {
        const f = BLOCK_CUBE_FACES[fi];
        if (f.nx * basis.vx + f.ny * basis.vy + f.nz * basis.vz > 1e-5) activeFaces.push(f);
      }

      ensureSortedColumns();

      const blockStrokeLw = scale < 4 ? 0 : Math.max(0.45, Math.min(1.85, scale * 0.032));
      const upwardOrder = basis.vy >= 0;
      const showGhost = isSlidePlacing && effMode === 'add' && activeCell && getHeight(activeCell.gx, activeCell.gz) < MAX_STACK_HEIGHT;
      const ghostGx = showGhost ? activeCell.gx : 0;
      const ghostGz = showGhost ? activeCell.gz : 0;
      const ghostL = showGhost ? getHeight(ghostGx, ghostGz) : -1;
      const ghostDepth2D = showGhost ? (ghostGx * basis.vx + ghostGz * basis.vz) : Infinity;
      let ghostDrawn = !showGhost;

      const drawGhostNow = () => {
        const gWy = ghostL + 0.5;
        const gCx = projectWorldX(ghostGx, gWy, ghostGz);
        const gCy = projectWorldY(ghostGx, gWy, ghostGz);
        ctx.save();
        ctx.setLineDash([6, 4]);
        for (let af = 0; af < activeFaces.length; af++) {
          drawBlockCubeFaceFast(ctx, basis, gCx, gCy, 1, activeFaces[af].verts, 'rgba(59, 130, 246, 0.28)', '#3b82f6', 2.0);
        }
        ctx.restore();
        ghostDrawn = true;
      };

      const numFont = showTopNumbers && basis.vy > 0.12 && scale >= 12
        ? `900 ${Math.max(9, Math.min(25, Math.round(scale * 0.4)))}px Pretendard, -apple-system, sans-serif`
        : null;
      const numAlpha = numFont ? Math.min(1, (basis.vy - 0.12) / 0.18) : 0;

      for (let ci = 0; ci < columnsList.length; ci++) {
        const col = columnsList[ci];
        if (!ghostDrawn && ghostDepth2D < col.depth2D) drawGhostNow();

        const gx = col.gx, gz = col.gz, hCount = col.h;
        const nFront = getHeight(gx, gz + 1);
        const nBack = getHeight(gx, gz - 1);
        const nRight = getHeight(gx + 1, gz);
        const nLeft = getHeight(gx - 1, gz);

        const colBaseX = projectWorldX(gx, 0, gz);
        const colBaseY = projectWorldY(gx, 0, gz);

        const startL = upwardOrder ? 0 : (hCount - 1);
        const endL = upwardOrder ? hCount : -1;
        const stepL = upwardOrder ? 1 : -1;

        for (let l = startL; l !== endL; l += stepL) {
          const isTop = (l === hCount - 1);
          const isRemovePreview = (isSlidePlacing || tempStylusEraserActive) && effMode === 'remove' && activeCell && activeCell.gx === gx && activeCell.gz === gz && isTop;

          const animKey = spawnAnims.size > 0 ? `${gx},${gz},${l}` : null;
          let popScale = 1;
          let hasAnim = false;
          if (animKey && spawnAnims.has(animKey)) {
            const elapsed = now - spawnAnims.get(animKey);
            if (elapsed < 165) {
              hasAnim = true;
              const p = elapsed / 165;
              popScale = p < 0.65 ? 0.62 + (1.07 - 0.62) * (p / 0.65) : 1.07 - 0.07 * ((p - 0.65) / 0.35);
              keepAnimating = true;
            } else {
              spawnAnims.delete(animKey);
            }
          }

          const wy = l + 0.5;
          const cxCube = colBaseX;
          const cyCube = colBaseY + wy * basis.uy_y;

          for (let af = 0; af < activeFaces.length; af++) {
            const f = activeFaces[af];
            if (!hasAnim && !isRemovePreview) {
              if (f.ny === 1 && !isTop) continue;
              if (f.ny === -1 && l > 0) continue;
              if (f.nz === 1 && nFront > l) continue;
              if (f.nz === -1 && nBack > l) continue;
              if (f.nx === 1 && nRight > l) continue;
              if (f.nx === -1 && nLeft > l) continue;
            }
            if (isRemovePreview) {
              drawBlockCubeFaceFast(ctx, basis, cxCube, cyCube, popScale, f.verts, 'rgba(239, 68, 68, 0.52)', '#ef4444', 2.1);
            } else {
              drawBlockCubeFaceFast(ctx, basis, cxCube, cyCube, popScale, f.verts, f.fill, '#78350f', blockStrokeLw);
            }
          }

          if (numFont && isTop && !isRemovePreview) {
            const topY = cyCube + 0.5 * popScale * basis.uy_y;
            ctx.save();
            ctx.globalAlpha = numAlpha;
            ctx.font = numFont;
            ctx.fillStyle = '#451a03';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(String(hCount), cxCube, topY + 0.5);
            ctx.restore();
          }
        }
      }

      if (!ghostDrawn) drawGhostNow();

      if (showGhost) {
        const gWy = ghostL + 0.5;
        const gCx = projectWorldX(ghostGx, gWy, ghostGz);
        const gCy = projectWorldY(ghostGx, gWy, ghostGz);
        ctx.save();
        ctx.globalAlpha = 0.55;
        ctx.setLineDash([4, 4]);
        for (let af = 0; af < activeFaces.length; af++) {
          drawBlockCubeFaceFast(ctx, basis, gCx, gCy, 1, activeFaces[af].verts, null, '#3b82f6', 1.4);
        }
        ctx.restore();
      }

      return keepAnimating;
    };

    const tick = (now) => {
      rafId = null;
      if (!this.isBlockStudioOpen || isReplayLocked()) return;
      const keep = renderScene(now, false);
      if (keep) {
        wasAnimatingInTick = true;
        recordBlockStudioAudioState(false);
        requestRender();
      } else if (wasAnimatingInTick) {
        wasAnimatingInTick = false;
        recordBlockStudioAudioState(true);
      }
    };
    const requestRender = () => {
      if (!this.isBlockStudioOpen || isReplayLocked()) return;
      if (!rafId) rafId = requestAnimationFrame(tick);
    };

    const rebuildHitTableIfNeeded = () => {
      if (!hitTableDirty) return;
      hitTableDirty = false;
      blockHitPolys.length = 0;

      updateBasis();
      ensureSortedColumns();

      const activeFaces = [];
      for (let fi = 0; fi < 6; fi++) {
        const f = BLOCK_CUBE_FACES[fi];
        if (f.nx * basis.vx + f.ny * basis.vy + f.nz * basis.vz > 1e-5) activeFaces.push(f);
      }

      const ux_x = basis.ux_x, ux_y = basis.ux_y;
      const uy_y = basis.uy_y;
      const uz_x = basis.uz_x, uz_y = basis.uz_y;
      const upwardOrder = basis.vy >= 0;

      for (let ci = 0; ci < columnsList.length; ci++) {
        const col = columnsList[ci];
        const gx = col.gx, gz = col.gz, hCount = col.h;
        const nFront = getHeight(gx, gz + 1);
        const nBack = getHeight(gx, gz - 1);
        const nRight = getHeight(gx + 1, gz);
        const nLeft = getHeight(gx - 1, gz);

        const colBaseX = projectWorldX(gx, 0, gz);
        const colBaseY = projectWorldY(gx, 0, gz);

        const startL = upwardOrder ? 0 : (hCount - 1);
        const endL = upwardOrder ? hCount : -1;
        const stepL = upwardOrder ? 1 : -1;

        for (let l = startL; l !== endL; l += stepL) {
          const isTop = (l === hCount - 1);
          const wy = l + 0.5;
          const cxCube = colBaseX;
          const cyCube = colBaseY + wy * uy_y;
          const baseDepth = gx * basis.vx + wy * basis.vy + gz * basis.vz;

          for (let af = 0; af < activeFaces.length; af++) {
            const f = activeFaces[af];
            if (f.ny === 1 && !isTop) continue;
            if (f.ny === -1 && l > 0) continue;
            if (f.nz === 1 && nFront > l) continue;
            if (f.nz === -1 && nBack > l) continue;
            if (f.nx === 1 && nRight > l) continue;
            if (f.nx === -1 && nLeft > l) continue;

            const v0 = f.verts[0], v1 = f.verts[1], v2 = f.verts[2], v3 = f.verts[3];
            const x0 = cxCube + v0[0] * ux_x + v0[2] * uz_x;
            const y0 = cyCube + v0[0] * ux_y + v0[1] * uy_y + v0[2] * uz_y;
            const x1 = cxCube + v1[0] * ux_x + v1[2] * uz_x;
            const y1 = cyCube + v1[0] * ux_y + v1[1] * uy_y + v1[2] * uz_y;
            const x2 = cxCube + v2[0] * ux_x + v2[2] * uz_x;
            const y2 = cyCube + v2[0] * ux_y + v2[1] * uy_y + v2[2] * uz_y;
            const x3 = cxCube + v3[0] * ux_x + v3[2] * uz_x;
            const y3 = cyCube + v3[0] * ux_y + v3[1] * uy_y + v3[2] * uz_y;

            const zDepth = baseDepth + 0.5 * (f.nx * basis.vx + f.ny * basis.vy + f.nz * basis.vz);
            blockHitPolys.push({
              gx, gz, zDepth,
              minX: Math.min(x0, x1, x2, x3),
              maxX: Math.max(x0, x1, x2, x3),
              minY: Math.min(y0, y1, y2, y3),
              maxY: Math.max(y0, y1, y2, y3),
              x0, y0, x1, y1, x2, y2, x3, y3
            });
          }
        }
      }
    };

    const pointInQuad = (px, py, hp) => {
      let inside = false;
      const xs = [hp.x0, hp.x1, hp.x2, hp.x3];
      const ys = [hp.y0, hp.y1, hp.y2, hp.y3];
      for (let i = 0, j = 3; i < 4; j = i++) {
        const xi = xs[i], yi = ys[i], xj = xs[j], yj = ys[j];
        const intersect = ((yi > py) !== (yj > py)) && (px < (xj - xi) * (py - yi) / ((yj - yi) || 1e-9) + xi);
        if (intersect) inside = !inside;
      }
      return inside;
    };

    const pickFrontBlock = (px, py) => {
      rebuildHitTableIfNeeded();
      let best = null, bestZ = -Infinity;
      for (let i = blockHitPolys.length - 1; i >= 0; i--) {
        const hp = blockHitPolys[i];
        if (px < hp.minX || px > hp.maxX || py < hp.minY || py > hp.maxY) continue;
        if (hp.zDepth >= bestZ && pointInQuad(px, py, hp)) {
          best = { gx: hp.gx, gz: hp.gz };
          bestZ = hp.zDepth;
        }
      }
      return best;
    };

    const pickCellForMode = (px, py, mode) => {
      const hitBlock = pickFrontBlock(px, py);
      if (hitBlock) return hitBlock;
      if (mode === 'remove') return null;
      return screenToInfiniteFloor(px, py);
    };

    const clearHoldTimer = () => {
      if (gesture.holdTimer) {
        clearTimeout(gesture.holdTimer);
        gesture.holdTimer = null;
      }
    };

    const getLocalXY = (e) => {
      const rect = canvas.getBoundingClientRect();
      return {
        x: (e.clientX - rect.left) * (logicalW / Math.max(1, rect.width)),
        y: (e.clientY - rect.top) * (logicalH / Math.max(1, rect.height))
      };
    };

    const applyBlockChange = (gx, gz, mode) => {
      const cur = getHeight(gx, gz);
      if (mode === 'add') {
        if (cur >= MAX_STACK_HEIGHT) return;
        setHeight(gx, gz, cur + 1);
        spawnAnims.set(`${gx},${gz},${cur}`, performance.now());
        if (userZoom > 1.05) userZoom = 1.0 + (userZoom - 1.0) * 0.7;
        if (navigator.vibrate) navigator.vibrate(8);
        syncUI();
        renderScene(performance.now(), false);
        recordBlockStudioAudioState(true);
        requestRender();
      } else {
        if (cur <= 0) return;
        setHeight(gx, gz, cur - 1);
        if (navigator.vibrate) navigator.vibrate(8);
        syncUI();
        renderScene(performance.now(), false);
        recordBlockStudioAudioState(true);
        requestRender();
      }
    };

    const setMode = (m) => {
      if (isReplayLocked()) return;
      buildMode = (m === 'remove') ? 'remove' : 'add';
      tempStylusEraserActive = false;
      syncModeButtonsUI();
      renderScene(performance.now(), false);
      recordBlockStudioAudioState(true);
    };

    const toggleTopNumbers = () => {
      if (isReplayLocked()) return;
      showTopNumbers = !showTopNumbers;
      syncTopNumButtonUI();
      renderScene(performance.now(), false);
      recordBlockStudioAudioState(true);
    };

    const clearBlocks = () => {
      if (isReplayLocked()) return;
      blocks.clear();
      spawnAnims.clear();
      columnsStructureDirty = true;
      hitTableDirty = true;
      userZoom = 1.0;
      syncUI();
      renderScene(performance.now(), false);
      recordBlockStudioAudioState(true);
      requestRender();
    };

    const animateToView = (preset) => {
      if (isReplayLocked()) return;
      recordBlockStudioAudioState(true);
      let targetYaw = DEFAULT_YAW, targetPitch = DEFAULT_PITCH;
      if (preset === 'front') { targetYaw = 0; targetPitch = 0; }
      else if (preset === 'top') { targetYaw = 0; targetPitch = Math.PI / 2; }
      else if (preset === 'right') { targetYaw = Math.PI / 2; targetPitch = 0; }
      else if (preset === 'left') { targetYaw = -Math.PI / 2; targetPitch = 0; }

      activePreset = preset;
      userZoom = 1.0;
      syncViewCardHighlight();

      camAnim = {
        startYaw: camYaw,
        startPitch: camPitch,
        deltaYaw: shortestAngleDelta(camYaw, targetYaw),
        targetPitch,
        startTime: performance.now(),
        duration: VIEW_TRANSITION_DURATION_MS
      };
      isCameraSettling = true;
      wasAnimatingInTick = true;
      lastFrameTime = performance.now();
      recordBlockStudioAudioState(true);
      requestRender();
    };

    const onClickOrthogonalViewCard = (preset) => {
      if (activePreset === preset) animateToView('iso');
      else animateToView(preset);
    };

    const initStarterBlocks = () => {
      blocks.clear();
      spawnAnims.clear();
      columnsStructureDirty = true;
      hitTableDirty = true;
      buildMode = 'add';
      tempStylusEraserActive = false;
      showTopNumbers = false;
      camYaw = DEFAULT_YAW;
      camPitch = DEFAULT_PITCH;
      userZoom = 1.0;
      activePreset = 'iso';
      camAnim = null;
      isFirstFrame = true;
    };

    const getBlockStudioState = () => {
      const cols = [];
      for (const entry of blocks.values()) {
        if (entry && entry.h > 0) {
          cols.push([entry.gx, entry.gz, entry.h]);
        }
      }
      cols.sort((a, b) => (a[0] - b[0]) || (a[1] - b[1]));
      return {
        version: 1,
        cols,
        yaw: Math.round(camYaw * 10000) / 10000,
        pitch: Math.round(camPitch * 10000) / 10000,
        userZoom: Math.round(userZoom * 10000) / 10000,
        showTopNumbers: Boolean(showTopNumbers),
        activePreset: activePreset || 'iso',
        buildMode: buildMode === 'remove' ? 'remove' : 'add'
      };
    };

    const applyBlockStudioState = (st) => {
      blocks.clear();
      spawnAnims.clear();
      camAnim = null;
      if (st && Array.isArray(st.cols)) {
        for (let i = 0; i < st.cols.length; i++) {
          const row = st.cols[i];
          if (!Array.isArray(row) || row.length < 3) continue;
          const gx = Math.round(Number(row[0]) || 0);
          const gz = Math.round(Number(row[1]) || 0);
          const h = Math.max(0, Math.min(MAX_STACK_HEIGHT, Math.round(Number(row[2]) || 0)));
          if (h > 0) setHeight(gx, gz, h);
        }
      }
      camYaw = (st && typeof st.yaw === 'number' && isFinite(st.yaw)) ? st.yaw : DEFAULT_YAW;
      camPitch = (st && typeof st.pitch === 'number' && isFinite(st.pitch)) ? Math.max(-0.05, Math.min(Math.PI / 2, st.pitch)) : DEFAULT_PITCH;
      userZoom = (st && typeof st.userZoom === 'number' && isFinite(st.userZoom)) ? Math.max(0.5, Math.min(3.5, st.userZoom)) : 1.0;
      showTopNumbers = Boolean(st && st.showTopNumbers);
      activePreset = (st && typeof st.activePreset === 'string' && st.activePreset) ? st.activePreset : 'iso';
      buildMode = (st && st.buildMode === 'remove') ? 'remove' : 'add';
      tempStylusEraserActive = false;
      columnsStructureDirty = true;
      hitTableDirty = true;
      isFirstFrame = true;
    };

    const resetTransientInputState = () => {
      clearHoldTimer();
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      if (hoverRafId) {
        cancelAnimationFrame(hoverRafId);
        hoverRafId = null;
      }
      pendingHoverEvent = null;
      camAnim = null;
      isCameraSettling = false;
      wasAnimatingInTick = false;
      replayRenderOverride = null;
      spawnAnims.clear();
      activePointers.clear();
      touchPointers.clear();
      lastPinchDist = null;
      tempStylusEraserActive = false;
      gesture.phase = 'idle';
      gesture.pointerId = null;
      gesture.targetCell = null;
      gesture.hoverCell = null;
      canvas.classList.remove('dragging-orbit');
    };

    const closeModal = (closeOpts = null) => {
      if (!this.isBlockStudioOpen) return;
      this.isBlockStudioOpen = false;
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
        this.closeToolkitModalSession('block_studio_3d');
      }
    };

    const openModal = (initialState = null) => {
      if (typeof this._syncToolkitModalReplayMount === 'function') {
        this._syncToolkitModalReplayMount(modal, false);
      }
      if (this._editingGraphCardTarget) {
        this._editingGraphCardTarget = null;
      }
      if (this.virtualStylusEl && !this.isAudioPlaying) {
        this.virtualStylusEl.style.display = 'none';
      }
      if (this.isNAxisStudioOpen && typeof this.closeNAxisStudioModal === 'function') {
        this.closeNAxisStudioModal({ immediate: true });
      }

      resetTransientInputState();

      const hasValidState = Boolean(
        initialState &&
        typeof initialState === 'object' &&
        !(typeof Event !== 'undefined' && initialState instanceof Event) &&
        Array.isArray(initialState.cols)
      );

      if (hasValidState) {
        applyBlockStudioState(initialState);
      } else {
        initStarterBlocks();
      }

      const openedFromViewer = Boolean(
        typeof this._isViewerOrReplayBlockingEdit === 'function' &&
        this._isViewerOrReplayBlockingEdit()
      );
      if (btnArchive) {
        btnArchive.style.display = openedFromViewer ? 'none' : '';
      }

      this.isBlockStudioOpen = true;
      lastAppliedReplayStaticSig = '';
      modal.style.display = 'flex';
      modal.classList.add('show');
      lastFrameTime = performance.now();
      syncBlockStudioScale();
      syncUI();
      renderScene(lastFrameTime, false);

      if (typeof this.openToolkitModalSession === 'function') {
        this.openToolkitModalSession('block_studio_3d', () => closeModal({ fromSession: true }));
      }

      requestAnimationFrame(() => {
        if (!this.isBlockStudioOpen || isReplayLocked()) return;
        syncBlockStudioScale();
        syncUI();
        isFirstFrame = true;
        renderScene(performance.now(), false);
        recordBlockStudioAudioState(true);
      });
    };

    // 버튼 이벤트 바인딩
    if (btnAdd) btnAdd.addEventListener('click', () => setMode('add'));
    if (btnRemove) btnRemove.addEventListener('click', () => setMode('remove'));
    if (btnTopNum) btnTopNum.addEventListener('click', () => toggleTopNumbers());
    if (btnClear) btnClear.addEventListener('click', () => clearBlocks());

    if (btnViewIso) btnViewIso.addEventListener('click', () => animateToView('iso'));
    if (btnViewTop) btnViewTop.addEventListener('click', () => onClickOrthogonalViewCard('top'));
    if (btnViewFront) btnViewFront.addEventListener('click', () => onClickOrthogonalViewCard('front'));
    if (btnViewLeft) btnViewLeft.addEventListener('click', () => onClickOrthogonalViewCard('left'));
    if (btnViewRight) btnViewRight.addEventListener('click', () => onClickOrthogonalViewCard('right'));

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
        recomputeBoundsCache();
        if (blocks.size === 0 || boundsCache.total <= 0) {
          if (typeof this.showToast === 'function') {
            this.showToast('⚠️ 블록을 1개 이상 쌓은 뒤 캔버스에 삽입해 주세요.');
          }
          return;
        }

        const curState = getBlockStudioState();
        const exported = this.renderBlockStudioBoardCardDiagram(curState);
        if (!exported || !exported.rendered) return;

        const toolkitCardPayload = {
          toolId: 'block_studio_3d',
          title: '쌓기나무 스튜디오',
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
          this._pushWorkspaceUndoSnapshot('↺ 쌓기나무 도면 삽입 취소됨', '↻ 쌓기나무 도면 다시 삽입됨');
        }

        closeModal();

        const vw = window.innerWidth || 1280;
        const vh = window.innerHeight || 800;
        const insertCardW = Math.round(Math.min(480, Math.max(320, vw * 0.36)));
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
          this.showToast('🧊 쌓기나무 도면을 캔버스에 삽입했습니다.');
        }
      });
    }

    // 3D 스테이지 포인터·휠·핀치·스타일러스 지우개 조작
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    canvas.addEventListener('wheel', (e) => {
      if (isReplayLocked()) return;
      e.preventDefault();
      recordBlockStudioAudioState(true);
      userZoom = Math.max(0.5, Math.min(3.5, userZoom * (e.deltaY < 0 ? 1.1 : 0.9)));
      hitTableDirty = true;
      wasAnimatingInTick = true;
      requestRender();
    }, { passive: false });

    canvas.addEventListener('pointerdown', (e) => {
      if (isReplayLocked()) return;
      const { x, y } = getLocalXY(e);
      activePointers.set(e.pointerId, { x, y, type: e.pointerType });
      if (e.pointerType === 'touch') {
        touchPointers.set(e.pointerId, { x, y });
      }

      // 두 손가락 핀치 줌은 순수 touch 포인터 2개일 때만 진입 (펜 사용 중 손날 동시 접촉 핀치 오발동 방지)
      if (e.pointerType === 'touch' && touchPointers.size >= 2 && gesture.pointerType !== 'pen') {
        clearHoldTimer();
        gesture.phase = 'pinch';
        gesture.targetCell = null;
        canvas.classList.remove('dragging-orbit');
        const pts = [...touchPointers.values()];
        lastPinchDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        recordBlockStudioAudioState(true);
        requestRender();
        return;
      }

      if (e.pointerType === 'pen' && gesture.phase === 'pinch') {
        touchPointers.clear();
        lastPinchDist = null;
        gesture.phase = 'idle';
      }

      const isEraserBtn = isEraserOrSecondaryButton(e);
      if (!isEraserBtn && e.button !== 0 && e.pointerType === 'mouse') return;

      tempStylusEraserActive = isEraserBtn;
      syncModeButtonsUI();
      const effMode = isEraserBtn ? 'remove' : buildMode;

      try { canvas.setPointerCapture(e.pointerId); } catch (_) { }
      camAnim = null;

      const picked = pickCellForMode(x, y, effMode);
      gesture.pointerId = e.pointerId;
      gesture.pointerType = e.pointerType;
      gesture.effectiveMode = effMode;
      gesture.downX = x;
      gesture.downY = y;
      gesture.targetCell = picked;

      if (!picked) {
        gesture.phase = 'orbit';
        gesture.orbitStartX = x;
        gesture.orbitStartY = y;
        gesture.startYaw = camYaw;
        gesture.startPitch = camPitch;
        canvas.classList.add('dragging-orbit');
        recordBlockStudioAudioState(true);
        requestRender();
        return;
      }

      gesture.phase = 'pending';
      clearHoldTimer();
      gesture.holdTimer = setTimeout(() => {
        if (gesture.phase === 'pending') {
          gesture.phase = 'place-drag';
          if (navigator.vibrate) navigator.vibrate(12);
          renderScene(performance.now(), false);
          recordBlockStudioAudioState(true);
        }
      }, HOLD_TO_SLIDE_MS);

      renderScene(performance.now(), false);
      recordBlockStudioAudioState(true);
    });

    canvas.addEventListener('pointermove', (e) => {
      if (isReplayLocked()) return;
      const { x, y } = getLocalXY(e);
      if (activePointers.has(e.pointerId)) {
        activePointers.set(e.pointerId, { x, y, type: e.pointerType });
      }
      if (touchPointers.has(e.pointerId)) {
        touchPointers.set(e.pointerId, { x, y });
      }

      if (gesture.phase === 'pinch' && touchPointers.size >= 2) {
        const pts = [...touchPointers.values()];
        const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        if (lastPinchDist && lastPinchDist > 12) {
          userZoom = Math.max(0.5, Math.min(3.5, userZoom * (dist / lastPinchDist)));
          hitTableDirty = true;
        }
        lastPinchDist = dist;
        wasAnimatingInTick = true;
        recordBlockStudioAudioState(false);
        requestRender();
        return;
      }

      if (gesture.phase === 'idle') {
        if (e.pointerType === 'mouse' || e.pointerType === 'pen') {
          pendingHoverEvent = { x, y, eraser: isEraserOrSecondaryButton(e) };
          if (!hoverRafId) {
            hoverRafId = requestAnimationFrame(() => {
              hoverRafId = null;
              if (!pendingHoverEvent || gesture.phase !== 'idle' || !this.isBlockStudioOpen || isReplayLocked()) return;
              const ev = pendingHoverEvent;
              pendingHoverEvent = null;
              let needDraw = false;
              if (ev.eraser !== tempStylusEraserActive) {
                tempStylusEraserActive = ev.eraser;
                syncModeButtonsUI();
                needDraw = true;
              }
              const hit = pickCellForMode(ev.x, ev.y, getActiveEffectiveMode());
              if ((hit && hit.gx) !== (gesture.hoverCell && gesture.hoverCell.gx) || (hit && hit.gz) !== (gesture.hoverCell && gesture.hoverCell.gz)) {
                gesture.hoverCell = hit;
                needDraw = true;
              }
              if (needDraw) {
                renderScene(performance.now(), false);
                recordBlockStudioAudioState(false);
              }
            });
          }
        }
        return;
      }

      if (e.pointerId !== gesture.pointerId) return;

      if (gesture.phase === 'pending') {
        const dist = Math.hypot(x - gesture.downX, y - gesture.downY);
        if (dist > SWIPE_ORBIT_THRESHOLD_PX) {
          clearHoldTimer();
          gesture.phase = 'orbit';
          gesture.orbitStartX = x;
          gesture.orbitStartY = y;
          gesture.startYaw = camYaw;
          gesture.startPitch = camPitch;
          gesture.targetCell = null;
          canvas.classList.add('dragging-orbit');
          recordBlockStudioAudioState(true);
        }
      }

      if (gesture.phase === 'orbit') {
        const dx = x - gesture.orbitStartX, dy = y - gesture.orbitStartY;
        if (Math.hypot(dx, dy) > 2 && activePreset !== 'iso') {
          activePreset = 'iso';
          syncViewCardHighlight();
        }
        camYaw = gesture.startYaw - dx * 0.0085;
        camPitch = Math.max(-0.05, Math.min(Math.PI / 2, gesture.startPitch + dy * 0.0085));
        hitTableDirty = true;
        renderScene(performance.now(), false);
        recordBlockStudioAudioState(false);
      } else if (gesture.phase === 'place-drag') {
        const aimY = (e.pointerType === 'touch') ? (y - 16) : y;
        const nextCell = pickCellForMode(x, aimY, gesture.effectiveMode);
        const changed = ((nextCell && nextCell.gx) !== (gesture.targetCell && gesture.targetCell.gx)) ||
          ((nextCell && nextCell.gz) !== (gesture.targetCell && gesture.targetCell.gz));
        gesture.targetCell = nextCell;
        if (changed) {
          renderScene(performance.now(), false);
          recordBlockStudioAudioState(false);
        }
      }
    });

    const endGesture = (e, cancelled = false) => {
      activePointers.delete(e.pointerId);
      touchPointers.delete(e.pointerId);
      if (touchPointers.size < 2) lastPinchDist = null;
      try { canvas.releasePointerCapture(e.pointerId); } catch (_) { }

      if (e.pointerId !== gesture.pointerId) {
        if (activePointers.size === 0) gesture.phase = 'idle';
        return;
      }
      clearHoldTimer();
      const hadPlaceApply = Boolean(!cancelled && !isReplayLocked() && (gesture.phase === 'pending' || gesture.phase === 'place-drag') && gesture.targetCell);
      if (hadPlaceApply) {
        applyBlockChange(gesture.targetCell.gx, gesture.targetCell.gz, gesture.effectiveMode);
      }
      if (tempStylusEraserActive) {
        tempStylusEraserActive = false;
        syncModeButtonsUI();
      }
      gesture.phase = 'idle';
      gesture.pointerId = null;
      gesture.targetCell = null;
      if (e.pointerType === 'touch') gesture.hoverCell = null;
      canvas.classList.remove('dragging-orbit');
      if (!isReplayLocked()) {
        renderScene(performance.now(), false);
        recordBlockStudioAudioState(true);
        requestRender();
      }
    };

    canvas.addEventListener('pointerup', (e) => endGesture(e, false));
    canvas.addEventListener('pointercancel', (e) => endGesture(e, true));
    canvas.addEventListener('pointerleave', () => {
      if (isReplayLocked()) return;
      pendingHoverEvent = null;
      if (gesture.phase === 'idle') {
        let changed = false;
        if (tempStylusEraserActive) {
          tempStylusEraserActive = false;
          syncModeButtonsUI();
          changed = true;
        }
        if (gesture.hoverCell) {
          gesture.hoverCell = null;
          changed = true;
        }
        if (changed) {
          renderScene(performance.now(), false);
          recordBlockStudioAudioState(true);
        }
      }
    });

    window.addEventListener('resize', () => {
      if (!this.isBlockStudioOpen) return;
      syncBlockStudioScale(isReplayLocked() ? isPortraitCompact : null);
      syncUI();
      if (isReplayLocked()) {
        renderScene(performance.now(), true);
      } else {
        requestRender();
      }
    });

    // =========================================================================
    // [Step 2] 쌓기나무 리플레이 표준 브리지 (staticState / dynState 분리 · 최단각 보간 · MP4 1:1 프레임 합성)
    // =========================================================================
    const r4 = (v) => Math.round((Number(v) || 0) * 10000) / 10000;
    const r2 = (v) => Math.round((Number(v) || 0) * 100) / 100;

    this._isBlockStudioActivelyAnimating = () => Boolean(
      this.isBlockStudioOpen && (
        camAnim ||
        isCameraSettling ||
        spawnAnims.size > 0 ||
        gesture.phase === 'orbit' ||
        gesture.phase === 'place-drag' ||
        gesture.phase === 'pinch'
      )
    );

    this._getBlockStudioActiveCursorKind = (targetEl, isPointerDown) => {
      if (isPointerDown && gesture.phase === 'orbit') return 'grabbing';
      if (targetEl && typeof targetEl.closest === 'function') {
        if (targetEl.closest('button, a, label, [role="button"]')) return 'pointer';
        if (targetEl === canvas || targetEl.closest('#blockStudioCanvas')) return 'pointer';
      }
      return 'arrow';
    };

    this._captureBlockStudioReplayState = () => {
      if (!this.isBlockStudioOpen) return null;
      const cols = [];
      for (const entry of blocks.values()) {
        if (entry && entry.h > 0) cols.push([entry.gx, entry.gz, entry.h]);
      }
      cols.sort((a, b) => (a[0] - b[0]) || (a[1] - b[1]));

      const isSlidePlacing = (gesture.phase === 'place-drag');
      const effMode = (gesture.phase === 'pending' || isSlidePlacing)
        ? gesture.effectiveMode
        : getActiveEffectiveMode();
      const activeCell = isSlidePlacing
        ? gesture.targetCell
        : (gesture.phase === 'pending' ? gesture.targetCell : gesture.hoverCell);

      return {
        staticState: {
          v: 1,
          cols,
          num: Boolean(showTopNumbers),
          portrait: Boolean(isPortraitCompact)
        },
        dynState: {
          yaw: r4(camYaw),
          pitch: r4(camPitch),
          px: r4(camPivotX),
          py: r4(camPivotY),
          pz: r4(camPivotZ),
          sc: r2(camScale),
          zoom: r4(userZoom),
          preset: activePreset || 'iso',
          mode: effMode === 'remove' ? 'remove' : 'add',
          er: Boolean(tempStylusEraserActive),
          slide: Boolean(isSlidePlacing),
          hov: activeCell ? [activeCell.gx, activeCell.gz] : null
        }
      };
    };

    this._lerpBlockStudioReplayState = (stA, dynA, stB, dynB, alpha) => {
      const lerp = (a, b) => (typeof a === 'number' && typeof b === 'number') ? (a + (b - a) * alpha) : a;
      const outDyn = dynA ? { ...dynA } : null;
      if (outDyn && dynB) {
        if (typeof dynA.yaw === 'number' && typeof dynB.yaw === 'number') {
          outDyn.yaw = dynA.yaw + shortestAngleDelta(dynA.yaw, dynB.yaw) * alpha;
        }
        if (typeof dynA.pitch === 'number' && typeof dynB.pitch === 'number') {
          outDyn.pitch = lerp(dynA.pitch, dynB.pitch);
        }
        if (typeof dynA.px === 'number' && typeof dynB.px === 'number') outDyn.px = lerp(dynA.px, dynB.px);
        if (typeof dynA.py === 'number' && typeof dynB.py === 'number') outDyn.py = lerp(dynA.py, dynB.py);
        if (typeof dynA.pz === 'number' && typeof dynB.pz === 'number') outDyn.pz = lerp(dynA.pz, dynB.pz);
        if (typeof dynA.sc === 'number' && typeof dynB.sc === 'number') outDyn.sc = lerp(dynA.sc, dynB.sc);
        if (typeof dynA.zoom === 'number' && typeof dynB.zoom === 'number') outDyn.zoom = lerp(dynA.zoom, dynB.zoom);
      }
      return { staticState: stA, dynState: outDyn };
    };

    this._applyBlockStudioReplayState = (staticSt, dynSt, opts = null) => {
      clearHoldTimer();
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      if (hoverRafId) {
        cancelAnimationFrame(hoverRafId);
        hoverRafId = null;
      }
      pendingHoverEvent = null;
      camAnim = null;
      isCameraSettling = false;
      wasAnimatingInTick = false;
      spawnAnims.clear();

      const inReplay = Boolean(opts && opts.inReplay);
      const wantPortrait = (staticSt && typeof staticSt.portrait === 'boolean') ? staticSt.portrait : null;
      const wasOpen = Boolean(this.isBlockStudioOpen && modal.classList.contains('show') && modal.style.display !== 'none');

      if (!wasOpen) {
        this.isBlockStudioOpen = true;
        this._activeToolkitModalId = 'block_studio_3d';
        if (btnArchive) {
          const hideArchive = !inReplay && Boolean(typeof this._isViewerOrReplayBlockingEdit === 'function' && this._isViewerOrReplayBlockingEdit());
          btnArchive.style.display = hideArchive ? 'none' : '';
        }
        modal.style.display = 'flex';
        modal.classList.add('show');
        lastAppliedReplayStaticSig = '';
        syncBlockStudioScale(wantPortrait);
      } else {
        const curMW = modal.clientWidth || 0;
        const curMH = modal.clientHeight || 0;
        if (
          (typeof wantPortrait === 'boolean' && wantPortrait !== isPortraitCompact) ||
          (curMW > 0 && curMH > 0 && (curMW !== lastScaledModalW || curMH !== lastScaledModalH))
        ) {
          syncBlockStudioScale(wantPortrait);
        }
      }

      let needUiSync = !wasOpen;
      if (staticSt && typeof staticSt === 'object') {
        const nextSig = JSON.stringify(staticSt);
        if (nextSig !== lastAppliedReplayStaticSig) {
          lastAppliedReplayStaticSig = nextSig;
          blocks.clear();
          if (Array.isArray(staticSt.cols)) {
            for (let i = 0; i < staticSt.cols.length; i++) {
              const row = staticSt.cols[i];
              if (!Array.isArray(row) || row.length < 3) continue;
              const gx = Math.round(Number(row[0]) || 0);
              const gz = Math.round(Number(row[1]) || 0);
              const h = Math.max(0, Math.min(MAX_STACK_HEIGHT, Math.round(Number(row[2]) || 0)));
              if (h > 0) setHeight(gx, gz, h);
            }
          }
          showTopNumbers = Boolean(staticSt.num);
          columnsStructureDirty = true;
          hitTableDirty = true;
          needUiSync = true;
        }
      }

      if (dynSt && typeof dynSt === 'object') {
        if (typeof dynSt.yaw === 'number' && isFinite(dynSt.yaw)) camYaw = dynSt.yaw;
        if (typeof dynSt.pitch === 'number' && isFinite(dynSt.pitch)) camPitch = Math.max(-0.05, Math.min(Math.PI / 2, dynSt.pitch));
        if (typeof dynSt.zoom === 'number' && isFinite(dynSt.zoom)) userZoom = Math.max(0.5, Math.min(3.5, dynSt.zoom));
        if (typeof dynSt.preset === 'string' && dynSt.preset) activePreset = dynSt.preset;

        const nextMode = dynSt.mode === 'remove' ? 'remove' : 'add';
        tempStylusEraserActive = Boolean(dynSt.er);
        buildMode = tempStylusEraserActive ? buildMode : nextMode;

        if (
          typeof dynSt.px === 'number' && isFinite(dynSt.px) &&
          typeof dynSt.py === 'number' && isFinite(dynSt.py) &&
          typeof dynSt.pz === 'number' && isFinite(dynSt.pz) &&
          typeof dynSt.sc === 'number' && isFinite(dynSt.sc) && dynSt.sc > 0.5
        ) {
          camPivotX = dynSt.px;
          camPivotY = dynSt.py;
          camPivotZ = dynSt.pz;
          camScale = dynSt.sc;
          isFirstFrame = false;
        } else {
          recomputeBoundsCache();
          const ft = computeAutoFrameTargets(logicalW, logicalH);
          camPivotX = ft.targetX;
          camPivotY = ft.targetY;
          camPivotZ = ft.targetZ;
          camScale = ft.targetScale;
          isFirstFrame = false;
        }

        replayRenderOverride = {
          effMode: nextMode,
          isSlidePlacing: Boolean(dynSt.slide),
          activeCell: (Array.isArray(dynSt.hov) && dynSt.hov.length >= 2)
            ? { gx: Math.round(Number(dynSt.hov[0]) || 0), gz: Math.round(Number(dynSt.hov[1]) || 0) }
            : null
        };
        hitTableDirty = true;
      } else {
        replayRenderOverride = null;
      }

      if (needUiSync) {
        syncUI();
      } else {
        syncModeButtonsUI();
        syncTopNumButtonUI();
        syncViewCardHighlight();
      }
      renderScene(performance.now(), true);
    };

    // /stage/mp4/ 동영상 변환기용 쌓기나무 모달 1:1 풀 UI 프레임 합성기 (_getStageElementRect 실측 기반 0.00px 일치)
    this._renderBlockStudioModalToExportCanvas = (outCtx, helper) => {
      if (!this.isBlockStudioOpen || !modal || modal.style.display === 'none' || !helper) return false;
      const { fitScale, isLight, toOutRect, drawRoundBox } = helper;
      const cardEl = modal.querySelector('.block-studio-card');
      const cardR = toOutRect(cardEl);
      if (!cardR) return false;

      const hdrScale = Math.max(0.25, fitScale);
      const bodyR = toOutRect(studioBodyEl);
      const uiScale = Math.max(0.2, ((bodyR ? bodyR.stageW : cardR.stageW) / Math.max(1, logicalW)) * fitScale);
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

      // 2) 상단 헤더 (입체 큐브 로고 + "쌓기나무 스튜디오" + [캔버스 삽입] + [✕])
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

          const lcx = logoR.x + logoR.w * 0.5;
          const lcy = logoR.y + logoR.h * 0.5;
          const rx = Math.min(logoR.w, logoR.h) * 0.25;
          const ry = rx * 0.58;
          outCtx.save();
          outCtx.strokeStyle = isLight ? '#0f172a' : '#e2e8f0';
          outCtx.lineWidth = Math.max(1.1, 1.45 * hdrScale);
          outCtx.lineCap = 'round';
          outCtx.lineJoin = 'round';
          outCtx.beginPath();
          outCtx.moveTo(lcx, lcy - rx * 1.12);
          outCtx.lineTo(lcx + rx, lcy - ry);
          outCtx.lineTo(lcx + rx, lcy + ry);
          outCtx.lineTo(lcx, lcy + rx * 1.12);
          outCtx.lineTo(lcx - rx, lcy + ry);
          outCtx.lineTo(lcx - rx, lcy - ry);
          outCtx.closePath();
          outCtx.moveTo(lcx, lcy);
          outCtx.lineTo(lcx + rx, lcy - ry);
          outCtx.moveTo(lcx, lcy);
          outCtx.lineTo(lcx - rx, lcy - ry);
          outCtx.moveTo(lcx, lcy);
          outCtx.lineTo(lcx, lcy + rx * 1.12);
          outCtx.stroke();
          outCtx.restore();
        }

        const titleEl = studioHeaderEl.querySelector('.n-axis-title-text');
        const titleR = toOutRect(titleEl);
        const titleX = titleR ? titleR.x : (hdrR.x + 54 * hdrScale);
        outCtx.fillStyle = isLight ? '#0f172a' : '#f8fafc';
        outCtx.font = `700 ${Math.max(9, Math.round(14 * hdrScale))}px "Pretendard", sans-serif`;
        outCtx.textAlign = 'left';
        outCtx.textBaseline = 'middle';
        outCtx.fillText((titleEl && titleEl.textContent ? titleEl.textContent.trim() : '쌓기나무 스튜디오'), titleX, hdrR.y + hdrR.h * 0.5);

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
          outCtx.font = `600 ${Math.max(8, Math.round(12.5 * hdrScale))}px "Pretendard", sans-serif`;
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

      // 3) 본문 배경 & 메인 3D 캔버스 블리팅
      if (bodyR) {
        outCtx.fillStyle = isLight ? '#f3f6fb' : '#0f172a';
        outCtx.fillRect(bodyR.x, bodyR.y, bodyR.w, bodyR.h);
      }
      const cvsR = toOutRect(canvas);
      if (cvsR && canvas.width > 1 && canvas.height > 1) {
        outCtx.save();
        outCtx.imageSmoothingEnabled = true;
        try { outCtx.imageSmoothingQuality = 'high'; } catch (_) { }
        outCtx.drawImage(canvas, cvsR.x, cvsR.y, cvsR.w, cvsR.h);
        outCtx.restore();
      }

      // 벡터 아이콘 헬퍼
      const drawBtnIconAndText = (btnEl, br, iconKind, labelTxt, fgCol, fontWeight = 800, fontPx = 13.5) => {
        const svgEl = btnEl ? btnEl.querySelector('svg') : null;
        const spanEl = btnEl ? btnEl.querySelector('span') : null;
        const icR = toOutRect(svgEl);
        const spR = toOutRect(spanEl);

        if (icR) {
          const icx = icR.x + icR.w * 0.5;
          const icy = icR.y + icR.h * 0.5;
          const u = Math.min(icR.w, icR.h) / 20;
          outCtx.save();
          outCtx.strokeStyle = fgCol;
          outCtx.lineCap = 'round';
          outCtx.lineJoin = 'round';
          if (iconKind === 'plus') {
            outCtx.lineWidth = Math.max(1.2, 2.4 * u);
            outCtx.beginPath();
            outCtx.moveTo(icx, icy - 6 * u);
            outCtx.lineTo(icx, icy + 6 * u);
            outCtx.moveTo(icx - 6 * u, icy);
            outCtx.lineTo(icx + 6 * u, icy);
            outCtx.stroke();
          } else if (iconKind === 'minus') {
            outCtx.lineWidth = Math.max(1.2, 2.4 * u);
            outCtx.beginPath();
            outCtx.moveTo(icx - 5.5 * u, icy);
            outCtx.lineTo(icx + 5.5 * u, icy);
            outCtx.stroke();
          } else if (iconKind === 'num') {
            outCtx.lineWidth = Math.max(1.1, 1.85 * u);
            drawRoundBox(icR.x + 2.5 * u, icR.y + 2.5 * u, 15 * u, 15 * u, 3.5 * u);
            outCtx.stroke();
            outCtx.beginPath();
            outCtx.moveTo(icR.x + 8.5 * u, icR.y + 7.5 * u);
            outCtx.lineTo(icR.x + 10.5 * u, icR.y + 6 * u);
            outCtx.lineTo(icR.x + 10.5 * u, icR.y + 14 * u);
            outCtx.moveTo(icR.x + 8.5 * u, icR.y + 14 * u);
            outCtx.lineTo(icR.x + 12.5 * u, icR.y + 14 * u);
            outCtx.stroke();
          } else if (iconKind === 'trash') {
            outCtx.lineWidth = Math.max(1.1, 1.85 * u);
            outCtx.beginPath();
            outCtx.moveTo(icR.x + 4 * u, icR.y + 6 * u);
            outCtx.lineTo(icR.x + 16 * u, icR.y + 6 * u);
            outCtx.moveTo(icR.x + 7.5 * u, icR.y + 6 * u);
            outCtx.lineTo(icR.x + 7.5 * u, icR.y + 3.6 * u);
            outCtx.lineTo(icR.x + 12.5 * u, icR.y + 3.6 * u);
            outCtx.lineTo(icR.x + 12.5 * u, icR.y + 6 * u);
            outCtx.moveTo(icR.x + 5.8 * u, icR.y + 6 * u);
            outCtx.lineTo(icR.x + 6.7 * u, icR.y + 16.4 * u);
            outCtx.lineTo(icR.x + 13.3 * u, icR.y + 16.4 * u);
            outCtx.lineTo(icR.x + 14.2 * u, icR.y + 6 * u);
            outCtx.stroke();
          }
          outCtx.restore();
        }

        outCtx.fillStyle = fgCol;
        outCtx.font = `${fontWeight} ${Math.max(8, Math.round(fontPx * uiScale))}px "Pretendard", sans-serif`;
        outCtx.textBaseline = 'middle';
        if (spR) {
          outCtx.textAlign = 'center';
          outCtx.fillText(labelTxt, spR.x + spR.w * 0.5, spR.y + spR.h * 0.5);
        } else {
          outCtx.textAlign = 'center';
          outCtx.fillText(labelTxt, br.x + br.w * 0.5, br.y + br.h * 0.5);
        }
      };

      // 4) 좌측 도구 독 합성
      const ldR = toOutRect(leftDockEl);
      if (ldR) {
        outCtx.save();
        outCtx.shadowColor = isLight ? 'rgba(15, 23, 42, 0.09)' : 'rgba(0, 0, 0, 0.36)';
        outCtx.shadowBlur = 22 * uiScale;
        outCtx.shadowOffsetY = 8 * uiScale;
        drawRoundBox(ldR.x, ldR.y, ldR.w, ldR.h, 20 * uiScale);
        outCtx.fillStyle = isLight ? '#ffffff' : '#1e293b';
        outCtx.fill();
        outCtx.restore();

        drawRoundBox(ldR.x, ldR.y, ldR.w, ldR.h, 20 * uiScale);
        outCtx.strokeStyle = isLight ? '#cbd5e1' : 'rgba(148, 163, 184, 0.26)';
        outCtx.lineWidth = Math.max(1, 1.5 * uiScale);
        outCtx.stroke();

        const modeStackEl = leftDockEl.querySelector('.block-st-mode-stack');
        const msR = toOutRect(modeStackEl);
        if (msR) {
          drawRoundBox(msR.x, msR.y, msR.w, msR.h, 14 * uiScale);
          outCtx.fillStyle = isLight ? '#f1f5f9' : '#0f172a';
          outCtx.fill();
          outCtx.strokeStyle = isLight ? '#cbd5e1' : 'rgba(148, 163, 184, 0.22)';
          outCtx.lineWidth = Math.max(1, 1.5 * uiScale);
          outCtx.stroke();
        }

        const segDefs = [
          {
            el: btnAdd,
            onCls: 'on-add',
            onBg: isLight ? '#ffffff' : '#334155',
            onBd: isLight ? '#0f172a' : '#f8fafc',
            onFg: isLight ? '#0f172a' : '#ffffff',
            icon: 'plus',
            txt: '쌓기'
          },
          {
            el: btnRemove,
            onCls: 'on-remove',
            onBg: isLight ? '#fff1f2' : 'rgba(239, 68, 68, 0.18)',
            onBd: isLight ? '#dc2626' : '#f87171',
            onFg: isLight ? '#dc2626' : '#fecaca',
            icon: 'minus',
            txt: '빼기'
          }
        ];
        for (let i = 0; i < segDefs.length; i++) {
          const sd = segDefs[i];
          const br = toOutRect(sd.el);
          if (!br) continue;
          const isOn = Boolean(sd.el && sd.el.classList.contains(sd.onCls));
          const hov = isBtnHighlighted(sd.el);
          drawRoundBox(br.x, br.y, br.w, br.h, 10 * uiScale);
          outCtx.fillStyle = isOn ? sd.onBg : (isLight ? '#ffffff' : '#1e293b');
          outCtx.fill();
          outCtx.strokeStyle = isOn ? sd.onBd : (hov ? '#94a3b8' : (isLight ? '#e2e8f0' : 'rgba(148, 163, 184, 0.18)'));
          outCtx.lineWidth = Math.max(1, 1.5 * uiScale);
          outCtx.stroke();
          const fg = isOn ? sd.onFg : (isLight ? '#475569' : '#cbd5e1');
          drawBtnIconAndText(sd.el, br, sd.icon, sd.txt, fg, 800, 14);
        }

        const divEl = leftDockEl.querySelector('.block-st-dock-divider');
        const divR = toOutRect(divEl);
        if (divR) {
          outCtx.fillStyle = isLight ? '#e2e8f0' : 'rgba(148, 163, 184, 0.2)';
          outCtx.fillRect(divR.x, divR.y, divR.w, Math.max(1, divR.h));
        }

        const toolDefs = [
          { el: btnTopNum, icon: 'num', txt: '숫자' },
          { el: btnClear, icon: 'trash', txt: '비우기' }
        ];
        for (let i = 0; i < toolDefs.length; i++) {
          const td = toolDefs[i];
          const br = toOutRect(td.el);
          if (!br) continue;
          const isOn = Boolean(td.el && td.el.classList.contains('is-on'));
          const hov = isBtnHighlighted(td.el);
          const bdCol = isOn ? (isLight ? '#0f172a' : '#f8fafc') : (hov ? '#94a3b8' : (isLight ? '#cbd5e1' : 'rgba(148, 163, 184, 0.28)'));
          drawRoundBox(br.x, br.y, br.w, br.h, 12 * uiScale);
          outCtx.fillStyle = bdCol;
          outCtx.fill();

          const lipH = Math.max(1, 1.8 * uiScale);
          drawRoundBox(br.x, br.y, br.w, Math.max(4, br.h - lipH), 12 * uiScale);
          outCtx.fillStyle = isOn
            ? (isLight ? '#f1f5f9' : '#334155')
            : (hov ? (isLight ? '#f8fafc' : '#334155') : (isLight ? '#ffffff' : '#0f172a'));
          outCtx.fill();
          outCtx.strokeStyle = bdCol;
          outCtx.lineWidth = Math.max(1, 1.5 * uiScale);
          outCtx.stroke();

          const fg = isOn ? (isLight ? '#0f172a' : '#ffffff') : (isLight ? '#0f172a' : '#f1f5f9');
          drawBtnIconAndText(td.el, br, td.icon, td.txt, fg, 800, 13.5);
        }

        const ctR = toOutRect(countTagEl);
        if (ctR && countTagEl) {
          outCtx.fillStyle = isLight ? '#64748b' : '#94a3b8';
          outCtx.font = `800 ${Math.max(8, Math.round(12.5 * uiScale))}px "Pretendard", sans-serif`;
          outCtx.textAlign = 'center';
          outCtx.textBaseline = 'middle';
          outCtx.fillText((countTagEl.textContent || '0개').trim(), ctR.x + ctR.w * 0.5, ctR.y + ctR.h * 0.5);
        }
      }

      // 5) 우측 방향뷰 독 (입체 보기 + 위·앞·왼쪽·오른쪽 5개 카드 & 미니 캔버스) 합성
      const vdR = toOutRect(viewsDockEl);
      if (vdR) {
        outCtx.save();
        outCtx.shadowColor = isLight ? 'rgba(15, 23, 42, 0.09)' : 'rgba(0, 0, 0, 0.36)';
        outCtx.shadowBlur = 22 * uiScale;
        outCtx.shadowOffsetY = 8 * uiScale;
        drawRoundBox(vdR.x, vdR.y, vdR.w, vdR.h, 20 * uiScale);
        outCtx.fillStyle = isLight ? '#ffffff' : '#1e293b';
        outCtx.fill();
        outCtx.restore();

        drawRoundBox(vdR.x, vdR.y, vdR.w, vdR.h, 20 * uiScale);
        outCtx.strokeStyle = isLight ? '#cbd5e1' : 'rgba(148, 163, 184, 0.26)';
        outCtx.lineWidth = Math.max(1, 1.5 * uiScale);
        outCtx.stroke();

        const viewCards = [
          { btn: btnViewIso, cvId: 'blockMiniIso', fallbackTxt: '입체 보기', fontPx: 13.5 },
          { btn: btnViewTop, cvId: 'blockMiniTop', fallbackTxt: '위', fontPx: 12 },
          { btn: btnViewFront, cvId: 'blockMiniFront', fallbackTxt: '앞', fontPx: 12 },
          { btn: btnViewLeft, cvId: 'blockMiniLeft', fallbackTxt: '왼쪽', fontPx: 12 },
          { btn: btnViewRight, cvId: 'blockMiniRight', fallbackTxt: '오른쪽', fontPx: 12 }
        ];

        for (let i = 0; i < viewCards.length; i++) {
          const vc = viewCards[i];
          const br = toOutRect(vc.btn);
          if (!br) continue;
          const act = Boolean(vc.btn && vc.btn.classList.contains('active'));
          const hov = isBtnHighlighted(vc.btn);
          const bdCol = act
            ? (isLight ? '#0f172a' : '#f8fafc')
            : (hov ? (isLight ? '#64748b' : '#94a3b8') : (isLight ? '#cbd5e1' : 'rgba(148, 163, 184, 0.26)'));
          const lipCol = act
            ? (isLight ? '#0f172a' : '#e2e8f0')
            : (isLight ? '#94a3b8' : 'rgba(148, 163, 184, 0.42)');

          drawRoundBox(br.x, br.y, br.w, br.h, 13 * uiScale);
          outCtx.fillStyle = lipCol;
          outCtx.fill();

          const lipH = Math.max(1, 1.8 * uiScale);
          drawRoundBox(br.x, br.y, br.w, Math.max(4, br.h - lipH), 13 * uiScale);
          outCtx.fillStyle = act
            ? (isLight ? '#f1f5f9' : '#334155')
            : (hov ? (isLight ? '#ffffff' : '#334155') : (isLight ? '#f8fafc' : '#0f172a'));
          outCtx.fill();
          outCtx.strokeStyle = bdCol;
          outCtx.lineWidth = Math.max(1, 1.5 * uiScale);
          outCtx.stroke();

          const miniCv = document.getElementById(vc.cvId);
          const mr = toOutRect(miniCv);
          if (mr && miniCv && miniCv.width > 1 && miniCv.height > 1) {
            outCtx.save();
            drawRoundBox(mr.x, mr.y, mr.w, mr.h, 8 * uiScale);
            outCtx.fillStyle = isLight ? '#ffffff' : '#0b1120';
            outCtx.fill();
            outCtx.clip();
            outCtx.imageSmoothingEnabled = true;
            try { outCtx.imageSmoothingQuality = 'high'; } catch (_) { }
            outCtx.drawImage(miniCv, mr.x, mr.y, mr.w, mr.h);
            outCtx.restore();

            drawRoundBox(mr.x, mr.y, mr.w, mr.h, 8 * uiScale);
            outCtx.strokeStyle = isLight ? '#cbd5e1' : 'rgba(148, 163, 184, 0.24)';
            outCtx.lineWidth = Math.max(1, uiScale);
            outCtx.stroke();
          }

          const lblEl = vc.btn ? vc.btn.querySelector('span') : null;
          const lr = toOutRect(lblEl);
          if (lr) {
            outCtx.fillStyle = act
              ? (isLight ? '#0f172a' : '#ffffff')
              : (isLight ? '#0f172a' : '#f1f5f9');
            outCtx.font = `800 ${Math.max(7.5, Math.round(vc.fontPx * uiScale))}px "Pretendard", sans-serif`;
            outCtx.textAlign = 'center';
            outCtx.textBaseline = 'middle';
            outCtx.fillText((lblEl && lblEl.textContent ? lblEl.textContent.trim() : vc.fallbackTxt), lr.x + lr.w * 0.5, lr.y + lr.h * 0.5);
          }
        }
      }

      outCtx.restore();

      // 6) 모달 외곽 테두리 마감
      drawRoundBox(cardR.x, cardR.y, cardR.w, cardR.h, 16 * hdrScale);
      outCtx.strokeStyle = isLight ? '#e2e8f0' : 'rgba(148, 163, 184, 0.20)';
      outCtx.lineWidth = Math.max(1, hdrScale);
      outCtx.stroke();
      return true;
    };

    this.openBlockStudio3DModal = openModal;
    this.closeBlockStudio3DModal = closeModal;
    this.getBlockStudio3DState = getBlockStudioState;
  };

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

  // ===========================================================================
  // 4. 4호 시각화 도구: 입체도형 · 전개도 스튜디오 (100% 순수 벡터 3D 단면 & 전개도)
  // ===========================================================================
  const SOLID_LOGICAL_W = 880;
  const SOLID_LOGICAL_H = 570;
  const SOLID_CARD_REF_W = 800;
  const SOLID_CARD_REF_H = 560;
  const SOLID_CARD_ASPECT = SOLID_CARD_REF_H / SOLID_CARD_REF_W;

  const SOLID_SVG_PLAY = '<svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor"><polygon points="6 4 20 12 6 20"/></svg>';
  const SOLID_SVG_REWIND = '<svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor"><polygon points="18 4 4 12 18 20"/></svg>';
  const SOLID_SVG_PAUSE = '<svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor"><rect x="5" y="4" width="5" height="16" rx="1"/><rect x="14" y="4" width="5" height="16" rx="1"/></svg>';

  const solidV3 = {
    add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
    sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
    scale: (a, s) => [a[0] * s, a[1] * s, a[2] * s],
    lerp: (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t],
    dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
    cross: (a, b) => [
      a[1] * b[2] - a[2] * b[1],
      a[2] * b[0] - a[0] * b[2],
      a[0] * b[1] - a[1] * b[0]
    ],
    len: (a) => Math.hypot(a[0], a[1], a[2]),
    dist: (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]),
    norm: (a) => {
      const l = Math.hypot(a[0], a[1], a[2]);
      return l > 1e-12 ? [a[0] / l, a[1] / l, a[2] / l] : [0, 1, 0];
    }
  };

  function solidClamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
  }

  function solidNormalizeAngleRad(a) {
    let x = Number(a) || 0;
    while (x <= -Math.PI) x += Math.PI * 2;
    while (x > Math.PI) x -= Math.PI * 2;
    return x;
  }

  function solidRotateAroundAxis(p, pivot, axis, angle) {
    if (Math.abs(angle) < 1e-9) return [p[0], p[1], p[2]];
    const r = solidV3.sub(p, pivot);
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    const kDotR = solidV3.dot(axis, r);
    const kCrossR = solidV3.cross(axis, r);
    return [
      pivot[0] + r[0] * c + kCrossR[0] * s + axis[0] * kDotR * (1 - c),
      pivot[1] + r[1] * c + kCrossR[1] * s + axis[1] * kDotR * (1 - c),
      pivot[2] + r[2] * c + kCrossR[2] * s + axis[2] * kDotR * (1 - c)
    ];
  }

  function solidComputeFaceNormalAndCenter(verts, idxList) {
    const p0 = verts[idxList[0]];
    const p1 = verts[idxList[1]];
    const p2 = verts[idxList[2]];
    const n = solidV3.norm(solidV3.cross(solidV3.sub(p1, p0), solidV3.sub(p2, p0)));
    let cx = 0, cy = 0, cz = 0;
    for (let i = 0; i < idxList.length; i++) {
      const v = verts[idxList[i]];
      cx += v[0]; cy += v[1]; cz += v[2];
    }
    const m = idxList.length;
    return { normal: n, center: [cx / m, cy / m, cz / m] };
  }

  function solidFinalizePolyhedron(name, verts, faceIndices, netPatterns) {
    let gx = 0, gy = 0, gz = 0;
    verts.forEach((v) => { gx += v[0]; gy += v[1]; gz += v[2]; });
    const solidCenter = [gx / verts.length, gy / verts.length, gz / verts.length];

    let maxRadius = 0.5;
    verts.forEach((v) => {
      const r = solidV3.len(v);
      if (r > maxRadius) maxRadius = r;
    });

    const faces = faceIndices.map((idxArr) => {
      const copy = idxArr.slice();
      let info = solidComputeFaceNormalAndCenter(verts, copy);
      if (solidV3.dot(info.normal, solidV3.sub(info.center, solidCenter)) < 0) {
        copy.reverse();
        info = solidComputeFaceNormalAndCenter(verts, copy);
      }
      return { verts: copy, normal: info.normal, center: info.center };
    });

    const edgeMap = new Map();
    const edges = [];
    faces.forEach((f, fIdx) => {
      const n = f.verts.length;
      for (let i = 0; i < n; i++) {
        const a = f.verts[i];
        const b = f.verts[(i + 1) % n];
        const key = a < b ? `${a}_${b}` : `${b}_${a}`;
        if (!edgeMap.has(key)) {
          const eObj = { v0: Math.min(a, b), v1: Math.max(a, b), faces: [fIdx] };
          edgeMap.set(key, edges.length);
          edges.push(eObj);
        } else {
          edges[edgeMap.get(key)].faces.push(fIdx);
        }
      }
    });

    return {
      kind: 'poly',
      name,
      verts,
      faces,
      edges,
      solidCenter,
      boundRadius: maxRadius,
      netPatterns
    };
  }

  function solidBuildBoxPolyhedron(hx, hy, hz, name, netPatterns) {
    const rawVerts = [
      [-hx, -hy, -hz],
      [ hx, -hy, -hz],
      [ hx, -hy,  hz],
      [-hx, -hy,  hz],
      [-hx,  hy, -hz],
      [ hx,  hy, -hz],
      [ hx,  hy,  hz],
      [-hx,  hy,  hz]
    ];
    const rawFaces = [
      [0, 1, 2, 3],
      [3, 2, 6, 7],
      [1, 0, 4, 5],
      [0, 3, 7, 4],
      [2, 1, 5, 6],
      [7, 6, 5, 4]
    ];
    return solidFinalizePolyhedron(name, rawVerts, rawFaces, netPatterns);
  }

  const SOLID_SHAPES_CATALOG = (function () {
    const cube = solidBuildBoxPolyhedron(1.0, 1.0, 1.0, '정육면체', [
      { label: '1-4-1 십자', root: 0, parents: { 3: 0, 4: 0, 5: 4, 2: 0, 1: 0 } },
      { label: '2-3-1 계단', root: 0, parents: { 3: 0, 4: 0, 2: 3, 5: 2, 1: 4 } },
      { label: '2-2-2 계단', root: 0, parents: { 3: 0, 2: 3, 5: 2, 1: 0, 4: 1 } },
      { label: '3-3 날개',   root: 0, parents: { 3: 0, 5: 3, 1: 0, 4: 1, 2: 4 } }
    ]);

    const box = solidBuildBoxPolyhedron(1.32, 0.88, 0.96, '직육면체', [
      { label: '기본 전개도', root: 0, parents: { 3: 0, 4: 0, 5: 4, 2: 0, 1: 0 } },
      { label: '계단 전개도', root: 0, parents: { 3: 0, 4: 0, 2: 3, 5: 2, 1: 4 } }
    ]);

    const sTet = 2.35;
    const rTet = sTet / Math.sqrt(3);
    const hTet = Math.sqrt(2 / 3) * sTet;
    const yBaseTet = -hTet * 0.32;
    const yTopTet = yBaseTet + hTet;
    const tetra = solidFinalizePolyhedron('정사면체', [
      [0, yBaseTet, -rTet],
      [rTet * Math.cos(Math.PI / 6), yBaseTet, rTet * Math.sin(Math.PI / 6)],
      [-rTet * Math.cos(Math.PI / 6), yBaseTet, rTet * Math.sin(Math.PI / 6)],
      [0, yTopTet, 0]
    ], [
      [0, 1, 2],
      [0, 2, 3],
      [2, 1, 3],
      [1, 0, 3]
    ], [
      { label: '정삼각형형',   root: 0, parents: { 1: 0, 2: 0, 3: 0 } },
      { label: '평행사변형형', root: 0, parents: { 1: 0, 2: 0, 3: 2 } }
    ]);

    const hb = 1.08;
    const yBasePyr = -0.88;
    const yTopPyr = 1.18;
    const pyramid4 = solidFinalizePolyhedron('사각뿔', [
      [-hb, yBasePyr, -hb],
      [ hb, yBasePyr, -hb],
      [ hb, yBasePyr,  hb],
      [-hb, yBasePyr,  hb],
      [  0, yTopPyr,    0]
    ], [
      [0, 1, 2, 3],
      [3, 2, 4],
      [2, 1, 4],
      [1, 0, 4],
      [0, 3, 4]
    ], [
      { label: '별 모양형', root: 0, parents: { 1: 0, 2: 0, 3: 0, 4: 0 } },
      { label: '연속 옆면형', root: 0, parents: { 1: 0, 2: 1, 3: 2, 4: 0 } }
    ]);

    const sPri = 2.05;
    const rPri = sPri / Math.sqrt(3);
    const hhPri = 1.08;
    const prism3 = solidFinalizePolyhedron('삼각기둥', [
      [0, -hhPri, -rPri],
      [rPri * Math.cos(Math.PI / 6), -hhPri, rPri * Math.sin(Math.PI / 6)],
      [-rPri * Math.cos(Math.PI / 6), -hhPri, rPri * Math.sin(Math.PI / 6)],
      [0,  hhPri, -rPri],
      [rPri * Math.cos(Math.PI / 6),  hhPri, rPri * Math.sin(Math.PI / 6)],
      [-rPri * Math.cos(Math.PI / 6),  hhPri, rPri * Math.sin(Math.PI / 6)]
    ], [
      [0, 1, 2],
      [3, 5, 4],
      [2, 1, 4, 5],
      [1, 0, 3, 4],
      [0, 2, 5, 3]
    ], [
      { label: '표준 전개도', root: 2, parents: { 3: 2, 4: 2, 0: 2, 1: 2 }, flattenToGround: true },
      { label: '밑면 기준형', root: 0, parents: { 2: 0, 3: 0, 4: 0, 1: 2 } }
    ]);

    return {
      cube,
      box,
      tetra,
      pyramid4,
      prism3,
      cylinder: { kind: 'rev', revType: 'cylinder', name: '원기둥', R: 0.92, H: 2.12, boundRadius: 1.55 },
      cone:     { kind: 'rev', revType: 'cone',     name: '원뿔',   R: 1.08, H: 2.10, boundRadius: 1.58 },
      sphere:   { kind: 'rev', revType: 'sphere',   name: '구',     R: 1.28, boundRadius: 1.55, noNet: true }
    };
  })();

  function solidNormalizeStateData(src) {
    const raw = (src && typeof src === 'object') ? src : {};
    const shapeId = (typeof raw.shapeId === 'string' && SOLID_SHAPES_CATALOG[raw.shapeId]) ? raw.shapeId : 'cube';
    const shape = SOLID_SHAPES_CATALOG[shapeId];
    let mode = raw.mode === 'net' ? 'net' : 'section';
    if (shape.noNet && mode === 'net') mode = 'section';

    const cutPoints = [];
    if (shape.kind === 'poly' && Array.isArray(raw.cutPoints)) {
      const edgeCnt = shape.edges.length;
      for (let i = 0; i < raw.cutPoints.length && cutPoints.length < 3; i++) {
        const cp = raw.cutPoints[i];
        if (!cp || typeof cp !== 'object') continue;
        const eIdx = Math.floor(Number(cp.edgeIdx));
        const tVal = Number(cp.t);
        if (Number.isInteger(eIdx) && eIdx >= 0 && eIdx < edgeCnt && isFinite(tVal)) {
          cutPoints.push({ edgeIdx: eIdx, t: solidClamp(tVal, 0, 1) });
        }
      }
    }

    const hvRaw = Math.floor(Number(raw.halfViewMode));
    const halfViewMode = (hvRaw === 1 || hvRaw === 2) ? hvRaw : 0;
    const revPreset = (raw.revPreset === 'horiz' || raw.revPreset === 'vert' || raw.revPreset === 'slant')
      ? raw.revPreset
      : 'slant';
    const patCount = (shape.kind === 'poly' && Array.isArray(shape.netPatterns)) ? shape.netPatterns.length : 1;
    const patRaw = Math.floor(Number(raw.netPatternIdx));

    return {
      v: 1,
      shapeId,
      mode,
      yaw: isFinite(Number(raw.yaw)) ? Number(raw.yaw) : -0.62,
      pitch: isFinite(Number(raw.pitch)) ? solidClamp(Number(raw.pitch), -1.53, 1.53) : 0.44,
      zoom: isFinite(Number(raw.zoom)) ? solidClamp(Number(raw.zoom), 0.65, 1.75) : 1.0,
      polyMagnet: raw.polyMagnet !== false,
      cutPoints,
      polySlideActive: Boolean(raw.polySlideActive),
      polySlideRatio: isFinite(Number(raw.polySlideRatio)) ? solidClamp(Number(raw.polySlideRatio), 0, 1) : 0.5,
      halfViewMode,
      showTrueShape: raw.showTrueShape !== false,
      revPreset,
      revPhi: isFinite(Number(raw.revPhi)) ? Number(raw.revPhi) : (32 * Math.PI) / 180,
      revD: isFinite(Number(raw.revD)) ? Number(raw.revD) : 0.0,
      unfold: isFinite(Number(raw.unfold)) ? solidClamp(Number(raw.unfold), 0, 1) : 0,
      netPatternIdx: (Number.isInteger(patRaw) && patRaw >= 0) ? (patRaw % Math.max(1, patCount)) : 0,
      showMatchVerts: Boolean(raw.showMatchVerts)
    };
  }

  function solidGetPalette(isLight, isMono, customCardBg) {
    if (isMono) {
      return {
        bg: '#f8fafc',
        cardBg: customCardBg || '#ffffff',
        edgeSolid: '#0f172a',
        edgeHidden: '#94a3b8',
        closedSolidFill: 'rgba(148, 163, 184, 0.22)',
        faceFillNet: '#cbd5e1',
        faceBackNet: '#e2e8f0',
        cutFill: 'rgba(71, 85, 105, 0.24)',
        cutStrokeSolid: '#0f172a',
        cutStrokeHidden: '#64748b',
        handleFill: '#0f172a',
        handleRing: '#ffffff',
        passiveRingStroke: 'rgba(51, 65, 85, 0.60)',
        passiveRingHole: '#f8fafc',
        ghostEdge: 'rgba(148, 163, 184, 0.34)',
        matchTop: '#1e293b',
        matchSeam: '#475569',
        matchBot: '#334155',
        matchColors: ['#0f172a', '#334155', '#475569', '#64748b', '#1e293b', '#52525b', '#3f3f46']
      };
    }
    if (isLight) {
      return {
        bg: '#f3f6fb',
        cardBg: customCardBg || '#ffffff',
        edgeSolid: '#0f172a',
        edgeHidden: '#94a3b8',
        closedSolidFill: 'rgba(224, 242, 254, 0.42)',
        faceFillNet: '#bae6fd',
        faceBackNet: '#e0f2fe',
        cutFill: 'rgba(14, 165, 233, 0.27)',
        cutStrokeSolid: '#0284c7',
        cutStrokeHidden: '#38bdf8',
        handleFill: '#0284c7',
        handleRing: '#ffffff',
        passiveRingStroke: 'rgba(2, 132, 199, 0.56)',
        passiveRingHole: '#f3f6fb',
        ghostEdge: 'rgba(148, 163, 184, 0.32)',
        matchTop: '#ef4444',
        matchSeam: '#2563eb',
        matchBot: '#10b981',
        matchColors: ['#ef4444', '#2563eb', '#10b981', '#f59e0b', '#8b5cf6', '#ec4899', '#06b6d4']
      };
    }
    return {
      bg: '#0f172a',
      cardBg: customCardBg || '#0f172a',
      edgeSolid: '#f1f5f9',
      edgeHidden: 'rgba(148, 163, 184, 0.52)',
      closedSolidFill: 'rgba(14, 116, 144, 0.26)',
      faceFillNet: '#0e7490',
      faceBackNet: '#164e63',
      cutFill: 'rgba(56, 189, 248, 0.27)',
      cutStrokeSolid: '#38bdf8',
      cutStrokeHidden: 'rgba(56, 189, 248, 0.55)',
      handleFill: '#38bdf8',
      handleRing: '#0f172a',
      passiveRingStroke: 'rgba(125, 211, 252, 0.62)',
      passiveRingHole: '#0f172a',
      ghostEdge: 'rgba(148, 163, 184, 0.22)',
      matchTop: '#f87171',
      matchSeam: '#60a5fa',
      matchBot: '#34d399',
      matchColors: ['#f87171', '#60a5fa', '#34d399', '#fbbf24', '#a78bfa', '#f472b6', '#22d3ee']
    };
  }

  function solidComputeSafeViewport(st, w, h, forCard) {
    if (forCard) {
      const pad = Math.min(w, h) * 0.068;
      return {
        left: pad,
        right: w - pad,
        top: pad,
        bottom: h - pad,
        width: Math.max(80, w - pad * 2),
        height: Math.max(80, h - pad * 2),
        cx: w * 0.5,
        cy: h * 0.5
      };
    }

    const sc = Math.min(1, Math.min(w / SOLID_LOGICAL_W, h / SOLID_LOGICAL_H));
    const shape = SOLID_SHAPES_CATALOG[st.shapeId] || SOLID_SHAPES_CATALOG.cube;
    const padL = (12 + 108 + 18) * sc;
    const hasTrueCard = st.mode === 'section' && st.showTrueShape &&
      (shape.kind === 'rev' || st.cutPoints.length >= 3);
    const padR = hasTrueCard ? (160 * sc) : (24 * sc);
    const hasTopGuide = st.mode === 'section' && shape.kind === 'poly' && st.cutPoints.length < 3;
    const padT = (hasTopGuide ? 50 : 20) * sc;
    const padB = (12 + 48 + 18) * sc;

    const safeW = Math.max(120, w - padL - padR);
    const safeH = Math.max(120, h - padT - padB);
    return {
      left: padL,
      right: w - padR,
      top: padT,
      bottom: h - padB,
      width: safeW,
      height: safeH,
      cx: padL + safeW * 0.5,
      cy: padT + safeH * 0.5
    };
  }

  function solidComputeUnfoldedPolyFaces(poly, patIdx, t) {
    const pat = poly.netPatterns[(patIdx || 0) % poly.netPatterns.length];
    const rootIdx = pat.root;
    const parents = pat.parents;
    const transforms = new Array(poly.faces.length).fill(null);

    if (pat.flattenToGround) {
      const rootFace = poly.faces[rootIdx];
      const targetN = [0, -1, 0];
      const cr = solidV3.cross(rootFace.normal, targetN);
      const crLen = solidV3.len(cr);
      const fullAng = Math.acos(solidClamp(solidV3.dot(rootFace.normal, targetN), -1, 1));
      const axis = crLen > 1e-6 ? solidV3.scale(cr, 1 / crLen) : [1, 0, 0];
      const pivot = rootFace.center;
      transforms[rootIdx] = (p) => solidRotateAroundAxis(p, pivot, axis, fullAng * t);
    } else {
      transforms[rootIdx] = (p) => [p[0], p[1], p[2]];
    }

    let progress = true;
    let guard = 0;
    while (progress && guard < 20) {
      progress = false;
      guard++;
      for (let cIdx = 0; cIdx < poly.faces.length; cIdx++) {
        if (transforms[cIdx] !== null) continue;
        const pIdx = parents[cIdx];
        if (pIdx === undefined || transforms[pIdx] === null) continue;

        const pFace = poly.faces[pIdx];
        const cFace = poly.faces[cIdx];
        const shared = cFace.verts.filter((v) => pFace.verts.includes(v));
        const pivot = poly.verts[shared[0]];

        const axis = solidV3.norm(solidV3.cross(cFace.normal, pFace.normal));
        const fullAngle = Math.acos(solidClamp(solidV3.dot(pFace.normal, cFace.normal), -1, 1));
        const parentTf = transforms[pIdx];

        transforms[cIdx] = (pt) => {
          const localRotated = solidRotateAroundAxis(pt, pivot, axis, fullAngle * t);
          return parentTf(localRotated);
        };
        progress = true;
      }
    }

    const outFaces = poly.faces.map((f, fIdx) => {
      const tf = transforms[fIdx] || ((p) => p);
      const pts = f.verts.map((vIdx) => tf(poly.verts[vIdx]));
      const info = solidComputeFaceNormalAndCenter(pts, [0, 1, 2]);
      let cx = 0, cy = 0, cz = 0;
      pts.forEach((p) => { cx += p[0]; cy += p[1]; cz += p[2]; });
      const m = pts.length;
      return {
        faceIdx: fIdx,
        origVerts: f.verts,
        pts,
        normal: info.normal,
        center: [cx / m, cy / m, cz / m]
      };
    });

    const vertGroups = new Map();
    outFaces.forEach((of) => {
      of.origVerts.forEach((origV, k) => {
        const pos = of.pts[k];
        if (!vertGroups.has(origV)) vertGroups.set(origV, []);
        const list = vertGroups.get(origV);
        const existing = list.find((item) => solidV3.dist(item, pos) < 0.03);
        if (!existing) list.push(pos);
      });
    });

    return { outFaces, vertGroups, pattern: pat };
  }

  function solidGetSplitVertexIds(poly, patIdx) {
    const sample = solidComputeUnfoldedPolyFaces(poly, patIdx, 1.0);
    const splitIds = [];
    sample.vertGroups.forEach((positions, origV) => {
      if (positions.length >= 2) splitIds.push(origV);
    });
    splitIds.sort((a, b) => a - b);
    return splitIds;
  }

  function solidBuildCylinderNetBoundPts(shape, t) {
    const R = shape.R;
    const hh = shape.H * 0.5;
    const tiltToFlat = -t * (Math.PI * 0.5);
    const tiltPoint = (p) => solidRotateAroundAxis(p, [0, 0, 0], [1, 0, 0], tiltToFlat);
    const kappa = (1 - t) / R;
    const sidePoint = (s, y) => {
      const x = kappa > 1e-4 ? Math.sin(kappa * s) / kappa : s;
      const z = kappa > 1e-4 ? -R + (1 - Math.cos(kappa * s)) / kappa : -R;
      return tiltPoint([x, y, z]);
    };
    const allPts = [];
    const N_CAP = 48;
    for (let i = 0; i < N_CAP; i++) {
      const ang = (i / N_CAP) * Math.PI * 2;
      const cx = Math.sin(ang) * R;
      const cz = -Math.cos(ang) * R;
      allPts.push(tiltPoint(solidRotateAroundAxis([cx, hh, cz], [0, hh, -R], [1, 0, 0], -t * Math.PI * 0.5)));
      allPts.push(tiltPoint(solidRotateAroundAxis([cx, -hh, cz], [0, -hh, -R], [1, 0, 0], t * Math.PI * 0.5)));
    }
    const N_STRIP = 48;
    const halfArc = Math.PI * R;
    for (let i = 0; i <= N_STRIP; i++) {
      const s = -halfArc + (2 * halfArc * i) / N_STRIP;
      allPts.push(sidePoint(s, -hh), sidePoint(s, hh));
    }
    return allPts;
  }

  function solidBuildConeNetBoundPts(shape, t) {
    const R = shape.R;
    const H = shape.H;
    const L = Math.hypot(R, H);
    const yBot = -H * 0.45;
    const gamma0 = Math.asin(R / L);
    const gamma = (1 - t) * gamma0 + t * (Math.PI * 0.5);
    const sinG = Math.sin(gamma);
    const cosG = Math.cos(gamma);
    const Phi = (2 * Math.PI * R) / (L * sinG);
    const T0 = [0, yBot, -R];
    const theta0 = Math.atan2(H, R);
    const localAngle = Math.PI * 0.5 - gamma;
    const wantedAngle = (1 - t) * theta0 + t * Math.PI;
    const deltaRotX = wantedAngle - localAngle;
    const ca = Math.cos(deltaRotX);
    const sa = Math.sin(deltaRotX);

    function coneSidePoint(u, psi) {
      const rLocal = u * L * sinG;
      const yLocal = -u * L * cosG;
      const xLocal = Math.sin(psi) * rLocal;
      const zLocal = -Math.cos(psi) * rLocal;
      const relY = yLocal - (-L * cosG);
      const relZ = zLocal - (-L * sinG);
      return [
        xLocal,
        T0[1] + relZ * sa + relY * ca,
        T0[2] + relZ * ca - relY * sa
      ];
    }

    const allPts = [coneSidePoint(0, 0)];
    const N_SEC = 48;
    for (let i = 0; i <= N_SEC; i++) {
      const psi = -Phi * 0.5 + (Phi * i) / N_SEC;
      allPts.push(coneSidePoint(1, psi));
    }
    const N_CAP = 48;
    for (let i = 0; i < N_CAP; i++) {
      const ang = (i / N_CAP) * Math.PI * 2;
      allPts.push([Math.sin(ang) * R, yBot, -Math.cos(ang) * R]);
    }
    return allPts;
  }

  function solidMakeCamera(st, w, h, forCard) {
    const cy = Math.cos(st.yaw);
    const sy = Math.sin(st.yaw);
    const cp = Math.cos(st.pitch);
    const sp = Math.sin(st.pitch);

    function toCam(p) {
      const x1 = p[0] * cy + p[2] * sy;
      const z1 = -p[0] * sy + p[2] * cy;
      const y2 = p[1] * cp - z1 * sp;
      const z2 = p[1] * sp + z1 * cp;
      return [x1, y2, z2];
    }

    const safe = solidComputeSafeViewport(st, w, h, Boolean(forCard));
    const shape = SOLID_SHAPES_CATALOG[st.shapeId] || SOLID_SHAPES_CATALOG.cube;
    const closedBoundR = shape.boundRadius || 1.65;
    let baseScale = ((Math.min(safe.width, safe.height) * 0.44) / closedBoundR) * st.zoom;
    let camMidX = 0;
    let camMidY = 0;

    if (st.mode === 'net') {
      let pts3 = [];
      if (shape.kind === 'poly') {
        const netData = solidComputeUnfoldedPolyFaces(shape, st.netPatternIdx, st.unfold);
        netData.outFaces.forEach((of) => of.pts.forEach((p) => pts3.push(p)));
      } else if (shape.revType === 'cylinder') {
        pts3 = solidBuildCylinderNetBoundPts(shape, st.unfold);
      } else if (shape.revType === 'cone') {
        pts3 = solidBuildConeNetBoundPts(shape, st.unfold);
      }

      if (pts3.length > 0) {
        let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
        for (let i = 0; i < pts3.length; i++) {
          const c = toCam(pts3[i]);
          if (c[0] < minX) minX = c[0];
          if (c[0] > maxX) maxX = c[0];
          if (c[1] < minY) minY = c[1];
          if (c[1] > maxY) maxY = c[1];
        }
        camMidX = (minX + maxX) * 0.5;
        camMidY = (minY + maxY) * 0.5;
        const spanX = Math.max(0.2, maxX - minX);
        const spanY = Math.max(0.2, maxY - minY);
        const innerPad = st.showMatchVerts ? 24 : 16;
        const availW = Math.max(60, safe.width - innerPad * 2);
        const availH = Math.max(60, safe.height - innerPad * 2);
        const fitScale = Math.min(availW / spanX, availH / spanY);
        baseScale = Math.min(baseScale, fitScale);
      }
    } else if (shape.kind === 'rev' && !forCard) {
      const armBound = 1.54;
      const maxAllowed = (Math.min(safe.width, safe.height) * 0.45) / armBound;
      if (st.zoom <= 1.01) {
        baseScale = Math.min(baseScale, maxAllowed);
      }
    }

    function project(p) {
      const c = toCam(p);
      return {
        x: safe.cx + (c[0] - camMidX) * baseScale,
        y: safe.cy - (c[1] - camMidY) * baseScale,
        z: c[2],
        cam: c
      };
    }

    return {
      toCam,
      vecToCam: toCam,
      project,
      scale: baseScale,
      cx: safe.cx,
      cy: safe.cy,
      camMidX,
      camMidY,
      safe
    };
  }

  function solidGetPolyCutPoint3D(poly, cp) {
    const e = poly.edges[cp.edgeIdx];
    if (!e) return [0, 0, 0];
    return solidV3.lerp(poly.verts[e.v0], poly.verts[e.v1], cp.t);
  }

  // [필수 패치 1-A] 다면체 평행 밀기: 전체 유효 투영 구간 [effMin, effMax] 1:1 매핑으로 허공 증발 0% & 양끝 전 구간 도달!
  function solidComputePolyCutPlane(poly, st) {
    if (!st.cutPoints || st.cutPoints.length < 3) return null;
    const p0 = solidGetPolyCutPoint3D(poly, st.cutPoints[0]);
    const p1 = solidGetPolyCutPoint3D(poly, st.cutPoints[1]);
    const p2 = solidGetPolyCutPoint3D(poly, st.cutPoints[2]);
    const rawCross = solidV3.cross(solidV3.sub(p1, p0), solidV3.sub(p2, p0));
    const area2 = solidV3.len(rawCross);
    if (area2 < 1e-4) return { collinear: true };

    let n = solidV3.scale(rawCross, 1 / area2);
    if (n[1] < -1e-4 || (Math.abs(n[1]) <= 1e-4 && n[2] < 0)) {
      n = solidV3.scale(n, -1);
    }

    let minProj = Infinity, maxProj = -Infinity;
    for (let i = 0; i < poly.verts.length; i++) {
      const pr = solidV3.dot(n, poly.verts[i]);
      if (pr < minProj) minProj = pr;
      if (pr > maxProj) maxProj = pr;
    }
    const span = Math.max(0.08, maxProj - minProj);
    const effMin = minProj + span * 0.015;
    const effMax = maxProj - span * 0.015;
    const effSpan = Math.max(1e-4, effMax - effMin);

    const baseD = solidV3.dot(n, p0);
    const baseRatio = solidClamp((baseD - effMin) / effSpan, 0, 1);
    const d = st.polySlideActive
      ? (effMin + solidClamp(st.polySlideRatio, 0, 1) * effSpan)
      : solidClamp(baseD, minProj + 1e-4, maxProj - 1e-4);

    return { n, d, baseD, baseRatio, effMin, effMax, minProj, maxProj };
  }

  function solidAddUniquePt(arr, pt) {
    for (let i = 0; i < arr.length; i++) {
      if (solidV3.dist(arr[i], pt) < 1e-4) return;
    }
    arr.push(pt);
  }

  function solidClipPolygonHalfSpace(polyPts, n, d, keepSign) {
    if (!polyPts || polyPts.length === 0) return [];
    const out = [];
    const EPS = 1e-6;
    const evalDist = (p) => keepSign * (solidV3.dot(n, p) - d);

    for (let i = 0; i < polyPts.length; i++) {
      const cur = polyPts[i];
      const nxt = polyPts[(i + 1) % polyPts.length];
      const dc = evalDist(cur);
      const dn = evalDist(nxt);
      const curIn = dc <= EPS;
      const nxtIn = dn <= EPS;

      if (curIn && nxtIn) {
        out.push(nxt);
      } else if (curIn && !nxtIn) {
        const t = dc / (dc - dn);
        out.push(solidV3.lerp(cur, nxt, solidClamp(t, 0, 1)));
      } else if (!curIn && nxtIn) {
        const t = dc / (dc - dn);
        out.push(solidV3.lerp(cur, nxt, solidClamp(t, 0, 1)));
        out.push(nxt);
      }
    }
    const cleaned = [];
    for (let i = 0; i < out.length; i++) {
      if (cleaned.length === 0 || solidV3.dist(cleaned[cleaned.length - 1], out[i]) > 1e-4) {
        cleaned.push(out[i]);
      }
    }
    if (cleaned.length >= 2 && solidV3.dist(cleaned[0], cleaned[cleaned.length - 1]) <= 1e-4) {
      cleaned.pop();
    }
    return cleaned.length >= 3 ? cleaned : [];
  }

  function solidClassify2DPolygonName(pts2D) {
    const m = pts2D.length;
    if (m < 3) return '-';
    const lens = [];
    const dirs = [];
    for (let i = 0; i < m; i++) {
      const a = pts2D[i];
      const b = pts2D[(i + 1) % m];
      const dx = b[0] - a[0];
      const dy = b[1] - a[1];
      const l = Math.hypot(dx, dy);
      lens.push(l);
      dirs.push(l > 1e-6 ? [dx / l, dy / l] : [1, 0]);
    }

    const avgLen = lens.reduce((s, v) => s + v, 0) / m;
    const eqTol = avgLen * 0.028;
    const angTol = 0.032;

    const allSidesEqual = lens.every((l) => Math.abs(l - avgLen) <= eqTol);
    const interiorCos = [];
    for (let i = 0; i < m; i++) {
      const prevD = dirs[(i + m - 1) % m];
      const curD = dirs[i];
      interiorCos.push(-(prevD[0] * curD[0] + prevD[1] * curD[1]));
    }
    const targetRegularCos = Math.cos(((m - 2) * Math.PI) / m);
    const allAnglesEqual = interiorCos.every((c) => Math.abs(c - targetRegularCos) <= angTol);

    if (m === 3) {
      if (allSidesEqual) return '정삼각형';
      const hasRight = interiorCos.some((c) => Math.abs(c) <= angTol);
      const iso = Math.abs(lens[0] - lens[1]) <= eqTol ||
                  Math.abs(lens[1] - lens[2]) <= eqTol ||
                  Math.abs(lens[2] - lens[0]) <= eqTol;
      if (hasRight && iso) return '직각이등변삼각형';
      if (hasRight) return '직각삼각형';
      if (iso) return '이등변삼각형';
      return '삼각형';
    }

    if (m === 4) {
      const allRight = interiorCos.every((c) => Math.abs(c) <= angTol);
      if (allSidesEqual && allRight) return '정사각형';
      if (allRight) return '직사각형';
      if (allSidesEqual) return '마름모';

      const p02 = Math.abs(dirs[0][0] * dirs[2][1] - dirs[0][1] * dirs[2][0]) <= angTol;
      const p13 = Math.abs(dirs[1][0] * dirs[3][1] - dirs[1][1] * dirs[3][0]) <= angTol;
      if (p02 && p13) return '평행사변형';
      if (p02 || p13) {
        const legEqual = p02
          ? Math.abs(lens[1] - lens[3]) <= eqTol
          : Math.abs(lens[0] - lens[2]) <= eqTol;
        return legEqual ? '등변사다리꼴' : '사다리꼴';
      }
      return '사각형';
    }

    if (m === 5) return (allSidesEqual && allAnglesEqual) ? '정오각형' : '오각형';
    if (m === 6) return (allSidesEqual && allAnglesEqual) ? '정육각형' : '육각형';
    return `${m}각형`;
  }

  function solidComputePolyCrossSection(poly, plane) {
    if (!plane || plane.collinear) return null;
    const { n, d } = plane;
    const EPS = 1e-5;
    const rawPts = [];

    poly.faces.forEach((f) => {
      const hitPts = [];
      const fv = f.verts;
      for (let i = 0; i < fv.length; i++) {
        const a = poly.verts[fv[i]];
        const b = poly.verts[fv[(i + 1) % fv.length]];
        const da = solidV3.dot(n, a) - d;
        const db = solidV3.dot(n, b) - d;
        if (Math.abs(da) <= EPS && Math.abs(db) <= EPS) {
          solidAddUniquePt(hitPts, a);
          solidAddUniquePt(hitPts, b);
        } else if (Math.abs(da) <= EPS) {
          solidAddUniquePt(hitPts, a);
        } else if (Math.abs(db) <= EPS) {
          solidAddUniquePt(hitPts, b);
        } else if ((da < 0 && db > 0) || (da > 0 && db < 0)) {
          const t = da / (da - db);
          solidAddUniquePt(hitPts, solidV3.lerp(a, b, t));
        }
      }
      hitPts.forEach((p) => solidAddUniquePt(rawPts, p));
    });

    if (rawPts.length < 3) return null;

    let cx = 0, cy = 0, cz = 0;
    rawPts.forEach((p) => { cx += p[0]; cy += p[1]; cz += p[2]; });
    const center = [cx / rawPts.length, cy / rawPts.length, cz / rawPts.length];

    const refUp = Math.abs(n[1]) < 0.92 ? [0, 1, 0] : [0, 0, -1];
    const uBasis = solidV3.norm(solidV3.cross(refUp, n));
    const vBasis = solidV3.norm(solidV3.cross(n, uBasis));

    const sorted = rawPts.map((p) => {
      const rel = solidV3.sub(p, center);
      const u = solidV3.dot(rel, uBasis);
      const v = solidV3.dot(rel, vBasis);
      return { p, u, v, ang: Math.atan2(v, u) };
    }).sort((a, b) => a.ang - b.ang);

    const poly3D = sorted.map((s) => s.p);
    const poly2D = sorted.map((s) => [s.u, s.v]);

    const segFaces = [];
    for (let i = 0; i < poly3D.length; i++) {
      const a = poly3D[i];
      const b = poly3D[(i + 1) % poly3D.length];
      const mid = solidV3.lerp(a, b, 0.5);
      let bestFace = -1;
      let bestDist = Infinity;
      poly.faces.forEach((f, fIdx) => {
        const distToFacePlane = Math.abs(solidV3.dot(f.normal, solidV3.sub(mid, f.center)));
        if (distToFacePlane < bestDist) {
          bestDist = distToFacePlane;
          bestFace = fIdx;
        }
      });
      segFaces.push(bestFace);
    }

    const shapeName = solidClassify2DPolygonName(poly2D);
    return { poly3D, poly2D, center, segFaces, shapeName };
  }

  // [필수 패치 1-B] 회전체(특히 비대칭 원뿔!)의 정확한 법선 방향 투영 구간 [effMin, effMax] 산출 -> 상단 허공 증발 0%
  function solidGetRevProjBounds(shape, n) {
    let minP = -1;
    let maxP = 1;
    if (shape.revType === 'cylinder') {
      const ext = Math.abs(n[0]) * shape.R + Math.abs(n[1]) * (shape.H * 0.5);
      minP = -ext;
      maxP = ext;
    } else if (shape.revType === 'cone') {
      const yApex = shape.H * 0.55;
      const yBot = -shape.H * 0.45;
      const pApex = n[1] * yApex;
      const pBotMin = n[1] * yBot - Math.abs(n[0]) * shape.R;
      const pBotMax = n[1] * yBot + Math.abs(n[0]) * shape.R;
      minP = Math.min(pApex, pBotMin);
      maxP = Math.max(pApex, pBotMax);
    } else {
      minP = -shape.R;
      maxP = shape.R;
    }
    const span = Math.max(0.1, maxP - minP);
    const margin = span * 0.032;
    return {
      minP,
      maxP,
      effMin: minP + margin,
      effMax: maxP - margin
    };
  }

  function solidGetRevCutPlane(shape, st) {
    const c = Math.cos(st.revPhi);
    const s = Math.sin(st.revPhi);
    const tDir = [c, s, 0];
    const n = [-s, c, 0];
    const bounds = solidGetRevProjBounds(shape, n);
    const d = solidClamp(st.revD, bounds.effMin, bounds.effMax);
    const arm = 1.48;
    const centerOnLine = solidV3.scale(n, d);
    const h1 = solidV3.sub(centerOnLine, solidV3.scale(tDir, arm));
    const h2 = solidV3.add(centerOnLine, solidV3.scale(tDir, arm));
    return { n, d, tDir, bounds, h1, h2, centerOnLine };
  }

  function solidBuildRevolutionSurfacePolys(shape) {
    if (shape._cachedSurfPolys) return shape._cachedSurfPolys;
    const polys = [];
    const N_SEG = 96;

    if (shape.revType === 'cylinder') {
      const R = shape.R;
      const hh = shape.H * 0.5;
      const topCap = [];
      const botCap = [];
      for (let i = 0; i < N_SEG; i++) {
        const a0 = (i / N_SEG) * Math.PI * 2;
        const a1 = ((i + 1) / N_SEG) * Math.PI * 2;
        const c0 = Math.cos(a0) * R, s0 = Math.sin(a0) * R;
        const c1 = Math.cos(a1) * R, s1 = Math.sin(a1) * R;
        polys.push({
          pts: [[c0, -hh, s0], [c0, hh, s0], [c1, hh, s1], [c1, -hh, s1]],
          isSide: true
        });
        topCap.push([c0, hh, s0]);
        botCap.unshift([c0, -hh, s0]);
      }
      polys.push({ pts: topCap, isCap: true });
      polys.push({ pts: botCap, isCap: true });
    } else if (shape.revType === 'cone') {
      const R = shape.R;
      const yBot = -shape.H * 0.45;
      const yApex = shape.H * 0.55;
      const apex = [0, yApex, 0];
      const botCap = [];
      for (let i = 0; i < N_SEG; i++) {
        const a0 = (i / N_SEG) * Math.PI * 2;
        const a1 = ((i + 1) / N_SEG) * Math.PI * 2;
        const c0 = Math.cos(a0) * R, s0 = Math.sin(a0) * R;
        const c1 = Math.cos(a1) * R, s1 = Math.sin(a1) * R;
        polys.push({
          pts: [[c0, yBot, s0], apex, [c1, yBot, s1]],
          isSide: true
        });
        botCap.unshift([c0, yBot, s0]);
      }
      polys.push({ pts: botCap, isCap: true });
    } else if (shape.revType === 'sphere') {
      const R = shape.R;
      const N_LAT = 44;
      const N_LON = 72;
      for (let i = 0; i < N_LAT; i++) {
        const th0 = -Math.PI * 0.5 + (i / N_LAT) * Math.PI;
        const th1 = -Math.PI * 0.5 + ((i + 1) / N_LAT) * Math.PI;
        const y0 = Math.sin(th0) * R, r0 = Math.cos(th0) * R;
        const y1 = Math.sin(th1) * R, r1 = Math.cos(th1) * R;
        for (let j = 0; j < N_LON; j++) {
          const ph0 = (j / N_LON) * Math.PI * 2;
          const ph1 = ((j + 1) / N_LON) * Math.PI * 2;
          const p00 = [Math.cos(ph0) * r0, y0, Math.sin(ph0) * r0];
          const p10 = [Math.cos(ph1) * r0, y0, Math.sin(ph1) * r0];
          const p11 = [Math.cos(ph1) * r1, y1, Math.sin(ph1) * r1];
          const p01 = [Math.cos(ph0) * r1, y1, Math.sin(ph0) * r1];
          if (i === 0) {
            polys.push({ pts: [p00, p01, p11], isSide: true });
          } else if (i === N_LAT - 1) {
            polys.push({ pts: [p00, p01, p10], isSide: true });
          } else {
            polys.push({ pts: [p00, p01, p11, p10], isSide: true });
          }
        }
      }
    }
    shape._cachedSurfPolys = polys;
    return polys;
  }

  function solidEvalRevSurfaceNormal(shape, p) {
    if (shape.revType === 'sphere') return solidV3.norm(p);
    if (shape.revType === 'cylinder') {
      const hh = shape.H * 0.5;
      if (Math.abs(p[1] - hh) < 1e-3 && Math.hypot(p[0], p[2]) < shape.R - 1e-3) return [0, 1, 0];
      if (Math.abs(p[1] + hh) < 1e-3 && Math.hypot(p[0], p[2]) < shape.R - 1e-3) return [0, -1, 0];
      return solidV3.norm([p[0], 0, p[2]]);
    }
    if (shape.revType === 'cone') {
      const yBot = -shape.H * 0.45;
      if (Math.abs(p[1] - yBot) < 1e-3 && Math.hypot(p[0], p[2]) < shape.R - 1e-3) return [0, -1, 0];
      const rHoriz = Math.hypot(p[0], p[2]);
      if (rHoriz < 1e-5) return [0, 1, 0];
      return solidV3.norm([(p[0] / rHoriz) * shape.H, shape.R, (p[2] / rHoriz) * shape.H]);
    }
    return [0, 1, 0];
  }

  function solidClassifyRevSectionName(shape, plane) {
    if (shape.revType === 'sphere') return '원';
    const { n, d } = plane;
    const acuteDeg = (Math.asin(Math.min(1, Math.abs(n[0]))) * 180) / Math.PI;

    if (shape.revType === 'cylinder') {
      if (acuteDeg <= 1.2) return '원';
      if (acuteDeg >= 88.8) {
        const chordW = 2 * Math.sqrt(Math.max(0, shape.R * shape.R - d * d));
        return Math.abs(chordW - shape.H) <= 0.04 ? '정사각형' : '직사각형';
      }
      const hh = shape.H * 0.5;
      const xTop = (d - n[1] * hh) / n[0];
      const xBot = (d + n[1] * hh) / n[0];
      const hitsCap = Math.abs(xTop) < shape.R - 1e-3 || Math.abs(xBot) < shape.R - 1e-3;
      return hitsCap ? '잘린 타원' : '타원';
    }

    if (shape.revType === 'cone') {
      if (acuteDeg <= 1.2) return '원';
      const yApex = shape.H * 0.55;
      const yBot = -shape.H * 0.45;
      const passesApex = Math.abs(n[1] * yApex - d) <= 0.032;
      if (acuteDeg >= 88.8 && Math.abs(d) <= 0.032) return '이등변삼각형';
      const genAngleDeg = (Math.atan2(shape.H, shape.R) * 180) / Math.PI;
      if (passesApex && acuteDeg > genAngleDeg) return '이등변삼각형';
      if (Math.abs(acuteDeg - genAngleDeg) <= 1.8) return '포물선 단면';
      if (acuteDeg > genAngleDeg + 1.8) return '쌍곡선 단면';

      const xBot = (d - n[1] * yBot) / (Math.abs(n[0]) > 1e-5 ? n[0] : 1e-5);
      return Math.abs(xBot) < shape.R - 1e-3 ? '잘린 타원' : '타원';
    }
    return '단면';
  }

  function solidComputeRevCrossSection(shape, plane) {
    const surfPolys = solidBuildRevolutionSurfacePolys(shape);
    const { n, d } = plane;
    const EPS = 1e-5;
    const allPts = [];

    for (let k = 0; k < surfPolys.length; k++) {
      const pts = surfPolys[k].pts;
      const hits = [];
      for (let i = 0; i < pts.length; i++) {
        const a = pts[i];
        const b = pts[(i + 1) % pts.length];
        const da = solidV3.dot(n, a) - d;
        const db = solidV3.dot(n, b) - d;
        if (Math.abs(da) <= EPS) solidAddUniquePt(hits, a);
        if (Math.abs(db) <= EPS) solidAddUniquePt(hits, b);
        if ((da < -EPS && db > EPS) || (da > EPS && db < -EPS)) {
          const t = da / (da - db);
          solidAddUniquePt(hits, solidV3.lerp(a, b, t));
        }
      }
      if (hits.length >= 2) {
        solidAddUniquePt(allPts, hits[0]);
        solidAddUniquePt(allPts, hits[1]);
      }
    }

    if (allPts.length < 3) return null;

    let cx = 0, cy = 0, cz = 0;
    allPts.forEach((p) => { cx += p[0]; cy += p[1]; cz += p[2]; });
    const center = [cx / allPts.length, cy / allPts.length, cz / allPts.length];

    const uBasis = [0, 0, 1];
    let vBasis = solidV3.norm(solidV3.cross(uBasis, n));
    if (vBasis[1] < -1e-5 || (Math.abs(vBasis[1]) <= 1e-5 && vBasis[0] < 0)) {
      vBasis = solidV3.scale(vBasis, -1);
    }

    const sorted = allPts.map((p) => {
      const rel = solidV3.sub(p, center);
      const u = solidV3.dot(rel, uBasis);
      const v = solidV3.dot(rel, vBasis);
      return { p, u, v, ang: Math.atan2(v, u) };
    }).sort((a, b) => a.ang - b.ang);

    const poly3D = sorted.map((s) => s.p);
    const poly2D = sorted.map((s) => [s.u, s.v]);

    const segNormals = [];
    for (let i = 0; i < poly3D.length; i++) {
      const mid = solidV3.lerp(poly3D[i], poly3D[(i + 1) % poly3D.length], 0.5);
      segNormals.push(solidEvalRevSurfaceNormal(shape, mid));
    }

    const shapeName = solidClassifyRevSectionName(shape, plane);
    return { poly3D, poly2D, center, segNormals, shapeName };
  }

  // --- 2D 벡터 드로잉 프리미티브 ---
  function solidDrawSegment(ctx, a, b, color, lw, dash) {
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.strokeStyle = color;
    ctx.lineWidth = lw;
    ctx.lineCap = 'round';
    if (dash) ctx.setLineDash(dash);
    ctx.stroke();
    ctx.restore();
  }

  function solidFillPolygon2D(ctx, pts, fillStyle) {
    if (!pts || pts.length < 3) return;
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
    ctx.closePath();
    ctx.fillStyle = fillStyle;
    ctx.fill();
    ctx.restore();
  }

  function solidFillOpaquePatch2D(ctx, pts, fillCol) {
    if (!pts || pts.length < 3) return;
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
    ctx.closePath();
    ctx.fillStyle = fillCol;
    ctx.fill();
    ctx.strokeStyle = fillCol;
    ctx.lineWidth = 0.9;
    ctx.lineJoin = 'round';
    ctx.stroke();
    ctx.restore();
  }

  function solidStrokeClosed2D(ctx, pts, color, lw) {
    if (!pts || pts.length < 2) return;
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
    ctx.closePath();
    ctx.strokeStyle = color;
    ctx.lineWidth = lw;
    ctx.lineJoin = 'round';
    ctx.stroke();
    ctx.restore();
  }

  function solidDrawMiniTag(ctx, x, y, text) {
    ctx.save();
    ctx.font = '800 11px "Pretendard", -apple-system, sans-serif';
    const tw = ctx.measureText(text).width;
    const bw = tw + 12;
    const bh = 20;
    const bx = x - bw * 0.5;
    const by = y - bh * 0.5;
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    if (typeof ctx.roundRect === 'function') {
      ctx.roundRect(bx, by, bw, bh, 6);
    } else {
      ctx.rect(bx, by, bw, bh);
    }
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, x, y + 0.5);
    ctx.restore();
  }

  function solidComputeConvexHull2D(pts) {
    if (!pts || pts.length < 3) return pts || [];
    const sorted = pts.slice().sort((a, b) => (a.x !== b.x ? a.x - b.x : a.y - b.y));
    const cross2 = (o, a, b) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
    const lower = [];
    for (let i = 0; i < sorted.length; i++) {
      while (lower.length >= 2 && cross2(lower[lower.length - 2], lower[lower.length - 1], sorted[i]) <= 0) {
        lower.pop();
      }
      lower.push(sorted[i]);
    }
    const upper = [];
    for (let i = sorted.length - 1; i >= 0; i--) {
      while (upper.length >= 2 && cross2(upper[upper.length - 2], upper[upper.length - 1], sorted[i]) <= 0) {
        upper.pop();
      }
      upper.push(sorted[i]);
    }
    upper.pop();
    lower.pop();
    return lower.concat(upper);
  }

  function solidDrawClassifiedLoop(ctx, projPts, normals, cam, wantFront, color, lw, dash) {
    const n = projPts.length;
    const flags = [];
    for (let i = 0; i < n; i++) {
      const isFront = cam.vecToCam(normals[i])[2] > -1e-4;
      flags.push(wantFront ? isFront : !isFront);
    }

    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = lw;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (dash) ctx.setLineDash(dash);

    let inPath = false;
    for (let i = 0; i < n; i++) {
      if (flags[i]) {
        const a = projPts[i];
        const b = projPts[(i + 1) % n];
        if (!inPath) {
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          inPath = true;
        }
        ctx.lineTo(b.x, b.y);
      } else if (inPath) {
        ctx.stroke();
        inPath = false;
      }
    }
    if (inPath) ctx.stroke();
    ctx.restore();
  }

  function solidDrawRevolutionContours(ctx, cam, pal, shape, st, plane, keepSign) {
    const N = 96;
    const evalSigned = (p) => keepSign * (solidV3.dot(plane.n, p) - plane.d);

    function strokeSampledCurve(pts3, isVisibleFn, isClosed) {
      const count = isClosed ? pts3.length : pts3.length - 1;
      const subSegs = [];
      for (let i = 0; i < count; i++) {
        const a3 = pts3[i];
        const b3 = pts3[(i + 1) % pts3.length];
        if (keepSign === 0) {
          subSegs.push({ a: a3, b: b3, kept: true });
        } else {
          const da = evalSigned(a3);
          const db = evalSigned(b3);
          const EPS = 1e-5;
          if (da <= EPS && db <= EPS) {
            subSegs.push({ a: a3, b: b3, kept: true });
          } else if (da >= -EPS && db >= -EPS) {
            subSegs.push({ a: a3, b: b3, kept: false });
          } else {
            const t = da / (da - db);
            const m3 = solidV3.lerp(a3, b3, solidClamp(t, 0, 1));
            if (da < 0) {
              subSegs.push({ a: a3, b: m3, kept: true });
              subSegs.push({ a: m3, b: b3, kept: false });
            } else {
              subSegs.push({ a: a3, b: m3, kept: false });
              subSegs.push({ a: m3, b: b3, kept: true });
            }
          }
        }
      }

      for (let pass = 0; pass < 2; pass++) {
        for (let i = 0; i < subSegs.length; i++) {
          const sg = subSegs[i];
          const mid = solidV3.lerp(sg.a, sg.b, 0.5);
          const vis = isVisibleFn(mid);
          if (pass === 0) {
            if (!sg.kept) {
              solidDrawSegment(ctx, cam.project(sg.a), cam.project(sg.b), pal.ghostEdge, 1.1, [3, 4]);
            } else if (!vis) {
              solidDrawSegment(ctx, cam.project(sg.a), cam.project(sg.b), pal.edgeHidden, 1.6, [5, 5]);
            }
          } else if (sg.kept && vis) {
            solidDrawSegment(ctx, cam.project(sg.a), cam.project(sg.b), pal.edgeSolid, 2.2, null);
          }
        }
      }
    }

    if (shape.revType === 'cylinder') {
      const R = shape.R;
      const hh = shape.H * 0.5;
      const topRing = [], botRing = [];
      for (let i = 0; i < N; i++) {
        const ang = (i / N) * Math.PI * 2;
        const x = Math.cos(ang) * R, z = Math.sin(ang) * R;
        topRing.push([x, hh, z]);
        botRing.push([x, -hh, z]);
      }
      const topVis = cam.vecToCam([0, 1, 0])[2] > 0;
      const botVis = cam.vecToCam([0, -1, 0])[2] > 0;

      strokeSampledCurve(topRing, (m) => topVis || cam.vecToCam([m[0], 0, m[2]])[2] > 0, true);
      strokeSampledCurve(botRing, (m) => botVis || cam.vecToCam([m[0], 0, m[2]])[2] > 0, true);

      [st.yaw, st.yaw + Math.PI].forEach((ang) => {
        const x = Math.cos(ang) * R, z = Math.sin(ang) * R;
        const linePts = [];
        for (let k = 0; k <= 24; k++) {
          linePts.push([x, -hh + (shape.H * k) / 24, z]);
        }
        strokeSampledCurve(linePts, () => true, false);
      });
    } else if (shape.revType === 'cone') {
      const R = shape.R;
      const yBot = -shape.H * 0.45;
      const yApex = shape.H * 0.55;
      const apex = [0, yApex, 0];
      const botRing = [];
      for (let i = 0; i < N; i++) {
        const ang = (i / N) * Math.PI * 2;
        botRing.push([Math.cos(ang) * R, yBot, Math.sin(ang) * R]);
      }
      const botVis = cam.vecToCam([0, -1, 0])[2] > 0;
      strokeSampledCurve(botRing, (m) => botVis || cam.vecToCam(solidEvalRevSurfaceNormal(shape, m))[2] > 0, true);

      const vw = [-Math.sin(st.yaw) * Math.cos(st.pitch), Math.sin(st.pitch), Math.cos(st.yaw) * Math.cos(st.pitch)];
      const A = shape.H * vw[0];
      const B = shape.H * vw[2];
      const C = -shape.R * vw[1];
      const denom = Math.hypot(A, B);
      if (denom > 1e-5 && Math.abs(C / denom) <= 1.0) {
        const base2 = Math.atan2(B, A);
        const delta = Math.acos(solidClamp(C / denom, -1, 1));
        [base2 + delta, base2 - delta].forEach((phi) => {
          const bx = Math.cos(phi) * R, bz = Math.sin(phi) * R;
          const genPts = [];
          for (let k = 0; k <= 24; k++) {
            genPts.push(solidV3.lerp([bx, yBot, bz], apex, k / 24));
          }
          strokeSampledCurve(genPts, () => true, false);
        });
      }
    } else if (shape.revType === 'sphere') {
      const R = shape.R;
      const eqRing = [];
      for (let i = 0; i < N; i++) {
        const ang = (i / N) * Math.PI * 2;
        eqRing.push([Math.cos(ang) * R, 0, Math.sin(ang) * R]);
      }
      strokeSampledCurve(eqRing, (m) => cam.vecToCam(m)[2] > 0, true);

      const cy = Math.cos(st.yaw), sy = Math.sin(st.yaw);
      const cp = Math.cos(st.pitch), sp = Math.sin(st.pitch);
      const camRight = [cy, 0, sy];
      const camUp = [sy * sp, cp, -cy * sp];
      const silRing = [];
      for (let i = 0; i < N; i++) {
        const ang = (i / N) * Math.PI * 2;
        silRing.push(solidV3.add(solidV3.scale(camRight, Math.cos(ang) * R), solidV3.scale(camUp, Math.sin(ang) * R)));
      }
      strokeSampledCurve(silRing, () => true, true);
    }
  }

  function solidRenderClippedHalfPolyhedron(ctx, cam, pal, poly, plane, section, keepSign) {
    const clippedFaces = [];
    poly.faces.forEach((f) => {
      const origPts = f.verts.map((vi) => poly.verts[vi]);
      const clipped = solidClipPolygonHalfSpace(origPts, plane.n, plane.d, keepSign);
      if (clipped.length >= 3) {
        clippedFaces.push({ pts: clipped, normal: f.normal, isCutCap: false });
      }
    });

    clippedFaces.push({
      pts: section.poly3D,
      normal: solidV3.scale(plane.n, keepSign),
      isCutCap: true
    });

    const faceFront = clippedFaces.map((cf) => cam.vecToCam(cf.normal)[2] > 1e-5);
    const subEdges = [];

    clippedFaces.forEach((cf, cfIdx) => {
      const pts = cf.pts;
      for (let i = 0; i < pts.length; i++) {
        const a = pts[i];
        const b = pts[(i + 1) % pts.length];
        let found = null;
        for (let k = 0; k < subEdges.length; k++) {
          const se = subEdges[k];
          if ((solidV3.dist(se.a, a) < 1e-3 && solidV3.dist(se.b, b) < 1e-3) ||
              (solidV3.dist(se.a, b) < 1e-3 && solidV3.dist(se.b, a) < 1e-3)) {
            found = se;
            break;
          }
        }
        if (!found) {
          subEdges.push({ a, b, faces: [cfIdx], isCutEdge: cf.isCutCap });
        } else {
          found.faces.push(cfIdx);
          if (cf.isCutCap) found.isCutEdge = true;
        }
      }
    });

    subEdges.forEach((se) => {
      if (!se.faces.some((fi) => faceFront[fi])) {
        solidDrawSegment(ctx, cam.project(se.a), cam.project(se.b), se.isCutEdge ? pal.cutStrokeHidden : pal.edgeHidden, se.isCutEdge ? 2.0 : 1.6, [5, 5]);
      }
    });

    solidFillPolygon2D(ctx, section.poly3D.map((p) => cam.project(p)), pal.cutFill);

    subEdges.forEach((se) => {
      if (se.faces.some((fi) => faceFront[fi]) && !se.isCutEdge) {
        solidDrawSegment(ctx, cam.project(se.a), cam.project(se.b), pal.edgeSolid, 2.2, null);
      }
    });
    subEdges.forEach((se) => {
      if (se.faces.some((fi) => faceFront[fi]) && se.isCutEdge) {
        solidDrawSegment(ctx, cam.project(se.a), cam.project(se.b), pal.cutStrokeSolid, 2.9, null);
      }
    });
  }

  function solidRenderPolyNetScene(ctx, cam, pal, poly, st) {
    if (st.unfold < 0.004 && !st.showMatchVerts) {
      const faceFront = poly.faces.map((f) => cam.vecToCam(f.normal)[2] > 1e-5);
      poly.faces.forEach((f, fi) => {
        if (faceFront[fi]) {
          solidFillPolygon2D(ctx, f.verts.map((vi) => cam.project(poly.verts[vi])), pal.closedSolidFill);
        }
      });
      poly.edges.forEach((e) => {
        if (!e.faces.some((fi) => faceFront[fi])) {
          solidDrawSegment(ctx, cam.project(poly.verts[e.v0]), cam.project(poly.verts[e.v1]), pal.edgeHidden, 1.6, [5, 5]);
        }
      });
      poly.edges.forEach((e) => {
        if (e.faces.some((fi) => faceFront[fi])) {
          solidDrawSegment(ctx, cam.project(poly.verts[e.v0]), cam.project(poly.verts[e.v1]), pal.edgeSolid, 2.2, null);
        }
      });
      return;
    }

    const netData = solidComputeUnfoldedPolyFaces(poly, st.netPatternIdx, st.unfold);
    const { outFaces, pattern } = netData;

    const hingePairs = new Set();
    Object.keys(pattern.parents).forEach((cStr) => {
      const c = Number(cStr);
      const p = pattern.parents[c];
      const shared = poly.faces[c].verts.filter((v) => poly.faces[p].verts.includes(v));
      if (shared.length >= 2) {
        hingePairs.add(`${Math.min(shared[0], shared[1])}_${Math.max(shared[0], shared[1])}`);
      }
    });

    const sortedFaces = outFaces.map((of) => {
      const pc = cam.project(of.center);
      return { ...of, camZ: pc.z, isFront: cam.vecToCam(of.normal)[2] >= 0 };
    }).sort((a, b) => a.camZ - b.camZ);

    sortedFaces.forEach((sf) => {
      const projPts = sf.pts.map((p) => cam.project(p));
      solidFillPolygon2D(ctx, projPts, sf.isFront ? pal.faceFillNet : pal.faceBackNet);

      const n = projPts.length;
      for (let i = 0; i < n; i++) {
        const va = sf.origVerts[i];
        const vb = sf.origVerts[(i + 1) % n];
        const key = va < vb ? `${va}_${vb}` : `${vb}_${va}`;
        const isHinge = hingePairs.has(key) && st.unfold > 0.15;
        solidDrawSegment(
          ctx,
          projPts[i],
          projPts[(i + 1) % n],
          pal.edgeSolid,
          isHinge ? 1.6 : 2.2,
          isHinge ? [5, 4] : null
        );
      }
    });

    if (st.showMatchVerts) {
      const splitIds = solidGetSplitVertexIds(poly, st.netPatternIdx);
      const labels = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];
      splitIds.forEach((origV, gIdx) => {
        const color = pal.matchColors[gIdx % pal.matchColors.length];
        const lbl = labels[gIdx % labels.length];
        const positions = netData.vertGroups.get(origV) || [];
        positions.forEach((pos3) => {
          const sp = cam.project(pos3);
          ctx.save();
          ctx.beginPath();
          ctx.arc(sp.x, sp.y, 9.2, 0, Math.PI * 2);
          ctx.fillStyle = color;
          ctx.fill();
          ctx.lineWidth = 2;
          ctx.strokeStyle = '#ffffff';
          ctx.stroke();

          ctx.fillStyle = '#ffffff';
          ctx.font = '800 10.5px "Pretendard", -apple-system, sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(lbl, sp.x, sp.y + 0.5);
          ctx.restore();
        });
      });
    }
  }

  function solidRenderClosedRevSolidForNet(ctx, cam, pal, shape, st) {
    const dummyPlane = { n: [0, 1, 0], d: 0 };
    const N = 72;

    const sample2D = [];
    if (shape.revType === 'cylinder') {
      const R = shape.R, hh = shape.H * 0.5;
      for (let i = 0; i < N; i++) {
        const ang = (i / N) * Math.PI * 2;
        sample2D.push(cam.project([Math.cos(ang) * R, hh, Math.sin(ang) * R]));
        sample2D.push(cam.project([Math.cos(ang) * R, -hh, Math.sin(ang) * R]));
      }
    } else if (shape.revType === 'cone') {
      const R = shape.R, yBot = -shape.H * 0.45, apex = [0, shape.H * 0.55, 0];
      sample2D.push(cam.project(apex));
      for (let i = 0; i < N; i++) {
        const ang = (i / N) * Math.PI * 2;
        sample2D.push(cam.project([Math.cos(ang) * R, yBot, Math.sin(ang) * R]));
      }
    }
    if (sample2D.length >= 3) {
      solidFillPolygon2D(ctx, solidComputeConvexHull2D(sample2D), pal.closedSolidFill);
    }

    solidDrawRevolutionContours(ctx, cam, pal, shape, st, dummyPlane, 0);

    if (st.showMatchVerts) {
      if (shape.revType === 'cylinder') {
        const R = shape.R, hh = shape.H * 0.5;
        const seamVis = cam.vecToCam([0, 0, 1])[2] > 0;
        solidDrawSegment(ctx, cam.project([0, -hh, R]), cam.project([0, hh, R]), pal.matchSeam, 2.8, seamVis ? null : [5, 4]);
        const topVis = cam.vecToCam([0, 1, 0])[2] > 0;
        const botVis = cam.vecToCam([0, -1, 0])[2] > 0;
        for (let i = 0; i < N; i++) {
          const a0 = (i / N) * Math.PI * 2, a1 = ((i + 1) / N) * Math.PI * 2;
          const p0T = [Math.cos(a0) * R, hh, Math.sin(a0) * R];
          const p1T = [Math.cos(a1) * R, hh, Math.sin(a1) * R];
          const sideFront = cam.vecToCam([(p0T[0] + p1T[0]) * 0.5, 0, (p0T[2] + p1T[2]) * 0.5])[2] > 0;
          solidDrawSegment(ctx, cam.project(p0T), cam.project(p1T), pal.matchTop, 2.8, (topVis || sideFront) ? null : [5, 4]);

          const p0B = [Math.cos(a0) * R, -hh, Math.sin(a0) * R];
          const p1B = [Math.cos(a1) * R, -hh, Math.sin(a1) * R];
          solidDrawSegment(ctx, cam.project(p0B), cam.project(p1B), pal.matchBot, 2.8, (botVis || sideFront) ? null : [5, 4]);
        }
      } else if (shape.revType === 'cone') {
        const R = shape.R, yBot = -shape.H * 0.45, apex = [0, shape.H * 0.55, 0];
        const seamVis = cam.vecToCam(solidEvalRevSurfaceNormal(shape, [0, yBot, R]))[2] > 0;
        solidDrawSegment(ctx, cam.project(apex), cam.project([0, yBot, R]), pal.matchSeam, 2.8, seamVis ? null : [5, 4]);
        const botVis = cam.vecToCam([0, -1, 0])[2] > 0;
        for (let i = 0; i < N; i++) {
          const a0 = (i / N) * Math.PI * 2, a1 = ((i + 1) / N) * Math.PI * 2;
          const p0 = [Math.cos(a0) * R, yBot, Math.sin(a0) * R];
          const p1 = [Math.cos(a1) * R, yBot, Math.sin(a1) * R];
          const mid = solidV3.lerp(p0, p1, 0.5);
          const vis = botVis || cam.vecToCam(solidEvalRevSurfaceNormal(shape, mid))[2] > 0;
          solidDrawSegment(ctx, cam.project(p0), cam.project(p1), pal.matchTop, 2.8, vis ? null : [5, 4]);
        }
      }
    }
  }

  function solidRenderCylinderNetScene(ctx, cam, pal, shape, st) {
    if (st.unfold < 0.004) {
      solidRenderClosedRevSolidForNet(ctx, cam, pal, shape, st);
      return;
    }

    const R = shape.R;
    const hh = shape.H * 0.5;
    const t = st.unfold;
    const tiltToFlat = -t * (Math.PI * 0.5);
    const tiltPoint = (p) => solidRotateAroundAxis(p, [0, 0, 0], [1, 0, 0], tiltToFlat);
    const kappa = (1 - t) / R;

    const sidePoint = (s, y) => {
      const x = kappa > 1e-4 ? Math.sin(kappa * s) / kappa : s;
      const z = kappa > 1e-4 ? -R + (1 - Math.cos(kappa * s)) / kappa : -R;
      return tiltPoint([x, y, z]);
    };

    const N_STRIP = 64;
    const M_H = 6;
    const halfArc = Math.PI * R;
    const hl = st.showMatchVerts;
    const items = [];

    const stripFront = [];
    for (let i = 0; i < N_STRIP; i++) {
      const s0 = -halfArc + (2 * halfArc * i) / N_STRIP;
      const s1 = -halfArc + (2 * halfArc * (i + 1)) / N_STRIP;
      const qOuter = [sidePoint(s0, -hh), sidePoint(s0, hh), sidePoint(s1, hh), sidePoint(s1, -hh)];
      const nOuter = solidComputeFaceNormalAndCenter(qOuter, [0, 1, 2]).normal;
      stripFront.push(cam.vecToCam(nOuter)[2] >= 0);
    }

    for (let i = 0; i < N_STRIP; i++) {
      const s0 = -halfArc + (2 * halfArc * i) / N_STRIP;
      const s1 = -halfArc + (2 * halfArc * (i + 1)) / N_STRIP;
      const drawLeftLine = (i === 0) || (stripFront[i - 1] !== stripFront[i]);
      const drawRightLine = (i + 1 === N_STRIP) || (stripFront[i] !== stripFront[i + 1]);
      const leftIsCut = (i === 0);
      const rightIsCut = (i + 1 === N_STRIP);

      for (let k = 0; k < M_H; k++) {
        const y0 = -hh + (shape.H * k) / M_H;
        const y1 = -hh + (shape.H * (k + 1)) / M_H;
        const p00 = sidePoint(s0, y0);
        const p10 = sidePoint(s1, y0);
        const p11 = sidePoint(s1, y1);
        const p01 = sidePoint(s0, y1);
        const center = solidV3.scale(solidV3.add(solidV3.add(p00, p10), solidV3.add(p11, p01)), 0.25);

        const borders = [];
        if (k === 0) borders.push({ a: p00, b: p10, col: hl ? pal.matchBot : pal.edgeSolid, lw: hl ? 3.0 : 2.2 });
        if (k === M_H - 1) borders.push({ a: p01, b: p11, col: hl ? pal.matchTop : pal.edgeSolid, lw: hl ? 3.0 : 2.2 });
        if (drawLeftLine) borders.push({ a: p00, b: p01, col: (hl && leftIsCut) ? pal.matchSeam : pal.edgeSolid, lw: (hl && leftIsCut) ? 2.8 : 2.2 });
        if (drawRightLine) borders.push({ a: p10, b: p11, col: (hl && rightIsCut) ? pal.matchSeam : pal.edgeSolid, lw: (hl && rightIsCut) ? 2.8 : 2.2 });

        items.push({
          pts: [p00, p10, p11, p01],
          isFront: stripFront[i],
          camZ: cam.project(center).z,
          borders
        });
      }
    }

    const N_CAP = 64;
    const topCenter3 = tiltPoint(solidRotateAroundAxis([0, hh, 0], [0, hh, -R], [1, 0, 0], -t * Math.PI * 0.5));
    const botCenter3 = tiltPoint(solidRotateAroundAxis([0, -hh, 0], [0, -hh, -R], [1, 0, 0], t * Math.PI * 0.5));
    const topRing = [], botRing = [];
    for (let i = 0; i < N_CAP; i++) {
      const ang = (i / N_CAP) * Math.PI * 2;
      const cx = Math.sin(ang) * R, cz = -Math.cos(ang) * R;
      topRing.push(tiltPoint(solidRotateAroundAxis([cx, hh, cz], [0, hh, -R], [1, 0, 0], -t * Math.PI * 0.5)));
      botRing.push(tiltPoint(solidRotateAroundAxis([cx, -hh, cz], [0, -hh, -R], [1, 0, 0], t * Math.PI * 0.5)));
    }
    const topOuterN = [0, Math.cos(Math.PI * t), -Math.sin(Math.PI * t)];
    const botOuterN = [0, -1, 0];
    const topIsFront = cam.vecToCam(topOuterN)[2] >= 0;
    const botIsFront = cam.vecToCam(botOuterN)[2] >= 0;

    for (let i = 0; i < N_CAP; i++) {
      const aTop = topRing[i], bTop = topRing[(i + 1) % N_CAP];
      const cTop = solidV3.scale(solidV3.add(solidV3.add(topCenter3, aTop), bTop), 1 / 3);
      items.push({
        pts: [topCenter3, aTop, bTop],
        isFront: topIsFront,
        camZ: cam.project(cTop).z,
        borders: [{ a: aTop, b: bTop, col: hl ? pal.matchTop : pal.edgeSolid, lw: hl ? 3.0 : 2.2 }]
      });

      const aBot = botRing[i], bBot = botRing[(i + 1) % N_CAP];
      const cBot = solidV3.scale(solidV3.add(solidV3.add(botCenter3, aBot), bBot), 1 / 3);
      items.push({
        pts: [botCenter3, aBot, bBot],
        isFront: botIsFront,
        camZ: cam.project(cBot).z,
        borders: [{ a: aBot, b: bBot, col: hl ? pal.matchBot : pal.edgeSolid, lw: hl ? 3.0 : 2.2 }]
      });
    }

    items.sort((a, b) => a.camZ - b.camZ);
    items.forEach((it) => {
      const proj = it.pts.map((p) => cam.project(p));
      solidFillOpaquePatch2D(ctx, proj, it.isFront ? pal.faceFillNet : pal.faceBackNet);
      for (let b = 0; b < it.borders.length; b++) {
        const bd = it.borders[b];
        solidDrawSegment(ctx, cam.project(bd.a), cam.project(bd.b), bd.col, bd.lw, null);
      }
    });
  }

  function solidRenderConeNetScene(ctx, cam, pal, shape, st) {
    if (st.unfold < 0.004) {
      solidRenderClosedRevSolidForNet(ctx, cam, pal, shape, st);
      return;
    }

    const R = shape.R;
    const H = shape.H;
    const L = Math.hypot(R, H);
    const t = st.unfold;
    const yBot = -H * 0.45;
    const gamma0 = Math.asin(R / L);
    const gamma = (1 - t) * gamma0 + t * (Math.PI * 0.5);
    const sinG = Math.sin(gamma);
    const cosG = Math.cos(gamma);
    const Phi = (2 * Math.PI * R) / (L * sinG);
    const T0 = [0, yBot, -R];
    const theta0 = Math.atan2(H, R);
    const localAngle = Math.PI * 0.5 - gamma;
    const wantedAngle = (1 - t) * theta0 + t * Math.PI;
    const deltaRotX = wantedAngle - localAngle;
    const ca = Math.cos(deltaRotX), sa = Math.sin(deltaRotX);

    function coneSidePoint(u, psi) {
      const rLocal = u * L * sinG;
      const yLocal = -u * L * cosG;
      const xLocal = Math.sin(psi) * rLocal;
      const zLocal = -Math.cos(psi) * rLocal;
      const relY = yLocal - (-L * cosG);
      const relZ = zLocal - (-L * sinG);
      return [
        xLocal,
        T0[1] + relZ * sa + relY * ca,
        T0[2] + relZ * ca - relY * sa
      ];
    }

    const N_SEC = 64;
    const M_RAD = 7;
    const hl = st.showMatchVerts;
    const items = [];
    const apex3 = coneSidePoint(0, 0);

    const secFront = [];
    for (let i = 0; i < N_SEC; i++) {
      const psi0 = -Phi * 0.5 + (Phi * i) / N_SEC;
      const psi1 = -Phi * 0.5 + (Phi * (i + 1)) / N_SEC;
      const a = coneSidePoint(1, psi0);
      const b = coneSidePoint(1, psi1);
      const n = solidComputeFaceNormalAndCenter([apex3, b, a], [0, 1, 2]).normal;
      secFront.push(cam.vecToCam(n)[2] >= 0);
    }

    for (let i = 0; i < N_SEC; i++) {
      const psi0 = -Phi * 0.5 + (Phi * i) / N_SEC;
      const psi1 = -Phi * 0.5 + (Phi * (i + 1)) / N_SEC;
      const drawLeftLine = (i === 0) || (secFront[i - 1] !== secFront[i]);
      const drawRightLine = (i + 1 === N_SEC) || (secFront[i] !== secFront[i + 1]);
      const leftIsCut = (i === 0);
      const rightIsCut = (i + 1 === N_SEC);

      for (let k = 0; k < M_RAD; k++) {
        const u0 = k / M_RAD;
        const u1 = (k + 1) / M_RAD;
        const p01 = coneSidePoint(u1, psi0);
        const p11 = coneSidePoint(u1, psi1);

        if (k === 0) {
          const center = solidV3.scale(solidV3.add(solidV3.add(apex3, p01), p11), 1 / 3);
          const borders = [];
          if (drawLeftLine) borders.push({ a: apex3, b: p01, col: (hl && leftIsCut) ? pal.matchSeam : pal.edgeSolid, lw: (hl && leftIsCut) ? 2.8 : 2.2 });
          if (drawRightLine) borders.push({ a: apex3, b: p11, col: (hl && rightIsCut) ? pal.matchSeam : pal.edgeSolid, lw: (hl && rightIsCut) ? 2.8 : 2.2 });
          items.push({
            pts: [apex3, p01, p11],
            isFront: secFront[i],
            camZ: cam.project(center).z,
            borders
          });
        } else {
          const p00 = coneSidePoint(u0, psi0);
          const p10 = coneSidePoint(u0, psi1);
          const center = solidV3.scale(solidV3.add(solidV3.add(p00, p10), solidV3.add(p11, p01)), 0.25);
          const borders = [];
          if (k === M_RAD - 1) {
            borders.push({ a: p01, b: p11, col: hl ? pal.matchTop : pal.edgeSolid, lw: hl ? 3.0 : 2.2 });
          }
          if (drawLeftLine) borders.push({ a: p00, b: p01, col: (hl && leftIsCut) ? pal.matchSeam : pal.edgeSolid, lw: (hl && leftIsCut) ? 2.8 : 2.2 });
          if (drawRightLine) borders.push({ a: p10, b: p11, col: (hl && rightIsCut) ? pal.matchSeam : pal.edgeSolid, lw: (hl && rightIsCut) ? 2.8 : 2.2 });
          items.push({
            pts: [p00, p10, p11, p01],
            isFront: secFront[i],
            camZ: cam.project(center).z,
            borders
          });
        }
      }
    }

    const N_CAP = 64;
    const botCenter3 = [0, yBot, 0];
    const botRing = [];
    for (let i = 0; i < N_CAP; i++) {
      const ang = (i / N_CAP) * Math.PI * 2;
      botRing.push([Math.sin(ang) * R, yBot, -Math.cos(ang) * R]);
    }
    const botIsFront = cam.vecToCam([0, -1, 0])[2] >= 0;

    for (let i = 0; i < N_CAP; i++) {
      const aBot = botRing[i], bBot = botRing[(i + 1) % N_CAP];
      const cBot = solidV3.scale(solidV3.add(solidV3.add(botCenter3, aBot), bBot), 1 / 3);
      items.push({
        pts: [botCenter3, aBot, bBot],
        isFront: botIsFront,
        camZ: cam.project(cBot).z,
        borders: [{ a: aBot, b: bBot, col: hl ? pal.matchTop : pal.edgeSolid, lw: hl ? 3.0 : 2.2 }]
      });
    }

    items.sort((a, b) => a.camZ - b.camZ);
    items.forEach((it) => {
      const proj = it.pts.map((p) => cam.project(p));
      solidFillOpaquePatch2D(ctx, proj, it.isFront ? pal.faceFillNet : pal.faceBackNet);
      for (let b = 0; b < it.borders.length; b++) {
        const bd = it.borders[b];
        solidDrawSegment(ctx, cam.project(bd.a), cam.project(bd.b), bd.col, bd.lw, null);
      }
    });
  }

  // 스튜디오 메인 캔버스 · 칠판 벡터 카드 · MP4 고해상도 직접 합성 공용 벡터 렌더러
  function solidRenderSceneToContext(ctx, st, w, h, opts) {
    const forCard = Boolean(opts && opts.forCard);
    const isLight = Boolean(opts && opts.isLight);
    const isMono = Boolean(opts && opts.isMono);
    const pal = solidGetPalette(isLight, isMono, opts && opts.customCardBg);
    const shape = SOLID_SHAPES_CATALOG[st.shapeId] || SOLID_SHAPES_CATALOG.cube;

    const hoverSnap = (!forCard && opts && opts.hoverSnap) ? opts.hoverSnap : null;
    const activePinIdx = (!forCard && opts && typeof opts.activePinIdx === 'number') ? opts.activePinIdx : -1;
    const isDraggingPin = Boolean(!forCard && opts && opts.isDraggingPin);
    const activeRevPart = (!forCard && opts && opts.activeRevPart) ? opts.activeRevPart : null;
    const revSnapLabel = (!forCard && opts && opts.revSnapLabel) ? String(opts.revSnapLabel) : '';

    ctx.save();
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = forCard ? pal.cardBg : pal.bg;
    ctx.fillRect(0, 0, w, h);

    const cam = solidMakeCamera(st, w, h, forCard);
    let computedSection = null;
    let computedPlane = null;

    if (st.mode === 'section') {
      if (shape.kind === 'poly') {
        const plane = solidComputePolyCutPlane(shape, st);
        const section = (plane && !plane.collinear) ? solidComputePolyCrossSection(shape, plane) : null;
        computedPlane = plane;
        computedSection = section;

        if (section && st.halfViewMode !== 0) {
          const keepSign = st.halfViewMode === 1 ? 1 : -1;
          shape.edges.forEach((e) => {
            solidDrawSegment(ctx, cam.project(shape.verts[e.v0]), cam.project(shape.verts[e.v1]), pal.ghostEdge, 1.1, [3, 4]);
          });
          solidRenderClippedHalfPolyhedron(ctx, cam, pal, shape, plane, section, keepSign);
        } else {
          const faceFront = shape.faces.map((f) => cam.vecToCam(f.normal)[2] > 1e-5);

          shape.edges.forEach((e) => {
            if (!e.faces.some((fi) => faceFront[fi])) {
              solidDrawSegment(ctx, cam.project(shape.verts[e.v0]), cam.project(shape.verts[e.v1]), pal.edgeHidden, 1.6, [5, 5]);
            }
          });

          if (section) {
            const projCut = section.poly3D.map((p) => cam.project(p));
            solidFillPolygon2D(ctx, projCut, pal.cutFill);

            for (let i = 0; i < projCut.length; i++) {
              const fIdx = section.segFaces[i];
              if (!(fIdx >= 0 ? faceFront[fIdx] : true)) {
                solidDrawSegment(ctx, projCut[i], projCut[(i + 1) % projCut.length], pal.cutStrokeHidden, 2.2, [5, 4]);
              }
            }
            for (let i = 0; i < projCut.length; i++) {
              const fIdx = section.segFaces[i];
              if (fIdx >= 0 ? faceFront[fIdx] : true) {
                solidDrawSegment(ctx, projCut[i], projCut[(i + 1) % projCut.length], pal.cutStrokeSolid, 2.8, null);
              }
            }
          }

          shape.edges.forEach((e) => {
            if (e.faces.some((fi) => faceFront[fi])) {
              solidDrawSegment(ctx, cam.project(shape.verts[e.v0]), cam.project(shape.verts[e.v1]), pal.edgeSolid, 2.2, null);
            }
          });
        }

        if (!forCard) {
          const activePts3 = st.cutPoints.map((cp) => solidGetPolyCutPoint3D(shape, cp));
          const planeIsAtBase = Boolean(plane && !plane.collinear && Math.abs(plane.d - plane.baseD) < 1e-3);

          if (section && section.poly3D) {
            section.poly3D.forEach((vtx3) => {
              const isActivePin = planeIsAtBase && activePts3.some((ap) => solidV3.dist(ap, vtx3) < 0.035);
              if (isActivePin) return;
              const sp = cam.project(vtx3);
              ctx.save();
              ctx.beginPath();
              ctx.arc(sp.x, sp.y, 5.4, 0, Math.PI * 2);
              ctx.fillStyle = pal.passiveRingHole;
              ctx.fill();
              ctx.lineWidth = 2.1;
              ctx.strokeStyle = pal.passiveRingStroke;
              ctx.stroke();
              ctx.restore();
            });
          }

          if (st.cutPoints.length === 2) {
            solidDrawSegment(ctx, cam.project(activePts3[0]), cam.project(activePts3[1]), pal.cutStrokeSolid, 2.0, [4, 4]);
          }

          if (hoverSnap && st.cutPoints.length < 3 && !isDraggingPin) {
            const hp = cam.project(hoverSnap.pos3);
            ctx.save();
            ctx.beginPath();
            ctx.arc(hp.x, hp.y, 7, 0, Math.PI * 2);
            ctx.fillStyle = 'rgba(14, 165, 233, 0.24)';
            ctx.fill();
            ctx.lineWidth = 2;
            ctx.strokeStyle = pal.handleFill;
            ctx.stroke();
            if (hoverSnap.isMid) {
              solidDrawMiniTag(ctx, hp.x, hp.y - 16, '중점');
            }
            ctx.restore();
          }

          st.cutPoints.forEach((cp, idx) => {
            const p3 = activePts3[idx];
            const sp = cam.project(p3);
            const isMid = Math.abs(cp.t - 0.5) < 0.008;
            const isActive = activePinIdx === idx;
            ctx.save();
            if (isActive) {
              ctx.beginPath();
              ctx.arc(sp.x, sp.y, 12, 0, Math.PI * 2);
              ctx.fillStyle = 'rgba(14, 165, 233, 0.22)';
              ctx.fill();
            }
            ctx.beginPath();
            ctx.arc(sp.x, sp.y, 7.6, 0, Math.PI * 2);
            ctx.fillStyle = pal.handleFill;
            ctx.fill();
            ctx.lineWidth = 2.4;
            ctx.strokeStyle = pal.handleRing;
            ctx.stroke();
            if (isMid && isDraggingPin && activePinIdx === idx) {
              solidDrawMiniTag(ctx, sp.x, sp.y - 18, '중점 1:1');
            }
            ctx.restore();
          });
        }
      } else {
        const plane = solidGetRevCutPlane(shape, st);
        const section = solidComputeRevCrossSection(shape, plane);
        computedPlane = plane;
        computedSection = section;

        const keepSign = st.halfViewMode === 1 ? 1 : (st.halfViewMode === 2 ? -1 : 0);
        solidDrawRevolutionContours(ctx, cam, pal, shape, st, plane, keepSign);

        if (section) {
          const projCut = section.poly3D.map((p) => cam.project(p));
          solidFillPolygon2D(ctx, projCut, pal.cutFill);

          if (keepSign !== 0) {
            const capFacingCam = cam.vecToCam(solidV3.scale(plane.n, keepSign))[2] > -1e-4;
            if (capFacingCam) {
              solidStrokeClosed2D(ctx, projCut, pal.cutStrokeSolid, 2.8);
            } else {
              solidDrawClassifiedLoop(ctx, projCut, section.segNormals, cam, false, pal.cutStrokeHidden, 2.1, [5, 4]);
              solidDrawClassifiedLoop(ctx, projCut, section.segNormals, cam, true, pal.cutStrokeSolid, 2.8, null);
            }
          } else {
            solidDrawClassifiedLoop(ctx, projCut, section.segNormals, cam, false, pal.cutStrokeHidden, 2.1, [5, 4]);
            solidDrawClassifiedLoop(ctx, projCut, section.segNormals, cam, true, pal.cutStrokeSolid, 2.8, null);
          }
        }

        if (!forCard) {
          const p1 = cam.project(plane.h1);
          const p2 = cam.project(plane.h2);
          const pc = cam.project(plane.centerOnLine);

          solidDrawSegment(ctx, p1, p2, 'rgba(2, 132, 199, 0.42)', 1.8, [5, 5]);

          ctx.save();
          ctx.beginPath();
          ctx.arc(pc.x, pc.y, 5.2, 0, Math.PI * 2);
          ctx.fillStyle = pal.handleRing;
          ctx.fill();
          ctx.lineWidth = 2;
          ctx.strokeStyle = pal.handleFill;
          ctx.stroke();
          ctx.restore();

          [p1, p2].forEach((hp, idx) => {
            const partKey = idx === 0 ? 'h1' : 'h2';
            const isActive = activeRevPart === partKey;
            ctx.save();
            if (isActive) {
              ctx.beginPath();
              ctx.arc(hp.x, hp.y, 13, 0, Math.PI * 2);
              ctx.fillStyle = 'rgba(14, 165, 233, 0.22)';
              ctx.fill();
            }
            ctx.beginPath();
            ctx.arc(hp.x, hp.y, 8.2, 0, Math.PI * 2);
            ctx.fillStyle = pal.handleFill;
            ctx.fill();
            ctx.lineWidth = 2.5;
            ctx.strokeStyle = pal.handleRing;
            ctx.stroke();
            ctx.restore();
          });

          if (revSnapLabel) {
            const tagTarget = activeRevPart === 'h1' ? p1 : (activeRevPart === 'h2' ? p2 : pc);
            solidDrawMiniTag(ctx, tagTarget.x, tagTarget.y - 22, revSnapLabel);
          }
        }
      }
    } else {
      if (shape.kind === 'poly') {
        solidRenderPolyNetScene(ctx, cam, pal, shape, st);
      } else if (shape.revType === 'cylinder') {
        solidRenderCylinderNetScene(ctx, cam, pal, shape, st);
      } else if (shape.revType === 'cone') {
        solidRenderConeNetScene(ctx, cam, pal, shape, st);
      }
    }

    ctx.restore();
    return { section: computedSection, plane: computedPlane };
  }

  function solidRenderTrueSection2D(tCtx, section, shapeKind, w, h, pal, lineScale) {
    tCtx.clearRect(0, 0, w, h);
    if (!section || !section.poly2D || section.poly2D.length < 3) return;

    let minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity;
    section.poly2D.forEach((p) => {
      if (p[0] < minU) minU = p[0];
      if (p[0] > maxU) maxU = p[0];
      if (p[1] < minV) minV = p[1];
      if (p[1] > maxV) maxV = p[1];
    });
    const spanU = Math.max(0.01, maxU - minU);
    const spanV = Math.max(0.01, maxV - minV);
    const ls = typeof lineScale === 'number' ? lineScale : 1;
    const pad = 14 * ls;
    const sc = Math.min(Math.max(10, w - pad * 2) / spanU, Math.max(10, h - pad * 2) / spanV);
    const midU = (minU + maxU) * 0.5;
    const midV = (minV + maxV) * 0.5;

    const pts = section.poly2D.map((p) => ({
      x: w * 0.5 + (p[0] - midU) * sc,
      y: h * 0.5 - (p[1] - midV) * sc
    }));

    solidFillPolygon2D(tCtx, pts, pal.cutFill);
    solidStrokeClosed2D(tCtx, pts, pal.cutStrokeSolid, 2.1 * ls);

    if (shapeKind === 'poly') {
      pts.forEach((pt) => {
        tCtx.beginPath();
        tCtx.arc(pt.x, pt.y, 2.3 * ls, 0, Math.PI * 2);
        tCtx.fillStyle = pal.cutStrokeSolid;
        tCtx.fill();
      });
    }
  }

  // 칠판 PiP 카드 실시간 리사이즈 · 도장(S) · Ctrl+C · PDF 출력 공용 1:1 등방 순수 벡터 렌더러
  GraphApp.prototype.renderSolidStudioBoardCardDiagram = function (stateObj, opts = null) {
    if (!stateObj || typeof stateObj !== 'object' || typeof stateObj.shapeId !== 'string' || !SOLID_SHAPES_CATALOG[stateObj.shapeId]) {
      return { dataUrl: '', offCanvas: null, aspect: SOLID_CARD_ASPECT, rendered: false };
    }

    const st = solidNormalizeStateData(stateObj);
    const refW = SOLID_CARD_REF_W;
    const refH = SOLID_CARD_REF_H;
    const aspect = SOLID_CARD_ASPECT;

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

    octx.scale(drawW / refW, drawH / refH);
    solidRenderSceneToContext(octx, st, refW, refH, {
      forCard: true,
      isLight,
      isMono,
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

  GraphApp.prototype.initSolidStudioModal = function () {
    if (this._solidStudioInitialized) return;
    this._solidStudioInitialized = true;
    this.isSolidStudioOpen = false;

    const modal = document.getElementById('modalSolidStudio');
    const studioHeaderEl = modal ? modal.querySelector('.solid-studio-header') : null;
    const studioBody = document.getElementById('solidStudioBody');
    const mainCv = document.getElementById('solidStudioCanvas');
    if (!modal || !studioBody || !mainCv) return;
    if (modal.dataset) {
      modal.dataset.toolkitReplayModal = 'solid_geom_studio';
    }

    const mainCtx = mainCv.getContext('2d');
    const shapeDockEl = document.getElementById('solidShapeDock');
    const bottomDockEl = document.getElementById('solidBottomDock');
    const trueCard = document.getElementById('solidTrueSectionCard');
    const trueNameEl = document.getElementById('solidTrueSectionName');
    const trueCv = document.getElementById('solidTrueSectionCanvas');
    const trueCtx = trueCv ? trueCv.getContext('2d') : null;
    const guidePill = document.getElementById('solidGuidePill');
    const guideText = document.getElementById('solidGuideText');

    const btnArchive = document.getElementById('btnSolidArchiveToBoard');
    const btnClose = document.getElementById('btnCloseSolidStudio');

    const tabModeSection = document.getElementById('btnSolidTabSection');
    const tabModeNet = document.getElementById('btnSolidTabNet');
    const ctrlSectionPoly = document.getElementById('solidCtrlSectionPoly');
    const ctrlSectionRev = document.getElementById('solidCtrlSectionRev');
    const ctrlNet = document.getElementById('solidCtrlNet');

    const btnPolyMagnet = document.getElementById('btnSolidPolyMagnet');
    const rngPolyOffset = document.getElementById('rngSolidPolyOffset');
    const btnHalfViewPoly = document.getElementById('btnSolidHalfViewPoly');
    const btnTrueShapePoly = document.getElementById('btnSolidTrueShapePoly');
    const btnClearPoints = document.getElementById('btnSolidClearPoints');

    const btnRevMagnet = document.getElementById('btnSolidRevMagnet');
    const btnHalfViewRev = document.getElementById('btnSolidHalfViewRev');
    const btnTrueShapeRev = document.getElementById('btnSolidTrueShapeRev');

    const btnPlayNet = document.getElementById('btnSolidPlayNet');
    const icoPlayNet = document.getElementById('icoSolidPlayNet');
    const lblPlayNet = document.getElementById('lblSolidPlayNet');
    const rngUnfold = document.getElementById('rngSolidUnfold');
    const lblUnfoldPct = document.getElementById('lblSolidUnfoldPct');
    const btnNetPattern = document.getElementById('btnSolidNetPattern');
    const lblNetPattern = document.getElementById('lblSolidNetPattern');
    const btnMatchVerts = document.getElementById('btnSolidMatchVerts');
    const btnTopViewNet = document.getElementById('btnSolidTopViewNet');

    const shapeBtns = Array.from(modal.querySelectorAll('.solid-st-shape-btn'));
    const revPresetBtns = Array.from(modal.querySelectorAll('[data-rev-preset]'));

    modal.addEventListener('pointerenter', () => {
      if (this.virtualStylusEl && !this.isAudioPlaying) {
        this.virtualStylusEl.style.display = 'none';
      }
    });
    modal.addEventListener('contextmenu', (e) => {
      e.preventDefault();
    });

    // [필수 패치 2] 아이패드 애플펜슬·손가락 터치 시 점 찍기 씹힘 방지를 위한 실기기 탭/회전 임계값
    const TAP_DISPLACEMENT_MAX_PX = 10;
    const TAP_ACCUM_MAX_PX = 14;
    const ORBIT_START_THRESHOLD_PX = 9;

    let state = solidNormalizeStateData(null);
    let altPressed = false;
    let hoverSnap = null;
    let hoverCutIdx = -1;
    let hoverRevPart = null;
    let revSnapLabel = '';
    let netAnimDir = 0;
    let camAnim = null;
    let isDraggingSlider = false;

    let bodyScale = 1;
    let lastScaledModalW = 0;
    let lastScaledModalH = 0;
    let rafId = 0;
    let renderQueued = false;
    let lastTick = 0;

    let replayTempMagnetOff = false;
    let replayHoverSnap = null;
    let replayActivePinIdx = -1;
    let replayDraggingPin = false;
    let replayActiveRevPart = null;
    let replayRevSnapLabel = '';
    let lastAppliedReplayStaticSig = '';
    let lastRenderedSection = null;

    const pointerState = {
      isDown: false,
      pointerId: null,
      downX: 0,
      downY: 0,
      lastX: 0,
      lastY: 0,
      movedDist: 0,
      draggingPointIdx: -1,
      pendingEdgeTap: false,
      revDragMode: null,
      revAnchor3: null,
      revStartM3: null,
      revStartD: 0,
      isOrbiting: false
    };

    const r4 = (v) => Math.round((Number(v) || 0) * 10000) / 10000;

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

    const recordSolidStudioAudioState = (force = false) => {
      if (!this.isSolidStudioOpen) return;
      if ((!this.isAudioRecording && !this.isLiveBroadcasting) || isReplayLocked()) return;
      if (typeof this._recordAudioWorkspaceStateIfNeeded === 'function') {
        this._recordAudioWorkspaceStateIfNeeded(Boolean(force));
      }
    };

    const isEffectiveMagnetOn = () => Boolean(state.polyMagnet && !altPressed);

    // [필수 패치 3] 880×570 고정 비율 정비례 스케일 (하한 클램프 없이 잘림 0px & 리플레이 가상 펜 좌표 0.00px 일치)
    const syncSolidStudioScale = () => {
      if (!studioBody || modal.style.display === 'none') return;
      const mW = modal.clientWidth || window.innerWidth || 980;
      const mH = modal.clientHeight || window.innerHeight || 700;
      lastScaledModalW = mW;
      lastScaledModalH = mH;
      const innerW = Math.max(240, mW - 24);
      const innerH = Math.max(180, mH - 24);
      const headerH = (studioHeaderEl && studioHeaderEl.offsetHeight) ? studioHeaderEl.offsetHeight : 46;
      const availW = Math.max(220, innerW * 0.98 - 2);
      const availH = Math.max(150, innerH * 0.98 - headerH - 2);

      const rawScale = Math.min(1, availW / SOLID_LOGICAL_W, availH / SOLID_LOGICAL_H);
      const bodyW = Math.max(220, Math.round(SOLID_LOGICAL_W * rawScale));
      const bodyH = Math.max(142, Math.round(SOLID_LOGICAL_H * rawScale));
      bodyScale = Math.min(bodyW / SOLID_LOGICAL_W, bodyH / SOLID_LOGICAL_H);

      studioBody.style.width = `${bodyW}px`;
      studioBody.style.height = `${bodyH}px`;
      studioBody.style.setProperty('--solid-st-scale', solidClamp(bodyScale, 0.28, 1).toFixed(5));
    };

    const stopAnimLoop = () => {
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
      renderQueued = false;
    };

    const resetTransientInputState = () => {
      stopAnimLoop();
      netAnimDir = 0;
      camAnim = null;
      altPressed = false;
      isDraggingSlider = false;
      hoverSnap = null;
      hoverCutIdx = -1;
      hoverRevPart = null;
      revSnapLabel = '';
      replayTempMagnetOff = false;
      replayHoverSnap = null;
      replayActivePinIdx = -1;
      replayDraggingPin = false;
      replayActiveRevPart = null;
      replayRevSnapLabel = '';
      pointerState.isDown = false;
      pointerState.pointerId = null;
      pointerState.draggingPointIdx = -1;
      pointerState.pendingEdgeTap = false;
      pointerState.revDragMode = null;
      pointerState.isOrbiting = false;
      mainCv.classList.remove('is-grabbing', 'is-pointing');
    };

    const syncPolySliderFromBasePlane = () => {
      const shape = SOLID_SHAPES_CATALOG[state.shapeId];
      if (!shape || shape.kind !== 'poly' || state.cutPoints.length < 3) {
        state.polySlideActive = false;
        state.polySlideRatio = 0.5;
        if (rngPolyOffset) rngPolyOffset.value = '500';
        return;
      }
      const plane = solidComputePolyCutPlane(shape, { ...state, polySlideActive: false });
      if (plane && !plane.collinear) {
        state.polySlideRatio = plane.baseRatio;
        if (rngPolyOffset) {
          rngPolyOffset.value = String(Math.round(plane.baseRatio * 1000));
        }
      }
    };

    const syncMagnetVisualState = () => {
      const tempOff = isReplayLocked()
        ? Boolean(state.polyMagnet && replayTempMagnetOff)
        : Boolean(state.polyMagnet && altPressed);
      if (btnPolyMagnet) {
        btnPolyMagnet.classList.toggle('is-on', Boolean(state.polyMagnet));
        btnPolyMagnet.classList.toggle('temp-off', tempOff);
      }
      if (btnRevMagnet) {
        btnRevMagnet.classList.toggle('is-on', Boolean(state.polyMagnet));
        btnRevMagnet.classList.toggle('temp-off', tempOff);
      }
    };

    const syncHalfViewButtons = () => {
      const isOn = state.halfViewMode !== 0;
      const txt = state.halfViewMode === 0
        ? '한쪽만 보기'
        : (state.halfViewMode === 1 ? '한쪽 보기 1' : '반대쪽 보기 2');
      if (btnHalfViewPoly) {
        btnHalfViewPoly.classList.toggle('is-on', isOn);
        const sp = btnHalfViewPoly.querySelector('.lbl-half');
        if (sp) sp.textContent = txt;
      }
      if (btnHalfViewRev) {
        btnHalfViewRev.classList.toggle('is-on', isOn);
        const sp = btnHalfViewRev.querySelector('.lbl-half');
        if (sp) sp.textContent = txt;
      }
    };

    const syncNetSliderUI = () => {
      const pct = Math.round(state.unfold * 100);
      if (rngUnfold) rngUnfold.value = String(pct);
      if (lblUnfoldPct) lblUnfoldPct.textContent = `${pct}%`;
      if (icoPlayNet && lblPlayNet) {
        if (netAnimDir !== 0) {
          icoPlayNet.innerHTML = SOLID_SVG_PAUSE;
          lblPlayNet.textContent = '일시정지';
        } else if (state.unfold >= 0.99) {
          icoPlayNet.innerHTML = SOLID_SVG_REWIND;
          lblPlayNet.textContent = '접기';
        } else {
          icoPlayNet.innerHTML = SOLID_SVG_PLAY;
          lblPlayNet.textContent = '펼치기';
        }
      }
    };

    const updateRevPresetHighlight = () => {
      revPresetBtns.forEach((b) => {
        b.classList.toggle('is-on', b.dataset.revPreset === state.revPreset);
      });
    };

    const syncRevPresetFromPhi = () => {
      const acuteDeg = (Math.asin(Math.min(1, Math.abs(Math.sin(state.revPhi)))) * 180) / Math.PI;
      if (acuteDeg <= 1.5) state.revPreset = 'horiz';
      else if (acuteDeg >= 88.5) state.revPreset = 'vert';
      else state.revPreset = 'slant';
      updateRevPresetHighlight();
    };

    const syncUIControls = () => {
      const shape = SOLID_SHAPES_CATALOG[state.shapeId] || SOLID_SHAPES_CATALOG.cube;

      shapeBtns.forEach((btn) => {
        const sid = btn.dataset.shape;
        btn.classList.toggle('active', sid === state.shapeId);
        if (sid === 'sphere') {
          btn.disabled = (state.mode === 'net');
          btn.title = state.mode === 'net' ? '구는 전개도를 그릴 수 없는 입체도형입니다' : '구';
        }
      });

      if (tabModeNet) {
        tabModeNet.disabled = Boolean(shape.noNet);
        tabModeNet.title = shape.noNet ? '구는 전개도를 펼칠 수 없습니다' : '전개도 펼치기';
        tabModeNet.classList.toggle('active', state.mode === 'net');
      }
      if (tabModeSection) {
        tabModeSection.classList.toggle('active', state.mode === 'section');
      }

      if (ctrlSectionPoly) ctrlSectionPoly.hidden = !(state.mode === 'section' && shape.kind === 'poly');
      if (ctrlSectionRev) ctrlSectionRev.hidden = !(state.mode === 'section' && shape.kind === 'rev');
      if (ctrlNet) ctrlNet.hidden = !(state.mode === 'net');

      if (btnNetPattern && lblNetPattern) {
        if (shape.kind === 'poly' && shape.netPatterns && shape.netPatterns.length > 1) {
          btnNetPattern.style.display = 'inline-flex';
          const total = shape.netPatterns.length;
          const cur = (state.netPatternIdx % total) + 1;
          lblNetPattern.textContent = `패턴 ${cur}/${total}`;
        } else {
          btnNetPattern.style.display = 'none';
        }
      }

      if (rngPolyOffset) {
        rngPolyOffset.disabled = state.cutPoints.length < 3;
        if (state.polySlideActive) {
          rngPolyOffset.value = String(Math.round(state.polySlideRatio * 1000));
        } else {
          syncPolySliderFromBasePlane();
        }
      }
      if (btnHalfViewPoly) {
        btnHalfViewPoly.disabled = state.cutPoints.length < 3;
      }

      syncMagnetVisualState();
      if (btnTrueShapePoly) btnTrueShapePoly.classList.toggle('is-on', Boolean(state.showTrueShape));
      if (btnTrueShapeRev) btnTrueShapeRev.classList.toggle('is-on', Boolean(state.showTrueShape));
      if (btnMatchVerts) btnMatchVerts.classList.toggle('is-on', Boolean(state.showMatchVerts));
      updateRevPresetHighlight();
      syncHalfViewButtons();
      syncNetSliderUI();
    };

    const updateOverlaysAfterRender = (shape, plane, section) => {
      lastRenderedSection = section;
      if (state.mode !== 'section') {
        if (guidePill) guidePill.hidden = true;
        if (trueCard) trueCard.classList.remove('show');
        return;
      }

      if (shape.kind === 'poly') {
        const nPts = state.cutPoints.length;
        if (rngPolyOffset) rngPolyOffset.disabled = nPts < 3;
        if (btnHalfViewPoly) btnHalfViewPoly.disabled = nPts < 3;
        if (guidePill && guideText) {
          if (nPts < 3) {
            guidePill.hidden = false;
            guideText.textContent = `꼭짓점이나 모서리 3곳을 찍어 단면을 자르세요 (${nPts} / 3)`;
          } else if (plane && plane.collinear) {
            guidePill.hidden = false;
            guideText.textContent = '일직선 위에 있지 않도록 점 하나를 다른 모서리로 옮겨주세요';
          } else {
            guidePill.hidden = true;
          }
        }
      } else if (guidePill) {
        guidePill.hidden = true;
      }

      if (!trueCard || !trueCtx || !trueCv) return;
      if (!state.showTrueShape || !section || !section.poly2D || section.poly2D.length < 3) {
        trueCard.classList.remove('show');
        return;
      }
      trueCard.classList.add('show');
      if (trueNameEl) trueNameEl.textContent = section.shapeName || '단면';
      const pal = solidGetPalette(isLightUiTheme(), false, null);
      solidRenderTrueSection2D(trueCtx, section, shape.kind, trueCv.width, trueCv.height, pal, 2);
    };

    const renderStudio = () => {
      if (!this.isSolidStudioOpen || modal.style.display === 'none') return;
      const effScale = Math.max(0.28, bodyScale || 1);
      const dpr = (typeof this._getToolkitCanvasRenderDpr === 'function')
        ? this._getToolkitCanvasRenderDpr(SOLID_LOGICAL_W, SOLID_LOGICAL_H, effScale, 3.5)
        : Math.min(2.5, Math.max(2.0, window.devicePixelRatio || 2.0));
      const targetW = Math.max(1, Math.round(SOLID_LOGICAL_W * effScale * dpr));
      const targetH = Math.max(1, Math.round(SOLID_LOGICAL_H * effScale * dpr));
      if (mainCv.width !== targetW || mainCv.height !== targetH) {
        mainCv.width = targetW;
        mainCv.height = targetH;
      }

      const inReplay = isReplayLocked();
      const shape = SOLID_SHAPES_CATALOG[state.shapeId] || SOLID_SHAPES_CATALOG.cube;

      mainCtx.save();
      mainCtx.setTransform(targetW / SOLID_LOGICAL_W, 0, 0, targetH / SOLID_LOGICAL_H, 0, 0);
      const res = solidRenderSceneToContext(mainCtx, state, SOLID_LOGICAL_W, SOLID_LOGICAL_H, {
        forCard: false,
        isLight: isLightUiTheme(),
        isMono: false,
        hoverSnap: inReplay ? replayHoverSnap : hoverSnap,
        activePinIdx: inReplay ? replayActivePinIdx : (pointerState.draggingPointIdx >= 0 ? pointerState.draggingPointIdx : hoverCutIdx),
        isDraggingPin: inReplay ? replayDraggingPin : (pointerState.draggingPointIdx >= 0),
        activeRevPart: inReplay ? replayActiveRevPart : (pointerState.revDragMode || hoverRevPart),
        revSnapLabel: inReplay ? replayRevSnapLabel : (pointerState.revDragMode ? revSnapLabel : '')
      });
      mainCtx.restore();

      updateOverlaysAfterRender(shape, res.plane, res.section);
    };

    const requestRender = () => {
      if (rafId || renderQueued) return;
      renderQueued = true;
      requestAnimationFrame(() => {
        renderQueued = false;
        if (!rafId) renderStudio();
      });
    };

    // 최단 동치각 카메라 전환 (다회전 후 역회전 0%)
    const animateCameraTo = (targetYaw, targetPitch) => {
      const shortestTargetYaw = state.yaw + solidNormalizeAngleRad(targetYaw - state.yaw);
      camAnim = {
        sy: state.yaw,
        sp: state.pitch,
        ty: shortestTargetYaw,
        tp: solidClamp(targetPitch, -1.53, 1.53),
        t0: performance.now(),
        dur: 340
      };
      startLoopIfNeeded();
    };

    const tickLoop = (now) => {
      rafId = 0;
      if (!this.isSolidStudioOpen || isReplayLocked()) return;
      const dt = Math.min(0.05, (now - lastTick) / 1000);
      lastTick = now;
      let keepGoing = false;

      if (netAnimDir !== 0) {
        state.unfold += netAnimDir * dt * 0.68;
        if (state.unfold >= 1) {
          state.unfold = 1;
          netAnimDir = 0;
        } else if (state.unfold <= 0) {
          state.unfold = 0;
          netAnimDir = 0;
        } else {
          keepGoing = true;
        }
        syncNetSliderUI();
      }

      if (camAnim) {
        const u = Math.min(1, (now - camAnim.t0) / camAnim.dur);
        const ease = 1 - Math.pow(1 - u, 3);
        state.yaw = camAnim.sy + (camAnim.ty - camAnim.sy) * ease;
        state.pitch = camAnim.sp + (camAnim.tp - camAnim.sp) * ease;
        if (u >= 1) camAnim = null;
        else keepGoing = true;
      }

      renderStudio();
      recordSolidStudioAudioState(!keepGoing);
      if (keepGoing) {
        rafId = requestAnimationFrame(tickLoop);
      }
    };

    const startLoopIfNeeded = () => {
      if (rafId || !this.isSolidStudioOpen || isReplayLocked()) return;
      lastTick = performance.now();
      rafId = requestAnimationFrame(tickLoop);
    };

    // --- 논리 좌표(880×570) 기준 포인터 히트테스트 & 스냅 ---
    const getLogicalPtFromClient = (clientX, clientY) => {
      const rect = mainCv.getBoundingClientRect();
      const rw = Math.max(1, rect.width);
      const rh = Math.max(1, rect.height);
      return {
        x: (clientX - rect.left) * (SOLID_LOGICAL_W / rw),
        y: (clientY - rect.top) * (SOLID_LOGICAL_H / rh)
      };
    };

    const unprojectToZ0Plane = (cam, mx, my) => {
      const camX = (mx - cam.cx) / cam.scale + (cam.camMidX || 0);
      const camY = (cam.cy - my) / cam.scale + (cam.camMidY || 0);
      const cy = Math.cos(state.yaw);
      const sy = Math.sin(state.yaw);
      const cp = Math.cos(state.pitch);
      const sp = Math.sin(state.pitch);
      const cySafe = Math.abs(cy) < 0.22 ? (cy < 0 ? -0.22 : 0.22) : cy;
      const cpSafe = Math.abs(cp) < 0.22 ? (cp < 0 ? -0.22 : 0.22) : cp;
      const wx = camX / cySafe;
      const wy = (camY - wx * sy * sp) / cpSafe;
      return [wx, wy, 0];
    };

    const hitTestRevCutHandles = (shape, cam, mx, my) => {
      const plane = solidGetRevCutPlane(shape, state);
      const p1 = cam.project(plane.h1);
      const p2 = cam.project(plane.h2);
      if (Math.hypot(mx - p1.x, my - p1.y) <= 20) return { part: 'h1', plane };
      if (Math.hypot(mx - p2.x, my - p2.y) <= 20) return { part: 'h2', plane };

      const dx = p2.x - p1.x;
      const dy = p2.y - p1.y;
      const len2 = dx * dx + dy * dy;
      if (len2 > 1e-3) {
        const t = solidClamp(((mx - p1.x) * dx + (my - p1.y) * dy) / len2, 0.08, 0.92);
        const px = p1.x + dx * t;
        const py = p1.y + dy * t;
        if (Math.hypot(mx - px, my - py) <= 14) {
          return { part: 'line', plane };
        }
      }
      return null;
    };

    const snapRevAngle = (shape, rawPhi) => {
      revSnapLabel = '';
      if (!isEffectiveMagnetOn()) return rawPhi;

      const cands = [
        { ang: 0, label: '가로 0° (원)' },
        { ang: Math.PI, label: '가로 0° (원)' },
        { ang: -Math.PI, label: '가로 0° (원)' },
        { ang: Math.PI * 0.5, label: '세로 90°' },
        { ang: -Math.PI * 0.5, label: '세로 90°' }
      ];

      if (shape.revType === 'cone') {
        const gen = Math.atan2(shape.H, shape.R);
        cands.push(
          { ang: gen, label: '모선 평행 (포물선)' },
          { ang: -gen, label: '모선 평행 (포물선)' },
          { ang: Math.PI - gen, label: '모선 평행 (포물선)' },
          { ang: -Math.PI + gen, label: '모선 평행 (포물선)' }
        );
      } else if (shape.revType === 'cylinder') {
        const diag = Math.atan2(shape.H, shape.R * 2);
        cands.push(
          { ang: diag, label: '대각선 사선' },
          { ang: -diag, label: '대각선 사선' },
          { ang: Math.PI - diag, label: '대각선 사선' },
          { ang: -Math.PI + diag, label: '대각선 사선' }
        );
      }

      const TH = (3.4 * Math.PI) / 180;
      let bestAng = rawPhi;
      let bestDiff = TH;
      for (let i = 0; i < cands.length; i++) {
        const diff = Math.abs(solidNormalizeAngleRad(rawPhi - cands[i].ang));
        if (diff <= bestDiff) {
          bestDiff = diff;
          bestAng = solidNormalizeAngleRad(cands[i].ang);
          revSnapLabel = cands[i].label;
        }
      }
      return bestAng;
    };

    const findNearestPolyEdgeSnap = (poly, cam, mx, my, maxPxDist, dragOpts) => {
      let best = null;
      let bestScore = maxPxDist;
      const useMagnet = isEffectiveMagnetOn();
      const isDragging = Boolean(dragOpts && dragOpts.isDragging);
      const curEdgeIdx = (dragOpts && typeof dragOpts.curEdgeIdx === 'number') ? dragOpts.curEdgeIdx : -1;
      const faceFront = poly.faces.map((f) => cam.vecToCam(f.normal)[2] > 1e-5);
      const curEdge = (curEdgeIdx >= 0 && poly.edges[curEdgeIdx]) ? poly.edges[curEdgeIdx] : null;

      let onCurrentMidRail = false;
      if (isDragging && curEdge) {
        const ca = cam.project(poly.verts[curEdge.v0]);
        const cb = cam.project(poly.verts[curEdge.v1]);
        const cdx = cb.x - ca.x, cdy = cb.y - ca.y;
        const clen2 = cdx * cdx + cdy * cdy;
        if (clen2 > 1e-3) {
          const ct = solidClamp(((mx - ca.x) * cdx + (my - ca.y) * cdy) / clen2, 0, 1);
          const cDist = Math.hypot(mx - (ca.x + cdx * ct), my - (ca.y + cdy * ct));
          if (cDist <= 18 && ct > 0.10 && ct < 0.90) {
            onCurrentMidRail = true;
          }
        }
      }

      poly.edges.forEach((e, eIdx) => {
        const isVisibleSolid = e.faces.some((fi) => faceFront[fi]);
        if (isDragging && !isVisibleSolid && eIdx !== curEdgeIdx) return;

        if (onCurrentMidRail && eIdx !== curEdgeIdx) {
          const sharesVertex = (e.v0 === curEdge.v0 || e.v0 === curEdge.v1 || e.v1 === curEdge.v0 || e.v1 === curEdge.v1);
          if (!sharesVertex) return;
        }

        const a3 = poly.verts[e.v0];
        const b3 = poly.verts[e.v1];
        const pa = cam.project(a3);
        const pb = cam.project(b3);
        const dx = pb.x - pa.x;
        const dy = pb.y - pa.y;
        const len2 = dx * dx + dy * dy;
        if (len2 < 1e-3) return;

        const t = solidClamp(((mx - pa.x) * dx + (my - pa.y) * dy) / len2, 0, 1);
        const px = pa.x + dx * t;
        const py = pa.y + dy * t;
        const dist = Math.hypot(mx - px, my - py);
        if (dist > maxPxDist) return;

        const hiddenPenalty = isVisibleSolid ? 0 : 14;
        const railBonus = (isDragging && eIdx === curEdgeIdx && isVisibleSolid) ? -5.5 : 0;
        const zBias = -((pa.z + pb.z) * 0.5) * 0.35;
        const score = dist + hiddenPenalty + railBonus + zBias;

        if (score < bestScore) {
          let snappedT = t;
          let isVertex = false;
          let isMid = false;

          if (useMagnet) {
            const segPxLen = Math.sqrt(len2);
            const vSnapTh = Math.min(0.16, 15 / Math.max(30, segPxLen));
            const mSnapTh = Math.min(0.11, 11 / Math.max(30, segPxLen));
            if (t <= vSnapTh) {
              snappedT = 0; isVertex = true;
            } else if (t >= 1 - vSnapTh) {
              snappedT = 1; isVertex = true;
            } else if (Math.abs(t - 0.5) <= mSnapTh) {
              snappedT = 0.5; isMid = true;
            }
          }

          bestScore = score;
          best = {
            edgeIdx: eIdx,
            t: snappedT,
            pos3: solidV3.lerp(a3, b3, snappedT),
            isVertex,
            isMid
          };
        }
      });

      return best;
    };

    const findHitExistingCutPoint = (poly, cam, mx, my) => {
      let bestIdx = -1;
      let bestD = 20;
      state.cutPoints.forEach((cp, idx) => {
        const sp = cam.project(solidGetPolyCutPoint3D(poly, cp));
        const d = Math.hypot(mx - sp.x, my - sp.y);
        if (d < bestD) {
          bestD = d;
          bestIdx = idx;
        }
      });
      return bestIdx;
    };

    const isDuplicateCutPoint = (poly, pos3, ignoreIdx) => {
      for (let i = 0; i < state.cutPoints.length; i++) {
        if (i === ignoreIdx) continue;
        const p = solidGetPolyCutPoint3D(poly, state.cutPoints[i]);
        if (solidV3.dist(p, pos3) < 0.04) return true;
      }
      return false;
    };

    const getSolidStudioCardState = () => ({
      v: 1,
      shapeId: state.shapeId,
      mode: state.mode,
      yaw: r4(state.yaw),
      pitch: r4(state.pitch),
      zoom: r4(state.zoom),
      polyMagnet: Boolean(state.polyMagnet),
      cutPoints: state.cutPoints.map((cp) => ({ edgeIdx: cp.edgeIdx, t: r4(cp.t) })),
      polySlideActive: Boolean(state.polySlideActive),
      polySlideRatio: r4(state.polySlideRatio),
      halfViewMode: state.halfViewMode,
      showTrueShape: Boolean(state.showTrueShape),
      revPreset: state.revPreset,
      revPhi: r4(state.revPhi),
      revD: r4(state.revD),
      unfold: r4(state.unfold),
      netPatternIdx: state.netPatternIdx,
      showMatchVerts: Boolean(state.showMatchVerts)
    });

    const closeModal = (closeOpts = null) => {
      if (!this.isSolidStudioOpen) return;
      this.isSolidStudioOpen = false;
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
        this.closeToolkitModalSession('solid_geom_studio');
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
        typeof initialState.shapeId === 'string' &&
        SOLID_SHAPES_CATALOG[initialState.shapeId]
      );

      state = solidNormalizeStateData(hasValidState ? initialState : null);

      const openedFromViewer = Boolean(
        typeof this._isViewerOrReplayBlockingEdit === 'function' &&
        this._isViewerOrReplayBlockingEdit()
      );
      if (btnArchive) {
        btnArchive.style.display = openedFromViewer ? 'none' : '';
      }

      this.isSolidStudioOpen = true;
      lastAppliedReplayStaticSig = '';
      modal.style.display = 'flex';
      modal.classList.add('show');
      syncSolidStudioScale();
      syncUIControls();
      renderStudio();

      if (typeof this.openToolkitModalSession === 'function') {
        this.openToolkitModalSession('solid_geom_studio', () => closeModal({ fromSession: true }));
      }

      requestAnimationFrame(() => {
        if (!this.isSolidStudioOpen || isReplayLocked()) return;
        syncSolidStudioScale();
        syncUIControls();
        renderStudio();
        recordSolidStudioAudioState(true);
      });
    };

    // --- 캔버스 포인터 입력 ---
    mainCv.addEventListener('pointerdown', (ev) => {
      if (isReplayLocked()) return;
      if (ev.button !== undefined && ev.button !== 0) return;
      ev.preventDefault();
      try { mainCv.setPointerCapture(ev.pointerId); } catch (_) { }

      const { x, y } = getLogicalPtFromClient(ev.clientX, ev.clientY);
      const cam = solidMakeCamera(state, SOLID_LOGICAL_W, SOLID_LOGICAL_H, false);
      const shape = SOLID_SHAPES_CATALOG[state.shapeId] || SOLID_SHAPES_CATALOG.cube;

      pointerState.isDown = true;
      pointerState.pointerId = ev.pointerId;
      pointerState.downX = x;
      pointerState.downY = y;
      pointerState.lastX = x;
      pointerState.lastY = y;
      pointerState.movedDist = 0;
      pointerState.draggingPointIdx = -1;
      pointerState.pendingEdgeTap = false;
      pointerState.revDragMode = null;
      revSnapLabel = '';
      pointerState.isOrbiting = false;

      if (state.mode === 'section' && shape.kind === 'poly') {
        const hitIdx = findHitExistingCutPoint(shape, cam, x, y);
        if (hitIdx >= 0) {
          pointerState.draggingPointIdx = hitIdx;
          renderStudio();
          recordSolidStudioAudioState(true);
          return;
        }
        if (state.cutPoints.length < 3) {
          const cand = findNearestPolyEdgeSnap(shape, cam, x, y, 26);
          if (cand && !isDuplicateCutPoint(shape, cand.pos3, -1)) {
            pointerState.pendingEdgeTap = true;
            return;
          }
        }
      } else if (state.mode === 'section' && shape.kind === 'rev') {
        const hitRev = hitTestRevCutHandles(shape, cam, x, y);
        if (hitRev) {
          pointerState.revDragMode = hitRev.part;
          pointerState.revAnchor3 = hitRev.part === 'h1' ? hitRev.plane.h2 : hitRev.plane.h1;
          pointerState.revStartM3 = unprojectToZ0Plane(cam, x, y);
          pointerState.revStartD = hitRev.plane.d;
          renderStudio();
          recordSolidStudioAudioState(true);
          return;
        }
      }

      pointerState.isOrbiting = true;
      mainCv.classList.add('is-grabbing');
    });

    mainCv.addEventListener('pointermove', (ev) => {
      if (isReplayLocked()) return;
      const { x, y } = getLogicalPtFromClient(ev.clientX, ev.clientY);
      const cam = solidMakeCamera(state, SOLID_LOGICAL_W, SOLID_LOGICAL_H, false);
      const shape = SOLID_SHAPES_CATALOG[state.shapeId] || SOLID_SHAPES_CATALOG.cube;

      if (!pointerState.isDown) {
        if (state.mode === 'section' && shape.kind === 'poly') {
          const hitIdx = findHitExistingCutPoint(shape, cam, x, y);
          const prevHit = hoverCutIdx;
          const prevSnap = hoverSnap;
          hoverCutIdx = hitIdx;
          if (hitIdx >= 0) {
            hoverSnap = null;
            mainCv.classList.add('is-pointing');
          } else if (state.cutPoints.length < 3) {
            const snap = findNearestPolyEdgeSnap(shape, cam, x, y, 24);
            hoverSnap = (snap && !isDuplicateCutPoint(shape, snap.pos3, -1)) ? snap : null;
            mainCv.classList.toggle('is-pointing', Boolean(hoverSnap));
          } else {
            hoverSnap = null;
            mainCv.classList.remove('is-pointing');
          }
          if (prevHit !== hoverCutIdx || prevSnap !== hoverSnap) {
            requestRender();
            recordSolidStudioAudioState(false);
          }
        } else if (state.mode === 'section' && shape.kind === 'rev') {
          const hitRev = hitTestRevCutHandles(shape, cam, x, y);
          const nextHover = hitRev ? hitRev.part : null;
          if (hoverRevPart !== nextHover) {
            hoverRevPart = nextHover;
            requestRender();
            recordSolidStudioAudioState(false);
          }
          mainCv.classList.toggle('is-pointing', Boolean(nextHover));
        } else {
          hoverSnap = null;
          hoverCutIdx = -1;
          hoverRevPart = null;
          mainCv.classList.remove('is-pointing');
        }
        return;
      }

      const dx = x - pointerState.lastX;
      const dy = y - pointerState.lastY;
      pointerState.lastX = x;
      pointerState.lastY = y;
      pointerState.movedDist += Math.hypot(dx, dy);
      const dispFromDown = Math.hypot(x - pointerState.downX, y - pointerState.downY);

      if (pointerState.draggingPointIdx >= 0 && shape.kind === 'poly') {
        if (dispFromDown < 3 && pointerState.movedDist < 4) return;
        const curCp = state.cutPoints[pointerState.draggingPointIdx];
        const snap = findNearestPolyEdgeSnap(shape, cam, x, y, 58, {
          isDragging: true,
          curEdgeIdx: curCp ? curCp.edgeIdx : -1
        });
        if (snap && !isDuplicateCutPoint(shape, snap.pos3, pointerState.draggingPointIdx)) {
          state.cutPoints[pointerState.draggingPointIdx] = { edgeIdx: snap.edgeIdx, t: snap.t };
          state.polySlideActive = false;
          syncPolySliderFromBasePlane();
          renderStudio();
          recordSolidStudioAudioState(false);
        }
        return;
      }

      if (pointerState.revDragMode && shape.kind === 'rev') {
        const curM3 = unprojectToZ0Plane(cam, x, y);
        if (pointerState.revDragMode === 'h1' || pointerState.revDragMode === 'h2') {
          const diff = pointerState.revDragMode === 'h2'
            ? solidV3.sub(curM3, pointerState.revAnchor3)
            : solidV3.sub(pointerState.revAnchor3, curM3);
          if (Math.hypot(diff[0], diff[1]) > 0.08) {
            const rawPhi = Math.atan2(diff[1], diff[0]);
            const snappedPhi = snapRevAngle(shape, rawPhi);
            const n = [-Math.sin(snappedPhi), Math.cos(snappedPhi), 0];
            const bounds = solidGetRevProjBounds(shape, n);
            state.revPhi = snappedPhi;
            state.revD = solidClamp(solidV3.dot(n, pointerState.revAnchor3), bounds.effMin, bounds.effMax);
            syncRevPresetFromPhi();
            renderStudio();
            recordSolidStudioAudioState(false);
          }
        } else if (pointerState.revDragMode === 'line') {
          const n = [-Math.sin(state.revPhi), Math.cos(state.revPhi), 0];
          const bounds = solidGetRevProjBounds(shape, n);
          const delta = solidV3.sub(curM3, pointerState.revStartM3);
          let nextD = pointerState.revStartD + solidV3.dot(n, delta);
          revSnapLabel = '';
          if (isEffectiveMagnetOn() && Math.abs(nextD) <= 0.055 && bounds.effMin <= 0 && bounds.effMax >= 0) {
            nextD = 0;
            revSnapLabel = '중심 통과';
          }
          state.revD = solidClamp(nextD, bounds.effMin, bounds.effMax);
          renderStudio();
          recordSolidStudioAudioState(false);
        }
        return;
      }

      if (pointerState.pendingEdgeTap && dispFromDown >= ORBIT_START_THRESHOLD_PX) {
        pointerState.pendingEdgeTap = false;
        pointerState.isOrbiting = true;
        mainCv.classList.add('is-grabbing');
      }

      if (pointerState.isOrbiting && dispFromDown >= 3) {
        camAnim = null;
        state.yaw += dx * 0.0085;
        state.pitch = solidClamp(state.pitch + dy * 0.0085, -1.53, 1.53);
        renderStudio();
        recordSolidStudioAudioState(false);
      }
    });

    const handlePointerEnd = (ev) => {
      if (!pointerState.isDown) return;
      try {
        if (pointerState.pointerId !== null) mainCv.releasePointerCapture(pointerState.pointerId);
      } catch (_) { }

      const { x, y } = getLogicalPtFromClient(ev.clientX, ev.clientY);
      const dispFromDown = Math.hypot(x - pointerState.downX, y - pointerState.downY);
      const isCleanTap = dispFromDown < TAP_DISPLACEMENT_MAX_PX && pointerState.movedDist < TAP_ACCUM_MAX_PX;
      const shape = SOLID_SHAPES_CATALOG[state.shapeId] || SOLID_SHAPES_CATALOG.cube;

      if (!isReplayLocked() && ev.type !== 'pointercancel' && isCleanTap && state.mode === 'section' && shape.kind === 'poly') {
        const cam = solidMakeCamera(state, SOLID_LOGICAL_W, SOLID_LOGICAL_H, false);
        if (pointerState.draggingPointIdx >= 0) {
          state.cutPoints.splice(pointerState.draggingPointIdx, 1);
          hoverCutIdx = -1;
          state.polySlideActive = false;
          if (state.cutPoints.length < 3) {
            state.halfViewMode = 0;
          }
          syncUIControls();
        } else if (state.cutPoints.length < 3) {
          const snap = findNearestPolyEdgeSnap(shape, cam, x, y, 26);
          if (snap && !isDuplicateCutPoint(shape, snap.pos3, -1)) {
            state.cutPoints.push({ edgeIdx: snap.edgeIdx, t: snap.t });
            state.polySlideActive = false;
            hoverSnap = null;
            syncUIControls();
          }
        }
      }

      pointerState.isDown = false;
      pointerState.pointerId = null;
      pointerState.draggingPointIdx = -1;
      pointerState.pendingEdgeTap = false;
      pointerState.revDragMode = null;
      revSnapLabel = '';
      pointerState.isOrbiting = false;
      mainCv.classList.remove('is-grabbing');
      renderStudio();
      recordSolidStudioAudioState(true);
    };

    mainCv.addEventListener('pointerup', handlePointerEnd);
    mainCv.addEventListener('pointercancel', handlePointerEnd);

    mainCv.addEventListener('wheel', (ev) => {
      if (isReplayLocked()) return;
      ev.preventDefault();
      const factor = ev.deltaY < 0 ? 1.07 : 0.93;
      state.zoom = solidClamp(state.zoom * factor, 0.65, 1.75);
      renderStudio();
      recordSolidStudioAudioState(true);
    }, { passive: false });

    // --- UI 버튼 & 슬라이더 바인딩 ---
    shapeBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        if (isReplayLocked()) return;
        const nextId = btn.dataset.shape;
        if (!SOLID_SHAPES_CATALOG[nextId] || nextId === state.shapeId) return;
        state.shapeId = nextId;
        if (SOLID_SHAPES_CATALOG[nextId].noNet && state.mode === 'net') {
          state.mode = 'section';
        }
        netAnimDir = 0;
        state.cutPoints = [];
        state.polySlideActive = false;
        state.polySlideRatio = 0.5;
        state.halfViewMode = 0;
        state.netPatternIdx = 0;
        if (SOLID_SHAPES_CATALOG[nextId].kind === 'rev') {
          const isCone = nextId === 'cone';
          if (state.revPreset === 'horiz') {
            state.revPhi = 0;
            state.revD = isCone ? -0.12 : 0;
          } else if (state.revPreset === 'vert') {
            state.revPhi = Math.PI * 0.5;
            state.revD = 0;
          } else {
            state.revPreset = 'slant';
            state.revPhi = (32 * Math.PI) / 180;
            state.revD = isCone ? -0.12 : 0;
          }
        }
        hoverSnap = null;
        hoverCutIdx = -1;
        state.zoom = 1.0;
        syncUIControls();
        animateCameraTo(-0.62, state.mode === 'net' && state.unfold > 0.7 ? 1.15 : 0.44);
        recordSolidStudioAudioState(true);
      });
    });

    if (tabModeSection) {
      tabModeSection.addEventListener('click', () => {
        if (isReplayLocked() || state.mode === 'section') return;
        state.mode = 'section';
        netAnimDir = 0;
        state.zoom = 1.0;
        syncUIControls();
        animateCameraTo(-0.62, 0.44);
        recordSolidStudioAudioState(true);
      });
    }

    if (tabModeNet) {
      tabModeNet.addEventListener('click', () => {
        if (isReplayLocked()) return;
        const shape = SOLID_SHAPES_CATALOG[state.shapeId];
        if (!shape || shape.noNet || state.mode === 'net') return;
        state.mode = 'net';
        state.zoom = 1.0;
        syncUIControls();
        renderStudio();
        recordSolidStudioAudioState(true);
      });
    }

    const toggleMagnet = () => {
      if (isReplayLocked()) return;
      state.polyMagnet = !state.polyMagnet;
      syncUIControls();
      renderStudio();
      recordSolidStudioAudioState(true);
    };
    if (btnPolyMagnet) btnPolyMagnet.addEventListener('click', toggleMagnet);
    if (btnRevMagnet) btnRevMagnet.addEventListener('click', toggleMagnet);

    if (rngPolyOffset) {
      rngPolyOffset.addEventListener('pointerdown', () => { isDraggingSlider = true; });
      const endPolySlide = () => {
        if (isDraggingSlider) {
          isDraggingSlider = false;
          recordSolidStudioAudioState(true);
        }
      };
      rngPolyOffset.addEventListener('pointerup', endPolySlide);
      rngPolyOffset.addEventListener('pointercancel', endPolySlide);
      rngPolyOffset.addEventListener('change', endPolySlide);
      rngPolyOffset.addEventListener('input', () => {
        if (isReplayLocked() || state.cutPoints.length < 3) return;
        state.polySlideActive = true;
        state.polySlideRatio = solidClamp(Number(rngPolyOffset.value) / 1000, 0, 1);
        renderStudio();
        recordSolidStudioAudioState(false);
      });
      rngPolyOffset.addEventListener('dblclick', () => {
        if (isReplayLocked()) return;
        state.polySlideActive = false;
        syncPolySliderFromBasePlane();
        renderStudio();
        recordSolidStudioAudioState(true);
      });
    }

    const cycleHalfView = () => {
      if (isReplayLocked()) return;
      state.halfViewMode = (state.halfViewMode + 1) % 3;
      syncHalfViewButtons();
      renderStudio();
      recordSolidStudioAudioState(true);
    };
    if (btnHalfViewPoly) btnHalfViewPoly.addEventListener('click', cycleHalfView);
    if (btnHalfViewRev) btnHalfViewRev.addEventListener('click', cycleHalfView);

    const toggleTrueShape = () => {
      if (isReplayLocked()) return;
      state.showTrueShape = !state.showTrueShape;
      syncUIControls();
      renderStudio();
      recordSolidStudioAudioState(true);
    };
    if (btnTrueShapePoly) btnTrueShapePoly.addEventListener('click', toggleTrueShape);
    if (btnTrueShapeRev) btnTrueShapeRev.addEventListener('click', toggleTrueShape);

    if (btnClearPoints) {
      btnClearPoints.addEventListener('click', () => {
        if (isReplayLocked()) return;
        state.cutPoints = [];
        state.polySlideActive = false;
        state.polySlideRatio = 0.5;
        state.halfViewMode = 0;
        syncUIControls();
        renderStudio();
        recordSolidStudioAudioState(true);
      });
    }

    revPresetBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        if (isReplayLocked()) return;
        const p = btn.dataset.revPreset;
        state.revPreset = p;
        const isCone = state.shapeId === 'cone';
        if (p === 'horiz') {
          state.revPhi = 0;
          state.revD = isCone ? -0.12 : 0;
        } else if (p === 'slant') {
          state.revPhi = (32 * Math.PI) / 180;
          state.revD = isCone ? -0.12 : 0;
        } else if (p === 'vert') {
          state.revPhi = Math.PI * 0.5;
          state.revD = 0;
        }
        updateRevPresetHighlight();
        if (Math.abs(Math.cos(state.yaw)) < 0.45) {
          animateCameraTo(-0.55, 0.38);
        } else {
          renderStudio();
        }
        recordSolidStudioAudioState(true);
      });
    });

    if (rngUnfold) {
      rngUnfold.addEventListener('pointerdown', () => { isDraggingSlider = true; });
      const endUnfoldSlide = () => {
        if (isDraggingSlider) {
          isDraggingSlider = false;
          recordSolidStudioAudioState(true);
        }
      };
      rngUnfold.addEventListener('pointerup', endUnfoldSlide);
      rngUnfold.addEventListener('pointercancel', endUnfoldSlide);
      rngUnfold.addEventListener('change', endUnfoldSlide);
      rngUnfold.addEventListener('input', () => {
        if (isReplayLocked()) return;
        netAnimDir = 0;
        state.unfold = solidClamp(Number(rngUnfold.value) / 100, 0, 1);
        syncNetSliderUI();
        renderStudio();
        recordSolidStudioAudioState(false);
      });
    }

    if (btnPlayNet) {
      btnPlayNet.addEventListener('click', () => {
        if (isReplayLocked()) return;
        if (netAnimDir !== 0) {
          netAnimDir = 0;
          syncNetSliderUI();
          recordSolidStudioAudioState(true);
        } else {
          netAnimDir = state.unfold >= 0.99 ? -1 : 1;
          if (netAnimDir === 1 && state.pitch < 0.78) {
            animateCameraTo(state.yaw, 0.92);
          } else if (netAnimDir === -1 && state.pitch > 0.75) {
            animateCameraTo(-0.62, 0.44);
          }
          syncNetSliderUI();
          startLoopIfNeeded();
          recordSolidStudioAudioState(true);
        }
      });
    }

    if (btnNetPattern) {
      btnNetPattern.addEventListener('click', () => {
        if (isReplayLocked()) return;
        const shape = SOLID_SHAPES_CATALOG[state.shapeId];
        if (!shape || !shape.netPatterns) return;
        state.netPatternIdx = (state.netPatternIdx + 1) % shape.netPatterns.length;
        if (state.unfold < 0.15) {
          netAnimDir = 1;
          if (state.pitch < 0.78) {
            animateCameraTo(state.yaw, 0.92);
          }
          startLoopIfNeeded();
        }
        syncUIControls();
        renderStudio();
        recordSolidStudioAudioState(true);
      });
    }

    if (btnMatchVerts) {
      btnMatchVerts.addEventListener('click', () => {
        if (isReplayLocked()) return;
        state.showMatchVerts = !state.showMatchVerts;
        syncUIControls();
        renderStudio();
        recordSolidStudioAudioState(true);
      });
    }

    if (btnTopViewNet) {
      btnTopViewNet.addEventListener('click', () => {
        if (isReplayLocked()) return;
        netAnimDir = 0;
        if (state.unfold < 0.2) {
          state.unfold = 1;
          syncNetSliderUI();
        }
        state.zoom = 1.0;
        animateCameraTo(0, 1.56);
        recordSolidStudioAudioState(true);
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

        const curState = getSolidStudioCardState();
        const exported = this.renderSolidStudioBoardCardDiagram(curState);
        if (!exported || !exported.rendered) return;

        const shape = SOLID_SHAPES_CATALOG[curState.shapeId] || SOLID_SHAPES_CATALOG.cube;
        const modeTitle = curState.mode === 'net' ? '전개도' : '단면';
        const cardTitle = `${shape.name} · ${modeTitle}`;

        const toolkitCardPayload = {
          toolId: 'solid_geom_studio',
          title: cardTitle,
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
          this._pushWorkspaceUndoSnapshot(`↺ ${cardTitle} 삽입 취소됨`, `↻ ${cardTitle} 다시 삽입됨`);
        }

        closeModal();

        const vw = window.innerWidth || 1280;
        const vh = window.innerHeight || 800;
        const insertCardW = Math.round(Math.min(480, Math.max(320, vw * 0.35)));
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
          this.showToast(`${cardTitle}을(를) 캔버스에 삽입했습니다.`);
        }
      });
    }

    // [필수 패치 4] 전역 키보드·포커스·리사이즈 완전 격리 (모달 열려 있을 때만 동작)
    window.addEventListener('keydown', (e) => {
      if (!this.isSolidStudioOpen || isReplayLocked()) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        closeModal();
        return;
      }
      const nextAlt = Boolean(e.altKey);
      if (altPressed !== nextAlt) {
        altPressed = nextAlt;
        syncMagnetVisualState();
        requestRender();
        recordSolidStudioAudioState(true);
      }
    });

    window.addEventListener('keyup', (e) => {
      if (!this.isSolidStudioOpen || isReplayLocked()) return;
      const nextAlt = Boolean(e.altKey);
      if (altPressed !== nextAlt) {
        altPressed = nextAlt;
        syncMagnetVisualState();
        requestRender();
        recordSolidStudioAudioState(true);
      }
    });

    window.addEventListener('blur', () => {
      if (!this.isSolidStudioOpen) return;
      if (altPressed || isDraggingSlider) {
        altPressed = false;
        isDraggingSlider = false;
        syncMagnetVisualState();
        requestRender();
      }
    });

    window.addEventListener('resize', () => {
      if (!this.isSolidStudioOpen) return;
      syncSolidStudioScale();
      syncUIControls();
      renderStudio();
    });

    // =========================================================================
    // 입체도형 · 전개도 리플레이 표준 브리지 & /stage/mp4/ 풀 UI 100% 순수 벡터 합성
    // =========================================================================
    this._isSolidStudioActivelyAnimating = () => Boolean(
      this.isSolidStudioOpen && (rafId || netAnimDir !== 0 || camAnim || pointerState.isDown || isDraggingSlider)
    );

    this._getSolidStudioActiveCursorKind = (targetEl, isPointerDown, clientX, clientY) => {
      if (pointerState.isDown) {
        if (pointerState.isOrbiting || pointerState.draggingPointIdx >= 0 || pointerState.revDragMode) {
          return 'grabbing';
        }
        return 'pointer';
      }
      if (isDraggingSlider) return 'grabbing';
      if (targetEl && typeof targetEl.closest === 'function') {
        if (targetEl.closest('button, a, label, input[type="range"], [role="button"]')) return 'pointer';
        if (targetEl === mainCv || targetEl.closest('#solidStudioCanvas')) {
          if (typeof clientX === 'number' && typeof clientY === 'number') {
            const pt = getLogicalPtFromClient(clientX, clientY);
            const cam = solidMakeCamera(state, SOLID_LOGICAL_W, SOLID_LOGICAL_H, false);
            const shape = SOLID_SHAPES_CATALOG[state.shapeId] || SOLID_SHAPES_CATALOG.cube;
            if (state.mode === 'section' && shape.kind === 'poly') {
              if (findHitExistingCutPoint(shape, cam, pt.x, pt.y) >= 0) return isPointerDown ? 'grabbing' : 'grab';
              if (state.cutPoints.length < 3 && findNearestPolyEdgeSnap(shape, cam, pt.x, pt.y, 24)) return 'pointer';
            } else if (state.mode === 'section' && shape.kind === 'rev') {
              if (hitTestRevCutHandles(shape, cam, pt.x, pt.y)) return isPointerDown ? 'grabbing' : 'grab';
            }
          }
          return isPointerDown ? 'grabbing' : 'grab';
        }
      }
      return 'arrow';
    };

    this._captureSolidStudioReplayState = () => {
      if (!this.isSolidStudioOpen) return null;
      const curPin = pointerState.draggingPointIdx >= 0 ? pointerState.draggingPointIdx : hoverCutIdx;
      const curRev = pointerState.revDragMode || hoverRevPart || '';
      return {
        staticState: {
          v: 1,
          sh: state.shapeId,
          md: state.mode,
          mag: Boolean(state.polyMagnet),
          hv: state.halfViewMode,
          ts: Boolean(state.showTrueShape),
          rp: state.revPreset,
          pat: state.netPatternIdx,
          mv: Boolean(state.showMatchVerts),
          nad: netAnimDir
        },
        dynState: {
          yaw: r4(state.yaw),
          pit: r4(state.pitch),
          zm: r4(state.zoom),
          cps: state.cutPoints.map((cp) => [cp.edgeIdx, r4(cp.t)]),
          psa: Boolean(state.polySlideActive),
          psr: r4(state.polySlideRatio),
          phi: r4(state.revPhi),
          rd: r4(state.revD),
          unf: r4(state.unfold),
          tOff: Boolean(state.polyMagnet && altPressed),
          hSnap: (hoverSnap && state.cutPoints.length < 3 && pointerState.draggingPointIdx < 0)
            ? [hoverSnap.edgeIdx, r4(hoverSnap.t), hoverSnap.isMid ? 1 : 0]
            : null,
          pin: curPin,
          dPin: pointerState.draggingPointIdx >= 0 ? 1 : 0,
          revP: curRev,
          rsl: pointerState.revDragMode ? String(revSnapLabel || '') : ''
        }
      };
    };

    this._lerpSolidStudioReplayState = (stA, dynA, stB, dynB, alpha) => {
      const lerp = (a, b) => (typeof a === 'number' && typeof b === 'number') ? (a + (b - a) * alpha) : a;
      const outDyn = dynA ? { ...dynA } : null;
      const sameShapeMode = Boolean(stA && stB && stA.sh === stB.sh && stA.md === stB.md);
      if (outDyn && dynB && sameShapeMode) {
        if (typeof dynA.yaw === 'number' && typeof dynB.yaw === 'number') outDyn.yaw = lerp(dynA.yaw, dynB.yaw);
        if (typeof dynA.pit === 'number' && typeof dynB.pit === 'number') outDyn.pit = lerp(dynA.pit, dynB.pit);
        if (typeof dynA.zm === 'number' && typeof dynB.zm === 'number') outDyn.zm = lerp(dynA.zm, dynB.zm);
        if (typeof dynA.unf === 'number' && typeof dynB.unf === 'number') outDyn.unf = lerp(dynA.unf, dynB.unf);
        if (typeof dynA.phi === 'number' && typeof dynB.phi === 'number') {
          const dPhi = solidNormalizeAngleRad(dynB.phi - dynA.phi);
          outDyn.phi = dynA.phi + dPhi * alpha;
        }
        if (typeof dynA.rd === 'number' && typeof dynB.rd === 'number') outDyn.rd = lerp(dynA.rd, dynB.rd);
        if (dynA.psa && dynB.psa && typeof dynA.psr === 'number' && typeof dynB.psr === 'number') {
          outDyn.psr = lerp(dynA.psr, dynB.psr);
        }
        if (Array.isArray(dynA.cps) && Array.isArray(dynB.cps) && dynA.cps.length === dynB.cps.length) {
          outDyn.cps = dynA.cps.map((rowA, idx) => {
            const rowB = dynB.cps[idx];
            if (Array.isArray(rowA) && Array.isArray(rowB) && rowA[0] === rowB[0]) {
              return [rowA[0], lerp(rowA[1], rowB[1])];
            }
            return rowA;
          });
        }
      }
      return { staticState: stA, dynState: outDyn };
    };

    this._applySolidStudioReplayState = (staticSt, dynSt, opts = null) => {
      stopAnimLoop();
      camAnim = null;
      pointerState.isDown = false;
      pointerState.draggingPointIdx = -1;
      pointerState.revDragMode = null;
      pointerState.isOrbiting = false;
      isDraggingSlider = false;

      const inReplay = Boolean(opts && opts.inReplay);
      const wasOpen = Boolean(this.isSolidStudioOpen && modal.classList.contains('show') && modal.style.display !== 'none');

      if (!wasOpen) {
        this.isSolidStudioOpen = true;
        this._activeToolkitModalId = 'solid_geom_studio';
        if (btnArchive) {
          const hideArchive = !inReplay && Boolean(typeof this._isViewerOrReplayBlockingEdit === 'function' && this._isViewerOrReplayBlockingEdit());
          btnArchive.style.display = hideArchive ? 'none' : '';
        }
        modal.style.display = 'flex';
        modal.classList.add('show');
        lastAppliedReplayStaticSig = '';
        syncSolidStudioScale();
      } else {
        const curMW = modal.clientWidth || 0;
        const curMH = modal.clientHeight || 0;
        if (curMW > 0 && curMH > 0 && (curMW !== lastScaledModalW || curMH !== lastScaledModalH)) {
          syncSolidStudioScale();
        }
      }

      if (staticSt && typeof staticSt === 'object') {
        const nextSig = JSON.stringify(staticSt);
        if (nextSig !== lastAppliedReplayStaticSig) {
          lastAppliedReplayStaticSig = nextSig;
          if (typeof staticSt.sh === 'string' && SOLID_SHAPES_CATALOG[staticSt.sh]) {
            state.shapeId = staticSt.sh;
          }
          state.mode = (staticSt.md === 'net' && !SOLID_SHAPES_CATALOG[state.shapeId].noNet) ? 'net' : 'section';
          state.polyMagnet = staticSt.mag !== false;
          state.halfViewMode = (staticSt.hv === 1 || staticSt.hv === 2) ? staticSt.hv : 0;
          state.showTrueShape = staticSt.ts !== false;
          if (staticSt.rp === 'horiz' || staticSt.rp === 'slant' || staticSt.rp === 'vert') {
            state.revPreset = staticSt.rp;
          }
          state.netPatternIdx = Math.max(0, Math.floor(Number(staticSt.pat) || 0));
          state.showMatchVerts = Boolean(staticSt.mv);
          netAnimDir = (staticSt.nad === 1 || staticSt.nad === -1) ? staticSt.nad : 0;
        }
      }

      const shape = SOLID_SHAPES_CATALOG[state.shapeId] || SOLID_SHAPES_CATALOG.cube;
      if (dynSt && typeof dynSt === 'object') {
        if (typeof dynSt.yaw === 'number' && isFinite(dynSt.yaw)) state.yaw = dynSt.yaw;
        if (typeof dynSt.pit === 'number' && isFinite(dynSt.pit)) state.pitch = solidClamp(dynSt.pit, -1.53, 1.53);
        if (typeof dynSt.zm === 'number' && isFinite(dynSt.zm)) state.zoom = solidClamp(dynSt.zm, 0.65, 1.75);
        if (typeof dynSt.unf === 'number' && isFinite(dynSt.unf)) state.unfold = solidClamp(dynSt.unf, 0, 1);
        if (typeof dynSt.phi === 'number' && isFinite(dynSt.phi)) state.revPhi = dynSt.phi;
        if (typeof dynSt.rd === 'number' && isFinite(dynSt.rd)) state.revD = dynSt.rd;
        state.polySlideActive = Boolean(dynSt.psa);
        if (typeof dynSt.psr === 'number' && isFinite(dynSt.psr)) state.polySlideRatio = solidClamp(dynSt.psr, 0, 1);

        if (shape.kind === 'poly' && Array.isArray(dynSt.cps)) {
          const nextCps = [];
          for (let i = 0; i < dynSt.cps.length && nextCps.length < 3; i++) {
            const row = dynSt.cps[i];
            if (!Array.isArray(row) || row.length < 2) continue;
            const eIdx = Math.floor(Number(row[0]));
            const tVal = Number(row[1]);
            if (eIdx >= 0 && eIdx < shape.edges.length && isFinite(tVal)) {
              nextCps.push({ edgeIdx: eIdx, t: solidClamp(tVal, 0, 1) });
            }
          }
          state.cutPoints = nextCps;
        } else if (shape.kind !== 'poly') {
          state.cutPoints = [];
        }

        replayTempMagnetOff = Boolean(dynSt.tOff);
        if (shape.kind === 'poly' && Array.isArray(dynSt.hSnap) && dynSt.hSnap.length >= 2) {
          const hsEdge = Math.floor(Number(dynSt.hSnap[0]));
          const hsT = solidClamp(Number(dynSt.hSnap[1]) || 0, 0, 1);
          const eObj = shape.edges[hsEdge];
          replayHoverSnap = eObj
            ? { edgeIdx: hsEdge, t: hsT, pos3: solidV3.lerp(shape.verts[eObj.v0], shape.verts[eObj.v1], hsT), isMid: Boolean(dynSt.hSnap[2]) }
            : null;
        } else {
          replayHoverSnap = null;
        }
        replayActivePinIdx = typeof dynSt.pin === 'number' ? dynSt.pin : -1;
        replayDraggingPin = Boolean(dynSt.dPin);
        replayActiveRevPart = dynSt.revP || null;
        replayRevSnapLabel = typeof dynSt.rsl === 'string' ? dynSt.rsl : '';
      } else {
        replayTempMagnetOff = false;
        replayHoverSnap = null;
        replayActivePinIdx = -1;
        replayDraggingPin = false;
        replayActiveRevPart = null;
        replayRevSnapLabel = '';
      }

      syncUIControls();
      renderStudio();
    };

    // /stage/mp4/ 동영상 변환기용 100% 순수 벡터 풀 UI 합성기 (헤더·3D 씬·좌측 도형독·우상단 실제단면·하단 바·슬라이더 전체 벡터 패스)
    this._renderSolidStudioModalToExportCanvas = (outCtx, helper) => {
      if (!this.isSolidStudioOpen || !modal || modal.style.display === 'none' || !helper) return false;
      const { fitScale, isLight, toOutRect, drawRoundBox } = helper;
      const cardEl = modal.querySelector('.solid-studio-card');
      const cardR = toOutRect(cardEl);
      if (!cardR) return false;

      const hdrScale = Math.max(0.25, fitScale);
      const bodyR = toOutRect(studioBody);
      const uiScale = Math.max(0.2, ((bodyR ? bodyR.stageW : cardR.stageW) / SOLID_LOGICAL_W) * fitScale);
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

      // 2) 상단 헤더 (입체도형 벡터 로고 + "입체도형 · 전개도" + [캔버스 삽입] + [×])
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
          const ly = logoR.y + logoR.h * 0.18;
          const lw = logoR.w * 0.64;
          const lh = logoR.h * 0.64;
          outCtx.save();
          outCtx.strokeStyle = isLight ? '#0f172a' : '#e2e8f0';
          outCtx.lineWidth = Math.max(1.1, 1.4 * hdrScale);
          outCtx.lineCap = 'round';
          outCtx.lineJoin = 'round';
          outCtx.beginPath();
          outCtx.moveTo(lx + lw * 0.5, ly + lh * 0.06);
          outCtx.lineTo(lx + lw * 0.94, ly + lh * 0.74);
          outCtx.lineTo(lx + lw * 0.5, ly + lh * 0.94);
          outCtx.lineTo(lx + lw * 0.06, ly + lh * 0.74);
          outCtx.closePath();
          outCtx.moveTo(lx + lw * 0.5, ly + lh * 0.06);
          outCtx.lineTo(lx + lw * 0.5, ly + lh * 0.94);
          outCtx.stroke();
          outCtx.setLineDash([1.6 * hdrScale, 1.8 * hdrScale]);
          outCtx.beginPath();
          outCtx.moveTo(lx + lw * 0.08, ly + lh * 0.74);
          outCtx.lineTo(lx + lw * 0.92, ly + lh * 0.74);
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
        outCtx.fillText((titleEl && titleEl.textContent ? titleEl.textContent.trim() : '입체도형 · 전개도'), titleX, hdrR.y + hdrR.h * 0.5);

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

      // 3) 본문 메인 3D 씬 — 출력 해상도에 100% 순수 벡터 직접 렌더링!
      const cvsR = toOutRect(mainCv) || bodyR;
      let exportSection = lastRenderedSection;
      if (cvsR) {
        outCtx.save();
        outCtx.beginPath();
        outCtx.rect(cvsR.x, cvsR.y, cvsR.w, cvsR.h);
        outCtx.clip();
        outCtx.translate(cvsR.x, cvsR.y);
        outCtx.scale(cvsR.w / SOLID_LOGICAL_W, cvsR.h / SOLID_LOGICAL_H);
        const sceneRes = solidRenderSceneToContext(outCtx, state, SOLID_LOGICAL_W, SOLID_LOGICAL_H, {
          forCard: false,
          isLight,
          isMono: false,
          hoverSnap: replayHoverSnap,
          activePinIdx: replayActivePinIdx,
          isDraggingPin: replayDraggingPin,
          activeRevPart: replayActiveRevPart,
          revSnapLabel: replayRevSnapLabel
        });
        exportSection = sceneRes.section;
        outCtx.restore();
      }

      // 4) 상단 초기 3점 선택 안내 캡슐 (#solidGuidePill)
      if (guidePill && !guidePill.hidden) {
        const gpR = toOutRect(guidePill);
        if (gpR) {
          drawRoundBox(gpR.x, gpR.y, gpR.w, gpR.h, gpR.h * 0.5);
          outCtx.fillStyle = isLight ? 'rgba(255, 255, 255, 0.94)' : 'rgba(15, 23, 42, 0.90)';
          outCtx.fill();
          outCtx.strokeStyle = isLight ? '#cbd5e1' : 'rgba(148, 163, 184, 0.25)';
          outCtx.lineWidth = Math.max(1, uiScale);
          outCtx.stroke();

          const dotEl = guidePill.querySelector('.solid-st-guide-dot');
          const dotR = toOutRect(dotEl);
          if (dotR) {
            outCtx.beginPath();
            outCtx.arc(dotR.x + dotR.w * 0.5, dotR.y + dotR.h * 0.5, Math.max(2, dotR.w * 0.5), 0, Math.PI * 2);
            outCtx.fillStyle = '#0284c7';
            outCtx.fill();
          }

          const gtR = toOutRect(guideText);
          if (gtR && guideText && guideText.textContent) {
            outCtx.fillStyle = isLight ? '#334155' : '#cbd5e1';
            outCtx.font = `700 ${Math.max(8, Math.round(12 * uiScale))}px "Pretendard", -apple-system, sans-serif`;
            outCtx.textAlign = 'left';
            outCtx.textBaseline = 'middle';
            outCtx.fillText(guideText.textContent.trim(), gtR.x, gtR.y + gtR.h * 0.5);
          }
        }
      }

      // 5) 우상단 [실제 단면] 미니 카드 (100% 순수 벡터 직접 합성)
      if (trueCard && trueCard.classList.contains('show') && exportSection) {
        const tcR = toOutRect(trueCard);
        if (tcR) {
          drawRoundBox(tcR.x, tcR.y, tcR.w, tcR.h, 14 * uiScale);
          outCtx.fillStyle = isLight ? 'rgba(255, 255, 255, 0.95)' : 'rgba(30, 41, 59, 0.94)';
          outCtx.fill();
          outCtx.strokeStyle = isLight ? '#cbd5e1' : 'rgba(148, 163, 184, 0.26)';
          outCtx.lineWidth = Math.max(1, 1.5 * uiScale);
          outCtx.stroke();

          const headEl = trueCard.querySelector('.solid-st-true-head');
          const headR = toOutRect(headEl);
          if (headR) {
            outCtx.fillStyle = isLight ? '#475569' : '#cbd5e1';
            outCtx.font = `800 ${Math.max(7, Math.round(10.5 * uiScale))}px "Pretendard", -apple-system, sans-serif`;
            outCtx.textAlign = 'left';
            outCtx.textBaseline = 'middle';
            outCtx.fillText('실제 단면', headR.x, headR.y + headR.h * 0.5);

            outCtx.fillStyle = isLight ? '#0284c7' : '#38bdf8';
            outCtx.font = `800 ${Math.max(8, Math.round(12 * uiScale))}px "Pretendard", -apple-system, sans-serif`;
            outCtx.textAlign = 'right';
            outCtx.fillText(exportSection.shapeName || '단면', headR.x + headR.w, headR.y + headR.h * 0.5);
          }

          const tcvR = toOutRect(trueCv);
          if (tcvR) {
            drawRoundBox(tcvR.x, tcvR.y, tcvR.w, tcvR.h, 9 * uiScale);
            outCtx.fillStyle = isLight ? '#f8fafc' : '#0f172a';
            outCtx.fill();
            outCtx.strokeStyle = isLight ? '#e2e8f0' : 'rgba(148, 163, 184, 0.20)';
            outCtx.lineWidth = Math.max(1, uiScale);
            outCtx.stroke();

            const shape = SOLID_SHAPES_CATALOG[state.shapeId] || SOLID_SHAPES_CATALOG.cube;
            const pal = solidGetPalette(isLight, false, null);
            outCtx.save();
            drawRoundBox(tcvR.x, tcvR.y, tcvR.w, tcvR.h, 9 * uiScale);
            outCtx.clip();
            outCtx.translate(tcvR.x, tcvR.y);
            solidRenderTrueSection2D(outCtx, exportSection, shape.kind, tcvR.w, tcvR.h, pal, uiScale);
            outCtx.restore();
          }
        }
      }

      // 6) 좌측 8종 도형 선택 독 (#solidShapeDock)
      const sdR = toOutRect(shapeDockEl);
      if (sdR) {
        drawRoundBox(sdR.x, sdR.y, sdR.w, sdR.h, 16 * uiScale);
        outCtx.fillStyle = isLight ? 'rgba(255, 255, 255, 0.96)' : 'rgba(30, 41, 59, 0.95)';
        outCtx.fill();
        outCtx.strokeStyle = isLight ? '#cbd5e1' : 'rgba(148, 163, 184, 0.26)';
        outCtx.lineWidth = Math.max(1, 1.5 * uiScale);
        outCtx.stroke();

        shapeDockEl.querySelectorAll('.solid-st-shape-group-label').forEach((gl) => {
          const glR = toOutRect(gl);
          if (!glR) return;
          outCtx.fillStyle = isLight ? '#64748b' : '#94a3b8';
          outCtx.font = `800 ${Math.max(7, Math.round(10 * uiScale))}px "Pretendard", -apple-system, sans-serif`;
          outCtx.textAlign = 'left';
          outCtx.textBaseline = 'middle';
          outCtx.fillText((gl.textContent || '').trim(), glR.x + 4 * uiScale, glR.y + glR.h * 0.5);
        });

        const sDiv = shapeDockEl.querySelector('.solid-st-shape-divider');
        const sDivR = toOutRect(sDiv);
        if (sDivR) {
          outCtx.fillStyle = isLight ? '#e2e8f0' : 'rgba(148, 163, 184, 0.20)';
          outCtx.fillRect(sDivR.x, sDivR.y, sDivR.w, Math.max(1, sDivR.h));
        }

        const drawShapeMiniIcon = (svgEl, shapeKey, fgCol) => {
          const icR = toOutRect(svgEl);
          if (!icR) return;
          const u = Math.min(icR.w, icR.h) / 24;
          const px = (vx) => icR.x + vx * u;
          const py = (vy) => icR.y + vy * u;
          outCtx.save();
          outCtx.strokeStyle = fgCol;
          outCtx.lineWidth = Math.max(1, 1.85 * u);
          outCtx.lineCap = 'round';
          outCtx.lineJoin = 'round';
          if (shapeKey === 'cube') {
            outCtx.beginPath();
            outCtx.moveTo(px(12), py(3)); outCtx.lineTo(px(20), py(7.5)); outCtx.lineTo(px(20), py(16.5));
            outCtx.lineTo(px(12), py(21)); outCtx.lineTo(px(4), py(16.5)); outCtx.lineTo(px(4), py(7.5)); outCtx.closePath();
            outCtx.moveTo(px(4), py(7.5)); outCtx.lineTo(px(12), py(12)); outCtx.lineTo(px(20), py(7.5));
            outCtx.moveTo(px(12), py(12)); outCtx.lineTo(px(12), py(21));
            outCtx.stroke();
          } else if (shapeKey === 'box') {
            outCtx.beginPath();
            outCtx.moveTo(px(10), py(4)); outCtx.lineTo(px(21), py(8)); outCtx.lineTo(px(21), py(16));
            outCtx.lineTo(px(14), py(20)); outCtx.lineTo(px(3), py(16)); outCtx.lineTo(px(3), py(8)); outCtx.closePath();
            outCtx.moveTo(px(3), py(8)); outCtx.lineTo(px(14), py(12)); outCtx.lineTo(px(21), py(8));
            outCtx.moveTo(px(14), py(12)); outCtx.lineTo(px(14), py(20));
            outCtx.stroke();
          } else if (shapeKey === 'tetra') {
            outCtx.beginPath();
            outCtx.moveTo(px(12), py(3)); outCtx.lineTo(px(20), py(18)); outCtx.lineTo(px(11), py(21)); outCtx.lineTo(px(4), py(16)); outCtx.closePath();
            outCtx.moveTo(px(12), py(3)); outCtx.lineTo(px(11), py(21));
            outCtx.stroke();
          } else if (shapeKey === 'pyramid4') {
            outCtx.beginPath();
            outCtx.moveTo(px(12), py(3)); outCtx.lineTo(px(21), py(16)); outCtx.lineTo(px(13), py(20)); outCtx.lineTo(px(3), py(16)); outCtx.closePath();
            outCtx.moveTo(px(12), py(3)); outCtx.lineTo(px(13), py(20));
            outCtx.stroke();
          } else if (shapeKey === 'prism3') {
            outCtx.beginPath();
            outCtx.moveTo(px(12), py(3)); outCtx.lineTo(px(20), py(8)); outCtx.lineTo(px(20), py(17));
            outCtx.lineTo(px(12), py(21)); outCtx.lineTo(px(4), py(17)); outCtx.lineTo(px(4), py(8)); outCtx.closePath();
            outCtx.moveTo(px(4), py(8)); outCtx.lineTo(px(20), py(8));
            outCtx.stroke();
          } else if (shapeKey === 'cylinder') {
            outCtx.beginPath();
            outCtx.ellipse(px(12), py(6.5), 7 * u, 3 * u, 0, 0, Math.PI * 2);
            outCtx.stroke();
            outCtx.beginPath();
            outCtx.moveTo(px(5), py(6.5)); outCtx.lineTo(px(5), py(17.5));
            outCtx.ellipse(px(12), py(17.5), 7 * u, 3 * u, 0, Math.PI, 0, true);
            outCtx.lineTo(px(19), py(6.5));
            outCtx.stroke();
          } else if (shapeKey === 'cone') {
            outCtx.beginPath();
            outCtx.moveTo(px(12), py(3.5)); outCtx.lineTo(px(5), py(17.5));
            outCtx.ellipse(px(12), py(17.5), 7 * u, 3 * u, 0, Math.PI, 0, true);
            outCtx.closePath();
            outCtx.stroke();
          } else if (shapeKey === 'sphere') {
            outCtx.beginPath();
            outCtx.arc(px(12), py(12), 8 * u, 0, Math.PI * 2);
            outCtx.stroke();
            outCtx.setLineDash([2 * u, 2 * u]);
            outCtx.beginPath();
            outCtx.ellipse(px(12), py(12), 8 * u, 3 * u, 0, 0, Math.PI * 2);
            outCtx.stroke();
          }
          outCtx.restore();
        };

        shapeBtns.forEach((btn) => {
          const br = toOutRect(btn);
          if (!br) return;
          const act = btn.classList.contains('active');
          const hov = isBtnHighlighted(btn);
          const dis = Boolean(btn.disabled);

          outCtx.save();
          if (dis) outCtx.globalAlpha = 0.36;
          if (act || (hov && !dis)) {
            drawRoundBox(br.x, br.y, br.w, br.h, 9 * uiScale);
            outCtx.fillStyle = act
              ? (isLight ? '#f1f5f9' : '#334155')
              : (isLight ? '#f1f5f9' : 'rgba(255, 255, 255, 0.08)');
            outCtx.fill();
            if (act) {
              outCtx.strokeStyle = isLight ? '#0f172a' : '#f8fafc';
              outCtx.lineWidth = Math.max(1, 1.5 * uiScale);
              outCtx.stroke();
            }
          }
          const fg = act
            ? (isLight ? '#0f172a' : '#ffffff')
            : (isLight ? '#0f172a' : '#e2e8f0');
          drawShapeMiniIcon(btn.querySelector('svg'), btn.dataset.shape, fg);
          const spEl = btn.querySelector('span');
          const spR = toOutRect(spEl);
          if (spR && spEl) {
            outCtx.fillStyle = fg;
            outCtx.font = `${act ? 800 : 700} ${Math.max(8, Math.round(12 * uiScale))}px "Pretendard", -apple-system, sans-serif`;
            outCtx.textAlign = 'left';
            outCtx.textBaseline = 'middle';
            outCtx.fillText((spEl.textContent || '').trim(), spR.x, spR.y + spR.h * 0.5);
          }
          outCtx.restore();
        });
      }

      // 7) 하단 컨트롤 독 (#solidBottomDock) — 모드 탭 · 도구 버튼 · 슬라이더 캡슐 100% 벡터 합성
      const bdR = toOutRect(bottomDockEl);
      if (bdR) {
        drawRoundBox(bdR.x, bdR.y, bdR.w, bdR.h, 16 * uiScale);
        outCtx.fillStyle = isLight ? 'rgba(255, 255, 255, 0.97)' : 'rgba(30, 41, 59, 0.96)';
        outCtx.fill();
        outCtx.strokeStyle = isLight ? '#cbd5e1' : 'rgba(148, 163, 184, 0.28)';
        outCtx.lineWidth = Math.max(1, 1.5 * uiScale);
        outCtx.stroke();

        const segEl = bottomDockEl.querySelector('.solid-st-mode-seg');
        const segR = toOutRect(segEl);
        if (segR) {
          drawRoundBox(segR.x, segR.y, segR.w, segR.h, 11 * uiScale);
          outCtx.fillStyle = isLight ? '#f1f5f9' : '#0f172a';
          outCtx.fill();
          outCtx.strokeStyle = isLight ? '#cbd5e1' : 'rgba(148, 163, 184, 0.22)';
          outCtx.lineWidth = Math.max(1, uiScale);
          outCtx.stroke();
        }

        [tabModeSection, tabModeNet].forEach((tBtn, idx) => {
          const tr = toOutRect(tBtn);
          if (!tr || !tBtn) return;
          const act = tBtn.classList.contains('active');
          const dis = Boolean(tBtn.disabled);
          outCtx.save();
          if (dis) outCtx.globalAlpha = 0.35;
          else if (!act && !isBtnHighlighted(tBtn)) outCtx.globalAlpha = 0.78;
          if (act) {
            drawRoundBox(tr.x, tr.y, tr.w, tr.h, 8 * uiScale);
            outCtx.fillStyle = isLight ? '#ffffff' : '#334155';
            outCtx.fill();
            outCtx.strokeStyle = isLight ? '#0f172a' : '#f8fafc';
            outCtx.lineWidth = Math.max(1, 1.5 * uiScale);
            outCtx.stroke();
          }
          const fg = act ? (isLight ? '#0f172a' : '#ffffff') : (isLight ? '#334155' : '#cbd5e1');
          const svgR = toOutRect(tBtn.querySelector('svg'));
          if (svgR) {
            const u = Math.min(svgR.w, svgR.h) / 24;
            outCtx.strokeStyle = fg;
            outCtx.lineWidth = Math.max(1, 2.1 * u);
            outCtx.lineJoin = 'round';
            if (idx === 0) {
              outCtx.beginPath();
              outCtx.moveTo(svgR.x + 12 * u, svgR.y + 2 * u);
              outCtx.lineTo(svgR.x + 22 * u, svgR.y + 8.5 * u);
              outCtx.lineTo(svgR.x + 12 * u, svgR.y + 15 * u);
              outCtx.lineTo(svgR.x + 2 * u, svgR.y + 8.5 * u);
              outCtx.closePath();
              outCtx.stroke();
            } else {
              outCtx.strokeRect(svgR.x + 9 * u, svgR.y + 9 * u, 6 * u, 6 * u);
              outCtx.strokeRect(svgR.x + 3 * u, svgR.y + 9 * u, 6 * u, 6 * u);
              outCtx.strokeRect(svgR.x + 15 * u, svgR.y + 9 * u, 6 * u, 6 * u);
              outCtx.strokeRect(svgR.x + 9 * u, svgR.y + 3 * u, 6 * u, 6 * u);
              outCtx.strokeRect(svgR.x + 9 * u, svgR.y + 15 * u, 6 * u, 6 * u);
            }
          }
          const spEl = tBtn.querySelector('span');
          const spR = toOutRect(spEl);
          if (spR && spEl) {
            outCtx.fillStyle = fg;
            outCtx.font = `800 ${Math.max(8, Math.round(12.5 * uiScale))}px "Pretendard", -apple-system, sans-serif`;
            outCtx.textAlign = 'left';
            outCtx.textBaseline = 'middle';
            outCtx.fillText((spEl.textContent || '').trim(), spR.x, spR.y + spR.h * 0.5);
          }
          outCtx.restore();
        });

        bottomDockEl.querySelectorAll('.solid-st-dock-v-divider').forEach((dv) => {
          if (dv.closest('[hidden]')) return;
          const dr = toOutRect(dv);
          if (!dr) return;
          outCtx.fillStyle = isLight ? '#e2e8f0' : 'rgba(148, 163, 184, 0.22)';
          outCtx.fillRect(dr.x, dr.y, Math.max(1, dr.w), dr.h);
        });

        const drawToolBtnIcon = (btnEl, fgCol) => {
          const id = btnEl.id || '';
          const icEl = btnEl.querySelector('svg') || btnEl.querySelector('.solid-st-btn-vec-ico');
          const ir = toOutRect(icEl);
          if (!ir) return;
          const u = Math.min(ir.w, ir.h) / 24;
          const px = (vx) => ir.x + vx * u;
          const py = (vy) => ir.y + vy * u;
          outCtx.save();
          outCtx.strokeStyle = fgCol;
          outCtx.fillStyle = fgCol;
          outCtx.lineWidth = Math.max(1, 2.1 * u);
          outCtx.lineCap = 'round';
          outCtx.lineJoin = 'round';
          if (id === 'btnSolidPolyMagnet' || id === 'btnSolidRevMagnet') {
            outCtx.beginPath();
            outCtx.moveTo(px(6), py(19)); outCtx.lineTo(px(6), py(8));
            outCtx.arc(px(12), py(8), 6 * u, Math.PI, 0, false);
            outCtx.lineTo(px(18), py(19));
            outCtx.stroke();
          } else if (id === 'btnSolidHalfViewPoly' || id === 'btnSolidHalfViewRev') {
            outCtx.beginPath();
            outCtx.moveTo(px(4), py(10)); outCtx.lineTo(px(12), py(14)); outCtx.lineTo(px(20), py(10));
            outCtx.lineTo(px(20), py(18)); outCtx.lineTo(px(12), py(22)); outCtx.lineTo(px(4), py(18));
            outCtx.closePath();
            outCtx.stroke();
          } else if (id === 'btnSolidTrueShapePoly' || id === 'btnSolidTrueShapeRev') {
            outCtx.beginPath();
            outCtx.moveTo(px(12), py(3)); outCtx.lineTo(px(20), py(8.5)); outCtx.lineTo(px(17), py(19));
            outCtx.lineTo(px(7), py(19)); outCtx.lineTo(px(4), py(8.5)); outCtx.closePath();
            outCtx.stroke();
          } else if (id === 'btnSolidClearPoints') {
            outCtx.beginPath();
            outCtx.moveTo(px(3), py(6)); outCtx.lineTo(px(21), py(6));
            outCtx.moveTo(px(6), py(6)); outCtx.lineTo(px(7), py(20)); outCtx.lineTo(px(17), py(20)); outCtx.lineTo(px(18), py(6));
            outCtx.stroke();
          } else if (id === 'btnSolidRev_horiz') {
            outCtx.beginPath(); outCtx.moveTo(px(3), py(12)); outCtx.lineTo(px(21), py(12)); outCtx.stroke();
          } else if (id === 'btnSolidRev_slant') {
            outCtx.beginPath(); outCtx.moveTo(px(4), py(18)); outCtx.lineTo(px(20), py(6)); outCtx.stroke();
          } else if (id === 'btnSolidRev_vert') {
            outCtx.beginPath(); outCtx.moveTo(px(12), py(3)); outCtx.lineTo(px(12), py(21)); outCtx.stroke();
          } else if (id === 'btnSolidPlayNet') {
            if (netAnimDir !== 0) {
              outCtx.fillRect(px(5), py(4), 5 * u, 16 * u);
              outCtx.fillRect(px(14), py(4), 5 * u, 16 * u);
            } else if (state.unfold >= 0.99) {
              outCtx.beginPath(); outCtx.moveTo(px(18), py(4)); outCtx.lineTo(px(4), py(12)); outCtx.lineTo(px(18), py(20)); outCtx.closePath(); outCtx.fill();
            } else {
              outCtx.beginPath(); outCtx.moveTo(px(6), py(4)); outCtx.lineTo(px(20), py(12)); outCtx.lineTo(px(6), py(20)); outCtx.closePath(); outCtx.fill();
            }
          } else if (id === 'btnSolidNetPattern') {
            outCtx.strokeRect(px(3), py(4), 7 * u, 7 * u);
            outCtx.strokeRect(px(14), py(4), 7 * u, 7 * u);
            outCtx.strokeRect(px(3), py(14), 7 * u, 7 * u);
          } else if (id === 'btnSolidMatchVerts') {
            outCtx.beginPath(); outCtx.arc(px(6), py(12), 3 * u, 0, Math.PI * 2); outCtx.stroke();
            outCtx.beginPath(); outCtx.arc(px(18), py(12), 3 * u, 0, Math.PI * 2); outCtx.stroke();
          } else if (id === 'btnSolidTopViewNet') {
            outCtx.beginPath(); outCtx.ellipse(px(12), py(12), 9 * u, 5.5 * u, 0, 0, Math.PI * 2); outCtx.stroke();
            outCtx.beginPath(); outCtx.arc(px(12), py(12), 2.5 * u, 0, Math.PI * 2); outCtx.fill();
          }
          outCtx.restore();
        };

        bottomDockEl.querySelectorAll('.solid-st-tool-btn').forEach((btn) => {
          if (btn.closest('[hidden]')) return;
          const br = toOutRect(btn);
          if (!br) return;
          const isOn = btn.classList.contains('is-on');
          const isTempOff = btn.classList.contains('temp-off');
          const dis = Boolean(btn.disabled);
          const hov = isBtnHighlighted(btn);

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
          if (dis) outCtx.globalAlpha = 0.4;
          else if (isTempOff) outCtx.globalAlpha = 0.54;
          drawRoundBox(br.x, br.y, br.w, br.h, 10 * uiScale);
          outCtx.fillStyle = bgCol;
          outCtx.fill();
          if (isTempOff) outCtx.setLineDash([3.2 * uiScale, 2.6 * uiScale]);
          outCtx.strokeStyle = bdCol;
          outCtx.lineWidth = Math.max(1, (isOn ? 1.8 : 1.5) * uiScale);
          outCtx.stroke();
          outCtx.setLineDash([]);

          drawToolBtnIcon(btn, fgCol);

          const spEls = btn.querySelectorAll('span:not(.solid-st-btn-vec-ico)');
          const spEl = spEls.length > 0 ? spEls[spEls.length - 1] : null;
          const spR = toOutRect(spEl);
          if (spR && spEl) {
            outCtx.fillStyle = fgCol;
            outCtx.font = `800 ${Math.max(8, Math.round(12 * uiScale))}px "Pretendard", -apple-system, sans-serif`;
            outCtx.textAlign = 'left';
            outCtx.textBaseline = 'middle';
            outCtx.fillText((spEl.textContent || '').trim(), spR.x, spR.y + spR.h * 0.5);
          }
          outCtx.restore();
        });

        // 슬라이더 캡슐 (.solid-st-slider-pill) 순수 벡터 합성
        bottomDockEl.querySelectorAll('.solid-st-slider-pill').forEach((pill) => {
          if (pill.closest('[hidden]')) return;
          const pr = toOutRect(pill);
          if (!pr) return;
          drawRoundBox(pr.x, pr.y, pr.w, pr.h, 10 * uiScale);
          outCtx.fillStyle = isLight ? '#f8fafc' : '#0f172a';
          outCtx.fill();
          outCtx.strokeStyle = isLight ? '#cbd5e1' : 'rgba(148, 163, 184, 0.24)';
          outCtx.lineWidth = Math.max(1, 1.5 * uiScale);
          outCtx.stroke();

          pill.querySelectorAll('span').forEach((sp) => {
            const sr = toOutRect(sp);
            if (!sr) return;
            const isVal = sp.classList.contains('solid-st-slider-val');
            outCtx.fillStyle = isVal
              ? (isLight ? '#0284c7' : '#38bdf8')
              : (isLight ? '#334155' : '#cbd5e1');
            outCtx.font = `800 ${Math.max(8, Math.round(11.5 * uiScale))}px "Pretendard", -apple-system, sans-serif`;
            outCtx.textAlign = isVal ? 'right' : 'left';
            outCtx.textBaseline = 'middle';
            outCtx.fillText((sp.textContent || '').trim(), isVal ? (sr.x + sr.w) : sr.x, sr.y + sr.h * 0.5);
          });

          const rng = pill.querySelector('input[type="range"]');
          const rr = toOutRect(rng);
          if (rr && rng) {
            const dis = Boolean(rng.disabled);
            const minV = Number(rng.min) || 0;
            const maxV = Number(rng.max) || 100;
            const curV = Number(rng.value) || 0;
            const ratio = solidClamp((curV - minV) / Math.max(1e-6, maxV - minV), 0, 1);
            const trackH = Math.max(3, 5 * uiScale);
            const cyTrack = rr.y + rr.h * 0.5;
            const thumbR = Math.max(4, 6.5 * uiScale);
            const x0 = rr.x + thumbR;
            const x1 = rr.x + rr.w - thumbR;
            const tx = x0 + (x1 - x0) * ratio;

            outCtx.save();
            if (dis) outCtx.globalAlpha = 0.4;
            drawRoundBox(x0, cyTrack - trackH * 0.5, Math.max(2, x1 - x0), trackH, trackH * 0.5);
            outCtx.fillStyle = isLight ? '#cbd5e1' : '#334155';
            outCtx.fill();

            if (tx > x0 + 0.5) {
              drawRoundBox(x0, cyTrack - trackH * 0.5, tx - x0, trackH, trackH * 0.5);
              outCtx.fillStyle = '#0284c7';
              outCtx.fill();
            }

            outCtx.beginPath();
            outCtx.arc(tx, cyTrack, thumbR, 0, Math.PI * 2);
            outCtx.fillStyle = '#0284c7';
            outCtx.fill();
            outCtx.lineWidth = Math.max(1, 1.8 * uiScale);
            outCtx.strokeStyle = '#ffffff';
            outCtx.stroke();
            outCtx.restore();
          }
        });
      }

      outCtx.restore();

      // 8) 모달 외곽 테두리 마감
      drawRoundBox(cardR.x, cardR.y, cardR.w, cardR.h, 16 * hdrScale);
      outCtx.strokeStyle = isLight ? '#e2e8f0' : 'rgba(148, 163, 184, 0.20)';
      outCtx.lineWidth = Math.max(1, hdrScale);
      outCtx.stroke();
      return true;
    };

    this.openSolidStudioModal = openModal;
    this.closeSolidStudioModal = closeModal;
    this.getSolidStudioState = getSolidStudioCardState;
  };
})();
