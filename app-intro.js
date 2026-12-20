/* ============================================================================
   ❓ Graphly 사용법 안내 5탭 온디맨드 모듈 (app-intro.js)
   - 기존 수학·필기·녹화·뷰어·클라우드 코어 엔진 개입 0% 완전 독립 샌드박스
   - 초기 부팅 시 미디어 네트워크 로드 0 byte (모달 열람 및 탭 선택 시에만 지연 로드)
   - 모달이 닫히면 활성 <video> 즉시 정지 및 디코더 해제 (백그라운드 CPU/GPU/메모리 점유 0%)
   ============================================================================ */
(function () {
  'use strict';

  try {
    const HELP_ICON_HIDDEN_KEY = 'graphly_help_icon_hidden_v1';
    const styleLinkEl = document.querySelector('link[href*="style.css?v="]');
    const styleHref = styleLinkEl ? (styleLinkEl.getAttribute('href') || '') : '';
    const styleVerMatch = styleHref.match(/[?&]v=([^"'&\s]+)/);
    const ASSET_VER = (styleVerMatch && styleVerMatch[1]) ? styleVerMatch[1] : '20261220_377';
    const REMOTE_GUIDE_BASE = /_stage$/i.test(ASSET_VER)
      ? 'https://graphly.net/stage/assets/guide/'
      : 'https://graphly.net/assets/guide/';

    const GUIDE_ITEMS = [
      {
        type: 'image',
        file: 'clip1_screen_layout.png',
        alt: 'Graphly 전체 화면 구성 아이콘 안내'
      },
      {
        type: 'video',
        file: 'clip2_file_import.mp4',
        alt: '파일 불러오기 — 영역 캡처 및 다중 페이지 삽입'
      },
      {
        type: 'video',
        file: 'clip3_graph_draw.mp4',
        alt: '그래프 그리기 — 한 창 다중 그래프, 새 창 추가, 개형 드래그 및 스탬프 판서'
      },
      {
        type: 'video',
        file: 'clip4_recording.mp4',
        alt: '녹화하기 — 페이지별 자동 분할 녹화 및 뷰어 미리보기 영상 확인'
      },
      {
        type: 'video',
        file: 'clip5_sharing.mp4',
        alt: '공유하기 — 문제만 공유 링크 복사, 해설 포함 공유 링크 복사 및 동영상 변환기'
      }
    ];

    function isSharedOrSpecialEntryUrl() {
      try {
        if (document.documentElement.classList.contains('shared-viewer-booting')) return true;
        if (document.body && (
          document.body.classList.contains('screen-annotate-mode') ||
          document.body.classList.contains('gdesk-sa-isolated-canvas') ||
          document.body.classList.contains('student-mode') ||
          document.body.classList.contains('student-audio-video-only')
        )) {
          return true;
        }
        const hash = window.location.hash || '';
        const search = window.location.search || '';
        const combined = hash + '&' + search;
        if (/(?:#|&|\?)(?:cloud|share|student|view|paymentKey|orderId|auth|gdesk_isolated)=/i.test(combined)) {
          return true;
        }
        if (/(?:\?|&)s=[A-Za-z0-9_-]{6,64}(?:&|$)/.test(search) || /(?:#|&)s=[A-Za-z0-9_-]{6,64}(?:&|$)/.test(hash)) {
          return true;
        }
      } catch (_) {}
      return false;
    }

    function isHelpIconHidden() {
      try {
        if (document.documentElement.classList.contains('help-icon-hidden')) return true;
        if (window.localStorage && window.localStorage.getItem(HELP_ICON_HIDDEN_KEY) === '1') {
          document.documentElement.classList.add('help-icon-hidden');
          return true;
        }
      } catch (_) {}
      return false;
    }

    class QuickUsageGuideController {
      constructor(modalEl) {
        this.modalEl = modalEl;
        this.cardEl = document.getElementById('qguideModalCard');
        this.stageEl = document.getElementById('qguideMediaStage');
        this.navEl = document.getElementById('qguideNav');
        this.tabBtns = Array.from(this.modalEl.querySelectorAll('.qguide-tab-btn'));
        this.btnCloseTop = document.getElementById('btnCloseQuickGuideTop');
        this.btnClosePrimary = document.getElementById('btnCloseQuickGuide');
        this.btnHideIcon = document.getElementById('btnHideHelpIcon');
        this.lblFooterNote = document.getElementById('lblQuickGuideFooterNote');
        this.btnRailTrigger = document.getElementById('btnRailUsageGuide');
        this.btnFromGuideNotice = document.getElementById('btnOpenIntroFromGuide');

        this.isOpen = false;
        this.currentSlide = 0;

        isHelpIconHidden();
        this._bindEvents();
      }

      _getAppInstance() {
        return (typeof window !== 'undefined') ? (window.graphApp || window.app || null) : null;
      }

      _releaseActiveMedia() {
        if (!this.stageEl) return;
        const vids = this.stageEl.querySelectorAll('video');
        for (let i = 0; i < vids.length; i++) {
          const v = vids[i];
          try { v.pause(); } catch (_) {}
          try {
            v.removeAttribute('src');
            v.load();
          } catch (_) {}
        }
        this.stageEl.textContent = '';
      }

      _syncFooterMode() {
        const iconHidden = isHelpIconHidden();
        if (this.btnHideIcon) {
          this.btnHideIcon.style.display = iconHidden ? 'none' : '';
        }
        if (this.lblFooterNote) {
          this.lblFooterNote.innerHTML = iconHidden
            ? '단축키와 숨은 기능 안내는 우측 상단 <strong>상세 매뉴얼 · 단축키</strong>에서 확인할 수 있습니다.'
            : '아이콘을 없애도 나중에 <strong>환경 설정 → 사용법 · 문의</strong>에서 다시 볼 수 있습니다.';
        }
      }

      selectSlide(nextIdx) {
        const total = GUIDE_ITEMS.length;
        if (!total) return;
        const idx = ((Number(nextIdx) % total) + total) % total;
        this.currentSlide = idx;

        for (let i = 0; i < this.tabBtns.length; i++) {
          const active = (i === idx);
          this.tabBtns[i].classList.toggle('active', active);
          this.tabBtns[i].setAttribute('aria-selected', active ? 'true' : 'false');
        }

        if (!this.isOpen || !this.stageEl) return;

        this._releaseActiveMedia();
        const item = GUIDE_ITEMS[idx];
        if (!item) return;

        const localSrc = 'assets/guide/' + item.file + '?v=' + ASSET_VER;
        const remoteSrc = REMOTE_GUIDE_BASE + item.file + '?v=' + ASSET_VER;

        if (item.type === 'image') {
          const img = document.createElement('img');
          img.alt = item.alt || '';
          img.decoding = 'async';
          img.onerror = () => {
            img.onerror = null;
            if (img.src !== remoteSrc) img.src = remoteSrc;
          };
          img.src = localSrc;
          this.stageEl.appendChild(img);
        } else if (item.type === 'video') {
          const vid = document.createElement('video');
          vid.autoplay = true;
          vid.loop = true;
          vid.muted = true;
          vid.defaultMuted = true;
          vid.playsInline = true;
          vid.setAttribute('muted', '');
          vid.setAttribute('playsinline', '');
          vid.setAttribute('webkit-playsinline', '');
          vid.preload = 'auto';
          vid.setAttribute('aria-label', item.alt || '');
          vid.onerror = () => {
            vid.onerror = null;
            if (vid.src !== remoteSrc) {
              vid.src = remoteSrc;
              const p2 = vid.play();
              if (p2 && typeof p2.catch === 'function') p2.catch(() => {});
            }
          };
          vid.src = localSrc;
          this.stageEl.appendChild(vid);
          const playPromise = vid.play();
          if (playPromise && typeof playPromise.catch === 'function') {
            playPromise.catch(() => {});
          }
        }
      }

      open(initialTabIdx) {
        if (!this.modalEl) return;
        const app = this._getAppInstance();
        if (app && typeof app._blockActionDuringAudioRecording === 'function' && app._blockActionDuringAudioRecording()) {
          return;
        }

        // 열려 있던 설정 하위 모달·좌측 서랍·미니 팝오버 중첩 정리
        const guideNoticeModal = document.getElementById('modalGuideNotice');
        if (guideNoticeModal) guideNoticeModal.classList.remove('show');

        const resetPop = document.getElementById('railResetBoardPopover');
        if (resetPop) resetPop.style.display = 'none';
        const targetPop = document.getElementById('railAddTargetPopover');
        if (targetPop) targetPop.style.display = 'none';

        if (app && !app.isDrawerCollapsed && typeof app.closeDrawer === 'function') {
          try { app.closeDrawer(); } catch (_) {}
        }

        this._syncFooterMode();
        this.isOpen = true;
        this.modalEl.setAttribute('aria-hidden', 'false');
        this.modalEl.classList.add('show');

        const targetIdx = (typeof initialTabIdx === 'number' && Number.isFinite(initialTabIdx))
          ? initialTabIdx
          : 0;
        this.selectSlide(targetIdx);
      }

      close() {
        if (!this.modalEl || !this.isOpen) return;
        this.isOpen = false;
        this.modalEl.classList.remove('show');
        this.modalEl.setAttribute('aria-hidden', 'true');
        this._releaseActiveMedia();
      }

      hideHelpIconAndClose() {
        try {
          if (window.localStorage) {
            window.localStorage.setItem(HELP_ICON_HIDDEN_KEY, '1');
          }
        } catch (_) {}
        document.documentElement.classList.add('help-icon-hidden');
        this.close();
      }

      _bindEvents() {
        if (this.btnRailTrigger) {
          this.btnRailTrigger.addEventListener('click', (e) => {
            e.stopPropagation();
            this.open(0);
          });
        }

        if (this.btnFromGuideNotice) {
          this.btnFromGuideNotice.addEventListener('click', (e) => {
            e.stopPropagation();
            this.open(0);
          });
        }

        for (let i = 0; i < this.tabBtns.length; i++) {
          const btn = this.tabBtns[i];
          btn.addEventListener('click', () => {
            const idx = parseInt(btn.getAttribute('data-idx') || String(i), 10);
            this.selectSlide(Number.isFinite(idx) ? idx : i);
          });
        }

        if (this.btnCloseTop) {
          this.btnCloseTop.addEventListener('click', () => this.close());
        }
        if (this.btnClosePrimary) {
          this.btnClosePrimary.addEventListener('click', () => this.close());
        }
        if (this.btnHideIcon) {
          this.btnHideIcon.addEventListener('click', () => this.hideHelpIconAndClose());
        }

        this.modalEl.addEventListener('click', (e) => {
          if (e.target === this.modalEl) this.close();
        });

        // 모달 위 마우스 휠 / 멀티터치 핀치가 뒷배경 캔버스 줌으로 투과되지 않도록 격리
        this.modalEl.addEventListener('wheel', (e) => {
          if (!this.isOpen) return;
          e.stopPropagation();
          const card = this.cardEl;
          const canScrollVertically = Boolean(card && card.scrollHeight > card.clientHeight + 2);
          if (!canScrollVertically || e.ctrlKey || e.metaKey) {
            e.preventDefault();
          }
        }, { passive: false });

        this.modalEl.addEventListener('touchmove', (e) => {
          if (!this.isOpen) return;
          e.stopPropagation();
          const card = this.cardEl;
          const canScrollVertically = Boolean(card && card.scrollHeight > card.clientHeight + 2);
          if ((e.touches && e.touches.length >= 2) || !canScrollVertically) {
            if (e.cancelable !== false) e.preventDefault();
          }
        }, { passive: false });

        // 모달이 열려 있는 동안에만 캡처 단계에서 뒷배경 칠판 단축키·스페이스 패닝 간섭 100% 차단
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
            this.selectSlide(this.currentSlide + 1);
            return;
          }
          if (e.key === 'ArrowLeft') {
            e.preventDefault();
            e.stopImmediatePropagation();
            this.selectSlide(this.currentSlide - 1);
            return;
          }
          if (/^[1-5]$/.test(e.key)) {
            e.preventDefault();
            e.stopImmediatePropagation();
            this.selectSlide(parseInt(e.key, 10) - 1);
            return;
          }
          if (e.key === ' ' || e.code === 'Space') {
            e.preventDefault();
            e.stopImmediatePropagation();
            return;
          }
          e.stopImmediatePropagation();
        }, true);
      }
    }

    function initQuickUsageGuide() {
      const modalEl = document.getElementById('modalQuickGuide');
      if (!modalEl) return;
      const controller = new QuickUsageGuideController(modalEl);
      window.graphlyIntroTour = controller;

      const search = window.location.search || '';
      const forceOpenByQuery = /(?:^|[?&])(?:intro|guide)=1(?:&|$)/.test(search);
      if (forceOpenByQuery && !isSharedOrSpecialEntryUrl()) {
        controller.open(0);
      }
    }

    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', initQuickUsageGuide, { once: true });
    } else {
      initQuickUsageGuide();
    }
  } catch (err) {
    console.warn('[Graphly Quick Usage Guide skipped safely]:', err);
  }
})();
