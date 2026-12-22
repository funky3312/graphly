/**
 * Graphly Math Visualization Toolkit — Tool 2: 3D Block Studio (app-toolkit-blocks.js)
 * - Physical split from app-toolkit.js (0-byte logic modification)
 */
(function () {
  if (typeof GraphApp === 'undefined') return;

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
})();
