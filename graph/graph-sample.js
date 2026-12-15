/**
 * Graphly 2번 서브링크 프로토타입: [그래프 샘플] 4단계 콤보 (3.5배속 오토파일럿 시연 ➔ 즉시 손맛 체험)
 * - 100% 실제 Graphly 엔진(engine.js + app-core/canvas/cards.js) 샌드박스 구동
 * - Step 1: [전체화면] 삼차함수 극점 드래그 & x·y축 보조 수선
 * - Step 2: [전체화면] 직선 교점·접선 스냅 & |f(x)| 전체 절댓값 접어올리기
 * - Step 3: [전체화면] 무리함수 & y=x 역함수 실시간 대칭 연동 (원함수 시작점 드래그 시 역함수 동시 변형)
 * - Step 4: [전체화면 ➔ 칠판 창모드] 다중 개형 카드(#1·#2) 나란히 비교 & 칠판 판서
 */
(() => {
  'use strict';

  const AUTO_ADVANCE_MS = 4300; // 체험 구간에서 미터치 시 자동 다음 단계 전환 대기 시간

  const iframe = document.getElementById('gsAppIframe');
  const shield = document.getElementById('gsInteractionShield');
  const hudEl = document.getElementById('gsTopStatusHud');
  const hudMainText = document.getElementById('gsHudMainText');
  const hudSubText = document.getElementById('gsHudSubText');
  const handleGuideEl = document.getElementById('gsHandleGuide');
  const guideBubbleText = document.getElementById('gsGuideBubbleText');
  const cursorEl = document.getElementById('gsVirtualCursor');
  const cursorTagEl = document.getElementById('gsCursorTag');
  const bootVeil = document.getElementById('gsBootVeil');
  const bootText = document.getElementById('gsBootText');
  const stepTabsWrap = document.getElementById('gsStepTabs');
  const btnReplayStep = document.getElementById('gsBtnReplayStep');
  const btnNextOrSkip = document.getElementById('gsBtnNextOrSkip');
  const btnNextLabel = document.getElementById('gsBtnNextLabel');
  const nextProgressEl = document.getElementById('gsNextProgress');

  let ctx = null; // { app, doc, win }
  let currentStepIdx = 0;
  let activeRunToken = 0;
  let currentPhase = 'watch'; // 'watch' | 'try'
  let userTouchedInStep = false;
  let autoAdvanceStartPerf = 0;
  let autoAdvanceRafId = 0;
  let guideTrackRafId = 0;
  let guideTargetResolver = null;
  let cursorPos = { x: window.innerWidth * 0.5, y: window.innerHeight * 0.5 };
  let activeSyntheticPointerTarget = null;

  const STEPS_META = [
    {
      title: '1/4 · 전체화면 삼차함수 극점 드래그',
      watchSub: '3.5배속 시연 중 · 수식 입력 없이 극점 드래그만으로 개형과 보조 수선을 완성합니다',
      tryMain: '✋ 직접 체험 · 삼차함수 빨간 극점을 드래그해 보세요!',
      trySub: '극점을 당기면 3차 수식이 실시간 역산되며 보조 수선이 함께 따라 움직입니다',
      bubble: '👆 빨간 극점을 직접 드래그해 보세요!'
    },
    {
      title: '2/4 · 다중 곡선 교점 스냅 & |f(x)| 절댓값',
      watchSub: '3.5배속 시연 중 · 직선을 추가해 교점을 찾고 클릭 한 번으로 |f(x)|를 접어 올립니다',
      tryMain: '✋ 직접 체험 · 직선이나 극점을 움직여 교점 변화를 확인해 보세요!',
      trySub: '접혀 올라간 |f(x)| 첨점과 직선의 교점이 실시간 수치해석으로 즉시 계산됩니다',
      bubble: '👆 직선 또는 극점을 직접 움직여 보세요!'
    },
    {
      title: '3/4 · 무리함수 & y=x 역함수 실시간 연동',
      watchSub: '3.5배속 시연 중 · 무리함수의 y=x 역함수를 생성하고 시작점을 움직여 교점을 관찰합니다',
      tryMain: '✋ 직접 체험 · 무리함수 시작점을 당겨 역함수 동시 연동을 느껴보세요!',
      trySub: '원함수 시작점을 움직이면 y=x 대칭 역함수 곡선이 데칼코마니처럼 실시간으로 함께 움직입니다',
      bubble: '👆 무리함수 시작점을 드래그해 보세요!'
    },
    {
      title: '4/4 · 전체화면 ➔ 칠판 창모드 개형 비교',
      watchSub: '3.5배속 시연 중 · 전체화면 그래프를 칠판 카드로 넘겨 #1 · #2 개형을 나란히 비교 판서합니다',
      tryMain: '✋ 직접 체험 · 칠판 위 그래프 창을 옮기거나 펜으로 직접 판서해 보세요!',
      trySub: '카드 안의 그래프도 살아있어 언제든 수정·비교하고 링크 하나로 학생에게 공유할 수 있습니다',
      bubble: '👆 그래프 창을 움직이거나 빈 칠판에 판서해 보세요!'
    }
  ];

  function resolveBaseHref() {
    if (/\/prototypes\//i.test(window.location.pathname || '')) {
      return new URL('/', window.location.origin).href;
    }
    return new URL('../', window.location.href).href;
  }

  function easeInOutCubic(t) {
    return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  }

  function sleep(ms, token) {
    return new Promise((resolve) => {
      setTimeout(() => {
        resolve(token === activeRunToken);
      }, ms);
    });
  }

  function setCursorVisible(visible, tagText = '') {
    if (!cursorEl) return;
    cursorEl.classList.toggle('is-visible', Boolean(visible));
    if (cursorTagEl) cursorTagEl.textContent = visible ? (tagText || '') : '';
  }

  function moveCursorInstant(x, y, tagText = null) {
    cursorPos.x = x;
    cursorPos.y = y;
    if (cursorEl) {
      cursorEl.style.transform = `translate3d(${Math.round(x)}px, ${Math.round(y)}px, 0)`;
    }
    if (tagText !== null && cursorTagEl) {
      cursorTagEl.textContent = tagText;
    }
  }

  function spawnClickRipple(x, y) {
    const el = document.createElement('div');
    el.className = 'gs-click-ripple';
    el.style.left = `${Math.round(x)}px`;
    el.style.top = `${Math.round(y)}px`;
    document.body.appendChild(el);
    setTimeout(() => {
      if (el.parentNode) el.parentNode.removeChild(el);
    }, 520);
  }

  async function animateCursorTo(targetX, targetY, durationMs, token, tagText = null) {
    if (token !== activeRunToken) return false;
    if (tagText !== null && cursorTagEl) cursorTagEl.textContent = tagText;
    setCursorVisible(true, tagText !== null ? tagText : (cursorTagEl ? cursorTagEl.textContent : ''));
    const startX = cursorPos.x;
    const startY = cursorPos.y;
    const dur = Math.max(40, durationMs);
    const t0 = performance.now();

    return await new Promise((resolve) => {
      const tick = (now) => {
        if (token !== activeRunToken) {
          resolve(false);
          return;
        }
        const p = Math.min(1, (now - t0) / dur);
        const e = easeInOutCubic(p);
        moveCursorInstant(startX + (targetX - startX) * e, startY + (targetY - startY) * e);
        if (p < 1) {
          requestAnimationFrame(tick);
        } else {
          resolve(true);
        }
      };
      requestAnimationFrame(tick);
    });
  }

  function getElementCenterInViewport(el) {
    if (!el) return null;
    const r = el.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) return null;
    return {
      x: r.left + r.width * 0.5,
      y: r.top + r.height * 0.5,
      rect: r
    };
  }

  function mathToClientCoords(mx, my) {
    if (!ctx || !ctx.app || !ctx.app.canvas) return { x: window.innerWidth * 0.5, y: window.innerHeight * 0.5 };
    const { app } = ctx;
    const sp = app.mathToScreen(mx, my);
    const rect = app.canvas.getBoundingClientRect();
    const scaleX = app.screenWidth > 0 ? (rect.width / app.screenWidth) : 1;
    const scaleY = app.screenHeight > 0 ? (rect.height / app.screenHeight) : 1;
    return {
      x: rect.left + sp.x * scaleX,
      y: rect.top + sp.y * scaleY
    };
  }

  function getGraphHandleClientCoords(graphIdx, handleIdx) {
    if (!ctx || !ctx.app) return null;
    const { app } = ctx;
    const g = app.graphs && app.graphs[graphIdx];
    if (!g || !Array.isArray(g.handles) || !g.handles[handleIdx]) return null;
    const wp = app.engine.getHandleWorldPos(g, g.handles[handleIdx]);
    if (!wp || !Number.isFinite(wp.x) || !Number.isFinite(wp.y)) return null;
    return mathToClientCoords(wp.x, wp.y);
  }

  function dispatchPointer(targetEl, type, clientX, clientY, isDown) {
    if (!ctx || !ctx.win || !targetEl) return;
    const WinPE = ctx.win.PointerEvent || window.PointerEvent;
    const WinME = ctx.win.MouseEvent || window.MouseEvent;
    const init = {
      bubbles: true,
      cancelable: true,
      view: ctx.win,
      clientX,
      clientY,
      screenX: clientX,
      screenY: clientY,
      pointerId: 1,
      pointerType: 'mouse',
      isPrimary: true,
      button: 0,
      buttons: isDown ? 1 : 0,
      pressure: isDown ? 0.5 : 0
    };
    try {
      targetEl.dispatchEvent(new WinPE(type, init));
    } catch (_) {
      const mouseMap = { pointerdown: 'mousedown', pointermove: 'mousemove', pointerup: 'mouseup' };
      if (mouseMap[type]) targetEl.dispatchEvent(new WinME(mouseMap[type], init));
    }
  }

  function releaseAnySyntheticPointer() {
    if (activeSyntheticPointerTarget && ctx && ctx.win) {
      try {
        dispatchPointer(activeSyntheticPointerTarget, 'pointerup', cursorPos.x, cursorPos.y, false);
      } catch (_) {}
    }
    activeSyntheticPointerTarget = null;
    if (cursorEl) cursorEl.classList.remove('is-down');
  }

  async function moveAndClickElement(el, moveMs, token, tagText = '') {
    if (token !== activeRunToken || !el) return false;
    try {
      el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    } catch (_) {}
    const center = getElementCenterInViewport(el);
    if (!center) return false;
    if (!(await animateCursorTo(center.x, center.y, moveMs, token, tagText))) return false;
    cursorEl.classList.add('is-down');
    spawnClickRipple(center.x, center.y);
    dispatchPointer(el, 'pointerdown', center.x, center.y, true);
    if (!(await sleep(55, token))) return false;
    dispatchPointer(el, 'pointerup', center.x, center.y, false);
    el.click();
    cursorEl.classList.remove('is-down');
    return await sleep(90, token);
  }

  async function dragElementClientToClient(targetEl, fromPt, toPt, durationMs, token, tagText = '') {
    if (token !== activeRunToken || !targetEl || !fromPt || !toPt) return false;
    if (!(await animateCursorTo(fromPt.x, fromPt.y, 190, token, tagText))) return false;

    cursorEl.classList.add('is-down');
    spawnClickRipple(fromPt.x, fromPt.y);
    activeSyntheticPointerTarget = targetEl;
    dispatchPointer(targetEl, 'pointerdown', fromPt.x, fromPt.y, true);

    const dur = Math.max(90, durationMs);
    const t0 = performance.now();
    const ok = await new Promise((resolve) => {
      const step = (now) => {
        if (token !== activeRunToken) {
          releaseAnySyntheticPointer();
          resolve(false);
          return;
        }
        const p = Math.min(1, (now - t0) / dur);
        const e = easeInOutCubic(p);
        const cx = fromPt.x + (toPt.x - fromPt.x) * e;
        const cy = fromPt.y + (toPt.y - fromPt.y) * e;
        moveCursorInstant(cx, cy);
        dispatchPointer(targetEl, 'pointermove', cx, cy, true);
        if (p < 1) {
          requestAnimationFrame(step);
        } else {
          resolve(true);
        }
      };
      requestAnimationFrame(step);
    });
    if (!ok) return false;

    dispatchPointer(targetEl, 'pointerup', toPt.x, toPt.y, false);
    activeSyntheticPointerTarget = null;
    cursorEl.classList.remove('is-down');
    return await sleep(80, token);
  }

  async function dragGraphHandleToMath(graphIdx, handleIdx, targetMX, targetMY, durationMs, token, tagText = '') {
    if (!ctx || !ctx.app || !ctx.app.canvas) return false;
    const fromPt = getGraphHandleClientCoords(graphIdx, handleIdx);
    if (!fromPt) return false;
    const toPt = mathToClientCoords(targetMX, targetMY);
    return await dragElementClientToClient(ctx.app.canvas, fromPt, toPt, durationMs, token, tagText);
  }

  async function selectAndAddPresetViaUI(presetKey, labelHint, token) {
    if (!ctx || token !== activeRunToken) return false;
    const { app, doc } = ctx;

    // 1. 좌측 그래프 추가 서랍 열기
    if (app.isDrawerCollapsed || app.activeDrawerPanel !== 'panelPresets') {
      const btnPresets = doc.getElementById('btnRailPresets');
      if (btnPresets && getElementCenterInViewport(btnPresets)) {
        if (!(await moveAndClickElement(btnPresets, 210, token, '그래프 추가'))) return false;
      } else if (typeof app.openDrawer === 'function') {
        app.openDrawer('panelPresets');
      }
      if (!(await sleep(80, token))) return false;
    }

    // 2. 해당 개형이 속한 카테고리 탭 클릭 (기본·도형 vs 미적분)
    const metaInfo = app.meta && app.meta[presetKey];
    if (metaInfo) {
      const targetTab = app.normalizePresetTab(metaInfo.category);
      if (app.normalizePresetTab(app._currentCat) !== targetTab) {
        const tabBtn = doc.querySelector(`#panelPresets .cat-tab-btn[data-cat="${targetTab}"]`);
        if (tabBtn && getElementCenterInViewport(tabBtn)) {
          if (!(await moveAndClickElement(tabBtn, 190, token, targetTab === 'tab_calculus' ? '미적분 탭' : '기본·도형 탭'))) return false;
        } else {
          app._currentCat = targetTab;
          app.renderFuncList(true);
        }
        if (!(await sleep(70, token))) return false;
      } else {
        app.renderFuncList();
      }
    }

    // 3. 프리셋 개형 칩 클릭
    const presetBtn = doc.querySelector(`#funcGrid [data-preset="${presetKey}"]`);
    if (presetBtn && getElementCenterInViewport(presetBtn)) {
      if (!(await moveAndClickElement(presetBtn, 230, token, labelHint))) return false;
    } else {
      app.addGraph(presetKey);
    }

    // 4. 전체화면 좌표계가 시원하게 보이도록 서랍 접기
    if (!app.isDrawerCollapsed && typeof app.closeDrawer === 'function') {
      app.closeDrawer();
    }
    app.render();
    return await sleep(90, token);
  }

  function resetCleanFullscreenGraphStage() {
    if (!ctx) return;
    const { app, doc } = ctx;
    if (hudEl) hudEl.classList.remove('pos-top');
    app.closeCurveContextSubPopovers();

    // 기존 그래프 카드 정리
    app._hasPrimaryGraphCard = false;
    app.graphCardData = null;
    app.primaryGraphCardSnapshot = null;
    const gWidget = doc.getElementById('graphCardWidget');
    if (gWidget) gWidget.style.display = 'none';
    if (Array.isArray(app.extraGraphCards)) {
      app.extraGraphCards.forEach((c) => {
        if (c && c.el && c.el.parentNode) c.el.parentNode.removeChild(c.el);
      });
      app.extraGraphCards = [];
    }
    app.graphCaseCounter = 1;
    app.inkStrokes = [];
    app.boardStickers = [];
    app.showInverseGuide = false;
    const chkInv = doc.getElementById('chkInverseGuide');
    if (chkInv) chkInv.checked = false;
    app.showGuides = false;

    app.enterGraphModeFromBoard({ resetGraphCanvas: true });
    if (typeof app.setCanvasTheme === 'function') {
      app.setCanvasTheme('white_paper', false);
    }
    app.panX = 0;
    app.panY = 0;
    app.xSpan = 8.5;
    app.ySpan = 6.0;
    app.setZoomLevel(1.0);
    app.render();
  }

  function updateStepTabUI(stepIdx) {
    if (!stepTabsWrap) return;
    stepTabsWrap.querySelectorAll('.gs-step-tab').forEach((btn) => {
      const idx = Number(btn.dataset.step);
      btn.classList.toggle('is-active', idx === stepIdx);
    });
  }

  function stopAutoAdvanceAndGuideLoops() {
    if (autoAdvanceRafId) {
      cancelAnimationFrame(autoAdvanceRafId);
      autoAdvanceRafId = 0;
    }
    if (guideTrackRafId) {
      cancelAnimationFrame(guideTrackRafId);
      guideTrackRafId = 0;
    }
    guideTargetResolver = null;
    if (nextProgressEl) nextProgressEl.style.width = '0%';
    if (handleGuideEl) handleGuideEl.classList.remove('is-visible');
  }

  function startGuideTrackingLoop(resolverFn, bubbleLabel) {
    guideTargetResolver = resolverFn;
    if (guideBubbleText) guideBubbleText.textContent = bubbleLabel || '';
    if (guideTrackRafId) cancelAnimationFrame(guideTrackRafId);

    const loop = () => {
      if (currentPhase !== 'try' || !guideTargetResolver) {
        if (handleGuideEl) handleGuideEl.classList.remove('is-visible');
        return;
      }
      // 사용자가 현재 드래그 중이거나 이미 터치한 뒤에는 시야를 가리지 않도록 펄스 숨김
      const isDraggingNow = Boolean(
        ctx && ctx.app && (
          ctx.app.draggedHandleIdx !== null ||
          ctx.app.isDraggingCurve ||
          ctx.app.isPanning ||
          ctx.app.isDrawingInk ||
          ctx.app._isDraggingOrResizingAnyCard
        )
      );
      if (userTouchedInStep || isDraggingNow) {
        if (handleGuideEl) handleGuideEl.classList.remove('is-visible');
      } else {
        const pt = guideTargetResolver();
        if (pt && Number.isFinite(pt.x) && Number.isFinite(pt.y)) {
          handleGuideEl.classList.add('is-visible');
          const clampedX = Math.max(120, Math.min(window.innerWidth - 120, pt.x));
          const clampedY = Math.max(115, Math.min(window.innerHeight - 95, pt.y));
          handleGuideEl.style.transform = `translate3d(${Math.round(clampedX)}px, ${Math.round(clampedY)}px, 0)`;
        } else if (handleGuideEl) {
          handleGuideEl.classList.remove('is-visible');
        }
      }
      guideTrackRafId = requestAnimationFrame(loop);
    };
    guideTrackRafId = requestAnimationFrame(loop);
  }

  function enterWatchPhaseUI(stepIdx) {
    currentPhase = 'watch';
    userTouchedInStep = false;
    stopAutoAdvanceAndGuideLoops();
    shield.classList.remove('is-interactive');
    hudEl.classList.remove('mode-try');
    const meta = STEPS_META[stepIdx];
    hudMainText.textContent = `${meta.title} (3.5배속 시연 중)`;
    hudSubText.textContent = meta.watchSub;
    btnNextLabel.textContent = '✋ 바로 체험';
  }

  function enterTryPhase(stepIdx, resolverFn) {
    currentPhase = 'try';
    userTouchedInStep = false;
    releaseAnySyntheticPointer();
    setCursorVisible(false);
    shield.classList.add('is-interactive');

    const meta = STEPS_META[stepIdx];
    hudEl.classList.add('mode-try');
    hudMainText.textContent = meta.tryMain;
    hudSubText.textContent = meta.trySub;
    btnNextLabel.textContent = stepIdx < 3 ? `다음 단계 (${stepIdx + 2}/4) ▶` : '↺ 처음부터 보기';

    startGuideTrackingLoop(resolverFn, meta.bubble);

    // 마지막 4단계는 자유 체험 상태로 여유롭게 유지하고, 1~3단계는 미터치 시 자동 다음 단계 진행
    if (stepIdx < 3) {
      autoAdvanceStartPerf = performance.now();
      const tickAuto = (now) => {
        if (currentPhase !== 'try' || userTouchedInStep || currentStepIdx !== stepIdx) {
          if (nextProgressEl) nextProgressEl.style.width = '0%';
          return;
        }
        const elapsed = now - autoAdvanceStartPerf;
        const pct = Math.max(0, Math.min(100, (elapsed / AUTO_ADVANCE_MS) * 100));
        if (nextProgressEl) nextProgressEl.style.width = `${pct.toFixed(1)}%`;
        if (elapsed >= AUTO_ADVANCE_MS) {
          if (nextProgressEl) nextProgressEl.style.width = '0%';
          runStep(stepIdx + 1);
          return;
        }
        autoAdvanceRafId = requestAnimationFrame(tickAuto);
      };
      autoAdvanceRafId = requestAnimationFrame(tickAuto);
    } else if (nextProgressEl) {
      nextProgressEl.style.width = '0%';
    }
  }

  function notifyUserManualInteraction() {
    if (currentPhase !== 'try' || userTouchedInStep) return;
    userTouchedInStep = true;
    if (autoAdvanceRafId) {
      cancelAnimationFrame(autoAdvanceRafId);
      autoAdvanceRafId = 0;
    }
    if (nextProgressEl) nextProgressEl.style.width = '0%';
    if (handleGuideEl) handleGuideEl.classList.remove('is-visible');
    hudMainText.textContent = '✨ 직접 체험 중! 자유롭게 조작해 보세요';
    hudSubText.textContent = currentStepIdx < 3
      ? `충분히 만져보신 뒤 하단 [다음 단계 (${currentStepIdx + 2}/4) ▶] 버튼을 눌러 계속 보세요`
      : '그래플리 시작 버튼을 누르면 지금 화면 그대로 모든 기능을 무료로 바로 쓰실 수 있습니다';
  }

  // [✋ 바로 체험] 스킵 클릭 시 각 단계의 완성 상태를 0.01초 만에 즉시 세팅
  function applyInstantStepCompletionState(stepIdx) {
    if (!ctx) return;
    const { app, doc } = ctx;
    resetCleanFullscreenGraphStage();
    if (!app.isDrawerCollapsed && typeof app.closeDrawer === 'function') app.closeDrawer();

    if (stepIdx === 0) {
      app.addGraph('3rd_normal');
      const g = app.graphs[0];
      g.handles[0].x = -1.6; g.handles[0].y = 2.6;
      g.handles[1].x = 1.4;  g.handles[1].y = -1.8;
      app.showGuides = true;
      const btnGrid = doc.getElementById('btnQuickGrid');
      if (btnGrid) btnGrid.classList.add('active');
      const p0 = app.engine.getHandleWorldPos(g, g.handles[0]);
      const p1 = app.engine.getHandleWorldPos(g, g.handles[1]);
      app.addDropLineAtPoint(p0.x, p0.y, { type: 'candidate', layerId: g.id, handleIndex: 0, name: '극대' });
      app.addDropLineAtPoint(p1.x, p1.y, { type: 'candidate', layerId: g.id, handleIndex: 1, name: '극소' });
      app.activeGraphIdx = 0;
      app.isCurveSelected = true;
      app.syncCurveContextBar();
      app.render();
    } else if (stepIdx === 1) {
      app.addGraph('3rd_normal');
      const g0 = app.graphs[0];
      g0.handles[0].x = -1.4; g0.handles[0].y = 2.4;
      g0.handles[1].x = 1.4;  g0.handles[1].y = -2.2;
      app.addGraph('1st_linear');
      const g1 = app.graphs[1];
      g1.handles[0].x = -1.5; g1.handles[0].y = 0.6;
      g1.handles[1].x = 2.2;  g1.handles[1].y = 2.5;
      app.activeGraphIdx = 0;
      app.isCurveSelected = true;
      app.toggleAbsolute();
      app.updateIntersections();
      app.render();
    } else if (stepIdx === 2) {
      app.addGraph('sqrt_basic');
      const g0 = app.graphs[0];
      g0.handles[0].x = 1.4; g0.handles[0].y = 0.6;
      g0.handles[1].x = 3.8; g0.handles[1].y = 3.2;
      app.activeGraphIdx = 0;
      app.isCurveSelected = true;
      app.cloneInverseGraph();
      app.activeGraphIdx = 0;
      app.isCurveSelected = true;
      app.syncCurveContextBar();
      app.updateIntersections();
      app.render();
    } else if (stepIdx === 3) {
      app.addGraph('4th_asymmetric');
      const g = app.graphs[0];
      g.handles[0].x = -1.8; g.handles[0].y = -1.4;
      g.handles[1].x = -0.1; g.handles[1].y = 1.3;
      g.handles[2].x = 1.7;  g.handles[2].y = -3.1;
      app.render();
      if (hudEl) hudEl.classList.add('pos-top');
      app.addNewPipCardFromFullscreenGraph();
      positionPrimaryAndDuplicateCaseCards(false);
    }
  }

  function computeStep3CardMetrics() {
    const vw = Math.round((ctx && ctx.win && ctx.win.innerWidth) || window.innerWidth || (ctx && ctx.app && ctx.app.screenWidth) || 1280);
    const vh = Math.round((ctx && ctx.win && ctx.win.innerHeight) || window.innerHeight || (ctx && ctx.app && ctx.app.screenHeight) || 800);
    const cardW = Math.min(350, Math.max(210, Math.round(vw * 0.27)));
    const gapHalf = Math.max(12, Math.min(22, Math.round(vw * 0.016)));
    const leftX = Math.max(68, Math.round(vw * 0.5 - cardW - gapHalf));
    const rightX = Math.min(vw - cardW - 68, Math.round(vw * 0.5 + gapHalf));
    const maxTop = Math.max(92, vh - Math.round(cardW * 0.85) - 148);
    const topY = Math.max(88, Math.min(maxTop, Math.round(vh * 0.21)));
    return { vw, vh, cardW, leftX, rightX, topY };
  }

  function positionPrimaryAndDuplicateCaseCards(layoutOnly = false) {
    if (!ctx) return;
    const { app, doc } = ctx;
    const { cardW, leftX, rightX, topY } = computeStep3CardMetrics();

    const gWidget = doc.getElementById('graphCardWidget');
    if (gWidget && app._hasPrimaryGraphCard) {
      gWidget.style.width = `${cardW}px`;
      gWidget.style.left = `${leftX}px`;
      gWidget.style.top = `${topY}px`;
      app.syncGraphCardRectFromWidget();
      app.renderGraphCardCanvas();
    }

    if (!layoutOnly && (!app.extraGraphCards || app.extraGraphCards.length === 0)) {
      app.duplicatePipGraphCard('primary');
    }
    const extra = app.extraGraphCards && app.extraGraphCards[0];
    if (extra && extra.el) {
      extra.el.style.width = `${cardW}px`;
      extra.el.style.left = `${rightX}px`;
      extra.el.style.top = `${topY}px`;
      extra.baseX = rightX;
      extra.baseY = topY;
      if (!layoutOnly) {
        // #2 카드는 극솟값 대소관계가 반대인 Case 2 개형으로 살짝 변형해 나란히 비교!
        const snap = app._getMutablePipCardSnapshot(extra);
        if (snap && Array.isArray(snap.graphs) && snap.graphs[0] && Array.isArray(snap.graphs[0].handles)) {
          const hs = snap.graphs[0].handles;
          if (hs.length >= 3) {
            hs[0].y = -3.0;
            hs[2].y = -1.2;
          }
          app._savePipCardSnapshot(extra, snap);
        }
      }
      app.renderPipGraphCard(extra);
    }
    app.render();
  }

  function resolveTryGuidePointForStep(stepIdx) {
    if (!ctx || !ctx.app) return null;
    const { app, doc } = ctx;
    if (stepIdx === 0) {
      return getGraphHandleClientCoords(0, 0);
    }
    if (stepIdx === 1) {
      return getGraphHandleClientCoords(1, 1) || getGraphHandleClientCoords(0, 1);
    }
    if (stepIdx === 2) {
      return getGraphHandleClientCoords(0, 0);
    }
    if (stepIdx === 3) {
      const extra = app.extraGraphCards && app.extraGraphCards[0];
      const targetEl = (extra && extra.el) || doc.getElementById('graphCardWidget');
      if (!targetEl) return null;
      const badgeHandle = targetEl.querySelector('.pip-card-case-badge, .graph-card-drag-handle, #graphCardDragHandle');
      const bc = getElementCenterInViewport(badgeHandle);
      if (bc) return { x: bc.x, y: bc.y };
      const c = getElementCenterInViewport(targetEl);
      return c ? { x: c.rect.left + 22, y: c.rect.top + 16 } : null;
    }
    return null;
  }

  // ==================== 4단계 3.5배속 시연 시나리오 ====================
  async function playStep0(token) {
    const { app, doc } = ctx;
    resetCleanFullscreenGraphStage();
    moveCursorInstant(window.innerWidth * 0.24, window.innerHeight * 0.42);
    setCursorVisible(true, '');

    if (!(await selectAndAddPresetViaUI('3rd_normal', '삼차함수 클릭', token))) return;

    // 극대 핸들 드래그
    if (!(await dragGraphHandleToMath(0, 0, -1.6, 2.7, 460, token, '극대점 드래그'))) return;
    // 극소 핸들 드래그
    if (!(await dragGraphHandleToMath(0, 1, 1.4, -1.8, 460, token, '극소점 드래그'))) return;

    // 격자 가이드 켜기 + 극점 x·y축 보조 수선 표시
    const btnGrid = doc.getElementById('btnQuickGrid');
    if (btnGrid && getElementCenterInViewport(btnGrid)) {
      if (!(await moveAndClickElement(btnGrid, 230, token, '비율 격자 ON'))) return;
    } else {
      app.showGuides = true;
      app.render();
    }

    const g = app.graphs[0];
    if (g && Array.isArray(g.handles)) {
      const p0 = app.engine.getHandleWorldPos(g, g.handles[0]);
      const p1 = app.engine.getHandleWorldPos(g, g.handles[1]);
      app.addDropLineAtPoint(p0.x, p0.y, { type: 'candidate', layerId: g.id, handleIndex: 0, name: '극대' });
      if (!(await sleep(140, token))) return;
      app.addDropLineAtPoint(p1.x, p1.y, { type: 'candidate', layerId: g.id, handleIndex: 1, name: '극소' });
    }
    app.activeGraphIdx = 0;
    app.isCurveSelected = true;
    app.syncCurveContextBar();
    app.render();

    if (!(await sleep(260, token))) return;
    enterTryPhase(0, () => resolveTryGuidePointForStep(0));
  }

  async function playStep1(token) {
    const { app, doc } = ctx;
    resetCleanFullscreenGraphStage();
    app.addGraph('3rd_normal');
    if (!app.isDrawerCollapsed && typeof app.closeDrawer === 'function') app.closeDrawer();
    const g0 = app.graphs[0];
    g0.handles[0].x = -1.4; g0.handles[0].y = 2.4;
    g0.handles[1].x = 1.4;  g0.handles[1].y = -2.2;
    app.render();

    moveCursorInstant(window.innerWidth * 0.3, window.innerHeight * 0.45);
    setCursorVisible(true, '');

    // 1. 직선 추가
    if (!(await selectAndAddPresetViaUI('1st_linear', '직선 추가', token))) return;

    // 2. 직선 두 핸들 드래그해 다중 교점 구도 세팅
    if (!(await dragGraphHandleToMath(1, 0, -1.5, 0.6, 360, token, '직선 위치 조절'))) return;
    if (!(await dragGraphHandleToMath(1, 1, 2.2, 2.5, 390, token, '교점 자동 스냅'))) return;

    // 3. 삼차함수 선택 후 상단 컨텍스트 바에서 [절댓값 ▾] -> [|f(x)| 전체 절댓값] 실제 클릭!
    app.activeGraphIdx = 0;
    app.isCurveSelected = true;
    app.syncCurveContextBar();
    app.render();
    if (!(await sleep(120, token))) return;

    const btnAbsMenu = doc.getElementById('ctxBtnAbsMenu');
    const btnToggleAbs = doc.getElementById('ctxBtnToggleAbs');
    if (btnAbsMenu && getElementCenterInViewport(btnAbsMenu)) {
      if (!(await moveAndClickElement(btnAbsMenu, 250, token, '절댓값 메뉴'))) return;
      if (!(await sleep(90, token))) return;
      if (btnToggleAbs && getElementCenterInViewport(btnToggleAbs)) {
        if (!(await moveAndClickElement(btnToggleAbs, 180, token, '|f(x)| 접어올리기'))) return;
      } else {
        app.toggleAbsolute();
      }
    } else {
      app.toggleAbsolute();
    }
    app.updateIntersections();
    app.render();

    if (!(await sleep(320, token))) return;
    enterTryPhase(1, () => resolveTryGuidePointForStep(1));
  }

  async function playStep2(token) {
    const { app, doc } = ctx;
    resetCleanFullscreenGraphStage();
    moveCursorInstant(window.innerWidth * 0.25, window.innerHeight * 0.35);
    setCursorVisible(true, '');

    // 1. 무리함수 추가 (기본·도형 탭 -> 무리 클릭)
    if (!(await selectAndAddPresetViaUI('sqrt_basic', '무리함수 클릭', token))) return;

    // 2. 무리함수 시작점 & 곡률 조절
    if (!(await dragGraphHandleToMath(0, 0, 0.7, 2.0, 380, token, '시작점 이동'))) return;
    if (!(await dragGraphHandleToMath(0, 1, 3.3, 4.1, 340, token, '개형 조절'))) return;

    // 3. 컨텍스트 바 [대칭 ▾] -> [y=x 역함수] 실제 클릭!
    app.activeGraphIdx = 0;
    app.isCurveSelected = true;
    app.syncCurveContextBar();
    app.render();
    if (!(await sleep(110, token))) return;

    const btnSymMenu = doc.getElementById('ctxBtnSymmetryMenu');
    const btnInverse = doc.getElementById('ctxBtnInverse');
    if (btnSymMenu && getElementCenterInViewport(btnSymMenu)) {
      if (!(await moveAndClickElement(btnSymMenu, 240, token, '대칭 메뉴'))) return;
      if (!(await sleep(90, token))) return;
      if (btnInverse && getElementCenterInViewport(btnInverse)) {
        if (!(await moveAndClickElement(btnInverse, 190, token, 'y=x 역함수 생성'))) return;
      } else {
        app.cloneInverseGraph();
      }
    } else {
      app.cloneInverseGraph();
    }

    // 4. 원함수(무리함수) 다시 선택 후 시작점을 y=x 직선 너머로 드래그 -> 역함수 동시 변형 & 두 교점 발생 시연!
    app.activeGraphIdx = 0;
    app.isCurveSelected = true;
    app.syncCurveContextBar();
    app.render();
    if (!(await sleep(150, token))) return;

    if (!(await dragGraphHandleToMath(0, 0, 1.5, 0.5, 680, token, '역함수 실시간 동시 연동!'))) return;
    app.updateIntersections();
    app.render();

    if (!(await sleep(300, token))) return;
    enterTryPhase(2, () => resolveTryGuidePointForStep(2));
  }

  async function playStep3(token) {
    const { app, doc } = ctx;
    resetCleanFullscreenGraphStage();
    moveCursorInstant(window.innerWidth * 0.25, window.innerHeight * 0.4);
    setCursorVisible(true, '');

    // 1. 전체화면 사차함수 소환 및 극점 드래그
    if (!(await selectAndAddPresetViaUI('4th_asymmetric', '사차함수 클릭', token))) return;
    if (!(await dragGraphHandleToMath(0, 2, 1.7, -3.2, 420, token, 'Case 1 개형 완성'))) return;

    // 2. 우상단 [새 카드로 추가] 실제 클릭 -> 칠판 창모드로 즉시 전환! (하단 필기바가 올라오므로 배지는 상단 전환)
    app.syncGraphSnapBarUI();
    const btnToPip = doc.getElementById('btnAddNewPipCardFromGraph');
    if (btnToPip && getElementCenterInViewport(btnToPip)) {
      if (hudEl) hudEl.classList.add('pos-top');
      if (!(await moveAndClickElement(btnToPip, 290, token, '칠판 카드로 전환!'))) return;
    } else {
      if (hudEl) hudEl.classList.add('pos-top');
      app.addNewPipCardFromFullscreenGraph();
    }
    if (!(await sleep(160, token))) return;

    // 3. #1 카드를 좌측으로 정돈하고 [창 복제] 클릭 -> 우측에 #2 카드 나란히 배치 & Case 2 개형 비교!
    const { cardW, leftX, topY } = computeStep3CardMetrics();
    const gWidget = doc.getElementById('graphCardWidget');
    if (gWidget) {
      gWidget.style.width = `${cardW}px`;
      const dragHandle = doc.getElementById('graphCardDragHandle');
      const curCenter = getElementCenterInViewport(dragHandle);
      if (curCenter) {
        const curRect = gWidget.getBoundingClientRect();
        const dx = leftX - curRect.left;
        const dy = topY - curRect.top;
        if (!(await dragElementClientToClient(
          dragHandle,
          { x: curCenter.x, y: curCenter.y },
          { x: curCenter.x + dx, y: curCenter.y + dy },
          360,
          token,
          '#1 카드 배치'
        ))) return;
      } else {
        gWidget.style.left = `${leftX}px`;
        gWidget.style.top = `${topY}px`;
      }
      app.syncGraphCardRectFromWidget();
      app.renderGraphCardCanvas();
    }

    const btnDup = doc.getElementById('btnGraphCardDuplicate');
    if (btnDup && getElementCenterInViewport(btnDup)) {
      if (!(await moveAndClickElement(btnDup, 230, token, '#2 케이스 복제'))) return;
    } else {
      app.duplicatePipGraphCard('primary');
    }
    if (!(await sleep(120, token))) return;

    positionPrimaryAndDuplicateCaseCards();
    if (!(await sleep(260, token))) return;
    enterTryPhase(3, () => resolveTryGuidePointForStep(3));
  }

  async function runStep(stepIdx) {
    if (!ctx) return;
    const bounded = Math.max(0, Math.min(3, stepIdx));
    currentStepIdx = bounded;
    const token = ++activeRunToken;
    releaseAnySyntheticPointer();
    updateStepTabUI(bounded);
    enterWatchPhaseUI(bounded);

    if (bounded === 0) await playStep0(token);
    else if (bounded === 1) await playStep1(token);
    else if (bounded === 2) await playStep2(token);
    else if (bounded === 3) await playStep3(token);
  }

  // ==================== 샌드박스 GraphApp 부트스트랩 ====================
  async function bootSandboxedGraphApp() {
    const baseHref = resolveBaseHref();
    const res = await fetch(new URL('index.html', baseHref).href, { cache: 'default' });
    if (!res.ok) throw new Error(`그래플리 엔진 로드 실패 (${res.status})`);
    let htmlText = await res.text();

    const sandboxHead = `
<base href="${baseHref}">
<script>
(function() {
  const memLocal = new Map();
  const memSession = new Map();
  memLocal.set('graphly_intro_seen_v1', '1');
  memLocal.set('graphly_intro_dismissed_v1', '1');
  memLocal.set('graphly_has_visited_v1', '1');
  try {
    Storage.prototype.getItem = function(key) {
      const map = (this === window.sessionStorage) ? memSession : memLocal;
      return map.has(String(key)) ? map.get(String(key)) : null;
    };
    Storage.prototype.setItem = function(key, val) {
      const map = (this === window.sessionStorage) ? memSession : memLocal;
      map.set(String(key), String(val));
    };
    Storage.prototype.removeItem = function(key) {
      const map = (this === window.sessionStorage) ? memSession : memLocal;
      map.delete(String(key));
    };
    Storage.prototype.clear = function() {
      const map = (this === window.sessionStorage) ? memSession : memLocal;
      map.clear();
    };
  } catch (_) {}
  try {
    const origAddEv = window.addEventListener;
    window.addEventListener = function(type, listener, options) {
      if (String(type).toLowerCase() === 'beforeunload') return;
      return origAddEv.call(this, type, listener, options);
    };
    Object.defineProperty(window, 'onbeforeunload', {
      configurable: true,
      get: function() { return null; },
      set: function() {}
    });
  } catch (_) {}
  try {
    if (navigator.serviceWorker) {
      navigator.serviceWorker.register = function() { return Promise.resolve({}); };
    }
  } catch (_) {}
})();
</script>
<style id="graphSampleCleanOverrides">
  #welcomeSplash, #graphlyIntroModal, #introWelcomeOverlay, #modalIntroWelcome, .intro-welcome-backdrop {
    display: none !important;
  }
  /* 샘플 상단 배지 및 하단 4단계 독과 겹치지 않도록 불필요한 클라우드/슬라이드 바만 정돈 */
  #lessonPlaylistNavBar, #cloudAuthHeaderGroup {
    display: none !important;
  }
  /* 4단계(칠판 창모드)에서 본앱 하단 필기 플로팅 툴바가 샘플 하단 독(#gsBottomDock) 바로 위에 온전히 노출되도록 위치 보정 */
  .ink-floating-toolbar[data-dock-pos="bottom"],
  body.theme-light .ink-floating-toolbar[data-dock-pos="bottom"] {
    bottom: 70px !important;
  }
  @media (max-width: 760px) {
    .ink-floating-toolbar[data-dock-pos="bottom"],
    body.theme-light .ink-floating-toolbar[data-dock-pos="bottom"] {
      bottom: 106px !important;
    }
  }
</style>`;

    if (/<head[^>]*>/i.test(htmlText)) {
      htmlText = htmlText.replace(/<head[^>]*>/i, (m) => m + sandboxHead);
    } else {
      htmlText = sandboxHead + htmlText;
    }

    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('샌드박스 초기화 시간 초과')), 10000);
      iframe.onload = () => {
        clearTimeout(timer);
        resolve();
      };
      iframe.src = './stage-runner.html';
    });

    const doc = iframe.contentDocument;
    doc.open();
    doc.write(htmlText);
    doc.close();

    await new Promise((resolve, reject) => {
      const timeoutId = setTimeout(() => reject(new Error('그래프 엔진 부팅 시간 초과')), 20000);
      const poll = () => {
        try {
          const win = iframe.contentWindow;
          if (win && win.graphApp && typeof win.graphApp.enterGraphModeFromBoard === 'function' && win.graphApp.canvas) {
            clearTimeout(timeoutId);
            resolve();
            return;
          }
        } catch (_) {}
        setTimeout(poll, 40);
      };
      setTimeout(poll, 50);
    });

    const win = iframe.contentWindow;
    const app = win.graphApp;

    // 자동백업/복구 팝업 완전 차단 (기존 사용자 로컬 데이터 0B 무접촉)
    app._saveWorkspaceAutoBackup = async () => {};
    app._flushWorkspaceAutoBackupNow = async () => false;
    app._scheduleWorkspaceAutoBackup = () => {};
    app._clearWorkspaceAutoBackup = async () => {};
    app._maybePromptWorkspaceAutoBackupOnBoot = async () => {};
    app._maybeOfferWorkspaceAutoBackupRestore = async () => false;
    app._maybeOfferSharedHomeworkAutoBackupRestore = async () => false;
    if (typeof app.closeIntroWelcomeModal === 'function') {
      try { app.closeIntroWelcomeModal(true); } catch (_) {}
    }

    // 체험 모드에서 사용자의 터치/드래그 감지 -> 자동 넘김 즉시 정지 및 무제한 체험 전환
    win.addEventListener('pointerdown', () => {
      if (currentPhase === 'try') notifyUserManualInteraction();
    }, true);
    win.addEventListener('touchstart', () => {
      if (currentPhase === 'try') notifyUserManualInteraction();
    }, { capture: true, passive: true });

    return { app, doc, win };
  }

  function bindDockControls() {
    if (stepTabsWrap) {
      stepTabsWrap.addEventListener('click', (e) => {
        const tab = e.target.closest('.gs-step-tab');
        if (!tab) return;
        const idx = Number(tab.dataset.step);
        if (Number.isFinite(idx)) runStep(idx);
      });
    }

    if (btnReplayStep) {
      btnReplayStep.addEventListener('click', () => {
        runStep(currentStepIdx);
      });
    }

    if (btnNextOrSkip) {
      btnNextOrSkip.addEventListener('click', () => {
        if (currentPhase === 'watch') {
          // 시연 중 클릭 -> 즉시 완성 상태 세팅 후 바로 체험 진입!
          ++activeRunToken;
          releaseAnySyntheticPointer();
          applyInstantStepCompletionState(currentStepIdx);
          enterTryPhase(currentStepIdx, () => resolveTryGuidePointForStep(currentStepIdx));
          notifyUserManualInteraction();
        } else {
          // 체험 중 클릭 -> 다음 단계 시연 시작 (4단계에서는 1단계로 루프)
          const nextIdx = (currentStepIdx + 1) % 4;
          runStep(nextIdx);
        }
      });
    }
    window.addEventListener('resize', () => {
      if (currentStepIdx === 3 && currentPhase === 'try' && !userTouchedInStep) {
        positionPrimaryAndDuplicateCaseCards(true);
      }
    });
  }

  async function init() {
    try {
      bindDockControls();
      ctx = await bootSandboxedGraphApp();
      if (bootVeil) bootVeil.classList.add('is-hidden');
      await runStep(0);
    } catch (err) {
      console.error('[GraphSample] boot failed:', err);
      if (bootText) bootText.textContent = err.message || '그래프 샘플을 불러오는 중 오류가 발생했습니다.';
    }
  }

  init();
})();
