/**
 * Graph Master Web - Google Auth, Cloud Hub, Subscription Quota, Custom Presets, .graphly File & Smart Viewer (app-cloud.js)
 */
{
  const _desc = Object.getOwnPropertyDescriptors(class {
    // ============================================================================
    // ☁️ [클라우드 보관함 · 수업 슬라이드(PPT) · 기출 게시판 & 통합 공유 엔진]
    // ============================================================================
    _escapeHtmlStr(val) {
      return String(val == null ? '' : val)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
    }

    _escapeCloudHtml(val) {
      return this._escapeHtmlStr(val);
    }

    _sanitizeCustomGraphSvgThumb(rawSvg) {
      const fallbackSvg = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 17c3-8 6-8 9 0s6 8 9-10"/></svg>';
      if (!rawSvg || typeof rawSvg !== 'string') return fallbackSvg;
      const trimmed = rawSvg.trim();
      if (!trimmed.startsWith('<svg') || !trimmed.endsWith('</svg>')) return fallbackSvg;
      if (/<script|<foreignobject|<iframe|<object|<embed|<img|javascript:|data:text\/html|\bon[a-z]+\s*=|\bhref\s*=|\bxlink:href\s*=/i.test(trimmed)) {
        return fallbackSvg;
      }
      return trimmed;
    }

    async _getFirebaseIdTokenForRest(waitForAuthInit = true, forceRefresh = false) {
      if (typeof window !== 'undefined' && window.location && !/^https?:$/i.test(window.location.protocol)) {
        return '';
      }
      if (typeof this._ensureFirebaseInitialized === 'function') {
        this._ensureFirebaseInitialized();
      }
      const refreshDedup = (u) => {
        if (!this._inflightIdTokenRefresh || this._inflightIdTokenRefresh.uid !== u.uid) {
          const p = u.getIdToken(true).then((freshTok) => {
            if (freshTok) {
              this._lastProactiveTokenRefreshAt = Date.now();
            }
            return freshTok;
          }).finally(() => {
            if (this._inflightIdTokenRefresh && this._inflightIdTokenRefresh.p === p) {
              this._inflightIdTokenRefresh = null;
            }
          });
          this._inflightIdTokenRefresh = { uid: u.uid, p };
        }
        return this._inflightIdTokenRefresh.p;
      };
      const resolveToken = async (u) => {
        try {
          let tok = forceRefresh ? await refreshDedup(u) : await u.getIdToken(false);
          if (tok) {
            let expMs = 0;
            let isClaimVerified = false;
            try {
              const seg = (tok.split('.')[1] || '').replace(/-/g, '+').replace(/_/g, '/');
              const padded = seg + '='.repeat((4 - (seg.length % 4)) % 4);
              const claims = JSON.parse(atob(padded));
              expMs = (Number(claims && claims.exp) || 0) * 1000;
              const isGoogle = Boolean(claims && claims.firebase && claims.firebase.sign_in_provider === 'google.com');
              isClaimVerified = Boolean((claims && claims.email_verified === true) || isGoogle);
            } catch (_) { }
            if (u.emailVerified && isClaimVerified) {
              this._verifiedJwtSyncedUid = u.uid;
            }
            const nowMs = Date.now();
            const cooldownOk = !this._lastProactiveTokenRefreshAt || (nowMs - this._lastProactiveTokenRefreshAt >= 60000);
            const needsProactiveRefresh = !forceRefresh && expMs > 0 && (expMs - nowMs < 300000) && cooldownOk;
            const needsVerifiedClaimSync = Boolean(u.emailVerified && this._verifiedJwtSyncedUid !== u.uid);
            if (needsProactiveRefresh || needsVerifiedClaimSync) {
              try {
                const fresh = await refreshDedup(u);
                if (fresh) {
                  tok = fresh;
                  if (u.emailVerified) this._verifiedJwtSyncedUid = u.uid;
                }
              } catch (_) {
                this._lastProactiveTokenRefreshAt = nowMs;
              }
            }
          }
          return tok || '';
        } catch (e) {
          if (typeof navigator !== 'undefined' && navigator.onLine === false) {
            return '';
          }
          try {
            await new Promise((r) => setTimeout(r, 350));
            const rescued = await refreshDedup(u);
            if (rescued && u.emailVerified) this._verifiedJwtSyncedUid = u.uid;
            return rescued || '';
          } catch (_) {
            return '';
          }
        }
      };
      if (this._fbAuth && this._fbAuth.currentUser && typeof this._fbAuth.currentUser.getIdToken === 'function') {
        return await resolveToken(this._fbAuth.currentUser);
      }
      if (waitForAuthInit && this.cloudUser && !this._fbAuthInitialResolved && this._fbAuthReadyPromise) {
        try {
          await Promise.race([
            this._fbAuthReadyPromise,
            new Promise((resolve) => setTimeout(resolve, 2500))
          ]);
        } catch (e) { }
        if (this._fbAuth && this._fbAuth.currentUser && typeof this._fbAuth.currentUser.getIdToken === 'function') {
          return await resolveToken(this._fbAuth.currentUser);
        }
      }
      return '';
    }

    async _buildFirestoreRestHeaders(includeJsonContentType = false, waitForAuthInit = true, forceRefresh = false) {
      const headers = {};
      if (includeJsonContentType) {
        headers['Content-Type'] = 'application/json';
      }
      const idToken = await this._getFirebaseIdTokenForRest(waitForAuthInit, forceRefresh);
      if (idToken) {
        headers['Authorization'] = 'Bearer ' + idToken;
      }
      return headers;
    }

    _detectInAppBrowserInfo() {
      const ua = (typeof navigator !== 'undefined' && navigator.userAgent) ? String(navigator.userAgent) : '';
      if (!ua) return { isInApp: false, appName: '', isAndroid: false, isIOS: false, isKakao: false };
      const isAndroid = /Android/i.test(ua);
      const isIOS = /iPhone|iPad|iPod/i.test(ua) || (/Macintosh/i.test(ua) && typeof navigator !== 'undefined' && navigator.maxTouchPoints > 1);
      const isKakaoTalk = /KAKAOTALK/i.test(ua);
      const isKakaoWork = /KAKAOWORK/i.test(ua);
      const isNaver = /NAVER\(inapp/i.test(ua);
      const isBand = /\bBAND\//i.test(ua);
      const isInstagram = /Instagram/i.test(ua);
      const isFacebook = /FBAN|FBAV|FB_IAB/i.test(ua);
      const isLine = /\bLine\//i.test(ua);
      const isEverytime = /everytimeApp/i.test(ua);
      const isDaum = /DaumApps|DaumCafe/i.test(ua);
      const isAndroidWv = Boolean(isAndroid && /;\s*wv\b/i.test(ua));
      const isInApp = Boolean(isKakaoTalk || isKakaoWork || isNaver || isBand || isInstagram || isFacebook || isLine || isEverytime || isDaum || isAndroidWv);
      const appName = isKakaoTalk ? '카카오톡'
        : isKakaoWork ? '카카오워크'
          : isNaver ? '네이버 앱'
            : isBand ? '네이버 밴드'
              : isInstagram ? '인스타그램'
                : isFacebook ? '페이스북'
                  : isLine ? '라인'
                    : isEverytime ? '에브리타임'
                      : isDaum ? '다음 앱'
                        : '인앱';
      return { isInApp, appName, isAndroid, isIOS, isKakao: isKakaoTalk };
    }

    _captureInkColorPrefsBackup() {
      return {
        currentInkColor: this.currentInkColor || '',
        savedPenColor: this.savedPenColor || '',
        savedHighlighterColor: this.savedHighlighterColor || '',
        inkPenStyle: this.inkPenStyle || 'ballpen',
        activeInkTool: this.activeInkTool || 'pen',
        isPenDashed: Boolean(this.isPenDashed),
        quickShapeMode: this.quickShapeMode || null,
        currentInkSize: (typeof this.currentInkSize === 'number' && this.currentInkSize > 0) ? this.currentInkSize : 3.0,
        currentHighlighterSize: (typeof this.currentHighlighterSize === 'number' && this.currentHighlighterSize > 0) ? this.currentHighlighterSize : 16,
        preferredInkUiMode: this.preferredInkUiMode || 'bar',
        pillModules: this.pillModules ? { ...this.pillModules } : null,
        pillRemotePos: (this.pillRemotePos && typeof this._sanitizePillRemotePos === 'function')
          ? this._sanitizePillRemotePos(this.pillRemotePos)
          : (this.pillRemotePos ? { ...this.pillRemotePos } : null),
        inkDockPosition: this.inkDockPosition || 'bottom',
        isDrawerCollapsed: this.isDrawerCollapsed !== false,
        activeDrawerPanel: this.activeDrawerPanel || 'panelPresets',
        showGuides: Boolean(this.showGuides),
        isDropLineMode: Boolean(this.isDropLineMode),
        preDropLineInkTool: this._preDropLineInkTool || null,
        isTextToolMode: Boolean(this.isTextToolMode),
        isGraphSnapMode: Boolean(this.isGraphSnapMode),
        isPdfToGraphCropMode: Boolean(this.isPdfToGraphCropMode),
        isPdfCropChoiceMenuOpen: Boolean(this._isPdfCropChoiceMenuOpen)
      };
    }

    _restoreInkColorPrefsBackup(inkBk) {
      if (!inkBk || typeof inkBk !== 'object') return;
      if (inkBk.savedPenColor) this.savedPenColor = inkBk.savedPenColor;
      if (inkBk.savedHighlighterColor) this.savedHighlighterColor = inkBk.savedHighlighterColor;
      if (inkBk.currentInkColor) this.currentInkColor = inkBk.currentInkColor;
      if (inkBk.inkPenStyle && ['ballpen', 'flat', 'fountain', 'brush'].includes(inkBk.inkPenStyle)) {
        this.inkPenStyle = inkBk.inkPenStyle;
        if (typeof document !== 'undefined') {
          document.querySelectorAll('[data-pen-style]').forEach(chip => {
            chip.classList.toggle('active', chip.dataset.penStyle === inkBk.inkPenStyle);
          });
        }
      }
      if (inkBk.preferredInkUiMode === 'pill' || inkBk.preferredInkUiMode === 'bar') {
        this.preferredInkUiMode = inkBk.preferredInkUiMode;
      }
      if (inkBk.pillModules && typeof inkBk.pillModules === 'object') {
        this.pillModules = { ...(this.pillModules || {}), ...inkBk.pillModules };
      }
      if (inkBk.pillRemotePos && typeof inkBk.pillRemotePos === 'object') {
        this.pillRemotePos = (typeof this._sanitizePillRemotePos === 'function')
          ? this._sanitizePillRemotePos(inkBk.pillRemotePos)
          : { ...inkBk.pillRemotePos };
      }
      if (inkBk.inkDockPosition && ['left', 'bottom', 'right'].includes(inkBk.inkDockPosition)) {
        this.inkDockPosition = inkBk.inkDockPosition;
        if (typeof document !== 'undefined') {
          const inkBarEl = document.getElementById('inkFloatingToolbar');
          if (inkBarEl) inkBarEl.dataset.dockPos = inkBk.inkDockPosition;
        }
      }
      if (inkBk.activeInkTool) {
        this.activeInkTool = inkBk.activeInkTool;
      }
      if (typeof inkBk.isPenDashed === 'boolean') {
        this.isPenDashed = Boolean(inkBk.isPenDashed && this.activeInkTool === 'pen');
      }
      if (inkBk.quickShapeMode !== undefined) {
        const qm = inkBk.quickShapeMode;
        this.quickShapeMode = (
          (this.activeInkTool === 'pen' || this.activeInkTool === 'highlighter') &&
          (qm === 'line' || qm === 'arc' || qm === 'rect' || qm === 'circle' || qm === 'triangle')
        ) ? qm : null;
      }
      if (typeof document !== 'undefined') {
        const toolNow = this.activeInkTool || 'pen';
        const btnSelect = document.getElementById('btnInkSelect');
        const btnPen = document.getElementById('btnInkPen');
        const btnHighlighter = document.getElementById('btnInkHighlighter');
        const btnEraser = document.getElementById('btnInkEraser');
        const btnLasso = document.getElementById('btnInkLasso');
        const btnLaser = document.getElementById('btnInkLaser');
        const btnSticker = document.getElementById('btnInkSticker');
        if (btnSelect) btnSelect.classList.toggle('active', toolNow === 'select');
        if (btnPen) btnPen.classList.toggle('active', Boolean(toolNow === 'pen' && !this.quickShapeMode));
        if (btnHighlighter) btnHighlighter.classList.toggle('active', toolNow === 'highlighter');
        if (btnEraser) btnEraser.classList.toggle('active', toolNow === 'eraser');
        if (btnLasso) btnLasso.classList.toggle('active', toolNow === 'lasso');
        if (btnLaser) btnLaser.classList.toggle('active', toolNow === 'laser');
        if (btnSticker) btnSticker.classList.toggle('active', toolNow === 'sticker');
        if (document.body) {
          document.body.classList.toggle('ink-select-tool-active', Boolean(this.isInkMode && toolNow === 'select'));
          document.body.classList.toggle('ink-laser-tool-active', Boolean(this.isInkMode && toolNow === 'laser'));
          document.body.classList.toggle('ink-sticker-tool-active', Boolean(this.isInkMode && toolNow === 'sticker'));
          document.body.classList.toggle('ink-lasso-tool-active', Boolean(this.isInkMode && toolNow === 'lasso'));
        }
      }
      if (typeof this.syncPenDashUI === 'function') {
        try { this.syncPenDashUI(); } catch (_) { }
      }
      if (typeof this.syncQuickShapeUI === 'function') {
        try { this.syncQuickShapeUI(); } catch (_) { }
      }
      if (typeof inkBk.currentInkSize === 'number' && inkBk.currentInkSize > 0) {
        const clampedInk = Math.max(1.0, Math.min(24.0, parseFloat(Number(inkBk.currentInkSize).toFixed(1))));
        this.currentInkSize = clampedInk;
        if (typeof document !== 'undefined') {
          const lblVal = document.getElementById('lblCurrentInkSize');
          if (lblVal) lblVal.textContent = clampedInk.toFixed(1);
          const lblFlyout = document.getElementById('lblFlyoutSizeVal');
          if (lblFlyout) lblFlyout.textContent = `${clampedInk} pt`;
          const slider = document.getElementById('sliderInkSize');
          if (slider) slider.value = clampedInk;
          const previewDot = document.getElementById('inkSizePreviewDot');
          if (previewDot) {
            const dotPx = Math.min(30, Math.max(3, clampedInk * 2.2));
            previewDot.style.width = `${dotPx}px`;
            previewDot.style.height = `${dotPx}px`;
          }
          const tbDot = document.getElementById('inkSizeToolbarDot');
          if (tbDot) {
            const tbPx = Math.min(10, Math.max(3, clampedInk * 1.1));
            tbDot.style.width = `${tbPx}px`;
            tbDot.style.height = `${tbPx}px`;
          }
          document.querySelectorAll('.ink-size-btn').forEach(btn => {
            const btnSize = parseFloat(btn.dataset.size);
            btn.classList.toggle('active', Math.abs(btnSize - clampedInk) < 0.2);
          });
        }
      }
      if (typeof inkBk.currentHighlighterSize === 'number' && inkBk.currentHighlighterSize > 0) {
        const clampedHl = Math.max(6, Math.min(44, Math.round(Number(inkBk.currentHighlighterSize) || 16)));
        this.currentHighlighterSize = clampedHl;
        if (typeof document !== 'undefined') {
          const lblHl = document.getElementById('lblCurrentHighlighterSize');
          if (lblHl) lblHl.textContent = String(clampedHl);
          const sliderHl = document.getElementById('sliderHighlighterSize');
          if (sliderHl) sliderHl.value = clampedHl;
          const hlGlow = document.getElementById('stylusHighlighterGlow');
          if (hlGlow) {
            hlGlow.setAttribute('r', String(Math.max(4, Math.min(15, +(clampedHl * 0.42).toFixed(1)))));
          }
        }
      }
      if (typeof this.updateInkPaletteUI === 'function') {
        try { this.updateInkPaletteUI(); } catch (_) { }
      }
      if (this.currentInkColor && typeof this._applyCurrentToolColorUI === 'function') {
        try { this._applyCurrentToolColorUI(this.currentInkColor); } catch (_) { }
      }
      if (typeof this.syncQuickPillRemoteUI === 'function') {
        try { this.syncQuickPillRemoteUI(); } catch (_) { }
      }
      if (typeof this._applyPillRemotePositionToDom === 'function') {
        try { this._applyPillRemotePositionToDom(); } catch (_) { }
      }
      if (typeof inkBk.showGuides === 'boolean') {
        this.showGuides = inkBk.showGuides;
        if (typeof document !== 'undefined') {
          const chkG = document.getElementById('chkGuides');
          if (chkG) chkG.checked = this.showGuides;
          const btnGrid = document.getElementById('btnQuickGrid');
          if (btnGrid) btnGrid.classList.toggle('active', this.showGuides);
        }
      }
      if (typeof inkBk.isDropLineMode === 'boolean') {
        this.isDropLineMode = inkBk.isDropLineMode;
        this._preDropLineInkTool = inkBk.preDropLineInkTool || null;
        this.dropLineHoverCandidate = null;
        this._isAimingDropLine = false;
        if (typeof document !== 'undefined') {
          const btnDl = document.getElementById('btnQuickDropLine');
          if (btnDl) btnDl.classList.toggle('active', this.isDropLineMode);
          const cEl = this.canvas && this.canvas.parentElement;
          if (cEl) cEl.classList.toggle('drop-line-active', this.isDropLineMode);
        }
      }
      if (typeof inkBk.isTextToolMode === 'boolean') {
        this.isTextToolMode = inkBk.isTextToolMode;
        if (typeof document !== 'undefined') {
          const btnTxt = document.getElementById('btnQuickText');
          if (btnTxt) btnTxt.classList.toggle('active', this.isTextToolMode);
          const cEl = this.canvas && this.canvas.parentElement;
          if (cEl) cEl.classList.toggle('text-tool-active', this.isTextToolMode);
        }
      }
      if (
        typeof inkBk.isGraphSnapMode === 'boolean' ||
        typeof inkBk.isPdfToGraphCropMode === 'boolean' ||
        typeof inkBk.isPdfCropChoiceMenuOpen === 'boolean'
      ) {
        if (typeof inkBk.isGraphSnapMode === 'boolean') this.isGraphSnapMode = inkBk.isGraphSnapMode;
        if (typeof inkBk.isPdfToGraphCropMode === 'boolean') this.isPdfToGraphCropMode = inkBk.isPdfToGraphCropMode;
        if (typeof inkBk.isPdfCropChoiceMenuOpen === 'boolean') this._isPdfCropChoiceMenuOpen = inkBk.isPdfCropChoiceMenuOpen;
        this.isGraphSnapDragging = false;
        this.isPdfToGraphCropDragging = false;
        this._activeSnapDragRect = null;
        if (typeof document !== 'undefined') {
          const dragBox = document.getElementById('graphSnapDragBox');
          if (dragBox) dragBox.style.display = 'none';
          const hasSnapCross = Boolean(this.isGraphSnapMode || this.isPdfToGraphCropMode);
          if (document.body) document.body.classList.toggle('graph-snap-crosshair', hasSnapCross);
          if (this.canvas && this.canvas.classList) this.canvas.classList.toggle('graph-snap-crosshair', hasSnapCross);
        }
        if (typeof this.syncGraphSnapBarUI === 'function') {
          try { this.syncGraphSnapBarUI(); } catch (_) { }
        }
      }
      if (typeof inkBk.isDrawerCollapsed === 'boolean' && typeof document !== 'undefined') {
        const viewerOpenNow = Boolean(
          (typeof this._isSmartNoteViewerOverlayOpen === 'function' && this._isSmartNoteViewerOverlayOpen()) ||
          this.isStudentAudioVideoOnlyMode ||
          this._isCapturingExportSnapshots
        );
        const railDrawerEl = document.getElementById('railDrawer');
        const sidebarRailEl = document.getElementById('sidebarRail');
        if (inkBk.isDrawerCollapsed) {
          this.isDrawerCollapsed = true;
          if (inkBk.activeDrawerPanel) this.activeDrawerPanel = inkBk.activeDrawerPanel;
          if (railDrawerEl) railDrawerEl.classList.remove('open');
          if (sidebarRailEl) sidebarRailEl.classList.add('drawer-collapsed');
          const iconToggle = document.getElementById('iconToggleDrawer');
          if (iconToggle) iconToggle.textContent = '▶';
          document.querySelectorAll('.rail-btn[data-panel]').forEach(b => b.classList.remove('active'));
        } else if (!viewerOpenNow && typeof this.openDrawer === 'function') {
          if (railDrawerEl) railDrawerEl.classList.remove('open');
          this.openDrawer(inkBk.activeDrawerPanel || this.activeDrawerPanel || 'panelPresets');
        }
      }
      if (typeof this.updateInkCursor === 'function') {
        try { this.updateInkCursor(); } catch (_) { }
      }
    }

    _dataUrlToBlobSync(dataUrl, fallbackMime = 'application/octet-stream') {
      try {
        const str = String(dataUrl || '');
        const commaIdx = str.indexOf(',');
        if (commaIdx < 0) return null;
        const header = str.slice(0, commaIdx);
        const body = str.slice(commaIdx + 1);
        const mimeMatch = header.match(/data:([^;]+)/i);
        const mime = (mimeMatch && mimeMatch[1]) ? mimeMatch[1] : fallbackMime;
        const bin = atob(body);
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) {
          bytes[i] = bin.charCodeAt(i);
        }
        return new Blob([bytes], { type: mime });
      } catch (_) {
        return null;
      }
    }

    async _deliverBlobDownloadSafe(blob, fileName, mimeType = '') {
      if (!blob) return { ok: false };
      const env = (typeof this._detectInAppBrowserInfo === 'function') ? this._detectInAppBrowserInfo() : null;
      if (!(env && env.isInApp && env.isIOS)) {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = fileName;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(() => URL.revokeObjectURL(url), 60000);
        return { ok: true, method: 'anchor' };
      }

      const buildShareableFile = () => {
        if (typeof File !== 'function' || typeof navigator === 'undefined' || typeof navigator.share !== 'function') {
          return null;
        }
        const primaryMime = mimeType || blob.type || 'application/octet-stream';
        const candidateMimes = primaryMime === 'application/octet-stream'
          ? ['application/octet-stream', 'text/plain']
          : [primaryMime];
        for (const m of candidateMimes) {
          try {
            const f = new File([blob], fileName, { type: m });
            if (typeof navigator.canShare !== 'function' || navigator.canShare({ files: [f] })) {
              return f;
            }
          } catch (_) { }
        }
        return null;
      };

      const shareFile = buildShareableFile();
      if (shareFile) {
        try {
          await navigator.share({ files: [shareFile], title: fileName });
          return { ok: true, method: 'share' };
        } catch (err) {
          if (err && err.name === 'AbortError') {
            return { ok: false, canceled: true };
          }
          if (err && err.name === 'NotAllowedError' && typeof this.promptCloudConfirmDialog === 'function') {
            const retryOk = await this.promptCloudConfirmDialog({
              title: '파일 저장 준비 완료',
              descHtml: '파일 생성이 완료되었습니다.<br>아래 <b>[파일 저장하기]</b>를 눌러 기기에 저장하거나 전송해 주세요.',
              confirmLabel: '파일 저장하기',
              cancelLabel: '취소',
              isDanger: false
            });
            if (!retryOk) {
              return { ok: false, canceled: true };
            }
            try {
              await navigator.share({ files: [shareFile], title: fileName });
              return { ok: true, method: 'share_retry' };
            } catch (err2) {
              if (err2 && err2.name === 'AbortError') {
                return { ok: false, canceled: true };
              }
            }
          }
        }
      }

      const appLabel = (env && env.appName) ? env.appName : '인앱';
      if (typeof this.showImportantAlertModal === 'function') {
        this.showImportantAlertModal({
          title: '외부 브라우저 저장 안내',
          descHtml: `현재 <b>${appLabel} 내부 브라우저</b>에서는 파일 직접 저장이 제한됩니다.<br>작성하신 내용은 기기에 자동 보호되어 있으니 <b>[공유 링크]</b>를 이용하시거나 <b>Safari로 열기</b> 후 저장해 주세요.`,
          isDanger: false
        });
      } else if (typeof this.showToast === 'function') {
        this.showToast(`⚠️ ${appLabel} 내부 브라우저에서는 파일 직접 저장이 제한됩니다. [공유 링크] 또는 Safari에서 저장해 주세요.`, { important: true });
      }
      return { ok: false, blockedInApp: true };
    }

    _syncModalVisualViewportKeyboard() {
      if (typeof window === 'undefined' || typeof document === 'undefined') return;
      const targets = [
        document.getElementById('modalCloudHub'),
        document.getElementById('modalPlaylistBuilder'),
        document.getElementById('modalShare')
      ];
      const vv = window.visualViewport;
      const activeEl = document.activeElement;
      const isTextEntryFocused = Boolean(
        activeEl &&
        (
          (activeEl.tagName === 'INPUT' && !['checkbox', 'radio', 'range', 'button', 'file', 'color', 'hidden'].includes(String(activeEl.type || '').toLowerCase())) ||
          activeEl.tagName === 'TEXTAREA' ||
          activeEl.isContentEditable
        )
      );
      const scale = (vv && Number(vv.scale) > 0) ? Number(vv.scale) : 1;
      const layoutH = window.innerHeight || document.documentElement.clientHeight || 0;
      const scaledVvH = vv ? (vv.height * scale) : layoutH;
      const kbDeltaPx = layoutH - scaledVvH;
      const isKbLikelyOpen = Boolean(vv && isTextEntryFocused && kbDeltaPx > 110);

      let iosTopGuardPx = 0;
      if (document.body && document.body.classList.contains('ios-top-guard-active')) {
        const rawVar = getComputedStyle(document.documentElement).getPropertyValue('--ios-top-safe-guard');
        iosTopGuardPx = Math.max(0, parseFloat(rawVar) || 36);
      }

      targets.forEach((modalEl) => {
        if (!modalEl) return;
        const isOpen = modalEl.classList.contains('show');
        const hasFocusInside = Boolean(isOpen && isKbLikelyOpen && activeEl && modalEl.contains(activeEl));
        if (!hasFocusInside) {
          if (modalEl.classList.contains('is-vv-kb-open')) {
            modalEl.classList.remove('is-vv-kb-open', 'is-vv-kb-tight');
            modalEl.style.removeProperty('--vv-modal-top');
            modalEl.style.removeProperty('--vv-modal-height');
          }
          return;
        }
        const vvTop = Math.max(0, Number(vv.offsetTop) || 0);
        const effTop = Math.max(vvTop, iosTopGuardPx);
        const effHeight = Math.max(210, Math.round(vvTop + vv.height - effTop));
        modalEl.style.setProperty('--vv-modal-top', `${Math.round(effTop)}px`);
        modalEl.style.setProperty('--vv-modal-height', `${effHeight}px`);
        modalEl.classList.add('is-vv-kb-open');
        modalEl.classList.toggle('is-vv-kb-tight', effHeight < 430);
        if (typeof activeEl.scrollIntoView === 'function' && (
          (activeEl.classList && activeEl.classList.contains('cloud-item-rename-input')) ||
          modalEl.id === 'modalShare'
        )) {
          try { activeEl.scrollIntoView({ block: 'nearest' }); } catch (_) { }
        }
      });
      if (this._activeCloudSharePopoverItemId && typeof this._positionCloudShareOptionPopover === 'function') {
        this._positionCloudShareOptionPopover();
      }
    }

    _initModalVisualViewportKeyboardSync() {
      if (this._modalVvKeyboardSyncBound || typeof window === 'undefined' || typeof document === 'undefined') return;
      this._modalVvKeyboardSyncBound = true;
      const scheduleSync = () => {
        this._syncModalVisualViewportKeyboard();
        if (this._modalVvKbTimer1) clearTimeout(this._modalVvKbTimer1);
        if (this._modalVvKbTimer2) clearTimeout(this._modalVvKbTimer2);
        this._modalVvKbTimer1 = setTimeout(() => {
          this._modalVvKbTimer1 = null;
          this._syncModalVisualViewportKeyboard();
        }, 70);
        this._modalVvKbTimer2 = setTimeout(() => {
          this._modalVvKbTimer2 = null;
          this._syncModalVisualViewportKeyboard();
        }, 280);
      };
      if (window.visualViewport) {
        window.visualViewport.addEventListener('resize', scheduleSync, { passive: true });
        window.visualViewport.addEventListener('scroll', scheduleSync, { passive: true });
      }
      document.addEventListener('focusin', (e) => {
        const t = e && e.target;
        if (t && t.closest && (t.closest('#modalCloudHub') || t.closest('#modalPlaylistBuilder') || t.closest('#modalShare'))) {
          scheduleSync();
        }
      }, { passive: true });
      document.addEventListener('focusout', () => {
        scheduleSync();
      }, { passive: true });
    }

    _setAccountAuthInlineStatus(msg, isError = false) {
      const lblSettingsAcct = document.getElementById('lblSettingsAccountStatus');
      if (lblSettingsAcct && !this.cloudUser) {
        if (!msg) {
          lblSettingsAcct.style.display = 'none';
          lblSettingsAcct.textContent = '';
          return;
        }
        lblSettingsAcct.classList.remove('has-sub-expiry');
        lblSettingsAcct.style.display = 'flex';
        lblSettingsAcct.style.color = isError ? '#dc2626' : '#475569';
        lblSettingsAcct.style.fontSize = '11px';
        lblSettingsAcct.style.fontWeight = '600';
        lblSettingsAcct.textContent = msg;
      }
    }

    _beginExplicitAuthFlow() {
      const authSeq = (this._explicitAuthSeq = (this._explicitAuthSeq || 0) + 1);
      this._isExplicitAuthFlowInProgress = true;
      return authSeq;
    }

    _endExplicitAuthFlow(authSeq) {
      if (this._explicitAuthSeq !== authSeq) return;
      this._isExplicitAuthFlowInProgress = false;
      if (this._standaloneSpoofActive) {
        this._standaloneSpoofActive = false;
        try {
          if (this._origStandaloneDesc) {
            Object.defineProperty(window.navigator, 'standalone', this._origStandaloneDesc);
          } else if (typeof window !== 'undefined' && window.navigator) {
            delete window.navigator.standalone;
          }
        } catch (e) { }
      }
    }

    _initWebAnalyticsIfEligible() {
      try {
        if (this._webAnalyticsBooted || typeof window === 'undefined' || typeof document === 'undefined') return;
        if (window.__graphlyGa4Booted) {
          this._webAnalyticsBooted = true;
          return;
        }
        if (
          window.__GRAPHLY_DESKTOP__ ||
          (typeof this._isIsolatedScreenAnnotateWindow === 'function' && this._isIsolatedScreenAnnotateWindow())
        ) {
          return;
        }
        const loc = window.location;
        if (!loc || !/^https?:$/i.test(String(loc.protocol || ''))) return;

        const host = String(loc.hostname || '').trim().toLowerCase();
        const rawPath = String(loc.pathname || '/');
        const rawSearch = String(loc.search || '');
        const isGaTest = /(?:^|[?&])ga_test=1(?:&|$)/.test(rawSearch);
        const isProdHost = (host === 'graphly.net' || host === 'www.graphly.net');
        const isStagePath = /^\/stage(?:\/|$)/i.test(rawPath);
        const isProPath = /^\/pro(?:\/|$)/i.test(rawPath);
        if (isProPath) return;
        if (!isGaTest && (!isProdHost || isStagePath)) return;

        const measurementId = String((this._firebaseConfig && this._firebaseConfig.measurementId) || '').trim();
        if (!/^G-[A-Z0-9]+$/i.test(measurementId)) return;

        this._webAnalyticsBooted = true;
        this._webAnalyticsEligible = true;
        this._webAnalyticsDebugMode = Boolean(isGaTest);
        window.__graphlyGa4Booted = true;

        const isSharedEntry = Boolean(
          typeof this._isSharedUrlViewActive === 'function' && this._isSharedUrlViewActive()
        );
        this._isSharedEntryAnalyticsSession = isSharedEntry;
        const originSnap = String(loc.origin || 'https://graphly.net');
        let safeQuery = '';
        if (rawSearch) {
          try {
            const srcParams = new URLSearchParams(rawSearch);
            const keptParams = new URLSearchParams();
            ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content', 'ref', 'gclid'].forEach((k) => {
              if (!srcParams.has(k)) return;
              const val = String(srcParams.get(k) || '').trim();
              if (val) keptParams.set(k, val.slice(0, 120));
            });
            const qs = keptParams.toString();
            if (qs) safeQuery = `?${qs}`;
          } catch (_) { }
        }
        const basePrefix = isStagePath ? '/stage' : '';
        const normPath = isSharedEntry ? `${basePrefix}/shared-viewer` : `${basePrefix}/`;
        const normLocation = `${originSnap}${normPath}${safeQuery}`;
        const baseDocTitle = String(document.title || 'Graphly.net').trim() || 'Graphly.net';
        const normTitle = isSharedEntry
          ? (isStagePath ? '[STAGE] Graphly - 공유 노트 뷰어' : 'Graphly - 공유 노트 뷰어')
          : baseDocTitle;

        if (!this._webAnalyticsDesktopDlBound) {
          this._webAnalyticsDesktopDlBound = true;
          document.addEventListener('click', (ev) => {
            try {
              const t = ev && ev.target;
              const anchor = (t && typeof t.closest === 'function')
                ? t.closest('a[href*="Setup_Windows_x64.exe"]')
                : null;
              if (!anchor) return;
              this._trackWebAnalyticsEvent('download_desktop', {
                link_id: String(anchor.id || anchor.className || 'desktop_setup').slice(0, 80)
              });
            } catch (_) { }
          }, { passive: true });
        }

        const bootGtag = () => {
          try {
            if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
            const mountTarget = document.head || document.body;
            if (!mountTarget) return;
            window.dataLayer = window.dataLayer || [];
            if (typeof window.gtag !== 'function') {
              window.gtag = function () { window.dataLayer.push(arguments); };
            }
            window.gtag('js', new Date());
            const cfg = {
              page_path: normPath,
              page_location: normLocation,
              page_title: normTitle
            };
            if (isGaTest) {
              cfg.debug_mode = true;
            }
            window.gtag('config', measurementId, cfg);
            this._webAnalyticsConfigSent = true;
            if (Array.isArray(this._webAnalyticsPendingEvents) && this._webAnalyticsPendingEvents.length > 0) {
              const queued = this._webAnalyticsPendingEvents.splice(0);
              for (let qi = 0; qi < queued.length; qi++) {
                const qItem = queued[qi];
                if (qItem && qItem.name) {
                  window.gtag('event', qItem.name, qItem.params || {});
                }
              }
            }

            const scriptEl = document.createElement('script');
            scriptEl.async = true;
            scriptEl.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(measurementId)}`;
            scriptEl.onerror = () => { };
            mountTarget.appendChild(scriptEl);
          } catch (_) { }
        };

        if (document.readyState === 'complete') {
          setTimeout(bootGtag, 1200);
        } else {
          window.addEventListener('load', () => {
            setTimeout(bootGtag, 1200);
          }, { once: true });
        }
      } catch (_) { }
    }

    _trackWebAnalyticsEvent(eventName, params = null) {
      try {
        if (!this._webAnalyticsEligible || typeof window === 'undefined') return;
        const cleanName = String(eventName || '').trim();
        if (!cleanName) return;
        const payload = (params && typeof params === 'object') ? { ...params } : {};
        if (this._webAnalyticsDebugMode && payload.debug_mode === undefined) {
          payload.debug_mode = true;
        }
        if (this._webAnalyticsConfigSent && typeof window.gtag === 'function') {
          if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
          window.gtag('event', cleanName, payload);
        } else {
          if (!Array.isArray(this._webAnalyticsPendingEvents)) {
            this._webAnalyticsPendingEvents = [];
          }
          if (this._webAnalyticsPendingEvents.length < 30) {
            this._webAnalyticsPendingEvents.push({ name: cleanName, params: payload });
          }
        }
      } catch (_) { }
    }

    _maybeTrackNewUserSignUp(user, method = 'google', additionalUserInfo = null) {
      try {
        if (!this._webAnalyticsEligible || !user) return;
        const cleanMethod = (method === 'google') ? 'google' : 'email';
        let isNew = false;
        if (additionalUserInfo && typeof additionalUserInfo.isNewUser === 'boolean') {
          isNew = additionalUserInfo.isNewUser;
        } else if (user.metadata && user.metadata.creationTime) {
          const creationMs = Date.parse(user.metadata.creationTime);
          const lastSignInMs = user.metadata.lastSignInTime ? Date.parse(user.metadata.lastSignInTime) : creationMs;
          if (Number.isFinite(creationMs) && creationMs > 0) {
            const ageMs = Date.now() - creationMs;
            if (cleanMethod === 'google') {
              if (Number.isFinite(lastSignInMs) && Math.abs(lastSignInMs - creationMs) <= 15000 && ageMs >= -60000 && ageMs <= 5 * 60 * 1000) {
                isNew = true;
              }
            } else if (ageMs >= -60000 && ageMs <= 24 * 60 * 60 * 1000) {
              isNew = true;
            }
          }
        }
        if (!isNew) return;
        const normEmail = String(user.email || '').trim().toLowerCase();
        const canonicalUid = (typeof this._getCanonicalUidForEmail === 'function')
          ? this._getCanonicalUidForEmail(normEmail, user.uid || '', cleanMethod)
          : String(user.uid || normEmail || '').trim();
        if (!canonicalUid) return;
        if (!this._trackedSignUpUids) this._trackedSignUpUids = new Set();
        if (this._trackedSignUpUids.has(canonicalUid)) return;
        const storageKey = `graphly_ga_signup_v1_${canonicalUid}`;
        try {
          if (typeof localStorage !== 'undefined' && localStorage.getItem(storageKey)) {
            this._trackedSignUpUids.add(canonicalUid);
            return;
          }
          if (typeof localStorage !== 'undefined') {
            localStorage.setItem(storageKey, '1');
          }
        } catch (_) { }
        this._trackedSignUpUids.add(canonicalUid);
        this._trackWebAnalyticsEvent('sign_up', { method: cleanMethod });
      } catch (_) { }
    }

    _maybeTrackFirstBoardCreated(source = 'workspace_edit') {
      try {
        if (this._gaBoardCreatedInSession || !this._webAnalyticsEligible) return;
        if (
          this._isLoadingSavedWorkspacePackage ||
          this._isSharedEntryAnalyticsSession ||
          this._isSharedEditDerivedSession ||
          this._isPureSharedViewerSession ||
          (typeof this._isSharedUrlViewActive === 'function' && this._isSharedUrlViewActive()) ||
          (typeof this._isSmartNoteViewerOverlayOpen === 'function' && this._isSmartNoteViewerOverlayOpen()) ||
          this.isStudentAudioVideoOnlyMode ||
          (typeof this._isAutoBackupBypassedContext === 'function' && this._isAutoBackupBypassedContext())
        ) {
          return;
        }
        this._gaBoardCreatedInSession = true;
        this._trackWebAnalyticsEvent('create_board', {
          source: String(source || 'workspace_edit').slice(0, 40)
        });
      } catch (_) { }
    }

    initCloudHubAndPlaylist() {
      this._firebaseProjectId = 'graphly-net';
      this._firebaseConfig = {
        apiKey: "AIzaSyDW9F0xpg05IfG82L3H5nBMTXOs9XYtwpU",
        authDomain: "graphly-net.firebaseapp.com",
        projectId: "graphly-net",
        storageBucket: "graphly-net.firebasestorage.app",
        messagingSenderId: "934768067823",
        appId: "1:934768067823:web:c7601110f7d4878680071a",
        measurementId: "G-FRVVPNGN57"
      };
      this._initWebAnalyticsIfEligible();

      this._cloudIdAuthTab = 'login';
      this._explicitAuthSeq = 0;
      this._standaloneSpoofActive = false;
      this._origStandaloneDesc = null;
      this._isExplicitAuthFlowInProgress = false;
      this._lastSessionLockRegisteredAt = 0;
      this._pendingSessionLockWritePromise = null;
      this._pendingAuthRedirectReturn = false;
      this._restoringAuthRedirectWorkspace = Boolean(this._restoringAuthRedirectWorkspace);
      try {
        const redirTs = Number(sessionStorage.getItem('graphly_pending_auth_redirect_v1') || 0);
        if (redirTs > 0) {
          sessionStorage.removeItem('graphly_pending_auth_redirect_v1');
          if (Date.now() - redirTs < 10 * 60 * 1000) {
            this._pendingAuthRedirectReturn = true;
            this._restoringAuthRedirectWorkspace = true;
            setTimeout(() => {
              this._restoreWorkspaceAfterTossRedirect()
                .catch(() => false)
                .finally(() => {
                  this._restoringAuthRedirectWorkspace = false;
                });
            }, 80);
          }
        }
      } catch (_) { }
      this._fbAuthInitialResolved = false;
      this._fbAuthReadyPromise = new Promise((resolve) => {
        this._resolveFbAuthReady = resolve;
      });
      this.myLibraryCache = [];
      this._restoreActiveCloudUserSession();
      this._loadPromoBannerConfigForCurrentUser();
      if (this.cloudUser && this.cloudUser.uid) {
        this.syncUserProSubscriptionFromCloud();
        setTimeout(() => this.fetchMyLibraryFromCloud(), 500);
      }
      if (typeof this._idbCacheGet === 'function') {
        try {
          const curGuestId = localStorage.getItem('graphly_guest_device_id_v1');
          if (!curGuestId) {
            this._idbCacheGet('graphly_guest_device_id_v1').then((idbId) => {
              if (idbId && /^gdev_[a-f0-9]{24,64}$/.test(String(idbId))) {
                this._cachedGuestShareDeviceId = String(idbId);
                try { localStorage.setItem('graphly_guest_device_id_v1', String(idbId)); } catch (_) { }
              }
            }).catch(() => { });
          }
        } catch (e) { }
      }

      // 비동기로 Firebase SDK 초기화 및 OAuth 팝업 브리지 사전 예열 (판서/초기 로딩 블로킹 0%)
      this._applyFirebaseAuthUser = (user, forceAuthProvider = '', showWelcome = false) => {
        if (!user) return false;
        const savedProvider = forceAuthProvider || (this.cloudUser && this.cloudUser.authProvider) || localStorage.getItem('graphly_last_auth_provider') || '';
        const hasGoogle = Array.isArray(user.providerData) && user.providerData.some(p => p && p.providerId === 'google.com');
        const hasPassword = Array.isArray(user.providerData) && user.providerData.some(p => p && p.providerId === 'password');
        const isGoogleProvider = (forceAuthProvider === 'google')
          ? true
          : ((savedProvider === 'email' && hasPassword)
            ? false
            : (savedProvider === 'google' && hasGoogle ? true : (hasGoogle && !hasPassword)));
        if (!isGoogleProvider && !user.emailVerified) return false;
        const authProvider = isGoogleProvider ? 'google' : 'email';
        const normEmail = String(user.email || '').trim().toLowerCase();
        const canonicalUid = this._getCanonicalUidForEmail(normEmail, user.uid, authProvider);
        if (isGoogleProvider) {
          try { localStorage.setItem('graphly_last_auth_provider', 'google'); } catch (e) { }
        }
        this._applyLoggedInCloudUser({
          uid: canonicalUid,
          rawUid: String(user.uid || canonicalUid),
          authProvider: authProvider,
          providerLabel: isGoogleProvider ? 'Google 로그인' : '아이디 로그인',
          loginId: normEmail || user.uid,
          displayName: user.displayName || (normEmail ? normEmail.split('@')[0] : '사용자'),
          email: normEmail,
          emailVerified: true
        }, Boolean(showWelcome));
        return true;
      };

      this._prewarmFirebasePopupResolver = () => {
        try {
          if (
            this._fbAuth &&
            this._fbAuth._delegate &&
            this._fbAuth._delegate._popupRedirectResolver &&
            typeof this._fbAuth._delegate._popupRedirectResolver._initialize === 'function'
          ) {
            this._fbAuth._delegate._popupRedirectResolver._initialize(this._fbAuth._delegate).catch(() => { });
          }
        } catch (e) { }
      };

      const tryInitFirebase = () => {
        if (window.firebase && window.firebase.apps) {
          try {
            if (!window.firebase.apps.length) {
              window.firebase.initializeApp(this._firebaseConfig);
            }
            if (!this._fbAuth && window.firebase.auth) {
              this._fbAuth = window.firebase.auth();
            }
            if (!this._fbDb && window.firebase.firestore) {
              this._fbDb = window.firebase.firestore();
            }
            if (this._fbAuth && !this._fbAuthStateListenerBound) {
              this._fbAuthStateListenerBound = true;
              this._prewarmFirebasePopupResolver();
              if (typeof this._fbAuth.getRedirectResult === 'function') {
                this._fbAuth.getRedirectResult().then((redirectRes) => {
                  if (redirectRes && redirectRes.user) {
                    this._maybeTrackNewUserSignUp(redirectRes.user, 'google', redirectRes.additionalUserInfo);
                    const recentlyLocked = Boolean(this._lastSessionLockRegisteredAt && (Date.now() - this._lastSessionLockRegisteredAt < 5000));
                    this._applyFirebaseAuthUser(redirectRes.user, 'google', !recentlyLocked);
                  }
                }).catch(() => { });
              }
              this._fbAuth.onAuthStateChanged((user) => {
                this._fbAuthInitialResolved = true;
                if (this._resolveFbAuthReady) {
                  const fn = this._resolveFbAuthReady;
                  this._resolveFbAuthReady = null;
                  fn(user || null);
                }
                if (this._isExplicitAuthFlowInProgress) return;
                if (user) {
                  const savedProvider = (this.cloudUser && this.cloudUser.authProvider) || localStorage.getItem('graphly_last_auth_provider') || '';
                  const hasGoogle = Array.isArray(user.providerData) && user.providerData.some(p => p && p.providerId === 'google.com');
                  const hasPassword = Array.isArray(user.providerData) && user.providerData.some(p => p && p.providerId === 'password');
                  const isGoogleProvider = (savedProvider === 'email' && hasPassword)
                    ? false
                    : (savedProvider === 'google' && hasGoogle ? true : (hasGoogle && !hasPassword));
                  if (isGoogleProvider || user.emailVerified) {
                    const authProvider = isGoogleProvider ? 'google' : 'email';
                    const normEmail = String(user.email || '').trim().toLowerCase();
                    const canonicalUid = this._getCanonicalUidForEmail(normEmail, user.uid, authProvider);
                    const prevAuthUid = (this.cloudUser && this.cloudUser.uid) ? String(this.cloudUser.uid) : '';
                    const prevAuthEmail = String((this.cloudUser && (this.cloudUser.email || this.cloudUser.loginId)) || '').trim().toLowerCase();
                    const alreadySameUser = Boolean(prevAuthUid === canonicalUid);
                    if (
                      prevAuthUid &&
                      prevAuthUid !== 'guest' &&
                      !alreadySameUser &&
                      (!prevAuthEmail || !normEmail || prevAuthEmail !== normEmail) &&
                      typeof this._clearCachedPdfOriginForAccountSwitch === 'function'
                    ) {
                      this._clearCachedPdfOriginForAccountSwitch();
                    }
                    this.cloudUser = {
                      uid: canonicalUid,
                      rawUid: String(user.uid || canonicalUid),
                      authProvider: authProvider,
                      providerLabel: isGoogleProvider ? 'Google 로그인' : '아이디 로그인',
                      loginId: normEmail || user.uid,
                      displayName: user.displayName || (this.cloudUser && this.cloudUser.displayName) || (normEmail ? normEmail.split('@')[0] : '사용자'),
                      email: normEmail,
                      emailVerified: true,
                      isPro: Boolean(this.cloudUser && this.cloudUser.isPro)
                    };
                    this._persistActiveCloudUserSession();
                    const hadRedirectReturn = Boolean(this._pendingAuthRedirectReturn);
                    if (hadRedirectReturn && isGoogleProvider) {
                      this._maybeTrackNewUserSignUp(user, 'google');
                    }
                    if (this._pendingAuthRedirectReturn) {
                      this._pendingAuthRedirectReturn = false;
                      if (!this._lastSessionLockRegisteredAt || (Date.now() - this._lastSessionLockRegisteredAt >= 5000)) {
                        this._registerNewDeviceSessionLock(canonicalUid);
                      }
                    }
                    if (!alreadySameUser) {
                      this._loadMyLibraryCacheForCurrentUser();
                      this.syncCloudAuthUI();
                      this.syncUserProSubscriptionFromCloud();
                      this.fetchMyLibraryFromCloud();
                    } else {
                      this.syncCloudAuthUI();
                      this.syncUserProSubscriptionFromCloud();
                    }
                    if (typeof this._flushPendingPaymentOnAuthReady === 'function') {
                      this._flushPendingPaymentOnAuthReady();
                    }
                    if ((!alreadySameUser || hadRedirectReturn) && typeof this._consumePendingPostLoginReturn === 'function') {
                      this._consumePendingPostLoginReturn();
                    }
                    const sinceRegisterMs = Date.now() - (this._lastSessionLockRegisteredAt || 0);
                    if (sinceRegisterMs > 10000) {
                      this.verifyActiveDeviceSessionLock();
                    }
                  } else if (this.cloudUser) {
                    this.cloudUser = null;
                    this.isProUser = false;
                    this._persistActiveCloudUserSession();
                    this.myLibraryCache = [];
                    this.syncCloudAuthUI();
                    this.renderMyLibraryList();
                    this.renderFuncList();
                  }
                } else if (
                  this.cloudUser &&
                  (this._fbSignOutInProgress || (typeof window !== 'undefined' && window.location && /^https?:$/i.test(window.location.protocol)))
                ) {
                  this.cloudUser = null;
                  this.isProUser = false;
                  this._persistActiveCloudUserSession();
                  this.myLibraryCache = [];
                  this.syncCloudAuthUI();
                  this.renderMyLibraryList();
                  this.renderFuncList();
                }
              });
            }
            return Boolean(this._fbAuth);
          } catch (err) { }
        }
        return false;
      };
      this._ensureFirebaseInitialized = tryInitFirebase;
      tryInitFirebase();
      [150, 400, 1200, 3000].forEach(ms => {
        setTimeout(() => {
          if (!this._fbAuth) tryInitFirebase();
        }, ms);
      });

      if (!this._sessionLockVisibilityBound) {
        this._sessionLockVisibilityBound = true;
        const checkSessionOnFocus = () => {
          if (!this.cloudUser || !this.cloudUser.uid) return;
          if (this._isExplicitAuthFlowInProgress) return;
          if (this.isAudioRecording || this._isStartingAudioRecording || this._stoppingAudioRecordingPromise) return;
          if ((typeof this.isActivelyWritingOrInteracting === 'function' && this.isActivelyWritingOrInteracting()) || this.isDrawingInk || this._isDrawingCardInk) return;
          const now = Date.now();
          if (this._lastSessionLockRegisteredAt && (now - this._lastSessionLockRegisteredAt < 10000)) return;
          if (this._lastSessionLockCheckMs && now - this._lastSessionLockCheckMs < 15000) return;
          this._lastSessionLockCheckMs = now;
          const cgFocusMeta = typeof this._readCustomGraphsLocalMeta === 'function'
            ? this._readCustomGraphsLocalMeta(this.cloudUser.uid)
            : null;
          const ccFocusMeta = typeof this._readCustomClipsLocalMeta === 'function'
            ? this._readCustomClipsLocalMeta(this.cloudUser.uid)
            : null;
          if (
            this._lastPersonalDataSyncAt &&
            (now - this._lastPersonalDataSyncAt >= 300000) &&
            !this._saveUserPrefsTimer &&
            !this._inflightPrefsWritePromise &&
            !(cgFocusMeta && cgFocusMeta.dirtyOffline) &&
            !(ccFocusMeta && ccFocusMeta.dirtyOffline)
          ) {
            this._lastPersonalDataSyncAt = now;
            this._hydratedRemotePrefsUid = null;
            this._hydratedCustomGraphsUid = null;
            this._hydratedCustomClipsUid = null;
            if (!this._inflightLibrarySyncPromise && !this._inflightLibraryFetchObj) {
              this._librarySyncedOnceUid = '';
            }
          }
          this.verifyActiveDeviceSessionLock();
          this.syncUserProSubscriptionFromCloud();
          if (this.cloudUser && this.cloudUser.uid && this._hydratedRemotePrefsUid !== this.cloudUser.uid) {
            this.onUserPreferencesAuthChanged();
          }
          if (this.cloudUser && this.cloudUser.uid && typeof this.onCustomGraphUserChanged === 'function') {
            const cgMeta = cgFocusMeta || (typeof this._readCustomGraphsLocalMeta === 'function'
              ? this._readCustomGraphsLocalMeta(this.cloudUser.uid)
              : null);
            if (this._hydratedCustomGraphsUid !== this.cloudUser.uid || (cgMeta && cgMeta.dirtyOffline)) {
              this.onCustomGraphUserChanged();
            }
          }
          if (this.cloudUser && this.cloudUser.uid && typeof this.onCustomClipUserChanged === 'function') {
            const ccMeta = ccFocusMeta || (typeof this._readCustomClipsLocalMeta === 'function'
              ? this._readCustomClipsLocalMeta(this.cloudUser.uid)
              : null);
            if (this._hydratedCustomClipsUid !== this.cloudUser.uid || (ccMeta && ccMeta.dirtyOffline)) {
              this.onCustomClipUserChanged();
            }
          }
        };
        window.addEventListener('focus', checkSessionOnFocus, { passive: true });
        window.addEventListener('online', () => {
          if (typeof this._flushPendingPaymentOnAuthReady === 'function') {
            this._flushPendingPaymentOnAuthReady();
          }
          if (!this.cloudUser || !this.cloudUser.uid) return;
          if (this._hydratedRemotePrefsUid !== this.cloudUser.uid) {
            this.onUserPreferencesAuthChanged();
          }
          if (typeof this.onCustomGraphUserChanged === 'function') {
            const cgMeta = typeof this._readCustomGraphsLocalMeta === 'function'
              ? this._readCustomGraphsLocalMeta(this.cloudUser.uid)
              : null;
            if (this._hydratedCustomGraphsUid !== this.cloudUser.uid || (cgMeta && cgMeta.dirtyOffline)) {
              this.onCustomGraphUserChanged();
            }
          }
          if (typeof this.onCustomClipUserChanged === 'function') {
            const ccMeta = typeof this._readCustomClipsLocalMeta === 'function'
              ? this._readCustomClipsLocalMeta(this.cloudUser.uid)
              : null;
            if (this._hydratedCustomClipsUid !== this.cloudUser.uid || (ccMeta && ccMeta.dirtyOffline)) {
              this.onCustomClipUserChanged();
            }
          }
        }, { passive: true });
        document.addEventListener('visibilitychange', () => {
          if (!document.hidden) checkSessionOnFocus();
        }, { passive: true });
      }

      // 모달 및 버튼 바인딩
      const btnCloudHub = document.getElementById('btnCloudHub');
      const modalCloud = document.getElementById('modalCloudHub');
      const btnCloseCloud = document.getElementById('btnCloseCloudHub');
      const btnAuth = document.getElementById('btnCloudGoogleLogin');
      const btnSaveLib = document.getElementById('btnSaveToMyLibrary');
      const chkAll = document.getElementById('chkCloudSelectAll');
      const btnStartPlaylist = document.getElementById('btnStartLessonPlaylist');

      if (btnCloudHub) {
        btnCloudHub.onclick = () => this.openCloudHubModal();
      }
      if (btnCloseCloud) {
        btnCloseCloud.onclick = () => {
          this.closeCloudHubModal({ restoreShareModalIfFromExport: true });
        };
      }
      this._initModalVisualViewportKeyboardSync();

      if (btnAuth) {
        btnAuth.onclick = () => this.handleCloudGoogleAuth();
      }
      const btnEmailToggle = document.getElementById('btnCloudEmailLoginToggle');
      const boxEmailLogin = document.getElementById('cloudEmailLoginBox');
      const btnSubmitEmail = document.getElementById('btnSubmitCloudEmailLogin');
      const tabBtnIdLogin = document.getElementById('tabBtnCloudIdLogin');
      const tabBtnIdSignup = document.getElementById('tabBtnCloudIdSignup');
      const btnProGoLogin = document.getElementById('btnProModalGoLogin');
      const btnVerifyCheckNow = document.getElementById('btnVerifyEmailCheckNow');
      const btnResendVerify = document.getElementById('btnResendVerificationEmail');
      const btnResetEmailPw = document.getElementById('btnResetEmailPassword');
      const btnSettingsGoogleLogin = document.getElementById('btnSettingsGoogleLogin');
      const btnSettingsEmailLogin = document.getElementById('btnSettingsEmailLogin');
      const btnSettingsOpenVault = document.getElementById('btnSettingsOpenVault');
      const btnSettingsLogout = document.getElementById('btnSettingsLogout');
      if (btnEmailToggle && boxEmailLogin) {
        btnEmailToggle.onclick = () => {
          const willOpen = boxEmailLogin.style.display === 'none';
          boxEmailLogin.style.display = willOpen ? 'block' : 'none';
          if (willOpen) this.switchCloudIdAuthTab(this._cloudIdAuthTab || 'login');
        };
      }
      if (tabBtnIdLogin) {
        tabBtnIdLogin.onclick = () => this.switchCloudIdAuthTab('login');
      }
      if (tabBtnIdSignup) {
        tabBtnIdSignup.onclick = () => this.switchCloudIdAuthTab('signup');
      }
      if (btnSubmitEmail) {
        btnSubmitEmail.onclick = () => this.handleCloudEmailPasswordLogin();
      }
      ['inputCloudEmailId', 'inputCloudEmailPw', 'inputCloudEmailPwConfirm', 'inputCloudSignupName'].forEach(inpId => {
        const inpEl = document.getElementById(inpId);
        if (inpEl) {
          inpEl.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              this.handleCloudEmailPasswordLogin();
            }
          });
        }
      });
      if (btnVerifyCheckNow) {
        btnVerifyCheckNow.onclick = () => {
          if (typeof this._blockActionDuringAudioRecording === 'function' && this._blockActionDuringAudioRecording()) return;
          this.verifyPendingEmailAndLogin();
        };
      }
      if (btnResendVerify) {
        btnResendVerify.onclick = () => {
          if (typeof this._blockActionDuringAudioRecording === 'function' && this._blockActionDuringAudioRecording()) return;
          this.resendEmailVerificationLink();
        };
      }
      if (btnResetEmailPw) {
        btnResetEmailPw.onclick = () => {
          if (typeof this._blockActionDuringAudioRecording === 'function' && this._blockActionDuringAudioRecording()) return;
          this.handleResetEmailPassword();
        };
      }
      if (btnProGoLogin) {
        btnProGoLogin.onclick = () => {
          const proModal = document.getElementById('modalProPricing');
          if (proModal) proModal.classList.remove('show');
          this.promptCloudLoginForLibrary('🔑 좌측 설정창의 [계정]에서 로그인해 주세요.', { returnModal: 'pricing' });
        };
      }
      if (btnSettingsGoogleLogin) {
        btnSettingsGoogleLogin.addEventListener('pointerenter', () => {
          if (typeof this._ensureFirebaseInitialized === 'function') this._ensureFirebaseInitialized();
          if (typeof this._prewarmFirebasePopupResolver === 'function') this._prewarmFirebasePopupResolver();
        }, { passive: true });
        btnSettingsGoogleLogin.onclick = () => this.handleCloudGoogleAuth();
      }
      if (btnSettingsEmailLogin) {
        btnSettingsEmailLogin.onclick = () => {
          if (typeof this._blockActionDuringAudioRecording === 'function' && this._blockActionDuringAudioRecording()) return;
          if (boxEmailLogin) {
            const willOpen = boxEmailLogin.style.display === 'none';
            boxEmailLogin.style.display = willOpen ? 'block' : 'none';
            if (willOpen) {
              this.switchCloudIdAuthTab(this._cloudIdAuthTab || 'login');
              const inpEmail = document.getElementById('inputCloudEmailId');
              if (inpEmail) setTimeout(() => inpEmail.focus(), 60);
            }
          }
        };
      }
      if (btnSettingsOpenVault) {
        btnSettingsOpenVault.onclick = () => this.openCloudHubModal();
      }
      if (btnSettingsLogout) {
        btnSettingsLogout.onclick = () => this.requestManualCloudLogout();
      }
      const btnRailSettings = document.getElementById('btnRailSettings');
      if (btnRailSettings) {
        btnRailSettings.addEventListener('click', () => {
          if (this.cloudUser && typeof this.refreshAccountSubscriptionStatusUI === 'function') {
            this.refreshAccountSubscriptionStatusUI();
          }
        }, { passive: true });
      }

      // 🔍 클라우드 보관함(윈도우 탐색기) 상단 툴바 & 폴더/하위폴더 추가 & 하단 저장/선택 관리 바 컨트롤 바인딩
      const inpLibSearch = document.getElementById('inputCloudLibrarySearch');
      const btnSortToggle = document.getElementById('btnCloudSortToggle');
      const btnNavUp = document.getElementById('btnCloudNavUp');
      const btnAddRootFolder = document.getElementById('btnCloudAddRootFolder');
      const btnActionOpen = document.getElementById('btnCloudActionOpen');
      const btnFooterOpen = document.getElementById('btnCloudFooterOpen');
      const btnActionDownload = document.getElementById('btnCloudActionDownload');
      const btnActionCopy = document.getElementById('btnCloudActionCopy');
      const btnActionMove = document.getElementById('btnCloudActionMove');
      const moveMenuEl = document.getElementById('cloudMoveDropdownMenu');
      const btnActionDelete = document.getElementById('btnCloudActionDelete');
      const btnClearSelection = document.getElementById('btnCloudClearSelection');
      const chkExplorerAll = document.getElementById('chkCloudExplorerAll');
      const rowNewFolder = document.getElementById('cloudNewFolderInlineRow');
      const inpNewFolder = document.getElementById('inputNewCloudFolderName');
      const btnConfirmFolder = document.getElementById('btnConfirmNewCloudFolder');
      const btnCancelFolder = document.getElementById('btnCancelNewCloudFolder');
      const btnScopeAll = document.getElementById('btnCloudSaveScopeAll');
      const btnScopeCur = document.getElementById('btnCloudSaveScopeCurrent');
      const inpCloudSaveTitle = document.getElementById('inputCloudSaveTitle');
      const sidebarSplitEl = document.getElementById('cloudExplorerSplitter');
      const sidebarPaneEl = document.getElementById('cloudExplorerSidebar');

      // ↔️ 좌측 폴더 트리 폭 조절선 (마우스 · 아이패드 터치 · 펜 드래그 및 더블클릭 초기화)
      if (sidebarSplitEl && sidebarPaneEl) {
        try {
          const savedW = parseInt(localStorage.getItem('graphly_cloud_sidebar_w_v1') || '', 10);
          if (savedW >= 115 && savedW <= 360) {
            sidebarPaneEl.style.width = `${savedW}px`;
          }
        } catch (e) { }

        let isDraggingSplit = false;
        let startX = 0;
        let startW = 168;

        sidebarSplitEl.addEventListener('pointerdown', (e) => {
          e.preventDefault();
          e.stopPropagation();
          isDraggingSplit = true;
          startX = e.clientX;
          startW = sidebarPaneEl.getBoundingClientRect().width || 168;
          sidebarSplitEl.classList.add('is-dragging');
          try { sidebarSplitEl.setPointerCapture(e.pointerId); } catch (err) { }
        });

        sidebarSplitEl.addEventListener('pointermove', (e) => {
          if (!isDraggingSplit) return;
          e.preventDefault();
          const layoutEl = document.getElementById('panelCloudMyLibrary');
          const maxAllowed = layoutEl ? Math.min(360, Math.max(180, layoutEl.getBoundingClientRect().width - 180)) : 320;
          const nextW = Math.max(115, Math.min(maxAllowed, Math.round(startW + (e.clientX - startX))));
          sidebarPaneEl.style.width = `${nextW}px`;
        });

        const endSplitDrag = (e) => {
          if (!isDraggingSplit) return;
          isDraggingSplit = false;
          sidebarSplitEl.classList.remove('is-dragging');
          try {
            if (e && e.pointerId !== undefined) sidebarSplitEl.releasePointerCapture(e.pointerId);
          } catch (err) { }
          try {
            const finalW = Math.round(sidebarPaneEl.getBoundingClientRect().width || 168);
            localStorage.setItem('graphly_cloud_sidebar_w_v1', String(finalW));
          } catch (err) { }
        };

        sidebarSplitEl.addEventListener('pointerup', endSplitDrag);
        sidebarSplitEl.addEventListener('pointercancel', endSplitDrag);
        sidebarSplitEl.addEventListener('dblclick', (e) => {
          e.preventDefault();
          e.stopPropagation();
          sidebarPaneEl.style.width = '208px';
          try { localStorage.setItem('graphly_cloud_sidebar_w_v1', '208'); } catch (err) { }
        });
      }

      this._initCloudExplorerScrollGuards();

      try {
        const savedSort = localStorage.getItem('graphly_cloud_sort_mode_v1');
        this._cloudExplorerSortMode = (savedSort === 'name') ? 'name' : 'recent';
      } catch (e) {
        this._cloudExplorerSortMode = 'recent';
      }
      this._syncCloudExplorerSortButtonUI();
      if (btnSortToggle) {
        btnSortToggle.onclick = () => {
          this._cloudExplorerSortMode = (this._cloudExplorerSortMode === 'name') ? 'recent' : 'name';
          try {
            localStorage.setItem('graphly_cloud_sort_mode_v1', this._cloudExplorerSortMode);
          } catch (_) { }
          this._syncCloudExplorerSortButtonUI();
          this.renderMyLibraryList();
        };
      }

      if (!this._boundCloudHubF2Shortcut) {
        this._boundCloudHubF2Shortcut = true;
        window.addEventListener('keydown', (e) => {
          if (e.defaultPrevented || e.isComposing) return;
          const modalEl = document.getElementById('modalCloudHub');
          if (!modalEl || !modalEl.classList.contains('show')) return;
          if (document.getElementById('modalCloudDupResolve')) return;
          const mPro = document.getElementById('modalProPricing');
          if (mPro && mPro.classList.contains('show')) return;
          const mLoginNotice = document.getElementById('modalPricingLoginNotice');
          if (mLoginNotice && mLoginNotice.classList.contains('show')) return;
          const mPlBuilder = document.getElementById('modalPlaylistBuilder');
          if (mPlBuilder && mPlBuilder.classList.contains('show')) return;
          const sharePop = document.getElementById('cloudShareOptionPopover');
          if (sharePop && sharePop.style.display !== 'none') return;
          if (moveMenuEl && moveMenuEl.style.display !== 'none') return;
          if (rowNewFolder && rowNewFolder.style.display !== 'none') return;
          if (this._renamingCloudFolderPath || this._renamingCloudItemId) return;

          const activeEl = document.activeElement;
          const activeTag = (activeEl && activeEl.tagName) ? activeEl.tagName.toUpperCase() : '';
          const activeInputType = (activeTag === 'INPUT') ? String(activeEl.type || '').toLowerCase() : '';
          const isTextEntryFocused = (
            activeTag === 'TEXTAREA' ||
            activeTag === 'SELECT' ||
            Boolean(activeEl && activeEl.isContentEditable) ||
            (activeTag === 'INPUT' && !['checkbox', 'radio', 'button'].includes(activeInputType))
          );
          if (isTextEntryFocused) return;

          if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && (e.key === 'a' || e.key === 'A')) {
            const visibleKeys = Array.isArray(this._currentVisibleCloudKeys) ? this._currentVisibleCloudKeys : [];
            e.preventDefault();
            e.stopPropagation();
            if (visibleKeys.length > 0) {
              if (!this._selectedCloudExplorerKeys) this._selectedCloudExplorerKeys = new Set();
              visibleKeys.forEach(k => this._selectedCloudExplorerKeys.add(k));
              this.renderMyLibraryList();
            }
            return;
          }

          if (e.ctrlKey || e.metaKey || e.altKey) return;

          if (e.key === 'F2') {
            if (this._isCloudTrashViewActive && this._isCloudTrashViewActive()) return;
            if (!this._selectedCloudExplorerKeys || this._selectedCloudExplorerKeys.size !== 1) return;
            const onlyKey = Array.from(this._selectedCloudExplorerKeys)[0] || '';
            if (onlyKey.startsWith('folder:')) {
              e.preventDefault();
              e.stopPropagation();
              this._renamingCloudFolderPath = onlyKey.slice(7);
              this.renderMyLibraryList();
            } else if (onlyKey.startsWith('file:')) {
              e.preventDefault();
              e.stopPropagation();
              this._renamingCloudItemId = onlyKey.slice(5);
              this.renderMyLibraryList();
            }
            return;
          }

          if (e.key === 'Delete') {
            if (!this._selectedCloudExplorerKeys || this._selectedCloudExplorerKeys.size === 0) return;
            e.preventDefault();
            e.stopPropagation();
            this.handleCloudExplorerDeleteSelected();
            return;
          }

          if (e.key === 'Backspace') {
            e.preventDefault();
            e.stopPropagation();
            if (btnNavUp && !btnNavUp.disabled) {
              btnNavUp.click();
            }
            return;
          }

          if (e.key === 'Enter') {
            if (activeTag === 'BUTTON' || activeTag === 'A') return;
            if (!this._selectedCloudExplorerKeys || this._selectedCloudExplorerKeys.size === 0) return;
            const selKeys = Array.from(this._selectedCloudExplorerKeys);
            const fCnt = selKeys.filter(k => k.startsWith('file:')).length;
            const dCnt = selKeys.filter(k => k.startsWith('folder:')).length;
            if (fCnt > 0 || (fCnt === 0 && dCnt === 1)) {
              e.preventDefault();
              e.stopPropagation();
              this.handleCloudExplorerOpenSelected();
            }
          }
        });
      }

      this._selectedCloudExplorerKeys = new Set();
      this._cloudExplorerSaveScope = 'all';
      this._cloudExplorerSaveRangeSpec = '';
      const setCloudExplorerScope = (scope) => {
        this._cloudExplorerSaveScope = (scope === 'current' || scope === 'range') ? scope : 'all';
        if (btnScopeAll) btnScopeAll.classList.toggle('active', this._cloudExplorerSaveScope === 'all');
        if (btnScopeCur) btnScopeCur.classList.toggle('active', this._cloudExplorerSaveScope === 'current');
      };
      this._syncCloudExplorerScopeUI = () => {
        const totalCnt = (this.isLessonPlaylistActive && Array.isArray(this.lessonPlaylistSlides) && this.lessonPlaylistSlides.length > 0)
          ? this.lessonPlaylistSlides.length
          : 1;
        if (btnScopeAll) {
          btnScopeAll.textContent = `전체 (${totalCnt}장)`;
        }
        setCloudExplorerScope(this._cloudExplorerSaveScope || 'all');
      };
      if (btnScopeAll) btnScopeAll.onclick = () => setCloudExplorerScope('all');
      if (btnScopeCur) btnScopeCur.onclick = () => setCloudExplorerScope('current');
      if (inpCloudSaveTitle) {
        const syncCloudTitleToShare = () => {
          const val = inpCloudSaveTitle.value.trim();
          this._lastShareModalDeckTitle = val;
          const inpDeck = document.getElementById('inputShareModalDeckTitle');
          if (inpDeck && inpDeck.value !== val) {
            inpDeck.value = val;
          }
        };
        inpCloudSaveTitle.addEventListener('input', syncCloudTitleToShare);
        inpCloudSaveTitle.addEventListener('change', syncCloudTitleToShare);
        inpCloudSaveTitle.onkeydown = (e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            this.saveCurrentToMyLibrary();
          }
        };
      }

      if (btnActionOpen) {
        btnActionOpen.onclick = () => this.handleCloudExplorerOpenSelected();
      }
      if (btnFooterOpen) {
        btnFooterOpen.onclick = () => this.handleCloudExplorerOpenSelected();
      }
      if (btnActionDownload) {
        btnActionDownload.onclick = () => this.handleCloudExplorerDownloadSelected();
      }
      if (btnActionCopy) {
        btnActionCopy.onclick = (e) => {
          e.stopPropagation();
          this.toggleCloudExplorerMoveMenu('copy');
        };
      }
      if (btnActionMove) {
        btnActionMove.onclick = (e) => {
          e.stopPropagation();
          this.toggleCloudExplorerMoveMenu('move');
        };
      }
      if (btnActionDelete) {
        btnActionDelete.onclick = () => this.handleCloudExplorerDeleteSelected();
      }
      if (btnClearSelection) {
        btnClearSelection.onclick = () => {
          if (this._selectedCloudExplorerKeys) this._selectedCloudExplorerKeys.clear();
          if (moveMenuEl) {
            moveMenuEl.style.display = 'none';
            moveMenuEl.style.height = '';
          }
          this._activeCloudMoveMenuMode = '';
          this.renderMyLibraryList();
        };
      }
      if (chkExplorerAll) {
        chkExplorerAll.onchange = () => {
          const visibleKeys = Array.isArray(this._currentVisibleCloudKeys) ? this._currentVisibleCloudKeys : [];
          if (chkExplorerAll.checked) {
            visibleKeys.forEach(k => this._selectedCloudExplorerKeys.add(k));
          } else {
            visibleKeys.forEach(k => this._selectedCloudExplorerKeys.delete(k));
          }
          this.renderMyLibraryList();
        };
      }
      window.addEventListener('pointerdown', (e) => {
        if (moveMenuEl && moveMenuEl.style.display !== 'none') {
          const clickedMoveBtn = Boolean(btnActionMove && btnActionMove.contains(e.target));
          const clickedCopyBtn = Boolean(btnActionCopy && btnActionCopy.contains(e.target));
          if (!moveMenuEl.contains(e.target) && !clickedMoveBtn && !clickedCopyBtn) {
            moveMenuEl.style.display = 'none';
            moveMenuEl.style.height = '';
            this._activeCloudMoveMenuMode = '';
          }
        }
      });

      if (btnNavUp) {
        btnNavUp.onclick = () => {
          if (typeof this.closeCloudItemSharePopover === 'function') {
            this.closeCloudItemSharePopover();
          }
          this._clearCloudLibrarySearchInput();
          const cur = String(this._activeCloudFolder || '').trim();
          if (!cur || cur === '__ALL_RECENT__' || cur === '__PLAYLISTS__' || cur === '__UNCATEGORIZED__' || cur === '__TRASH__') {
            return;
          } else if (cur.includes('/')) {
            this._activeCloudFolder = cur.split('/').slice(0, -1).join('/');
          } else {
            this._activeCloudFolder = '';
          }
          this._selectedCloudExplorerKeys.clear();
          this.syncExportCloudFolderSelect();
          this.renderMyLibraryList();
        };
      }

      if (btnAddRootFolder) {
        btnAddRootFolder.onclick = () => {
          const cur = String(this._activeCloudFolder || '').trim();
          if (cur === '__TRASH__') return;
          const targetParent = (!cur || cur === '__ALL_RECENT__' || cur === '__UNCATEGORIZED__') ? '' : cur;
          this.openNewCloudFolderInput(targetParent);
        };
      }

      const btnUploadLocalFiles = document.getElementById('btnCloudUploadLocalFiles');
      const inpUploadLocalFiles = document.getElementById('inputCloudUploadLocalFiles');
      if (btnUploadLocalFiles && inpUploadLocalFiles) {
        btnUploadLocalFiles.onclick = () => {
          if (String(this._activeCloudFolder || '').trim() === '__TRASH__') return;
          if (!this.cloudUser || !this.cloudUser.uid) {
            this.promptCloudLoginForLibrary('🔒 내 기기의 파일을 클라우드 보관함에 올리려면 먼저 로그인해 주세요.');
            return;
          }
          if (typeof this._syncGraphlyFileInputAcceptForDevice === 'function') {
            this._syncGraphlyFileInputAcceptForDevice(inpUploadLocalFiles, '.graphly');
          }
          inpUploadLocalFiles.value = '';
          inpUploadLocalFiles.click();
        };
        inpUploadLocalFiles.onchange = async (e) => {
          const files = e.target.files;
          if (files && files.length > 0) {
            await this.uploadLocalGraphlyFilesToCloud(files);
          }
          inpUploadLocalFiles.value = '';
        };
      }

      const btnOpenPlBuilder = document.getElementById('btnCloudOpenPlaylistBuilder');
      if (btnOpenPlBuilder) {
        btnOpenPlBuilder.onclick = () => {
          if (String(this._activeCloudFolder || '').trim() === '__TRASH__') return;
          this.openPlaylistBuilderModalFromExplorer();
        };
      }

      if (inpLibSearch) {
        inpLibSearch.oninput = (e) => {
          if (typeof this.closeCloudItemSharePopover === 'function') {
            this.closeCloudItemSharePopover();
          }
          this._cloudLibrarySearchQuery = String(e.target.value || '').trim();
          this.renderMyLibraryList();
        };
        inpLibSearch.onkeydown = (e) => {
          if (e.key === 'Escape') {
            e.stopPropagation();
            if (inpLibSearch.value) {
              e.preventDefault();
              this._clearCloudLibrarySearchInput();
              this.renderMyLibraryList();
            } else {
              try { inpLibSearch.blur(); } catch (_) { }
            }
          } else if (e.key === 'Enter' && !e.isComposing) {
            e.preventDefault();
            e.stopPropagation();
            try { inpLibSearch.blur(); } catch (_) { }
          }
        };
      }
      const submitNewCloudFolder = () => {
        if (!inpNewFolder) return;
        const folderName = String(inpNewFolder.value || '').trim();
        if (!folderName) {
          this.showToast('📁 생성할 폴더 이름을 입력해 주세요.', { important: true });
          inpNewFolder.focus();
          return;
        }
        this.addCloudFolder(folderName, this._newFolderParentPath || '');
        inpNewFolder.value = '';
        this._newFolderParentPath = '';
        if (rowNewFolder) rowNewFolder.style.display = 'none';
      };
      if (btnConfirmFolder) {
        btnConfirmFolder.onclick = () => submitNewCloudFolder();
      }
      if (btnCancelFolder) {
        btnCancelFolder.onclick = () => {
          if (inpNewFolder) inpNewFolder.value = '';
          this._newFolderParentPath = '';
          if (rowNewFolder) rowNewFolder.style.display = 'none';
        };
      }
      if (inpNewFolder) {
        inpNewFolder.onkeydown = (e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            submitNewCloudFolder();
          } else if (e.key === 'Escape') {
            e.preventDefault();
            inpNewFolder.value = '';
            this._newFolderParentPath = '';
            if (rowNewFolder) rowNewFolder.style.display = 'none';
          }
        };
      }
      if (btnProGoLogin) {
        btnProGoLogin.onclick = () => {
          const modalProEl = document.getElementById('modalProPricing');
          if (modalProEl) modalProEl.classList.remove('show');
          this.promptCloudLoginForLibrary('🔑 로그인 또는 회원가입 후 결제를 진행해 주세요.', { returnModal: 'pricing' });
        };
      }
      const btnOpenProHub = document.getElementById('btnOpenProPricingFromHub');
      const btnCloudQuotaUpgrade = document.getElementById('btnCloudQuotaUpgrade');
      const btnOpenProSettings = document.getElementById('btnOpenProPricingFromSettings');
      const modalPro = document.getElementById('modalProPricing');
      const btnClosePro = document.getElementById('btnCloseProPricingModal');
      const btnPayNow = document.getElementById('btnProModalPayNow');
      const btnCycleMonthly = document.getElementById('btnBillingCycleMonthly');
      const btnCycleYearly = document.getElementById('btnBillingCycleYearly');
      const btnProCycleMonthly = document.getElementById('btnProCycleMonthly');
      const btnProCycleYearly = document.getElementById('btnProCycleYearly');
      const btnPremiumCycleMonthly = document.getElementById('btnPremiumCycleMonthly');
      const btnPremiumCycleYearly = document.getElementById('btnPremiumCycleYearly');
      const cardPlanPro = document.getElementById('cardPlanPro');
      const cardPlanPremium = document.getElementById('cardPlanPremium');
      const cardPro1M = document.getElementById('cardPlanPro1M');
      const cardPro1Y = document.getElementById('cardPlanPro1Y');

      this._tierBillingCycles = { pro: 'monthly', premium: 'monthly' };
      this._selectedPricingTier = 'pro';
      this._selectedBillingCycle = 'monthly';
      this._lastAppliedBillingCycle = 'monthly';
      if (typeof this.syncProPricingModalUI === 'function') {
        this.syncProPricingModalUI();
      }

      const selectCardAndCycle = (tier, cycle = '') => {
        const targetTier = (tier === 'premium') ? 'premium' : 'pro';
        if (!this._tierBillingCycles) {
          this._tierBillingCycles = { pro: 'monthly', premium: 'monthly' };
        }
        if (cycle === 'monthly' || cycle === 'yearly') {
          this._tierBillingCycles[targetTier] = cycle;
        }
        const resolvedCycle = (this._tierBillingCycles[targetTier] === 'yearly') ? 'yearly' : 'monthly';
        this._selectedPricingTier = targetTier;
        this._selectedBillingCycle = resolvedCycle;
        this._lastAppliedBillingCycle = resolvedCycle;
        this.syncProPricingModalUI();
      };

      if (btnProCycleMonthly) {
        btnProCycleMonthly.onclick = (e) => {
          if (e) e.stopPropagation();
          selectCardAndCycle('pro', 'monthly');
        };
      }
      if (btnProCycleYearly) {
        btnProCycleYearly.onclick = (e) => {
          if (e) e.stopPropagation();
          selectCardAndCycle('pro', 'yearly');
        };
      }
      if (btnPremiumCycleMonthly) {
        btnPremiumCycleMonthly.onclick = (e) => {
          if (e) e.stopPropagation();
          selectCardAndCycle('premium', 'monthly');
        };
      }
      if (btnPremiumCycleYearly) {
        btnPremiumCycleYearly.onclick = (e) => {
          if (e) e.stopPropagation();
          selectCardAndCycle('premium', 'yearly');
        };
      }
      if (btnCycleMonthly) {
        btnCycleMonthly.onclick = () => selectCardAndCycle(this._selectedPricingTier, 'monthly');
      }
      if (btnCycleYearly) {
        btnCycleYearly.onclick = () => selectCardAndCycle(this._selectedPricingTier, 'yearly');
      }
      if (cardPlanPro) {
        cardPlanPro.onclick = () => selectCardAndCycle('pro');
      }
      if (cardPlanPremium) {
        cardPlanPremium.onclick = () => selectCardAndCycle('premium');
      }
      if (cardPro1M) {
        cardPro1M.onclick = () => selectCardAndCycle('pro', 'monthly');
      }
      if (cardPro1Y) {
        cardPro1Y.onclick = () => selectCardAndCycle('pro', 'yearly');
      }
      if (modalPro) {
        modalPro.addEventListener('click', (e) => {
          if (e.target === modalPro) modalPro.classList.remove('show');
        });
      }
      if (btnOpenProHub) {
        btnOpenProHub.onclick = () => {
          this.closeCloudHubModal({ restoreShareModalIfFromExport: false });
          this.openProPricingModal();
        };
      }
      if (btnCloudQuotaUpgrade) {
        btnCloudQuotaUpgrade.onclick = () => {
          const curTier = this.getUserSubscriptionTier();
          this.closeCloudHubModal({ restoreShareModalIfFromExport: false });
          this.openProPricingModal(curTier === 'pro' ? 'premium' : 'pro');
        };
      }
      if (btnOpenProSettings) {
        btnOpenProSettings.onclick = () => this.openProPricingModal();
      }
      this.initPromoBannerModalEvents();
      this.initCloudShareOptionPopoverEvents();
      const btnOpenGuideSettings = document.getElementById('btnOpenGuideNoticeFromSettings');
      const btnBugReportSettings = document.getElementById('btnBugReportFromSettings');
      const modalGuide = document.getElementById('modalGuideNotice');
      const btnCloseGuide = document.getElementById('btnCloseGuideNoticeModal');
      const btnCopySupportEmail = document.getElementById('btnCopySupportEmail');
      const tabBtnHowTo = document.getElementById('tabBtnGuideHowTo');
      const tabBtnRecording = document.getElementById('tabBtnGuideRecording');
      const tabBtnShortcuts = document.getElementById('tabBtnGuideShortcuts');
      const tabBtnNotices = document.getElementById('tabBtnGuideNotices');
      const badgeNoticeUnreadDot = document.getElementById('badgeGuideNoticeUnreadDot');
      const panelHowTo = document.getElementById('guidePanelHowTo');
      const panelRecording = document.getElementById('guidePanelRecording');
      const panelShortcuts = document.getElementById('guidePanelShortcuts');
      const panelNotices = document.getElementById('guidePanelNotices');
      const noticeAccordionHost = document.getElementById('guideNoticeAccordionList');

      // 📌 [코드 내장형 공지 · 업데이트 노트 데이터] — 신규 패치 시 배열 상단에 객체만 추가하면 자동 반영
      const GRAPHLY_NOTICE_ITEMS = [
        {
          id: '20261123_desktop_v120',
          pinned: true,
          defaultOpen: true,
          tag: 'PC 버전',
          title: 'Graphly Windows 설치형 안내 (v1.2.9)',
          date: '2026. 12',
          descHtml: '주소창 없이 넓은 화면으로 판서하고, 외부 문서 위 투명 판서와 빠른 캡처를 사용할 수 있습니다.',
          bulletsHtml: [
            '<strong class="guide-em">투명 스크린 판서 (F9):</strong> 한글·PDF·영상 위에 바로 필기하며, 바탕화면 <strong class="guide-em">Graphly Screen</strong> 아이콘으로 단독 실행할 수 있습니다.',
            '<strong class="guide-em">빠른 영역 캡처 (F8):</strong> 외부 화면의 문제를 드래그해 즉시 캔버스로 가져옵니다.'
          ],
          hasDesktopDownload: true
        },
        {
          id: '20261130_update_v286',
          pinned: false,
          defaultOpen: false,
          tag: '업데이트',
          title: '클라우드 보관함 개편 · PDF 최적화 · 숙제 자동 보관',
          date: '2026. 11. 30',
          bulletsHtml: [
            '<strong class="guide-em">클라우드 탐색기:</strong> 폴더 생성·이동·사본 복사 및 최신순·이름순 정렬을 지원합니다.',
            '<strong class="guide-em">대용량 PDF · 메모리 최적화:</strong> 다중 페이지 즉시 삽입 및 태블릿 메모리 안정성을 개선했습니다.',
            '<strong class="guide-em">내보내기(Ctrl+S) · 숙제 보관:</strong> Ctrl+S로 내보내기 창이 열리며, 공유 링크별 학생 풀이가 7일간 자동 유지됩니다.',
            '<strong class="guide-em">PC 버전 v1.2.8:</strong> <strong class="guide-em">Graphly Screen</strong> 단독 바로가기 분리 및 멀티모니터 위치 기억을 지원합니다.'
          ]
        },
        {
          id: '20261124_update_v220',
          pinned: false,
          defaultOpen: false,
          tag: '업데이트',
          title: '도형 5종 · 내 클립 보관함 · PDF 연속 캡처 추가',
          date: '2026. 11. 24',
          bulletsHtml: [
            '<strong class="guide-em">도형 5종 작도:</strong> 필기바·리모컨 및 단축키(Q·B·W·F·R)로 직선·호·원·사각형·삼각형을 그립니다.',
            '<strong class="guide-em">내 클립 (K):</strong> 자주 쓰는 도형·표를 올가미로 저장해 두고 초성 검색으로 바로 불러옵니다.',
            '<strong class="guide-em">PDF 연속 캡처 (X):</strong> PDF 창에서 여러 문항을 연속 드래그해 슬라이드로 한 번에 추가합니다.',
            '<strong class="guide-em">녹화 안정성 강화:</strong> 기존 녹화 덮어쓰기 확인 및 마이크 상태 안내 모달이 추가되었습니다.'
          ]
        },
        {
          id: '20261120_tablet_browser',
          pinned: false,
          defaultOpen: false,
          tag: '권장 환경',
          title: '웹 버전 펜 타블렛 권장 브라우저 안내',
          date: '2026. 11. 20',
          descHtml: '웹에서 펜 타블렛(와콤 등) 사용 시 펜 반응이 빠르고 포인터가 유지되는 <strong class="guide-em">Microsoft Edge</strong>를 권장합니다. (PC 설치 파일 다운로드는 Chrome 권장)'
        },
        {
          id: '20261101_grand_open',
          pinned: false,
          defaultOpen: false,
          tag: '안내',
          title: 'Graphly 정식 서비스 오픈 안내',
          date: '2026. 11',
          descHtml: '그래프 시각화 · 전자칠판 필기 · PDF 교재 · 해설 녹화 올인원 스튜디오 Graphly 정식 서비스가 시작되었습니다.'
        }
      ];

      const LATEST_NOTICE_SEEN_KEY = 'graphly_seen_notice_ver_v1';
      const latestTrackableNotice = GRAPHLY_NOTICE_ITEMS.find(item => !item.pinned) || GRAPHLY_NOTICE_ITEMS[0];
      const latestNoticeId = latestTrackableNotice ? latestTrackableNotice.id : '';

      const syncNoticeUnreadBadge = () => {
        if (!badgeNoticeUnreadDot || !latestNoticeId) return;
        let seenId = '';
        try { seenId = localStorage.getItem(LATEST_NOTICE_SEEN_KEY) || ''; } catch (_) { }
        badgeNoticeUnreadDot.style.display = (seenId !== latestNoticeId) ? 'inline-block' : 'none';
      };

      const markNoticesAsSeen = () => {
        if (!latestNoticeId) return;
        try { localStorage.setItem(LATEST_NOTICE_SEEN_KEY, latestNoticeId); } catch (_) { }
        if (badgeNoticeUnreadDot) badgeNoticeUnreadDot.style.display = 'none';
      };

      const renderGuideNoticeAccordion = () => {
        if (!noticeAccordionHost) return;
        noticeAccordionHost.innerHTML = '';
        GRAPHLY_NOTICE_ITEMS.forEach((item) => {
          const itemEl = document.createElement('div');
          const isOpenInit = Boolean(item.defaultOpen);
          itemEl.className = 'guide-notice-acc-item'
            + (item.pinned ? ' is-pinned' : '')
            + (isOpenInit ? ' is-open' : '');

          const headBtn = document.createElement('button');
          headBtn.type = 'button';
          headBtn.className = 'guide-notice-acc-head';
          headBtn.setAttribute('aria-expanded', isOpenInit ? 'true' : 'false');
          headBtn.innerHTML = `
            <span class="guide-notice-acc-tag${item.pinned ? ' is-pinned-tag' : ''}">${item.tag}</span>
            <span class="guide-notice-acc-title">${item.title}</span>
            <span class="guide-notice-acc-date">${item.date}</span>
            <span class="guide-notice-acc-chevron" aria-hidden="true">
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round">
                <polyline points="6 9 12 15 18 9"></polyline>
              </svg>
            </span>
          `;

          const bodyEl = document.createElement('div');
          bodyEl.className = 'guide-notice-acc-body';
          bodyEl.style.display = isOpenInit ? 'block' : 'none';

          let bodyHtml = '';
          if (item.descHtml) {
            bodyHtml += `<p class="guide-notice-desc">${item.descHtml}</p>`;
          }
          if (Array.isArray(item.bulletsHtml) && item.bulletsHtml.length > 0) {
            bodyHtml += `<ul class="guide-notice-feature-list">${item.bulletsHtml.map(li => `<li>${li}</li>`).join('')}</ul>`;
          }
          if (item.hasDesktopDownload) {
            bodyHtml += `
              <div class="guide-notice-download-wrap">
                <div class="guide-notice-dl-btn-row">
                  <a href="downloads/GraphlySetup_Windows_x64.exe?v=1.2.15" download="GraphlySetup_Windows_x64.exe"
                    class="guide-notice-download-btn js-notice-win-dl">
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"
                      stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                      <polyline points="7 10 12 15 17 10" />
                      <line x1="12" y1="15" x2="12" y2="3" />
                    </svg>
                    <span>Windows 버전 다운로드</span>
                  </a>
                </div>
                <div class="guide-notice-subnote-list">
                  <p class="guide-notice-subnote">· Edge에서는 다운로드가 차단될 수 있어 <strong class="guide-em">Chrome에서 다운로드</strong>하시는 것을 권장합니다.</p>
                  <p class="guide-notice-subnote">· 설치 실행 시 'Windows의 PC 보호' 창이 뜨면 <strong class="guide-em">추가 정보 → 실행</strong>을 눌러 주세요.</p>
                </div>
              </div>
            `;
          }
          bodyEl.innerHTML = bodyHtml;

          const winDlBtn = bodyEl.querySelector('.js-notice-win-dl');
          if (winDlBtn) {
            winDlBtn.addEventListener('click', () => {
              const ua = (typeof navigator !== 'undefined' && navigator.userAgent) ? navigator.userAgent : '';
              if (/Edg\//i.test(ua) && typeof this.showToast === 'function') {
                this.showToast('Edge 다운로드 차단 시 우측 상단 [⋯ → 유지]를 누르거나 Chrome에서 받아주세요.');
              }
            });
          }

          headBtn.onclick = () => {
            const willOpen = !itemEl.classList.contains('is-open');
            itemEl.classList.toggle('is-open', willOpen);
            headBtn.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
            bodyEl.style.display = willOpen ? 'block' : 'none';
          };

          itemEl.appendChild(headBtn);
          itemEl.appendChild(bodyEl);
          noticeAccordionHost.appendChild(itemEl);
        });
      };

      renderGuideNoticeAccordion();
      syncNoticeUnreadBadge();

      const switchGuideTab = (tabKey) => {
        if (tabBtnHowTo) tabBtnHowTo.classList.toggle('active', tabKey === 'howto');
        if (tabBtnRecording) tabBtnRecording.classList.toggle('active', tabKey === 'recording');
        if (tabBtnShortcuts) tabBtnShortcuts.classList.toggle('active', tabKey === 'shortcuts');
        if (tabBtnNotices) tabBtnNotices.classList.toggle('active', tabKey === 'notices');
        if (panelHowTo) panelHowTo.style.display = (tabKey === 'howto') ? 'block' : 'none';
        if (panelRecording) panelRecording.style.display = (tabKey === 'recording') ? 'block' : 'none';
        if (panelShortcuts) panelShortcuts.style.display = (tabKey === 'shortcuts') ? 'block' : 'none';
        if (panelNotices) panelNotices.style.display = (tabKey === 'notices') ? 'block' : 'none';
        if (tabKey === 'notices') {
          markNoticesAsSeen();
        }
      };
      this.openGuideNoticeModal = (defaultTab = 'howto') => {
        if (typeof this._blockActionDuringAudioRecording === 'function' && this._blockActionDuringAudioRecording()) return;
        if (!modalGuide) return;
        switchGuideTab(defaultTab);
        if (typeof this.syncShortcutTooltipsAndGuideUI === 'function') {
          this.syncShortcutTooltipsAndGuideUI();
        }
        modalGuide.classList.add('show');
      };
      if (btnOpenGuideSettings) {
        btnOpenGuideSettings.onclick = () => this.openGuideNoticeModal('howto');
      }
      if (tabBtnHowTo) tabBtnHowTo.onclick = () => switchGuideTab('howto');
      if (tabBtnRecording) tabBtnRecording.onclick = () => switchGuideTab('recording');
      if (tabBtnShortcuts) tabBtnShortcuts.onclick = () => switchGuideTab('shortcuts');
      if (tabBtnNotices) tabBtnNotices.onclick = () => switchGuideTab('notices');
      if (btnCloseGuide && modalGuide) {
        btnCloseGuide.onclick = () => modalGuide.classList.remove('show');
      }
      if (modalGuide) {
        modalGuide.addEventListener('click', (e) => {
          if (e.target === modalGuide) {
            modalGuide.classList.remove('show');
          }
        });
      }
      const fallbackCopyEmailText = (txt) => {
        try {
          if (typeof document === 'undefined' || !document.body) return;
          const ta = document.createElement('textarea');
          ta.value = txt;
          ta.setAttribute('readonly', '');
          ta.style.position = 'fixed';
          ta.style.opacity = '0';
          ta.style.pointerEvents = 'none';
          document.body.appendChild(ta);
          ta.select();
          try { document.execCommand('copy'); } catch (_) { }
          ta.remove();
        } catch (_) { }
      };
      const copySupportEmailWithToast = () => {
        const supportEmail = 'help@cubiolab.com';
        try {
          if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
            navigator.clipboard.writeText(supportEmail).catch(() => fallbackCopyEmailText(supportEmail));
          } else {
            fallbackCopyEmailText(supportEmail);
          }
        } catch (err) {
          fallbackCopyEmailText(supportEmail);
        }
        const badgeCopy = document.getElementById('badgeGuideEmailCopy');
        if (btnCopySupportEmail) {
          btnCopySupportEmail.classList.add('copied');
          if (badgeCopy) badgeCopy.textContent = '✓ 복사됨';
          if (btnCopySupportEmail._copyResetTimer) {
            clearTimeout(btnCopySupportEmail._copyResetTimer);
          }
          btnCopySupportEmail._copyResetTimer = setTimeout(() => {
            btnCopySupportEmail._copyResetTimer = null;
            btnCopySupportEmail.classList.remove('copied');
            if (badgeCopy) badgeCopy.textContent = '복사';
          }, 1800);
        }
        this.showToast('📋 help@cubiolab.com 이메일 주소가 복사되었습니다!');
      };
      if (btnCopySupportEmail) {
        btnCopySupportEmail.onclick = () => copySupportEmailWithToast();
      }
      if (btnBugReportSettings) {
        btnBugReportSettings.addEventListener('click', () => {
          copySupportEmailWithToast();
        });
      }
      if (btnClosePro && modalPro) {
        btnClosePro.onclick = () => modalPro.classList.remove('show');
      }
      if (btnPayNow) {
        btnPayNow.onclick = () => this.requestTossPaymentFromStudio();
      }
      if (btnSaveLib) {
        btnSaveLib.onclick = () => this.saveCurrentToMyLibrary();
      }

      if (chkAll) {
        chkAll.onchange = () => {
          const boxes = document.querySelectorAll('#myLibraryList .cloud-item-chk');
          boxes.forEach(b => { b.checked = chkAll.checked; });
          this.updateSelectedPlaylistCount();
        };
      }

      if (btnStartPlaylist) {
        btnStartPlaylist.onclick = () => this.startPlaylistFromSelectedLibraryItems();
      }

      const btnOpenLocalHub = document.getElementById('btnOpenLocalFileFromHub');
      if (btnOpenLocalHub) {
        btnOpenLocalHub.onclick = () => {
          this._isReplacingViaNextCrop = false;
          if (this.triggerLocalFileExplorer) {
            this.triggerLocalFileExplorer();
          } else {
            const fi = document.getElementById('pdfFileInput');
            if (fi) { fi.value = ''; fi.click(); }
          }
        };
      }

      const btnBundleFile = document.getElementById('btnBundleSelectedToFile');
      const btnExportFile = document.getElementById('btnExportGraphlyFile');
      const btnImportFile = document.getElementById('btnImportGraphlyFile');
      const inpImportFile = document.getElementById('inputImportGraphlyFile');

      if (btnBundleFile) {
        btnBundleFile.onclick = () => this.bundleSelectedLibraryItemsToFile();
      }
      if (btnExportFile) {
        btnExportFile.onclick = () => {
          const inpTitle = document.getElementById('inputCloudSaveTitle');
          const inpTags = document.getElementById('inputCloudSaveTags');
          const typedTitle = (inpTitle && inpTitle.value.trim()) ? inpTitle.value.trim() : '';
          const slides = (this.isLessonPlaylistActive && Array.isArray(this.lessonPlaylistSlides) && this.lessonPlaylistSlides.length > 0)
            ? (this.saveCurrentSlideIntoPlaylist(), this._fastCloneSlideValue(this.lessonPlaylistSlides))
            : [this.serializeFullSlideState(typedTitle || '노트')];
          const rawTitle = typedTitle || this._allocateNextLocalAutoDateTimeTitle();
          const rawTags = (inpTags && inpTags.value.trim()) ? inpTags.value.trim() : '#노트';
          this.exportGraphlyDeckFile(rawTitle, rawTags, slides).then((savedPack) => {
            if (savedPack && typeof this._markWorkspaceCleanBaseline === 'function') {
              this._markWorkspaceCleanBaseline();
            }
          });
        };
      }
      if (btnImportFile && inpImportFile) {
        btnImportFile.addEventListener('pointerenter', () => {
          if (typeof this._prewarmDefaultCursorOnButtonHover === 'function') this._prewarmDefaultCursorOnButtonHover();
        });
        btnImportFile.addEventListener('pointerdown', () => {
          if (typeof this._prewarmDefaultCursorOnButtonHover === 'function') this._prewarmDefaultCursorOnButtonHover();
        });
        btnImportFile.onclick = () => {
          this.isWaitingForFilePicker = true;
          this._filePickerOpenedAt = performance.now();
          if (typeof this._restoreDefaultCursorForFilePicker === 'function') {
            this._restoreDefaultCursorForFilePicker();
          }
          if (typeof this._syncGraphlyFileInputAcceptForDevice === 'function') {
            this._syncGraphlyFileInputAcceptForDevice(inpImportFile, '.graphly');
          }
          inpImportFile.value = '';
          inpImportFile.click();
        };
        inpImportFile.addEventListener('cancel', () => {
          if (typeof this._finishWaitingForFilePicker === 'function') {
            this._finishWaitingForFilePicker();
          }
        });
        inpImportFile.onchange = (e) => {
          if (typeof this._finishWaitingForFilePicker === 'function') {
            this._finishWaitingForFilePicker();
          } else {
            this.isWaitingForFilePicker = false;
          }
          const file = e.target.files && e.target.files[0];
          if (file) this.importGraphlyDeckFile(file);
        };
      }

      // 화면에 .graphly 파일을 드래그 앤 드롭해도 0.1초 만에 즉시 열리도록 지원! (단, 클라우드 보관함 창이나 뷰어/리플레이 열람 중에는 차단)
      if (!this._graphlyDropListenerAttached) {
        this._graphlyDropListenerAttached = true;
        window.addEventListener('drop', (e) => {
          if (typeof this._isViewerOrReplayBlockingEdit === 'function' && this._isViewerOrReplayBlockingEdit()) {
            e.preventDefault();
            return;
          }
          const modalCloud = document.getElementById('modalCloudHub');
          if (modalCloud && modalCloud.classList.contains('show')) return;
          if (!e.dataTransfer || !e.dataTransfer.files || !e.dataTransfer.files.length) return;
          const files = Array.from(e.dataTransfer.files);
          const graphlyFile = files.find(f => f && this._isGraphlyFileName(f.name));
          if (graphlyFile) {
            e.preventDefault();
            e.stopPropagation();
            if (typeof this._resetPdfDropOverlayState === 'function') {
              this._resetPdfDropOverlayState();
            } else {
              const dropOverlay = document.getElementById('pdfDropOverlay');
              if (dropOverlay) dropOverlay.style.display = 'none';
            }
            if (typeof this._blockActionDuringAudioRecording === 'function' && this._blockActionDuringAudioRecording('⚠️ 녹화 중에는 다른 수업 파일을 열 수 없습니다. 녹화를 종료한 뒤 열어 주세요.')) {
              return;
            }
            this.importGraphlyDeckFile(graphlyFile);
          }
        }, true);
      }

      // 수업 슬라이드(캔버스 묶음) 상단 초슬림 바 바인딩
      const btnPrev = document.getElementById('btnPlaylistPrev');
      const btnNext = document.getElementById('btnPlaylistNext');
      const btnInfo = document.getElementById('btnPlaylistSlideInfo');
      const btnAddSlide = document.getElementById('btnPlaylistAddSlide');
      const btnNextPdfPage = document.getElementById('btnPlaylistNextPdfPage');
      const btnPlaylistOpenPdf = document.getElementById('btnPlaylistOpenPdf');
      const btnToggleSelectMode = document.getElementById('btnPlaylistToggleSelectMode');
      const btnConfirmSelectedDel = document.getElementById('btnPlaylistConfirmSelectedDelete');
      const btnClearAllSlides = document.getElementById('btnPlaylistClearAll');
      const btnHidePlaylistBar = document.getElementById('btnPlaylistHideBar');
      const btnClosePlaylist = document.getElementById('btnPlaylistClose');
      const btnMiniTab = document.getElementById('topSlideBarMiniTab');

      if (btnNextPdfPage) {
        btnNextPdfPage.onclick = (e) => {
          if (e && e.stopPropagation) e.stopPropagation();
          this.appendNextPdfPageSlide();
        };
      }

      if (btnPlaylistOpenPdf) {
        btnPlaylistOpenPdf.onclick = (e) => {
          if (e && e.stopPropagation) e.stopPropagation();
          const autoNextSlide = this.hasAnyWorkspaceContent();
          this.resumeOrOpenCurrentPdf(autoNextSlide, { startInPanMode: true });
        };
      }

      const btnPlaylistDelCur = document.getElementById('btnPlaylistDeleteCurrent');
      this.bindRepeatableStepButton(btnPrev, () => this.stepLessonPlaylist(-1), { minIntervalMs: 105 });
      this.bindRepeatableStepButton(btnNext, () => this.stepLessonPlaylist(1), { minIntervalMs: 105 });
      if (btnInfo) {
        btnInfo.onclick = (e) => {
          e.stopPropagation();
          this.toggleSlideGridPopover();
        };
      }
      if (btnPlaylistDelCur) {
        btnPlaylistDelCur.onclick = (e) => {
          e.stopPropagation();
          this.deletePlaylistSlideAt(this.lessonPlaylistIndex);
        };
      }
      if (btnAddSlide) {
        btnAddSlide.onclick = (e) => this.handleSmartAddSlideFromTopBar(e);
      }
      const btnMenuNextPdfPage = document.getElementById('btnAddSlideMenuNextPdfPage');
      const btnMenuPickPdf = document.getElementById('btnAddSlideMenuPickPdf');
      const btnMenuAppendCurrent = document.getElementById('btnAddSlideMenuAppendCurrent');
      const btnMenuBlankCanvas = document.getElementById('btnAddSlideMenuBlankCanvas');
      if (btnMenuNextPdfPage) {
        btnMenuNextPdfPage.onclick = (e) => {
          if (e && e.stopPropagation) e.stopPropagation();
          this._appendToCurrentSlideOnNextCrop = false;
          this._isAddSlideMenuOpen = false;
          this.syncLessonPlaylistNavBarUI();
          this.appendNextPdfPageSlide();
        };
      }
      if (btnMenuPickPdf) {
        btnMenuPickPdf.onclick = (e) => {
          if (e && e.stopPropagation) e.stopPropagation();
          this._appendToCurrentSlideOnNextCrop = false;
          this._isAddSlideMenuOpen = false;
          this.syncLessonPlaylistNavBarUI();
          const autoNextSlide = this.hasAnyWorkspaceContent();
          this.resumeOrOpenCurrentPdf(autoNextSlide, { startInPanMode: true });
        };
      }
      if (btnMenuAppendCurrent) {
        btnMenuAppendCurrent.onclick = (e) => {
          if (e && e.stopPropagation) e.stopPropagation();
          this._isAddSlideMenuOpen = false;
          this.syncLessonPlaylistNavBarUI();
          if (this.isAudioRecording || this.pdfPageBoardData || (this._suspendedPdfBoardState && this._suspendedPdfBoardState.pdfPageBoardData)) return;
          this._appendToCurrentSlideOnNextCrop = true;
          this._isReplacingViaNextCrop = false;
          this.resumeOrOpenCurrentPdf(false, { startInPanMode: true });
        };
      }
      if (btnMenuBlankCanvas) {
        btnMenuBlankCanvas.onclick = (e) => {
          if (e && e.stopPropagation) e.stopPropagation();
          this._appendToCurrentSlideOnNextCrop = false;
          this._isAddSlideMenuOpen = false;
          this.syncLessonPlaylistNavBarUI();
          this.handleNewCanvasButtonClick();
        };
      }
      if (typeof this._initSlideOverviewModalBindings === 'function') {
        this._initSlideOverviewModalBindings();
      }
      if (btnToggleSelectMode) {
        btnToggleSelectMode.onclick = (e) => {
          if (e && e.stopPropagation) e.stopPropagation();
          this.toggleSlideSelectDeleteMode();
        };
      }
      if (btnConfirmSelectedDel) {
        btnConfirmSelectedDel.onclick = (e) => {
          if (e && e.stopPropagation) e.stopPropagation();
          this.deleteSelectedPlaylistSlides();
        };
      }
      if (btnClearAllSlides) {
        btnClearAllSlides.onclick = (e) => {
          if (e && e.stopPropagation) e.stopPropagation();
          this._isSlideGridOpen = false;
          this._isSlideSelectDeleteMode = false;
          this._selectedSlideDeleteIndices = new Set();
          this.clearAllSlidesAndReset();
        };
      }
      if (btnHidePlaylistBar) {
        btnHidePlaylistBar.onclick = () => this.toggleTopSlideBarHidden(false);
      }
      if (btnMiniTab) {
        btnMiniTab.onclick = () => this.toggleTopSlideBarHidden(false);
      }
      if (btnClosePlaylist) {
        btnClosePlaylist.onclick = () => this.closeLessonPlaylistMode();
      }
      this.initAccidentalRefreshProtection();
    }

    _syncWorkspaceTitleInputs(nextTitle = '') {
      const clean = (typeof nextTitle === 'string') ? nextTitle.trim() : '';
      this._lastShareModalDeckTitle = clean;
      if (typeof document !== 'undefined') {
        const inpShare = document.getElementById('inputShareModalDeckTitle');
        if (inpShare) inpShare.value = clean;
        const inpCloud = document.getElementById('inputCloudSaveTitle');
        if (inpCloud) inpCloud.value = clean;
      }
    }

    closeCloudHubModal(options = null) {
      const shouldRestoreShare = Boolean(
        (!options || options.restoreShareModalIfFromExport !== false) &&
        this._returnToShareModalAfterCloudSave
      );
      this._returnToShareModalAfterCloudSave = false;
      this._pendingExportCloudFilter = null;
      this._renamingCloudFolderPath = null;
      this._renamingCloudItemId = null;
      if (typeof this.closeCloudItemSharePopover === 'function') {
        this.closeCloudItemSharePopover();
      }
      const moveMenuEl = document.getElementById('cloudMoveDropdownMenu');
      if (moveMenuEl) {
        moveMenuEl.style.display = 'none';
        moveMenuEl.style.height = '';
      }
      this._activeCloudMoveMenuMode = '';
      const rowNewFolder = document.getElementById('cloudNewFolderInlineRow');
      if (rowNewFolder) rowNewFolder.style.display = 'none';
      const modalCloud = document.getElementById('modalCloudHub');
      if (modalCloud) {
        if (
          typeof document !== 'undefined' &&
          document.activeElement &&
          modalCloud.contains(document.activeElement) &&
          typeof document.activeElement.blur === 'function'
        ) {
          try { document.activeElement.blur(); } catch (_) { }
        }
        modalCloud.classList.remove('show');
      }
      if (shouldRestoreShare) {
        if (typeof this._reopenShareModalPreservingState === 'function') {
          this._reopenShareModalPreservingState();
        } else {
          const modalShare = document.getElementById('modalShare');
          if (modalShare) modalShare.classList.add('show');
        }
      }
      this._syncModalVisualViewportKeyboard();
    }

    openCloudHubModal(options = null) {
      if (typeof this._blockActionDuringAudioRecording === 'function' && this._blockActionDuringAudioRecording()) return;
      const modalCloud = document.getElementById('modalCloudHub');
      if (!modalCloud) return;
      if (!this.isDrawerCollapsed && typeof this.closeDrawer === 'function') {
        this.closeDrawer();
      }
      if (options && options.fromExportModal) {
        this._returnToShareModalAfterCloudSave = true;
      } else {
        this._returnToShareModalAfterCloudSave = false;
        this._pendingExportCloudFilter = null;
        this._cloudExplorerSaveScope = 'all';
        this._cloudExplorerSaveRangeSpec = '';
      }
      if (this.isLessonPlaylistActive) {
        this.saveCurrentSlideIntoPlaylist();
      }
      if (this._selectedCloudExplorerKeys) {
        this._selectedCloudExplorerKeys.clear();
      }
      if (typeof this.closeCloudItemSharePopover === 'function') {
        this.closeCloudItemSharePopover();
      }
      const moveMenuEl = document.getElementById('cloudMoveDropdownMenu');
      if (moveMenuEl) {
        moveMenuEl.style.display = 'none';
        moveMenuEl.style.height = '';
      }
      this._activeCloudMoveMenuMode = '';
      this._clearCloudLibrarySearchInput();
      const chkAll = document.getElementById('chkCloudSelectAll');
      if (chkAll) chkAll.checked = false;
      const rowNewFolder = document.getElementById('cloudNewFolderInlineRow');
      if (rowNewFolder) rowNewFolder.style.display = 'none';
      if (typeof this._syncCloudExplorerScopeUI === 'function') {
        this._syncCloudExplorerScopeUI();
      }
      const inpCloudTitle = document.getElementById('inputCloudSaveTitle');
      const inpShareTitle = document.getElementById('inputShareModalDeckTitle');
      const rawLoadedMeta = (this._activeLoadedCloudLibraryMeta && this._activeLoadedCloudLibraryMeta.title)
        ? this._activeLoadedCloudLibraryMeta
        : null;
      const loadedCachedItem = (rawLoadedMeta && rawLoadedMeta.id && Array.isArray(this.myLibraryCache))
        ? this.myLibraryCache.find(x => x && x.id === rawLoadedMeta.id)
        : null;
      const loadedMeta = (loadedCachedItem && this._isCloudItemTrashed && this._isCloudItemTrashed(loadedCachedItem))
        ? null
        : rawLoadedMeta;
      const skipLoadedTitle = Boolean(options && options.skipLoadedMetaTitlePrefill);
      const hasExplicitPrefill = Boolean(options && typeof options.prefillTitle === 'string' && options.prefillTitle.trim());
      const prefillTitle = hasExplicitPrefill
        ? options.prefillTitle.trim()
        : (skipLoadedTitle
          ? ''
          : (((inpShareTitle && inpShareTitle.value.trim()) ? inpShareTitle.value.trim() : '') ||
            (this._lastShareModalDeckTitle || '') ||
            (loadedMeta ? String(loadedMeta.title).trim() : '')));
      if (!(options && options.keepCurrentFolder) && this._activeCloudFolder === '__TRASH__') {
        this._activeCloudFolder = '';
      }
      if (loadedMeta && loadedMeta.folder !== undefined && !(options && options.keepCurrentFolder)) {
        const targetFolder = String(loadedMeta.folder || '').trim();
        const allFolders = this.getCloudFoldersList();
        if (!targetFolder || allFolders.includes(targetFolder)) {
          this._activeCloudFolder = targetFolder;
        }
      }
      if (typeof this._ensureCloudRollbackIndexHydrated === 'function') {
        this._ensureCloudRollbackIndexHydrated().then((changed) => {
          if (changed && modalCloud.classList.contains('show')) {
            this.renderMyLibraryList();
          }
        }).catch(() => { });
      }
      if (inpCloudTitle) {
        inpCloudTitle.value = prefillTitle;
      }
      modalCloud.classList.add('show');
      this._resetCloudExplorerScrollOnNextRender = true;
      this._syncModalVisualViewportKeyboard();
      this.syncCloudAuthUI();
      this.renderMyLibraryList();
      if (inpCloudTitle) {
        inpCloudTitle.value = prefillTitle;
      }
      const syncUid = (this.cloudUser && this.cloudUser.uid) ? String(this.cloudUser.uid) : '';
      const syncTask = this.verifyActiveDeviceSessionLock().then((valid) => {
        if (valid && this.cloudUser && this.cloudUser.uid === syncUid) {
          return this.fetchMyLibraryFromCloud();
        }
        return null;
      }).catch(() => null);
      this._inflightLibrarySyncPromise = syncTask;
      syncTask.finally(() => {
        if (this._inflightLibrarySyncPromise === syncTask) {
          this._inflightLibrarySyncPromise = null;
        }
      });
    }

    async _awaitPendingLibrarySyncBeforeWrite() {
      if (!this.cloudUser || !this.cloudUser.uid) return;
      if (typeof window !== 'undefined' && window.location && !/^https?:$/i.test(window.location.protocol)) return;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
      const curUid = String(this.cloudUser.uid);
      let waitTarget = this._inflightLibrarySyncPromise ||
        ((this._inflightLibraryFetchObj && this._inflightLibraryFetchObj.uid === curUid) ? this._inflightLibraryFetchObj.promise : null);
      if (!waitTarget && this._librarySyncedOnceUid !== curUid) {
        waitTarget = this.fetchMyLibraryFromCloud();
      }
      if (waitTarget) {
        try {
          await Promise.race([
            waitTarget,
            new Promise((resolve) => setTimeout(resolve, 3500))
          ]);
        } catch (_) { }
      }
    }

    openNewCloudFolderInput(parentPath = '') {
      if (!this.cloudUser || !this.cloudUser.uid) {
        this.promptCloudLoginForLibrary('🔒 폴더 관리는 로그인 후 이용할 수 있습니다.');
        return;
      }
      const rowNewFolder = document.getElementById('cloudNewFolderInlineRow');
      const lblTarget = document.getElementById('lblNewCloudFolderTarget');
      const inpNewFolder = document.getElementById('inputNewCloudFolderName');
      if (!rowNewFolder) return;

      this._newFolderParentPath = String(parentPath || '').trim();
      if (lblTarget) {
        const parentShort = this._newFolderParentPath
          ? this._cleanCloudFolderDisplayLabel(this._newFolderParentPath.split('/').pop())
          : '내 클라우드';
        lblTarget.textContent = parentShort;
        lblTarget.title = `${parentShort} 안에 새 폴더 생성`;
      }
      if (inpNewFolder) {
        inpNewFolder.placeholder = '새 폴더 이름 입력 후 Enter';
        inpNewFolder.value = '';
      }
      rowNewFolder.style.display = 'flex';
      if (inpNewFolder) {
        setTimeout(() => inpNewFolder.focus(), 30);
      }
    }

    _getCloudFoldersStorageKey() {
      if (!this.cloudUser || !this.cloudUser.uid) return null;
      return `graphly_cloud_folders_v1_${this.cloudUser.uid}`;
    }

    _syncCloudExplorerSortButtonUI() {
      const btnSort = document.getElementById('btnCloudSortToggle');
      const lblSort = document.getElementById('lblCloudSortToggle');
      const isName = (this._cloudExplorerSortMode === 'name');
      const label = isName ? '이름순' : '최신순';
      if (lblSort) {
        lblSort.textContent = label;
      } else if (btnSort) {
        const sp = btnSort.querySelector('span');
        if (sp) sp.textContent = label;
      }
      if (btnSort) {
        btnSort.title = isName
          ? '이름순 정렬 (클릭 시 최신순)'
          : '최신순 정렬 (클릭 시 이름순)';
      }
    }

    _getCloudNaturalCollator() {
      if (this._cloudNaturalCollator === undefined) {
        try {
          this._cloudNaturalCollator = new Intl.Collator('ko', { numeric: true, sensitivity: 'base' });
        } catch (e) {
          this._cloudNaturalCollator = null;
        }
      }
      return this._cloudNaturalCollator;
    }

    _compareCloudStringsNatural(a, b) {
      const sa = String(a || '').trim();
      const sb = String(b || '').trim();
      const col = this._getCloudNaturalCollator();
      if (col) return col.compare(sa, sb);
      return sa.localeCompare(sb, 'ko', { numeric: true, sensitivity: 'base' });
    }

    _getCloudItemEffectiveTimestamp(it) {
      if (!it) return 0;
      return Number(it.vaultUpdatedAt) || Number(it.updatedAt) || Number(it.createdAt) || 0;
    }

    _sortCloudLibraryItemsInPlace(arr) {
      if (!Array.isArray(arr)) return arr;
      arr.sort((a, b) => this._getCloudItemEffectiveTimestamp(b) - this._getCloudItemEffectiveTimestamp(a));
      return arr;
    }

    _formatCloudItemSavedAtTooltip(it) {
      const rawTitle = String((it && it.title) || '제목 없음').trim() || '제목 없음';
      const ts = this._getCloudItemEffectiveTimestamp(it);
      if (!(ts > 0)) return rawTitle;
      const d = new Date(ts);
      if (Number.isNaN(d.getTime())) return rawTitle;
      const pad2 = (n) => String(n).padStart(2, '0');
      const stamp = `${d.getFullYear()}.${pad2(d.getMonth() + 1)}.${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
      return `${rawTitle} · 최종 저장: ${stamp}`;
    }

    _getOrderedSelectedCloudKeys() {
      if (!this._selectedCloudExplorerKeys || this._selectedCloudExplorerKeys.size === 0) return [];
      const rawKeys = Array.from(this._selectedCloudExplorerKeys);
      const visOrder = Array.isArray(this._currentVisibleCloudKeys) ? this._currentVisibleCloudKeys : [];
      if (!visOrder.length) return rawKeys;
      const visSet = new Set(visOrder);
      return [
        ...visOrder.filter(k => this._selectedCloudExplorerKeys.has(k)),
        ...rawKeys.filter(k => !visSet.has(k))
      ];
    }

    _isPlaylistSpacePath(rawPath) {
      const clean = String(rawPath || '').trim().replace(/^\/+|\/+$/g, '');
      return /^__PLAYLISTS__(?:\/|$)/i.test(clean);
    }

    _isPlaylistSubfolderPath(rawPath) {
      const clean = String(rawPath || '').trim().replace(/^\/+|\/+$/g, '');
      return /^__PLAYLISTS__\/.+/i.test(clean);
    }

    _normalizePlaylistItemFolderInPlace(item) {
      if (!item || typeof item !== 'object') return item;
      if (item.isRefPlaylist) {
        const isTrashed = this._isCloudItemTrashed(item);
        const rawCandidate = (isTrashed && item.originalFolder !== undefined)
          ? String(item.originalFolder || '').trim().replace(/^\/+|\/+$/g, '')
          : String(item.folder || '').trim().replace(/^\/+|\/+$/g, '');
        let norm = '__PLAYLISTS__';
        if (/^__PLAYLISTS__\/.+/i.test(rawCandidate)) {
          norm = '__PLAYLISTS__/' + rawCandidate.replace(/^__PLAYLISTS__\/+/i, '');
        }
        item.folder = norm;
        if (isTrashed) {
          item.originalFolder = norm;
        }
      }
      return item;
    }

    getNoteCloudFoldersList() {
      return this.getCloudFoldersList().filter(f => !this._isPlaylistSpacePath(f));
    }

    getPlaylistCloudSubfoldersList() {
      return this.getCloudFoldersList().filter(f => this._isPlaylistSubfolderPath(f));
    }

    getCloudFoldersList() {
      if (!this.cloudUser || !this.cloudUser.uid) return [];
      const canonicalByLower = new Map();
      const orderedPaths = [];
      const addWithParents = (rawPath) => {
        const clean = String(rawPath || '').trim().replace(/^\/+|\/+$/g, '');
        if (!clean) return;
        const parts = clean.split('/').map(s => s.trim()).filter(Boolean);
        if (!parts.length) return;
        if (/^__PLAYLISTS__$/i.test(parts[0])) {
          parts[0] = '__PLAYLISTS__';
          if (parts.length === 1) return;
        }
        let accum = '';
        for (let i = 0; i < parts.length; i++) {
          const cand = accum ? `${accum}/${parts[i]}` : parts[i];
          if (i === 0 && cand === '__PLAYLISTS__') {
            accum = '__PLAYLISTS__';
            continue;
          }
          const lower = cand.toLowerCase();
          if (canonicalByLower.has(lower)) {
            accum = canonicalByLower.get(lower);
          } else {
            accum = cand;
            canonicalByLower.set(lower, accum);
            orderedPaths.push(accum);
          }
        }
      };
      try {
        const key = this._getCloudFoldersStorageKey();
        const saved = key ? localStorage.getItem(key) : null;
        if (saved) {
          const parsed = JSON.parse(saved);
          if (Array.isArray(parsed)) {
            parsed.forEach(f => addWithParents(f));
          }
        }
      } catch (e) { }
      if (Array.isArray(this.myLibraryCache)) {
        this.myLibraryCache.forEach(it => {
          if (it && this._isOwnedByCurrentCloudUser(it)) {
            this._normalizePlaylistItemFolderInPlace(it);
            addWithParents(it.folder);
          }
        });
      }
      return orderedPaths;
    }

    _ensureCloudFolderPathRegistered(rawFolderPath, syncToCloud = true) {
      const clean = String(rawFolderPath || '').trim().replace(/^\/+|\/+$/g, '');
      if (!clean) return '';
      const parts = clean.split('/').map(s => s.trim()).filter(Boolean);
      if (!parts.length) return '';
      if (/^__PLAYLISTS__$/i.test(parts[0])) {
        parts[0] = '__PLAYLISTS__';
        if (parts.length === 1) return '__PLAYLISTS__';
      }
      const list = this.getCloudFoldersList();
      const lowerMap = new Map();
      list.forEach(f => lowerMap.set(f.toLowerCase(), f));
      let accum = '';
      let changed = false;
      for (let i = 0; i < parts.length; i++) {
        const cand = accum ? `${accum}/${parts[i]}` : parts[i];
        if (i === 0 && cand === '__PLAYLISTS__') {
          accum = '__PLAYLISTS__';
          continue;
        }
        const existing = lowerMap.get(cand.toLowerCase());
        if (existing) {
          accum = existing;
        } else {
          accum = cand;
          list.push(accum);
          lowerMap.set(accum.toLowerCase(), accum);
          changed = true;
        }
      }
      if (changed) {
        this._saveCloudFoldersList(list, syncToCloud);
      }
      return accum;
    }

    _saveCloudFoldersList(folders, syncToCloud = true) {
      if (!this.cloudUser || !this.cloudUser.uid) return;
      const curUid = this.cloudUser.uid;
      const unique = Array.from(new Set(
        (folders || [])
          .map(f => {
            const c = String(f || '').trim().replace(/^\/+|\/+$/g, '');
            if (!c || /^__PLAYLISTS__$/i.test(c)) return '';
            if (/^__PLAYLISTS__\//i.test(c)) {
              return '__PLAYLISTS__/' + c.replace(/^__PLAYLISTS__\/+/i, '');
            }
            return c;
          })
          .filter(Boolean)
      ));
      try {
        const key = this._getCloudFoldersStorageKey();
        if (key) {
          localStorage.setItem(key, JSON.stringify(unique));
        }
      } catch (e) { }
      if (syncToCloud && this._canSyncCustomGraphsToFirestore() && typeof this._firestoreRestWriteSingleDoc === 'function') {
        const docId = `folders_${curUid}`;
        const payload = JSON.stringify({
          uid: curUid,
          folders: unique,
          updatedAt: Date.now()
        });
        const p = this._firestoreRestWriteSingleDoc('user_preferences', docId, payload, { ownerUid: curUid }).catch(async (err) => {
          const msg = String((err && err.message) || '');
          if (msg.includes('401') && this._fbAuth && this._fbAuth.currentUser && typeof this._fbAuth.currentUser.getIdToken === 'function') {
            try {
              await this._fbAuth.currentUser.getIdToken(true);
              if (this.cloudUser && this.cloudUser.uid === curUid) {
                await this._firestoreRestWriteSingleDoc('user_preferences', docId, payload, { ownerUid: curUid });
              }
            } catch (_) { }
          }
        }).finally(() => {
          if (this._inflightFoldersWritePromise === p) {
            this._inflightFoldersWritePromise = null;
          }
        });
        this._inflightFoldersWritePromise = p;
        return p;
      }
    }

    _isCloudLibraryItemManifestOnly(item) {
      return Boolean(
        item && (
          item.isRefPlaylist ||
          item._isVaultLayered ||
          (item.vaultKeys && item.vaultKeys.skeletonKey) ||
          (item._isChunked && Number(item._chunkCount) > 0 && item._chunkDocPrefix)
        )
      );
    }

    async _mergeLatestRemoteLibraryManifestIntoItem(item, preserveLocalFields = null) {
      if (!item || !item.id || !this.cloudUser || !this.cloudUser.uid) return item;
      if (typeof window !== 'undefined' && window.location && !/^https?:$/i.test(window.location.protocol)) return item;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return item;
      try {
        let mHeaders = await this._buildFirestoreRestHeaders(false, true);
        const mUrl = `https://firestore.googleapis.com/v1/projects/${this._firebaseProjectId}/databases/(default)/documents/user_library/${encodeURIComponent(item.id)}`;
        let mRes = await fetch(mUrl, Object.keys(mHeaders).length ? { headers: mHeaders } : undefined);
        if (mRes && (mRes.status === 401 || mRes.status === 403) && this.cloudUser && this.cloudUser.uid) {
          mHeaders = await this._buildFirestoreRestHeaders(false, true, true);
          if (mHeaders.Authorization) {
            mRes = await fetch(mUrl, { headers: mHeaders });
          }
        }
        if (!mRes || !mRes.ok) return item;
        const mDoc = await mRes.json();
        const mInfo = await this._decodeFirestoreDocPayload(mDoc && mDoc.fields && mDoc.fields.jsonPayload);
        if (!mInfo || !mInfo.ok || !mInfo.utf8Text) return item;
        const remoteM = JSON.parse(mInfo.utf8Text);
        if (!remoteM || typeof remoteM !== 'object' || !this._isOwnedByCurrentCloudUser(remoteM)) return item;

        const keep = (preserveLocalFields && typeof preserveLocalFields === 'object') ? preserveLocalFields : {};
        if (!keep.title && typeof remoteM.title === 'string' && remoteM.title.trim()) {
          item.title = remoteM.title;
        }
        if (!keep.folder && remoteM.folder !== undefined) {
          item.folder = remoteM.folder || '';
        }
        if (!keep.tags && remoteM.tags !== undefined) {
          item.tags = remoteM.tags || '';
        }
        if (!keep.deletedAt) {
          if (Number(remoteM.deletedAt) > 0) {
            item.deletedAt = Number(remoteM.deletedAt);
            item.originalFolder = String(
              remoteM.originalFolder !== undefined ? remoteM.originalFolder : (remoteM.folder || '')
            ).trim();
          } else {
            delete item.deletedAt;
            delete item.originalFolder;
          }
        }

        if (remoteM.isRefPlaylist) {
          item.isRefPlaylist = true;
          item.byteSize = 0;
          item.rawByteSize = 0;
          const remUpd = Number(remoteM.updatedAt || remoteM.vaultUpdatedAt) || 0;
          const locUpd = Number(item.updatedAt || item.vaultUpdatedAt) || 0;
          if (!keep.playlistRefs && Array.isArray(remoteM.playlistRefs) && (remUpd >= locUpd || !Array.isArray(item.playlistRefs))) {
            item.playlistRefs = remoteM.playlistRefs;
            if (Number(remoteM.slideCount) > 0) item.slideCount = Number(remoteM.slideCount);
            if (typeof remoteM.summary === 'string' && remoteM.summary) item.summary = remoteM.summary;
          }
          if (remoteM.playlistShareVaultKeys && typeof remoteM.playlistShareVaultKeys === 'object') {
            item.playlistShareVaultKeys = {
              ...(item.playlistShareVaultKeys || {}),
              ...remoteM.playlistShareVaultKeys
            };
          }
        }
        if (remoteM.vaultKeys && remoteM.vaultKeys.skeletonKey) {
          item.vaultKeys = { ...remoteM.vaultKeys };
        }
        const remoteVaultTs = Number(remoteM.vaultUpdatedAt) || 0;
        const localVaultTs = Number(item.vaultUpdatedAt) || 0;
        if (remoteVaultTs >= localVaultTs) {
          if (remoteM.vaultLayerMeta && typeof remoteM.vaultLayerMeta === 'object') {
            item.vaultLayerMeta = remoteM.vaultLayerMeta;
          }
          if (Number(remoteM.byteSize) > 0 || item.byteSize === undefined) item.byteSize = Number(remoteM.byteSize) || 0;
          if (Number(remoteM.rawByteSize) > 0 || item.rawByteSize === undefined) item.rawByteSize = Number(remoteM.rawByteSize) || 0;
          if (Number(remoteM.slideCount) > 0) item.slideCount = Number(remoteM.slideCount);
          if (remoteM.isPlaylist !== undefined) item.isPlaylist = Boolean(remoteM.isPlaylist);
          if (typeof remoteM.summary === 'string' && remoteM.summary) item.summary = remoteM.summary;
          if (remoteVaultTs > 0) item.vaultUpdatedAt = remoteVaultTs;
        }
        item._isVaultLayered = Boolean(remoteM._isVaultLayered || item._isVaultLayered || (item.vaultKeys && item.vaultKeys.skeletonKey));
        item._vaultEmptySeeded = Boolean(remoteM._vaultEmptySeeded || item._vaultEmptySeeded);

        if (!item._isVaultLayered) {
          if (remoteM._isChunked && remoteM._chunkDocPrefix && Number(remoteM._chunkCount) > 0) {
            item._isChunked = true;
            item._chunkCollection = remoteM._chunkCollection || item._chunkCollection || 'user_library';
            item._chunkDocPrefix = remoteM._chunkDocPrefix;
            item._chunkCount = Number(remoteM._chunkCount);
            if (remoteM._hasLazyAudio) {
              item._hasLazyAudio = true;
              item._audioChunkCollection = remoteM._audioChunkCollection || 'user_library';
              item._audioChunkPrefix = remoteM._audioChunkPrefix || '';
              item._audioChunkCount = Number(remoteM._audioChunkCount) || 0;
            }
          } else if (!item.playlistSlides && !item.slideData) {
            if (Array.isArray(remoteM.playlistSlides) && remoteM.playlistSlides.length > 0) {
              item.playlistSlides = remoteM.playlistSlides;
            } else if (remoteM.slideData) {
              item.slideData = remoteM.slideData;
            }
          }
        }

        const mergedLinks = this._mergeShareLinksMaps(item._shareLinksMap, remoteM._shareLinksMap);
        if (Object.keys(mergedLinks).length > 0) {
          item._shareLinksMap = mergedLinks;
        }
        const mergedPermId = String(remoteM.linkedShareId || item.linkedShareId || '');
        if (mergedPermId) {
          item.linkedShareId = mergedPermId;
        }
        const remTempExp = Number(remoteM._tempShareExpiresAt) || 0;
        const locTempExp = Number(item._tempShareExpiresAt) || 0;
        if (remoteM._tempShareId && (!item._tempShareId || remTempExp >= locTempExp)) {
          item._tempShareId = remoteM._tempShareId;
          item._tempShareExpiresAt = remTempExp;
        }

        if (Array.isArray(this.myLibraryCache)) {
          const cIdx = this.myLibraryCache.findIndex(x => x && x.id === item.id);
          if (cIdx >= 0 && this.myLibraryCache[cIdx] !== item) {
            this.myLibraryCache[cIdx] = Object.assign(this.myLibraryCache[cIdx], item);
          }
        }
      } catch (_) { }
      return item;
    }

    async _persistCloudItemMetadataBatch(items, options = null) {
      if (!Array.isArray(items) || !items.length) return;
      const BATCH_SIZE = 6;
      for (let i = 0; i < items.length; i += BATCH_SIZE) {
        const slice = items.slice(i, i + BATCH_SIZE).filter(it => it && it.id);
        if (!slice.length) continue;
        await Promise.all(slice.map(it => this._persistCloudItemMetadataChange(it, options).catch(() => { })));
      }
      this._saveMyLibraryCacheForCurrentUser();
    }

    async _persistCloudItemMetadataChange(item, options = null) {
      if (!item || !item.id) return;
      const throwOnWriteError = Boolean(options && options.throwOnWriteError);
      const preserveDeletedState = Boolean(options && options.preserveDeletedState);
      if (this._activeLoadedCloudLibraryMeta && this._activeLoadedCloudLibraryMeta.id === item.id) {
        if (this._isCloudItemTrashed(item)) {
          this._activeLoadedCloudLibraryMeta = null;
        } else {
          this._activeLoadedCloudLibraryMeta = {
            ...this._activeLoadedCloudLibraryMeta,
            title: String(item.title || '').trim(),
            folder: String(item.folder || '').trim(),
            tags: String(item.tags || '').trim()
          };
          this._syncWorkspaceTitleInputs(this._activeLoadedCloudLibraryMeta.title);
        }
      }
      try {
        const localKey = 'graphly_full_doc_' + item.id;
        const localRaw = (typeof this._idbCacheGet === 'function' ? await this._idbCacheGet(localKey) : null) || localStorage.getItem(localKey);
        if (localRaw) {
          const uncomp = typeof localRaw === 'string' ? await this._decompressJsonStringGzipBase64(localRaw) : JSON.stringify(localRaw);
          const parsed = typeof uncomp === 'string' ? JSON.parse(uncomp) : uncomp;
          if (parsed && typeof parsed === 'object') {
            parsed.title = item.title;
            parsed.folder = item.folder || '';
            parsed.tags = item.tags || '';
            if (this._isCloudItemTrashed(item)) {
              parsed.deletedAt = Number(item.deletedAt);
              parsed.originalFolder = String(item.originalFolder || '').trim();
            } else {
              delete parsed.deletedAt;
              delete parsed.originalFolder;
            }
            parsed.updatedAt = Date.now();
            if (typeof this._idbCacheSet === 'function') {
              const compUpdated = await this._compressJsonStringGzipBase64(JSON.stringify(parsed));
              await this._idbCacheSet(localKey, compUpdated);
            }
          }
        }
      } catch (e) { }
      try {
        await this._mergeLatestRemoteLibraryManifestIntoItem(item, {
          title: true,
          folder: true,
          tags: true,
          deletedAt: preserveDeletedState
        });
        const ownerOpt = (item.ownerUid && this._isOwnedByCurrentCloudUser(item))
          ? item.ownerUid
          : ((this.cloudUser && this.cloudUser.uid) ? this.cloudUser.uid : '');
        if (this._isCloudLibraryItemManifestOnly(item)) {
          item.updatedAt = Date.now();
          const manifestObj = {
            ...item,
            slideData: null,
            playlistSlides: null,
            updatedAt: item.updatedAt
          };
          await this._firestoreRestWriteSingleDoc('user_library', item.id, JSON.stringify(manifestObj), ownerOpt ? { ownerUid: ownerOpt, expireAtMs: 0 } : null);
        } else {
          item.updatedAt = Date.now();
          await this._firestoreRestWrite('user_library', item.id, item);
        }
      } catch (e) {
        if (throwOnWriteError) throw e;
      }
    }

    _getCloudTrashRetentionMs() {
      return 7 * 24 * 60 * 60 * 1000;
    }

    _isCloudItemTrashed(item) {
      return Boolean(item && Number(item.deletedAt) > 0);
    }

    _isCloudTrashViewActive() {
      return String(this._activeCloudFolder || '').trim() === '__TRASH__';
    }

    _getCloudItemTrashRemainingDays(item, nowMs = Date.now()) {
      if (!this._isCloudItemTrashed(item)) return 0;
      const expireAt = Number(item.deletedAt) + this._getCloudTrashRetentionMs();
      const remMs = expireAt - nowMs;
      if (remMs <= 0) return 0;
      return Math.max(1, Math.min(7, Math.ceil(remMs / (24 * 60 * 60 * 1000))));
    }

    getUserCloudTrashSummary() {
      const items = [];
      let bytes = 0;
      if (Array.isArray(this.myLibraryCache)) {
        for (let i = 0; i < this.myLibraryCache.length; i++) {
          const it = this.myLibraryCache[i];
          if (!it || !this._isOwnedByCurrentCloudUser(it) || !this._isCloudItemTrashed(it)) continue;
          items.push(it);
          const sz = it.isRefPlaylist ? 0 : (Number(it.byteSize) || Number(it.rawByteSize) || 0);
          bytes += Math.max(0, sz);
        }
      }
      return { count: items.length, bytes, items };
    }

    _setCloudInlineUndoBanner(bannerSpec = null) {
      if (this._cloudInlineUndoBannerTimer) {
        clearTimeout(this._cloudInlineUndoBannerTimer);
        this._cloudInlineUndoBannerTimer = null;
      }
      if (!bannerSpec || typeof bannerSpec !== 'object') {
        this._cloudInlineUndoBanner = null;
        return;
      }
      const ttlMs = Math.max(4000, Number(bannerSpec.durationMs) || 12000);
      this._cloudInlineUndoBanner = {
        ...bannerSpec,
        uid: (this.cloudUser && this.cloudUser.uid) ? String(this.cloudUser.uid) : '',
        expiresAt: Date.now() + ttlMs
      };
      this._cloudInlineUndoBannerTimer = setTimeout(() => {
        this._cloudInlineUndoBannerTimer = null;
        if (this._cloudInlineUndoBanner && Date.now() >= this._cloudInlineUndoBanner.expiresAt) {
          this._cloudInlineUndoBanner = null;
          const modalCloud = (typeof document !== 'undefined') ? document.getElementById('modalCloudHub') : null;
          if (modalCloud && modalCloud.classList.contains('show')) {
            this.renderMyLibraryList();
          }
        }
      }, ttlMs + 60);
    }

    // 같은 폴더 안에 동일한 이름(대소문자/앞뒤공백 무시)의 활성 파일이 이미 존재하는지 검사 (휴지통 항목 제외)
    _findDuplicateCloudItem(title, folderPath = '', excludeId = null) {
      const normTitle = String(title || '').trim().toLowerCase();
      const normFolder = String(folderPath || '').trim().toLowerCase();
      if (!normTitle || !Array.isArray(this.myLibraryCache)) return null;
      return this.myLibraryCache.find(it => {
        if (!it || !this._isOwnedByCurrentCloudUser(it) || this._isCloudItemTrashed(it)) return false;
        if (excludeId && it.id === excludeId) return false;
        const itFolder = String(it.folder || '').trim().toLowerCase();
        const itTitle = String(it.title || '').trim().toLowerCase();
        return itFolder === normFolder && itTitle === normTitle;
      }) || null;
    }

    // 같은 폴더 안에서 사용 가능한 다음 번호 이름 생성 — 예: "파일명 (2)", "파일명 (3)"
    _getNextAvailableCloudTitle(baseTitle, folderPath = '', excludeId = null) {
      const cleanBase = String(baseTitle || '수업 노트').trim().replace(/\s*\(\d+\)$/, '').trim() || '수업 노트';
      if (!this._findDuplicateCloudItem(cleanBase, folderPath, excludeId)) {
        return cleanBase;
      }
      let n = 2;
      while (n < 1000) {
        const candidate = `${cleanBase} (${n})`;
        if (!this._findDuplicateCloudItem(candidate, folderPath, excludeId)) {
          return candidate;
        }
        n++;
      }
      return `${cleanBase} (${Date.now().toString().slice(-4)})`;
    }

    async _cleanupCloudItemChunks(item) {
      if (!item) return;
      const primaryCol = item._chunkCollection || 'shared_workspaces';
      try {
        const tasks = [];
        if (item._isChunked && item._chunkCount && item._chunkDocPrefix) {
          for (let i = 0; i < item._chunkCount; i++) {
            const cId = `${item._chunkDocPrefix}${i}`;
            tasks.push(this._firestoreRestDeleteDoc(primaryCol, cId).catch(() => { }));
            if (primaryCol !== 'shared_workspaces') {
              tasks.push(this._firestoreRestDeleteDoc('shared_workspaces', cId).catch(() => { }));
            }
          }
        }
        if (item._hasLazyAudio && item._audioChunkCount && item._audioChunkPrefix) {
          const audioCol = item._audioChunkCollection || primaryCol || 'shared_workspaces';
          for (let i = 0; i < item._audioChunkCount; i++) {
            tasks.push(this._firestoreRestDeleteDoc(audioCol, `${item._audioChunkPrefix}${i}`).catch(() => { }));
          }
        }
        await Promise.all(tasks);
      } catch (e) { }
    }

    async _runWithBatchPinnedPdfSafe(asyncFn) {
      return (typeof this._withBatchPinnedPdfDocUids === 'function')
        ? await this._withBatchPinnedPdfDocUids(asyncFn)
        : await asyncFn();
    }

    _dismissExistingCloudDupResolveModal() {
      if (typeof document === 'undefined') return;
      const existingModal = document.getElementById('modalCloudDupResolve');
      if (!existingModal) return;
      if (typeof existingModal._forceCancelModal === 'function') {
        existingModal._forceCancelModal();
      } else if (existingModal.parentNode) {
        existingModal.parentNode.removeChild(existingModal);
      }
    }

    async _deleteCloudLibraryItemCompletely(item) {
      if (!item || !item.id) return;
      const delId = String(item.id);
      if (!(this._deletingCloudLibraryItemIds instanceof Set)) {
        this._deletingCloudLibraryItemIds = new Set();
      }
      this._deletingCloudLibraryItemIds.add(delId);
      try {
        if (this._activeCloudSharePopoverItemId === item.id && typeof this.closeCloudItemSharePopover === 'function') {
          this.closeCloudItemSharePopover();
        }
        if (this._activeLoadedCloudLibraryMeta && this._activeLoadedCloudLibraryMeta.id === item.id) {
          this._activeLoadedCloudLibraryMeta = null;
        }
        if (Array.isArray(this.myLibraryCache)) {
          this.myLibraryCache = this.myLibraryCache.filter(x => x && x.id !== item.id);
        }
        try {
          await Promise.race([
            this._mergeLatestRemoteLibraryManifestIntoItem(item, null),
            new Promise((r) => setTimeout(r, 3500))
          ]);
          if (Array.isArray(this.myLibraryCache)) {
            this.myLibraryCache = this.myLibraryCache.filter(x => x && x.id !== item.id);
          }
        } catch (_) { }
        try {
          localStorage.removeItem('graphly_full_doc_' + item.id);
        } catch (e) { }
        if (typeof this._idbCacheDelete === 'function') {
          await this._idbCacheDelete('graphly_full_doc_' + item.id).catch(() => { });
        }
        if (typeof this._removeCloudRollbackEntriesForItem === 'function') {
          await this._removeCloudRollbackEntriesForItem(item.id).catch(() => { });
        }
        // 1) 다중 삭제 도중 창 닫힘 시 본문 없는 유령 파일 잔류를 원천 차단하기 위해 user_library 매니페스트를 최우선 삭제
        try {
          await this._firestoreRestDeleteDoc('user_library', item.id);
        } catch (e) { }
        // 2) 이어서 연결된 공유 주소표 · 6채널 볼트 · 구버전 청크를 순차 청소 (firestore.rules에서 매니페스트 삭제 후에도 본인 ownerUid 기준 100% 삭제 허용)
        const shareIdsToPurge = new Set();
        if (item.linkedShareId) shareIdsToPurge.add(String(item.linkedShareId));
        if (item._tempShareId) shareIdsToPurge.add(String(item._tempShareId));
        if (item._shareLinksMap && typeof item._shareLinksMap === 'object') {
          Object.values(item._shareLinksMap).forEach((entry) => {
            if (entry && entry.shortId) {
              shareIdsToPurge.add(String(entry.shortId));
            }
            if (entry && entry.permShortId) {
              shareIdsToPurge.add(String(entry.permShortId));
            }
          });
        }
        if (shareIdsToPurge.size > 0) {
          const shareCleanupTasks = [];
          shareIdsToPurge.forEach((shareId) => {
            if (!shareId) return;
            if (this._activeSessionShareShortId === shareId) {
              this._resetActiveShareSessionCache();
            }
            try { localStorage.removeItem('graphly_cloud_share_' + shareId); } catch (e) { }
            try { localStorage.removeItem('graphly_full_doc_' + shareId); } catch (e) { }
            if (typeof this._idbCacheDelete === 'function') {
              shareCleanupTasks.push(this._idbCacheDelete('graphly_cloud_share_' + shareId).catch(() => { }));
              shareCleanupTasks.push(this._idbCacheDelete('graphly_full_doc_' + shareId).catch(() => { }));
            }
            shareCleanupTasks.push(this._firestoreRestDeleteDoc('shared_workspaces', shareId).catch(() => { }));
          });
          await Promise.all(shareCleanupTasks);
        }
        if (item.playlistShareVaultKeys && typeof item.playlistShareVaultKeys === 'object') {
          const plVaultKeys = Array.from(new Set(Object.values(item.playlistShareVaultKeys).filter(Boolean)));
          await Promise.all(plVaultKeys.map(vk => this._deleteCloudVaultSingleLayerFromServerSafe(vk)));
        }
        if (!item.isRefPlaylist && item.vaultKeys && typeof this._deleteCloudVaultLayersFromServer === 'function') {
          await this._deleteCloudVaultLayersFromServer(item).catch(() => { });
        }
        await this._cleanupCloudItemChunks(item);
      } finally {
        if (this._deletingCloudLibraryItemIds instanceof Set) {
          this._deletingCloudLibraryItemIds.delete(delId);
        }
      }
    }

    async _moveCloudLibraryItemsToTrash(items, options = {}) {
      const validItems = (Array.isArray(items) ? items : []).filter(it => (
        it && it.id && this._isOwnedByCurrentCloudUser(it) && !this._isCloudItemTrashed(it)
      ));
      const deletedFolders = Array.isArray(options && options.deletedFolders)
        ? options.deletedFolders.filter(Boolean)
        : [];
      if (!validItems.length) return [];
      if (!(this._trashedTransitionItemIds instanceof Set)) {
        this._trashedTransitionItemIds = new Set();
      }
      const movable = validItems.filter(it => !this._trashedTransitionItemIds.has(String(it.id)));
      if (!movable.length) return [];
      const nowMs = Date.now();
      const prevTitlesById = {};
      movable.forEach(it => {
        const idStr = String(it.id);
        this._trashedTransitionItemIds.add(idStr);
        prevTitlesById[idStr] = String(it.title || '');
        if (this._activeCloudSharePopoverItemId === it.id && typeof this.closeCloudItemSharePopover === 'function') {
          this.closeCloudItemSharePopover();
        }
        if (this._activeLoadedCloudLibraryMeta && this._activeLoadedCloudLibraryMeta.id === it.id) {
          this._activeLoadedCloudLibraryMeta = null;
        }
        it.originalFolder = String(it.folder || '').trim();
        it.deletedAt = nowMs;
      });
      this._saveMyLibraryCacheForCurrentUser();
      if (!(options && options.suppressUndoBanner)) {
        const firstTitle = String((movable[0] && movable[0].title) || '파일').trim();
        const label = movable.length === 1
          ? `[${firstTitle}] 항목을 휴지통으로 이동했습니다 (7일 보관)`
          : `${movable.length}개 파일을 휴지통으로 이동했습니다 (7일 보관)`;
        this._setCloudInlineUndoBanner({
          kind: 'trash',
          itemIds: movable.map(it => String(it.id)),
          restorableFolders: deletedFolders,
          prevTitlesById,
          label,
          actionLabel: '실행 취소'
        });
      }
      this.syncExportCloudFolderSelect();
      this.renderMyLibraryList();
      try {
        await this._persistCloudItemMetadataBatch(movable, { preserveDeletedState: true });
      } finally {
        movable.forEach(it => this._trashedTransitionItemIds.delete(String(it.id)));
      }
      return movable;
    }

    async _restoreCloudLibraryItemsFromTrash(items, options = {}) {
      const validItems = (Array.isArray(items) ? items : []).filter(it => (
        it && it.id && this._isOwnedByCurrentCloudUser(it) && this._isCloudItemTrashed(it)
      ));
      if (!validItems.length) return [];
      if (!(this._trashedTransitionItemIds instanceof Set)) {
        this._trashedTransitionItemIds = new Set();
      }
      const restorable = validItems.filter(it => !this._trashedTransitionItemIds.has(String(it.id)));
      if (!restorable.length) return [];

      const extraFolders = Array.isArray(options && options.restoreFolders)
        ? options.restoreFolders.filter(Boolean)
        : [];
      extraFolders.forEach(fp => {
        this._ensureCloudFolderPathRegistered(fp, false);
      });

      let foldersChanged = extraFolders.length > 0;
      restorable.forEach(it => {
        const idStr = String(it.id);
        this._trashedTransitionItemIds.add(idStr);
        const origFolder = String(
          it.originalFolder !== undefined ? it.originalFolder : (it.folder || '')
        ).trim().replace(/^\/+|\/+$/g, '');
        let canonFolder = '';
        if (it.isRefPlaylist) {
          if (this._isPlaylistSubfolderPath(origFolder)) {
            const reg = this._ensureCloudFolderPathRegistered(origFolder, false);
            canonFolder = reg || ('__PLAYLISTS__/' + origFolder.replace(/^__PLAYLISTS__\/+/i, ''));
            foldersChanged = true;
          } else {
            canonFolder = '__PLAYLISTS__';
          }
        } else if (origFolder && origFolder !== '__TRASH__' && origFolder !== '__ALL_RECENT__' && origFolder !== '__UNCATEGORIZED__' && !this._isPlaylistSpacePath(origFolder)) {
          const reg = this._ensureCloudFolderPathRegistered(origFolder, false);
          canonFolder = reg || origFolder;
          foldersChanged = true;
        }
        delete it.deletedAt;
        delete it.originalFolder;
        it.folder = canonFolder;
        const desiredTitle = String(it.title || '수업 노트').trim() || '수업 노트';
        if (this._findDuplicateCloudItem(desiredTitle, canonFolder, it.id)) {
          it.title = this._getNextAvailableCloudTitle(desiredTitle, canonFolder, it.id);
        } else {
          it.title = desiredTitle;
        }
      });

      if (foldersChanged) {
        this._saveCloudFoldersList(this.getCloudFoldersList(), true);
      }
      if (this._selectedCloudExplorerKeys) {
        restorable.forEach(it => this._selectedCloudExplorerKeys.delete(`file:${it.id}`));
      }
      if (this._cloudInlineUndoBanner && this._cloudInlineUndoBanner.kind === 'trash') {
        this._setCloudInlineUndoBanner(null);
      }
      if (restorable[0] && restorable[0].id) {
        this._flashSavedLibraryItemRow(restorable[0].id, 1600);
      }
      this._saveMyLibraryCacheForCurrentUser();
      this.syncExportCloudFolderSelect();
      this.renderMyLibraryList();

      try {
        await this._persistCloudItemMetadataBatch(restorable, { preserveDeletedState: true });
      } finally {
        restorable.forEach(it => this._trashedTransitionItemIds.delete(String(it.id)));
      }
      return restorable;
    }

    async emptyCloudTrashWithConfirm(options = {}) {
      if (!this.cloudUser || !this.cloudUser.uid) return false;
      const reqUid = String(this.cloudUser.uid);
      const summary = this.getUserCloudTrashSummary();
      if (!summary.count) return false;
      const skipConfirm = Boolean(options && options.skipConfirm);
      const sizeStr = typeof this.formatBytesHuman === 'function'
        ? this.formatBytesHuman(summary.bytes)
        : `${summary.bytes} B`;
      if (!skipConfirm) {
        const hasLinkedShare = summary.items.some(it => (
          this._hasPermanentCloudItemShare(it) ||
          (typeof this._countActiveCloudItemShares === 'function' && this._countActiveCloudItemShares(it) > 0)
        ));
        const shareWarnHtml = hasLinkedShare
          ? '<br><span style="display:inline-flex;align-items:center;gap:4px;margin-top:6px;color:#dc2626;font-weight:700;"><svg width="13.5" height="13.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" style="flex-shrink:0;" aria-hidden="true"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg><span>연결된 공유 링크와 QR 코드도 함께 영구 비활성화됩니다.</span></span>'
          : '';
        const okEmpty = await this.promptCloudConfirmDialog({
          title: '휴지통을 비우시겠습니까?',
          descHtml: `휴지통에 있는 파일 <strong>${summary.count}개 (${sizeStr})</strong>를 모두 영구 삭제하고 클라우드 용량을 즉시 확보합니다.<br>영구 삭제된 파일은 복구할 수 없습니다.${shareWarnHtml}`,
          confirmLabel: `휴지통 비우기 (${sizeStr})`,
          cancelLabel: '취소',
          isDanger: true
        });
        if (!okEmpty) return false;
      }
      if (!this.cloudUser || this.cloudUser.uid !== reqUid) return false;

      const targetIds = new Set(summary.items.map(it => String(it.id)));
      if (!(this._deletingCloudLibraryItemIds instanceof Set)) {
        this._deletingCloudLibraryItemIds = new Set();
      }
      targetIds.forEach(id => this._deletingCloudLibraryItemIds.add(id));
      const itemsToPurge = [];
      if (Array.isArray(this.myLibraryCache)) {
        this.myLibraryCache = this.myLibraryCache.filter(it => {
          if (it && targetIds.has(String(it.id))) {
            itemsToPurge.push(it);
            return false;
          }
          return true;
        });
      }
      if (this._selectedCloudExplorerKeys) {
        targetIds.forEach(id => this._selectedCloudExplorerKeys.delete(`file:${id}`));
      }
      if (this._cloudInlineUndoBanner && this._cloudInlineUndoBanner.kind === 'trash') {
        this._setCloudInlineUndoBanner(null);
      }
      this._saveMyLibraryCacheForCurrentUser();
      this.renderMyLibraryList();

      try {
        for (const delItem of itemsToPurge) {
          if (!this.cloudUser || this.cloudUser.uid !== reqUid) break;
          try { await this._deleteCloudLibraryItemCompletely(delItem); } catch (_) { }
        }
      } finally {
        if (this._deletingCloudLibraryItemIds instanceof Set) {
          targetIds.forEach(id => this._deletingCloudLibraryItemIds.delete(id));
        }
      }
      return true;
    }

    async _sweepExpiredCloudTrashItemsInBackground(expectedUid) {
      if (!expectedUid || !this.cloudUser || String(this.cloudUser.uid) !== String(expectedUid)) return;
      if (!Array.isArray(this.myLibraryCache) || !this.myLibraryCache.length) return;
      if (!(this._purgingExpiredTrashIds instanceof Set)) {
        this._purgingExpiredTrashIds = new Set();
      }
      const nowMs = Date.now();
      const retentionMs = this._getCloudTrashRetentionMs();
      const expiredItems = this.myLibraryCache.filter(it => (
        it &&
        it.id &&
        this._isOwnedByCurrentCloudUser(it) &&
        this._isCloudItemTrashed(it) &&
        (nowMs - Number(it.deletedAt)) >= retentionMs &&
        !this._purgingExpiredTrashIds.has(String(it.id))
      ));
      if (!expiredItems.length) return;

      const expIdSet = new Set(expiredItems.map(it => String(it.id)));
      if (!(this._deletingCloudLibraryItemIds instanceof Set)) {
        this._deletingCloudLibraryItemIds = new Set();
      }
      expIdSet.forEach(id => {
        this._purgingExpiredTrashIds.add(id);
        this._deletingCloudLibraryItemIds.add(id);
      });
      this.myLibraryCache = this.myLibraryCache.filter(it => !(it && expIdSet.has(String(it.id))));
      this._saveMyLibraryCacheForCurrentUser();
      this._requestBackgroundCloudLibraryRefresh();

      try {
        for (const expItem of expiredItems) {
          if (!this.cloudUser || String(this.cloudUser.uid) !== String(expectedUid)) break;
          try {
            await Promise.race([
              this._mergeLatestRemoteLibraryManifestIntoItem(expItem, null),
              new Promise((r) => setTimeout(r, 3500))
            ]);
          } catch (_) { }
          if (!this._isCloudItemTrashed(expItem) || (Date.now() - Number(expItem.deletedAt)) < retentionMs) {
            const expIdStr = String(expItem.id);
            if (this._deletingCloudLibraryItemIds instanceof Set) {
              this._deletingCloudLibraryItemIds.delete(expIdStr);
            }
            if (Array.isArray(this.myLibraryCache) && !this.myLibraryCache.some(x => x && x.id === expItem.id)) {
              this.myLibraryCache.unshift(expItem);
              this._saveMyLibraryCacheForCurrentUser();
              this._requestBackgroundCloudLibraryRefresh();
            }
            continue;
          }
          try { await this._deleteCloudLibraryItemCompletely(expItem); } catch (_) { }
        }
      } finally {
        expIdSet.forEach(id => {
          this._purgingExpiredTrashIds.delete(id);
          if (this._deletingCloudLibraryItemIds instanceof Set) {
            this._deletingCloudLibraryItemIds.delete(id);
          }
        });
      }
    }

    // 🪟 윈도우 탐색기 표준: 같은 폴더 내 동일 파일명 충돌 시 [🔄 덮어쓰기] / [➕ 파일명 (2)로 저장] / [취소] 선택 모달
    promptCloudDuplicateResolution(title, folderPath = '', nextTitle = '', remainingCount = 0) {
      return new Promise((resolve) => {
        this._dismissExistingCloudDupResolveModal();
        const safeTitle = String(title || '파일')
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;');
        const computedNext = nextTitle || this._getNextAvailableCloudTitle(title, folderPath);
        const safeNextTitle = String(computedNext)
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;');
        const folderLabel = folderPath
          ? this._cleanCloudFolderPathLabel(folderPath)
          : '내 클라우드';
        const safeFolderLabel = folderLabel
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;');

        const backdrop = document.createElement('div');
        backdrop.id = 'modalCloudDupResolve';
        backdrop.className = 'cloud-dup-modal-backdrop';
        backdrop.innerHTML = `
        <div class="cloud-dup-modal-card" role="dialog" aria-modal="true">
          <div class="cloud-dup-modal-title">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>
            <span>같은 이름의 파일이 이미 있습니다</span>
          </div>
          <div class="cloud-dup-modal-desc">
            <strong>[${safeFolderLabel}]</strong> 폴더에 이미 <strong>"${safeTitle}"</strong> 파일이 있습니다.<br>어떻게 처리할까요?
          </div>
          <div class="cloud-dup-modal-actions">
            <button type="button" class="cloud-dup-choice-btn is-overwrite" data-dup-act="overwrite">
              <span class="cloud-dup-choice-main"><svg width="13.5" height="13.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="23 4 23 10 17 10"/><polyline points="1 20 1 14 7 14"/><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/></svg><span>덮어쓰기</span></span>
              <span class="cloud-dup-choice-sub">기존 파일을 현재 내용으로 업데이트합니다</span>
            </button>
            <button type="button" class="cloud-dup-choice-btn" data-dup-act="rename">
              <span class="cloud-dup-choice-main"><svg width="13.5" height="13.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="12" y1="18" x2="12" y2="12"/><line x1="9" y1="15" x2="15" y2="15"/></svg><span>새 이름으로 저장 — "${safeNextTitle}"</span></span>
              <span class="cloud-dup-choice-sub">이름 뒤에 번호를 붙여 두 파일을 모두 유지합니다</span>
            </button>
          </div>
          <div class="cloud-dup-modal-footer">
            ${remainingCount > 0 ? `
              <label class="cloud-dup-apply-all-label">
                <input type="checkbox" id="chkCloudDupApplyAll" checked>
                <span>나머지 중복 항목(${remainingCount}개)에도 동일하게 적용</span>
              </label>
            ` : '<span></span>'}
            <button type="button" class="cloud-dup-cancel-btn" data-dup-act="cancel">취소</button>
          </div>
        </div>
      `;

        let settled = false;
        const cleanupAndResolve = (action) => {
          if (settled) return;
          settled = true;
          window.removeEventListener('keydown', onKeyDown, true);
          const chkAll = backdrop.querySelector('#chkCloudDupApplyAll');
          const applyToAll = Boolean(chkAll && chkAll.checked);
          if (backdrop.parentNode) backdrop.parentNode.removeChild(backdrop);
          resolve({ action, applyToAll });
        };
        backdrop._forceCancelModal = () => cleanupAndResolve('cancel');

        const onKeyDown = (e) => {
          if (e.key === 'Escape') {
            e.preventDefault();
            e.stopPropagation();
            cleanupAndResolve('cancel');
          } else if (e.key === 'Enter') {
            e.preventDefault();
            e.stopPropagation();
            cleanupAndResolve('overwrite');
          }
        };

        window.addEventListener('keydown', onKeyDown, true);
        backdrop.querySelectorAll('[data-dup-act]').forEach(btn => {
          btn.onclick = (e) => {
            e.stopPropagation();
            cleanupAndResolve(btn.getAttribute('data-dup-act') || 'cancel');
          };
        });

        document.body.appendChild(backdrop);
        const overwriteBtn = backdrop.querySelector('[data-dup-act="overwrite"]');
        if (overwriteBtn) setTimeout(() => overwriteBtn.focus(), 20);
      });
    }

    // 🕒 제목 미입력 저장 시 로컬·클라우드 공통 날짜_시간(YYMMDD_HHMM) 생성 및 동시간 연속 추가 번호((1), (2)) 부여
    _buildAutoDateTimeTitle(dateObj = new Date()) {
      const d = (dateObj instanceof Date && !isNaN(dateObj.getTime())) ? dateObj : new Date();
      const yy = String(d.getFullYear()).slice(-2);
      const mm = String(d.getMonth() + 1).padStart(2, '0');
      const dd = String(d.getDate()).padStart(2, '0');
      const hh = String(d.getHours()).padStart(2, '0');
      const mi = String(d.getMinutes()).padStart(2, '0');
      return `${yy}${mm}${dd}_${hh}${mi}`;
    }

    _allocateNextLocalAutoDateTimeTitle(dateObj = new Date()) {
      const base = this._buildAutoDateTimeTitle(dateObj);
      if (!this._localAutoTitleSeqMap || typeof this._localAutoTitleSeqMap !== 'object') {
        this._localAutoTitleSeqMap = {};
      }
      const prevCount = Number(this._localAutoTitleSeqMap[base]) || 0;
      this._localAutoTitleSeqMap[base] = prevCount + 1;
      return prevCount === 0 ? base : `${base} (${prevCount})`;
    }

    _resolveNextAutoCloudDateTimeTitle(folderPath = '', dateObj = new Date()) {
      const base = this._buildAutoDateTimeTitle(dateObj);
      if (!this._findDuplicateCloudItem(base, folderPath)) {
        return base;
      }
      let seq = 1;
      while (seq < 1000) {
        const candidate = `${base} (${seq})`;
        if (!this._findDuplicateCloudItem(candidate, folderPath)) {
          return candidate;
        }
        seq++;
      }
      return `${base} (${Date.now().toString().slice(-4)})`;
    }

    // 🛡️ [내보내기 / 공유] 모달에서 일부 요소 체크 해제 상태로 저장 클릭 시 확인 모달 (풀체크 시에는 호출되지 않고 즉시 저장)
    promptPartialFilterSaveResolution(filterOpts = null, targetType = 'local') {
      return new Promise((resolve) => {
        this._dismissExistingCloudDupResolveModal();
        const f = filterOpts || {};
        const layerDefs = [
          { key: 'includeProblem', label: '문제' },
          { key: 'includeGraph', label: '그래프' },
          { key: 'includeInk', label: '필기' },
          { key: 'includeAudio', label: '음성' }
        ];
        const included = layerDefs.filter(it => f[it.key] !== false).map(it => it.label);
        const excluded = layerDefs.filter(it => f[it.key] === false).map(it => it.label);
        if (excluded.length === 0) {
          resolve('full');
          return;
        }
        const escHtml = (str) => String(str || '')
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;');
        const safeIncluded = escHtml(included.join('+') || '선택 항목');
        const safeExcluded = escHtml(excluded.join(' · '));
        const targetWord = targetType === 'cloud' ? '클라우드 보관함에' : '파일로';

        const backdrop = document.createElement('div');
        backdrop.id = 'modalCloudDupResolve';
        backdrop.className = 'cloud-dup-modal-backdrop';
        backdrop.setAttribute('data-modal-kind', 'partial-filter-save');
        backdrop.innerHTML = `
        <div class="cloud-dup-modal-card" role="dialog" aria-modal="true">
          <div class="cloud-dup-modal-title">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>
            <span>제외된 항목이 있습니다</span>
          </div>
          <div class="cloud-dup-modal-desc">
            현재 <strong>[${safeExcluded}]</strong> 항목이 선택 해제되어 있습니다.<br>어떻게 ${targetWord} 저장할까요?
          </div>
          <div class="cloud-dup-modal-actions">
            <button type="button" class="cloud-dup-choice-btn is-overwrite" data-partial-save-act="full">
              <span class="cloud-dup-choice-main"><svg width="13.5" height="13.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg><span>전체 항목 저장 (권장)</span></span>
              <span class="cloud-dup-choice-sub">모든 항목을 원본 그대로 저장합니다</span>
            </button>
            <button type="button" class="cloud-dup-choice-btn" data-partial-save-act="filtered">
              <span class="cloud-dup-choice-main"><svg width="13.5" height="13.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3"/></svg><span>선택한 항목만 저장 (${safeIncluded})</span></span>
              <span class="cloud-dup-choice-sub">해제된 항목을 제외하고 저장합니다</span>
            </button>
          </div>
          <div class="cloud-dup-modal-footer">
            <span></span>
            <button type="button" class="cloud-dup-cancel-btn" data-partial-save-act="cancel">취소</button>
          </div>
        </div>
      `;

        let settled = false;
        const cleanupAndResolve = (action) => {
          if (settled) return;
          settled = true;
          window.removeEventListener('keydown', onKeyDown, true);
          if (backdrop.parentNode) backdrop.parentNode.removeChild(backdrop);
          resolve(action);
        };
        backdrop._forceCancelModal = () => cleanupAndResolve('cancel');

        const onKeyDown = (e) => {
          if (e.key === 'Escape') {
            e.preventDefault();
            e.stopPropagation();
            cleanupAndResolve('cancel');
          } else if (e.key === 'Enter') {
            e.preventDefault();
            e.stopPropagation();
            cleanupAndResolve('full');
          }
        };

        window.addEventListener('keydown', onKeyDown, true);
        backdrop.querySelectorAll('[data-partial-save-act]').forEach(btn => {
          btn.onclick = (e) => {
            e.stopPropagation();
            cleanupAndResolve(btn.getAttribute('data-partial-save-act') || 'cancel');
          };
        });

        document.body.appendChild(backdrop);
        const fullBtn = backdrop.querySelector('[data-partial-save-act="full"]');
        if (fullBtn) setTimeout(() => fullBtn.focus(), 20);
      });
    }

    showImportantAlertModal({ title = '안내', descHtml = '', message = '', confirmLabel = '확인', isDanger = false } = {}) {
      const escHtml = (str) => String(str || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
      const finalHtml = descHtml || escHtml(message).replace(/\n/g, '<br>');
      if (typeof document === 'undefined' || !document.body) {
        if (typeof window !== 'undefined' && typeof window.alert === 'function') {
          const plain = String(finalHtml || title).replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '');
          window.alert(plain);
        }
        return Promise.resolve(true);
      }
      return new Promise((resolve) => {
        this._dismissExistingCloudDupResolveModal();
        const iconSvg = isDanger
          ? '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#dc2626" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>'
          : '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>';

        const backdrop = document.createElement('div');
        backdrop.id = 'modalCloudDupResolve';
        backdrop.className = 'cloud-dup-modal-backdrop';
        backdrop.setAttribute('data-modal-kind', 'system-important-alert');
        backdrop.innerHTML = `
        <div class="cloud-dup-modal-card" role="alertdialog" aria-modal="true">
          <div class="cloud-dup-modal-title">
            ${iconSvg}
            <span>${escHtml(title)}</span>
          </div>
          <div class="cloud-dup-modal-desc">
            ${finalHtml}
          </div>
          <div class="cloud-dup-modal-footer" style="justify-content: flex-end; gap: 8px; margin-top: 2px;">
            <button type="button" class="cloud-dup-confirm-primary-btn" data-alert-act="ok">${escHtml(confirmLabel)}</button>
          </div>
        </div>
      `;

        if (this._postUiRecTimer0) {
          clearTimeout(this._postUiRecTimer0);
          this._postUiRecTimer0 = null;
        }
        if (this._postUiRecTimer35) {
          clearTimeout(this._postUiRecTimer35);
          this._postUiRecTimer35 = null;
        }

        let settled = false;
        const cleanupAndResolve = (srcEv = null) => {
          if (settled) return;
          settled = true;
          window.removeEventListener('keydown', onKeyDown, true);
          if (backdrop.parentNode) backdrop.parentNode.removeChild(backdrop);
          if (typeof this._onConfirmModalDismissedForAudio === 'function') {
            this._onConfirmModalDismissedForAudio(srcEv);
          }
          resolve(true);
        };
        backdrop._forceCancelModal = () => cleanupAndResolve(null);

        const onKeyDown = (e) => {
          if (e.key === 'Escape' || e.key === 'Enter') {
            e.preventDefault();
            e.stopPropagation();
            cleanupAndResolve(null);
          }
        };

        window.addEventListener('keydown', onKeyDown, true);
        backdrop.addEventListener('click', (e) => {
          if (e.target === backdrop) cleanupAndResolve(e);
        });
        const okBtn = backdrop.querySelector('[data-alert-act="ok"]');
        if (okBtn) {
          okBtn.onclick = (e) => {
            e.stopPropagation();
            cleanupAndResolve(e && e.detail > 0 ? e : null);
          };
        }
        document.body.appendChild(backdrop);
        if (okBtn) setTimeout(() => okBtn.focus(), 20);
      });
    }

    promptCloudConfirmDialog({ title = '확인', descHtml = '', confirmLabel = '확인', cancelLabel = '취소', isDanger = false, defaultFocus = '' } = {}) {
      if (typeof document === 'undefined' || !document.body) {
        if (typeof window !== 'undefined' && typeof window.confirm === 'function') {
          const plain = String(descHtml || title).replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '');
          return Promise.resolve(Boolean(window.confirm(plain)));
        }
        return Promise.resolve(true);
      }
      return new Promise((resolve) => {
        this._dismissExistingCloudDupResolveModal();
        const escHtml = (str) => String(str || '')
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;');
        const iconSvg = isDanger
          ? '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#dc2626" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>'
          : '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>';

        const backdrop = document.createElement('div');
        backdrop.id = 'modalCloudDupResolve';
        backdrop.className = 'cloud-dup-modal-backdrop';
        backdrop.setAttribute('data-modal-kind', isDanger ? 'cloud-delete-confirm' : 'cloud-confirm');
        backdrop.innerHTML = `
        <div class="cloud-dup-modal-card" role="alertdialog" aria-modal="true">
          <div class="cloud-dup-modal-title">
            ${iconSvg}
            <span>${escHtml(title)}</span>
          </div>
          <div class="cloud-dup-modal-desc">
            ${descHtml}
          </div>
          <div class="cloud-dup-modal-footer" style="justify-content: flex-end; gap: 8px; margin-top: 2px;">
            <button type="button" class="cloud-dup-cancel-btn" data-confirm-act="cancel">${escHtml(cancelLabel)}</button>
            <button type="button" class="cloud-dup-confirm-primary-btn${isDanger ? ' is-danger' : ''}" data-confirm-act="confirm">${escHtml(confirmLabel)}</button>
          </div>
        </div>
      `;

        if (this._postUiRecTimer0) {
          clearTimeout(this._postUiRecTimer0);
          this._postUiRecTimer0 = null;
        }
        if (this._postUiRecTimer35) {
          clearTimeout(this._postUiRecTimer35);
          this._postUiRecTimer35 = null;
        }

        let settled = false;
        const cleanupAndResolve = (ok, srcEv = null) => {
          if (settled) return;
          settled = true;
          window.removeEventListener('keydown', onKeyDown, true);
          if (backdrop.parentNode) backdrop.parentNode.removeChild(backdrop);
          if (typeof this._onConfirmModalDismissedForAudio === 'function') {
            this._onConfirmModalDismissedForAudio(srcEv);
          }
          resolve(Boolean(ok));
        };
        backdrop._forceCancelModal = () => cleanupAndResolve(false, null);

        const onKeyDown = (e) => {
          if (e.key === 'Escape') {
            e.preventDefault();
            e.stopPropagation();
            if (typeof e.stopImmediatePropagation === 'function') {
              e.stopImmediatePropagation();
            }
            cleanupAndResolve(false, null);
          }
        };

        window.addEventListener('keydown', onKeyDown, true);
        backdrop.addEventListener('click', (e) => {
          if (e.target === backdrop) cleanupAndResolve(false, e);
        });
        backdrop.querySelectorAll('[data-confirm-act]').forEach((btn) => {
          btn.onclick = (e) => {
            e.stopPropagation();
            cleanupAndResolve(btn.getAttribute('data-confirm-act') === 'confirm', e && e.detail > 0 ? e : null);
          };
        });

        document.body.appendChild(backdrop);
        const preferCancel = defaultFocus === 'cancel' || (defaultFocus !== 'confirm' && isDanger);
        const focusBtn = backdrop.querySelector(preferCancel ? '[data-confirm-act="cancel"]' : '[data-confirm-act="confirm"]');
        if (focusBtn) setTimeout(() => focusBtn.focus(), 20);
      });
    }

    async addCloudFolder(folderName, parentPath = '', options = {}) {
      if (!this.cloudUser || !this.cloudUser.uid) {
        this.promptCloudLoginForLibrary('🔒 폴더 관리는 로그인 후 이용할 수 있습니다.');
        return '';
      }
      const cleanSeg = String(folderName || '').replace(/\//g, ' ').trim().slice(0, 28);
      if (!cleanSeg) return '';
      if (/^__(?:TRASH|ALL_RECENT|PLAYLISTS|UNCATEGORIZED)__$/i.test(cleanSeg)) {
        this.showToast('⚠️ 사용할 수 없는 예약 폴더 이름입니다.', { important: true });
        return '';
      }
      const reqUid = String(this.cloudUser.uid);
      await this._awaitPendingLibrarySyncBeforeWrite();
      if (!this.cloudUser || this.cloudUser.uid !== reqUid) return '';
      const cleanParent = String(parentPath || '').trim().replace(/^\/+|\/+$/g, '');
      const fullPath = cleanParent ? `${cleanParent}/${cleanSeg}` : cleanSeg;

      const list = this.getCloudFoldersList();
      const existingFolder = list.find(f => String(f || '').trim().toLowerCase() === fullPath.toLowerCase());
      if (existingFolder) {
        this.renderMyLibraryList();
        if (!(options && options.silentToast)) {
          this.showToast(`⚠️ 이미 [${cleanSeg}] 폴더가 존재합니다.`);
        }
        return existingFolder;
      }
      const registeredPath = this._ensureCloudFolderPathRegistered(fullPath, true) || fullPath;
      if (!this._collapsedCloudFolders) this._collapsedCloudFolders = new Set();
      if (cleanParent) {
        this._collapsedCloudFolders.delete(cleanParent);
      }
      // 선택해 둔 파일이나 하단 [파일명 + 저장] 바가 사라지지 않도록 강제 체크 선택을 수행하지 않음
      if (!(options && options.keepActiveView) && (this._activeCloudFolder === '__ALL_RECENT__' || this._activeCloudFolder === '__UNCATEGORIZED__' || this._activeCloudFolder === '__TRASH__')) {
        this._activeCloudFolder = cleanParent || '';
      }
      this.syncExportCloudFolderSelect();
      this.renderMyLibraryList();
      if (!(options && options.silentToast)) {
        this.showToast(`📁 [${cleanSeg}] 폴더가 생성되었습니다.`);
      }
      return registeredPath;
    }

    async renameCloudFolder(oldPath, newSegmentName) {
      const cleanOld = String(oldPath || '').trim();
      const cleanSeg = String(newSegmentName || '').replace(/\//g, ' ').trim().slice(0, 28);
      this._renamingCloudFolderPath = null;
      if (!cleanOld || !cleanSeg || /^__(?:TRASH|ALL_RECENT|PLAYLISTS|UNCATEGORIZED)__$/i.test(cleanSeg)) {
        this.renderMyLibraryList();
        return;
      }
      const parts = cleanOld.split('/');
      parts[parts.length - 1] = cleanSeg;
      const newPath = parts.join('/');
      if (newPath === cleanOld) {
        this.renderMyLibraryList();
        return;
      }
      if (this.cloudUser && this.cloudUser.uid) {
        const reqUid = String(this.cloudUser.uid);
        await this._awaitPendingLibrarySyncBeforeWrite();
        if (!this.cloudUser || this.cloudUser.uid !== reqUid) return;
      }
      const existingList = this.getCloudFoldersList();
      if (existingList.some(f => f !== cleanOld && f.toLowerCase() === newPath.toLowerCase())) {
        this.renderMyLibraryList();
        this.showToast(`⚠️ 같은 위치에 이미 [${cleanSeg}] 폴더가 있습니다.`);
        return;
      }
      const updatedFolders = this.getCloudFoldersList().map(f => {
        if (f === cleanOld) return newPath;
        if (f.startsWith(cleanOld + '/')) return newPath + f.slice(cleanOld.length);
        return f;
      });
      this._saveCloudFoldersList(updatedFolders);
      if (this._activeCloudFolder === cleanOld) {
        this._activeCloudFolder = newPath;
      } else if (String(this._activeCloudFolder || '').startsWith(cleanOld + '/')) {
        this._activeCloudFolder = newPath + String(this._activeCloudFolder).slice(cleanOld.length);
      }
      const updatedItems = [];
      if (Array.isArray(this.myLibraryCache)) {
        this.myLibraryCache.forEach(it => {
          if (!it) return;
          if (this._isCloudItemTrashed(it)) {
            const origF = String(it.originalFolder !== undefined ? it.originalFolder : (it.folder || '')).trim();
            if (origF === cleanOld) {
              it.originalFolder = newPath;
              it.folder = newPath;
              updatedItems.push(it);
            } else if (origF.startsWith(cleanOld + '/')) {
              const nextOrig = newPath + origF.slice(cleanOld.length);
              it.originalFolder = nextOrig;
              it.folder = nextOrig;
              updatedItems.push(it);
            }
            return;
          }
          const curF = String(it.folder || '').trim();
          if (curF === cleanOld) {
            it.folder = newPath;
            updatedItems.push(it);
          } else if (curF.startsWith(cleanOld + '/')) {
            it.folder = newPath + curF.slice(cleanOld.length);
            updatedItems.push(it);
          }
        });
        this._saveMyLibraryCacheForCurrentUser();
      }
      this._selectedCloudExplorerKeys = new Set([`folder:${newPath}`]);
      this.syncExportCloudFolderSelect();
      this.renderMyLibraryList();
      this.showToast(`✏️ 폴더 이름이 [${cleanSeg}](으)로 변경되었습니다.`);
      await this._persistCloudItemMetadataBatch(updatedItems, { preserveDeletedState: true });
    }

    async _overwriteCloudItemWithAnotherLibraryItem(sourceItem, dupTarget, finalTitle, finalFolder, options = {}) {
      const keepSourceItem = Boolean(options && options.keepSourceItem);
      if (!sourceItem || !dupTarget || sourceItem.id === dupTarget.id) {
        return { ok: false };
      }
      await Promise.all([
        this._mergeLatestRemoteLibraryManifestIntoItem(sourceItem, null),
        this._mergeLatestRemoteLibraryManifestIntoItem(dupTarget, null)
      ]);
      const hasEffectiveShare = (it) => Boolean(
        it && (
          this._hasPermanentCloudItemShare(it) ||
          (typeof this._countActiveCloudItemShares === 'function' && this._countActiveCloudItemShares(it) > 0)
        )
      );
      const dupHasShare = hasEffectiveShare(dupTarget);
      const srcHasShare = !keepSourceItem && hasEffectiveShare(sourceItem);
      const srcHasPermShare = !keepSourceItem && this._hasPermanentCloudItemShare(sourceItem);

      // 예외 케이스(이동 전용): 기존 대상 파일에는 유효한 공유 링크가 없고, 옮기는 파일 쪽에만 유효한 공유 링크가 걸려 있는 경우 -> 옮기는 파일의 ID·링크 그대로 유지!
      if (!keepSourceItem && !dupHasShare && srcHasShare) {
        const prevTitle = sourceItem.title;
        const prevFolder = sourceItem.folder;
        sourceItem.title = finalTitle;
        sourceItem.folder = finalFolder;
        try {
          await this._persistCloudItemMetadataChange(sourceItem, { throwOnWriteError: true });
        } catch (err) {
          sourceItem.title = prevTitle;
          sourceItem.folder = prevFolder;
          this.showToast('⚠️ 클라우드 서버 덮어쓰기에 실패하여 기존 파일을 그대로 보존했습니다.');
          return { ok: false };
        }
        await this._deleteCloudLibraryItemCompletely(dupTarget);
        this._saveMyLibraryCacheForCurrentUser();
        return { ok: true, item: sourceItem };
      }

      // 양쪽 파일 모두 활성 공유 링크가 있는 경우 실수 방지 확인 (영구 QR 및 유효 단기 링크 모두 보호 — 이동 전용)
      if (!keepSourceItem && dupHasShare && srcHasShare) {
        const esc = (s) => String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
        const linkKindLabel = srcHasPermShare ? '영구 공유 링크' : '활성 공유 링크';
        const okConfirm = await this.promptCloudConfirmDialog({
          title: '공유 링크 통합 안내',
          descHtml: `이동할 파일(<strong>"${esc(sourceItem.title || '파일')}"</strong>)에도 ${linkKindLabel}가 연결되어 있습니다.<br>덮어쓰면 <strong>"${esc(finalTitle)}"</strong>의 공유 링크로 통합되며 기존 링크는 비활성화됩니다.`,
          confirmLabel: '덮어쓰기',
          cancelLabel: '취소',
          isDanger: false
        });
        if (!okConfirm) {
          return { ok: false, cancelled: true };
        }
      }

      if (Boolean(sourceItem.isRefPlaylist) !== Boolean(dupTarget.isRefPlaylist)) {
        this.showToast('⚠️ 일반 노트와 플레이리스트는 서로 덮어쓸 수 없습니다.');
        return { ok: false };
      }
      if (sourceItem.isRefPlaylist && dupTarget.isRefPlaylist) {
        return await this._overwriteRefPlaylistWithAnotherRefPlaylist(sourceItem, dupTarget, finalTitle, finalFolder, keepSourceItem);
      }
      return await this._runWithBatchPinnedPdfSafe(async () => {
        const resolvedSrc = await this._resolveChunkedItem(sourceItem);
        if (resolvedSrc && resolvedSrc._vaultLayerLoadFailed) {
          this.showToast('⚠️ 원본 파일 데이터를 불러오지 못해 기존 파일을 그대로 보존했습니다.');
          return { ok: false };
        }
        const slides = Array.isArray(resolvedSrc && resolvedSrc.playlistSlides) && resolvedSrc.playlistSlides.length > 0
          ? JSON.parse(JSON.stringify(resolvedSrc.playlistSlides))
          : ((resolvedSrc && resolvedSrc.slideData) ? [JSON.parse(JSON.stringify(resolvedSrc.slideData))] : []);
        if (!slides.length) {
          this.showToast('⚠️ 덮어쓸 원본 파일 데이터를 불러오지 못해 기존 파일을 그대로 보존했습니다.');
          return { ok: false };
        }
        if (typeof this._pinSlidePdfDocUidsToBatchSet === 'function') {
          this._pinSlidePdfDocUidsToBatchSet(slides);
        }
        if (keepSourceItem) {
          this._isolateDeckSlideUidsAndAudioJumps(slides, null, null, true);
        }

        const wasLoadedActive = Boolean(
          this._activeLoadedCloudLibraryMeta &&
          (
            this._activeLoadedCloudLibraryMeta.id === dupTarget.id ||
            (!keepSourceItem && this._activeLoadedCloudLibraryMeta.id === sourceItem.id)
          )
        );
        const isDeck = slides.length > 1 || Boolean((resolvedSrc && resolvedSrc.isPlaylist) || sourceItem.isPlaylist);
        const summaryText = (resolvedSrc && resolvedSrc.summary) || sourceItem.summary || (isDeck
          ? `📚 ${slides.length}문항 통째 수업 · ${this._buildSlideSummaryBadge(slides[0])}`
          : this._buildSlideSummaryBadge(slides[0]));

        const mergedItemObj = {
          id: dupTarget.id,
          title: finalTitle,
          tags: sourceItem.tags || dupTarget.tags || (isDeck ? '#통째수업' : '#수학그래프'),
          folder: finalFolder,
          summary: summaryText,
          isPlaylist: isDeck,
          slideCount: slides.length,
          playlistSlides: slides,
          ownerUid: (this.cloudUser && this.cloudUser.uid) ? this.cloudUser.uid : (dupTarget.ownerUid || sourceItem.ownerUid),
          ownerEmail: (this.cloudUser && this.cloudUser.email) || dupTarget.ownerEmail || sourceItem.ownerEmail || '',
          authProvider: (this.cloudUser && this.cloudUser.authProvider) || dupTarget.authProvider || sourceItem.authProvider || 'email',
          authorName: (this.cloudUser && this.cloudUser.displayName) || dupTarget.authorName || sourceItem.authorName || '내 보관함',
          createdAt: dupTarget.createdAt || sourceItem.createdAt || Date.now(),
          slideData: null
        };

        const saveRes = await this._saveLibraryItemWithVaultOrFallback(mergedItemObj, dupTarget, null, !keepSourceItem, '파일 덮어쓰기');
        if (!saveRes || !saveRes.ok) {
          if (!saveRes || saveRes.reason !== 'QUOTA_EXCEEDED') {
            this.showToast('⚠️ 클라우드 서버 덮어쓰기에 실패하여 기존 파일을 그대로 보존했습니다.');
          }
          return { ok: false, reason: saveRes && saveRes.reason };
        }

        const savedManifest = saveRes.manifestItem || mergedItemObj;
        if (!keepSourceItem) {
          await this._deleteCloudLibraryItemCompletely(sourceItem);
        }
        this.myLibraryCache = (this.myLibraryCache || []).filter(x => (
          x && x.id !== savedManifest.id && (keepSourceItem || x.id !== sourceItem.id)
        ));
        this.myLibraryCache.unshift(savedManifest);
        this._flashSavedLibraryItemRow(savedManifest.id);
        if (saveRes.rollbackEntry && saveRes.rollbackEntry.key) {
          this._setCloudInlineUndoBanner({
            kind: 'rollback',
            itemId: String(savedManifest.id),
            rollbackKey: String(saveRes.rollbackEntry.key),
            label: `[${savedManifest.title || finalTitle}] 파일을 덮어썼습니다`,
            actionLabel: '직전 버전 복원'
          });
        }
        if (wasLoadedActive) {
          this._activeLoadedCloudLibraryMeta = {
            id: savedManifest.id,
            title: savedManifest.title,
            folder: savedManifest.folder || '',
            tags: savedManifest.tags || ''
          };
          this._syncWorkspaceTitleInputs(savedManifest.title || '');
        }
        this._saveMyLibraryCacheForCurrentUser();
        return { ok: true, item: savedManifest };
      });
    }

    async renameCloudLibraryItem(item, newTitle) {
      if (!item) return;
      const cleanTitle = String(newTitle || '').trim();
      this._renamingCloudItemId = null;
      if (!cleanTitle || cleanTitle === item.title) {
        this.renderMyLibraryList();
        return;
      }
      await this._awaitPendingLibrarySyncBeforeWrite();
      const curFolder = String(item.folder || '').trim();
      const dupItem = this._findDuplicateCloudItem(cleanTitle, curFolder, item.id);
      let finalTitle = cleanTitle;
      if (dupItem && Boolean(dupItem.isRefPlaylist) !== Boolean(item.isRefPlaylist)) {
        finalTitle = this._getNextAvailableCloudTitle(cleanTitle, curFolder, item.id);
      } else if (dupItem) {
        const nextTitle = this._getNextAvailableCloudTitle(cleanTitle, curFolder, item.id);
        const res = await this.promptCloudDuplicateResolution(cleanTitle, curFolder, nextTitle, 0);
        if (!res || res.action === 'cancel') {
          this.renderMyLibraryList();
          return;
        }
        if (res.action === 'rename') {
          finalTitle = nextTitle;
        } else if (res.action === 'overwrite') {
          const owRes = await this._overwriteCloudItemWithAnotherLibraryItem(item, dupItem, cleanTitle, curFolder);
          this.syncExportCloudFolderSelect();
          this.renderMyLibraryList();
          if (owRes && owRes.ok) {
            this.showToast(`🔄 [${cleanTitle}] 파일을 최신 내용으로 덮어썼습니다!`);
          }
          return;
        }
      }
      item.title = finalTitle;
      this._saveMyLibraryCacheForCurrentUser();
      this.renderMyLibraryList();
      this.showToast(`✏️ 제목이 [${finalTitle}](으)로 변경되었습니다.`);
      if (item.id) {
        try { await this._persistCloudItemMetadataChange(item); } catch (e) { }
      }
    }

    _syncCloudExplorerSelectionButtons() {
      if (!this._selectedCloudExplorerKeys) this._selectedCloudExplorerKeys = new Set();
      const cnt = this._selectedCloudExplorerKeys.size;
      const saveRow = document.getElementById('cloudFooterSaveRow');
      const actionRow = document.getElementById('cloudFooterActionRow');
      const lblCountBadge = document.getElementById('lblCloudSelectionCountBadge');
      const btnOpen = document.getElementById('btnCloudActionOpen');
      const lblFooterOpen = document.getElementById('lblCloudFooterOpenText');
      const btnDownload = document.getElementById('btnCloudActionDownload');
      const btnCopy = document.getElementById('btnCloudActionCopy');
      const btnMove = document.getElementById('btnCloudActionMove');
      const moveMenuEl = document.getElementById('cloudMoveDropdownMenu');
      const btnDelete = document.getElementById('btnCloudActionDelete');
      const chkAll = document.getElementById('chkCloudExplorerAll');

      const isTrashMode = this._isCloudTrashViewActive();
      const saveBarEl = document.getElementById('cloudExplorerSaveBar');
      if (isTrashMode) {
        if (saveRow) saveRow.style.display = 'none';
        if (actionRow) actionRow.style.display = cnt > 0 ? 'flex' : 'none';
        if (saveBarEl) saveBarEl.style.display = cnt > 0 ? 'flex' : 'none';
      } else {
        if (saveBarEl && this.cloudUser && this.cloudUser.uid) {
          saveBarEl.style.display = 'flex';
        }
        if (saveRow && actionRow) {
          saveRow.style.display = cnt > 0 ? 'none' : 'flex';
          actionRow.style.display = cnt > 0 ? 'flex' : 'none';
        }
      }
      if ((cnt === 0 || isTrashMode) && moveMenuEl) {
        moveMenuEl.style.display = 'none';
        this._activeCloudMoveMenuMode = '';
      }
      if (lblCountBadge) {
        lblCountBadge.textContent = `${cnt}개 선택됨`;
      }

      const fileCnt = Array.from(this._selectedCloudExplorerKeys).filter(k => k.startsWith('file:')).length;
      const folderCnt = Array.from(this._selectedCloudExplorerKeys).filter(k => k.startsWith('folder:')).length;
      if (fileCnt === 0 && this._activeCloudMoveMenuMode === 'copy' && moveMenuEl) {
        moveMenuEl.style.display = 'none';
        this._activeCloudMoveMenuMode = '';
      }
      const canOpen = isTrashMode
        ? (fileCnt > 0)
        : ((fileCnt > 0) || (fileCnt === 0 && folderCnt === 1));
      const openLabelText = isTrashMode
        ? '원래 위치로 복원'
        : ((fileCnt > 0) ? '캔버스에 열기' : '폴더 열기');
      const openIconName = isTrashMode ? 'restoreTrash' : 'openCanvas';
      if (btnOpen) {
        btnOpen.style.display = canOpen ? 'inline-flex' : 'none';
        btnOpen.innerHTML = `${this._getCloudVaultIconSvg(openIconName)}<span id="lblCloudFooterOpenText">${openLabelText}</span>`;
      } else if (lblFooterOpen) {
        lblFooterOpen.textContent = openLabelText;
      }
      if (btnDownload) {
        btnDownload.style.display = fileCnt > 0 ? 'inline-flex' : 'none';
        btnDownload.innerHTML = `${this._getCloudVaultIconSvg('download')}<span>다운로드</span>`;
      }
      if (btnCopy) {
        btnCopy.style.display = (!isTrashMode && fileCnt > 0) ? 'inline-flex' : 'none';
        btnCopy.innerHTML = `${this._getCloudVaultIconSvg('copyFile')}<span>복사</span>${this._getCloudVaultIconSvg('chevronUp')}`;
      }
      if (btnMove) {
        btnMove.style.display = isTrashMode ? 'none' : 'inline-flex';
        btnMove.innerHTML = `${this._getCloudVaultIconSvg('moveFolder')}<span>이동</span>${this._getCloudVaultIconSvg('chevronUp')}`;
      }
      if (btnDelete) {
        const delText = isTrashMode ? '영구 삭제' : '삭제';
        btnDelete.innerHTML = `${this._getCloudVaultIconSvg('trash')}<span>${delText}</span>`;
      }
      if (chkAll) {
        const vis = Array.isArray(this._currentVisibleCloudKeys) ? this._currentVisibleCloudKeys : [];
        if (vis.length === 0) {
          chkAll.checked = false;
          chkAll.indeterminate = false;
        } else {
          const checkedVisCnt = vis.filter(k => this._selectedCloudExplorerKeys.has(k)).length;
          chkAll.checked = (checkedVisCnt === vis.length);
          chkAll.indeterminate = (checkedVisCnt > 0 && checkedVisCnt < vis.length);
        }
      }
    }

    async downloadCloudItemAsFile(item, customTitle = '') {
      if (!item) return null;
      return await this._runWithBatchPinnedPdfSafe(async () => {
        const resolved = await this._resolveChunkedItem(item);
        const slides = Array.isArray(resolved.playlistSlides) && resolved.playlistSlides.length > 0
          ? JSON.parse(JSON.stringify(resolved.playlistSlides))
          : (resolved.slideData ? [JSON.parse(JSON.stringify(resolved.slideData))] : []);
        if (!slides.length) {
          if (typeof this.showImportantAlertModal === 'function') {
            this.showImportantAlertModal({
              title: '파일 내려받기 실패',
              descHtml: '네트워크 연결이 불안정하여 클라우드 노트 데이터를 불러오지 못했습니다.<br>연결 상태를 확인한 뒤 다시 시도해 주세요.',
              isDanger: true
            });
          } else {
            this.showToast('⚠️ 내려받을 파일 데이터가 없습니다.');
          }
          return null;
        }
        if (typeof this._pinSlidePdfDocUidsToBatchSet === 'function') {
          this._pinSlidePdfDocUidsToBatchSet(slides);
        }
        const title = (customTitle && String(customTitle).trim()) || resolved.title || 'Graphly_Note';
        const tags = resolved.tags || '#노트';
        const fullFilter = { includeProblem: true, includeGraph: true, includeInk: true, includeAudio: true };
        return await this.exportGraphlyDeckFile(title, tags, slides, fullFilter);
      });
    }

    async handleCloudExplorerDownloadSelected() {
      if (!this._selectedCloudExplorerKeys || this._selectedCloudExplorerKeys.size === 0) {
        this.showToast('💾 내 기기로 저장할 파일의 체크박스(☑)를 먼저 선택해 주세요.');
        return null;
      }
      const keys = this._getOrderedSelectedCloudKeys();
      const fileIds = keys.filter(k => k.startsWith('file:')).map(k => k.slice(5));
      const selectedFiles = fileIds
        .map(id => (this.myLibraryCache || []).find(it => it && it.id === id))
        .filter(Boolean);
      if (selectedFiles.length === 0) {
        this.showToast('💾 폴더가 아닌 파일을 선택해 주세요.');
        return null;
      }

      if (selectedFiles.length === 1) {
        return await this.downloadCloudItemAsFile(selectedFiles[0]);
      }

      // 다중 선택 백업 시 단일 합본(100장·150MB 상한 초과 시 복원 불가 위험)으로 합치지 않고 개별 .graphly 파일로 순차 저장
      const usedLowerNames = new Set();
      let savedCount = 0;
      let lastSavedPack = null;
      for (let idx = 0; idx < selectedFiles.length; idx++) {
        const it = selectedFiles[idx];
        const baseTitle = String((it && it.title) || `Graphly_Note_${idx + 1}`).trim() || `Graphly_Note_${idx + 1}`;
        let uniqueTitle = baseTitle;
        let seq = 2;
        while (usedLowerNames.has(uniqueTitle.toLowerCase())) {
          uniqueTitle = `${baseTitle} (${seq})`;
          seq++;
        }
        usedLowerNames.add(uniqueTitle.toLowerCase());
        const saved = await this.downloadCloudItemAsFile(it, uniqueTitle);
        if (saved) {
          savedCount++;
          lastSavedPack = saved;
          if (idx < selectedFiles.length - 1) {
            await new Promise((r) => setTimeout(r, 220));
          }
        }
      }
      if (!savedCount) {
        this.showToast('⚠️ 내려받을 파일 데이터가 없습니다.');
        return null;
      }
      if (savedCount > 1) {
        this.showToast(`💾 선택한 ${savedCount}개 파일을 내 기기에 개별 저장했습니다!`);
      }
      return lastSavedPack;
    }

    async handleCloudExplorerOpenSelected() {
      if (this._isOpeningCloudItemsInProgress) return;
      if (!this._selectedCloudExplorerKeys || this._selectedCloudExplorerKeys.size === 0) {
        this.showToast('📂 먼저 열려는 파일이나 폴더의 체크박스(☑)를 선택하거나 [열기] 버튼을 눌러주세요.');
        return;
      }
      this._isOpeningCloudItemsInProgress = true;
      try {
        const keys = Array.from(this._selectedCloudExplorerKeys);
        const folderPaths = keys.filter(k => k.startsWith('folder:')).map(k => k.slice(7));
        const fileIds = keys.filter(k => k.startsWith('file:')).map(k => k.slice(5));
        const selectedFiles = fileIds
          .map(id => (this.myLibraryCache || []).find(it => it && it.id === id))
          .filter(Boolean);

        if (this._isCloudTrashViewActive()) {
          if (selectedFiles.length > 0) {
            await this._restoreCloudLibraryItemsFromTrash(selectedFiles);
          }
          return;
        }

        if (selectedFiles.length === 0 && folderPaths.length > 0) {
          const targetFolder = folderPaths[0];
          this._activeCloudFolder = targetFolder;
          this._selectedCloudExplorerKeys.clear();
          if (!this._collapsedCloudFolders) this._collapsedCloudFolders = new Set();
          this._collapsedCloudFolders.delete(targetFolder);
          this.syncExportCloudFolderSelect();
          this.renderMyLibraryList();
          return;
        }

        if (selectedFiles.length > 0 && typeof this.isCloudLibraryOverQuotaLocked === 'function' && this.isCloudLibraryOverQuotaLocked(true)) {
          return;
        }

        if (selectedFiles.length === 1) {
          await this.loadCloudItemToWorkspace(selectedFiles[0], true);
          return;
        }

        if (selectedFiles.length >= 2) {
          const canProceed = await this._confirmDiscardUnsavedBeforeFileOpen();
          if (!canProceed) return;
          const maxSlides = typeof this.getMaxLessonSlidesLimit === 'function' ? this.getMaxLessonSlidesLimit() : 100;
          await this._runWithBatchPinnedPdfSafe(async () => {
            const combinedSlides = [];
            const usedMergeSlideUids = new Set();
            const usedMergeSessionIds = new Set();
            let hasVaultLayerFailure = false;
            let exceededMaxLimit = false;
            for (const it of selectedFiles) {
              const resolved = await this._resolveChunkedItem(it);
              if (resolved && resolved._vaultLayerLoadFailed) {
                hasVaultLayerFailure = true;
                break;
              }
              if (Array.isArray(resolved.playlistSlides) && resolved.playlistSlides.length > 0) {
                if (typeof this._pinSlidePdfDocUidsToBatchSet === 'function') {
                  this._pinSlidePdfDocUidsToBatchSet(resolved.playlistSlides);
                }
                const fileClones = resolved.playlistSlides.map(sl => this._fastCloneSlideValue(sl));
                this._isolateDeckSlideUidsAndAudioJumps(fileClones, usedMergeSlideUids, usedMergeSessionIds, false);
                for (let sIdx = 0; sIdx < fileClones.length; sIdx++) {
                  if (combinedSlides.length >= maxSlides) {
                    exceededMaxLimit = true;
                    break;
                  }
                  const cloneSlide = fileClones[sIdx];
                  if (!cloneSlide.slideTitle) {
                    cloneSlide.slideTitle = fileClones.length > 1
                      ? `${resolved.title || '문항'} (${sIdx + 1})`
                      : (resolved.title || `문항 ${combinedSlides.length + 1}`);
                  }
                  combinedSlides.push(cloneSlide);
                }
              } else if (resolved.slideData) {
                if (typeof this._pinSlidePdfDocUidsToBatchSet === 'function') {
                  this._pinSlidePdfDocUidsToBatchSet([resolved.slideData]);
                }
                if (combinedSlides.length >= maxSlides) {
                  exceededMaxLimit = true;
                  break;
                }
                const cloneSlide = this._fastCloneSlideValue(resolved.slideData);
                this._isolateDeckSlideUidsAndAudioJumps([cloneSlide], usedMergeSlideUids, usedMergeSessionIds, false);
                cloneSlide.slideTitle = resolved.title || cloneSlide.slideTitle || `문항 ${combinedSlides.length + 1}`;
                combinedSlides.push(cloneSlide);
              }
              if (exceededMaxLimit) break;
            }
            if (exceededMaxLimit) {
              this.showToast(`⚠️ 한 번에 최대 ${maxSlides}문항까지만 열 수 있습니다. 선택 파일 수를 줄여 주세요.`);
              return;
            }
            if (hasVaultLayerFailure || !combinedSlides.length) {
              if (hasVaultLayerFailure && typeof this.showImportantAlertModal === 'function') {
                this.showImportantAlertModal({
                  title: '노트 불러오기 실패',
                  descHtml: '네트워크 연결이 불안정하여 선택한 노트(또는 음성) 데이터를 완전히 불러오지 못했습니다.<br>원본 데이터 보호를 위해 열기를 중단했으니 연결 확인 후 다시 열어 주세요.',
                  isDanger: true
                });
              } else {
                this.showToast('⚠️ 불러올 캔버스 데이터가 없습니다.');
              }
              return;
            }
            if (this._checkAndBlockMixedLessonModeSlides(combinedSlides)) {
              return;
            }
            this._remapPlaylistAudioNextSlideIndices(combinedSlides);
            await this._abortActiveRecordingBeforeWorkspaceReplace();
            this._isLoadingSavedWorkspacePackage = true;
            try {
              this._prepareDirectWorkspaceOpenBeforeLoad();
              this._activeLoadedCloudLibraryMeta = null;
              this.startLessonPlaylist(combinedSlides, 0);
              const modalCloud = document.getElementById('modalCloudHub');
              if (modalCloud) modalCloud.classList.remove('show');
              this._finalizeDirectWorkspaceOpenAfterLoad();
              this._markWorkspaceCleanBaseline();
            } finally {
              this._isLoadingSavedWorkspacePackage = false;
            }
          });
        }
      } finally {
        this._isOpeningCloudItemsInProgress = false;
      }
    }

    toggleCloudExplorerMoveMenu(mode = 'move') {
      if (this._isCloudTrashViewActive()) return;
      const reqMode = (mode === 'copy') ? 'copy' : 'move';
      const isCopyMode = (reqMode === 'copy');
      const menuEl = document.getElementById('cloudMoveDropdownMenu');
      if (!menuEl) return;
      if (menuEl.style.display !== 'none' && this._activeCloudMoveMenuMode === reqMode) {
        menuEl.style.display = 'none';
        menuEl.style.height = '';
        this._activeCloudMoveMenuMode = '';
        return;
      }
      if (!this._selectedCloudExplorerKeys || this._selectedCloudExplorerKeys.size === 0) {
        this.showToast(isCopyMode
          ? '📋 복사할 파일의 체크박스(☑)를 먼저 선택해 주세요.'
          : '📦 이동할 파일이나 폴더의 체크박스(☑)를 먼저 선택해 주세요.');
        return;
      }

      const keys = this._getOrderedSelectedCloudKeys();
      const selectedFolderPaths = isCopyMode
        ? []
        : keys.filter(k => k.startsWith('folder:')).map(k => k.slice(7));
      const selectedFileIds = keys.filter(k => k.startsWith('file:')).map(k => k.slice(5));
      const selectedFiles = selectedFileIds
        .map(id => (this.myLibraryCache || []).find(it => it && it.id === id))
        .filter(Boolean);

      if (isCopyMode && selectedFiles.length === 0) {
        this.showToast('📋 복사할 파일을 선택해 주세요.');
        return;
      }
      const hasPlaylistSelection = selectedFiles.some(it => Boolean(it && it.isRefPlaylist)) ||
        selectedFolderPaths.some(p => this._isPlaylistSpacePath(p));
      const hasNoteSelection = selectedFiles.some(it => Boolean(it && !it.isRefPlaylist)) ||
        selectedFolderPaths.some(p => !this._isPlaylistSpacePath(p));
      if (hasPlaylistSelection && hasNoteSelection) {
        this.showToast(`⚠️ 일반 노트와 플레이리스트는 보관 공간이 달라 함께 ${isCopyMode ? '복사' : '이동'}할 수 없습니다.`);
        return;
      }
      const isPlaylistMoveScope = Boolean(hasPlaylistSelection);
      const spaceRootPath = isPlaylistMoveScope ? '__PLAYLISTS__' : '';
      const spaceRootLabel = isPlaylistMoveScope ? '플레이리스트 (루트)' : '내 클라우드 (루트)';
      const spaceRootIcon = isPlaylistMoveScope ? this._getPlaylistStackIconSvg(14) : this._getCloudVaultIconSvg('cloudRoot');
      this._activeCloudMoveMenuMode = reqMode;

      // 선택된 각 항목들의 현재 소속 폴더 파악
      const currentParents = new Set();
      selectedFolderPaths.forEach(src => {
        const parent = src.includes('/') ? src.split('/').slice(0, -1).join('/') : '';
        currentParents.add(parent.toLowerCase());
      });
      selectedFiles.forEach(it => {
        const rawItFolder = String(it.folder || '').trim();
        const effItFolder = it.isRefPlaylist
          ? (this._isPlaylistSpacePath(rawItFolder) ? rawItFolder : '__PLAYLISTS__')
          : rawItFolder;
        currentParents.add(effItFolder.toLowerCase());
      });
      const isAllAlreadyInTarget = (targetPath) => (
        currentParents.size === 1 && currentParents.has(String(targetPath || '').trim().toLowerCase())
      );

      if (!this._moveMenuCollapsedFolders) {
        this._moveMenuCollapsedFolders = new Set();
      }

      const isNameSort = (this._cloudExplorerSortMode === 'name');
      const getDirectChildren = (parentPath, folderPool) => {
        const pLower = String(parentPath || '').toLowerCase();
        const children = folderPool.filter(p => {
          if (!parentPath) return !p.includes('/');
          return p.toLowerCase().startsWith(pLower + '/') && !p.slice(parentPath.length + 1).includes('/');
        });
        if (isNameSort) {
          children.sort((a, b) => this._compareCloudStringsNatural(
            this._cleanCloudFolderDisplayLabel(a.split('/').pop()),
            this._cleanCloudFolderDisplayLabel(b.split('/').pop())
          ));
        }
        return children;
      };

      let validFolders = [];
      let parentsWithSubs = [];
      const recomputeValidFolders = () => {
        const rawFolders = isPlaylistMoveScope
          ? this.getPlaylistCloudSubfoldersList()
          : this.getNoteCloudFoldersList();
        if (isCopyMode) {
          validFolders = rawFolders.slice();
        } else {
          const validFoldersAfterSelfExclude = rawFolders.filter(fPath => {
            const fLow = fPath.toLowerCase();
            return !selectedFolderPaths.some(src => {
              const sLow = src.toLowerCase();
              return fLow === sLow || fLow.startsWith(sLow + '/');
            });
          });
          validFolders = validFoldersAfterSelfExclude.filter(fPath => {
            if (!isAllAlreadyInTarget(fPath)) return true;
            const fLow = fPath.toLowerCase();
            return validFoldersAfterSelfExclude.some(other => other.toLowerCase().startsWith(fLow + '/'));
          });
        }
        parentsWithSubs = validFolders.filter(fPath => getDirectChildren(fPath, validFolders).length > 0);
      };
      recomputeValidFolders();

      let searchQuery = '';
      const activeCurFolder = String(this._activeCloudFolder || '').trim();
      const popupNewFolderParent = isPlaylistMoveScope
        ? (this._isPlaylistSpacePath(activeCurFolder) ? activeCurFolder : '__PLAYLISTS__')
        : ((!activeCurFolder || activeCurFolder === '__ALL_RECENT__' || activeCurFolder === '__UNCATEGORIZED__' || activeCurFolder === '__TRASH__' || this._isPlaylistSpacePath(activeCurFolder))
          ? ''
          : activeCurFolder);
      const popupParentLabel = popupNewFolderParent
        ? this._cleanCloudFolderDisplayLabel(popupNewFolderParent.split('/').pop())
        : '내 클라우드';
      const safePopupNewPlaceholder = this._escapeHtmlStr(`[${popupParentLabel}] 안 새 폴더 이름`);

      menuEl.innerHTML = `
      <div class="win-move-menu-top">
        <div class="win-move-menu-header-row">
          <div class="win-move-menu-header">${isCopyMode ? '복사할 위치 선택' : '이동할 대상 선택'}</div>
          <div class="win-move-menu-header-actions">
            <button type="button" class="win-move-menu-new-folder-toggle" id="btnMoveMenuNewFolder">+ 새 폴더</button>
            <button type="button" class="win-move-menu-fold-all-btn" id="btnMoveMenuFoldAll" style="${parentsWithSubs.length > 0 ? '' : 'display:none;'}">하위 접기</button>
          </div>
        </div>
        <div class="win-move-menu-new-folder-box" id="boxMoveMenuNewFolder" style="display: none;">
          <input type="text" class="win-move-menu-new-folder-input" id="inputMoveMenuNewFolder" placeholder="${safePopupNewPlaceholder}" maxlength="28" autocomplete="off">
          <button type="button" class="win-move-menu-new-folder-submit" id="btnSubmitMoveMenuNewFolder">생성</button>
          <button type="button" class="win-move-menu-new-folder-cancel" id="btnCancelMoveMenuNewFolder">취소</button>
        </div>
        <div class="win-move-menu-search-box">
          ${this._getCloudVaultIconSvg('search')}
          <input type="text" class="win-move-menu-search-input" id="inputMoveMenuFolderSearch" placeholder="${isCopyMode ? '복사할 폴더 검색...' : '이동할 폴더 검색...'}" autocomplete="off">
        </div>
      </div>
      <div class="win-move-menu-list" id="moveMenuFolderTreeList"></div>
    `;

      const listContainer = menuEl.querySelector('#moveMenuFolderTreeList');
      const searchInput = menuEl.querySelector('#inputMoveMenuFolderSearch');
      const btnFoldAll = menuEl.querySelector('#btnMoveMenuFoldAll');
      const btnNewFolderToggle = menuEl.querySelector('#btnMoveMenuNewFolder');
      const boxNewFolder = menuEl.querySelector('#boxMoveMenuNewFolder');
      const inpPopupNewFolder = menuEl.querySelector('#inputMoveMenuNewFolder');
      const btnPopupNewSubmit = menuEl.querySelector('#btnSubmitMoveMenuNewFolder');
      const btnPopupNewCancel = menuEl.querySelector('#btnCancelMoveMenuNewFolder');

      const syncFoldAllBtnText = () => {
        if (!btnFoldAll) return;
        btnFoldAll.style.display = parentsWithSubs.length > 0 ? '' : 'none';
        const allCollapsed = parentsWithSubs.length > 0 && parentsWithSubs.every(p => this._moveMenuCollapsedFolders.has(p));
        btnFoldAll.textContent = allCollapsed ? '모두 펼치기' : '하위 접기';
      };

      const syncUnlockedMoveMenuHeight = () => {
        if (String(searchQuery || '').trim()) return;
        if (boxNewFolder && boxNewFolder.style.display !== 'none') {
          menuEl.style.height = '';
          return;
        }
        if (menuEl.style.display === 'none') return;
        menuEl.style.height = '';
        const naturalH = menuEl.offsetHeight;
        if (naturalH > 0) {
          menuEl.style.height = `${naturalH}px`;
        }
      };

      const matchFolderSearch = (targetStr, queryStr) => {
        if (typeof this.matchesSmartKoreanSearch === 'function') {
          return this.matchesSmartKoreanSearch(targetStr, queryStr);
        }
        return String(targetStr || '').toLowerCase().includes(String(queryStr || '').toLowerCase());
      };

      const closeMenuAndReset = () => {
        menuEl.style.display = 'none';
        menuEl.style.height = '';
        this._activeCloudMoveMenuMode = '';
      };

      const renderTree = () => {
        if (!listContainer) return;
        listContainer.innerHTML = '';
        syncFoldAllBtnText();

        const q = String(searchQuery || '').trim();
        const filteredPool = q
          ? validFolders.filter(fPath => {
            const fClean = this._cleanCloudFolderPathLabel(fPath);
            const selfMatch = matchFolderSearch(`${fPath} ${fClean}`, q);
            const fLow = fPath.toLowerCase();
            const descMatch = validFolders.some(other => (
              other.toLowerCase().startsWith(fLow + '/') &&
              matchFolderSearch(`${other} ${this._cleanCloudFolderPathLabel(other)}`, q)
            ));
            return selfMatch || descMatch;
          })
          : validFolders;

        let renderedCount = 0;

        // (0) 복사 모드 전용 최상단 원클릭 [현재 폴더에 사본 생성]
        if (isCopyMode && (!q || matchFolderSearch('현재 폴더에 사본 생성 복제 사본 만들기', q))) {
          const dupHereBtn = document.createElement('div');
          dupHereBtn.className = 'win-move-menu-item is-copy-here-item';
          dupHereBtn.innerHTML = `
          <div class="win-move-item-left">
            <span class="cloud-tree-icon">${this._getCloudVaultIconSvg('copyFile')}</span>
            <span class="cloud-tree-name">현재 폴더에 사본 생성</span>
          </div>
          <div class="win-move-item-right">
            <span class="win-move-cur-badge">사본 (2)</span>
          </div>
        `;
          dupHereBtn.onclick = (e) => {
            e.stopPropagation();
            closeMenuAndReset();
            this.copySelectedCloudItemsToFolder('', true);
          };
          listContainer.appendChild(dupHereBtn);
          renderedCount++;
        }

        // (1) 최상위 루트 (내 클라우드 또는 플레이리스트 루트)
        const rootSearchKeywords = isPlaylistMoveScope ? '플레이리스트 루트 최상위 기본' : '내 클라우드 루트 최상위 홈';
        const showRootOption = (isCopyMode || !isAllAlreadyInTarget(spaceRootPath)) && (!q || matchFolderSearch(rootSearchKeywords, q));
        if (showRootOption) {
          const isRootCurrentLoc = isAllAlreadyInTarget(spaceRootPath);
          const rootBtn = document.createElement('div');
          rootBtn.className = 'win-move-menu-item';
          rootBtn.innerHTML = `
          <div class="win-move-item-left">
            <span class="cloud-tree-icon">${spaceRootIcon}</span>
            <span class="cloud-tree-name">${spaceRootLabel}</span>
          </div>
          ${isCopyMode && isRootCurrentLoc ? `<div class="win-move-item-right"><span class="win-move-cur-badge">현재 폴더</span></div>` : ''}
        `;
          rootBtn.onclick = (e) => {
            e.stopPropagation();
            closeMenuAndReset();
            if (isCopyMode) {
              this.copySelectedCloudItemsToFolder(spaceRootPath, false);
            } else {
              this.moveSelectedCloudItemsToFolder(spaceRootPath);
            }
          };
          listContainer.appendChild(rootBtn);
          renderedCount++;
        }

        // (2) 윈도우 탐색기 점선(⋮ · ├ · └) + 7px 초슬림 들여쓰기 폴더 트리 렌더링
        const renderLevel = (parentPath, ancestorContinuationFlags = []) => {
          const children = getDirectChildren(parentPath, filteredPool);
          children.forEach((fPath, idx) => {
            const isLastSibling = (idx === children.length - 1);
            const segName = fPath.split('/').pop();
            const subChildren = getDirectChildren(fPath, filteredPool);
            const hasSubs = subChildren.length > 0;
            const isCollapsed = !q && this._moveMenuCollapsedFolders.has(fPath);
            const isCurrentLoc = isAllAlreadyInTarget(fPath);
            const disableRowTarget = (!isCopyMode && isCurrentLoc);

            let indentGuidesHtml = '';
            const hasTreeIndent = ancestorContinuationFlags.length > 0 || Boolean(parentPath && parentPath !== spaceRootPath);
            if (hasTreeIndent) {
              indentGuidesHtml = '<span class="cloud-tree-indent-group">';
              for (let d = 0; d < ancestorContinuationFlags.length; d++) {
                const keepVerticalLine = ancestorContinuationFlags[d];
                indentGuidesHtml += `<span class="cloud-tree-indent-guide${keepVerticalLine ? ' has-vline' : ' is-blank'}"></span>`;
              }
              indentGuidesHtml += `<span class="cloud-tree-indent-guide is-branch${isLastSibling ? ' is-last-branch' : ''}"></span>`;
              indentGuidesHtml += '</span>';
            }

            const rowEl = document.createElement('div');
            rowEl.className = 'win-move-menu-item' + (disableRowTarget ? ' is-disabled-target' : '');
            const safeFPathTitle = this._escapeHtmlStr(this._cleanCloudFolderPathLabel(fPath));
            const safeSegName = this._escapeHtmlStr(this._cleanCloudFolderDisplayLabel(segName));
            rowEl.innerHTML = `
            <div class="win-move-item-left">
              ${indentGuidesHtml}
              <span class="cloud-tree-icon">${this._getCloudVaultIconSvg(hasSubs && !isCollapsed ? 'folderOpen' : 'folderClosed')}</span>
              <span class="cloud-tree-name" title="${safeFPathTitle}">${safeSegName}</span>
            </div>
            <div class="win-move-item-right">
              ${isCurrentLoc ? `<span class="win-move-cur-badge">현재 폴더</span>` : ''}
              ${hasSubs && !q ? `<button type="button" class="win-move-sub-toggle" title="하위 폴더 ${isCollapsed ? '펼치기' : '접기'}">${isCollapsed ? '▸' : '▾'}</button>` : ''}
            </div>
          `;

            const toggleBtn = rowEl.querySelector('.win-move-sub-toggle');
            if (toggleBtn) {
              toggleBtn.onclick = (e) => {
                e.stopPropagation();
                if (this._moveMenuCollapsedFolders.has(fPath)) {
                  this._moveMenuCollapsedFolders.delete(fPath);
                } else {
                  this._moveMenuCollapsedFolders.add(fPath);
                }
                renderTree();
                syncUnlockedMoveMenuHeight();
              };
            }

            rowEl.onclick = (e) => {
              e.stopPropagation();
              if (disableRowTarget) {
                if (hasSubs) {
                  if (this._moveMenuCollapsedFolders.has(fPath)) {
                    this._moveMenuCollapsedFolders.delete(fPath);
                  } else {
                    this._moveMenuCollapsedFolders.add(fPath);
                  }
                  renderTree();
                  syncUnlockedMoveMenuHeight();
                }
                return;
              }
              closeMenuAndReset();
              if (isCopyMode) {
                this.copySelectedCloudItemsToFolder(fPath, false);
              } else {
                this.moveSelectedCloudItemsToFolder(fPath);
              }
            };

            listContainer.appendChild(rowEl);
            renderedCount++;

            if (hasSubs && !isCollapsed) {
              renderLevel(fPath, [...ancestorContinuationFlags, !isLastSibling]);
            }
          });
        };

        renderLevel(spaceRootPath, []);

        if (renderedCount === 0) {
          listContainer.innerHTML = `<div class="win-move-menu-empty">${q ? '검색 결과가 없습니다.' : (isCopyMode ? '복사할 수 있는 폴더가 없습니다.' : '이동할 수 있는 다른 폴더가 없습니다.')}</div>`;
        }
      };

      const closePopupNewFolderBox = () => {
        if (!boxNewFolder) return;
        boxNewFolder.style.display = 'none';
        if (inpPopupNewFolder) inpPopupNewFolder.value = '';
        syncUnlockedMoveMenuHeight();
      };

      const submitPopupNewFolder = async () => {
        if (!inpPopupNewFolder || this._creatingFolderInMoveMenu) return;
        const rawName = String(inpPopupNewFolder.value || '').trim();
        if (!rawName) {
          this.showToast('📁 생성할 폴더 이름을 입력해 주세요.', { important: true });
          inpPopupNewFolder.focus();
          return;
        }
        this._creatingFolderInMoveMenu = true;
        try {
          const createdPath = await this.addCloudFolder(rawName, popupNewFolderParent, { keepActiveView: true });
          if (createdPath) {
            if (popupNewFolderParent) {
              this._moveMenuCollapsedFolders.delete(popupNewFolderParent);
            }
            if (inpPopupNewFolder) inpPopupNewFolder.value = '';
            if (boxNewFolder) boxNewFolder.style.display = 'none';
            recomputeValidFolders();
            renderTree();
            syncUnlockedMoveMenuHeight();
          }
        } finally {
          this._creatingFolderInMoveMenu = false;
        }
      };

      if (btnNewFolderToggle && boxNewFolder) {
        btnNewFolderToggle.onclick = (e) => {
          e.stopPropagation();
          const isOpen = (boxNewFolder.style.display !== 'none');
          if (isOpen) {
            closePopupNewFolderBox();
          } else {
            menuEl.style.height = '';
            boxNewFolder.style.display = 'flex';
            if (inpPopupNewFolder) {
              inpPopupNewFolder.value = '';
              setTimeout(() => inpPopupNewFolder.focus(), 20);
            }
          }
        };
      }
      if (btnPopupNewSubmit) {
        btnPopupNewSubmit.onclick = (e) => {
          e.stopPropagation();
          submitPopupNewFolder();
        };
      }
      if (btnPopupNewCancel) {
        btnPopupNewCancel.onclick = (e) => {
          e.stopPropagation();
          closePopupNewFolderBox();
        };
      }
      if (inpPopupNewFolder) {
        inpPopupNewFolder.onclick = (e) => e.stopPropagation();
        inpPopupNewFolder.onkeydown = (e) => {
          e.stopPropagation();
          if (e.key === 'Enter' && !e.isComposing) {
            e.preventDefault();
            submitPopupNewFolder();
          } else if (e.key === 'Escape') {
            e.preventDefault();
            closePopupNewFolderBox();
          }
        };
      }

      if (btnFoldAll) {
        btnFoldAll.onclick = (e) => {
          e.stopPropagation();
          const allCollapsed = parentsWithSubs.length > 0 && parentsWithSubs.every(p => this._moveMenuCollapsedFolders.has(p));
          if (allCollapsed) {
            parentsWithSubs.forEach(p => this._moveMenuCollapsedFolders.delete(p));
          } else {
            parentsWithSubs.forEach(p => this._moveMenuCollapsedFolders.add(p));
          }
          renderTree();
          syncUnlockedMoveMenuHeight();
        };
      }

      if (searchInput) {
        searchInput.onclick = (e) => e.stopPropagation();
        searchInput.oninput = () => {
          searchQuery = searchInput.value || '';
          renderTree();
          if (!String(searchQuery).trim()) {
            syncUnlockedMoveMenuHeight();
          }
        };
        searchInput.onkeydown = (e) => {
          e.stopPropagation();
          if (e.key === 'Escape') {
            if (searchInput.value) {
              searchInput.value = '';
              searchQuery = '';
              renderTree();
              syncUnlockedMoveMenuHeight();
            } else {
              closeMenuAndReset();
            }
          }
        };
      }

      menuEl.style.height = '';
      renderTree();
      menuEl.style.display = 'flex';
      syncUnlockedMoveMenuHeight();
    }

    async copySelectedCloudItemsToFolder(targetFolder, copyToSameFolder = false) {
      if (this._isCopyingCloudItemsInProgress) return;
      if (!this._selectedCloudExplorerKeys || this._selectedCloudExplorerKeys.size === 0) return;
      if (!this.cloudUser || !this.cloudUser.uid) {
        this.promptCloudLoginForLibrary('🔒 파일 복사는 로그인 후 이용할 수 있습니다.');
        return;
      }
      this._isCopyingCloudItemsInProgress = true;
      const btnCopyEl = document.getElementById('btnCloudActionCopy');
      if (btnCopyEl) {
        btnCopyEl.disabled = true;
        btnCopyEl.innerHTML = `${this._getCloudVaultIconSvg('spinner')}<span>복사 중...</span>`;
      }
      try {
      const reqUid = String(this.cloudUser.uid);
      await this._awaitPendingLibrarySyncBeforeWrite();
      if (!this.cloudUser || this.cloudUser.uid !== reqUid) return;

      const cleanTarget = String(targetFolder || '').trim().replace(/^\/+|\/+$/g, '');
      const keys = this._getOrderedSelectedCloudKeys();
      const fileIds = keys.filter(k => k.startsWith('file:')).map(k => k.slice(5));
      const selectedFiles = fileIds
        .map(id => (this.myLibraryCache || []).find(it => it && it.id === id && this._isOwnedByCurrentCloudUser(it)))
        .filter(Boolean);
      if (selectedFiles.length === 0) return;

      const canonicalFolderList = this.getCloudFoldersList();
      const resolveCanonicalDest = (rawF, forPlaylist = false) => {
        const trimmed = String(rawF || '').trim().replace(/^\/+|\/+$/g, '');
        if (forPlaylist) {
          if (!trimmed || /^__PLAYLISTS__$/i.test(trimmed) || !this._isPlaylistSpacePath(trimmed)) {
            return '__PLAYLISTS__';
          }
          const foundPl = canonicalFolderList.find(f => f.toLowerCase() === trimmed.toLowerCase());
          return foundPl || ('__PLAYLISTS__/' + trimmed.replace(/^__PLAYLISTS__\/+/i, ''));
        }
        if (!trimmed || this._isPlaylistSpacePath(trimmed)) return '';
        const found = canonicalFolderList.find(f => f.toLowerCase() === trimmed.toLowerCase());
        return found || trimmed;
      };

      const fileCopyPlans = selectedFiles.map(it => {
        const isPl = Boolean(it && it.isRefPlaylist);
        const srcFolder = isPl
          ? (this._isPlaylistSpacePath(it.folder) ? String(it.folder).trim() : '__PLAYLISTS__')
          : String(it.folder || '').trim();
        const destFolder = copyToSameFolder
          ? resolveCanonicalDest(srcFolder, isPl)
          : resolveCanonicalDest(cleanTarget, isPl);
        const sameAsSourceFolder = (srcFolder.toLowerCase() === destFolder.toLowerCase());
        return {
          item: it,
          destFolder,
          sameAsSourceFolder,
          action: 'copy',
          finalTitle: String(it.title || '수업 노트').trim() || '수업 노트'
        };
      });

      const simMap = new Map();
      const simKey = (f, t) => `${String(f || '').trim().toLowerCase()}\u0000${String(t || '').trim().toLowerCase()}`;
      if (Array.isArray(this.myLibraryCache)) {
        this.myLibraryCache.forEach(it => {
          if (!it || !this._isOwnedByCurrentCloudUser(it) || this._isCloudItemTrashed(it)) return;
          const t = String(it.title || '').trim();
          if (t) simMap.set(simKey(it.folder, t), it);
        });
      }

      const computeNextSimTitle = (baseTitle, destF) => {
        const cleanBase = String(baseTitle || '수업 노트').trim().replace(/\s*\(\d+\)$/, '').trim() || '수업 노트';
        if (!simMap.has(simKey(destF, cleanBase))) return cleanBase;
        let n = 2;
        while (n < 1000) {
          const cand = `${cleanBase} (${n})`;
          if (!simMap.has(simKey(destF, cand))) return cand;
          n++;
        }
        return `${cleanBase} (${Date.now().toString().slice(-4)})`;
      };

      const countRemainingConflictsAfter = (startIdx) => {
        const tempOccupied = new Set(simMap.keys());
        let rem = 0;
        for (let j = startIdx + 1; j < fileCopyPlans.length; j++) {
          const p = fileCopyPlans[j];
          if (copyToSameFolder || p.sameAsSourceFolder) continue;
          const k = simKey(p.destFolder, p.item.title);
          if (tempOccupied.has(k)) rem++;
          else tempOccupied.add(k);
        }
        return rem;
      };

      let batchAction = null;
      for (let i = 0; i < fileCopyPlans.length; i++) {
        const plan = fileCopyPlans[i];
        const k = simKey(plan.destFolder, plan.item.title);
        const conflictTarget = simMap.get(k) || null;
        if (copyToSameFolder || plan.sameAsSourceFolder) {
          const nextTitle = computeNextSimTitle(plan.item.title, plan.destFolder);
          plan.action = 'rename';
          plan.finalTitle = nextTitle;
          simMap.set(simKey(plan.destFolder, nextTitle), { title: nextTitle, folder: plan.destFolder });
        } else if (conflictTarget && Boolean(conflictTarget.isRefPlaylist) !== Boolean(plan.item.isRefPlaylist)) {
          const nextTitle = computeNextSimTitle(plan.item.title, plan.destFolder);
          plan.action = 'rename';
          plan.finalTitle = nextTitle;
          simMap.set(simKey(plan.destFolder, nextTitle), { title: nextTitle, folder: plan.destFolder, isRefPlaylist: Boolean(plan.item.isRefPlaylist) });
        } else if (conflictTarget) {
          const remainingConflicts = countRemainingConflictsAfter(i);
          const nextTitle = computeNextSimTitle(plan.item.title, plan.destFolder);
          let chosenAction = batchAction;
          if (!chosenAction) {
            const res = await this.promptCloudDuplicateResolution(plan.item.title, plan.destFolder, nextTitle, remainingConflicts);
            chosenAction = (res && res.action) || 'cancel';
            if (res && res.applyToAll && remainingConflicts > 0) {
              batchAction = chosenAction;
            }
          }
          if (chosenAction === 'cancel') {
            return;
          } else if (chosenAction === 'rename') {
            plan.action = 'rename';
            plan.finalTitle = nextTitle;
            simMap.set(simKey(plan.destFolder, nextTitle), { title: nextTitle, folder: plan.destFolder });
          } else if (chosenAction === 'overwrite') {
            plan.action = 'overwrite';
            plan.finalTitle = conflictTarget.title || plan.item.title;
          }
        } else {
          plan.action = 'copy';
          plan.finalTitle = String(plan.item.title || '수업 노트').trim() || '수업 노트';
          simMap.set(k, { title: plan.finalTitle, folder: plan.destFolder });
        }
      }

      let copiedCnt = 0;
      let lastCreatedTitle = '';
      let lastFlashedId = '';

      for (const plan of fileCopyPlans) {
        if (!this.cloudUser || this.cloudUser.uid !== reqUid) break;
        const srcItem = plan.item;
        if (!srcItem) continue;

        if (plan.action === 'overwrite') {
          const liveDup = this._findDuplicateCloudItem(plan.finalTitle, plan.destFolder, srcItem.id);
          if (liveDup) {
            const owRes = await this._overwriteCloudItemWithAnotherLibraryItem(
              srcItem,
              liveDup,
              liveDup.title || plan.finalTitle,
              plan.destFolder,
              { keepSourceItem: true }
            );
            if (!owRes || !owRes.ok) {
              if (owRes && owRes.reason === 'QUOTA_EXCEEDED') break;
              continue;
            }
            copiedCnt++;
            lastCreatedTitle = (owRes.item && owRes.item.title) || plan.finalTitle;
            if (owRes.item && owRes.item.id) lastFlashedId = owRes.item.id;
            continue;
          }
        }

        if (srcItem.isRefPlaylist) {
          const copiedPl = await this._duplicateRefPlaylistItemToFolder(srcItem, plan.finalTitle, plan.destFolder);
          if (!copiedPl) break;
          copiedCnt++;
          lastCreatedTitle = copiedPl.title || plan.finalTitle;
          lastFlashedId = copiedPl.id;
          continue;
        }

        const stepStatus = await this._runWithBatchPinnedPdfSafe(async () => {
          const resolvedSrc = await this._resolveChunkedItem(srcItem);
          if (!resolvedSrc || resolvedSrc._vaultLayerLoadFailed) {
            if (typeof this.showImportantAlertModal === 'function') {
              this.showImportantAlertModal({
                title: '파일 복사 실패',
                descHtml: '네트워크 연결이 불안정하여 원본 파일 데이터를 완전히 불러오지 못했습니다.<br>연결 상태를 확인한 뒤 다시 시도해 주세요.',
                isDanger: true
              });
            } else {
              this.showToast('⚠️ 원본 파일 데이터를 불러오지 못해 복사를 중단했습니다.');
            }
            return 'break';
          }

          const slides = Array.isArray(resolvedSrc.playlistSlides) && resolvedSrc.playlistSlides.length > 0
            ? JSON.parse(JSON.stringify(resolvedSrc.playlistSlides))
            : (resolvedSrc.slideData ? [JSON.parse(JSON.stringify(resolvedSrc.slideData))] : []);
          if (!slides.length) {
            this.showToast('⚠️ 복사할 슬라이드 데이터가 없습니다.');
            return 'continue';
          }
          if (typeof this._pinSlidePdfDocUidsToBatchSet === 'function') {
            this._pinSlidePdfDocUidsToBatchSet(slides);
          }
          this._isolateDeckSlideUidsAndAudioJumps(slides, null, null, true);

          const isDeck = slides.length > 1 || Boolean(resolvedSrc.isPlaylist || srcItem.isPlaylist);
          const summaryText = resolvedSrc.summary || srcItem.summary || (isDeck
            ? `📚 ${slides.length}문항 통째 수업 · ${this._buildSlideSummaryBadge(slides[0])}`
            : this._buildSlideSummaryBadge(slides[0]));
          const newItemId = 'lib_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7);
          const canonDestFolder = plan.destFolder
            ? (this._ensureCloudFolderPathRegistered(plan.destFolder, true) || plan.destFolder)
            : '';

          // 🛡️ 독립된 새 문서 ID와 빈 공유 맵으로 저장하여 원본 영구 QR · vaultKeys 무오염 100% 보장
          const newItemObj = {
            id: newItemId,
            title: plan.finalTitle,
            tags: srcItem.tags || resolvedSrc.tags || (isDeck ? '#통째수업' : '#수학그래프'),
            folder: canonDestFolder,
            summary: summaryText,
            isPlaylist: isDeck,
            slideCount: slides.length,
            playlistSlides: slides,
            ownerUid: this.cloudUser.uid,
            ownerEmail: this.cloudUser.email || '',
            authProvider: this.cloudUser.authProvider || 'email',
            authorName: this.cloudUser.displayName || '내 보관함',
            createdAt: Date.now(),
            slideData: null
          };

          const saveRes = await this._saveLibraryItemWithVaultOrFallback(newItemObj, null, null, false, '파일 복사');
          if (!saveRes || !saveRes.ok) {
            if (!saveRes || saveRes.reason !== 'QUOTA_EXCEEDED') {
              this.showToast('⚠️ 클라우드 서버 복사에 실패했습니다. 네트워크 상태를 확인해 주세요.');
            }
            return 'break';
          }

          const savedManifest = saveRes.manifestItem || newItemObj;
          this.myLibraryCache = (this.myLibraryCache || []).filter(x => x && x.id !== savedManifest.id);
          this.myLibraryCache.unshift(savedManifest);
          copiedCnt++;
          lastCreatedTitle = savedManifest.title || plan.finalTitle;
          lastFlashedId = savedManifest.id;
          return 'ok';
        });
        if (stepStatus === 'break') break;
        if (stepStatus === 'continue') continue;
      }

      if (copiedCnt > 0) {
        if (lastFlashedId) {
          this._flashSavedLibraryItemRow(lastFlashedId, 1800);
        }
        this._selectedCloudExplorerKeys.clear();
        this._saveMyLibraryCacheForCurrentUser();
        this.syncExportCloudFolderSelect();
        this.renderMyLibraryList();
        if (copyToSameFolder) {
          this.showToast(copiedCnt === 1
            ? `📋 [${lastCreatedTitle}] 사본을 생성했습니다.`
            : `📋 선택한 ${copiedCnt}개 파일의 사본을 생성했습니다.`);
        } else {
          const destLabel = cleanTarget ? `[📁 ${cleanTarget.replace(/\//g, ' › ')}]` : '[☁️ 내 클라우드]';
          this.showToast(copiedCnt === 1
            ? `📋 [${lastCreatedTitle}] 파일을 ${destLabel}에 복사했습니다.`
            : `📋 선택한 ${copiedCnt}개 파일을 ${destLabel}에 복사했습니다.`);
        }
      }
      } finally {
        this._isCopyingCloudItemsInProgress = false;
        if (btnCopyEl) {
          btnCopyEl.disabled = false;
        }
        this._syncCloudExplorerSelectionButtons();
      }
    }

    async moveSelectedCloudItemsToFolder(targetFolder) {
      if (!this._selectedCloudExplorerKeys || this._selectedCloudExplorerKeys.size === 0) return;
      await this._awaitPendingLibrarySyncBeforeWrite();
      const cleanTarget = String(targetFolder || '').trim();
      const keys = Array.from(this._selectedCloudExplorerKeys);
      const rawFolderPaths = keys.filter(k => k.startsWith('folder:')).map(k => k.slice(7));
      const fileIds = keys.filter(k => k.startsWith('file:')).map(k => k.slice(5));

      const effectiveFolderPaths = rawFolderPaths.filter(f => {
        if (!f) return false;
        const fLow = f.toLowerCase();
        const tLow = cleanTarget.toLowerCase();
        if (tLow === fLow || tLow.startsWith(fLow + '/')) return false;
        return !rawFolderPaths.some(other => other && other !== f && fLow.startsWith(other.toLowerCase() + '/'));
      });

      const existingFolders = this.getCloudFoldersList();
      const resolveCanonFolder = (rawP) => {
        const trimmed = String(rawP || '').trim().replace(/^\/+|\/+$/g, '');
        if (!trimmed) return '';
        if (/^__PLAYLISTS__$/i.test(trimmed)) return '__PLAYLISTS__';
        const found = existingFolders.find(ef => ef.toLowerCase() === trimmed.toLowerCase());
        if (found) return found;
        if (/^__PLAYLISTS__\//i.test(trimmed)) {
          return '__PLAYLISTS__/' + trimmed.replace(/^__PLAYLISTS__\/+/i, '');
        }
        return trimmed;
      };
      const canonTarget = resolveCanonFolder(cleanTarget);

      const folderMoveSpecs = [];
      for (const srcPath of effectiveFolderPaths) {
        const baseName = srcPath.split('/').pop();
        const rawNewPath = canonTarget ? `${canonTarget}/${baseName}` : baseName;
        const newPath = resolveCanonFolder(rawNewPath);
        if (newPath.toLowerCase() !== srcPath.toLowerCase()) {
          folderMoveSpecs.push({ srcPath, newPath });
        }
      }

      const fileMovePlans = [];
      const plannedIds = new Set();
      if (Array.isArray(this.myLibraryCache)) {
        for (const spec of folderMoveSpecs) {
          const srcLow = spec.srcPath.toLowerCase();
          this.myLibraryCache.forEach(it => {
            if (!it || !this._isOwnedByCurrentCloudUser(it) || this._isCloudItemTrashed(it) || plannedIds.has(it.id)) return;
            const curF = String(it.folder || '').trim();
            const curLow = curF.toLowerCase();
            if (curLow === srcLow) {
              plannedIds.add(it.id);
              fileMovePlans.push({ item: it, destFolder: spec.newPath, fromFolderMove: true });
            } else if (curLow.startsWith(srcLow + '/')) {
              plannedIds.add(it.id);
              fileMovePlans.push({ item: it, destFolder: spec.newPath + curF.slice(spec.srcPath.length), fromFolderMove: true });
            }
          });
        }
        fileIds.forEach(id => {
          if (plannedIds.has(id)) return;
          const it = this.myLibraryCache.find(x => x && x.id === id);
          if (!it || !this._isOwnedByCurrentCloudUser(it) || this._isCloudItemTrashed(it)) return;
          const effDest = it.isRefPlaylist
            ? (this._isPlaylistSpacePath(canonTarget) ? canonTarget : '__PLAYLISTS__')
            : (this._isPlaylistSpacePath(canonTarget) ? '' : canonTarget);
          const curF = String(it.folder || '').trim();
          if (curF.toLowerCase() !== effDest.toLowerCase()) {
            plannedIds.add(it.id);
            fileMovePlans.push({ item: it, destFolder: effDest, fromFolderMove: false });
          }
        });
      }

      if (folderMoveSpecs.length === 0 && fileMovePlans.length === 0) return;

      // 1단계: 변경 전 충돌 검사 및 해결 방식 수집 ([취소] 선택 시 아무것도 변경하지 않고 즉시 이동 취소)
      const simMap = new Map();
      const simKey = (f, t) => `${String(f || '').trim().toLowerCase()}\u0000${String(t || '').trim().toLowerCase()}`;
      if (Array.isArray(this.myLibraryCache)) {
        this.myLibraryCache.forEach(it => {
          if (!it || !this._isOwnedByCurrentCloudUser(it) || this._isCloudItemTrashed(it) || plannedIds.has(it.id)) return;
          const t = String(it.title || '').trim();
          if (t) simMap.set(simKey(it.folder, t), it);
        });
      }

      const computeNextSimTitle = (baseTitle, destF) => {
        const cleanBase = String(baseTitle || '수업 노트').trim().replace(/\s*\(\d+\)$/, '').trim() || '수업 노트';
        if (!simMap.has(simKey(destF, cleanBase))) return cleanBase;
        let n = 2;
        while (n < 1000) {
          const cand = `${cleanBase} (${n})`;
          if (!simMap.has(simKey(destF, cand))) return cand;
          n++;
        }
        return `${cleanBase} (${Date.now().toString().slice(-4)})`;
      };

      const countRemainingConflictsAfter = (startIdx) => {
        const tempOccupied = new Set(simMap.keys());
        let rem = 0;
        for (let j = startIdx + 1; j < fileMovePlans.length; j++) {
          const p = fileMovePlans[j];
          const k = simKey(p.destFolder, p.item.title);
          if (tempOccupied.has(k)) rem++;
          else tempOccupied.add(k);
        }
        return rem;
      };

      let batchAction = null;
      for (let i = 0; i < fileMovePlans.length; i++) {
        const plan = fileMovePlans[i];
        const k = simKey(plan.destFolder, plan.item.title);
        const conflictTarget = simMap.get(k) || null;
        if (conflictTarget && Boolean(conflictTarget.isRefPlaylist) !== Boolean(plan.item.isRefPlaylist)) {
          const nextTitle = computeNextSimTitle(plan.item.title, plan.destFolder);
          plan.action = 'rename';
          plan.finalTitle = nextTitle;
          simMap.set(simKey(plan.destFolder, nextTitle), plan.item);
        } else if (conflictTarget) {
          const remainingConflicts = countRemainingConflictsAfter(i);
          const nextTitle = computeNextSimTitle(plan.item.title, plan.destFolder);
          let chosenAction = batchAction;
          if (!chosenAction) {
            const res = await this.promptCloudDuplicateResolution(plan.item.title, plan.destFolder, nextTitle, remainingConflicts);
            chosenAction = (res && res.action) || 'cancel';
            if (res && res.applyToAll && remainingConflicts > 0) {
              batchAction = chosenAction;
            }
          }
          if (chosenAction === 'cancel') {
            return;
          } else if (chosenAction === 'rename') {
            plan.action = 'rename';
            plan.finalTitle = nextTitle;
            simMap.set(simKey(plan.destFolder, nextTitle), plan.item);
          } else if (chosenAction === 'overwrite') {
            plan.action = 'overwrite';
            plan.finalTitle = conflictTarget.title || plan.item.title;
          }
        } else {
          plan.action = 'move';
          plan.finalTitle = plan.item.title;
          simMap.set(k, plan.item);
        }
      }

      // 2단계: 확정된 파일 이동 / 번호 부여 / 영구링크 보존 덮어쓰기 실행
      let movedCnt = 0;
      const updatedItems = [];

      for (const plan of fileMovePlans) {
        const it = plan.item;
        if (!it) continue;
        if (plan.action === 'overwrite') {
          const liveDup = this._findDuplicateCloudItem(plan.finalTitle, plan.destFolder, it.id);
          if (liveDup) {
            const owRes = await this._overwriteCloudItemWithAnotherLibraryItem(it, liveDup, liveDup.title || plan.finalTitle, plan.destFolder);
            if (!owRes || !owRes.ok) continue;
            for (let uIdx = updatedItems.length - 1; uIdx >= 0; uIdx--) {
              const u = updatedItems[uIdx];
              if (!u || u.id === it.id || u.id === liveDup.id) {
                updatedItems.splice(uIdx, 1);
              }
            }
            if (!plan.fromFolderMove) movedCnt++;
            continue;
          }
        }
        it.title = plan.finalTitle;
        it.folder = plan.destFolder;
        if (!updatedItems.includes(it)) updatedItems.push(it);
        if (!plan.fromFolderMove) movedCnt++;
      }

      // 3단계: 선택된 폴더 트리 경로 갱신 (일부 덮어쓰기 실패 시 잔류 파일 폴더는 보존)
      let folderList = this.getCloudFoldersList();
      const hasCaseInsensitiveFolder = (arr, target) => arr.some(x => x.toLowerCase() === target.toLowerCase());
      for (const spec of folderMoveSpecs) {
        const srcLow = spec.srcPath.toLowerCase();
        const hasRemainingInSrc = Array.isArray(this.myLibraryCache) && this.myLibraryCache.some(it => {
          if (!it || !this._isOwnedByCurrentCloudUser(it) || this._isCloudItemTrashed(it)) return false;
          const curLow = String(it.folder || '').trim().toLowerCase();
          return curLow === srcLow || curLow.startsWith(srcLow + '/');
        });
        if (Array.isArray(this.myLibraryCache)) {
          this.myLibraryCache.forEach(it => {
            if (!it || !this._isOwnedByCurrentCloudUser(it) || !this._isCloudItemTrashed(it)) return;
            const origF = String(it.originalFolder !== undefined ? it.originalFolder : (it.folder || '')).trim();
            const origLow = origF.toLowerCase();
            if (origLow === srcLow) {
              it.originalFolder = spec.newPath;
              it.folder = spec.newPath;
              if (!updatedItems.includes(it)) updatedItems.push(it);
            } else if (origLow.startsWith(srcLow + '/')) {
              const nextOrig = spec.newPath + origF.slice(spec.srcPath.length);
              it.originalFolder = nextOrig;
              it.folder = nextOrig;
              if (!updatedItems.includes(it)) updatedItems.push(it);
            }
          });
        }
        if (!hasRemainingInSrc) {
          folderList = folderList.map(f => {
            const fLow = f.toLowerCase();
            if (fLow === srcLow) return spec.newPath;
            if (fLow.startsWith(srcLow + '/')) return spec.newPath + f.slice(spec.srcPath.length);
            return f;
          });
        }
        if (!hasCaseInsensitiveFolder(folderList, spec.newPath)) {
          folderList.push(spec.newPath);
        }
        movedCnt++;
      }
      if (canonTarget && !hasCaseInsensitiveFolder(folderList, canonTarget)) {
        folderList.push(canonTarget);
      }
      const dedupFolders = [];
      const seenLow = new Set();
      folderList.forEach(f => {
        const cleanF = String(f || '').trim().replace(/^\/+|\/+$/g, '');
        if (!cleanF) return;
        const parts = cleanF.split('/').map(s => s.trim()).filter(Boolean);
        let acc = '';
        for (const seg of parts) {
          const cand = acc ? `${acc}/${seg}` : seg;
          const low = cand.toLowerCase();
          const prev = dedupFolders.find(d => d.toLowerCase() === low);
          if (prev) {
            acc = prev;
          } else {
            acc = cand;
            seenLow.add(low);
            dedupFolders.push(acc);
          }
        }
      });
      this._saveCloudFoldersList(dedupFolders);
      this._saveMyLibraryCacheForCurrentUser();
      this._selectedCloudExplorerKeys.clear();
      this.syncExportCloudFolderSelect();
      this.renderMyLibraryList();

      const destLabel = cleanTarget ? `[📁 ${cleanTarget.replace(/\//g, ' › ')}]` : '[☁️ 내 클라우드]';
      if (movedCnt > 0) {
        this.showToast(`📦 선택한 ${movedCnt}개 항목을 ${destLabel}(으)로 이동했습니다.`);
      }
      const survivingUpdatedItems = updatedItems
        .map(it => (it && it.id && Array.isArray(this.myLibraryCache))
          ? this.myLibraryCache.find(x => x && x.id === it.id)
          : null)
        .filter(Boolean);
      await this._persistCloudItemMetadataBatch(survivingUpdatedItems, { preserveDeletedState: true });
    }

    async handleCloudExplorerDeleteSelected(skipConfirm = false) {
      if (!this._selectedCloudExplorerKeys || this._selectedCloudExplorerKeys.size === 0) {
        this.showToast('🗑️ 삭제할 파일이나 폴더의 체크박스(☑)를 먼저 선택해 주세요.');
        return;
      }
      const isTrashMode = this._isCloudTrashViewActive();
      const keys = Array.from(this._selectedCloudExplorerKeys);
      const folderPaths = isTrashMode
        ? []
        : keys.filter(k => k.startsWith('folder:')).map(k => k.slice(7)).filter(Boolean);
      const directFileIds = new Set(keys.filter(k => k.startsWith('file:')).map(k => k.slice(5)).filter(Boolean));
      if (folderPaths.length === 0 && directFileIds.size === 0) return;

      const isDeletedFolderPath = (p) => {
        const pLow = String(p || '').trim().toLowerCase();
        if (!pLow) return false;
        return folderPaths.some(delF => {
          const dLow = String(delF || '').trim().toLowerCase();
          return dLow && (pLow === dLow || pLow.startsWith(dLow + '/'));
        });
      };

      const collectTargetFileIds = () => {
        const idSet = new Set(directFileIds);
        if (!isTrashMode && folderPaths.length > 0 && Array.isArray(this.myLibraryCache)) {
          this.myLibraryCache.forEach(it => {
            if (!it || !it.id || !this._isOwnedByCurrentCloudUser(it) || this._isCloudItemTrashed(it)) return;
            const curF = String(it.folder || '').trim();
            if (curF && isDeletedFolderPath(curF)) {
              idSet.add(it.id);
            }
          });
        }
        return idSet;
      };

      const previewDeleteIdSet = collectTargetFileIds();
      const previewFilesCount = previewDeleteIdSet.size;
      const referencingPlaylists = this._findActivePlaylistsReferencingItemIds(previewDeleteIdSet);

      // (A) 일반 폴더 뷰: 7일 휴지통 소프트 이동 (영구 QR · 볼트 100% 보존 + 즉시 [실행 취소] 지원)
      if (!isTrashMode) {
        if (!skipConfirm && referencingPlaylists.length > 0 && folderPaths.length === 0) {
          const plNames = referencingPlaylists.slice(0, 2).map(p => `"${this._escapeHtmlStr(p.title || '플레이리스트')}"`).join(', ');
          const extraCnt = referencingPlaylists.length > 2 ? ` 외 ${referencingPlaylists.length - 2}개` : '';
          const okTrashRef = await this.promptCloudConfirmDialog({
            title: '플레이리스트에서 참조 중인 노트입니다',
            descHtml: `선택한 노트는 현재 <strong>${referencingPlaylists.length}개의 플레이리스트</strong>(${plNames}${extraCnt})에 연결되어 있습니다.<br>휴지통으로 이동하시겠습니까?<br><span style="display:inline-block;margin-top:5px;font-size:12px;color:#64748b;">7일 이내 복원 시 그대로 유지되며, 영구 삭제 시 해당 플레이리스트에서 이 노트만 건너뛰고 나머지는 정상 열람됩니다.</span>`,
            confirmLabel: '휴지통으로 이동',
            cancelLabel: '취소',
            isDanger: false
          });
          if (!okTrashRef) return;
        }
        if (!skipConfirm && folderPaths.length > 0 && previewFilesCount > 0) {
          const okTrashFolder = await this.promptCloudConfirmDialog({
            title: '폴더와 내부 파일을 휴지통으로 이동할까요?',
            descHtml: `선택한 폴더 <strong>${folderPaths.length}개</strong>를 삭제하고, 내부 파일 <strong>${previewFilesCount}개</strong>는 <strong>휴지통(7일 보관)</strong>으로 이동합니다.<br><span style="display:inline-block;margin-top:5px;font-size:12px;color:#64748b;">7일 이내에 복원하면 원래 폴더와 공유 링크·영구 QR이 그대로 유지됩니다.</span>`,
            confirmLabel: '휴지통으로 이동',
            cancelLabel: '취소',
            isDanger: false
          });
          if (!okTrashFolder) return;
        } else if (!skipConfirm && folderPaths.length > 0 && previewFilesCount === 0) {
          const okEmptyFolder = await this.promptCloudConfirmDialog({
            title: '선택한 빈 폴더를 삭제하시겠습니까?',
            descHtml: `선택한 폴더 <strong>${folderPaths.length}개</strong>를 삭제합니다.`,
            confirmLabel: '폴더 삭제',
            cancelLabel: '취소',
            isDanger: true
          });
          if (!okEmptyFolder) return;
        }

        if (this.cloudUser && this.cloudUser.uid) {
          const reqUid = String(this.cloudUser.uid);
          await this._awaitPendingLibrarySyncBeforeWrite();
          if (!this.cloudUser || this.cloudUser.uid !== reqUid) return;
        }

        const finalTrashIdSet = collectTargetFileIds();
        let folderList = this.getCloudFoldersList();
        const removedFoldersSnapshot = [];
        if (folderPaths.length > 0) {
          const resolveSurvivingParent = (startFolder) => {
            let cur = String(startFolder || '').trim();
            while (cur && isDeletedFolderPath(cur)) {
              cur = cur.includes('/') ? cur.split('/').slice(0, -1).join('/') : '';
            }
            return cur;
          };
          folderList.forEach(f => {
            if (isDeletedFolderPath(f)) removedFoldersSnapshot.push(f);
          });
          folderList = folderList.filter(f => !isDeletedFolderPath(f));
          this._saveCloudFoldersList(folderList);
          if (this._collapsedCloudFolders) {
            Array.from(this._collapsedCloudFolders).forEach(cf => {
              if (isDeletedFolderPath(cf)) this._collapsedCloudFolders.delete(cf);
            });
          }
          if (this._moveMenuCollapsedFolders) {
            Array.from(this._moveMenuCollapsedFolders).forEach(cf => {
              if (isDeletedFolderPath(cf)) this._moveMenuCollapsedFolders.delete(cf);
            });
          }
          const curActive = String(this._activeCloudFolder || '').trim();
          if (curActive && curActive !== '__ALL_RECENT__' && curActive !== '__PLAYLISTS__' && curActive !== '__UNCATEGORIZED__' && curActive !== '__TRASH__' && isDeletedFolderPath(curActive)) {
            this._activeCloudFolder = resolveSurvivingParent(curActive);
          }
        }

        const itemsToTrash = (this.myLibraryCache || []).filter(it => (
          it && finalTrashIdSet.has(it.id) && !this._isCloudItemTrashed(it)
        ));
        this._selectedCloudExplorerKeys.clear();
        if (itemsToTrash.length > 0) {
          await this._moveCloudLibraryItemsToTrash(itemsToTrash, { deletedFolders: removedFoldersSnapshot });
        } else {
          this.syncExportCloudFolderSelect();
          this.renderMyLibraryList();
        }
        return;
      }

      // (B) 휴지통 뷰: 확인창 후 진짜 영구 삭제 (_deleteCloudLibraryItemCompletely)
      if (!skipConfirm) {
        const hasLinkedShare = Array.isArray(this.myLibraryCache) && this.myLibraryCache.some(it => (
          it && previewDeleteIdSet.has(it.id) && (
            this._hasPermanentCloudItemShare(it) ||
            (typeof this._countActiveCloudItemShares === 'function' && this._countActiveCloudItemShares(it) > 0)
          )
        ));
        const shareWarnHtml = hasLinkedShare
          ? '<br><span style="display:inline-flex;align-items:center;gap:4px;margin-top:6px;color:#dc2626;font-weight:700;"><svg width="13.5" height="13.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" style="flex-shrink:0;" aria-hidden="true"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg><span>연결된 공유 링크와 QR 코드도 함께 비활성화되어 더 이상 열람할 수 없습니다.</span></span>'
          : '';
        const refPlWarnHtml = referencingPlaylists.length > 0
          ? `<br><span style="display:inline-block;margin-top:6px;color:#b45309;font-weight:700;">현재 ${referencingPlaylists.length}개의 플레이리스트에서 참조 중인 원본이 포함되어 있습니다. (영구 삭제 시 플레이리스트에서 해당 항목만 제외됩니다)</span>`
          : '';
        const okDelete = await this.promptCloudConfirmDialog({
          title: '선택한 파일을 영구 삭제하시겠습니까?',
          descHtml: `휴지통에서 선택한 파일 <strong>${previewFilesCount}개</strong>를 영구 삭제합니다.<br>영구 삭제된 파일은 복구할 수 없습니다.${shareWarnHtml}${refPlWarnHtml}`,
          confirmLabel: '영구 삭제',
          cancelLabel: '취소',
          isDanger: true
        });
        if (!okDelete) return;
      }

      if (this.cloudUser && this.cloudUser.uid) {
        const reqUid = String(this.cloudUser.uid);
        await this._awaitPendingLibrarySyncBeforeWrite();
        if (!this.cloudUser || this.cloudUser.uid !== reqUid) return;
      }

      const finalDeleteIdSet = collectTargetFileIds();
      const itemsToDelete = [];

      if (!(this._deletingCloudLibraryItemIds instanceof Set)) {
        this._deletingCloudLibraryItemIds = new Set();
      }
      finalDeleteIdSet.forEach(dId => {
        if (dId) this._deletingCloudLibraryItemIds.add(String(dId));
      });
      if (Array.isArray(this.myLibraryCache) && finalDeleteIdSet.size > 0) {
        this.myLibraryCache = this.myLibraryCache.filter(it => {
          if (it && finalDeleteIdSet.has(it.id)) {
            itemsToDelete.push(it);
            return false;
          }
          return true;
        });
      }

      this._selectedCloudExplorerKeys.clear();
      this._saveMyLibraryCacheForCurrentUser();
      this.syncExportCloudFolderSelect();
      this.renderMyLibraryList();

      try {
        for (const delItem of itemsToDelete) {
          try { await this._deleteCloudLibraryItemCompletely(delItem); } catch (e) { }
        }
      } finally {
        if (this._deletingCloudLibraryItemIds instanceof Set) {
          finalDeleteIdSet.forEach(dId => {
            if (dId) this._deletingCloudLibraryItemIds.delete(String(dId));
          });
        }
      }
    }

    syncExportCloudFolderSelect() {
      const sel = document.getElementById('selectExportCloudFolder');
      if (!sel) return;
      const prevVal = sel.value;
      const folders = this.getNoteCloudFoldersList();
      sel.innerHTML = `<option value="">기본 보관함</option>` +
        folders.map(f => {
          const esc = f.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
          return `<option value="${esc}">${esc}</option>`;
        }).join('');
      const targetVal = (prevVal && folders.includes(prevVal))
        ? prevVal
        : ((this._activeCloudFolder && folders.includes(this._activeCloudFolder)) ? this._activeCloudFolder : '');
      sel.value = targetVal;
    }

    _getMyLibraryStorageKey() {
      if (!this.cloudUser || !this.cloudUser.uid) return null;
      return `graphly_my_library_v2_${this.cloudUser.uid}`;
    }

    _loadMyLibraryCacheForCurrentUser() {
      if (!this.cloudUser || !this.cloudUser.uid) {
        this.myLibraryCache = [];
        return;
      }
      try {
        const key = this._getMyLibraryStorageKey();
        const saved = key ? localStorage.getItem(key) : null;
        if (saved) {
          const parsed = JSON.parse(saved);
          if (Array.isArray(parsed)) {
            this.myLibraryCache = this._sortCloudLibraryItemsInPlace(
              parsed
                .filter(it => this._isOwnedByCurrentCloudUser(it))
                .map(it => this._normalizePlaylistItemFolderInPlace(it))
            );
            return;
          }
        }
      } catch (e) { }
      this.myLibraryCache = [];
    }

    _evictOldLocalCloudFullDocs(excludeDocId = null) {
      try {
        const keys = [];
        for (let i = 0; i < localStorage.length; i++) {
          const k = localStorage.key(i);
          if (k && k.startsWith('graphly_full_doc_') && (!excludeDocId || k !== 'graphly_full_doc_' + excludeDocId)) {
            keys.push(k);
          }
        }
        keys.forEach(k => {
          try { localStorage.removeItem(k); } catch (e) { }
        });
      } catch (e) { }
    }

    _saveMyLibraryCacheForCurrentUser() {
      if (!this.cloudUser || !this.cloudUser.uid) return;
      const key = this._getMyLibraryStorageKey();
      if (!key) return;
      const list = this.myLibraryCache || [];
      const lightList = list.map(it => {
        if (!it) return it;
        if (it.id && ((Array.isArray(it.playlistSlides) && it.playlistSlides.length > 0) || it.slideData) && typeof this._idbCacheSet === 'function') {
          try {
            this._idbCacheSet('graphly_full_doc_' + it.id, JSON.stringify(it)).catch(() => { });
          } catch (e) { }
        }
        return {
          ...it,
          playlistSlides: null,
          slideData: null
        };
      });
      try {
        localStorage.setItem(key, JSON.stringify(lightList));
      } catch (e) {
        this._evictOldLocalCloudFullDocs();
        try {
          localStorage.setItem(key, JSON.stringify(lightList));
        } catch (e2) { }
      }
    }

    _persistActiveCloudUserSession() {
      try {
        if (this.cloudUser && this.cloudUser.uid) {
          localStorage.setItem('graphly_active_session_user_v2', JSON.stringify(this.cloudUser));
        } else {
          localStorage.removeItem('graphly_active_session_user_v2');
        }
      } catch (e) { }
    }

    _getCanonicalUidForEmail(email, fallbackRawUid = '', authProvider = 'google') {
      const normEmail = String(email || '').trim().toLowerCase();
      const isIdAuth = (
        authProvider === 'email' ||
        authProvider === 'id' ||
        String(fallbackRawUid || '').startsWith('id_')
      );
      const prefix = isIdAuth ? 'id_' : 'acct_';
      if (normEmail && normEmail.includes('@')) {
        return prefix + normEmail.replace(/[^a-z0-9@.+_-]/g, '_');
      }
      const raw = String(fallbackRawUid || normEmail || 'user').trim();
      return raw.startsWith(prefix) ? raw : (prefix + raw.replace(/[^a-z0-9@.+_-]/g, '_'));
    }

    _normalizeRemoteSessionList(remoteDoc) {
      const map = new Map();
      if (remoteDoc && typeof remoteDoc === 'object') {
        if (Array.isArray(remoteDoc.activeSessions)) {
          remoteDoc.activeSessions.forEach((entry) => {
            const sid = entry && typeof entry.id === 'string' ? entry.id.trim() : '';
            const ts = Number(entry && entry.ts) || 0;
            if (sid) {
              const prev = map.get(sid) || 0;
              if (ts >= prev) map.set(sid, ts);
            }
          });
        }
        const legacyId = typeof remoteDoc.activeSessionId === 'string' ? remoteDoc.activeSessionId.trim() : '';
        if (legacyId && !map.has(legacyId)) {
          map.set(legacyId, Number(remoteDoc.updatedAt) || 0);
        }
      }
      return Array.from(map.entries())
        .map(([id, ts]) => ({ id, ts }))
        .sort((a, b) => b.ts - a.ts);
    }

    _registerNewDeviceSessionLock(uid) {
      if (!uid) return '';
      const MAX_CONCURRENT_SESSIONS = 2;
      const nowMs = Date.now();
      const sessionId = 'sess_' + nowMs + '_' + Math.random().toString(36).slice(2, 8);
      this._lastSessionLockRegisteredAt = nowMs;
      this._lastSessionLockCheckMs = nowMs;
      this._activeRegisteredSessionId = sessionId;
      try {
        localStorage.setItem('graphly_device_session_' + uid, sessionId);
        localStorage.setItem('graphly_device_session_ts_' + uid, String(nowMs));
      } catch (e) { }
      if (typeof window !== 'undefined' && window.location && /^https?:$/i.test(window.location.protocol) && typeof this._firestoreRestWriteSingleDoc === 'function') {
        const writePromise = (async () => {
          const existing = (typeof this._firestoreRestReadDoc === 'function')
            ? await this._firestoreRestReadDoc('user_preferences', 'session_' + uid, true).catch(() => null)
            : null;
          const prevSessions = this._normalizeRemoteSessionList(existing).filter((s) => s.id !== sessionId);
          const mergedTop2 = [{ id: sessionId, ts: nowMs }, ...prevSessions].slice(0, MAX_CONCURRENT_SESSIONS);
          await this._firestoreRestWriteSingleDoc('user_preferences', 'session_' + uid, JSON.stringify({
            uid,
            activeSessionId: sessionId,
            activeSessions: mergedTop2,
            updatedAt: nowMs
          }), { ownerUid: uid });
        })().catch(() => { }).finally(() => {
          if (this._pendingSessionLockWritePromise === writePromise) {
            this._pendingSessionLockWritePromise = null;
          }
        });
        this._pendingSessionLockWritePromise = writePromise;
      }
      return sessionId;
    }

    async _releaseDeviceSessionSlotOnLogout(uid) {
      if (!uid || uid === 'guest') return false;
      if (typeof window === 'undefined' || !window.location || !/^https?:$/i.test(window.location.protocol)) return false;
      if (typeof this._firestoreRestReadDoc !== 'function' || typeof this._firestoreRestWriteSingleDoc !== 'function') return false;
      let localSid = '';
      try {
        localSid = String(localStorage.getItem('graphly_device_session_' + uid) || '').trim();
      } catch (_) { }
      if (!localSid) return false;
      const releaseTask = (async () => {
        const existing = await this._firestoreRestReadDoc('user_preferences', 'session_' + uid, true).catch(() => null);
        if (!existing) return false;
        const prevList = this._normalizeRemoteSessionList(existing);
        const remaining = prevList.filter((s) => s.id !== localSid);
        if (remaining.length === prevList.length) return false;
        const nowMs = Date.now();
        await this._firestoreRestWriteSingleDoc('user_preferences', 'session_' + uid, JSON.stringify({
          uid,
          activeSessionId: (remaining[0] && remaining[0].id) || '',
          activeSessions: remaining.slice(0, 2),
          updatedAt: nowMs
        }), { ownerUid: uid });
        return true;
      })();
      return await Promise.race([
        releaseTask,
        new Promise((resolve) => setTimeout(() => resolve(false), 1200))
      ]).catch(() => false);
    }

    async verifyActiveDeviceSessionLock() {
      if (!this.cloudUser || !this.cloudUser.uid) return true;
      if (this._isExplicitAuthFlowInProgress) return true;
      if (this.isAudioRecording || this._isStartingAudioRecording || this._stoppingAudioRecordingPromise) return true;
      if (this._lastSessionLockRegisteredAt && (Date.now() - this._lastSessionLockRegisteredAt < 10000)) return true;
      if (!this._canSyncCustomGraphsToFirestore() || typeof this._firestoreRestReadDoc !== 'function') return true;
      const MAX_CONCURRENT_SESSIONS = 2;
      const uid = this.cloudUser.uid;
      if (this._pendingSessionLockWritePromise) {
        try { await this._pendingSessionLockWritePromise; } catch (e) { }
      }
      let localSessionId = '';
      let localSessionTs = 0;
      try {
        localSessionId = localStorage.getItem('graphly_device_session_' + uid) || '';
        localSessionTs = Number(localStorage.getItem('graphly_device_session_ts_' + uid) || 0) || 0;
      } catch (e) { }
      if (!localSessionId) {
        this._registerNewDeviceSessionLock(uid);
        return true;
      }
      try {
        const remote = await this._firestoreRestReadDoc('user_preferences', 'session_' + uid, true);
        if (!this.cloudUser || this.cloudUser.uid !== uid || this._isExplicitAuthFlowInProgress) return true;
        if (this._lastSessionLockRegisteredAt && (Date.now() - this._lastSessionLockRegisteredAt < 10000)) return true;
        let latestLocalSessionId = localSessionId;
        let latestLocalTs = localSessionTs;
        try {
          latestLocalSessionId = localStorage.getItem('graphly_device_session_' + uid) || localSessionId;
          latestLocalTs = Number(localStorage.getItem('graphly_device_session_ts_' + uid) || 0) || localSessionTs;
        } catch (e) { }
        const sessions = this._normalizeRemoteSessionList(remote);
        if (sessions.length === 0) return true;
        if (sessions.some((s) => s.id === latestLocalSessionId)) {
          return true;
        }
        const minSlotTs = Number(sessions[sessions.length - 1] && sessions[sessions.length - 1].ts) || Number(remote && remote.updatedAt) || 0;
        if (latestLocalTs > 0 && minSlotTs > 0 && latestLocalTs >= minSlotTs) {
          const merged = this._normalizeRemoteSessionList({
            activeSessions: [{ id: latestLocalSessionId, ts: latestLocalTs }, ...sessions]
          }).slice(0, MAX_CONCURRENT_SESSIONS);
          const topTs = Math.max(latestLocalTs, Number(merged[0] && merged[0].ts) || 0);
          this._firestoreRestWriteSingleDoc('user_preferences', 'session_' + uid, JSON.stringify({
            uid,
            activeSessionId: (merged[0] && merged[0].id) || latestLocalSessionId,
            activeSessions: merged,
            updatedAt: topTs
          }), { ownerUid: uid }).catch(() => { });
          return true;
        }
        await this.handleCloudLogout(true);
        this.showToast('🔒 다른 기기에서 로그인되어 현재 기기는 자동 로그아웃되었습니다.');
        return false;
      } catch (e) { }
      return true;
    }

    _restoreActiveCloudUserSession() {
      try {
        const raw = localStorage.getItem('graphly_active_session_user_v2');
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed && parsed.uid && parsed.emailVerified !== false) {
            if (parsed.email && parsed.email.includes('@')) {
              parsed.uid = this._getCanonicalUidForEmail(parsed.email, parsed.uid, parsed.authProvider || 'google');
            }
            delete parsed.isReviewerTest;
            this.cloudUser = parsed;
            this._loadMyLibraryCacheForCurrentUser();
            return;
          }
        }
      } catch (e) { }
      this.cloudUser = null;
      this._verifiedJwtSyncedUid = '';
      this._inflightIdTokenRefresh = null;
      this._lastProactiveTokenRefreshAt = 0;
      this._inflightLibrarySyncPromise = null;
      this._inflightLibraryFetchObj = null;
      this._librarySyncedOnceUid = '';
      this.myLibraryCache = [];
    }

    switchCloudIdAuthTab(mode = 'login') {
      this._cloudIdAuthTab = (mode === 'signup') ? 'signup' : 'login';
      const tabLogin = document.getElementById('tabBtnCloudIdLogin');
      const tabSignup = document.getElementById('tabBtnCloudIdSignup');
      const extraFields = document.getElementById('cloudSignupExtraFields');
      const helperRow = document.getElementById('cloudLoginHelperRow');
      const btnSubmit = document.getElementById('btnSubmitCloudEmailLogin');
      const isSignup = (this._cloudIdAuthTab === 'signup');
      if (tabLogin) {
        tabLogin.className = isSignup ? 'settings-clean-btn' : 'settings-clean-btn active';
      }
      if (tabSignup) {
        tabSignup.className = isSignup ? 'settings-clean-btn active' : 'settings-clean-btn';
      }
      if (extraFields) {
        extraFields.style.display = isSignup ? 'flex' : 'none';
      }
      if (helperRow) {
        helperRow.style.display = isSignup ? 'none' : 'flex';
      }
      if (btnSubmit) {
        btnSubmit.textContent = isSignup ? '인증메일 발송 및 가입' : '로그인';
      }
    }

    _clearPendingPostLoginReturn() {
      this._pendingPostLoginReturn = null;
      try {
        sessionStorage.removeItem('graphly_post_login_return_v1');
      } catch (_) { }
    }

    _consumePendingPostLoginReturn() {
      let rec = this._pendingPostLoginReturn || null;
      this._pendingPostLoginReturn = null;
      try {
        const raw = sessionStorage.getItem('graphly_post_login_return_v1');
        sessionStorage.removeItem('graphly_post_login_return_v1');
        if (!rec && raw) {
          const parsed = JSON.parse(raw);
          if (parsed && typeof parsed === 'object') {
            rec = parsed;
          }
        }
      } catch (_) { }
      if (!rec || !rec.target) return false;
      if (!Number(rec.expiresAt) || Date.now() > Number(rec.expiresAt)) return false;
      if (
        (typeof this._isSmartNoteViewerOverlayOpen === 'function' && this._isSmartNoteViewerOverlayOpen()) ||
        this.isStudentAudioVideoOnlyMode ||
        this._isAudioReplayActive ||
        this._isPureSharedViewerSession
      ) {
        return false;
      }
      if (!this.isDrawerCollapsed && this.activeDrawerPanel === 'panelSettings' && typeof this.closeDrawer === 'function') {
        this.closeDrawer();
      }
      const target = String(rec.target);
      if (target === 'cloud' && typeof this.openCloudHubModal === 'function') {
        this.openCloudHubModal(rec.fromExportModal ? { fromExportModal: true } : null);
        return true;
      }
      if (target === 'pricing' && typeof this.openProPricingModal === 'function') {
        this.openProPricingModal();
        return true;
      }
      if (target === 'share') {
        if (typeof this.openShareModal === 'function') {
          this.openShareModal();
          return true;
        }
        const btnShareEl = (typeof document !== 'undefined') ? document.getElementById('btnOpenShareModal') : null;
        if (btnShareEl && typeof btnShareEl.click === 'function') {
          btnShareEl.click();
          return true;
        }
      }
      if (target === 'inkClips' && typeof this.openInkClipsPopover === 'function') {
        this.openInkClipsPopover();
        return true;
      }
      return false;
    }

    promptCloudLoginForLibrary(toastMessage = '🔒 클라우드 보관함은 로그인 후 이용할 수 있습니다.', options = null) {
      if (this.isAudioRecording || this._isStartingAudioRecording) {
        this.showToast(toastMessage || '🔒 로그인 후 이용할 수 있는 기능입니다. (녹화 종료 후 로그인해 주세요)', { important: true });
        return;
      }
      let returnTarget = (options && typeof options.returnModal === 'string') ? options.returnModal.trim() : '';
      if (!returnTarget && typeof document !== 'undefined') {
        const mc = document.getElementById('modalCloudHub');
        const mp = document.getElementById('modalProPricing');
        const ms = document.getElementById('modalShare');
        if (mc && mc.classList.contains('show')) returnTarget = 'cloud';
        else if (mp && mp.classList.contains('show')) returnTarget = 'pricing';
        else if (ms && ms.classList.contains('show')) returnTarget = 'share';
      }
      const wasFromExportModal = Boolean(returnTarget === 'cloud' && this._returnToShareModalAfterCloudSave);
      if (returnTarget && ['cloud', 'pricing', 'share', 'inkClips'].includes(returnTarget)) {
        const retPayload = {
          target: returnTarget,
          fromExportModal: wasFromExportModal,
          expiresAt: Date.now() + 600000
        };
        this._pendingPostLoginReturn = retPayload;
        try {
          sessionStorage.setItem('graphly_post_login_return_v1', JSON.stringify(retPayload));
        } catch (_) { }
      }
      this._returnToShareModalAfterCloudSave = false;
      this.showToast(toastMessage);
      if (this.isAllUIHidden && typeof this.toggleAllUIHidden === 'function') {
        this.toggleAllUIHidden(false);
      }
      const modalCloud = document.getElementById('modalCloudHub');
      if (modalCloud) modalCloud.classList.remove('show');
      const modalPro = document.getElementById('modalProPricing');
      if (modalPro) modalPro.classList.remove('show');
      const modalShare = document.getElementById('modalShare');
      if (modalShare) modalShare.classList.remove('show');
      if (typeof this.openDrawer === 'function') {
        this.openDrawer('panelSettings');
      }
      const boxEmailLogin = document.getElementById('cloudEmailLoginBox');
      if (boxEmailLogin) {
        boxEmailLogin.style.display = 'none';
      }
      const acctSec = document.getElementById('settingsAccountSection');
      if (acctSec && acctSec.scrollIntoView) {
        setTimeout(() => acctSec.scrollIntoView({ behavior: 'smooth', block: 'nearest' }), 80);
      }
      this.syncCloudAuthUI();
      const inlineMsg = String(toastMessage || '').replace(/^[\s🔒🔑☁️⭐📎👑💎⚠️ℹ️]+/u, '').trim();
      if (inlineMsg && typeof this._setAccountAuthInlineStatus === 'function') {
        this._setAccountAuthInlineStatus(inlineMsg, false);
      }
      this.renderMyLibraryList();
    }

    getSubscriptionRemainingInfo(nowMs = Date.now()) {
      const emptyInfo = {
        tier: 'free',
        isPaid: false,
        activeExpiresAt: 0,
        remainingDays: 0,
        formattedDate: '',
        deferredProDays: 0,
        totalExpiresAt: 0,
        totalFormattedDate: ''
      };
      if (!this.cloudUser || !this.cloudUser.uid) return emptyInfo;
      const tier = this.getUserSubscriptionTier();
      if (tier !== 'pro' && tier !== 'premium') return emptyInfo;

      const uid = this.cloudUser.uid;
      const meta = (this._subStateMeta && this._subStateMeta.uid === uid)
        ? this._subStateMeta
        : this._readStoredSubStateForUid(uid);

      const DAY_MS = 24 * 60 * 60 * 1000;
      const premExp = meta ? (Number(meta.premiumExpiresAt) || 0) : 0;
      const proExp = meta ? (Number(meta.proExpiresAt) || 0) : 0;
      const totExp = meta ? (Number(meta.expiresAt) || 0) : 0;

      const activeExpiresAt = tier === 'premium'
        ? (premExp > nowMs ? premExp : (totExp > nowMs ? totExp : 0))
        : (proExp > nowMs ? proExp : (totExp > nowMs ? totExp : 0));

      const totalExpiresAt = Math.max(activeExpiresAt, proExp, totExp);
      const deferredProDays = (tier === 'premium' && activeExpiresAt > nowMs && proExp > activeExpiresAt + 60000)
        ? Math.max(1, Math.ceil((proExp - activeExpiresAt) / DAY_MS))
        : 0;

      const formatDateDot = (ts) => {
        if (!ts || !(ts > 0)) return '';
        try {
          const d = new Date(Number(ts));
          if (Number.isNaN(d.getTime())) return '';
          return `${d.getFullYear()}. ${String(d.getMonth() + 1).padStart(2, '0')}. ${String(d.getDate()).padStart(2, '0')}.`;
        } catch (e) {
          return '';
        }
      };

      const remainingDays = activeExpiresAt > nowMs
        ? Math.max(1, Math.ceil((activeExpiresAt - nowMs) / DAY_MS))
        : 0;

      return {
        tier,
        isPaid: true,
        activeExpiresAt,
        remainingDays,
        formattedDate: formatDateDot(activeExpiresAt),
        deferredProDays,
        totalExpiresAt,
        totalFormattedDate: formatDateDot(totalExpiresAt)
      };
    }

    refreshAccountSubscriptionStatusUI() {
      const lblStatus = document.getElementById('lblCloudUserStatus');
      const lblProAcct = document.getElementById('lblProModalAccountStatus');
      const lblProAcctBadge = document.getElementById('lblProModalAccountBadge');
      const lblSettingsAcct = document.getElementById('lblSettingsAccountStatus');

      if (!this.cloudUser) {
        if (lblStatus) {
          lblStatus.style.display = 'none';
          lblStatus.textContent = '';
        }
        if (lblProAcctBadge) {
          lblProAcctBadge.className = 'pricing-acct-badge is-guest';
          lblProAcctBadge.innerHTML = `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect><path d="M7 11V7a5 5 0 0 1 10 0v4"></path></svg><span>로그인 필요</span>`;
        }
        if (lblProAcct) {
          lblProAcct.textContent = '결제할 계정에 먼저 로그인해 주세요.';
        }
        if (lblSettingsAcct) {
          lblSettingsAcct.classList.remove('has-sub-expiry');
          lblSettingsAcct.style.display = 'none';
          lblSettingsAcct.textContent = '';
          lblSettingsAcct.title = '';
        }
        if (typeof this.syncPromoBannerEntryButtonsUI === 'function') {
          this.syncPromoBannerEntryButtonsUI();
        }
        return;
      }

      const emailStr = this.cloudUser.email || this.cloudUser.loginId || '';
      const subInfo = this.getSubscriptionRemainingInfo();
      const tier = subInfo.tier;
      const hasExpiry = subInfo.isPaid && subInfo.remainingDays > 0;

      if (lblStatus) {
        lblStatus.style.display = 'inline-flex';
        lblStatus.style.alignItems = 'center';
        lblStatus.style.flexWrap = 'wrap';
        const escHtml = (s) => this._escapeHtmlStr(s);
        const tierPillHtml = tier === 'premium'
          ? '<span class="acct-tier-inline-pill is-premium"><svg width="10.5" height="10.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 3h12l4 6-10 13L2 9z"/><path d="M11 3L8 9l4 13 4-13-3-6"/><path d="M2 9h20"/></svg><span>Premium</span></span>'
          : (tier === 'pro'
            ? '<span class="acct-tier-inline-pill is-pro"><svg width="10.5" height="10.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 4l3 12h14l3-12-6 7-4-7-4 7-6-7zm3 16h14"/></svg><span>Pro</span></span>'
            : '');
        const remainSuffix = hasExpiry ? ` (${subInfo.remainingDays}일 남음)` : '';
        const namePart = escHtml(this.cloudUser.displayName || '회원');
        const mailPart = emailStr ? ` (${escHtml(emailStr)})` : '';
        lblStatus.innerHTML = `<span class="acct-live-status-dot" aria-hidden="true"></span><span>${namePart}${mailPart}${escHtml(remainSuffix)}</span>${tierPillHtml}`;
      }

      if (lblProAcctBadge) {
        lblProAcctBadge.className = 'pricing-acct-badge is-verified';
        lblProAcctBadge.innerHTML = `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path><path d="m9 12 2 2 4-4"></path></svg><span>결제 계정</span>`;
      }

      if (lblProAcct) {
        lblProAcct.innerHTML = '';
        const spanName = document.createElement('span');
        spanName.textContent = this.cloudUser.displayName || '회원';
        lblProAcct.appendChild(spanName);

        if (emailStr) {
          const spanMail = document.createElement('span');
          spanMail.className = 'acct-muted';
          spanMail.textContent = ` (${emailStr})`;
          lblProAcct.appendChild(spanMail);
        }

        if (hasExpiry) {
          const cleanTierName = tier === 'premium' ? 'Premium' : 'Pro';
          const datePart = subInfo.formattedDate ? ` · ${subInfo.formattedDate}까지` : '';
          const deferPart = subInfo.deferredProDays > 0 ? `, 이후 Pro ${subInfo.deferredProDays}일 연장` : '';
          const spanSub = document.createElement('span');
          spanSub.className = 'acct-sub-pill';
          spanSub.textContent = ` · ${cleanTierName} ${subInfo.remainingDays}일 남음${datePart}${deferPart}`;
          lblProAcct.appendChild(spanSub);
        }
      }

      if (lblSettingsAcct) {
        lblSettingsAcct.style.display = 'flex';
        lblSettingsAcct.style.color = '';
        lblSettingsAcct.style.fontSize = '';
        lblSettingsAcct.style.fontWeight = '';
        lblSettingsAcct.innerHTML = '';

        const acctText = emailStr || this.cloudUser.displayName || '';
        const planLabel = tier === 'premium' ? 'Premium' : (tier === 'pro' ? 'Pro' : '무료');
        const planClass = tier === 'premium' ? 'is-pro is-premium' : (tier === 'pro' ? 'is-pro' : 'is-free');

        const spanEmail = document.createElement('span');
        spanEmail.className = 'settings-account-id-text';
        spanEmail.textContent = acctText;
        spanEmail.title = acctText;

        const spanPlan = document.createElement('span');
        spanPlan.className = `settings-account-plan-badge ${planClass}`;
        spanPlan.textContent = planLabel;

        const btnInlineLogout = document.createElement('button');
        btnInlineLogout.type = 'button';
        btnInlineLogout.className = 'settings-inline-logout-btn';
        btnInlineLogout.textContent = '로그아웃';
        btnInlineLogout.title = '로그아웃';
        btnInlineLogout.onclick = (e) => {
          e.stopPropagation();
          this.requestManualCloudLogout();
        };

        if (hasExpiry) {
          lblSettingsAcct.classList.add('has-sub-expiry');
          const mainRow = document.createElement('div');
          mainRow.className = 'settings-account-main-row';
          mainRow.appendChild(spanEmail);
          mainRow.appendChild(spanPlan);

          const expRow = document.createElement('div');
          expRow.className = 'settings-account-sub-expiry-row';

          const expLeft = document.createElement('div');
          expLeft.className = 'settings-account-sub-expiry-left';

          const spanDays = document.createElement('span');
          spanDays.className = `settings-account-remain-days ${tier === 'premium' ? 'is-premium' : 'is-pro'}`;
          spanDays.textContent = `${subInfo.remainingDays}일 남음`;

          const spanDate = document.createElement('span');
          spanDate.className = 'settings-account-expire-date';
          const dateText = subInfo.formattedDate ? `${subInfo.formattedDate}까지` : '';
          spanDate.textContent = subInfo.deferredProDays > 0
            ? `${dateText}${dateText ? ' ' : ''}(+Pro ${subInfo.deferredProDays}일)`
            : dateText;

          expLeft.appendChild(spanDays);
          if (spanDate.textContent) {
            expLeft.appendChild(spanDate);
          }
          expRow.appendChild(expLeft);
          expRow.appendChild(btnInlineLogout);
          lblSettingsAcct.appendChild(mainRow);
          lblSettingsAcct.appendChild(expRow);

          const tooltipParts = [`${planLabel} · ${subInfo.remainingDays}일 남음`];
          if (subInfo.formattedDate) tooltipParts.push(`(${subInfo.formattedDate}까지)`);
          if (subInfo.deferredProDays > 0) {
            tooltipParts.push(`이후 Pro ${subInfo.deferredProDays}일 자동 연장`);
          }
          lblSettingsAcct.title = tooltipParts.join(' ');
        } else {
          lblSettingsAcct.classList.remove('has-sub-expiry');
          lblSettingsAcct.title = '';
          const rightGrp = document.createElement('span');
          rightGrp.className = 'settings-account-right-group';
          rightGrp.appendChild(spanPlan);
          rightGrp.appendChild(btnInlineLogout);
          lblSettingsAcct.appendChild(spanEmail);
          lblSettingsAcct.appendChild(rightGrp);
        }
      }
      if (typeof this.syncPromoBannerEntryButtonsUI === 'function') {
        this.syncPromoBannerEntryButtonsUI();
      }
    }

    syncCloudAuthUI() {
      const lblBtn = document.getElementById('lblCloudAuthBtnText');
      const boxEmailLogin = document.getElementById('cloudEmailLoginBox');
      const btnEmailToggle = document.getElementById('btnCloudEmailLoginToggle');
      const verifyBanner = document.getElementById('cloudEmailVerifyBanner');
      const btnProGoLogin = document.getElementById('btnProModalGoLogin');
      const settingsLoggedOutRow = document.getElementById('settingsAccountLoggedOutActions');
      const settingsLoggedInRow = document.getElementById('settingsAccountLoggedInActions');

      this.refreshAccountSubscriptionStatusUI();

      if (this.cloudUser) {
        if (lblBtn) lblBtn.textContent = '로그아웃';
        if (boxEmailLogin) boxEmailLogin.style.display = 'none';
        if (verifyBanner) verifyBanner.style.display = 'none';
        if (btnEmailToggle) btnEmailToggle.style.display = 'none';
        if (btnProGoLogin) btnProGoLogin.style.display = 'none';
        if (settingsLoggedOutRow) settingsLoggedOutRow.style.display = 'none';
        if (settingsLoggedInRow) settingsLoggedInRow.style.display = 'flex';
      } else {
        if (lblBtn) lblBtn.textContent = '구글 로그인';
        if (btnEmailToggle) btnEmailToggle.style.display = 'inline-flex';
        if (btnProGoLogin) btnProGoLogin.style.display = 'inline-flex';
        if (settingsLoggedOutRow) settingsLoggedOutRow.style.display = 'flex';
        if (settingsLoggedInRow) settingsLoggedInRow.style.display = 'none';
      }
      if (typeof this.onCustomGraphUserChanged === 'function') {
        this.onCustomGraphUserChanged();
      }
      if (typeof this.onCustomClipUserChanged === 'function') {
        this.onCustomClipUserChanged();
      }
      if (typeof this.onUserPreferencesAuthChanged === 'function') {
        this.onUserPreferencesAuthChanged();
      }
    }

    // ============================================================================
    // 👤 [로그인 계정별 개인 칠판 프로필(환경설정 · 필기바 위치 · 펜/배경 · 단축키) 로컬 영구 보존 & 클라우드 동기화 엔진]
    // - 어떤 경우에도 공장초기화(defaultPrefs 덮어쓰기) 없이 기기 로컬 설정을 영구 유지하며,
    //   로그인 시 해당 계정의 클라우드 프로필을 모든 본인 기기(학원 PC·액정타블렛·집 PC·아이패드)에 일관 동기화!
    // - 기기 하드웨어 종속 항목(펜 포인터 표시 showVirtualStylus, 녹음 볼륨 audioRecordVolume)은 기기별 로컬 전용 유지!
    // ============================================================================
    _getUserPrefsStorageKey(uid = null) {
      const targetUid = uid || ((this.cloudUser && this.cloudUser.uid) ? this.cloudUser.uid : 'guest');
      return `graphly_user_prefs_v1_${targetUid}`;
    }

    _isIsolatedScreenAnnotateWindow() {
      if (typeof window === 'undefined') return false;
      if (window.__GRAPHLY_DESKTOP__ && window.__GRAPHLY_DESKTOP__.isIsolatedSaCanvas) return true;
      if (window.location && typeof window.location.search === 'string') {
        if (/[?&]sa_isolated=1(?:&|$)/.test(window.location.search)) return true;
      }
      return false;
    }

    _isSharedUrlViewActive() {
      if (this._isStudentLiveViewerActive) return true;
      if (this._initialSharedCloudPkg || this._initialSharedData) return true;
      if (typeof window !== 'undefined' && window.location) {
        if (typeof window.location.hash === 'string' && /(?:#|&)(?:cloud|share|student)=/.test(window.location.hash)) {
          return true;
        }
        if (typeof window.location.search === 'string') {
          if (/(?:\?|&)live=lv_[A-Za-z0-9_-]{16,64}(?:&|$)/.test(window.location.search)) return true;
          if (/(?:\?|&)(?:s|cloud)=[A-Za-z0-9_-]{6,64}(?:&|$)/.test(window.location.search)) return true;
          if (/(?:\?|&)(?:share|student)=[^&]+/.test(window.location.search)) return true;
        }
      }
      return false;
    }

    _stripShareUrlParamsOnly() {
      if (typeof window === 'undefined' || !window.location || !window.history || !window.history.replaceState) return;
      let nextSearch = window.location.search || '';
      if (nextSearch) {
        try {
          const params = new URLSearchParams(nextSearch);
          let mutated = false;
          ['s', 'cloud', 'share', 'student', 'view', 'vault'].forEach((k) => {
            if (params.has(k)) {
              params.delete(k);
              mutated = true;
            }
          });
          if (mutated) {
            const qs = params.toString();
            nextSearch = qs ? `?${qs}` : '';
          }
        } catch (_) { }
      }
      const curHash = window.location.hash || '';
      const nextHash = /(?:#|&)(?:cloud|share|student)=/i.test(curHash) ? '' : curHash;
      if (nextSearch !== (window.location.search || '') || nextHash !== curHash) {
        window.history.replaceState({}, document.title, window.location.pathname + nextSearch + nextHash);
      }
    }

    _clearSharedViewerBooting() {
      try {
        if (typeof window !== 'undefined' && window.__graphlyBootVeilTimer) {
          clearTimeout(window.__graphlyBootVeilTimer);
          window.__graphlyBootVeilTimer = null;
        }
        if (typeof document !== 'undefined' && document.documentElement) {
          const hadVeil = document.documentElement.classList.contains('shared-viewer-booting');
          document.documentElement.classList.remove('shared-viewer-booting');
          if (hadVeil && typeof this._syncIosTopGuardColor === 'function') {
            this._syncIosTopGuardColor();
          }
        }
      } catch (_) { }
    }

    _isSmartNoteViewerOverlayOpen() {
      if (typeof document === 'undefined') return false;
      const ov = document.getElementById('smartNoteViewerOverlay');
      return Boolean(ov && ov.style.display !== 'none');
    }

    _isViewerOrReplayBlockingEdit() {
      if (this._isStudentLiveViewerActive) return true;
      if (this._isSmartNoteViewerOverlayOpen()) return true;
      if (this.isStudentAudioVideoOnlyMode || this._isAudioReplayActive) return true;
      if (typeof document !== 'undefined' && document.body && document.body.classList.contains('viewer-graph-touch-mode')) {
        return true;
      }
      return false;
    }

    _collectCurrentUserPreferences() {
      const prefLw = (typeof this.defaultGraphLineWidth === 'number' && Number.isFinite(this.defaultGraphLineWidth))
        ? Math.max(1.0, Math.min(6.0, parseFloat(this.defaultGraphLineWidth.toFixed(1))))
        : 2.8;
      const prefTxtSz = (typeof this._preferredTextLabelFontSize === 'number' && Number.isFinite(this._preferredTextLabelFontSize))
        ? Math.max(12, Math.min(52, Math.round(this._preferredTextLabelFontSize)))
        : ((typeof this.textLabelFontSize === 'number' && Number.isFinite(this.textLabelFontSize))
          ? Math.max(12, Math.min(52, Math.round(this.textLabelFontSize)))
          : 20);
      const prefAxisSz = (typeof this._preferredAxisLabelFontSize === 'number' && Number.isFinite(this._preferredAxisLabelFontSize))
        ? Math.max(12, Math.min(48, Math.round(this._preferredAxisLabelFontSize)))
        : ((typeof this.axisLabelFontSize === 'number' && Number.isFinite(this.axisLabelFontSize))
          ? Math.max(12, Math.min(48, Math.round(this.axisLabelFontSize)))
          : 22);
      const prefShowAxisLbl = (typeof this._preferredShowAxisLabels === 'boolean')
        ? this._preferredShowAxisLabels
        : Boolean(this.showAxisLabels);

      return {
        updatedAt: Date.now(),
        inkDockPosition: this.inkDockPosition || 'bottom',
        preferredInkUiMode: (this.preferredInkUiMode === 'pill') ? 'pill' : 'bar',
        pillRemotePos: (typeof this._sanitizePillRemotePos === 'function')
          ? this._sanitizePillRemotePos(this.pillRemotePos)
          : null,
        pillModules: {
          tools: this.pillModules ? Boolean(this.pillModules.tools) : true,
          shapes: this.pillModules ? Boolean(this.pillModules.shapes) : false,
          zoom: this.pillModules ? Boolean(this.pillModules.zoom) : true,
          color: this.pillModules ? Boolean(this.pillModules.color) : false,
          extra: this.pillModules ? Boolean(this.pillModules.extra) : false
        },
        inkPenStyle: this.inkPenStyle || 'ballpen',
        savedPenColor: this.savedPenColor || '#1e293b',
        savedHighlighterColor: this.savedHighlighterColor || '#1e293b',
        inkSoftBlur: 0.0,
        inkSize: typeof this.currentInkSize === 'number' ? this.currentInkSize : 3.0,
        highlighterSize: typeof this.currentHighlighterSize === 'number' ? this.currentHighlighterSize : 16,
        eraserSize: typeof this.currentEraserSize === 'number' ? this.currentEraserSize : 14,
        themeKey: (this.isScreenAnnotateMode && this._screenAnnotateSavedThemeKey)
          ? this._screenAnnotateSavedThemeKey
          : ((this._hasImportedSlideThemeContext && this._userPreferredThemeKey)
            ? this._userPreferredThemeKey
            : (this.currentThemeKey || 'white_paper')),
        boardPaperType: (this._hasImportedSlideThemeContext && this._userPreferredBoardPaperType)
          ? this._userPreferredBoardPaperType
          : (this.boardPaperType || 'blank'),
        screenAnnotateUiMode: (this.screenAnnotateUiMode === 'inkbar')
          ? 'inkbar'
          : 'all',
        keepInkBarOnHide: Boolean(this.keepInkBarOnHide),
        keepSlideBarOnHide: Boolean(this.keepSlideBarOnHide),
        pcScreenAnnotateHotkey: String(this.pcScreenAnnotateHotkey == null ? 'F9' : this.pcScreenAnnotateHotkey).trim(),
        pcScreenToggleInkHotkey: String(this.pcScreenToggleInkHotkey == null ? 'F10' : this.pcScreenToggleInkHotkey).trim(),
        pcCaptureHotkey: String(this.pcCaptureHotkey == null ? 'F8' : this.pcCaptureHotkey).trim(),
        pcCaptureAutoStamp: Boolean(this.pcCaptureAutoStamp),
        useMagneticSnap: Boolean(this.useMagneticSnap),
        showXAxis: this.showXAxis !== false,
        showYAxis: this.showYAxis !== false,
        showGuides: Boolean(this.showGuides),
        showGuidesV2: Boolean(this.showGuides),
        showGridNumbers: Boolean(this.showGridNumbers),
        showAsymptotes: Boolean(this.showAsymptotes),
        defaultGraphLineWidth: prefLw,
        dropLineFontFamily: ['stix', 'pretendard', 'batang'].includes(this.dropLineFontFamily) ? this.dropLineFontFamily : 'stix',
        dropLineStyle: (this.dropLineStyle === 'solid') ? 'solid' : 'dashed',
        showAxisLabels: prefShowAxisLbl,
        textLabelFontSize: prefTxtSz,
        axisLabelFontSize: prefAxisSz,
        graphColorMode: this.graphColorMode || 'auto',
        fixedGraphColor: this.fixedGraphColor || '#1e293b',
        autoColorSequence: Array.isArray(this.autoColorSequence) && this.autoColorSequence.length > 0
          ? [...this.autoColorSequence]
          : ['#c74440', '#2d70b3', '#388c46', '#6042a6'],
        customShortcuts: { ...(this.customShortcuts || {}) },
        promoBannerConfig: this._sanitizePromoBannerConfig(this.promoBannerConfig || this._getDefaultPromoBannerConfig())
      };
    }

    _applyUserPreferences(prefs, silent = true, opts = null) {
      if (!prefs || typeof prefs !== 'object') return;
      if (this._saveUserPrefsTimer) {
        clearTimeout(this._saveUserPrefsTimer);
        this._saveUserPrefsTimer = null;
      }
      const preserveSlideCanvasState = Boolean(opts && opts.preserveSlideCanvasState);
      const hasLoadedSlideAssets = Boolean(
        preserveSlideCanvasState ||
        (this.isLessonPlaylistActive && ((this.graphs && this.graphs.length > 0) || (this.textLabels && this.textLabels.length > 0)))
      );
      this._isApplyingUserPrefs = true;
      try {
        if (preserveSlideCanvasState || this._hasImportedSlideThemeContext) {
          if (prefs.themeKey && this.canvasThemes && this.canvasThemes[prefs.themeKey]) {
            this._userPreferredThemeKey = prefs.themeKey;
          }
          if (prefs.boardPaperType && ['blank', 'grid', 'lined', 'dot'].includes(prefs.boardPaperType)) {
            this._userPreferredBoardPaperType = prefs.boardPaperType;
          }
        } else {
          if (prefs.themeKey && this.canvasThemes && this.canvasThemes[prefs.themeKey]) {
            this.setCanvasTheme(prefs.themeKey, !silent);
          }
          if (prefs.boardPaperType && ['blank', 'grid', 'lined', 'dot'].includes(prefs.boardPaperType)) {
            this.setBoardPaperType(prefs.boardPaperType, !silent);
          }
        }
        if (prefs.inkDockPosition && ['left', 'bottom', 'right'].includes(prefs.inkDockPosition)) {
          this.setInkDockPosition(prefs.inkDockPosition, !silent, false);
        }
        if (prefs.screenAnnotateUiMode && ['all', 'inkbar', 'hidden'].includes(prefs.screenAnnotateUiMode) && typeof this.setScreenAnnotateUiMode === 'function') {
          this.setScreenAnnotateUiMode(prefs.screenAnnotateUiMode === 'all' ? 'all' : 'inkbar', false, false);
        }
        if (typeof prefs.keepInkBarOnHide === 'boolean' || typeof prefs.keepSlideBarOnHide === 'boolean') {
          if (typeof prefs.keepInkBarOnHide === 'boolean') this.keepInkBarOnHide = prefs.keepInkBarOnHide;
          if (typeof prefs.keepSlideBarOnHide === 'boolean') this.keepSlideBarOnHide = prefs.keepSlideBarOnHide;
          try {
            localStorage.setItem('graphly_hide_ui_keep_v1', JSON.stringify({
              ink: Boolean(this.keepInkBarOnHide),
              slide: Boolean(this.keepSlideBarOnHide)
            }));
          } catch (_) { }
          if (typeof this.syncHideUiKeepUI === 'function') {
            this.syncHideUiKeepUI();
          }
        }
        if (prefs.pillModules && typeof prefs.pillModules === 'object') {
          if (!this.pillModules) {
            this.pillModules = { tools: true, shapes: false, zoom: true, color: false, extra: false };
          }
          if (typeof prefs.pillModules.tools === 'boolean') this.pillModules.tools = prefs.pillModules.tools;
          if (typeof prefs.pillModules.shapes === 'boolean') this.pillModules.shapes = prefs.pillModules.shapes;
          if (typeof prefs.pillModules.zoom === 'boolean') this.pillModules.zoom = prefs.pillModules.zoom;
          if (typeof prefs.pillModules.color === 'boolean') this.pillModules.color = prefs.pillModules.color;
          if (typeof prefs.pillModules.extra === 'boolean') this.pillModules.extra = prefs.pillModules.extra;
        }
        if (prefs.pillRemotePos && typeof prefs.pillRemotePos === 'object' && typeof this._sanitizePillRemotePos === 'function') {
          const nextPillPos = this._sanitizePillRemotePos(prefs.pillRemotePos);
          if (nextPillPos) {
            this.pillRemotePos = nextPillPos;
            if (!this._isAudioReplayActive && !this._isApplyingAudioTimelineState && typeof this._applyPillRemotePositionToDom === 'function') {
              this._applyPillRemotePositionToDom();
            }
            if (typeof this._saveQuickPillRemoteSettings === 'function') {
              this._saveQuickPillRemoteSettings();
            }
          }
        }
        if (prefs.preferredInkUiMode === 'pill' || prefs.preferredInkUiMode === 'bar') {
          this.preferredInkUiMode = prefs.preferredInkUiMode;
          if (!this._isAudioReplayActive && !this._isApplyingAudioTimelineState) {
            const wasAnyInkUiVisible = Boolean(this.isQuickPillRemoteOpen || !this.isBottomInkBarHidden);
            if (wasAnyInkUiVisible) {
              const wantPill = (prefs.preferredInkUiMode === 'pill');
              this.isQuickPillRemoteOpen = wantPill;
              this.isBottomInkBarHidden = wantPill;
            }
            if (typeof this.syncQuickPillRemoteUI === 'function') {
              this.syncQuickPillRemoteUI();
            }
            if (typeof this.syncInkUiVisibility === 'function') {
              this.syncInkUiVisibility({ clampPillPosition: Boolean(this.isQuickPillRemoteOpen) });
            }
            if (typeof this._saveQuickPillRemoteSettings === 'function') {
              this._saveQuickPillRemoteSettings();
            }
          }
        } else if (prefs.pillModules && typeof prefs.pillModules === 'object' && !this._isAudioReplayActive && !this._isApplyingAudioTimelineState) {
          if (typeof this.syncQuickPillRemoteUI === 'function') {
            this.syncQuickPillRemoteUI();
          }
          if (typeof this._saveQuickPillRemoteSettings === 'function') {
            this._saveQuickPillRemoteSettings();
          }
        }
        if (prefs.inkPenStyle && ['ballpen', 'flat', 'fountain', 'brush'].includes(prefs.inkPenStyle)) {
          this.setInkPenStyle(prefs.inkPenStyle, !silent);
        }
        if (prefs.savedPenColor && /^#[0-9a-fA-F]{3,8}$/.test(prefs.savedPenColor)) {
          let nextPenColor = prefs.savedPenColor;
          const curThemeObj = this.canvasThemes && this.canvasThemes[this.currentThemeKey];
          if (curThemeObj && !curThemeObj.isLight && nextPenColor.toLowerCase() === '#1e293b') {
            nextPenColor = '#ffffff';
          } else if (curThemeObj && curThemeObj.isLight && nextPenColor.toLowerCase() === '#ffffff') {
            nextPenColor = '#1e293b';
          }
          this.savedPenColor = nextPenColor;
          try { localStorage.setItem('graphly_pen_color_v1', nextPenColor); } catch (_) { }
        }
        if (prefs.savedHighlighterColor && /^#[0-9a-fA-F]{3,8}$/.test(prefs.savedHighlighterColor)) {
          this.savedHighlighterColor = prefs.savedHighlighterColor;
          try { localStorage.setItem('graphly_highlighter_color_v1', prefs.savedHighlighterColor); } catch (_) { }
        }
        this._applyCurrentToolColorUI(this.activeInkTool === 'highlighter' ? (this.savedHighlighterColor || '#1e293b') : (this.savedPenColor || '#1e293b'));
        this.inkSoftBlur = 0.0;
        if (typeof prefs.inkSize === 'number' && !isNaN(prefs.inkSize)) {
          this.setInkSize(prefs.inkSize);
        }
        if (typeof prefs.highlighterSize === 'number' && !isNaN(prefs.highlighterSize)) {
          this.setHighlighterSize(prefs.highlighterSize);
        }
        if (typeof prefs.eraserSize === 'number' && !isNaN(prefs.eraserSize)) {
          this.setEraserSize(prefs.eraserSize);
        }
        if (typeof prefs.useMagneticSnap === 'boolean') {
          this.useMagneticSnap = prefs.useMagneticSnap;
          const chk = document.getElementById('chkMagneticSnap');
          if (chk) chk.checked = prefs.useMagneticSnap;
        }
        if (!preserveSlideCanvasState) {
          this.showXAxis = (typeof prefs.showXAxis === 'boolean') ? prefs.showXAxis : true;
          this.showYAxis = (typeof prefs.showYAxis === 'boolean') ? prefs.showYAxis : true;
          if (typeof this.syncAxisVisibilityUI === 'function') {
            this.syncAxisVisibilityUI();
          }
          if (typeof prefs.showGuidesV2 === 'boolean') {
            this.showGuides = prefs.showGuidesV2;
            const chk = document.getElementById('chkGuides');
            if (chk) chk.checked = prefs.showGuidesV2;
          } else if (typeof prefs.showGuides === 'boolean') {
            this.showGuides = prefs.showGuides;
            const chk = document.getElementById('chkGuides');
            if (chk) chk.checked = prefs.showGuides;
          } else {
            this.showGuides = false;
            const chk = document.getElementById('chkGuides');
            if (chk) chk.checked = false;
          }
          if (typeof prefs.showGridNumbers === 'boolean') {
            this.showGridNumbers = prefs.showGridNumbers;
            const chk = document.getElementById('chkGridNumbers');
            if (chk) chk.checked = prefs.showGridNumbers;
          }
          if (typeof prefs.showAsymptotes === 'boolean') {
            this.showAsymptotes = prefs.showAsymptotes;
            const chk = document.getElementById('chkAsymptotes');
            if (chk) chk.checked = prefs.showAsymptotes;
          }
        }
        if (typeof prefs.defaultGraphLineWidth === 'number' && Number.isFinite(prefs.defaultGraphLineWidth)) {
          const nextLw = Math.max(1.0, Math.min(6.0, parseFloat(prefs.defaultGraphLineWidth.toFixed(1))));
          this.defaultGraphLineWidth = nextLw;
          try { localStorage.setItem('graphly_default_graph_lw_v1', String(nextLw)); } catch (_) { }
          if (typeof this._syncLineWidthSliderUI === 'function') {
            this._syncLineWidthSliderUI();
          }
        }
        if (prefs.dropLineFontFamily && ['stix', 'pretendard', 'batang'].includes(prefs.dropLineFontFamily)) {
          this.dropLineFontFamily = prefs.dropLineFontFamily;
          try { localStorage.setItem('graphly_math_font_v1', prefs.dropLineFontFamily); } catch (_) { }
          const selFont = document.getElementById('selMathFont');
          if (selFont) selFont.value = prefs.dropLineFontFamily;
        }
        if (prefs.dropLineStyle === 'dashed' || prefs.dropLineStyle === 'solid') {
          this.dropLineStyle = prefs.dropLineStyle;
          try { localStorage.setItem('graphly_drop_line_style_v1', prefs.dropLineStyle); } catch (_) { }
          const btnDashed = document.getElementById('btnDropLineDashed');
          const btnSolid = document.getElementById('btnDropLineSolid');
          if (btnDashed) btnDashed.classList.toggle('active', prefs.dropLineStyle !== 'solid');
          if (btnSolid) btnSolid.classList.toggle('active', prefs.dropLineStyle === 'solid');
        }
        if (typeof prefs.showAxisLabels === 'boolean') {
          this._preferredShowAxisLabels = prefs.showAxisLabels;
          try { localStorage.setItem('graphly_show_axis_labels_v1', String(prefs.showAxisLabels)); } catch (_) { }
          if (!hasLoadedSlideAssets) {
            this.showAxisLabels = prefs.showAxisLabels;
            const chkAxisLbl = document.getElementById('chkShowAxisLabels');
            if (chkAxisLbl) chkAxisLbl.checked = prefs.showAxisLabels;
            const subAxisPanel = document.getElementById('axisLabelsSubPanel');
            if (subAxisPanel) subAxisPanel.style.display = prefs.showAxisLabels ? 'block' : 'none';
          }
        }
        if (typeof prefs.textLabelFontSize === 'number' && Number.isFinite(prefs.textLabelFontSize)) {
          const nextTxtSz = Math.max(12, Math.min(52, Math.round(prefs.textLabelFontSize)));
          this._preferredTextLabelFontSize = nextTxtSz;
          try { localStorage.setItem('graphly_text_label_size_v1', String(nextTxtSz)); } catch (_) { }
          if (!hasLoadedSlideAssets) {
            this.textLabelFontSize = nextTxtSz;
            const slTxt = document.getElementById('sliderTextLabelSize');
            if (slTxt) slTxt.value = nextTxtSz;
            const lblTxt = document.getElementById('lblTextLabelSize');
            if (lblTxt) lblTxt.textContent = `${nextTxtSz}`;
          }
        }
        if (typeof prefs.axisLabelFontSize === 'number' && Number.isFinite(prefs.axisLabelFontSize)) {
          const nextAxisSz = Math.max(12, Math.min(48, Math.round(prefs.axisLabelFontSize)));
          this._preferredAxisLabelFontSize = nextAxisSz;
          try { localStorage.setItem('graphly_axis_label_size_v1', String(nextAxisSz)); } catch (_) { }
          if (!hasLoadedSlideAssets) {
            this.axisLabelFontSize = nextAxisSz;
            const slAxis = document.getElementById('sliderAxisLabelSize');
            if (slAxis) slAxis.value = nextAxisSz;
            const lblAxis = document.getElementById('lblAxisLabelSize');
            if (lblAxis) lblAxis.textContent = `${nextAxisSz}`;
          }
        }
        if (prefs.graphColorMode === 'fixed' || prefs.graphColorMode === 'auto') {
          this.graphColorMode = prefs.graphColorMode;
          try { localStorage.setItem('graphly_graph_color_mode_v1', prefs.graphColorMode); } catch (_) { }
        }
        if (prefs.fixedGraphColor && /^#[0-9a-fA-F]{3,8}$/.test(prefs.fixedGraphColor)) {
          this.fixedGraphColor = prefs.fixedGraphColor;
          try { localStorage.setItem('graphly_fixed_graph_color_v1', prefs.fixedGraphColor); } catch (_) { }
        }
        if (Array.isArray(prefs.autoColorSequence) && prefs.autoColorSequence.length > 0) {
          const validSeq = prefs.autoColorSequence.filter(c => typeof c === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(c));
          if (validSeq.length > 0) {
            this.autoColorSequence = validSeq;
            this.colorPalette = [...validSeq];
            try { localStorage.setItem('graphly_auto_color_seq_v1', JSON.stringify(validSeq)); } catch (_) { }
          }
        }
        if (typeof this.syncGraphColorPaletteUI === 'function') {
          this.syncGraphColorPaletteUI();
        }
        if (prefs.customShortcuts && typeof prefs.customShortcuts === 'object') {
          this.customShortcuts = { ...prefs.customShortcuts };
          try {
            localStorage.setItem('graphly_custom_shortcuts_v1', JSON.stringify(this.customShortcuts));
          } catch (_) { }
          if (typeof this.syncShortcutTooltipsAndGuideUI === 'function') {
            this.syncShortcutTooltipsAndGuideUI();
          }
        }
        if (typeof prefs.pcScreenAnnotateHotkey === 'string') {
          this.pcScreenAnnotateHotkey = prefs.pcScreenAnnotateHotkey.trim();
          try { localStorage.setItem('graphly_pc_screen_annotate_hotkey_v1', this.pcScreenAnnotateHotkey); } catch (_) { }
          if (typeof window !== 'undefined' && window.__GRAPHLY_DESKTOP__ && typeof window.__GRAPHLY_DESKTOP__.setScreenAnnotateHotkey === 'function') {
            window.__GRAPHLY_DESKTOP__.setScreenAnnotateHotkey(this.pcScreenAnnotateHotkey).catch(() => { });
          }
        }
        if (typeof prefs.pcScreenToggleInkHotkey === 'string') {
          this.pcScreenToggleInkHotkey = prefs.pcScreenToggleInkHotkey.trim();
          try { localStorage.setItem('graphly_pc_screen_toggle_ink_hotkey_v1', this.pcScreenToggleInkHotkey); } catch (_) { }
          if (typeof window !== 'undefined' && window.__GRAPHLY_DESKTOP__ && typeof window.__GRAPHLY_DESKTOP__.setScreenToggleInkHotkey === 'function') {
            window.__GRAPHLY_DESKTOP__.setScreenToggleInkHotkey(this.pcScreenToggleInkHotkey).catch(() => { });
          }
        }
        const isDesktopWinEnv = Boolean(
          typeof window !== 'undefined' &&
          window.__GRAPHLY_DESKTOP__ &&
          window.__GRAPHLY_DESKTOP__.isDesktopApp &&
          (!this._pcCaptureState || this._pcCaptureState.supported !== false)
        );
        let pcCapPatch = null;
        if (typeof prefs.pcCaptureHotkey === 'string') {
          this.pcCaptureHotkey = prefs.pcCaptureHotkey.trim();
          this._hasSavedPcCapturePrefLocal = true;
          try { localStorage.setItem('graphly_pc_capture_hotkey_v1', this.pcCaptureHotkey); } catch (_) { }
          if (this._pcCaptureState) this._pcCaptureState.hotkey = this.pcCaptureHotkey;
          pcCapPatch = Object.assign(pcCapPatch || {}, { hotkey: this.pcCaptureHotkey });
        }
        // Windows PC 데스크톱 앱에서는 로컬 네이티브 settings.ini(AutoPinToCanvas)가 유일한 원본이므로
        // 클라우드 프로필 동기화(창 포커스 복귀 등)가 해제해 둔 자동 고정 옵션을 다시 켜지 않도록 보호
        if (!isDesktopWinEnv && typeof prefs.pcCaptureAutoStamp === 'boolean') {
          this.pcCaptureAutoStamp = prefs.pcCaptureAutoStamp;
          this._hasSavedPcCapturePrefLocal = true;
          try { localStorage.setItem('graphly_pc_capture_autostamp_v1', String(this.pcCaptureAutoStamp)); } catch (_) { }
          if (this._pcCaptureState) this._pcCaptureState.autoStamp = this.pcCaptureAutoStamp;
        }
        if (
          pcCapPatch &&
          typeof window !== 'undefined' &&
          window.__GRAPHLY_DESKTOP__ &&
          window.__GRAPHLY_DESKTOP__.isDesktopApp &&
          typeof window.__GRAPHLY_DESKTOP__.setCaptureConfig === 'function'
        ) {
          window.__GRAPHLY_DESKTOP__.setCaptureConfig(pcCapPatch).then((res) => {
            if (res && res.ok && this._pcCaptureState) {
              const nativeAutoStamp = Boolean(res.autoStamp);
              this.pcCaptureAutoStamp = nativeAutoStamp;
              try { localStorage.setItem('graphly_pc_capture_autostamp_v1', String(nativeAutoStamp)); } catch (_) { }
              this._pcCaptureState = {
                supported: res.supported !== false,
                hotkey: String(res.hotkey == null ? '' : res.hotkey).trim(),
                hotkeyRegistered: res.hotkeyRegistered !== false,
                autoStamp: nativeAutoStamp,
                autoStart: Boolean(res.autoStart)
              };
              if (typeof this.syncPcExclusiveSettingsPanelUI === 'function') {
                this.syncPcExclusiveSettingsPanelUI(false);
              }
            }
          }).catch(() => { });
        }
        if (typeof this.syncScreenAnnotateButtonsUI === 'function') {
          this.syncScreenAnnotateButtonsUI();
        }
        if (typeof this.syncPcExclusiveSettingsPanelUI === 'function') {
          this.syncPcExclusiveSettingsPanelUI(false);
        }
        if (this.cloudUser && this.cloudUser.uid && prefs.promoBannerConfig && typeof prefs.promoBannerConfig === 'object') {
          this._savePromoBannerConfigForCurrentUser(prefs.promoBannerConfig, false);
        }
        this.requestRender();
      } finally {
        this._isApplyingUserPrefs = false;
      }
    }

    _diffUserPreferencesAgainstBaseline(basePrefs, curPrefs) {
      const patch = {};
      let hasChanges = false;
      if (!curPrefs || typeof curPrefs !== 'object') return { hasChanges: false, patch };
      const base = (basePrefs && typeof basePrefs === 'object') ? basePrefs : {};
      const keys = Object.keys(curPrefs);
      for (let i = 0; i < keys.length; i++) {
        const k = keys[i];
        if (k === 'updatedAt' || k === '_dirtySync' || k === '_unhydratedBasePrefs') continue;
        if (JSON.stringify(curPrefs[k]) !== JSON.stringify(base[k])) {
          patch[k] = curPrefs[k];
          hasChanges = true;
        }
      }
      return { hasChanges, patch };
    }

    async _readUserPreferencesDocStatus(docId) {
      if (typeof window !== 'undefined' && window.location && !/^https?:$/i.test(window.location.protocol)) {
        return { status: 'unsupported', data: null, httpStatus: 0 };
      }
      let idToken = await this._getFirebaseIdTokenForRest(true);
      if (!idToken) {
        return { status: 'no_token', data: null, httpStatus: 0 };
      }
      const url = `https://firestore.googleapis.com/v1/projects/${this._firebaseProjectId}/databases/(default)/documents/user_preferences/${encodeURIComponent(docId)}`;
      try {
        let res = await this._fetchFirestoreDocWithRetry(url, {
          headers: { Authorization: 'Bearer ' + idToken }
        });
        if (res && res.status === 401 && this._fbAuth && this._fbAuth.currentUser && typeof this._fbAuth.currentUser.getIdToken === 'function') {
          try {
            const refreshedToken = await this._fbAuth.currentUser.getIdToken(true);
            if (refreshedToken) {
              idToken = refreshedToken;
              res = await this._fetchFirestoreDocWithRetry(url, {
                headers: { Authorization: 'Bearer ' + idToken }
              }, 1);
            }
          } catch (_) { }
        }
        if (!res) {
          return { status: 'error', data: null, httpStatus: 0 };
        }
        if (res.status === 404) {
          return { status: 'not_found', data: null, httpStatus: 404 };
        }
        if (!res.ok) {
          return { status: 'error', data: null, httpStatus: res.status };
        }
        const doc = await res.json();
        const pInfo = await this._decodeFirestoreDocPayload(doc && doc.fields && doc.fields.jsonPayload);
        if (pInfo.ok && pInfo.utf8Text) {
          const parsed = JSON.parse(pInfo.utf8Text);
          if (parsed && typeof parsed === 'object') {
            const docTs = Number(doc.fields.createdAt && doc.fields.createdAt.integerValue)
              || (doc.updateTime ? Date.parse(doc.updateTime) : 0)
              || 0;
            if (!parsed.updatedAt && docTs) {
              parsed.updatedAt = docTs;
            }
            return { status: 'ok', data: parsed, httpStatus: 200 };
          }
        }
        return { status: 'error', data: null, httpStatus: res.status };
      } catch (err) {
        return { status: 'error', data: null, httpStatus: 0 };
      }
    }

    async _writeUserPreferencesToFirestoreNow(targetUid, prefsObj) {
      if (!targetUid || targetUid === 'guest') return false;
      if (!this._canSyncCustomGraphsToFirestore() || typeof this._firestoreRestWriteSingleDoc !== 'function') {
        return false;
      }
      if (!this.cloudUser || this.cloudUser.uid !== targetUid) return false;
      const docId = `pref_user_${targetUid}`;
      const jsonStr = JSON.stringify(prefsObj || this._collectCurrentUserPreferences());
      try {
        await this._firestoreRestWriteSingleDoc('user_preferences', docId, jsonStr, { ownerUid: targetUid });
        return true;
      } catch (err) {
        const msg = String((err && err.message) || '');
        if (msg.includes('401') && this._fbAuth && this._fbAuth.currentUser && typeof this._fbAuth.currentUser.getIdToken === 'function') {
          try {
            await this._fbAuth.currentUser.getIdToken(true);
            if (this.cloudUser && this.cloudUser.uid === targetUid) {
              await this._firestoreRestWriteSingleDoc('user_preferences', docId, jsonStr, { ownerUid: targetUid });
              return true;
            }
          } catch (_) { }
        }
        return false;
      }
    }

    _bindUserPreferencesLifecycleFlush() {
      if (this._userPrefsLifecycleFlushBound || typeof window === 'undefined') return;
      this._userPrefsLifecycleFlushBound = true;
      const flushIfPending = () => {
        if (this._saveUserPrefsTimer) {
          this.flushSaveUserPreferencesNow();
        }
      };
      window.addEventListener('pagehide', flushIfPending);
      if (typeof document !== 'undefined') {
        document.addEventListener('visibilitychange', () => {
          if (document.hidden) flushIfPending();
        });
      }
      window.addEventListener('storage', (ev) => {
        if (!ev || ev.key !== 'graphly_ink_pen_style_v1') return;
        const nextStyle = ev.newValue;
        if (!nextStyle || !['ballpen', 'flat', 'fountain', 'brush'].includes(nextStyle)) return;
        if (this._isAudioReplayActive || this.isStudentAudioVideoOnlyMode || this._isApplyingAudioTimelineState) return;
        if (this.inkPenStyle === nextStyle) return;
        this.inkPenStyle = nextStyle;
        if (typeof document !== 'undefined') {
          document.querySelectorAll('[data-pen-style]').forEach(chip => {
            chip.classList.toggle('active', chip.dataset.penStyle === nextStyle);
          });
        }
      });
    }

    _buildLocalPrefsPayloadForSave(prefs, storageKey, isLoggedIn) {
      if (!isLoggedIn) return prefs;
      const curUid = (this.cloudUser && this.cloudUser.uid) ? this.cloudUser.uid : '';
      if (!curUid || this._hydratedRemotePrefsUid === curUid) {
        return { ...prefs, _dirtySync: true };
      }
      let unhydratedBase = null;
      try {
        const prevRaw = localStorage.getItem(storageKey);
        if (prevRaw) {
          const prevParsed = JSON.parse(prevRaw);
          if (prevParsed && typeof prevParsed === 'object') {
            if (prevParsed._unhydratedBasePrefs && typeof prevParsed._unhydratedBasePrefs === 'object') {
              unhydratedBase = prevParsed._unhydratedBasePrefs;
            } else if (!prevParsed._dirtySync) {
              const cleanPrev = { ...prevParsed };
              delete cleanPrev._unhydratedBasePrefs;
              delete cleanPrev._dirtySync;
              unhydratedBase = cleanPrev;
            }
          }
        }
      } catch (_) { }
      if (!unhydratedBase && this._preHydrationBaselinePrefs && typeof this._preHydrationBaselinePrefs === 'object') {
        const cleanBase = { ...this._preHydrationBaselinePrefs };
        delete cleanBase._unhydratedBasePrefs;
        delete cleanBase._dirtySync;
        unhydratedBase = cleanBase;
      }
      return unhydratedBase
        ? { ...prefs, _dirtySync: true, _unhydratedBasePrefs: unhydratedBase }
        : { ...prefs, _dirtySync: true };
    }

    flushSaveUserPreferencesNow() {
      if (
        !this._userPrefsBootReady ||
        this._isApplyingUserPrefs ||
        this._isCapturingExportSnapshots ||
        this._isAudioReplayActive ||
        this._isApplyingAudioTimelineState ||
        this.isStudentAudioVideoOnlyMode ||
        this._isStudentLiveViewerActive ||
        this._isIsolatedScreenAnnotateWindow()
      ) return Promise.resolve(false);
      if (this._saveUserPrefsTimer) {
        clearTimeout(this._saveUserPrefsTimer);
        this._saveUserPrefsTimer = null;
      }
      const prefs = this._collectCurrentUserPreferences();
      const isLoggedIn = Boolean(this.cloudUser && this.cloudUser.uid);
      this._prefsLocalEditSeq = (this._prefsLocalEditSeq || 0) + 1;
      const editSeq = this._prefsLocalEditSeq;
      try {
        const storageKey = this._getUserPrefsStorageKey();
        localStorage.setItem(
          storageKey,
          JSON.stringify(this._buildLocalPrefsPayloadForSave(prefs, storageKey, isLoggedIn))
        );
      } catch (_) { }

      if (!isLoggedIn) return Promise.resolve(false);
      const curUid = this.cloudUser.uid;
      if (this._hydratedRemotePrefsUid !== curUid) {
        // 원격 프로필 수신 완료 전에는 클라우드 덮어쓰기를 보류하고 수신 직후 변경분만 안전 병합 업로드
        this._pendingPrefsWriteUid = curUid;
        if (this._inflightPrefsSyncUid !== curUid) {
          return this.onUserPreferencesAuthChanged();
        }
        return this._inflightPrefsSyncPromise || Promise.resolve(false);
      }
      const prevInflight = this._inflightPrefsWritePromise || Promise.resolve();
      const writeTask = prevInflight
        .catch(() => { })
        .then(() => {
          if (!this.cloudUser || this.cloudUser.uid !== curUid) return false;
          if ((this._prefsLocalEditSeq || 0) !== editSeq) return true;
          return this._writeUserPreferencesToFirestoreNow(curUid, prefs);
        })
        .then((ok) => {
          if (ok && this.cloudUser && this.cloudUser.uid === curUid && (this._prefsLocalEditSeq || 0) === editSeq) {
            this._preHydrationBaselinePrefs = prefs;
            try {
              localStorage.setItem(this._getUserPrefsStorageKey(curUid), JSON.stringify(prefs));
            } catch (_) { }
          }
          return Boolean(ok);
        })
        .finally(() => {
          if (this._inflightPrefsWritePromise === writeTask) {
            this._inflightPrefsWritePromise = null;
          }
        });
      this._inflightPrefsWritePromise = writeTask;
      return writeTask;
    }

    scheduleSaveUserPreferences() {
      if (
        !this._userPrefsBootReady ||
        this._isApplyingUserPrefs ||
        this._isCapturingExportSnapshots ||
        this._isAudioReplayActive ||
        this._isApplyingAudioTimelineState ||
        this.isStudentAudioVideoOnlyMode ||
        this._isStudentLiveViewerActive ||
        this._isIsolatedScreenAnnotateWindow()
      ) return;
      const prefs = this._collectCurrentUserPreferences();
      const isLoggedIn = Boolean(this.cloudUser && this.cloudUser.uid);
      this._prefsLocalEditSeq = (this._prefsLocalEditSeq || 0) + 1;
      try {
        const storageKey = this._getUserPrefsStorageKey();
        localStorage.setItem(
          storageKey,
          JSON.stringify(this._buildLocalPrefsPayloadForSave(prefs, storageKey, isLoggedIn))
        );
      } catch (_) { }

      if (this._saveUserPrefsTimer) {
        clearTimeout(this._saveUserPrefsTimer);
        this._saveUserPrefsTimer = null;
      }

      if (isLoggedIn && this._hydratedRemotePrefsUid !== this.cloudUser.uid) {
        this._pendingPrefsWriteUid = this.cloudUser.uid;
        if (this._inflightPrefsSyncUid !== this.cloudUser.uid) {
          this.onUserPreferencesAuthChanged();
        }
        return;
      }

      this._saveUserPrefsTimer = setTimeout(() => {
        this._saveUserPrefsTimer = null;
        this.flushSaveUserPreferencesNow();
      }, 450);
    }

    async onUserPreferencesAuthChanged() {
      if (
        this._isStudentLiveViewerActive ||
        (typeof window !== 'undefined' && window.location && /(?:\?|&)live=lv_[A-Za-z0-9_-]{16,64}(?:&|$)/.test(String(window.location.search || '')))
      ) {
        if (this._saveUserPrefsTimer) {
          clearTimeout(this._saveUserPrefsTimer);
          this._saveUserPrefsTimer = null;
        }
        return;
      }
      const curUid = (this.cloudUser && this.cloudUser.uid) ? this.cloudUser.uid : 'guest';
      const prevLocalUid = this._lastAppliedLocalPrefsUid || null;
      if (prevLocalUid !== curUid && this._saveUserPrefsTimer) {
        clearTimeout(this._saveUserPrefsTimer);
        this._saveUserPrefsTimer = null;
      }
      if (this._isIsolatedScreenAnnotateWindow()) {
        if (this._saveUserPrefsTimer) {
          clearTimeout(this._saveUserPrefsTimer);
          this._saveUserPrefsTimer = null;
        }
        if (prevLocalUid !== curUid) {
          this._lastAppliedLocalPrefsUid = curUid;
          try {
            const raw = localStorage.getItem(this._getUserPrefsStorageKey(curUid));
            if (raw) {
              const localPrefs = JSON.parse(raw);
              if (localPrefs && typeof localPrefs === 'object') {
                this._applyUserPreferences(localPrefs, true, { preserveSlideCanvasState: true });
              }
            }
            const latestPenStyle = localStorage.getItem('graphly_ink_pen_style_v1');
            if (latestPenStyle && ['ballpen', 'flat', 'fountain', 'brush'].includes(latestPenStyle)) {
              this.inkPenStyle = latestPenStyle;
              if (typeof document !== 'undefined') {
                document.querySelectorAll('[data-pen-style]').forEach(chip => {
                  chip.classList.toggle('active', chip.dataset.penStyle === latestPenStyle);
                });
              }
            }
          } catch (_) { }
        }
        this._hydratedRemotePrefsUid = (curUid === 'guest') ? null : curUid;
        this._pendingPrefsWriteUid = null;
        return;
      }
      const isSharedView = this._isSharedUrlViewActive();
      const shouldPreserveLiveCanvas = () => Boolean(
        this._isSharedUrlViewActive() ||
        this._restoringAuthRedirectWorkspace ||
        this._restoredRedirectWorkspaceOnce ||
        (typeof this.hasAnyWorkspaceContent === 'function' && this.hasAnyWorkspaceContent()) ||
        (this.isLessonPlaylistActive && Array.isArray(this.lessonPlaylistSlides) && this.lessonPlaylistSlides.length > 0)
      );

      if (curUid === 'guest') {
        this._hydratedRemotePrefsUid = null;
        this._pendingPrefsWriteUid = null;
        this._preHydrationBaselinePrefs = null;

        if (prevLocalUid && prevLocalUid !== 'guest') {
          // 로그아웃 또는 다른 기기 접속으로 인한 자동 로그아웃 시:
          // 일반 펜/UI 세팅은 그대로 보존하되, 앞사람의 개인 신상(Premium 홍보배너)은 공용 칠판에 남지 않도록 소거!
          this.promoBannerConfig = this._getDefaultPromoBannerConfig();
          try { localStorage.removeItem('graphly_promo_banner_v1_guest'); } catch (_) { }
          if (typeof this.syncPromoBannerEntryButtonsUI === 'function') {
            this.syncPromoBannerEntryButtonsUI();
          }
          this._lastAppliedLocalPrefsUid = 'guest';
          if (this._userPrefsBootReady) {
            try {
              localStorage.setItem(this._getUserPrefsStorageKey('guest'), JSON.stringify(this._collectCurrentUserPreferences()));
            } catch (_) { }
          }
        } else if (prevLocalUid !== 'guest') {
          this._loadPromoBannerConfigForCurrentUser();
          // 비로그인 상태로 앱 시작 시: 이 기기에 마지막으로 저장된 로컬 설정 복원
          this._lastAppliedLocalPrefsUid = 'guest';
          try {
            const guestRaw = localStorage.getItem(this._getUserPrefsStorageKey('guest'));
            if (guestRaw) {
              const guestPrefs = JSON.parse(guestRaw);
              if (guestPrefs && typeof guestPrefs === 'object') {
                this._applyUserPreferences(guestPrefs, true, { preserveSlideCanvasState: isSharedView || Boolean(this._restoringAuthRedirectWorkspace) });
              }
            }
          } catch (_) { }
        } else {
          this._loadPromoBannerConfigForCurrentUser();
        }
        return;
      }

      // 1. 로그인 계정 전환 시 로컬에 캐시된 해당 계정 프로필이 있으면 0.00초 만에 즉시 먼저 적용
      if (prevLocalUid !== curUid) {
        this._lastAppliedLocalPrefsUid = curUid;
        this._hydratedRemotePrefsUid = null;
        this._pendingPrefsWriteUid = null;
        this._loadPromoBannerConfigForCurrentUser();
        try {
          const raw = localStorage.getItem(this._getUserPrefsStorageKey(curUid));
          if (raw) {
            const localPrefs = JSON.parse(raw);
            if (localPrefs && typeof localPrefs === 'object') {
              this._applyUserPreferences(localPrefs, true, { preserveSlideCanvasState: shouldPreserveLiveCanvas() });
            }
          }
        } catch (_) { }
        this._preHydrationBaselinePrefs = this._collectCurrentUserPreferences();
      }

      // 2. 이미 현재 계정의 클라우드 원격 동기화가 완료된 상태면 중복 네트워크 호출 생략
      if (this._hydratedRemotePrefsUid === curUid) return;
      if (!this._canSyncCustomGraphsToFirestore()) return;
      if (this._inflightPrefsSyncUid === curUid && this._inflightPrefsSyncPromise) {
        return this._inflightPrefsSyncPromise;
      }

      let cachedLocalPrefsBeforeSync = null;
      try {
        const rawBeforeSync = localStorage.getItem(this._getUserPrefsStorageKey(curUid));
        if (rawBeforeSync) {
          const parsedBeforeSync = JSON.parse(rawBeforeSync);
          if (parsedBeforeSync && typeof parsedBeforeSync === 'object') {
            cachedLocalPrefsBeforeSync = parsedBeforeSync;
          }
        }
      } catch (_) { }

      this._inflightPrefsSyncUid = curUid;
      const syncTask = (async () => {
        try {
          const normEmail = String((this.cloudUser && this.cloudUser.email) || '').trim().toLowerCase();
          const altProvider = (this.cloudUser && this.cloudUser.authProvider === 'google') ? 'email' : 'google';
          const siblingUid = (normEmail && normEmail.includes('@'))
            ? this._getCanonicalUidForEmail(normEmail, '', altProvider)
            : '';
          const hasSibling = Boolean(siblingUid && siblingUid !== curUid);

          const [readRes, sibRes] = await Promise.all([
            this._readUserPreferencesDocStatus(`pref_user_${curUid}`),
            hasSibling
              ? this._readUserPreferencesDocStatus(`pref_user_${siblingUid}`)
              : Promise.resolve({ status: 'not_found', data: null, httpStatus: 404 })
          ]);
          if (!this.cloudUser || this.cloudUser.uid !== curUid) return;

          // no_token(SDK 로딩 대기) 또는 error(일시적 통신 오류) 시 구버전 형제/로컬 값으로 덮어쓰지 않고 보류
          if (readRes.status !== 'ok' && readRes.status !== 'not_found') {
            return;
          }
          const priOk = Boolean(readRes.status === 'ok' && readRes.data && typeof readRes.data === 'object');
          const sibOk = Boolean(hasSibling && sibRes.status === 'ok' && sibRes.data && typeof sibRes.data === 'object');

          if (!priOk && !sibOk) {
            if (hasSibling && sibRes.status !== 'not_found') {
              return;
            }
            // 완전히 처음 가입/로그인한 계정(양쪽 모두 404 확정)일 때만 현재 기기 세팅을 클라우드 초기 프로필로 등록
            this._hydratedRemotePrefsUid = curUid;
            this._lastPersonalDataSyncAt = Date.now();
            this._pendingPrefsWriteUid = null;
            const seedPrefs = this._collectCurrentUserPreferences();
            const wroteSeed = await this._writeUserPreferencesToFirestoreNow(curUid, seedPrefs);
            try {
              localStorage.setItem(
                this._getUserPrefsStorageKey(curUid),
                JSON.stringify(wroteSeed ? seedPrefs : { ...seedPrefs, _dirtySync: true })
              );
            } catch (_) { }
            return;
          }

          const useSibling = Boolean(
            sibOk && (
              !priOk ||
              (Number(sibRes.data.updatedAt) || 0) > (Number(readRes.data.updatedAt) || 0)
            )
          );
          const resolvedRemotePrefs = useSibling ? sibRes.data : readRes.data;
          const shouldSyncSiblingToPrimary = Boolean(
            useSibling && (
              !priOk ||
              this._diffUserPreferencesAgainstBaseline(readRes.data, sibRes.data).hasChanges
            )
          );

          if (resolvedRemotePrefs && typeof resolvedRemotePrefs === 'object') {
            const hasUnuploadedLocal = Boolean(
              cachedLocalPrefsBeforeSync &&
              cachedLocalPrefsBeforeSync._dirtySync &&
              (Number(cachedLocalPrefsBeforeSync.updatedAt) || 0) > (Number(resolvedRemotePrefs.updatedAt) || 0)
            );
            const unuploadedBase = (
              hasUnuploadedLocal &&
              cachedLocalPrefsBeforeSync._unhydratedBasePrefs &&
              typeof cachedLocalPrefsBeforeSync._unhydratedBasePrefs === 'object'
            )
              ? cachedLocalPrefsBeforeSync._unhydratedBasePrefs
              : resolvedRemotePrefs;
            const unuploadedDiff = hasUnuploadedLocal
              ? this._diffUserPreferencesAgainstBaseline(unuploadedBase, cachedLocalPrefsBeforeSync)
              : { hasChanges: false, patch: {} };

            const hadPendingLocalEdit = (this._pendingPrefsWriteUid === curUid);
            const liveDiff = hadPendingLocalEdit
              ? this._diffUserPreferencesAgainstBaseline(this._preHydrationBaselinePrefs, this._collectCurrentUserPreferences())
              : { hasChanges: false, patch: {} };

            const hasMergedLocalChanges = Boolean(unuploadedDiff.hasChanges || liveDiff.hasChanges);
            const finalPrefs = hasMergedLocalChanges
              ? { ...resolvedRemotePrefs, ...unuploadedDiff.patch, ...liveDiff.patch, updatedAt: Date.now() }
              : resolvedRemotePrefs;

            const preserveLiveCanvas = shouldPreserveLiveCanvas();
            this._applyUserPreferences(finalPrefs, true, { preserveSlideCanvasState: preserveLiveCanvas });
            this._hydratedRemotePrefsUid = curUid;
            this._lastPersonalDataSyncAt = Date.now();
            this._pendingPrefsWriteUid = null;
            const curCollected = this._collectCurrentUserPreferences();
            const syncedSnapshot = preserveLiveCanvas
              ? {
                ...curCollected,
                themeKey: finalPrefs.themeKey || curCollected.themeKey,
                boardPaperType: finalPrefs.boardPaperType || curCollected.boardPaperType,
                savedPenColor: finalPrefs.savedPenColor || curCollected.savedPenColor,
                showXAxis: typeof finalPrefs.showXAxis === 'boolean' ? finalPrefs.showXAxis : curCollected.showXAxis,
                showYAxis: typeof finalPrefs.showYAxis === 'boolean' ? finalPrefs.showYAxis : curCollected.showYAxis,
                showGuides: typeof finalPrefs.showGuides === 'boolean'
                  ? finalPrefs.showGuides
                  : (typeof finalPrefs.showGuidesV2 === 'boolean' ? finalPrefs.showGuidesV2 : curCollected.showGuides),
                showGuidesV2: typeof finalPrefs.showGuidesV2 === 'boolean' ? finalPrefs.showGuidesV2 : curCollected.showGuidesV2,
                showGridNumbers: typeof finalPrefs.showGridNumbers === 'boolean' ? finalPrefs.showGridNumbers : curCollected.showGridNumbers,
                showAsymptotes: typeof finalPrefs.showAsymptotes === 'boolean' ? finalPrefs.showAsymptotes : curCollected.showAsymptotes
              }
              : curCollected;
            this._preHydrationBaselinePrefs = syncedSnapshot;

            const needBackfillPillPos = Boolean(
              !resolvedRemotePrefs.pillRemotePos &&
              syncedSnapshot.pillRemotePos &&
              syncedSnapshot.pillRemotePos.userPlaced
            );
            let needKeepDirtyFlag = false;
            if (hasMergedLocalChanges || shouldSyncSiblingToPrimary || needBackfillPillPos) {
              const wroteOk = await this._writeUserPreferencesToFirestoreNow(curUid, syncedSnapshot);
              if (!wroteOk && (hasMergedLocalChanges || needBackfillPillPos)) {
                needKeepDirtyFlag = true;
              }
            }
            try {
              localStorage.setItem(
                this._getUserPrefsStorageKey(curUid),
                JSON.stringify(needKeepDirtyFlag ? { ...syncedSnapshot, _dirtySync: true } : syncedSnapshot)
              );
            } catch (_) { }
          }
        } finally {
          if (this._inflightPrefsSyncUid === curUid) {
            this._inflightPrefsSyncUid = null;
            this._inflightPrefsSyncPromise = null;
          }
        }
      })();

      this._inflightPrefsSyncPromise = syncTask;
      return syncTask;
    }

    // ============================================================================
    // 👑 [3단계 요금제(Free · Pro · Premium) 정책 · 가격 · 쿼터 컨트롤 타워]
    // - 추후 가격이나 무료/Pro/Premium 용량·개수·녹화시간·링크기한을 조정할 때
    //   아래 SUBSCRIPTION_QUOTA_CONFIG 객체의 숫자만 바꾸면 전체 UI와 한도 가드가 자동 반영됩니다!
    // ============================================================================
    getSubscriptionQuotaConfig() {
      if (!this.SUBSCRIPTION_QUOTA_CONFIG) {
        const MB = 1024 * 1024;
        const GB = 1024 * 1024 * 1024;
        this.SUBSCRIPTION_QUOTA_CONFIG = {
          enforceCustomGraphLimit: true,
          enforceCustomClipLimit: true,
          maxLessonSlides: 100,
          freeMaxSlides: 100,
          proMaxSlides: 100,
          premiumMaxSlides: 100,
          maxSingleSharePayloadBytes: 150 * MB, // 단일 수업 노트/공유 패키지 최대 용량 가드 (150 MB — 아이패드 100장 필기+장시간 녹음 여유 수용)
          shareBurstLimitPerMin: 15,           // 매크로 폭주 방지 분당 신규 공유 링크 상한

          // [1] Free (무료 회원 · 비로그인 공통 기준 / 클라우드·프리셋은 로그인 전용)
          freeMaxCloudBytes: 100 * MB,         // 클라우드 보관함 용량 100 MB (로그인 시)
          freeMaxCustomGraphs: 3,              // ⭐ 내 그래프 프리셋 최대 3개 (로그인 시)
          freeMaxCustomClips: 3,               // 📎 내 클립 최대 3개 (로그인 시)
          freeMaxRecordMs: 60 * 60 * 1000,     // 1회 수업 녹화 최대 60분 (3,600,000ms · 전 등급 통일)
          freeShareDailyLimit: 5,              // 공유 링크 1일 5개 제한
          freeShareExpiryDays: 3,              // 공유 링크 3일 후 만료
          freeShareDailyViewLimit: 30,         // 공유 링크당 일일 최대 열람 인원(기기) 30명
          freeLiveDailyLimit: 1,               // 실시간 화면 공유 1일 1회 제한
          freeLiveDurationMin: 10,             // 실시간 화면 공유 1회 최대 10분
          freeLiveMaxViewers: 1,               // 실시간 화면 공유 동시 시청 1명

          // [2] Pro (프로)
          proMaxCloudBytes: 5 * GB,            // 클라우드 보관함 용량 5 GB
          proMaxCustomGraphs: 30,              // ⭐ 내 그래프 프리셋 최대 30개
          proMaxCustomClips: 30,               // 📎 내 클립 최대 30개
          proMaxRecordMs: 60 * 60 * 1000,      // 1회 수업 녹화 최대 60분 (3,600,000ms)
          proShareExpiryDays: 7,               // 공유 링크 무제한 · 7일 후 만료
          proShareDailyViewLimit: 100,         // 공유 링크당 일일 최대 열람 인원(기기) 100명
          proLiveMaxViewers: 3,                // 실시간 화면 공유 무제한 · 동시 시청 최대 3명
          proMonthlyPrice: 4900,               // 월간(30일) 정가 (VAT 포함)
          proYearlyPrice: 49000,               // 연간(365일) 정가 (VAT 포함 · 2개월 무료)

          // [3] Premium (프리미엄)
          premiumMaxCloudBytes: 20 * GB,       // 클라우드 보관함 용량 20 GB
          premiumMaxCustomGraphs: 100,         // ⭐ 내 그래프 프리셋 최대 100개
          premiumMaxCustomClips: 100,          // 📎 내 클립 최대 100개
          premiumMaxRecordMs: 60 * 60 * 1000,  // 1회 수업 녹화 최대 60분 (3,600,000ms)
          premiumSharePermanent: true,         // 공유 링크 무제한 · 영구 유지
          premiumShareDailyViewLimit: 300,     // 공유 링크당 일일 최대 열람 인원(기기) 300명
          premiumLiveMaxViewers: 5,            // 실시간 화면 공유 무제한 · 동시 시청 최대 5명
          premiumShareFolderName: '🔗 공유 링크', // 링크 원본 자동 귀속 전용 폴더
          premiumShareGraceDays: 7,            // 만료 시 7일 유예 후 공유 링크 일시잠금 (문서 삭제 금지 · 재구독 시 즉시 복구)
          overQuotaRetentionDays: 60,          // 이용권 만료 후 클라우드 한도 초과분 60일 보관 뒤 오래된 순 자동 삭제
          premiumPromoBannerEnabled: true,     // 뷰어 상단 홍보배너 제공
          premiumMonthlyPrice: 9900,           // 월간(30일) 정가 (VAT 포함)
          premiumYearlyPrice: 99000            // 연간(365일) 정가 (VAT 포함 · 2개월 무료)
        };
      }
      return this.SUBSCRIPTION_QUOTA_CONFIG;
    }

    formatBytesHuman(bytes) {
      const b = Math.max(0, Number(bytes) || 0);
      if (b === 0) return '0 KB';
      const KB = 1024;
      const MB = 1024 * 1024;
      const GB = 1024 * 1024 * 1024;
      if (b >= GB) {
        const val = b / GB;
        return `${val >= 10 ? Math.round(val) : Math.round(val * 10) / 10} GB`;
      }
      if (b >= MB) {
        const val = b / MB;
        return `${val >= 10 ? Math.round(val) : Math.round(val * 10) / 10} MB`;
      }
      return `${Math.max(1, Math.round(b / KB))} KB`;
    }

    getMaxLessonSlidesLimit() {
      const cfg = this.getSubscriptionQuotaConfig();
      return (cfg && Number(cfg.maxLessonSlides) > 0) ? Number(cfg.maxLessonSlides) : 100;
    }

    canAddMoreSlidesWithQuota(addCount = 1) {
      const maxSlides = this.getMaxLessonSlidesLimit();
      const currentCount = (this.isLessonPlaylistActive && Array.isArray(this.lessonPlaylistSlides) && this.lessonPlaylistSlides.length > 0)
        ? this.lessonPlaylistSlides.length
        : 1;
      const needed = Math.max(1, Number(addCount) || 1);
      if (currentCount + needed > maxSlides) {
        const msg = `한 파일에는 최대 ${maxSlides}장까지 저장할 수 있습니다. 추가 내용은 새 파일에서 이어서 작성해 주세요.`;
        this.showToast(`⚠️ 한 파일에는 최대 ${maxSlides}장까지 추가할 수 있습니다.`);
        if (typeof this.showTossPaymentResultModal === 'function') {
          this.showTossPaymentResultModal({
            status: 'warning',
            title: `캔버스는 최대 ${maxSlides}장까지 추가할 수 있습니다`,
            message: msg
          });
        }
        return false;
      }
      return true;
    }

    _getProStorageKeyForUid(uid) {
      if (!uid) return 'graphly_pro_active_v1';
      return `graphly_pro_active_v2_${uid}`;
    }

    _getSubStateStorageKeyForUid(uid) {
      if (!uid) return 'graphly_sub_state_v3_guest';
      return `graphly_sub_state_v3_${uid}`;
    }

    _readStoredSubStateForUid(uid) {
      if (!uid) return null;
      try {
        const rawV3 = localStorage.getItem(this._getSubStateStorageKeyForUid(uid));
        if (rawV3) {
          const parsed = JSON.parse(rawV3);
          if (parsed && typeof parsed === 'object') return parsed;
        }
      } catch (e) { }
      return null;
    }

    _writeStoredSubStateForUid(uid, subMeta) {
      if (!uid) return;
      try {
        const v3Key = this._getSubStateStorageKeyForUid(uid);
        const legacyKey = this._getProStorageKeyForUid(uid);
        localStorage.removeItem(legacyKey);
        if (subMeta && (subMeta.isPro || subMeta.tier === 'pro' || subMeta.tier === 'premium')) {
          const normalized = { ...subMeta, uid };
          localStorage.setItem(v3Key, JSON.stringify(normalized));
          if (this.cloudUser && this.cloudUser.uid === uid) {
            this._subStateMeta = normalized;
          }
        } else {
          localStorage.removeItem(v3Key);
          if (this.cloudUser && this.cloudUser.uid === uid) {
            this._subStateMeta = { uid, tier: 'free', isPro: false, isPremium: false, expiresAt: 0, proExpiresAt: 0, premiumExpiresAt: 0 };
          }
        }
        localStorage.removeItem('graphly_pro_active_v1');
      } catch (e) { }
    }

    getUserSubscriptionTier() {
      if (!this.cloudUser || !this.cloudUser.uid) return 'free';
      const uid = this.cloudUser.uid;
      let meta = (this._subStateMeta && this._subStateMeta.uid === uid)
        ? this._subStateMeta
        : this._readStoredSubStateForUid(uid);
      if (meta && (!this._subStateMeta || this._subStateMeta.uid !== uid)) {
        this._subStateMeta = { ...meta, uid };
      }
      const nowMs = Date.now();
      if (meta) {
        const premExp = Number(meta.premiumExpiresAt) || 0;
        const proExp = Number(meta.proExpiresAt) || 0;
        const totalExp = Number(meta.expiresAt) || 0;
        if (premExp > nowMs) return 'premium';
        if (proExp > nowMs) return 'pro';
        if (totalExp > nowMs) {
          return meta.tier === 'premium' ? 'premium' : 'pro';
        }
        if (premExp > 0 || proExp > 0 || totalExp > 0) {
          return 'free';
        }
        return meta.isPro === true ? (meta.tier === 'premium' ? 'premium' : 'pro') : 'free';
      }
      return 'free';
    }

    isPremiumSubscriber() {
      return this.getUserSubscriptionTier() === 'premium';
    }

    isProSubscriber() {
      const tier = this.getUserSubscriptionTier();
      return tier === 'pro' || tier === 'premium';
    }

    getCurrentTierQuota() {
      const cfg = this.getSubscriptionQuotaConfig();
      const tier = this.getUserSubscriptionTier();
      if (tier === 'premium') {
        const maxBytes = Number(cfg.premiumMaxCloudBytes) || (20 * 1024 * 1024 * 1024);
        const isPerm = Boolean(cfg.premiumSharePermanent);
        return {
          tier: 'premium',
          label: 'Premium',
          tierLabel: 'Premium',
          maxCloudBytes: maxBytes,
          maxCloudLabel: this.formatBytesHuman(maxBytes),
          maxCustomGraphs: Number(cfg.premiumMaxCustomGraphs) || 100,
          maxRecordMs: Number(cfg.premiumMaxRecordMs) || (60 * 60 * 1000),
          sharePermanent: isPerm,
          isPermanentShare: isPerm,
          shareDailyLimit: 0,
          shareDailyViewLimit: Number(cfg.premiumShareDailyViewLimit) || 300,
          shareExpiryDays: 0,
          shareFolderName: cfg.premiumShareFolderName || '🔗 공유 링크',
          shareGraceDays: Number(cfg.premiumShareGraceDays) || 7
        };
      }
      if (tier === 'pro') {
        const maxBytes = Number(cfg.proMaxCloudBytes) || (5 * 1024 * 1024 * 1024);
        return {
          tier: 'pro',
          label: 'Pro',
          tierLabel: 'Pro',
          maxCloudBytes: maxBytes,
          maxCloudLabel: this.formatBytesHuman(maxBytes),
          maxCustomGraphs: Number(cfg.proMaxCustomGraphs) || 30,
          maxRecordMs: Number(cfg.proMaxRecordMs) || (60 * 60 * 1000),
          sharePermanent: false,
          isPermanentShare: false,
          shareDailyLimit: 0,
          shareDailyViewLimit: Number(cfg.proShareDailyViewLimit) || 100,
          shareExpiryDays: Number(cfg.proShareExpiryDays) || 7,
          shareFolderName: '',
          shareGraceDays: 0
        };
      }
      const maxBytes = Number(cfg.freeMaxCloudBytes) || (100 * 1024 * 1024);
      const isLoggedIn = Boolean(this.cloudUser && this.cloudUser.uid);
      return {
        tier: 'free',
        isGuest: !isLoggedIn,
        label: isLoggedIn ? '무료' : '비로그인',
        tierLabel: isLoggedIn ? '무료' : '비로그인',
        maxCloudBytes: maxBytes,
        maxCloudLabel: this.formatBytesHuman(maxBytes),
        maxCustomGraphs: isLoggedIn ? (Number(cfg.freeMaxCustomGraphs) || 3) : 0,
        maxRecordMs: Number(cfg.freeMaxRecordMs) || (60 * 60 * 1000),
        sharePermanent: false,
        isPermanentShare: false,
        shareDailyLimit: Number(cfg.freeShareDailyLimit) || 5,
        shareDailyViewLimit: Number(cfg.freeShareDailyViewLimit) || 30,
        shareExpiryDays: Number(cfg.freeShareExpiryDays) || 3,
        shareFolderName: '',
        shareGraceDays: 0
      };
    }

    _extractSubMetaFromDoc(uid, docObj) {
      if (!docObj || typeof docObj !== 'object') {
        return { uid, tier: 'free', isPro: false, isPremium: false, expiresAt: 0, proExpiresAt: 0, premiumExpiresAt: 0 };
      }
      const nowMs = Date.now();
      const expiresAt = Number(docObj.expiresAt) || 0;
      const premiumExpiresAt = Number(docObj.premiumExpiresAt) || ((docObj.tier === 'premium' && expiresAt > 0) ? expiresAt : 0);
      const proExpiresAt = Number(docObj.proExpiresAt) || (expiresAt > 0 ? expiresAt : 0);
      let tier = 'free';
      if (docObj.isPro === true) {
        if (premiumExpiresAt > nowMs) {
          tier = 'premium';
        } else if (proExpiresAt > nowMs || (!expiresAt && !proExpiresAt)) {
          tier = docObj.tier === 'premium' && !premiumExpiresAt && !expiresAt ? 'premium' : 'pro';
        }
      }
      return {
        uid,
        tier,
        isPro: tier === 'pro' || tier === 'premium',
        isPremium: tier === 'premium',
        expiresAt,
        proExpiresAt,
        premiumExpiresAt,
        updatedAt: nowMs
      };
    }

    async syncUserProSubscriptionFromCloud() {
      if (this._isConfirmingTossPayment) return this.isProSubscriber();
      if (!this.cloudUser || !this.cloudUser.uid) {
        this._subStateMeta = null;
        this.isProUser = false;
        return false;
      }
      const targetUid = this.cloudUser.uid;
      const storedV3 = this._readStoredSubStateForUid(targetUid);
      if (storedV3) {
        this._subStateMeta = this._extractSubMetaFromDoc(targetUid, storedV3);
      } else {
        this._subStateMeta = { uid: targetUid, tier: 'free', isPro: false, isPremium: false, expiresAt: 0, proExpiresAt: 0, premiumExpiresAt: 0 };
      }
      const initialTier = this.getUserSubscriptionTier();
      this.cloudUser.tier = initialTier;
      this.cloudUser.isPro = (initialTier !== 'free');
      this.isProUser = this.cloudUser.isPro;
      if (!this.isProUser && storedV3) {
        this._writeStoredSubStateForUid(targetUid, null);
      }

      if (this._canSyncCustomGraphsToFirestore() && typeof this._firestoreRestReadDoc === 'function') {
        this._syncingSubUid = targetUid;
        try {
          const idToken = await this._getFirebaseIdTokenForRest(true);
          if (!idToken) {
            return this.isProSubscriber();
          }
          const subDocId = `sub_${targetUid}`;
          let matchedSubUid = targetUid;
          const primarySubStatus = { httpStatus: 0 };
          let remoteSub = await this._firestoreRestReadDoc('user_subscriptions', subDocId, true, false, primarySubStatus);
          if (!remoteSub && primarySubStatus.httpStatus !== 404) {
            return this.isProSubscriber();
          }
          let resolvedMeta = this._extractSubMetaFromDoc(targetUid, remoteSub);

          // 동일 본인인증 이메일의 교차 로그인(Google acct_... ↔ 아이디 id_...) 구독 문서도 함께 조회하여 상위 등급/유효 구독 승계
          if (this.cloudUser && this.cloudUser.email && this.cloudUser.email.includes('@')) {
            const altProvider = this.cloudUser.authProvider === 'google' ? 'email' : 'google';
            const siblingUid = this._getCanonicalUidForEmail(this.cloudUser.email, '', altProvider);
            if (siblingUid && siblingUid !== targetUid) {
              const siblingSubStatus = { httpStatus: 0 };
              const siblingSub = await this._firestoreRestReadDoc('user_subscriptions', `sub_${siblingUid}`, true, false, siblingSubStatus);
              if (!siblingSub && siblingSubStatus.httpStatus !== 404 && !resolvedMeta.isPro) {
                return this.isProSubscriber();
              }
              const siblingMeta = this._extractSubMetaFromDoc(targetUid, siblingSub);
              const rank = (t) => (t === 'premium' ? 2 : (t === 'pro' ? 1 : 0));
              if (rank(siblingMeta.tier) > rank(resolvedMeta.tier) || (rank(siblingMeta.tier) === rank(resolvedMeta.tier) && siblingMeta.expiresAt > resolvedMeta.expiresAt)) {
                remoteSub = siblingSub;
                matchedSubUid = siblingUid;
                resolvedMeta = siblingMeta;
              }
            }
          }

          const applySubMeta = (metaObj) => {
            if (!this.cloudUser || this.cloudUser.uid !== targetUid) return;
            this._subSyncedOnceUid = targetUid;
            if (this._syncingSubUid === targetUid) {
              this._syncingSubUid = '';
            }
            this._subStateMeta = metaObj;
            const nextTier = this.getUserSubscriptionTier();
            this.cloudUser.tier = nextTier;
            this.cloudUser.isPro = (nextTier !== 'free');
            this.cloudUser.isPremium = (nextTier === 'premium');
            this.isProUser = this.cloudUser.isPro;
            this._writeStoredSubStateForUid(targetUid, nextTier !== 'free' ? metaObj : null);
            this._persistActiveCloudUserSession();
            this.syncCloudAuthUI();
            this.syncProPricingModalUI();
            this._requestBackgroundCloudLibraryRefresh();
            this.renderFuncList();
            if (typeof this.renderInkClipsPopover === 'function') this.renderInkClipsPopover();
            if (typeof this.syncAudioRecordUI === 'function') this.syncAudioRecordUI();
          };

          applySubMeta(resolvedMeta);

          // 🔄 토스페이먼츠 상점관리자에서 직접 결제를 취소했는지 백그라운드 실시간 교차 검증 및 즉시 등급 재계산
          if (resolvedMeta.isPro && remoteSub && (remoteSub.paymentKey || remoteSub.orderId || remoteSub.hasPaymentRecord || Array.isArray(remoteSub.activeOrders)) && !this._isVerifyingTossSubStatus) {
            this._isVerifyingTossSubStatus = true;
            const verifyToken = (await this._getFirebaseIdTokenForRest(false)) || idToken;
            const verifyEndpoint = this.TOSS_VERIFY_BACKEND_URL || 'https://asia-northeast3-graphly-net.cloudfunctions.net/verifyTossSubscriptionStatus';
            fetch(verifyEndpoint, {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                'Authorization': 'Bearer ' + verifyToken
              },
              body: JSON.stringify({
                uid: matchedSubUid
              })
            })
              .then((r) => r.json().catch(() => null))
              .then((verifyData) => {
                if (!verifyData || !verifyData.ok) return;
                if (verifyData.revoked === true || verifyData.isPro === false) {
                  applySubMeta({ uid: targetUid, tier: 'free', isPro: false, isPremium: false, expiresAt: 0, proExpiresAt: 0, premiumExpiresAt: 0 });
                  if (typeof this.showTossPaymentResultModal === 'function') {
                    this.showTossPaymentResultModal({
                      status: 'error',
                      title: '결제 취소 확인 (이용권 회수)',
                      message: '토스페이먼츠 결제 취소 내역이 확인되어 무료 플랜으로 전환되었습니다.'
                    });
                  }
                } else if (verifyData.tier) {
                  const nextMeta = this._extractSubMetaFromDoc(targetUid, verifyData);
                  const expChanged = Math.abs((Number(nextMeta.expiresAt) || 0) - (Number(resolvedMeta.expiresAt) || 0)) > 60000
                    || Math.abs((Number(nextMeta.proExpiresAt) || 0) - (Number(resolvedMeta.proExpiresAt) || 0)) > 60000
                    || Math.abs((Number(nextMeta.premiumExpiresAt) || 0) - (Number(resolvedMeta.premiumExpiresAt) || 0)) > 60000;
                  if (nextMeta.tier !== resolvedMeta.tier || expChanged) {
                    applySubMeta(nextMeta);
                  }
                }
              })
              .catch(() => { })
              .finally(() => {
                this._isVerifyingTossSubStatus = false;
              });
          }
        } catch (e) {
        } finally {
          if (this._syncingSubUid === targetUid) {
            this._syncingSubUid = '';
            this._requestBackgroundCloudLibraryRefresh();
          }
        }
      }
      return this.isProSubscriber();
    }

    _buildCustomGraphSnapshotSig(snapshotRaw) {
      if (!snapshotRaw) return '';
      try {
        const snap = typeof snapshotRaw === 'string' ? JSON.parse(snapshotRaw) : snapshotRaw;
        if (!snap || typeof snap !== 'object') return String(snapshotRaw);
        const graphs = Array.isArray(snap.graphs) ? snap.graphs : [];
        const idToIdx = new Map();
        graphs.forEach((g, idx) => {
          if (g && g.id) idToIdx.set(g.id, idx);
        });
        const normGraphs = graphs.map(g => {
          if (!g || typeof g !== 'object') return null;
          return {
            type: g.type || '',
            handles: g.handles || [],
            color: g.color || '',
            lineWidth: g.lineWidth,
            isAbsolute: Boolean(g.isAbsolute),
            shapeMode: g.shapeMode || 'free',
            originCenter: Boolean(g.originCenter),
            isFrozen: Boolean(g.isFrozen),
            freezeOffset: g.freezeOffset || { x: 0, y: 0 },
            frozenInvertH: Boolean(g.frozenInvertH),
            frozenInvertV: Boolean(g.frozenInvertV),
            frozenAbsolute: Boolean(g.frozenAbsolute),
            transforms: g.transforms || [],
            isIndependent: Boolean(g.isIndependent),
            isTransposedYX: Boolean(g.isTransposedYX),
            linkedPartnerIdx: (g.linkedInverseId && idToIdx.has(g.linkedInverseId)) ? idToIdx.get(g.linkedInverseId) : -1
          };
        });
        const normDropLines = (Array.isArray(snap.dropLines) ? snap.dropLines : []).map(dl => {
          if (!dl || typeof dl !== 'object') return null;
          const b = dl.binding && typeof dl.binding === 'object' ? {
            ...dl.binding,
            layerId: undefined,
            layerIds: undefined,
            layerIdx: (dl.binding.layerId && idToIdx.has(dl.binding.layerId)) ? idToIdx.get(dl.binding.layerId) : -1,
            layerIdxs: Array.isArray(dl.binding.layerIds)
              ? dl.binding.layerIds.map(lid => (idToIdx.has(lid) ? idToIdx.get(lid) : -1))
              : undefined
          } : null;
          return {
            sourceX: dl.sourceX,
            sourceY: dl.sourceY,
            showX: dl.showX !== false,
            showY: dl.showY !== false,
            labelX: dl.labelX || '',
            labelY: dl.labelY || '',
            color: dl.color || '',
            binding: b
          };
        });
        const normTextLabels = (Array.isArray(snap.textLabels) ? snap.textLabels : []).map(tl => (
          tl && typeof tl === 'object'
            ? { x: tl.x, y: tl.y, text: tl.text || '', color: tl.color || '', fontSize: tl.fontSize }
            : null
        ));
        return JSON.stringify({
          g: normGraphs,
          pw: Boolean(snap.usePiecewise),
          pwb: snap.piecewiseBoundaries || [],
          pwf: snap.piecewiseFuncMap || [],
          pwi: snap.piecewiseInclusions || [],
          pwp: Boolean(snap.isPiecewisePeriodic),
          pws: snap.periodicStepY || 0,
          inv: Boolean(snap.showInverseGuide),
          sx: snap.showXAxis !== false,
          sy: snap.showYAxis !== false,
          gn: Boolean(snap.showGridNumbers),
          ax: typeof snap.axisLabelX === 'string' ? snap.axisLabelX : 'x',
          ay: typeof snap.axisLabelY === 'string' ? snap.axisLabelY : 'y',
          dl: normDropLines,
          tl: normTextLabels
        });
      } catch (_) {
        return typeof snapshotRaw === 'string' ? snapshotRaw : '';
      }
    }

    _normalizeAndCapCustomGraphPresets(list) {
      if (!Array.isArray(list) || list.length === 0) return [];
      const cfg = this.getSubscriptionQuotaConfig();
      const hardCap = Math.max(
        Number(cfg.premiumMaxCustomGraphs) || 100,
        Number(cfg.proMaxCustomGraphs) || 30,
        Number(cfg.freeMaxCustomGraphs) || 3
      );

      const byId = new Map();
      const seenSig = new Set();
      const sorted = list
        .filter(it => it && it.id && it.snapshot)
        .slice()
        .sort((a, b) => ((a && a.createdAt) || 0) - ((b && b.createdAt) || 0));

      sorted.forEach(item => {
        if (byId.has(item.id)) return;
        const sig = `${item.name || ''}|${item.badge || ''}|${item.svgThumb || ''}|${this._buildCustomGraphSnapshotSig(item.snapshot)}`;
        if (seenSig.has(sig)) return;
        seenSig.add(sig);
        byId.set(item.id, item);
      });

      const uniqueList = Array.from(byId.values());
      if (cfg.enforceCustomGraphLimit && uniqueList.length > hardCap) {
        return uniqueList.slice(0, hardCap);
      }
      return uniqueList;
    }

    getCustomGraphQuotaStatus() {
      const cfg = this.getSubscriptionQuotaConfig();
      const isLoggedIn = Boolean(this.cloudUser && this.cloudUser.uid);
      const freeLimit = Number(cfg.freeMaxCustomGraphs) || 3;
      const proLimit = Number(cfg.proMaxCustomGraphs) || 30;
      const premiumLimit = Number(cfg.premiumMaxCustomGraphs) || 100;
      if (!isLoggedIn) {
        return {
          tier: 'guest',
          isGuest: true,
          isPro: false,
          currentCount: 0,
          maxLimit: 0,
          premiumLimit,
          proLimit,
          freeLimit,
          isReached: true,
          badgeText: '🔒 로그인 필요'
        };
      }
      const tier = this.getUserSubscriptionTier();
      const isPro = (tier === 'pro' || tier === 'premium');
      const maxLimit = tier === 'premium' ? premiumLimit : (tier === 'pro' ? proLimit : freeLimit);
      const hardCap = Math.max(premiumLimit, proLimit, freeLimit);
      if (Array.isArray(this.customGraphPresets) && cfg.enforceCustomGraphLimit && this.customGraphPresets.length > hardCap) {
        this.customGraphPresets = this._normalizeAndCapCustomGraphPresets(this.customGraphPresets);
        try {
          localStorage.setItem(this._getCustomGraphsStorageKey(), JSON.stringify(this.customGraphPresets));
        } catch (e) { }
      }
      const totalCount = Array.isArray(this.customGraphPresets) ? this.customGraphPresets.length : 0;
      const isReached = Boolean(cfg.enforceCustomGraphLimit && totalCount >= maxLimit);
      let badgeText = '';
      if (tier === 'premium') {
        badgeText = `💎 Premium ${totalCount} / ${maxLimit}`;
      } else if (tier === 'pro') {
        badgeText = totalCount > maxLimit
          ? `👑 Pro ${maxLimit} / ${maxLimit} (보관 ${totalCount})`
          : `👑 Pro ${totalCount} / ${maxLimit}`;
      } else if (totalCount > maxLimit) {
        badgeText = `무료 ${maxLimit} / ${maxLimit} (보관 ${totalCount})`;
      } else {
        badgeText = `무료 ${totalCount} / ${maxLimit}`;
      }
      return {
        tier,
        isGuest: false,
        isPro,
        currentCount: totalCount,
        maxLimit,
        premiumLimit,
        proLimit,
        freeLimit,
        isReached,
        badgeText
      };
    }

    // ============================================================================
    // ⭐ [개인별 '자주 쓰는 내 그래프' 보관함 (My Custom Graph Presets) 엔진]
    // ============================================================================
    showTossPaymentResultModal({ status = 'success', title = '', message = '', planName = '', amount = 0, expiresAt = 0, tier = '', buttonText = '', onConfirm = null } = {}) {
      if (typeof document === 'undefined' || !document.body) return;
      let backdrop = document.getElementById('modalTossPaymentResult');
      if (!backdrop) {
        backdrop = document.createElement('div');
        backdrop.id = 'modalTossPaymentResult';
        backdrop.className = 'smart-modal-backdrop';
        backdrop.style.zIndex = '100020';
        document.body.appendChild(backdrop);
      }
      const isLoading = status === 'loading';
      const isSuccess = status === 'success';
      const isPremium = tier === 'premium' || /premium|프리미엄/i.test(String(planName || title || ''));
      const iconSvg = isLoading
        ? '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="cv-spin"><path d="M21 12a9 9 0 1 1-6.219-8.56"/></svg>'
        : (isSuccess
          ? '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>'
          : '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>');
      const resolvedTitle = title || (isLoading ? '결제 승인 확인 중...' : (isSuccess ? `Graphly ${isPremium ? 'Premium' : 'Pro'} 결제가 완료되었습니다` : '결제 안내'));
      const numAmt = Number(amount) || 0;
      const formattedAmt = numAmt > 0 ? `${numAmt.toLocaleString('ko-KR')}원 (VAT 포함)` : '';
      let formattedExp = '';
      if (expiresAt && Number(expiresAt) > 0) {
        try {
          const d = new Date(Number(expiresAt));
          if (!Number.isNaN(d.getTime())) {
            formattedExp = `${d.getFullYear()}. ${String(d.getMonth() + 1).padStart(2, '0')}. ${String(d.getDate()).padStart(2, '0')}.까지`;
          }
        } catch (e) { }
      }
      const escapeText = (str) => String(str || '').replace(/[&<>"']/g, (ch) => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
      }[ch]));
      const benefitHighlightText = isPremium
        ? '클라우드 20GB · 내 그래프·클립 각 100개 · 영구 링크 · 홍보배너 활성화'
        : '클라우드 5GB · 내 그래프·클립 각 30개 · 무제한 공유(7일) 활성화';
      const resolvedButtonLabel = buttonText || '확인';

      backdrop.innerHTML = `
      <div class="smart-modal-card" style="max-width: 440px; width: 92%; text-align: center; padding: 26px 22px 20px; border-radius: 18px;">
        <div style="width: 46px; height: 46px; margin: 0 auto 14px; border-radius: 13px; background: #f8fafc; border: 1px solid #cbd5e1; color: #0f172a; display: flex; align-items: center; justify-content: center;">${iconSvg}</div>
        <div style="font-size: 18px; font-weight: 800; color: inherit; margin-bottom: 8px; letter-spacing: -0.02em;">
          ${escapeText(resolvedTitle)}
        </div>
        <div style="font-size: 13px; opacity: 0.82; line-height: 1.58; margin-bottom: 16px;">
          ${escapeText(message || (isSuccess ? `결제가 최종 승인되어 모든 ${isPremium ? 'Premium' : 'Pro'} 기능이 즉시 활성화되었습니다.` : ''))}
        </div>
        ${isSuccess ? `
          <div style="background: rgba(148,163,184,0.09); border: 1px solid rgba(148,163,184,0.28); border-radius: 12px; padding: 14px; text-align: left; font-size: 13px; display: flex; flex-direction: column; gap: 7px; margin-bottom: 18px;">
            ${planName ? `<div style="display:flex; justify-content:space-between; gap:8px;"><span style="opacity:0.75; font-weight:600;">이용권</span><strong style="font-weight:800;">${escapeText(planName)}</strong></div>` : ''}
            ${formattedAmt ? `<div style="display:flex; justify-content:space-between; gap:8px;"><span style="opacity:0.75; font-weight:600;">결제 금액</span><strong style="font-weight:800;">${escapeText(formattedAmt)}</strong></div>` : ''}
            ${formattedExp ? `<div style="display:flex; justify-content:space-between; gap:8px;"><span style="opacity:0.75; font-weight:600;">이용 기간</span><strong style="font-weight:800;">${escapeText(formattedExp)}</strong></div>` : ''}
            <div style="border-top: 1px dashed rgba(148,163,184,0.35); margin-top: 4px; padding-top: 8px; font-size: 11.8px; font-weight: 700; text-align: center; opacity: 0.88;">
              ${benefitHighlightText}
            </div>
          </div>
        ` : ''}
        ${!isLoading ? `
          <button type="button" id="btnConfirmTossPaymentResultModal" class="btn-primary"
            style="width: 100%; height: 42px; border-radius: 10px; font-size: 14px; font-weight: 800; display: flex; align-items: center; justify-content: center; text-align: center; box-shadow: none; background: #0f172a; color: #fff; border: 1px solid #0f172a; cursor: pointer;">
            ${escapeText(resolvedButtonLabel)}
          </button>
        ` : ''}
      </div>
    `;
      backdrop.classList.add('show');
      const btnClose = backdrop.querySelector('#btnConfirmTossPaymentResultModal');
      if (btnClose) {
        btnClose.onclick = () => {
          backdrop.classList.remove('show');
          if (typeof onConfirm === 'function') {
            onConfirm();
          }
        };
      }
    }

    _clearPendingTossPaymentStorage(alsoClearWorkspaceBackup = true) {
      try {
        localStorage.removeItem('graphly_pending_payment_confirm_v1');
        localStorage.removeItem('graphly_pending_payment_uid');
        localStorage.removeItem('graphly_pending_payment_plan_code');
        localStorage.removeItem('graphly_pending_payment_plan');
        localStorage.removeItem('graphly_pending_payment_id_token');
      } catch (e) { }
      if (alsoClearWorkspaceBackup && typeof this._idbCacheDelete === 'function') {
        this._idbCacheDelete('graphly_pre_payment_workspace_v1').catch(() => { });
      }
    }

    async _flushPendingPaymentOnAuthReady(forceImmediate = false) {
      if (this._isConfirmingTossPayment) return false;
      if (!forceImmediate && this._bootPaymentConfirmScheduled) return false;
      const hasAuthReady = Boolean(
        (this.cloudUser && this.cloudUser.uid) ||
        (this._fbAuth && this._fbAuth.currentUser)
      );
      if (!forceImmediate && !hasAuthReady) return false;
      let obj = null;
      try {
        const raw = localStorage.getItem('graphly_pending_payment_confirm_v1');
        if (!raw) return false;
        obj = JSON.parse(raw);
      } catch (_) {
        return false;
      }
      const PENDING_PAYMENT_RETRY_TTL_MS = 24 * 60 * 60 * 1000;
      const WORKSPACE_RESTORE_TTL_MS = 30 * 60 * 1000;
      const createdAtMs = Number(obj && obj.createdAt) || 0;
      const ageMs = Date.now() - createdAtMs;
      if (!obj || !obj.paymentKey || !obj.orderId || createdAtMs <= 0 || ageMs >= PENDING_PAYMENT_RETRY_TTL_MS) {
        this._clearPendingTossPaymentStorage(true);
        return false;
      }
      const wasAwaitingAuthFromRedirect = Boolean(this._pendingPaymentAwaitAuth);
      this._pendingPaymentAwaitAuth = false;
      if (
        ageMs < WORKSPACE_RESTORE_TTL_MS &&
        typeof this.hasAnyWorkspaceContent === 'function' &&
        !this.hasAnyWorkspaceContent() &&
        !(this.isLessonPlaylistActive && Array.isArray(this.lessonPlaylistSlides) && this.lessonPlaylistSlides.length > 1) &&
        typeof this._restoreWorkspaceAfterTossRedirect === 'function'
      ) {
        await this._restoreWorkspaceAfterTossRedirect(true).catch(() => false);
      }
      return await this.confirmTossPaymentAndActivatePro({
        ...obj,
        uid: obj.uid || (this.cloudUser && this.cloudUser.uid) || '',
        isBackgroundRetry: !forceImmediate && !wasAwaitingAuthFromRedirect
      });
    }

    async _saveWorkspaceBeforeTossRedirect() {
      if ((this.isAudioRecording || this._stoppingAudioRecordingPromise) && typeof this.stopAudioRecording === 'function') {
        await (this._stoppingAudioRecordingPromise || this.stopAudioRecording({ silentToast: true })).catch(() => { });
      }
      if (Array.isArray(this._pendingSlideAudioFinalizers) && this._pendingSlideAudioFinalizers.length > 0) {
        await Promise.all(this._pendingSlideAudioFinalizers).catch(() => { });
        this._pendingSlideAudioFinalizers = [];
      }
      if (typeof this._idbCacheSet !== 'function') return;
      try {
        let slides = [];
        let curIdx = 0;
        if (this.isLessonPlaylistActive && Array.isArray(this.lessonPlaylistSlides) && this.lessonPlaylistSlides.length > 0) {
          this.saveCurrentSlideIntoPlaylist();
          slides = JSON.parse(JSON.stringify(this.lessonPlaylistSlides));
          curIdx = Math.max(0, Math.min(slides.length - 1, Number(this.lessonPlaylistIndex) || 0));
        } else {
          slides = [this.serializeFullSlideState('작업 복원')];
          curIdx = 0;
        }
        const backupObj = {
          savedAt: Date.now(),
          isLessonPlaylistActive: Boolean(this.isLessonPlaylistActive),
          lessonPlaylistIndex: curIdx,
          themeKey: this.currentThemeKey || '',
          boardPaperType: this.boardPaperType || '',
          slides
        };
        const tempPdfCarriers = this._injectTempEmbeddedPdfBase64ForSlides(slides);
        let rawBackupJson = '';
        try {
          rawBackupJson = JSON.stringify(backupObj);
        } finally {
          for (let i = 0; i < tempPdfCarriers.length; i++) {
            delete tempPdfCarriers[i]._embeddedPdfBase64;
          }
        }
        const packed = await this._compressJsonStringGzipBase64(rawBackupJson);
        await this._idbCacheSet('graphly_pre_payment_workspace_v1', packed, Date.now() + (2 * 60 * 60 * 1000));
      } catch (e) { }
    }

    async _restoreWorkspaceAfterTossRedirect(keepBackupUntilConfirmed = false) {
      if (typeof this._idbCacheGet !== 'function') return false;
      this._restoringAuthRedirectWorkspace = true;
      try {
        const raw = await this._idbCacheGet('graphly_pre_payment_workspace_v1');
        if (!raw) return false;
        if (!keepBackupUntilConfirmed && typeof this._idbCacheDelete === 'function') {
          await this._idbCacheDelete('graphly_pre_payment_workspace_v1').catch(() => { });
        }
        const uncomp = typeof raw === 'string' ? await this._decompressJsonStringGzipBase64(raw) : JSON.stringify(raw);
        const parsed = typeof uncomp === 'string' ? JSON.parse(uncomp) : uncomp;
        if (!parsed || !Array.isArray(parsed.slides) || parsed.slides.length === 0) {
          if (typeof this._idbCacheDelete === 'function') {
            await this._idbCacheDelete('graphly_pre_payment_workspace_v1').catch(() => { });
          }
          return false;
        }
        if (parsed.savedAt && (Date.now() - Number(parsed.savedAt) > 2 * 60 * 60 * 1000)) {
          if (typeof this._idbCacheDelete === 'function') {
            await this._idbCacheDelete('graphly_pre_payment_workspace_v1').catch(() => { });
          }
          return false;
        }

        if (typeof this._extractAndQueueEmbeddedPdfFromSlidesSync === 'function') {
          this._extractAndQueueEmbeddedPdfFromSlidesSync(parsed.slides);
        }
        if (parsed.themeKey && this.canvasThemes && this.canvasThemes[parsed.themeKey] && typeof this.setCanvasTheme === 'function') {
          this.setCanvasTheme(parsed.themeKey, false);
        }
        if (parsed.boardPaperType && typeof this.setBoardPaperType === 'function') {
          this.setBoardPaperType(parsed.boardPaperType, false);
        }
        if (parsed.slides.length > 1 || parsed.isLessonPlaylistActive) {
          const targetIdx = Math.max(0, Math.min(parsed.slides.length - 1, Number(parsed.lessonPlaylistIndex) || 0));
          this.startLessonPlaylist(parsed.slides, targetIdx);
        } else {
          this.deserializeFullSlideState(parsed.slides[0]);
          this.syncLessonPlaylistNavBarUI();
        }
        this._restoredRedirectWorkspaceOnce = true;
        if (typeof this.requestRender === 'function') {
          this.requestRender();
        }
        return true;
      } catch (e) {
        return false;
      } finally {
        this._restoringAuthRedirectWorkspace = false;
      }
    }

    _inferPlanCodeFromOrder(orderId, amount, explicitPlanCode = '') {
      const cleanCode = String(explicitPlanCode || '').trim().toUpperCase();
      if (cleanCode === 'PRO_1M' || cleanCode === 'PRO_1Y' || cleanCode === 'PREMIUM_1M' || cleanCode === 'PREMIUM_1Y') {
        return cleanCode;
      }
      const oid = String(orderId || '').toUpperCase();
      if (oid.startsWith('GRAPHLY_PREMIUM_1Y_')) return 'PREMIUM_1Y';
      if (oid.startsWith('GRAPHLY_PREMIUM_1M_')) return 'PREMIUM_1M';
      if (oid.startsWith('GRAPHLY_PRO_1Y_')) return 'PRO_1Y';
      if (oid.startsWith('GRAPHLY_PRO_1M_')) return 'PRO_1M';
      const cfg = this.getSubscriptionQuotaConfig();
      const numAmt = Number(amount) || 0;
      if (numAmt === Number(cfg.premiumYearlyPrice) || numAmt === 149000) return 'PREMIUM_1Y';
      if (numAmt === Number(cfg.premiumMonthlyPrice) || numAmt === 14900) return 'PREMIUM_1M';
      if (numAmt === Number(cfg.proYearlyPrice) || numAmt === 39000) return 'PRO_1Y';
      return 'PRO_1M';
    }

    async confirmTossPaymentAndActivatePro({ paymentKey, orderId, amount, uid, planCode, planName, pendingIdToken, isBackgroundRetry = false }) {
      if (this._isConfirmingTossPayment) return false;
      if (!paymentKey || !orderId) {
        this._clearPendingTossPaymentStorage(false);
        if (!isBackgroundRetry) {
          this.showTossPaymentResultModal({
            status: 'error',
            title: '결제 정보 확인 필요',
            message: '결제 승인에 필요한 주문 정보가 누락되었습니다.'
          });
        }
        return false;
      }
      this._isConfirmingTossPayment = true;
      if (!isBackgroundRetry) {
        this.showTossPaymentResultModal({
          status: 'loading',
          title: '결제 승인 확인 중...',
          message: '토스페이먼츠 결제 내역을 최종 확인하고 있습니다. 잠시만 기다려 주세요.'
        });
      }
      try {
        const confirmEndpoint = this.TOSS_CONFIRM_BACKEND_URL || 'https://asia-northeast3-graphly-net.cloudfunctions.net/confirmTossPayment';
        const cfg = this.getSubscriptionQuotaConfig();
        const numAmount = Number(amount) || Number(cfg.proMonthlyPrice) || 4900;
        const resolvedPlanCode = this._inferPlanCodeFromOrder(orderId, numAmount, planCode);

        if (typeof this._ensureFirebaseInitialized === 'function') {
          this._ensureFirebaseInitialized();
        }
        // 로컬 cloudUser 캐시가 비어 있거나 Firebase Auth 초기화 전인 경우 최대 2.5초 우선 대기
        if ((!this.cloudUser || !(this._fbAuth && this._fbAuth.currentUser)) && !this._fbAuthInitialResolved && this._fbAuthReadyPromise) {
          try {
            await Promise.race([
              this._fbAuthReadyPromise,
              new Promise((resolve) => setTimeout(resolve, 2500))
            ]);
          } catch (_) { }
        }

        const resolveEffectiveUid = () => {
          const directUid = String(uid || (this.cloudUser && this.cloudUser.uid) || '').trim();
          if (directUid) return directUid;
          if (this._fbAuth && this._fbAuth.currentUser) {
            const cu = this._fbAuth.currentUser;
            const hasGoogle = Array.isArray(cu.providerData) && cu.providerData.some((p) => p && p.providerId === 'google.com');
            const prov = hasGoogle ? 'google' : 'email';
            return this._getCanonicalUidForEmail(String(cu.email || '').trim().toLowerCase(), cu.uid, prov);
          }
          return '';
        };

        // 최신 Firebase ID 토큰을 최우선 확보하고, 아직 초기화 전일 때만 직전 토큰으로 폴백
        let idToken = '';
        if (typeof this._getFirebaseIdTokenForRest === 'function') {
          idToken = await this._getFirebaseIdTokenForRest(true);
        }
        if (!idToken && pendingIdToken) {
          idToken = String(pendingIdToken).trim();
        }
        let effUid = resolveEffectiveUid();

        // 토큰 또는 계정 UID가 아직 확보되지 않은 경우: 400/401 오발송으로 큐가 훼손되지 않도록 보존 후 Auth 완료 대기
        if (!idToken || !effUid) {
          this._pendingPaymentAwaitAuth = true;
          const authStillLoading = !this._fbAuthInitialResolved;
          this.showTossPaymentResultModal({
            status: 'warning',
            title: authStillLoading ? '계정 인증 연결 확인 중...' : '로그인 후 결제가 최종 완료됩니다',
            message: authStillLoading
              ? '네트워크에서 로그인 세션을 확인하고 있습니다. 연결되는 즉시 결제가 자동으로 최종 승인됩니다.'
              : '결제 인증 정보는 안전하게 보관 중입니다. 결제하신 계정으로 로그인하는 즉시 이용권이 자동 활성화됩니다.',
            buttonText: authStillLoading ? '지금 다시 확인하기' : '로그인 창 열기',
            onConfirm: authStillLoading
              ? () => { this._flushPendingPaymentOnAuthReady(true); }
              : () => { this.promptCloudLoginForLibrary('🔑 결제하신 계정으로 로그인하면 이용권이 즉시 활성화됩니다.'); }
          });
          return false;
        }

        if (confirmEndpoint) {
          const sendConfirmFetch = async (bearerToken, targetOwnerUid) => {
            const headers = { 'Content-Type': 'application/json' };
            if (bearerToken) headers['Authorization'] = `Bearer ${bearerToken}`;
            return await fetch(confirmEndpoint, {
              method: 'POST',
              headers,
              body: JSON.stringify({
                paymentKey: String(paymentKey),
                orderId: String(orderId),
                amount: numAmount,
                uid: targetOwnerUid,
                planCode: resolvedPlanCode,
                planName: planName || 'Graphly 이용권',
                idToken: bearerToken
              })
            });
          };

          let res = await sendConfirmFetch(idToken, effUid);
          if (res.status === 401) {
            if (!this._fbAuthInitialResolved && this._fbAuthReadyPromise) {
              try {
                await Promise.race([
                  this._fbAuthReadyPromise,
                  new Promise((resolve) => setTimeout(resolve, 2500))
                ]);
              } catch (_) { }
            }
            if (this._fbAuth && this._fbAuth.currentUser && typeof this._fbAuth.currentUser.getIdToken === 'function') {
              try {
                const refreshedToken = await this._getFirebaseIdTokenForRest(true, true) || await this._fbAuth.currentUser.getIdToken(true);
                if (refreshedToken) {
                  idToken = refreshedToken;
                  effUid = resolveEffectiveUid() || effUid;
                  res = await sendConfirmFetch(refreshedToken, effUid);
                }
              } catch (e) { }
            }
          }

          let data = await res.json().catch(() => ({}));
          const isConflictOrProcessed = (httpStatus, codeStr) => (
            httpStatus === 409 ||
            /ALREADY_PROCESSING|ALREADY_PROCESSED|DUPLICATE_ORDER|PROVIDER_ERROR|FAILED_INTERNAL_SYSTEM_PROCESSING/i.test(String(codeStr || ''))
          );

          // 승인 도중 새로고침 등으로 선행 요청과 경합한 경우 짧은 대기 후 멱등 재확인
          if (!res.ok && isConflictOrProcessed(res.status, data && data.code)) {
            for (const waitMs of [1200, 1800]) {
              await new Promise((r) => setTimeout(r, waitMs));
              res = await sendConfirmFetch(idToken, effUid);
              data = await res.json().catch(() => ({}));
              if (res.ok && data && data.ok === true) break;
              if (!isConflictOrProcessed(res.status, data && data.code)) break;
            }
            // 구버전 서버 등에서 여전히 ALREADY_PROCESSED / DUPLICATE_ORDER가 반환될 경우,
            // 반드시 구독 문서에 '이번 orderId'가 실제 기록되었는지 정밀 대조 (기존 Pro 회원의 미반영 업그레이드 오판 방지)
            if (!res.ok && /ALREADY_PROCESSED|DUPLICATE_ORDER/i.test(String((data && data.code) || '')) && typeof this._firestoreRestReadDoc === 'function') {
              const candidateSubUids = Array.from(new Set([
                effUid,
                (this.cloudUser && this.cloudUser.uid) ? String(this.cloudUser.uid) : ''
              ].filter(Boolean)));
              for (const checkUid of candidateSubUids) {
                const subSnap = await this._firestoreRestReadDoc('user_subscriptions', `sub_${checkUid}`, true, false).catch(() => null);
                const orderMatched = Boolean(
                  subSnap && (
                    String(subSnap.orderId || '') === String(orderId) ||
                    (Array.isArray(subSnap.activeOrders) && subSnap.activeOrders.some((o) => o && String(o.orderId || '') === String(orderId)))
                  )
                );
                if (orderMatched) {
                  data = {
                    ok: true,
                    idempotent: true,
                    tier: subSnap.tier,
                    isPro: subSnap.isPro !== false,
                    expiresAt: subSnap.expiresAt || 0,
                    proExpiresAt: subSnap.proExpiresAt || subSnap.expiresAt || 0,
                    premiumExpiresAt: subSnap.premiumExpiresAt || 0,
                    planCode: resolvedPlanCode,
                    planName: subSnap.planName || planName,
                    orderId: String(orderId),
                    amount: numAmount
                  };
                  break;
                }
              }
            }
          }

          if (data && data.ok === true) {
            this._pendingPaymentAwaitAuth = false;
            this._clearPendingTossPaymentStorage(true);

            const activeCloudUid = (this.cloudUser && this.cloudUser.uid) ? String(this.cloudUser.uid) : '';
            const targetUid = activeCloudUid || effUid;
            const activatedTier = (data.tier === 'premium' || resolvedPlanCode.startsWith('PREMIUM_')) ? 'premium' : 'pro';
            const nextMeta = {
              uid: targetUid,
              tier: activatedTier,
              isPro: true,
              isPremium: activatedTier === 'premium',
              expiresAt: Number(data.expiresAt) || 0,
              proExpiresAt: Number(data.proExpiresAt) || Number(data.expiresAt) || 0,
              premiumExpiresAt: Number(data.premiumExpiresAt) || (activatedTier === 'premium' ? (Number(data.expiresAt) || 0) : 0),
              updatedAt: Date.now()
            };
            this._subStateMeta = nextMeta;
            if (targetUid) {
              this._subSyncedOnceUid = targetUid;
              if (this._syncingSubUid === targetUid) this._syncingSubUid = '';
              this._writeStoredSubStateForUid(targetUid, nextMeta);
            }
            if (effUid && effUid !== targetUid) {
              this._writeStoredSubStateForUid(effUid, { ...nextMeta, uid: effUid });
            }
            this.isProUser = true;
            if (this.cloudUser) {
              this.cloudUser.tier = activatedTier;
              this.cloudUser.isPro = true;
              this.cloudUser.isPremium = (activatedTier === 'premium');
              this._persistActiveCloudUserSession();
            }
            this.syncCloudAuthUI();
            this.syncProPricingModalUI();
            this._requestBackgroundCloudLibraryRefresh();
            this.renderFuncList();
            if (typeof this.renderInkClipsPopover === 'function') this.renderInkClipsPopover();
            if (typeof this.syncAudioRecordUI === 'function') this.syncAudioRecordUI();
            if (!data.idempotent && orderId) {
              try {
                const purchaseKey = `graphly_ga_purchase_v1_${String(orderId)}`;
                let alreadyTrackedPurchase = false;
                try {
                  alreadyTrackedPurchase = Boolean(typeof localStorage !== 'undefined' && localStorage.getItem(purchaseKey));
                  if (!alreadyTrackedPurchase && typeof localStorage !== 'undefined') {
                    localStorage.setItem(purchaseKey, '1');
                  }
                } catch (_) { }
                if (!alreadyTrackedPurchase) {
                  this._trackWebAnalyticsEvent('purchase', {
                    transaction_id: String(orderId),
                    value: Number((data && data.amount) || numAmount) || 0,
                    currency: 'KRW',
                    plan_tier: activatedTier
                  });
                }
              } catch (_) { }
            }
            this.showTossPaymentResultModal({
              status: 'success',
              tier: activatedTier,
              title: `Graphly ${activatedTier === 'premium' ? 'Premium' : 'Pro'} 결제가 완료되었습니다`,
              message: `결제가 최종 승인되어 모든 ${activatedTier === 'premium' ? 'Premium' : 'Pro'} 기능이 즉시 활성화되었습니다.`,
              planName: (data && data.planName) || planName || `Graphly ${activatedTier === 'premium' ? 'Premium' : 'Pro'} 이용권`,
              amount: (data && data.amount) || numAmount,
              expiresAt: (activatedTier === 'premium' ? nextMeta.premiumExpiresAt : nextMeta.proExpiresAt) || nextMeta.expiresAt
            });
            return true;
          } else {
            const errCode = String((data && data.code) || '');
            if (res.status === 401) {
              this._pendingPaymentAwaitAuth = true;
              const authStillLoading = !this._fbAuthInitialResolved;
              this.showTossPaymentResultModal({
                status: 'warning',
                title: authStillLoading ? '계정 인증 연결 확인 중...' : '다시 로그인하면 결제가 완료됩니다',
                message: authStillLoading
                  ? '로그인 세션을 확인하고 있습니다. 확인되는 즉시 결제가 자동으로 최종 승인됩니다.'
                  : '인증 토큰이 만료되었습니다. 결제하신 계정으로 다시 로그인하면 결제가 자동으로 승인됩니다.',
                buttonText: authStillLoading ? '지금 다시 확인하기' : '로그인 창 열기',
                onConfirm: authStillLoading
                  ? () => { this._flushPendingPaymentOnAuthReady(true); }
                  : () => { this.promptCloudLoginForLibrary('🔑 결제하신 계정으로 로그인하면 이용권이 즉시 활성화됩니다.'); }
              });
              return false;
            }
            if (res.status === 403 && (errCode === 'UID_MISMATCH' || errCode === 'EMAIL_NOT_VERIFIED' || !errCode)) {
              this._pendingPaymentAwaitAuth = true;
              this.showTossPaymentResultModal({
                status: 'warning',
                title: errCode === 'EMAIL_NOT_VERIFIED' ? '이메일 본인 인증 확인 필요' : '결제 계정 확인이 필요합니다',
                message: (data && data.message)
                  ? data.message
                  : '결제를 진행한 본인 계정으로 로그인하면 이용권이 즉시 자동 활성화됩니다.',
                buttonText: '계정 확인 열기',
                onConfirm: () => { this.promptCloudLoginForLibrary('🔑 결제하신 본인 계정으로 로그인하면 이용권이 즉시 활성화됩니다.'); }
              });
              return false;
            }
            const isRetryableConflictOrServerErr = (
              res.status === 409 ||
              res.status === 429 ||
              res.status >= 500 ||
              isConflictOrProcessed(res.status, errCode)
            );
            const isExpiredOrTerminalSessionErr = (
              !isRetryableConflictOrServerErr &&
              res.status >= 400 &&
              res.status < 500
            );
            if (isExpiredOrTerminalSessionErr) {
              this._clearPendingTossPaymentStorage(true);
              if (isBackgroundRetry) {
                return false;
              }
            }
            const errMsg = (data && data.message) ? data.message : '결제 최종 승인에 실패했습니다.';
            this.showTossPaymentResultModal({
              status: isRetryableConflictOrServerErr ? 'warning' : 'error',
              title: isRetryableConflictOrServerErr ? '결제 승인 재확인 안내' : '결제 승인 실패',
              message: errMsg,
              buttonText: isRetryableConflictOrServerErr ? '지금 다시 확인하기' : '',
              onConfirm: isRetryableConflictOrServerErr
                ? () => { this._flushPendingPaymentOnAuthReady(true); }
                : null
            });
            return false;
          }
        } else {
          if (!isBackgroundRetry) {
            this.showTossPaymentResultModal({
              status: 'error',
              title: '결제 확인 연결 오류',
              message: '결제 확인 중 서버 연결 오류가 발생했습니다.'
            });
          }
          return false;
        }
      } catch (err) {
        if (!isBackgroundRetry) {
          this.showTossPaymentResultModal({
            status: 'warning',
            title: '결제 승인 통신 지연',
            message: '일시적인 네트워크 지연이 발생했습니다. 인터넷이 연결되면 자동 승인되거나, 아래 버튼을 눌러 바로 다시 확인할 수 있습니다. (문의: help@cubiolab.com)',
            buttonText: '지금 다시 확인하기',
            onConfirm: () => { this._flushPendingPaymentOnAuthReady(true); }
          });
        }
      } finally {
        this._isConfirmingTossPayment = false;
      }
      return false;
    }

    initCustomGraphPresets() {
      this.getSubscriptionQuotaConfig();
      this.isProUser = false;
      this._subStateMeta = null;
      this._bootPaymentConfirmScheduled = false;
      try {
        if (!this.cloudUser && typeof this._restoreActiveCloudUserSession === 'function') {
          this._restoreActiveCloudUserSession();
        }
        if (typeof window !== 'undefined' && window.location && window.location.search.includes('paymentStatus=success')) {
          const pendingUid = localStorage.getItem('graphly_pending_payment_uid') || (this.cloudUser && this.cloudUser.uid) || '';
          const pendingPlanCode = localStorage.getItem('graphly_pending_payment_plan_code') || '';
          const pendingPlanName = localStorage.getItem('graphly_pending_payment_plan') || 'Graphly 이용권';
          const pendingIdToken = localStorage.getItem('graphly_pending_payment_id_token') || '';
          const params = new URLSearchParams(window.location.search);
          const paidPaymentKey = params.get('paymentKey') || '';
          const paidOrderId = params.get('orderId') || '';
          const paidAmount = Number(params.get('amount')) || 0;
          const confirmPayload = {
            paymentKey: paidPaymentKey,
            orderId: paidOrderId,
            amount: paidAmount,
            uid: pendingUid,
            planCode: pendingPlanCode,
            planName: pendingPlanName,
            pendingIdToken: pendingIdToken,
            createdAt: Date.now()
          };
          if (window.history && window.history.replaceState) {
            window.history.replaceState({}, document.title, window.location.pathname + window.location.hash);
          }
          if (paidPaymentKey && paidOrderId) {
            try {
              localStorage.setItem('graphly_pending_payment_confirm_v1', JSON.stringify(confirmPayload));
            } catch (e) { }
            this._restoringAuthRedirectWorkspace = true;
            this._bootPaymentConfirmScheduled = true;
            setTimeout(async () => {
              await this._restoreWorkspaceAfterTossRedirect(true).catch(() => false);
              this._bootPaymentConfirmScheduled = false;
              this.confirmTossPaymentAndActivatePro(confirmPayload);
            }, 150);
          } else {
            this._clearPendingTossPaymentStorage(false);
            this._restoringAuthRedirectWorkspace = true;
            setTimeout(() => {
              this._restoreWorkspaceAfterTossRedirect(false).catch(() => false);
            }, 150);
          }
        } else if (typeof window !== 'undefined' && window.location && window.location.search.includes('paymentStatus=fail')) {
          this._clearPendingTossPaymentStorage(false);
          const params = new URLSearchParams(window.location.search);
          const failCode = params.get('code') || '';
          const failMsg = params.get('message') || '결제가 취소되었거나 완료되지 않았습니다.';
          if (window.history && window.history.replaceState) {
            window.history.replaceState({}, document.title, window.location.pathname + window.location.hash);
          }
          this._restoringAuthRedirectWorkspace = true;
          setTimeout(async () => {
            await this._restoreWorkspaceAfterTossRedirect(false).catch(() => false);
            if (failCode !== 'PAY_PROCESS_CANCELED' && failCode !== 'USER_CANCEL') {
              this.showTossPaymentResultModal({
                status: 'error',
                title: '결제가 완료되지 않았습니다',
                message: failMsg
              });
            }
          }, 180);
        } else {
          // 승인 도중 새로고침되거나 네트워크가 끊겼던 미완료 결제건 자동 재시도 (24시간 이내, 작업본 복원은 30분 이내만)
          try {
            const retryRaw = localStorage.getItem('graphly_pending_payment_confirm_v1');
            if (retryRaw) {
              const retryObj = JSON.parse(retryRaw);
              const PENDING_PAYMENT_RETRY_TTL_MS = 24 * 60 * 60 * 1000;
              const WORKSPACE_RESTORE_TTL_MS = 30 * 60 * 1000;
              const createdAtMs = Number(retryObj && retryObj.createdAt) || 0;
              const ageMs = Date.now() - createdAtMs;
              if (retryObj && retryObj.paymentKey && retryObj.orderId && createdAtMs > 0 && ageMs < PENDING_PAYMENT_RETRY_TTL_MS) {
                const shouldRestoreWorkspace = (ageMs < WORKSPACE_RESTORE_TTL_MS);
                if (shouldRestoreWorkspace) {
                  this._restoringAuthRedirectWorkspace = true;
                }
                this._bootPaymentConfirmScheduled = true;
                setTimeout(async () => {
                  if (shouldRestoreWorkspace) {
                    await this._restoreWorkspaceAfterTossRedirect(true).catch(() => false);
                  }
                  this._bootPaymentConfirmScheduled = false;
                  this.confirmTossPaymentAndActivatePro({
                    ...retryObj,
                    isBackgroundRetry: true
                  });
                }, 250);
              } else {
                this._clearPendingTossPaymentStorage(true);
              }
            }
          } catch (e) { }
        }

        if (this.cloudUser && this.cloudUser.uid) {
          const storedV3 = this._readStoredSubStateForUid(this.cloudUser.uid);
          if (storedV3) {
            this._subStateMeta = this._extractSubMetaFromDoc(this.cloudUser.uid, storedV3);
          }
          const tier = this.getUserSubscriptionTier();
          this.isProUser = (tier !== 'free');
          this.cloudUser.tier = tier;
          this.cloudUser.isPro = this.isProUser;
          this.cloudUser.isPremium = (tier === 'premium');
        } else {
          this.isProUser = false;
        }
      } catch (e) { }
      this.customGraphPresets = [];
      this._renamingCustomGraphId = null;
      this._customGraphSearchQuery = '';
      this._loadCustomGraphsFromStorage();
    }

    _getCustomGraphsStorageKey(uid = null) {
      const targetUid = uid || ((this.cloudUser && this.cloudUser.uid) ? this.cloudUser.uid : 'guest');
      return `graphly_custom_graphs_v1_${targetUid}`;
    }

    _getCustomGraphsMetaStorageKey(uid = null) {
      const targetUid = uid || ((this.cloudUser && this.cloudUser.uid) ? this.cloudUser.uid : 'guest');
      return `graphly_custom_graphs_meta_v1_${targetUid}`;
    }

    _readCustomGraphsLocalMeta(uid = null) {
      try {
        const raw = localStorage.getItem(this._getCustomGraphsMetaStorageKey(uid));
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed && typeof parsed === 'object') {
            const updatedAt = Number(parsed.updatedAt) || 0;
            const unhydratedSeed = Boolean(parsed.unhydratedSeed);
            const hydratedOnce = Boolean(parsed.hydratedOnce || (updatedAt > 0 && !unhydratedSeed));
            return {
              updatedAt,
              dirtyOffline: Boolean(parsed.dirtyOffline),
              hydratedOnce,
              unhydratedSeed
            };
          }
        }
      } catch (_) { }
      return { updatedAt: 0, dirtyOffline: false, hydratedOnce: false, unhydratedSeed: false };
    }

    _writeCustomGraphsLocalMeta(uid, meta) {
      if (!uid || uid === 'guest') return;
      const updatedAt = Number(meta && meta.updatedAt) || Date.now();
      const unhydratedSeed = Boolean(meta && meta.unhydratedSeed);
      const hydratedOnce = (meta && typeof meta.hydratedOnce === 'boolean')
        ? meta.hydratedOnce
        : !unhydratedSeed;
      try {
        localStorage.setItem(this._getCustomGraphsMetaStorageKey(uid), JSON.stringify({
          updatedAt,
          dirtyOffline: Boolean(meta && meta.dirtyOffline),
          hydratedOnce,
          unhydratedSeed
        }));
      } catch (_) { }
    }

    _loadCustomGraphsFromStorage() {
      // 비로그인(guest) 상태에서는 [⭐ 내 그래프] 프리셋을 비활성화하고 로그인한 계정에서만 로드
      if (!this.cloudUser || !this.cloudUser.uid) {
        this.customGraphPresets = [];
        return;
      }
      try {
        const key = this._getCustomGraphsStorageKey();
        const raw = localStorage.getItem(key);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) {
            this.customGraphPresets = this._normalizeAndCapCustomGraphPresets(parsed);
            return;
          }
        }
        // 로그인 직후 해당 계정 키에 데이터가 없으면 구버전 비로그인(guest) 시절 등록해둔 그래프를 1회 자동 승계하고 guest 키는 비움
        const guestRaw = localStorage.getItem('graphly_custom_graphs_v1_guest');
        if (guestRaw) {
          const guestParsed = JSON.parse(guestRaw);
          if (Array.isArray(guestParsed) && guestParsed.length > 0) {
            this.customGraphPresets = this._normalizeAndCapCustomGraphPresets(guestParsed);
            this._pendingMigratedGuestGraphs = this.customGraphPresets.slice();
            localStorage.setItem(key, JSON.stringify(this.customGraphPresets));
            try { localStorage.removeItem('graphly_custom_graphs_v1_guest'); } catch (e2) { }
            return;
          }
        }
      } catch (e) { }
      this.customGraphPresets = [];
    }

    _canSyncCustomGraphsToFirestore() {
      return Boolean(
        this.cloudUser &&
        this.cloudUser.uid &&
        typeof window !== 'undefined' &&
        window.location &&
        /^https?:$/i.test(window.location.protocol)
      );
    }

    async _readCustomGraphsDocStatus(docId) {
      if (typeof window !== 'undefined' && window.location && !/^https?:$/i.test(window.location.protocol)) {
        return { status: 'unsupported', data: null, remoteUpdatedAtMs: 0, httpStatus: 0 };
      }
      let idToken = await this._getFirebaseIdTokenForRest(true);
      if (!idToken) {
        return { status: 'no_token', data: null, remoteUpdatedAtMs: 0, httpStatus: 0 };
      }
      const url = `https://firestore.googleapis.com/v1/projects/${this._firebaseProjectId}/databases/(default)/documents/user_custom_graphs/${encodeURIComponent(docId)}`;
      try {
        let res = await this._fetchFirestoreDocWithRetry(url, {
          headers: { Authorization: 'Bearer ' + idToken }
        });
        if (res && res.status === 401 && this._fbAuth && this._fbAuth.currentUser && typeof this._fbAuth.currentUser.getIdToken === 'function') {
          try {
            const refreshedToken = await this._fbAuth.currentUser.getIdToken(true);
            if (refreshedToken) {
              idToken = refreshedToken;
              res = await this._fetchFirestoreDocWithRetry(url, {
                headers: { Authorization: 'Bearer ' + idToken }
              }, 1);
            }
          } catch (_) { }
        }
        if (!res) {
          return { status: 'error', data: null, remoteUpdatedAtMs: 0, httpStatus: 0 };
        }
        if (res.status === 404) {
          return { status: 'not_found', data: null, remoteUpdatedAtMs: 0, httpStatus: 404 };
        }
        if (!res.ok) {
          return { status: 'error', data: null, remoteUpdatedAtMs: 0, httpStatus: res.status };
        }
        const doc = await res.json();
        const remoteUpdatedAtMs = Number(doc && doc.fields && doc.fields.createdAt && doc.fields.createdAt.integerValue)
          || (doc && doc.updateTime ? Date.parse(doc.updateTime) : 0)
          || 0;
        const pInfo = await this._decodeFirestoreDocPayload(doc && doc.fields && doc.fields.jsonPayload);
        if (pInfo.ok && pInfo.utf8Text) {
          const parsed = JSON.parse(pInfo.utf8Text);
          if (Array.isArray(parsed)) {
            return { status: 'ok', data: parsed, remoteUpdatedAtMs, httpStatus: 200 };
          }
          if (parsed && typeof parsed === 'object' && Array.isArray(parsed.presets)) {
            return { status: 'ok', data: parsed.presets, remoteUpdatedAtMs: Number(parsed.updatedAt) || remoteUpdatedAtMs, httpStatus: 200 };
          }
        }
        return { status: 'error', data: null, remoteUpdatedAtMs: 0, httpStatus: res.status };
      } catch (_) {
        return { status: 'error', data: null, remoteUpdatedAtMs: 0, httpStatus: 0 };
      }
    }

    async _uploadCustomGraphsToFirestoreNow(targetUid, listToSave, editTimestampMs = Date.now()) {
      if (!targetUid || targetUid === 'guest') return false;
      if (!this._canSyncCustomGraphsToFirestore() || typeof this._firestoreRestWriteSingleDoc !== 'function') {
        return false;
      }
      if (!this.cloudUser || this.cloudUser.uid !== targetUid) return false;
      const seqAtUploadStart = this._customGraphsLocalEditSeq || 0;
      const docId = `cg_user_${targetUid}`;
      const rawJson = JSON.stringify(Array.isArray(listToSave) ? listToSave : []);
      const compressFn = (typeof this._compressJsonStringGzipBase64 === 'function')
        ? this._compressJsonStringGzipBase64.bind(this)
        : (async (s) => s);
      const finalizeUploadedMeta = () => {
        const stillSameSeq = (this._customGraphsLocalEditSeq || 0) === seqAtUploadStart;
        const curMeta = this._readCustomGraphsLocalMeta(targetUid);
        this._writeCustomGraphsLocalMeta(targetUid, {
          updatedAt: stillSameSeq ? editTimestampMs : (curMeta.updatedAt || editTimestampMs),
          dirtyOffline: stillSameSeq ? false : Boolean(curMeta.dirtyOffline),
          hydratedOnce: true,
          unhydratedSeed: false
        });
        this._hydratedCustomGraphsUid = targetUid;
      };
      try {
        const packed = await compressFn(rawJson);
        await this._firestoreRestWriteSingleDoc('user_custom_graphs', docId, packed, { ownerUid: targetUid });
        finalizeUploadedMeta();
        return true;
      } catch (err) {
        const msg = String((err && err.message) || '');
        if (msg.includes('401') && this._fbAuth && this._fbAuth.currentUser && typeof this._fbAuth.currentUser.getIdToken === 'function') {
          try {
            await this._fbAuth.currentUser.getIdToken(true);
            if (this.cloudUser && this.cloudUser.uid === targetUid) {
              const packedRetry = await compressFn(rawJson);
              await this._firestoreRestWriteSingleDoc('user_custom_graphs', docId, packedRetry, { ownerUid: targetUid });
              finalizeUploadedMeta();
              return true;
            }
          } catch (_) { }
        }
        return false;
      }
    }

    _saveCustomGraphsToStorage() {
      if (!this.cloudUser || !this.cloudUser.uid) return;
      const targetUid = this.cloudUser.uid;
      if (Array.isArray(this.customGraphPresets)) {
        this.customGraphPresets = this._normalizeAndCapCustomGraphPresets(this.customGraphPresets);
      }
      const prevMeta = this._readCustomGraphsLocalMeta(targetUid);
      const isUnhydratedNewDevice = (this._hydratedCustomGraphsUid !== targetUid && !prevMeta.hydratedOnce);
      const snapshotList = Array.isArray(this.customGraphPresets) ? this.customGraphPresets.slice() : [];
      const rawJson = JSON.stringify(snapshotList);
      const nowMs = Date.now();
      this._customGraphsLocalEditSeq = (this._customGraphsLocalEditSeq || 0) + 1;
      try {
        const key = this._getCustomGraphsStorageKey(targetUid);
        localStorage.setItem(key, rawJson);
      } catch (e) { }
      if (isUnhydratedNewDevice) {
        this._writeCustomGraphsLocalMeta(targetUid, {
          updatedAt: nowMs,
          dirtyOffline: true,
          hydratedOnce: false,
          unhydratedSeed: true
        });
        if (this._canSyncCustomGraphsToFirestore()) {
          this.onCustomGraphUserChanged();
        }
        return;
      }
      this._writeCustomGraphsLocalMeta(targetUid, {
        updatedAt: nowMs,
        dirtyOffline: true,
        hydratedOnce: true,
        unhydratedSeed: false
      });
      if (this._canSyncCustomGraphsToFirestore() && typeof this._firestoreRestWriteSingleDoc === 'function') {
        this._uploadCustomGraphsToFirestoreNow(targetUid, snapshotList, nowMs);
      }
    }

    async onCustomGraphUserChanged() {
      const curUid = (this.cloudUser && this.cloudUser.uid) ? this.cloudUser.uid : 'guest';
      if (this._lastLoadedCustomGraphsLocalUid !== curUid) {
        this._lastLoadedCustomGraphsLocalUid = curUid;
        this._loadCustomGraphsFromStorage();
      } else if (curUid === 'guest') {
        this.customGraphPresets = [];
      }

      if (curUid === 'guest') {
        this._pendingMigratedGuestGraphs = null;
        this._hydratedCustomGraphsUid = null;
        this._inflightCustomGraphsUid = null;
        this._lastSyncedCustomGraphsUid = 'guest';
        this.renderFuncList();
        return;
      }

      this.renderFuncList();

      const localMeta = this._readCustomGraphsLocalMeta(curUid);
      if (this._hydratedCustomGraphsUid === curUid && !localMeta.dirtyOffline) {
        return;
      }
      if (!this._canSyncCustomGraphsToFirestore()) {
        return;
      }
      if (this._inflightCustomGraphsUid === curUid && this._inflightCustomGraphsPromise) {
        return this._inflightCustomGraphsPromise;
      }

      this._inflightCustomGraphsUid = curUid;
      const startEditSeq = this._customGraphsLocalEditSeq || 0;
      const syncPromise = (async () => {
        try {
          const normEmail = String((this.cloudUser && this.cloudUser.email) || '').trim().toLowerCase();
          const altProvider = (this.cloudUser && this.cloudUser.authProvider === 'google') ? 'email' : 'google';
          const siblingUid = (normEmail && normEmail.includes('@'))
            ? this._getCanonicalUidForEmail(normEmail, '', altProvider)
            : '';
          const hasSibling = Boolean(siblingUid && siblingUid !== curUid);

          const [priRes, sibRes] = await Promise.all([
            this._readCustomGraphsDocStatus(`cg_user_${curUid}`),
            hasSibling
              ? this._readCustomGraphsDocStatus(`cg_user_${siblingUid}`)
              : Promise.resolve({ status: 'not_found', data: null, remoteUpdatedAtMs: 0, httpStatus: 404 })
          ]);
          if (!this.cloudUser || this.cloudUser.uid !== curUid) return;
          const postReadMeta = this._readCustomGraphsLocalMeta(curUid);
          if ((this._customGraphsLocalEditSeq || 0) !== startEditSeq && !postReadMeta.unhydratedSeed) return;

          // no_token / error 상태일 때는 로컬·클라우드 데이터를 덮어쓰지 않고 자동 재시도 보장
          if (priRes.status !== 'ok' && priRes.status !== 'not_found') {
            return;
          }

          const priOk = Boolean(priRes.status === 'ok' && Array.isArray(priRes.data));
          const sibOk = Boolean(hasSibling && sibRes.status === 'ok' && Array.isArray(sibRes.data));

          const latestMeta = this._readCustomGraphsLocalMeta(curUid);
          const migratedGuest = Array.isArray(this._pendingMigratedGuestGraphs) && this._pendingMigratedGuestGraphs.length > 0
            ? this._pendingMigratedGuestGraphs.slice()
            : null;

          if (priOk || sibOk) {
            const useSibling = Boolean(
              sibOk && (
                !priOk ||
                (sibRes.remoteUpdatedAtMs || 0) > (priRes.remoteUpdatedAtMs || 0)
              )
            );
            const bestRes = useSibling ? sibRes : priRes;

            if (latestMeta.unhydratedSeed) {
              const seedLocal = Array.isArray(this.customGraphPresets) ? this.customGraphPresets.slice() : [];
              const mergedSeedList = this._normalizeAndCapCustomGraphPresets([
                ...bestRes.data,
                ...(migratedGuest || []),
                ...seedLocal
              ]);
              const mergeTs = Date.now();
              this.customGraphPresets = mergedSeedList;
              this._pendingMigratedGuestGraphs = null;
              this._hydratedCustomGraphsUid = curUid;
              this._lastSyncedCustomGraphsUid = curUid;
              try {
                localStorage.setItem(this._getCustomGraphsStorageKey(curUid), JSON.stringify(this.customGraphPresets));
              } catch (_) { }
              this._writeCustomGraphsLocalMeta(curUid, {
                updatedAt: mergeTs,
                dirtyOffline: true,
                hydratedOnce: true,
                unhydratedSeed: false
              });
              await this._uploadCustomGraphsToFirestoreNow(curUid, this.customGraphPresets, mergeTs);
              this._lastPersonalDataSyncAt = Date.now();
              this.renderFuncList();
              return;
            }

            if (latestMeta.dirtyOffline && latestMeta.updatedAt > (bestRes.remoteUpdatedAtMs || 0)) {
              // 이 기기에서 오프라인/탭종료 직전 수정한 최신 변경분이 아직 서버에 안 올라간 경우: 로컬 변경분을 서버로 업로드!
              this._pendingMigratedGuestGraphs = null;
              await this._uploadCustomGraphsToFirestoreNow(curUid, this.customGraphPresets || [], latestMeta.updatedAt);
              this._lastPersonalDataSyncAt = Date.now();
              this.renderFuncList();
              return;
            }

            // 클라우드 최신 문서를 단일 진실 공급원(Authoritative)으로 채택하여 타 기기·교차 로그인에서 삭제(0개 포함)한 프리셋이 부활하지 않도록 보장!
            const nextList = migratedGuest
              ? this._normalizeAndCapCustomGraphPresets([...bestRes.data, ...migratedGuest])
              : this._normalizeAndCapCustomGraphPresets(bestRes.data);
            const shouldUploadToPrimary = Boolean(
              migratedGuest ||
              (useSibling && (
                !priOk ||
                JSON.stringify(this._normalizeAndCapCustomGraphPresets(priRes.data)) !== JSON.stringify(nextList)
              ))
            );
            this.customGraphPresets = nextList;
            this._pendingMigratedGuestGraphs = null;
            try {
              localStorage.setItem(this._getCustomGraphsStorageKey(curUid), JSON.stringify(this.customGraphPresets));
            } catch (_) { }
            this._writeCustomGraphsLocalMeta(curUid, {
              updatedAt: bestRes.remoteUpdatedAtMs || Date.now(),
              dirtyOffline: false,
              hydratedOnce: true,
              unhydratedSeed: false
            });
            this._hydratedCustomGraphsUid = curUid;
            this._lastSyncedCustomGraphsUid = curUid;
            this._lastPersonalDataSyncAt = Date.now();
            if (shouldUploadToPrimary) {
              await this._uploadCustomGraphsToFirestoreNow(curUid, this.customGraphPresets, bestRes.remoteUpdatedAtMs || Date.now());
            }
            this.renderFuncList();
            return;
          }

          if (hasSibling && sibRes.status !== 'not_found') {
            // 일시적 통신/토큰 장애 시 로컬 캐시를 보존하고 다음 포커스/온라인 복구 시 재시도
            return;
          }

          // 완전 신규 계정(양쪽 모두 404 확정): 로컬/게스트 승계 프리셋이 있으면 클라우드에 초기 시드 등록
          this._pendingMigratedGuestGraphs = null;
          this._hydratedCustomGraphsUid = curUid;
          this._lastSyncedCustomGraphsUid = curUid;
          this._lastPersonalDataSyncAt = Date.now();
          if (Array.isArray(this.customGraphPresets) && this.customGraphPresets.length > 0) {
            await this._uploadCustomGraphsToFirestoreNow(curUid, this.customGraphPresets, Date.now());
          } else {
            this._writeCustomGraphsLocalMeta(curUid, {
              updatedAt: Date.now(),
              dirtyOffline: false,
              hydratedOnce: true,
              unhydratedSeed: false
            });
          }
          this.renderFuncList();
          return;
        } catch (_) {
        } finally {
          if (this._inflightCustomGraphsUid === curUid) {
            this._inflightCustomGraphsUid = null;
            this._inflightCustomGraphsPromise = null;
          }
        }
      })();
      this._inflightCustomGraphsPromise = syncPromise;
      return syncPromise;
    }

    // ============================================================================
    // 📎 [개인별 '내 클립 (My Ink Clips)' 판서·도형 스탬프 보관함 & 클라우드 동기화 엔진]
    // - 순수 필기·도형 획 전용(이미지·텍스트 배제), 고정 4슬롯(이름 자유 변경) + 통합 검색
    // - Firestore `user_custom_clips/cc_user_${uid}` Gzip 압축 단일 문서 동기화
    // ============================================================================
    _getDefaultCustomClipSlotNames() {
      const lang = (typeof navigator !== 'undefined' && navigator.language)
        ? String(navigator.language).toLowerCase()
        : 'ko';
      if (lang.startsWith('ko')) {
        return ['도형', '표·틀', '기호', '기타'];
      }
      return ['Shapes', 'Tables', 'Symbols', 'Custom'];
    }

    _normalizeCustomClipSlotNames(rawNames) {
      const defaults = this._getDefaultCustomClipSlotNames();
      if (!Array.isArray(rawNames)) return defaults.slice();
      return defaults.map((defLabel, idx) => {
        const raw = rawNames[idx];
        const trimmed = (typeof raw === 'string') ? raw.trim().slice(0, 8) : '';
        return trimmed || defLabel;
      });
    }

    _normalizeAndCapCustomClips(list) {
      if (!Array.isArray(list) || list.length === 0) return [];
      const cfg = this.getSubscriptionQuotaConfig();
      const hardCap = Math.max(
        Number(cfg.premiumMaxCustomClips) || 100,
        Number(cfg.proMaxCustomClips) || 30,
        Number(cfg.freeMaxCustomClips) || 3
      );
      const seenIds = new Set();
      const out = [];
      for (let i = 0; i < list.length; i++) {
        const it = list[i];
        if (!it || typeof it !== 'object' || !Array.isArray(it.strokes) || it.strokes.length === 0) continue;
        const id = String(it.id || '').trim() || `clip_${Date.now()}_${i}`;
        if (seenIds.has(id)) continue;
        seenIds.add(id);
        const slotNum = Number(it.slot);
        const slot = (Number.isInteger(slotNum) && slotNum >= 0 && slotNum <= 3) ? slotNum : 0;
        const name = String(it.name || '').trim().slice(0, 24) || '내 클립';
        out.push({
          id,
          name,
          slot,
          createdAt: Number(it.createdAt) || Date.now(),
          w: Math.max(4, Number(it.w) || 80),
          h: Math.max(4, Number(it.h) || 80),
          strokes: it.strokes.slice(0, 200)
        });
        if (cfg.enforceCustomClipLimit && out.length >= hardCap) break;
      }
      return out;
    }

    getCustomClipQuotaStatus() {
      const cfg = this.getSubscriptionQuotaConfig();
      const isLoggedIn = Boolean(this.cloudUser && this.cloudUser.uid);
      const freeLimit = Number(cfg.freeMaxCustomClips) || 3;
      const proLimit = Number(cfg.proMaxCustomClips) || 30;
      const premiumLimit = Number(cfg.premiumMaxCustomClips) || 100;
      if (!isLoggedIn) {
        return {
          tier: 'guest',
          isGuest: true,
          isPro: false,
          currentCount: 0,
          maxLimit: 0,
          premiumLimit,
          proLimit,
          freeLimit,
          isReached: true,
          badgeText: '로그인 필요'
        };
      }
      const tier = this.getUserSubscriptionTier();
      const isPro = (tier === 'pro' || tier === 'premium');
      const maxLimit = tier === 'premium' ? premiumLimit : (tier === 'pro' ? proLimit : freeLimit);
      const hardCap = Math.max(premiumLimit, proLimit, freeLimit);
      if (Array.isArray(this.customInkClips) && cfg.enforceCustomClipLimit && this.customInkClips.length > hardCap) {
        this.customInkClips = this._normalizeAndCapCustomClips(this.customInkClips);
      }
      const totalCount = Array.isArray(this.customInkClips) ? this.customInkClips.length : 0;
      const isReached = Boolean(cfg.enforceCustomClipLimit && totalCount >= maxLimit);
      const shownUsed = totalCount > maxLimit ? `${maxLimit} / ${maxLimit} (${totalCount})` : `${totalCount} / ${maxLimit}`;
      return {
        tier,
        isGuest: false,
        isPro,
        currentCount: totalCount,
        maxLimit,
        premiumLimit,
        proLimit,
        freeLimit,
        isReached,
        badgeText: shownUsed
      };
    }

    initCustomInkClips() {
      this.customInkClips = [];
      this.customClipSlotNames = this._getDefaultCustomClipSlotNames();
      this.activeCustomClipSlot = 0;
      this.isInkClipsPinned = false;
      this._customClipSearchQuery = '';
      this._renamingClipSlotIdx = null;
      this._renamingCustomClipId = null;
      try {
        const savedSlot = parseInt(localStorage.getItem('graphly_active_clip_slot_v1'), 10);
        if (Number.isInteger(savedSlot) && savedSlot >= 0 && savedSlot <= 3) {
          this.activeCustomClipSlot = savedSlot;
        }
      } catch (_) { }
      this._loadCustomClipsFromStorage();

      if (!this._boundCustomClipsStorageSync && typeof window !== 'undefined') {
        this._boundCustomClipsStorageSync = true;
        window.addEventListener('storage', (ev) => {
          if (!ev || !ev.key) return;
          const k = String(ev.key);
          if (k === 'graphly_active_clip_slot_v1') {
            const nextSlot = parseInt(ev.newValue || '0', 10);
            if (Number.isInteger(nextSlot) && nextSlot >= 0 && nextSlot <= 3) {
              this.activeCustomClipSlot = nextSlot;
            }
            if (typeof this.isInkClipsPopoverOpen === 'function' && this.isInkClipsPopoverOpen()) {
              this.renderInkClipsPopover();
            }
            return;
          }
          if (k.startsWith('graphly_custom_clips_v1_') || k === 'graphly_active_session_user_v2') {
            this._syncCustomClipsFromLocalStorageLatest();
            if (typeof this.isInkClipsPopoverOpen === 'function' && this.isInkClipsPopoverOpen()) {
              this.renderInkClipsPopover();
            }
          }
        });
      }
    }

    _syncCustomClipsFromLocalStorageLatest() {
      if (this.isScreenAnnotateMode && typeof this._restoreActiveCloudUserSession === 'function') {
        try { this._restoreActiveCloudUserSession(); } catch (_) { }
      }
      try {
        const savedSlot = parseInt(localStorage.getItem('graphly_active_clip_slot_v1'), 10);
        if (Number.isInteger(savedSlot) && savedSlot >= 0 && savedSlot <= 3) {
          this.activeCustomClipSlot = savedSlot;
        }
      } catch (_) { }
      this._loadCustomClipsFromStorage();
    }

    _getCustomClipsStorageKey(uid = null) {
      const targetUid = uid || ((this.cloudUser && this.cloudUser.uid) ? this.cloudUser.uid : 'guest');
      return `graphly_custom_clips_v1_${targetUid}`;
    }

    _getCustomClipsMetaStorageKey(uid = null) {
      const targetUid = uid || ((this.cloudUser && this.cloudUser.uid) ? this.cloudUser.uid : 'guest');
      return `graphly_custom_clips_meta_v1_${targetUid}`;
    }

    _readCustomClipsLocalMeta(uid = null) {
      try {
        const raw = localStorage.getItem(this._getCustomClipsMetaStorageKey(uid));
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed && typeof parsed === 'object') {
            const updatedAt = Number(parsed.updatedAt) || 0;
            const unhydratedSeed = Boolean(parsed.unhydratedSeed);
            const hydratedOnce = Boolean(parsed.hydratedOnce || (updatedAt > 0 && !unhydratedSeed));
            return {
              updatedAt,
              dirtyOffline: Boolean(parsed.dirtyOffline),
              hydratedOnce,
              unhydratedSeed
            };
          }
        }
      } catch (_) { }
      return { updatedAt: 0, dirtyOffline: false, hydratedOnce: false, unhydratedSeed: false };
    }

    _writeCustomClipsLocalMeta(uid, meta) {
      if (!uid || uid === 'guest') return;
      const updatedAt = Number(meta && meta.updatedAt) || Date.now();
      const unhydratedSeed = Boolean(meta && meta.unhydratedSeed);
      const hydratedOnce = (meta && typeof meta.hydratedOnce === 'boolean')
        ? meta.hydratedOnce
        : !unhydratedSeed;
      try {
        localStorage.setItem(this._getCustomClipsMetaStorageKey(uid), JSON.stringify({
          updatedAt,
          dirtyOffline: Boolean(meta && meta.dirtyOffline),
          hydratedOnce,
          unhydratedSeed
        }));
      } catch (_) { }
    }

    _loadCustomClipsFromStorage() {
      if (!this.cloudUser || !this.cloudUser.uid) {
        this.customInkClips = [];
        this.customClipSlotNames = this._getDefaultCustomClipSlotNames();
        return;
      }
      try {
        const key = this._getCustomClipsStorageKey(this.cloudUser.uid);
        const raw = localStorage.getItem(key);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) {
            this.customInkClips = this._normalizeAndCapCustomClips(parsed);
            this.customClipSlotNames = this._getDefaultCustomClipSlotNames();
            return;
          }
          if (parsed && typeof parsed === 'object') {
            this.customClipSlotNames = this._normalizeCustomClipSlotNames(parsed.slotNames);
            this.customInkClips = this._normalizeAndCapCustomClips(parsed.clips);
            return;
          }
        }
      } catch (_) { }
      this.customInkClips = [];
      this.customClipSlotNames = this._getDefaultCustomClipSlotNames();
    }

    async _readCustomClipsDocStatus(docId) {
      if (typeof window !== 'undefined' && window.location && !/^https?:$/i.test(window.location.protocol)) {
        return { status: 'unsupported', data: null, slotNames: null, remoteUpdatedAtMs: 0, httpStatus: 0 };
      }
      let idToken = await this._getFirebaseIdTokenForRest(true);
      if (!idToken) {
        return { status: 'no_token', data: null, slotNames: null, remoteUpdatedAtMs: 0, httpStatus: 0 };
      }
      const url = `https://firestore.googleapis.com/v1/projects/${this._firebaseProjectId}/databases/(default)/documents/user_custom_clips/${encodeURIComponent(docId)}`;
      try {
        let res = await this._fetchFirestoreDocWithRetry(url, {
          headers: { Authorization: 'Bearer ' + idToken }
        });
        if (res && res.status === 401 && this._fbAuth && this._fbAuth.currentUser && typeof this._fbAuth.currentUser.getIdToken === 'function') {
          try {
            const refreshedToken = await this._fbAuth.currentUser.getIdToken(true);
            if (refreshedToken) {
              idToken = refreshedToken;
              res = await this._fetchFirestoreDocWithRetry(url, {
                headers: { Authorization: 'Bearer ' + idToken }
              }, 1);
            }
          } catch (_) { }
        }
        if (!res) return { status: 'error', data: null, slotNames: null, remoteUpdatedAtMs: 0, httpStatus: 0 };
        if (res.status === 404) return { status: 'not_found', data: null, slotNames: null, remoteUpdatedAtMs: 0, httpStatus: 404 };
        if (!res.ok) return { status: 'error', data: null, slotNames: null, remoteUpdatedAtMs: 0, httpStatus: res.status };

        const doc = await res.json();
        const remoteUpdatedAtMs = Number(doc && doc.fields && doc.fields.createdAt && doc.fields.createdAt.integerValue)
          || (doc && doc.updateTime ? Date.parse(doc.updateTime) : 0)
          || 0;
        const pInfo = await this._decodeFirestoreDocPayload(doc && doc.fields && doc.fields.jsonPayload);
        if (pInfo.ok && pInfo.utf8Text) {
          const parsed = JSON.parse(pInfo.utf8Text);
          if (Array.isArray(parsed)) {
            return { status: 'ok', data: parsed, slotNames: null, remoteUpdatedAtMs, httpStatus: 200 };
          }
          if (parsed && typeof parsed === 'object' && Array.isArray(parsed.clips)) {
            return {
              status: 'ok',
              data: parsed.clips,
              slotNames: Array.isArray(parsed.slotNames) ? parsed.slotNames : null,
              remoteUpdatedAtMs: Number(parsed.updatedAt) || remoteUpdatedAtMs,
              httpStatus: 200
            };
          }
        }
        return { status: 'error', data: null, slotNames: null, remoteUpdatedAtMs: 0, httpStatus: res.status };
      } catch (_) {
        return { status: 'error', data: null, slotNames: null, remoteUpdatedAtMs: 0, httpStatus: 0 };
      }
    }

    async _uploadCustomClipsToFirestoreNow(targetUid, clipsList, slotNames, editTimestampMs = Date.now()) {
      if (!targetUid || targetUid === 'guest') return false;
      if (!this._canSyncCustomGraphsToFirestore() || typeof this._firestoreRestWriteSingleDoc !== 'function') {
        return false;
      }
      if (!this.cloudUser || this.cloudUser.uid !== targetUid) return false;
      const seqAtUploadStart = this._customClipsLocalEditSeq || 0;
      const docId = `cc_user_${targetUid}`;
      const payloadObj = {
        version: 1,
        updatedAt: editTimestampMs,
        slotNames: this._normalizeCustomClipSlotNames(slotNames),
        clips: Array.isArray(clipsList) ? clipsList : []
      };
      const rawJson = JSON.stringify(payloadObj);
      const compressFn = (typeof this._compressJsonStringGzipBase64 === 'function')
        ? this._compressJsonStringGzipBase64.bind(this)
        : (async (s) => s);
      const finalizeUploadedMeta = () => {
        const stillSameSeq = (this._customClipsLocalEditSeq || 0) === seqAtUploadStart;
        const curMeta = this._readCustomClipsLocalMeta(targetUid);
        this._writeCustomClipsLocalMeta(targetUid, {
          updatedAt: stillSameSeq ? editTimestampMs : (curMeta.updatedAt || editTimestampMs),
          dirtyOffline: stillSameSeq ? false : Boolean(curMeta.dirtyOffline),
          hydratedOnce: true,
          unhydratedSeed: false
        });
        this._hydratedCustomClipsUid = targetUid;
      };
      try {
        const packed = await compressFn(rawJson);
        await this._firestoreRestWriteSingleDoc('user_custom_clips', docId, packed, { ownerUid: targetUid });
        finalizeUploadedMeta();
        return true;
      } catch (err) {
        const msg = String((err && err.message) || '');
        if (msg.includes('401') && this._fbAuth && this._fbAuth.currentUser && typeof this._fbAuth.currentUser.getIdToken === 'function') {
          try {
            await this._fbAuth.currentUser.getIdToken(true);
            if (this.cloudUser && this.cloudUser.uid === targetUid) {
              const packedRetry = await compressFn(rawJson);
              await this._firestoreRestWriteSingleDoc('user_custom_clips', docId, packedRetry, { ownerUid: targetUid });
              finalizeUploadedMeta();
              return true;
            }
          } catch (_) { }
        }
        return false;
      }
    }

    _saveCustomClipsToStorage() {
      if (!this.cloudUser || !this.cloudUser.uid) return;
      const targetUid = this.cloudUser.uid;
      this.customInkClips = this._normalizeAndCapCustomClips(this.customInkClips || []);
      this.customClipSlotNames = this._normalizeCustomClipSlotNames(this.customClipSlotNames);
      const prevMeta = this._readCustomClipsLocalMeta(targetUid);
      const isUnhydratedNewDevice = (this._hydratedCustomClipsUid !== targetUid && !prevMeta.hydratedOnce);
      const nowMs = Date.now();
      const snapshotObj = {
        version: 1,
        updatedAt: nowMs,
        slotNames: this.customClipSlotNames.slice(),
        clips: this.customInkClips.slice()
      };
      this._customClipsLocalEditSeq = (this._customClipsLocalEditSeq || 0) + 1;
      try {
        localStorage.setItem(this._getCustomClipsStorageKey(targetUid), JSON.stringify(snapshotObj));
      } catch (_) { }
      if (isUnhydratedNewDevice) {
        this._writeCustomClipsLocalMeta(targetUid, {
          updatedAt: nowMs,
          dirtyOffline: true,
          hydratedOnce: false,
          unhydratedSeed: true
        });
        if (this._canSyncCustomGraphsToFirestore()) {
          this.onCustomClipUserChanged();
        }
        return;
      }
      this._writeCustomClipsLocalMeta(targetUid, {
        updatedAt: nowMs,
        dirtyOffline: true,
        hydratedOnce: true,
        unhydratedSeed: false
      });
      if (this._canSyncCustomGraphsToFirestore() && typeof this._firestoreRestWriteSingleDoc === 'function') {
        this._uploadCustomClipsToFirestoreNow(targetUid, snapshotObj.clips, snapshotObj.slotNames, nowMs);
      }
    }

    async onCustomClipUserChanged() {
      const curUid = (this.cloudUser && this.cloudUser.uid) ? this.cloudUser.uid : 'guest';
      if (this._lastLoadedCustomClipsLocalUid !== curUid) {
        this._lastLoadedCustomClipsLocalUid = curUid;
        this._loadCustomClipsFromStorage();
      } else if (curUid === 'guest') {
        this.customInkClips = [];
        this.customClipSlotNames = this._getDefaultCustomClipSlotNames();
      }

      if (curUid === 'guest') {
        this._hydratedCustomClipsUid = null;
        this._inflightCustomClipsUid = null;
        if (typeof this.closeInkClipsPopover === 'function') this.closeInkClipsPopover();
        if (typeof this.renderInkClipsPopover === 'function') this.renderInkClipsPopover();
        return;
      }

      if (typeof this.renderInkClipsPopover === 'function') this.renderInkClipsPopover();

      const localMeta = this._readCustomClipsLocalMeta(curUid);
      if (this._hydratedCustomClipsUid === curUid && !localMeta.dirtyOffline) {
        return;
      }
      if (!this._canSyncCustomGraphsToFirestore()) {
        return;
      }
      if (this._inflightCustomClipsUid === curUid && this._inflightCustomClipsPromise) {
        return this._inflightCustomClipsPromise;
      }

      this._inflightCustomClipsUid = curUid;
      const startEditSeq = this._customClipsLocalEditSeq || 0;
      const syncPromise = (async () => {
        try {
          const normEmail = String((this.cloudUser && this.cloudUser.email) || '').trim().toLowerCase();
          const altProvider = (this.cloudUser && this.cloudUser.authProvider === 'google') ? 'email' : 'google';
          const siblingUid = (normEmail && normEmail.includes('@'))
            ? this._getCanonicalUidForEmail(normEmail, '', altProvider)
            : '';
          const hasSibling = Boolean(siblingUid && siblingUid !== curUid);

          const [priRes, sibRes] = await Promise.all([
            this._readCustomClipsDocStatus(`cc_user_${curUid}`),
            hasSibling
              ? this._readCustomClipsDocStatus(`cc_user_${siblingUid}`)
              : Promise.resolve({ status: 'not_found', data: null, slotNames: null, remoteUpdatedAtMs: 0, httpStatus: 404 })
          ]);
          if (!this.cloudUser || this.cloudUser.uid !== curUid) return;
          const postReadMeta = this._readCustomClipsLocalMeta(curUid);
          if ((this._customClipsLocalEditSeq || 0) !== startEditSeq && !postReadMeta.unhydratedSeed) return;

          if (priRes.status !== 'ok' && priRes.status !== 'not_found') {
            return;
          }

          const priOk = Boolean(priRes.status === 'ok' && Array.isArray(priRes.data));
          const sibOk = Boolean(hasSibling && sibRes.status === 'ok' && Array.isArray(sibRes.data));
          const latestMeta = this._readCustomClipsLocalMeta(curUid);

          if (priOk || sibOk) {
            const useSibling = Boolean(
              sibOk && (
                !priOk ||
                (sibRes.remoteUpdatedAtMs || 0) > (priRes.remoteUpdatedAtMs || 0)
              )
            );
            const bestRes = useSibling ? sibRes : priRes;

            if (latestMeta.unhydratedSeed) {
              const seedLocalClips = Array.isArray(this.customInkClips) ? this.customInkClips.slice() : [];
              const mergedSeedClips = this._normalizeAndCapCustomClips([
                ...bestRes.data,
                ...seedLocalClips
              ]);
              const defSlots = this._getDefaultCustomClipSlotNames();
              const localSlots = this._normalizeCustomClipSlotNames(this.customClipSlotNames);
              const remoteSlots = this._normalizeCustomClipSlotNames(bestRes.slotNames || defSlots);
              const mergedSlots = defSlots.map((defName, idx) => (
                localSlots[idx] !== defName ? localSlots[idx] : remoteSlots[idx]
              ));
              const mergeTs = Date.now();
              this.customInkClips = mergedSeedClips;
              this.customClipSlotNames = mergedSlots;
              this._hydratedCustomClipsUid = curUid;
              try {
                localStorage.setItem(this._getCustomClipsStorageKey(curUid), JSON.stringify({
                  version: 1,
                  updatedAt: mergeTs,
                  slotNames: this.customClipSlotNames,
                  clips: this.customInkClips
                }));
              } catch (_) { }
              this._writeCustomClipsLocalMeta(curUid, {
                updatedAt: mergeTs,
                dirtyOffline: true,
                hydratedOnce: true,
                unhydratedSeed: false
              });
              await this._uploadCustomClipsToFirestoreNow(
                curUid,
                this.customInkClips,
                this.customClipSlotNames,
                mergeTs
              );
              this._lastPersonalDataSyncAt = Date.now();
              if (typeof this.renderInkClipsPopover === 'function') this.renderInkClipsPopover();
              return;
            }

            if (latestMeta.dirtyOffline && latestMeta.updatedAt > (bestRes.remoteUpdatedAtMs || 0)) {
              await this._uploadCustomClipsToFirestoreNow(
                curUid,
                this.customInkClips || [],
                this.customClipSlotNames,
                latestMeta.updatedAt
              );
              this._lastPersonalDataSyncAt = Date.now();
              if (typeof this.renderInkClipsPopover === 'function') this.renderInkClipsPopover();
              return;
            }

            const nextList = this._normalizeAndCapCustomClips(bestRes.data);
            const nextSlots = this._normalizeCustomClipSlotNames(bestRes.slotNames || this.customClipSlotNames);
            const shouldUploadToPrimary = Boolean(
              useSibling && (
                !priOk ||
                JSON.stringify(this._normalizeAndCapCustomClips(priRes.data)) !== JSON.stringify(nextList)
              )
            );
            this.customInkClips = nextList;
            this.customClipSlotNames = nextSlots;
            try {
              localStorage.setItem(this._getCustomClipsStorageKey(curUid), JSON.stringify({
                version: 1,
                updatedAt: bestRes.remoteUpdatedAtMs || Date.now(),
                slotNames: this.customClipSlotNames,
                clips: this.customInkClips
              }));
            } catch (_) { }
            this._writeCustomClipsLocalMeta(curUid, {
              updatedAt: bestRes.remoteUpdatedAtMs || Date.now(),
              dirtyOffline: false,
              hydratedOnce: true,
              unhydratedSeed: false
            });
            this._hydratedCustomClipsUid = curUid;
            this._lastPersonalDataSyncAt = Date.now();
            if (shouldUploadToPrimary) {
              await this._uploadCustomClipsToFirestoreNow(
                curUid,
                this.customInkClips,
                this.customClipSlotNames,
                bestRes.remoteUpdatedAtMs || Date.now()
              );
            }
            if (typeof this.renderInkClipsPopover === 'function') this.renderInkClipsPopover();
            return;
          }

          if (hasSibling && sibRes.status !== 'not_found') {
            return;
          }

          this._hydratedCustomClipsUid = curUid;
          this._lastPersonalDataSyncAt = Date.now();
          if (Array.isArray(this.customInkClips) && this.customInkClips.length > 0) {
            await this._uploadCustomClipsToFirestoreNow(curUid, this.customInkClips, this.customClipSlotNames, Date.now());
          } else {
            this._writeCustomClipsLocalMeta(curUid, {
              updatedAt: Date.now(),
              dirtyOffline: false,
              hydratedOnce: true,
              unhydratedSeed: false
            });
          }
          if (typeof this.renderInkClipsPopover === 'function') this.renderInkClipsPopover();
        } catch (_) {
        } finally {
          if (this._inflightCustomClipsUid === curUid) {
            this._inflightCustomClipsUid = null;
            this._inflightCustomClipsPromise = null;
          }
        }
      })();
      this._inflightCustomClipsPromise = syncPromise;
      return syncPromise;
    }

    _buildSmartCustomGraphName() {
      if (!this.graphs || this.graphs.length === 0) return '나만의 그래프';
      const shortTypeNames = {
        '1st_linear': '일차',
        '2nd_quadratic': '이차',
        '3rd_monotonic': '삼차단조',
        '3rd_basic_cubic': '삼차기본',
        '3rd_normal': '삼차',
        '3rd_inflection': '삼차변곡',
        '4th_basic_bowl': '사차기본',
        '4th_skew': '사차비대칭U',
        '4th_symmetric': '사차W',
        '4th_asymmetric': '비대칭사차',
        '4th_inflection': '사차변곡',
        'exp_basic': '지수',
        'log_basic': '로그',
        'rational_basic': '유리',
        'sqrt_basic': '무리',
        'sin_1period': 'sin',
        'cos_1period': 'cos',
        'tan_1period': 'tan',
        'killer_exp_linear': 'x·eˣ',
        'killer_exp_quad': 'x²·eˣ',
        'killer_log_frac': 'lnx/x',
        'killer_frac_odd': 'x/(x²+1)',
        'geom_circle': '원',
        'geom_triangle': '삼각형',
        'geom_quad': '사각형',
        'general_expr': '수식'
      };
      const names = this.graphs.slice(0, 3).map(g => {
        const base = shortTypeNames[g.type] || (this.meta[g.type] && this.meta[g.type].name) || '함수';
        return g.isAbsolute ? `|${base}|` : base;
      });
      const joined = names.join('+') + (this.graphs.length > 3 ? ` 외` : '');
      if (this.usePiecewise && this.isPiecewisePeriodic) {
        const isStep = Math.abs(this.periodicStepY || 0) > 1e-3;
        return `${isStep ? '계단주기' : '주기반복'} (${joined})`;
      }
      if (this.usePiecewise && this.piecewiseBoundaries && this.piecewiseBoundaries.length > 0) {
        return `구간분할 (${joined})`;
      }
      return joined;
    }

    _buildSmartCustomGraphBadge() {
      const parts = [];
      const gCount = (this.graphs || []).length;
      if (this.usePiecewise && this.isPiecewisePeriodic && this.piecewiseBoundaries && this.piecewiseBoundaries.length >= 2) {
        const T = Math.round((this.piecewiseBoundaries[this.piecewiseBoundaries.length - 1] - this.piecewiseBoundaries[0]) * 100) / 100;
        const q = Math.round((this.periodicStepY || 0) * 100) / 100;
        parts.push(Math.abs(q) > 1e-3 ? `주기 T=${T}·계단 q=${q > 0 ? '+' : ''}${q}` : `주기 T=${T}`);
      } else if (this.usePiecewise && this.piecewiseBoundaries && this.piecewiseBoundaries.length > 0) {
        parts.push(`${this.piecewiseBoundaries.length + 1}구간 분할`);
      }
      parts.push(`함수 ${gCount}개`);
      if ((this.graphs || []).some(g => g && g.isAbsolute)) {
        parts.push('|f(x)|');
      }
      if (this.dropLines && this.dropLines.length > 0) {
        parts.push(`수선 ${this.dropLines.length}`);
      }
      return parts.join(' · ');
    }

    _generateCustomGraphSvgThumb() {
      const W = 44;
      const H = 30;
      const xMin = -4.8;
      const xMax = 4.8;
      const steps = 48;
      const allY = [];
      const polylines = [];

      const evalPiecewiseAtX = (xVal) => {
        const boundaries = this.piecewiseBoundaries || [];
        const n = boundaries.length;
        if (n === 0 || !this.graphs || this.graphs.length === 0) return null;
        let evalX = xVal;
        let yOffset = 0;
        let rIdx = 0;
        if (this.isPiecewisePeriodic && n >= 2) {
          const b0 = boundaries[0];
          const bLast = boundaries[n - 1];
          const T = bLast - b0;
          if (T > 1e-4) {
            const k = Math.floor((xVal - b0) / T);
            evalX = xVal - k * T;
            if (evalX >= bLast - 1e-6) evalX = b0;
            if (evalX < b0) evalX = b0;
            yOffset = k * (this.periodicStepY || 0);
          }
          rIdx = 1;
          for (let i = 1; i < n - 1; i++) {
            if (evalX >= boundaries[i]) rIdx = i + 1;
          }
        } else {
          rIdx = 0;
          for (let i = 0; i < n; i++) {
            if (xVal >= boundaries[i]) rIdx = i + 1;
          }
        }
        const gIdx = (this.piecewiseFuncMap && this.piecewiseFuncMap[rIdx] !== undefined)
          ? this.piecewiseFuncMap[rIdx]
          : (rIdx % this.graphs.length);
        if (gIdx < 0 || !this.graphs[gIdx]) return null;
        const g = this.graphs[gIdx];
        const y = this.engine.evaluatePipeline(g, evalX) + yOffset;
        if (isNaN(y) || !isFinite(y) || Math.abs(y) > 80) return null;
        return { y, color: g.color || '#00d2d3', rIdx };
      };

      if (this.usePiecewise && this.piecewiseBoundaries && this.piecewiseBoundaries.length > 0) {
        let curPts = [];
        let prevRIdx = null;
        let curColor = '#00d2d3';
        for (let i = 0; i <= steps; i++) {
          const x = xMin + (xMax - xMin) * (i / steps);
          const res = evalPiecewiseAtX(x);
          if (!res) {
            if (curPts.length >= 2) polylines.push({ pts: curPts, color: curColor });
            curPts = [];
            prevRIdx = null;
            continue;
          }
          allY.push(res.y);
          if (prevRIdx !== null && res.rIdx !== prevRIdx) {
            if (curPts.length >= 2) polylines.push({ pts: curPts, color: curColor });
            curPts = [];
          }
          curColor = res.color;
          prevRIdx = res.rIdx;
          curPts.push({ x, y: res.y });
        }
        if (curPts.length >= 2) polylines.push({ pts: curPts, color: curColor });
      }

      (this.graphs || []).forEach(g => {
        if (!g) return;
        if (this.usePiecewise && this.piecewiseBoundaries && this.piecewiseBoundaries.length > 0 && !g.isIndependent && !g.isTransposedYX) {
          return;
        }
        const color = g.color || '#00d2d3';
        if (g.type === 'geom_circle') {
          if (Array.isArray(g.handles) && g.handles.length >= 2) {
            const cPos = this.engine.getHandleWorldPos(g, g.handles[0]);
            const rPos = this.engine.getHandleWorldPos(g, g.handles[1]);
            const rad = Math.hypot(rPos.x - cPos.x, rPos.y - cPos.y);
            if (rad > 1e-4) {
              const cPts = [];
              for (let k = 0; k <= 32; k++) {
                const ang = (k / 32) * Math.PI * 2;
                const px = cPos.x + rad * Math.cos(ang);
                const py = cPos.y + rad * Math.sin(ang);
                allY.push(py);
                cPts.push({ x: px, y: py });
              }
              polylines.push({ pts: cPts, color });
            }
          }
          return;
        }
        if (g.type === 'geom_triangle' || g.type === 'geom_quad') {
          if (Array.isArray(g.handles) && g.handles.length >= 2) {
            const pts = g.handles.map(h => this.engine.getHandleWorldPos(g, h));
            pts.forEach(p => allY.push(p.y));
            polylines.push({ pts: [...pts, pts[0]], color });
          }
          return;
        }
        if (g.type === '1st_linear' && Array.isArray(g.handles) && g.handles.length >= 2 && Math.abs(g.handles[1].x - g.handles[0].x) < 1e-4) {
          const lineConst = this.engine.baseXToWorldX(g, g.handles[0].x);
          if (g.isTransposedYX) {
            allY.push(lineConst);
            polylines.push({ pts: [{ x: xMin, y: lineConst }, { x: xMax, y: lineConst }], color });
          } else {
            polylines.push({ pts: [{ x: lineConst, y: -3 }, { x: lineConst, y: 3 }], color });
          }
          return;
        }
        let curPts = [];
        if (g.isTransposedYX) {
          const ySampleMin = -4.5;
          const ySampleMax = 4.5;
          for (let i = 0; i <= steps; i++) {
            const y = ySampleMin + (ySampleMax - ySampleMin) * (i / steps);
            const x = this.engine.evaluatePipeline(g, y);
            if (isNaN(x) || !isFinite(x) || Math.abs(x) > 80 || x < xMin - 2 || x > xMax + 2) {
              if (curPts.length >= 2) polylines.push({ pts: curPts, color });
              curPts = [];
              continue;
            }
            allY.push(y);
            curPts.push({ x, y });
          }
        } else {
          for (let i = 0; i <= steps; i++) {
            const x = xMin + (xMax - xMin) * (i / steps);
            const y = this.engine.evaluatePipeline(g, x);
            if (isNaN(y) || !isFinite(y) || Math.abs(y) > 80) {
              if (curPts.length >= 2) polylines.push({ pts: curPts, color });
              curPts = [];
              continue;
            }
            allY.push(y);
            curPts.push({ x, y });
          }
        }
        if (curPts.length >= 2) polylines.push({ pts: curPts, color });
      });

      let yMin = allY.length ? Math.min(...allY, -1.5) : -3;
      let yMax = allY.length ? Math.max(...allY, 1.5) : 3;
      if (yMax - yMin < 2.0) {
        const mid = (yMax + yMin) / 2;
        yMin = mid - 1.5;
        yMax = mid + 1.5;
      }

      const toSvgX = (x) => (3 + ((x - xMin) / (xMax - xMin)) * (W - 6)).toFixed(1);
      const toSvgY = (y) => (H - 3 - ((y - yMin) / (yMax - yMin)) * (H - 6)).toFixed(1);

      let boundaryLinesSvg = '';
      if (this.usePiecewise && Array.isArray(this.piecewiseBoundaries)) {
        this.piecewiseBoundaries.forEach(bx => {
          if (bx >= xMin && bx <= xMax) {
            const sx = toSvgX(bx);
            boundaryLinesSvg += `<line x1="${sx}" y1="2" x2="${sx}" y2="${H - 2}" stroke="#a29bfe" stroke-width="0.9" stroke-dasharray="2,2" opacity="0.75"/>`;
          }
        });
      }

      const pathsSvg = polylines.map(pl => {
        const d = pl.pts.map((p, idx) => `${idx === 0 ? 'M' : 'L'}${toSvgX(p.x)},${toSvgY(p.y)}`).join(' ');
        return `<path d="${d}" fill="none" stroke="${pl.color}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>`;
      }).join('');

      const zeroY = toSvgY(0);
      const zeroX = toSvgX(0);
      const xAxisLine = (this.showXAxis !== false)
        ? `<line x1="2" y1="${zeroY}" x2="${W - 2}" y2="${zeroY}" stroke="currentColor" stroke-width="0.6" opacity="0.28"/>`
        : '';
      const yAxisLine = (this.showYAxis !== false)
        ? `<line x1="${zeroX}" y1="2" x2="${zeroX}" y2="${H - 2}" stroke="currentColor" stroke-width="0.6" opacity="0.28"/>`
        : '';
      const axesSvg = `${xAxisLine}${yAxisLine}`;

      return `<svg width="42" height="28" viewBox="0 0 ${W} ${H}" fill="none">${axesSvg}${boundaryLinesSvg}${pathsSvg}</svg>`;
    }

    saveCurrentGraphToCustomPresets(customName = '') {
      if (!this.cloudUser || !this.cloudUser.uid) {
        this.promptCloudLoginForLibrary('🔒 내 그래프 등록은 로그인 후 이용할 수 있습니다.');
        return null;
      }
      if (typeof this._commitActiveGraphInlineEditors === 'function') {
        this._commitActiveGraphInlineEditors();
      }

      let pipTargetForPreset = null;
      if (this.isGraphCovered) {
        if (typeof this._getTargetPipGraphCardForAxisOrPreset === 'function') {
          pipTargetForPreset = this._getTargetPipGraphCardForAxisOrPreset();
        }
        if (!pipTargetForPreset || !pipTargetForPreset.snap || !Array.isArray(pipTargetForPreset.snap.graphs) || pipTargetForPreset.snap.graphs.length === 0) {
          this.showToast('⚠️ 먼저 캔버스에 등록할 그래프를 그려주세요!');
          return null;
        }
      } else if (!this.graphs || this.graphs.length === 0) {
        this.showToast('⚠️ 먼저 캔버스에 등록할 그래프를 그려주세요!');
        return null;
      }

      // 👑 등급별(Free: 3개 / Pro: 30개 / Premium: 100개) 개수 제한 체크
      const quota = this.getCustomGraphQuotaStatus();
      if (quota.isReached) {
        if (quota.tier === 'premium') {
          this.showToast(`⚠️ 내 그래프는 최대 ${quota.maxLimit}개까지 저장할 수 있습니다. 기존 항목을 정리한 뒤 등록해 주세요.`);
        } else if (quota.tier === 'pro') {
          this.showToast(`💎 Pro 플랜은 내 그래프를 최대 ${quota.maxLimit}개까지 등록할 수 있습니다. (Premium 최대 ${quota.premiumLimit}개)`, { important: true });
          if (typeof this.openProPricingModal === 'function') {
            this.openProPricingModal('premium');
          }
        } else {
          this.showToast(`👑 무료 플랜은 내 그래프를 최대 ${quota.maxLimit}개까지 등록할 수 있습니다. (Pro ${quota.proLimit}개 · Premium ${quota.premiumLimit}개)`, { important: true });
          if (typeof this.openProPricingModal === 'function') {
            this.openProPricingModal('pro');
          }
        }
        return null;
      }

      let cleanName = '';
      let badge = '';
      let svgThumb = '';
      let rawSnapObj = null;

      if (pipTargetForPreset && typeof this._withPipCardGraphState === 'function') {
        const cardW = pipTargetForPreset.snap._pipCardW || 430;
        const cardH = pipTargetForPreset.snap._pipCardH || 353;
        this._withPipCardGraphState(pipTargetForPreset.snap, cardW, cardH, () => {
          cleanName = (customName && String(customName).trim())
            ? String(customName).trim()
            : this._buildSmartCustomGraphName();
          badge = this._buildSmartCustomGraphBadge();
          svgThumb = this._generateCustomGraphSvgThumb();
          rawSnapObj = JSON.parse(this.getPureGraphSnapshot());
          const centerM = (typeof this.screenToMath === 'function')
            ? this.screenToMath(cardW / 2, cardH / 2)
            : { x: 0, y: 0 };
          rawSnapObj._presetCenterMathX = Number.isFinite(centerM.x) ? Number(centerM.x.toFixed(6)) : 0;
          rawSnapObj._presetCenterMathY = Number.isFinite(centerM.y) ? Number(centerM.y.toFixed(6)) : 0;
          rawSnapObj._presetSavedFromPip = true;
        });
      } else {
        cleanName = (customName && String(customName).trim())
          ? String(customName).trim()
          : this._buildSmartCustomGraphName();
        badge = this._buildSmartCustomGraphBadge();
        svgThumb = this._generateCustomGraphSvgThumb();
        rawSnapObj = JSON.parse(this.getPureGraphSnapshot());
        if (typeof this._resolveFullscreenFocusMathCenter === 'function') {
          const focusInfo = this._resolveFullscreenFocusMathCenter();
          if (focusInfo) {
            rawSnapObj._presetCenterMathX = Number.isFinite(focusInfo.fullCenterMathX) ? Number(focusInfo.fullCenterMathX.toFixed(6)) : 0;
            rawSnapObj._presetCenterMathY = Number.isFinite(focusInfo.fullCenterMathY) ? Number(focusInfo.fullCenterMathY.toFixed(6)) : 0;
            rawSnapObj._presetFullUnitScale = Number.isFinite(focusInfo.fullUnitScale) ? Number(focusInfo.fullUnitScale.toFixed(6)) : 0;
          }
        }
        rawSnapObj._presetSavedFromPip = false;
      }
      rawSnapObj.graphInkStrokes = [];

      const newItem = {
        id: 'cg_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6),
        name: cleanName,
        badge: badge,
        svgThumb: svgThumb,
        createdAt: Date.now(),
        snapshot: JSON.stringify(rawSnapObj)
      };

      if (!Array.isArray(this.customGraphPresets)) {
        this.customGraphPresets = [];
      }
      this.customGraphPresets.push(newItem);
      this._customGraphSearchQuery = '';
      this._saveCustomGraphsToStorage();

      this._currentCat = '⭐ 내 그래프';
      this.renderFuncList();
      setTimeout(() => {
        const scrollEl = document.querySelector('#funcGrid .custom-graph-scroll-list');
        if (scrollEl) {
          scrollEl.scrollTop = scrollEl.scrollHeight;
        }
      }, 10);
      const savedIdx = this.customGraphPresets.findIndex(it => it && it.id === newItem.id);
      if (savedIdx === -1) {
        this.showToast('ℹ️ 이미 동일한 구성의 내 그래프 프리셋이 등록되어 있습니다.');
        return this.customGraphPresets[this.customGraphPresets.length - 1] || null;
      }
      const assignedCode = 71 + savedIdx;
      this.showToast(`⭐ [${assignedCode}] ${newItem.name} 프리셋이 등록되었습니다!`);
      return newItem;
    }

    loadCustomGraphPreset(presetId) {
      if (!this.cloudUser || !this.cloudUser.uid) {
        this.promptCloudLoginForLibrary('🔒 내 그래프는 로그인 후 이용할 수 있습니다.');
        return false;
      }
      if (!Array.isArray(this.customGraphPresets)) return false;
      const idx = this.customGraphPresets.findIndex(it => it && it.id === presetId);
      if (idx === -1) return false;
      const item = this.customGraphPresets[idx];
      if (!item || !item.snapshot) return false;

      const cfg = this.getSubscriptionQuotaConfig();
      const quota = this.getCustomGraphQuotaStatus();
      if (cfg.enforceCustomGraphLimit && idx >= quota.maxLimit) {
        if (quota.tier === 'pro') {
          this.showToast(`🔒 Pro 플랜은 기본 ${quota.maxLimit}개까지 사용할 수 있습니다. Premium 업그레이드 시 보관된 프리셋이 해제됩니다.`);
          if (typeof this.openProPricingModal === 'function') {
            this.openProPricingModal('premium');
          }
        } else {
          this.showToast(`🔒 무료 플랜은 기본 ${quota.maxLimit}개까지 사용할 수 있습니다. 이용권 업그레이드 시 보관된 프리셋이 해제됩니다.`);
          if (typeof this.openProPricingModal === 'function') {
            this.openProPricingModal('pro');
          }
        }
        return false;
      }

      if (typeof this._commitActiveGraphInlineEditors === 'function') {
        this._commitActiveGraphInlineEditors();
      }
      if (this.isGraphCovered) {
        return this.loadCustomPresetToPipCardInBoardMode(item);
      }
      if (this._graphSessionArchived || this.pdfPageBoardData) {
        this.enterGraphModeFromBoard();
      }
      if (!this.showAxes) {
        this.showAxes = true;
        this.updateAxesUI();
      }

      this.pushHistoryState();
      this.applyPureGraphSnapshot(item.snapshot);
      this.targetZoom = this.zoomLevel;
      this._isZoomAnimating = false;
      try {
        const snapMeta = typeof item.snapshot === 'string' ? JSON.parse(item.snapshot) : item.snapshot;
        if (snapMeta && typeof snapMeta === 'object') {
          if (typeof this._syncCanvasMetricsIfStale === 'function') this._syncCanvasMetricsIfStale();
          const sw = Math.max(160, this.screenWidth || window.innerWidth || 1440);
          const sh = Math.max(120, this.screenHeight || window.innerHeight || 900);
          const curZoom = Math.max(0.15, Math.min(3.5, Number(this.zoomLevel) || 1.0));
          if (snapMeta._presetSavedFromPip) {
            const hasTrig = Array.isArray(this.graphs) && this.graphs.some(g => g && ["sin_1period", "cos_1period", "tan_1period"].includes(g.type));
            if (this.pdfPageBoardData) {
              this.xSpan = 11.5;
              this.ySpan = this.pdfPageBoardData.baseYSpan || 8.4;
            } else if (hasTrig) {
              this.xSpan = 20.0;
              this.ySpan = 5.5;
            } else {
              this.xSpan = 8.5;
              this.ySpan = 6.0;
            }
            const fullUnitScale = (sh / 2) / Math.max(0.05, this.ySpan / curZoom);
            const fullScaleX = this.lockAspect ? fullUnitScale : ((sw / 2) / Math.max(0.05, this.xSpan / curZoom));
            const cxMath = (typeof snapMeta._presetCenterMathX === 'number' && Number.isFinite(snapMeta._presetCenterMathX)) ? snapMeta._presetCenterMathX : 0;
            const cyMath = (typeof snapMeta._presetCenterMathY === 'number' && Number.isFinite(snapMeta._presetCenterMathY)) ? snapMeta._presetCenterMathY : 0;
            this.panX = -cxMath * fullScaleX;
            this.panY = cyMath * fullUnitScale;
          } else if (typeof snapMeta._presetFullUnitScale === 'number' && snapMeta._presetFullUnitScale > 1e-4) {
            const curFullUnitScale = (sh / 2) / Math.max(0.05, (Number(this.ySpan) || 6.0) / curZoom);
            const ratio = curFullUnitScale / snapMeta._presetFullUnitScale;
            if (Number.isFinite(ratio) && Math.abs(ratio - 1.0) > 1e-3) {
              this.panX = (this.panX || 0) * ratio;
              this.panY = (this.panY || 0) * ratio;
            }
          }
        }
      } catch (_) { }
      if (this.graphColorMode === 'fixed' && this.fixedGraphColor && Array.isArray(this.graphs)) {
        this.graphs.forEach(g => { if (g) g.color = this.fixedGraphColor; });
        this.syncControls();
        this.renderLayerList();
      }
      if (typeof this.syncPeriodicUI === 'function') {
        this.syncPeriodicUI();
      }
      this.updatePwDescBadge();
      this.updateIntersections();

      if (this.isInkMode && this.activeInkTool !== 'select') {
        this.setActiveInkTool('select');
      }
      if (
        typeof this.closeDrawer === 'function' &&
        !this.isDrawerCollapsed &&
        this.activeDrawerPanel !== 'panelPresets' &&
        this.activeDrawerPanel !== 'panelPiecewise' &&
        this.activeDrawerPanel !== 'panelToolkit' &&
        this.activeDrawerPanel !== 'panelStyle' &&
        this.activeDrawerPanel !== 'panelSettings'
      ) {
        this.closeDrawer();
      }

      this.render();
      this.showToast(`⭐ [${item.name}] 그래프를 불러왔습니다.`);
      return true;
    }

    deleteCustomGraphPreset(presetId) {
      if (!Array.isArray(this.customGraphPresets)) return false;
      const idx = this.customGraphPresets.findIndex(it => it && it.id === presetId);
      if (idx === -1) return false;
      const removed = this.customGraphPresets.splice(idx, 1)[0];
      this._saveCustomGraphsToStorage();
      this.renderFuncList();
      this.showToast(`🗑️ [${removed ? removed.name : '그래프'}] 항목을 삭제했습니다.`);
      return true;
    }

    renameCustomGraphPreset(presetId, newName) {
      if (!Array.isArray(this.customGraphPresets)) return false;
      const item = this.customGraphPresets.find(it => it && it.id === presetId);
      if (!item) return false;
      const trimmed = String(newName || '').trim();
      if (trimmed) {
        item.name = trimmed;
        this._saveCustomGraphsToStorage();
        this.showToast(`✏️ [${trimmed}] 이름으로 변경되었습니다.`);
      }
      this._renamingCustomGraphId = null;
      this.renderFuncList();
      return true;
    }

    _matchesCustomGraphSearchQuery(item, rawQuery) {
      const q = String(rawQuery || '').trim();
      if (!q) return true;
      const dispName = (item && item.name) ? item.name : '나만의 그래프';
      const dispBadge = String((item && item.badge) ? item.badge : '커스텀 그래프').replace(/(?:🔁|✂️)\s*/g, '');
      const haystack = `${dispName} ${dispBadge}`;
      if (typeof this.matchesSmartKoreanSearch === 'function') {
        return this.matchesSmartKoreanSearch(haystack, q);
      }
      const hayLower = haystack.toLowerCase();
      const tokens = q.toLowerCase().split(/\s+/).filter(Boolean);
      for (let i = 0; i < tokens.length; i++) {
        if (!hayLower.includes(tokens[i])) return false;
      }
      return true;
    }

    _populateCustomGraphScrollList(scrollList) {
      if (!scrollList) return;
      scrollList.innerHTML = '';

      const lockSvg12 = `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>`;
      const editSvg12 = `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/></svg>`;
      const closeSvg12 = `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>`;

      if (!this.cloudUser || !this.cloudUser.uid) {
        scrollList.style.flex = '';
        this._customGraphUnlockedScrollH = 0;
        const guestCard = document.createElement('div');
        guestCard.className = 'custom-graph-guest-notice';
        guestCard.innerHTML = `
        <div class="custom-graph-guest-title">${lockSvg12}<span>로그인 후 내 그래프를 저장할 수 있습니다</span></div>
        <div class="custom-graph-guest-desc">자주 쓰는 그래프 구성을 저장하고 모든 기기에서 불러오세요.</div>
      `;
        guestCard.onclick = (ev) => {
          ev.stopPropagation();
          this.promptCloudLoginForLibrary('🔑 내 그래프는 로그인 후 이용할 수 있습니다.');
        };
        scrollList.appendChild(guestCard);
        return;
      }

      if (!Array.isArray(this.customGraphPresets) || this.customGraphPresets.length === 0) {
        scrollList.style.flex = '';
        this._customGraphUnlockedScrollH = 0;
        const emptyEl = document.createElement('div');
        emptyEl.className = 'custom-graph-empty is-initial-empty';
        emptyEl.innerHTML = `
          <div class="custom-graph-empty-title">저장된 그래프가 없습니다</div>
          <div class="custom-graph-empty-desc">자주 쓰는 그래프 구성을 저장해 두고 바로 불러올 수 있습니다.</div>
        `;
        scrollList.appendChild(emptyEl);
        return;
      }

      const cfg = this.getSubscriptionQuotaConfig();
      const quota = this.getCustomGraphQuotaStatus();
      const rawQuery = String(this._customGraphSearchQuery || '').trim();
      if (rawQuery && this._customGraphUnlockedScrollH > 0) {
        scrollList.style.flex = `0 1 ${this._customGraphUnlockedScrollH}px`;
      } else {
        scrollList.style.flex = '';
      }
      const escapeHtml = (str) => String(str || '').replace(/[&<>"']/g, (ch) => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
      }[ch]));

      let renderedCount = 0;

      this.customGraphPresets.forEach((item, idx) => {
        if (!item) return;
        if (rawQuery && !this._matchesCustomGraphSearchQuery(item, rawQuery)) {
          return;
        }
        renderedCount++;

        const isLockedForTier = Boolean(cfg.enforceCustomGraphLimit && idx >= quota.maxLimit);
        const card = document.createElement('div');
        card.className = isLockedForTier ? 'custom-graph-card is-pro-locked' : 'custom-graph-card';
        card.setAttribute('data-custom-graph-id', item.id);
        card.dataset.customPresetId = item.id;

        const isRenaming = (this._renamingCustomGraphId === item.id);
        if (isRenaming) {
          card.innerHTML = `
          <div class="custom-graph-rename-row">
            <input type="text" class="custom-graph-rename-input" value="${escapeHtml(item.name || '')}" />
            <button type="button" class="custom-graph-act-btn save" title="저장">확인</button>
          </div>
        `;
          const inp = card.querySelector('.custom-graph-rename-input');
          const btnSave = card.querySelector('.custom-graph-act-btn.save');
          if (inp) {
            inp.onclick = (ev) => ev.stopPropagation();
            inp.onkeydown = (ev) => {
              ev.stopPropagation();
              if (ev.key === 'Enter') {
                this.renameCustomGraphPreset(item.id, inp.value);
              } else if (ev.key === 'Escape') {
                this._renamingCustomGraphId = null;
                this.renderFuncList();
              }
            };
            setTimeout(() => { inp.focus(); inp.select(); }, 20);
          }
          if (btnSave) {
            btnSave.onclick = (ev) => {
              ev.stopPropagation();
              this.renameCustomGraphPreset(item.id, inp ? inp.value : item.name);
            };
          }
          scrollList.appendChild(card);
          return;
        }

        const safeTitle = escapeHtml(item.name || '나만의 그래프');
        const cleanedBadgeRaw = String(item.badge || '커스텀 그래프').replace(/(?:🔁|✂️)\s*/g, '');
        const safeBadge = escapeHtml(cleanedBadgeRaw);
        const safeSvgThumb = this._sanitizeCustomGraphSvgThumb(item.svgThumb);
        const lockTitle = quota.tier === 'pro' ? 'Premium 전용 보관 프리셋' : '상위 플랜 전용 보관 프리셋';
        const lockBadgeHtml = isLockedForTier ? `<span class="custom-graph-lock-tag" title="${lockTitle}">${lockSvg12}</span>` : '';

        card.innerHTML = `
        <div class="custom-graph-card-left">
          <div class="custom-graph-thumb-box">${safeSvgThumb}</div>
          <div class="custom-graph-info">
            <div class="custom-graph-title">${lockBadgeHtml}<span>${safeTitle}</span></div>
            <div class="custom-graph-meta">${safeBadge}</div>
          </div>
        </div>
        <div class="custom-graph-actions">
          <button type="button" class="custom-graph-act-btn edit" title="이름 변경">${editSvg12}</button>
          <button type="button" class="custom-graph-act-btn del" title="삭제">${closeSvg12}</button>
        </div>
      `;

        card.onclick = () => {
          this.loadCustomGraphPreset(item.id);
        };

        const btnEdit = card.querySelector('.custom-graph-act-btn.edit');
        if (btnEdit) {
          btnEdit.onclick = (ev) => {
            ev.stopPropagation();
            this._renamingCustomGraphId = item.id;
            this.renderFuncList();
          };
        }

        const btnDel = card.querySelector('.custom-graph-act-btn.del');
        if (btnDel) {
          btnDel.onclick = (ev) => {
            ev.stopPropagation();
            this.deleteCustomGraphPreset(item.id);
          };
        }

        scrollList.appendChild(card);
      });

      if (renderedCount === 0 && rawQuery) {
        const emptyEl = document.createElement('div');
        emptyEl.className = 'custom-graph-empty';
        emptyEl.textContent = '일치하는 프리셋이 없습니다.';
        scrollList.appendChild(emptyEl);
      }

      if (!rawQuery) {
        const recordNaturalHeight = () => {
          if (String(this._customGraphSearchQuery || '').trim()) return;
          if (!scrollList.isConnected) return;
          const h = scrollList.offsetHeight;
          if (h > 0) {
            this._customGraphUnlockedScrollH = h;
          }
        };
        recordNaturalHeight();
        if (typeof requestAnimationFrame === 'function') {
          requestAnimationFrame(recordNaturalHeight);
        }
      }
    }

    renderCustomGraphPresetList(gridEl) {
      const grid = gridEl || document.getElementById('funcGrid');
      if (!grid) return;
      grid.innerHTML = '';

      const quota = this.getCustomGraphQuotaStatus();
      const cleanQuotaText = String(quota.badgeText || '').replace(/^(?:🔒|💎|👑)\s*/u, '');
      const quotaLockIcon = quota.isGuest
        ? `<svg width="10.5" height="10.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="margin-right:3px;vertical-align:-1px;" aria-hidden="true"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>`
        : '';

      const headerEl = document.createElement('div');
      headerEl.className = 'func-cat-header func-preset-header';
      headerEl.innerHTML = `
      <span class="func-cat-title"><span>내 보관함</span></span>
      <span class="custom-graph-quota-badge">${quotaLockIcon}${cleanQuotaText}</span>
    `;
      grid.appendChild(headerEl);

      // 1번 고정 영역: [+ 현재 그래프 등록] + 초슬림 실시간 검색창
      const regWrap = document.createElement('div');
      regWrap.className = 'custom-graph-register-wrap';

      const btnAdd = document.createElement('button');
      btnAdd.type = 'button';
      btnAdd.id = 'btnRegisterCurrentGraph';
      btnAdd.className = 'custom-graph-add-btn';
      btnAdd.innerHTML = `
      <span class="custom-graph-add-left"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg><span>현재 그래프 등록</span></span>
    `;
      btnAdd.onclick = (e) => {
        e.stopPropagation();
        this.saveCurrentGraphToCustomPresets();
      };
      regWrap.appendChild(btnAdd);

      const searchBox = document.createElement('div');
      searchBox.className = 'custom-graph-search-box';
      searchBox.innerHTML = `
      <span class="custom-graph-search-icon" aria-hidden="true">
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <circle cx="11" cy="11" r="7.5"></circle>
          <line x1="20.5" y1="20.5" x2="16.4" y2="16.4"></line>
        </svg>
      </span>
      <input type="text" id="inputCustomGraphSearch" class="custom-graph-search-input"
        placeholder="저장된 그래프 검색" autocomplete="off" spellcheck="false" />
      <button type="button" id="btnClearCustomGraphSearch" class="custom-graph-search-clear" title="검색어 지우기" style="display: none;">✕</button>
    `;
      regWrap.appendChild(searchBox);
      grid.appendChild(regWrap);

      const scrollList = document.createElement('div');
      scrollList.className = 'custom-graph-scroll-list';
      grid.appendChild(scrollList);

      const inpSearch = searchBox.querySelector('#inputCustomGraphSearch');
      const btnClearSearch = searchBox.querySelector('#btnClearCustomGraphSearch');
      const curQuery = String(this._customGraphSearchQuery || '');
      if (inpSearch) {
        inpSearch.value = curQuery;
        if (btnClearSearch) {
          btnClearSearch.style.display = curQuery.length > 0 ? 'inline-flex' : 'none';
        }
        inpSearch.onclick = (ev) => ev.stopPropagation();
        inpSearch.onpointerdown = (ev) => ev.stopPropagation();
        inpSearch.oninput = () => {
          this._customGraphSearchQuery = inpSearch.value || '';
          if (btnClearSearch) {
            btnClearSearch.style.display = this._customGraphSearchQuery.length > 0 ? 'inline-flex' : 'none';
          }
          this._populateCustomGraphScrollList(scrollList);
        };
        inpSearch.onkeydown = (ev) => {
          ev.stopPropagation();
          if (ev.key === 'Escape') {
            ev.preventDefault();
            if (inpSearch.value) {
              inpSearch.value = '';
              this._customGraphSearchQuery = '';
              if (btnClearSearch) btnClearSearch.style.display = 'none';
              this._populateCustomGraphScrollList(scrollList);
            } else {
              try { inpSearch.blur(); } catch (err) { }
            }
          } else if (ev.key === 'Enter' && !ev.isComposing) {
            ev.preventDefault();
            try { inpSearch.blur(); } catch (err) { }
          }
        };
      }
      if (btnClearSearch) {
        btnClearSearch.onclick = (ev) => {
          ev.stopPropagation();
          this._customGraphSearchQuery = '';
          if (inpSearch) {
            inpSearch.value = '';
            try { inpSearch.focus(); } catch (err) { }
          }
          btnClearSearch.style.display = 'none';
          this._populateCustomGraphScrollList(scrollList);
        };
      }

      try {
        this._populateCustomGraphScrollList(scrollList);
      } catch (err) {
        console.error('[Graphly] Custom graph preset list render error:', err);
      }
      if (typeof this.syncPresetActiveButtons === 'function') {
        this.syncPresetActiveButtons();
      }
    }

    _hashLocalAccountPassword(rawPw) {
      const str = 'graphly_salt_v2::' + String(rawPw || '');
      let h1 = 0xdeadbeef ^ str.length;
      let h2 = 0x41c6ce57 ^ str.length;
      for (let i = 0; i < str.length; i++) {
        const ch = str.charCodeAt(i);
        h1 = Math.imul(h1 ^ ch, 2654435761);
        h2 = Math.imul(h2 ^ ch, 1597334677);
      }
      h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
      h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
      return 'h2_' + (h1 >>> 0).toString(16).padStart(8, '0') + (h2 >>> 0).toString(16).padStart(8, '0');
    }

    _getLocalAccountsRegistry() {
      try {
        const raw = localStorage.getItem('graphly_local_accounts_v2');
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed && typeof parsed === 'object') {
            let scrubbed = false;
            Object.keys(parsed).forEach((k) => {
              if (parsed[k] && typeof parsed[k] === 'object' && 'passwordHash' in parsed[k]) {
                delete parsed[k].passwordHash;
                scrubbed = true;
              }
            });
            if (scrubbed) {
              try { localStorage.setItem('graphly_local_accounts_v2', JSON.stringify(parsed)); } catch (_) { }
            }
            return parsed;
          }
        }
      } catch (e) { }
      return {};
    }

    _saveLocalAccountsRegistry(reg) {
      try {
        const cleanReg = {};
        if (reg && typeof reg === 'object') {
          Object.keys(reg).forEach((k) => {
            if (reg[k] && typeof reg[k] === 'object') {
              const copy = { ...reg[k] };
              delete copy.passwordHash;
              cleanReg[k] = copy;
            }
          });
        }
        localStorage.setItem('graphly_local_accounts_v2', JSON.stringify(cleanReg));
      } catch (e) { }
    }

    _showEmailVerificationBanner(normEmail, customMsg = null) {
      this._pendingVerifyEmail = normEmail;
      const banner = document.getElementById('cloudEmailVerifyBanner');
      const lblMsg = document.getElementById('lblEmailVerifyPendingMsg');
      if (lblMsg) {
        lblMsg.textContent = customMsg || `[${normEmail}] 메일함으로 인증 링크를 발송했습니다. 메일에서 인증 링크를 클릭한 뒤 아래 [인증 완료 확인]을 눌러주세요.`;
      }
      if (banner) banner.style.display = 'block';
    }

    async handleCloudEmailPasswordLogin() {
      if (typeof this._blockActionDuringAudioRecording === 'function' && this._blockActionDuringAudioRecording()) return false;
      const inpEmail = document.getElementById('inputCloudEmailId');
      const inpPw = document.getElementById('inputCloudEmailPw');
      const inpPwConfirm = document.getElementById('inputCloudEmailPwConfirm');
      const inpName = document.getElementById('inputCloudSignupName');

      const rawEmail = (inpEmail && inpEmail.value ? inpEmail.value : '').trim();
      const normEmail = rawEmail.toLowerCase();
      const pw = (inpPw && inpPw.value ? inpPw.value : '').trim();
      const isSignup = (this._cloudIdAuthTab === 'signup');

      if (!normEmail || !pw) {
        const msg = '아이디(이메일 형식)와 비밀번호를 입력해 주세요.';
        this._setAccountAuthInlineStatus(msg, true);
        this.showToast(msg);
        return false;
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normEmail)) {
        const msg = '아이디는 이메일 형식(예: user@example.com)으로 입력해 주세요.';
        this._setAccountAuthInlineStatus(msg, true);
        this.showToast(msg);
        return false;
      }

      const canonicalUid = this._getCanonicalUidForEmail(normEmail, '', 'email');
      const docId = 'acc_' + canonicalUid;
      const registry = this._getLocalAccountsRegistry();
      const canUseRemote = Boolean(typeof window !== 'undefined' && window.location && /^https?:$/i.test(window.location.protocol));

      if (canUseRemote && typeof this._ensureFirebaseInitialized === 'function') {
        this._ensureFirebaseInitialized();
      }
      if (canUseRemote && (!this._fbAuth || typeof this._fbAuth.signInWithEmailAndPassword !== 'function')) {
        const msg = '잠시 후 다시 시도해 주세요.';
        this._setAccountAuthInlineStatus(msg, false);
        this.showToast(msg);
        return false;
      }

      if (isSignup) {
        if (pw.length < 6) {
          const msg = '비밀번호는 6자 이상 입력해 주세요.';
          this._setAccountAuthInlineStatus(msg, true);
          this.showToast(msg);
          return false;
        }
        const pwConfirm = (inpPwConfirm && inpPwConfirm.value ? inpPwConfirm.value : '').trim();
        if (pw !== pwConfirm) {
          const msg = '비밀번호와 비밀번호 확인이 일치하지 않습니다.';
          this._setAccountAuthInlineStatus(msg, true);
          this.showToast(msg);
          return false;
        }

        const existingAcc = registry[normEmail] || null;
        const rawDisplayName = (inpName && inpName.value ? inpName.value.trim() : '');
        const displayName = rawDisplayName || (rawEmail.split('@')[0] || '사용자');

        if (canUseRemote) {
          const authSeq = this._beginExplicitAuthFlow();
          this._setAccountAuthInlineStatus('회원가입 및 인증 메일 발송 중...', false);
          try {
            const cred = await this._fbAuth.createUserWithEmailAndPassword(normEmail, pw);
            if (cred && cred.user) {
              this._maybeTrackNewUserSignUp(cred.user, 'email', { isNewUser: true });
              if (rawDisplayName && typeof cred.user.updateProfile === 'function') {
                await cred.user.updateProfile({ displayName }).catch(() => { });
              }
              if (typeof cred.user.sendEmailVerification === 'function') {
                await cred.user.sendEmailVerification();
              }
            }
          } catch (fbErr) {
            const code = (fbErr && fbErr.code) ? fbErr.code : '';
            if (code === 'auth/email-already-in-use') {
              try {
                const signCred = await this._fbAuth.signInWithEmailAndPassword(normEmail, pw);
                if (signCred && signCred.user) {
                  await signCred.user.reload();
                  if (signCred.user.emailVerified) {
                    const verifiedAcc = {
                      uid: canonicalUid,
                      authProvider: 'email',
                      providerLabel: '아이디 로그인',
                      loginId: normEmail,
                      displayName: signCred.user.displayName || displayName,
                      email: normEmail,
                      emailVerified: true,
                      verifiedAt: Date.now(),
                      createdAt: (existingAcc && existingAcc.createdAt) ? existingAcc.createdAt : Date.now()
                    };
                    registry[normEmail] = verifiedAcc;
                    this._saveLocalAccountsRegistry(registry);
                    if (typeof this._firestoreRestWriteSingleDoc === 'function') {
                      this._firestoreRestWriteSingleDoc('user_accounts', docId, JSON.stringify(verifiedAcc), { ownerUid: canonicalUid }).catch(() => { });
                    }
                    try { localStorage.setItem('graphly_last_auth_provider', 'email'); } catch (e) { }
                    this._applyLoggedInCloudUser({
                      uid: canonicalUid,
                      rawUid: String(signCred.user.uid || canonicalUid),
                      authProvider: 'email',
                      providerLabel: '아이디 로그인',
                      loginId: normEmail,
                      displayName: verifiedAcc.displayName,
                      email: normEmail,
                      emailVerified: true
                    }, true);
                    if (inpPw) inpPw.value = '';
                    if (inpPwConfirm) inpPwConfirm.value = '';
                    this.showToast(`✅ 이미 이메일 인증이 완료된 아이디입니다. 바로 로그인되었습니다!`);
                    return true;
                  } else if (typeof signCred.user.sendEmailVerification === 'function') {
                    await signCred.user.sendEmailVerification();
                  }
                }
              } catch (signErr) {
                const msg = '이미 등록된 이메일입니다. [로그인] 또는 [비밀번호 재설정]을 이용해 주세요.';
                this._setAccountAuthInlineStatus(msg, true);
                this.showToast(msg);
                return false;
              }
            } else if (code === 'auth/operation-not-allowed') {
              const msg = '현재 이메일 회원가입을 사용할 수 없습니다.';
              this._setAccountAuthInlineStatus(msg, true);
              this.showToast(msg);
              return false;
            } else if (code === 'auth/invalid-email') {
              const msg = '올바른 이메일 형식으로 입력해 주세요.';
              this._setAccountAuthInlineStatus(msg, true);
              this.showToast(msg);
              return false;
            } else {
              const msg = '회원가입 요청 중 오류가 발생했습니다. 잠시 후 다시 시도해 주세요.';
              this._setAccountAuthInlineStatus(msg, true);
              this.showToast(msg);
              return false;
            }
          } finally {
            this._endExplicitAuthFlow(authSeq);
          }
        }

        const pendingAccount = {
          uid: canonicalUid,
          authProvider: 'email',
          providerLabel: '아이디 로그인',
          loginId: normEmail,
          displayName: displayName,
          email: normEmail,
          emailVerified: false,
          verificationSentAt: Date.now(),
          createdAt: (existingAcc && existingAcc.createdAt) ? existingAcc.createdAt : Date.now()
        };

        registry[normEmail] = pendingAccount;
        this._saveLocalAccountsRegistry(registry);
        if (canUseRemote && typeof this._firestoreRestWriteSingleDoc === 'function') {
          this._firestoreRestWriteSingleDoc('user_accounts', docId, JSON.stringify(pendingAccount), { ownerUid: canonicalUid }).catch(() => { });
        }

        this._showEmailVerificationBanner(normEmail);
        this._setAccountAuthInlineStatus(`[${normEmail}] 메일함으로 인증 링크를 발송했습니다. 인증 후 [인증 완료 확인]을 눌러주세요.`, false);
        this.showToast(`📩 [${normEmail}] 메일함으로 인증 링크를 발송했습니다! 인증 후 [인증 완료 확인]을 눌러주세요.`);
        return 'verification_pending';
      }

      // 아이디 로그인 모드: 상용 웹(http/https)에서는 100% Firebase Auth + 이메일 본인인증 통과 시에만 로그인 허용 (로컬 해시 우회 완전 제거)
      if (canUseRemote) {
        const authSeq = this._beginExplicitAuthFlow();
        this._setAccountAuthInlineStatus('로그인 확인 중...', false);
        try {
          const cred = await this._fbAuth.signInWithEmailAndPassword(normEmail, pw);
          if (cred && cred.user) {
            await cred.user.reload();
            if (!cred.user.emailVerified) {
              this._showEmailVerificationBanner(
                normEmail,
                `[${normEmail}] 이메일 인증이 완료되지 않았습니다. 메일함에서 인증 링크를 클릭한 뒤 아래 [인증 완료 확인]을 눌러주세요.`
              );
              this._setAccountAuthInlineStatus('이메일 인증 완료 후 아래 [인증 완료 확인]을 눌러주세요.', true);
              this.showToast('⏳ 이메일 인증을 완료해야 로그인할 수 있습니다.');
              return false;
            }
            let account = registry[normEmail] || null;
            if (!account && !cred.user.displayName && typeof this._firestoreRestReadDoc === 'function') {
              try {
                const remoteAcc = await this._firestoreRestReadDoc('user_accounts', docId, true);
                if (remoteAcc && remoteAcc.uid) account = remoteAcc;
              } catch (e) { }
            }
            const dispName = cred.user.displayName || (account && account.displayName) || (normEmail.split('@')[0] || '사용자');
            const syncedAcc = {
              uid: canonicalUid,
              authProvider: 'email',
              providerLabel: '아이디 로그인',
              loginId: normEmail,
              displayName: dispName,
              email: normEmail,
              emailVerified: true,
              verifiedAt: (account && account.verifiedAt) ? account.verifiedAt : Date.now(),
              createdAt: (account && account.createdAt) ? account.createdAt : Date.now()
            };
            registry[normEmail] = syncedAcc;
            this._saveLocalAccountsRegistry(registry);
            if (typeof this._firestoreRestWriteSingleDoc === 'function') {
              this._firestoreRestWriteSingleDoc('user_accounts', docId, JSON.stringify(syncedAcc), { ownerUid: canonicalUid }).catch(() => { });
            }
            try { localStorage.setItem('graphly_last_auth_provider', 'email'); } catch (e) { }
            this._applyLoggedInCloudUser({
              uid: canonicalUid,
              rawUid: String(cred.user.uid || canonicalUid),
              authProvider: 'email',
              providerLabel: '아이디 로그인',
              loginId: normEmail,
              displayName: dispName,
              email: normEmail,
              emailVerified: true
            }, true);
            if (inpPw) inpPw.value = '';
            this.showToast(`🎉 환영합니다, ${this.cloudUser.displayName}님! 로그인되었습니다.`);
            return true;
          }
          this._setAccountAuthInlineStatus('로그인 정보를 확인할 수 없습니다. 다시 시도해 주세요.', true);
          return false;
        } catch (fbErr) {
          const code = (fbErr && fbErr.code) ? fbErr.code : '';
          if (code === 'auth/user-not-found') {
            const msg = '등록되지 않은 아이디입니다. [회원가입] 탭에서 먼저 가입해 주세요.';
            this._setAccountAuthInlineStatus(msg, true);
            this.showToast(msg);
            return false;
          }
          if (code === 'auth/wrong-password' || code === 'auth/invalid-credential' || code === 'auth/invalid-login-credentials') {
            const msg = '아이디 또는 비밀번호가 일치하지 않습니다.';
            this._setAccountAuthInlineStatus(msg, true);
            this.showToast(msg);
            return false;
          }
          if (code === 'auth/too-many-requests') {
            const msg = '로그인 시도가 너무 많습니다. 잠시 후 다시 시도하거나 [비밀번호 재설정]을 이용해 주세요.';
            this._setAccountAuthInlineStatus(msg, true);
            this.showToast(msg);
            return false;
          }
          if (code === 'auth/operation-not-allowed') {
            const msg = '현재 이메일 로그인을 사용할 수 없습니다.';
            this._setAccountAuthInlineStatus(msg, true);
            this.showToast(msg);
            return false;
          }
          const msg = '로그인 서버와 연결할 수 없습니다. 네트워크 상태를 확인 후 다시 시도해 주세요.';
          this._setAccountAuthInlineStatus(msg, true);
          this.showToast(msg);
          return false;
        } finally {
          this._endExplicitAuthFlow(authSeq);
        }
      }

      const offlineMsg = '오프라인 파일(file://) 모드에서는 클라우드 로그인을 지원하지 않습니다.';
      this._setAccountAuthInlineStatus(offlineMsg, true);
      this.showToast(offlineMsg);
      return false;
    }

    async verifyPendingEmailAndLogin(explicitEmail = null) {
      const inpEmail = document.getElementById('inputCloudEmailId');
      const inpPw = document.getElementById('inputCloudEmailPw');
      const normEmail = String(explicitEmail || this._pendingVerifyEmail || (inpEmail && inpEmail.value) || '').trim().toLowerCase();
      if (!normEmail || !normEmail.includes('@')) {
        const msg = '인증을 확인할 이메일 주소를 입력해 주세요.';
        this._setAccountAuthInlineStatus(msg, true);
        this.showToast(msg);
        return false;
      }
      const canonicalUid = this._getCanonicalUidForEmail(normEmail, '', 'email');
      const docId = 'acc_' + canonicalUid;
      const registry = this._getLocalAccountsRegistry();
      const canUseRemote = Boolean(typeof window !== 'undefined' && window.location && /^https?:$/i.test(window.location.protocol));

      let account = registry[normEmail] || null;
      let verifiedRawUid = canonicalUid;

      if (canUseRemote && this._fbAuth) {
        const authSeq = this._beginExplicitAuthFlow();
        this._setAccountAuthInlineStatus('이메일 인증 상태를 확인하는 중...', false);
        try {
          if (!this._fbAuth.currentUser || String(this._fbAuth.currentUser.email || '').toLowerCase() !== normEmail) {
            const pwVal = (inpPw && inpPw.value ? inpPw.value : '').trim();
            if (pwVal && typeof this._fbAuth.signInWithEmailAndPassword === 'function') {
              await this._fbAuth.signInWithEmailAndPassword(normEmail, pwVal);
            }
          }
          if (!this._fbAuth.currentUser || String(this._fbAuth.currentUser.email || '').toLowerCase() !== normEmail) {
            const msg = '비밀번호를 입력한 뒤 다시 [인증 완료 확인]을 눌러주세요.';
            this._setAccountAuthInlineStatus(msg, true);
            this.showToast(msg);
            return false;
          }
          await this._fbAuth.currentUser.reload();
          if (!this._fbAuth.currentUser.emailVerified) {
            const msg = '아직 인증이 완료되지 않았습니다. 메일함(스팸함 포함)에서 인증 링크를 확인해 주세요.';
            this._setAccountAuthInlineStatus(msg, true);
            this.showToast(msg);
            return false;
          }
          if (typeof this._fbAuth.currentUser.getIdToken === 'function') {
            await this._fbAuth.currentUser.getIdToken(true);
            this._verifiedJwtSyncedUid = String(this._fbAuth.currentUser.uid || '');
          }
          verifiedRawUid = String(this._fbAuth.currentUser.uid || canonicalUid);
          if (!account && typeof this._firestoreRestReadDoc === 'function') {
            try {
              account = await this._firestoreRestReadDoc('user_accounts', docId, true);
            } catch (e) { }
          }
        } catch (e) {
          const msg = '이메일 인증 상태를 확인할 수 없습니다. 비밀번호를 확인한 뒤 다시 시도해 주세요.';
          this._setAccountAuthInlineStatus(msg, true);
          this.showToast(msg);
          return false;
        } finally {
          this._endExplicitAuthFlow(authSeq);
        }
      } else {
        const msg = '네트워크 연결 상태에서 이메일 인증을 확인해 주세요.';
        this._setAccountAuthInlineStatus(msg, true);
        this.showToast(msg);
        return false;
      }

      const cleanBaseAcc = account ? { ...account } : {};
      delete cleanBaseAcc.passwordHash;
      const updatedAccount = {
        ...cleanBaseAcc,
        uid: canonicalUid,
        authProvider: 'email',
        providerLabel: '아이디 로그인',
        loginId: normEmail,
        displayName: (this._fbAuth && this._fbAuth.currentUser && this._fbAuth.currentUser.displayName) || cleanBaseAcc.displayName || (normEmail.split('@')[0] || '사용자'),
        email: normEmail,
        emailVerified: true,
        verifiedAt: Date.now()
      };
      registry[normEmail] = updatedAccount;
      this._saveLocalAccountsRegistry(registry);
      if (canUseRemote && typeof this._firestoreRestWriteSingleDoc === 'function') {
        this._firestoreRestWriteSingleDoc('user_accounts', docId, JSON.stringify(updatedAccount), { ownerUid: canonicalUid }).catch(() => { });
      }

      const banner = document.getElementById('cloudEmailVerifyBanner');
      if (banner) banner.style.display = 'none';
      const inpPwConfirm = document.getElementById('inputCloudEmailPwConfirm');
      if (inpPw) inpPw.value = '';
      if (inpPwConfirm) inpPwConfirm.value = '';

      try { localStorage.setItem('graphly_last_auth_provider', 'email'); } catch (e) { }
      if (this._fbAuth && this._fbAuth.currentUser) {
        this._maybeTrackNewUserSignUp(this._fbAuth.currentUser, 'email');
      }
      this._applyLoggedInCloudUser({
        uid: canonicalUid,
        rawUid: verifiedRawUid,
        authProvider: 'email',
        providerLabel: '아이디 로그인',
        loginId: normEmail,
        displayName: updatedAccount.displayName,
        email: normEmail,
        emailVerified: true
      }, true);
      this.showToast(`🎉 [${normEmail}] 이메일 인증 및 회원가입이 완료되어 바로 로그인되었습니다!`);
      return true;
    }

    async resendEmailVerificationLink() {
      const inpEmail = document.getElementById('inputCloudEmailId');
      const inpPw = document.getElementById('inputCloudEmailPw');
      const normEmail = String(this._pendingVerifyEmail || (inpEmail && inpEmail.value) || '').trim().toLowerCase();
      if (!normEmail || !normEmail.includes('@')) {
        const msg = '인증 메일을 다시 받을 이메일 주소를 입력해 주세요.';
        this._setAccountAuthInlineStatus(msg, true);
        this.showToast(msg);
        return false;
      }
      if (this._fbAuth) {
        try {
          if (!this._fbAuth.currentUser || String(this._fbAuth.currentUser.email || '').toLowerCase() !== normEmail) {
            const pwVal = (inpPw && inpPw.value ? inpPw.value : '').trim();
            if (pwVal && typeof this._fbAuth.signInWithEmailAndPassword === 'function') {
              await this._fbAuth.signInWithEmailAndPassword(normEmail, pwVal);
            }
          }
          if (this._fbAuth.currentUser && typeof this._fbAuth.currentUser.sendEmailVerification === 'function') {
            await this._fbAuth.currentUser.sendEmailVerification();
          }
        } catch (e) { }
      }
      this._showEmailVerificationBanner(normEmail);
      const sentMsg = `[${normEmail}] 메일함으로 인증 링크를 다시 발송했습니다.`;
      this._setAccountAuthInlineStatus(sentMsg, false);
      this.showToast(sentMsg);
      return true;
    }

    async handleResetEmailPassword() {
      const inpEmail = document.getElementById('inputCloudEmailId');
      const normEmail = String((inpEmail && inpEmail.value) || '').trim().toLowerCase();
      if (!normEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normEmail)) {
        const msg = '비밀번호 재설정 링크를 받을 이메일 주소를 입력해 주세요.';
        this._setAccountAuthInlineStatus(msg, true);
        this.showToast(msg);
        if (inpEmail) inpEmail.focus();
        return false;
      }
      if (typeof this._ensureFirebaseInitialized === 'function') {
        this._ensureFirebaseInitialized();
      }
      if (!this._fbAuth || typeof this._fbAuth.sendPasswordResetEmail !== 'function') {
        const msg = '잠시 후 다시 시도해 주세요.';
        this._setAccountAuthInlineStatus(msg, false);
        this.showToast(msg);
        return false;
      }
      try {
        await this._fbAuth.sendPasswordResetEmail(normEmail);
      } catch (e) {
        const msg = '비밀번호 재설정 메일 발송에 실패했습니다. 이메일 주소를 확인해 주세요.';
        this._setAccountAuthInlineStatus(msg, true);
        this.showToast(msg);
        return false;
      }
      const okMsg = `[${normEmail}] 메일함으로 비밀번호 재설정 링크를 발송했습니다.`;
      this._setAccountAuthInlineStatus(okMsg, false);
      this.showToast(okMsg);
      return true;
    }

    _clearCachedPdfOriginForAccountSwitch() {
      this._pendingPdfIdbSavePayload = null;
      if (this._deferredIdbSaveTimer) {
        clearTimeout(this._deferredIdbSaveTimer);
        this._deferredIdbSaveTimer = null;
      }
      if (this.isPdfModalOpen && typeof this.closePdfModal === 'function') {
        try { this.closePdfModal(); } catch (_) { }
      }
      if (this._deferredIdbSaveTimer) {
        clearTimeout(this._deferredIdbSaveTimer);
        this._deferredIdbSaveTimer = null;
      }
      if (this._pdfPageObserver) {
        try { this._pdfPageObserver.disconnect(); } catch (_) { }
        this._pdfPageObserver = null;
      }
      const prevPdfDoc = this.pdfDoc;
      this.pdfDoc = null;
      this._cachedPdfBytes = null;
      this._activeLessonPdfDocUid = null;
      this.pdfTotalPages = 0;
      this.pdfCurrentPage = 1;
      this.pdfFileName = '';
      this.savedPdfScrollTop = 0;
      this.savedPdfScrollLeft = 0;
      this._pdfPageCanvasCache = {};
      this._pdfPageCanvasCacheOrder = [];
      if (this._pdfViewMetaByDocUid instanceof Map) {
        this._pdfViewMetaByDocUid.clear();
      }
      if (typeof this._invalidatePdfBoardHiResTile === 'function') {
        try { this._invalidatePdfBoardHiResTile(true); } catch (_) { }
      }
      const keepPdfUids = (typeof this._collectProtectedPdfDocUids === 'function')
        ? this._collectProtectedPdfDocUids()
        : new Set();
      if (prevPdfDoc && !(prevPdfDoc._graphlyDocUid && keepPdfUids.has(prevPdfDoc._graphlyDocUid))) {
        if (typeof prevPdfDoc.destroy === 'function') {
          try { prevPdfDoc.destroy(); } catch (_) { }
        }
      }
      if (this._pdfBytesByDocUid instanceof Map) {
        for (const uid of Array.from(this._pdfBytesByDocUid.keys())) {
          if (!keepPdfUids.has(uid)) this._pdfBytesByDocUid.delete(uid);
        }
      }
      if (this._embeddedPdfDocs instanceof Map) {
        for (const [uid, doc] of Array.from(this._embeddedPdfDocs.entries())) {
          if (keepPdfUids.has(uid)) continue;
          this._embeddedPdfDocs.delete(uid);
          if (doc && doc !== prevPdfDoc && typeof doc.destroy === 'function') {
            try { doc.destroy(); } catch (_) { }
          }
        }
      }
      if (this._embeddedPdfDocPromises instanceof Map) {
        for (const uid of Array.from(this._embeddedPdfDocPromises.keys())) {
          if (!keepPdfUids.has(uid)) this._embeddedPdfDocPromises.delete(uid);
        }
      }
      if (typeof document !== 'undefined') {
        const pdfCont = document.getElementById('pdfPagesContainer');
        if (pdfCont) pdfCont.innerHTML = '';
        const pdfTitle = document.getElementById('pdfFileName');
        if (pdfTitle) {
          pdfTitle.textContent = '';
          pdfTitle.title = '';
        }
        const lblPdfTotal = document.getElementById('lblPdfTotalPages');
        if (lblPdfTotal) lblPdfTotal.textContent = '0';
        const inpPdf = document.getElementById('inputPdfFile');
        if (inpPdf) inpPdf.value = '';
      }
      try {
        localStorage.removeItem('graphly_last_pdf_view_state_v1');
      } catch (_) { }
      if (typeof indexedDB !== 'undefined') {
        try {
          const pr = indexedDB.open('graphly_pdf_cache_db', 1);
          pr.onupgradeneeded = (e) => {
            if (!e.target.result.objectStoreNames.contains('last_pdf')) {
              e.target.result.createObjectStore('last_pdf');
            }
          };
          pr.onsuccess = (e) => {
            try {
              const pdb = e.target.result;
              if (!pdb.objectStoreNames.contains('last_pdf')) {
                pdb.close();
                return;
              }
              const tx = pdb.transaction('last_pdf', 'readwrite');
              tx.objectStore('last_pdf').delete('current');
              tx.oncomplete = tx.onerror = () => {
                try { pdb.close(); } catch (_) { }
              };
            } catch (_) { }
          };
        } catch (_) { }
      }
    }

    _applyLoggedInCloudUser(userInfo, registerFreshSessionLock = false) {
      if (!userInfo || (!userInfo.uid && !userInfo.email)) return;
      const normEmail = String(userInfo.email || userInfo.loginId || '').trim().toLowerCase();
      const provider = userInfo.authProvider === 'google' ? 'google' : 'email';
      const canonicalUid = this._getCanonicalUidForEmail(normEmail, userInfo.uid, provider);
      const prevUid = (this.cloudUser && this.cloudUser.uid) ? String(this.cloudUser.uid) : '';
      const prevEmail = String((this.cloudUser && (this.cloudUser.email || this.cloudUser.loginId)) || '').trim().toLowerCase();
      if (prevUid !== canonicalUid && typeof this._resetActiveShareSessionCache === 'function') {
        this._resetActiveShareSessionCache();
      }
      if (
        prevUid &&
        prevUid !== 'guest' &&
        prevUid !== canonicalUid &&
        (!prevEmail || !normEmail || prevEmail !== normEmail)
      ) {
        this._clearCachedPdfOriginForAccountSwitch();
      }
      this.cloudUser = {
        uid: canonicalUid,
        rawUid: userInfo.rawUid || userInfo.uid || canonicalUid,
        authProvider: provider,
        providerLabel: provider === 'google' ? 'Google 로그인' : '아이디 로그인',
        loginId: normEmail || userInfo.uid,
        displayName: userInfo.displayName || (normEmail ? normEmail.split('@')[0] : '사용자'),
        email: normEmail,
        emailVerified: true
      };
      if (registerFreshSessionLock) {
        this._registerNewDeviceSessionLock(canonicalUid);
      }
      this._persistActiveCloudUserSession();
      this._loadMyLibraryCacheForCurrentUser();
      this.syncUserProSubscriptionFromCloud();
      this.syncCloudAuthUI();
      this.renderMyLibraryList();
      this.fetchMyLibraryFromCloud();
      if (typeof this._flushPendingPaymentOnAuthReady === 'function') {
        this._flushPendingPaymentOnAuthReady();
      }
      if (typeof this._consumePendingPostLoginReturn === 'function') {
        this._consumePendingPostLoginReturn();
      }
    }

    showCloudLogoutConfirmModal({ isRecording = false } = {}) {
      if (typeof document === 'undefined' || !document.body) {
        return Promise.resolve(true);
      }
      return new Promise((resolve) => {
        let backdrop = document.getElementById('modalCloudLogoutConfirm');
        if (!backdrop) {
          backdrop = document.createElement('div');
          backdrop.id = 'modalCloudLogoutConfirm';
          backdrop.className = 'smart-modal-backdrop pricing-login-notice-backdrop';
          document.body.appendChild(backdrop);
        }
        const titleText = isRecording
          ? '현재 강의 녹화가 진행 중입니다'
          : '로그아웃하시겠습니까?';
        const descText = isRecording
          ? '지금 로그아웃하면 녹화 중인 음성과 판서 내용이 모두 초기화됩니다. 정말 로그아웃하시겠습니까?'
          : '로그아웃하면 현재 화면의 판서·슬라이드 내용이 초기화됩니다. 저장하지 않은 작업이 있다면 먼저 보관함에 저장해 주세요.';

        backdrop.innerHTML = `
          <div class="smart-modal-card pricing-login-notice-card" role="alertdialog" aria-modal="true" aria-labelledby="lblCloudLogoutConfirmTitle">
            <div class="pricing-login-notice-icon is-danger" aria-hidden="true">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.95" stroke-linecap="round" stroke-linejoin="round">
                <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"></path>
                <polyline points="16 17 21 12 16 7"></polyline>
                <line x1="21" y1="12" x2="9" y2="12"></line>
              </svg>
            </div>
            <div id="lblCloudLogoutConfirmTitle" class="pricing-login-notice-title">${titleText}</div>
            <p class="pricing-login-notice-desc">${descText}</p>
            <div class="pricing-login-notice-actions">
              <button type="button" id="btnCancelCloudLogoutConfirm" class="pricing-login-notice-btn is-secondary">취소</button>
              <button type="button" id="btnConfirmCloudLogoutExec" class="pricing-login-notice-btn is-danger">로그아웃</button>
            </div>
          </div>
        `;
        backdrop.classList.add('show');

        let settled = false;
        const closeWith = (ans) => {
          if (settled) return;
          settled = true;
          window.removeEventListener('keydown', onEscCapture, true);
          backdrop.onclick = null;
          backdrop.classList.remove('show');
          resolve(Boolean(ans));
        };
        const onEscCapture = (e) => {
          if (!backdrop.classList.contains('show')) return;
          if (e.key === 'Escape') {
            e.preventDefault();
            e.stopPropagation();
            if (typeof e.stopImmediatePropagation === 'function') e.stopImmediatePropagation();
            closeWith(false);
          }
        };
        window.addEventListener('keydown', onEscCapture, true);

        backdrop.onclick = (e) => {
          if (e.target === backdrop) closeWith(false);
        };
        const btnCancel = backdrop.querySelector('#btnCancelCloudLogoutConfirm');
        const btnConfirm = backdrop.querySelector('#btnConfirmCloudLogoutExec');
        if (btnCancel) {
          btnCancel.onclick = () => closeWith(false);
        }
        if (btnConfirm) {
          btnConfirm.onclick = () => closeWith(true);
        }
        if (isRecording && btnCancel && typeof btnCancel.focus === 'function') {
          setTimeout(() => {
            try { btnCancel.focus(); } catch (_) { }
          }, 20);
        }
      });
    }

    async requestManualCloudLogout() {
      if (!this.cloudUser) return false;
      if (typeof this._blockActionDuringAudioRecording === 'function' && this._blockActionDuringAudioRecording('⚠️ 녹화 중에는 로그아웃할 수 없습니다. 녹화를 종료한 뒤 진행해 주세요.')) {
        return false;
      }
      const isRec = Boolean(this.isAudioRecording || this._isStartingAudioRecording);
      const hasWork = isRec || Boolean(typeof this.hasUnsavedWorkToProtect === 'function' && this.hasUnsavedWorkToProtect());
      if (!hasWork) {
        await this.handleCloudLogout(false);
        return true;
      }
      const confirmed = await this.showCloudLogoutConfirmModal({ isRecording: isRec });
      if (!confirmed) return false;
      await this.handleCloudLogout(false);
      return true;
    }

    async handleCloudLogout(silentToast = false) {
      const prevUid = (this.cloudUser && this.cloudUser.uid) ? String(this.cloudUser.uid) : '';
      if (!silentToast && prevUid) {
        if (this._saveUserPrefsTimer && typeof this.flushSaveUserPreferencesNow === 'function') {
          this.flushSaveUserPreferencesNow();
        }
        const pendingWrites = [this._inflightPrefsWritePromise, this._inflightFoldersWritePromise].filter(Boolean);
        if (pendingWrites.length > 0) {
          await Promise.race([
            Promise.all(pendingWrites.map((p) => p.catch(() => { }))),
            new Promise((resolve) => setTimeout(resolve, 2500))
          ]);
        }
        const cgMeta = typeof this._readCustomGraphsLocalMeta === 'function' ? this._readCustomGraphsLocalMeta(prevUid) : null;
        if (cgMeta && cgMeta.dirtyOffline && !cgMeta.unhydratedSeed && typeof this._uploadCustomGraphsToFirestoreNow === 'function') {
          await this._uploadCustomGraphsToFirestoreNow(prevUid, this.customGraphPresets || [], cgMeta.updatedAt).catch(() => { });
        }
        const ccMeta = typeof this._readCustomClipsLocalMeta === 'function' ? this._readCustomClipsLocalMeta(prevUid) : null;
        if (ccMeta && ccMeta.dirtyOffline && !ccMeta.unhydratedSeed && typeof this._uploadCustomClipsToFirestoreNow === 'function') {
          await this._uploadCustomClipsToFirestoreNow(
            prevUid,
            this.customInkClips || [],
            this.customClipSlotNames,
            ccMeta.updatedAt
          ).catch(() => { });
        }
        await this._releaseDeviceSessionSlotOnLogout(prevUid).catch(() => { });
      }
      this._clearPendingPostLoginReturn();
      this._fbSignOutInProgress = true;
      if (this._fbAuth) {
        try {
          await this._fbAuth.signOut();
        } catch (e) { }
      }
      this._fbSignOutInProgress = false;
      if (prevUid && !silentToast) {
        try {
          localStorage.removeItem('graphly_device_session_' + prevUid);
          localStorage.removeItem('graphly_device_session_ts_' + prevUid);
        } catch (e) { }
      }
      this.cloudUser = null;
      this._verifiedJwtSyncedUid = '';
      this._inflightIdTokenRefresh = null;
      this._lastProactiveTokenRefreshAt = 0;
      this._lastPersonalDataSyncAt = 0;
      this._inflightLibrarySyncPromise = null;
      this._inflightLibraryFetchObj = null;
      this._librarySyncedOnceUid = '';
      this._subSyncedOnceUid = '';
      this._syncingSubUid = '';
      this.myLibraryCache = [];
      this._subStateMeta = null;
      this.isProUser = false;
      this._pendingMigratedGuestGraphs = null;
      if (this._saveUserPrefsTimer) {
        clearTimeout(this._saveUserPrefsTimer);
        this._saveUserPrefsTimer = null;
      }
      this.promoBannerConfig = this._getDefaultPromoBannerConfig();
      try {
        localStorage.removeItem('graphly_promo_banner_v1_guest');
      } catch (e) { }
      if (typeof this.closePromoBannerDraftPreview === 'function') {
        this.closePromoBannerDraftPreview();
      }
      const promoModalEl = document.getElementById('modalPromoBannerSettings');
      if (promoModalEl) {
        promoModalEl.classList.remove('show', 'is-behind-preview');
      }
      if (typeof this._resetActiveShareSessionCache === 'function') {
        this._resetActiveShareSessionCache();
      }
      this._persistActiveCloudUserSession();

      if (!silentToast) {
        this._restoredRedirectWorkspaceOnce = false;
        if ((this.isAudioRecording || this._stoppingAudioRecordingPromise) && typeof this.stopAudioRecording === 'function') {
          await (this._stoppingAudioRecordingPromise || this.stopAudioRecording({ silentToast: true })).catch(() => { });
        }
        if (Array.isArray(this._pendingSlideAudioFinalizers) && this._pendingSlideAudioFinalizers.length > 0) {
          await Promise.all(this._pendingSlideAudioFinalizers).catch(() => { });
          this._pendingSlideAudioFinalizers = [];
        }
        if (typeof this.stopAudioPlayback === 'function') this.stopAudioPlayback(false);
        if (typeof this.exitStudentAudioVideoOnlyMode === 'function') this.exitStudentAudioVideoOnlyMode({ skipHistoryBack: true });
        if (this.audioPlayerEl) {
          try {
            this.audioPlayerEl.pause();
            this.audioPlayerEl.removeAttribute('src');
            this.audioPlayerEl.load();
          } catch (_) { }
          this._audioPlayerGestureUnlocked = false;
          this._activeAudioSegmentIdx = -1;
        }
        this.audioSyncData = null;
        this._isAudioSyncPlayerVisible = false;
        this._priorSlideAudioSegments = [];
        this._resumedSlideBaseOffsetMs = 0;
        this.audioTimeline = [];
        this.audioInitialState = null;
        this.audioFinalState = null;

        if (typeof this.closeAnyOpenToolkitModal === 'function') {
          this.closeAnyOpenToolkitModal();
        } else if (this.isNAxisStudioOpen && typeof this.closeNAxisStudioModal === 'function') {
          this.closeNAxisStudioModal();
        }
        if (typeof this.closeNAxisSetupNoticeModal === 'function') this.closeNAxisSetupNoticeModal();
        if (this.isMathToolkitOpen && typeof this.closeMathToolkitHub === 'function') this.closeMathToolkitHub();
        this._returnToShareModalAfterCloudSave = false;
        this._pendingExportCloudFilter = null;
        ['modalCloudHub', 'modalPlaylistBuilder', 'modalShare', 'modalPromoBannerSettings', 'modalProPricing', 'modalShortcutSettings', 'modalToolbarIcons', 'modalCloudLogoutConfirm'].forEach((id) => {
          const m = document.getElementById(id);
          if (m) m.classList.remove('show');
        });
        const dupModalEl = document.getElementById('modalCloudDupResolve');
        if (dupModalEl && dupModalEl.parentNode) dupModalEl.parentNode.removeChild(dupModalEl);
        ['modalShareUnavailable', 'modalPermanentShareLocked', 'modalShareDailyViewLimit'].forEach((mid) => {
          const mel = document.getElementById(mid);
          if (mel && mel.parentNode) mel.parentNode.removeChild(mel);
        });
        this._localAutoTitleSeqMap = {};
        if (typeof this.closePromoBannerDraftPreview === 'function') this.closePromoBannerDraftPreview();
        if (typeof this._activeProblemStampGhostCleanup === 'function') this._activeProblemStampGhostCleanup();
        if (typeof this._clearSmartViewerPreloadedImages === 'function') this._clearSmartViewerPreloadedImages();
        if (typeof this._clearSmartViewerAutoHide === 'function') this._clearSmartViewerAutoHide(true);
        if (typeof this._hideSmartViewerFloatingPageToast === 'function') this._hideSmartViewerFloatingPageToast();
        const sv = document.getElementById('smartNoteViewerOverlay');
        if (sv) {
          sv.style.display = 'none';
          sv.classList.remove('viewer-immersive-fullscreen');
        }
        if (typeof this._syncIosTopGuardColor === 'function') this._syncIosTopGuardColor();
        ['smartNoteViewerImg', 'smartNoteViewerPrevImg', 'smartNoteViewerNextImg'].forEach((id) => {
          const el = document.getElementById(id);
          if (el) el.removeAttribute('src');
        });
        const svHot = document.getElementById('smartNoteViewerHotspots');
        if (svHot) svHot.innerHTML = '';
        ['viewerGraphTouchBar', 'sharedResetBar'].forEach((id) => {
          const el = document.getElementById(id);
          if (el) el.style.display = 'none';
        });
        document.body.classList.remove('viewer-graph-touch-mode', 'student-mode');
        this._viewerPkg = this._initialSharedCloudPkg = this._initialSharedData = null;
        this._stripShareUrlParamsOnly();

        this._pendingPdfIdbSavePayload = null;
        if (this._deferredIdbSaveTimer) {
          clearTimeout(this._deferredIdbSaveTimer);
          this._deferredIdbSaveTimer = null;
        }
        if (this._lastPdfIdbSavePromise) {
          await this._lastPdfIdbSavePromise.catch(() => { });
          this._lastPdfIdbSavePromise = null;
        }
        if (this.isPdfModalOpen && typeof this.closePdfModal === 'function') this.closePdfModal();
        if (this._deferredIdbSaveTimer) {
          clearTimeout(this._deferredIdbSaveTimer);
          this._deferredIdbSaveTimer = null;
        }
        if (this._pdfPageObserver) {
          this._pdfPageObserver.disconnect();
          this._pdfPageObserver = null;
        }
        if (this.pdfDoc && typeof this.pdfDoc.destroy === 'function') {
          try { this.pdfDoc.destroy(); } catch (_) { }
        }
        this.pdfDoc = this._cachedPdfBytes = null;
        this._activeLessonPdfDocUid = null;
        this.pdfTotalPages = 0;
        this.pdfCurrentPage = 1;
        this.pdfFileName = '';
        this.savedPdfScrollTop = 0;
        this.savedPdfScrollLeft = 0;
        this._pdfPageCanvasCache = {};
        this._pdfPageCanvasCacheOrder = [];
        if (typeof this._invalidatePdfBoardHiResTile === 'function') this._invalidatePdfBoardHiResTile(true);
        const pdfCont = document.getElementById('pdfPagesContainer');
        if (pdfCont) pdfCont.innerHTML = '';
        const pdfTitle = document.getElementById('pdfFileName');
        if (pdfTitle) {
          pdfTitle.textContent = '';
          pdfTitle.title = '';
        }
        const lblPdfTotal = document.getElementById('lblPdfTotalPages');
        if (lblPdfTotal) lblPdfTotal.textContent = '0';
        const inpPdf = document.getElementById('inputPdfFile');
        if (inpPdf) inpPdf.value = '';

        if (typeof this.closeGraphCard === 'function') this.closeGraphCard();
        this.isHistoryProcessing = true;
        this.isLessonPlaylistActive = true;
        this.lessonPlaylistSlides = [{}];
        try {
          if (typeof this.resetNewCanvas === 'function') this.resetNewCanvas();
        } finally {
          this.isHistoryProcessing = false;
        }
        this.undoStack = [];
        this.redoStack = [];
        if (this._pdfViewMetaByDocUid instanceof Map) {
          this._pdfViewMetaByDocUid.clear();
        }
        if (this._embeddedPdfDocs instanceof Map) {
          for (const doc of this._embeddedPdfDocs.values()) {
            if (doc && typeof doc.destroy === 'function') {
              try { doc.destroy(); } catch (_) { }
            }
          }
          this._embeddedPdfDocs.clear();
        }
        if (this._embeddedPdfDocPromises instanceof Map) {
          this._embeddedPdfDocPromises.clear();
        }
        if (this._pdfBytesByDocUid instanceof Map) {
          this._pdfBytesByDocUid.clear();
        }
        if (this._cropBlobUrlCache instanceof Map) {
          const urlsToRevoke = new Set();
          for (const entry of this._cropBlobUrlCache.values()) {
            if (entry && typeof entry.blobUrl === 'string' && entry.blobUrl.startsWith('blob:')) {
              urlsToRevoke.add(entry.blobUrl);
            }
          }
          this._cropBlobUrlCache.clear();
          urlsToRevoke.forEach((u) => {
            if (this._liveCropBlobUrlSet instanceof Set) this._liveCropBlobUrlSet.delete(u);
            try { URL.revokeObjectURL(u); } catch (_) { }
          });
        }
        if (typeof this.updateUndoRedoUI === 'function') this.updateUndoRedoUI();
        if (typeof this.syncAudioRecordUI === 'function') this.syncAudioRecordUI();
      }

      [
        'inputProBuyerName',
        'inputProBuyerEmail',
        'inputCloudEmailPw',
        'inputPromoBadgeText',
        'inputPromoMessageText',
        'inputPromoCtaLabel',
        'inputPromoCtaUrl'
      ].forEach((id) => {
        const el = document.getElementById(id);
        if (el) el.value = '';
      });
      const chkPromoEn = document.getElementById('chkPromoBannerEnabled');
      if (chkPromoEn) chkPromoEn.checked = false;
      this._draftPromoTheme = 'slate';
      this.syncCloudAuthUI();
      this.syncProPricingModalUI();
      this.renderMyLibraryList();
      if (typeof this.onCustomGraphUserChanged === 'function') {
        this.onCustomGraphUserChanged();
      } else {
        this.renderFuncList();
      }
      if (typeof this.onCustomClipUserChanged === 'function') {
        this.onCustomClipUserChanged();
      }

      if (!silentToast) {
        try {
          const rmPrefixes = ['graphly_my_library_v2_', 'graphly_cloud_folders_v1_', 'graphly_full_doc_', 'graphly_cloud_share_'];
          const acctPrefixes = [
            'graphly_promo_banner_v1_',
            'graphly_sub_state_v3_',
            'graphly_user_prefs_v1_',
            'graphly_custom_graphs_v1_',
            'graphly_custom_graphs_meta_v1_',
            'graphly_custom_clips_v1_',
            'graphly_custom_clips_meta_v1_'
          ];
          const keepDirtyCgUid = (prevUid && typeof this._readCustomGraphsLocalMeta === 'function' && this._readCustomGraphsLocalMeta(prevUid).dirtyOffline)
            ? prevUid
            : '';
          const keepDirtyCcUid = (prevUid && typeof this._readCustomClipsLocalMeta === 'function' && this._readCustomClipsLocalMeta(prevUid).dirtyOffline)
            ? prevUid
            : '';
          for (let i = localStorage.length - 1; i >= 0; i--) {
            const k = localStorage.key(i);
            if (!k) continue;
            if (k === 'graphly_last_pdf_view_state_v1' || rmPrefixes.some(p => k.startsWith(p))) {
              localStorage.removeItem(k);
            } else if (acctPrefixes.some(p => k.startsWith(p) && k !== p + 'guest')) {
              if (keepDirtyCgUid && (k === 'graphly_custom_graphs_v1_' + keepDirtyCgUid || k === 'graphly_custom_graphs_meta_v1_' + keepDirtyCgUid)) {
                continue;
              }
              if (keepDirtyCcUid && (k === 'graphly_custom_clips_v1_' + keepDirtyCcUid || k === 'graphly_custom_clips_meta_v1_' + keepDirtyCcUid)) {
                continue;
              }
              localStorage.removeItem(k);
            }
          }
          if (this._sessionShareEditKeys) this._sessionShareEditKeys.clear();
          for (let i = sessionStorage.length - 1; i >= 0; i--) {
            const sk = sessionStorage.key(i);
            if (sk && sk.startsWith('graphly_share_edit_key_')) sessionStorage.removeItem(sk);
          }
        } catch (_) { }

        const hasPendingPay = Boolean((() => {
          try { return localStorage.getItem('graphly_pending_payment_confirm_v1'); } catch (_) { return ''; }
        })());
        this._cloudRollbackIndexEntries = [];
        this._cloudRollbackIndexHydrated = false;
        if (typeof this._setCloudInlineUndoBanner === 'function') {
          this._setCloudInlineUndoBanner(null);
        }
        await this._openCloudCacheDB().then(db => db && new Promise(res => {
          const tx = db.transaction('kv', 'readwrite');
          const st = tx.objectStore('kv');
          const req = st.getAllKeys();
          req.onsuccess = () => (req.result || []).forEach(k => {
            if (
              typeof k === 'string' && (
                k.startsWith('graphly_full_doc_') ||
                k.startsWith('graphly_vault_layer_') ||
                k.startsWith('graphly_cloud_share_') ||
                k.startsWith('graphly_autosave_') ||
                k.startsWith('graphly_rollback_') ||
                (!hasPendingPay && k === 'graphly_pre_payment_workspace_v1')
              )
            ) {
              st.delete(k);
            }
          });
          tx.oncomplete = tx.onerror = () => res();
        })).catch(() => { });

        if (typeof indexedDB !== 'undefined') {
          await new Promise(res => {
            try {
              const pr = indexedDB.open('graphly_pdf_cache_db', 1);
              pr.onupgradeneeded = (e) => {
                if (!e.target.result.objectStoreNames.contains('last_pdf')) {
                  e.target.result.createObjectStore('last_pdf');
                }
              };
              pr.onsuccess = (e) => {
                try {
                  const pdb = e.target.result;
                  if (!pdb.objectStoreNames.contains('last_pdf')) {
                    pdb.close();
                    return res();
                  }
                  const tx = pdb.transaction('last_pdf', 'readwrite');
                  tx.objectStore('last_pdf').delete('current');
                  tx.oncomplete = tx.onerror = () => {
                    pdb.close();
                    res();
                  };
                } catch (_) {
                  res();
                }
              };
              pr.onerror = () => res();
            } catch (_) {
              res();
            }
          });
        }
        this.showToast('👋 안전하게 로그아웃되었습니다. (공용 PC 보호 완료)');
      } else {
        // 세션 락 자동 로그아웃 시: 현재 칠판·슬라이드·열린 PDF는 100% 보존하고 클라우드 보관함/구독/배너 캐시만 조용히 정리
        try {
          const silentRmPrefixes = [
            'graphly_my_library_v2_',
            'graphly_cloud_folders_v1_',
            'graphly_full_doc_',
            'graphly_sub_state_v3_',
            'graphly_promo_banner_v1_'
          ];
          for (let i = localStorage.length - 1; i >= 0; i--) {
            const k = localStorage.key(i);
            if (!k) continue;
            if (silentRmPrefixes.some(p => k.startsWith(p) && k !== p + 'guest')) {
              localStorage.removeItem(k);
            }
          }
        } catch (_) { }
        await this._openCloudCacheDB().then(db => db && new Promise(res => {
          const tx = db.transaction('kv', 'readwrite');
          const st = tx.objectStore('kv');
          const req = st.getAllKeys();
          req.onsuccess = () => (req.result || []).forEach(k => {
            if (typeof k === 'string' && (k.startsWith('graphly_full_doc_') || k.startsWith('graphly_vault_layer_'))) {
              st.delete(k);
            }
          });
          tx.oncomplete = tx.onerror = () => res();
        })).catch(() => { });
      }
    }

    syncProPricingModalUI() {
      const cfg = this.getSubscriptionQuotaConfig();
      const tier = (this._selectedPricingTier === 'premium') ? 'premium' : 'pro';
      if (!this._tierBillingCycles) {
        this._tierBillingCycles = { pro: 'monthly', premium: 'monthly' };
      }
      if (
        (this._selectedBillingCycle === 'yearly' || this._selectedBillingCycle === 'monthly') &&
        this._selectedBillingCycle !== this._lastAppliedBillingCycle
      ) {
        this._tierBillingCycles[tier] = this._selectedBillingCycle;
      }

      const proCycle = (this._tierBillingCycles.pro === 'yearly') ? 'yearly' : 'monthly';
      const premCycle = (this._tierBillingCycles.premium === 'yearly') ? 'yearly' : 'monthly';
      const cycle = (tier === 'premium') ? premCycle : proCycle;

      this._selectedPricingTier = tier;
      this._selectedBillingCycle = cycle;
      this._lastAppliedBillingCycle = cycle;

      const isProYearly = (proCycle === 'yearly');
      const isPremYearly = (premCycle === 'yearly');
      const isSelectedYearly = (cycle === 'yearly');

      const proPrice = isProYearly ? (Number(cfg.proYearlyPrice) || 49000) : (Number(cfg.proMonthlyPrice) || 4900);
      const premPrice = isPremYearly ? (Number(cfg.premiumYearlyPrice) || 99000) : (Number(cfg.premiumMonthlyPrice) || 9900);

      const proUnitText = isProYearly ? '/ 365일' : '/ 30일';
      const premUnitText = isPremYearly ? '/ 365일' : '/ 30일';
      const proPeriodNote = isProYearly ? '제공기간: 결제일로부터 365일 (단건)' : '제공기간: 결제일로부터 30일 (단건)';
      const premPeriodNote = isPremYearly ? '제공기간: 결제일로부터 365일 (단건)' : '제공기간: 결제일로부터 30일 (단건)';

      const selectedCode = tier === 'premium'
        ? (isSelectedYearly ? 'PREMIUM_1Y' : 'PREMIUM_1M')
        : (isSelectedYearly ? 'PRO_1Y' : 'PRO_1M');
      const selectedAmount = tier === 'premium' ? premPrice : proPrice;
      const selectedName = tier === 'premium'
        ? (isSelectedYearly ? 'Graphly Premium 1년 이용권 (365일)' : 'Graphly Premium 1개월 이용권 (30일)')
        : (isSelectedYearly ? 'Graphly Pro 1년 이용권 (365일)' : 'Graphly Pro 1개월 이용권 (30일)');

      this._selectedProPlan = {
        code: selectedCode,
        tier,
        cycle,
        name: selectedName,
        amount: selectedAmount
      };

      const btnProMonthly = document.getElementById('btnProCycleMonthly');
      const btnProYearly = document.getElementById('btnProCycleYearly');
      const btnPremMonthly = document.getElementById('btnPremiumCycleMonthly');
      const btnPremYearly = document.getElementById('btnPremiumCycleYearly');
      if (btnProMonthly) btnProMonthly.classList.toggle('active', !isProYearly);
      if (btnProYearly) btnProYearly.classList.toggle('active', isProYearly);
      if (btnPremMonthly) btnPremMonthly.classList.toggle('active', !isPremYearly);
      if (btnPremYearly) btnPremYearly.classList.toggle('active', isPremYearly);

      const btnMonthlyLegacy = document.getElementById('btnBillingCycleMonthly');
      const btnYearlyLegacy = document.getElementById('btnBillingCycleYearly');
      if (btnMonthlyLegacy) btnMonthlyLegacy.classList.toggle('active', !isSelectedYearly);
      if (btnYearlyLegacy) btnYearlyLegacy.classList.toggle('active', isSelectedYearly);

      const cardPro = document.getElementById('cardPlanPro');
      const cardPremium = document.getElementById('cardPlanPremium');
      if (cardPro) cardPro.classList.toggle('active', tier === 'pro');
      if (cardPremium) cardPremium.classList.toggle('active', tier === 'premium');

      const setTxt = (id, txt) => {
        const el = document.getElementById(id);
        if (el) el.textContent = txt;
      };
      setTxt('lblPlanFreeCloud', this.formatBytesHuman(cfg.freeMaxCloudBytes));
      setTxt('lblPlanFreeGraphs', `각 ${cfg.freeMaxCustomGraphs}개`);
      setTxt('lblPlanFreeRec', `${Math.round((cfg.freeMaxRecordMs || 3600000) / 60000)}분`);
      setTxt('lblPlanFreeShare', `1일 ${cfg.freeShareDailyLimit || 5}개 · ${cfg.freeShareExpiryDays || 3}일 만료`);
      setTxt('lblPlanFreeLive', `1일 ${cfg.freeLiveDailyLimit || 1}회 · ${cfg.freeLiveDurationMin || 10}분`);

      setTxt('lblPlanProPrice', `${proPrice.toLocaleString('ko-KR')}원`);
      setTxt('lblPlanProCycleUnit', proUnitText);
      setTxt('lblPlanProCloud', this.formatBytesHuman(cfg.proMaxCloudBytes));
      setTxt('lblPlanProGraphs', `각 ${cfg.proMaxCustomGraphs}개`);
      setTxt('lblPlanProRec', `${Math.round((cfg.proMaxRecordMs || 3600000) / 60000)}분`);
      setTxt('lblPlanProShareDays', `${cfg.proShareExpiryDays || 7}일 만료`);
      setTxt('lblPlanProLive', `${cfg.proLiveMaxViewers || 3}명`);
      setTxt('lblPlanProPeriodNote', proPeriodNote);
      setTxt('lblPlanProSelectState', tier === 'pro' ? '선택됨' : '선택하기');

      setTxt('lblPlanPremiumPrice', `${premPrice.toLocaleString('ko-KR')}원`);
      setTxt('lblPlanPremiumCycleUnit', premUnitText);
      setTxt('lblPlanPremiumCloud', this.formatBytesHuman(cfg.premiumMaxCloudBytes));
      setTxt('lblPlanPremiumGraphs', `각 ${cfg.premiumMaxCustomGraphs}개`);
      setTxt('lblPlanPremiumRec', `${Math.round((cfg.premiumMaxRecordMs || 3600000) / 60000)}분`);
      setTxt('lblPlanPremiumShare', '영구 링크');
      setTxt('lblPlanPremiumLive', `${cfg.premiumLiveMaxViewers || 5}명`);
      setTxt('lblPlanPremiumPeriodNote', premPeriodNote);
      setTxt('lblPlanPremiumSelectState', tier === 'premium' ? '선택됨' : '선택하기');

      const activeUserTier = this.getUserSubscriptionTier();
      setTxt(
        'lblPlanFreeCurrentState',
        activeUserTier === 'free'
          ? (this.cloudUser ? '현재 이용 중' : '회원가입 즉시 무료 제공')
          : '기본 무료 등급'
      );

      const lblFinalAmt = document.getElementById('lblProModalFinalAmount');
      if (lblFinalAmt) {
        lblFinalAmt.textContent = `${selectedAmount.toLocaleString('ko-KR')}원`;
        lblFinalAmt.classList.toggle('is-premium-selected', tier === 'premium');
      }

      const tierTitle = tier === 'premium' ? 'Premium' : 'Pro';
      const cycleBadgeDays = isSelectedYearly ? '365일' : '30일';
      setTxt('lblProModalPayBtnBadge', `${tierTitle} ${cycleBadgeDays}`);

      const btnPayNow = document.getElementById('btnProModalPayNow');
      if (btnPayNow) {
        btnPayNow.classList.toggle('is-premium-selected', tier === 'premium');
      }
    }

    openProPricingModal(preferredTier = '') {
      if (typeof this._blockActionDuringAudioRecording === 'function' && this._blockActionDuringAudioRecording('', { preserveRecentToast: true })) return;
      const modalPro = document.getElementById('modalProPricing');
      if (!modalPro) return;
      if (this.virtualStylusEl && !this.isAudioPlaying) {
        this.virtualStylusEl.style.display = 'none';
      }
      if (preferredTier === 'premium' || preferredTier === 'pro') {
        this._selectedPricingTier = preferredTier;
      } else if (this.getUserSubscriptionTier() === 'pro') {
        this._selectedPricingTier = 'premium';
      }
      this.syncCloudAuthUI();
      this.syncProPricingModalUI();
      if (this.cloudUser) {
        const inpName = document.getElementById('inputProBuyerName');
        const inpEmail = document.getElementById('inputProBuyerEmail');
        if (inpName && !inpName.value && this.cloudUser.displayName) inpName.value = this.cloudUser.displayName;
        if (inpEmail && !inpEmail.value && this.cloudUser.email) inpEmail.value = this.cloudUser.email;
      }
      modalPro.classList.add('show');
    }

    showPricingLoginRequiredModal(customMsg = '') {
      if (typeof document === 'undefined' || !document.body) return;
      let backdrop = document.getElementById('modalPricingLoginNotice');
      if (!backdrop) {
        backdrop = document.createElement('div');
        backdrop.id = 'modalPricingLoginNotice';
        backdrop.className = 'smart-modal-backdrop pricing-login-notice-backdrop';
        backdrop.addEventListener('click', (e) => {
          if (e.target === backdrop) backdrop.classList.remove('show');
        });
        document.body.appendChild(backdrop);
      }
      const escapeText = (str) => String(str || '').replace(/[&<>"']/g, (ch) => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
      }[ch]));
      const descText = customMsg || '이용권은 로그인한 계정에 적용됩니다. 먼저 로그인 후 결제를 진행해 주세요.';
      backdrop.innerHTML = `
        <div class="smart-modal-card pricing-login-notice-card" role="alertdialog" aria-modal="true" aria-labelledby="lblPricingLoginNoticeTitle">
          <div class="pricing-login-notice-icon" aria-hidden="true">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
              <rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect>
              <path d="M7 11V7a5 5 0 0 1 10 0v4"></path>
            </svg>
          </div>
          <div id="lblPricingLoginNoticeTitle" class="pricing-login-notice-title">로그인이 필요합니다</div>
          <p class="pricing-login-notice-desc">${escapeText(descText)}</p>
          <div class="pricing-login-notice-actions">
            <button type="button" id="btnCancelPricingLoginNotice" class="pricing-login-notice-btn is-secondary">닫기</button>
            <button type="button" id="btnGoPricingLoginNotice" class="pricing-login-notice-btn is-primary">로그인하기</button>
          </div>
        </div>
      `;
      backdrop.classList.add('show');
      const btnCancel = backdrop.querySelector('#btnCancelPricingLoginNotice');
      const btnGo = backdrop.querySelector('#btnGoPricingLoginNotice');
      if (btnCancel) {
        btnCancel.onclick = () => {
          backdrop.classList.remove('show');
        };
      }
      if (btnGo) {
        btnGo.onclick = () => {
          backdrop.classList.remove('show');
          const modalPro = document.getElementById('modalProPricing');
          if (modalPro) modalPro.classList.remove('show');
          this.promptCloudLoginForLibrary('🔑 로그인 또는 회원가입 후 결제를 진행해 주세요.', { returnModal: 'pricing' });
        };
      }
    }

    async requestTossPaymentFromStudio() {
      if (!this.cloudUser || !this.cloudUser.uid) {
        this.showPricingLoginRequiredModal('이용권은 로그인한 계정에 적용됩니다. 먼저 로그인 후 결제를 진행해 주세요.');
        return false;
      }
      if (typeof window.TossPayments !== 'function') {
        this.showTossPaymentResultModal({
          status: 'warning',
          title: '결제 모듈 준비 중',
          message: '결제 모듈을 불러오는 중입니다. 잠시 후 다시 눌러 주세요.'
        });
        return false;
      }
      if (typeof this._ensureFirebaseInitialized === 'function') {
        this._ensureFirebaseInitialized();
      }
      let idToken = '';
      if (typeof this._getFirebaseIdTokenForRest === 'function') {
        idToken = await this._getFirebaseIdTokenForRest(true, true);
        if (!idToken) {
          idToken = await this._getFirebaseIdTokenForRest(true, false);
        }
      }
      if (!idToken && this._fbAuth && this._fbAuth.currentUser && typeof this._fbAuth.currentUser.getIdToken === 'function') {
        try {
          idToken = await this._fbAuth.currentUser.getIdToken(true);
        } catch (e) { }
      }
      if (!idToken) {
        this.showPricingLoginRequiredModal('안전한 결제 인증을 위해 다시 한 번 로그인 후 결제를 진행해 주세요.');
        return false;
      }

      this.syncProPricingModalUI();
      const cfg = this.getSubscriptionQuotaConfig();
      const plan = this._selectedProPlan || {
        code: 'PRO_1M',
        name: 'Graphly Pro 1개월 이용권 (30일)',
        amount: Number(cfg.proMonthlyPrice) || 4900
      };
      const planCode = this._inferPlanCodeFromOrder('', plan.amount, plan.code);
      const planMap = {
        PRO_1M: { amount: Number(cfg.proMonthlyPrice) || 4900, name: 'Graphly Pro 1개월 이용권 (30일)' },
        PRO_1Y: { amount: Number(cfg.proYearlyPrice) || 49000, name: 'Graphly Pro 1년 이용권 (365일)' },
        PREMIUM_1M: { amount: Number(cfg.premiumMonthlyPrice) || 9900, name: 'Graphly Premium 1개월 이용권 (30일)' },
        PREMIUM_1Y: { amount: Number(cfg.premiumYearlyPrice) || 99000, name: 'Graphly Premium 1년 이용권 (365일)' }
      };
      const chosen = planMap[planCode] || planMap.PRO_1M;
      const planAmount = chosen.amount;
      const planName = chosen.name;

      const inpName = document.getElementById('inputProBuyerName');
      const inpEmail = document.getElementById('inputProBuyerEmail');
      const customerName = (inpName && inpName.value ? inpName.value.trim() : '') || this.cloudUser.displayName || '구매자';
      const customerEmail = (inpEmail && inpEmail.value ? inpEmail.value.trim() : '') || this.cloudUser.email || 'help@cubiolab.com';
      const tossClientKey = 'live_ck_Z1aOwX7K8mBMQNM924ba3yQxzvNP';
      const tossPayments = window.TossPayments(tossClientKey);
      const cleanUid = String(this.cloudUser.uid).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 24);
      const orderId = `GRAPHLY_${planCode}_${cleanUid}_${Date.now()}`;
      try {
        localStorage.setItem('graphly_pending_payment_uid', this.cloudUser.uid);
        localStorage.setItem('graphly_pending_payment_plan_code', planCode);
        localStorage.setItem('graphly_pending_payment_plan', planName);
        localStorage.setItem('graphly_pending_payment_id_token', idToken);
      } catch (e) { }

      // 결제 리다이렉트 전 현재 칠판·슬라이드 작업본을 IndexedDB에 안전 백업 (복귀 시 100% 무손실 복원!)
      await this._saveWorkspaceBeforeTossRedirect();

      const baseUrl = window.location.origin + window.location.pathname;
      this._isNavigatingForTossPayment = true;
      tossPayments.requestPayment('카드', {
        amount: planAmount,
        orderId: orderId,
        orderName: `${planName} [${this.cloudUser.email || this.cloudUser.uid}]`,
        customerName: customerName,
        customerEmail: customerEmail,
        successUrl: baseUrl + '?paymentStatus=success',
        failUrl: baseUrl + '?paymentStatus=fail'
      }).catch((err) => {
        this._isNavigatingForTossPayment = false;
        this._clearPendingTossPaymentStorage(true);
        if (err && (err.code === 'USER_CANCEL' || err.code === 'PAY_PROCESS_CANCELED')) return;
        this.showTossPaymentResultModal({
          status: 'error',
          title: '결제 요청 안내',
          message: (err && err.message) ? err.message : '결제 요청 중 오류가 발생했습니다.'
        });
      });
      return true;
    }

    async handleCloudGoogleAuth() {
      if (typeof this._blockActionDuringAudioRecording === 'function' && this._blockActionDuringAudioRecording()) return;
      if (this.cloudUser) {
        await this.requestManualCloudLogout();
        return;
      }
      const lblSettingsAcct = document.getElementById('lblSettingsAccountStatus');
      const showAccountInlineNotice = (msg, isError = false) => {
        this._setAccountAuthInlineStatus(msg, isError);
      };
      if (typeof window !== 'undefined' && window.location && window.location.protocol === 'file:') {
        const fileMsg = '로컬 파일(file://)에서는 Google OAuth가 제한됩니다. graphly.net 또는 아이디 로그인을 이용해 주세요.';
        showAccountInlineNotice(fileMsg, true);
        this.showToast(fileMsg);
        return;
      }
      const inAppInfo = this._detectInAppBrowserInfo();
      if (inAppInfo.isInApp) {
        const curUrl = (typeof window !== 'undefined' && window.location) ? window.location.href : 'https://graphly.net';
        const boxEmailLogin = document.getElementById('cloudEmailLoginBox');
        if (boxEmailLogin) {
          boxEmailLogin.style.display = 'flex';
          this.switchCloudIdAuthTab('login');
        }
        const hasUnsaved = typeof this.hasUnsavedWorkToProtect === 'function' && this.hasUnsavedWorkToProtect();
        if (!hasUnsaved) {
          if (inAppInfo.isAndroid) {
            try {
              window.location.href = 'intent://' + curUrl.replace(/^https?:\/\//i, '') + '#Intent;scheme=https;package=com.android.chrome;end';
            } catch (e) { }
          } else if (inAppInfo.isIOS && inAppInfo.isKakao) {
            try {
              window.location.href = 'kakaotalk://web/openExternal?url=' + encodeURIComponent(curUrl);
            } catch (e) { }
          }
        }
        const guideMsg = hasUnsaved
          ? `${inAppInfo.appName} 브라우저에서는 Google 로그인이 지원되지 않습니다. 외부 브라우저로 이동하면 작성 중인 내용이 초기화되므로, [아이디 로그인] 후 먼저 저장해 주세요.`
          : `${inAppInfo.appName} 브라우저에서는 Google 로그인이 지원되지 않습니다. 우측 메뉴(⋯)에서 외부 브라우저로 열거나 아래 [아이디 로그인]을 이용해 주세요.`;
        showAccountInlineNotice(guideMsg, true);
        if (typeof this.showTossPaymentResultModal === 'function') {
          this.showTossPaymentResultModal({
            status: 'warning',
            title: '인앱 브라우저 로그인 안내',
            message: guideMsg
          });
        } else {
          this.showToast(`⚠️ ${guideMsg}`);
        }
        return;
      }
      if (typeof this._ensureFirebaseInitialized === 'function') {
        this._ensureFirebaseInitialized();
      }
      if (!window.firebase || !this._fbAuth) {
        showAccountInlineNotice('잠시 후 다시 시도해 주세요.', false);
        this.showToast('⚠️ 구글 로그인 모듈을 불러오는 중입니다. 잠시 후 다시 눌러주세요.');
        return;
      }
      const provider = new window.firebase.auth.GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      showAccountInlineNotice('Google 로그인 창을 여는 중...', false);
      const authSeq = this._beginExplicitAuthFlow();
      try { localStorage.setItem('graphly_last_auth_provider', 'google'); } catch (e) { }

      // iOS/iPadOS 홈화면 웹앱(PWA, navigator.standalone === true) 환경에서 Firebase SDK가
      // window.open 대신 분리된 <a target="_blank"> 합성 클릭 및 null 윈도우(new Rn(null))를 반환해
      // 팝업 로그인이 먹통이 되는 현상을 방지하기 위해 팝업 호출 순간 standalone 플래그를 우회
      if (!this._standaloneSpoofActive && typeof window !== 'undefined' && window.navigator && window.navigator.standalone === true) {
        try {
          this._origStandaloneDesc = Object.getOwnPropertyDescriptor(window.navigator, 'standalone') ||
            Object.getOwnPropertyDescriptor(Object.getPrototypeOf(window.navigator), 'standalone') || null;
          Object.defineProperty(window.navigator, 'standalone', {
            get: () => false,
            configurable: true
          });
          this._standaloneSpoofActive = true;
        } catch (e) { }
      }

      try {
        const result = await new Promise((resolve, reject) => {
          let settled = false;
          const finish = (fn, val) => {
            if (settled) return;
            settled = true;
            clearInterval(iv);
            clearTimeout(wd);
            fn(val);
          };
          const iv = setInterval(() => {
            if (this._explicitAuthSeq !== authSeq) {
              finish(reject, { code: 'auth/cancelled-popup-request' });
              return;
            }
            const u = this._fbAuth && this._fbAuth.currentUser;
            if (u && Array.isArray(u.providerData) && u.providerData.some(p => p && p.providerId === 'google.com')) {
              finish(resolve, { user: u });
            }
          }, 800);
          const wd = setTimeout(() => finish(reject, { code: 'auth/popup-closed-by-user' }), 90000);
          this._fbAuth.signInWithPopup(provider).then(r => finish(resolve, r), e => finish(reject, e));
        });
        if (this._explicitAuthSeq !== authSeq) return;
        const authUser = (result && result.user) ? result.user : (this._fbAuth && this._fbAuth.currentUser ? this._fbAuth.currentUser : null);
        if (authUser) {
          this._maybeTrackNewUserSignUp(authUser, 'google', result && result.additionalUserInfo);
          if (lblSettingsAcct) {
            lblSettingsAcct.style.color = '';
            lblSettingsAcct.style.fontSize = '';
            lblSettingsAcct.style.fontWeight = '';
          }
          const normEmail = String(authUser.email || '').trim().toLowerCase();
          const canonicalUid = this._getCanonicalUidForEmail(normEmail, authUser.uid, 'google');
          try { localStorage.setItem('graphly_last_auth_provider', 'google'); } catch (e) { }
          this._applyLoggedInCloudUser({
            uid: canonicalUid,
            rawUid: String(authUser.uid || canonicalUid),
            authProvider: 'google',
            providerLabel: 'Google 로그인',
            loginId: normEmail || authUser.uid,
            displayName: authUser.displayName || (normEmail ? normEmail.split('@')[0] : '사용자'),
            email: normEmail,
            emailVerified: true
          }, true);
          this.showToast(`🎉 환영합니다, ${this.cloudUser.displayName}님! 클라우드 보관함이 동기화되었습니다.`);
        }
      } catch (err) {
        if (this._explicitAuthSeq !== authSeq) return;
        // 팝업 창 닫힘 이벤트 타이밍 차이로 catch로 넘어왔더라도 이미 Firebase 세션에 Google 계정이 인증 완료된 경우 정상 로그인 처리
        const fallbackUser = (this._fbAuth && this._fbAuth.currentUser) ? this._fbAuth.currentUser : null;
        const fallbackHasGoogle = Boolean(fallbackUser && Array.isArray(fallbackUser.providerData) && fallbackUser.providerData.some(p => p && p.providerId === 'google.com'));
        if (fallbackUser && fallbackHasGoogle) {
          this._maybeTrackNewUserSignUp(fallbackUser, 'google');
          if (lblSettingsAcct) {
            lblSettingsAcct.style.color = '';
            lblSettingsAcct.style.fontSize = '';
            lblSettingsAcct.style.fontWeight = '';
          }
          const normEmail = String(fallbackUser.email || '').trim().toLowerCase();
          const canonicalUid = this._getCanonicalUidForEmail(normEmail, fallbackUser.uid, 'google');
          try { localStorage.setItem('graphly_last_auth_provider', 'google'); } catch (e) { }
          this._applyLoggedInCloudUser({
            uid: canonicalUid,
            rawUid: String(fallbackUser.uid || canonicalUid),
            authProvider: 'google',
            providerLabel: 'Google 로그인',
            loginId: normEmail || fallbackUser.uid,
            displayName: fallbackUser.displayName || (normEmail ? normEmail.split('@')[0] : '사용자'),
            email: normEmail,
            emailVerified: true
          }, true);
          return;
        }

        const errCode = (err && err.code) ? String(err.code) : '';
        if (
          errCode === 'auth/popup-blocked' ||
          errCode === 'auth/operation-not-supported-in-this-environment' ||
          errCode === 'auth/web-storage-unsupported'
        ) {
          try {
            showAccountInlineNotice('작업 내용을 임시 보관하고 Google 로그인으로 이동합니다...', false);
            if ((this.isAudioRecording || this._stoppingAudioRecordingPromise) && typeof this.stopAudioRecording === 'function') {
              await (this._stoppingAudioRecordingPromise || this.stopAudioRecording({ silentToast: true })).catch(() => { });
            }
            if (Array.isArray(this._pendingSlideAudioFinalizers) && this._pendingSlideAudioFinalizers.length > 0) {
              await Promise.all(this._pendingSlideAudioFinalizers).catch(() => { });
              this._pendingSlideAudioFinalizers = [];
            }
            await this._saveWorkspaceBeforeTossRedirect();
            try { sessionStorage.setItem('graphly_pending_auth_redirect_v1', String(Date.now())); } catch (_) { }
            this._isNavigatingForTossPayment = true;
            await Promise.race([
              this._fbAuth.signInWithRedirect(provider),
              new Promise((_, rej) => setTimeout(() => rej(new Error('redirect_timeout')), 10000))
            ]);
            return;
          } catch (redirErr) {
            this._isNavigatingForTossPayment = false;
            try { sessionStorage.removeItem('graphly_pending_auth_redirect_v1'); } catch (_) { }
            showAccountInlineNotice('브라우저 팝업 차단을 해제하거나 아래 [아이디 로그인]을 이용해 주세요.', true);
            return;
          }
        }
        if (errCode === 'auth/unauthorized-domain') {
          const curHost = (typeof window !== 'undefined' && window.location && window.location.hostname) ? window.location.hostname : '';
          showAccountInlineNotice(`현재 접속 도메인(${curHost})에서는 Google 로그인을 사용할 수 없습니다.`, true);
          return;
        }
        this.syncCloudAuthUI();
        if (errCode && errCode !== 'auth/popup-closed-by-user' && errCode !== 'auth/cancelled-popup-request') {
          showAccountInlineNotice('Google 로그인 중 오류가 발생했습니다. 다시 시도하거나 아이디 로그인을 이용해 주세요.', true);
        }
        this.showToast('⚠️ 구글 로그인 창이 닫혔거나 취소되었습니다.');
      } finally {
        this._endExplicitAuthFlow(authSeq);
      }
    }

    // 🌟 [필기 스트로크 부동소수점 좌표 경량화 (시각 오차 0.00px, JSON 용량 65% 절감)]
    _compactStrokesArray(strokes) {
      if (!Array.isArray(strokes) || strokes.length === 0) return [];
      const r1 = (v) => Math.round((Number(v) || 0) * 10) / 10;
      const r3 = (v) => Math.round((Number(v) || 0) * 1000) / 1000;
      const r4 = (v) => Math.round((Number(v) || 0) * 10000) / 10000;
      const r2 = (v) => Math.round((Number(v) || 0) * 100) / 100;
      const cloned = JSON.parse(JSON.stringify(strokes));
      for (let i = 0; i < cloned.length; i++) {
        const st = cloned[i];
        if (!st) continue;
        delete st._holdAnchorPx;
        delete st._lastMovePx;
        delete st._shapeHoldDetected;
        if (typeof st.tStart === 'number') st.tStart = Math.round(st.tStart);
        if (typeof st.tEnd === 'number') st.tEnd = Math.round(st.tEnd);
        if (typeof st.erasedAt === 'number') st.erasedAt = Math.round(st.erasedAt);
        if (typeof st._lassoOpStartMs === 'number') st._lassoOpStartMs = Math.round(st._lassoOpStartMs);
        if (typeof st.holdUntil === 'number') st.holdUntil = Math.round(st.holdUntil);
        if (typeof st.shapeSnapAt === 'number') st.shapeSnapAt = Math.round(st.shapeSnapAt);
        if (typeof st.arcLineEndAt === 'number') st.arcLineEndAt = Math.round(st.arcLineEndAt);
        if (typeof st.arcEditStartAt === 'number') st.arcEditStartAt = Math.round(st.arcEditStartAt);
        if (typeof st.zoom === 'number') st.zoom = r3(st.zoom);
        const isBoardCoord = Boolean(st.isBoard);
        const isBoardInkCoord = Boolean(st.isBoard || (st.target || 'board') === 'board');
        if (st.shape && Array.isArray(st.shape.endTrack)) {
          for (let k = 0; k < st.shape.endTrack.length; k++) {
            const ep = st.shape.endTrack[k];
            if (!ep) continue;
            if (typeof ep.t === 'number') ep.t = Math.round(ep.t);
            if (ep.x !== undefined) ep.x = isBoardInkCoord ? r1(ep.x) : r3(ep.x);
            if (ep.y !== undefined) ep.y = isBoardInkCoord ? r1(ep.y) : r3(ep.y);
          }
        }
        if (st.shape && Array.isArray(st.shape.arcTrack)) {
          for (let k = 0; k < st.shape.arcTrack.length; k++) {
            const ap = st.shape.arcTrack[k];
            if (!ap) continue;
            if (typeof ap.t === 'number') ap.t = Math.round(ap.t);
            if (ap.x !== undefined) ap.x = isBoardInkCoord ? r1(ap.x) : r3(ap.x);
            if (ap.y !== undefined) ap.y = isBoardInkCoord ? r1(ap.y) : r3(ap.y);
          }
        }
        if (st.shape && Array.isArray(st.shape.pts)) {
          for (let k = 0; k < st.shape.pts.length; k++) {
            const sp = st.shape.pts[k];
            if (!sp) continue;
            if (sp.x !== undefined) sp.x = isBoardInkCoord ? r1(sp.x) : r3(sp.x);
            if (sp.y !== undefined) sp.y = isBoardInkCoord ? r1(sp.y) : r3(sp.y);
          }
        }
        if (Array.isArray(st.points)) {
          for (let j = 0; j < st.points.length; j++) {
            const pt = st.points[j];
            if (!pt) continue;
            if (pt.x !== undefined) pt.x = isBoardCoord ? r1(pt.x) : r3(pt.x);
            if (pt.y !== undefined) pt.y = isBoardCoord ? r1(pt.y) : r3(pt.y);
            if (pt.nx !== undefined) pt.nx = r4(pt.nx);
            if (pt.ny !== undefined) pt.ny = r4(pt.ny);
            if (pt.mx !== undefined) pt.mx = r3(pt.mx);
            if (pt.my !== undefined) pt.my = r3(pt.my);
            if (pt.p !== undefined) {
              const rp = r2(pt.p);
              if (Math.abs(rp - 0.5) < 0.005) {
                delete pt.p;
              } else {
                pt.p = rp;
              }
            }
            if (pt.t !== undefined) pt.t = Math.round(pt.t);
          }
        }
      }
      return cloned;
    }

    _getCompactHistoryObject() {
      const raw = JSON.parse(this.getHistorySnapshot());
      const viewerOverlayEl = (typeof document !== 'undefined') ? document.getElementById('smartNoteViewerOverlay') : null;
      const isViewerOpen = Boolean(viewerOverlayEl && viewerOverlayEl.style.display !== 'none');
      raw.authorStageW = (isViewerOpen && this._restoredAuthorStageW >= 800)
        ? Math.round(this._restoredAuthorStageW)
        : Math.max(800, Math.round(this.screenWidth || window.innerWidth || 1280));
      raw.authorStageH = (isViewerOpen && this._restoredAuthorStageH >= 500)
        ? Math.round(this._restoredAuthorStageH)
        : Math.max(500, Math.round(this.screenHeight || window.innerHeight || 720));
      if (Array.isArray(raw.inkStrokes)) {
        raw.inkStrokes = this._compactStrokesArray(raw.inkStrokes);
      }
      if (Array.isArray(raw.graphs)) {
        raw.graphs.forEach(g => { if (g) delete g._screenPts; });
      }
      return raw;
    }

    // 🌟 [음성 싱크 패키지 초경량 델타 압축 & 중복 오디오 제거 엔진 (18MB ➔ ~0.5MB, 97% 다이어트)]
    _compactAudioSyncData(syncData, ownerSlide = null) {
      if (!syncData || typeof syncData !== 'object') return null;
      if (
        syncData._compact &&
        !syncData._expanded &&
        !syncData.audioDataUrl &&
        !syncData.cardAssetPool &&
        !(syncData.archivedPdfBoards && typeof syncData.archivedPdfBoards === 'object' && Object.keys(syncData.archivedPdfBoards).length === 0)
      ) {
        return this._fastCloneSlideValue(syncData);
      }
      const workingSrc = syncData._expanded ? syncData : this._fastCloneSlideValue(syncData);
      this._expandAudioSyncData(workingSrc);
      const out = this._fastCloneSlideValue(workingSrc);
      delete out._expanded;

      // 1) 오디오 데이터 중복 제거: audioSegments[0].audioDataUrl가 있으면 최상위 audioDataUrl 중복 저장 생략
      if (Array.isArray(out.audioSegments) && out.audioSegments.length > 0 && out.audioSegments[0] && out.audioSegments[0].audioDataUrl) {
        out.audioDataUrl = '';
      }

      // 2) 레이저/지우개 스트로크 좌표 경량화 및 닫힌 카드 에셋 풀 중복 이미지 제거(0-Byte Deduplication)
      out.laserStrokes = this._compactStrokesArray(out.laserStrokes || []);
      out.erasedStrokes = this._compactStrokesArray(out.erasedStrokes || []);
      if (out.cardAssetPool && typeof out.cardAssetPool === 'object') {
        const hasSlideCtx = Boolean(ownerSlide && typeof ownerSlide === 'object');
        const slideHistObj = hasSlideCtx ? this._parseSlideHistoryObjectSafe(ownerSlide) : null;
        const slideBoardStrokes = (slideHistObj && Array.isArray(slideHistObj.inkStrokes)) ? slideHistObj.inkStrokes : [];
        const allKnownStrokes = hasSlideCtx
          ? [...slideBoardStrokes, ...(out.erasedStrokes || [])]
          : [...(out.erasedStrokes || [])];
        const liveProbUids = new Set();
        if (hasSlideCtx) {
          const pc = ownerSlide.primaryProblemCard;
          if (pc && typeof pc === 'object' && pc.cardUid) {
            liveProbUids.add(String(pc.cardUid));
          }
          if (Array.isArray(ownerSlide.extraProblems)) {
            ownerSlide.extraProblems.forEach(ep => {
              if (ep && ep.cardUid) liveProbUids.add(String(ep.cardUid));
            });
          }
        }
        Object.keys(out.cardAssetPool).forEach(uid => {
          const entry = out.cardAssetPool[uid];
          if (!entry) return;
          if (Array.isArray(entry.cardStrokes)) {
            entry.cardStrokes = this._compactStrokesArray(entry.cardStrokes);
          }
          if (entry.kind === 'prob' && liveProbUids.has(String(uid))) {
            // 현재 슬라이드에 동일 cardUid로 살아 있는 문제 카드는 slide.primaryProblemCard / extraProblems에서 자동 공급되므로 중복 제거!
            delete out.cardAssetPool[uid];
            return;
          }
          if (entry.kind === 'prob' && entry.dataUrl) {
            const isRealRasterUrl = (typeof entry.dataUrl === 'string' && entry.dataUrl.startsWith('data:image/') && entry.dataUrl.length > 256);
            const matchedStamp = isRealRasterUrl
              ? allKnownStrokes.find(
                s => s && s.id && s.isProblemStamp && s.graphStamp && s.graphStamp.dataUrl === entry.dataUrl
              )
              : null;
            if (matchedStamp) {
              entry.stampRefId = matchedStamp.id;
              delete entry.dataUrl;
            }
          } else if (!entry.dataUrl) {
            delete entry.dataUrl;
          }
        });
        if (Object.keys(out.cardAssetPool).length === 0) {
          delete out.cardAssetPool;
        }
      }
      if (out.archivedPdfBoards && typeof out.archivedPdfBoards === 'object' && Object.keys(out.archivedPdfBoards).length === 0) {
        delete out.archivedPdfBoards;
      }

      // 3) 타임라인 state 키프레임 델타(Delta) 압축 및 커서 이벤트 경량화
      const r1 = (v) => Math.round((Number(v) || 0) * 10) / 10;
      const r3 = (v) => Math.round((Number(v) || 0) * 1000) / 1000;
      const r4 = (v) => Math.round((Number(v) || 0) * 10000) / 10000;
      let lastState = out.initialState || null;
      if (Array.isArray(out.timeline)) {
        const compactTimeline = [];
        let lastCursorColor = '#00d2d3';
        let lastCursorKind = 'pen';
        let lastCursorPt = '';
        for (let i = 0; i < out.timeline.length; i++) {
          const ev = out.timeline[i];
          if (!ev) continue;
          if (ev.type === 'state' && ev.state) {
            if (!lastState) {
              lastState = ev.state;
              compactTimeline.push({ t: Math.round(ev.t || 0), type: 'state', state: ev.state });
            } else {
              const delta = { _d: 1 };
              let changedCount = 0;
              const keys = Object.keys(ev.state);
              for (let kIdx = 0; kIdx < keys.length; kIdx++) {
                const k = keys[kIdx];
                const vCur = ev.state[k];
                const vPrev = lastState[k];
                if (typeof vCur === 'object' && vCur !== null) {
                  if (JSON.stringify(vCur) !== JSON.stringify(vPrev)) {
                    delta[k] = vCur;
                    changedCount++;
                  }
                } else if (vCur !== vPrev) {
                  delta[k] = vCur;
                  changedCount++;
                }
              }
              lastState = ev.state;
              if (changedCount > 0) {
                compactTimeline.push({ t: Math.round(ev.t || 0), type: 'state', state: delta });
              }
            }
          } else if (ev.type === 'cursor') {
            const cEv = { ...ev, t: Math.round(ev.t || 0) };
            if (typeof cEv.x === 'number') cEv.x = cEv.isBoard ? r1(cEv.x) : r3(cEv.x);
            if (typeof cEv.y === 'number') cEv.y = cEv.isBoard ? r1(cEv.y) : r3(cEv.y);
            if (typeof cEv.bx === 'number') cEv.bx = r1(cEv.bx);
            if (typeof cEv.by === 'number') cEv.by = r1(cEv.by);
            if (typeof cEv.nx === 'number') cEv.nx = r4(cEv.nx);
            if (typeof cEv.ny === 'number') cEv.ny = r4(cEv.ny);
            if (typeof cEv.tkNx === 'number') cEv.tkNx = r4(cEv.tkNx);
            if (typeof cEv.tkNy === 'number') cEv.tkNy = r4(cEv.tkNy);
            if (cEv.isBoard && typeof cEv.bx === 'number' && typeof cEv.x === 'number' && Math.abs(cEv.bx - cEv.x) < 0.05 && Math.abs(cEv.by - cEv.y) < 0.05) {
              delete cEv.bx;
              delete cEv.by;
            }
            if (cEv.color === lastCursorColor) {
              delete cEv.color;
            } else if (cEv.color) {
              lastCursorColor = cEv.color;
            }
            if (cEv.cursorKind === lastCursorKind) {
              delete cEv.cursorKind;
            } else if (cEv.cursorKind) {
              lastCursorKind = cEv.cursorKind;
            }
            if (cEv.pt) {
              if (cEv.pt === lastCursorPt) {
                delete cEv.pt;
              } else {
                lastCursorPt = cEv.pt;
              }
            }
            if (!cEv.isDrawing) delete cEv.isDrawing;
            if (cEv.isBoard === false) delete cEv.isBoard;
            compactTimeline.push(cEv);
          } else {
            compactTimeline.push(ev);
          }
        }
        out.timeline = compactTimeline;
      }

      // 4) finalState도 마지막 타임라인 상태(lastState) 대비 변경된 필드만 델타 저장
      if (out.finalState && typeof out.finalState === 'object' && lastState && typeof lastState === 'object' && !out.finalState._d) {
        const fDelta = { _d: 1 };
        const fKeys = Object.keys(out.finalState);
        for (let kIdx = 0; kIdx < fKeys.length; kIdx++) {
          const k = fKeys[kIdx];
          const vCur = out.finalState[k];
          const vPrev = lastState[k];
          if (typeof vCur === 'object' && vCur !== null) {
            if (JSON.stringify(vCur) !== JSON.stringify(vPrev)) {
              fDelta[k] = vCur;
            }
          } else if (vCur !== vPrev) {
            fDelta[k] = vCur;
          }
        }
        out.finalState = fDelta;
      }

      out._compact = 1;
      return out;
    }

    _expandAudioSyncData(syncData) {
      if (!syncData || typeof syncData !== 'object') return syncData;
      if (!syncData.audioDataUrl && Array.isArray(syncData.audioSegments) && syncData.audioSegments[0] && syncData.audioSegments[0].audioDataUrl) {
        syncData.audioDataUrl = syncData.audioSegments[0].audioDataUrl;
      }
      if (syncData._expanded) return syncData;
      const hasDelta = Boolean(
        syncData._compact ||
        (syncData.finalState && syncData.finalState._d) ||
        (Array.isArray(syncData.timeline) && syncData.timeline.some(ev => ev && ev.type === 'state' && ev.state && ev.state._d))
      );
      if (hasDelta) {
        let runningState = syncData.initialState ? JSON.parse(JSON.stringify(syncData.initialState)) : {};
        let runningColor = '#00d2d3';
        let runningCursorKind = 'pen';
        let runningCursorPt = '';
        if (Array.isArray(syncData.timeline)) {
          for (let i = 0; i < syncData.timeline.length; i++) {
            const ev = syncData.timeline[i];
            if (!ev) continue;
            if (ev.type === 'state' && ev.state) {
              if (ev.state._d) {
                const full = { ...runningState, ...ev.state };
                delete full._d;
                ev.state = JSON.parse(JSON.stringify(full));
              }
              runningState = ev.state;
            } else if (ev.type === 'cursor') {
              if (ev.color) {
                runningColor = ev.color;
              } else {
                ev.color = runningColor;
              }
              if (ev.cursorKind) {
                runningCursorKind = ev.cursorKind;
              } else {
                ev.cursorKind = runningCursorKind;
              }
              if (ev.pt) {
                runningCursorPt = ev.pt;
              } else if (runningCursorPt) {
                ev.pt = runningCursorPt;
              }
              ev.isDrawing = Boolean(ev.isDrawing);
              if (!ev.uiScreen && !ev.cardKey && ev.isBoard === undefined) {
                ev.isBoard = false;
              }
              if (ev.isBoard && ev.bx === undefined && typeof ev.x === 'number') {
                ev.bx = ev.x;
                ev.by = ev.y;
              }
            }
          }
        }
        if (syncData.finalState && syncData.finalState._d) {
          const fullFinal = { ...runningState, ...syncData.finalState };
          delete fullFinal._d;
          syncData.finalState = JSON.parse(JSON.stringify(fullFinal));
        }
        delete syncData._compact;
      }
      try {
        Object.defineProperty(syncData, '_expanded', { value: true, enumerable: false, configurable: true, writable: true });
      } catch (e) { }
      return syncData;
    }

    _isTransientSlideRuntimeKey(k) {
      return (
        k === '_runtimeUndoStack' ||
        k === '_runtimeRedoStack' ||
        k === '_inkLruId' ||
        k === '_viewerBlobUrl' ||
        k === '_viewerPaperBlobUrl' ||
        k === '_viewerPaperCanvas' ||
        k === '_viewerPaperRenderPromise' ||
        k === '_viewerDynamicSnapGenerated'
      );
    }

    _stripEnumerableSlideRuntimeProps(slidesOrSlide) {
      const list = Array.isArray(slidesOrSlide) ? slidesOrSlide : (slidesOrSlide ? [slidesOrSlide] : []);
      const propIsEnum = Object.prototype.propertyIsEnumerable;
      for (let i = 0; i < list.length; i++) {
        const s = list[i];
        if (!s || typeof s !== 'object') continue;
        const keys = Object.keys(s);
        for (let j = 0; j < keys.length; j++) {
          const k = keys[j];
          if (this._isTransientSlideRuntimeKey(k) && propIsEnum.call(s, k)) {
            delete s[k];
          }
        }
      }
      return slidesOrSlide;
    }

    _deleteAllSlideRuntimeProps(slidesOrSlide) {
      const list = Array.isArray(slidesOrSlide) ? slidesOrSlide : (slidesOrSlide ? [slidesOrSlide] : []);
      const liveSlides = (this._viewerPkg && Array.isArray(this._viewerPkg.playlistSlides) && typeof this._isSmartNoteViewerOverlayOpen === 'function' && this._isSmartNoteViewerOverlayOpen())
        ? new Set(this._viewerPkg.playlistSlides)
        : null;
      for (let i = 0; i < list.length; i++) {
        const s = list[i];
        if (!s || typeof s !== 'object') continue;
        delete s._runtimeUndoStack;
        delete s._runtimeRedoStack;
        delete s._inkLruId;
        if (!liveSlides || !liveSlides.has(s)) {
          if ((s._viewerBlobUrl || s._viewerPaperBlobUrl || s._viewerPaperCanvas) && typeof this._revokeSlideViewerBlobUrl === 'function') {
            this._revokeSlideViewerBlobUrl(s);
          }
          delete s._viewerBlobUrl;
          delete s._viewerPaperBlobUrl;
          delete s._viewerPaperCanvas;
          delete s._viewerPaperRenderPromise;
          delete s._viewerDynamicSnapGenerated;
        }
      }
      return slidesOrSlide;
    }

    _setHiddenSlideUndoStacks(slideObj, undoArr, redoArr) {
      if (!slideObj || typeof slideObj !== 'object') return;
      try {
        if (undoArr !== undefined) {
          Object.defineProperty(slideObj, '_runtimeUndoStack', {
            value: Array.isArray(undoArr) ? undoArr : [],
            writable: true,
            configurable: true,
            enumerable: false
          });
        }
        if (redoArr !== undefined) {
          Object.defineProperty(slideObj, '_runtimeRedoStack', {
            value: Array.isArray(redoArr) ? redoArr : [],
            writable: true,
            configurable: true,
            enumerable: false
          });
        }
      } catch (_) { }
    }

    _fastCloneSlideValue(val) {
      if (val === null || typeof val !== 'object') return val;
      if (typeof Node !== 'undefined' && val instanceof Node) return null;
      if (typeof Blob !== 'undefined' && val instanceof Blob) return val;
      if (typeof ArrayBuffer !== 'undefined') {
        if (ArrayBuffer.isView(val)) return typeof val.slice === 'function' ? val.slice() : val;
        if (val instanceof ArrayBuffer) return val.slice(0);
      }
      if (Array.isArray(val)) {
        const len = val.length;
        const out = new Array(len);
        for (let i = 0; i < len; i++) {
          out[i] = this._fastCloneSlideValue(val[i]);
        }
        return out;
      }
      const copy = {};
      const keys = Object.keys(val);
      for (let i = 0; i < keys.length; i++) {
        const k = keys[i];
        if (this._isTransientSlideRuntimeKey(k)) continue;
        copy[k] = this._fastCloneSlideValue(val[k]);
      }
      return copy;
    }

    _hasPureVectorGraphsInSnap(snapRaw) {
      if (!snapRaw) return false;
      let parsed = snapRaw;
      if (typeof snapRaw === 'string') {
        try { parsed = JSON.parse(snapRaw); } catch (_) { return false; }
      }
      return Boolean(parsed && typeof parsed === 'object' && !this._isToolkitCard(parsed) && Array.isArray(parsed.graphs) && parsed.graphs.length > 0);
    }

    _getOrCreateSlideProblemImageCached(safeSrc) {
      if (!safeSrc || typeof Image === 'undefined') return null;
      const cacheKey = `${safeSrc.length}:${safeSrc.slice(0, 48)}:${safeSrc.slice(-64)}`;
      if (!this._slideProblemImgCache) this._slideProblemImgCache = new Map();
      if (this._slideProblemImgCache.has(cacheKey)) {
        const hit = this._slideProblemImgCache.get(cacheKey);
        if (hit && hit.src === safeSrc) {
          this._slideProblemImgCache.delete(cacheKey);
          this._slideProblemImgCache.set(cacheKey, hit);
          return hit;
        }
        this._slideProblemImgCache.delete(cacheKey);
      }
      while (this._slideProblemImgCache.size >= 6) {
        const oldestK = this._slideProblemImgCache.keys().next().value;
        if (oldestK === undefined) break;
        const oldIm = this._slideProblemImgCache.get(oldestK);
        this._slideProblemImgCache.delete(oldestK);
        if (oldIm && oldIm !== this.problemCardImage) {
          try { oldIm.onload = null; oldIm.onerror = null; oldIm.src = ''; } catch (_) { }
        }
      }
      const imgObj = new Image();
      imgObj.decoding = 'async';
      imgObj.src = safeSrc;
      this._slideProblemImgCache.set(cacheKey, imgObj);
      return imgObj;
    }

    _clearSlideProblemImageCache() {
      if (!this._slideProblemImgCache) return;
      for (const im of this._slideProblemImgCache.values()) {
        if (im) {
          try { im.onload = null; im.onerror = null; im.src = ''; } catch (_) { }
        }
      }
      this._slideProblemImgCache.clear();
    }

    _computeLiveWorkspaceFastSignature() {
      let h = 2166136261 >>> 0;
      const mix = (n) => {
        h ^= (n | 0);
        h = Math.imul(h, 16777619) >>> 0;
      };
      const mixStr = (s) => {
        if (s === null || s === undefined || s === '') return;
        const str = typeof s === 'string' ? s : String(s);
        const l = str.length;
        mix(l);
        const step = l > 24 ? Math.floor(l / 12) : 1;
        for (let i = 0; i < l; i += step) mix(str.charCodeAt(i));
      };
      const mixStrFull = (s) => {
        if (s === null || s === undefined || s === '') return;
        const str = typeof s === 'string' ? s : String(s);
        const l = str.length;
        mix(l);
        for (let i = 0; i < l; i++) mix(str.charCodeAt(i));
      };
      const mixPdfAnchor = (anc) => {
        if (!anc || typeof anc !== 'object') {
          mix(0);
          return;
        }
        mix(1);
        mix(Math.round((anc.mx || 0) * 1000));
        mix(Math.round((anc.my || 0) * 1000));
        mix(Math.round((anc.unitScale || 0) * 100));
      };
      const mixStickers = (arr) => {
        const list = Array.isArray(arr) ? arr : [];
        mix(list.length);
        for (let i = 0; i < list.length; i++) {
          const stk = list[i];
          if (!stk) continue;
          mix((stk.revealed ? 1 : 0) | (stk.onPdfBoard ? 2 : 0));
          mixStr(stk.target || '');
          mixStrFull(stk.text || stk.label || '');
          mixStr(stk.color || stk.bgColor || '');
          if (stk.fontSize !== undefined) mix(Math.round((Number(stk.fontSize) || 0) * 10));
          if (stk.x1 !== undefined || stk.y1 !== undefined || stk.x2 !== undefined || stk.y2 !== undefined) {
            mix(Math.round((stk.x1 || 0) * 1000));
            mix(Math.round((stk.y1 || 0) * 1000));
            mix(Math.round((stk.x2 || 0) * 1000));
            mix(Math.round((stk.y2 || 0) * 1000));
          } else if (stk.nx !== undefined || stk.ny !== undefined) {
            mix(Math.round((stk.nx || 0) * 10000));
            mix(Math.round((stk.ny || 0) * 10000));
            mix(Math.round((stk.nw || 0) * 10000));
            mix(Math.round((stk.nh || 0) * 10000));
          } else {
            mix(Math.round((stk.x || 0) * 100));
            mix(Math.round((stk.y || 0) * 100));
            mix(Math.round((stk.w || 0) * 100));
            mix(Math.round((stk.h || 0) * 100));
          }
        }
      };
      const mixPiecewiseState = (pwMap, pwInc, isPeriodic, stepY, isLocked) => {
        mix((isPeriodic ? 1 : 0) | (isLocked ? 2 : 0));
        mix(Math.round((Number(stepY) || 0) * 1000));
        if (pwMap && typeof pwMap === 'object') {
          const keys = Object.keys(pwMap);
          keys.sort();
          mix(keys.length);
          for (let ki = 0; ki < keys.length; ki++) {
            const k = keys[ki];
            mixStr(k);
            mixStr(pwMap[k]);
          }
        } else {
          mix(0);
        }
        if (Array.isArray(pwInc)) {
          mix(pwInc.length);
          for (let ii = 0; ii < pwInc.length; ii++) {
            const inc = pwInc[ii];
            if (inc && typeof inc === 'object') {
              mix((inc.left ? 1 : 0) | (inc.right ? 2 : 0));
            } else {
              mix(inc ? 1 : 0);
            }
          }
        } else {
          mix(0);
        }
      };
      const mixGraphObj = (g) => {
        if (!g) return;
        mixStr(g.id);
        mixStr(g.type || '');
        mixStr(g.baseFuncType || '');
        mixStr(g.color || '');
        mixStrFull(g.customExpr || '');
        mixStr(g.label || '');
        mix(Math.round((Number(g.lineWidth) || 2.8) * 10));
        mix(
          (g.isAbsolute ? 1 : 0) |
          (g.isFrozen ? 2 : 0) |
          (g.isTransposedYX ? 4 : 0) |
          (g.isAbsPristine ? 8 : 0) |
          (g.visible === false ? 16 : 0) |
          (g.showAsymptotes ? 32 : 0) |
          (g.showExtrema ? 64 : 0) |
          (g.isDashed ? 128 : 0) |
          (g.frozenInvertH ? 256 : 0) |
          (g.frozenInvertV ? 512 : 0) |
          (g.frozenAbsolute ? 1024 : 0) |
          (g.isIndependent ? 2048 : 0)
        );
        if (Array.isArray(g.handles)) {
          mix(g.handles.length);
          for (let j = 0; j < g.handles.length; j++) {
            const hd = g.handles[j];
            if (hd) {
              mix(Math.round((hd.x || 0) * 1000));
              mix(Math.round((hd.y || 0) * 1000));
              mixStrFull(hd.rawExpr || '');
              mixStr(hd.label || '');
            }
          }
        }
        if (g.freezeOffset) {
          mix(Math.round((g.freezeOffset.x || 0) * 1000));
          mix(Math.round((g.freezeOffset.y || 0) * 1000));
        }
        const trs = Array.isArray(g.transforms) ? g.transforms : [];
        mix(trs.length);
        for (let ti = 0; ti < trs.length; ti++) {
          const tr = trs[ti];
          if (tr) {
            mix(tr.abs ? 1 : 0);
            if (tr.offset) {
              mix(Math.round((tr.offset.x || 0) * 1000));
              mix(Math.round((tr.offset.y || 0) * 1000));
            }
          }
        }
      };
      const mixDropLines = (dls) => {
        const list = Array.isArray(dls) ? dls : [];
        mix(list.length);
        for (let di = 0; di < list.length; di++) {
          const dl = list[di];
          if (dl) {
            mix(Math.round((dl.sourceX || 0) * 1000));
            mix(Math.round((dl.sourceY || 0) * 1000));
            mixStrFull(dl.labelX || '');
            mixStrFull(dl.labelY || '');
            mixStr(dl.style || '');
            mixStr(dl.color || '');
            mix(
              (dl.showX !== false ? 1 : 0) |
              (dl.showY !== false ? 2 : 0) |
              (dl.showPoint !== false ? 4 : 0) |
              (dl.isFilled !== false ? 8 : 0)
            );
          }
        }
      };
      const mixTextLabels = (tls) => {
        const list = Array.isArray(tls) ? tls : [];
        mix(list.length);
        for (let li = 0; li < list.length; li++) {
          const tl = list[li];
          if (tl) {
            mixStrFull(tl.text || '');
            mix(Math.round((tl.mathX || 0) * 1000));
            mix(Math.round((tl.mathY || 0) * 1000));
            mixStr(tl.color || '');
            if (tl.fontSize !== undefined) mix(Math.round((Number(tl.fontSize) || 0) * 10));
          }
        }
      };
      const mixPointCoord = (pt) => {
        if (!pt) return;
        if (pt.nx !== undefined || pt.ny !== undefined) {
          mix(Math.round((pt.nx || 0) * 10000));
          mix(Math.round((pt.ny || 0) * 10000));
        } else {
          mix(Math.round((pt.x || 0) * 1000));
          mix(Math.round((pt.y || 0) * 1000));
        }
      };
      const mixStrokeList = (arr, allowStampInner = true) => {
        const list = Array.isArray(arr) ? arr : [];
        mix(list.length);
        for (let i = 0; i < list.length; i++) {
          const s = list[i];
          if (!s) continue;
          mixStr(s.id || '');
          mixStr(s.color || '');
          mixStr(s.tool || '');
          mixStr(s.target || '');
          mix(Math.round((Number(s.size) || 0) * 20));
          mix(Math.round((Number(s.highlighterSize) || 0) * 20));
          mix(
            (s.isDashed ? 1 : 0) |
            (s.isHighlighter ? 2 : 0) |
            (s.onPdfBoard ? 4 : 0) |
            (s.isGraphStamp ? 8 : 0) |
            (s.isProblemStamp ? 16 : 0)
          );
          const pts = s.points;
          const pLen = Array.isArray(pts) ? pts.length : 0;
          mix(pLen);
          if (pLen > 0) {
            mixPointCoord(pts[0]);
            if (pLen > 3) mixPointCoord(pts[pLen >> 2]);
            if (pLen > 2) mixPointCoord(pts[pLen >> 1]);
            if (pLen > 1) mixPointCoord(pts[pLen - 1]);
          }
          const sh = s.shape || s.cardShape;
          if (sh && typeof sh === 'object') {
            mixStr(sh.type || '');
            if (sh.start) mixPointCoord(sh.start);
            if (sh.end) mixPointCoord(sh.end);
            if (sh.min) mixPointCoord(sh.min);
            if (sh.max) mixPointCoord(sh.max);
            if (sh.center) mixPointCoord(sh.center);
            if (sh.radius !== undefined || sh.r !== undefined) {
              mix(Math.round((Number(sh.radius !== undefined ? sh.radius : sh.r) || 0) * 1000));
            }
            if (sh.rx !== undefined || sh.ry !== undefined) {
              mix(Math.round((Number(sh.rx) || 0) * 1000));
              mix(Math.round((Number(sh.ry) || 0) * 1000));
            }
            const sPts = sh.pts;
            const spLen = Array.isArray(sPts) ? sPts.length : 0;
            if (spLen > 0) {
              mix(spLen);
              mixPointCoord(sPts[0]);
              if (spLen > 2) mixPointCoord(sPts[spLen >> 1]);
              if (spLen > 1) mixPointCoord(sPts[spLen - 1]);
            }
          }
          if (allowStampInner && s.graphStamp && typeof s.graphStamp === 'object') {
            const gst = s.graphStamp;
            mix(gst.dataUrl ? gst.dataUrl.length : 0);
            mix(Math.round((gst.logicalW || 0) * 10));
            mix(Math.round((gst.logicalH || 0) * 10));
            if (Array.isArray(gst.cardStrokes)) mixStrokeList(gst.cardStrokes, false);
            if (Array.isArray(gst.cardStickers)) mixStickers(gst.cardStickers);
          }
        }
      };
      const mixPipSnap = (ps) => {
        if (!ps || typeof ps !== 'object') return;
        mix(Math.round((ps.panX || 0) * 10));
        mix(Math.round((ps.panY || 0) * 10));
        mix(Math.round((ps.zoomLevel || 1) * 1000));
        mix(Math.round((ps.xSpan || 0) * 100));
        mix(Math.round((ps.ySpan || 0) * 100));
        mixStrFull(ps.axisLabelX || 'x');
        mixStrFull(ps.axisLabelY || 'y');
        if (ps.textLabelFontSize !== undefined) {
          mix(Math.round((Number(ps.textLabelFontSize) || 0) * 10));
        }
        mix(
          (ps.isPipLocked ? 1 : 0) |
          (ps.showAxes !== false ? 2 : 0) |
          (ps.showXAxis !== false ? 4 : 0) |
          (ps.showYAxis !== false ? 8 : 0) |
          (ps.showGuides ? 16 : 0) |
          (ps.showGridNumbers ? 32 : 0) |
          (ps.showInverseGuide ? 64 : 0) |
          (ps.usePiecewise ? 128 : 0)
        );
        if (Array.isArray(ps.piecewiseBoundaries)) {
          mix(ps.piecewiseBoundaries.length);
          for (let bi = 0; bi < ps.piecewiseBoundaries.length; bi++) {
            mix(Math.round((ps.piecewiseBoundaries[bi] || 0) * 100));
          }
        }
        mixPiecewiseState(ps.piecewiseFuncMap, ps.piecewiseInclusions, ps.isPiecewisePeriodic, ps.periodicStepY, ps.isPiecewiseLocked);
        const pgs = Array.isArray(ps.graphs) ? ps.graphs : [];
        mix(pgs.length);
        for (let gi = 0; gi < pgs.length; gi++) {
          mixGraphObj(pgs[gi]);
        }
        mixDropLines(ps.dropLines);
        mixTextLabels(ps.textLabels);
        if (this._isToolkitCard(ps)) {
          const tkMeta = this._getToolkitCardMeta(ps);
          if (tkMeta) {
            mixStrFull(tkMeta.toolId || '');
            if (tkMeta.state) {
              try { mixStrFull(JSON.stringify(tkMeta.state)); } catch (_) { }
            }
          }
        }
      };
      mix(this.isGraphCovered ? 1 : 0);
      mixStr(this.currentThemeKey || '');
      mixStr(this.boardPaperType || '');
      mix(this.isMonochromeMode ? 1 : 0);
      if (!this.isGraphCovered && this._editingGraphCardTarget) {
        mixStr(this._editingGraphCardTarget === 'primary'
          ? 'primary'
          : (this._editingGraphCardTarget.cardUid || ''));
      }
      mix(Math.round((this.panX || 0) * 10));
      mix(Math.round((this.panY || 0) * 10));
      mix(Math.round((this.zoomLevel || 1) * 1000));
      mix(Math.round((this.xSpan || 0) * 100));
      mix(Math.round((this.ySpan || 0) * 100));
      mix(Math.round((this.boardPanX || 0) * 10));
      mix(Math.round((this.boardPanY || 0) * 10));
      mix(Math.round((this.boardZoom || 1) * 1000));
      mix(Math.round((this.boardZoomOffsetX || 0) * 10));
      mix(Math.round((this.boardZoomOffsetY || 0) * 10));
      mixStrFull(this.axisLabelX || 'x');
      mixStrFull(this.axisLabelY || 'y');
      mix(Math.round((Number(this.textLabelFontSize) || 0) * 10));
      mix((this.showAxes ? 1 : 0) | (this.showXAxis !== false ? 2 : 0) | (this.showYAxis !== false ? 4 : 0) | (this.showGuides ? 8 : 0) | (this.showGridNumbers ? 16 : 0) | (this.showInverseGuide ? 32 : 0) | (this.usePiecewise ? 64 : 0));
      if (Array.isArray(this.piecewiseBoundaries)) {
        mix(this.piecewiseBoundaries.length);
        for (let i = 0; i < this.piecewiseBoundaries.length; i++) mix(Math.round((this.piecewiseBoundaries[i] || 0) * 100));
      }
      mixPiecewiseState(this.piecewiseFuncMap, this.piecewiseInclusions, this.isPiecewisePeriodic, this.periodicStepY, this.isPiecewiseLocked);
      const gs = Array.isArray(this.graphs) ? this.graphs : [];
      mix(gs.length);
      for (let i = 0; i < gs.length; i++) {
        mixGraphObj(gs[i]);
      }
      mixDropLines(this.dropLines);
      mixTextLabels(this.textLabels);
      if (typeof this._coveredGraphStateBackup === 'string') {
        mixStrFull(this._coveredGraphStateBackup);
      } else if (this._coveredGraphStateBackup && typeof this._coveredGraphStateBackup === 'object') {
        mixPipSnap(this._coveredGraphStateBackup);
      } else {
        mix(0);
      }
      const inks = Array.isArray(this.inkStrokes) ? this.inkStrokes : [];
      mixStrokeList(inks, true);
      mixStickers(this.boardStickers);

      const pWidget = document.getElementById('problemCardWidget');
      if (pWidget && this.problemCardData) {
        mix(1);
        mixStr(this.problemCardUid || pWidget._cardUid || '');
        const pTitleEl = document.getElementById('problemCardTitle');
        mixStrFull(pTitleEl ? pTitleEl.textContent : '');
        mixStr(this.problemCardData.imgUrl ? String(this.problemCardData.imgUrl.length) : '');
        mix(Math.round((this.problemCardAspect || 0) * 1000));
        mix(Math.round(this.problemCardBaseX || 0));
        mix(Math.round(this.problemCardBaseY || 0));
        mixPdfAnchor(pWidget._pdfAnchor || this.problemCardPdfAnchor);
        mixStr(pWidget.style.width || '');
        mixStr(pWidget.style.zIndex || '');
        mix((pWidget.classList.contains('minimized') ? 1 : 0) | (pWidget.classList.contains('pip-locked-mode') ? 2 : 0));
        mixStrokeList(this.problemInkStrokes, false);
        mixStickers(this.problemCardStickers);
      } else {
        mix(0);
      }
      if (Array.isArray(this.extraProblemCards)) {
        mix(this.extraProblemCards.length);
        for (let i = 0; i < this.extraProblemCards.length; i++) {
          const ep = this.extraProblemCards[i];
          if (ep && ep.el) {
            mixStr(ep.cardUid || ep.el._cardUid || '');
            const epTitleEl = ep.el.querySelector('.card-title-text');
            mixStrFull(epTitleEl ? epTitleEl.textContent : '');
            const epImg = ep.el.querySelector('.problem-card-img');
            const epSrc = (epImg && epImg.getAttribute('src')) || '';
            mixStr(epSrc ? String(epSrc.length) : '');
            mix(Math.round(ep.baseX || 0));
            mix(Math.round(ep.baseY || 0));
            mixPdfAnchor(ep.el._pdfAnchor || ep.pdfAnchor);
            mixStr(ep.el.style.width || '');
            mixStr(ep.el.style.zIndex || '');
            mix((ep.isMin ? 1 : 0) | (ep.el.classList.contains('pip-locked-mode') ? 2 : 0));
            mixStrokeList(ep.el._cardInkStrokes, false);
            mixStickers(ep.el._cardStickers);
          }
        }
      }
      const gWidget = document.getElementById('graphCardWidget');
      if (gWidget && this._hasPrimaryGraphCard && this.graphCardData) {
        mix(1);
        mixStr(this.graphCardUid || gWidget._cardUid || '');
        const gTitleEl = document.getElementById('graphCardTitle');
        mixStrFull(gTitleEl ? gTitleEl.textContent : '');
        const gDataUrl = (this.graphCardData && this.graphCardData.dataUrl) || '';
        mix(gDataUrl ? gDataUrl.length : 0);
        mix(Math.round((this.graphCardAspect || 0) * 1000));
        mix(Math.round(this.graphCardBaseX || 0));
        mix(Math.round(this.graphCardBaseY || 0));
        mixPdfAnchor(gWidget._pdfAnchor || this.graphCardPdfAnchor);
        mixStr(gWidget.style.width || '');
        mixStr(gWidget.style.zIndex || '');
        mix(gWidget.classList.contains('minimized') ? 1 : 0);
        mixStrokeList(this.graphInkStrokes, false);
        mixStickers(this.graphCardStickers);
        const ps = gWidget._pipSnapObj;
        if (ps) {
          mixPipSnap(ps);
        } else if (typeof this.primaryGraphCardSnapshot === 'string') {
          mixStrFull(this.primaryGraphCardSnapshot);
        }
      } else {
        mix(0);
      }
      if (Array.isArray(this.extraGraphCards)) {
        mix(this.extraGraphCards.length);
        for (let i = 0; i < this.extraGraphCards.length; i++) {
          const eg = this.extraGraphCards[i];
          if (eg && eg.el) {
            mixStr(eg.cardUid || eg.el._cardUid || '');
            mix(eg.caseIdx || 0);
            const egTitleEl = eg.el.querySelector('.card-title-text');
            mixStrFull(egTitleEl ? egTitleEl.textContent : '');
            mix(eg.dataUrl ? eg.dataUrl.length : 0);
            mix(Math.round((eg.aspect || 0) * 1000));
            mix(Math.round(eg.baseX || 0));
            mix(Math.round(eg.baseY || 0));
            mixPdfAnchor(eg.el._pdfAnchor || eg.pdfAnchor);
            mixStr(eg.el.style.width || '');
            mixStr(eg.el.style.zIndex || '');
            mix(eg.isMin ? 1 : 0);
            mixStrokeList(eg.el._cardInkStrokes, false);
            mixStickers(eg.el._cardStickers);
            const es = eg.el._pipSnapObj || eg._pipSnapObj;
            if (es) {
              mixPipSnap(es);
            } else if (typeof eg.graphSnapshot === 'string') {
              mixStrFull(eg.graphSnapshot);
            }
          }
        }
      }
      const activePdf = this.pdfPageBoardData || (this._suspendedPdfBoardState && this._suspendedPdfBoardState.pdfPageBoardData) || null;
      if (activePdf) {
        mix(activePdf.pageNum || 1);
        mixStr(activePdf.pdfDocUid || '');
        mix(Math.round((activePdf.centerX || 0) * 100));
        mix(Math.round((activePdf.centerY || 0) * 100));
        mix(Math.round((activePdf.mathW || 0) * 100));
        mix(Math.round((activePdf.mathH || 0) * 100));
        mix(activePdf.rotation || 0);
      } else {
        mix(0);
      }
      if (this.audioSyncData) {
        mix(this.audioSyncData.durationMs || 1);
        mix(Array.isArray(this.audioSyncData.timeline) ? this.audioSyncData.timeline.length : 0);
        mix(Array.isArray(this.audioSyncData.erasedStrokes) ? this.audioSyncData.erasedStrokes.length : 0);
        mix(Array.isArray(this.audioSyncData.laserStrokes) ? this.audioSyncData.laserStrokes.length : 0);
        mix(Array.isArray(this.audioSyncData.audioSegments) ? this.audioSyncData.audioSegments.length : 0);
      } else {
        mix(0);
      }
      mix(this.undoStack ? this.undoStack.length : 0);
      mix(this.redoStack ? this.redoStack.length : 0);
      return `${h.toString(36)}_${inks.length}_${this.undoStack ? this.undoStack.length : 0}`;
    }

    _allocateSlideUid() {
      this._slideUidSeq = (this._slideUidSeq || 0) + 1;
      return `sl_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}_${this._slideUidSeq.toString(36)}`;
    }

    _consumePendingAppendedSlideUid() {
      const uid = (typeof this._pendingAppendedSlideUid === 'string' && this._pendingAppendedSlideUid)
        ? this._pendingAppendedSlideUid
        : '';
      this._pendingAppendedSlideUid = '';
      return uid;
    }

    _ensureSlideHasUid(slide) {
      if (!slide || typeof slide !== 'object') return '';
      if (typeof slide.slideUid !== 'string' || !slide.slideUid) {
        slide.slideUid = this._allocateSlideUid();
      }
      return slide.slideUid;
    }

    _ensurePlaylistSlideUids(slides, backfillLegacyAudioJumps = true) {
      if (!Array.isArray(slides) || slides.length === 0) return slides;
      const seen = new Set();
      for (let i = 0; i < slides.length; i++) {
        const s = slides[i];
        if (!s || typeof s !== 'object') continue;
        if (typeof s.slideUid !== 'string' || !s.slideUid || seen.has(s.slideUid)) {
          s.slideUid = this._allocateSlideUid();
        }
        seen.add(s.slideUid);
      }
      if (backfillLegacyAudioJumps) {
        for (let i = 0; i < slides.length; i++) {
          const s = slides[i];
          const aud = s && s.audioSyncData;
          if (!aud || !Array.isArray(aud.audioSegments)) continue;
          for (let k = 0; k < aud.audioSegments.length; k++) {
            const seg = aud.audioSegments[k];
            if (!seg) continue;
            if (!seg.nextSlideUid && typeof seg.nextSlideIdx === 'number') {
              const tgt = slides[seg.nextSlideIdx];
              const tgtAud = tgt && tgt.audioSyncData;
              const sameSession = !aud.sessionId || !tgtAud || !tgtAud.sessionId || aud.sessionId === tgtAud.sessionId;
              if (tgt && tgt.slideUid && seg.nextSlideIdx !== i && sameSession) {
                seg.nextSlideUid = tgt.slideUid;
              }
            }
          }
        }
      }
      return slides;
    }

    _bindAudioNextSlideUidsBeforePlaylistMutate(slides) {
      if (!Array.isArray(slides) || slides.length === 0) return;
      this._ensurePlaylistSlideUids(slides, true);
      for (let i = 0; i < slides.length; i++) {
        const s = slides[i];
        const aud = s && s.audioSyncData;
        if (!aud || !Array.isArray(aud.audioSegments)) continue;
        for (let k = 0; k < aud.audioSegments.length; k++) {
          const seg = aud.audioSegments[k];
          if (!seg) continue;
          if (!seg.nextSlideUid && typeof seg.nextSlideIdx === 'number' && seg.nextSlideIdx !== i) {
            const tgt = slides[seg.nextSlideIdx];
            if (tgt && typeof tgt.slideUid === 'string' && tgt.slideUid) {
              seg.nextSlideUid = tgt.slideUid;
            }
          }
        }
      }
      if (
        slides === this.lessonPlaylistSlides &&
        !this.isAudioRecording &&
        this.audioSyncData &&
        Array.isArray(this.audioSyncData.audioSegments)
      ) {
        const curIdx = Number(this.lessonPlaylistIndex) || 0;
        for (let k = 0; k < this.audioSyncData.audioSegments.length; k++) {
          const liveSeg = this.audioSyncData.audioSegments[k];
          if (!liveSeg) continue;
          if (!liveSeg.nextSlideUid && typeof liveSeg.nextSlideIdx === 'number' && liveSeg.nextSlideIdx !== curIdx) {
            const tgt = slides[liveSeg.nextSlideIdx];
            if (tgt && typeof tgt.slideUid === 'string' && tgt.slideUid) {
              liveSeg.nextSlideUid = tgt.slideUid;
            }
          }
        }
      }
    }

    _isolateDeckSlideUidsAndAudioJumps(slides, usedSlideUids = null, usedSessionIds = null, forceReissueAll = false) {
      if (!Array.isArray(slides) || slides.length === 0) return slides;
      const pendingTargets = [];
      for (let i = 0; i < slides.length; i++) {
        const s = slides[i];
        const aud = s && s.audioSyncData;
        if (!aud || !Array.isArray(aud.audioSegments)) continue;
        for (let k = 0; k < aud.audioSegments.length; k++) {
          const seg = aud.audioSegments[k];
          if (!seg) continue;
          const hasUidJump = (typeof seg.nextSlideUid === 'string' && seg.nextSlideUid.length > 0);
          const hasIdxJump = (typeof seg.nextSlideIdx === 'number' && Number.isFinite(seg.nextSlideIdx));
          if (!hasUidJump && !hasIdxJump) continue;

          let targetLocalIdx = -1;
          if (hasIdxJump && seg.nextSlideIdx >= 0 && seg.nextSlideIdx < slides.length && seg.nextSlideIdx !== i) {
            const idxCand = slides[seg.nextSlideIdx];
            if (idxCand && (!hasUidJump || idxCand.slideUid === seg.nextSlideUid)) {
              targetLocalIdx = seg.nextSlideIdx;
            }
          }
          if (targetLocalIdx < 0 && hasUidJump) {
            const foundIdx = slides.findIndex((cand, cIdx) => cIdx !== i && cand && cand.slideUid === seg.nextSlideUid);
            if (foundIdx >= 0) targetLocalIdx = foundIdx;
          }

          const tgtSlide = targetLocalIdx >= 0 ? slides[targetLocalIdx] : null;
          const tgtAud = tgtSlide && tgtSlide.audioSyncData;
          const sameSession = Boolean(
            tgtAud &&
            Number(tgtAud.durationMs) > 0 &&
            (!aud.sessionId || !tgtAud.sessionId || aud.sessionId === tgtAud.sessionId)
          );
          if (targetLocalIdx >= 0 && sameSession) {
            pendingTargets.push({ seg, targetLocalIdx });
          } else {
            seg.nextSlideIdx = null;
            seg.nextSlideStartMs = 0;
            delete seg.nextSlideUid;
          }
        }
      }

      const localSeenUids = new Set();
      for (let i = 0; i < slides.length; i++) {
        const s = slides[i];
        if (!s || typeof s !== 'object') continue;
        const curUid = (typeof s.slideUid === 'string') ? s.slideUid.trim() : '';
        const needNewUid = Boolean(
          forceReissueAll ||
          !curUid ||
          localSeenUids.has(curUid) ||
          (usedSlideUids && usedSlideUids.has(curUid))
        );
        if (needNewUid) {
          let freshUid = this._allocateSlideUid();
          while (localSeenUids.has(freshUid) || (usedSlideUids && usedSlideUids.has(freshUid))) {
            freshUid = this._allocateSlideUid();
          }
          s.slideUid = freshUid;
        }
        localSeenUids.add(s.slideUid);
        if (usedSlideUids) usedSlideUids.add(s.slideUid);
      }

      const sessionRemap = new Map();
      const localNewSessions = new Set();
      for (let i = 0; i < slides.length; i++) {
        const s = slides[i];
        const aud = s && s.audioSyncData;
        if (!aud || !aud.sessionId) continue;
        const rawSid = String(aud.sessionId);
        if (sessionRemap.has(rawSid)) {
          aud.sessionId = sessionRemap.get(rawSid);
          continue;
        }
        if (forceReissueAll || (usedSessionIds && usedSessionIds.has(rawSid))) {
          let freshSid = `${rawSid}_${Math.random().toString(36).slice(2, 7)}`;
          while (localNewSessions.has(freshSid) || (usedSessionIds && usedSessionIds.has(freshSid))) {
            freshSid = `${rawSid}_${Math.random().toString(36).slice(2, 7)}`;
          }
          sessionRemap.set(rawSid, freshSid);
          localNewSessions.add(freshSid);
          aud.sessionId = freshSid;
        } else {
          sessionRemap.set(rawSid, aud.sessionId);
        }
      }
      if (usedSessionIds) {
        for (let i = 0; i < slides.length; i++) {
          const aud = slides[i] && slides[i].audioSyncData;
          if (aud && aud.sessionId) usedSessionIds.add(String(aud.sessionId));
        }
      }

      for (let p = 0; p < pendingTargets.length; p++) {
        const { seg, targetLocalIdx } = pendingTargets[p];
        const tgt = slides[targetLocalIdx];
        if (tgt && tgt.slideUid) {
          seg.nextSlideUid = tgt.slideUid;
          seg.nextSlideIdx = targetLocalIdx;
        }
      }
      return slides;
    }

    _remapPlaylistAudioNextSlideIndices(slides) {
      if (!Array.isArray(slides) || slides.length === 0) return slides;
      this._ensurePlaylistSlideUids(slides, false);
      const uidToIdx = new Map();
      for (let i = 0; i < slides.length; i++) {
        const s = slides[i];
        if (s && typeof s.slideUid === 'string' && s.slideUid) {
          uidToIdx.set(s.slideUid, i);
        }
      }
      for (let i = 0; i < slides.length; i++) {
        const s = slides[i];
        const aud = s && s.audioSyncData;
        if (!aud || !Array.isArray(aud.audioSegments)) continue;
        for (let k = 0; k < aud.audioSegments.length; k++) {
          const seg = aud.audioSegments[k];
          if (!seg) continue;
          if (typeof seg.nextSlideUid === 'string' && seg.nextSlideUid) {
            const mappedIdx = uidToIdx.has(seg.nextSlideUid) ? uidToIdx.get(seg.nextSlideUid) : -1;
            const tgtSlide = mappedIdx >= 0 ? slides[mappedIdx] : null;
            const tgtAud = tgtSlide && tgtSlide.audioSyncData;
            const isTargetCurrentlyRecordingInSameSession = Boolean(
              this.isAudioRecording &&
              slides === this.lessonPlaylistSlides &&
              mappedIdx >= 0 &&
              !tgtAud &&
              (!aud.sessionId || !this._currentAudioRecordingSessionId || aud.sessionId === this._currentAudioRecordingSessionId)
            );
            const sameSession = isTargetCurrentlyRecordingInSameSession || Boolean(
              tgtAud &&
              Number(tgtAud.durationMs) > 0 &&
              (!aud.sessionId || !tgtAud.sessionId || aud.sessionId === tgtAud.sessionId)
            );
            const startOk = isTargetCurrentlyRecordingInSameSession || !(typeof seg.nextSlideStartMs === 'number' && seg.nextSlideStartMs > 0 && seg.nextSlideStartMs >= Number(tgtAud && tgtAud.durationMs) - 20);
            if (mappedIdx >= 0 && mappedIdx !== i && sameSession && startOk) {
              seg.nextSlideIdx = mappedIdx;
            } else {
              seg.nextSlideIdx = null;
              seg.nextSlideStartMs = 0;
              delete seg.nextSlideUid;
            }
          } else if (typeof seg.nextSlideIdx === 'number') {
            const tgtSlide = slides[seg.nextSlideIdx];
            const tgtAud = tgtSlide && tgtSlide.audioSyncData;
            const sameSession = Boolean(
              tgtSlide &&
              seg.nextSlideIdx !== i &&
              tgtAud &&
              Number(tgtAud.durationMs) > 0 &&
              (!aud.sessionId || !tgtAud.sessionId || aud.sessionId === tgtAud.sessionId)
            );
            if (!sameSession) {
              seg.nextSlideIdx = null;
              seg.nextSlideStartMs = 0;
            }
          }
        }
      }
      return slides;
    }

    _syncLiveAudioSegmentsFromActivePlaylistSlide() {
      if (
        this.isAudioRecording ||
        !this.isLessonPlaylistActive ||
        !Array.isArray(this.lessonPlaylistSlides) ||
        !this.audioSyncData ||
        !Array.isArray(this.audioSyncData.audioSegments)
      ) {
        return;
      }
      const curSlide = this.lessonPlaylistSlides[this.lessonPlaylistIndex];
      const slideSegs = curSlide && curSlide.audioSyncData && Array.isArray(curSlide.audioSyncData.audioSegments)
        ? curSlide.audioSyncData.audioSegments
        : null;
      if (!slideSegs) return;
      for (let k = 0; k < this.audioSyncData.audioSegments.length; k++) {
        const liveSeg = this.audioSyncData.audioSegments[k];
        if (!liveSeg) continue;
        const matched = (liveSeg.segUid && slideSegs.find(sg => sg && sg.segUid === liveSeg.segUid))
          || slideSegs[k]
          || null;
        if (!matched) continue;
        liveSeg.nextSlideIdx = (matched.nextSlideIdx !== undefined) ? matched.nextSlideIdx : null;
        liveSeg.nextSlideStartMs = Number(matched.nextSlideStartMs) || 0;
        if (typeof matched.nextSlideUid === 'string' && matched.nextSlideUid) {
          liveSeg.nextSlideUid = matched.nextSlideUid;
        } else {
          delete liveSeg.nextSlideUid;
        }
      }
    }

    // 현재 워크스페이스(판서 + 문제 카드 + #1,#2 그래프 카드 + 실시간 그래프)를 100% 직렬화 가능한 JSON 객체로 추출
    serializeFullSlideState(title = '', explicitSlideUid = '') {
      if (typeof this._finishLassoFlipAnimImmediate === 'function') {
        this._finishLassoFlipAnimImmediate();
      }
      if (typeof this._commitActiveGraphInlineEditors === 'function') {
        this._commitActiveGraphInlineEditors();
      }
      const pWidget = document.getElementById('problemCardWidget');
      const pImg = document.getElementById('problemCardImg');
      const pTitle = document.getElementById('problemCardTitle');
      const pToggle = document.getElementById('iconCardToggle');
      const savedLiveProb = (this.problemCardData && this.problemCardData._tempFromProblemStamp)
        ? (this._replaySavedLivePrimaryProb || null)
        : null;
      const effProbData = savedLiveProb
        ? savedLiveProb.problemCardData
        : (this.problemCardData && !this.problemCardData._tempFromProblemStamp ? this.problemCardData : null);
      const hasPrimaryProblem = Boolean(pWidget && effProbData);

      const gWidget = document.getElementById('graphCardWidget');
      const gImg = document.getElementById('graphCardImg');
      const gTitle = document.getElementById('graphCardTitle');
      const gToggle = document.getElementById('iconGraphCardToggle');
      const hasPrimaryGraph = Boolean(gWidget && this._hasPrimaryGraphCard && this.graphCardData);
      if (hasPrimaryGraph && typeof this._getMutablePipCardSnapshot === 'function') {
        const livePrimarySnap = this._getMutablePipCardSnapshot('primary');
        if (livePrimarySnap) {
          const bodyEl = document.getElementById('graphCardBody');
          const cw = Math.max(160, Math.round(parseFloat(gWidget.style.width) || (bodyEl && bodyEl.clientWidth) || 430));
          const ch = Math.max(60, Math.round((bodyEl && parseFloat(bodyEl.style.height)) || (cw * (this.graphCardAspect || 0.82))));
          livePrimarySnap._isPipCardSnapshot = true;
          livePrimarySnap._pipCardW = cw;
          livePrimarySnap._pipCardH = ch;
          if (typeof this._buildFullGraphInkStrokesFromPipCard === 'function') {
            livePrimarySnap.graphInkStrokes = this._compactStrokesArray(this._buildFullGraphInkStrokesFromPipCard('primary'));
          }
          this._savePipCardSnapshot('primary', livePrimarySnap);
        }
      }

      const extraProblems = [];
      if (this.extraProblemCards && this.extraProblemCards.length > 0) {
        this.extraProblemCards.forEach(c => {
          if (c && !c._tempFromProblemStamp && c.el && document.body.contains(c.el)) {
            const imgEl = c.el.querySelector('.problem-card-img');
            const titleEl = c.el.querySelector('.card-title-text');
            extraProblems.push({
              cardUid: c.cardUid || c.el._cardUid || null,
              dataUrl: (imgEl && imgEl.getAttribute('src')) ? imgEl.src : '',
              pdfCropRef: (c.pdfCropRef || c.el._pdfCropRef) ? { ...(c.pdfCropRef || c.el._pdfCropRef) } : null,
              cardW: parseFloat(c.el.style.width) || 460,
              titleText: titleEl ? titleEl.textContent : '문제',
              baseX: c.baseX,
              baseY: c.baseY,
              zIndex: c.el.style.zIndex || '',
              pdfAnchor: (c.el._pdfAnchor || c.pdfAnchor) ? { ...(c.el._pdfAnchor || c.pdfAnchor) } : null,
              isMin: Boolean(c.isMin),
              pipLocked: Boolean(c.el.classList.contains('pip-locked-mode')),
              pipStealth: Boolean(c.el.classList.contains('pip-stealth-locked')),
              isPdfPageCard: Boolean(c.isPdfPageCard),
              pdfPageNum: c.pdfPageNum || null,
              cardInkStrokes: this._compactStrokesArray(c.el._cardInkStrokes || []),
              cardStickers: JSON.parse(JSON.stringify(c.el._cardStickers || []))
            });
          }
        });
      }

      if (typeof this.flushPendingPipCardBakes === 'function') {
        this.flushPendingPipCardBakes();
      }
      const extraGraphs = [];
      if (this.extraGraphCards && this.extraGraphCards.length > 0) {
        this.extraGraphCards.forEach(c => {
          if (c && !c._tempReplayGraphCard && c.el && document.body.contains(c.el)) {
            if (typeof this._getMutablePipCardSnapshot === 'function') {
              const liveExtraSnap = this._getMutablePipCardSnapshot(c);
              if (liveExtraSnap) {
                const bodyEl = c.el.querySelector('.problem-card-body');
                const cw = Math.max(160, Math.round(parseFloat(c.el.style.width) || (bodyEl && bodyEl.clientWidth) || 430));
                const ch = Math.max(60, Math.round((bodyEl && parseFloat(bodyEl.style.height)) || (cw * (c.aspect || 0.82))));
                liveExtraSnap._isPipCardSnapshot = true;
                liveExtraSnap._pipCardW = cw;
                liveExtraSnap._pipCardH = ch;
                if (typeof this._buildFullGraphInkStrokesFromPipCard === 'function') {
                  liveExtraSnap.graphInkStrokes = this._compactStrokesArray(this._buildFullGraphInkStrokesFromPipCard(c));
                }
                this._savePipCardSnapshot(c, liveExtraSnap);
              }
            }
            const imgEl = c.el.querySelector('.problem-card-img');
            const titleEl = c.el.querySelector('.card-title-text');
            const isVectorExtraGraph = this._hasPureVectorGraphsInSnap(c.graphSnapshot);
            extraGraphs.push({
              cardUid: c.cardUid || c.el._cardUid || null,
              dataUrl: isVectorExtraGraph
                ? 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7'
                : (imgEl ? imgEl.src : ''),
              cardW: parseFloat(c.el.style.width) || 360,
              aspect: c.aspect || 0.65,
              titleText: titleEl ? titleEl.textContent : `#${c.caseIdx || 2}`,
              baseX: c.baseX,
              baseY: c.baseY,
              zIndex: c.el.style.zIndex || '',
              pdfAnchor: (c.el._pdfAnchor || c.pdfAnchor) ? { ...(c.el._pdfAnchor || c.pdfAnchor) } : null,
              isMin: Boolean(c.isMin),
              caseIdx: c.caseIdx || 2,
              graphSnapshot: c.graphSnapshot ? this._fastCloneSlideValue(c.graphSnapshot) : null,
              cardInkStrokes: this._compactStrokesArray(c.el._cardInkStrokes || []),
              cardStickers: this._fastCloneSlideValue(c.el._cardStickers || [])
            });
          }
        });
      }

      const activePdfBoard = this.pdfPageBoardData || (this._suspendedPdfBoardState && this._suspendedPdfBoardState.pdfPageBoardData) || null;
      const resolvedSlideUid = (typeof explicitSlideUid === 'string' && explicitSlideUid)
        ? explicitSlideUid
        : (this._consumePendingAppendedSlideUid() || this._allocateSlideUid());
      const slideObj = {
        version: '2.0',
        slideUid: resolvedSlideUid,
        slideTitle: title || (hasPrimaryProblem && pTitle ? pTitle.textContent : '문항'),
        timestamp: Date.now(),
        historyJson: this._getCompactHistoryObject(),
        isGraphCovered: Boolean(this.isGraphCovered),
        coveredGraphStateBackup: this._coveredGraphStateBackup ? JSON.parse(JSON.stringify(this._coveredGraphStateBackup)) : null,
        savedLayer2BoardPan: this._savedLayer2BoardPan ? { ...this._savedLayer2BoardPan } : null,
        suspendedPdfBoardState: this._suspendedPdfBoardState ? {
          panX: this._suspendedPdfBoardState.panX,
          panY: this._suspendedPdfBoardState.panY,
          zoomLevel: this._suspendedPdfBoardState.zoomLevel,
          xSpan: this._suspendedPdfBoardState.xSpan,
          ySpan: this._suspendedPdfBoardState.ySpan
        } : null,
        retainedPdfAudioProbCard: Boolean(this._retainedPdfAudioProbCard),
        isTempPdfProblemCard: Boolean(this._isTempPdfProblemCard),
        graphSessionArchived: Boolean(this._graphSessionArchived),
        editingGraphCardTargetKey: (!this.isGraphCovered && this._editingGraphCardTarget)
          ? (this._editingGraphCardTarget === 'primary'
            ? 'primary'
            : ((this._editingGraphCardTarget.cardUid || (this._editingGraphCardTarget.el && this._editingGraphCardTarget.el._cardUid)) || null))
          : null,
        graphCaseCounter: this._graphCaseCounter || 0,
        _originSharedSlideIdx: (typeof this._activeSlideOriginSharedIdx === 'number' && Number.isFinite(this._activeSlideOriginSharedIdx))
          ? this._activeSlideOriginSharedIdx
          : undefined,
        themeKey: (this.isScreenAnnotateMode && this._screenAnnotateSavedThemeKey)
          ? this._screenAnnotateSavedThemeKey
          : (this.currentThemeKey || 'white_paper'),
        boardPaperType: this.boardPaperType || 'blank',
        screenAnnotateUiMode: (this.screenAnnotateUiMode === 'inkbar')
          ? 'inkbar'
          : 'all',
        keepInkBarOnHide: Boolean(this.keepInkBarOnHide),
        keepSlideBarOnHide: Boolean(this.keepSlideBarOnHide),
        isMonochromeMode: Boolean(this.isMonochromeMode),
        uiWorkspaceState: (() => {
          const pillEl = typeof document !== 'undefined' ? document.getElementById('quickPillRemote') : null;
          return {
            pillRemoteOpen: Boolean(this.isQuickPillRemoteOpen),
            pillRemoteLeft: pillEl ? (Math.round(parseFloat(pillEl.style.left)) || 605) : 605,
            pillRemoteTop: pillEl ? (Math.round(parseFloat(pillEl.style.top)) || 76) : 76,
            pillModules: this.pillModules ? { ...this.pillModules } : null,
            inkDockPos: this.inkDockPosition || 'bottom',
            inkBarHidden: Boolean(this.isBottomInkBarHidden),
            allUIHidden: Boolean(this.isAllUIHidden)
          };
        })(),
        primaryProblemCard: hasPrimaryProblem ? {
          cardUid: (savedLiveProb && savedLiveProb.uid) || this.problemCardUid || (pWidget && pWidget._cardUid) || null,
          pdfCropRef: (effProbData && effProbData.pdfCropRef) ? { ...effProbData.pdfCropRef } : null,
          problemCardData: effProbData
            ? {
              pageNum: effProbData.pageNum,
              pdfCropRef: effProbData.pdfCropRef ? { ...effProbData.pdfCropRef } : null
            }
            : null,
          problemCardAspect: savedLiveProb ? savedLiveProb.problemCardAspect : this.problemCardAspect,
          isProblemCardMinimized: Boolean(this.isProblemCardMinimized),
          problemCardBaseX: this.problemCardBaseX,
          problemCardBaseY: this.problemCardBaseY,
          pdfAnchor: (pWidget._pdfAnchor || this.problemCardPdfAnchor) ? { ...(pWidget._pdfAnchor || this.problemCardPdfAnchor) } : null,
          problemInkStrokes: this._compactStrokesArray((savedLiveProb ? savedLiveProb.problemInkStrokes : this.problemInkStrokes) || []),
          problemCardStickers: JSON.parse(JSON.stringify(this.problemCardStickers || [])),
          imgSrc: savedLiveProb
            ? (savedLiveProb.imgSrc || (effProbData && effProbData.imgUrl) || '')
            : ((pImg && pImg.getAttribute('src')) ? pImg.src : (effProbData && effProbData.imgUrl ? effProbData.imgUrl : '')),
          titleText: savedLiveProb ? (savedLiveProb.titleText || '문제') : (pTitle ? pTitle.textContent : '문제'),
          toggleText: pToggle ? pToggle.textContent : '▾',
          minimized: pWidget.classList.contains('minimized'),
          pipLocked: pWidget.classList.contains('pip-locked-mode'),
          pipStealth: pWidget.classList.contains('pip-stealth-locked'),
          left: pWidget.style.left,
          top: pWidget.style.top,
          width: pWidget.style.width,
          zIndex: pWidget.style.zIndex,
          display: pWidget.style.display
        } : null,
        extraProblems,
        primaryGraphCard: hasPrimaryGraph ? {
          cardUid: this.graphCardUid || (gWidget && gWidget._cardUid) || null,
          graphCardData: {},
          graphCardAspect: this.graphCardAspect,
          isGraphCardMinimized: Boolean(this.isGraphCardMinimized),
          graphCardBaseX: this.graphCardBaseX,
          graphCardBaseY: this.graphCardBaseY,
          pdfAnchor: (gWidget._pdfAnchor || this.graphCardPdfAnchor) ? { ...(gWidget._pdfAnchor || this.graphCardPdfAnchor) } : null,
          primaryGraphCardSnapshot: this.primaryGraphCardSnapshot ? this._fastCloneSlideValue(this.primaryGraphCardSnapshot) : null,
          graphInkStrokes: this._compactStrokesArray(this.graphInkStrokes || []),
          graphCardStickers: this._fastCloneSlideValue(this.graphCardStickers || []),
          imgSrc: this._hasPureVectorGraphsInSnap(this.primaryGraphCardSnapshot)
            ? 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7'
            : (gImg ? gImg.src : ''),
          titleText: gTitle ? gTitle.textContent : '#1',
          toggleText: gToggle ? gToggle.textContent : '▾',
          minimized: gWidget.classList.contains('minimized'),
          left: gWidget.style.left,
          top: gWidget.style.top,
          width: gWidget.style.width,
          zIndex: gWidget.style.zIndex,
          display: gWidget.style.display
        } : null,
        extraGraphs,
        pdfPageBoardData: activePdfBoard ? {
          pageNum: activePdfBoard.pageNum,
          pdfSourcePageNum: activePdfBoard.pdfSourcePageNum || activePdfBoard.pageNum,
          totalPages: activePdfBoard.totalPages,
          dataUrl: activePdfBoard.dataUrl ||
            (activePdfBoard.canvas && activePdfBoard.canvas._cachedDataUrl) ||
            ((typeof this._hasLivePdfSourceForBoard === 'function' && this._hasLivePdfSourceForBoard(activePdfBoard))
              ? ''
              : (activePdfBoard.canvas && !activePdfBoard.canvas._evicted && activePdfBoard.canvas.width > 4
                ? (activePdfBoard.dataUrl = (activePdfBoard.canvas._cachedDataUrl = this.encodeCanvasSmartWebP(activePdfBoard.canvas, 0.88)))
                : '')),
          pixelW: activePdfBoard.pixelW || (activePdfBoard.canvas && !activePdfBoard.canvas._evicted && activePdfBoard.canvas.width > 4 ? activePdfBoard.canvas.width : 0),
          pixelH: activePdfBoard.pixelH || (activePdfBoard.canvas && !activePdfBoard.canvas._evicted && activePdfBoard.canvas.height > 4 ? activePdfBoard.canvas.height : 0),
          aspect: activePdfBoard.aspect,
          mathW: activePdfBoard.mathW,
          mathH: activePdfBoard.mathH,
          centerX: activePdfBoard.centerX,
          centerY: activePdfBoard.centerY,
          baseYSpan: activePdfBoard.baseYSpan,
          pdfDocUid: activePdfBoard.pdfDocUid || '',
          pendingAspectSync: (activePdfBoard.pendingAspectSync || activePdfBoard._pendingAspectSync) ? true : undefined
        } : null,
        audioSyncData: null
      };
      if (this.audioSyncData) {
        slideObj.audioSyncData = this._compactAudioSyncData(this.audioSyncData, slideObj);
      }
      return slideObj;
    }

    // 직렬화된 슬라이드 JSON 객체를 현재 워크스페이스에 100% 무손실 복원
    deserializeFullSlideState(slideData) {
      if (!slideData) return;
      if (typeof this._rebindLassoSelectionAfterHistoryRestore === 'function') {
        this._rebindLassoSelectionAfterHistoryRestore(true);
      }
      this._viewerCompositeMountedSlide = null;
      this._viewerCompositeSmartBounds = null;
      if (typeof this._invalidatePdfBoardHiResTile === 'function') {
        this._invalidatePdfBoardHiResTile(true);
      }
      if (!this._isAudioReplayActive && typeof this._releaseAudioReplayInkCanvases === 'function') {
        this._releaseAudioReplayInkCanvases();
      }
      if (!this._isCapturingExportSnapshots) {
        if (this._idleInkCacheRebuildTimer) {
          clearTimeout(this._idleInkCacheRebuildTimer);
          this._idleInkCacheRebuildTimer = null;
        }
        if (this._pendingIncrementalBakeTimer) {
          clearTimeout(this._pendingIncrementalBakeTimer);
          this._pendingIncrementalBakeTimer = null;
        }
        this._pendingIncrementalBakeStrokes = [];
        this._lastCameraSettleDeferUntil = 0;
        if (this._inkHoldTimer) {
          clearTimeout(this._inkHoldTimer);
          this._inkHoldTimer = null;
        }
        if (typeof this.commitPendingArcEditStroke === 'function') {
          this.commitPendingArcEditStroke(true);
        }
        this.isDrawingInk = false;
        this.currentInkStroke = null;
        this._hasSceneFreeze = false;
        this._liveBezierScreenPts = null;
        this._pcMainStrokeFairer = null;
        this.isDrawingSticker = false;
        this.stickerDraftStart = null;
        this.stickerDraftCurrent = null;
        this._pendingStickerTap = null;
      }
      this._isDeserializingSlide = true;
      this._editingGraphCardTarget = null;
      try {

      const releaseCardElCanvases = (rootEl) => {
        if (!rootEl || typeof rootEl.querySelectorAll !== 'function') return;
        rootEl.querySelectorAll('canvas').forEach((cv) => {
          if (cv._bakeCanvas) {
            try { cv._bakeCanvas.width = 0; cv._bakeCanvas.height = 0; } catch (_) { }
            cv._bakeCanvas = null;
          }
          cv._bakeValid = false;
          cv._displaySyncedCount = -1;
          cv._displaySyncedGeoSig = '';
          cv._needsSizeSync = true;
          try { cv.width = 0; cv.height = 0; } catch (_) { }
        });
      };

      // 뷰어 복합 타일용 라이브 워크스페이스 마운트 캐시 즉시 무효화 (백그라운드 프리웜 등으로 인한 슬라이드 불일치/카드 증발 원천 차단)
      this._viewerCompositeMountedSlide = null;
      this._viewerCompositeSmartBounds = null;

      // 이전 슬라이드의 임시 리플레이 카드 백업(_replayLiveCardsBackup)이 새 슬라이드의 미고정 카드를 덮어쓰지 않도록 최상단에서 선행 정리
      if (!this._isApplyingAudioTimelineState) {
        if (typeof this._restoreTempReplayProblemCards === 'function') {
          this._restoreTempReplayProblemCards();
        }
        const prevPWidget = document.getElementById('problemCardWidget');
        if (prevPWidget) prevPWidget._replayBoundUid = null;
        const prevGWidget = document.getElementById('graphCardWidget');
        if (prevGWidget) prevGWidget._replayBoundUid = null;
      }

      // 기존 추가 카드들 정리
      if (this.extraProblemCards && this.extraProblemCards.length > 0) {
        this.extraProblemCards.forEach(c => {
          if (c && c.el) {
            releaseCardElCanvases(c.el);
            if (c.el.parentNode) c.el.parentNode.removeChild(c.el);
          }
        });
        this.extraProblemCards = [];
      }
      if (this.extraGraphCards && this.extraGraphCards.length > 0) {
        this.extraGraphCards.forEach(c => {
          if (c && c.el) {
            releaseCardElCanvases(c.el);
            if (c.el.parentNode) c.el.parentNode.removeChild(c.el);
          }
        });
        this.extraGraphCards = [];
      }

      // 이전 슬라이드의 통PDF 보드 잔류 참조를 카드 소환 전에 먼저 비워, 일반 칠판/타 비율 PDF 카드 소환 시 좌표 강제 클램핑 원천 차단
      this.pdfPageBoardData = null;
      this._suspendedPdfBoardState = null;
      this._lastPdfPageScreenRect = null;

      // 기본 히스토리 상태(판서 획, 텍스트, 뷰포트, 실시간 그래프) 복원 (중간 중복 렌더링/베이킹 생략!)
      if (slideData.historyJson) {
        this.restoreHistorySnapshot(slideData.historyJson, true);
      }

      // 1. 기본 문제 카드 복원
      const pWidget = document.getElementById('problemCardWidget');
      const pImg = document.getElementById('problemCardImg');
      const pTitle = document.getElementById('problemCardTitle');
      const pToggle = document.getElementById('iconCardToggle');
      if (slideData.primaryProblemCard && pWidget) {
        const pc = slideData.primaryProblemCard;
        const resolvedPcCropRef = pc.pdfCropRef || (pc.problemCardData && pc.problemCardData.pdfCropRef) || null;
        let syncCachedCropEntry = null;
        if (resolvedPcCropRef && this._cropBlobUrlCache && typeof this._getCropRefCacheKey === 'function') {
          syncCachedCropEntry = this._cropBlobUrlCache.get(this._getCropRefCacheKey(resolvedPcCropRef)) || null;
        }
        const isUsableLiveProbUrl = (u) => Boolean(
          u && (!String(u).startsWith('blob:') || (typeof this._isLiveCropBlobUrl === 'function' && this._isLiveCropBlobUrl(u)))
        );
        const rawPcUrl = isUsableLiveProbUrl(pc.imgSrc)
          ? pc.imgSrc
          : ((pc.problemCardData && isUsableLiveProbUrl(pc.problemCardData.imgUrl)) ? pc.problemCardData.imgUrl : '');
        const effectivePcImgSrc = (rawPcUrl || (syncCachedCropEntry && isUsableLiveProbUrl(syncCachedCropEntry.blobUrl) ? syncCachedCropEntry.blobUrl : '') || '');
        this.problemCardUid = pc.cardUid || (typeof this._nextAudioStrokeId === 'function' ? this._nextAudioStrokeId('problem_uid') : 'problem_main');
        pWidget._cardUid = this.problemCardUid;
        pWidget._replayBoundUid = null;
        this.problemCardData = {
          ...(pc.problemCardData || {}),
          imgUrl: effectivePcImgSrc,
          pdfCropRef: resolvedPcCropRef ? { ...resolvedPcCropRef } : null
        };
        this.problemCardAspect = pc.problemCardAspect || (resolvedPcCropRef && resolvedPcCropRef.aspect) || (syncCachedCropEntry && syncCachedCropEntry.aspect) || 0.65;
        this.isProblemCardMinimized = Boolean(pc.isProblemCardMinimized);
        this.problemCardBaseX = typeof pc.problemCardBaseX === 'number' ? pc.problemCardBaseX : 72;
        this.problemCardBaseY = typeof pc.problemCardBaseY === 'number' ? pc.problemCardBaseY : 18;
        this.problemCardPdfAnchor = pc.pdfAnchor ? { ...pc.pdfAnchor } : null;
        pWidget._pdfAnchor = this.problemCardPdfAnchor ? { ...this.problemCardPdfAnchor } : null;
        this.problemInkStrokes = this._fastCloneSlideValue(pc.problemInkStrokes || []);
        this.problemCardStickers = this._fastCloneSlideValue(pc.problemCardStickers || []);
        if (typeof pWidget._renderCardStickers === 'function') pWidget._renderCardStickers();
        const safePcImgSrc = (typeof this._sanitizeCardImageUrl === 'function')
          ? this._sanitizeCardImageUrl(effectivePcImgSrc)
          : effectivePcImgSrc;
        if (safePcImgSrc) {
          const cachedProbImg = this._getOrCreateSlideProblemImageCached(safePcImgSrc);
          if (cachedProbImg) {
            if (cachedProbImg.complete && cachedProbImg.naturalWidth > 0 && cachedProbImg.naturalHeight > 0) {
              this.problemCardAspect = cachedProbImg.naturalHeight / cachedProbImg.naturalWidth;
            } else {
              cachedProbImg.onload = () => {
                if (this.problemCardImage === cachedProbImg && cachedProbImg.naturalWidth > 0 && cachedProbImg.naturalHeight > 0) {
                  this.problemCardAspect = cachedProbImg.naturalHeight / cachedProbImg.naturalWidth;
                  this.syncProblemCardRectFromWidget();
                  if (typeof this._syncBoardDarkContrastAfterProblemCardChange === 'function') {
                    this._syncBoardDarkContrastAfterProblemCardChange(pWidget);
                  } else {
                    if (typeof this.updateProblemCardPosition === 'function') this.updateProblemCardPosition(true, pWidget);
                    this._whiteCardRectsCacheSig = null;
                    this._inkBakeDirty = true;
                    this.requestRender();
                  }
                }
              };
            }
            this.problemCardImage = cachedProbImg;
          } else {
            this.problemCardImage = null;
          }
        } else {
          this.problemCardImage = null;
        }
        if (pImg) {
          if (!safePcImgSrc) {
            pImg.removeAttribute('src');
          } else if (pImg.src !== safePcImgSrc) {
            pImg.src = safePcImgSrc;
          } else if (this._isFixedReplayStageActive && this._isFixedReplayStageActive()) {
            pImg.removeAttribute('src');
            pImg.src = safePcImgSrc;
          }
        }
        if (pTitle) pTitle.textContent = pc.titleText || '문제';
        if (pToggle) pToggle.textContent = pc.toggleText || (pc.minimized ? '▸' : '▾');
        pWidget.classList.toggle('minimized', Boolean(pc.minimized));
        pWidget.classList.add('pip-locked-mode');
        pWidget.classList.toggle('pip-stealth-locked', Boolean(pc.pipStealth && !pc.minimized));
        if (typeof this.syncProblemCardLockUI === 'function') this.syncProblemCardLockUI(pWidget);
        if (
          typeof this.scheduleProblemCardStealth === 'function' &&
          pWidget.classList.contains('pip-locked-mode') &&
          !pWidget.classList.contains('pip-stealth-locked') &&
          !pWidget.classList.contains('minimized')
        ) {
          this.scheduleProblemCardStealth(pWidget, 3000);
        }
        pWidget.style.transform = '';
        pWidget.style.left = pc.left || '72px';
        pWidget.style.top = pc.top || '18px';
        pWidget.style.width = pc.width || '520px';
        const parsedPcW = parseFloat(pWidget.style.width);
        if (Number.isFinite(parsedPcW) && parsedPcW >= 180) {
          pWidget._savedExpandedWidth = `${Math.round(parsedPcW)}px`;
        }
        if (pc.zIndex) pWidget.style.zIndex = pc.zIndex;
        pWidget.style.display = pc.display || 'flex';
        this.syncProblemCardRectFromWidget();
        this.renderProblemCardCanvas();
      } else {
        this.closeProblemCard();
      }

      // 2. 추가 문제 카드 복원
      if (Array.isArray(slideData.extraProblems)) {
        slideData.extraProblems.forEach(ep => {
          let syncExtraCrop = null;
          if (ep && ep.pdfCropRef && this._cropBlobUrlCache && typeof this._getCropRefCacheKey === 'function') {
            syncExtraCrop = this._cropBlobUrlCache.get(this._getCropRefCacheKey(ep.pdfCropRef)) || null;
          }
          const isUsableExtraUrl = (u) => Boolean(
            u && (!String(u).startsWith('blob:') || (typeof this._isLiveCropBlobUrl === 'function' && this._isLiveCropBlobUrl(u)))
          );
          const effEpUrl = (ep && isUsableExtraUrl(ep.dataUrl) ? ep.dataUrl : '')
            || (syncExtraCrop && isUsableExtraUrl(syncExtraCrop.blobUrl) ? syncExtraCrop.blobUrl : '')
            || '';
          this.spawnExtraProblemCard(effEpUrl, ep.pdfPageNum || 1, ep.cardW || 460, null, {
            customX: ep.baseX,
            customY: ep.baseY,
            customTitle: ep.titleText || '문제',
            startMinimized: ep.isMin,
            isPdfPageCard: ep.isPdfPageCard,
            pdfPageNum: ep.pdfPageNum,
            pdfCropRef: ep.pdfCropRef ? { ...ep.pdfCropRef } : null,
            cardUid: ep.cardUid || null,
            silentToast: true
          });
          const createdProb = this.extraProblemCards[this.extraProblemCards.length - 1];
          if (createdProb && createdProb.el) {
            if (Number.isFinite(ep.baseX)) {
              createdProb.baseX = ep.baseX;
              createdProb.el.style.left = `${Math.round(ep.baseX)}px`;
            }
            if (Number.isFinite(ep.baseY)) {
              createdProb.baseY = ep.baseY;
              createdProb.el.style.top = `${Math.round(ep.baseY)}px`;
            }
            if (ep.zIndex) createdProb.el.style.zIndex = ep.zIndex;
            createdProb.pdfAnchor = ep.pdfAnchor ? { ...ep.pdfAnchor } : null;
            createdProb.el._pdfAnchor = createdProb.pdfAnchor ? { ...createdProb.pdfAnchor } : null;
            createdProb.el._cardInkStrokes = JSON.parse(JSON.stringify(ep.cardInkStrokes || []));
            createdProb.el._cardStickers = JSON.parse(JSON.stringify(ep.cardStickers || []));
            createdProb.el.classList.add('pip-locked-mode');
            createdProb.el.classList.toggle('pip-stealth-locked', Boolean(ep.pipStealth && !ep.isMin));
            if (typeof this.syncProblemCardLockUI === 'function') this.syncProblemCardLockUI(createdProb.el);
            if (
              typeof this.scheduleProblemCardStealth === 'function' &&
              createdProb.el.classList.contains('pip-locked-mode') &&
              !createdProb.el.classList.contains('pip-stealth-locked') &&
              !createdProb.el.classList.contains('minimized')
            ) {
              this.scheduleProblemCardStealth(createdProb.el, 3000);
            }
            if (typeof createdProb.el._renderCardInkCanvas === 'function') createdProb.el._renderCardInkCanvas();
            if (typeof createdProb.el._renderCardStickers === 'function') createdProb.el._renderCardStickers();
          }
        });
      }

      // 3. 기본 그래프 보관 카드(#1) 복원
      const gWidget = document.getElementById('graphCardWidget');
      const gImg = document.getElementById('graphCardImg');
      const gTitle = document.getElementById('graphCardTitle');
      const gToggle = document.getElementById('iconGraphCardToggle');
      if (slideData.primaryGraphCard && gWidget) {
        const gc = slideData.primaryGraphCard;
        this.graphCardUid = gc.cardUid || (typeof this._nextAudioStrokeId === 'function' ? this._nextAudioStrokeId('graph_uid') : 'graph_main');
        gWidget._cardUid = this.graphCardUid;
        this._hasPrimaryGraphCard = true;
        const rawGcImgSrc = gc.imgSrc || (gc.graphCardData && gc.graphCardData.dataUrl) || '';
        const safeGcImgSrc = (typeof this._sanitizeCardImageUrl === 'function')
          ? this._sanitizeCardImageUrl(rawGcImgSrc)
          : rawGcImgSrc;
        this.graphCardData = { ...(gc.graphCardData || {}), dataUrl: safeGcImgSrc };
        this.graphCardAspect = gc.graphCardAspect || 0.65;
        this.isGraphCardMinimized = Boolean(gc.isGraphCardMinimized);
        this.graphCardBaseX = typeof gc.graphCardBaseX === 'number' ? gc.graphCardBaseX : 580;
        this.graphCardBaseY = typeof gc.graphCardBaseY === 'number' ? gc.graphCardBaseY : 18;
        this.graphCardPdfAnchor = gc.pdfAnchor ? { ...gc.pdfAnchor } : null;
        gWidget._pdfAnchor = this.graphCardPdfAnchor ? { ...this.graphCardPdfAnchor } : null;
        this.primaryGraphCardSnapshot = gc.primaryGraphCardSnapshot ? this._fastCloneSlideValue(gc.primaryGraphCardSnapshot) : null;
        gWidget._pipSnapObj = null;
        gWidget._pipSnapRawRef = null;
        this.graphInkStrokes = this._fastCloneSlideValue(gc.graphInkStrokes || []);
        this.graphCardStickers = this._fastCloneSlideValue(gc.graphCardStickers || []);
        if (typeof gWidget._renderCardStickers === 'function') gWidget._renderCardStickers();
        const isTinyPlaceholder = (safeGcImgSrc === 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7');
        if (safeGcImgSrc && !isTinyPlaceholder) {
          const gImgObj = new Image();
          gImgObj.src = safeGcImgSrc;
          this.graphCardImage = gImgObj;
        } else {
          this.graphCardImage = null;
        }
        if (gImg) {
          const effGImgSrc = safeGcImgSrc || 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
          if (gImg.src !== effGImgSrc) gImg.src = effGImgSrc;
        }
        if (gTitle) gTitle.textContent = gc.titleText || '#1';
        if (gToggle) gToggle.textContent = gc.toggleText || (gc.minimized ? '▸' : '▾');
        gWidget.classList.toggle('minimized', Boolean(gc.minimized));
        gWidget.classList.remove('pip-manipulating', 'card-ink-active');
        gWidget.style.transform = '';
        gWidget.style.left = gc.left || '580px';
        gWidget.style.top = gc.top || '18px';
        gWidget.style.width = gc.width || '400px';
        const parsedGcW = parseFloat(gWidget.style.width);
        if (Number.isFinite(parsedGcW) && parsedGcW >= 140) {
          gWidget._savedExpandedWidth = `${Math.round(parsedGcW)}px`;
        }
        if (gc.zIndex) gWidget.style.zIndex = gc.zIndex;
        gWidget.style.display = gc.display || 'flex';
        this.syncGraphCardRectFromWidget();
        const restoredPrimarySnap = this._getMutablePipCardSnapshot('primary');
        if (restoredPrimarySnap && restoredPrimarySnap.isPipLocked) {
          this.schedulePipGraphCardStealth('primary', 0);
        } else {
          this.clearPipGraphCardStealthTimer('primary');
          gWidget.classList.remove('pip-locked-mode', 'pip-stealth-locked');
        }
        gWidget._lastPipLockUiSig = '';
        if (typeof this.syncPipCardLockUI === 'function') {
          this.syncPipCardLockUI('primary');
        }
        if (typeof this.renderPipGraphCard === 'function') {
          this.renderPipGraphCard('primary');
        }
        if (typeof this.renderGraphCardCanvas === 'function') {
          this.renderGraphCardCanvas();
        }
      } else {
        this._hasPrimaryGraphCard = false;
        this.graphCardData = null;
        this.graphCardImage = null;
        this.primaryGraphCardSnapshot = null;
        this.graphCardRect = null;
        this.graphCardPdfAnchor = null;
        this.graphInkStrokes = [];
        this.graphCardStickers = [];
        if (gWidget) {
          this.clearPipGraphCardStealthTimer('primary');
          gWidget._pdfAnchor = null;
          gWidget._pipSnapObj = null;
          gWidget._pipSnapRawRef = null;
          gWidget._lastPipLockUiSig = '';
          gWidget.classList.remove('pip-manipulating', 'pip-locked-mode', 'pip-stealth-locked', 'card-ink-active');
          gWidget.style.transform = '';
          gWidget.style.display = 'none';
          if (typeof gWidget._renderCardStickers === 'function') gWidget._renderCardStickers();
        }
        if (typeof this.renderGraphCardCanvas === 'function') {
          this.renderGraphCardCanvas();
        }
      }

      // 4. 추가 그래프 보관 카드(#2, #3...) 복원
      if (Array.isArray(slideData.extraGraphs)) {
        slideData.extraGraphs.forEach(eg => {
          this.spawnExtraGraphArchiveCard(eg.dataUrl, eg.cardW || 360, eg.aspect || 0.65, eg.graphSnapshot || null, null, {
            cardUid: eg.cardUid || null,
            explicitCaseIdx: eg.caseIdx || undefined
          });
          const created = this.extraGraphCards[this.extraGraphCards.length - 1];
          if (created && created.el) {
            if (eg.titleText) {
              const tEl = created.el.querySelector('.card-title-text');
              if (tEl) tEl.textContent = eg.titleText;
            }
            if (eg.zIndex) created.el.style.zIndex = eg.zIndex;
            created.el._cardInkStrokes = JSON.parse(JSON.stringify(eg.cardInkStrokes || []));
            created.el._cardStickers = JSON.parse(JSON.stringify(eg.cardStickers || []));
            if (typeof created.el._renderCardInkCanvas === 'function') created.el._renderCardInkCanvas();
            if (typeof created.el._renderCardStickers === 'function') created.el._renderCardStickers();
            created.baseX = eg.baseX;
            created.baseY = eg.baseY;
            created.pdfAnchor = eg.pdfAnchor ? { ...eg.pdfAnchor } : null;
            created.el._pdfAnchor = created.pdfAnchor ? { ...created.pdfAnchor } : null;
            created.el.style.left = `${Math.round(eg.baseX)}px`;
            created.el.style.top = `${Math.round(eg.baseY)}px`;
            if (eg.isMin) {
              created.isMin = true;
              created.el.classList.add('minimized');
              const chev = created.el.querySelector('.card-fold-chevron');
              if (chev) chev.textContent = '▸';
            }
            const restoredExtraSnap = this._getMutablePipCardSnapshot(created);
            if (restoredExtraSnap && restoredExtraSnap.isPipLocked) {
              this.schedulePipGraphCardStealth(created, 0);
            }
            created.el._lastPipLockUiSig = '';
            if (typeof this.syncPipCardLockUI === 'function') {
              this.syncPipCardLockUI(created);
            }
          }
        });
      }
      if (slideData.primaryProblemCard && slideData.primaryProblemCard.zIndex && pWidget) {
        pWidget.style.zIndex = slideData.primaryProblemCard.zIndex;
      }
      if (Array.isArray(slideData.extraProblems) && Array.isArray(this.extraProblemCards)) {
        slideData.extraProblems.forEach((ep, idx) => {
          if (ep && ep.zIndex && this.extraProblemCards[idx] && this.extraProblemCards[idx].el) {
            this.extraProblemCards[idx].el.style.zIndex = ep.zIndex;
          }
        });
      }
      if (slideData.primaryGraphCard && slideData.primaryGraphCard.zIndex && gWidget) {
        gWidget.style.zIndex = slideData.primaryGraphCard.zIndex;
      }
      if (Array.isArray(slideData.extraGraphs) && Array.isArray(this.extraGraphCards)) {
        slideData.extraGraphs.forEach((eg, idx) => {
          if (eg && eg.zIndex && this.extraGraphCards[idx] && this.extraGraphCards[idx].el) {
            this.extraGraphCards[idx].el.style.zIndex = eg.zIndex;
          }
        });
      }

      this._graphCaseCounter = slideData.graphCaseCounter || 0;
      this.isGraphCovered = slideData.isGraphCovered !== undefined ? Boolean(slideData.isGraphCovered) : true;
      this._coveredGraphStateBackup = slideData.coveredGraphStateBackup ? JSON.parse(JSON.stringify(slideData.coveredGraphStateBackup)) : null;
      this._savedLayer2BoardPan = slideData.savedLayer2BoardPan ? { ...slideData.savedLayer2BoardPan } : null;
      this._retainedPdfAudioProbCard = Boolean(slideData.retainedPdfAudioProbCard);
      this._isTempPdfProblemCard = Boolean(slideData.isTempPdfProblemCard);
      this._graphSessionArchived = Boolean(slideData.graphSessionArchived);
      if (!this.isGraphCovered && slideData.editingGraphCardTargetKey) {
        if (slideData.editingGraphCardTargetKey === 'primary') {
          this._editingGraphCardTarget = this._hasPrimaryGraphCard ? 'primary' : null;
        } else if (Array.isArray(this.extraGraphCards)) {
          this._editingGraphCardTarget = this.extraGraphCards.find(
            c => Boolean(c && (c.cardUid === slideData.editingGraphCardTargetKey || (c.el && c.el._cardUid === slideData.editingGraphCardTargetKey)))
          ) || null;
        }
      } else {
        this._editingGraphCardTarget = null;
      }

      this._activeSlideOriginSharedIdx = (typeof slideData._originSharedSlideIdx === 'number' && Number.isFinite(slideData._originSharedSlideIdx))
        ? slideData._originSharedSlideIdx
        : null;

      const isSharedOrReplayCtx = Boolean(
        this._isAudioReplayActive ||
        this.isStudentAudioVideoOnlyMode ||
        this._initialSharedCloudPkg ||
        this._viewerPkg ||
        this._isCapturingExportSnapshots ||
        this._hasImportedSlideThemeContext
      );
      if (
        isSharedOrReplayCtx &&
        typeof this._applyReplayVisualThemeAndPaper === 'function' &&
        (slideData.themeKey !== undefined || slideData.boardPaperType !== undefined || slideData.isMonochromeMode !== undefined)
      ) {
        this._applyReplayVisualThemeAndPaper(slideData.themeKey, slideData.boardPaperType, slideData.isMonochromeMode);
      }
      if ((this._isAudioReplayActive || this.isStudentAudioVideoOnlyMode) && slideData.uiWorkspaceState && typeof slideData.uiWorkspaceState === 'object') {
        const uiSt = slideData.uiWorkspaceState;
        if (uiSt.pillModules && this.pillModules) {
          this.pillModules = { ...this.pillModules, ...uiSt.pillModules };
        }
        if (uiSt.pillRemoteOpen !== undefined) {
          this.isQuickPillRemoteOpen = Boolean(uiSt.pillRemoteOpen);
        }
        if (uiSt.inkBarHidden !== undefined) {
          this.isBottomInkBarHidden = Boolean(uiSt.inkBarHidden);
        }
        if (uiSt.inkDockPos && ['left', 'bottom', 'right'].includes(uiSt.inkDockPos)) {
          this.inkDockPosition = uiSt.inkDockPos;
          const inkBarEl = typeof document !== 'undefined' ? document.getElementById('inkFloatingToolbar') : null;
          if (inkBarEl) inkBarEl.dataset.dockPos = uiSt.inkDockPos;
        }
        if (uiSt.allUIHidden !== undefined) {
          this.isAllUIHidden = Boolean(uiSt.allUIHidden);
          if (typeof document !== 'undefined' && document.body) {
            document.body.classList.toggle('ui-all-hidden-mode', this.isAllUIHidden);
            document.body.classList.toggle('ui-hide-keep-ink', Boolean(slideData.keepInkBarOnHide));
            document.body.classList.toggle('ui-hide-keep-slide', Boolean(slideData.keepSlideBarOnHide));
            const restoreTab = document.getElementById('btnRestoreAllUITab');
            if (restoreTab) {
              restoreTab.style.display = this.isAllUIHidden ? 'flex' : 'none';
            }
          }
          if (this.isQuickPillRemoteOpen && typeof this._applyPillRemotePositionToDom === 'function') {
            this._applyPillRemotePositionToDom();
          }
        }
      }

      if (!this.isGraphCovered) {
        if (pWidget) pWidget.style.display = 'none';
        if (this.extraProblemCards) {
          this.extraProblemCards.forEach(c => { if (c && c.el) c.el.style.display = 'none'; });
        }
        if (gWidget) gWidget.style.display = 'none';
        if (this.extraGraphCards) {
          this.extraGraphCards.forEach(c => { if (c && c.el) c.el.style.display = 'none'; });
        }
      } else if (pWidget && this.problemCardData) {
        pWidget.style.display = this._retainedPdfAudioProbCard ? 'none' : 'flex';
      }

      if (slideData.pdfPageBoardData) {
        const srcPbdRef = slideData.pdfPageBoardData;
        const pbd = { ...srcPbdRef };
        if (srcPbdRef.pendingAspectSync || srcPbdRef._pendingAspectSync) {
          pbd.pendingAspectSync = true;
        }
        if (pbd.dataUrl && typeof this._sanitizeCardImageUrl === 'function') {
          pbd.dataUrl = this._sanitizeCardImageUrl(pbd.dataUrl);
        }
        const isValidCv = (cv) => (typeof this._isValidPdfBoardCanvas === 'function')
          ? this._isValidPdfBoardCanvas(cv)
          : Boolean(cv && typeof cv.getContext === 'function' && !cv._evicted && cv.width > 4 && cv.height > 4);
        const validDirectCanvas = isValidCv(pbd.canvas) ? pbd.canvas : null;
        const cachedCanvas = validDirectCanvas || ((typeof this._getPdfPageCanvasFromCache === 'function')
          ? this._getPdfPageCanvasFromCache(pbd.pageNum, pbd.dataUrl, pbd.pdfDocUid || '', pbd.pdfSourcePageNum || pbd.pageNum || 1)
          : ((this._pdfPageCanvasCache && this._pdfPageCanvasCacheDoc === this.pdfDoc && pbd.pageNum && isValidCv(this._pdfPageCanvasCache[pbd.pageNum]))
            ? this._pdfPageCanvasCache[pbd.pageNum]
            : null));
        pbd.canvas = cachedCanvas || null;
        if (pbd.canvas && typeof this._syncPdfBoardResolvedAspectIfNeeded === 'function') {
          this._syncPdfBoardResolvedAspectIfNeeded(srcPbdRef, pbd.canvas);
          this._syncPdfBoardResolvedAspectIfNeeded(pbd, pbd.canvas);
        }
        if (!pbd.canvas && (pbd.dataUrl || pbd.pdfDocUid)) {
          if (typeof this._ensurePdfBoardCanvasFromDataUrl === 'function') {
            this._ensurePdfBoardCanvasFromDataUrl(pbd).then((resolvedCv) => {
              if (resolvedCv && srcPbdRef && (srcPbdRef.pendingAspectSync || srcPbdRef._pendingAspectSync) && typeof this._syncPdfBoardResolvedAspectIfNeeded === 'function') {
                this._syncPdfBoardResolvedAspectIfNeeded(srcPbdRef, resolvedCv);
              }
            }).catch(() => { });
          } else if (pbd.dataUrl) {
            const imgObj = new Image();
            imgObj.onload = () => {
              if (!isValidCv(pbd.canvas)) {
                const offC = document.createElement('canvas');
                offC.width = imgObj.naturalWidth || pbd.pixelW || 1200;
                offC.height = imgObj.naturalHeight || pbd.pixelH || 1680;
                const offCtx = offC.getContext('2d');
                if (offCtx) offCtx.drawImage(imgObj, 0, 0);
                offC._cachedDataUrl = pbd.dataUrl;
                pbd.canvas = offC;
              }
              this.requestRender();
            };
            imgObj.src = pbd.dataUrl;
            pbd.img = imgObj;
          }
        }
        const origPdfStageW = this._restoredAuthorStageW || this.screenWidth || 1280;
        const origPdfStageH = this._restoredAuthorStageH || this.screenHeight || 900;
        const origPdfYSpan = this.ySpan || pbd.baseYSpan || 8.4;
        if (typeof this._setPdfBoardFittedStageMeta === 'function') {
          this._setPdfBoardFittedStageMeta(pbd, origPdfStageW, origPdfStageH);
        }
        if (typeof this._stampPdfBoardStrokeUnitScales === 'function') {
          this._stampPdfBoardStrokeUnitScales(this.inkStrokes, origPdfStageH, origPdfYSpan);
        }
        if (this.isGraphCovered) {
          this.pdfPageBoardData = pbd;
          this._suspendedPdfBoardState = null;
          if (typeof this._fitPdfBoardToCurrentViewport === 'function') {
            this._fitPdfBoardToCurrentViewport({
              mode: 'load',
              prevW: origPdfStageW,
              prevH: origPdfStageH
            });
          }
        } else {
          this.pdfPageBoardData = null;
          this._suspendedPdfBoardState = {
            ...(slideData.suspendedPdfBoardState || {
              panX: 0,
              panY: 0,
              zoomLevel: 1.0,
              xSpan: 11.5,
              ySpan: pbd.baseYSpan || 8.4
            }),
            pdfPageBoardData: pbd
          };
        }
      } else {
        this.pdfPageBoardData = null;
        this._suspendedPdfBoardState = null;
        this._lastPdfPageScreenRect = null;
      }

      if (!this._isApplyingAudioTimelineState) {
        this.stopAudioPlayback(false);
        this._preReplayLiveState = null;
        this.audioSyncData = slideData.audioSyncData
          ? this._expandAudioSyncData(JSON.parse(JSON.stringify(slideData.audioSyncData)))
          : null;
        if (!this._isCapturingExportSnapshots) {
          const hasLoadedAudio = Boolean(this.audioSyncData && this.audioSyncData.durationMs > 0);
          this._isAudioSyncPlayerVisible = Boolean(this.isStudentAudioVideoOnlyMode && hasLoadedAudio);
          if (hasLoadedAudio) {
            this.audioPlayCurrentMs = 0;
            this._lastAppliedAudioStateObj = null;
            this._replayInkBakeKey = '';
            if (this.isStudentAudioVideoOnlyMode) {
              this._isAudioReplayActive = true;
              document.body.classList.add('audio-replay-active');
              if (typeof this._syncReplayFixedStageLayout === 'function') this._syncReplayFixedStageLayout();
              this._applyAudioTimelineStateAt(0);
            } else {
              // 편집 모드에서는 녹화 종료 후 선생님이 추가로 다듬은 최신 카드·그래프·판서 상태를 그대로 보존!
              this._isAudioReplayActive = false;
              document.body.classList.remove('audio-replay-active');
            }
          }
          if (typeof this._restoreLiveUndoStackFromSlide === 'function') {
            this._restoreLiveUndoStackFromSlide(slideData);
          }
        }
        if (typeof this.syncToolbarHiddenIconsDOM === 'function') {
          this.syncToolbarHiddenIconsDOM();
        }
        this.syncAudioRecordUI();
      }

      this.updateProblemCardPosition();
      if (typeof this.syncProblemCardRectFromWidget === 'function') {
        this.syncProblemCardRectFromWidget();
      }
      this.syncWorkspaceModeUI();
      this.syncGraphSnapBarUI();
      const restoredFromInkLru = (typeof this._tryRestoreSlideInkBakeFromLru === 'function')
        ? this._tryRestoreSlideInkBakeFromLru(slideData)
        : false;
      if (!restoredFromInkLru) {
        if (typeof this.clearInkCache === 'function') {
          this.clearInkCache(false, false);
        }
        this._inkBakeDirty = true;
      }
      this.updateIntersections();
      } finally {
        this._isDeserializingSlide = false;
      }
      if (!this._isCapturingExportSnapshots && typeof this._hydrateCurrentWorkspacePdfCropRefs === 'function') {
        this._hydrateCurrentWorkspacePdfCropRefs().catch(() => { });
      }
      if (!this._isCapturingExportSnapshots && typeof this._scheduleSettledCardHiDpiRefresh === 'function') {
        this._scheduleSettledCardHiDpiRefresh();
      }
      this.render();
      if (!this._isCapturingExportSnapshots) {
        this._loadedSlideRef = slideData;
        this._loadedSlideFastSig = this._computeLiveWorkspaceFastSignature();
        this._slideDirty = false;
      }
    }

    _buildSlideSummaryBadge(slideData) {
      if (!slideData) return '빈 캔버스';
      const parts = [];
      let gCount = 0;
      try {
        const h = typeof slideData.historyJson === 'string' ? JSON.parse(slideData.historyJson) : slideData.historyJson;
        if (h && Array.isArray(h.graphs)) gCount = h.graphs.length;
      } catch (e) { }
      if (gCount === 0 && slideData.coveredGraphStateBackup && Array.isArray(slideData.coveredGraphStateBackup.graphs)) {
        gCount = slideData.coveredGraphStateBackup.graphs.length;
      }
      const gCards = (slideData.primaryGraphCard ? 1 : 0) + (Array.isArray(slideData.extraGraphs) ? slideData.extraGraphs.length : 0);
      const pCards = (slideData.primaryProblemCard ? 1 : 0) + (Array.isArray(slideData.extraProblems) ? slideData.extraProblems.length : 0);
      if (slideData.audioSyncData && slideData.audioSyncData.durationMs > 0) parts.push('🎙️음성강의');
      if (pCards > 0) parts.push(`문제카드 ${pCards}개`);
      if (gCards > 0) parts.push(`보관그래프 #${gCards}`);
      if (gCount > 0) parts.push(`함수 ${gCount}개`);
      if (parts.length === 0) parts.push('판서 노트');
      return parts.join(' · ');
    }
  }.prototype);
  delete _desc.constructor;
  Object.defineProperties(GraphApp.prototype, _desc);
}
