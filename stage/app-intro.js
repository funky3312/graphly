/* ============================================================================
   🎬 Graphly 첫 접속자 전용 5슬라이드 실물 구동 쇼케이스 대문 모듈 (app-intro.js)
   - 기존 수학·필기·녹화·뷰어·클라우드 코어 엔진 개입 0% 완전 독립 샌드박스
   - 모달이 닫혀 있을 때 requestAnimationFrame 정지 + 캔버스 1x1 축소 (CPU/GPU/VRAM 점유 0%)
   ============================================================================ */
(function () {
  'use strict';

  try {
    const INTRO_STORAGE_KEY = 'graphly_intro_seen_v1';

    // 이미 Graphly를 사용한 이력이 있는 기존 사용자 판별용 로컬 스토리지 키 목록
    const EXISTING_USER_TRACE_KEYS = [
      'graphly_active_session_user_v2',
      'graphly_last_auth_provider',
      'graphly_guest_device_id_v1',
      'graphly_custom_shortcuts_v1',
      'graphly_pen_color_v1',
      'graphly_highlighter_color_v1',
      'graphly_ink_size_v1',
      'graphly_ink_pen_style_v1',
      'graphly_board_paper_v1',
      'graphly_last_pdf_view_state_v1',
      'graphly_show_axis_labels_v1'
    ];

    function isSharedOrSpecialEntryUrl() {
      try {
        if (document.documentElement.classList.contains('shared-viewer-booting')) return true;
        if (document.body && (
          document.body.classList.contains('screen-annotate-mode') ||
          document.body.classList.contains('gdesk-sa-isolated-canvas')
        )) {
          return true;
        }
        const hash = window.location.hash || '';
        const search = window.location.search || '';
        const combined = hash + '&' + search;
        if (/(?:#|&|\?)(?:cloud|share|student|view|paymentKey|orderId|auth|gdesk_isolated)=/i.test(combined)) {
          return true;
        }
        if (/(?:\?|&)s=[A-Za-z0-9_-]{6,64}(?:&|$)/.test(search)) {
          return true;
        }
        if (window._isPureSharedViewerSession) return true;
      } catch (_) {}
      return false;
    }

    function hasPriorVisitOrUsageHistory() {
      try {
        if (localStorage.getItem(INTRO_STORAGE_KEY) === '1') return true;
        for (let i = 0; i < EXISTING_USER_TRACE_KEYS.length; i++) {
          const val = localStorage.getItem(EXISTING_USER_TRACE_KEYS[i]);
          if (val !== null && val !== '') {
            localStorage.setItem(INTRO_STORAGE_KEY, '1');
            return true;
          }
        }
      } catch (_) {
        // 시크릿/스토리지 차단 환경에서도 오류 없이 안전 동작
      }
      return false;
    }

    function markIntroAsSeen() {
      try {
        localStorage.setItem(INTRO_STORAGE_KEY, '1');
      } catch (_) {}
    }

    // 스크립트 로드 즉시(비동기 IDB 복원 등이 돌기 전) 최초 방문 여부를 스냅샷 판정
    const shouldAutoOpenOnBoot = !isSharedOrSpecialEntryUrl() && !hasPriorVisitOrUsageHistory();

    // ==================== 타이밍 & 수학 상수 ====================
    const MOTION_SPEED_SCALE = 1.15;
    const INTRO_TITLE_HOLD_END = 1.70; // 슬라이드 진입과 동시에 1.70초 유지
    const INTRO_TITLE_FADE_END = 1.96; // 0.26초 페이드아웃
    const MOTION_START_WALL_T = 1.85;  // 제목 페이드아웃과 동시에 주춤 없이 모션 출발

    const SLIDES_META = [
      {
        chip: '01 / 05',
        shortTitle: '드래그로 완성하는 그래프',
        slogan: '수식 입력 없이 드래그만으로 완성하는 수학 그래프와 스탬프 기능',
        origDuration: 4.32,
        duration: MOTION_START_WALL_T + 4.32 * MOTION_SPEED_SCALE
      },
      {
        chip: '02 / 05',
        shortTitle: '페이지별 자동 분할 녹화',
        slogan: '연속 수업도 페이지별로 자동 분할 저장되는 초경량 벡터 녹화',
        origDuration: 3.15,
        duration: MOTION_START_WALL_T + 3.15 * MOTION_SPEED_SCALE
      },
      {
        chip: '03 / 05',
        shortTitle: '개별 전송 가능한 마스터 파일',
        slogan: '문제지부터 번호별 맞춤 해설까지 선택 가능한 단일 마스터 파일',
        origDuration: 3.68,
        duration: MOTION_START_WALL_T + 3.68 * MOTION_SPEED_SCALE
      },
      {
        chip: '04 / 05',
        shortTitle: '골라서 학습하는 스마트 뷰어',
        slogan: '링크 하나로 필요한 문항만 골라서 학습하는 무설치 스마트 뷰어',
        origDuration: 4.65,
        duration: MOTION_START_WALL_T + 4.65 * MOTION_SPEED_SCALE
      },
      {
        chip: '05 / 05',
        shortTitle: '링크로 주고받는 양방향 첨삭',
        slogan: '자기주도 풀이부터 영상 피드백까지 링크로 주고받는 양방향 첨삭',
        origDuration: 4.75,
        duration: MOTION_START_WALL_T + 4.75 * MOTION_SPEED_SCALE
      }
    ];

    const STAGE_W = 876;
    const STAGE_H = 462;
    const CARD_W = 334;
    const CARD_H = 224;
    const POS_LEFT_X = 72;
    const POS_RIGHT_X = 466;
    const CARD_TOP_Y = 148;
    const BODY_OFFSET_Y = 35;

    // Slide 1 해석적 접선 모델: f(x) = |x^3 - 3x|, y = m(x + √3)
    // 오른쪽 봉우리 g(t) = -t^3 + 3t (0 < t < √3)에 (-√3, 0)에서 그은 정확한 접점 t = √3 / 2, 기울기 m = 3/4 = 0.75
    const SQRT3 = Math.sqrt(3);
    const PIVOT_X = -SQRT3;
    const T_TAN_EXACT = SQRT3 / 2;
    const M_INIT = 0.94;
    const M_TAN = 0.75;
    const M_SECANT = 0.36;

    const TRANS_DUR = 0.48;
    const CAROUSEL_CARD_GAP = 32;

    const SVG_PAUSE_ICON = '<svg width="11" height="11" viewBox="0 0 24 24" fill="currentColor"><rect x="5" y="4" width="4.5" height="16" rx="1.2"/><rect x="14.5" y="4" width="4.5" height="16" rx="1.2"/></svg>';
    const SVG_PLAY_ICON = '<svg width="11" height="11" viewBox="0 0 24 24" fill="currentColor"><polygon points="6 4 20 12 6 20 6 4"/></svg>';
    const SVG_TAP_PAUSE = '<svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><rect x="5.5" y="4.5" width="4.5" height="15" rx="1.3"/><rect x="14" y="4.5" width="4.5" height="15" rx="1.3"/></svg>';
    const SVG_TAP_PLAY = '<svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" style="margin-left:2px;"><polygon points="6 4 20 12 6 20 6 4"/></svg>';

    const SLIDE2_THUMBS = [
      { num: 1, time: '02:18', prob: '문제 01 · 절댓값 미분가능', l1: 'f(x)=|x³-3x|', l2: '접선 m = 3/4', ans: '∴ 교점 4개 ✓', graphPath: 'M18 74 L42 26 Q56 58 70 74 Q84 42 98 26 L118 74', linePath: 'M14 70 L124 30' },
      { num: 2, time: '03:05', prob: '문제 02 · 이차함수와 접선', l1: 'y = x² - 2ax', l2: 'D/4 = a²-3 = 0', ans: '∴ a = √3 ✓', graphPath: 'M24 24 Q68 96 114 24', linePath: 'M18 68 L120 36' },
      { num: 3, time: '01:52', prob: '문제 03 · 지수함수 역함수', l1: 'y = 2ˣ⁻¹ + 1', l2: 'y = x 교점 스냅', ans: '∴ k = 5 ✓', graphPath: 'M20 76 C52 74 78 56 112 18', linePath: 'M22 80 L110 18' },
      { num: 4, time: '02:46', prob: '문제 04 · 사차함수 극값비', l1: "f'(x)=4x(x-1)(x-3)", l2: '3 : 1 비율 성립', ans: '∴ 최솟값 -9 ✓', graphPath: 'M18 22 C36 82 54 44 68 58 C84 74 100 82 118 20', linePath: 'M14 58 L122 58' },
      { num: 5, time: '03:24', prob: '문제 05 · 삼각함수 실근합', l1: 'sin(πx) = 1/3', l2: '대칭축 x = 1/2', ans: '∴ 합 = 4 ✓', graphPath: 'M14 52 Q34 18 54 52 T94 52 T126 52', linePath: 'M12 40 L126 40' },
      { num: 6, time: '02:09', prob: '문제 06 · 구간별 연속성', l1: 'lim f(x) = f(1)', l2: '2 + a = 5 - 2a', ans: '∴ a = 1 ✓', graphPath: 'M18 72 L62 34 M62 64 Q92 22 120 56', linePath: '' },
      { num: 7, time: '02:50', prob: '문제 07 · 원과 직선 거리', l1: 'x² + y² = 9', l2: 'd = r = 3 접선', ans: '∴ m = -4/3 ✓', graphPath: 'M44 52 a24 24 0 1 0 48 0 a24 24 0 1 0 -48 0', linePath: 'M24 26 L114 70' },
      { num: 8, time: '01:50', prob: '문제 08 · 정적분과 극값', l1: "g'(x)=(x-1)(x-3)", l2: 'g(6) = 72-72+18', ans: '∴ g(6)=18 ✓', graphPath: 'M22 80 C44 26 66 28 84 56 C100 80 114 74 126 20', linePath: '', isCurrent: true }
    ];

    const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
    const lerp = (a, b, t) => a + (b - a) * t;
    const subP = (t, t0, t1) => clamp((t - t0) / Math.max(0.0001, t1 - t0), 0, 1);
    const easeInOutCubic = (x) => {
      const t = clamp(x, 0, 1);
      return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
    };
    const easeOutCubic = (x) => 1 - Math.pow(1 - clamp(x, 0, 1), 3);
    const easeOutQuart = (x) => 1 - Math.pow(1 - clamp(x, 0, 1), 4);

    const fRaw = (x) => x * x * x - 3 * x;
    const fAbs = (x) => Math.abs(fRaw(x));
    const lineY = (x, m) => m * (x - PIVOT_X);

    function mapWallToLogicalTime(slideIdx, wallT) {
      const meta = SLIDES_META[slideIdx];
      const origDur = meta.origDuration;
      if (wallT <= MOTION_START_WALL_T) return 0;
      return clamp((wallT - MOTION_START_WALL_T) / MOTION_SPEED_SCALE, 0, origDur);
    }

    function getIntersections(m) {
      const pts = [{ x: PIVOT_X, y: 0 }];
      const xMin = -2.35, xMax = 2.35, N = 900;
      const dx = (xMax - xMin) / N;
      let prevX = xMin;
      let prevD = fAbs(prevX) - lineY(prevX, m);

      for (let i = 1; i <= N; i++) {
        const cx = xMin + i * dx;
        const cd = fAbs(cx) - lineY(cx, m);
        if (Math.abs(cd) < 1e-4) {
          pts.push({ x: cx, y: lineY(cx, m) });
        } else if (prevD * cd < 0) {
          let lo = prevX, hi = cx, dLo = prevD;
          for (let k = 0; k < 18; k++) {
            const mid = 0.5 * (lo + hi);
            const dm = fAbs(mid) - lineY(mid, m);
            if (dLo * dm <= 0) hi = mid;
            else { lo = mid; dLo = dm; }
          }
          const rx = 0.5 * (lo + hi);
          pts.push({ x: rx, y: lineY(rx, m) });
        }
        prevX = cx;
        prevD = cd;
      }

      if (Math.abs(m - M_TAN) < 0.015) {
        pts.push({ x: T_TAN_EXACT, y: lineY(T_TAN_EXACT, m) });
      }

      pts.sort((a, b) => a.x - b.x);
      const unique = [];
      for (let i = 0; i < pts.length; i++) {
        const p = pts[i];
        if (!unique.length || Math.abs(p.x - unique[unique.length - 1].x) > 0.06) {
          unique.push(p);
        }
      }
      return unique;
    }

    function renderGraphPlot(ctx, ox, oy, w, h, opts) {
      const m = opts.slopeM;
      const isStamp = Boolean(opts.isStamp);
      const isDraggingSlope = Boolean(opts.isDraggingSlope);
      const nowMs = opts.nowMs || 0;

      const originX = ox + w * 0.485;
      const originY = oy + h * 0.76;
      const scaleX = w * 0.19;
      const scaleY = h * 0.22;

      const toSX = (mx) => originX + mx * scaleX;
      const toSY = (my) => originY - my * scaleY;

      ctx.save();
      ctx.beginPath();
      ctx.rect(ox + 4, oy + 4, w - 8, h - 8);
      ctx.clip();

      const axL = ox + 14, axR = ox + w - 14;
      const axT = oy + 14, axB = oy + h - 14;
      ctx.strokeStyle = isStamp ? '#64748b' : '#94a3b8';
      ctx.lineWidth = 1.35;
      ctx.beginPath();
      ctx.moveTo(axL, originY);
      ctx.lineTo(axR, originY);
      ctx.moveTo(originX, axB);
      ctx.lineTo(originX, axT);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(axR - 5, originY - 3.2); ctx.lineTo(axR, originY); ctx.lineTo(axR - 5, originY + 3.2);
      ctx.moveTo(originX - 3.2, axT + 5); ctx.lineTo(originX, axT); ctx.lineTo(originX + 3.2, axT + 5);
      ctx.stroke();

      ctx.fillStyle = '#64748b';
      ctx.font = 'italic 600 11.5px "Times New Roman", Georgia, serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';
      ctx.fillText('x', axR - 9, originY + 13);
      ctx.fillText('y', originX + 7, axT + 10);
      ctx.fillText('O', originX - 13, originY + 13);

      ctx.save();
      ctx.setLineDash([3.5, 3.5]);
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.55)';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      let startedGhost = false;
      for (let mx = -2.2; mx <= 2.2; mx += 0.015) {
        const ry = fRaw(mx);
        if (ry < 0.01) {
          const sx = toSX(mx), sy = toSY(ry);
          if (!startedGhost) { ctx.moveTo(sx, sy); startedGhost = true; }
          else ctx.lineTo(sx, sy);
        } else {
          startedGhost = false;
        }
      }
      ctx.stroke();
      ctx.restore();

      const segments = [
        [-2.25, -SQRT3],
        [-SQRT3, 0],
        [0, SQRT3],
        [SQRT3, 2.25]
      ];
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 2.35;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.beginPath();
      segments.forEach(([s0, s1], sIdx) => {
        const steps = 70;
        for (let i = 0; i <= steps; i++) {
          const mx = lerp(s0, s1, i / steps);
          const sx = toSX(mx);
          const sy = toSY(fAbs(mx));
          if (sIdx === 0 && i === 0) ctx.moveTo(sx, sy);
          else ctx.lineTo(sx, sy);
        }
      });
      ctx.stroke();

      ctx.strokeStyle = '#2563eb';
      ctx.lineWidth = 2.05;
      ctx.beginPath();
      ctx.moveTo(toSX(-2.35), toSY(lineY(-2.35, m)));
      ctx.lineTo(toSX(2.35), toSY(lineY(2.35, m)));
      ctx.stroke();

      const roots = getIntersections(m);
      const pulse = isStamp ? 0.35 : (0.5 + 0.5 * Math.sin(nowMs / 150));
      roots.forEach((pt) => {
        const rx = toSX(pt.x);
        const ry = toSY(pt.y);
        if (!isStamp) {
          ctx.beginPath();
          ctx.arc(rx, ry, 4.8 + pulse * 3.2, 0, Math.PI * 2);
          ctx.fillStyle = `rgba(239, 68, 68, ${0.15 + pulse * 0.14})`;
          ctx.fill();
        }
        ctx.beginPath();
        ctx.arc(rx, ry, isStamp ? 3.4 : 3.7, 0, Math.PI * 2);
        ctx.fillStyle = '#ef4444';
        ctx.fill();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.4;
        ctx.stroke();
      });

      const slopeHandleMX = 1.36;
      const slopeHandlePt = {
        x: toSX(slopeHandleMX),
        y: toSY(lineY(slopeHandleMX, m))
      };

      if (!isStamp) {
        [[-1, 2], [1, 2]].forEach(([hx, hy]) => {
          ctx.beginPath();
          ctx.arc(toSX(hx), toSY(hy), 4.2, 0, Math.PI * 2);
          ctx.fillStyle = '#ffffff';
          ctx.fill();
          ctx.strokeStyle = '#2563eb';
          ctx.lineWidth = 1.9;
          ctx.stroke();
        });

        ctx.beginPath();
        ctx.arc(toSX(PIVOT_X), toSY(0), 4.6, 0, Math.PI * 2);
        ctx.fillStyle = '#0f172a';
        ctx.fill();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.6;
        ctx.stroke();

        if (isDraggingSlope) {
          ctx.beginPath();
          ctx.arc(slopeHandlePt.x, slopeHandlePt.y, 10.5, 0, Math.PI * 2);
          ctx.fillStyle = 'rgba(37, 99, 235, 0.18)';
          ctx.fill();
        }
        ctx.beginPath();
        ctx.arc(slopeHandlePt.x, slopeHandlePt.y, isDraggingSlope ? 5.6 : 4.6, 0, Math.PI * 2);
        ctx.fillStyle = isDraggingSlope ? '#2563eb' : '#ffffff';
        ctx.fill();
        ctx.strokeStyle = '#2563eb';
        ctx.lineWidth = 2.1;
        ctx.stroke();
      }

      ctx.restore();
      return { slopeHandleLocal: slopeHandlePt };
    }

    function evalCursor(keyframes, t) {
      if (t <= keyframes[0].t) return keyframes[0];
      for (let i = 0; i < keyframes.length - 1; i++) {
        const a = keyframes[i];
        const b = keyframes[i + 1];
        if (t >= a.t && t <= b.t) {
          const u = easeInOutCubic((t - a.t) / Math.max(0.0001, b.t - a.t));
          return {
            x: lerp(a.x, b.x, u),
            y: lerp(a.y, b.y, u),
            down: Boolean(a.down)
          };
        }
      }
      return keyframes[keyframes.length - 1];
    }

    function drawPointerCursor(ctx, x, y, isDown, rippleProg) {
      ctx.save();
      ctx.translate(x, y);

      if (rippleProg >= 0 && rippleProg <= 1) {
        const r = 5 + rippleProg * 20;
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(37, 99, 235, ${(1 - rippleProg) * 0.85})`;
        ctx.lineWidth = 2.2;
        ctx.stroke();
      }

      if (isDown) {
        ctx.beginPath();
        ctx.arc(0, 0, 11, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(37, 99, 235, 0.16)';
        ctx.fill();
      }

      const s = isDown ? 0.92 : 1.0;
      ctx.scale(s, s);

      ctx.shadowColor = 'rgba(15, 23, 42, 0.26)';
      ctx.shadowBlur = 7;
      ctx.shadowOffsetY = 2;

      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(0, 17.5);
      ctx.lineTo(4.9, 13.5);
      ctx.lineTo(8.0, 20.0);
      ctx.lineTo(10.8, 18.7);
      ctx.lineTo(7.7, 12.1);
      ctx.lineTo(13.8, 12.1);
      ctx.closePath();

      ctx.fillStyle = '#0f172a';
      ctx.fill();
      ctx.shadowColor = 'transparent';
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.7;
      ctx.lineJoin = 'round';
      ctx.stroke();

      ctx.restore();
    }

    // ==================== 컨트롤러 클래스 ====================
    class GraphlyIntroTourController {
      constructor(modalEl) {
        this.modalEl = modalEl;
        this.shellEl = document.getElementById('iv2ViewportShell');
        this.stageRootEl = document.getElementById('iv2StageRoot');
        this.tapFeedbackEl = document.getElementById('iv2TapFeedback');

        this.headlineLeftEl = document.getElementById('iv2HeadlineLeft');
        this.slideStepChipEl = document.getElementById('iv2SlideStepChip');
        this.slideSloganEl = document.getElementById('iv2SlideSloganText');
        this.headlinePauseBadgeEl = document.getElementById('iv2HeadlinePauseBadge');

        this.titleVeilEl = document.getElementById('iv2TitleVeil');
        this.titleBannerEl = document.getElementById('iv2TitleBanner');
        this.sitStepPillEl = document.getElementById('iv2SitStepPill');
        this.sitHeadlineTextEl = document.getElementById('iv2SitHeadlineText');

        this.btnTogglePlay = document.getElementById('btnIntroTogglePlay');
        this.pauseBtnIconEl = document.getElementById('iv2PauseBtnIcon');
        this.pauseBtnLabelEl = document.getElementById('iv2PauseBtnLabel');
        this.btnDownloadPcEl = document.getElementById('btnIntroDownloadPc');

        this.boardStampCanvas = document.getElementById('iv2BoardStampCanvas');
        this.pipLiveCanvas = document.getElementById('iv2PipLiveCanvas');
        this.cursorCanvas = document.getElementById('iv2CursorCanvas');

        this.bCtx = this.boardStampCanvas ? this.boardStampCanvas.getContext('2d') : null;
        this.pCtx = this.pipLiveCanvas ? this.pipLiveCanvas.getContext('2d') : null;
        this.cCtx = this.cursorCanvas ? this.cursorCanvas.getContext('2d') : null;

        this.pipWidgetEl = document.getElementById('iv2PipGraphWidget');
        this.pipFlashEl = document.getElementById('iv2PipFlashOverlay');
        this.btnPipStampEl = document.getElementById('iv2BtnPipStamp');
        this.btnPipCloseEl = document.getElementById('iv2BtnPipClose');
        this.stampTooltipEl = document.getElementById('iv2StampTooltip');
        this.stampBadge1El = document.getElementById('iv2StampBadge1');
        this.stampBadge2El = document.getElementById('iv2StampBadge2');

        this.currentSlide = 0;
        this.slideTime = 0;
        this.isOpen = false;
        this.isPaused = false;
        this.rafId = null;
        this.openRafId = null;
        this.closeTimer = null;
        this.lastFrameMs = 0;

        this.currentStageScale = 1;
        this.activeGhostEl = null;
        this.transActive = false;
        this.transDir = 1;
        this.transElapsed = 0;

        this.dragStartX = null;
        this.dragStartY = null;
        this._resizeObserver = null;

        this.initSlide2OverviewGrid();
        this.syncPcDownloadEnvUI();
        this.bindEvents();
      }

      syncPcDownloadEnvUI() {
        if (!this.modalEl) return;
        const isDesktopApp = Boolean(
          (typeof window !== 'undefined' && (
            (window.__GRAPHLY_DESKTOP__ && window.__GRAPHLY_DESKTOP__.isDesktopApp) ||
            window.__TAURI__ ||
            window.__TAURI_INTERNALS__
          )) ||
          (typeof document !== 'undefined' && document.body && document.body.classList.contains('graphly-desktop-app'))
        );
        const ua = (typeof navigator !== 'undefined' && navigator.userAgent) ? navigator.userAgent : '';
        const maxTouch = (typeof navigator !== 'undefined') ? Number(navigator.maxTouchPoints || 0) : 0;
        const isMobileOrTablet = /iPhone|iPad|iPod|Android/i.test(ua) || (/Macintosh/i.test(ua) && maxTouch > 1);
        const isMacHost = /Macintosh|Mac OS X/i.test(ua) && maxTouch <= 1;
        const showWinPcDownload = !isDesktopApp && !isMobileOrTablet && !isMacHost;
        this.modalEl.classList.toggle('has-win-pc-download', showWinPcDownload);
      }

      initSlide2OverviewGrid() {
        const gridEl = document.getElementById('iv2S2OverviewGrid');
        if (!gridEl) return;
        gridEl.innerHTML = SLIDE2_THUMBS.map((item) => `
          <div class="g-ov-item ${item.isCurrent ? 'is-current' : ''}">
            <div class="g-ov-thumb">
              <span class="g-ov-num">${item.num}</span>
              <svg width="100%" height="100%" viewBox="0 0 172 98" fill="none">
                <rect x="33" y="6" width="131" height="21" rx="4" fill="#f8fafc" stroke="#e2e8f0" stroke-width="1"/>
                <text x="38" y="19.5" fill="#334155" font-size="8.5" font-weight="700">${item.prob}</text>
                <text x="9" y="45" fill="#1e3a8a" font-family="'Gaegu', cursive, sans-serif" font-size="11.5" font-weight="700">${item.l1}</text>
                <text x="9" y="61" fill="#0f172a" font-family="'Gaegu', cursive, sans-serif" font-size="11" font-weight="700">${item.l2}</text>
                <path d="M9 79 L68 78.5" stroke="rgba(254, 202, 202, 0.75)" stroke-width="5" stroke-linecap="round"/>
                <text x="9" y="78" fill="#dc2626" font-family="'Gaegu', cursive, sans-serif" font-size="12" font-weight="700">${item.ans}</text>
                <g transform="translate(82, 24) scale(0.66)">
                  <line x1="8" y1="54" x2="128" y2="54" stroke="#cbd5e1" stroke-width="1.4"/>
                  <line x1="68" y1="86" x2="68" y2="12" stroke="#cbd5e1" stroke-width="1.4"/>
                  <path d="${item.graphPath}" stroke="#0f172a" stroke-width="2.6" stroke-linecap="round" fill="none"/>
                  ${item.linePath ? `<path d="${item.linePath}" stroke="#2563eb" stroke-width="2.1" stroke-linecap="round"/>` : ''}
                </g>
              </svg>
              <span class="g-ov-time-badge"><span class="play-tri">▶</span><span>${item.time}</span></span>
            </div>
            <div class="g-ov-footer">
              <span>캔버스 ${item.num}</span>
              <span class="ink-tag">필기됨</span>
            </div>
          </div>
        `).join('');
      }

      clearOutgoingGhost() {
        if (this.activeGhostEl) {
          this.activeGhostEl.remove();
          this.activeGhostEl = null;
        }
        this.transActive = false;
        this.transElapsed = 0;
        if (this.stageRootEl) {
          this.stageRootEl.classList.remove('is-sliding-card');
          this.stageRootEl.style.transform = `scale(${this.currentStageScale})`;
        }
        if (this.titleVeilEl) {
          this.titleVeilEl.style.transform = 'none';
        }
        if (this.cursorCanvas) {
          this.cursorCanvas.style.opacity = '1';
        }
      }

      releaseCanvasesMemory() {
        [this.boardStampCanvas, this.pipLiveCanvas, this.cursorCanvas].forEach((cv) => {
          if (cv) {
            cv.width = 1;
            cv.height = 1;
          }
        });
      }

      applyStageCarouselTransforms(prog) {
        if (!this.stageRootEl || !this.cursorCanvas) return;
        const travel = STAGE_W + CAROUSEL_CARD_GAP;
        if (!this.transActive || prog >= 1) {
          this.stageRootEl.style.transform = `scale(${this.currentStageScale})`;
          this.stageRootEl.classList.remove('is-sliding-card');
          if (this.titleVeilEl) {
            this.titleVeilEl.style.transform = 'none';
          }
          this.cursorCanvas.style.opacity = '1';
          if (this.activeGhostEl) {
            this.activeGhostEl.remove();
            this.activeGhostEl = null;
          }
          this.transActive = false;
          return;
        }
        const eased = easeOutQuart(prog);
        const inX = this.transDir * travel * (1 - eased);
        const outX = -this.transDir * travel * eased;
        this.stageRootEl.classList.add('is-sliding-card');
        this.stageRootEl.style.transform = `scale(${this.currentStageScale}) translateX(${inX.toFixed(2)}px)`;
        if (this.titleVeilEl) {
          const inXPx = Math.round(inX * this.currentStageScale);
          this.titleVeilEl.style.transform = inXPx === 0 ? 'none' : `translateX(${inXPx}px)`;
        }
        if (this.activeGhostEl) {
          this.activeGhostEl.style.transform = `scale(${this.currentStageScale}) translateX(${outX.toFixed(2)}px)`;
        }
        this.cursorCanvas.style.opacity = clamp((prog - 0.72) / 0.28, 0, 1).toFixed(2);
      }

      resize() {
        if (!this.shellEl || !this.stageRootEl || !this.bCtx || !this.pCtx || !this.cCtx) return;
        const shellW = this.shellEl.clientWidth;
        if (shellW < 40) return;

        this.currentStageScale = shellW / STAGE_W;
        const nativeScale = clamp(this.currentStageScale, 0.32, 1);
        this.shellEl.style.setProperty('--intro-native-scale', nativeScale.toFixed(4));
        this.applyStageCarouselTransforms(
          this.transActive ? clamp(this.transElapsed / TRANS_DUR, 0, 1) : 1
        );

        // Safari / iPad VRAM 상한 보호를 위해 DPR 최대 2.0 캡 적용
        const dpr = Math.min(Math.max(window.devicePixelRatio || 1, 1.5), 2);
        const targetStageW = Math.round(STAGE_W * dpr);
        const targetStageH = Math.round(STAGE_H * dpr);
        const targetCardW = Math.round(CARD_W * dpr);
        const targetCardH = Math.round(CARD_H * dpr);

        if (this.boardStampCanvas.width !== targetStageW || this.boardStampCanvas.height !== targetStageH) {
          this.boardStampCanvas.width = targetStageW;
          this.boardStampCanvas.height = targetStageH;
        }
        this.bCtx.setTransform(dpr, 0, 0, dpr, 0, 0);

        if (this.pipLiveCanvas.width !== targetCardW || this.pipLiveCanvas.height !== targetCardH) {
          this.pipLiveCanvas.width = targetCardW;
          this.pipLiveCanvas.height = targetCardH;
        }
        this.pCtx.setTransform(dpr, 0, 0, dpr, 0, 0);

        if (this.cursorCanvas.width !== targetStageW || this.cursorCanvas.height !== targetStageH) {
          this.cursorCanvas.width = targetStageW;
          this.cursorCanvas.height = targetStageH;
        }
        this.cCtx.setTransform(dpr, 0, 0, dpr, 0, 0);

        if (this.isOpen) {
          this.renderFrame(performance.now());
        }
      }

      open() {
        if (!this.modalEl || !this.shellEl || !this.stageRootEl || !this.bCtx || !this.pCtx || !this.cCtx) return;
        const viewerEl = document.getElementById('smartNoteViewerOverlay');
        if (viewerEl && viewerEl.style.display !== 'none' && viewerEl.classList.contains('active')) {
          return;
        }
        if (document.body && (
          document.body.classList.contains('screen-annotate-mode') ||
          document.body.classList.contains('gdesk-sa-isolated-canvas')
        )) {
          return;
        }

        if (this.closeTimer) {
          clearTimeout(this.closeTimer);
          this.closeTimer = null;
        }

        markIntroAsSeen();
        this.syncPcDownloadEnvUI();
        this.isOpen = true;
        this.modalEl.style.display = 'flex';

        if (this.openRafId) cancelAnimationFrame(this.openRafId);
        this.openRafId = requestAnimationFrame(() => {
          this.openRafId = null;
          if (!this.isOpen) return;
          this.syncPcDownloadEnvUI();
          this.modalEl.classList.remove('is-hidden');
          this.clearOutgoingGhost();
          this.setPausedState(false, false);
          this.resize();
          this.selectSlide(0, 0);
          this.startLoop();
        });
      }

      close() {
        if (!this.modalEl) return;
        markIntroAsSeen();
        this.isOpen = false;
        this.isPaused = false;
        this.dragStartX = null;
        this.dragStartY = null;

        if (this.openRafId) {
          cancelAnimationFrame(this.openRafId);
          this.openRafId = null;
        }
        this.stopLoop();
        this.clearOutgoingGhost();
        this.modalEl.classList.add('is-hidden');

        if (this.closeTimer) clearTimeout(this.closeTimer);
        this.closeTimer = setTimeout(() => {
          this.closeTimer = null;
          if (!this.isOpen && this.modalEl) {
            this.modalEl.style.display = 'none';
            this.releaseCanvasesMemory();
          }
        }, 260);
      }

      startLoop() {
        if (this.rafId) cancelAnimationFrame(this.rafId);
        this.lastFrameMs = performance.now();
        const tick = (now) => {
          if (!this.isOpen) {
            this.rafId = null;
            return;
          }
          const dt = Math.min(0.05, Math.max(0, (now - this.lastFrameMs) / 1000));
          this.lastFrameMs = now;

          if (this.transActive) {
            this.transElapsed += dt;
            const prog = clamp(this.transElapsed / TRANS_DUR, 0, 1);
            this.applyStageCarouselTransforms(prog);
          }

          const dur = SLIDES_META[this.currentSlide].duration;
          if (!this.isPaused) {
            this.slideTime += dt;
            if (this.slideTime >= dur) {
              this.selectSlide(this.currentSlide + 1, 1);
            }
          }

          const activeFill = document.getElementById('iv2DotFill' + this.currentSlide);
          if (activeFill) {
            activeFill.style.width = `${clamp((this.slideTime / dur) * 100, 0, 100).toFixed(1)}%`;
          }

          try {
            this.renderFrame(now);
          } catch (_) {}

          this.rafId = requestAnimationFrame(tick);
        };
        this.rafId = requestAnimationFrame(tick);
      }

      stopLoop() {
        if (this.rafId) {
          cancelAnimationFrame(this.rafId);
          this.rafId = null;
        }
      }

      setPausedState(nextPaused, showCenterPop) {
        this.isPaused = Boolean(nextPaused);
        if (this.btnTogglePlay) this.btnTogglePlay.classList.toggle('is-paused', this.isPaused);
        if (this.pauseBtnIconEl) this.pauseBtnIconEl.innerHTML = this.isPaused ? SVG_PLAY_ICON : SVG_PAUSE_ICON;
        if (this.pauseBtnLabelEl) this.pauseBtnLabelEl.textContent = this.isPaused ? '재생' : '일시정지';
        if (this.headlinePauseBadgeEl) this.headlinePauseBadgeEl.classList.toggle('show', this.isPaused);

        if (showCenterPop && this.tapFeedbackEl) {
          this.tapFeedbackEl.innerHTML = this.isPaused ? SVG_TAP_PAUSE : SVG_TAP_PLAY;
          this.tapFeedbackEl.classList.remove('pop');
          void this.tapFeedbackEl.offsetWidth;
          this.tapFeedbackEl.classList.add('pop');
        }
      }

      updateIntroTitleOverlay(wallT) {
        if (!this.titleVeilEl || !this.titleBannerEl) return;
        let alpha = 0;
        if (wallT <= INTRO_TITLE_HOLD_END) {
          alpha = 1;
        } else if (wallT < INTRO_TITLE_FADE_END) {
          const p = easeInOutCubic((wallT - INTRO_TITLE_HOLD_END) / (INTRO_TITLE_FADE_END - INTRO_TITLE_HOLD_END));
          alpha = 1 - p;
        } else {
          alpha = 0;
        }
        this.titleVeilEl.style.opacity = alpha.toFixed(3);
        this.titleVeilEl.style.visibility = alpha <= 0.002 ? 'hidden' : 'visible';
        this.titleBannerEl.style.transform = 'none';
      }

      spawnOutgoingSlideGhost(dir) {
        if (!this.shellEl || !this.stageRootEl || document.hidden) return;
        if (this.activeGhostEl) {
          this.activeGhostEl.remove();
          this.activeGhostEl = null;
        }

        const ghost = this.stageRootEl.cloneNode(true);
        const origCanvases = this.stageRootEl.querySelectorAll('canvas');
        const cloneCanvases = ghost.querySelectorAll('canvas');
        origCanvases.forEach((oc, ci) => {
          const cc = cloneCanvases[ci];
          if (!cc) return;
          cc.width = oc.width;
          cc.height = oc.height;
          if (oc.id === 'iv2PipLiveCanvas') {
            cc.style.width = `${CARD_W}px`;
            cc.style.height = `${CARD_H}px`;
            cc.style.display = 'block';
          } else {
            cc.style.position = 'absolute';
            cc.style.inset = '0';
            cc.style.width = `${STAGE_W}px`;
            cc.style.height = `${STAGE_H}px`;
          }
          if (oc.id !== 'iv2CursorCanvas' && oc.width > 1 && oc.height > 1) {
            const gCtx = cc.getContext('2d');
            if (gCtx) gCtx.drawImage(oc, 0, 0);
          }
        });

        // Slide 5 SVG clipPath ID가 제거되기 전 고스트 전용 clipPath로 분리해 슬라이드 퇴장 중 첨삭 글씨 소실 방지
        const ghostClip1 = ghost.querySelector('#iv2S5ClipNote1');
        const ghostClip2 = ghost.querySelector('#iv2S5ClipNote2');
        ghost.removeAttribute('id');
        ghost.querySelectorAll('[id]').forEach((el) => el.removeAttribute('id'));
        if (ghostClip1) {
          ghostClip1.setAttribute('id', 'iv2GhostS5Clip1');
          const g1 = ghost.querySelector('[clip-path="url(#iv2S5ClipNote1)"]');
          if (g1) g1.setAttribute('clip-path', 'url(#iv2GhostS5Clip1)');
        }
        if (ghostClip2) {
          ghostClip2.setAttribute('id', 'iv2GhostS5Clip2');
          const g2 = ghost.querySelector('[clip-path="url(#iv2S5ClipNote2)"]');
          if (g2) g2.setAttribute('clip-path', 'url(#iv2GhostS5Clip2)');
        }

        const ghostVeil = ghost.querySelector('.stage-intro-title-veil');
        if (ghostVeil) ghostVeil.style.display = 'none';
        ghost.classList.add('outgoing-stage-ghost');
        this.shellEl.appendChild(ghost);

        this.activeGhostEl = ghost;
        this.transActive = true;
        this.transDir = dir >= 0 ? 1 : -1;
        this.transElapsed = 0;
        this.applyStageCarouselTransforms(0);
      }

      selectSlide(idx, dirHint) {
        const nextSlide = ((idx % SLIDES_META.length) + SLIDES_META.length) % SLIDES_META.length;
        const dir = typeof dirHint === 'number' ? dirHint : (nextSlide >= this.currentSlide ? 1 : -1);

        if (dir !== 0 && nextSlide !== this.currentSlide) {
          this.spawnOutgoingSlideGhost(dir);
        } else if (dir === 0) {
          this.clearOutgoingGhost();
        }

        this.currentSlide = nextSlide;
        this.slideTime = 0;

        const meta = SLIDES_META[this.currentSlide];
        if (this.slideStepChipEl) this.slideStepChipEl.textContent = meta.chip;
        if (this.slideSloganEl) this.slideSloganEl.textContent = meta.slogan;
        if (this.sitStepPillEl) this.sitStepPillEl.textContent = meta.chip;
        if (this.sitHeadlineTextEl) this.sitHeadlineTextEl.textContent = meta.shortTitle || meta.slogan;

        if (this.headlineLeftEl && dir !== 0) {
          this.headlineLeftEl.classList.remove('anim-next', 'anim-prev');
          void this.headlineLeftEl.offsetWidth;
          this.headlineLeftEl.classList.add(dir >= 0 ? 'anim-next' : 'anim-prev');
        }

        const s1El = document.getElementById('iv2Slide1Group');
        const s2El = document.getElementById('iv2Slide2Group');
        const s3El = document.getElementById('iv2Slide3Group');
        const s4El = document.getElementById('iv2Slide4Group');
        const s5El = document.getElementById('iv2Slide5Group');
        const topCounterEl = document.getElementById('iv2TopSlideCounterText');

        const btnOriginSol = document.getElementById('iv2BtnOriginSolution');
        const btnExport = document.getElementById('iv2BtnRightExport');
        const swatchBlack = document.getElementById('iv2SwatchBlack');
        const swatchBlue = document.getElementById('iv2SwatchBlue');
        const swatchRed = document.getElementById('iv2SwatchRed');

        if (btnOriginSol && this.currentSlide !== 4) {
          btnOriginSol.style.display = 'none';
          btnOriginSol.classList.remove('is-hovered', 'is-active');
        }
        if (btnExport) btnExport.classList.remove('is-hovered');
        if (this.currentSlide !== 4) {
          if (swatchBlack) swatchBlack.classList.remove('active-black');
          if (swatchRed) swatchRed.classList.remove('active-red');
          if (swatchBlue) swatchBlue.classList.add('active');
        }

        if (s1El) s1El.style.display = this.currentSlide === 0 ? 'block' : 'none';
        if (s2El) s2El.classList.toggle('active', this.currentSlide === 1);
        if (s3El) s3El.classList.toggle('active', this.currentSlide === 2);
        if (s4El) s4El.classList.toggle('active', this.currentSlide === 3);
        if (s5El) s5El.classList.toggle('active', this.currentSlide === 4);

        if (topCounterEl) {
          topCounterEl.classList.remove('is-clicked');
          if (this.currentSlide === 1) topCounterEl.innerHTML = '8 <span>/ 8</span>';
          else if (this.currentSlide === 2) topCounterEl.innerHTML = '5 <span>/ 15</span>';
          else if (this.currentSlide === 4) topCounterEl.innerHTML = '2 <span>/ 4</span>';
          else topCounterEl.innerHTML = '1 <span>/ 5</span>';
        }

        this.modalEl.querySelectorAll('.carousel-dot').forEach((dot, i) => {
          const act = i === this.currentSlide;
          dot.classList.toggle('active', act);
          dot.setAttribute('aria-selected', String(act));
          const fill = document.getElementById('iv2DotFill' + i);
          if (fill) fill.style.width = '0%';
        });

        this.renderFrame(performance.now());
      }

      renderFrame(nowMs) {
        this.updateIntroTitleOverlay(this.slideTime);
        const logicalT = mapWallToLogicalTime(this.currentSlide, this.slideTime);
        if (this.currentSlide === 0) {
          this.renderSlide1(logicalT, nowMs);
        } else if (this.currentSlide === 1) {
          this.renderSlide2(logicalT, nowMs);
        } else if (this.currentSlide === 2) {
          this.renderSlide3(logicalT);
        } else if (this.currentSlide === 3) {
          this.renderSlide4(logicalT);
        } else if (this.currentSlide === 4) {
          this.renderSlide5(logicalT);
        }
      }

      getStageLogicalCenter(el) {
        if (!el || !this.stageRootEl) return { x: 400, y: 200 };
        const sRect = this.stageRootEl.getBoundingClientRect();
        const eRect = el.getBoundingClientRect();
        if (sRect.width < 10) return { x: 400, y: 200 };
        const scaleX = STAGE_W / sRect.width;
        const scaleY = STAGE_H / sRect.height;
        return {
          x: (eRect.left - sRect.left + eRect.width * 0.5) * scaleX,
          y: (eRect.top - sRect.top + eRect.height * 0.5) * scaleY
        };
      }

      renderSlide1(t, nowMs) {
        if (!this.bCtx || !this.pCtx || !this.cCtx || !this.pipWidgetEl) return;

        const moveP = easeInOutCubic(subP(t, 1.62, 2.28));
        const cardX = lerp(POS_LEFT_X, POS_RIGHT_X, moveP);
        const cardY = CARD_TOP_Y;

        let slopeM = M_INIT;
        if (t >= 0.28 && t < 1.12) {
          slopeM = lerp(M_INIT, M_TAN, easeInOutCubic(subP(t, 0.28, 1.12)));
        } else if (t >= 1.12 && t < 2.36) {
          slopeM = M_TAN;
        } else if (t >= 2.36 && t < 2.96) {
          slopeM = lerp(M_TAN, M_SECANT, easeInOutCubic(subP(t, 2.36, 2.96)));
        } else if (t >= 2.96) {
          slopeM = M_SECANT;
        }

        const isDragging1 = t >= 0.26 && t <= 1.14;
        const isDragging2 = t >= 2.34 && t <= 2.98;

        const closeP = easeOutCubic(subP(t, 3.58, 3.80));
        const cardAlpha = 1 - closeP;
        const cardScale = lerp(1, 0.96, closeP);
        this.pipWidgetEl.style.left = `${cardX}px`;
        this.pipWidgetEl.style.top = `${cardY}px`;
        this.pipWidgetEl.style.opacity = cardAlpha.toFixed(3);
        this.pipWidgetEl.style.transform = `scale(${cardScale.toFixed(3)})`;

        const hoverStamp1 = t >= 1.24 && t <= 1.56;
        const hoverStamp2 = t >= 3.06 && t <= 3.38;
        const hoverClose = t >= 3.46 && t <= 3.68;

        if (this.btnPipStampEl) this.btnPipStampEl.classList.toggle('is-hovered', hoverStamp1 || hoverStamp2);
        if (this.btnPipCloseEl) this.btnPipCloseEl.classList.toggle('is-close-hovered', hoverClose);
        if (this.stampTooltipEl) {
          this.stampTooltipEl.classList.toggle('show', (t >= 1.22 && t <= 1.54) || (t >= 3.04 && t <= 3.36));
        }

        let flashAlpha = 0;
        if (t >= 1.38 && t <= 1.60) {
          flashAlpha = (1 - subP(t, 1.38, 1.60)) * 0.88;
        } else if (t >= 3.20 && t <= 3.42) {
          flashAlpha = (1 - subP(t, 3.20, 3.42)) * 0.88;
        }
        if (this.pipFlashEl) this.pipFlashEl.style.opacity = flashAlpha.toFixed(3);

        this.bCtx.clearRect(0, 0, STAGE_W, STAGE_H);
        const stampBodyY = CARD_TOP_Y + BODY_OFFSET_Y;

        if (t >= 1.38) {
          renderGraphPlot(this.bCtx, POS_LEFT_X, stampBodyY, CARD_W, CARD_H, {
            slopeM: M_TAN,
            isStamp: true,
            nowMs
          });
        }
        if (t >= 3.20) {
          renderGraphPlot(this.bCtx, POS_RIGHT_X, stampBodyY, CARD_W, CARD_H, {
            slopeM: M_SECANT,
            isStamp: true,
            nowMs
          });
        }

        if (this.stampBadge1El) this.stampBadge1El.classList.toggle('visible', t >= 2.05);
        if (this.stampBadge2El) this.stampBadge2El.classList.toggle('visible', t >= 3.66);

        this.pCtx.clearRect(0, 0, CARD_W, CARD_H);
        if (cardAlpha > 0.01) {
          renderGraphPlot(this.pCtx, 0, 0, CARD_W, CARD_H, {
            slopeM,
            isStamp: false,
            isDraggingSlope: isDragging1 || isDragging2,
            nowMs
          });
        }

        const getHandleGlobal = (cxPos, mVal) => {
          const ox = cxPos + CARD_W * 0.485;
          const oy = (CARD_TOP_Y + BODY_OFFSET_Y) + CARD_H * 0.76;
          const sx = CARD_W * 0.19;
          const sy = CARD_H * 0.22;
          const hmx = 1.36;
          return {
            x: ox + hmx * sx,
            y: oy - lineY(hmx, mVal) * sy
          };
        };

        const getStampBtnGlobal = (cxPos) => ({ x: cxPos + CARD_W - 92, y: CARD_TOP_Y + 15 });
        const getCloseBtnGlobal = (cxPos) => ({ x: cxPos + CARD_W - 18, y: CARD_TOP_Y + 15 });
        const getDragBarGlobal = (cxPos) => ({ x: cxPos + 92, y: CARD_TOP_Y + 15 });

        const hL_init = getHandleGlobal(POS_LEFT_X, M_INIT);
        const hL_tan = getHandleGlobal(POS_LEFT_X, M_TAN);
        const sBtnL = getStampBtnGlobal(POS_LEFT_X);
        const dBarL = getDragBarGlobal(POS_LEFT_X);
        const dBarR = getDragBarGlobal(POS_RIGHT_X);
        const hR_tan = getHandleGlobal(POS_RIGHT_X, M_TAN);
        const hR_sec = getHandleGlobal(POS_RIGHT_X, M_SECANT);
        const sBtnR = getStampBtnGlobal(POS_RIGHT_X);
        const cBtnR = getCloseBtnGlobal(POS_RIGHT_X);

        const kfs = [
          { t: 0.00, x: hL_init.x + 22, y: hL_init.y + 18, down: false },
          { t: 0.26, x: hL_init.x,      y: hL_init.y,      down: true },
          { t: 1.12, x: hL_tan.x,       y: hL_tan.y,       down: false },
          { t: 1.36, x: sBtnL.x,        y: sBtnL.y,        down: false },
          { t: 1.48, x: sBtnL.x,        y: sBtnL.y,        down: false },
          { t: 1.62, x: dBarL.x,        y: dBarL.y,        down: true },
          { t: 2.28, x: dBarR.x,        y: dBarR.y,        down: false },
          { t: 2.36, x: hR_tan.x,       y: hR_tan.y,       down: true },
          { t: 2.96, x: hR_sec.x,       y: hR_sec.y,       down: false },
          { t: 3.18, x: sBtnR.x,        y: sBtnR.y,        down: false },
          { t: 3.30, x: sBtnR.x,        y: sBtnR.y,        down: false },
          { t: 3.56, x: cBtnR.x,        y: cBtnR.y,        down: false },
          { t: 3.66, x: cBtnR.x,        y: cBtnR.y,        down: false },
          { t: 4.15, x: cBtnR.x + 12,   y: cBtnR.y + 10,   down: false }
        ];

        const cur = evalCursor(kfs, t);
        let ripple = -1;
        [1.38, 3.20, 3.58].forEach((ct) => {
          if (t >= ct && t <= ct + 0.34) {
            ripple = (t - ct) / 0.34;
          }
        });
        const isPressClick = (t >= 1.37 && t <= 1.46) || (t >= 3.19 && t <= 3.28) || (t >= 3.57 && t <= 3.65);

        this.cCtx.clearRect(0, 0, STAGE_W, STAGE_H);
        drawPointerCursor(this.cCtx, cur.x, cur.y, cur.down || isPressClick, ripple);
      }

      renderSlide2(t, nowMs) {
        if (!this.cCtx) return;
        const hudEl = document.getElementById('iv2S2RecHud');
        const dotEl = document.getElementById('iv2S2RecDot');
        const timerEl = document.getElementById('iv2S2RecTimerText');
        const stopBtnEl = document.getElementById('iv2S2BtnStopRec');
        const counterEl = document.getElementById('iv2TopSlideCounterText');
        const modalEl = document.getElementById('iv2S2OverviewModal');
        const cardEl = document.getElementById('iv2S2OverviewCard');

        if (timerEl) {
          timerEl.textContent = t < 0.30 ? '20:13' : '20:14';
        }
        if (dotEl) {
          const blink = 0.45 + 0.55 * Math.abs(Math.sin(nowMs / 260));
          dotEl.style.opacity = blink.toFixed(2);
        }

        if (stopBtnEl) {
          stopBtnEl.classList.toggle('is-hovered', t >= 0.44 && t <= 0.72);
        }
        if (hudEl) {
          const hideP = easeOutCubic(subP(t, 0.64, 0.84));
          hudEl.style.opacity = (1 - hideP).toFixed(3);
          hudEl.style.transform = `scale(${lerp(1, 0.93, hideP).toFixed(3)})`;
        }

        if (counterEl) {
          counterEl.classList.toggle('is-clicked', t >= 1.10 && t <= 1.42);
        }

        if (modalEl && cardEl) {
          const openP = easeOutCubic(subP(t, 1.26, 1.52));
          modalEl.style.opacity = openP.toFixed(3);
          const sc = lerp(0.95, 1.0, openP);
          cardEl.style.transform = `scale(${sc.toFixed(3)})`;
        }

        const stopPos = { x: 758, y: 200 };
        const numPos = { x: 740, y: 29 };

        const kfs = [
          { t: 0.00, x: 660,       y: 230,       down: false },
          { t: 0.50, x: stopPos.x, y: stopPos.y, down: false },
          { t: 0.72, x: stopPos.x, y: stopPos.y, down: false },
          { t: 1.16, x: numPos.x,  y: numPos.y,  down: false },
          { t: 1.32, x: numPos.x,  y: numPos.y,  down: false },
          { t: 1.88, x: 808,       y: 382,       down: false },
          { t: 3.15, x: 808,       y: 382,       down: false }
        ];

        const cur = evalCursor(kfs, t);
        let ripple = -1;
        [0.62, 1.22].forEach((ct) => {
          if (t >= ct && t <= ct + 0.32) {
            ripple = (t - ct) / 0.32;
          }
        });
        const isPress = (t >= 0.61 && t <= 0.70) || (t >= 1.21 && t <= 1.30);

        this.cCtx.clearRect(0, 0, STAGE_W, STAGE_H);
        drawPointerCursor(this.cCtx, cur.x, cur.y, isPress, ripple);
      }

      renderSlide3(t) {
        if (!this.cCtx) return;
        const scopeAllEl = document.getElementById('iv2S3ScopeAllChip');
        const rangeBoxEl = document.getElementById('iv2S3RangeBox');
        const rangeTextEl = document.getElementById('iv2S3RangeText');
        const chipGraphEl = document.getElementById('iv2S3ChipGraph');
        const chipInkEl = document.getElementById('iv2S3ChipInk');
        const chipAudioEl = document.getElementById('iv2S3ChipAudio');
        const copyBtnEl = document.getElementById('iv2S3BtnCopyLink');
        const copyMainEl = document.getElementById('iv2S3CopyBtnMainText');
        const copySubEl = document.getElementById('iv2S3CopyBtnSubText');
        const pdfLblEl = document.getElementById('iv2S3PdfBtnLabel');

        const prevGraphEl = document.getElementById('iv2S3PreviewGraph');
        const prevInkEl = document.getElementById('iv2S3PreviewInk');
        const prevAudioEl = document.getElementById('iv2S3PreviewAudio');
        const modeIndEl = document.getElementById('iv2S3ModeIndicator');
        const modeTextEl = document.getElementById('iv2S3ModeIndicatorText');

        const hasRange = t >= 0.48;
        const onGraph = t >= 1.16;
        const onInk = t >= 1.50;
        const onAudio = t >= 1.84;
        const isCopied = t >= 2.48;

        if (scopeAllEl) scopeAllEl.classList.toggle('active-solid', !hasRange);
        if (rangeBoxEl) rangeBoxEl.classList.toggle('is-active', hasRange);
        if (rangeTextEl) {
          if (!hasRange) rangeTextEl.textContent = '범위 (예: 5-9)';
          else if (t < 0.64) rangeTextEl.textContent = '5-7';
          else rangeTextEl.textContent = '5-7, 12';
        }
        if (pdfLblEl) {
          pdfLblEl.textContent = hasRange ? 'PDF 저장 (4장)' : 'PDF 저장 (15장)';
        }

        if (chipGraphEl) chipGraphEl.classList.toggle('on', onGraph);
        if (chipInkEl) chipInkEl.classList.toggle('on', onInk);
        if (chipAudioEl) chipAudioEl.classList.toggle('on', onAudio);

        if (prevGraphEl) prevGraphEl.classList.toggle('is-excluded', !onGraph);
        if (prevInkEl) prevInkEl.classList.toggle('is-excluded', !onInk);
        if (prevAudioEl) prevAudioEl.classList.toggle('is-excluded', !onAudio);

        if (modeIndEl && modeTextEl) {
          if (!hasRange) {
            modeIndEl.className = 's3-mode-indicator mode-prob';
            modeTextEl.textContent = '수업 전 · 전체 15문항 [문제지] 선택';
          } else {
            modeIndEl.className = 's3-mode-indicator mode-custom';
            modeTextEl.textContent = '수업 후 · 5-7, 12번 [맞춤 해설·영상] 선택';
          }
        }

        if (copyBtnEl && copyMainEl && copySubEl) {
          copyBtnEl.classList.toggle('copied', isCopied);
          if (isCopied) {
            copyMainEl.textContent = '✓ 공유 링크 복사 완료';
            copySubEl.textContent = '5-7, 12번 (4문항) · 풀이·음성 포함';
          } else {
            copyMainEl.textContent = '공유 링크 복사';
            copySubEl.textContent = hasRange
              ? '선택 범위 4문항 · 맞춤 공유 링크'
              : '문제만 · 전체 15문항 링크';
          }
        }

        const pRange = this.getStageLogicalCenter(rangeBoxEl);
        const pGraph = this.getStageLogicalCenter(chipGraphEl);
        const pInk = this.getStageLogicalCenter(chipInkEl);
        const pAudio = this.getStageLogicalCenter(chipAudioEl);
        const pCopy = this.getStageLogicalCenter(copyBtnEl);

        const kfs = [
          { t: 0.00, x: pRange.x - 75, y: pRange.y + 10, down: false },
          { t: 0.44, x: pRange.x,      y: pRange.y,      down: false },
          { t: 0.78, x: pRange.x,      y: pRange.y,      down: false },
          { t: 1.14, x: pGraph.x,      y: pGraph.y,      down: false },
          { t: 1.48, x: pInk.x,        y: pInk.y,        down: false },
          { t: 1.82, x: pAudio.x,      y: pAudio.y,      down: false },
          { t: 1.98, x: pAudio.x,      y: pAudio.y,      down: false },
          { t: 2.44, x: pCopy.x,       y: pCopy.y,       down: false },
          { t: 2.70, x: pCopy.x,       y: pCopy.y,       down: false },
          { t: 3.22, x: pCopy.x + 24,  y: pCopy.y + 22,  down: false },
          { t: 3.68, x: pCopy.x + 24,  y: pCopy.y + 22,  down: false }
        ];

        const cur = evalCursor(kfs, t);
        const clickTimes = [0.48, 1.16, 1.50, 1.84, 2.48];
        let ripple = -1;
        let isPress = false;
        clickTimes.forEach((ct) => {
          if (t >= ct && t <= ct + 0.32) ripple = (t - ct) / 0.32;
          if (t >= ct - 0.02 && t <= ct + 0.08) isPress = true;
        });

        this.cCtx.clearRect(0, 0, STAGE_W, STAGE_H);
        drawPointerCursor(this.cCtx, cur.x, cur.y, isPress, ripple);
      }

      renderSlide4(t) {
        if (!this.cCtx) return;
        const trackEl = document.getElementById('iv2S4SwipeTrack');
        const counterEl = document.getElementById('iv2S4ViewerCounter');
        const nextArrEl = document.getElementById('iv2S4ViewerNextArr');
        const fabEl = document.getElementById('iv2S4BtnWatchVideo');
        const stickerEl = document.getElementById('iv2S4CoverSticker');

        const sw1 = easeInOutCubic(subP(t, 0.30, 0.78));
        const sw2 = easeInOutCubic(subP(t, 1.72, 2.20));
        const sw3 = easeInOutCubic(subP(t, 2.52, 3.00));
        const pageOffset = sw1 + sw2 + sw3;

        if (trackEl) {
          trackEl.style.transform = `translateX(${(-STAGE_W * pageOffset).toFixed(1)}px)`;
        }
        if (counterEl) {
          const pageNum = 1 + (sw1 > 0.5 ? 1 : 0) + (sw2 > 0.5 ? 1 : 0) + (sw3 > 0.5 ? 1 : 0);
          counterEl.textContent = `${pageNum} / 4`;
        }
        if (nextArrEl) {
          const isSwiping = (t >= 0.30 && t <= 0.78) || (t >= 1.72 && t <= 2.20) || (t >= 2.52 && t <= 3.00);
          nextArrEl.classList.toggle('is-pulsing', isSwiping);
        }

        if (stickerEl) {
          stickerEl.classList.toggle('is-revealed', t >= 1.18);
        }

        if (fabEl) {
          const isHover = t >= 3.42 && t < 3.66;
          const isPressBtn = t >= 3.66 && t < 3.78;
          const isClicked = t >= 3.78;
          fabEl.classList.toggle('is-hovered', isHover);
          fabEl.classList.toggle('is-pressed', isPressBtn);
          fabEl.classList.toggle('is-clicked', isClicked);
        }

        const stickerPos = { x: 26 + 28 + 185, y: 18 + 247 + 22 };
        const fabPos = this.getStageLogicalCenter(fabEl);

        const kfs = [
          { t: 0.00, x: 560,          y: 238,          down: false },
          { t: 0.30, x: 560,          y: 238,          down: true  },
          { t: 0.78, x: 350,          y: 238,          down: false },
          { t: 1.14, x: stickerPos.x, y: stickerPos.y, down: false },
          { t: 1.46, x: stickerPos.x, y: stickerPos.y, down: false },
          { t: 1.70, x: 560,          y: 238,          down: false },
          { t: 1.72, x: 560,          y: 238,          down: true  },
          { t: 2.20, x: 350,          y: 238,          down: false },
          { t: 2.50, x: 560,          y: 238,          down: false },
          { t: 2.52, x: 560,          y: 238,          down: true  },
          { t: 3.00, x: 350,          y: 238,          down: false },
          { t: 3.12, x: 375,          y: 245,          down: false },
          { t: 3.58, x: fabPos.x,     y: fabPos.y,     down: false },
          { t: 4.80, x: fabPos.x,     y: fabPos.y,     down: false }
        ];

        const cur = evalCursor(kfs, t);
        let ripple = -1;
        let isPress = false;
        [1.18, 3.68].forEach((ct) => {
          if (t >= ct && t <= ct + 0.36) ripple = (t - ct) / 0.36;
          if (t >= ct - 0.02 && t <= ct + 0.09) isPress = true;
        });

        this.cCtx.clearRect(0, 0, STAGE_W, STAGE_H);
        drawPointerCursor(this.cCtx, cur.x, cur.y, cur.down || isPress, ripple);
      }

      renderSlide5(t) {
        if (!this.cCtx) return;
        const studentMsgEl = document.getElementById('iv2S5KkStudentMsg');
        const studentLinkWrapEl = document.getElementById('iv2S5KkStudentLinkWrap');
        const studentLinkCardEl = document.getElementById('iv2S5KkStudentLinkCard');
        const teacherReplyEl = document.getElementById('iv2S5KkTeacherReply');
        const inputBoxEl = document.getElementById('iv2S5KkInputBox');
        const sendBtnEl = document.getElementById('iv2S5KkSendBtn');
        const loadedNoteEl = document.getElementById('iv2S5LoadedStudentNote');

        const redOval = document.getElementById('iv2S5RedOval');
        const clipRect1 = document.getElementById('iv2S5ClipRect1');
        const redStrike = document.getElementById('iv2S5RedStrike');
        const clipRect2 = document.getElementById('iv2S5ClipRect2');

        if (studentMsgEl) studentMsgEl.classList.toggle('show', t >= 0.14);
        if (studentLinkWrapEl) studentLinkWrapEl.classList.toggle('show', t >= 0.38);
        if (studentLinkCardEl) studentLinkCardEl.classList.toggle('is-pressed', t >= 0.88 && t <= 1.06);

        const isNoteLoaded = t >= 0.94;
        if (loadedNoteEl) loadedNoteEl.classList.toggle('show', isNoteLoaded);

        const pOval = easeOutCubic(subP(t, 1.40, 1.76));
        const pNote1 = easeOutCubic(subP(t, 1.78, 2.20));
        const pStrike = easeOutCubic(subP(t, 2.22, 2.38));
        const pNote2 = easeOutCubic(subP(t, 2.40, 2.84));

        if (redOval) {
          redOval.setAttribute('opacity', pOval > 0.005 ? '1' : '0');
          redOval.setAttribute('fill-opacity', (0.26 * pOval).toFixed(2));
          redOval.setAttribute('stroke-dashoffset', String((160 * (1 - pOval)).toFixed(1)));
        }
        if (clipRect1) clipRect1.setAttribute('width', String((185 * pNote1).toFixed(1)));
        if (redStrike) {
          redStrike.setAttribute('opacity', pStrike > 0.005 ? '1' : '0');
          redStrike.setAttribute('stroke-dashoffset', String((90 * (1 - pStrike)).toFixed(1)));
        }
        if (clipRect2) clipRect2.setAttribute('width', String((450 * pNote2).toFixed(1)));

        const isPasting = t >= 3.32 && t < 3.56;
        const isSent = t >= 3.56;
        if (inputBoxEl) {
          inputBoxEl.classList.toggle('is-pasted', isPasting);
          inputBoxEl.textContent = isPasting ? 'graphly.net/s/fb92' : '메시지 입력';
        }
        if (sendBtnEl) {
          sendBtnEl.classList.toggle('active', isPasting);
        }
        if (teacherReplyEl) {
          teacherReplyEl.classList.toggle('show', isSent);
        }

        const linkPos = studentLinkCardEl ? this.getStageLogicalCenter(studentLinkCardEl) : { x: 742, y: 170 };
        const inputPos = inputBoxEl ? this.getStageLogicalCenter(inputBoxEl) : { x: 710, y: 438 };

        const kfs = [
          { t: 0.00, x: 470,        y: 235,            down: false },
          { t: 0.46, x: 545,        y: 215,            down: false },
          { t: 0.86, x: linkPos.x,  y: linkPos.y + 18, down: false },
          { t: 1.04, x: linkPos.x,  y: linkPos.y + 18, down: false },
          { t: 1.36, x: 314,        y: 232,            down: false },
          { t: 1.40, x: 314,        y: 232,            down: true  },
          { t: 1.58, x: 362,        y: 226,            down: true  },
          { t: 1.76, x: 318,        y: 234,            down: false },
          { t: 1.80, x: 374,        y: 234,            down: true  },
          { t: 2.20, x: 525,        y: 234,            down: false },
          { t: 2.23, x: 280,        y: 292,            down: true  },
          { t: 2.38, x: 358,        y: 283,            down: false },
          { t: 2.41, x: 70,         y: 350,            down: true  },
          { t: 2.84, x: 465,        y: 350,            down: false },
          { t: 3.26, x: inputPos.x, y: inputPos.y,     down: false },
          { t: 3.54, x: inputPos.x, y: inputPos.y,     down: false },
          { t: 3.95, x: 535,        y: 365,            down: false },
          { t: 4.80, x: 535,        y: 365,            down: false }
        ];

        const cur = evalCursor(kfs, t);
        let ripple = -1;
        let isPress = false;
        [0.92, 3.32].forEach((ct) => {
          if (t >= ct && t <= ct + 0.34) ripple = (t - ct) / 0.34;
          if (t >= ct - 0.02 && t <= ct + 0.09) isPress = true;
        });

        this.cCtx.clearRect(0, 0, STAGE_W, STAGE_H);
        drawPointerCursor(this.cCtx, cur.x, cur.y, cur.down || isPress, ripple);
      }

      bindEvents() {
        if (!this.modalEl) return;

        this.modalEl.querySelectorAll('.carousel-dot').forEach((dot) => {
          dot.addEventListener('click', () => {
            const targetIdx = Number(dot.getAttribute('data-slide') || 0);
            const dir = targetIdx === this.currentSlide ? 0 : (targetIdx > this.currentSlide ? 1 : -1);
            this.setPausedState(false, false);
            this.selectSlide(targetIdx, dir);
          });
        });

        const btnPrev = document.getElementById('iv2BtnPrevSlide');
        if (btnPrev) {
          btnPrev.addEventListener('click', () => {
            this.setPausedState(false, false);
            this.selectSlide(this.currentSlide - 1, -1);
          });
        }

        const btnNext = document.getElementById('iv2BtnNextSlide');
        if (btnNext) {
          btnNext.addEventListener('click', () => {
            this.setPausedState(false, false);
            this.selectSlide(this.currentSlide + 1, 1);
          });
        }

        if (this.btnTogglePlay) {
          this.btnTogglePlay.addEventListener('click', () => {
            this.setPausedState(!this.isPaused, false);
          });
        }

        // 화면 클릭 시 일시정지/재생 토글 + 좌우 드래그/스와이프로 슬라이드 이동
        if (this.shellEl) {
          this.shellEl.addEventListener('pointerdown', (e) => {
            if (!this.isOpen || e.isPrimary === false) return;
            if (e.button !== undefined && e.button !== 0) return;
            this.dragStartX = e.clientX;
            this.dragStartY = e.clientY;
          });
        }

        window.addEventListener('pointerup', (e) => {
          if (!this.isOpen || this.dragStartX === null || e.isPrimary === false) return;
          const dx = e.clientX - this.dragStartX;
          const dy = e.clientY - (this.dragStartY !== null ? this.dragStartY : e.clientY);
          this.dragStartX = null;
          this.dragStartY = null;

          if (Math.abs(dx) > 42 && Math.abs(dx) > Math.abs(dy)) {
            this.setPausedState(false, false);
            if (dx < 0) this.selectSlide(this.currentSlide + 1, 1);
            else this.selectSlide(this.currentSlide - 1, -1);
          } else if (Math.abs(dx) < 10 && Math.abs(dy) < 10 && this.shellEl && this.shellEl.contains(e.target)) {
            this.setPausedState(!this.isPaused, true);
          }
        });

        window.addEventListener('pointercancel', () => {
          if (!this.isOpen) return;
          this.dragStartX = null;
          this.dragStartY = null;
        });

        const btnSkip = document.getElementById('btnIntroSkipClose');
        if (btnSkip) btnSkip.addEventListener('click', () => this.close());

        const btnStart = document.getElementById('btnIntroStartNow');
        if (btnStart) btnStart.addEventListener('click', () => this.close());

        if (this.btnDownloadPcEl) {
          this.btnDownloadPcEl.addEventListener('click', () => {
            try {
              const ua = (typeof navigator !== 'undefined' && navigator.userAgent) ? navigator.userAgent : '';
              const appInst = (typeof window !== 'undefined') ? (window.graphApp || window.app) : null;
              if (/Edg\//i.test(ua) && appInst && typeof appInst.showToast === 'function') {
                appInst.showToast('Edge 다운로드 차단 시 우측 상단 [⋯ → 유지]를 누르거나 Chrome에서 받아주세요.', { important: true });
              }
            } catch (_) {}
          });
        }

        this.modalEl.addEventListener('click', (e) => {
          if (e.target === this.modalEl) this.close();
        });

        // 사용법 및 문의 모달 상단의 [▶ 핵심 가이드] 재진입 버튼 연결
        const btnOpenFromGuide = document.getElementById('btnOpenIntroFromGuide');
        if (btnOpenFromGuide) {
          btnOpenFromGuide.addEventListener('click', (e) => {
            e.stopPropagation();
            const guideModal = document.getElementById('modalGuideNotice');
            if (guideModal) guideModal.classList.remove('show');
            this.open();
          });
        }

        // 스테이지 컨테이너 실측 변화 감지 (반응형 창 크기 조절 및 768p 높이 가드 대응)
        if (typeof ResizeObserver === 'function' && this.shellEl) {
          this._resizeObserver = new ResizeObserver(() => {
            if (this.isOpen) this.resize();
          });
          this._resizeObserver.observe(this.shellEl);
        }
        window.addEventListener('resize', () => {
          if (this.isOpen) this.resize();
        });

        // 탭 백그라운드 복귀 시 프레임 델타 점프 방지
        document.addEventListener('visibilitychange', () => {
          if (!document.hidden && this.isOpen) {
            this.lastFrameMs = performance.now();
          }
        });

        // 모달이 열려 있는 동안에만 캡처 단계(capture: true)에서 뒷배경 캔버스 단축키/Space 패닝 간섭 100% 차단
        window.addEventListener('keydown', (e) => {
          if (!this.isOpen) return;
          if (e.key === 'Escape') {
            e.preventDefault();
            e.stopImmediatePropagation();
            this.close();
            return;
          }
          if (e.ctrlKey || e.metaKey || e.altKey || /^F\d+$/i.test(e.key)) return;
          if (e.key === 'ArrowRight') {
            e.preventDefault();
            e.stopImmediatePropagation();
            this.setPausedState(false, false);
            this.selectSlide(this.currentSlide + 1, 1);
            return;
          }
          if (e.key === 'ArrowLeft') {
            e.preventDefault();
            e.stopImmediatePropagation();
            this.setPausedState(false, false);
            this.selectSlide(this.currentSlide - 1, -1);
            return;
          }
          if (e.key === ' ' || e.code === 'Space') {
            e.preventDefault();
            e.stopImmediatePropagation();
            this.setPausedState(!this.isPaused, true);
            return;
          }
          e.stopImmediatePropagation();
        }, true);
      }
    }

    function initGraphlyIntroTour() {
      const modalEl = document.getElementById('graphlyIntroModal');
      if (!modalEl) return;
      const controller = new GraphlyIntroTourController(modalEl);
      window.graphlyIntroTour = controller;

      const forceIntroByQuery = /(?:^|[?&])intro=1(?:&|$)/.test(window.location.search || '');

      // 첫 접속자(또는 ?intro=1 강제 미리보기)이면서 공유 링크/특수 진입이 아닐 때 자동 실행
      if ((shouldAutoOpenOnBoot || forceIntroByQuery) && !isSharedOrSpecialEntryUrl()) {
        controller.open();
      }
    }

    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', initGraphlyIntroTour, { once: true });
    } else {
      initGraphlyIntroTour();
    }
  } catch (err) {
    console.warn('[Graphly Intro Tour skipped safely]:', err);
  }
})();
