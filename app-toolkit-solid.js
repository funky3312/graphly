/**
 * Graphly Math Visualization Toolkit — Tool 4: 3D Solid & Net Studio (app-toolkit-solid.js)
 * - Physical split from app-toolkit.js (0-byte logic modification)
 */
(function () {
  if (typeof GraphApp === 'undefined') return;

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

  const solidNetFullBoundCache = new Map();

  function solidGetFullNet3DPivotAndRadius(shape, shapeId, patIdx) {
    if (!shape || shape.noNet) return null;
    const pIdx = (shape.kind === 'poly' && Array.isArray(shape.netPatterns) && shape.netPatterns.length > 0)
      ? ((patIdx || 0) % shape.netPatterns.length)
      : 0;
    const cacheKey = `${shapeId}_${pIdx}`;
    if (solidNetFullBoundCache.has(cacheKey)) {
      return solidNetFullBoundCache.get(cacheKey);
    }

    let pts3 = [];
    if (shape.kind === 'poly') {
      const netData = solidComputeUnfoldedPolyFaces(shape, pIdx, 1.0);
      netData.outFaces.forEach((of) => of.pts.forEach((p) => pts3.push(p)));
    } else if (shape.revType === 'cylinder') {
      pts3 = solidBuildCylinderNetBoundPts(shape, 1.0);
    } else if (shape.revType === 'cone') {
      pts3 = solidBuildConeNetBoundPts(shape, 1.0);
    }
    if (pts3.length === 0) return null;

    let minY = Infinity, maxY = -Infinity;
    const pts2 = [];
    for (let i = 0; i < pts3.length; i++) {
      const p = pts3[i];
      if (p[1] < minY) minY = p[1];
      if (p[1] > maxY) maxY = p[1];
      pts2.push({ x: p[0], y: p[2] });
    }

    const hull = solidComputeConvexHull2D(pts2);
    const u = hull.length >= 2 ? hull : pts2;
    let bestCx = u[0].x;
    let bestCz = u[0].y;
    let bestR2 = Infinity;

    const evalCircle = (cx, cz) => {
      let maxD2 = 0;
      for (let i = 0; i < u.length; i++) {
        const dx = u[i].x - cx;
        const dz = u[i].y - cz;
        const d2 = dx * dx + dz * dz;
        if (d2 > maxD2) {
          maxD2 = d2;
          if (maxD2 >= bestR2) return;
        }
      }
      bestR2 = maxD2;
      bestCx = cx;
      bestCz = cz;
    };

    for (let i = 0; i < u.length; i++) {
      for (let j = i + 1; j < u.length; j++) {
        evalCircle((u[i].x + u[j].x) * 0.5, (u[i].y + u[j].y) * 0.5);
      }
    }
    for (let i = 0; i < u.length; i++) {
      const ax = u[i].x, az = u[i].y, a2 = ax * ax + az * az;
      for (let j = i + 1; j < u.length; j++) {
        const bx = u[j].x, bz = u[j].y, b2 = bx * bx + bz * bz;
        for (let k = j + 1; k < u.length; k++) {
          const cx = u[k].x, cz = u[k].y;
          const d = 2 * (ax * (bz - cz) + bx * (cz - az) + cx * (az - bz));
          if (Math.abs(d) < 1e-6) continue;
          const c2 = cx * cx + cz * cz;
          const ux = (a2 * (bz - cz) + b2 * (cz - az) + c2 * (az - bz)) / d;
          const uz = (a2 * (cx - bx) + b2 * (ax - cx) + c2 * (bx - ax)) / d;
          evalCircle(ux, uz);
        }
      }
    }

    const pivot = [bestCx, (minY + maxY) * 0.5, bestCz];
    let maxR3 = Math.sqrt(Math.max(0, bestR2));
    for (let i = 0; i < pts3.length; i++) {
      const d3 = solidV3.dist(pts3[i], pivot);
      if (d3 > maxR3) maxR3 = d3;
    }

    const entry = {
      pivot,
      radius: Math.max(0.35, maxR3)
    };
    solidNetFullBoundCache.set(cacheKey, entry);
    return entry;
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
      const bound = solidGetFullNet3DPivotAndRadius(shape, st.shapeId, st.netPatternIdx);
      if (bound) {
        const innerPad = st.showMatchVerts ? 22 : 14;
        const availMin = Math.max(60, Math.min(safe.width, safe.height) - innerPad * 2);
        const fullFitScale = ((availMin * 0.5) / bound.radius) * st.zoom;
        const targetScale1 = Math.min(baseScale, fullFitScale);
        const t = solidClamp(st.unfold, 0, 1);
        const s = t * t * (3 - 2 * t);
        const cPiv = toCam([
          bound.pivot[0] * s,
          bound.pivot[1] * s,
          bound.pivot[2] * s
        ]);
        camMidX = cPiv[0];
        camMidY = cPiv[1];
        baseScale = baseScale + (targetScale1 - baseScale) * s;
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
    const drawMatchVertBadges = (getPositionsFn) => {
      if (!st.showMatchVerts) return;
      const splitIds = solidGetSplitVertexIds(poly, st.netPatternIdx);
      const labels = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];
      const badgeItems = [];
      splitIds.forEach((origV, gIdx) => {
        const color = pal.matchColors[gIdx % pal.matchColors.length];
        const lbl = labels[gIdx % labels.length];
        const positions = getPositionsFn(origV) || [];
        positions.forEach((pos3) => {
          badgeItems.push({ sp: cam.project(pos3), color, lbl });
        });
      });
      badgeItems.sort((a, b) => a.sp.z - b.sp.z);
      badgeItems.forEach(({ sp, color, lbl }) => {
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
    };

    if (st.unfold < 0.004) {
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
      drawMatchVertBadges((origV) => (poly.verts[origV] ? [poly.verts[origV]] : []));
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

    drawMatchVertBadges((origV) => netData.vertGroups.get(origV) || []);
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
    let lastNetDir = 1;
    let netTween = null;
    let lastPlayIconKey = '';
    let lastPlayLblText = '';
    let lastUnfoldPctText = '';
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
      lastNetDir = 1;
      netTween = null;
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

    const getNextIdleNetDir = () => {
      if (state.unfold >= 0.92) return -1;
      if (state.unfold <= 0.08) return 1;
      return lastNetDir === -1 ? -1 : 1;
    };

    const syncNetSliderUI = () => {
      const sliderVal = Math.round(state.unfold * 500) / 5;
      if (rngUnfold && !isDraggingSlider) {
        const nextValStr = String(sliderVal);
        if (rngUnfold.value !== nextValStr) rngUnfold.value = nextValStr;
      }
      const pct = Math.round(state.unfold * 100);
      const pctTxt = `${pct}%`;
      if (lblUnfoldPct && lastUnfoldPctText !== pctTxt) {
        lastUnfoldPctText = pctTxt;
        lblUnfoldPct.textContent = pctTxt;
      }
      if (icoPlayNet && lblPlayNet) {
        let nextKey = 'play';
        let nextLbl = '펼치기';
        if (netAnimDir !== 0) {
          nextKey = 'pause';
          nextLbl = '일시정지';
        } else if (getNextIdleNetDir() === -1) {
          nextKey = 'rewind';
          nextLbl = '접기';
        }
        if (lastPlayIconKey !== nextKey) {
          lastPlayIconKey = nextKey;
          icoPlayNet.innerHTML = nextKey === 'pause'
            ? SOLID_SVG_PAUSE
            : (nextKey === 'rewind' ? SOLID_SVG_REWIND : SOLID_SVG_PLAY);
        }
        if (lastPlayLblText !== nextLbl) {
          lastPlayLblText = nextLbl;
          lblPlayNet.textContent = nextLbl;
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
    const animateCameraTo = (targetYaw, targetPitch, customDur = 340) => {
      const shortestTargetYaw = state.yaw + solidNormalizeAngleRad(targetYaw - state.yaw);
      camAnim = {
        sy: state.yaw,
        sp: state.pitch,
        ty: shortestTargetYaw,
        tp: solidClamp(targetPitch, -1.53, 1.53),
        t0: performance.now(),
        dur: Math.max(180, Number(customDur) || 340)
      };
      startLoopIfNeeded();
    };

    const startNetUnfoldAnim = (dir) => {
      const target = dir > 0 ? 1 : 0;
      const dist = Math.abs(target - state.unfold);
      netAnimDir = dir > 0 ? 1 : -1;
      lastNetDir = netAnimDir;
      if (dist <= 0.002) {
        state.unfold = target;
        netAnimDir = 0;
        netTween = null;
        if (dir > 0 && state.pitch < 0.78) {
          animateCameraTo(state.yaw, 0.92, 520);
        } else if (dir < 0 && state.pitch > 0.75) {
          animateCameraTo(-0.62, 0.44, 520);
        }
        syncNetSliderUI();
        renderStudio();
        return;
      }
      const dur = Math.round(solidClamp(dist * 920, 260, 920));
      netTween = {
        s0: state.unfold,
        s1: target,
        t0: performance.now(),
        dur
      };
      if (netAnimDir === 1 && state.pitch < 0.78) {
        animateCameraTo(state.yaw, 0.92, Math.max(460, Math.round(dur * 0.72)));
      } else if (netAnimDir === -1 && state.pitch > 0.75) {
        animateCameraTo(-0.62, 0.44, Math.max(460, Math.round(dur * 0.72)));
      }
      syncNetSliderUI();
      startLoopIfNeeded();
    };

    const tickLoop = (now) => {
      rafId = 0;
      if (!this.isSolidStudioOpen || isReplayLocked()) return;
      const dt = Math.min(0.05, (now - lastTick) / 1000);
      lastTick = now;
      let keepGoing = false;

      if (netAnimDir !== 0) {
        if (netTween) {
          const u = solidClamp((now - netTween.t0) / netTween.dur, 0, 1);
          const ease = u < 0.5
            ? (4 * u * u * u)
            : (1 - Math.pow(-2 * u + 2, 3) / 2);
          state.unfold = solidClamp(netTween.s0 + (netTween.s1 - netTween.s0) * ease, 0, 1);
          if (u >= 1) {
            state.unfold = netTween.s1;
            netAnimDir = 0;
            netTween = null;
          } else {
            keepGoing = true;
          }
        } else {
          state.unfold = solidClamp(state.unfold + netAnimDir * dt * 0.95, 0, 1);
          if (state.unfold >= 1 || state.unfold <= 0) {
            netAnimDir = 0;
          } else {
            keepGoing = true;
          }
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
        netTween = null;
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
        netTween = null;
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

    const bindSolidNetBtnTap = (btnEl, handler, minGapMs = 0) => {
      if (!btnEl || typeof handler !== 'function') return;
      let downPtrId = null;
      let downX = 0;
      let downY = 0;
      let suppressClickUntil = 0;
      let lastExecAt = 0;

      const runOnce = () => {
        const now = performance.now();
        if (minGapMs > 0 && now - lastExecAt < minGapMs) return;
        lastExecAt = now;
        handler();
      };

      btnEl.addEventListener('pointerdown', (ev) => {
        if (isReplayLocked()) return;
        suppressClickUntil = 0;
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
          suppressClickUntil = performance.now() + 400;
          try { btnEl.blur(); } catch (_) { }
          runOnce();
        }
      });

      btnEl.addEventListener('pointercancel', () => {
        downPtrId = null;
      });

      btnEl.addEventListener('click', () => {
        if (isReplayLocked()) return;
        if (suppressClickUntil > 0 && performance.now() < suppressClickUntil) {
          suppressClickUntil = 0;
          return;
        }
        suppressClickUntil = 0;
        runOnce();
      });
    };

    if (rngUnfold) {
      rngUnfold.addEventListener('pointerdown', () => { isDraggingSlider = true; });
      const endUnfoldSlide = () => {
        if (isDraggingSlider) {
          isDraggingSlider = false;
          syncNetSliderUI();
          recordSolidStudioAudioState(true);
        }
      };
      rngUnfold.addEventListener('pointerup', endUnfoldSlide);
      rngUnfold.addEventListener('pointercancel', endUnfoldSlide);
      rngUnfold.addEventListener('change', endUnfoldSlide);
      rngUnfold.addEventListener('input', () => {
        if (isReplayLocked()) return;
        netAnimDir = 0;
        netTween = null;
        const nextVal = solidClamp(Number(rngUnfold.value) / 100, 0, 1);
        if (Math.abs(nextVal - state.unfold) > 0.003) {
          lastNetDir = nextVal < state.unfold ? -1 : 1;
        }
        state.unfold = nextVal;
        syncNetSliderUI();
        renderStudio();
        recordSolidStudioAudioState(false);
      });
    }

    if (btnPlayNet) {
      bindSolidNetBtnTap(btnPlayNet, () => {
        if (netAnimDir !== 0) {
          netAnimDir = 0;
          netTween = null;
          camAnim = null;
          syncNetSliderUI();
          renderStudio();
          recordSolidStudioAudioState(true);
        } else {
          startNetUnfoldAnim(getNextIdleNetDir());
          recordSolidStudioAudioState(true);
        }
      }, 90);
    }

    if (btnNetPattern) {
      bindSolidNetBtnTap(btnNetPattern, () => {
        const shape = SOLID_SHAPES_CATALOG[state.shapeId];
        if (!shape || !shape.netPatterns) return;
        state.netPatternIdx = (state.netPatternIdx + 1) % shape.netPatterns.length;
        if (state.unfold < 0.15) {
          startNetUnfoldAnim(1);
        }
        syncUIControls();
        renderStudio();
        recordSolidStudioAudioState(true);
      });
    }

    if (btnMatchVerts) {
      bindSolidNetBtnTap(btnMatchVerts, () => {
        state.showMatchVerts = !state.showMatchVerts;
        syncUIControls();
        renderStudio();
        recordSolidStudioAudioState(true);
      });
    }

    if (btnTopViewNet) {
      bindSolidNetBtnTap(btnTopViewNet, () => {
        netAnimDir = 0;
        netTween = null;
        if (state.unfold < 0.2) {
          state.unfold = 1;
          lastNetDir = 1;
          syncNetSliderUI();
        }
        state.zoom = 1.0;
        animateCameraTo(0, 1.56, 420);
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
      this.isSolidStudioOpen && (rafId || netAnimDir !== 0 || netTween || camAnim || pointerState.isDown || isDraggingSlider)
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
      netTween = null;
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
            } else if (getNextIdleNetDir() === -1) {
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
