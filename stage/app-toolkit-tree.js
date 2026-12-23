/**
 * Graphly Math Visualization Toolkit — Tool 5: Smart Tree Diagram Studio (app-toolkit-tree.js)
 * - 100% 순수 벡터 수형도 스튜디오 (이모지 0개 · 래스터 이미지 0개 · 본체 코어 침범 0줄)
 * - 첫 시작 기호 세트 빌더(대문자 / 소문자 / 숫자 3탭) + 실시간 가로·세로 자동 센터 정렬 & 무진동 스크롤
 * - 4대 조작 통합: ① 상단 [일괄배치] ② 상단 [노드 삭제] 모드 ③ 노드 우측 밀기(→) 일괄 생성 + 점선 [×] ④ 클릭 우측 세로 팝업
 * - 칠판 PiP 실시간 벡터 카드 · [▶ 영상보기] 리플레이 · 실시간 화면 공유(?live=) · /stage/mp4/ 100% 순수 벡터 합성 호환
 */
(function () {
  if (typeof GraphApp === 'undefined') return;

  const TREE_LOGICAL_W = 880;
  const TREE_LOGICAL_H = 570;
  const TREE_COL_STEP = 62;
  const TREE_ROW_STEP = 27;
  const TREE_FONT_SIZE = 16;
  const TREE_DEFAULT_CARD_ASPECT = 360 / 520;

  const TREE_TAB_CHARS = {
    upper: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split(''),
    lower: 'abcdefghijklmnopqrstuvwxyz'.split(''),
    num:   ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0']
  };

  function treeClamp(v, lo, hi) {
    return v < lo ? lo : (v > hi ? hi : v);
  }

  function treeDrawRoundedRect(ctx, x, y, w, h, r) {
    const rad = Math.max(0, Math.min(r, w * 0.5, h * 0.5));
    ctx.beginPath();
    if (typeof ctx.roundRect === 'function') {
      ctx.roundRect(x, y, w, h, rad);
    } else {
      ctx.moveTo(x + rad, y);
      ctx.arcTo(x + w, y, x + w, y + h, rad);
      ctx.arcTo(x + w, y + h, x, y + h, rad);
      ctx.arcTo(x, y + h, x, y, rad);
      ctx.arcTo(x, y, x + w, y, rad);
      ctx.closePath();
    }
  }

  // 직렬화된 트리 배열([{ l: 'A', c: [...] }]) 정규화
  function treeNormalizeCompactNodes(rawList, depth = 0) {
    if (!Array.isArray(rawList) || depth > 24) return [];
    const out = [];
    for (let i = 0; i < rawList.length && out.length < 120; i++) {
      const item = rawList[i];
      if (!item || typeof item !== 'object') continue;
      const lbl = String(item.l !== undefined ? item.l : (item.label !== undefined ? item.label : '')).trim();
      if (!lbl) continue;
      const rawChildren = Array.isArray(item.c) ? item.c : (Array.isArray(item.children) ? item.children : []);
      out.push({
        l: lbl.slice(0, 4),
        c: treeNormalizeCompactNodes(rawChildren, depth + 1)
      });
    }
    return out;
  }

  function treeCollectDistinctLabels(compactList, bag) {
    for (let i = 0; i < compactList.length; i++) {
      const n = compactList[i];
      if (n.l && !bag.includes(n.l)) bag.push(n.l);
      if (n.c && n.c.length) treeCollectDistinctLabels(n.c, bag);
    }
  }

  function treeNormalizeStateData(src) {
    const raw = (src && typeof src === 'object') ? src : {};
    const roots = treeNormalizeCompactNodes(raw.roots || []);
    const activeSet = [];
    if (Array.isArray(raw.activeSet)) {
      for (let i = 0; i < raw.activeSet.length && activeSet.length < 36; i++) {
        const s = String(raw.activeSet[i] || '').trim().slice(0, 4);
        if (s && !activeSet.includes(s)) activeSet.push(s);
      }
    }
    if (activeSet.length === 0 && roots.length > 0) {
      treeCollectDistinctLabels(roots, activeSet);
    }
    return { v: 1, activeSet, roots };
  }

  // 타이트 크롭 카드 레이아웃 계산 (칠판 벡터 카드 & 내보내기 공용)
  function treeComputeTightCardLayout(compactRoots) {
    if (!Array.isArray(compactRoots) || compactRoots.length === 0) return null;

    const items = [];
    let cursor = 0;

    function walk(node, depth) {
      const it = {
        label: node.l,
        depth,
        childrenItems: [],
        rawY: 0,
        tx: 0,
        ty: 0
      };
      items.push(it);
      const ch = node.c || [];
      if (ch.length === 0) {
        it.rawY = cursor;
        cursor += 1;
      } else {
        for (let i = 0; i < ch.length; i++) {
          const cIt = walk(ch[i], depth + 1);
          it.childrenItems.push(cIt);
          if (depth === 0 && ch.length >= 2 && i < ch.length - 1) {
            cursor += 0.3;
          }
        }
        if (it.childrenItems.length === 1) {
          it.rawY = it.childrenItems[0].rawY;
        } else {
          it.rawY = (it.childrenItems[0].rawY + it.childrenItems[it.childrenItems.length - 1].rawY) * 0.5;
        }
      }
      return it;
    }

    for (let r = 0; r < compactRoots.length; r++) {
      walk(compactRoots[r], 0);
      if (r < compactRoots.length - 1) cursor += 0.4;
    }

    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      it.tx = it.depth * TREE_COL_STEP;
      it.ty = it.rawY * TREE_ROW_STEP;
      if (it.tx < minX) minX = it.tx;
      if (it.tx > maxX) maxX = it.tx;
      if (it.ty < minY) minY = it.ty;
      if (it.ty > maxY) maxY = it.ty;
    }

    const padX = 28;
    const padY = 24;
    const logicalW = Math.max(96, Math.round((maxX - minX) + padX * 2));
    const logicalH = Math.max(72, Math.round((maxY - minY) + padY * 2));
    const shiftX = padX - minX;
    const shiftY = padY - minY;

    for (let i = 0; i < items.length; i++) {
      items[i].cx = items[i].tx + shiftX;
      items[i].cy = items[i].ty + shiftY;
    }

    return {
      items,
      logicalW,
      logicalH,
      aspect: logicalH / logicalW
    };
  }

  function treeCountCompactLeaves(list) {
    if (!Array.isArray(list) || list.length === 0) return 0;
    let sum = 0;
    for (let i = 0; i < list.length; i++) {
      const n = list[i];
      sum += (n.c && n.c.length > 0) ? treeCountCompactLeaves(n.c) : 1;
    }
    return sum;
  }

  // =========================================================================
  // 1. 칠판 PiP 카드 실시간 확대/축소 · 도장(S) · Ctrl+C · PDF 출력 공용 100% 순수 벡터 렌더러
  // =========================================================================
  GraphApp.prototype.renderTreeStudioBoardCardDiagram = function (stateObj, opts = null) {
    const norm = treeNormalizeStateData(stateObj);
    const cardLayout = treeComputeTightCardLayout(norm.roots);
    if (!cardLayout || cardLayout.items.length === 0) {
      return { dataUrl: '', offCanvas: null, aspect: TREE_DEFAULT_CARD_ASPECT, logicalW: 320, logicalH: 220, rendered: false };
    }

    const refW = cardLayout.logicalW;
    const refH = cardLayout.logicalH;
    const aspect = cardLayout.aspect;

    const forceLightPrint = Boolean(opts && opts.forceLightPrint);
    const skipDataUrl = Boolean(opts && opts.skipDataUrl);
    const directCtx = (opts && opts.targetCtx) ? opts.targetCtx : null;

    // 오프스크린 스냅샷 폴백 시에도 과도한 캔버스 면적을 피하면서 고해상도 벡터 선명도 확보
    const scaleUp = treeClamp(960 / Math.max(refW, refH), 1.35, 2.5);
    const baseExportW = Math.max(120, Math.round(refW * scaleUp));
    const baseExportH = Math.max(88, Math.round(refH * scaleUp));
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
    const isLight = forceLightPrint
      ? true
      : (curTheme
        ? (curTheme.isLight !== false)
        : (typeof document !== 'undefined' && document.body && document.body.classList.contains('theme-light')));
    const isMono = Boolean(this.isMonochromeMode);
    const bgCol = (forceLightPrint || isMono)
      ? '#ffffff'
      : ((curTheme && curTheme.bg) ? curTheme.bg : (isLight ? '#ffffff' : '#0f1e19'));

    const inkCol = (forceLightPrint || isMono || isLight) ? '#0f172a' : '#f8fafc';
    const lineCol = (forceLightPrint || isMono || isLight) ? '#334155' : 'rgba(226, 232, 240, 0.88)';

    octx.save();
    if (!directCtx) {
      octx.scale(dpr, dpr);
    }
    octx.beginPath();
    octx.rect(0, 0, drawW, drawH);
    octx.clip();

    octx.fillStyle = bgCol;
    octx.fillRect(0, 0, drawW, drawH);

    octx.scale(drawW / refW, drawH / refH);

    const symGap = 11.5;
    octx.strokeStyle = lineCol;
    octx.lineWidth = 1.55;
    octx.lineCap = 'round';
    for (let i = 0; i < cardLayout.items.length; i++) {
      const it = cardLayout.items[i];
      if (!it.childrenItems.length) continue;
      const px = it.cx + symGap;
      const py = it.cy;
      for (let j = 0; j < it.childrenItems.length; j++) {
        const chIt = it.childrenItems[j];
        const cx = chIt.cx - symGap;
        const cy = chIt.cy;
        if (cx <= px + 2) continue;
        octx.beginPath();
        octx.moveTo(px, py);
        octx.lineTo(cx, cy);
        octx.stroke();
      }
    }

    octx.fillStyle = inkCol;
    octx.textAlign = 'center';
    octx.textBaseline = 'middle';
    for (let i = 0; i < cardLayout.items.length; i++) {
      const it = cardLayout.items[i];
      const isItalic = /^[a-z]$/.test(it.label);
      octx.font = `${isItalic ? 'italic ' : ''}700 ${TREE_FONT_SIZE}px "Cambria Math", "STIX Two Text", "Times New Roman", "Pretendard", sans-serif`;
      octx.fillText(it.label, it.cx, it.cy + 0.5);
    }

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
  // 2. 수형도 스튜디오 모달 본체 (#modalTreeStudio)
  // =========================================================================
  GraphApp.prototype.initTreeStudioModal = function () {
    if (this._treeStudioInitialized) return;
    this._treeStudioInitialized = true;
    this.isTreeStudioOpen = false;
    const app = this;

    const modal = document.getElementById('modalTreeStudio');
    const studioHeaderEl = modal ? modal.querySelector('.tree-studio-header') : null;
    const studioBody = document.getElementById('treeStudioBody');
    const subbarEl = document.getElementById('treeStudioSubbar');
    const stageOuter = document.getElementById('treeStageOuter');
    const mainCv = document.getElementById('treeStudioCanvas');
    const viewportEl = document.getElementById('treeScrollViewport');
    const sizerEl = document.getElementById('treeScrollSizer');
    const popoverEl = document.getElementById('treeNodePopover');
    const popSymbolsWrap = document.getElementById('treePopSymbolsWrap');
    const btnPopBatch = document.getElementById('btnTreePopBatch');
    const btnPopDelete = document.getElementById('btnTreePopDelete');

    const btnArchive = document.getElementById('btnTreeArchiveToBoard');
    const btnClose = document.getElementById('btnCloseTreeStudio');

    const btnOpenSetBuilder = document.getElementById('btnTreeOpenSetBuilder');
    const currentSetText = document.getElementById('treeCurrentSetText');
    const btnTopBatch = document.getElementById('btnTreeTopBatch');
    const btnDeleteMode = document.getElementById('btnTreeDeleteMode');
    const lblDeleteMode = document.getElementById('lblTreeDeleteMode');
    const countBadgeText = document.getElementById('treeCountBadgeText');
    const btnUndo = document.getElementById('btnTreeUndo');
    const btnClear = document.getElementById('btnTreeClear');

    const builderOverlay = document.getElementById('treeSetBuilderOverlay');
    const btnCloseBuilder = document.getElementById('btnTreeCloseBuilder');
    const builderTabsWrap = document.getElementById('treeBuilderTabs');
    const charGridEl = document.getElementById('treeCharGrid');
    const pickedChipsEl = document.getElementById('treePickedChips');
    const btnClearPicked = document.getElementById('btnTreeClearPicked');
    const btnFinishSet = document.getElementById('btnTreeFinishSet');

    if (!modal || !studioBody || !stageOuter || !mainCv || !viewportEl || !sizerEl || !popoverEl || !builderOverlay) {
      return;
    }
    if (modal.dataset) {
      modal.dataset.toolkitReplayModal = 'tree_diagram_studio';
    }

    const ctx2d = mainCv.getContext('2d');

    modal.addEventListener('pointerenter', () => {
      if (this.virtualStylusEl && !this.isAudioPlaying) {
        this.virtualStylusEl.style.display = 'none';
      }
    });
    modal.addEventListener('contextmenu', (e) => {
      e.preventDefault();
    });

    // 상태 변수
    let nextNodeSeq = 1;
    let builderTab = 'upper';
    let draftSet = [];
    let activeSet = [];
    let hasStartedOnce = false;

    let roots = [];
    let selectedTarget = 'ROOT'; // null | 'ROOT' | node.id
    let hoverTarget = null;
    let hoverQuickDelId = null;
    let isDeleteMode = false;

    let quickPruneIds = new Set();
    let swipeDragVisual = null; // { fromX, fromY, pullDist, ready }

    const undoStack = [];
    const animPos = new Map();
    let rafId = 0;

    let bodyScale = 1;
    let lastScaledModalW = 0;
    let lastScaledModalH = 0;

    let layoutItems = [];
    let emptyRootPos = null;
    let rootAddPos = null;
    let latestLayout = null;

    let pinnedPopTarget = null;
    let pinnedPopCoords = null;
    let lastPopRenderedSig = '';
    let renderedPopSetSig = '';
    let lastBuilderRenderedSig = '';
    let renderedBuilderGridTab = '';
    let renderedPickedSetSig = '__init__';
    let lastAppliedReplayStaticSig = '';

    let downInfo = null;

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

    const recordTreeStudioAudioState = (force = false) => {
      if (!this.isTreeStudioOpen) return;
      if ((!this.isAudioRecording && !this.isLiveBroadcasting) || isReplayLocked()) return;
      if (typeof this._recordAudioWorkspaceStateIfNeeded === 'function') {
        this._recordAudioWorkspaceStateIfNeeded(Boolean(force));
      }
    };

    const isBuilderOpen = () => !builderOverlay.classList.contains('hidden');

    // 모달 전역 위임형 버튼 탭/클릭 엔진 (마우스 · 액정타블렛 펜 · 아이패드 터치 100% 호환 & 합성 고스트 click 완벽 차단)
    const btnTapRules = [];
    let activeBtnTap = null;
    let suppressSynthesizedClickUntil = 0;
    let lastPenTouchTapAt = 0;

    const registerModalBtnTap = (containerEl, itemSelector, handler) => {
      if (!containerEl || typeof handler !== 'function') return;
      btnTapRules.push({
        container: containerEl,
        selector: itemSelector || null,
        handler
      });
    };

    const resolveRegisteredModalBtn = (targetNode) => {
      if (!targetNode || typeof targetNode.closest !== 'function') return null;
      const btn = targetNode.closest('button');
      if (!btn || !modal.contains(btn) || btn.disabled) return null;
      for (let i = 0; i < btnTapRules.length; i++) {
        const rule = btnTapRules[i];
        if (!rule.selector) {
          if (rule.container === btn) return { btn, handler: rule.handler };
        } else if (rule.container.contains(btn) && btn.matches(rule.selector)) {
          return { btn, handler: rule.handler };
        }
      }
      return null;
    };

    window.addEventListener('pointerdown', (ev) => {
      if (suppressSynthesizedClickUntil <= 0) return;
      const now = performance.now();
      if (ev.pointerType !== 'mouse' || (now - lastPenTouchTapAt > 80)) {
        suppressSynthesizedClickUntil = 0;
      }
    }, true);

    window.addEventListener('click', (ev) => {
      if (suppressSynthesizedClickUntil <= 0) return;
      if (isReplayLocked() || ev.isTrusted === false) return;
      const now = performance.now();
      suppressSynthesizedClickUntil = 0;
      if (now < lastPenTouchTapAt + 420) {
        ev.preventDefault();
        ev.stopPropagation();
        if (typeof ev.stopImmediatePropagation === 'function') {
          ev.stopImmediatePropagation();
        }
      }
    }, true);

    modal.addEventListener('pointerdown', (ev) => {
      if (!this.isTreeStudioOpen || isReplayLocked()) return;
      if (ev.pointerType === 'mouse' && typeof ev.button === 'number' && ev.button !== 0) return;
      const hit = resolveRegisteredModalBtn(ev.target);
      if (!hit) {
        activeBtnTap = null;
        return;
      }
      activeBtnTap = {
        ptrId: ev.pointerId,
        ptrType: ev.pointerType || 'mouse',
        btn: hit.btn,
        handler: hit.handler,
        x0: ev.clientX,
        y0: ev.clientY
      };
    });

    modal.addEventListener('pointerup', (ev) => {
      if (!activeBtnTap || ev.pointerId !== activeBtnTap.ptrId) return;
      const tap = activeBtnTap;
      activeBtnTap = null;
      if (!this.isTreeStudioOpen || isReplayLocked() || !tap.btn || tap.btn.disabled) return;

      const moved = Math.hypot(ev.clientX - tap.x0, ev.clientY - tap.y0);
      const r = tap.btn.getBoundingClientRect();
      const pad = 12;
      const nearBtn = r.width > 0 &&
        ev.clientX >= r.left - pad && ev.clientX <= r.right + pad &&
        ev.clientY >= r.top - pad && ev.clientY <= r.bottom + pad;
      const upHit = resolveRegisteredModalBtn(ev.target);
      const upOnSameBtn = Boolean(upHit && upHit.btn === tap.btn);

      if (tap.ptrType === 'pen' || tap.ptrType === 'touch') {
        if (moved <= 22 && nearBtn) {
          const now = performance.now();
          lastPenTouchTapAt = now;
          suppressSynthesizedClickUntil = now + 420;
          ev.stopPropagation();
          try { tap.btn.blur(); } catch (_) { }
          tap.handler(tap.btn, ev);
        }
        return;
      }

      // 마우스 클릭 시 버튼 경계 슬립(<=14px)으로 네이티브 click이 유실되는 경우에만 안전 복구
      if (!upOnSameBtn && moved <= 14 && nearBtn) {
        const now = performance.now();
        lastPenTouchTapAt = now;
        suppressSynthesizedClickUntil = now + 260;
        ev.stopPropagation();
        try { tap.btn.blur(); } catch (_) { }
        tap.handler(tap.btn, ev);
      }
    });

    modal.addEventListener('pointercancel', (ev) => {
      if (activeBtnTap && ev.pointerId === activeBtnTap.ptrId) {
        activeBtnTap = null;
      }
    });

    modal.addEventListener('click', (ev) => {
      if (!this.isTreeStudioOpen || isReplayLocked()) return;
      if (suppressSynthesizedClickUntil > 0 && performance.now() < suppressSynthesizedClickUntil) {
        suppressSynthesizedClickUntil = 0;
        ev.preventDefault();
        ev.stopPropagation();
        return;
      }
      const hit = resolveRegisteredModalBtn(ev.target);
      if (!hit) return;
      ev.stopPropagation();
      try { hit.btn.blur(); } catch (_) { }
      hit.handler(hit.btn, ev);
    });

    const syncTreeStudioScale = () => {
      if (!studioBody || modal.style.display === 'none') return;
      const mW = modal.clientWidth || window.innerWidth || 980;
      const mH = modal.clientHeight || window.innerHeight || 700;
      lastScaledModalW = mW;
      lastScaledModalH = mH;
      const innerW = Math.max(260, mW - 24);
      const innerH = Math.max(200, mH - 24);
      const headerH = (studioHeaderEl && studioHeaderEl.offsetHeight) ? studioHeaderEl.offsetHeight : 46;
      const availW = Math.max(240, innerW * 0.98 - 2);
      const availH = Math.max(170, innerH * 0.98 - headerH - 2);

      const rawScale = Math.min(1, availW / TREE_LOGICAL_W, availH / TREE_LOGICAL_H);
      const bodyW = Math.max(260, Math.round(TREE_LOGICAL_W * rawScale));
      const bodyH = Math.max(170, Math.round(TREE_LOGICAL_H * rawScale));
      bodyScale = Math.min(bodyW / TREE_LOGICAL_W, bodyH / TREE_LOGICAL_H);

      studioBody.style.width = `${bodyW}px`;
      studioBody.style.height = `${bodyH}px`;
      studioBody.style.setProperty('--tree-st-scale', treeClamp(bodyScale, 0.3, 1).toFixed(5));
    };

    const stopAnimLoop = () => {
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
    };

    function makeNode(label) {
      return { id: 'n' + (nextNodeSeq++), label: String(label), children: [] };
    }

    function cloneRuntimeNodes(list) {
      return list.map((n) => ({
        id: n.id,
        label: n.label,
        children: cloneRuntimeNodes(n.children || [])
      }));
    }

    function runtimeToCompactNodes(list) {
      return list.map((n) => {
        const ch = (n.children && n.children.length > 0) ? runtimeToCompactNodes(n.children) : [];
        return ch.length > 0 ? { l: n.label, c: ch } : { l: n.label };
      });
    }

    function compactToRuntimeNodes(compactList) {
      if (!Array.isArray(compactList)) return [];
      return compactList.map((cn) => ({
        id: 'n' + (nextNodeSeq++),
        label: String(cn.l || ''),
        children: compactToRuntimeNodes(cn.c || [])
      }));
    }

    function serializeRuntimeNodesWithIds(list) {
      return list.map((n) => ({
        i: n.id,
        l: n.label,
        c: (n.children && n.children.length) ? serializeRuntimeNodesWithIds(n.children) : []
      }));
    }

    function deserializeRuntimeNodesWithIds(rawList, depth = 0) {
      if (!Array.isArray(rawList) || depth > 24) return [];
      const out = [];
      for (let k = 0; k < rawList.length && out.length < 120; k++) {
        const r = rawList[k];
        if (!r || typeof r !== 'object') continue;
        const idStr = typeof r.i === 'string' && r.i ? r.i : ('n' + (nextNodeSeq++));
        const m = /^n(\d+)$/.exec(idStr);
        if (m) nextNodeSeq = Math.max(nextNodeSeq, (Number(m[1]) || 0) + 1);
        out.push({
          id: idStr,
          label: String(r.l || '').slice(0, 4),
          children: deserializeRuntimeNodesWithIds(r.c || [], depth + 1)
        });
      }
      return out;
    }

    function syncUndoBtnUI() {
      if (btnUndo) btnUndo.disabled = undoStack.length === 0;
    }

    function pushUndo() {
      undoStack.push({
        roots: cloneRuntimeNodes(roots),
        selectedTarget,
        quickPruneIds: Array.from(quickPruneIds)
      });
      if (undoStack.length > 60) undoStack.shift();
      syncUndoBtnUI();
    }

    function performUndo() {
      if (!undoStack.length) return;
      const snap = undoStack.pop();
      roots = snap.roots;
      selectedTarget = snap.selectedTarget;
      quickPruneIds = new Set(snap.quickPruneIds || []);
      pinnedPopTarget = null;
      syncUndoBtnUI();
      requestRender();
      recordTreeStudioAudioState(true);
    }

    function findNode(id, list = roots, parent = null) {
      for (let i = 0; i < list.length; i++) {
        if (list[i].id === id) return { node: list[i], list, index: i, parent };
        const sub = findNode(id, list[i].children, list[i]);
        if (sub) return sub;
      }
      return null;
    }

    function countLeaves(list = roots) {
      if (!list.length) return 0;
      let sum = 0;
      for (let i = 0; i < list.length; i++) {
        const n = list[i];
        sum += (n.children && n.children.length) ? countLeaves(n.children) : 1;
      }
      return sum;
    }

    function sortByActiveSet(list) {
      list.sort((a, b) => {
        const ia = activeSet.indexOf(a.label);
        const ib = activeSet.indexOf(b.label);
        if (ia !== -1 && ib !== -1) return ia - ib;
        if (ia !== -1) return -1;
        if (ib !== -1) return 1;
        return a.label.localeCompare(b.label);
      });
    }

    // =====================================================================
    // 기호 세트 빌더 UI 렌더링 (DOM 제자리 갱신 + 리플레이 가상 펜 추적용 고유 ID 100% 부여)
    // =====================================================================
    function renderBuilderUI(forceRebuild = false) {
      const sig = `${builderTab}|${draftSet.join(',')}|${hasStartedOnce ? 1 : 0}`;
      if (!forceRebuild && sig === lastBuilderRenderedSig) return;
      lastBuilderRenderedSig = sig;

      builderTabsWrap.querySelectorAll('.tree-b-tab').forEach((b) => {
        b.classList.toggle('active', b.dataset.tab === builderTab);
      });

      const chars = TREE_TAB_CHARS[builderTab] || TREE_TAB_CHARS.upper;
      charGridEl.className = 'tree-char-grid' + (builderTab === 'num' ? ' is-num-grid' : '');

      if (renderedBuilderGridTab !== builderTab || charGridEl.children.length !== chars.length) {
        renderedBuilderGridTab = builderTab;
        charGridEl.innerHTML = '';
        for (let i = 0; i < chars.length; i++) {
          const ch = chars[i];
          const code = ch.charCodeAt(0);
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.id = `btnTreeTile_${code}`;
          btn.dataset.ch = ch;
          btn.className = 'tree-char-tile';
          btn.textContent = ch;
          charGridEl.appendChild(btn);
        }
      }

      const pickedLookup = new Set(draftSet);
      const gridTiles = charGridEl.children;
      for (let i = 0; i < gridTiles.length; i++) {
        const tileEl = gridTiles[i];
        const ch = tileEl.dataset ? tileEl.dataset.ch : '';
        tileEl.classList.toggle('picked', pickedLookup.has(ch));
      }

      const nextPickedSig = draftSet.join('\x1f');
      if (renderedPickedSetSig !== nextPickedSig) {
        renderedPickedSetSig = nextPickedSig;
        pickedChipsEl.innerHTML = '';
        if (draftSet.length === 0) {
          const span = document.createElement('span');
          span.className = 'tree-picked-empty';
          span.textContent = '위에서 기호를 눌러 담아주세요 (예: A, B, C 또는 1, 2, 3)';
          pickedChipsEl.appendChild(span);
        } else {
          for (let i = 0; i < draftSet.length; i++) {
            const ch = draftSet[i];
            const code = ch.charCodeAt(0);
            const chip = document.createElement('button');
            chip.type = 'button';
            chip.id = `btnTreePicked_${code}`;
            chip.dataset.ch = ch;
            chip.className = 'tree-picked-item';
            chip.textContent = `${ch} ×`;
            chip.title = '클릭하여 제외';
            pickedChipsEl.appendChild(chip);
          }
        }
      }

      btnFinishSet.disabled = draftSet.length === 0;
      btnCloseBuilder.style.display = hasStartedOnce ? 'inline-flex' : 'none';
    }

    registerModalBtnTap(charGridEl, '.tree-char-tile', (btn) => {
      const ch = btn.dataset ? btn.dataset.ch : '';
      if (!ch) return;
      const idx = draftSet.indexOf(ch);
      if (idx !== -1) draftSet.splice(idx, 1);
      else draftSet.push(ch);
      renderBuilderUI(true);
      recordTreeStudioAudioState(true);
    });

    registerModalBtnTap(pickedChipsEl, '.tree-picked-item', (chip) => {
      const ch = chip.dataset ? chip.dataset.ch : '';
      if (!ch) return;
      draftSet = draftSet.filter((x) => x !== ch);
      renderBuilderUI(true);
      recordTreeStudioAudioState(true);
    });

    registerModalBtnTap(builderTabsWrap, '.tree-b-tab', (btn) => {
      builderTab = btn.dataset.tab || 'upper';
      renderBuilderUI(true);
      recordTreeStudioAudioState(true);
    });

    registerModalBtnTap(btnClearPicked, null, () => {
      draftSet = [];
      renderBuilderUI(true);
      recordTreeStudioAudioState(true);
    });

    registerModalBtnTap(btnFinishSet, null, () => {
      if (!draftSet.length) return;
      activeSet = draftSet.slice();
      hasStartedOnce = true;
      currentSetText.textContent = activeSet.join(' · ');
      builderOverlay.classList.add('hidden');
      if (roots.length === 0) {
        selectedTarget = 'ROOT';
      }
      pinnedPopTarget = null;
      lastPopRenderedSig = '';
      requestRender();
      recordTreeStudioAudioState(true);
    });

    registerModalBtnTap(btnOpenSetBuilder, null, () => {
      draftSet = activeSet.slice();
      renderBuilderUI(true);
      builderOverlay.classList.remove('hidden');
      popoverEl.classList.add('hidden');
      recordTreeStudioAudioState(true);
    });

    registerModalBtnTap(btnCloseBuilder, null, () => {
      builderOverlay.classList.add('hidden');
      requestRender();
      recordTreeStudioAudioState(true);
    });

    // =====================================================================
    // 무진동 가로·세로 자동 센터 정렬 레이아웃
    // =====================================================================
    function computeVirtualLayout(outerW, outerH) {
      const topPad = 44;

      if (roots.length === 0) {
        const cx = Math.round(outerW * 0.5);
        const cy = Math.round(outerH * 0.5);
        emptyRootPos = { x: cx, y: cy };
        rootAddPos = null;
        return {
          items: [],
          colX: [cx],
          maxDepth: 0,
          reqW: 0,
          reqH: 0
        };
      }
      emptyRootPos = null;

      const items = [];
      let maxDepth = 0;
      let cursor = 0;

      function walk(node, depth, parentIt) {
        if (depth > maxDepth) maxDepth = depth;
        const it = {
          ref: node,
          id: node.id,
          label: node.label,
          depth,
          parent: parentIt,
          childrenItems: [],
          rawY: 0,
          tx: 0,
          ty: 0
        };
        items.push(it);

        const ch = node.children || [];
        if (ch.length === 0) {
          it.rawY = cursor;
          cursor += 1;
        } else {
          for (let i = 0; i < ch.length; i++) {
            const cIt = walk(ch[i], depth + 1, it);
            it.childrenItems.push(cIt);
            if (depth === 0 && ch.length >= 2 && i < ch.length - 1) {
              cursor += 0.3;
            }
          }
          if (it.childrenItems.length === 1) {
            it.rawY = it.childrenItems[0].rawY;
          } else {
            it.rawY = (it.childrenItems[0].rawY + it.childrenItems[it.childrenItems.length - 1].rawY) * 0.5;
          }
        }
        return it;
      }

      for (let r = 0; r < roots.length; r++) {
        walk(roots[r], 0, null);
        if (r < roots.length - 1) cursor += 0.4;
      }

      const numCols = maxDepth + 1;
      const treePixelW = (numCols - 1) * TREE_COL_STEP;
      const startX = Math.round(Math.max(56, (outerW - treePixelW) * 0.5));

      const colX = [];
      for (let c = 0; c < numCols; c++) {
        colX.push(startX + c * TREE_COL_STEP);
      }

      let minR = Infinity, maxR = -Infinity;
      for (let i = 0; i < items.length; i++) {
        if (items[i].rawY < minR) minR = items[i].rawY;
        if (items[i].rawY > maxR) maxR = items[i].rawY;
      }
      const treePixelH = (maxR - minR) * TREE_ROW_STEP;
      const startY = Math.round(Math.max(topPad, (outerH - treePixelH) * 0.5));

      let bottomRootY = -Infinity;
      let maxNodeY = -Infinity;
      for (let i = 0; i < items.length; i++) {
        const it = items[i];
        it.tx = colX[it.depth];
        it.ty = startY + (it.rawY - minR) * TREE_ROW_STEP;
        if (it.depth === 0 && it.ty > bottomRootY) bottomRootY = it.ty;
        if (it.ty > maxNodeY) maxNodeY = it.ty;
      }

      rootAddPos = { x: colX[0], y: bottomRootY + 30 };

      return {
        items,
        colX,
        maxDepth,
        reqW: colX[colX.length - 1] + 175,
        reqH: Math.max(maxNodeY, rootAddPos.y) + 68
      };
    }

    // =====================================================================
    // 4대 조작 액션 (개별 팝업 토글 · 우측 밀기 + × · 상단 일괄배치 · 노드 삭제 모드)
    // =====================================================================
    function toggleSymbol(sym) {
      if (!selectedTarget) return;
      pushUndo();
      quickPruneIds.clear();

      if (selectedTarget === 'ROOT') {
        const wasEmpty = roots.length === 0;
        const idx = roots.findIndex((r) => r.label === sym);
        if (idx !== -1) {
          roots.splice(idx, 1);
        } else {
          const nr = makeNode(sym);
          roots.push(nr);
          sortByActiveSet(roots);
          if (wasEmpty) {
            selectedTarget = nr.id;
            pinnedPopTarget = null;
          }
        }
        requestRender();
        recordTreeStudioAudioState(true);
        return;
      }

      const found = findNode(selectedTarget);
      if (!found) return;
      const pNode = found.node;
      const idx = pNode.children.findIndex((c) => c.label === sym);
      if (idx !== -1) {
        pNode.children.splice(idx, 1);
      } else {
        const child = makeNode(sym);
        const pPos = animPos.get(pNode.id);
        if (pPos) animPos.set(child.id, { x: pPos.x + 10, y: pPos.y });
        pNode.children.push(child);
        sortByActiveSet(pNode.children);
      }
      requestRender();
      recordTreeStudioAudioState(true);
    }

    function batchToggleSelected() {
      if (!selectedTarget || !activeSet.length) return;
      pushUndo();
      quickPruneIds.clear();

      if (selectedTarget === 'ROOT') {
        const allIn = activeSet.every((s) => roots.some((r) => r.label === s));
        if (allIn) {
          roots = [];
        } else {
          for (let i = 0; i < activeSet.length; i++) {
            const s = activeSet[i];
            if (!roots.some((r) => r.label === s)) roots.push(makeNode(s));
          }
          sortByActiveSet(roots);
        }
        requestRender();
        recordTreeStudioAudioState(true);
        return;
      }

      const found = findNode(selectedTarget);
      if (!found) return;
      const pNode = found.node;
      const allIn = activeSet.every((s) => pNode.children.some((c) => c.label === s));
      if (allIn) {
        pNode.children = [];
      } else {
        const pPos = animPos.get(pNode.id);
        for (let i = 0; i < activeSet.length; i++) {
          const s = activeSet[i];
          if (!pNode.children.some((c) => c.label === s)) {
            const child = makeNode(s);
            if (pPos) animPos.set(child.id, { x: pPos.x + 10, y: pPos.y });
            pNode.children.push(child);
          }
        }
        sortByActiveSet(pNode.children);
      }
      requestRender();
      recordTreeStudioAudioState(true);
    }

    function deleteSelectedNode() {
      if (!selectedTarget) return;
      if (selectedTarget === 'ROOT') {
        if (!roots.length) return;
        pushUndo();
        roots = [];
        quickPruneIds.clear();
        pinnedPopTarget = null;
        requestRender();
        recordTreeStudioAudioState(true);
        return;
      }
      const found = findNode(selectedTarget);
      if (!found) return;
      pushUndo();
      quickPruneIds.delete(selectedTarget);
      found.list.splice(found.index, 1);
      selectedTarget = roots.length === 0 ? 'ROOT' : null;
      pinnedPopTarget = null;
      requestRender();
      recordTreeStudioAudioState(true);
    }

    const swipeSpawnBatch = (targetKey) => {
      if (!activeSet.length) return;
      pushUndo();
      quickPruneIds.clear();

      if (targetKey === 'ROOT' || targetKey === 'ROOT_ADD') {
        for (let i = 0; i < activeSet.length; i++) {
          const s = activeSet[i];
          if (!roots.some((r) => r.label === s)) {
            roots.push(makeNode(s));
          }
        }
        sortByActiveSet(roots);
        if (!isDeleteMode) {
          for (let i = 0; i < roots.length; i++) quickPruneIds.add(roots[i].id);
        }
        selectedTarget = null;
        pinnedPopTarget = null;
        requestRender();
        recordTreeStudioAudioState(true);
        return;
      }

      const found = findNode(targetKey);
      if (!found) return;
      const pNode = found.node;
      const pPos = animPos.get(pNode.id);

      for (let i = 0; i < activeSet.length; i++) {
        const s = activeSet[i];
        if (!pNode.children.some((c) => c.label === s)) {
          const child = makeNode(s);
          if (pPos) animPos.set(child.id, { x: pPos.x + 12, y: pPos.y });
          pNode.children.push(child);
        }
      }
      sortByActiveSet(pNode.children);
      if (!isDeleteMode) {
        for (let i = 0; i < pNode.children.length; i++) {
          quickPruneIds.add(pNode.children[i].id);
        }
      }

      selectedTarget = null;
      pinnedPopTarget = null;
      requestRender();
      recordTreeStudioAudioState(true);

      requestAnimationFrame(() => {
        if (!app.isTreeStudioOpen) return;
        const pIt = layoutItems.find((x) => x.id === pNode.id);
        if (pIt) {
          const neededRight = pIt.tx + TREE_COL_STEP + 64;
          const vpW = viewportEl.clientWidth;
          if (neededRight > viewportEl.scrollLeft + vpW) {
            viewportEl.scrollLeft = neededRight - vpW + 20;
            requestRender();
          }
        }
      });
    };

    function quickDeleteByNodeId(nodeId) {
      const found = findNode(nodeId);
      if (!found) return;
      pushUndo();
      quickPruneIds.delete(nodeId);
      found.list.splice(found.index, 1);
      if (roots.length === 0) {
        quickPruneIds.clear();
        if (isDeleteMode) setDeleteMode(false, true);
        selectedTarget = 'ROOT';
      }
      requestRender();
      recordTreeStudioAudioState(true);
    }

    const expandAllFrontierBatch = () => {
      if (!activeSet.length || isBuilderOpen()) return;

      if (roots.length === 0) {
        pushUndo();
        quickPruneIds.clear();
        for (let i = 0; i < activeSet.length; i++) {
          roots.push(makeNode(activeSet[i]));
        }
        selectedTarget = null;
        pinnedPopTarget = null;
        requestRender();
        recordTreeStudioAudioState(true);
        return;
      }

      const leaves = [];
      function collectLeaves(list) {
        for (let i = 0; i < list.length; i++) {
          const n = list[i];
          if (!n.children || n.children.length === 0) leaves.push(n);
          else collectLeaves(n.children);
        }
      }
      collectLeaves(roots);

      if (leaves.length * activeSet.length > 240) {
        if (typeof app.showToast === 'function') {
          app.showToast('⚠️ 가지가 너무 많아집니다. 불필요한 노드를 먼저 정리한 뒤 펼쳐주세요.');
        }
        return;
      }

      pushUndo();
      quickPruneIds.clear();
      selectedTarget = null;
      pinnedPopTarget = null;

      for (let i = 0; i < leaves.length; i++) {
        const leaf = leaves[i];
        const pPos = animPos.get(leaf.id);
        for (let j = 0; j < activeSet.length; j++) {
          const child = makeNode(activeSet[j]);
          if (pPos) animPos.set(child.id, { x: pPos.x + 12, y: pPos.y });
          leaf.children.push(child);
        }
        sortByActiveSet(leaf.children);
      }
      requestRender();
      recordTreeStudioAudioState(true);
    };

    function setDeleteMode(on, silentRecord = false) {
      isDeleteMode = Boolean(on);
      if (btnDeleteMode) btnDeleteMode.classList.toggle('is-on', isDeleteMode);
      if (lblDeleteMode) lblDeleteMode.textContent = isDeleteMode ? '삭제 중' : '노드 삭제';
      if (isDeleteMode) {
        selectedTarget = null;
        pinnedPopTarget = null;
        quickPruneIds.clear();
      } else if (roots.length === 0) {
        selectedTarget = 'ROOT';
      }
      requestRender();
      if (!silentRecord) recordTreeStudioAudioState(true);
    }

    // =====================================================================
    // 우측 슬림 세로 플로팅 팝업 동기화 (매 프레임 불필요한 innerHTML 파괴 방지!)
    // =====================================================================
    function syncPopover() {
      if (isDeleteMode || !selectedTarget || !activeSet.length || isBuilderOpen()) {
        popoverEl.classList.add('hidden');
        pinnedPopTarget = null;
        return;
      }

      let childList = null;
      let anchor = null;

      if (selectedTarget === 'ROOT') {
        childList = roots;
        anchor = (roots.length === 0) ? emptyRootPos : rootAddPos;
      } else {
        const it = layoutItems.find((x) => x.id === selectedTarget);
        if (!it) {
          popoverEl.classList.add('hidden');
          pinnedPopTarget = null;
          return;
        }
        childList = it.ref.children;
        anchor = {
          x: it.tx,
          y: typeof it.y === 'number' ? it.y : it.ty
        };
      }

      if (!anchor) {
        popoverEl.classList.add('hidden');
        return;
      }

      const activeLabels = new Set((childList || []).map((c) => c.label));
      const nextPopSetSig = activeSet.join('\x1f');
      const popSig = `${nextPopSetSig}|${Array.from(activeLabels).sort().join(',')}|${selectedTarget === 'ROOT' && roots.length === 0 ? 0 : 1}`;
      if (popSig !== lastPopRenderedSig) {
        lastPopRenderedSig = popSig;
        if (renderedPopSetSig !== nextPopSetSig || popSymbolsWrap.children.length !== activeSet.length) {
          renderedPopSetSig = nextPopSetSig;
          popSymbolsWrap.innerHTML = '';
          for (let i = 0; i < activeSet.length; i++) {
            const sym = activeSet[i];
            const code = sym.charCodeAt(0);
            const b = document.createElement('button');
            b.type = 'button';
            b.id = `btnTreePopSym_${code}_${i}`;
            b.dataset.sym = sym;
            b.className = 'tree-pop-sym-btn';
            b.textContent = sym;
            popSymbolsWrap.appendChild(b);
          }
        }
        const popBtns = popSymbolsWrap.children;
        for (let i = 0; i < popBtns.length; i++) {
          const b = popBtns[i];
          const sym = b.dataset ? b.dataset.sym : '';
          b.classList.toggle('active', activeLabels.has(sym));
        }
        const allIn = activeSet.every((s) => activeLabels.has(s));
        btnPopBatch.textContent = allIn ? '비우기' : '일괄';
        btnPopDelete.style.display = (selectedTarget === 'ROOT' && roots.length === 0) ? 'none' : 'inline-flex';
      }

      popoverEl.classList.remove('hidden');

      const pw = popoverEl.offsetWidth || 54;
      const ph = popoverEl.offsetHeight || 180;
      const scrollL = viewportEl.scrollLeft;
      const scrollT = viewportEl.scrollTop;
      const vpW = viewportEl.clientWidth;
      const vpH = viewportEl.clientHeight;

      const offsetRight = (selectedTarget === 'ROOT') ? 36 : (TREE_COL_STEP + 32);
      const targetLeft = Math.round(anchor.x + offsetRight);

      if (pinnedPopTarget !== selectedTarget || !pinnedPopCoords) {
        if (!isReplayLocked() && targetLeft > scrollL + vpW - pw - 10) {
          viewportEl.scrollLeft = Math.max(0, targetLeft + pw + 18 - vpW);
        }
        let top = anchor.y - ph * 0.5;
        top = Math.max(scrollT + 10, Math.min(Math.max(scrollT + 10, scrollT + vpH - ph - 10), top));

        pinnedPopTarget = selectedTarget;
        pinnedPopCoords = { left: targetLeft, top: Math.round(top) };
      } else {
        pinnedPopCoords.left = targetLeft;
      }

      popoverEl.style.left = `${pinnedPopCoords.left}px`;
      popoverEl.style.top = `${pinnedPopCoords.top}px`;
    }

    // =====================================================================
    // 초기 좌측 '우측으로 밀기' 전용 순수 벡터 안내 카드 & 메인 캔버스 벡터 드로잉
    // =====================================================================
    function drawLeftSwipeHintCard(g, refX, refY, isLight) {
      const cardW = 208;
      const cardH = 54;
      const cx = Math.max(14, refX - 38 - cardW);
      const cy = Math.round(refY - cardH * 0.5);

      g.save();
      g.fillStyle = isLight ? 'rgba(255, 255, 255, 0.94)' : 'rgba(30, 41, 59, 0.90)';
      g.strokeStyle = isLight ? '#cbd5e1' : 'rgba(148, 163, 184, 0.26)';
      g.lineWidth = 1.2;
      treeDrawRoundedRect(g, cx, cy, cardW, cardH, 12);
      g.fill();
      g.stroke();

      const ix = cx + 16;
      const iy = cy + cardH * 0.5;
      const accent = isLight ? '#0d9488' : '#2dd4bf';

      g.fillStyle = isLight ? 'rgba(13, 148, 136, 0.14)' : 'rgba(45, 212, 191, 0.18)';
      g.strokeStyle = accent;
      g.lineWidth = 1.6;
      g.beginPath();
      g.arc(ix, iy, 5.5, 0, Math.PI * 2);
      g.fill();
      g.stroke();

      g.beginPath();
      g.moveTo(ix + 7.5, iy);
      g.lineTo(ix + 23, iy);
      g.moveTo(ix + 18.5, iy - 4);
      g.lineTo(ix + 23.5, iy);
      g.lineTo(ix + 18.5, iy + 4);
      g.lineCap = 'round';
      g.lineJoin = 'round';
      g.stroke();

      const tx = cx + 49;
      g.textAlign = 'left';
      g.textBaseline = 'middle';
      g.fillStyle = isLight ? '#0f172a' : '#f1f5f9';
      g.font = '700 11.5px "Pretendard", -apple-system, sans-serif';
      g.fillText('노드를 누른 채 우측으로 밀면', tx, cy + 19.5);

      g.fillStyle = isLight ? '#64748b' : '#94a3b8';
      g.font = '600 11px "Pretendard", -apple-system, sans-serif';
      g.fillText('하위 가지가 일괄 생성됩니다', tx, cy + 35.5);
      g.restore();
    }

    // 스튜디오 캔버스 & MP4 내보내기 공용 순수 벡터 스테이지 드로잉 함수
    function drawTreeStageVectorScene(g, outerW, outerH, scrollL, scrollT, isLight) {
      const inkColor = isLight ? '#0f172a' : '#f8fafc';
      const lineColor = isLight ? '#334155' : '#cbd5e1';
      const focusAccent = isLight ? '#0d9488' : '#2dd4bf';
      const focusFill = isLight ? 'rgba(13, 148, 136, 0.11)' : 'rgba(45, 212, 191, 0.18)';

      g.save();
      g.translate(-scrollL, -scrollT);

      if (layoutItems.length === 0 && emptyRootPos) {
        const { x, y } = emptyRootPos;
        const isSel = selectedTarget === 'ROOT';

        if (!swipeDragVisual && !isBuilderOpen()) {
          drawLeftSwipeHintCard(g, x, y, isLight);
        }

        g.save();
        g.fillStyle = isSel ? focusFill : (isLight ? '#ffffff' : 'rgba(255,255,255,0.05)');
        g.strokeStyle = isSel ? focusAccent : (isLight ? '#94a3b8' : '#64748b');
        g.lineWidth = isSel ? 2 : 1.5;
        g.beginPath();
        g.arc(x, y, 19, 0, Math.PI * 2);
        g.fill();
        g.stroke();

        g.strokeStyle = isSel ? (isLight ? '#0f766e' : '#5eead4') : inkColor;
        g.lineWidth = 2.1;
        g.lineCap = 'round';
        g.beginPath();
        g.moveTo(x - 5.5, y);
        g.lineTo(x + 5.5, y);
        g.moveTo(x, y - 5.5);
        g.lineTo(x, y + 5.5);
        g.stroke();
        g.restore();
      } else {
        if (layoutItems.length === 1 && latestLayout && latestLayout.maxDepth === 0 && !swipeDragVisual && !isDeleteMode && !isBuilderOpen()) {
          drawLeftSwipeHintCard(g, layoutItems[0].x, layoutItems[0].y, isLight);
        }

        // 1) 연결선 ('—' 및 '<')
        const padX = 11.5;
        for (let i = 0; i < layoutItems.length; i++) {
          const it = layoutItems[i];
          if (!it.childrenItems.length) continue;
          const px = it.x + padX;
          const py = it.y;
          for (let j = 0; j < it.childrenItems.length; j++) {
            const chIt = it.childrenItems[j];
            const cx = chIt.x - padX;
            const cy = chIt.y;
            if (cx <= px + 2) continue;
            g.save();
            g.beginPath();
            g.moveTo(px, py);
            g.lineTo(cx, cy);
            g.strokeStyle = lineColor;
            g.lineWidth = 1.5;
            g.lineCap = 'round';
            g.stroke();
            g.restore();
          }
        }

        // 2) 노드 문자 & 상태 링 & 점선 연결 [×]
        for (let i = 0; i < layoutItems.length; i++) {
          const it = layoutItems[i];
          const nx = it.x;
          const ny = it.y;
          const isSel = selectedTarget === it.id;
          const isHov = hoverTarget === it.id;
          const r = 13.5;

          if (isDeleteMode) {
            g.save();
            g.fillStyle = isHov
              ? (isLight ? 'rgba(225, 29, 72, 0.14)' : 'rgba(244, 63, 94, 0.26)')
              : (isLight ? 'rgba(225, 29, 72, 0.04)' : 'rgba(244, 63, 94, 0.08)');
            g.strokeStyle = isHov
              ? (isLight ? '#e11d48' : '#fb7185')
              : (isLight ? 'rgba(225, 29, 72, 0.42)' : 'rgba(251, 113, 133, 0.4)');
            g.lineWidth = isHov ? 1.8 : 1.15;
            if (!isHov) g.setLineDash([2.5, 2.5]);
            g.beginPath();
            g.arc(nx, ny, r, 0, Math.PI * 2);
            g.fill();
            g.stroke();
            g.restore();
          } else if (isSel) {
            g.save();
            g.fillStyle = focusFill;
            g.strokeStyle = focusAccent;
            g.lineWidth = 1.9;
            g.beginPath();
            g.arc(nx, ny, r, 0, Math.PI * 2);
            g.fill();
            g.stroke();

            if (it.childrenItems.length === 0) {
              g.strokeStyle = isLight ? 'rgba(13, 148, 136, 0.48)' : 'rgba(45, 212, 191, 0.5)';
              g.lineWidth = 1.4;
              g.setLineDash([3, 3]);
              g.beginPath();
              g.moveTo(nx + r + 2, ny);
              g.lineTo(nx + r + 16, ny);
              g.stroke();
            }
            g.restore();
          } else if (isHov) {
            g.save();
            g.fillStyle = isLight ? 'rgba(15, 23, 42, 0.06)' : 'rgba(255, 255, 255, 0.09)';
            g.beginPath();
            g.arc(nx, ny, r, 0, Math.PI * 2);
            g.fill();
            g.restore();
          }

          g.save();
          const isItalic = /^[a-z]$/.test(it.label);
          g.font = `${isItalic ? 'italic ' : ''}700 ${TREE_FONT_SIZE}px "Cambria Math", "STIX Two Text", "Times New Roman", "Pretendard", sans-serif`;
          g.textAlign = 'center';
          g.textBaseline = 'middle';
          g.fillStyle = (isDeleteMode && isHov) ? (isLight ? '#be123c' : '#fda4af') : inkColor;
          g.fillText(it.label, nx, ny + 0.5);
          g.restore();

          if (quickPruneIds.has(it.id)) {
            const bx = nx + 36;
            const by = ny;
            const isDelHov = hoverQuickDelId === it.id;

            g.save();
            g.strokeStyle = isDelHov
              ? (isLight ? '#e11d48' : '#fb7185')
              : (isLight ? 'rgba(148, 163, 184, 0.72)' : 'rgba(148, 163, 184, 0.45)');
            g.lineWidth = 1.2;
            g.setLineDash([2.5, 2.5]);
            g.beginPath();
            g.moveTo(nx + 12, by);
            g.lineTo(bx - 9, by);
            g.stroke();
            g.setLineDash([]);

            g.fillStyle = isDelHov
              ? (isLight ? '#ffe4e6' : 'rgba(225, 29, 72, 0.28)')
              : (isLight ? '#ffffff' : '#1e293b');
            g.strokeStyle = isDelHov
              ? (isLight ? '#e11d48' : '#fb7185')
              : (isLight ? '#cbd5e1' : 'rgba(148, 163, 184, 0.38)');
            g.lineWidth = 1.2;
            g.beginPath();
            g.arc(bx, by, 8.5, 0, Math.PI * 2);
            g.fill();
            g.stroke();

            const cr = 3.1;
            g.strokeStyle = isDelHov
              ? (isLight ? '#e11d48' : '#fb7185')
              : (isLight ? '#64748b' : '#cbd5e1');
            g.lineWidth = 1.5;
            g.lineCap = 'round';
            g.beginPath();
            g.moveTo(bx - cr, by - cr);
            g.lineTo(bx + cr, by + cr);
            g.moveTo(bx + cr, by - cr);
            g.lineTo(bx - cr, by + cr);
            g.stroke();
            g.restore();
          }
        }

        // 3) 1열 하단 다중 시작점 추가 '+' 벡터 핸들
        if (rootAddPos && !isDeleteMode) {
          const { x, y } = rootAddPos;
          const isSel = selectedTarget === 'ROOT';
          const isHov = hoverTarget === 'ROOT_ADD';
          g.save();
          g.fillStyle = isSel
            ? focusFill
            : (isHov ? (isLight ? '#ffffff' : 'rgba(255,255,255,0.08)') : 'transparent');
          g.strokeStyle = (isSel || isHov)
            ? focusAccent
            : (isLight ? 'rgba(148,163,184,0.52)' : 'rgba(148,163,184,0.28)');
          g.lineWidth = isSel ? 1.8 : 1.2;
          if (!isSel) g.setLineDash([3, 3]);
          g.beginPath();
          g.arc(x, y, 10.5, 0, Math.PI * 2);
          g.fill();
          g.stroke();
          g.setLineDash([]);

          g.strokeStyle = (isSel || isHov) ? focusAccent : (isLight ? '#94a3b8' : '#64748b');
          g.lineWidth = 1.6;
          g.lineCap = 'round';
          g.beginPath();
          g.moveTo(x - 3.6, y);
          g.lineTo(x + 3.6, y);
          g.moveTo(x, y - 3.6);
          g.lineTo(x, y + 3.6);
          g.stroke();
          g.restore();
        }
      }

      // 우측 밀기 드래그 중 실시간 부채꼴 벡터 피드백
      if (swipeDragVisual && activeSet.length > 0) {
        const { fromX, fromY, pullDist, ready } = swipeDragVisual;
        const reach = Math.min(TREE_COL_STEP - 12, Math.max(12, pullDist));
        const count = activeSet.length;
        const spread = Math.min(22, TREE_ROW_STEP * 0.72) * (reach / (TREE_COL_STEP - 12));

        g.save();
        for (let i = 0; i < count; i++) {
          const offsetIdx = i - (count - 1) * 0.5;
          const ty = fromY + offsetIdx * spread;
          const tx = fromX + 11 + reach;

          g.beginPath();
          g.moveTo(fromX + 11, fromY);
          g.lineTo(tx - 8, ty);
          g.strokeStyle = ready
            ? focusAccent
            : (isLight ? 'rgba(100, 116, 139, 0.45)' : 'rgba(148, 163, 184, 0.45)');
          g.lineWidth = ready ? 1.6 : 1.2;
          if (!ready) g.setLineDash([3, 3]);
          else g.setLineDash([]);
          g.stroke();

          if (ready) {
            g.fillStyle = focusAccent;
            g.font = '700 13px "Cambria Math", "Pretendard", sans-serif';
            g.textAlign = 'center';
            g.textBaseline = 'middle';
            g.fillText(activeSet[i], tx + 2, ty);
          }
        }
        g.restore();
      }

      g.restore();
    }

    const requestRender = () => {
      if (!app.isTreeStudioOpen) return;
      if (countBadgeText) {
        countBadgeText.textContent = `총 ${countLeaves()}가지`;
      }
      if (!rafId) {
        rafId = requestAnimationFrame(renderTick);
      }
    };

    const renderTick = () => {
      rafId = 0;
      if (!this.isTreeStudioOpen || modal.style.display === 'none') return;

      const outerW = Math.max(200, stageOuter.clientWidth || TREE_LOGICAL_W);
      const outerH = Math.max(150, stageOuter.clientHeight || (TREE_LOGICAL_H - 46));
      const dpr = (typeof this._getToolkitCanvasRenderDpr === 'function')
        ? this._getToolkitCanvasRenderDpr(outerW, outerH, bodyScale, 3.0)
        : Math.min(2.5, Math.max(2.0, window.devicePixelRatio || 2));

      const targetW = Math.round(outerW * dpr);
      const targetH = Math.round(outerH * dpr);
      if (mainCv.width !== targetW || mainCv.height !== targetH) {
        mainCv.width = targetW;
        mainCv.height = targetH;
      }
      mainCv.style.width = `${outerW}px`;
      mainCv.style.height = `${outerH}px`;

      latestLayout = computeVirtualLayout(outerW, outerH);
      layoutItems = latestLayout.items;

      const nextWidthCss = latestLayout.reqW > outerW - 18 ? `${Math.round(latestLayout.reqW)}px` : '100%';
      const nextHeightCss = latestLayout.reqH > outerH ? `${Math.round(latestLayout.reqH)}px` : '100%';
      if (sizerEl.style.width !== nextWidthCss) sizerEl.style.width = nextWidthCss;
      if (sizerEl.style.height !== nextHeightCss) sizerEl.style.height = nextHeightCss;

      let moving = false;
      const snapImmediate = isReplayLocked();
      const liveIds = new Set();

      for (let i = 0; i < layoutItems.length; i++) {
        const it = layoutItems[i];
        liveIds.add(it.id);
        const p = animPos.get(it.id);
        if (!p || snapImmediate) {
          animPos.set(it.id, { x: it.tx, y: it.ty });
          it.x = it.tx;
          it.y = it.ty;
        } else {
          const dx = it.tx - p.x;
          const dy = it.ty - p.y;
          if (Math.abs(dx) > 0.35 || Math.abs(dy) > 0.35) {
            p.x += dx * 0.36;
            p.y += dy * 0.36;
            moving = true;
          } else {
            p.x = it.tx;
            p.y = it.ty;
          }
          it.x = p.x;
          it.y = p.y;
        }
      }
      for (const k of animPos.keys()) {
        if (!liveIds.has(k)) animPos.delete(k);
      }

      syncPopover();

      const isLight = isLightUiTheme();
      ctx2d.save();
      ctx2d.scale(dpr, dpr);
      ctx2d.clearRect(0, 0, outerW, outerH);
      drawTreeStageVectorScene(ctx2d, outerW, outerH, viewportEl.scrollLeft, viewportEl.scrollTop, isLight);
      ctx2d.restore();

      if (moving) {
        rafId = requestAnimationFrame(renderTick);
      }
    };

    viewportEl.addEventListener('scroll', () => {
      if (!this.isTreeStudioOpen) return;
      requestRender();
      if (!isReplayLocked()) recordTreeStudioAudioState(false);
    }, { passive: true });

    // =====================================================================
    // 포인터 좌표 정규화(스테이지 scale 완벽 보정) & 우측 밀기 제스처
    // =====================================================================
    function clientToVirtual(clientX, clientY) {
      const rect = stageOuter.getBoundingClientRect();
      const outerW = Math.max(200, stageOuter.clientWidth || TREE_LOGICAL_W);
      const outerH = Math.max(150, stageOuter.clientHeight || (TREE_LOGICAL_H - 46));
      const scaleX = rect.width > 2 ? (outerW / rect.width) : 1;
      const scaleY = rect.height > 2 ? (outerH / rect.height) : 1;
      const lx = (clientX - rect.left) * scaleX;
      const ly = (clientY - rect.top) * scaleY;
      return {
        lx,
        ly,
        vx: lx + viewportEl.scrollLeft,
        vy: ly + viewportEl.scrollTop,
        scaleX,
        scaleY
      };
    }

    function hitTestQuickDeleteBadge(vx, vy) {
      if (!quickPruneIds.size) return null;
      let bestId = null;
      let bestD = Infinity;
      for (let i = 0; i < layoutItems.length; i++) {
        const it = layoutItems[i];
        if (!quickPruneIds.has(it.id)) continue;
        const bx = it.x + 36;
        const by = it.y;
        const d = Math.hypot(vx - bx, vy - by);
        if (d <= 14.5 && d < bestD) {
          bestD = d;
          bestId = it.id;
        }
      }
      return bestId;
    }

    function getAnchorForTargetKey(key) {
      if (key === 'ROOT') return emptyRootPos;
      if (key === 'ROOT_ADD') return rootAddPos;
      const it = layoutItems.find((x) => x.id === key);
      return it ? { x: it.x, y: it.y } : null;
    }

    function hitTestVirtual(vx, vy) {
      if (roots.length === 0 && emptyRootPos) {
        return Math.hypot(vx - emptyRootPos.x, vy - emptyRootPos.y) <= 30 ? 'ROOT' : null;
      }
      if (rootAddPos && !isDeleteMode && Math.hypot(vx - rootAddPos.x, vy - rootAddPos.y) <= 17) {
        return 'ROOT_ADD';
      }

      let bestId = null;
      let bestScore = Infinity;
      for (let i = 0; i < layoutItems.length; i++) {
        const it = layoutItems[i];
        const dx = Math.abs(vx - it.x);
        const dy = Math.abs(vy - it.y);
        if (dx <= 24 && dy <= 15) {
          const score = dx * 0.7 + dy * 1.3;
          if (score < bestScore) {
            bestScore = score;
            bestId = it.id;
          }
        }
      }
      return bestId;
    }

    const SWIPE_START_PX = 10;
    const SWIPE_COMMIT_PX = 24;

    viewportEl.addEventListener('pointerdown', (e) => {
      if (!this.isTreeStudioOpen || isReplayLocked() || isBuilderOpen()) return;
      if (e.pointerType === 'mouse' && typeof e.button === 'number' && e.button !== 0) return;
      if (popoverEl.contains(e.target)) return;
      const pt = clientToVirtual(e.clientX, e.clientY);
      const delHit = hitTestQuickDeleteBadge(pt.vx, pt.vy);
      const nodeHit = delHit ? null : hitTestVirtual(pt.vx, pt.vy);

      downInfo = {
        id: e.pointerId,
        lx0: pt.lx,
        ly0: pt.ly,
        vx0: pt.vx,
        vy0: pt.vy,
        startScrollL: viewportEl.scrollLeft,
        delHit,
        nodeHit,
        mode: 'pending'
      };
    });

    viewportEl.addEventListener('pointermove', (e) => {
      if (!this.isTreeStudioOpen || isReplayLocked() || isBuilderOpen()) return;
      const pt = clientToVirtual(e.clientX, e.clientY);

      if (downInfo && downInfo.id === e.pointerId) {
        const dx = pt.lx - downInfo.lx0;
        const dy = pt.ly - downInfo.ly0;

        if (downInfo.mode === 'pending') {
          if (downInfo.nodeHit && dx >= SWIPE_START_PX && dx > Math.abs(dy) * 1.15) {
            downInfo.mode = 'swipe_branch';
            try { viewportEl.setPointerCapture(e.pointerId); } catch (_) { }
          } else if (!downInfo.nodeHit && !downInfo.delHit && Math.abs(dx) > 14 && Math.abs(dx) > Math.abs(dy) * 1.2) {
            downInfo.mode = 'pan_x';
          } else if (Math.abs(dy) > 18 && Math.abs(dy) > Math.abs(dx)) {
            downInfo.mode = 'cancelled';
          }
        }

        if (downInfo.mode === 'swipe_branch') {
          const anch = getAnchorForTargetKey(downInfo.nodeHit);
          if (anch) {
            const pullDist = Math.max(0, dx);
            swipeDragVisual = {
              fromX: anch.x,
              fromY: anch.y,
              pullDist,
              ready: pullDist >= SWIPE_COMMIT_PX
            };
            requestRender();
            recordTreeStudioAudioState(false);
          }
          return;
        }

        if (downInfo.mode === 'pan_x') {
          viewportEl.scrollLeft = Math.max(0, downInfo.startScrollL - dx);
          return;
        }
      }

      if (popoverEl.contains(e.target)) {
        if (hoverTarget !== null || hoverQuickDelId !== null) {
          hoverTarget = null;
          hoverQuickDelId = null;
          viewportEl.style.cursor = 'default';
          requestRender();
        }
        return;
      }

      const delHov = hitTestQuickDeleteBadge(pt.vx, pt.vy);
      const nodeHov = delHov ? null : hitTestVirtual(pt.vx, pt.vy);
      if (delHov !== hoverQuickDelId || nodeHov !== hoverTarget) {
        hoverQuickDelId = delHov;
        hoverTarget = nodeHov;
        viewportEl.style.cursor = (delHov || nodeHov) ? 'pointer' : 'default';
        requestRender();
      }
    });

    viewportEl.addEventListener('pointerup', (e) => {
      if (!downInfo || downInfo.id !== e.pointerId) return;
      const info = downInfo;
      downInfo = null;
      if (!this.isTreeStudioOpen || isReplayLocked()) return;

      if (swipeDragVisual) {
        const commit = swipeDragVisual.ready;
        swipeDragVisual = null;
        if (commit && info.nodeHit) {
          swipeSpawnBatch(info.nodeHit);
          return;
        }
        requestRender();
        recordTreeStudioAudioState(true);
      }

      if (info.mode === 'swipe_branch' || info.mode === 'pan_x' || info.mode === 'cancelled') {
        return;
      }

      const pt = clientToVirtual(e.clientX, e.clientY);
      const slip = Math.hypot(pt.lx - info.lx0, pt.ly - info.ly0);
      if (slip > 20) return;

      const delHit = info.delHit || hitTestQuickDeleteBadge(pt.vx, pt.vy);
      if (delHit) {
        quickDeleteByNodeId(delHit);
        return;
      }

      const hit = info.nodeHit || hitTestVirtual(pt.vx, pt.vy);

      if (isDeleteMode) {
        if (hit && hit !== 'ROOT' && hit !== 'ROOT_ADD') {
          quickDeleteByNodeId(hit);
        }
        return;
      }

      quickPruneIds.clear();

      if (hit === 'ROOT' || hit === 'ROOT_ADD') {
        selectedTarget = 'ROOT';
        pinnedPopTarget = null;
      } else if (hit) {
        selectedTarget = hit;
        pinnedPopTarget = null;
      } else {
        selectedTarget = roots.length === 0 ? 'ROOT' : null;
        pinnedPopTarget = null;
      }
      requestRender();
      recordTreeStudioAudioState(true);
    });

    viewportEl.addEventListener('pointercancel', () => {
      downInfo = null;
      if (swipeDragVisual) {
        swipeDragVisual = null;
        requestRender();
      }
    });

    // =====================================================================
    // 상단·팝업 버튼 바인딩 & 모달 열기/닫기/캔버스 삽입
    // =====================================================================
    registerModalBtnTap(popSymbolsWrap, '.tree-pop-sym-btn', (btn) => {
      const sym = btn.dataset ? btn.dataset.sym : '';
      if (sym) toggleSymbol(sym);
    });
    registerModalBtnTap(btnPopBatch, null, () => batchToggleSelected());
    registerModalBtnTap(btnPopDelete, null, () => deleteSelectedNode());
    registerModalBtnTap(btnTopBatch, null, () => expandAllFrontierBatch());
    registerModalBtnTap(btnDeleteMode, null, () => setDeleteMode(!isDeleteMode));
    registerModalBtnTap(btnUndo, null, () => performUndo());

    registerModalBtnTap(btnClear, null, () => {
      if (isBuilderOpen()) return;
      if (roots.length > 0) pushUndo();
      roots = [];
      quickPruneIds.clear();
      if (isDeleteMode) setDeleteMode(false, true);
      selectedTarget = 'ROOT';
      pinnedPopTarget = null;
      viewportEl.scrollTop = 0;
      viewportEl.scrollLeft = 0;
      requestRender();
      recordTreeStudioAudioState(true);
    });

    const resetTransientState = () => {
      stopAnimLoop();
      downInfo = null;
      activeBtnTap = null;
      swipeDragVisual = null;
      hoverTarget = null;
      hoverQuickDelId = null;
      pinnedPopTarget = null;
      pinnedPopCoords = null;
      lastPopRenderedSig = '';
      lastBuilderRenderedSig = '';
      viewportEl.style.cursor = 'default';
    };

    const getTreeStudioCardState = () => ({
      v: 1,
      activeSet: activeSet.slice(),
      roots: runtimeToCompactNodes(roots)
    });

    const applyTreeStudioCardState = (srcState) => {
      const norm = treeNormalizeStateData(srcState);
      nextNodeSeq = 1;
      activeSet = norm.activeSet.slice();
      draftSet = activeSet.slice();
      roots = compactToRuntimeNodes(norm.roots);
      hasStartedOnce = activeSet.length > 0;
      currentSetText.textContent = hasStartedOnce ? activeSet.join(' · ') : '세트 선택';
      undoStack.length = 0;
      syncUndoBtnUI();
      quickPruneIds.clear();
      setDeleteMode(false, true);
      animPos.clear();
      viewportEl.scrollTop = 0;
      viewportEl.scrollLeft = 0;

      if (hasStartedOnce) {
        builderOverlay.classList.add('hidden');
        selectedTarget = roots.length === 0 ? 'ROOT' : null;
      } else {
        builderTab = 'upper';
        builderOverlay.classList.remove('hidden');
        renderBuilderUI(true);
        selectedTarget = 'ROOT';
      }
    };

    const closeModal = (closeOpts = null) => {
      if (!this.isTreeStudioOpen) return;
      this.isTreeStudioOpen = false;
      const fromSession = Boolean(closeOpts && closeOpts.fromSession);
      const fromReplay = Boolean(closeOpts && closeOpts.fromReplay);
      const immediate = Boolean((closeOpts && closeOpts.immediate) || fromReplay || isReplayLocked());

      resetTransientState();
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
        this.closeToolkitModalSession('tree_diagram_studio');
      }
    };

    const openModal = (initialState = null) => {
      if (typeof this._syncToolkitModalReplayMount === 'function') {
        this._syncToolkitModalReplayMount(modal, false);
      }
      this._toolkitModalOpenedByReplay = false;
      resetTransientState();

      const hasValidCardState = Boolean(
        initialState &&
        typeof initialState === 'object' &&
        !(typeof Event !== 'undefined' && initialState instanceof Event) &&
        Array.isArray(initialState.roots) &&
        initialState.roots.length > 0
      );

      if (hasValidCardState) {
        applyTreeStudioCardState(initialState);
      } else {
        nextNodeSeq = 1;
        builderTab = 'upper';
        draftSet = [];
        activeSet = [];
        hasStartedOnce = false;
        roots = [];
        selectedTarget = 'ROOT';
        quickPruneIds.clear();
        undoStack.length = 0;
        syncUndoBtnUI();
        setDeleteMode(false, true);
        animPos.clear();
        currentSetText.textContent = '세트 선택';
        viewportEl.scrollTop = 0;
        viewportEl.scrollLeft = 0;
        builderOverlay.classList.remove('hidden');
        renderBuilderUI(true);
      }

      const openedFromViewer = Boolean(
        typeof this._isViewerOrReplayBlockingEdit === 'function' &&
        this._isViewerOrReplayBlockingEdit()
      );
      if (btnArchive) {
        btnArchive.style.display = openedFromViewer ? 'none' : '';
      }

      this.isTreeStudioOpen = true;
      lastAppliedReplayStaticSig = '';
      modal.style.display = 'flex';
      modal.classList.add('show');
      syncTreeStudioScale();
      requestRender();

      if (typeof this.openToolkitModalSession === 'function') {
        this.openToolkitModalSession('tree_diagram_studio', () => closeModal({ fromSession: true }));
      }
    };

    if (btnClose) {
      registerModalBtnTap(btnClose, null, () => closeModal());
    }

    if (btnArchive) {
      registerModalBtnTap(btnArchive, null, () => {
        if (roots.length === 0 || isBuilderOpen()) {
          if (typeof this.showToast === 'function') {
            this.showToast('먼저 수형도를 그려주세요.');
          }
          return;
        }

        const curState = getTreeStudioCardState();
        const exported = this.renderTreeStudioBoardCardDiagram(curState);
        if (!exported || !exported.rendered) return;

        const totalCases = treeCountCompactLeaves(curState.roots);
        const cardTitle = `수형도 (${totalCases}가지)`;
        const toolkitCardPayload = {
          toolId: 'tree_diagram_studio',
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

        // 세로로 긴 대형 수형도도 칠판 상하 밖으로 잘리지 않고 한눈에 깔끔히 들어오도록 양방향 비율 계산
        const vw = window.innerWidth || 1280;
        const vh = window.innerHeight || 800;
        const maxCardH = Math.max(220, Math.min(560, vh - 160));
        const maxCardW = Math.max(240, Math.min(520, Math.round(vw * 0.40)));
        let insertCardW = Math.min(maxCardW, Math.max(190, exported.logicalW));
        let insertCardH = Math.round(insertCardW * exported.aspect);
        if (insertCardH > maxCardH) {
          insertCardH = maxCardH;
          insertCardW = Math.max(130, Math.round(insertCardH / exported.aspect));
        }

        const spawnScreenX = Math.round(Math.max(82, Math.min(vw - insertCardW - 36, vw * 0.50)));
        const spawnScreenY = Math.round(Math.max(64, Math.min(vh - insertCardH - 92, 72)));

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

    // 전역 키보드·리사이즈 리스너 (모달 열려 있을 때만 격리 동작, 본체 단축키 침범 0%)
    window.addEventListener('keydown', (e) => {
      if (!this.isTreeStudioOpen || isReplayLocked()) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        if (isBuilderOpen() && hasStartedOnce) {
          builderOverlay.classList.add('hidden');
          requestRender();
          recordTreeStudioAudioState(true);
          return;
        }
        if (isDeleteMode) {
          setDeleteMode(false);
          return;
        }
        closeModal();
        return;
      }

      if (isBuilderOpen()) return;

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        e.stopPropagation();
        performUndo();
        return;
      }
      if ((e.key === 'Backspace' || e.key === 'Delete') && selectedTarget && !isDeleteMode) {
        e.preventDefault();
        e.stopPropagation();
        deleteSelectedNode();
        return;
      }
      if (!e.ctrlKey && !e.metaKey && !e.altKey && selectedTarget && !isDeleteMode && e.key.length === 1) {
        const hit = activeSet.find((s) => s === e.key) || activeSet.find((s) => s.toLowerCase() === e.key.toLowerCase());
        if (hit) {
          e.preventDefault();
          e.stopPropagation();
          toggleSymbol(hit);
        }
      }
    }, true);

    window.addEventListener('resize', () => {
      if (!this.isTreeStudioOpen) return;
      syncTreeStudioScale();
      pinnedPopTarget = null;
      requestRender();
    });

    // =========================================================================
    // 3. 리플레이 · 실시간 화면 공유 · /stage/mp4/ 100% 순수 벡터 풀 UI 합성 브리지
    // =========================================================================
    this._isTreeStudioActivelyAnimating = () => Boolean(
      this.isTreeStudioOpen && (rafId || downInfo || swipeDragVisual)
    );

    this._getTreeStudioActiveCursorKind = (targetEl, isPointerDown) => {
      if (swipeDragVisual) return 'grabbing';
      if (targetEl && typeof targetEl.closest === 'function') {
        if (targetEl.closest('button, a, label, [role="button"]')) return 'pointer';
      }
      if (hoverQuickDelId || hoverTarget) return 'pointer';
      return isPointerDown ? 'pointer' : 'arrow';
    };

    this._captureTreeStudioReplayState = () => {
      if (!this.isTreeStudioOpen) return null;
      return {
        staticState: {
          v: 1,
          bo: isBuilderOpen() ? 1 : 0,
          bt: builderTab,
          ds: draftSet.slice(),
          as: activeSet.slice(),
          hs: hasStartedOnce ? 1 : 0,
          rt: serializeRuntimeNodesWithIds(roots),
          sel: selectedTarget || null,
          dm: isDeleteMode ? 1 : 0,
          qp: Array.from(quickPruneIds)
        },
        dynState: {
          sl: Math.round(viewportEl.scrollLeft),
          st: Math.round(viewportEl.scrollTop),
          hov: hoverTarget || null,
          hd: hoverQuickDelId || null,
          swp: swipeDragVisual
            ? [Math.round(swipeDragVisual.fromX), Math.round(swipeDragVisual.fromY), Math.round(swipeDragVisual.pullDist), swipeDragVisual.ready ? 1 : 0]
            : null
        }
      };
    };

    this._lerpTreeStudioReplayState = (stA, dynA, stB, dynB, alpha) => {
      const lerp = (a, b) => (typeof a === 'number' && typeof b === 'number') ? (a + (b - a) * alpha) : a;
      const outDyn = dynA ? { ...dynA } : null;
      if (outDyn && dynB) {
        if (typeof dynA.sl === 'number' && typeof dynB.sl === 'number') outDyn.sl = lerp(dynA.sl, dynB.sl);
        if (typeof dynA.st === 'number' && typeof dynB.st === 'number') outDyn.st = lerp(dynA.st, dynB.st);
        if (Array.isArray(dynA.swp) && Array.isArray(dynB.swp) && dynA.swp.length >= 4 && dynB.swp.length >= 4) {
          const pd = lerp(dynA.swp[2], dynB.swp[2]);
          outDyn.swp = [dynA.swp[0], dynA.swp[1], pd, pd >= SWIPE_COMMIT_PX ? 1 : 0];
        }
      }
      return { staticState: stA, dynState: outDyn };
    };

    this._applyTreeStudioReplayState = (staticSt, dynSt, opts = null) => {
      stopAnimLoop();
      downInfo = null;

      const inReplay = Boolean(opts && opts.inReplay);
      const wasOpen = Boolean(this.isTreeStudioOpen && modal.classList.contains('show') && modal.style.display !== 'none');

      if (!wasOpen) {
        this.isTreeStudioOpen = true;
        this._activeToolkitModalId = 'tree_diagram_studio';
        if (btnArchive) {
          const hideArchive = !inReplay && Boolean(typeof this._isViewerOrReplayBlockingEdit === 'function' && this._isViewerOrReplayBlockingEdit());
          btnArchive.style.display = hideArchive ? 'none' : '';
        }
        modal.style.display = 'flex';
        modal.classList.add('show');
        lastAppliedReplayStaticSig = '';
        syncTreeStudioScale();
      } else {
        const curMW = modal.clientWidth || 0;
        const curMH = modal.clientHeight || 0;
        if (curMW > 0 && curMH > 0 && (curMW !== lastScaledModalW || curMH !== lastScaledModalH)) {
          syncTreeStudioScale();
        }
      }

      if (staticSt && typeof staticSt === 'object') {
        const nextSig = JSON.stringify(staticSt);
        if (nextSig !== lastAppliedReplayStaticSig) {
          lastAppliedReplayStaticSig = nextSig;
          builderTab = (staticSt.bt === 'lower' || staticSt.bt === 'num') ? staticSt.bt : 'upper';
          draftSet = Array.isArray(staticSt.ds) ? staticSt.ds.map(String) : [];
          activeSet = Array.isArray(staticSt.as) ? staticSt.as.map(String) : [];
          hasStartedOnce = Boolean(staticSt.hs);
          currentSetText.textContent = activeSet.length ? activeSet.join(' · ') : '세트 선택';
          roots = deserializeRuntimeNodesWithIds(staticSt.rt || []);
          selectedTarget = staticSt.sel || null;
          isDeleteMode = Boolean(staticSt.dm);
          if (btnDeleteMode) btnDeleteMode.classList.toggle('is-on', isDeleteMode);
          if (lblDeleteMode) lblDeleteMode.textContent = isDeleteMode ? '삭제 중' : '노드 삭제';
          quickPruneIds = new Set(Array.isArray(staticSt.qp) ? staticSt.qp.map(String) : []);
          pinnedPopTarget = null;
          lastPopRenderedSig = '';

          if (staticSt.bo) {
            builderOverlay.classList.remove('hidden');
            renderBuilderUI(true);
          } else {
            builderOverlay.classList.add('hidden');
          }
        }
      }

      if (dynSt && typeof dynSt === 'object') {
        hoverTarget = dynSt.hov || null;
        hoverQuickDelId = dynSt.hd || null;
        if (Array.isArray(dynSt.swp) && dynSt.swp.length >= 4) {
          swipeDragVisual = {
            fromX: Number(dynSt.swp[0]) || 0,
            fromY: Number(dynSt.swp[1]) || 0,
            pullDist: Number(dynSt.swp[2]) || 0,
            ready: Boolean(dynSt.swp[3])
          };
        } else {
          swipeDragVisual = null;
        }
        renderTick();
        if (typeof dynSt.sl === 'number' && isFinite(dynSt.sl)) viewportEl.scrollLeft = Math.max(0, dynSt.sl);
        if (typeof dynSt.st === 'number' && isFinite(dynSt.st)) viewportEl.scrollTop = Math.max(0, dynSt.st);
      } else {
        hoverTarget = null;
        hoverQuickDelId = null;
        swipeDragVisual = null;
      }

      renderTick();
    };

    // /stage/mp4/ 동영상 변환기용 100% 순수 벡터 풀 UI 합성기 (헤더·서브바·스크롤 트리·세로 팝업·세트 빌더 전체 벡터)
    this._renderTreeStudioModalToExportCanvas = (outCtx, helper) => {
      if (!this.isTreeStudioOpen || !modal || modal.style.display === 'none' || !helper) return false;
      const { fitScale, isLight, toOutRect, drawRoundBox } = helper;
      const cardEl = modal.querySelector('.tree-studio-card');
      const cardR = toOutRect(cardEl);
      if (!cardR) return false;

      const hdrScale = Math.max(0.25, fitScale);
      const bodyR = toOutRect(studioBody);
      const uiScale = Math.max(0.2, ((bodyR ? bodyR.stageW : cardR.stageW) / TREE_LOGICAL_W) * fitScale);
      const isBtnHi = (el) => Boolean(el && el.classList && (el.classList.contains('replay-ui-btn-hover') || el.classList.contains('replay-ui-btn-active')));

      // 1) 모달 카드 그림자 및 본체 프레임
      outCtx.save();
      outCtx.shadowColor = isLight ? 'rgba(15, 23, 42, 0.16)' : 'rgba(0, 0, 0, 0.62)';
      outCtx.shadowBlur = 34 * hdrScale;
      outCtx.shadowOffsetY = 12 * hdrScale;
      drawRoundBox(cardR.x, cardR.y, cardR.w, cardR.h, 16 * hdrScale);
      outCtx.fillStyle = isLight ? '#ffffff' : '#0b1120';
      outCtx.fill();
      outCtx.restore();

      outCtx.save();
      drawRoundBox(cardR.x, cardR.y, cardR.w, cardR.h, 16 * hdrScale);
      outCtx.clip();

      // 2) 상단 헤더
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
          const ly = logoR.y + logoR.h * 0.2;
          const uw = (logoR.w * 0.64) / 24;
          const uh = (logoR.h * 0.60) / 20;
          outCtx.save();
          outCtx.strokeStyle = isLight ? '#0f172a' : '#e2e8f0';
          outCtx.lineWidth = Math.max(1.1, 1.8 * hdrScale);
          outCtx.lineCap = 'round';
          outCtx.beginPath();
          outCtx.arc(lx + 4 * uw, ly + 10 * uh, 1.8 * uw, 0, Math.PI * 2);
          outCtx.moveTo(lx + 6 * uw, ly + 9 * uh);
          outCtx.lineTo(lx + 11 * uw, ly + 5.5 * uh);
          outCtx.moveTo(lx + 6 * uw, ly + 11 * uh);
          outCtx.lineTo(lx + 11 * uw, ly + 14.5 * uh);
          outCtx.moveTo(lx + 14 * uw, ly + 5 * uh);
          outCtx.lineTo(lx + 19.5 * uw, ly + 3 * uh);
          outCtx.moveTo(lx + 14 * uw, ly + 6 * uh);
          outCtx.lineTo(lx + 19.5 * uw, ly + 8 * uh);
          outCtx.moveTo(lx + 14 * uw, ly + 14.5 * uh);
          outCtx.lineTo(lx + 19.5 * uw, ly + 14.5 * uh);
          outCtx.stroke();
          outCtx.restore();
        }

        const titleEl = studioHeaderEl.querySelector('.n-axis-title-text');
        const titleR = toOutRect(titleEl);
        if (titleR) {
          outCtx.fillStyle = isLight ? '#0f172a' : '#f8fafc';
          outCtx.font = `700 ${Math.max(10, Math.round(14 * hdrScale))}px "Pretendard", sans-serif`;
          outCtx.textAlign = 'left';
          outCtx.textBaseline = 'middle';
          outCtx.fillText('수형도', titleR.x, titleR.y + titleR.h * 0.5);
        }

        const archR = toOutRect(btnArchive);
        if (archR) {
          const hov = isBtnHi(btnArchive);
          drawRoundBox(archR.x, archR.y, archR.w, archR.h, 8 * hdrScale);
          outCtx.fillStyle = isLight ? (hov ? '#f1f5f9' : '#f8fafc') : (hov ? 'rgba(255,255,255,0.13)' : 'rgba(255,255,255,0.07)');
          outCtx.fill();
          outCtx.strokeStyle = isLight ? (hov ? '#94a3b8' : '#cbd5e1') : (hov ? 'rgba(226,232,240,0.42)' : 'rgba(203,213,225,0.24)');
          outCtx.lineWidth = Math.max(1, hdrScale);
          outCtx.stroke();

          outCtx.fillStyle = isLight ? '#0f172a' : '#f1f5f9';
          outCtx.font = `600 ${Math.max(9, Math.round(12.5 * hdrScale))}px "Pretendard", sans-serif`;
          outCtx.textAlign = 'center';
          outCtx.textBaseline = 'middle';
          outCtx.fillText('캔버스 삽입', archR.x + archR.w * 0.5, archR.y + archR.h * 0.5 + 0.5 * hdrScale);
        }

        const closeR = toOutRect(btnClose);
        if (closeR) {
          const hov = isBtnHi(btnClose);
          if (hov) {
            drawRoundBox(closeR.x, closeR.y, closeR.w, closeR.h, 8 * hdrScale);
            outCtx.fillStyle = isLight ? '#f1f5f9' : 'rgba(255, 255, 255, 0.08)';
            outCtx.fill();
          }
          const ccx = closeR.x + closeR.w * 0.5;
          const ccy = closeR.y + closeR.h * 0.5;
          const cs = 4.2 * hdrScale;
          outCtx.strokeStyle = isLight ? (hov ? '#0f172a' : '#64748b') : (hov ? '#f8fafc' : '#94a3b8');
          outCtx.lineWidth = Math.max(1.1, 1.75 * hdrScale);
          outCtx.lineCap = 'round';
          outCtx.beginPath();
          outCtx.moveTo(ccx - cs, ccy - cs);
          outCtx.lineTo(ccx + cs, ccy + cs);
          outCtx.moveTo(ccx + cs, ccy - cs);
          outCtx.lineTo(ccx - cs, ccy + cs);
          outCtx.stroke();
        }
      }

      // 3) 서브 컨트롤 바
      const subR = toOutRect(subbarEl);
      if (subR) {
        outCtx.fillStyle = isLight ? '#f8fafc' : '#0f172a';
        outCtx.fillRect(subR.x, subR.y, subR.w, subR.h);
        outCtx.strokeStyle = isLight ? '#e2e8f0' : 'rgba(148, 163, 184, 0.16)';
        outCtx.lineWidth = Math.max(1, uiScale);
        outCtx.beginPath();
        outCtx.moveTo(subR.x, subR.y + subR.h);
        outCtx.lineTo(subR.x + subR.w, subR.y + subR.h);
        outCtx.stroke();

        const subBtns = [btnOpenSetBuilder, btnTopBatch, btnDeleteMode, btnUndo, btnClear];
        for (let i = 0; i < subBtns.length; i++) {
          const b = subBtns[i];
          const br = toOutRect(b);
          if (!br) continue;
          const isDelOn = (b === btnDeleteMode && isDeleteMode);
          const hov = isBtnHi(b);
          outCtx.save();
          if (b.disabled) outCtx.globalAlpha = 0.36;
          drawRoundBox(br.x, br.y, br.w, br.h, 9 * uiScale);
          outCtx.fillStyle = isDelOn
            ? (isLight ? '#fff1f2' : 'rgba(225, 29, 72, 0.22)')
            : (isLight ? '#ffffff' : '#1e293b');
          outCtx.fill();
          outCtx.strokeStyle = isDelOn
            ? (isLight ? '#e11d48' : '#fb7185')
            : (hov ? '#94a3b8' : (isLight ? '#cbd5e1' : 'rgba(148, 163, 184, 0.28)'));
          outCtx.lineWidth = Math.max(1, 1.5 * uiScale);
          outCtx.stroke();

          outCtx.fillStyle = isDelOn
            ? (isLight ? '#be123c' : '#fda4af')
            : (isLight ? '#0f172a' : '#f1f5f9');
          outCtx.font = `800 ${Math.max(8, Math.round(12 * uiScale))}px "Pretendard", sans-serif`;
          outCtx.textAlign = 'center';
          outCtx.textBaseline = 'middle';
          const labelTxt = (b.textContent || '').replace(/\s+/g, ' ').trim();
          outCtx.fillText(labelTxt, br.x + br.w * 0.5, br.y + br.h * 0.5);
          outCtx.restore();
        }

        const pillEl = subbarEl.querySelector('.tree-case-count-pill');
        const pillR = toOutRect(pillEl);
        if (pillR) {
          drawRoundBox(pillR.x, pillR.y, pillR.w, pillR.h, 999);
          outCtx.fillStyle = isLight ? '#ecfdf5' : 'rgba(16, 185, 129, 0.14)';
          outCtx.fill();
          outCtx.strokeStyle = isLight ? '#a7f3d0' : 'rgba(110, 231, 183, 0.28)';
          outCtx.lineWidth = Math.max(1, uiScale);
          outCtx.stroke();
          outCtx.fillStyle = isLight ? '#065f46' : '#6ee7b7';
          outCtx.font = `800 ${Math.max(8, Math.round(12 * uiScale))}px "Pretendard", sans-serif`;
          outCtx.textAlign = 'center';
          outCtx.textBaseline = 'middle';
          outCtx.fillText(countBadgeText ? countBadgeText.textContent : '', pillR.x + pillR.w * 0.5, pillR.y + pillR.h * 0.5);
        }
      }

      // 4) 메인 수형도 벡터 스테이지
      const stgR = toOutRect(stageOuter);
      if (stgR) {
        outCtx.save();
        outCtx.beginPath();
        outCtx.rect(stgR.x, stgR.y, stgR.w, stgR.h);
        outCtx.clip();
        outCtx.fillStyle = isLight ? '#f5f7fb' : '#0f172a';
        outCtx.fillRect(stgR.x, stgR.y, stgR.w, stgR.h);

        const outerW = Math.max(200, stageOuter.clientWidth || TREE_LOGICAL_W);
        const outerH = Math.max(150, stageOuter.clientHeight || (TREE_LOGICAL_H - 46));
        outCtx.translate(stgR.x, stgR.y);
        outCtx.scale(stgR.w / outerW, stgR.h / outerH);
        drawTreeStageVectorScene(outCtx, outerW, outerH, viewportEl.scrollLeft, viewportEl.scrollTop, isLight);
        outCtx.restore();

        // 5) 우측 슬림 세로 플로팅 팝업이 열려 있을 때 벡터 합성
        if (!popoverEl.classList.contains('hidden') && !isBuilderOpen()) {
          const popR = toOutRect(popoverEl);
          if (popR) {
            outCtx.save();
            outCtx.beginPath();
            outCtx.rect(stgR.x, stgR.y, stgR.w, stgR.h);
            outCtx.clip();

            drawRoundBox(popR.x, popR.y, popR.w, popR.h, 14 * uiScale);
            outCtx.fillStyle = isLight ? 'rgba(255, 255, 255, 0.98)' : 'rgba(30, 41, 59, 0.96)';
            outCtx.fill();
            outCtx.strokeStyle = isLight ? '#cbd5e1' : 'rgba(148, 163, 184, 0.28)';
            outCtx.lineWidth = Math.max(1, 1.5 * uiScale);
            outCtx.stroke();

            const popBtns = popoverEl.querySelectorAll('button');
            popBtns.forEach((pb) => {
              const pbr = toOutRect(pb);
              if (!pbr) return;
              const isAct = pb.classList.contains('active');
              const isDel = pb === btnPopDelete;
              drawRoundBox(pbr.x, pbr.y, pbr.w, pbr.h, 8 * uiScale);
              if (isAct) {
                outCtx.fillStyle = isLight ? '#0f172a' : '#f1f5f9';
                outCtx.fill();
              } else if (!isDel) {
                outCtx.fillStyle = pb === btnPopBatch
                  ? (isLight ? '#f1f5f9' : 'rgba(255,255,255,0.08)')
                  : (isLight ? '#ffffff' : '#0f172a');
                outCtx.fill();
                outCtx.strokeStyle = isLight ? '#cbd5e1' : 'rgba(148, 163, 184, 0.26)';
                outCtx.lineWidth = Math.max(1, 1.3 * uiScale);
                outCtx.stroke();
              }
              if (isDel) {
                const cx = pbr.x + pbr.w * 0.5;
                const cy = pbr.y + pbr.h * 0.5;
                const s = 4.2 * uiScale;
                outCtx.strokeStyle = isLight ? '#e11d48' : '#fb7185';
                outCtx.lineWidth = Math.max(1.1, 1.6 * uiScale);
                outCtx.beginPath();
                outCtx.moveTo(cx - s, cy - s * 0.6);
                outCtx.lineTo(cx + s, cy - s * 0.6);
                outCtx.rect(cx - s * 0.72, cy - s * 0.6, s * 1.44, s * 1.55);
                outCtx.stroke();
              } else {
                outCtx.fillStyle = isAct
                  ? (isLight ? '#ffffff' : '#0f172a')
                  : (isLight ? '#0f172a' : '#f8fafc');
                outCtx.font = `800 ${Math.max(8, Math.round((pb === btnPopBatch ? 11.5 : 15) * uiScale))}px "Cambria Math", "Pretendard", sans-serif`;
                outCtx.textAlign = 'center';
                outCtx.textBaseline = 'middle';
                outCtx.fillText((pb.textContent || '').trim(), pbr.x + pbr.w * 0.5, pbr.y + pbr.h * 0.5);
              }
            });
            outCtx.restore();
          }
        }
      }

      // 6) 기호 세트 빌더 오버레이가 열려 있을 때 순수 벡터 합성
      if (isBuilderOpen()) {
        const ovR = toOutRect(builderOverlay);
        const boxEl = builderOverlay.querySelector('.tree-builder-box');
        const bxR = toOutRect(boxEl);
        if (ovR && bxR) {
          outCtx.fillStyle = isLight ? 'rgba(243, 246, 251, 0.94)' : 'rgba(11, 17, 32, 0.93)';
          outCtx.fillRect(ovR.x, ovR.y, ovR.w, ovR.h);

          drawRoundBox(bxR.x, bxR.y, bxR.w, bxR.h, 16 * uiScale);
          outCtx.fillStyle = isLight ? '#ffffff' : '#1e293b';
          outCtx.fill();
          outCtx.strokeStyle = isLight ? '#cbd5e1' : 'rgba(148, 163, 184, 0.26)';
          outCtx.lineWidth = Math.max(1, 1.5 * uiScale);
          outCtx.stroke();

          const tEl = boxEl.querySelector('.tree-builder-title');
          const tR = toOutRect(tEl);
          if (tR) {
            outCtx.fillStyle = isLight ? '#0f172a' : '#f8fafc';
            outCtx.font = `800 ${Math.max(10, Math.round(15 * uiScale))}px "Pretendard", sans-serif`;
            outCtx.textAlign = 'left';
            outCtx.textBaseline = 'middle';
            outCtx.fillText('사용할 기호 세트 고르기', tR.x, tR.y + tR.h * 0.5);
          }

          const tabsR = toOutRect(builderTabsWrap);
          if (tabsR) {
            drawRoundBox(tabsR.x, tabsR.y, tabsR.w, tabsR.h, 10 * uiScale);
            outCtx.fillStyle = isLight ? '#e2e8f0' : '#0f172a';
            outCtx.fill();
            builderTabsWrap.querySelectorAll('.tree-b-tab').forEach((tb) => {
              const tr = toOutRect(tb);
              if (!tr) return;
              const act = tb.classList.contains('active');
              if (act) {
                drawRoundBox(tr.x, tr.y, tr.w, tr.h, 8 * uiScale);
                outCtx.fillStyle = isLight ? '#ffffff' : '#334155';
                outCtx.fill();
              }
              outCtx.fillStyle = act ? (isLight ? '#0f172a' : '#ffffff') : (isLight ? '#475569' : '#94a3b8');
              outCtx.font = `800 ${Math.max(8, Math.round(12.5 * uiScale))}px "Pretendard", sans-serif`;
              outCtx.textAlign = 'center';
              outCtx.textBaseline = 'middle';
              outCtx.fillText((tb.textContent || '').trim(), tr.x + tr.w * 0.5, tr.y + tr.h * 0.5);
            });
          }

          charGridEl.querySelectorAll('.tree-char-tile').forEach((tl) => {
            const tr = toOutRect(tl);
            if (!tr) return;
            const pk = tl.classList.contains('picked');
            drawRoundBox(tr.x, tr.y, tr.w, tr.h, 9 * uiScale);
            outCtx.fillStyle = pk
              ? (isLight ? '#0f172a' : '#f1f5f9')
              : (isLight ? '#f8fafc' : '#0f172a');
            outCtx.fill();
            if (!pk) {
              outCtx.strokeStyle = isLight ? '#cbd5e1' : 'rgba(148, 163, 184, 0.24)';
              outCtx.lineWidth = Math.max(1, 1.3 * uiScale);
              outCtx.stroke();
            }
            outCtx.fillStyle = pk
              ? (isLight ? '#ffffff' : '#0f172a')
              : (isLight ? '#0f172a' : '#f8fafc');
            outCtx.font = `800 ${Math.max(9, Math.round(15 * uiScale))}px "Cambria Math", "Pretendard", sans-serif`;
            outCtx.textAlign = 'center';
            outCtx.textBaseline = 'middle';
            outCtx.fillText((tl.textContent || '').trim(), tr.x + tr.w * 0.5, tr.y + tr.h * 0.5);
          });

          const finR = toOutRect(btnFinishSet);
          if (finR) {
            outCtx.save();
            if (btnFinishSet.disabled) outCtx.globalAlpha = 0.28;
            drawRoundBox(finR.x, finR.y, finR.w, finR.h, 10 * uiScale);
            outCtx.fillStyle = isLight ? '#0f172a' : '#f1f5f9';
            outCtx.fill();
            outCtx.fillStyle = isLight ? '#ffffff' : '#0f172a';
            outCtx.font = `800 ${Math.max(9, Math.round(14 * uiScale))}px "Pretendard", sans-serif`;
            outCtx.textAlign = 'center';
            outCtx.textBaseline = 'middle';
            outCtx.fillText('세트 완성 · 시작하기', finR.x + finR.w * 0.5, finR.y + finR.h * 0.5);
            outCtx.restore();
          }
        }
      }

      outCtx.restore();

      // 7) 모달 외곽 테두리 마감
      drawRoundBox(cardR.x, cardR.y, cardR.w, cardR.h, 16 * hdrScale);
      outCtx.strokeStyle = isLight ? '#e2e8f0' : 'rgba(148, 163, 184, 0.20)';
      outCtx.lineWidth = Math.max(1, hdrScale);
      outCtx.stroke();
      return true;
    };

    this.openTreeStudioModal = openModal;
    this.closeTreeStudioModal = closeModal;
    this.getTreeStudioState = getTreeStudioCardState;
  };
})();
