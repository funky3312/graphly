/**
 * Graphly Cloud Share Export, Promo Banner, Standard Smart Viewer & Reference Playlist Engine (app-viewer.js)
 * - Physical split from app-cloud.js (0-byte logic modification)
 */
{
  const _desc = Object.getOwnPropertyDescriptors(class {
    // ============================================================================
    // 🔗 [학생용/강사용 판서 페이지 + #1,#2 그래프 카드 + 전체 슬라이드 통째 클라우드 링크 생성/복원]
    // ============================================================================
    _getActiveSlidesForExport(fallbackTitle = '공유된 수업 노트') {
      const ensurePdfDataUrls = (slides) => {
        if (!Array.isArray(slides)) return slides;
        slides.forEach(s => {
          if (s && s.pdfPageBoardData && !s.pdfPageBoardData.dataUrl) {
            if (!(typeof this._hasLivePdfSourceForBoard === 'function' && this._hasLivePdfSourceForBoard(s.pdfPageBoardData))) {
              const cv = (s.pdfPageBoardData.canvas && !s.pdfPageBoardData.canvas._evicted && s.pdfPageBoardData.canvas.width > 4)
                ? s.pdfPageBoardData.canvas
                : ((typeof this._getPdfPageCanvasFromCache === 'function')
                  ? this._getPdfPageCanvasFromCache(s.pdfPageBoardData.pageNum, '', s.pdfPageBoardData.pdfDocUid || '', s.pdfPageBoardData.pdfSourcePageNum || s.pdfPageBoardData.pageNum || 1)
                  : null);
              if (cv) {
                s.pdfPageBoardData.dataUrl = cv._cachedDataUrl || (cv._cachedDataUrl = this.encodeCanvasSmartWebP(cv, 0.88));
              }
            }
          }
          if (s && s.audioSyncData) {
            s.audioSyncData = this._compactAudioSyncData(s.audioSyncData, s);
          }
        });
        return slides;
      };
      if (!this._isCapturingExportSnapshots && (this._isAudioReplayActive || this.isAudioPlaying) && !this.isStudentAudioVideoOnlyMode && typeof this.stopAudioPlayback === 'function') {
        this.stopAudioPlayback(true);
      }
      if (this.isLessonPlaylistActive && Array.isArray(this.lessonPlaylistSlides) && this.lessonPlaylistSlides.length > 0) {
        this._ensurePlaylistSlideUids(this.lessonPlaylistSlides, true);
        if (!this._isCapturingExportSnapshots) {
          this.saveCurrentSlideIntoPlaylist();
        }
        ensurePdfDataUrls(this.lessonPlaylistSlides);
        return this._remapPlaylistAudioNextSlideIndices(this._fastCloneSlideValue(this.lessonPlaylistSlides));
      }
      if (this._isCapturingExportSnapshots && this._exportSnapshotLoopBackupCurrent) {
        ensurePdfDataUrls([this._exportSnapshotLoopBackupCurrent]);
        return this._remapPlaylistAudioNextSlideIndices([this._fastCloneSlideValue(this._exportSnapshotLoopBackupCurrent)]);
      }
      const singleSlide = this.serializeFullSlideState(fallbackTitle);
      ensurePdfDataUrls([singleSlide]);
      return this._remapPlaylistAudioNextSlideIndices([this._fastCloneSlideValue(singleSlide)]);
    }

    _resetStickerArrayRevealedState(arr) {
      if (!Array.isArray(arr)) return;
      arr.forEach((stk) => {
        if (stk && typeof stk === 'object') {
          stk.revealed = false;
        }
      });
    }

    _stripGraphSnapshotInkValue(snapVal) {
      if (!snapVal) return snapVal;
      if (typeof snapVal === 'object') {
        snapVal.graphInkStrokes = [];
        return snapVal;
      }
      if (typeof snapVal === 'string') {
        try {
          const parsed = JSON.parse(snapVal);
          if (parsed && typeof parsed === 'object') {
            parsed.graphInkStrokes = [];
            return JSON.stringify(parsed);
          }
        } catch (e) { }
      }
      return snapVal;
    }

    _restoreProblemBoardStateWhenGraphExcluded(slide, hObj = null, hasRetainedAudio = false) {
      if (!slide || typeof slide !== 'object') return;
      slide.isTempPdfProblemCard = false;
      if (slide.isGraphCovered) {
        if (!hasRetainedAudio && slide.retainedPdfAudioProbCard && slide.pdfPageBoardData) {
          slide.primaryProblemCard = null;
          slide.retainedPdfAudioProbCard = false;
        }
        return;
      }
      if (typeof this._slideHasProblemLayer !== 'function' || !this._slideHasProblemLayer(slide)) return;

      slide.isGraphCovered = true;

      if (slide.pdfPageBoardData && slide.primaryProblemCard) {
        if (hasRetainedAudio) {
          slide.retainedPdfAudioProbCard = true;
          slide.primaryProblemCard.display = 'none';
        } else {
          slide.primaryProblemCard = null;
          slide.retainedPdfAudioProbCard = false;
        }
      } else if (slide.primaryProblemCard && !slide.retainedPdfAudioProbCard) {
        slide.primaryProblemCard.display = 'flex';
      }

      if (slide.suspendedPdfBoardState && typeof slide.suspendedPdfBoardState === 'object') {
        const s = slide.suspendedPdfBoardState;
        if (hObj && typeof hObj === 'object') {
          hObj.panX = (typeof s.panX === 'number' && Number.isFinite(s.panX)) ? s.panX : 0;
          hObj.panY = (typeof s.panY === 'number' && Number.isFinite(s.panY)) ? s.panY : 0;
          hObj.xSpan = (typeof s.xSpan === 'number' && s.xSpan > 0) ? s.xSpan : 11.5;
          hObj.ySpan = (typeof s.ySpan === 'number' && s.ySpan > 0)
            ? s.ySpan
            : ((slide.pdfPageBoardData && slide.pdfPageBoardData.baseYSpan) || 8.4);
          hObj.zoomLevel = (typeof s.zoomLevel === 'number' && s.zoomLevel > 0) ? s.zoomLevel : 1.0;
        }
        slide.suspendedPdfBoardState = null;
        slide.savedLayer2BoardPan = null;
      } else if (slide.savedLayer2BoardPan && typeof slide.savedLayer2BoardPan === 'object') {
        const p = slide.savedLayer2BoardPan;
        if (hObj && typeof hObj === 'object') {
          hObj.boardPanX = (typeof p.x === 'number' && Number.isFinite(p.x)) ? p.x : 0;
          hObj.boardPanY = (typeof p.y === 'number' && Number.isFinite(p.y)) ? p.y : 0;
          if (typeof p.zoom === 'number' && p.zoom > 0) hObj.boardZoom = p.zoom;
          if (typeof p.zOx === 'number' && Number.isFinite(p.zOx)) hObj.boardZoomOffsetX = p.zOx;
          if (typeof p.zOy === 'number' && Number.isFinite(p.zOy)) hObj.boardZoomOffsetY = p.zOy;
        }
        slide.savedLayer2BoardPan = null;
      }
    }

    _realignProblemOnlyBoardCamera(slide, hObj) {
      if (!slide || typeof slide !== 'object' || !hObj || typeof hObj !== 'object') return;
      if (slide.pdfPageBoardData || slide.audioSyncData || slide.isGraphCovered === false) return;

      let minX = Infinity;
      let minY = Infinity;
      let found = false;

      if (Array.isArray(hObj.inkStrokes)) {
        for (let i = 0; i < hObj.inkStrokes.length; i++) {
          const st = hObj.inkStrokes[i];
          if (!st || !st.isProblemStamp || st.onPdfBoard || (st.target || 'board') !== 'board') continue;
          const pts = st.points;
          if (!Array.isArray(pts) || pts.length < 2 || !pts[0] || !pts[1]) continue;
          const x0 = pts[0].x, y0 = pts[0].y, x1 = pts[1].x, y1 = pts[1].y;
          if (Number.isFinite(x0) && Number.isFinite(y0) && Number.isFinite(x1) && Number.isFinite(y1)) {
            minX = Math.min(minX, x0, x1);
            minY = Math.min(minY, y0, y1);
            found = true;
          }
        }
      }

      const pc = slide.primaryProblemCard;
      const hasPcAsset = Boolean(
        pc && typeof pc === 'object' &&
        (pc.imgSrc || pc.pdfCropRef || (pc.problemCardData && (pc.problemCardData.imgUrl || pc.problemCardData.pdfCropRef)))
      );
      if (hasPcAsset && !slide.retainedPdfAudioProbCard && pc.display !== 'none') {
        const parsedL = parseFloat(pc.left);
        const parsedT = parseFloat(pc.top);
        const px = (typeof pc.problemCardBaseX === 'number' && Number.isFinite(pc.problemCardBaseX))
          ? pc.problemCardBaseX
          : (Number.isFinite(parsedL) ? parsedL : 72);
        const py = (typeof pc.problemCardBaseY === 'number' && Number.isFinite(pc.problemCardBaseY))
          ? pc.problemCardBaseY
          : (Number.isFinite(parsedT) ? parsedT : 18);
        minX = Math.min(minX, px);
        minY = Math.min(minY, py);
        found = true;
      }

      if (Array.isArray(slide.extraProblems)) {
        for (let i = 0; i < slide.extraProblems.length; i++) {
          const ep = slide.extraProblems[i];
          if (!ep || typeof ep !== 'object') continue;
          const ex = (typeof ep.baseX === 'number' && Number.isFinite(ep.baseX)) ? ep.baseX : 72;
          const ey = (typeof ep.baseY === 'number' && Number.isFinite(ep.baseY)) ? ep.baseY : 18;
          minX = Math.min(minX, ex);
          minY = Math.min(minY, ey);
          found = true;
        }
      }

      hObj.boardZoom = 1;
      hObj.boardZoomOffsetX = 0;
      hObj.boardZoomOffsetY = 0;
      slide.savedLayer2BoardPan = null;

      if (!found) {
        hObj.boardPanX = 0;
        hObj.boardPanY = 0;
        return;
      }

      const targetX = minX < 68 ? 68 : (minX > 220 ? 72 : minX);
      const targetY = (minY < 18 || minY > 160) ? 22 : minY;
      hObj.boardPanX = Math.round(targetX - minX);
      hObj.boardPanY = Math.round(targetY - minY);
    }

    _applyExportFilterToSlideData(rawSlide, filterOpts = null) {
      const slide = this._fastCloneSlideValue(rawSlide);
      if (!filterOpts) return slide;
      const incProb = filterOpts.includeProblem !== false;
      const incGraph = filterOpts.includeGraph !== false;
      const incInk = filterOpts.includeInk !== false;
      const incAudio = filterOpts.includeAudio !== false;
      if (incProb && incGraph && incInk && incAudio) return slide;

      if (!incProb || !incGraph || !incInk) {
        delete slide.viewerSnapshotDataUrl;
        delete slide._viewerHiResRendered;
      }

      if (!incProb) {
        slide.primaryProblemCard = null;
        slide.extraProblems = [];
        slide.pdfPageBoardData = null;
      } else if (!incInk) {
        if (slide.primaryProblemCard) {
          slide.primaryProblemCard.problemInkStrokes = [];
          this._resetStickerArrayRevealedState(slide.primaryProblemCard.problemCardStickers);
        }
        if (Array.isArray(slide.extraProblems)) {
          slide.extraProblems.forEach(ep => {
            if (ep) {
              ep.problemInkStrokes = [];
              ep.cardInkStrokes = [];
              this._resetStickerArrayRevealedState(ep.cardStickers);
            }
          });
        }
      }

      if (!incGraph) {
        slide.primaryGraphCard = null;
        slide.extraGraphs = [];
        slide.coveredGraphStateBackup = null;
      } else if (!incInk) {
        if (slide.primaryGraphCard) {
          slide.primaryGraphCard.graphInkStrokes = [];
          this._resetStickerArrayRevealedState(slide.primaryGraphCard.graphCardStickers);
          if (slide.primaryGraphCard.primaryGraphCardSnapshot) {
            slide.primaryGraphCard.primaryGraphCardSnapshot = this._stripGraphSnapshotInkValue(slide.primaryGraphCard.primaryGraphCardSnapshot);
          }
          if (slide.primaryGraphCard.graphCardData && slide.primaryGraphCard.graphCardData.graphSnapshot) {
            slide.primaryGraphCard.graphCardData.graphSnapshot = this._stripGraphSnapshotInkValue(slide.primaryGraphCard.graphCardData.graphSnapshot);
          }
        }
        if (Array.isArray(slide.extraGraphs)) {
          slide.extraGraphs.forEach(eg => {
            if (eg) {
              eg.graphInkStrokes = [];
              eg.cardInkStrokes = [];
              this._resetStickerArrayRevealedState(eg.cardStickers);
              if (eg.graphSnapshot) {
                eg.graphSnapshot = this._stripGraphSnapshotInkValue(eg.graphSnapshot);
              }
            }
          });
        }
        if (slide.coveredGraphStateBackup) {
          slide.coveredGraphStateBackup = this._stripGraphSnapshotInkValue(slide.coveredGraphStateBackup);
        }
      }

      if (!incAudio) {
        slide.audioSyncData = null;
      } else if (slide.audioSyncData && (!incInk || !incProb || !incGraph)) {
        slide.audioSyncData = this._applyExportFilterToAudioSyncData(slide.audioSyncData, {
          includeProblem: incProb,
          includeGraph: incGraph,
          includeInk: incInk
        });
      }

      let parsedHistoryObj = null;
      if (slide.historyJson) {
        try {
          const hObj = typeof slide.historyJson === 'string' ? JSON.parse(slide.historyJson) : slide.historyJson;
          if (Array.isArray(hObj.inkStrokes)) {
            hObj.inkStrokes = hObj.inkStrokes.filter(st => {
              if (!st) return false;
              if (st.isProblemStamp) return incProb;
              if (st.isGraphStamp) return incGraph;
              return incInk;
            });
            if (!incInk) {
              hObj.inkStrokes.forEach(st => {
                if (st && st.graphStamp) {
                  if (Array.isArray(st.graphStamp.cardStrokes)) {
                    st.graphStamp.cardStrokes = [];
                  }
                  if (st.graphStamp.snap && typeof st.graphStamp.snap === 'object') {
                    st.graphStamp.snap.graphInkStrokes = [];
                  }
                }
              });
            }
          }
          if (Array.isArray(hObj.boardStickers) && (!incProb || !incGraph || !incInk)) {
            hObj.boardStickers = hObj.boardStickers.filter(stk => {
              if (!stk) return false;
              if (stk.fromProblemStamp || stk.onPdfBoard) return incProb;
              if ((stk.isStampedCardSticker && !stk.fromProblemStamp) || stk.target === 'graph') return incGraph;
              return incInk;
            });
            if (!incInk) {
              this._resetStickerArrayRevealedState(hObj.boardStickers);
            }
          }
          const hasBoardGraphStamp = Array.isArray(hObj.inkStrokes) && hObj.inkStrokes.some(st => st && st.isGraphStamp && !st.isProblemStamp);
          if (!incGraph) {
            hObj.graphs = [];
            hObj.activeGraphIdx = -1;
            hObj.dropLines = [];
            hObj.textLabels = [];
            hObj.usePiecewise = false;
            hObj.piecewiseBoundaries = [];
            hObj.piecewiseFuncMap = [];
            hObj.piecewiseInclusions = [];
            hObj.isPiecewisePeriodic = false;
            hObj.periodicStepY = 0;
            hObj.isPiecewiseLocked = false;
            hObj.showInverseGuide = false;
          } else if (!incProb && !incInk && slide.isGraphCovered && !hasBoardGraphStamp && !slide.primaryGraphCard && (!slide.extraGraphs || slide.extraGraphs.length === 0)) {
            // 그래프만 내보내기할 때 칠판 판서 모드로 덮여 있던 실시간 그래프가 있으면 자동으로 꺼내서 복원
            if ((!hObj.graphs || hObj.graphs.length === 0) && slide.coveredGraphStateBackup && Array.isArray(slide.coveredGraphStateBackup.graphs) && slide.coveredGraphStateBackup.graphs.length > 0) {
              hObj.graphs = JSON.parse(JSON.stringify(slide.coveredGraphStateBackup.graphs));
            }
            slide.isGraphCovered = false;
          }
          parsedHistoryObj = hObj;
          slide.historyJson = hObj;
        } catch (e) { }
      }

      if (incProb && !incGraph) {
        this._restoreProblemBoardStateWhenGraphExcluded(slide, parsedHistoryObj, Boolean(slide.audioSyncData));
        if (!incInk && !slide.audioSyncData) {
          this._realignProblemOnlyBoardCamera(slide, parsedHistoryObj);
        }
        if (parsedHistoryObj) {
          slide.historyJson = parsedHistoryObj;
        }
      }
      return slide;
    }

    _applyExportFilterToAudioSyncData(rawAudioSync, filterOpts = null) {
      if (!rawAudioSync || !filterOpts) return rawAudioSync;
      const incProb = filterOpts.includeProblem !== false;
      const incGraph = filterOpts.includeGraph !== false;
      const incInk = filterOpts.includeInk !== false;
      if (incProb && incGraph && incInk) return rawAudioSync;

      if (rawAudioSync._isLazyAudioStub) return rawAudioSync;
      const wasCompact = Boolean(rawAudioSync._compact);
      const rawCloned = JSON.parse(JSON.stringify(rawAudioSync));
      const expanded = (typeof this._expandAudioSyncData === 'function')
        ? this._expandAudioSyncData(rawCloned)
        : rawCloned;

      const sanitizeKeyframe = (kf) => {
        if (!kf || typeof kf !== 'object') return kf;
        if (Array.isArray(kf.boardStickers) && (!incProb || !incGraph || !incInk)) {
          kf.boardStickers = kf.boardStickers.filter((stk) => {
            if (!stk) return false;
            if (stk.fromProblemStamp || stk.onPdfBoard) return incProb;
            if ((stk.isStampedCardSticker && !stk.fromProblemStamp) || stk.target === 'graph') return incGraph;
            return incInk;
          });
        }
        if (!incProb) {
          kf.probCardVisible = false;
          kf.probCardUid = null;
          kf.extraProbsCount = 0;
          kf.extraProbStates = [];
          kf.problemCardStickers = [];
          kf.pdfBoardLayout = null;
        }
        if (!incGraph) {
          kf.graphs = [];
          kf.dropLines = [];
          kf.textLabels = [];
          kf.usePiecewise = false;
          kf.piecewiseBoundaries = [];
          kf.graphCardVisible = false;
          kf.graphCardUid = null;
          kf.graphCardPipSnap = null;
          kf.graphCardSnap = null;
          kf.extraGraphsCount = 0;
          kf.extraGraphStates = [];
          kf.graphCardStickers = [];
          kf.toolkitModalId = null;
          kf.toolkitStatic = null;
          kf.toolkitDyn = null;
        }
        if (!incInk) {
          kf.lassoState = null;
          kf.stickerDraft = null;
          kf.cardStickerDraft = null;
          if (kf.graphCardPipSnap && typeof kf.graphCardPipSnap === 'object') {
            kf.graphCardPipSnap.graphInkStrokes = [];
          }
          if (kf.graphCardSnap && typeof kf.graphCardSnap === 'object') {
            kf.graphCardSnap.graphInkStrokes = [];
          }
          this._resetStickerArrayRevealedState(kf.boardStickers);
          this._resetStickerArrayRevealedState(kf.problemCardStickers);
          this._resetStickerArrayRevealedState(kf.graphCardStickers);
          if (Array.isArray(kf.extraGraphStates)) {
            kf.extraGraphStates.forEach((st) => {
              if (!st) return;
              this._resetStickerArrayRevealedState(st.stickers);
              if (st.pipSnap && typeof st.pipSnap === 'object') {
                st.pipSnap.graphInkStrokes = [];
              }
            });
          }
          if (Array.isArray(kf.extraProbStates)) {
            kf.extraProbStates.forEach((st) => {
              if (st) this._resetStickerArrayRevealedState(st.stickers);
            });
          }
        }
        return kf;
      };

      if (expanded.initialState) sanitizeKeyframe(expanded.initialState);
      if (expanded.finalState) sanitizeKeyframe(expanded.finalState);
      if (Array.isArray(expanded.keyframes)) {
        expanded.keyframes.forEach((kf) => sanitizeKeyframe(kf));
      }
      if (Array.isArray(expanded.timeline)) {
        expanded.timeline.forEach((ev) => {
          if (!ev) return;
          if (ev.type === 'state' && ev.state) {
            sanitizeKeyframe(ev.state);
          } else if (ev.type === 'cursor' && !incInk) {
            ev.isDrawing = false;
          }
        });
      }

      if (expanded.cardAssetPool && typeof expanded.cardAssetPool === 'object') {
        Object.keys(expanded.cardAssetPool).forEach(uid => {
          const entry = expanded.cardAssetPool[uid];
          if (!entry) return;
          if (!incProb && entry.kind === 'prob') {
            delete expanded.cardAssetPool[uid];
            return;
          }
          if (!incGraph && entry.kind === 'graph') {
            delete expanded.cardAssetPool[uid];
            return;
          }
          if (!incInk) {
            if (Array.isArray(entry.cardStrokes)) {
              entry.cardStrokes = [];
            }
            this._resetStickerArrayRevealedState(entry.cardStickers);
          }
        });
      }
      if (!incProb && expanded.archivedPdfBoards) {
        expanded.archivedPdfBoards = {};
      }

      if (!incInk) {
        expanded.laserStrokes = [];
        expanded.erasedStrokes = Array.isArray(expanded.erasedStrokes)
          ? expanded.erasedStrokes.filter(e => e && (e.isProblemStamp ? incProb : (e.isGraphStamp ? incGraph : false)))
          : [];
        expanded.erasedStrokes.forEach((e) => {
          if (e && e.graphStamp) {
            if (Array.isArray(e.graphStamp.cardStrokes)) {
              e.graphStamp.cardStrokes = [];
            }
            if (e.graphStamp.snap && typeof e.graphStamp.snap === 'object') {
              e.graphStamp.snap.graphInkStrokes = [];
            }
          }
        });
      } else if (Array.isArray(expanded.erasedStrokes)) {
        expanded.erasedStrokes = expanded.erasedStrokes.filter((entry) => {
          if (!entry) return false;
          if (entry.isProblemStamp) return incProb;
          if (entry.isGraphStamp) return incGraph;
          const tgt = String(entry.target || '');
          const ck = String(entry.cardKey || '');
          if (!incProb && (tgt === 'problem' || ck.startsWith('problem') || entry.onPdfBoard)) return false;
          if (!incGraph && !entry.onPdfBoard && (tgt === 'graph' || ck.startsWith('graph'))) return false;
          return true;
        });
      }

      return (wasCompact && typeof this._compactAudioSyncData === 'function')
        ? this._compactAudioSyncData(expanded)
        : expanded;
    }

    parseExportSlideRangeSpec(rawSpec, maxSlideCount) {
      const total = Math.max(1, Math.floor(Number(maxSlideCount) || 1));
      if (typeof this.parsePdfPageSelectionSpec === 'function') {
        const res = this.parsePdfPageSelectionSpec(rawSpec, total);
        const pages = Array.isArray(res && res.pages) ? res.pages : [];
        return {
          pages,
          indices: pages.map((p) => p - 1),
          hasInput: Boolean(res && res.hasInput),
          hasInvalidToken: Boolean(res && res.hasInvalidToken)
        };
      }
      const trimmed = String(rawSpec || '').trim();
      if (!trimmed) {
        return { pages: [], indices: [], hasInput: false, hasInvalidToken: false };
      }
      if (/^(전체|all|\*)$/i.test(trimmed)) {
        const allP = Array.from({ length: total }, (_, i) => i + 1);
        return { pages: allP, indices: allP.map((p) => p - 1), hasInput: true, hasInvalidToken: false };
      }
      const seen = new Set();
      const pages = [];
      let hasInvalidToken = false;
      const tokens = trimmed.split(/[\s,;]+/).filter(Boolean);
      for (const tok of tokens) {
        if (/^\d+$/.test(tok)) {
          const p = parseInt(tok, 10);
          if (p >= 1 && p <= total) {
            if (!seen.has(p)) { seen.add(p); pages.push(p); }
          } else {
            hasInvalidToken = true;
          }
          continue;
        }
        const m = tok.match(/^(\d+)\s*[-~–—]\s*(\d+)$/);
        if (m) {
          const a = parseInt(m[1], 10);
          const b = parseInt(m[2], 10);
          const lo = Math.min(a, b);
          const hi = Math.max(a, b);
          if (hi < 1 || lo > total) {
            hasInvalidToken = true;
          } else {
            const cLo = Math.max(1, lo);
            const cHi = Math.min(total, hi);
            for (let p = cLo; p <= cHi; p++) {
              if (!seen.has(p)) { seen.add(p); pages.push(p); }
            }
          }
          continue;
        }
        hasInvalidToken = true;
      }
      return { pages, indices: pages.map((p) => p - 1), hasInput: true, hasInvalidToken };
    }

    _getFilteredSlidesForExport(fallbackTitle = '공유된 수업 노트', scope = 'current', filterOpts = null) {
      const effScope = scope || this.exportScope || 'current';
      const effFilter = filterOpts || this.exportFilter || { includeProblem: true, includeGraph: true, includeInk: true, includeAudio: true };
      let slides = [];
      if (effScope === 'all') {
        slides = this._getActiveSlidesForExport(fallbackTitle);
      } else if (effScope === 'range') {
        const allSlides = this._getActiveSlidesForExport(fallbackTitle);
        const { indices } = this.parseExportSlideRangeSpec(this.exportRangeSpec || '', allSlides.length);
        slides = indices.map((idx) => allSlides[idx]).filter(Boolean);
      } else if (this._isCapturingExportSnapshots && this._exportSnapshotLoopBackupCurrent) {
        slides = [JSON.parse(JSON.stringify(this._exportSnapshotLoopBackupCurrent))];
      } else {
        if ((this._isAudioReplayActive || this.isAudioPlaying) && !this.isStudentAudioVideoOnlyMode && typeof this.stopAudioPlayback === 'function') {
          this.stopAudioPlayback(true);
        }
        const curPlaylistSlide = (this.isLessonPlaylistActive && Array.isArray(this.lessonPlaylistSlides) && this.lessonPlaylistSlides[this.lessonPlaylistIndex])
          ? this.lessonPlaylistSlides[this.lessonPlaylistIndex]
          : null;
        const effTitle = (curPlaylistSlide && curPlaylistSlide.slideTitle) ? curPlaylistSlide.slideTitle : fallbackTitle;
        const effUid = curPlaylistSlide ? this._ensureSlideHasUid(curPlaylistSlide) : '';
        slides = [this.serializeFullSlideState(effTitle, effUid)];
      }
      return this._remapPlaylistAudioNextSlideIndices(slides.map(s => this._applyExportFilterToSlideData(s, effFilter)));
    }

    async _waitForSlideImagesReady(opts = null) {
      const skipPdfRaster = Boolean(opts && opts.skipPdfBoardRaster);
      if (this._pendingCropVectorUpgradePromise) {
        try { await this._pendingCropVectorUpgradePromise; } catch (_) { }
      }
      if (typeof this._hydrateCurrentWorkspacePdfCropRefs === 'function') {
        try { await this._hydrateCurrentWorkspacePdfCropRefs(); } catch (_) { }
      }
      if (!skipPdfRaster && this.pdfPageBoardData && (!this.pdfPageBoardData.canvas || this.pdfPageBoardData.canvas._evicted || this.pdfPageBoardData.canvas.width <= 4) && (this.pdfPageBoardData.dataUrl || (typeof this._hasLivePdfSourceForBoard === 'function' && this._hasLivePdfSourceForBoard(this.pdfPageBoardData)))) {
        if (typeof this._ensurePdfBoardCanvasFromDataUrl === 'function') {
          await this._ensurePdfBoardCanvasFromDataUrl(this.pdfPageBoardData);
        }
      }
      const imgs = Array.from(document.querySelectorAll(
        '#problemCardImg, #graphCardImg, .extra-problem-card-widget .problem-card-img, .extra-graph-card-widget .problem-card-img'
      ));
      if (this.pdfPageBoardData && this.pdfPageBoardData.img) {
        imgs.push(this.pdfPageBoardData.img);
      }
      if (Array.isArray(this.inkStrokes) && typeof Image !== 'undefined') {
        for (let i = 0; i < this.inkStrokes.length; i++) {
          const st = this.inkStrokes[i];
          if (!st || !st.isGraphStamp || !st.graphStamp || st.graphStamp.kind !== 'image' || !st.graphStamp.dataUrl) {
            continue;
          }
          let cache = st._stampCache;
          if (!cache && typeof document !== 'undefined') {
            cache = { canvas: document.createElement('canvas'), key: '', img: null, imgUrl: '' };
            try {
              Object.defineProperty(st, '_stampCache', {
                value: cache,
                writable: true,
                configurable: true,
                enumerable: false
              });
            } catch (_) {
              continue;
            }
          }
          if (!cache) continue;
          if (!cache.img || cache.imgUrl !== st.graphStamp.dataUrl) {
            const stampImg = new Image();
            const safeUrl = (typeof this._sanitizeCardImageUrl === 'function')
              ? this._sanitizeCardImageUrl(st.graphStamp.dataUrl)
              : st.graphStamp.dataUrl;
            cache.img = stampImg;
            cache.imgUrl = st.graphStamp.dataUrl;
            cache.key = '';
            if (safeUrl) stampImg.src = safeUrl;
          }
          if (cache.img) {
            imgs.push(cache.img);
          }
        }
      }
      await Promise.all(imgs.map(img => {
        const attrSrc = img && typeof img.getAttribute === 'function' ? img.getAttribute('src') : '';
        if (!img || !attrSrc || !img.src) return Promise.resolve();
        if (img.complete && img.naturalWidth > 0) return Promise.resolve();
        if (typeof img.decode === 'function') {
          return img.decode().catch(() => { });
        }
        return new Promise(res => {
          img.onload = () => res();
          img.onerror = () => res();
          setTimeout(res, 120);
        });
      }));
      this.syncProblemCardRectFromWidget();
      this.renderProblemCardCanvas();
      this.syncGraphCardRectFromWidget();
      this.renderGraphCardCanvas();
      if (!skipPdfRaster && this.pdfPageBoardData && (!this.pdfPageBoardData.canvas || this.pdfPageBoardData.canvas._evicted || this.pdfPageBoardData.canvas.width <= 4)) {
        if (typeof this._ensurePdfBoardCanvasFromDataUrl === 'function') {
          await this._ensurePdfBoardCanvasFromDataUrl(this.pdfPageBoardData).catch(() => null);
        }
        if ((!this.pdfPageBoardData.canvas || this.pdfPageBoardData.canvas._evicted || this.pdfPageBoardData.canvas.width <= 4) && this.pdfPageBoardData.img && this.pdfPageBoardData.img.naturalWidth > 0) {
          const offC = document.createElement('canvas');
          offC.width = this.pdfPageBoardData.img.naturalWidth;
          offC.height = this.pdfPageBoardData.img.naturalHeight;
          offC.getContext('2d').drawImage(this.pdfPageBoardData.img, 0, 0);
          this.pdfPageBoardData.canvas = offC;
        }
      }
    }

    captureCurrentSlideViewerSnapshot(filterOpts = null, forCloud = false, opts = null) {
      const effFilter = filterOpts || this.exportFilter || { includeProblem: true, includeGraph: true, includeInk: true };
      const smartBounds = this.getSmartExportBounds(effFilter);
      const hotspots = this.extractGraphHotspotsForBounds(smartBounds, effFilter);
      const stickerHotspots = this.extractStickerHotspotsForBounds(smartBounds, effFilter);
      this._omitStickersForViewerSnapshot = true;
      const isMobileDevice = (typeof window !== 'undefined') && (window.innerWidth <= 768 || window.innerHeight <= 500);
      const isIOSDevice = (typeof this.isIOSOrIPad === 'function') && this.isIOSOrIPad();
      const useWebKitCanvasCap = Boolean(isIOSDevice || isMobileDevice || (typeof this._isViewerTouchTabletOrMobile === 'function' && this._isViewerTouchTabletOrMobile()));
      const hasPdfBoardForSnap = Boolean(
        effFilter.includeProblem !== false &&
        this.pdfPageBoardData &&
        this.pdfPageBoardData.mathW > 0 &&
        this.pdfPageBoardData.mathH > 0 &&
        smartBounds &&
        smartBounds.width > 0 &&
        smartBounds.height > 0
      );
      const isViewerFitBase = Boolean(opts && opts.forViewerFitBase);
      const explicitTargetPxW = (opts && Number(opts.targetPxW) > 0) ? Number(opts.targetPxW) : 0;
      let hitCap = false;
      let targetScale = isMobileDevice ? (isViewerFitBase ? 2.2 : 2.6) : (forCloud ? 3.0 : (isViewerFitBase ? 2.4 : 3.2));
      if (explicitTargetPxW > 0 && smartBounds && smartBounds.width > 0 && smartBounds.height > 0) {
        const maxSnapSide = (opts && Number(opts.maxSnapSide) > 0)
          ? Number(opts.maxSnapSide)
          : (useWebKitCanvasCap ? 2688 : 3840);
        const maxSnapArea = (opts && Number(opts.maxSnapArea) > 0)
          ? Number(opts.maxSnapArea)
          : (useWebKitCanvasCap ? 5400000 : 8500000);
        const desiredScale = explicitTargetPxW / Math.max(1, smartBounds.width);
        const sideCapScale = maxSnapSide / Math.max(1, smartBounds.width, smartBounds.height);
        const areaCapScale = Math.sqrt(maxSnapArea / Math.max(1, smartBounds.width * smartBounds.height));
        const capScale = Math.min(sideCapScale, areaCapScale);
        if (desiredScale > capScale * 1.01) {
          hitCap = true;
        }
        targetScale = Math.max(0.2, Math.min(desiredScale, capScale));
      } else if (hasPdfBoardForSnap) {
        const pbd = this.pdfPageBoardData;
        const cx = pbd.centerX || 0;
        const cy = pbd.centerY || 0;
        const pTL = this.mathToScreen(cx - pbd.mathW / 2, cy + pbd.mathH / 2);
        const pBR = this.mathToScreen(cx + pbd.mathW / 2, cy - pbd.mathH / 2);
        const pdfScreenW = Math.max(1, Math.abs(pBR.x - pTL.x));
        const nativePxW = (pbd.canvas && !pbd.canvas._evicted && pbd.canvas.width > 4)
          ? pbd.canvas.width
          : (pbd.pixelW || 2800);
        const rawTargetPdfPxW = Math.max(2400, Math.min(2850, nativePxW));
        const targetPdfPxW = isViewerFitBase
          ? Math.min(rawTargetPdfPxW, useWebKitCanvasCap ? 2200 : 2560)
          : rawTargetPdfPxW;
        const rawPdfScale = targetPdfPxW / pdfScreenW;
        const maxSnapSide = isViewerFitBase
          ? (useWebKitCanvasCap ? 2688 : 3072)
          : (useWebKitCanvasCap ? 3584 : 4080);
        const maxSnapArea = isViewerFitBase
          ? (useWebKitCanvasCap ? 5200000 : 6800000)
          : (useWebKitCanvasCap ? 11500000 : 15800000);
        const sideCapScale = maxSnapSide / Math.max(1, smartBounds.width, smartBounds.height);
        const areaCapScale = Math.sqrt(maxSnapArea / Math.max(1, smartBounds.width * smartBounds.height));
        targetScale = Math.max(0.2, Math.min(rawPdfScale, sideCapScale, areaCapScale));
      } else if (this.isGraphCovered && !this.pdfPageBoardData && smartBounds && smartBounds.width > 0 && smartBounds.height > 0) {
        const safeBz = Math.max(0.2, Math.min(4.0, this.boardZoom || 1.0));
        let minProbScreenW = 0;
        if (effFilter.includeProblem !== false) {
          if (typeof document !== 'undefined') {
            const probEls = document.querySelectorAll('#problemCardWidget, .extra-problem-card-widget');
            for (let pi = 0; pi < probEls.length; pi++) {
              const pel = probEls[pi];
              if (!pel || pel.style.display === 'none' || pel.classList.contains('minimized')) continue;
              const bodyEl = pel.querySelector('.problem-card-body') || pel;
              const r = bodyEl.getBoundingClientRect();
              if (r && r.width >= 80 * safeBz && r.height >= 24 * safeBz) {
                minProbScreenW = minProbScreenW > 0 ? Math.min(minProbScreenW, r.width) : r.width;
              }
            }
          }
          if (Array.isArray(this.inkStrokes)) {
            for (let si = 0; si < this.inkStrokes.length; si++) {
              const st = this.inkStrokes[si];
              if (!st || !st.isProblemStamp || st.onPdfBoard || !Array.isArray(st.points) || st.points.length < 2) continue;
              const p0 = this.boardToScreen(st.points[0].x, st.points[0].y);
              const p1 = this.boardToScreen(st.points[1].x, st.points[1].y);
              const sw = Math.abs(p1.x - p0.x);
              if (sw >= 80 * safeBz) {
                minProbScreenW = minProbScreenW > 0 ? Math.min(minProbScreenW, sw) : sw;
              }
            }
          }
        }
        const probBoostScale = minProbScreenW > 0
          ? Math.min((isViewerFitBase ? 2.8 : 3.6) / safeBz, (isViewerFitBase ? 1920 : 2100) / minProbScreenW)
          : 0;
        const rawBoardScale = Math.max(targetScale / safeBz, probBoostScale);
        const maxSnapSide = isViewerFitBase
          ? (useWebKitCanvasCap ? 2688 : 3072)
          : (useWebKitCanvasCap ? (isMobileDevice ? 3840 : 4032) : 5760);
        const maxSnapArea = isViewerFitBase
          ? (useWebKitCanvasCap ? 5200000 : 6800000)
          : (useWebKitCanvasCap ? (isMobileDevice ? 12800000 : 15500000) : 19500000);
        const sideCapScale = maxSnapSide / Math.max(1, smartBounds.width, smartBounds.height);
        const areaCapScale = Math.sqrt(maxSnapArea / Math.max(1, smartBounds.width * smartBounds.height));
        targetScale = Math.max(0.2, Math.min(rawBoardScale, sideCapScale, areaCapScale));
      } else if (smartBounds && smartBounds.width > 0 && smartBounds.height > 0) {
        const maxSnapSide = isViewerFitBase
          ? (useWebKitCanvasCap ? 2688 : 3072)
          : (useWebKitCanvasCap ? (isMobileDevice ? 3840 : 4032) : 5760);
        const maxSnapArea = isViewerFitBase
          ? (useWebKitCanvasCap ? 5200000 : 6800000)
          : (useWebKitCanvasCap ? (isMobileDevice ? 12800000 : 15500000) : 19500000);
        const sideCapScale = maxSnapSide / Math.max(1, smartBounds.width, smartBounds.height);
        const areaCapScale = Math.sqrt(maxSnapArea / Math.max(1, smartBounds.width * smartBounds.height));
        targetScale = Math.max(0.2, Math.min(targetScale, sideCapScale, areaCapScale));
      }
      let exp;
      try {
        exp = this.getExportCanvas(effFilter, smartBounds, targetScale);
      } finally {
        this._omitStickersForViewerSnapshot = false;
      }
      if (exp && exp.canvas) {
        const isIOSCanvas = (typeof this.isIOSOrIPad === 'function') && this.isIOSOrIPad();
        const hardMaxPx = isIOSCanvas ? 4032 : 8192;
        const hardMaxArea = isIOSCanvas ? 15500000 : 33554432;
        if (
          exp.width >= hardMaxPx - 2 ||
          exp.height >= hardMaxPx - 2 ||
          (exp.width * exp.height) >= hardMaxArea * 0.98
        ) {
          hitCap = true;
        }
        exp.canvas._hitMaxCap = Boolean(hitCap);
      }
      let dataUrl = '';
      if (!opts || !opts.skipDataUrl) {
        try {
          const allowJpeg = !this.exportTransparent;
          const webpQuality = forCloud ? 0.88 : 0.90;
          dataUrl = this.encodeCanvasSmartWebP(exp.canvas, webpQuality, allowJpeg);
        } catch (e) {
          dataUrl = exp.canvas.toDataURL('image/png');
        }
      }
      return {
        canvas: exp.canvas,
        width: exp.width,
        height: exp.height,
        dpi: exp.dpi,
        dataUrl,
        hotspots,
        stickerHotspots,
        smartBounds,
        hitCap
      };
    }

    // ============================================================================
    // 💎 [Premium 전용 뷰어 상단 강사·학원 홍보배너 빌더 & 스마트 뷰어 렌더링 엔진]
    // ============================================================================
    _getDefaultPromoBannerConfig() {
      return {
        enabled: false,
        theme: 'slate',
        badgeText: '',
        messageText: '',
        ctaLabel: '',
        ctaUrl: '',
        activePresetIndex: -1,
        presets: []
      };
    }

    _getPromoThemeDotColor(theme) {
      const map = {
        slate: '#0f172a',
        royal: '#2563eb',
        violet: '#7c3aed',
        emerald: '#059669',
        amber: '#d97706'
      };
      return map[String(theme || '')] || '#0f172a';
    }

    _cleanSingleLinePromoText(val, maxLen = 50) {
      if (val == null) return '';
      return String(val)
        .replace(/[\u0000-\u001F\u007F]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, maxLen);
    }

    _normalizeSafePromoUrl(rawUrl) {
      const trimmed = String(rawUrl == null ? '' : rawUrl)
        .replace(/[\u0000-\u001F\u007F]/g, '')
        .trim();
      if (!trimmed) return { ok: true, url: '' };
      if (trimmed.length > 350 || /[<>"'\s]/.test(trimmed)) {
        return { ok: false, url: '' };
      }
      if (/^(javascript|data|vbscript|file|blob|about):/i.test(trimmed)) {
        return { ok: false, url: '' };
      }
      let candidate = trimmed;
      if (!/^https?:\/\//i.test(candidate)) {
        if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(candidate)) {
          return { ok: false, url: '' };
        }
        candidate = 'https://' + candidate.replace(/^\/+/, '');
      }
      try {
        const parsed = new URL(candidate);
        if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
          return { ok: false, url: '' };
        }
        const host = String(parsed.hostname || '').toLowerCase();
        if (!host || (!host.includes('.') && host !== 'localhost' && host !== '127.0.0.1')) {
          return { ok: false, url: '' };
        }
        return { ok: true, url: parsed.href };
      } catch (e) {
        return { ok: false, url: '' };
      }
    }

    _sanitizeSinglePromoPresetItem(rawItem, fallbackId = 'p1') {
      const src = (rawItem && typeof rawItem === 'object') ? rawItem : {};
      const validThemes = ['slate', 'royal', 'violet', 'emerald', 'amber'];
      const theme = validThemes.includes(String(src.theme || '')) ? String(src.theme) : 'slate';
      const badgeText = this._cleanSingleLinePromoText(src.badgeText, 24);
      const messageText = this._cleanSingleLinePromoText(src.messageText, 52);
      const ctaLabel = this._cleanSingleLinePromoText(src.ctaLabel, 14);
      const urlCheck = this._normalizeSafePromoUrl(src.ctaUrl);
      const id = this._cleanSingleLinePromoText(src.id, 20) || fallbackId;
      return {
        id,
        theme,
        badgeText,
        messageText,
        ctaLabel,
        ctaUrl: urlCheck.ok ? urlCheck.url : ''
      };
    }

    _sanitizePromoBannerConfig(raw) {
      const base = this._getDefaultPromoBannerConfig();
      if (!raw || typeof raw !== 'object') return base;

      const topItem = this._sanitizeSinglePromoPresetItem(raw, 'p1');
      const hasPresetsArray = Array.isArray(raw.presets);
      let presets = [];
      let activePresetIndex = -1;

      if (hasPresetsArray) {
        presets = raw.presets
          .slice(0, 5)
          .map((item, idx) => this._sanitizeSinglePromoPresetItem(item, `p${idx + 1}`))
          .filter((p) => Boolean(p.badgeText || p.messageText || p.ctaLabel || p.ctaUrl));

        const hasExplicitIdx = typeof raw.activePresetIndex === 'number' && Number.isFinite(raw.activePresetIndex);
        const rawIdx = hasExplicitIdx
          ? Math.trunc(raw.activePresetIndex)
          : (raw.enabled === false ? -1 : 0);

        if (presets.length === 0) {
          activePresetIndex = -1;
        } else if (rawIdx < 0) {
          activePresetIndex = -1;
        } else if (rawIdx < presets.length && Boolean(presets[rawIdx].badgeText || presets[rawIdx].messageText)) {
          activePresetIndex = rawIdx;
        } else {
          activePresetIndex = presets.findIndex((p) => Boolean(p.badgeText || p.messageText));
        }
      } else {
        const hasTopAny = Boolean(topItem.badgeText || topItem.messageText || topItem.ctaLabel || topItem.ctaUrl);
        if (hasTopAny) {
          presets = [topItem];
        }
        const hasTopBannerText = Boolean(topItem.badgeText || topItem.messageText);
        activePresetIndex = (hasTopBannerText && raw.enabled !== false) ? 0 : -1;
      }

      const activeItem = (activePresetIndex >= 0 && presets[activePresetIndex])
        ? presets[activePresetIndex]
        : (presets[0] || topItem);
      const isEnabled = Boolean(
        activePresetIndex >= 0 &&
        presets[activePresetIndex] &&
        (presets[activePresetIndex].badgeText || presets[activePresetIndex].messageText)
      );

      return {
        enabled: isEnabled,
        theme: activeItem.theme || 'slate',
        badgeText: activeItem.badgeText || '',
        messageText: activeItem.messageText || '',
        ctaLabel: activeItem.ctaLabel || '',
        ctaUrl: activeItem.ctaUrl || '',
        activePresetIndex: isEnabled ? activePresetIndex : -1,
        presets
      };
    }

    _getPromoBannerStorageKey(uid = null) {
      const targetUid = uid || ((this.cloudUser && this.cloudUser.uid) ? this.cloudUser.uid : 'guest');
      return `graphly_promo_banner_v1_${targetUid}`;
    }

    _loadPromoBannerConfigForCurrentUser() {
      let loaded = this._getDefaultPromoBannerConfig();
      try {
        const raw = localStorage.getItem(this._getPromoBannerStorageKey());
        if (raw) {
          loaded = this._sanitizePromoBannerConfig(JSON.parse(raw));
        }
      } catch (e) { }
      this.promoBannerConfig = loaded;
      if (typeof this.syncPromoBannerEntryButtonsUI === 'function') {
        this.syncPromoBannerEntryButtonsUI();
      }
      return this.promoBannerConfig;
    }

    _savePromoBannerConfigForCurrentUser(cfg, syncCloud = true) {
      const clean = this._sanitizePromoBannerConfig(cfg);
      this.promoBannerConfig = clean;
      try {
        localStorage.setItem(this._getPromoBannerStorageKey(), JSON.stringify(clean));
      } catch (e) { }
      if (syncCloud) {
        if (typeof this.flushSaveUserPreferencesNow === 'function') {
          this.flushSaveUserPreferencesNow();
        } else if (typeof this.scheduleSaveUserPreferences === 'function') {
          this.scheduleSaveUserPreferences();
        }
      }
      if (typeof this.syncPromoBannerEntryButtonsUI === 'function') {
        this.syncPromoBannerEntryButtonsUI();
      }
      if (typeof this._invalidateShareModalLinkCache === 'function') {
        this._invalidateShareModalLinkCache();
      }
      return clean;
    }

    getPromoBannerConfig() {
      if (!this.promoBannerConfig || typeof this.promoBannerConfig !== 'object') {
        return this._loadPromoBannerConfigForCurrentUser();
      }
      return this._sanitizePromoBannerConfig(this.promoBannerConfig);
    }

    getEffectiveSharePromoBanner() {
      if (!this.cloudUser || !this.cloudUser.uid) return null;
      const quota = typeof this.getCurrentTierQuota === 'function' ? this.getCurrentTierQuota() : null;
      if (!quota || quota.tier !== 'premium' || !quota.isPermanentShare) return null;
      const cfg = this.getPromoBannerConfig();
      if (cfg.enabled === false || Number(cfg.activePresetIndex) < 0) return null;
      if (!cfg.badgeText && !cfg.messageText) return null;
      return {
        enabled: true,
        theme: cfg.theme,
        badgeText: cfg.badgeText,
        messageText: cfg.messageText,
        ctaLabel: cfg.ctaUrl ? (cfg.ctaLabel || '바로가기') : '',
        ctaUrl: cfg.ctaUrl || ''
      };
    }

    _getPromoBannerSignature() {
      const eff = this.getEffectiveSharePromoBanner();
      if (!eff) return 'nopromo';
      return `${eff.theme}|${eff.badgeText}|${eff.messageText}|${eff.ctaLabel}|${eff.ctaUrl}`;
    }

    _getValidViewerPromoBanner(pkg) {
      if (!pkg || !pkg.promoBanner || typeof pkg.promoBanner !== 'object') return null;
      if (pkg.promoBanner.enabled === false) return null;

      const isLocalPreview = Boolean(pkg._isLocalPreview === true && !pkg._viewerShareUrl && !pkg._fromVaultPointer);
      const isPermShare = Boolean(pkg.isPermanentShare || pkg._topIsPermanentShare || pkg.expiresAt === 0);
      const effShareTier = (typeof pkg._topShareTier === 'string' && pkg._topShareTier)
        ? pkg._topShareTier
        : String(pkg.shareTier || '');
      const isPremiumTierShare = Boolean(effShareTier === 'premium');
      if (!isLocalPreview && !isPermShare && !isPremiumTierShare) return null;

      if (!isLocalPreview && isPermShare) {
        const hasTop = Boolean(pkg._hasTopPremiumActiveUntil || pkg._topPremiumActiveUntil !== undefined);
        const premUntil = hasTop
          ? (Number(pkg._topPremiumActiveUntil) || 0)
          : (Number(pkg.premiumActiveUntil) || 0);
        const cfg = typeof this.getSubscriptionQuotaConfig === 'function' ? this.getSubscriptionQuotaConfig() : null;
        const graceDays = (cfg && Number(cfg.premiumShareGraceDays)) || 7;
        const graceMs = graceDays * 24 * 60 * 60 * 1000;
        if ((hasTop && premUntil <= 0) || (premUntil > 0 && Date.now() > (premUntil + graceMs))) {
          return null;
        }
      }

      const clean = this._sanitizePromoBannerConfig(pkg.promoBanner);
      if (!clean.badgeText && !clean.messageText) return null;
      if (isLocalPreview && pkg.promoBanner._isSampleCta) {
        clean._isSampleCta = true;
      }
      return clean;
    }

    _renderPromoBannerPillDOM(banner, variant = 'gate') {
      const clean = this._sanitizePromoBannerConfig(banner);
      const isSampleCta = Boolean(banner && banner._isSampleCta);
      const hasBadge = Boolean(clean.badgeText);
      const hasMsg = Boolean(clean.messageText);
      const showMsg = Boolean(hasMsg || !hasBadge);
      const hasCta = Boolean(clean.ctaUrl);

      const classes = ['viewer-promo-banner-pill', `theme-${clean.theme}`];
      if (variant === 'gate') classes.push('is-gate-banner');
      if (variant === 'ending') classes.push('is-ending-banner');
      if (hasBadge) classes.push('has-badge');
      if (showMsg) classes.push('has-msg');
      if (hasCta) classes.push('has-cta');

      const pill = document.createElement('div');
      pill.className = classes.join(' ');
      pill.addEventListener('pointerdown', (e) => e.stopPropagation());
      pill.addEventListener('click', (e) => e.stopPropagation());

      if (hasBadge) {
        const badgeEl = document.createElement('span');
        badgeEl.className = 'viewer-promo-badge';
        badgeEl.textContent = clean.badgeText;
        pill.appendChild(badgeEl);
      }

      if (showMsg) {
        const msgEl = document.createElement('span');
        msgEl.className = 'viewer-promo-msg';
        msgEl.textContent = hasMsg ? clean.messageText : '한 줄 홍보 문구가 여기에 표시됩니다';
        pill.appendChild(msgEl);
      }

      if (hasCta) {
        const ctaLink = document.createElement('a');
        ctaLink.className = 'viewer-promo-cta-btn';
        ctaLink.href = isSampleCta ? '#' : clean.ctaUrl;
        if (!isSampleCta) {
          ctaLink.target = '_blank';
          ctaLink.rel = 'noopener noreferrer nofollow';
        }
        ctaLink.textContent = `${clean.ctaLabel || '바로가기'} ↗`;
        ctaLink.addEventListener('pointerdown', (e) => e.stopPropagation());
        ctaLink.addEventListener('click', (e) => {
          e.stopPropagation();
          if (isSampleCta) {
            e.preventDefault();
          }
        });
        pill.appendChild(ctaLink);
      }

      return pill;
    }

    syncPromoBannerEntryButtonsUI() {
      const badgeSettings = document.getElementById('badgeSettingsPromoStatus');
      const isLoggedIn = Boolean(this.cloudUser && this.cloudUser.uid);
      const tier = isLoggedIn && typeof this.getUserSubscriptionTier === 'function'
        ? this.getUserSubscriptionTier()
        : 'free';
      const cfg = this.getPromoBannerConfig();
      const hasAnySavedPreset = Array.isArray(cfg.presets)
        ? cfg.presets.some((p) => Boolean(p && (p.badgeText || p.messageText)))
        : Boolean(cfg.badgeText || cfg.messageText);

      if (badgeSettings) {
        badgeSettings.classList.remove('is-on', 'is-off');
        if (isLoggedIn && tier === 'premium') {
          if (hasAnySavedPreset && cfg.enabled !== false) {
            badgeSettings.textContent = '설정됨';
            badgeSettings.classList.add('is-on');
          } else {
            badgeSettings.textContent = hasAnySavedPreset ? '꺼짐' : '설정하기';
            badgeSettings.classList.add('is-off');
          }
        } else {
          badgeSettings.textContent = 'Premium';
        }
      }

      this.syncShareModalPromoBannerUI();
    }

    refreshSharePromoMarquee() {
      if (typeof document === 'undefined') return;
      const modalShare = document.getElementById('modalShare');
      if (!modalShare || !modalShare.classList.contains('show')) return;
      const boxes = modalShare.querySelectorAll('.js-share-promo-marquee');
      boxes.forEach((box) => {
        const txtEl = box.querySelector('.c4-marquee-text');
        if (!txtEl) return;
        box.classList.remove('is-overflowing');
        const boxW = box.clientWidth;
        const textW = txtEl.scrollWidth;
        if (boxW > 20 && textW > boxW + 4) {
          const speedPxPerSec = 36;
          const dur = Math.max(7, Math.round((textW + 36) / speedPxPerSec));
          box.style.setProperty('--marquee-dur', `${dur}s`);
          box.classList.add('is-overflowing');
        }
      });
    }

    _getValidPromoPresetsWithIndex(cfg = null) {
      const targetCfg = cfg || this.getPromoBannerConfig();
      const list = Array.isArray(targetCfg.presets) ? targetCfg.presets : [];
      const out = [];
      list.forEach((p, idx) => {
        if (!p || (!p.badgeText && !p.messageText)) return;
        out.push({
          preset: p,
          index: idx,
          label: [p.badgeText, p.messageText].filter(Boolean).join(' · ')
        });
      });
      return out;
    }

    closeSharePromoPresetDropdowns() {
      if (typeof document === 'undefined') return;
      const dd1 = document.getElementById('shareTab1PromoDropdown');
      const dd2 = document.getElementById('shareTab2PromoDropdown');
      const btnPicker = document.getElementById('btnSharePromoSummaryBox');
      const btnTab1Jump = document.getElementById('btnShareTab1PromoJump');
      if (dd1) dd1.classList.remove('open');
      if (dd2) dd2.classList.remove('open');
      if (btnPicker) {
        btnPicker.classList.remove('is-open');
        btnPicker.setAttribute('aria-expanded', 'false');
      }
      if (btnTab1Jump) {
        btnTab1Jump.setAttribute('aria-expanded', 'false');
      }
    }

    selectSharePromoPreset(presetIdx) {
      const cfg = this.getPromoBannerConfig();
      const nextIdx = Number(presetIdx);
      if (Number.isFinite(nextIdx) && nextIdx >= 0 && nextIdx < cfg.presets.length) {
        cfg.activePresetIndex = Math.trunc(nextIdx);
        cfg.enabled = true;
      } else {
        cfg.activePresetIndex = -1;
        cfg.enabled = false;
      }
      this.closeSharePromoPresetDropdowns();
      const saved = this._savePromoBannerConfigForCurrentUser(cfg, true);
      if (saved.activePresetIndex < 0) {
        this.showToast('🔕 홍보배너를 [표시 안 함]으로 변경했습니다.');
      } else {
        this.showToast('📣 선택한 홍보배너로 변경되었습니다.');
      }
    }

    _populateSharePromoPresetDropdownDOM(dropdownEl) {
      if (!dropdownEl) return;
      dropdownEl.innerHTML = '';
      const cfg = this.getPromoBannerConfig();
      const validItems = this._getValidPromoPresetsWithIndex(cfg);

      validItems.forEach((entry, displayOrder) => {
        const isAct = Boolean(cfg.enabled !== false && cfg.activePresetIndex === entry.index);
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `c4-preset-opt-btn${isAct ? ' active' : ''}`;
        btn.setAttribute('role', 'menuitemradio');
        btn.setAttribute('aria-checked', isAct ? 'true' : 'false');

        const left = document.createElement('span');
        left.className = 'c4-preset-opt-left';

        const dot = document.createElement('span');
        dot.className = 'c4-preset-opt-dot';
        dot.style.background = this._getPromoThemeDotColor(entry.preset.theme);

        const txt = document.createElement('span');
        txt.className = 'c4-preset-opt-text';
        txt.textContent = `${displayOrder + 1}. ${entry.label}`;

        left.appendChild(dot);
        left.appendChild(txt);

        const check = document.createElement('span');
        check.className = 'c4-preset-opt-check';
        check.textContent = isAct ? '✓' : '';

        btn.appendChild(left);
        btn.appendChild(check);
        btn.onclick = (e) => {
          e.stopPropagation();
          this.selectSharePromoPreset(entry.index);
        };
        dropdownEl.appendChild(btn);
      });

      const isOff = Boolean(cfg.enabled === false || cfg.activePresetIndex < 0);
      const offBtn = document.createElement('button');
      offBtn.type = 'button';
      offBtn.className = `c4-preset-opt-btn${isOff ? ' active' : ''}`;
      offBtn.setAttribute('role', 'menuitemradio');
      offBtn.setAttribute('aria-checked', isOff ? 'true' : 'false');

      const offLeft = document.createElement('span');
      offLeft.className = 'c4-preset-opt-left';

      const offDot = document.createElement('span');
      offDot.className = 'c4-preset-opt-dot';
      offDot.style.background = '#94a3b8';

      const offTxt = document.createElement('span');
      offTxt.className = 'c4-preset-opt-text';
      offTxt.textContent = '표시 안 함 (배너 끄기)';

      offLeft.appendChild(offDot);
      offLeft.appendChild(offTxt);

      const offCheck = document.createElement('span');
      offCheck.className = 'c4-preset-opt-check';
      offCheck.textContent = isOff ? '✓' : '';

      offBtn.appendChild(offLeft);
      offBtn.appendChild(offCheck);
      offBtn.onclick = (e) => {
        e.stopPropagation();
        this.selectSharePromoPreset(-1);
      };
      dropdownEl.appendChild(offBtn);

      const divider = document.createElement('div');
      divider.className = 'c4-preset-dd-divider';
      dropdownEl.appendChild(divider);

      const manageBtn = document.createElement('button');
      manageBtn.type = 'button';
      manageBtn.className = 'c4-preset-manage-btn';
      const manageLbl = document.createElement('span');
      manageLbl.textContent = '배너 프리셋 추가 · 설정';
      const manageArrow = document.createElement('span');
      manageArrow.textContent = '›';
      manageBtn.appendChild(manageLbl);
      manageBtn.appendChild(manageArrow);
      manageBtn.onclick = (e) => {
        e.stopPropagation();
        this.closeSharePromoPresetDropdowns();
        this.openPromoBannerSettingsModal();
      };
      dropdownEl.appendChild(manageBtn);
    }

    toggleSharePromoPresetDropdown(target = 'tab2') {
      const isLoggedIn = Boolean(this.cloudUser && this.cloudUser.uid);
      const tier = isLoggedIn && typeof this.getUserSubscriptionTier === 'function'
        ? this.getUserSubscriptionTier()
        : 'free';
      const isPremium = Boolean(isLoggedIn && tier === 'premium');
      const cfg = this.getPromoBannerConfig();
      const validItems = this._getValidPromoPresetsWithIndex(cfg);

      if (!isPremium || validItems.length === 0) {
        this.closeSharePromoPresetDropdowns();
        this.openPromoBannerSettingsModal();
        return;
      }

      const isTab1 = target === 'tab1';
      const targetEl = document.getElementById(isTab1 ? 'shareTab1PromoDropdown' : 'shareTab2PromoDropdown');
      if (!targetEl) return;

      const wasOpen = targetEl.classList.contains('open');
      this.closeSharePromoPresetDropdowns();
      if (wasOpen) return;

      this._populateSharePromoPresetDropdownDOM(targetEl);
      targetEl.classList.add('open');

      if (isTab1) {
        const btnTab1Jump = document.getElementById('btnShareTab1PromoJump');
        if (btnTab1Jump) btnTab1Jump.setAttribute('aria-expanded', 'true');
      } else {
        const btnPicker = document.getElementById('btnSharePromoSummaryBox');
        if (btnPicker) {
          btnPicker.classList.add('is-open');
          btnPicker.setAttribute('aria-expanded', 'true');
        }
      }
    }

    syncShareModalPromoBannerUI() {
      const lblSummary = document.getElementById('lblSharePromoSummary');
      const lblSummaryClone = document.getElementById('lblSharePromoSummaryClone');
      const dotStatus = document.getElementById('dotSharePromoStatus');
      const btnPicker = document.getElementById('btnSharePromoSummaryBox');
      const wrapToggle = document.getElementById('wrapShareQuickPromoToggle');
      const btnOpen = document.getElementById('btnOpenPromoBannerFromShare');
      const tab1Strip = document.getElementById('shareTab1PromoStrip');
      const lblTab1Text = document.getElementById('lblShareTab1PromoText');
      const lblTab1Clone = document.getElementById('lblShareTab1PromoClone');
      if (wrapToggle) wrapToggle.style.display = 'none';

      this.closeSharePromoPresetDropdowns();

      const isLoggedIn = Boolean(this.cloudUser && this.cloudUser.uid);
      const tier = isLoggedIn && typeof this.getUserSubscriptionTier === 'function'
        ? this.getUserSubscriptionTier()
        : 'free';
      const isPremium = Boolean(isLoggedIn && tier === 'premium');
      const cfg = this.getPromoBannerConfig();
      const validItems = this._getValidPromoPresetsWithIndex(cfg);
      const hasAnyPreset = validItems.length > 0;
      const hasActiveContent = Boolean(cfg.badgeText || cfg.messageText);
      const isActiveBanner = Boolean(isPremium && cfg.enabled !== false && cfg.activePresetIndex >= 0 && hasActiveContent);

      let summaryText = '';
      if (isPremium) {
        if (!hasAnyPreset) {
          summaryText = '문구를 설정해 보세요';
        } else if (!isActiveBanner) {
          summaryText = '표시 안 함 (배너 꺼짐)';
        } else {
          summaryText = [cfg.badgeText, cfg.messageText].filter(Boolean).join(' · ');
        }
        if (btnOpen) {
          btnOpen.textContent = '설정';
        }
      } else {
        summaryText = '뷰어 시작·종료 홍보배너 (Premium)';
        if (btnOpen) {
          btnOpen.textContent = '설정';
        }
      }

      if (btnPicker) {
        btnPicker.classList.toggle('is-locked-tier', !isPremium || !hasAnyPreset);
      }
      if (lblSummary) lblSummary.textContent = summaryText;
      if (lblSummaryClone) lblSummaryClone.textContent = summaryText;
      if (dotStatus) {
        dotStatus.classList.toggle('is-off', !isActiveBanner);
        dotStatus.style.background = isActiveBanner ? this._getPromoThemeDotColor(cfg.theme) : '';
      }

      const showTab1PromoStrip = Boolean(isPremium && hasAnyPreset);
      if (tab1Strip) {
        if (showTab1PromoStrip) {
          tab1Strip.style.display = 'flex';
          tab1Strip.classList.toggle('is-promo-off', !isActiveBanner);
          if (lblTab1Text) lblTab1Text.textContent = summaryText;
          if (lblTab1Clone) lblTab1Clone.textContent = summaryText;
          const tab1Dot = tab1Strip.querySelector('.c4-promo-status-dot');
          if (tab1Dot) {
            tab1Dot.classList.toggle('is-off', !isActiveBanner);
            tab1Dot.style.background = isActiveBanner ? this._getPromoThemeDotColor(cfg.theme) : '';
          }
        } else {
          tab1Strip.style.display = 'none';
          tab1Strip.classList.remove('is-promo-off');
          if (lblTab1Text) lblTab1Text.textContent = '';
          if (lblTab1Clone) lblTab1Clone.textContent = '';
        }
      }

      if (typeof requestAnimationFrame === 'function') {
        requestAnimationFrame(() => this.refreshSharePromoMarquee());
      }
    }

    _setPromoModalValidationHint(msg = '') {
      const hintEl = document.getElementById('lblPromoValidationHint');
      const inpCtaUrl = document.getElementById('inputPromoCtaUrl');
      if (!hintEl) return;
      const text = String(msg || '').trim();
      if (text) {
        hintEl.textContent = text;
        hintEl.style.display = 'block';
      } else {
        hintEl.textContent = '';
        hintEl.style.display = 'none';
        if (inpCtaUrl) inpCtaUrl.classList.remove('is-invalid-url');
      }
    }

    _collectDraftPromoBannerFromModal() {
      const inpBadge = document.getElementById('inputPromoBadgeText');
      const inpMsg = document.getElementById('inputPromoMessageText');
      const inpCtaLabel = document.getElementById('inputPromoCtaLabel');
      const inpCtaUrl = document.getElementById('inputPromoCtaUrl');
      const rawUrl = inpCtaUrl ? inpCtaUrl.value : '';
      const urlCheck = this._normalizeSafePromoUrl(rawUrl);
      const badgeText = this._cleanSingleLinePromoText(inpBadge ? inpBadge.value : '', 16);
      const messageText = this._cleanSingleLinePromoText(inpMsg ? inpMsg.value : '', 30);
      const ctaLabel = this._cleanSingleLinePromoText(inpCtaLabel ? inpCtaLabel.value : '', 8);
      const ctaUrl = urlCheck.ok ? urlCheck.url : '';
      return {
        draft: {
          enabled: Boolean(badgeText || messageText),
          theme: this._draftPromoTheme || 'slate',
          badgeText,
          messageText,
          ctaLabel,
          ctaUrl
        },
        rawUrl: String(rawUrl || '').trim(),
        urlValid: urlCheck.ok
      };
    }

    syncPromoBannerCharCounters() {
      const inpBadge = document.getElementById('inputPromoBadgeText');
      const inpMsg = document.getElementById('inputPromoMessageText');
      const inpCtaLabel = document.getElementById('inputPromoCtaLabel');
      const cntBadge = document.getElementById('cntPromoBadgeText');
      const cntMsg = document.getElementById('cntPromoMessageText');
      const cntCta = document.getElementById('cntPromoCtaLabel');

      if (inpBadge && inpBadge.value.length > 16) inpBadge.value = inpBadge.value.slice(0, 16);
      if (inpMsg && inpMsg.value.length > 30) inpMsg.value = inpMsg.value.slice(0, 30);
      if (inpCtaLabel && inpCtaLabel.value.length > 8) inpCtaLabel.value = inpCtaLabel.value.slice(0, 8);

      if (cntBadge) cntBadge.textContent = String(inpBadge ? inpBadge.value.length : 0);
      if (cntMsg) cntMsg.textContent = String(inpMsg ? inpMsg.value.length : 0);
      if (cntCta) cntCta.textContent = String(inpCtaLabel ? inpCtaLabel.value.length : 0);
    }

    renderPromoBannerLivePreview() {
      this.syncPromoBannerCharCounters();
    }

    async previewPromoBannerDraftInViewer() {
      const inpBadge = document.getElementById('inputPromoBadgeText');
      const inpCtaUrl = document.getElementById('inputPromoCtaUrl');
      const { draft, rawUrl, urlValid } = this._collectDraftPromoBannerFromModal();
      if (rawUrl && !urlValid) {
        if (inpCtaUrl) {
          inpCtaUrl.classList.add('is-invalid-url');
          if (typeof inpCtaUrl.focus === 'function') inpCtaUrl.focus();
        }
        this._setPromoModalValidationHint('올바른 인터넷 주소(https://...) 형식으로 입력해 주세요.');
        return;
      }
      if (!draft.badgeText && !draft.messageText && (draft.ctaLabel || rawUrl)) {
        this._setPromoModalValidationHint('연결 버튼을 표시하려면 소속·이름 또는 한 줄 홍보 문구를 함께 입력해 주세요.');
        if (inpBadge && typeof inpBadge.focus === 'function') inpBadge.focus();
        return;
      }
      this._setPromoModalValidationHint('');

      const hasBannerText = Boolean(draft.badgeText || draft.messageText);
      const previewBanner = hasBannerText
        ? {
            enabled: true,
            theme: draft.theme || 'slate',
            badgeText: draft.badgeText,
            messageText: draft.messageText,
            ctaLabel: draft.ctaUrl ? (draft.ctaLabel || '바로가기') : '',
            ctaUrl: draft.ctaUrl || ''
          }
        : null;

      const promoFilter = { includeProblem: true, includeGraph: true, includeInk: true };
      let cleanupPromoCropOv = null;
      if (typeof this._prepareViewerPdfCropVectorOverrides === 'function') {
        const promoSb = this.getSmartExportBounds(promoFilter);
        try {
          cleanupPromoCropOv = await this._prepareViewerPdfCropVectorOverrides({
            activeFilter: promoFilter,
            cropX: promoSb ? (promoSb.x || 0) : 0,
            cropY: promoSb ? (promoSb.y || 0) : 0,
            vecScaleX: 2.8,
            vecScaleY: 2.8
          });
        } catch (_) {
          cleanupPromoCropOv = null;
        }
      }
      let snap;
      try {
        snap = this.captureCurrentSlideViewerSnapshot(promoFilter, true);
      } finally {
        if (typeof cleanupPromoCropOv === 'function') {
          try { cleanupPromoCropOv(); } catch (_) { }
        }
      }
      if (snap && snap.canvas) {
        try { snap.canvas.width = 1; snap.canvas.height = 1; } catch (_) { }
      }
      if (!snap || !snap.dataUrl) return;

      const modal = document.getElementById('modalPromoBannerSettings');
      if (modal) {
        modal.classList.add('is-behind-preview');
      }
      this._isPromoBannerDraftPreviewOpen = true;

      const previewPkg = {
        id: 'promo_draft_preview_' + Date.now().toString(36),
        createdAt: Date.now(),
        _isLocalPreview: true,
        _isPromoBannerDraftPreview: true,
        promoBanner: previewBanner,
        exportScope: 'current',
        exportFilter: { includeProblem: true, includeGraph: true, includeInk: true, includeAudio: false },
        isPlaylist: false,
        currentIndex: 0,
        playlistSlides: [{
          slideTitle: '배너 미리보기',
          viewerSnapshotDataUrl: snap.dataUrl,
          viewerSnapshotWidth: snap.width || 1280,
          viewerSnapshotHeight: snap.height || 720,
          viewerGraphHotspots: [],
          viewerStickerHotspots: [],
          viewerSmartBounds: snap.smartBounds || null,
          _viewerHiResRendered: true
        }]
      };

      await this.openSmartNoteViewer(previewPkg, true);
    }

    closePromoBannerDraftPreview() {
      if (!this._isPromoBannerDraftPreviewOpen && !(this._viewerPkg && this._viewerPkg._isPromoBannerDraftPreview)) {
        return false;
      }
      this._isPromoBannerDraftPreviewOpen = false;
      this._commitPendingViewerCarouselImmediately();
      this._setSmartViewerCarouselAnimating(false);
      this._stopSmartViewerInertia();
      this._clearSmartViewerPreloadedImages();

      if (document.fullscreenElement || document.webkitFullscreenElement) {
        const exitFs = document.exitFullscreen || document.webkitExitFullscreen;
        if (typeof exitFs === 'function') {
          try {
            const p = exitFs.call(document);
            if (p && typeof p.catch === 'function') p.catch(() => { });
          } catch (_) { }
        }
      }

      if (typeof this._clearSmartViewerAutoHide === 'function') this._clearSmartViewerAutoHide(true);
      if (typeof this._hideSmartViewerFloatingPageToast === 'function') this._hideSmartViewerFloatingPageToast();
      const overlay = document.getElementById('smartNoteViewerOverlay');
      const fsGate = document.getElementById('viewerFullscreenGate');
      const backBtn = document.getElementById('btnExitPromoDraftPreview');
      if (backBtn) backBtn.style.display = 'none';
      if (fsGate) fsGate.style.display = 'none';
      if (overlay) {
        overlay.style.display = 'none';
        overlay.classList.remove('is-promo-draft-preview', 'viewer-entry-gate-active', 'viewer-immersive-fullscreen');
      }
      if (typeof this._syncIosTopGuardColor === 'function') this._syncIosTopGuardColor();
      this._viewerPkg = null;

      const modal = document.getElementById('modalPromoBannerSettings');
      if (modal) {
        modal.classList.remove('is-behind-preview');
        modal.classList.add('show');
      }
      return true;
    }

    _commitCurrentPromoModalInputsToDraftSlot() {
      if (!Array.isArray(this._draftPromoPresets) || this._draftPromoPresets.length === 0) return;
      const idx = Math.max(0, Math.min(this._draftPromoPresets.length - 1, Number(this._draftPromoSlotIdx) || 0));
      const inpBadge = document.getElementById('inputPromoBadgeText');
      const inpMsg = document.getElementById('inputPromoMessageText');
      const inpCtaLabel = document.getElementById('inputPromoCtaLabel');
      const inpCtaUrl = document.getElementById('inputPromoCtaUrl');
      const prev = this._draftPromoPresets[idx] || {};
      this._draftPromoPresets[idx] = {
        id: prev.id || `p${idx + 1}`,
        theme: this._draftPromoTheme || 'slate',
        badgeText: inpBadge ? inpBadge.value : '',
        messageText: inpMsg ? inpMsg.value : '',
        ctaLabel: inpCtaLabel ? inpCtaLabel.value : '',
        rawUrl: inpCtaUrl ? inpCtaUrl.value : ''
      };
    }

    _loadDraftPromoSlotIntoModalInputs(slotIdx) {
      if (!Array.isArray(this._draftPromoPresets) || this._draftPromoPresets.length === 0) return;
      const idx = Math.max(0, Math.min(this._draftPromoPresets.length - 1, Number(slotIdx) || 0));
      this._draftPromoSlotIdx = idx;
      const slot = this._draftPromoPresets[idx] || {};
      this._draftPromoTheme = slot.theme || 'slate';

      const inpBadge = document.getElementById('inputPromoBadgeText');
      const inpMsg = document.getElementById('inputPromoMessageText');
      const inpCtaLabel = document.getElementById('inputPromoCtaLabel');
      const inpCtaUrl = document.getElementById('inputPromoCtaUrl');
      if (inpBadge) inpBadge.value = String(slot.badgeText || '').slice(0, 16);
      if (inpMsg) inpMsg.value = String(slot.messageText || '').slice(0, 30);
      if (inpCtaLabel) inpCtaLabel.value = String(slot.ctaLabel || '').slice(0, 8);
      if (inpCtaUrl) inpCtaUrl.value = String(slot.rawUrl != null ? slot.rawUrl : (slot.ctaUrl || ''));

      this._setPromoModalValidationHint('');
      this.syncPromoBannerSettingsModalUI();
    }

    renderPromoPresetSlotsBarUI() {
      const barEl = document.getElementById('promoPresetSlotsBar');
      const btnDel = document.getElementById('btnDeletePromoPresetSlot');
      if (!barEl) return;
      const slots = Array.isArray(this._draftPromoPresets) ? this._draftPromoPresets : [];
      const curIdx = Math.max(0, Math.min(Math.max(0, slots.length - 1), Number(this._draftPromoSlotIdx) || 0));

      barEl.innerHTML = '';
      slots.forEach((slot, idx) => {
        const chip = document.createElement('button');
        chip.type = 'button';
        chip.className = `promo-preset-slot-chip${idx === curIdx ? ' active' : ''}`;

        const hasText = Boolean(
          this._cleanSingleLinePromoText(slot.badgeText, 16) ||
          this._cleanSingleLinePromoText(slot.messageText, 30)
        );
        const dot = document.createElement('span');
        dot.className = `promo-preset-slot-dot${hasText ? '' : ' is-empty'}`;
        if (hasText) {
          dot.style.background = this._getPromoThemeDotColor(slot.theme);
        }

        const lbl = document.createElement('span');
        lbl.textContent = `배너 ${idx + 1}`;

        chip.appendChild(dot);
        chip.appendChild(lbl);
        chip.onclick = () => {
          if (idx === this._draftPromoSlotIdx) return;
          this._commitCurrentPromoModalInputsToDraftSlot();
          this._loadDraftPromoSlotIntoModalInputs(idx);
        };
        barEl.appendChild(chip);
      });

      if (slots.length < 5) {
        const addBtn = document.createElement('button');
        addBtn.type = 'button';
        addBtn.className = 'promo-preset-add-chip';
        addBtn.textContent = '+ 추가';
        addBtn.onclick = () => {
          if (!Array.isArray(this._draftPromoPresets) || this._draftPromoPresets.length >= 5) return;
          this._commitCurrentPromoModalInputsToDraftSlot();
          this._draftPromoPresets.push({
            id: `p${Date.now().toString(36).slice(-4)}`,
            theme: 'slate',
            badgeText: '',
            messageText: '',
            ctaLabel: '',
            rawUrl: ''
          });
          this._loadDraftPromoSlotIntoModalInputs(this._draftPromoPresets.length - 1);
          const inpBadge = document.getElementById('inputPromoBadgeText');
          if (inpBadge && typeof inpBadge.focus === 'function') inpBadge.focus();
        };
        barEl.appendChild(addBtn);
      }

      if (btnDel) {
        btnDel.style.display = slots.length > 1 ? 'inline-block' : 'none';
      }
    }

    syncPromoBannerSettingsModalUI() {
      const isLoggedIn = Boolean(this.cloudUser && this.cloudUser.uid);
      const tier = isLoggedIn && typeof this.getUserSubscriptionTier === 'function'
        ? this.getUserSubscriptionTier()
        : 'free';
      const isPremium = Boolean(isLoggedIn && tier === 'premium');

      const upsellNotice = document.getElementById('promoBannerUpsellNotice');
      const btnSave = document.getElementById('btnSavePromoBannerModal');
      if (upsellNotice) {
        upsellNotice.style.display = isPremium ? 'none' : 'block';
      }
      if (btnSave) {
        btnSave.textContent = isPremium ? '배너 설정 저장' : 'Premium 업그레이드하고 적용';
        btnSave.classList.toggle('is-upsell-btn', !isPremium);
      }

      const themeChips = document.querySelectorAll('#promoThemeChips .promo-theme-chip');
      themeChips.forEach((chip) => {
        chip.classList.toggle('active', chip.dataset.promoTheme === (this._draftPromoTheme || 'slate'));
      });

      this.syncPromoBannerCharCounters();
      this.renderPromoPresetSlotsBarUI();
    }

    openPromoBannerSettingsModal() {
      if (typeof this._blockActionDuringAudioRecording === 'function' && this._blockActionDuringAudioRecording()) return;
      const modal = document.getElementById('modalPromoBannerSettings');
      if (!modal) return;

      this.closeSharePromoPresetDropdowns();

      const cfg = this.getPromoBannerConfig();
      const sourcePresets = Array.isArray(cfg.presets) && cfg.presets.length > 0
        ? cfg.presets.slice(0, 5)
        : [{
            id: 'p1',
            theme: cfg.theme || 'slate',
            badgeText: cfg.badgeText || '',
            messageText: cfg.messageText || '',
            ctaLabel: cfg.ctaLabel || '',
            ctaUrl: cfg.ctaUrl || ''
          }];

      this._draftPromoPresets = sourcePresets.map((p, idx) => ({
        id: p.id || `p${idx + 1}`,
        theme: p.theme || 'slate',
        badgeText: String(p.badgeText || '').slice(0, 16),
        messageText: String(p.messageText || '').slice(0, 30),
        ctaLabel: String(p.ctaLabel || '').slice(0, 8),
        rawUrl: String(p.ctaUrl || '')
      }));

      const initialSlotIdx = (cfg.activePresetIndex >= 0 && cfg.activePresetIndex < this._draftPromoPresets.length)
        ? cfg.activePresetIndex
        : 0;

      const chkEnabled = document.getElementById('chkPromoBannerEnabled');
      const hasExisting = Boolean(cfg.badgeText || cfg.messageText || cfg.ctaUrl);
      if (chkEnabled) chkEnabled.checked = hasExisting ? Boolean(cfg.enabled) : true;

      modal.classList.remove('is-behind-preview');
      this._loadDraftPromoSlotIntoModalInputs(initialSlotIdx);
      modal.classList.add('show');
    }

    initPromoBannerModalEvents() {
      if (this._promoBannerEventsBound) return;
      this._promoBannerEventsBound = true;

      const modal = document.getElementById('modalPromoBannerSettings');
      const btnOpenSettings = document.getElementById('btnOpenPromoBannerFromSettings');
      const btnOpenShare = document.getElementById('btnOpenPromoBannerFromShare');
      const btnPromoSummaryBox = document.getElementById('btnSharePromoSummaryBox');
      const btnTab1PromoJump = document.getElementById('btnShareTab1PromoJump');
      const boxTab1PromoMarquee = document.getElementById('boxShareTab1PromoMarquee');
      const chkQuickShare = document.getElementById('chkShareQuickPromoToggle');
      const btnClose = document.getElementById('btnClosePromoBannerModal');
      const btnCancel = document.getElementById('btnCancelPromoBannerModal');
      const btnReset = document.getElementById('btnResetPromoBannerDraft');
      const btnSave = document.getElementById('btnSavePromoBannerModal');
      const btnPreviewInViewer = document.getElementById('btnPreviewPromoInViewer');
      const btnExitDraftPreview = document.getElementById('btnExitPromoDraftPreview');
      const chkEnabled = document.getElementById('chkPromoBannerEnabled');
      const inpBadge = document.getElementById('inputPromoBadgeText');
      const inpMsg = document.getElementById('inputPromoMessageText');
      const inpCtaLabel = document.getElementById('inputPromoCtaLabel');
      const inpCtaUrl = document.getElementById('inputPromoCtaUrl');

      const btnDeleteSlot = document.getElementById('btnDeletePromoPresetSlot');

      if (btnOpenSettings) {
        btnOpenSettings.onclick = () => this.openPromoBannerSettingsModal();
      }
      if (btnOpenShare) {
        btnOpenShare.onclick = () => {
          this.closeSharePromoPresetDropdowns();
          this.openPromoBannerSettingsModal();
        };
      }
      if (btnPromoSummaryBox) {
        btnPromoSummaryBox.onclick = (e) => {
          e.stopPropagation();
          this.toggleSharePromoPresetDropdown('tab2');
        };
      }
      if (btnTab1PromoJump) {
        btnTab1PromoJump.onclick = (e) => {
          e.stopPropagation();
          this.toggleSharePromoPresetDropdown('tab1');
        };
      }
      if (boxTab1PromoMarquee) {
        boxTab1PromoMarquee.onclick = (e) => {
          e.stopPropagation();
          this.toggleSharePromoPresetDropdown('tab1');
        };
      }
      if (btnDeleteSlot) {
        btnDeleteSlot.onclick = () => {
          if (!Array.isArray(this._draftPromoPresets) || this._draftPromoPresets.length <= 1) return;
          const delIdx = Math.max(0, Math.min(this._draftPromoPresets.length - 1, Number(this._draftPromoSlotIdx) || 0));
          this._draftPromoPresets.splice(delIdx, 1);
          const nextIdx = Math.min(delIdx, this._draftPromoPresets.length - 1);
          this._loadDraftPromoSlotIntoModalInputs(nextIdx);
        };
      }

      document.addEventListener('click', (e) => {
        const dd1 = document.getElementById('shareTab1PromoDropdown');
        const dd2 = document.getElementById('shareTab2PromoDropdown');
        const anyOpen = Boolean((dd1 && dd1.classList.contains('open')) || (dd2 && dd2.classList.contains('open')));
        if (!anyOpen) return;
        const t = e.target;
        if (t && typeof t.closest === 'function') {
          if (t.closest('#shareTab1PromoStrip') || t.closest('#sharePromoComboRow') || t.closest('#shareTab2PromoDropdown')) {
            return;
          }
        }
        this.closeSharePromoPresetDropdowns();
      });
      if (chkQuickShare) {
        chkQuickShare.onchange = () => {
          const isLoggedIn = Boolean(this.cloudUser && this.cloudUser.uid);
          const tier = isLoggedIn && typeof this.getUserSubscriptionTier === 'function'
            ? this.getUserSubscriptionTier()
            : 'free';
          if (!isLoggedIn || tier !== 'premium') {
            chkQuickShare.checked = false;
            this.openPromoBannerSettingsModal();
            return;
          }
          const cur = this.getPromoBannerConfig();
          if (!cur.badgeText && !cur.messageText) {
            chkQuickShare.checked = false;
            this.openPromoBannerSettingsModal();
            return;
          }
          cur.enabled = Boolean(chkQuickShare.checked);
          this._savePromoBannerConfigForCurrentUser(cur, true);
          this.showToast(cur.enabled ? '📢 공유 링크 홍보배너가 켜졌습니다.' : '🔕 공유 링크 홍보배너가 꺼졌습니다.');
        };
      }

      const closeModal = () => {
        this._setPromoModalValidationHint('');
        if (modal) modal.classList.remove('show', 'is-behind-preview');
      };
      if (btnClose) btnClose.onclick = closeModal;
      if (btnCancel) btnCancel.onclick = closeModal;
      if (modal) {
        modal.addEventListener('click', (e) => {
          if (e.target === modal) closeModal();
        });
      }

      if (btnPreviewInViewer) {
        btnPreviewInViewer.onclick = () => {
          this.previewPromoBannerDraftInViewer();
        };
      }
      if (btnExitDraftPreview) {
        btnExitDraftPreview.onclick = (e) => {
          e.preventDefault();
          e.stopPropagation();
          this.closePromoBannerDraftPreview();
        };
      }

      window.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && (this._isPromoBannerDraftPreviewOpen || (this._viewerPkg && this._viewerPkg._isPromoBannerDraftPreview))) {
          e.preventDefault();
          e.stopImmediatePropagation();
          this.closePromoBannerDraftPreview();
        }
      }, { capture: true });

      document.querySelectorAll('#promoThemeChips .promo-theme-chip').forEach((chip) => {
        chip.onclick = () => {
          this._draftPromoTheme = chip.dataset.promoTheme || 'slate';
          this._commitCurrentPromoModalInputsToDraftSlot();
          this.syncPromoBannerSettingsModalUI();
        };
      });

      [chkEnabled, inpBadge, inpMsg, inpCtaLabel, inpCtaUrl].forEach((el) => {
        if (!el) return;
        const onFieldChange = () => {
          this._setPromoModalValidationHint('');
          this.syncPromoBannerCharCounters();
          this._commitCurrentPromoModalInputsToDraftSlot();
          this.renderPromoPresetSlotsBarUI();
        };
        el.addEventListener('input', onFieldChange);
        el.addEventListener('change', onFieldChange);
      });

      if (btnReset) {
        btnReset.onclick = () => {
          this._draftPromoTheme = 'slate';
          if (chkEnabled) chkEnabled.checked = false;
          if (inpBadge) inpBadge.value = '';
          if (inpMsg) inpMsg.value = '';
          if (inpCtaLabel) inpCtaLabel.value = '';
          if (inpCtaUrl) inpCtaUrl.value = '';
          this._commitCurrentPromoModalInputsToDraftSlot();
          this._setPromoModalValidationHint('');
          this.syncPromoBannerSettingsModalUI();
        };
      }

      if (btnSave) {
        btnSave.onclick = () => {
          const { draft, rawUrl, urlValid } = this._collectDraftPromoBannerFromModal();
          if (rawUrl && !urlValid) {
            if (inpCtaUrl) {
              inpCtaUrl.classList.add('is-invalid-url');
              if (typeof inpCtaUrl.focus === 'function') inpCtaUrl.focus();
            }
            this._setPromoModalValidationHint('올바른 인터넷 주소(https://...) 형식으로 입력해 주세요.');
            this.showToast('⚠️ 올바른 인터넷 주소(https://...) 형식으로 입력해 주세요.');
            return;
          }

          const isLoggedIn = Boolean(this.cloudUser && this.cloudUser.uid);
          const tier = isLoggedIn && typeof this.getUserSubscriptionTier === 'function'
            ? this.getUserSubscriptionTier()
            : 'free';

          if (!draft.badgeText && !draft.messageText && (draft.ctaLabel || rawUrl)) {
            this._setPromoModalValidationHint('연결 버튼을 표시하려면 소속·이름 또는 한 줄 홍보 문구를 함께 입력해 주세요.');
            this.showToast('소속·이름 또는 한 줄 홍보 문구를 함께 입력해 주세요.');
            if (inpBadge && typeof inpBadge.focus === 'function') inpBadge.focus();
            return;
          }

          this._commitCurrentPromoModalInputsToDraftSlot();
          const rawSlots = Array.isArray(this._draftPromoPresets) ? this._draftPromoPresets : [];
          const curSlotIdx = Math.max(0, Math.min(Math.max(0, rawSlots.length - 1), Number(this._draftPromoSlotIdx) || 0));
          const savedPresets = [];
          let mappedActiveIdx = -1;

          rawSlots.slice(0, 5).forEach((s, idx) => {
            const cleanItem = this._sanitizeSinglePromoPresetItem({
              id: s.id || `p${idx + 1}`,
              theme: s.theme || 'slate',
              badgeText: String(s.badgeText || '').slice(0, 16),
              messageText: String(s.messageText || '').slice(0, 30),
              ctaLabel: String(s.ctaLabel || '').slice(0, 8),
              ctaUrl: s.rawUrl != null ? s.rawUrl : s.ctaUrl
            }, `p${idx + 1}`);
            if (cleanItem.badgeText || cleanItem.messageText) {
              if (idx === curSlotIdx) {
                mappedActiveIdx = savedPresets.length;
              }
              savedPresets.push(cleanItem);
            }
          });

          const nextActiveIdx = mappedActiveIdx >= 0
            ? mappedActiveIdx
            : (savedPresets.length > 0 ? 0 : -1);
          const primaryItem = (nextActiveIdx >= 0 && savedPresets[nextActiveIdx])
            ? savedPresets[nextActiveIdx]
            : draft;
          const nextPayload = {
            enabled: nextActiveIdx >= 0,
            theme: primaryItem.theme || 'slate',
            badgeText: primaryItem.badgeText || '',
            messageText: primaryItem.messageText || '',
            ctaLabel: primaryItem.ctaLabel || '',
            ctaUrl: primaryItem.ctaUrl || '',
            activePresetIndex: nextActiveIdx,
            presets: savedPresets
          };

          if (!isLoggedIn || tier !== 'premium') {
            // 작성해 둔 문구 초안을 로컬에 보존한 뒤 즉시 Premium 업그레이드 창으로 자연스럽게 연결
            this._savePromoBannerConfigForCurrentUser(nextPayload, Boolean(isLoggedIn));
            closeModal();
            const modalShare = document.getElementById('modalShare');
            if (modalShare) modalShare.classList.remove('show');
            this.openProPricingModal('premium');
            return;
          }

          this._setPromoModalValidationHint('');
          this._savePromoBannerConfigForCurrentUser(nextPayload, true);
          closeModal();
          this.showToast('✅ 뷰어 홍보배너 설정이 저장되었습니다!');
        };
      }
    }

    syncSmartViewerPromoBannerUI(pkg = this._viewerPkg) {
      const headerEl = document.getElementById('smartNoteViewerHeader');
      const headerWrap = document.getElementById('viewerHeaderPromoBannerWrap');
      const gateWrap = document.getElementById('viewerGatePromoBannerWrap');
      const validBanner = this._getValidViewerPromoBanner(pkg);

      // 상단 헤더 홍보배너는 영구 미노출 정책 적용 (뷰어 첫 진입 게이트 & 해설 종료 엔딩 카드에만 노출)
      if (headerWrap) {
        headerWrap.innerHTML = '';
        headerWrap.style.display = 'none';
      }
      if (headerEl) {
        headerEl.classList.remove('has-promo-banner');
      }

      if (gateWrap) {
        gateWrap.innerHTML = '';
        if (validBanner) {
          gateWrap.appendChild(this._renderPromoBannerPillDOM(validBanner, 'gate'));
          gateWrap.style.display = 'flex';
        } else {
          gateWrap.style.display = 'none';
        }
      }
    }

    _getSmartViewerShareableUrl(pkg = this._viewerPkg) {
      if (!pkg || pkg._isLocalPreview || pkg._isPromoBannerDraftPreview || pkg._isOriginSolutionOverlay) return '';
      const norm = (u) => (typeof this.normalizePublicShareUrl === 'function')
        ? this.normalizePublicShareUrl(u)
        : String(u || '').trim();
      if (typeof pkg._viewerShareUrl === 'string' && pkg._viewerShareUrl.trim()) {
        return norm(pkg._viewerShareUrl);
      }
      if (typeof window !== 'undefined' && window.location) {
        const hash = String(window.location.hash || '');
        const search = String(window.location.search || '');
        if (
          /(?:^|[#&])(?:cloud|share|student)=[^&]+/i.test(hash) ||
          /(?:\?|&)(?:s|cloud)=[A-Za-z0-9_-]{6,64}(?:&|$)/.test(search) ||
          /(?:\?|&)(?:share|student)=[^&]+/i.test(search)
        ) {
          return norm(String(window.location.href || ''));
        }
      }
      return '';
    }

    _getSmartViewerShareTitle(pkg = this._viewerPkg) {
      const rawTitle = (pkg && typeof pkg.title === 'string') ? pkg.title.trim() : '';
      const isGenericTitle = !rawTitle || /^(?:공유\s*(?:수업|노트)|공유된\s*(?:수업\s*)?노트)/.test(rawTitle);
      let baseTitle = rawTitle;
      if (isGenericTitle && pkg && Array.isArray(pkg.playlistSlides) && pkg.playlistSlides.length > 0) {
        const curIdx = Math.max(0, Math.min(pkg.playlistSlides.length - 1, this._viewerSlideIdx || 0));
        const slideTitle = String((pkg.playlistSlides[curIdx] && pkg.playlistSlides[curIdx].slideTitle) || '').trim();
        if (slideTitle && !/^(?:공유된?\s*(?:수업\s*)?노트|수업\s*노트|노트)$/.test(slideTitle)) {
          baseTitle = pkg.playlistSlides.length > 1
            ? `${slideTitle} 외 ${pkg.playlistSlides.length - 1}장`
            : slideTitle;
        }
      }
      if (!baseTitle) baseTitle = 'Graphly 노트';

      const validBanner = this._getValidViewerPromoBanner(pkg);
      if (validBanner && validBanner.badgeText) {
        return `[${validBanner.badgeText}] ${baseTitle}`.slice(0, 70);
      }
      return /^Graphly/i.test(baseTitle) ? baseTitle.slice(0, 70) : `Graphly · ${baseTitle}`.slice(0, 70);
    }

    _execCommandCopyTextFallback(val) {
      if (!val || typeof document === 'undefined' || !document.body) return false;
      try {
        const ta = document.createElement('textarea');
        ta.value = val;
        ta.setAttribute('readonly', '');
        ta.setAttribute('inputmode', 'none');
        ta.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0;pointer-events:none;';
        document.body.appendChild(ta);
        ta.focus();
        ta.select();
        ta.setSelectionRange(0, val.length);
        const copied = Boolean(document.execCommand && document.execCommand('copy'));
        ta.remove();
        return copied;
      } catch (_) {
        return false;
      }
    }

    async _copyTextToClipboardReliable(text, opts = null) {
      const val = String(text || '');
      if (!val) return false;
      const syncExecFirst = Boolean(opts && opts.syncExecFirst);
      if (syncExecFirst && this._execCommandCopyTextFallback(val)) {
        return true;
      }
      if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        try {
          await navigator.clipboard.writeText(val);
          return true;
        } catch (_) { }
      }
      if (!syncExecFirst && this._execCommandCopyTextFallback(val)) {
        return true;
      }
      return false;
    }

    // 🍎 iOS/iPadOS Safari & 인앱 웹뷰 비동기 네트워크 대기(await) 후에도 첫 클릭 복사가 100% 작동하도록
    //    클릭 0ms 동기 시점에 ClipboardItem({ 'text/plain': Promise<Blob> })을 선점 등록하는 안전 헬퍼
    //    (한도 초과·네트워크 실패 시 abort()로 reject하여 기존 클립보드 오염 0% 보장)
    _beginDeferredGestureClipboardWrite() {
      let settleResolve = null;
      let settleReject = null;
      let settled = false;
      let writeTask = null;
      if (
        typeof navigator !== 'undefined' &&
        navigator.clipboard &&
        typeof navigator.clipboard.write === 'function' &&
        typeof ClipboardItem !== 'undefined'
      ) {
        const blobPromise = new Promise((res, rej) => {
          settleResolve = res;
          settleReject = rej;
        });
        try {
          const clipItem = new ClipboardItem({ 'text/plain': blobPromise });
          writeTask = navigator.clipboard.write([clipItem]).then(() => true, () => false);
        } catch (_) {
          blobPromise.catch(() => { });
          writeTask = null;
          settleResolve = null;
          settleReject = null;
        }
      }
      return {
        complete: async (text) => {
          const val = String(text || '').trim();
          if (!val) {
            if (!settled && settleReject) {
              settled = true;
              settleReject(new Error('EMPTY_CLIPBOARD_TEXT'));
            }
            if (writeTask) await writeTask.catch(() => false);
            return false;
          }
          if (!settled && settleResolve && writeTask) {
            settled = true;
            settleResolve(new Blob([val], { type: 'text/plain' }));
            const syncOk = await writeTask;
            if (syncOk) return true;
          } else if (!settled && settleReject) {
            settled = true;
            settleReject(new Error('SKIP_DEFERRED_CLIPBOARD'));
          }
          return await this._copyTextToClipboardReliable(val);
        },
        abort: async () => {
          if (!settled && settleReject) {
            settled = true;
            settleReject(new Error('ABORTED_CLIPBOARD_WRITE'));
          }
          if (writeTask) await writeTask.catch(() => false);
        }
      };
    }

    _resetViewerShareBtnFeedback(btn, defaultLabel = '공유') {
      if (!btn) return;
      if (btn._shareFeedbackTimer) {
        clearTimeout(btn._shareFeedbackTimer);
        btn._shareFeedbackTimer = null;
      }
      btn.classList.remove('is-copied');
      const iconDef = btn.querySelector('.viewer-share-icon-default');
      const iconCopied = btn.querySelector('.viewer-share-icon-copied');
      const lblEl = btn.querySelector('.viewer-share-btn-label');
      if (iconDef) iconDef.style.display = '';
      if (iconCopied) iconCopied.style.display = 'none';
      if (lblEl) lblEl.textContent = defaultLabel;
    }

    _flashViewerShareCopiedFeedback(btn, defaultLabel = '공유', copiedLabel = '복사됨') {
      if (!btn) return;
      if (btn._shareFeedbackTimer) {
        clearTimeout(btn._shareFeedbackTimer);
        btn._shareFeedbackTimer = null;
      }
      btn.classList.add('is-copied');
      const iconDef = btn.querySelector('.viewer-share-icon-default');
      const iconCopied = btn.querySelector('.viewer-share-icon-copied');
      const lblEl = btn.querySelector('.viewer-share-btn-label');
      if (iconDef) iconDef.style.display = 'none';
      if (iconCopied) iconCopied.style.display = '';
      if (lblEl) lblEl.textContent = copiedLabel;

      btn._shareFeedbackTimer = setTimeout(() => {
        btn._shareFeedbackTimer = null;
        this._resetViewerShareBtnFeedback(btn, defaultLabel);
      }, 1800);
    }

    async shareCurrentViewerLink(triggerBtn = null, opts = {}) {
      const pkg = this._viewerPkg;
      const shareUrl = this._getSmartViewerShareableUrl(pkg);
      if (!shareUrl) {
        return { ok: false, method: 'none', reason: 'no_share_url' };
      }
      const shareTitle = this._getSmartViewerShareTitle(pkg);
      const defaultLabel = opts.defaultLabel || '공유';
      const copiedLabel = opts.copiedLabel || '복사됨';

      const ua = (typeof navigator !== 'undefined' && navigator.userAgent) ? navigator.userAgent : '';
      const isMobileOrPadOS = /Android|iPhone|iPad|iPod/i.test(ua) || (/Macintosh/i.test(ua) && navigator.maxTouchPoints > 1);

      if (isMobileOrPadOS && typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
        const sharePayload = { title: shareTitle, url: shareUrl };
        let canUseNative = true;
        if (typeof navigator.canShare === 'function') {
          try {
            canUseNative = Boolean(navigator.canShare(sharePayload));
          } catch (_) {
            canUseNative = true;
          }
        }
        if (canUseNative) {
          try {
            await navigator.share(sharePayload);
            return { ok: true, method: 'native_share', url: shareUrl, title: shareTitle };
          } catch (err) {
            if (err && err.name === 'AbortError') {
              return { ok: false, method: 'aborted', url: shareUrl, title: shareTitle };
            }
            // 인앱 웹뷰 권한 제약 등으로 실패 시 즉시 클립보드 복사로 안전 폴백
          }
        }
      }

      const copied = await this._copyTextToClipboardReliable(shareUrl, {
        syncExecFirst: Boolean(triggerBtn && triggerBtn._needsSyncRetryCopy)
      });
      if (copied) {
        if (triggerBtn) {
          triggerBtn._needsSyncRetryCopy = false;
          this._flashViewerShareCopiedFeedback(triggerBtn, defaultLabel, copiedLabel);
        }
        this.showToast('🔗 수업 노트 링크가 복사되었습니다! 친구에게 붙여넣어 공유해 보세요.');
      } else {
        if (triggerBtn) triggerBtn._needsSyncRetryCopy = true;
        this.showToast('⚠️ 자동 복사가 제한되었습니다. 공유 버튼을 한 번 더 눌러 복사해 주세요.');
      }
      return { ok: copied, method: 'clipboard', url: shareUrl, title: shareTitle };
    }

    _clearAudioEndingCountdown(hideCountdownEl = true) {
      if (this._audioEndingCountdownInterval) {
        clearInterval(this._audioEndingCountdownInterval);
        this._audioEndingCountdownInterval = null;
      }
      if (this._audioEndingCountdownTimeout) {
        clearTimeout(this._audioEndingCountdownTimeout);
        this._audioEndingCountdownTimeout = null;
      }
      this._audioEndingAutoAdvanceSeq = (this._audioEndingAutoAdvanceSeq || 0) + 1;
      const btnNextVideo = document.getElementById('btnAudioEndingNextVideo');
      const btnCurNote = document.getElementById('btnAudioEndingCurNote');
      if (btnNextVideo) btnNextVideo.classList.remove('is-counting');
      if (btnCurNote) btnCurNote.classList.remove('is-counting');
      if (hideCountdownEl) {
        const cdWrap = document.getElementById('audioEndingCountdownWrap');
        if (cdWrap) cdWrap.style.display = 'none';
        const secVid = document.getElementById('lblAudioEndingVideoSec');
        const secNote = document.getElementById('lblAudioEndingNoteSec');
        if (secVid) secVid.style.display = 'none';
        if (secNote) secNote.style.display = 'none';
      }
    }

    _shouldAutoRequestPhoneFullscreen() {
      if (typeof window === 'undefined' || typeof document === 'undefined') return false;
      const body = document.body;
      if (body && (body.classList.contains('ios-standalone-pwa') || body.classList.contains('graphly-desktop-app'))) {
        return false;
      }
      const nav = (typeof navigator !== 'undefined') ? navigator : null;
      const ua = (nav && typeof nav.userAgent === 'string') ? nav.userAgent : '';
      if (!ua) return false;

      // 1) 아이패드(iPadOS 데스크톱 UA 포함) 즉시 제외
      const maxTp = Number(nav && nav.maxTouchPoints) || 0;
      const isIPad = /iPad/i.test(ua) || (/Macintosh/i.test(ua) && maxTp > 1);
      if (isIPad) return false;

      // 2) 스마트폰 UA 판별 (안드로이드 패드·안드로이드 전자칠판·PC·Windows 전자칠판 제외)
      const isIOSPhone = /iPhone|iPod/i.test(ua);
      let isAndroidPhone = false;
      if (!isIOSPhone && /Android/i.test(ua)) {
        const uaDataMobile = (nav && nav.userAgentData && typeof nav.userAgentData.mobile === 'boolean')
          ? nav.userAgentData.mobile
          : null;
        const hasTabletToken = /\b(?:Tablet|Pad)\b|SM-[TXP]\d|Lenovo[\s_-]*TB|TB-?\d{3,4}/i.test(ua);
        if (!hasTabletToken && uaDataMobile !== false && (uaDataMobile === true || /\bMobile\b/i.test(ua))) {
          isAndroidPhone = true;
        }
      }
      if (!isIOSPhone && !isAndroidPhone) return false;

      // 3) 물리 화면 짧은 변(< 600px CSS DIP) 2중 검증 (패드 모바일 보기·폴더블 펼침 화면 제외, 구형 WebView 물리픽셀만 보정)
      const scr = window.screen;
      let sw = Number(scr && scr.width) || 0;
      let sh = Number(scr && scr.height) || 0;
      const iw = Number(window.innerWidth) || 0;
      const ih = Number(window.innerHeight) || 0;
      const dpr = Math.max(1, Number(window.devicePixelRatio) || 1);
      if (sw > 0 && sh > 0 && iw > 0 && ih > 0 && dpr > 1.3) {
        if (Math.abs(sw - iw * dpr) <= 12 && sh >= ih * dpr * 0.8) {
          sw = sw / dpr;
          sh = sh / dpr;
        } else if (Math.abs(sh - iw * dpr) <= 12 && sw >= ih * dpr * 0.8) {
          sw = sw / dpr;
          sh = sh / dpr;
        }
      }
      const shortSide = (sw > 0 && sh > 0)
        ? Math.min(sw, sh)
        : ((iw > 0 && ih > 0) ? Math.min(iw, ih) : 0);
      return shortSide > 0 && shortSide < 600;
    }

    _getViewerFirstVideoSlideIndex(pkg = this._viewerPkg, preferredIdx = 0) {
      const slides = (pkg && Array.isArray(pkg.playlistSlides)) ? pkg.playlistSlides : [];
      if (!slides.length) return -1;
      const hasAud = (s) => Boolean(s && s.audioSyncData && (Number(s.audioSyncData.durationMs) > 0 || s.audioSyncData._isLazyAudioStub));
      const safePref = Math.max(0, Math.min(slides.length - 1, preferredIdx || 0));
      if (hasAud(slides[safePref])) {
        return safePref;
      }
      for (let i = 0; i < slides.length; i++) {
        if (hasAud(slides[i])) {
          return i;
        }
      }
      return -1;
    }

    _syncViewerEntryGateUI(pkg = this._viewerPkg, startIdx = 0) {
      const btnGateVideo = document.getElementById('btnViewerGateWatchVideo');
      const lblGateVideo = document.getElementById('lblViewerGateWatchVideo');
      const btnGateNote = document.getElementById('btnViewerFullscreenGateStart');
      const actionGroup = document.getElementById('viewerGateActionGroup');
      const btnOpenSafari = document.getElementById('btnViewerGateOpenSafari');
      const lblOpenSafari = document.getElementById('lblViewerGateOpenSafari');

      const isPromoDraft = Boolean(pkg && pkg._isPromoBannerDraftPreview);
      const firstVideoIdx = isPromoDraft ? -1 : this._getViewerFirstVideoSlideIndex(pkg, startIdx);
      const hasAnyVideo = firstVideoIdx >= 0;

      if (btnGateVideo) {
        btnGateVideo.style.display = hasAnyVideo ? 'inline-flex' : 'none';
        btnGateVideo.dataset.targetVideoIdx = String(hasAnyVideo ? firstVideoIdx : 0);
      }
      if (lblGateVideo && hasAnyVideo) {
        lblGateVideo.textContent = (firstVideoIdx > 0 && firstVideoIdx !== startIdx)
          ? `영상보기 (${firstVideoIdx + 1}p부터)`
          : '영상보기';
      }
      if (btnGateNote) {
        btnGateNote.classList.toggle('is-solo', !hasAnyVideo);
      }
      if (actionGroup) {
        actionGroup.classList.toggle('has-dual-choice', hasAnyVideo);
      }

      if (btnOpenSafari) {
        const inApp = (typeof this._detectInAppBrowserInfo === 'function')
          ? this._detectInAppBrowserInfo()
          : { isInApp: false, isIOS: false, isAndroid: false, isKakao: false };
        const ua = (typeof navigator !== 'undefined' && navigator.userAgent) ? String(navigator.userAgent) : '';
        const isMobileOrPad = /Android|iPhone|iPad|iPod/i.test(ua) || (/Macintosh/i.test(ua) && navigator.maxTouchPoints > 1);
        const isNativeSafari = Boolean(
          inApp.isIOS &&
          !inApp.isInApp &&
          /Safari/i.test(ua) &&
          !/CriOS|FxiOS|EdgiOS|OPiOS|Whale/i.test(ua)
        );
        const showExternalLink = Boolean(
          !isPromoDraft &&
          !(pkg && pkg._isLocalPreview) &&
          (inApp.isInApp || (isMobileOrPad && inApp.isIOS && !isNativeSafari))
        );
        if (showExternalLink) {
          if (lblOpenSafari) {
            lblOpenSafari.textContent = (inApp.isAndroid && !inApp.isIOS)
              ? 'Chrome으로 열기 ↗'
              : 'Safari로 열기 ↗';
          }
          btnOpenSafari.style.display = 'inline-flex';
        } else {
          btnOpenSafari.style.display = 'none';
        }
      }
    }

    _getStudentEndingSlideContext() {
      const slides = (this.isLessonPlaylistActive && Array.isArray(this.lessonPlaylistSlides) && this.lessonPlaylistSlides.length > 0)
        ? this.lessonPlaylistSlides
        : ((this._viewerPkg && Array.isArray(this._viewerPkg.playlistSlides) && this._viewerPkg.playlistSlides.length > 0)
          ? this._viewerPkg.playlistSlides
          : null);
      const total = slides ? slides.length : 1;
      const rawIdx = (this.isLessonPlaylistActive && typeof this.lessonPlaylistIndex === 'number')
        ? this.lessonPlaylistIndex
        : (this._viewerSlideIdx || 0);
      const curIdx = Math.max(0, Math.min(total - 1, rawIdx));
      const nextIdx = curIdx + 1;
      const hasNextNote = Boolean(slides && nextIdx < total);
      const nextSlide = hasNextNote ? slides[nextIdx] : null;
      const hasNextVideo = Boolean(nextSlide && nextSlide.audioSyncData && (Number(nextSlide.audioSyncData.durationMs) > 0 || nextSlide.audioSyncData._isLazyAudioStub));
      return { slides, total, curIdx, nextIdx, hasNextNote, hasNextVideo };
    }

    showAudioLectureEndingOverlay() {
      if (!this.isStudentAudioVideoOnlyMode) return;
      const endingOverlay = document.getElementById('viewerAudioEndingOverlay');
      if (!endingOverlay) return;

      this._clearAudioEndingCountdown(true);
      const { curIdx, hasNextNote, hasNextVideo } = this._getStudentEndingSlideContext();
      if (typeof this._setViewerSavedPlayMs === 'function') {
        this._setViewerSavedPlayMs(curIdx, 0);
      }

      const bannerWrap = document.getElementById('audioEndingPromoBannerWrap');
      const btnCurNote = document.getElementById('btnAudioEndingCurNote');
      const btnNextVideo = document.getElementById('btnAudioEndingNextVideo');
      const secVid = document.getElementById('lblAudioEndingVideoSec');
      const secNote = document.getElementById('lblAudioEndingNoteSec');
      const cdWrap = document.getElementById('audioEndingCountdownWrap');
      const cdText = document.getElementById('lblAudioEndingCountdownText');
      const validBanner = this._getValidViewerPromoBanner(this._viewerPkg);

      if (btnNextVideo) {
        btnNextVideo.classList.remove('is-unavailable', 'is-counting');
        btnNextVideo.removeAttribute('aria-disabled');
        btnNextVideo.style.display = hasNextVideo ? 'inline-flex' : 'none';
      }
      if (btnCurNote) {
        btnCurNote.classList.remove('is-counting');
        btnCurNote.classList.toggle('is-primary-countdown', !hasNextVideo);
        btnCurNote.style.display = 'inline-flex';
      }
      if (secVid) {
        secVid.textContent = '3초';
        secVid.style.display = hasNextVideo ? 'inline-flex' : 'none';
      }
      if (secNote) {
        secNote.textContent = '3초';
        secNote.style.display = hasNextVideo ? 'none' : 'inline-flex';
      }

      if (bannerWrap) {
        bannerWrap.innerHTML = '';
        if (validBanner) {
          const bannerEl = this._renderPromoBannerPillDOM(validBanner, 'ending');
          bannerEl.addEventListener('pointerdown', () => {
            this._clearAudioEndingCountdown(true);
          }, { passive: true, capture: true });
          bannerWrap.appendChild(bannerEl);
          bannerWrap.style.display = 'flex';
        } else {
          bannerWrap.style.display = 'none';
        }
      }

      endingOverlay.style.display = 'flex';
      if (typeof this._syncAudioCenterPlayPauseUI === 'function') {
        this._syncAudioCenterPlayPauseUI();
      }

      const mySeq = (this._audioEndingAutoAdvanceSeq = (this._audioEndingAutoAdvanceSeq || 0) + 1);
      let remainSec = 3;
      const activeGaugeBtn = hasNextVideo ? btnNextVideo : btnCurNote;
      const activeSecBadge = hasNextVideo ? secVid : secNote;
      if (activeGaugeBtn) {
        void activeGaugeBtn.offsetWidth;
        activeGaugeBtn.classList.add('is-counting');
      }
      if (cdWrap && cdText) {
        cdText.textContent = hasNextVideo
          ? `${remainSec}초 뒤 다음 영상이 재생됩니다`
          : `${remainSec}초 뒤 돌아갑니다`;
        cdWrap.style.display = 'inline-flex';
      }

      this._audioEndingCountdownInterval = setInterval(() => {
        if (this._audioEndingAutoAdvanceSeq !== mySeq || !this.isStudentAudioVideoOnlyMode || endingOverlay.style.display === 'none') {
          this._clearAudioEndingCountdown(true);
          return;
        }
        remainSec -= 1;
        if (remainSec > 0) {
          if (activeSecBadge) activeSecBadge.textContent = `${remainSec}초`;
          if (cdText) {
            cdText.textContent = hasNextVideo
              ? `${remainSec}초 뒤 다음 영상이 재생됩니다`
              : `${remainSec}초 뒤 돌아갑니다`;
          }
        }
      }, 1000);

      this._audioEndingCountdownTimeout = setTimeout(() => {
        if (this._audioEndingAutoAdvanceSeq !== mySeq) return;
        this._clearAudioEndingCountdown(true);
        if (!this.isStudentAudioVideoOnlyMode || endingOverlay.style.display === 'none') return;
        if (hasNextVideo) {
          this.advanceToNextVideoFromEndingOverlay(true);
        } else {
          this.openNoteViewerFromEndingOverlay(0);
        }
      }, 3000);
    }

    hideAudioLectureEndingOverlay() {
      this._clearAudioEndingCountdown(true);
      const endingOverlay = document.getElementById('viewerAudioEndingOverlay');
      if (endingOverlay && endingOverlay.style.display !== 'none') {
        endingOverlay.style.display = 'none';
        if (typeof this._syncAudioCenterPlayPauseUI === 'function') {
          this._syncAudioCenterPlayPauseUI();
        }
      }
    }

    async openNoteViewerFromEndingOverlay(offset = 0) {
      this._clearAudioEndingCountdown(true);
      const { curIdx, total, hasNextNote } = this._getStudentEndingSlideContext();
      if (offset > 0 && !hasNextNote) {
        this.showToast('다음 노트가 없습니다.');
        return;
      }
      const targetIdx = Math.max(0, Math.min(total - 1, curIdx + offset));
      this.hideAudioLectureEndingOverlay();
      this.stopAudioPlayback(true);
      this.exitStudentAudioVideoOnlyMode();
      if (this._viewerPkg && Array.isArray(this._viewerPkg.playlistSlides) && this._viewerPkg.playlistSlides.length > 0) {
        this._viewerPkg.currentIndex = Math.max(0, Math.min(this._viewerPkg.playlistSlides.length - 1, targetIdx));
        await this.openSmartNoteViewer(this._viewerPkg, true);
      } else {
        await this.openCurrentWorkspaceInSmartViewer();
      }
    }

    replayFromAudioLectureEndingOverlay() {
      this._clearAudioEndingCountdown(true);
      this.hideAudioLectureEndingOverlay();
      this.playAudioSync(0, 'video');
    }

    async advanceToNextVideoFromEndingOverlay(fromAutoTimer = false) {
      this._clearAudioEndingCountdown(true);
      const { nextIdx, hasNextVideo } = this._getStudentEndingSlideContext();
      if (!hasNextVideo) {
        if (!fromAutoTimer) {
          this.showToast('다음 영상이 없습니다.');
        }
        return;
      }
      if (this._viewerPkg && (this._viewerPkg._isRefPlaylistPointer || this._viewerPkg._hasPerSlideRefAudio)) {
        this._pendingViewerAudioSlideIdx = nextIdx;
        await this._ensureRefPlaylistAudioAndVisualLoaded(this._viewerPkg, nextIdx);
        const liveNextSl = (this.isLessonPlaylistActive && Array.isArray(this.lessonPlaylistSlides))
          ? this.lessonPlaylistSlides[nextIdx]
          : (this._viewerPkg.playlistSlides ? this._viewerPkg.playlistSlides[nextIdx] : null);
        if (!liveNextSl || !liveNextSl.audioSyncData || liveNextSl.audioSyncData._isLazyAudioStub) {
          this.showToast('⚠️ 네트워크 연결을 확인한 뒤 다음 영상을 다시 재생해 주세요.');
          return;
        }
      }
      this.hideAudioLectureEndingOverlay();
      this._replayViewerZoom = 1.0;
      this._replayViewerPanX = 0;
      this._replayViewerPanY = 0;
      this._isAutoAdvancingAudioSlide = true;
      try {
        this.jumpToPlaylistSlide(nextIdx);
      } finally {
        this._isAutoAdvancingAudioSlide = false;
      }
      if (this._enteredAudioFromViewerSlideIdx !== null) {
        this._enteredAudioFromViewerSlideIdx = this.lessonPlaylistIndex;
      }
      this.playAudioSync(0, 'video');
    }

    async buildExportSharePackageObject(scope = 'current', filterOpts = null) {
      if ((this.isAudioRecording || this._stoppingAudioRecordingPromise) && typeof this.stopAudioRecording === 'function') {
        await (this._stoppingAudioRecordingPromise || this.stopAudioRecording()).catch(() => { });
      }
      if (Array.isArray(this._pendingSlideAudioFinalizers) && this._pendingSlideAudioFinalizers.length > 0) {
        await Promise.all([...this._pendingSlideAudioFinalizers]).catch(() => { });
      }
      if ((this._isAudioReplayActive || this.isAudioPlaying) && !this.isStudentAudioVideoOnlyMode && typeof this.stopAudioPlayback === 'function') {
        this.stopAudioPlayback(true);
      }
      const effScope = scope || this.exportScope || 'current';
      const effFilter = filterOpts || this.exportFilter || { includeProblem: true, includeGraph: true, includeInk: true, includeAudio: true };
      const filteredSlides = (effScope === 'all' || effScope === 'range')
        ? this._getFilteredSlidesForExport('공유 노트', effScope, effFilter)
        : (this._isCapturingExportSnapshots && this._exportSnapshotLoopBackupCurrent
          ? this._remapPlaylistAudioNextSlideIndices([this._applyExportFilterToSlideData(JSON.parse(JSON.stringify(this._exportSnapshotLoopBackupCurrent)), effFilter)])
          : this._remapPlaylistAudioNextSlideIndices([this._applyExportFilterToSlideData(this.serializeFullSlideState('공유 노트'), effFilter)]));

      // 서브셋 PDF 변환(_embedSubsetPdfIntoSlidesIfAvailable)이 pdfDocUid를 난수로 바꾸고 크롭 imgSrc를 비우기 직전에 불변 세션키·콘텐츠 시그니처를 먼저 산출
      const preSubsetSessionKey = this._computeShareNoteSessionKey(effScope, filteredSlides, effFilter);
      const preSubsetContentSig = this._computeShareContentSignature(effScope, effFilter, filteredSlides);

      await this._populateSlideViewerSnapshotsForExport(filteredSlides, effFilter, true);

      const nowMs = Date.now();
      const quota = typeof this.getCurrentTierQuota === 'function'
        ? this.getCurrentTierQuota()
        : { tier: 'free', isGuest: !(this.cloudUser && this.cloudUser.uid), shareDailyLimit: 5, shareExpiryDays: 3, isPermanentShare: false };
      const isGuest = Boolean(quota.isGuest || !this.cloudUser || !this.cloudUser.uid);
      // Track A (캔버스 [내보내기 / 공유] 기간 제한 링크): 전 요금제 공통 공용저장소 링크 (Guest·Free 3일 / Pro·Premium 7일 후 자동 삭제)
      const isPaidShortTier = Boolean(!isGuest && (quota.tier === 'pro' || quota.tier === 'premium'));
      const expDays = isPaidShortTier
        ? (Number(quota.shareExpiryDays) > 0 ? Number(quota.shareExpiryDays) : 7)
        : (Number(quota.shareExpiryDays) > 0 ? Number(quota.shareExpiryDays) : 3);
      const expiresAtMs = nowMs + expDays * 24 * 60 * 60 * 1000;
      const randPart = this._generateSecureRandomAlphaNum(10);
      const shortId = 's' + randPart;
      const effOwnerUid = (!isGuest && this.cloudUser && this.cloudUser.uid)
        ? this.cloudUser.uid
        : this._getOrCreateGuestShareDeviceId();
      const isPremiumUser = Boolean(!isGuest && quota.tier === 'premium');
      const effPromoBanner = isPremiumUser ? this.getEffectiveSharePromoBanner() : null;
      const pkgObj = {
        id: shortId,
        title: filteredSlides.length > 1
          ? `공유 노트 ${filteredSlides.length}장 (${new Date(nowMs).toLocaleDateString('ko-KR')})`
          : `공유 노트 (${new Date(nowMs).toLocaleDateString('ko-KR')})`,
        createdAt: nowMs,
        updatedAt: nowMs,
        expiresAt: expiresAtMs,
        shareTier: isGuest ? 'guest' : (quota.tier || 'free'),
        shareExpiryDays: expDays,
        isPermanentShare: false,
        premiumActiveUntil: 0,
        promoBanner: effPromoBanner,
        ownerUid: effOwnerUid,
        exportScope: effScope,
        exportFilter: { ...effFilter },
        isPlaylist: filteredSlides.length > 1,
        playlistSlides: filteredSlides,
        currentIndex: 0
      };
      Object.defineProperties(pkgObj, {
        _preSubsetNoteSessionKey: { value: preSubsetSessionKey, enumerable: false, configurable: true },
        _preSubsetContentSig: { value: preSubsetContentSig, enumerable: false, configurable: true }
      });
      return pkgObj;
    }

    // ============================================================================
    // 🔑 [비로그인 기기 토큰 · 세션 편집 키 · KST 자정 기준 1일 5개 공유 쿼터 & 서버 티켓 연동]
    // ============================================================================
    _generateSecureRandomHex(byteLen = 16) {
      const len = Math.max(8, Number(byteLen) || 16);
      if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
        const arr = new Uint8Array(len);
        crypto.getRandomValues(arr);
        let out = '';
        for (let i = 0; i < arr.length; i++) {
          out += arr[i].toString(16).padStart(2, '0');
        }
        return out;
      }
      let fallback = '';
      while (fallback.length < len * 2) {
        fallback += Math.floor(Math.random() * 0xffffffff).toString(16).padStart(8, '0');
      }
      return fallback.slice(0, len * 2);
    }

    _generateSecureRandomAlphaNum(charLen = 10) {
      const alphabet = '0123456789abcdefghijklmnopqrstuvwxyz';
      const len = Math.max(6, Number(charLen) || 10);
      if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
        const arr = new Uint8Array(len);
        crypto.getRandomValues(arr);
        let out = '';
        for (let i = 0; i < len; i++) {
          out += alphabet[arr[i] % 36];
        }
        return out;
      }
      let fallback = '';
      while (fallback.length < len) {
        fallback += Math.random().toString(36).slice(2);
      }
      return fallback.replace(/[^a-z0-9]/g, '0').slice(0, len);
    }

    _getKstDateKey(nowMs = Date.now()) {
      return new Date(Number(nowMs) + 9 * 60 * 60 * 1000).toISOString().slice(0, 10);
    }

    _getOrCreateGuestShareDeviceId() {
      if (this._cachedGuestShareDeviceId && /^gdev_[a-f0-9]{24,64}$/.test(this._cachedGuestShareDeviceId)) {
        return this._cachedGuestShareDeviceId;
      }
      const storageKey = 'graphly_guest_device_id_v1';
      try {
        const saved = String(localStorage.getItem(storageKey) || '').trim();
        if (/^gdev_[a-f0-9]{24,64}$/.test(saved)) {
          this._cachedGuestShareDeviceId = saved;
          return saved;
        }
      } catch (e) { }
      const fresh = 'gdev_' + this._generateSecureRandomHex(16);
      this._cachedGuestShareDeviceId = fresh;
      try { localStorage.setItem(storageKey, fresh); } catch (e) { }
      if (typeof this._idbCacheSet === 'function') {
        this._idbCacheSet(storageKey, fresh, 0).catch(() => { });
      }
      return fresh;
    }

    _getOrCreateSessionOwnerEditKey(shortId) {
      const cleanId = String(shortId || '').trim();
      if (!this._sessionShareEditKeys) {
        this._sessionShareEditKeys = new Map();
      }
      if (this._sessionShareEditKeys.has(cleanId)) {
        return this._sessionShareEditKeys.get(cleanId);
      }
      try {
        if (typeof sessionStorage !== 'undefined') {
          const saved = String(sessionStorage.getItem('graphly_share_edit_key_' + cleanId) || '').trim();
          if (/^[a-f0-9]{24,64}$/.test(saved)) {
            this._sessionShareEditKeys.set(cleanId, saved);
            return saved;
          }
        }
      } catch (e) { }
      const freshKey = this._generateSecureRandomHex(16);
      this._sessionShareEditKeys.set(cleanId, freshKey);
      try {
        if (typeof sessionStorage !== 'undefined') {
          sessionStorage.setItem('graphly_share_edit_key_' + cleanId, freshKey);
        }
      } catch (e) { }
      return freshKey;
    }

    _resetActiveShareSessionCache() {
      this._activeSessionShareShortId = '';
      this._lastShareNoteSessionKey = '';
      this._lastShareContentSig = '';
      this._lastShareTier = '';
      this._lastSessionShareManifestMeta = null;
    }

    _getShareDailyStorageKey() {
      if (this.cloudUser && this.cloudUser.uid) {
        const emailNorm = String(this.cloudUser.email || '').trim().toLowerCase();
        const acctTag = emailNorm ? emailNorm.replace(/[^a-z0-9@.+_-]/g, '_') : String(this.cloudUser.uid);
        return `graphly_share_daily_v1_user_${acctTag}`;
      }
      return `graphly_share_daily_v1_${this._getOrCreateGuestShareDeviceId()}`;
    }

    getShareDailyUsageStatus() {
      const quota = typeof this.getCurrentTierQuota === 'function'
        ? this.getCurrentTierQuota()
        : { tier: 'free', isGuest: !(this.cloudUser && this.cloudUser.uid), shareDailyLimit: 5 };
      const isGuest = Boolean(quota.isGuest || !this.cloudUser || !this.cloudUser.uid);
      const tier = isGuest ? 'guest' : (quota.tier || 'free');
      const dailyLimit = (tier === 'pro' || tier === 'premium') ? 0 : (Number(quota.shareDailyLimit) || 5);
      const kstDate = this._getKstDateKey();
      if (dailyLimit <= 0) {
        return {
          tier,
          isGuest: false,
          dailyLimit: 0,
          usedCount: 0,
          remainingCount: Infinity,
          kstDate
        };
      }
      let usedCount = 0;
      try {
        const raw = localStorage.getItem(this._getShareDailyStorageKey());
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed && parsed.date === kstDate) {
            usedCount = Math.max(0, Number(parsed.count) || 0);
          }
        }
      } catch (e) { }
      return {
        tier,
        isGuest,
        dailyLimit,
        usedCount,
        remainingCount: Math.max(0, dailyLimit - usedCount),
        kstDate
      };
    }

    _syncLocalShareDailyUsage(kstDate, usedCount) {
      const effDate = String(kstDate || this._getKstDateKey());
      const effCount = Math.max(0, Number(usedCount) || 0);
      try {
        localStorage.setItem(this._getShareDailyStorageKey(), JSON.stringify({
          date: effDate,
          count: effCount,
          updatedAt: Date.now()
        }));
      } catch (e) { }
      if (typeof this.refreshShareTierNoticeUI === 'function') {
        this.refreshShareTierNoticeUI();
      }
    }

    _handleShareDailyLimitExceeded(isGuest = false) {
      const modalShare = document.getElementById('modalShare');
      if (modalShare) modalShare.classList.remove('show');
      const cfg = typeof this.getSubscriptionQuotaConfig === 'function' ? this.getSubscriptionQuotaConfig() : null;
      const lim = (cfg && Number(cfg.freeShareDailyLimit) > 0) ? Number(cfg.freeShareDailyLimit) : 5;
      if (isGuest || !this.cloudUser || !this.cloudUser.uid) {
        if (typeof this.promptCloudLoginForLibrary === 'function') {
          this.promptCloudLoginForLibrary(`🔒 오늘 비로그인 공유 한도(1일 ${lim}개)를 모두 사용했습니다. 로그인 시 1일 ${lim}개가 추가 제공됩니다.`);
        } else {
          this.showToast(`🔒 오늘 비로그인 공유 한도(1일 ${lim}개)를 모두 사용했습니다. 로그인 후 이용해 주세요.`);
        }
        return;
      }
      this.showToast(`👑 오늘 무료 플랜 공유 한도(1일 ${lim}개)를 모두 사용했습니다. Pro 업그레이드 시 무제한으로 공유할 수 있습니다.`, { important: true });
      if (typeof this.openProPricingModal === 'function') {
        this.openProPricingModal('pro');
      }
    }

    _checkClientShareBurstGuard() {
      const cfg = typeof this.getSubscriptionQuotaConfig === 'function' ? this.getSubscriptionQuotaConfig() : null;
      const maxPerMin = (cfg && Number(cfg.shareBurstLimitPerMin) > 0) ? Number(cfg.shareBurstLimitPerMin) : 15;
      const nowMs = Date.now();
      if (!Array.isArray(this._recentShareTicketTimestamps)) {
        this._recentShareTicketTimestamps = [];
      }
      this._recentShareTicketTimestamps = this._recentShareTicketTimestamps.filter(ts => (nowMs - ts) < 60000);
      if (this._recentShareTicketTimestamps.length >= maxPerMin) {
        this.showToast('⚠️ 단시간에 너무 많은 공유 링크 생성이 감지되었습니다. 잠시 후 다시 시도해 주세요.');
        return false;
      }
      return true;
    }

    _recordClientShareBurstStamp() {
      if (!Array.isArray(this._recentShareTicketTimestamps)) {
        this._recentShareTicketTimestamps = [];
      }
      const nowMs = Date.now();
      this._recentShareTicketTimestamps = this._recentShareTicketTimestamps.filter(ts => (nowMs - ts) < 60000);
      this._recentShareTicketTimestamps.push(nowMs);
    }

    async _requestShareUploadTicket(shortId, slideCount = 1, isReuse = false, shareSource = 'direct_board') {
      const isHttpEnv = Boolean(typeof window !== 'undefined' && window.location && /^https?:$/i.test(window.location.protocol));
      const isGuest = !this.cloudUser || !this.cloudUser.uid;
      const ownerEditKey = this._getOrCreateSessionOwnerEditKey(shortId);
      const deviceId = this._getOrCreateGuestShareDeviceId();

      if (!isHttpEnv) {
        const usage = this.getShareDailyUsageStatus();
        if (!isReuse && usage.dailyLimit > 0 && usage.remainingCount <= 0) {
          return { ok: false, code: 'DAILY_SHARE_LIMIT_EXCEEDED', dailyUsed: usage.usedCount, kstDate: usage.kstDate };
        }
        const nextUsed = (!isReuse && usage.dailyLimit > 0) ? (usage.usedCount + 1) : usage.usedCount;
        return {
          ok: true,
          fallbackLocal: true,
          dailyLimit: usage.dailyLimit,
          dailyUsed: nextUsed,
          kstDate: usage.kstDate
        };
      }

      const endpoint = this.SHARE_TICKET_BACKEND_URL || 'https://asia-northeast3-graphly-net.cloudfunctions.net/issueShareUploadTicket';
      let activeShortId = shortId;
      let activeEditKey = ownerEditKey;
      let idToken = '';
      if (!isGuest && typeof this._getFirebaseIdTokenForRest === 'function') {
        idToken = await this._getFirebaseIdTokenForRest(true);
      }

      const postTicketReq = async (tok, reqShortId, reqEditKey, reqIsReuse) => {
        const reqHeaders = { 'Content-Type': 'application/json' };
        if (tok) reqHeaders['Authorization'] = 'Bearer ' + tok;
        return await fetch(endpoint, {
          method: 'POST',
          headers: reqHeaders,
          body: JSON.stringify({
            shortId: reqShortId,
            ownerEditKey: reqEditKey,
            deviceId,
            uid: (!isGuest && this.cloudUser && this.cloudUser.uid) ? this.cloudUser.uid : '',
            slideCount: Math.max(1, Number(slideCount) || 1),
            isReuse: Boolean(reqIsReuse),
            shareSource: String(shareSource || 'direct_board')
          })
        });
      };

      try {
        let res = await postTicketReq(idToken, activeShortId, activeEditKey, isReuse);
        if (res.status === 404 && !isGuest) {
          // Cloud Functions 배포 전 환경에서 로그인 회원의 공유 중단 방지 폴백
          const usage = this.getShareDailyUsageStatus();
          if (!isReuse && usage.dailyLimit > 0 && usage.remainingCount <= 0) {
            return { ok: false, code: 'DAILY_SHARE_LIMIT_EXCEEDED', dailyUsed: usage.usedCount, kstDate: usage.kstDate };
          }
          return {
            ok: true,
            shortId: activeShortId,
            fallbackLocal: true,
            dailyLimit: usage.dailyLimit,
            dailyUsed: (!isReuse && usage.dailyLimit > 0) ? (usage.usedCount + 1) : usage.usedCount,
            kstDate: usage.kstDate
          };
        }
        let data = await res.json().catch(() => null);

        // 로그인 회원(!isGuest)인데 만료·누락 토큰으로 서버가 비로그인(guest) 티켓으로 폴백했거나 덮어쓰기/비로그인 한도 오류를 반환한 경우 강제 토큰 갱신 후 1회 재요청
        const downgradedToGuest = Boolean(!isGuest && data && data.ok && (data.isGuest === true || data.tier === 'guest'));
        const guestFallbackBlocked = Boolean(
          !isGuest &&
          (!res.ok || !data || !data.ok) &&
          data &&
          (
            data.code === 'FORBIDDEN_SHARE_OVERWRITE' ||
            data.code === 'IP_EMERGENCY_RATE_LIMIT' ||
            (!idToken && data.code === 'DAILY_SHARE_LIMIT_EXCEEDED') ||
            (this.isProSubscriber() && data.code === 'DAILY_SHARE_LIMIT_EXCEEDED')
          )
        );
        if ((downgradedToGuest || guestFallbackBlocked) && typeof this._getFirebaseIdTokenForRest === 'function') {
          const freshToken = await this._getFirebaseIdTokenForRest(true, true);
          if (freshToken) {
            if (downgradedToGuest && !isReuse) {
              this._lockShareUploadTicketOnServer(activeShortId).catch(() => { });
              activeShortId = 's' + this._generateSecureRandomAlphaNum(10);
              activeEditKey = this._getOrCreateSessionOwnerEditKey(activeShortId);
            }
            res = await postTicketReq(freshToken, activeShortId, activeEditKey, isReuse);
            data = await res.json().catch(() => null);
          }
        }

        if (!res.ok || !data || !data.ok) {
          return data || { ok: false, code: `HTTP_${res.status}` };
        }
        if (!data.shortId) data.shortId = activeShortId;
        return data;
      } catch (err) {
        if (!isGuest) {
          const usage = this.getShareDailyUsageStatus();
          if (!isReuse && usage.dailyLimit > 0 && usage.remainingCount <= 0) {
            return { ok: false, code: 'DAILY_SHARE_LIMIT_EXCEEDED', dailyUsed: usage.usedCount, kstDate: usage.kstDate };
          }
          return {
            ok: true,
            fallbackLocal: true,
            dailyLimit: usage.dailyLimit,
            dailyUsed: (!isReuse && usage.dailyLimit > 0) ? (usage.usedCount + 1) : usage.usedCount,
            kstDate: usage.kstDate
          };
        }
        return { ok: false, code: 'NETWORK_ERROR' };
      }
    }

    async _lockShareUploadTicketOnServer(shortId) {
      const isHttpEnv = Boolean(typeof window !== 'undefined' && window.location && /^https?:$/i.test(window.location.protocol));
      if (!isHttpEnv || !shortId) return;
      const ownerEditKey = this._getOrCreateSessionOwnerEditKey(shortId);
      const endpoint = this.SHARE_LOCK_BACKEND_URL || 'https://asia-northeast3-graphly-net.cloudfunctions.net/lockShareUploadTicket';
      try {
        await fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ shortId, ownerEditKey })
        });
      } catch (e) { }
    }

    _formatCropRefIdentityToken(ref) {
      if (!ref || !ref.pdfDocUid) return '';
      const nc = ref.normCrop || {};
      const fmt = (v) => (Number.isFinite(Number(v)) ? Number(v).toFixed(4) : '0');
      return `${ref.pdfDocUid}:p${ref.pageNum || 1}:${fmt(nc.nx)},${fmt(nc.ny)},${fmt(nc.nw)},${fmt(nc.nh)}`;
    }

    _slideHasAnySolutionForShareSession(slide) {
      if (!slide || typeof slide !== 'object') return false;
      if (typeof this._slideHasEditableInkOrGraph === 'function' && this._slideHasEditableInkOrGraph(slide)) {
        return true;
      }
      if (slide.audioSyncData && (Number(slide.audioSyncData.durationMs) > 0 || slide.audioSyncData._isLazyAudioStub)) {
        return true;
      }
      return false;
    }

    _buildSlideProblemIdentityForShareKey(s, idx) {
      if (!s || typeof s !== 'object') return `empty_${idx}`;
      const pCard = s.primaryProblemCard || null;
      const pRef = pCard && (pCard.pdfCropRef || (pCard.problemCardData && pCard.problemCardData.pdfCropRef));
      const pRefTok = this._formatCropRefIdentityToken(pRef);
      const probSrc = (pCard && pCard.imgSrc) ? String(pCard.imgSrc) : '';
      const probSig = pRefTok
        ? `pcr:${pRefTok}`
        : (probSrc
          ? `pimg:${pCard.cardUid || ''}:${probSrc.length}:${probSrc.slice(0, 40)}:${probSrc.slice(-40)}`
          : ((pCard && pCard.cardUid) ? `puid:${pCard.cardUid}` : 'noprob'));

      const pbd = s.pdfPageBoardData || (s.suspendedPdfBoardState && s.suspendedPdfBoardState.pdfPageBoardData) || null;
      const pdfVecSig = (pbd && pbd.pdfDocUid)
        ? `pdfv:${pbd.pdfDocUid}:p${pbd.pdfSourcePageNum || pbd.pageNum || 1}`
        : '';
      const pdfSrc = (pbd && pbd.dataUrl) ? String(pbd.dataUrl) : '';
      const pdfSig = pdfVecSig || (pdfSrc
        ? `pdfi:${pdfSrc.length}:${pdfSrc.slice(0, 40)}:${pdfSrc.slice(-40)}`
        : (pbd ? `pdfp:${pbd.pageNum || 1}` : 'nopdf'));

      const extraProbToks = Array.isArray(s.extraProblems)
        ? s.extraProblems.map((ep, eIdx) => {
          if (!ep) return `e${eIdx}`;
          const epRefTok = this._formatCropRefIdentityToken(ep.pdfCropRef);
          if (epRefTok) return `ecr:${epRefTok}`;
          const dUrl = ep.dataUrl ? String(ep.dataUrl) : '';
          return dUrl ? `eim:${ep.uid || ''}:${dUrl.length}:${dUrl.slice(-32)}` : `eu:${ep.uid || eIdx}`;
        }).join(',')
        : '';

      let stampToks = '';
      const collectStampStrokes = (strokesArr) => {
        if (!Array.isArray(strokesArr)) return [];
        const out = [];
        for (let i = 0; i < strokesArr.length; i++) {
          const st = strokesArr[i];
          if (!st || !st.isProblemStamp || !st.graphStamp) continue;
          const gs = st.graphStamp;
          const stRefTok = this._formatCropRefIdentityToken(gs.pdfCropRef);
          if (stRefTok) {
            out.push(`scr:${stRefTok}`);
          } else if (gs.dataUrl) {
            const du = String(gs.dataUrl);
            out.push(`sim:${du.length}:${du.slice(-32)}`);
          }
        }
        return out;
      };
      let rawStrokes = Array.isArray(s.inkStrokes) ? s.inkStrokes : null;
      if (!rawStrokes && s.historyJson) {
        try {
          const hObj = typeof s.historyJson === 'string' ? JSON.parse(s.historyJson) : s.historyJson;
          if (hObj && Array.isArray(hObj.inkStrokes)) rawStrokes = hObj.inkStrokes;
        } catch (_) { }
      }
      if (rawStrokes) {
        stampToks = collectStampStrokes(rawStrokes).join(',');
      }

      return `s${idx}[${probSig}|${pdfSig}|ex:${extraProbToks}|st:${stampToks}]`;
    }

    _computeShareNoteSessionKey(scope, slides, filterOpts = null) {
      const effScope = scope || 'current';
      const rangeTag = (effScope === 'range') ? String(this.exportRangeSpec || '').trim().replace(/\s+/g, '') : '';
      const filterSig = this._getExportFilterSignatureKey(filterOpts);
      const arr = Array.isArray(slides) ? slides : [];
      const hasAnySolution = arr.some(s => this._slideHasAnySolutionForShareSession(s)) ? 1 : 0;
      const allProblemTokens = arr.map((s, idx) => this._buildSlideProblemIdentityForShareKey(s, idx)).join('~');
      return `${effScope}:${rangeTag}|flt:${filterSig}|cnt:${arr.length}|sol:${hasAnySolution}|${allProblemTokens}`;
    }

    _computeShareContentSignature(scope, filterOpts, slides) {
      const f = filterOpts || {};
      const promoSig = typeof this._getPromoBannerSignature === 'function' ? this._getPromoBannerSignature() : 'nopromo';
      const rangeTag = (scope === 'range') ? String(this.exportRangeSpec || '').trim().replace(/\s+/g, '') : '';
      const filterKey = `${scope || 'current'}:${rangeTag}|${Boolean(f.includeProblem)}|${Boolean(f.includeGraph)}|${Boolean(f.includeInk)}|${f.includeAudio !== false}|${promoSig}`;
      const arr = Array.isArray(slides) ? slides : [];
      const slideSigs = arr.map((s, idx) => {
        if (!s) return String(idx);
        const hStr = typeof s.historyJson === 'string' ? s.historyJson : JSON.stringify(s.historyJson || {});
        const probIdTok = this._buildSlideProblemIdentityForShareKey(s, idx);
        const pLen = (s.primaryProblemCard && s.primaryProblemCard.imgSrc) ? s.primaryProblemCard.imgSrc.length : 0;
        const pInkLen = (s.primaryProblemCard && Array.isArray(s.primaryProblemCard.problemInkStrokes)) ? JSON.stringify(s.primaryProblemCard.problemInkStrokes).length : 0;
        const pStkLen = (s.primaryProblemCard && Array.isArray(s.primaryProblemCard.problemCardStickers)) ? JSON.stringify(s.primaryProblemCard.problemCardStickers).length : 0;
        const gSnapObj = s.primaryGraphCard && (s.primaryGraphCard.primaryGraphCardSnapshot || s.primaryGraphCard.graphSnapshot);
        const gLen = gSnapObj ? JSON.stringify(gSnapObj).length : 0;
        const gInkLen = (s.primaryGraphCard && Array.isArray(s.primaryGraphCard.graphInkStrokes)) ? JSON.stringify(s.primaryGraphCard.graphInkStrokes).length : 0;
        const gStkLen = (s.primaryGraphCard && Array.isArray(s.primaryGraphCard.graphCardStickers)) ? JSON.stringify(s.primaryGraphCard.graphCardStickers).length : 0;
        const covGLen = (s.coveredGraphStateBackup && Array.isArray(s.coveredGraphStateBackup.graphs)) ? JSON.stringify(s.coveredGraphStateBackup.graphs).length : 0;
        const exPLen = Array.isArray(s.extraProblems) ? JSON.stringify(s.extraProblems.map(ep => ep ? [ep.uid, ep.left, ep.top, ep.width, (ep.problemInkStrokes || []).length] : null)).length : 0;
        const exGLen = Array.isArray(s.extraGraphs) ? JSON.stringify(s.extraGraphs).length : 0;
        const audDur = (s.audioSyncData && s.audioSyncData.durationMs) ? s.audioSyncData.durationMs : 0;
        const audCreated = (s.audioSyncData && s.audioSyncData.createdAt) ? s.audioSyncData.createdAt : 0;
        return `${idx}:${probIdTok}:${hStr.length}:${hStr.slice(0, 64)}:${hStr.slice(-64)}:${pLen}:${pInkLen}:${pStkLen}:${gLen}:${gInkLen}:${gStkLen}:${covGLen}:${exPLen}:${exGLen}:${audDur}:${audCreated}`;
      });
      return `${filterKey}||${slideSigs.join('||')}`;
    }

    async _purgeExpiredSharedWorkspaces() {
      const nowMs = Date.now();
      const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;
      try {
        for (let i = localStorage.length - 1; i >= 0; i--) {
          const k = localStorage.key(i);
          if (k && (k.startsWith('graphly_cloud_share_') || k.startsWith('graphly_full_doc_s'))) {
            try {
              const raw = localStorage.getItem(k);
              if (raw) {
                const obj = JSON.parse(raw);
                if (obj.isPermanentShare === true || obj.expiresAt === 0) continue;
                const expDays = Number(obj.shareExpiryDays) || 7;
                const exp = Number(obj.expiresAt) || ((obj.createdAt || 0) + (expDays * 86400000 || SEVEN_DAYS_MS));
                if (obj.createdAt && nowMs > exp) {
                  localStorage.removeItem(k);
                }
              }
            } catch (_) {
              localStorage.removeItem(k);
            }
          }
        }
      } catch (e) { }
      // IndexedDB 내 만료된 공유 캐시 및 오래된 캐시 자동 정리 (expiresAt === 0 영구 공유는 보존)
      if (typeof this._idbCachePurgeExpired === 'function') {
        await this._idbCachePurgeExpired(nowMs, 80).catch(() => { });
      }
    }

    async createCloudSharePackage(scope = null, filterOpts = null) {
      // 0) 활성 재사용 세션이 없는 신규 공유 시, 로컬 1일 5개 한도 도달 여부를 스냅샷 렌더링 전에 0.00초 즉시 점검!
      const preUsage = this.getShareDailyUsageStatus();
      if (!this._activeSessionShareShortId && preUsage.dailyLimit > 0 && preUsage.remainingCount <= 0) {
        this._handleShareDailyLimitExceeded(preUsage.isGuest);
        return null;
      }

      this._purgeExpiredSharedWorkspaces().catch(() => { });
      const effScope = scope || this.exportScope || 'current';
      const effFilter = filterOpts || this.exportFilter;
      const pkg = await this.buildExportSharePackageObject(effScope, effFilter);

      const maxSlides = typeof this.getMaxLessonSlidesLimit === 'function' ? this.getMaxLessonSlidesLimit() : 100;
      if (Array.isArray(pkg.playlistSlides) && pkg.playlistSlides.length > maxSlides) {
        this.showToast(`⚠️ 공유 링크는 한 번에 최대 ${maxSlides}문항까지만 생성할 수 있습니다. (현재 ${pkg.playlistSlides.length}문항)`);
        return null;
      }

      const noteSessionKey = pkg._preSubsetNoteSessionKey || this._computeShareNoteSessionKey(effScope, pkg.playlistSlides, effFilter);
      const contentSig = pkg._preSubsetContentSig || this._computeShareContentSignature(effScope, effFilter, pkg.playlistSlides);

      // 1) 내용이 1비트도 안 바뀐 상태에서 공유 모달을 다시 열어 버튼을 누른 경우: 서버 재업로드 없이 기존 링크 0.00초 즉시 반환!
      if (
        this._activeSessionShareShortId &&
        this._lastShareNoteSessionKey === noteSessionKey &&
        this._lastShareContentSig === contentSig &&
        this._lastShareTier === pkg.shareTier
      ) {
        return this._activeSessionShareShortId;
      }

      // 2) 동일한 문제/수업 노트 & 동일 등급에서 필기·오타·음성을 수정하고 다시 공유를 누른 경우: 직전 shortId 재사용 (쿼터 추가 차감 0!)
      const isReusingSessionShortId = Boolean(
        this._activeSessionShareShortId &&
        this._lastShareNoteSessionKey === noteSessionKey &&
        this._lastShareTier === pkg.shareTier
      );
      if (!isReusingSessionShortId && preUsage.dailyLimit > 0 && preUsage.remainingCount <= 0) {
        this._handleShareDailyLimitExceeded(preUsage.isGuest);
        return null;
      }
      if (!isReusingSessionShortId && typeof this._checkClientShareBurstGuard === 'function' && !this._checkClientShareBurstGuard()) {
        return null;
      }
      if (isReusingSessionShortId) {
        pkg.id = this._activeSessionShareShortId;
      }
      let shortId = pkg.id;
      const prevSessionMeta = isReusingSessionShortId ? this._lastSessionShareManifestMeta : null;

      const fullPkgJson = this._stringifyWithDeduplicatedSnapshots(pkg);
      const packedFullCheck = await this._compressUtf8StringToCloudPayload(fullPkgJson);
      const cfgSingle = typeof this.getSubscriptionQuotaConfig === 'function' ? this.getSubscriptionQuotaConfig() : null;
      const maxSingleBytes = (cfgSingle && Number(cfgSingle.maxSingleSharePayloadBytes) > 0)
        ? Number(cfgSingle.maxSingleSharePayloadBytes)
        : (150 * 1024 * 1024);
      if (packedFullCheck.byteLength > maxSingleBytes) {
        const limStr = typeof this.formatBytesHuman === 'function' ? this.formatBytesHuman(maxSingleBytes) : '150 MB';
        if (typeof this.showImportantAlertModal === 'function') {
          this.showImportantAlertModal({
            title: '공유 용량 한도 초과',
            descHtml: `단일 공유 패키지 최대 용량(<b>${limStr}</b>)을 초과했습니다.<br>캔버스 범위를 나누어 공유해 주세요.`,
            isDanger: true
          });
        } else {
          this.showToast(`⚠️ 공유 불가: 단일 공유 패키지 최대 용량(${limStr})을 초과했습니다. 슬라이드를 나누어 공유해 주세요.`);
        }
        return null;
      }

      // 3) 서버 티켓 발급 & 일일 쿼터 · 버스트 원자적 검증 ('direct_board' 단기 휘발성 공유 트랙)
      const ticketRes = await this._requestShareUploadTicket(
        shortId,
        Array.isArray(pkg.playlistSlides) ? pkg.playlistSlides.length : 1,
        isReusingSessionShortId,
        'direct_board'
      );
      if (!ticketRes || !ticketRes.ok) {
        if (ticketRes && ticketRes.code === 'DAILY_SHARE_LIMIT_EXCEEDED') {
          this._syncLocalShareDailyUsage(ticketRes.kstDate, ticketRes.dailyUsed || preUsage.dailyLimit || 5);
          this._handleShareDailyLimitExceeded(preUsage.isGuest);
        } else if (ticketRes && ticketRes.code === 'SHARE_BURST_RATE_LIMIT') {
          if (typeof this.showImportantAlertModal === 'function') {
            this.showImportantAlertModal({
              title: '공유 요청 제한 안내',
              descHtml: '단시간에 너무 많은 공유 링크 생성이 감지되었습니다.<br>잠시 후 다시 시도해 주세요.',
              isDanger: false
            });
          } else {
            this.showToast('⚠️ 단시간에 너무 많은 공유 링크 생성이 감지되었습니다. 잠시 후 다시 시도해 주세요.');
          }
        } else if (ticketRes && ticketRes.code === 'FAIR_USE_SHARE_LIMIT_EXCEEDED') {
          if (typeof this.showImportantAlertModal === 'function') {
            this.showImportantAlertModal({
              title: '일일 공정 사용 상한 안내',
              descHtml: '비정상 자동화 방지를 위한 일일 공정 사용 상한에 도달했습니다.<br>자정 이후 초기화됩니다.',
              isDanger: false
            });
          } else {
            this.showToast('⚠️ 비정상 자동화 방지를 위한 일일 공정 사용 상한에 도달했습니다. 자정 이후 초기화됩니다.');
          }
        } else if (ticketRes && ticketRes.code === 'IP_EMERGENCY_RATE_LIMIT') {
          this.promptCloudLoginForLibrary('⚠️ 현재 네트워크의 비로그인 일일 공유 한도에 도달했습니다. 로그인 후 이용해 주세요.');
        } else {
          if (typeof this.showImportantAlertModal === 'function') {
            this.showImportantAlertModal({
              title: '공유 링크 발급 실패',
              descHtml: '네트워크 연결이 불안정하여 공유 링크 티켓 발급에 실패했습니다.<br>연결 상태를 확인한 뒤 다시 시도해 주세요.',
              isDanger: true
            });
          } else {
            this.showToast('⚠️ 공유 링크 티켓 발급에 실패했습니다. 네트워크 연결을 확인해 주세요.');
          }
        }
        return null;
      }
      if (ticketRes.shortId && ticketRes.shortId !== shortId) {
        shortId = String(ticketRes.shortId);
        pkg.id = shortId;
      }
      if (!isReusingSessionShortId && typeof this._recordClientShareBurstStamp === 'function') {
        this._recordClientShareBurstStamp();
      }

      // 칠판 미저장 즉석 공유(Track A)는 항상 공용저장소 단기 휘발성 링크(3일/7일)로 동작하며 클라우드 보관함에 임시 파일을 자동 생성하지 않음!
      pkg.isPermanentShare = false;
      pkg.premiumActiveUntil = 0;
      if (!ticketRes.fallbackLocal && ticketRes.tier) {
        pkg.shareTier = String(ticketRes.tier);
        if (pkg.shareTier !== 'premium') pkg.promoBanner = null;
      }
      if (!ticketRes.fallbackLocal && Number(ticketRes.shareExpiryDays) > 0 && Number(ticketRes.expiresAtMs) > 0) {
        pkg.shareExpiryDays = Number(ticketRes.shareExpiryDays);
        pkg.expiresAt = Number(ticketRes.expiresAtMs);
      }

      // 4) 음성 데이터 Lazy Load 분리 준비 (불필요한 중복 Gzip 압축 및 문자열 재파싱 제거!)
      const cloudPkg = this._fastCloneSlideValue(pkg);
      const audioMap = {};
      let hasAnyAudio = false;
      if (Array.isArray(cloudPkg.playlistSlides)) {
        cloudPkg.playlistSlides.forEach((sl, idx) => {
          if (sl && sl.audioSyncData && sl.audioSyncData.durationMs > 0) {
            hasAnyAudio = true;
            audioMap[idx] = sl.audioSyncData;
            sl.audioSyncData = {
              durationMs: sl.audioSyncData.durationMs,
              stageW: sl.audioSyncData.stageW || 1440,
              stageH: sl.audioSyncData.stageH || 900,
              createdAt: sl.audioSyncData.createdAt || Date.now(),
              _isLazyAudioStub: true,
              _lazySlideIdx: idx
            };
          }
        });
      }

      const audioPacked = hasAnyAudio
        ? await this._compressUtf8StringToCloudPayload(JSON.stringify(audioMap))
        : null;

      const baseUid = (this.cloudUser && this.cloudUser.uid)
        ? this.cloudUser.uid
        : this._getOrCreateGuestShareDeviceId();

      // 5) 서버 업로드 실행 (실패 시 가짜 성공 없이 즉시 null 반환하여 데이터 무결성 100% 보장)
      try {
        const BINARY_CHUNK_LIMIT = 950000;
        let uploadedAudioChunkCount = 0;
        const audioPrefix = `${shortId}_audio_`;
        if (hasAnyAudio && audioPacked && audioPacked.byteLength > 0) {
          const audioChunks = this._splitUint8ArrayIntoFirestoreChunks(audioPacked.bytes, BINARY_CHUNK_LIMIT);
          const AUDIO_BATCH_SIZE = 6;
          for (let b = 0; b < audioChunks.length; b += AUDIO_BATCH_SIZE) {
            const batchSlice = audioChunks.slice(b, b + AUDIO_BATCH_SIZE);
            await Promise.all(batchSlice.map((cBytes, localIdx) => {
              const idx = b + localIdx;
              return this._firestoreRestWriteSingleDoc(
                'shared_workspaces',
                `${audioPrefix}${idx}`,
                '',
                { bytesPayload: cBytes, ownerUid: `chunk_audio_${baseUid}`, expireAtMs: pkg.expiresAt || 0 }
              );
            }));
          }
          uploadedAudioChunkCount = audioChunks.length;
          cloudPkg._hasLazyAudio = true;
          cloudPkg._binaryAudioChunks = true;
          cloudPkg._audioChunkCollection = 'shared_workspaces';
          cloudPkg._audioChunkPrefix = audioPrefix;
          cloudPkg._audioChunkCount = uploadedAudioChunkCount;
        }

        await this._firestoreRestWrite('shared_workspaces', shortId, cloudPkg, {
          skipLocalFullCache: true,
          baseOwnerUid: baseUid,
          expireAtMs: pkg.expiresAt || 0,
          isPermanentShare: false,
          premiumActiveUntilMs: 0
        });

        // 이전 세션 공유를 덮어쓴 경우 티켓 잠금 직전에 남은 꼬리 청크 정리
        if (prevSessionMeta) {
          const cleanTasks = [];
          const oldPartCnt = Number(prevSessionMeta._chunkCount) || 0;
          const newPartCnt = Number(cloudPkg._chunkCount) || 0;
          const oldPartPrefix = prevSessionMeta._chunkDocPrefix || `${shortId}_part_`;
          for (let ci = newPartCnt; ci < oldPartCnt; ci++) {
            cleanTasks.push(this._firestoreRestDeleteDoc('shared_workspaces', `${oldPartPrefix}${ci}`).catch(() => { }));
          }
          const oldAudCnt = Number(prevSessionMeta._audioChunkCount) || 0;
          const oldAudPrefix = prevSessionMeta._audioChunkPrefix || `${shortId}_audio_`;
          for (let ai = uploadedAudioChunkCount; ai < oldAudCnt; ai++) {
            cleanTasks.push(this._firestoreRestDeleteDoc('shared_workspaces', `${oldAudPrefix}${ai}`).catch(() => { }));
          }
          if (cleanTasks.length) {
            await Promise.all(cleanTasks);
          }
        }

        // 업로드 완료 즉시 서버 티켓 잠금 (외부 열람자의 사후 위변조 0% 보장)
        if (!ticketRes.fallbackLocal) {
          await this._lockShareUploadTicketOnServer(shortId);
        }

        this._lastSessionShareManifestMeta = {
          id: shortId,
          _isChunked: Boolean(cloudPkg._isChunked),
          _chunkCollection: cloudPkg._chunkCollection || 'shared_workspaces',
          _chunkDocPrefix: cloudPkg._chunkDocPrefix || `${shortId}_part_`,
          _chunkCount: cloudPkg._chunkCount || 0,
          _hasLazyAudio: Boolean(cloudPkg._hasLazyAudio),
          _audioChunkCollection: 'shared_workspaces',
          _audioChunkPrefix: cloudPkg._audioChunkPrefix || `${shortId}_audio_`,
          _audioChunkCount: cloudPkg._audioChunkCount || 0
        };
      } catch (err) {
        await this._lockShareUploadTicketOnServer(shortId);
        if (typeof this.showImportantAlertModal === 'function') {
          this.showImportantAlertModal({
            title: '공유 링크 업로드 실패',
            descHtml: '네트워크 연결이 불안정하거나 전송 시간이 초과되어 공유 링크 업로드에 실패했습니다.<br>연결 상태를 확인한 뒤 다시 공유해 주세요.',
            isDanger: true
          });
        } else {
          this.showToast('⚠️ 공유 링크 서버 업로드에 실패했습니다. 네트워크 연결 상태를 확인해 주세요.');
        }
        return null;
      }

      if (ticketRes && Number(ticketRes.dailyLimit) > 0) {
        this._syncLocalShareDailyUsage(ticketRes.kstDate, ticketRes.dailyUsed);
      }

      this._activeSessionShareShortId = shortId;
      this._lastShareNoteSessionKey = noteSessionKey;
      this._lastShareContentSig = contentSig;
      this._lastShareTier = pkg.shareTier;

      // 로컬 IndexedDB 캐시 저장
      try {
        const updatedCompressedPkg = await this._compressJsonStringGzipBase64(this._stringifyWithDeduplicatedSnapshots(pkg));
        await this._idbCacheSet('graphly_cloud_share_' + shortId, updatedCompressedPkg, pkg.expiresAt || 0).catch(() => { });
        await this._idbCacheSet('graphly_full_doc_' + shortId, updatedCompressedPkg, pkg.expiresAt || 0).catch(() => { });
        localStorage.removeItem('graphly_cloud_share_' + shortId);
      } catch (e) { }

      return shortId;
    }

    // 🌟 [공유 링크의 음성 강의 데이터를 학생이 실제로 '▶️ 영상 보기' 또는 '✏️ 편집하기'를 눌렀을 때만 온디맨드 로드!]
    async _ensureCloudShareAudioLoaded(pkg) {
      if (!pkg || !Array.isArray(pkg.playlistSlides)) return pkg;
      if (pkg._isRefPlaylistPointer || pkg._hasPerSlideRefAudio) {
        return await this._ensureRefPlaylistAudioAndVisualLoaded(pkg);
      }
      const vaultAudioKey = String(
        pkg._vaultAudioKey ||
        (pkg.vaultRefs && pkg.vaultRefs.audioKey) ||
        ''
      );
      const needsLazyLoad = Boolean(
        (pkg._hasLazyAudio && ((pkg._audioChunkCount > 0 && pkg._audioChunkPrefix) || vaultAudioKey)) ||
        pkg.playlistSlides.some(s => s && s.audioSyncData && s.audioSyncData._isLazyAudioStub)
      );
      if (!needsLazyLoad) return pkg;

      const audioPrefix = pkg._audioChunkPrefix || (pkg.id ? `${pkg.id}_audio_` : '');
      const audioCount = Number(pkg._audioChunkCount) || 0;
      const audioCol = pkg._audioChunkCollection || 'shared_workspaces';
      if (!vaultAudioKey && (!audioPrefix || audioCount <= 0)) return pkg;

      if (this._activeLazyAudioLoadPromise && this._activeLazyAudioLoadPkgId === pkg.id) {
        await this._activeLazyAudioLoadPromise;
        return pkg;
      }

      const hasValidPkgId = Boolean(pkg.id);
      const canSyncToLivePlaylist = () => Boolean(
        this.isLessonPlaylistActive &&
        Array.isArray(this.lessonPlaylistSlides) &&
        !pkg._isOriginSolutionOverlay &&
        (
          this.lessonPlaylistSlides === pkg.playlistSlides ||
          Boolean(
            hasValidPkgId &&
            this._isPureSharedViewerSession &&
            (
              (this._viewerPkg && this._viewerPkg.id === pkg.id) ||
              (this._initialSharedCloudPkg && this._initialSharedCloudPkg.id === pkg.id)
            )
          )
        )
      );
      const hasAllRequiredPdfBytesForCache = (slidesArr) => {
        if (!Array.isArray(slidesArr) || !slidesArr.length) return true;
        const hasPermImg = (u) => (typeof u === 'string' && u.startsWith('data:image/') && u.length > 256);
        const hasEmbB64 = (obj) => Boolean(obj && typeof obj._embeddedPdfBase64 === 'string' && obj._embeddedPdfBase64.length > 32);
        const hasUidBytes = (uid) => Boolean(uid && this._pdfBytesByDocUid && this._pdfBytesByDocUid.has(uid));
        const checkPbd = (pbd) => {
          if (!pbd || !pbd.pdfDocUid) return true;
          if (hasEmbB64(pbd) || hasPermImg(pbd.dataUrl)) return true;
          return hasUidBytes(pbd.pdfDocUid);
        };
        let allOk = true;
        for (let i = 0; i < slidesArr.length && allOk; i++) {
          const s = slidesArr[i];
          if (!s) continue;
          if (!checkPbd(s.pdfPageBoardData)) { allOk = false; break; }
          if (s.suspendedPdfBoardState && !checkPbd(s.suspendedPdfBoardState.pdfPageBoardData)) { allOk = false; break; }
          if (s.audioSyncData && s.audioSyncData.archivedPdfBoards && typeof s.audioSyncData.archivedPdfBoards === 'object') {
            const archList = Object.values(s.audioSyncData.archivedPdfBoards);
            for (let j = 0; j < archList.length; j++) {
              if (!checkPbd(archList[j])) { allOk = false; break; }
            }
          }
          if (allOk && typeof this._forEachPdfCropRefInSlide === 'function') {
            this._forEachPdfCropRefInSlide(s, (ref, owner, kind) => {
              if (!allOk || !ref || !ref.pdfDocUid) return;
              if (kind === 'audioPool' && owner && owner.stampRefId) return;
              const targetRef = (kind === 'primary' && owner && owner.pdfCropRef && typeof owner.pdfCropRef === 'object')
                ? owner.pdfCropRef
                : ref;
              if (hasEmbB64(targetRef) || hasEmbB64(ref)) return;
              const curUrl = (kind === 'primary')
                ? ((owner && (owner.imgSrc || (owner.problemCardData && owner.problemCardData.imgUrl))) || '')
                : ((owner && owner.dataUrl) || '');
              if (hasPermImg(curUrl)) return;
              if (!hasUidBytes(ref.pdfDocUid)) {
                allOk = false;
              }
            });
          }
        }
        return allOk;
      };

      const loadTask = (async () => {
        try {
          // 1. 먼저 IndexedDB에 최신 버전의 전체 오디오가 포함된 캐시가 있는지 확인
          if (pkg.id && !pkg._forceSkipVaultCache) {
            const cachedRaw = await this._idbCacheGet('graphly_cloud_share_' + pkg.id) || await this._idbCacheGet('graphly_full_doc_' + pkg.id);
            if (cachedRaw) {
              const uncomp = typeof cachedRaw === 'string'
                ? await this._decompressJsonStringGzipBase64(cachedRaw)
                : JSON.stringify(cachedRaw);
              const parsedCached = typeof uncomp === 'string' ? JSON.parse(uncomp) : uncomp;
              const cacheStampOk = !pkg._fromVaultPointer ||
                !pkg._vaultUpdatedAt ||
                (Number(parsedCached && parsedCached._vaultUpdatedAt) || 0) >= Number(pkg._vaultUpdatedAt || 0);
              if (
                cacheStampOk &&
                parsedCached &&
                Array.isArray(parsedCached.playlistSlides) &&
                parsedCached.playlistSlides.some(s => s && s.audioSyncData && !s.audioSyncData._isLazyAudioStub && (s.audioSyncData.audioDataUrl || (Array.isArray(s.audioSyncData.audioSegments) && s.audioSyncData.audioSegments.length > 0)))
              ) {
                const releaseCachedPins = (typeof this._acquireTransientSlidePdfDocPins === 'function')
                  ? this._acquireTransientSlidePdfDocPins(parsedCached.playlistSlides)
                  : () => { };
                try {
                  if (typeof this._extractAndQueueEmbeddedPdfFromSlidesSync === 'function') {
                    this._extractAndQueueEmbeddedPdfFromSlidesSync(parsedCached.playlistSlides);
                  }
                  const copyCachedAudioToSlides = (slidesArr) => {
                    if (!Array.isArray(slidesArr)) return;
                    parsedCached.playlistSlides.forEach((cachedSlide, idx) => {
                      if (cachedSlide && cachedSlide.audioSyncData && !cachedSlide.audioSyncData._isLazyAudioStub && slidesArr[idx]) {
                        slidesArr[idx].audioSyncData = this._fastCloneSlideValue(cachedSlide.audioSyncData);
                      }
                    });
                  };
                  copyCachedAudioToSlides(pkg.playlistSlides);
                  if (hasValidPkgId && this._viewerPkg && this._viewerPkg.id === pkg.id && this._viewerPkg !== pkg) {
                    copyCachedAudioToSlides(this._viewerPkg.playlistSlides);
                    this._viewerPkg._hasLazyAudio = false;
                    this._viewerPkg._lazyAudioLoaded = true;
                  }
                  if (hasValidPkgId && this._initialSharedCloudPkg && this._initialSharedCloudPkg.id === pkg.id && this._initialSharedCloudPkg !== pkg) {
                    copyCachedAudioToSlides(this._initialSharedCloudPkg.playlistSlides);
                    this._initialSharedCloudPkg._hasLazyAudio = false;
                    this._initialSharedCloudPkg._lazyAudioLoaded = true;
                  }
                  if (canSyncToLivePlaylist() && this.lessonPlaylistSlides !== pkg.playlistSlides) {
                    copyCachedAudioToSlides(this.lessonPlaylistSlides);
                  }
                  if (typeof this._mountEmbeddedPdfFromSlidesIfPresent === 'function') {
                    await this._mountEmbeddedPdfFromSlidesIfPresent(pkg.playlistSlides);
                  }
                } finally {
                  releaseCachedPins();
                }
                pkg._hasLazyAudio = false;
                pkg._lazyAudioLoaded = true;
                return pkg;
              }
            }
          }

          let audioMap = null;
          if (vaultAudioKey && typeof this._readCloudVaultLayerData === 'function') {
            // 2-A. 6-채널 볼트(cloud_share_vault) 오디오 레이어 온디맨드 로드
            const vaultAudioObj = await this._readCloudVaultLayerData(vaultAudioKey, Boolean(pkg._forceSkipVaultCache));
            if (vaultAudioObj && vaultAudioObj.audioMap && typeof vaultAudioObj.audioMap === 'object') {
              audioMap = vaultAudioObj.audioMap;
            }
          } else {
            // 2-B. 기존 shared_workspaces / user_library 음성 청크 병렬 다운로드 및 복원
            const audioAuthHeaders = (audioCol === 'user_library')
              ? await this._buildFirestoreRestHeaders(false, true)
              : {};
            const indices = Array.from({ length: audioCount }, (_, i) => i);
            const parts = await Promise.all(indices.map(async (idx) => {
              const chunkDocId = `${audioPrefix}${idx}`;
              const url = `https://firestore.googleapis.com/v1/projects/${this._firebaseProjectId}/databases/(default)/documents/${audioCol}/${encodeURIComponent(chunkDocId)}`;
              const r = await this._fetchFirestoreDocWithRetry(url, Object.keys(audioAuthHeaders).length ? { headers: audioAuthHeaders } : undefined);
              if (!r || !r.ok) return null;
              const d = await r.json();
              return this._extractFirestoreChunkPart(d);
            }));
            const joinedAudioRes = await this._reassembleFirestoreChunkParts(parts, audioCount);
            if (!joinedAudioRes.ok || !joinedAudioRes.utf8Text) return pkg;
            audioMap = JSON.parse(joinedAudioRes.utf8Text);
          }

          if (audioMap && typeof audioMap === 'object') {
            const effFilter = pkg.exportFilter || { includeProblem: true, includeGraph: true, includeInk: true, includeAudio: true };
            const incProb = effFilter.includeProblem !== false;
            const incGraph = effFilter.includeGraph !== false;
            const incInk = effFilter.includeInk !== false;
            const needsAudioFilter = Boolean((!incProb || !incGraph || !incInk) && typeof this._applyExportFilterToAudioSyncData === 'function');

            const applyAudioMapToSlides = (slidesArr) => {
              if (!Array.isArray(slidesArr)) return;
              Object.keys(audioMap).forEach((k) => {
                const sIdx = Number(k);
                if (slidesArr[sIdx] && audioMap[k]) {
                  const rawClone = JSON.parse(JSON.stringify(audioMap[k]));
                  slidesArr[sIdx].audioSyncData = needsAudioFilter
                    ? this._applyExportFilterToAudioSyncData(rawClone, { includeProblem: incProb, includeGraph: incGraph, includeInk: incInk })
                    : rawClone;
                }
              });
            };
            applyAudioMapToSlides(pkg.playlistSlides);
            const releaseNetPins = (typeof this._acquireTransientSlidePdfDocPins === 'function')
              ? this._acquireTransientSlidePdfDocPins(pkg.playlistSlides)
              : () => { };
            try {
              if (typeof this._extractAndQueueEmbeddedPdfFromSlidesSync === 'function') {
                this._extractAndQueueEmbeddedPdfFromSlidesSync(pkg.playlistSlides);
              }
              if (hasValidPkgId && this._viewerPkg && this._viewerPkg.id === pkg.id && this._viewerPkg !== pkg) {
                applyAudioMapToSlides(this._viewerPkg.playlistSlides);
                if (typeof this._extractAndQueueEmbeddedPdfFromSlidesSync === 'function') {
                  this._extractAndQueueEmbeddedPdfFromSlidesSync(this._viewerPkg.playlistSlides);
                }
                this._viewerPkg._hasLazyAudio = false;
                this._viewerPkg._lazyAudioLoaded = true;
              }
              if (hasValidPkgId && this._initialSharedCloudPkg && this._initialSharedCloudPkg.id === pkg.id && this._initialSharedCloudPkg !== pkg) {
                applyAudioMapToSlides(this._initialSharedCloudPkg.playlistSlides);
                if (typeof this._extractAndQueueEmbeddedPdfFromSlidesSync === 'function') {
                  this._extractAndQueueEmbeddedPdfFromSlidesSync(this._initialSharedCloudPkg.playlistSlides);
                }
                this._initialSharedCloudPkg._hasLazyAudio = false;
                this._initialSharedCloudPkg._lazyAudioLoaded = true;
              }
              if (canSyncToLivePlaylist() && this.lessonPlaylistSlides !== pkg.playlistSlides) {
                applyAudioMapToSlides(this.lessonPlaylistSlides);
                if (typeof this._extractAndQueueEmbeddedPdfFromSlidesSync === 'function') {
                  this._extractAndQueueEmbeddedPdfFromSlidesSync(this.lessonPlaylistSlides);
                }
              }
              if (typeof this._mountEmbeddedPdfFromSlidesIfPresent === 'function') {
                await this._mountEmbeddedPdfFromSlidesIfPresent(pkg.playlistSlides);
              }
              pkg._hasLazyAudio = false;
              pkg._lazyAudioLoaded = true;
              delete pkg._forceSkipVaultCache;

              // 3. 음성까지 완전체로 합쳐진 패키지를 IndexedDB에 캐싱 (새로고침이나 재방문 시 재다운로드 0바이트!)
              if (pkg.id && hasAllRequiredPdfBytesForCache(pkg.playlistSlides)) {
                const hydratedCompressed = await this._compressJsonStringGzipBase64(this._stringifyWithDeduplicatedSnapshots(pkg));
                await this._idbCacheSet('graphly_cloud_share_' + pkg.id, hydratedCompressed, pkg.expiresAt || 0).catch(() => { });
                await this._idbCacheSet('graphly_full_doc_' + pkg.id, hydratedCompressed, pkg.expiresAt || 0).catch(() => { });
              }
            } finally {
              releaseNetPins();
            }
          }
        } catch (e) { }
        return pkg;
      })();

      this._activeLazyAudioLoadPkgId = pkg.id || '';
      this._activeLazyAudioLoadPromise = loadTask;
      try {
        return await loadTask;
      } finally {
        if (this._activeLazyAudioLoadPromise === loadTask) {
          this._activeLazyAudioLoadPromise = null;
          this._activeLazyAudioLoadPkgId = '';
        }
      }
    }

    showPermanentShareLockedModal(graceDays = 7) {
      this._clearSharedViewerBooting();
      const existing = document.getElementById('modalPermanentShareLocked');
      if (existing && existing.parentNode) {
        existing.parentNode.removeChild(existing);
      }
      const overlay = document.createElement('div');
      overlay.id = 'modalPermanentShareLocked';
      overlay.style.cssText = 'position:fixed;inset:0;z-index:13500;background:rgba(15,23,42,0.66);backdrop-filter:blur(6px);display:flex;align-items:center;justify-content:center;padding:18px;';
      overlay.innerHTML = `
      <div style="width:100%;max-width:410px;background:#ffffff;border:1px solid #e2e8f0;border-radius:18px;padding:26px 24px 22px;box-shadow:0 24px 60px rgba(15,23,42,0.30);text-align:center;color:#0f172a;font-family:Pretendard,sans-serif;word-break:keep-all;">
        <div style="width:46px;height:46px;margin:0 auto 14px;border-radius:13px;background:#f8fafc;border:1px solid #cbd5e1;color:#0f172a;display:flex;align-items:center;justify-content:center;">
          <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.95" stroke-linecap="round" stroke-linejoin="round">
            <rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect>
            <path d="M7 11V7a5 5 0 0 1 10 0v4"></path>
          </svg>
        </div>
        <div style="font-size:17.5px;font-weight:800;margin-bottom:8px;letter-spacing:-0.3px;">열람이 일시 중지된 링크입니다</div>
        <div style="font-size:13px;color:#475569;line-height:1.65;margin-bottom:18px;">
          현재 이 링크의 공유가 일시 중지되어<br>
          내용을 표시할 수 없습니다.<br>
          <span style="display:inline-block;margin-top:6px;font-size:12px;color:#64748b;">
            공유자에게 문의해 주세요.
          </span>
        </div>
        <button type="button" id="btnClosePermShareLockModal"
          style="width:100%;height:41px;border:none;border-radius:10px;background:#0f172a;color:#ffffff;font-size:13.5px;font-weight:700;cursor:pointer;">
          확인
        </button>
      </div>
    `;
      document.body.appendChild(overlay);
      const closePermModal = () => {
        if (overlay.parentNode) overlay.parentNode.removeChild(overlay);
        this._severSharedLinkSessionCompletely();
      };
      const btnClose = overlay.querySelector('#btnClosePermShareLockModal');
      if (btnClose) {
        btnClose.onclick = closePermModal;
      }
      overlay.onclick = (e) => {
        if (e.target === overlay) closePermModal();
      };
    }

    showShareDailyViewLimitModal(dailyViewLimit = 30, linkTier = 'free') {
      this._clearSharedViewerBooting();
      const existing = document.getElementById('modalShareDailyViewLimit');
      if (existing && existing.parentNode) {
        existing.parentNode.removeChild(existing);
      }
      const effLim = Math.max(1, Number(dailyViewLimit) || (linkTier === 'premium' ? 300 : (linkTier === 'pro' ? 100 : 30)));
      const overlay = document.createElement('div');
      overlay.id = 'modalShareDailyViewLimit';
      overlay.style.cssText = 'position:fixed;inset:0;z-index:13550;background:rgba(15,23,42,0.64);backdrop-filter:blur(5px);display:flex;align-items:center;justify-content:center;padding:18px;';
      overlay.innerHTML = `
      <div style="width:100%;max-width:416px;background:#ffffff;border:1px solid #e2e8f0;border-radius:18px;padding:26px 24px 22px;box-shadow:0 24px 60px rgba(15,23,42,0.30);text-align:center;color:#0f172a;font-family:Pretendard,sans-serif;word-break:keep-all;">
        <div style="width:46px;height:46px;margin:0 auto 14px;border-radius:13px;background:#f8fafc;border:1px solid #cbd5e1;color:#0f172a;display:flex;align-items:center;justify-content:center;">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
            <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path>
            <line x1="12" y1="8" x2="12" y2="12"></line>
            <line x1="12" y1="16" x2="12.01" y2="16"></line>
          </svg>
        </div>
        <div style="font-size:17.5px;font-weight:800;margin-bottom:8px;letter-spacing:-0.3px;">오늘 열람 가능 인원을 초과했습니다</div>
        <div style="font-size:13px;color:#475569;line-height:1.65;margin-bottom:18px;">
          이 링크의 일일 열람 한도(<strong>${effLim}명</strong>)에 도달했습니다.<br>
          <span style="display:inline-block;margin-top:7px;font-size:12px;color:#64748b;">
            자정(00:00) 이후 다시 확인해 주세요.
          </span>
        </div>
        <button type="button" id="btnCloseShareViewLimitModal"
          style="width:100%;height:41px;border:none;border-radius:10px;background:#0f172a;color:#ffffff;font-size:13.5px;font-weight:700;cursor:pointer;">
          확인
        </button>
      </div>
    `;
      document.body.appendChild(overlay);
      const closeLimitModal = () => {
        if (overlay.parentNode) overlay.parentNode.removeChild(overlay);
        this._severSharedLinkSessionCompletely();
      };
      const btnClose = overlay.querySelector('#btnCloseShareViewLimitModal');
      if (btnClose) {
        btnClose.onclick = closeLimitModal;
      }
      overlay.onclick = (e) => {
        if (e.target === overlay) closeLimitModal();
      };
    }

    showShareUnavailableModal(kind = 'not_found', expDays = 0) {
      this._clearSharedViewerBooting();
      const existing = document.getElementById('modalShareUnavailable');
      if (existing && existing.parentNode) {
        existing.parentNode.removeChild(existing);
      }
      const safeDays = Math.max(0, Math.round(Number(expDays) || 0));
      let titleText = '만료되었거나 존재하지 않는 링크입니다';
      let bodyHtml = `유효기간이 지났거나 삭제되어<br>현재 열람할 수 없는 공유 링크입니다.`;
      let subHtml = `링크 주소를 다시 확인하거나 공유자에게 새 링크를 요청해 주세요.`;
      let iconSvg = `
        <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.95" stroke-linecap="round" stroke-linejoin="round">
          <circle cx="12" cy="12" r="10"></circle>
          <polyline points="12 6 12 12 16 14"></polyline>
        </svg>
      `;

      if (kind === 'expired') {
        titleText = '유효기간이 만료된 공유 링크입니다';
        const periodLabel = safeDays > 0 ? `<strong>${safeDays}일</strong>` : '유효기간';
        bodyHtml = `이 공유 링크의 열람 가능 기간(${periodLabel})이 지나<br>더 이상 내용을 확인할 수 없습니다.`;
        subHtml = `필요한 경우 공유자에게 새로운 링크를 요청해 주세요.`;
      } else if (kind === 'deleted') {
        titleText = '삭제된 공유 링크입니다';
        bodyHtml = `작성자가 원본 노트를 삭제하여<br>더 이상 열람할 수 없는 링크입니다.`;
        subHtml = `필요한 경우 공유자에게 새로운 링크를 요청해 주세요.`;
        iconSvg = `
          <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.95" stroke-linecap="round" stroke-linejoin="round">
            <circle cx="12" cy="12" r="10"></circle>
            <line x1="15" y1="9" x2="9" y2="15"></line>
            <line x1="9" y1="9" x2="15" y2="15"></line>
          </svg>
        `;
      } else if (kind === 'load_error') {
        titleText = '노트를 불러오지 못했습니다';
        bodyHtml = `네트워크 연결이 원활하지 않거나 일시적인 오류로<br>공유 데이터를 불러오지 못했습니다.`;
        subHtml = `네트워크 상태를 확인한 뒤 새로고침해 주세요.`;
        iconSvg = `
          <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.95" stroke-linecap="round" stroke-linejoin="round">
            <circle cx="12" cy="12" r="10"></circle>
            <line x1="12" y1="8" x2="12" y2="12"></line>
            <line x1="12" y1="16" x2="12.01" y2="16"></line>
          </svg>
        `;
      }

      const overlay = document.createElement('div');
      overlay.id = 'modalShareUnavailable';
      overlay.style.cssText = 'position:fixed;inset:0;z-index:13500;background:rgba(15,23,42,0.66);backdrop-filter:blur(6px);display:flex;align-items:center;justify-content:center;padding:18px;';
      overlay.innerHTML = `
      <div role="dialog" aria-modal="true" style="width:100%;max-width:410px;background:#ffffff;border:1px solid #e2e8f0;border-radius:18px;padding:26px 24px 22px;box-shadow:0 24px 60px rgba(15,23,42,0.30);text-align:center;color:#0f172a;font-family:Pretendard,sans-serif;word-break:keep-all;">
        <div style="width:46px;height:46px;margin:0 auto 14px;border-radius:13px;background:#f8fafc;border:1px solid #cbd5e1;color:#0f172a;display:flex;align-items:center;justify-content:center;">
          ${iconSvg}
        </div>
        <div style="font-size:17.5px;font-weight:800;margin-bottom:8px;letter-spacing:-0.3px;">${titleText}</div>
        <div style="font-size:13px;color:#475569;line-height:1.65;margin-bottom:18px;">
          ${bodyHtml}<br>
          <span style="display:inline-block;margin-top:6px;font-size:12px;color:#64748b;">
            ${subHtml}
          </span>
        </div>
        <button type="button" id="btnCloseShareUnavailableModal"
          style="width:100%;height:41px;border:none;border-radius:10px;background:#0f172a;color:#ffffff;font-size:13.5px;font-weight:700;cursor:pointer;">
          확인
        </button>
      </div>
    `;
      const closeModal = () => {
        window.removeEventListener('keydown', onKeyDown, true);
        if (overlay.parentNode) overlay.parentNode.removeChild(overlay);
        this._severSharedLinkSessionCompletely();
      };
      const onKeyDown = (e) => {
        if (e.key === 'Escape' || e.key === 'Enter') {
          e.preventDefault();
          e.stopPropagation();
          closeModal();
        }
      };
      window.addEventListener('keydown', onKeyDown, true);
      document.body.appendChild(overlay);
      const btnClose = overlay.querySelector('#btnCloseShareUnavailableModal');
      if (btnClose) {
        btnClose.onclick = closeModal;
      }
      overlay.onclick = (e) => {
        if (e.target === overlay) closeModal();
      };
    }

    async _verifyShareViewTrafficQuota(shortId) {
      if (!shortId) return false;
      const isHttpEnv = Boolean(typeof window !== 'undefined' && window.location && /^https?:$/i.test(window.location.protocol));
      if (!isHttpEnv) return true;

      const kstDate = this._getKstDateKey();
      const passStorageKey = `graphly_share_view_pass_v1_${shortId}`;
      if (!this._forceVerifyShareViewOnServer) {
        try {
          const rawPass = localStorage.getItem(passStorageKey);
          if (rawPass) {
            const parsedPass = JSON.parse(rawPass);
            if (parsedPass && parsedPass.date === kstDate) {
              return true;
            }
          }
        } catch (_) { }
      }

      const endpoint = this.SHARE_VIEW_CHECK_BACKEND_URL || 'https://asia-northeast3-graphly-net.cloudfunctions.net/checkShareViewAccess';
      const headers = { 'Content-Type': 'application/json' };
      if (this.cloudUser && this.cloudUser.uid && typeof this._getFirebaseIdTokenForRest === 'function') {
        try {
          const idToken = await this._getFirebaseIdTokenForRest(false);
          if (idToken) {
            headers['Authorization'] = 'Bearer ' + idToken;
          }
        } catch (_) { }
      }

      try {
        const quotaAbort = (typeof AbortController !== 'undefined') ? new AbortController() : null;
        const quotaTimer = quotaAbort ? setTimeout(() => { try { quotaAbort.abort(); } catch (_) { } }, 3500) : null;
        let res;
        try {
          res = await fetch(endpoint, {
            method: 'POST',
            headers,
            body: JSON.stringify({
              shortId,
              deviceId: this._getOrCreateGuestShareDeviceId()
            }),
            ...(quotaAbort ? { signal: quotaAbort.signal } : {})
          });
        } finally {
          if (quotaTimer) clearTimeout(quotaTimer);
        }
        if (res.status === 404) {
          // Cloud Functions 배포 전 구간에서는 안전 통과(Fail-Open)
          return true;
        }
        const data = await res.json().catch(() => null);
        if (data && data.code === 'DAILY_VIEW_LIMIT_EXCEEDED') {
          this.showShareDailyViewLimitModal(
            data && data.dailyViewLimit,
            data && data.linkTier
          );
          return false;
        }
        if (res.ok && data && data.ok) {
          if (!data.notFound) {
            try {
              localStorage.setItem(passStorageKey, JSON.stringify({
                date: String(data.kstDate || kstDate),
                ts: Date.now()
              }));
            } catch (_) { }
          }
          return true;
        }
        return true;
      } catch (_) {
        return true;
      }
    }

    async restoreFromCloudShareId(shortId, isStudent = false) {
      if (!shortId) {
        this._clearSharedViewerBooting();
        return;
      }
      this._activeLoadedCloudLibraryMeta = null;

      try {
        // 0-A) 동일 공유 링크에서 작성 중이던 미제출 숙제 자동 백업이 있으면 네트워크/쿼터 차감 전에 즉시 복구 선택 제공!
        const restoredHomework = await this._maybeOfferSharedHomeworkAutoBackupRestore(shortId);
        if (restoredHomework) {
          return;
        }
        // 0) 대규모 카페/커뮤니티 무단 유포 방어: 대용량 본문(PDF·이미지·음성) 다운로드 전에 일일 열람 가능 인원(30/100/300명) 우선 확인!
        const viewAllowed = await this._verifyShareViewTrafficQuota(shortId);
        if (!viewAllowed) {
          return;
        }
        let pkg = null;
        let forceFreshVaultFetch = false;
        let shouldBackgroundCacheSharePkg = false;
        try {
          const idbRaw = await this._idbCacheGet('graphly_cloud_share_' + shortId) || await this._idbCacheGet('graphly_full_doc_' + shortId);
          const localRaw = idbRaw || localStorage.getItem('graphly_cloud_share_' + shortId);
          if (localRaw) {
            const uncomp = typeof localRaw === 'string'
              ? await this._decompressJsonStringGzipBase64(localRaw)
              : JSON.stringify(localRaw);
            pkg = typeof uncomp === 'string' ? JSON.parse(uncomp) : uncomp;
            if (pkg) this._restoreDeduplicatedSlideSnapshots(pkg);
          }
        } catch (e) { }

        const purgeLocalShareCaches = async (targetPkg) => {
          try { localStorage.removeItem('graphly_cloud_share_' + shortId); } catch (_) { }
          await this._idbCacheDelete('graphly_cloud_share_' + shortId).catch(() => { });
          await this._idbCacheDelete('graphly_full_doc_' + shortId).catch(() => { });
          if (targetPkg && targetPkg.vaultRefs && typeof targetPkg.vaultRefs === 'object') {
            await Promise.all(
              Object.values(targetPkg.vaultRefs)
                .filter(Boolean)
                .map(vk => this._idbCacheDelete('graphly_vault_layer_' + vk).catch(() => { }))
            );
          }
        };

        // 캐시에 공유 링크 패키지가 있을 경우(영구 볼트 링크 및 일반 단기 공유 링크 모두 포함):
        // ① 원본 삭제 여부, ② 작성자의 덮어쓰기(오타·재녹화 수정) 최신 버전 여부, ③ 최신 구독 연장일(premiumActiveUntil)을 실시간 확인!
        if (
          pkg &&
          !pkg._isLocalPreview &&
          !pkg._isRefPlaylistPointer &&
          typeof navigator !== 'undefined' && navigator.onLine !== false &&
          typeof window !== 'undefined' && window.location && /^https?:$/i.test(window.location.protocol)
        ) {
          try {
            const checkUrl = `https://firestore.googleapis.com/v1/projects/${this._firebaseProjectId}/databases/(default)/documents/shared_workspaces/${encodeURIComponent(shortId)}`;
            const skKey = pkg._vaultSkeletonKey || (pkg.vaultRefs && pkg.vaultRefs.skeletonKey) || '';
            const skUrl = skKey
              ? `https://firestore.googleapis.com/v1/projects/${this._firebaseProjectId}/databases/(default)/documents/cloud_share_vault/${encodeURIComponent(skKey)}`
              : '';
            const freshAbort = (typeof AbortController !== 'undefined') ? new AbortController() : null;
            const freshTimer = freshAbort ? setTimeout(() => { try { freshAbort.abort(); } catch (_) { } }, 3500) : null;
            let checkRes;
            let skRes;
            try {
              const fetchOpts = freshAbort ? { signal: freshAbort.signal } : undefined;
              [checkRes, skRes] = await Promise.all([
                fetch(checkUrl, fetchOpts),
                skUrl ? fetch(skUrl, fetchOpts) : Promise.resolve(null)
              ]);
            } finally {
              if (freshTimer) clearTimeout(freshTimer);
            }

            if (checkRes.status === 404 || (skRes && skRes.status === 404)) {
              await purgeLocalShareCaches(pkg);
              this.showShareUnavailableModal('deleted');
              return;
            }

            let vaultChanged = false;
            if (skRes && skRes.ok) {
              const skDoc = await skRes.json();
              const skInfo = await this._decodeFirestoreDocPayload(skDoc && skDoc.fields && skDoc.fields.jsonPayload);
              if (skInfo.ok && skInfo.utf8Text) {
                const parsedSk = JSON.parse(skInfo.utf8Text);
                const serverVaultStamp = Number(parsedSk && parsedSk.vaultUpdatedAt) || 0;
                const cachedVaultStamp = Number(pkg._vaultUpdatedAt) || 0;
                if (serverVaultStamp > 0 && serverVaultStamp !== cachedVaultStamp) {
                  vaultChanged = true;
                }
              }
            }

            if (vaultChanged) {
              await purgeLocalShareCaches(pkg);
              pkg = null;
              forceFreshVaultFetch = true;
            } else if (checkRes.ok) {
              const checkData = await checkRes.json();
              const serverUpdateMs = (checkData && checkData.updateTime) ? (Date.parse(checkData.updateTime) || 0) : 0;
              const cachedStampMs = Number(pkg.updatedAt || pkg.createdAt || 0);
              if (!pkg._fromVaultPointer && serverUpdateMs > 0 && cachedStampMs > 0 && serverUpdateMs > cachedStampMs + 5000) {
                await purgeLocalShareCaches(pkg);
                pkg = null;
                forceFreshVaultFetch = true;
              } else if (checkData && checkData.fields) {
                if (checkData.fields.isPermanentShare && checkData.fields.isPermanentShare.booleanValue) {
                  pkg._topIsPermanentShare = true;
                }
                if (checkData.fields.premiumActiveUntil && checkData.fields.premiumActiveUntil.integerValue !== undefined) {
                  pkg._hasTopPremiumActiveUntil = true;
                  pkg._topPremiumActiveUntil = Number(checkData.fields.premiumActiveUntil.integerValue) || 0;
                }
                if (checkData.fields.shareTier && typeof checkData.fields.shareTier.stringValue === 'string' && checkData.fields.shareTier.stringValue.trim()) {
                  pkg._topShareTier = checkData.fields.shareTier.stringValue.trim();
                }
              }
            }
          } catch (_) { }
        }

        const shareReadStatus = { httpStatus: 0 };
        if (!pkg) {
          try {
            const isOnlineShareFetch = Boolean(
              typeof navigator === 'undefined' || navigator.onLine !== false
            );
            const skipVaultLocalCache = Boolean(forceFreshVaultFetch || isOnlineShareFetch);
            pkg = await this._firestoreRestReadDoc('shared_workspaces', shortId, skipVaultLocalCache, false, shareReadStatus);
            if (pkg && typeof pkg === 'object') {
              delete pkg._isLocalPreview;
              delete pkg._isPromoBannerDraftPreview;
            }
            if (pkg && pkg._vaultOriginDeleted) {
              if (typeof navigator !== 'undefined' && navigator.onLine === false) {
                this.showShareUnavailableModal('load_error');
                return;
              }
              await purgeLocalShareCaches(pkg);
              this.showShareUnavailableModal('deleted');
              return;
            }
            if (pkg && skipVaultLocalCache) {
              pkg._forceSkipVaultCache = true;
            }
            if (pkg) {
              this._restoreDeduplicatedSlideSnapshots(pkg);
              shouldBackgroundCacheSharePkg = true;
            }
          } catch (e) { }
        }

        if (!pkg) {
          const isNotFound = (shareReadStatus.httpStatus === 404);
          const isOffline = (typeof navigator !== 'undefined' && navigator.onLine === false);
          this.showShareUnavailableModal((!isOffline && isNotFound) ? 'not_found' : 'load_error');
          return;
        }

        const isPermShare = Boolean(pkg.isPermanentShare || pkg._topIsPermanentShare || pkg.expiresAt === 0);
        if (isPermShare) {
          const hasTop = Boolean(pkg._hasTopPremiumActiveUntil || pkg._topPremiumActiveUntil !== undefined);
          const premUntil = hasTop
            ? (Number(pkg._topPremiumActiveUntil) || 0)
            : (Number(pkg.premiumActiveUntil) || 0);
          const cfg = typeof this.getSubscriptionQuotaConfig === 'function' ? this.getSubscriptionQuotaConfig() : null;
          const graceDays = (cfg && Number(cfg.premiumShareGraceDays)) || 7;
          const graceMs = graceDays * 24 * 60 * 60 * 1000;
          if ((hasTop && premUntil <= 0) || (premUntil > 0 && Date.now() > (premUntil + graceMs))) {
            // 데이터 삭제 없이 일시잠금 안내만 표시 (작성자 재구독 시 동일 링크/QR 즉시 복구!)
            this.showPermanentShareLockedModal(graceDays);
            return;
          }
          if ((!Array.isArray(pkg.playlistSlides) || !pkg.playlistSlides.length) && (pkg._isChunked || pkg._isVaultPointer)) {
            pkg = await this._resolveChunkedItem(pkg, 'shared_workspaces', forceFreshVaultFetch);
            if (pkg && pkg._vaultOriginDeleted) {
              if (typeof navigator !== 'undefined' && navigator.onLine === false) {
                this.showShareUnavailableModal('load_error');
                return;
              }
              await purgeLocalShareCaches(pkg);
              this.showShareUnavailableModal('deleted');
              return;
            }
            if (pkg) {
              this._restoreDeduplicatedSlideSnapshots(pkg);
              shouldBackgroundCacheSharePkg = true;
            }
          }
        } else {
          const expDays = Number(pkg.shareExpiryDays) || 7;
          const exp = Number(pkg.expiresAt) || ((pkg.createdAt || 0) + expDays * 24 * 60 * 60 * 1000);
          if (pkg.createdAt && Date.now() > exp) {
            await purgeLocalShareCaches(pkg);
            if (!pkg._isVaultPointer && !pkg._fromVaultPointer) {
              await this._cleanupCloudItemChunks(pkg).catch(() => { });
            }
            this._firestoreRestDeleteDoc('shared_workspaces', shortId).catch(() => { });
            this.showShareUnavailableModal('expired', expDays);
            return;
          }
        }

        if (!pkg || !Array.isArray(pkg.playlistSlides) || !pkg.playlistSlides.length) {
          this.showShareUnavailableModal('load_error');
          return;
        }

        delete pkg._isLocalPreview;
        delete pkg._isPromoBannerDraftPreview;
        pkg._viewerShareUrl = (typeof this.normalizePublicShareUrl === 'function')
          ? this.normalizePublicShareUrl(window.location.href)
          : window.location.href;
        this._initialSharedCloudPkg = this._fastCloneSlideValue(pkg);
        this._isPureSharedViewerSession = true;
        this._sharedEnteredEditCleanState = null;
        this.applyCloudSharePackage(pkg);

        // 🌟 [대표님 핵심 기획]: 공유 링크를 열면 기기(폰·폴드·패드·PC) 불문 먼저 깔끔한 직사각형 스캔 이미지 뷰어로 오픈!
        // 이미지 속 그래프(#1, #2)를 누르면 즉시 그래프 조작으로 이동하고, [✏️ 편집하기]를 누르면 전체 칠판 편집으로 전환!
        await this.openSmartNoteViewer(pkg);

        // 뷰어 오픈 완료 직후 유휴 타이밍에 IndexedDB 캐싱 수행 (첫 화면 표출 지연 0ms 달성 · 참조형 플레이리스트는 항목별 볼트 레이어 IDB 캐시 재사용)
        if (shouldBackgroundCacheSharePkg && pkg && !pkg._isRefPlaylistPointer && Array.isArray(pkg.playlistSlides) && pkg.playlistSlides.length > 0) {
          const cacheExp = pkg.expiresAt || 0;
          setTimeout(async () => {
            try {
              const compPkg = await this._compressJsonStringGzipBase64(this._stringifyWithDeduplicatedSnapshots(pkg));
              await this._idbCacheSet('graphly_cloud_share_' + shortId, compPkg, cacheExp).catch(() => { });
            } catch (_) { }
          }, 120);
        }
      } finally {
        if (!this._isSmartNoteViewerOverlayOpen() && !this.isStudentAudioVideoOnlyMode) {
          this._clearSharedViewerBooting();
        }
      }
    }

    // ============================================================================
    // 🖼️ [Graphly 표준 뷰어: 툭 터치 전체화면 · 좌우 스와이프 페이지 넘김 · 확대/축소 · 그래프 원터치 조작]
    // ============================================================================
    _initSmartNoteViewerEvents() {
      if (this._smartViewerEventsBound) return;
      this._smartViewerEventsBound = true;

      this._viewerZoom = 1.0;
      this._viewerMinZoom = 1.0;
      this._viewerMaxZoom = 3.5;
      this._viewerIsWidthFitScrollable = false;
      this._viewerPanX = 0;
      this._viewerPanY = 0;
      this._viewerSlideIdx = 0;
      this._viewerPkg = null;

      const overlay = document.getElementById('smartNoteViewerOverlay');
      const viewport = document.getElementById('smartNoteViewerViewport');
      const stage = document.getElementById('smartNoteViewerStage');
      const btnPrev = document.getElementById('btnViewerPrevSlide');
      const btnNext = document.getElementById('btnViewerNextSlide');
      const btnEdgePrev = document.getElementById('btnViewerEdgePrev');
      const btnEdgeNext = document.getElementById('btnViewerEdgeNext');
      const btnCounter = document.getElementById('btnViewerSlideCounter');
      const gridPopover = document.getElementById('viewerSlideGridPopover');
      const btnZoomIn = document.getElementById('btnViewerZoomIn');
      const btnZoomOut = document.getElementById('btnViewerZoomOut');
      const btnZoomFit = document.getElementById('btnViewerZoomFit');
      const btnDownload = document.getElementById('btnViewerDownloadPng');
      const btnWatchVideo = document.getElementById('btnViewerWatchVideo');
      const btnShareLink = document.getElementById('btnViewerShareLink');
      const btnEdit = document.getElementById('btnViewerEnterEdit');
      const btnFullscreen = document.getElementById('btnViewerFullscreen');

      const btnTouchReset = document.getElementById('btnViewerGraphReset');
      const btnTouchBack = document.getElementById('btnViewerGraphBackToViewer');
      const topBarEl = overlay ? overlay.querySelector('.smart-viewer-top-bar') : null;
      const bottomFabEl = document.getElementById('viewerBottomWatchVideoWrap') || (overlay ? overlay.querySelector('.smart-viewer-bottom-fab') : null);

      // PC 마우스 커서가 상단 통합 바 또는 우하단 [▶ 영상보기] 위에 올라가 있는 동안만 자동 숨김 보류 (터치 기기 hover 잔류 원천 차단)
      [topBarEl, bottomFabEl].forEach((ctrlEl) => {
        if (!ctrlEl) return;
        ctrlEl.addEventListener('pointerenter', (ev) => {
          if (ev && ev.pointerType && ev.pointerType !== 'mouse') return;
          this._isHoveringSmartViewerControls = true;
          this._clearSmartViewerAutoHide(false);
        });
        ctrlEl.addEventListener('pointerleave', (ev) => {
          if (ev && ev.pointerType && ev.pointerType !== 'mouse') return;
          this._isHoveringSmartViewerControls = false;
          this._refreshSmartViewerAutoHideIfVisible(3000);
        });
      });

      const goPrevSlide = (e) => {
        if (e) e.stopPropagation();
        if (this._viewerPkg && this._viewerSlideIdx > 0) {
          this.switchSmartViewerSlide(this._viewerSlideIdx - 1, 'prev');
        }
        this._refreshSmartViewerAutoHideIfVisible(3000);
      };
      const goNextSlide = (e) => {
        if (e) e.stopPropagation();
        if (this._viewerPkg && this._viewerSlideIdx < this._viewerPkg.playlistSlides.length - 1) {
          this.switchSmartViewerSlide(this._viewerSlideIdx + 1, 'next');
        }
        this._refreshSmartViewerAutoHideIfVisible(3000);
      };

      this.bindRepeatableStepButton(btnPrev, goPrevSlide, { minIntervalMs: 105 });
      this.bindRepeatableStepButton(btnNext, goNextSlide, { minIntervalMs: 105 });
      this.bindRepeatableStepButton(btnEdgePrev, goPrevSlide, { minIntervalMs: 105 });
      this.bindRepeatableStepButton(btnEdgeNext, goNextSlide, { minIntervalMs: 105 });
      if (btnCounter && gridPopover) {
        btnCounter.onclick = (e) => {
          e.stopPropagation();
          const total = (this._viewerPkg && Array.isArray(this._viewerPkg.playlistSlides)) ? this._viewerPkg.playlistSlides.length : 1;
          if (total <= 1) {
            this._refreshSmartViewerAutoHideIfVisible(3000);
            return;
          }
          if (gridPopover.style.display !== 'none') {
            gridPopover.style.display = 'none';
          }
          if (typeof this.openSlideOverviewModal === 'function') {
            if (this.isSlideOverviewModalOpen()) {
              this.closeSlideOverviewModal();
              this._refreshSmartViewerAutoHideIfVisible(3000);
            } else {
              this._clearSmartViewerAutoHide(false);
              if (this._viewerPkg && this._viewerPkg._isRefPlaylistPointer) {
                this._ensureAllPlaylistRefVisualLayersHydrated(this._viewerPkg).then(() => {
                  this.openSlideOverviewModal('viewer');
                });
              } else {
                this.openSlideOverviewModal('viewer');
              }
            }
            return;
          }
        };
        window.addEventListener('pointerdown', (ev) => {
          if (gridPopover.style.display === 'none') return;
          if (ev.target && ev.target.closest && (ev.target.closest('#viewerSlideGridPopover') || ev.target.closest('#btnViewerSlideCounter'))) return;
          gridPopover.style.display = 'none';
          this._refreshSmartViewerAutoHideIfVisible(3000);
        }, { capture: true });
      }
      this.bindRepeatableStepButton(btnZoomIn, () => {
        const currZ = this._viewerZoom || 1.0;
        const maxZ = this._viewerMaxZoom || 3.5;
        let nextZ = Math.round((currZ + 0.12) * 100) / 100;
        // 축소 구간에서 확대해 올라올 때 100%를 지나치거나 근접하면 정확히 100%에 안착
        if (currZ < 0.99 && nextZ >= 0.96) nextZ = 1.0;
        this.setSmartViewerZoom(Math.min(maxZ, nextZ));
        this._refreshSmartViewerAutoHideIfVisible(3000);
      }, { minIntervalMs: 85 });
      this.bindRepeatableStepButton(btnZoomOut, () => {
        const currZ = this._viewerZoom || 1.0;
        const minZ = this._viewerMinZoom || 1.0;
        let nextZ = Math.round((currZ - 0.12) * 100) / 100;
        // 확대 구간에서 축소해 내려올 때 100%를 지나치거나 근접하면 정확히 100%에 안착
        if (currZ > 1.01 && nextZ <= 1.04) nextZ = 1.0;
        this.setSmartViewerZoom(Math.max(minZ, nextZ));
        this._refreshSmartViewerAutoHideIfVisible(3000);
      }, { minIntervalMs: 85 });
      if (btnZoomFit) {
        btnZoomFit.onclick = () => {
          this._stopSmartViewerInertia();
          const currZ = this._viewerZoom || 1.0;
          const minZ = this._viewerMinZoom || 1.0;
          this._setSmartViewerCarouselAnimating(false);
          // 100%(가로폭 맞춤) 상태에서 세로가 긴 문서라면 원클릭으로 [한 페이지 전체 맞춤(~50%)] 토글!
          if (Math.abs(currZ - 1.0) <= 0.02 && minZ < 0.96) {
            this.setSmartViewerZoom(minZ);
            this._refreshSmartViewerAutoHideIfVisible(3000);
            return;
          }
          this.fitSmartViewerStageToScreen(false);
          this._refreshSmartViewerAutoHideIfVisible(3000);
        };
      }
      if (btnDownload) {
        btnDownload.onclick = async () => {
          if (this._viewerPkg && Array.isArray(this._viewerPkg.playlistSlides) && this._viewerPkg.playlistSlides.length >= 1) {
            if (this._viewerPkg._isRefPlaylistPointer) {
              await this._ensureAllPlaylistRefVisualLayersHydrated(this._viewerPkg);
            }
            await this.downloadViewerSlidesAsSinglePdf(this._viewerPkg);
            return;
          }
          const img = document.getElementById('smartNoteViewerImg');
          if (!img || !img.src) return;
          const pngFileName = `Graphly_Note_${this._viewerSlideIdx + 1}_${Date.now()}.png`;
          const env = (typeof this._detectInAppBrowserInfo === 'function') ? this._detectInAppBrowserInfo() : null;
          if (env && env.isInApp && env.isIOS) {
            try {
              const resp = await fetch(img.src);
              const pngBlob = await resp.blob();
              await this._deliverBlobDownloadSafe(pngBlob, pngFileName, 'image/png');
            } catch (_) { }
            return;
          }
          const link = document.createElement('a');
          link.download = pngFileName;
          link.href = img.src;
          link.click();
        };
      }
      if (btnWatchVideo) {
        btnWatchVideo.onclick = async (e) => {
          e.stopPropagation();
          if (btnWatchVideo.disabled) return;
          const curSlide = (this._viewerPkg && Array.isArray(this._viewerPkg.playlistSlides))
            ? this._viewerPkg.playlistSlides[this._viewerSlideIdx]
            : null;
          const hasAud = Boolean(curSlide && curSlide.audioSyncData && (Number(curSlide.audioSyncData.durationMs) > 0 || curSlide.audioSyncData._isLazyAudioStub));
          if (!hasAud) return;
          this._pendingViewerAudioSlideIdx = this._viewerSlideIdx;
          await this._withSmartViewerAutoHideHold(() => this.enterAudioLectureFromViewer(this._viewerSlideIdx));
        };
      }
      if (btnShareLink) {
        btnShareLink.onclick = async (e) => {
          e.preventDefault();
          e.stopPropagation();
          await this._withSmartViewerAutoHideHold(() => this.shareCurrentViewerLink(btnShareLink, { defaultLabel: '공유', copiedLabel: '복사됨' }));
        };
      }
      if (btnEdit) {
        btnEdit.onclick = () => {
          if (this.closePromoBannerDraftPreview()) return;
          this.exitSmartNoteViewerToEditMode();
        };
      }
      if (btnFullscreen) {
        btnFullscreen.onclick = (e) => {
          e.stopPropagation();
          this.toggleSmartViewerFullscreen(true);
        };
      }

      const fsGate = document.getElementById('viewerFullscreenGate');
      const btnFsGateStart = document.getElementById('btnViewerFullscreenGateStart');
      const btnGateWatchVideo = document.getElementById('btnViewerGateWatchVideo');
      const btnGateOpenSafari = document.getElementById('btnViewerGateOpenSafari');

      const requestGateFullscreenSync = () => {
        this._mobileViewerFsAttempted = true;
        const shouldReqNativeFs = this._shouldAutoRequestPhoneFullscreen();
        const docEl = document.documentElement;
        const req = docEl ? (docEl.requestFullscreen || docEl.webkitRequestFullscreen) : null;
        if (shouldReqNativeFs && typeof req === 'function' && !document.fullscreenElement && !document.webkitFullscreenElement) {
          try {
            const p = req.call(docEl);
            if (p && typeof p.catch === 'function') p.catch(() => { });
          } catch (_) { }
        }
      };

      const dismissGateOverlay = () => {
        if (overlay) {
          overlay.classList.remove('viewer-entry-gate-active', 'viewer-immersive-fullscreen');
        }
        if (fsGate) fsGate.style.display = 'none';
      };

      const handleEnterNoteFromFsGate = (e) => {
        if (e) {
          e.preventDefault();
          e.stopPropagation();
        }
        requestGateFullscreenSync();
        dismissGateOverlay();
        // 게이트 통과 직후 상단 통합 바 · 우하단 [▶ 영상보기] 노출 + 3초 무조작 자동 숨김 가동
        this.toggleSmartViewerImmersiveMode(false, false);
        this.fitSmartViewerStageToScreen(true);
        setTimeout(() => {
          if (overlay && overlay.style.display !== 'none' && (this._viewerZoom || 1.0) <= 1.02) {
            this.fitSmartViewerStageToScreen(true);
          }
        }, 160);
      };

      const handleEnterVideoFromFsGate = (e) => {
        if (e) {
          e.preventDefault();
          e.stopPropagation();
        }
        if (typeof this._unlockAudioPlayerForMobileGesture === 'function') {
          this._unlockAudioPlayerForMobileGesture(true);
        }
        requestGateFullscreenSync();
        dismissGateOverlay();
        this._clearSmartViewerAutoHide(true);
        const rawIdx = btnGateWatchVideo ? Number(btnGateWatchVideo.dataset.targetVideoIdx) : NaN;
        const targetIdx = Number.isFinite(rawIdx) && rawIdx >= 0
          ? rawIdx
          : Math.max(0, this._getViewerFirstVideoSlideIndex(this._viewerPkg, this._viewerSlideIdx || 0));
        this._pendingViewerAudioSlideIdx = targetIdx;
        this.enterAudioLectureFromViewer(targetIdx);
      };

      if (btnFsGateStart) {
        btnFsGateStart.onclick = handleEnterNoteFromFsGate;
      }
      if (btnGateWatchVideo) {
        btnGateWatchVideo.onclick = handleEnterVideoFromFsGate;
      }
      if (btnGateOpenSafari) {
        btnGateOpenSafari.onclick = async (e) => {
          e.preventDefault();
          e.stopPropagation();
          const fallbackHref = (typeof window !== 'undefined' && window.location)
            ? ((typeof this.normalizePublicShareUrl === 'function')
              ? this.normalizePublicShareUrl(window.location.href)
              : window.location.href)
            : 'https://graphly.net/';
          const curUrl = this._getSmartViewerShareableUrl(this._viewerPkg) || fallbackHref;
          const inApp = (typeof this._detectInAppBrowserInfo === 'function')
            ? this._detectInAppBrowserInfo()
            : { isInApp: false, isIOS: false, isAndroid: false, isKakao: false };
          if (inApp.isIOS && inApp.isKakao) {
            try {
              window.location.href = 'kakaotalk://web/openExternal?url=' + encodeURIComponent(curUrl);
              return;
            } catch (_) { }
          }
          if (inApp.isAndroid) {
            if (inApp.isKakao) {
              try {
                window.location.href = 'kakaotalk://web/openExternal?url=' + encodeURIComponent(curUrl);
                return;
              } catch (_) { }
            }
            try {
              window.location.href = 'intent://' + curUrl.replace(/^https?:\/\//i, '') + '#Intent;scheme=https;package=com.android.chrome;end';
              return;
            } catch (_) { }
          }
          if (inApp.isIOS) {
            try {
              window.location.href = 'x-safari-' + curUrl;
            } catch (_) { }
          }
          await this._copyTextToClipboardReliable(curUrl);
          if (typeof this.showToast === 'function') {
            this.showToast('링크가 복사되었습니다. Safari 주소창에 붙여넣어 열어주세요.');
          }
        };
      }

      const syncFullscreenIcons = () => {
        this._invalidateSmartViewerViewportMetrics();
        const isFs = Boolean(document.fullscreenElement || document.webkitFullscreenElement || (overlay && overlay.classList.contains('viewer-immersive-fullscreen')));
        const icEnter = document.getElementById('iconViewerFullscreenEnter');
        const icExit = document.getElementById('iconViewerFullscreenExit');
        if (icEnter) icEnter.style.display = isFs ? 'none' : '';
        if (icExit) icExit.style.display = isFs ? '' : 'none';
        if (overlay && overlay.style.display !== 'none' && !this._viewerSwitchingSlide) {
          this.fitSmartViewerStageToScreen(false, null, { preserveViewState: true });
          this._scheduleActiveViewerSlideUpsizeIfNeeded(150);
        }
      };
      document.addEventListener('fullscreenchange', syncFullscreenIcons);
      document.addEventListener('webkitfullscreenchange', syncFullscreenIcons);
      window.addEventListener('resize', () => {
        this._invalidateSmartViewerViewportMetrics();
        if (overlay && overlay.style.display !== 'none' && !this._viewerSwitchingSlide) {
          this.fitSmartViewerStageToScreen(false, null, { preserveViewState: true });
          this._scheduleActiveViewerSlideUpsizeIfNeeded(160);
        }
      });
      window.addEventListener('orientationchange', () => {
        this._invalidateSmartViewerViewportMetrics();
        setTimeout(() => {
          this._invalidateSmartViewerViewportMetrics();
          if (overlay && overlay.style.display !== 'none') {
            this.fitSmartViewerStageToScreen(false);
            this._scheduleActiveViewerSlideUpsizeIfNeeded(140);
          }
        }, 120);
      });

      // 키보드 좌우 방향키 페이지 넘김 · 상하 스크롤 & 확대/축소 단축키 지원
      window.addEventListener('keydown', (e) => {
        if (!overlay || overlay.style.display === 'none') return;
        if (typeof this.isSlideOverviewModalOpen === 'function' && this.isSlideOverviewModalOpen()) return;
        if (document.body.classList.contains('viewer-graph-touch-mode')) return;
        const nAxisModal = document.getElementById('modalNAxisStudio');
        if (this.isNAxisStudioOpen || this._activeToolkitModalId || (nAxisModal && nAxisModal.style.display !== 'none')) return;
        if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.isContentEditable)) return;
        if (e.ctrlKey || e.metaKey || e.altKey) return;
        if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
          if (this._viewerPkg && this._viewerSlideIdx > 0) {
            e.preventDefault();
            this.switchSmartViewerSlide(this._viewerSlideIdx - 1, 'prev');
          }
        } else if (e.key === 'ArrowRight' || e.key === 'PageDown' || e.key === ' ') {
          if (this._viewerPkg && this._viewerSlideIdx < this._viewerPkg.playlistSlides.length - 1) {
            e.preventDefault();
            this.switchSmartViewerSlide(this._viewerSlideIdx + 1, 'next');
          }
        } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
          const { maxPanY } = this._getSmartViewerMaxPan();
          if (maxPanY > 1) {
            e.preventDefault();
            this._stopSmartViewerInertia();
            this._setSmartViewerCarouselAnimating(false);
            this._viewerPanY = (this._viewerPanY || 0) + (e.key === 'ArrowUp' ? 140 : -140);
            this._clampSmartViewerPan();
            this._applySmartViewerTransform();
            this._refreshSmartViewerAutoHideIfVisible(3000);
          }
        } else if (e.key === '+' || e.key === '=') {
          e.preventDefault();
          if (btnZoomIn) btnZoomIn.click();
        } else if (e.key === '-' || e.key === '_') {
          e.preventDefault();
          if (btnZoomOut) btnZoomOut.click();
        } else if (e.key === 'Escape') {
          if (e.defaultPrevented) return;
          if (document.querySelector('.cloud-dup-modal-backdrop')) return;
          if (gridPopover && gridPopover.style.display !== 'none') {
            e.preventDefault();
            e.stopImmediatePropagation();
            gridPopover.style.display = 'none';
            this._refreshSmartViewerAutoHideIfVisible(3000);
            return;
          }
          if (!overlay.classList.contains('viewer-entry-gate-active') && this._isSmartViewerLocalPreviewPkg(this._viewerPkg)) {
            e.preventDefault();
            e.stopImmediatePropagation();
            this.exitSmartNoteViewerToEditMode();
            return;
          }
          if (overlay.classList.contains('viewer-immersive-fullscreen')) {
            e.preventDefault();
            e.stopImmediatePropagation();
            this.toggleSmartViewerImmersiveMode(false, false);
          }
        } else if (e.key === '0') {
          e.preventDefault();
          this.fitSmartViewerStageToScreen(false);
          this._refreshSmartViewerAutoHideIfVisible(3000);
        }
      });

      if (btnTouchReset) {
        btnTouchReset.onclick = () => {
          if (this._activeViewerHotspot && this._activeViewerHotspot.graphSnapshot) {
            this.applyPureGraphSnapshot(this._activeViewerHotspot.graphSnapshot);
            const hasLoadedGraphInk = Array.isArray(this.inkStrokes) && this.inkStrokes.some(s => s && s.target === 'graph' && !s.onPdfBoard && !s.isGraphStamp);
            if (!hasLoadedGraphInk && typeof this._resolveFallbackViewerHotspotGraphInk === 'function') {
              const fallbackStrokes = this._resolveFallbackViewerHotspotGraphInk(this._activeViewerHotspot, this._viewerSlideIdx || 0);
              if (Array.isArray(fallbackStrokes) && fallbackStrokes.length > 0) {
                if (!Array.isArray(this.inkStrokes)) this.inkStrokes = [];
                this.inkStrokes.push(...fallbackStrokes);
              }
            }
            this.autoCenterGraphForTouchViewer(this._activeViewerHotspot.graphSnapshot);
            this.activeGraphIdx = (this.graphs && this.graphs.length > 0) ? 0 : -1;
            this.isCurveSelected = (this.activeGraphIdx >= 0);
            this.selectedHandleIdx = null;
            this._inkBakeDirty = true;
            if (typeof this.clearInkCache === 'function') this.clearInkCache();
            this._renderViewerGraphCurveChips();
            this.render();
          }
        };
      }
      if (btnTouchBack) {
        btnTouchBack.onclick = () => {
          this.exitViewerGraphTouchModeToViewer();
        };
      }

      if (viewport) {
        const activePointers = new Map();
        let dragStartX = 0, dragStartY = 0;
        let panStartX = 0, panStartY = 0;
        let dragAxisLock = null; // null | 'x' | 'y'
        let horizDragReady = false;
        let startAtLeftEdge = false, startAtRightEdge = false;
        let pointerDownTime = 0;
        let pointerDownTarget = null;
        let lastMoveX = 0, lastMoveTime = 0, velocityX = 0;
        let moveSamples = [];
        let wasBrakingInertia = false;
        let wasBrakingRiffle = false;
        let stoppedInertiaVx = 0, stoppedInertiaVy = 0;
        let lastManualHotspotTapAt = 0;
        let wasMultiTouch = false;
        let pinchId1 = null, pinchId2 = null;
        let pinchInitDist = 0, pinchInitMidX = 0, pinchInitMidY = 0;
        let pinchStartDist = 0, pinchSmoothDist = 0;
        let pinchStartZoom = 1.0;
        let pinchStartPanX = 0, pinchStartPanY = 0;
        let pinchStartMidX = 0, pinchStartMidY = 0;
        let pinchSmoothMidX = 0, pinchSmoothMidY = 0;
        let pinchPanUnlocked = false, pinchZoomUnlocked = false, pinchParallelPanLocked = false;
        let lastTapTime = 0;
        let lastTapX = 0, lastTapY = 0;
        let singleTapTimer = null;
        let lastHorizSwipeUpTime = 0;
        let lastHorizSwipeDir = null;
        let horizSwipeChainCount = 0;

        // 🛡️ [iPadOS Safari Scribble(손글씨 변환기) 및 UIKit 펜 제스처 가로채기 원천 차단]:
        // #graphCanvas와 동일하게 non-passive touchstart/touchmove에서 preventDefault를 수행하여
        // 애플펜슬 연속 플릭(휙휙휙) 도중 2·3번째 터치가 OS 레벨에서 삼켜지는 '헛손질'을 100% 박멸!
        viewport.addEventListener('touchstart', (ev) => {
          if (ev.target && ev.target.closest && ev.target.closest('.viewer-edge-nav-btn')) return;
          if (ev.cancelable !== false) ev.preventDefault();
        }, { passive: false });

        viewport.addEventListener('touchmove', (ev) => {
          if (ev.target && ev.target.closest && ev.target.closest('.viewer-edge-nav-btn')) return;
          if (ev.cancelable !== false) ev.preventDefault();
        }, { passive: false });

        viewport.addEventListener('wheel', (e) => {
          e.preventDefault();
          horizSwipeChainCount = 0;
          lastHorizSwipeDir = null;
          this._stopSmartViewerBlankRiffle(true);
          this._markSmartViewerScrollInput();
          this._refreshSmartViewerAutoHideIfVisible(3000);
          this._commitPendingViewerCarouselImmediately(true);
          this._setSmartViewerCarouselAnimating(false);
          // 1) Ctrl/Cmd + 휠 (트랙패드 두 손가락 핀치 포함): 언제나 커서 중심 부드러운 확대/축소
          if (e.ctrlKey || e.metaKey) {
            if (!e.deltaY) return;
            this._stopSmartViewerWheelGlide();
            const isSmoothPinch = (e.deltaMode === 0 && Math.abs(e.deltaY) < 40);
            const factor = isSmoothPinch
              ? Math.exp(-e.deltaY * 0.01)
              : (e.deltaY < 0 ? 1.09 : (1 / 1.09));
            this.setSmartViewerZoom((this._viewerZoom || 1.0) * factor, e.clientX, e.clientY);
            return;
          }
          // 2) 가로 화면의 세로 문서(가로폭 맞춤 슬라이드): 표준 PDF 뷰어와 동일하게 일반 마우스 휠 = 120Hz 무리플로우 상하(및 확대 시 좌우) 스크롤!
          if (this._viewerIsWidthFitScrollable) {
            const { maxPanX, maxPanY, vh } = this._getSmartViewerMaxPan();
            const unitScale = e.deltaMode === 1 ? 36 : (e.deltaMode === 2 ? Math.max(240, vh * 0.85) : 1);
            const dxPx = (e.deltaX || 0) * unitScale;
            const dyPx = (e.deltaY || 0) * unitScale;
            if (maxPanY > 0.5 || maxPanX > 0.5) {
              const isDiscreteMouseWheel = (e.deltaMode !== 0) || (Math.abs(dyPx) >= 48 && Math.abs(dxPx) < 0.5);
              if (isDiscreteMouseWheel) {
                this._startOrAddSmartViewerWheelGlide(
                  maxPanX > 0.5 ? -dxPx : 0,
                  maxPanY > 0.5 ? -dyPx : 0
                );
              } else {
                this._stopSmartViewerWheelGlide();
                if (maxPanX > 0.5) {
                  this._viewerPanX = (this._viewerPanX || 0) - dxPx;
                }
                if (maxPanY > 0.5) {
                  this._viewerPanY = (this._viewerPanY || 0) - dyPx;
                }
                this._clampSmartViewerPan();
                this._scheduleSmartViewerPanFrame();
              }
            }
            return;
          }
          // 3) 일반 가로(16:9 등) 판서 슬라이드: 가로 트랙패드 스와이프(deltaY === 0) 시 축소 오작동 방어 + 마우스 휠 확대/축소
          if (!e.deltaY) {
            if (e.deltaX) {
              const { maxPanX } = this._getSmartViewerMaxPan();
              if (maxPanX > 0.5) {
                const unitScale = e.deltaMode === 1 ? 36 : 1;
                this._viewerPanX = (this._viewerPanX || 0) - (e.deltaX * unitScale);
                this._clampSmartViewerPan();
                this._scheduleSmartViewerPanFrame();
              }
            }
            return;
          }
          this._stopSmartViewerWheelGlide();
          const isSmoothTrackpad = (e.deltaMode === 0 && Math.abs(e.deltaY) < 40);
          const factor = isSmoothTrackpad
            ? Math.exp(-e.deltaY * 0.0045)
            : (e.deltaY < 0 ? 1.11 : (1 / 1.11));
          this.setSmartViewerZoom((this._viewerZoom || 1.0) * factor, e.clientX, e.clientY);
        }, { passive: false });

        viewport.addEventListener('pointerdown', (e) => {
          // 좌우 가장자리 화살표 버튼 클릭만 예외 처리하고, 그래프/스티커 핫스팟 위에서도 스와이프·핀치 줌 100% 허용!
          if (e.target && e.target.closest && e.target.closest('.viewer-edge-nav-btn')) return;
          if (e.button !== 0 && e.pointerType === 'mouse') return;
          if (e.cancelable !== false) e.preventDefault();
          if (this._isSmartViewerControlsVisible()) {
            this._clearSmartViewerAutoHide(false);
          }
          this._markSmartViewerScrollInput();
          const stoppedRiffle = this._stopSmartViewerBlankRiffle(true);
          const stoppedInertia = this._stopSmartViewerInertia();
          stoppedInertiaVx = stoppedInertia.vx || 0;
          stoppedInertiaVy = stoppedInertia.vy || 0;
          this._commitPendingViewerCarouselImmediately(true);
          this._setSmartViewerCarouselAnimating(false);

          // 스마트폰 첫 터치 시 브라우저 주소창을 가리는 네이티브 전체화면 자동 진입 시도 (패드·PC·전자칠판·로컬 미리보기 제외)
          if (
            e.pointerType === 'touch' &&
            !this._mobileViewerFsAttempted &&
            this._shouldAutoRequestPhoneFullscreen() &&
            !this._isSmartViewerLocalPreviewPkg(this._viewerPkg)
          ) {
            this._mobileViewerFsAttempted = true;
            if (!document.fullscreenElement && !document.webkitFullscreenElement) {
              const docEl = document.documentElement;
              const req = docEl.requestFullscreen || docEl.webkitRequestFullscreen;
              if (typeof req === 'function') {
                try {
                  const p = req.call(docEl);
                  if (p && typeof p.catch === 'function') p.catch(() => { });
                } catch (_) { }
              }
            }
          }

          // 🛡️ 두 손가락 핀치 진행 중 3번째 손가락/손날 스침은 무시하여 화면 점프를 원천 차단
          if (
            this._isViewerPinching &&
            pinchId1 !== null &&
            pinchId2 !== null &&
            activePointers.has(pinchId1) &&
            activePointers.has(pinchId2) &&
            e.pointerId !== pinchId1 &&
            e.pointerId !== pinchId2
          ) {
            return;
          }

          // 🖊️ 애플펜슬(pen) 접촉 시 잔류 손날(touch) 포인터 정리 및 장시간(8초 초과) 고착된 유령 포인터 자동 청소
          const nowDownMs = performance.now();
          if (activePointers.size > 0) {
            activePointers.forEach((pt, pid) => {
              const isStaleGhost = (typeof pt.updatedAt === 'number') && (nowDownMs - pt.updatedAt > 8000);
              const isPalmTouchBeforePen = (e.pointerType === 'pen' && pt.pointerType === 'touch');
              if (isStaleGhost || isPalmTouchBeforePen) {
                try {
                  if (viewport.hasPointerCapture && viewport.hasPointerCapture(pid)) {
                    viewport.releasePointerCapture(pid);
                  }
                } catch (_) { }
                activePointers.delete(pid);
              }
            });
            if (activePointers.size < 2 && this._isViewerPinching) {
              this._isViewerPinching = false;
              pinchId1 = null;
              pinchId2 = null;
              wasMultiTouch = false;
            }
          }

          activePointers.set(e.pointerId, { id: e.pointerId, x: e.clientX, y: e.clientY, pointerType: e.pointerType || 'mouse', updatedAt: nowDownMs });
          this._viewerActivePointerCount = activePointers.size;
          if (activePointers.size === 1) {
            pointerDownTarget = e.target || null;
            if ((e.pointerType === 'pen' || e.pointerType === 'mouse') && typeof viewport.setPointerCapture === 'function') {
              try { viewport.setPointerCapture(e.pointerId); } catch (_) { }
            }
            this._isViewerPinching = false;
            wasMultiTouch = false;
            dragAxisLock = null;
            horizDragReady = false;
            pointerDownTime = performance.now();
            if (!stoppedRiffle.wasActive && (pointerDownTime - lastHorizSwipeUpTime) > 380) {
              horizSwipeChainCount = 0;
              lastHorizSwipeDir = null;
            }
            wasBrakingRiffle = Boolean(stoppedRiffle.wasActive);
            wasBrakingInertia = Boolean(
              stoppedRiffle.wasActive ||
              (stoppedInertia.wasActive && stoppedInertia.speed >= 0.14)
            );
            if (wasBrakingInertia) {
              this._viewerSuppressHotspotClickUntil = pointerDownTime + 380;
              if (singleTapTimer) {
                clearTimeout(singleTapTimer);
                singleTapTimer = null;
              }
            }
            dragStartX = e.clientX;
            dragStartY = e.clientY;
            lastMoveX = e.clientX;
            lastMoveTime = pointerDownTime;
            velocityX = 0;
            moveSamples = [{ x: e.clientX, y: e.clientY, t: pointerDownTime }];
            panStartX = this._viewerPanX || 0;
            panStartY = this._viewerPanY || 0;
            const zoom = this._viewerZoom || 1.0;
            const { maxPanX } = this._getSmartViewerMaxPan(this._viewerBaseW, this._viewerBaseH, zoom, viewport);
            startAtLeftEdge = (panStartX >= maxPanX - 6);
            startAtRightEdge = (panStartX <= -maxPanX + 6);
          } else if (activePointers.size === 2) {
            activePointers.forEach((pt) => {
              try {
                if (viewport.hasPointerCapture && viewport.hasPointerCapture(pt.id)) {
                  viewport.releasePointerCapture(pt.id);
                }
              } catch (_) { }
            });
            wasMultiTouch = true;
            wasBrakingInertia = false;
            wasBrakingRiffle = false;
            stoppedInertiaVx = 0;
            stoppedInertiaVy = 0;
            moveSamples = [];
            dragAxisLock = null;
            horizDragReady = false;
            this._viewerSuppressHotspotClickUntil = performance.now() + 350;
            if (singleTapTimer) {
              clearTimeout(singleTapTimer);
              singleTapTimer = null;
            }
            const pts = Array.from(activePointers.values());
            pinchId1 = pts[0].id;
            pinchId2 = pts[1].id;
            const initDist = Math.max(24, Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y));
            const initMidX = (pts[0].x + pts[1].x) / 2;
            const initMidY = (pts[0].y + pts[1].y) / 2;
            pinchInitDist = initDist;
            pinchInitMidX = initMidX;
            pinchInitMidY = initMidY;
            pinchStartDist = initDist;
            pinchSmoothDist = initDist;
            pinchStartMidX = initMidX;
            pinchStartMidY = initMidY;
            pinchSmoothMidX = initMidX;
            pinchSmoothMidY = initMidY;
            pinchStartZoom = this._viewerZoom || 1.0;
            pinchStartPanX = this._viewerPanX || 0;
            pinchStartPanY = this._viewerPanY || 0;
            pinchPanUnlocked = false;
            pinchZoomUnlocked = false;
            pinchParallelPanLocked = false;
            const curBaseW = this._viewerBaseW || 1000;
            const curBaseH = this._viewerBaseH || 700;
            this._viewerPinchBaseW = Math.max(2, Math.round((curBaseW * pinchStartZoom) / 2) * 2);
            this._viewerPinchBaseH = Math.max(2, Math.round((curBaseH * pinchStartZoom) / 2) * 2);
            this._isViewerPinching = true;
          }
        });

        window.addEventListener('pointermove', (e) => {
          if (!activePointers.has(e.pointerId)) return;
          const prevPt = activePointers.get(e.pointerId);
          activePointers.set(e.pointerId, {
            id: e.pointerId,
            x: e.clientX,
            y: e.clientY,
            pointerType: (prevPt && prevPt.pointerType) || e.pointerType || 'mouse',
            updatedAt: performance.now()
          });

          if (activePointers.size === 2) {
            this._viewerSuppressHotspotClickUntil = performance.now() + 350;
            const pt1 = (pinchId1 !== null && activePointers.has(pinchId1)) ? activePointers.get(pinchId1) : null;
            const pt2 = (pinchId2 !== null && activePointers.has(pinchId2)) ? activePointers.get(pinchId2) : null;
            const pts = (pt1 && pt2) ? [pt1, pt2] : Array.from(activePointers.values());
            const rawDist = Math.max(24, Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y));
            const rawMidX = (pts[0].x + pts[1].x) / 2;
            const rawMidY = (pts[0].y + pts[1].y) / 2;
            const panTravel = Math.hypot(rawMidX - pinchInitMidX, rawMidY - pinchInitMidY);
            const distDeltaFromInit = Math.abs(rawDist - pinchInitDist);

            if (!pinchPanUnlocked && panTravel >= 6) {
              pinchPanUnlocked = true;
              pinchStartMidX = rawMidX;
              pinchStartMidY = rawMidY;
              pinchSmoothMidX = rawMidX;
              pinchSmoothMidY = rawMidY;
              pinchStartPanX = this._viewerPanX || 0;
              pinchStartPanY = this._viewerPanY || 0;
            }
            if (!pinchZoomUnlocked && panTravel >= 26 && distDeltaFromInit < 8) {
              pinchParallelPanLocked = true;
            }
            if (!pinchZoomUnlocked) {
              const unlockThreshold = pinchParallelPanLocked ? 22 : 5;
              if (distDeltaFromInit >= unlockThreshold) {
                pinchZoomUnlocked = true;
                pinchPanUnlocked = true;
                pinchStartDist = rawDist;
                pinchSmoothDist = rawDist;
                pinchStartMidX = rawMidX;
                pinchStartMidY = rawMidY;
                pinchSmoothMidX = rawMidX;
                pinchSmoothMidY = rawMidY;
                pinchStartZoom = this._viewerZoom || 1.0;
                pinchStartPanX = this._viewerPanX || 0;
                pinchStartPanY = this._viewerPanY || 0;
              }
            }
            if (!pinchPanUnlocked && !pinchZoomUnlocked) {
              return;
            }

            const jitterMid = Math.hypot(rawMidX - pinchSmoothMidX, rawMidY - pinchSmoothMidY);
            const alphaMid = (jitterMid < 1.0) ? 0.36 : 0.72;
            pinchSmoothMidX = pinchSmoothMidX + (rawMidX - pinchSmoothMidX) * alphaMid;
            pinchSmoothMidY = pinchSmoothMidY + (rawMidY - pinchSmoothMidY) * alphaMid;

            const minZ = this._viewerMinZoom || 1.0;
            const maxZ = this._viewerMaxZoom || 3.5;
            let nextZoom = pinchStartZoom;
            if (pinchZoomUnlocked) {
              const jitterDist = Math.abs(rawDist - pinchSmoothDist);
              const alphaDist = (jitterDist < 1.0) ? 0.36 : 0.72;
              pinchSmoothDist = pinchSmoothDist + (rawDist - pinchSmoothDist) * alphaDist;
              nextZoom = (typeof this._computeStandardPinchZoom === 'function')
                ? this._computeStandardPinchZoom(pinchSmoothDist, pinchStartZoom ? pinchStartDist : rawDist, pinchStartZoom, minZ, maxZ, 1.0)
                : Math.max(minZ, Math.min(maxZ, pinchStartZoom * Math.pow((pinchSmoothDist + 65) / (pinchStartDist + 65), 0.95)));
            }

            const rect = viewport.getBoundingClientRect();
            const cx = rect.left + rect.width / 2;
            const cy = rect.top + rect.height / 2;
            const scaleRatio = nextZoom / Math.max(0.1, pinchStartZoom);

            // 🌟 [핀치 중 화면 끝 터치 걸림·포커스 이동 원천 제거]:
            // 핀치 제스처 진행 중에는 zoomedH가 화면 높이(vh)에 닿는 순간 발생하는 불연속 경계 클램핑(_clampSmartViewerPan)을 걸지 않고,
            // 두 손가락 중점(Focal Point)에 이미지 좌표가 100% 연속 고정된 채 매끄럽게 확대/축소되도록 유지한 뒤 손가락을 뗄 때 부드럽게 안착!
            const rawPanX = (pinchSmoothMidX - cx) - ((pinchStartMidX - cx - pinchStartPanX) * scaleRatio);
            const rawPanY = (pinchSmoothMidY - cy) - ((pinchStartMidY - cy - pinchStartPanY) * scaleRatio);
            const safeLimX = Math.max(180, rect.width) * 0.65 + (this._viewerBaseW || 1000) * nextZoom * 0.5;
            const safeLimY = Math.max(160, rect.height) * 0.65 + (this._viewerBaseH || 700) * nextZoom * 0.5;
            this._viewerZoom = nextZoom;
            this._viewerPanX = Math.max(-safeLimX, Math.min(safeLimX, rawPanX));
            this._viewerPanY = Math.max(-safeLimY, Math.min(safeLimY, rawPanY));
            this._applySmartViewerTransform();
            return;
          }

          if (activePointers.size === 1 && !wasMultiTouch) {
            const now = performance.now();
            const dt = Math.max(1, now - lastMoveTime);
            velocityX = (e.clientX - lastMoveX) / dt;
            lastMoveX = e.clientX;
            lastMoveTime = now;
            moveSamples.push({ x: e.clientX, y: e.clientY, t: now });
            while (moveSamples.length > 2 && (now - moveSamples[0].t) > 100) {
              moveSamples.shift();
            }

            const dx = e.clientX - dragStartX;
            const dy = e.clientY - dragStartY;
            const dist = Math.hypot(dx, dy);
            if (dist >= 8) {
              this._viewerSuppressHotspotClickUntil = now + 280;
            }
            const currZoom = this._viewerZoom || 1.0;
            const { maxPanX, maxPanY } = this._getSmartViewerMaxPan(this._viewerBaseW, this._viewerBaseH, currZoom, viewport);
            if (maxPanX <= 1) {
              // 문서 가로폭이 화면 안에 다 들어와 있는 모든 상태(축소 ~50%, 기본 100%, PC 소폭 확대):
              // 상하 스크롤(↕)과 좌우 원스와이프 캐러셀 페이지 넘김(↔)을 방향 잠금으로 완벽 분리!
              if (maxPanY > 1) {
                const lockThreshold = (e.pointerType === 'pen') ? 3.5 : 5;
                if (!dragAxisLock && dist >= lockThreshold) {
                  dragAxisLock = (Math.abs(dx) > Math.abs(dy) * 1.06) ? 'x' : 'y';
                  if (dragAxisLock === 'x' && this._viewerNeighborsSyncedIdx !== this._viewerSlideIdx) {
                    this._syncSmartViewerNeighborStages(this._viewerSlideIdx);
                  }
                }
                if (dragAxisLock === 'y') {
                  this._markSmartViewerScrollInput();
                  this._viewerPanX = 0;
                  this._viewerPanY = panStartY + dy;
                  this._clampSmartViewerPan();
                  this._applySmartViewerTransform({ panOnly: true });
                } else if (dragAxisLock === 'x') {
                  const total = (this._viewerPkg && Array.isArray(this._viewerPkg.playlistSlides)) ? this._viewerPkg.playlistSlides.length : 1;
                  const atEdge = (dx > 0 && this._viewerSlideIdx <= 0) || (dx < 0 && this._viewerSlideIdx >= total - 1);
                  this._viewerPanX = dx * (atEdge ? 0.22 : 1.0);
                  this._viewerPanY = panStartY;
                  if (!horizDragReady && Math.abs(this._viewerPanX) >= 1) {
                    horizDragReady = true;
                    this._applySmartViewerTransform();
                  } else {
                    this._applySmartViewerTransform({ horizDragOnly: horizDragReady });
                  }
                }
              } else if (Math.abs(dx) > 3) {
                if (dragAxisLock !== 'x') {
                  dragAxisLock = 'x';
                  if (this._viewerNeighborsSyncedIdx !== this._viewerSlideIdx) {
                    this._syncSmartViewerNeighborStages(this._viewerSlideIdx);
                  }
                }
                const total = (this._viewerPkg && Array.isArray(this._viewerPkg.playlistSlides)) ? this._viewerPkg.playlistSlides.length : 1;
                const atEdge = (dx > 0 && this._viewerSlideIdx <= 0) || (dx < 0 && this._viewerSlideIdx >= total - 1);
                this._viewerPanX = dx * (atEdge ? 0.22 : 1.0);
                this._viewerPanY = 0;
                if (!horizDragReady && Math.abs(this._viewerPanX) >= 1) {
                  horizDragReady = true;
                  this._applySmartViewerTransform();
                } else {
                  this._applySmartViewerTransform({ horizDragOnly: horizDragReady });
                }
              }
            } else {
              // 문서 가로폭이 화면보다 넓게 확대된 상태(maxPanX > 1): 경계 이탈 없는 부드러운 2D 패닝
              this._markSmartViewerScrollInput();
              this._viewerPanX = panStartX + dx;
              this._viewerPanY = panStartY + dy;
              this._clampSmartViewerPan();
              this._applySmartViewerTransform({ panOnly: true });
            }
          }
        });

        const handlePointerFinish = (e) => {
          if (!activePointers.has(e.pointerId)) return;
          activePointers.delete(e.pointerId);
          this._viewerActivePointerCount = activePointers.size;
          try {
            if (viewport.hasPointerCapture && viewport.hasPointerCapture(e.pointerId)) {
              viewport.releasePointerCapture(e.pointerId);
            }
          } catch (_) { }

          if (activePointers.size < 2 && this._isViewerPinching) {
            this._isViewerPinching = false;
            pinchId1 = null;
            pinchId2 = null;
            const prePanX = Number(this._viewerPanX) || 0;
            const prePanY = Number(this._viewerPanY) || 0;
            const preZoom = Number(this._viewerZoom) || 1.0;
            const minZ = this._viewerMinZoom || 1.0;
            if (minZ < 0.96 && Math.abs(preZoom - 1.0) < 0.025) {
              this._viewerZoom = 1.0;
            }
            this._clampSmartViewerPan();
            const targetPanX = Number(this._viewerPanX) || 0;
            const targetPanY = Number(this._viewerPanY) || 0;
            if (Math.hypot(targetPanX - prePanX, targetPanY - prePanY) > 1.0) {
              this._animateSmartViewerPinchSettle(prePanX, prePanY, targetPanX, targetPanY);
            } else {
              this._applySmartViewerTransform();
            }
          }

          if (activePointers.size > 0) return;

          const nowUp = performance.now();
          const isPointerCancel = Boolean(e && e.type === 'pointercancel');
          const totalDx = e.clientX - dragStartX;
          const totalDy = e.clientY - dragStartY;
          const moveDist = Math.hypot(totalDx, totalDy);
          const elapsed = nowUp - pointerDownTime;
          const finishedAxisLock = dragAxisLock;
          const didBrakeInertia = wasBrakingInertia;
          const didBrakeRiffle = wasBrakingRiffle;
          const prevBrakeVx = stoppedInertiaVx;
          const prevBrakeVy = stoppedInertiaVy;
          const downTargetSnap = pointerDownTarget;
          pointerDownTarget = null;
          dragAxisLock = null;
          horizDragReady = false;
          wasBrakingInertia = false;
          wasBrakingRiffle = false;
          stoppedInertiaVx = 0;
          stoppedInertiaVy = 0;

          const samplesSnap = moveSamples;
          moveSamples = [];

          if (wasMultiTouch) {
            horizSwipeChainCount = 0;
            lastHorizSwipeDir = null;
            this._isViewerPinching = false;
            pinchId1 = null;
            pinchId2 = null;
            wasMultiTouch = false;
            const minZ = this._viewerMinZoom || 1.0;
            const maxZ = this._viewerMaxZoom || 3.5;
            if ((this._viewerZoom || 1.0) < minZ) {
              this._viewerZoom = minZ;
            } else if ((this._viewerZoom || 1.0) > maxZ) {
              this._viewerZoom = maxZ;
            } else if (minZ < 0.96 && Math.abs((this._viewerZoom || 1.0) - 1.0) < 0.025) {
              this._viewerZoom = 1.0;
            }
            this._clampSmartViewerPan();
            this._applySmartViewerTransform();
            this._refreshSmartViewerAutoHideIfVisible(3000);
            return;
          }

          // 1) 툭 터치(Single Tap) vs 더블탭(Double Tap) 판별
          if (moveDist < 8 && elapsed < 380) {
            horizSwipeChainCount = 0;
            lastHorizSwipeDir = null;
            const { maxPanX: tapMaxPanX } = this._getSmartViewerMaxPan(this._viewerBaseW, this._viewerBaseH, this._viewerZoom || 1.0, viewport);
            if (tapMaxPanX <= 1 && Math.abs(this._viewerPanX || 0) > 0.5) {
              this._setSmartViewerCarouselAnimating(false);
              this._viewerPanX = 0;
              this._clampSmartViewerPan();
              this._applySmartViewerTransform();
            }
            // 관성 스크롤 도중 화면을 툭 눌러 멈춘 경우(Touch-to-Stop)에는 상단 바 토글·더블탭 줌·핫스팟 오작동을 모두 건너뛰고 즉시 정지만 수행!
            if (isPointerCancel || didBrakeInertia) {
              this._refreshSmartViewerAutoHideIfVisible(3000);
              return;
            }
            // 그래프/스티커 핫스팟 위를 툭 탭한 경우는 핫스팟 고유 클릭 동작에 위임 (마우스/펜/터치 모두 setPointerCapture·preventDefault로 합성 click 타겟이 뷰포트로 바뀌므로 downTarget 기준 직접 트리거)
            const rawTapTarget = (downTargetSnap && downTargetSnap.closest) ? downTargetSnap : e.target;
            const hitHotspot = (rawTapTarget && rawTapTarget.closest)
              ? rawTapTarget.closest('.viewer-graph-hotspot, .viewer-sticker-hotspot')
              : null;
            if (hitHotspot) {
              if ((nowUp - lastManualHotspotTapAt) > 220) {
                lastManualHotspotTapAt = nowUp;
                hitHotspot.click();
                this._viewerSuppressHotspotClickUntil = Math.max(this._viewerSuppressHotspotClickUntil || 0, performance.now() + 120);
              }
              this._refreshSmartViewerAutoHideIfVisible(3000);
              return;
            }
            const now = nowUp;
            if (now - lastTapTime < 280 && Math.hypot(e.clientX - lastTapX, e.clientY - lastTapY) < 36) {
              // 더블탭: 축소(<94%) ➔ 100% 복귀 / 기본(100%) ➔ 단 집중 확대(200% or 180%) / 확대(>108%) ➔ 읽던 세로 위치 유지하며 100% 복귀!
              if (singleTapTimer) {
                clearTimeout(singleTapTimer);
                singleTapTimer = null;
              }
              lastTapTime = 0;
              this._setSmartViewerCarouselAnimating(false);
              const currZ = this._viewerZoom || 1.0;
              if (currZ < 0.94 || currZ > 1.08) {
                this.setSmartViewerZoom(1.0, e.clientX, e.clientY);
              } else {
                const targetDoubleTapZoom = this._viewerIsWidthFitScrollable ? 2.0 : 1.8;
                this.setSmartViewerZoom(targetDoubleTapZoom, e.clientX, e.clientY);
              }
              this._refreshSmartViewerAutoHideIfVisible(3000);
              return;
            }
            lastTapTime = now;
            lastTapX = e.clientX;
            lastTapY = e.clientY;
            if (singleTapTimer) clearTimeout(singleTapTimer);
            singleTapTimer = setTimeout(() => {
              singleTapTimer = null;
              // 문서 크기는 1px도 흔들지 않고 상단 바만 부드럽게 숨김/표시 토글
              this.toggleSmartViewerImmersiveMode(null, false);
            }, 210);
            return;
          }

          if (!isPointerCancel && samplesSnap.length >= 1 && typeof e.clientX === 'number' && typeof e.clientY === 'number') {
            const lastS = samplesSnap[samplesSnap.length - 1];
            const gapMs = lastS ? (nowUp - lastS.t) : 0;
            const gapDist = lastS ? Math.hypot(e.clientX - lastS.x, e.clientY - lastS.y) : 0;
            if (lastS && gapMs <= 95 && (gapDist >= 1.0 || (samplesSnap.length === 1 && moveDist >= 8))) {
              samplesSnap.push({ x: e.clientX, y: e.clientY, t: nowUp });
            }
          }
          let { vx: releaseVx, vy: releaseVy } = isPointerCancel
            ? { vx: 0, vy: 0 }
            : this._computeSmartViewerReleaseVelocity(samplesSnap, nowUp);

          // 🚀 [UIScrollView급 연속 플릭(휙휙휙) 세로 관성 가속 스태킹]:
          // 세로 관성 주행 도중 같은 방향으로 재차 빠르게 플릭하면 기존 세로 관성 속도의 45%를 부드럽게 중첩! (가로 페이지 넘김은 과속 방지를 위해 제외)
          if (!isPointerCancel && didBrakeInertia && elapsed < 280) {
            if (prevBrakeVy * releaseVy > 0 && Math.abs(releaseVy) >= 0.14) {
              releaseVy = Math.max(-5.4, Math.min(5.4, releaseVy + prevBrakeVy * 0.45));
            }
          }

          const total = (this._viewerPkg && Array.isArray(this._viewerPkg.playlistSlides)) ? this._viewerPkg.playlistSlides.length : 1;
          const isHorizSwipe = Math.abs(totalDx) > Math.abs(totalDy) * 0.92;
          const isFastFlickNext = (totalDx <= -18 && releaseVx <= -0.24);
          const isFastFlickPrev = (totalDx >= 18 && releaseVx >= 0.24);
          const { maxPanX: finishMaxPanX, maxPanY: finishMaxPanY } = this._getSmartViewerMaxPan(this._viewerBaseW, this._viewerBaseH, this._viewerZoom || 1.0, viewport);

          const triggerControlledHorizPageTurn = (dir) => {
            const isNext = (dir === 'next');
            const curIdx = this._viewerSlideIdx || 0;
            const remain = isNext ? (total - 1 - curIdx) : curIdx;
            if (remain <= 0) return false;

            const isConsecutiveChain = (lastHorizSwipeDir === dir) && (
              didBrakeRiffle ||
              ((pointerDownTime - lastHorizSwipeUpTime) <= 360)
            );
            horizSwipeChainCount = isConsecutiveChain ? (horizSwipeChainCount + 1) : 1;
            lastHorizSwipeDir = dir;
            lastHorizSwipeUpTime = nowUp;

            const absVx = Math.abs(releaseVx || 0);
            const riffleSpeedMin = didBrakeRiffle ? 1.42 : 1.68;
            // 1회 단발 스와이프는 무조건 1장 고정! 의도적인 빠른 연속 스와이프(<=360ms & >=1.68px/ms)일 때만 절제된 2~3장 백지 가속 진입!
            if (horizSwipeChainCount >= 2 && absVx >= riffleSpeedMin && remain >= 2) {
              const stepPages = (horizSwipeChainCount === 2)
                ? 2
                : Math.max(2, Math.min(remain, Math.min(3, Math.round(absVx * 1.05))));
              this._startSmartViewerBlankRiffle(dir, Math.min(remain, stepPages));
              return true;
            }
            const nextTargetIdx = isNext ? (curIdx + 1) : (curIdx - 1);
            this.switchSmartViewerSlide(nextTargetIdx, dir, releaseVx, horizSwipeChainCount >= 2);
            return true;
          };

          // 2) 문서 가로폭이 화면 안에 다 들어온 상태(축소 ~ 100% 및 PC 소폭 확대)에서 상하 관성 스크롤 & 좌우 원스와이프 즉시 넘김!
          if (finishMaxPanX <= 1) {
            if (finishedAxisLock === 'y' || (!finishedAxisLock && !isHorizSwipe && finishMaxPanY > 1 && Math.abs(totalDy) >= 10)) {
              horizSwipeChainCount = 0;
              lastHorizSwipeDir = null;
              this._viewerPanX = 0;
              this._clampSmartViewerPan();
              this._applySmartViewerTransform();
              if (!isPointerCancel && finishMaxPanY > 1 && Math.abs(releaseVy) >= 0.18) {
                this._startSmartViewerInertia(0, releaseVy, true);
              }
              this._refreshSmartViewerAutoHideIfVisible(3000);
              return;
            }
            if (!isPointerCancel && isHorizSwipe && (totalDx <= -26 || isFastFlickNext) && this._viewerSlideIdx < total - 1) {
              triggerControlledHorizPageTurn('next');
              this._refreshSmartViewerAutoHideIfVisible(3000);
              return;
            }
            if (!isPointerCancel && isHorizSwipe && (totalDx >= 26 || isFastFlickPrev) && this._viewerSlideIdx > 0) {
              triggerControlledHorizPageTurn('prev');
              this._refreshSmartViewerAutoHideIfVisible(3000);
              return;
            }
            horizSwipeChainCount = 0;
            lastHorizSwipeDir = null;
            if (Math.abs(this._viewerPanX || 0) > 0.5) {
              this._setSmartViewerCarouselAnimating(true, 280);
              if (this._viewerSnapBackTimer) clearTimeout(this._viewerSnapBackTimer);
              this._viewerSnapBackTimer = setTimeout(() => {
                this._viewerSnapBackTimer = null;
                if (!this._viewerCarouselTimer) {
                  this._setSmartViewerCarouselAnimating(false);
                }
              }, 290);
            } else {
              this._setSmartViewerCarouselAnimating(false);
            }
            this._viewerPanX = 0;
            this._clampSmartViewerPan();
            this._applySmartViewerTransform();
            this._refreshSmartViewerAutoHideIfVisible(3000);
            return;
          }

          // 3) 확대 상태(>100%)에서도 좌/우 끝단에 닿은 채로 한 번 더 밀면(Edge Swipe) 다음/이전 페이지로 전환!
          if (!isPointerCancel && isHorizSwipe) {
            if (startAtRightEdge && (totalDx <= -44 || isFastFlickNext) && this._viewerSlideIdx < total - 1) {
              horizSwipeChainCount = 1;
              lastHorizSwipeDir = 'next';
              lastHorizSwipeUpTime = nowUp;
              this.switchSmartViewerSlide(this._viewerSlideIdx + 1, 'next', releaseVx);
              this._refreshSmartViewerAutoHideIfVisible(3000);
              return;
            }
            if (startAtLeftEdge && (totalDx >= 44 || isFastFlickPrev) && this._viewerSlideIdx > 0) {
              horizSwipeChainCount = 1;
              lastHorizSwipeDir = 'prev';
              lastHorizSwipeUpTime = nowUp;
              this.switchSmartViewerSlide(this._viewerSlideIdx - 1, 'prev', releaseVx);
              this._refreshSmartViewerAutoHideIfVisible(3000);
              return;
            }
          }
          horizSwipeChainCount = 0;
          lastHorizSwipeDir = null;

          // 4) 확대 상태(maxPanX > 1) 2D 자유 패닝 후 감속 관성 스크롤(끝단에서는 페이지 자동 넘김 없이 깔끔히 정지)
          if (!isPointerCancel && Math.hypot(releaseVx, releaseVy) >= 0.18) {
            this._startSmartViewerInertia(releaseVx, releaseVy, false);
          } else {
            this._applySmartViewerTransform();
          }
          this._refreshSmartViewerAutoHideIfVisible(3000);
        };

        const resetViewerPointerGestureState = () => {
          const hadActive = (activePointers.size > 0 || this._isViewerPinching || wasMultiTouch);
          activePointers.forEach((pt) => {
            try {
              if (viewport.hasPointerCapture && viewport.hasPointerCapture(pt.id)) {
                viewport.releasePointerCapture(pt.id);
              }
            } catch (_) { }
          });
          activePointers.clear();
          this._viewerActivePointerCount = 0;
          this._isViewerPinching = false;
          wasMultiTouch = false;
          wasBrakingInertia = false;
          wasBrakingRiffle = false;
          stoppedInertiaVx = 0;
          stoppedInertiaVy = 0;
          dragAxisLock = null;
          pinchId1 = null;
          pinchId2 = null;
          moveSamples = [];
          if (singleTapTimer) {
            clearTimeout(singleTapTimer);
            singleTapTimer = null;
          }
          if (hadActive && overlay && overlay.style.display !== 'none') {
            const { maxPanX } = this._getSmartViewerMaxPan(this._viewerBaseW, this._viewerBaseH, this._viewerZoom || 1.0, viewport);
            if (maxPanX <= 1) {
              this._viewerPanX = 0;
            }
            this._clampSmartViewerPan();
            this._applySmartViewerTransform();
            this._refreshSmartViewerAutoHideIfVisible(3000);
          }
        };
        this._resetSmartViewerGestureState = resetViewerPointerGestureState;

        const clearGhostTouchPointersWhenKernelEmpty = (ev) => {
          if (ev && ev.touches && ev.touches.length === 0 && activePointers.size > 0) {
            let hadTouchGhost = false;
            activePointers.forEach((pt, pid) => {
              if (!pt || pt.pointerType === 'touch') {
                hadTouchGhost = true;
                try {
                  if (viewport.hasPointerCapture && viewport.hasPointerCapture(pid)) {
                    viewport.releasePointerCapture(pid);
                  }
                } catch (_) { }
                activePointers.delete(pid);
              }
            });
            if (hadTouchGhost && activePointers.size === 0) {
              resetViewerPointerGestureState();
            } else {
              this._viewerActivePointerCount = activePointers.size;
            }
          }
        };

        window.addEventListener('pointerup', handlePointerFinish);
        window.addEventListener('pointercancel', handlePointerFinish);
        window.addEventListener('touchend', clearGhostTouchPointersWhenKernelEmpty, { passive: true });
        window.addEventListener('touchcancel', clearGhostTouchPointersWhenKernelEmpty, { passive: true });
        window.addEventListener('orientationchange', resetViewerPointerGestureState);
        window.addEventListener('blur', resetViewerPointerGestureState);
        window.addEventListener('contextmenu', resetViewerPointerGestureState);
        document.addEventListener('visibilitychange', () => {
          if (document.hidden) resetViewerPointerGestureState();
        });
      }
    }

    _hideSmartViewerFloatingPageToast() {
      if (this._viewerPageToastTimer) {
        clearTimeout(this._viewerPageToastTimer);
        this._viewerPageToastTimer = null;
      }
      const toast = (typeof document !== 'undefined') ? document.getElementById('viewerFloatingPageToast') : null;
      if (toast) {
        toast.style.opacity = '0';
        toast.style.display = 'none';
      }
    }

    _isSmartViewerControlsVisible() {
      if (typeof this._isSmartNoteViewerOverlayOpen === 'function' && !this._isSmartNoteViewerOverlayOpen()) return false;
      const overlay = (typeof document !== 'undefined') ? document.getElementById('smartNoteViewerOverlay') : null;
      if (!overlay || overlay.style.display === 'none') return false;
      if (overlay.classList.contains('viewer-entry-gate-active')) return false;
      if (overlay.classList.contains('viewer-immersive-fullscreen')) return false;
      return true;
    }

    _shouldHoldSmartViewerAutoHide() {
      if (!this._isSmartViewerControlsVisible()) return true;
      if (this.isStudentAudioVideoOnlyMode) return true;
      if (typeof this.isSlideOverviewModalOpen === 'function' && this.isSlideOverviewModalOpen()) return true;
      if (typeof document !== 'undefined' && document.body && document.body.classList.contains('viewer-graph-touch-mode')) return true;
      const gridPopover = (typeof document !== 'undefined') ? document.getElementById('viewerSlideGridPopover') : null;
      if (gridPopover && gridPopover.style.display !== 'none') return true;
      const nAxisModal = (typeof document !== 'undefined') ? document.getElementById('modalNAxisStudio') : null;
      if (this.isNAxisStudioOpen || this._activeToolkitModalId || (nAxisModal && nAxisModal.style.display !== 'none')) return true;
      if (this._isHoveringSmartViewerControls === true) return true;
      if ((this._viewerActivePointerCount || 0) > 0 || this._isViewerPinching) return true;
      if ((this._viewerAutoHideHoldCount || 0) > 0) return true;
      return false;
    }

    _clearSmartViewerAutoHide(resetState = false) {
      if (this._viewerDockAutoHideTimer) {
        clearTimeout(this._viewerDockAutoHideTimer);
        this._viewerDockAutoHideTimer = null;
      }
      if (resetState) {
        this._isHoveringSmartViewerControls = false;
        this._viewerAutoHideHoldCount = 0;
      }
    }

    _scheduleSmartViewerAutoHide(delayMs = 3000) {
      this._clearSmartViewerAutoHide(false);
      if (this._shouldHoldSmartViewerAutoHide()) return;
      const safeDelay = Math.max(250, Number(delayMs) || 3000);
      this._viewerDockAutoHideTimer = setTimeout(() => {
        this._viewerDockAutoHideTimer = null;
        if (this._shouldHoldSmartViewerAutoHide()) return;
        this.toggleSmartViewerImmersiveMode(true, false);
      }, safeDelay);
    }

    _refreshSmartViewerAutoHideIfVisible(delayMs = 3000) {
      if (!this._isSmartViewerControlsVisible()) return;
      this._scheduleSmartViewerAutoHide(delayMs);
    }

    async _withSmartViewerAutoHideHold(asyncTask) {
      this._viewerAutoHideHoldCount = (this._viewerAutoHideHoldCount || 0) + 1;
      this._clearSmartViewerAutoHide(false);
      try {
        return await asyncTask();
      } finally {
        this._viewerAutoHideHoldCount = Math.max(0, (this._viewerAutoHideHoldCount || 1) - 1);
        this._refreshSmartViewerAutoHideIfVisible(3000);
      }
    }

    toggleSmartViewerImmersiveMode(forceState = null, requestNativeFs = false) {
      const overlay = document.getElementById('smartNoteViewerOverlay');
      if (!overlay) return;
      const nextImmersive = typeof forceState === 'boolean'
        ? forceState
        : !overlay.classList.contains('viewer-immersive-fullscreen');
      overlay.classList.toggle('viewer-immersive-fullscreen', nextImmersive);

      if (nextImmersive) {
        this._clearSmartViewerAutoHide(false);
        const gridPopover = document.getElementById('viewerSlideGridPopover');
        if (gridPopover && gridPopover.style.display !== 'none') {
          gridPopover.style.display = 'none';
        }
      } else {
        this._hideSmartViewerFloatingPageToast();
        this._scheduleSmartViewerAutoHide(3000);
      }

      // 우상단 [⛶ 전체화면] 버튼을 명시적으로 눌렀을 때만 브라우저 네이티브 전체화면 요청 (일반 탭 시 화면 깜빡임/리사이즈 0%)
      if (requestNativeFs && nextImmersive && !document.fullscreenElement && !document.webkitFullscreenElement) {
        const docEl = document.documentElement;
        const req = docEl.requestFullscreen || docEl.webkitRequestFullscreen;
        if (typeof req === 'function') {
          try {
            const p = req.call(docEl);
            if (p && typeof p.catch === 'function') p.catch(() => { });
          } catch (_) { }
        }
      }

      const icEnter = document.getElementById('iconViewerFullscreenEnter');
      const icExit = document.getElementById('iconViewerFullscreenExit');
      const isFs = Boolean(nextImmersive || document.fullscreenElement || document.webkitFullscreenElement);
      if (icEnter) icEnter.style.display = isFs ? 'none' : '';
      if (icExit) icExit.style.display = isFs ? '' : 'none';
    }

    toggleSmartViewerFullscreen(fromButton = false) {
      const overlay = document.getElementById('smartNoteViewerOverlay');
      const isNativeFs = Boolean(document.fullscreenElement || document.webkitFullscreenElement);
      const isImmersive = Boolean(overlay && overlay.classList.contains('viewer-immersive-fullscreen'));

      if (isNativeFs) {
        const exit = document.exitFullscreen || document.webkitExitFullscreen;
        if (typeof exit === 'function') {
          try {
            const p = exit.call(document);
            if (p && typeof p.catch === 'function') p.catch(() => { });
          } catch (_) { }
        }
        this.toggleSmartViewerImmersiveMode(false, false);
        return;
      }

      if (fromButton && isImmersive) {
        this.toggleSmartViewerImmersiveMode(false, false);
        return;
      }

      this.toggleSmartViewerImmersiveMode(true, Boolean(fromButton));
    }

    _flashViewerFloatingPageToast(idx, total) {
      const toast = document.getElementById('viewerFloatingPageToast');
      if (!toast || total <= 1) {
        if (toast) toast.style.display = 'none';
        return;
      }
      toast.textContent = `${idx + 1} / ${total}`;
      toast.style.display = 'block';
      toast.style.opacity = '1';
      if (this._viewerPageToastTimer) clearTimeout(this._viewerPageToastTimer);
      this._viewerPageToastTimer = setTimeout(() => {
        toast.style.opacity = '0';
        setTimeout(() => {
          if (toast.style.opacity === '0') toast.style.display = 'none';
        }, 200);
      }, 1100);
    }

    _pushStudentVideoHistorySync() {
      if (this.isStudentAudioVideoOnlyMode || this._studentVideoHistoryArmed) return;
      if (typeof window === 'undefined' || !window.history || typeof window.history.pushState !== 'function') return;
      try {
        const curState = (window.history.state && typeof window.history.state === 'object') ? window.history.state : {};
        window.history.pushState({ ...curState, _graphlyStudentVideo: 1 }, document.title, window.location.href);
        this._studentVideoHistoryArmed = true;
      } catch (_) { }
    }

    _consumeStudentVideoHistoryIfNeeded({ skipHistoryBack = false } = {}) {
      const wasArmed = Boolean(this._studentVideoHistoryArmed);
      this._studentVideoHistoryArmed = false;
      if (skipHistoryBack) return;
      if (typeof window === 'undefined' || !window.history) return;
      const hasVideoState = Boolean(window.history.state && window.history.state._graphlyStudentVideo === 1);
      if (!wasArmed && !hasVideoState) return;
      if (typeof window.history.back === 'function') {
        this._suppressStudentVideoPopstateUntilMs = ((typeof performance !== 'undefined') ? performance.now() : Date.now()) + 450;
        try {
          window.history.back();
        } catch (_) {
          this._suppressStudentVideoPopstateUntilMs = 0;
        }
      }
    }

    async enterStudentAudioVideoOnlyMode(pkg, autoPlay = false, options = null) {
      if (!pkg) {
        this._clearSharedViewerBooting();
        return;
      }
      this._pushStudentVideoHistorySync();
      this._clearSmartViewerAutoHide(true);
      this._hideSmartViewerFloatingPageToast();
      // 스마트 뷰어 백그라운드 프리워밍·복합타일·지연 타이머를 즉시 무효화하여 영상 모드 진입 직후 슬라이드 덮어쓰기 데드락 원천 차단
      this._viewerPrewarmToken = (this._viewerPrewarmToken || 0) + 1;
      this._viewerPdfHiResToken = (this._viewerPdfHiResToken || 0) + 1;
      if (this._viewerDeferredPostTurnTimer) {
        clearTimeout(this._viewerDeferredPostTurnTimer);
        this._viewerDeferredPostTurnTimer = null;
      }
      if (this._viewerResizeRebakeTimer) {
        clearTimeout(this._viewerResizeRebakeTimer);
        this._viewerResizeRebakeTimer = null;
      }
      if (typeof this._resetSmartViewerGestureState === 'function') {
        this._resetSmartViewerGestureState();
      }
      try {
        if (autoPlay && typeof this._unlockAudioPlayerForMobileGesture === 'function') {
          this._unlockAudioPlayerForMobileGesture(true);
        }
        this._commitPendingViewerCarouselImmediately();
        this._setSmartViewerCarouselAnimating(false);
        this._clearSmartViewerPreloadedImages();
        if (this._viewerSnapshotMutexPromise) {
          await Promise.race([
            this._viewerSnapshotMutexPromise.catch(() => { }),
            new Promise((r) => setTimeout(r, 1200))
          ]);
        }
        if (typeof this._ensureCloudShareAudioLoaded === 'function') {
          await this._ensureCloudShareAudioLoaded(pkg);
        }
        const slides = Array.isArray(pkg.playlistSlides) && pkg.playlistSlides.length > 0
          ? pkg.playlistSlides
          : (pkg.slideData ? [pkg.slideData] : (pkg.historyJson ? [pkg] : []));
        if (!slides.length) return;
        const initIdxCheck = Math.max(0, Math.min(slides.length - 1, pkg.currentIndex || 0));
        const initSlideCheck = slides[initIdxCheck] || slides[0];
        const isInvalidTargetAudio = Boolean(
          !initSlideCheck ||
          !initSlideCheck.audioSyncData ||
          initSlideCheck.audioSyncData._isLazyAudioStub ||
          !(Number(initSlideCheck.audioSyncData.durationMs) > 0)
        );
        if (isInvalidTargetAudio) {
          if (initSlideCheck && initSlideCheck.audioSyncData && initSlideCheck.audioSyncData._isLazyAudioStub && typeof this.showImportantAlertModal === 'function') {
            this.showImportantAlertModal({
              title: '영상 불러오기 실패',
              descHtml: '네트워크 연결이 불안정하여 해설 영상 데이터를 불러오지 못했습니다.<br>연결 상태를 확인한 뒤 다시 시도해 주세요.',
              isDanger: true
            });
          }
          const overlayVisible = Boolean(
            typeof document !== 'undefined' &&
            document.getElementById('smartNoteViewerOverlay') &&
            document.getElementById('smartNoteViewerOverlay').style.display !== 'none'
          );
          if (!overlayVisible && typeof this.openSmartNoteViewer === 'function') {
            await this.openSmartNoteViewer(pkg, true);
          }
          return;
        }

        const effMode = (options && options.mode === 'note') ? 'note' : 'video';

        if (!this.isStudentAudioVideoOnlyMode && !this._savedUiStateBeforeStudentVideo) {
          this._savedUiStateBeforeStudentVideo = {
            isAllUIHidden: Boolean(this.isAllUIHidden),
            keepInkBarOnHide: Boolean(this.keepInkBarOnHide),
            keepSlideBarOnHide: Boolean(this.keepSlideBarOnHide),
            isInkMode: Boolean(this.isInkMode),
            isBottomInkBarHidden: Boolean(this.isBottomInkBarHidden),
            isQuickPillRemoteOpen: Boolean(this.isQuickPillRemoteOpen),
            inkPenStyle: this.inkPenStyle || 'ballpen',
            inkToolPrefs: this._captureInkColorPrefsBackup()
          };
        }
        this.isStudentAudioVideoOnlyMode = true;
        this.hideAudioLectureEndingOverlay();
        if (this.virtualStylusEl) {
          this.virtualStylusEl.style.display = 'none';
        }
        document.body.classList.add('student-audio-video-only');
        document.body.classList.remove('viewer-graph-touch-mode');

        const overlay = document.getElementById('smartNoteViewerOverlay');
        if (overlay) overlay.style.display = 'none';
        if (typeof this._teardownSmartViewerGpuAndDomResources === 'function') {
          this._teardownSmartViewerGpuAndDomResources(true);
        }
        if (typeof this._syncIosTopGuardColor === 'function') this._syncIosTopGuardColor();
        const touchBar = document.getElementById('viewerGraphTouchBar');
        if (touchBar) touchBar.style.display = 'none';
        const resetBar = document.getElementById('sharedResetBar');
        if (resetBar) resetBar.style.display = 'none';

        pkg._didMutateLiveWorkspace = true;
        const normalizedPkg = {
          ...pkg,
          _didMutateLiveWorkspace: true,
          playlistSlides: slides,
          isPlaylist: slides.length > 1 || Boolean(pkg.isPlaylist),
          currentIndex: Math.max(0, Math.min(slides.length - 1, pkg.currentIndex || 0))
        };
        this._viewerPkg = normalizedPkg;
        this._viewerDidMutateLiveWorkspace = true;
        this._studentLectureStartSlideIdx = normalizedPkg.currentIndex;

        // 🌟 [핵심 핀셋 수정: 1페이지(첫 슬라이드) 진입 시에도 2페이지와 100% 동일하게 고정 스테이지(replay-fixed-stage)를 먼저 켠 뒤 이미지를 로드·래스터화!]
        this._isAudioSyncPlayerVisible = true;
        this.audioReplayViewMode = effMode;
        this._replayViewerZoom = 1.0;
        this._replayViewerPanX = 0;
        this._replayViewerPanY = 0;
        this._lastAppliedAudioStateObj = null;
        this._replayInkBakeKey = '';
        this._isAudioReplayActive = true;
        document.body.classList.add('audio-replay-active');
        const targetInitialSlide = slides[normalizedPkg.currentIndex] || slides[0];
        if (targetInitialSlide && targetInitialSlide.audioSyncData) {
          this.audioSyncData = this._expandAudioSyncData(this._fastCloneSlideValue(targetInitialSlide.audioSyncData));
        }
        if (typeof this._syncReplayFixedStageLayout === 'function') this._syncReplayFixedStageLayout();

        this.applyCloudSharePackage(normalizedPkg);
        await this._waitForSlideImagesReady();
        if (!this.isStudentAudioVideoOnlyMode) return;

        const maxDur = (this.audioSyncData && Number(this.audioSyncData.durationMs) > 0)
          ? Number(this.audioSyncData.durationMs)
          : 0;
        const rawStartMs = (options && typeof options.startMs === 'number' && Number.isFinite(options.startMs))
          ? options.startMs
          : 0;
        const safeStartMs = Math.max(0, maxDur > 0 ? Math.min(maxDur, rawStartMs) : rawStartMs);

        this._isAudioSyncPlayerVisible = true;
        this.audioReplayViewMode = effMode;
        this._isAudioReplayActive = true;
        document.body.classList.add('audio-replay-active');
        if (typeof this._syncReplayFixedStageLayout === 'function') this._syncReplayFixedStageLayout();
        this._applyAudioTimelineStateAt(safeStartMs);
        this.updateProblemCardPosition();
        if (typeof this.syncProblemCardRectFromWidget === 'function') {
          this.syncProblemCardRectFromWidget();
        }
        this.syncProblemCardRectFromWidget();
        this.syncGraphCardRectFromWidget();
        if (typeof this._refreshProblemCardImagesForReplayStage === 'function') {
          this._refreshProblemCardImagesForReplayStage();
        }
        if (autoPlay) {
          this.playAudioSync(safeStartMs, effMode);
        } else {
          this.pauseAudioPlayback(false);
          this.audioPlayCurrentMs = safeStartMs;
          this._renderAudioReplayAtCurrentTime();
          this.syncAudioRecordUI();
        }
        this.syncLessonPlaylistNavBarUI();
      } finally {
        if (!this.isStudentAudioVideoOnlyMode) {
          this._consumeStudentVideoHistoryIfNeeded();
        }
        this._clearSharedViewerBooting();
      }
    }

    exitStudentAudioVideoOnlyMode(options = null) {
      const fromPopstate = Boolean(options && options.fromPopstate);
      const skipHistoryBack = Boolean(options && options.skipHistoryBack);
      this.hideAudioLectureEndingOverlay();
      if (!this.isAudioRecording && typeof this._releaseAudioRecordWakeLock === 'function') {
        this._releaseAudioRecordWakeLock();
      }
      const wasStudentVideo = Boolean(this.isStudentAudioVideoOnlyMode);
      if (fromPopstate) {
        this._studentVideoHistoryArmed = false;
      } else if (wasStudentVideo || this._studentVideoHistoryArmed) {
        this._consumeStudentVideoHistoryIfNeeded({ skipHistoryBack });
      }
      const savedUi = this._savedUiStateBeforeStudentVideo || null;
      this._savedUiStateBeforeStudentVideo = null;
      this.isStudentAudioVideoOnlyMode = false;
      this._isAudioSyncPlayerVisible = false;
      this._lastAppliedAudioStateObj = null;
      if (!this._isAudioReplayActive && typeof this._restoreTempReplayProblemCards === 'function') {
        this._restoreTempReplayProblemCards();
      }
      document.body.classList.remove('student-audio-video-only');
      if (wasStudentVideo) {
        if (typeof this._clearAudioReplaySmartUiState === 'function') {
          this._clearAudioReplaySmartUiState();
        }
        if (typeof document !== 'undefined') {
          const pwPopEl = document.getElementById('pwRegionPopover');
          if (pwPopEl) pwPopEl.style.display = 'none';
        }
        this._openPwRegionIdx = null;
      }
      if (wasStudentVideo && savedUi) {
        this.keepInkBarOnHide = Boolean(savedUi.keepInkBarOnHide);
        this.keepSlideBarOnHide = Boolean(savedUi.keepSlideBarOnHide);
        if (typeof this.toggleAllUIHidden === 'function') {
          this.toggleAllUIHidden(Boolean(savedUi.isAllUIHidden));
        } else {
          this.isAllUIHidden = Boolean(savedUi.isAllUIHidden);
          document.body.classList.toggle('ui-all-hidden-mode', this.isAllUIHidden);
        }
        this.isInkMode = Boolean(savedUi.isInkMode);
        this.isBottomInkBarHidden = Boolean(savedUi.isBottomInkBarHidden);
        this.isQuickPillRemoteOpen = Boolean(savedUi.isQuickPillRemoteOpen);
        document.body.classList.toggle('ink-mode-active', this.isInkMode);
        if (savedUi.inkToolPrefs) {
          this._restoreInkColorPrefsBackup(savedUi.inkToolPrefs);
        } else if (savedUi.inkPenStyle && ['ballpen', 'flat', 'fountain', 'brush'].includes(savedUi.inkPenStyle)) {
          this.inkPenStyle = savedUi.inkPenStyle;
          if (typeof document !== 'undefined') {
            document.querySelectorAll('[data-pen-style]').forEach(chip => {
              chip.classList.toggle('active', chip.dataset.penStyle === savedUi.inkPenStyle);
            });
          }
        }
        if (typeof this.syncInkUiVisibility === 'function') {
          this.syncInkUiVisibility({ clampPillPosition: Boolean(this.isQuickPillRemoteOpen) });
        }
      }
      if (typeof this._syncReplayFixedStageLayout === 'function') this._syncReplayFixedStageLayout();
      if (typeof this.syncToolbarHiddenIconsDOM === 'function') this.syncToolbarHiddenIconsDOM();
      if (typeof this.syncAudioRecordUI === 'function') this.syncAudioRecordUI();
      if (wasStudentVideo && this.isLessonPlaylistActive && typeof this.syncLessonPlaylistNavBarUI === 'function') {
        this.syncLessonPlaylistNavBarUI();
      }
    }

    async openCurrentWorkspaceInSmartViewer() {
      if (typeof this._blockActionDuringAudioRecording === 'function' && this._blockActionDuringAudioRecording()) {
        return;
      }
      if (this.activeEditingLabel && typeof this.commitEditingDropLineLabel === 'function') {
        this.commitEditingDropLineLabel();
      }
      if (this.activeEditingTextId && typeof this.commitEditingTextLabel === 'function') {
        this.commitEditingTextLabel();
      }
      if ((this.isAudioPlaying || this._isAudioReplayActive) && typeof this.stopAudioPlayback === 'function') {
        this.stopAudioPlayback(true);
      }
      const preViewerInkPrefs = this._captureInkColorPrefsBackup();
      if (!this.isDrawerCollapsed && typeof this.closeDrawer === 'function') {
        this.closeDrawer();
      }
      if (this._stoppingAudioRecordingPromise) {
        await this._stoppingAudioRecordingPromise.catch(() => { });
      }
      if (Array.isArray(this._pendingSlideAudioFinalizers) && this._pendingSlideAudioFinalizers.length > 0) {
        await Promise.all([...this._pendingSlideAudioFinalizers]).catch(() => { });
      }
      if (this.isLessonPlaylistActive && Array.isArray(this.lessonPlaylistSlides) && this.lessonPlaylistSlides.length > 0) {
        this.saveCurrentSlideIntoPlaylist();
      }
      const rawSlides = this._getActiveSlidesForExport('노트');
      if (!rawSlides || !rawSlides.length) return;

      const previewSlides = this._fastCloneSlideValue(rawSlides).map(s => {
        if (s) {
          delete s.viewerSnapshotDataUrl;
          delete s.viewerGraphHotspots;
          delete s.viewerStickerHotspots;
          delete s.viewerSmartBounds;
        }
        return s;
      });

      const activeIdx = (this.isLessonPlaylistActive && typeof this.lessonPlaylistIndex === 'number')
        ? Math.max(0, Math.min(previewSlides.length - 1, this.lessonPlaylistIndex))
        : 0;

      const savedSlideUndoMap = new Map();
      if (this.isLessonPlaylistActive && Array.isArray(this.lessonPlaylistSlides)) {
        for (let i = 0; i < this.lessonPlaylistSlides.length; i++) {
          const sl = this.lessonPlaylistSlides[i];
          if (sl && sl.slideUid && (sl._runtimeUndoStack || sl._runtimeRedoStack)) {
            savedSlideUndoMap.set(sl.slideUid, {
              u: sl._runtimeUndoStack,
              r: sl._runtimeRedoStack
            });
          }
        }
      }
      this._localPreviewOriginalBackup = {
        isPlaylist: Boolean(this.isLessonPlaylistActive),
        index: activeIdx,
        slides: this._fastCloneSlideValue(rawSlides),
        liveUndoStack: Array.isArray(this.undoStack) ? [...this.undoStack] : [],
        liveRedoStack: Array.isArray(this.redoStack) ? [...this.redoStack] : [],
        savedSlideUndoMap,
        hasImportedThemeCtx: Boolean(this._hasImportedSlideThemeContext),
        themeKey: this.currentThemeKey || 'white_paper',
        boardPaperType: this.boardPaperType || 'blank',
        isMonochromeMode: Boolean(this.isMonochromeMode),
        inkColorPrefs: preViewerInkPrefs
      };

      this._localEditBackupBeforeFilteredPreview = null;
      const pkg = {
        id: 'preview_' + Date.now().toString(36),
        createdAt: Date.now(),
        _isLocalPreview: true,
        _isLocalDirectWorkspacePreview: true,
        _savedLocalInkColorPrefs: preViewerInkPrefs,
        promoBanner: this.getEffectiveSharePromoBanner(),
        exportScope: previewSlides.length > 1 ? 'all' : 'current',
        exportFilter: { includeProblem: true, includeGraph: true, includeInk: true, includeAudio: true },
        isPlaylist: Boolean(this.isLessonPlaylistActive) || previewSlides.length > 1,
        playlistSlides: previewSlides,
        currentIndex: activeIdx
      };

      await this.openSmartNoteViewer(pkg, true);
    }

    _getViewerTransparentSpacerGif() {
      return 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
    }

    _getSlideViewerImageSrc(slide) {
      if (!slide) return '';
      if ((slide._viewerPaperCanvas && slide._viewerPaperCanvas.width > 4) || slide._viewerPendingAsyncPaper) {
        return this._getViewerTransparentSpacerGif();
      }
      if (typeof slide._viewerBlobUrl === 'string' && slide._viewerBlobUrl) {
        return slide._viewerBlobUrl;
      }
      if (typeof slide._viewerPaperBlobUrl === 'string' && slide._viewerPaperBlobUrl) {
        return slide._viewerPaperBlobUrl;
      }
      if (typeof slide.viewerSnapshotDataUrl === 'string' && slide.viewerSnapshotDataUrl && slide.viewerSnapshotDataUrl !== '__SAME_AS_PDF_BOARD__') {
        return slide.viewerSnapshotDataUrl;
      }
      return '';
    }

    _setSlideViewerPaperCanvas(slide, paperCv) {
      if (!slide) return;
      if (slide._viewerPaperCanvas && slide._viewerPaperCanvas !== paperCv) {
        if (slide._viewerPaperCanvas._halfMipCanvas) {
          try { slide._viewerPaperCanvas._halfMipCanvas.width = 0; slide._viewerPaperCanvas._halfMipCanvas.height = 0; } catch (_) { }
          slide._viewerPaperCanvas._halfMipCanvas = null;
        }
        try { slide._viewerPaperCanvas.width = 0; slide._viewerPaperCanvas.height = 0; } catch (_) { }
      }
      const nextGen = (slide._viewerPaperGen || 0) + 1;
      try {
        Object.defineProperty(slide, '_viewerPaperCanvas', {
          value: paperCv || null,
          writable: true,
          configurable: true,
          enumerable: false
        });
        Object.defineProperty(slide, '_viewerPaperGen', {
          value: nextGen,
          writable: true,
          configurable: true,
          enumerable: false
        });
        Object.defineProperty(slide, '_viewerPendingAsyncPaper', {
          value: false,
          writable: true,
          configurable: true,
          enumerable: false
        });
      } catch (_) {
        slide._viewerPaperCanvas = paperCv || null;
        slide._viewerPaperGen = nextGen;
        slide._viewerPendingAsyncPaper = false;
      }
    }

    _getSmartViewerDprProfile(isNeighbor = false) {
      const rawDpr = (typeof window !== 'undefined' && Number(window.devicePixelRatio) > 0)
        ? Number(window.devicePixelRatio)
        : 1.0;
      const isTouchPad = this._isViewerTouchTabletOrMobile();
      const isMobile = (typeof window !== 'undefined') && (window.innerWidth <= 768 || window.innerHeight <= 500);
      const isIOS = (typeof this.isIOSOrIPad === 'function') && this.isIOSOrIPad();
      const useWebKitCap = Boolean(isIOS || isMobile || isTouchPad);
      const paintDpr = isNeighbor
        ? Math.min(2.0, Math.max(1.0, rawDpr))
        : Math.min(2.5, Math.max(1.0, rawDpr));
      const bakeDpr = rawDpr >= 1.75
        ? Math.min(2.5, rawDpr)
        : Math.min(3.0, rawDpr * 2.0);
      const maxSnapSide = useWebKitCap ? 2688 : 3840;
      const maxSnapArea = useWebKitCap ? 5400000 : 8500000;
      return { rawDpr, paintDpr, bakeDpr, useWebKitCap, maxSnapSide, maxSnapArea };
    }

    _resolveSlideViewerPaperBgColor(slide) {
      if (!slide || slide.isMonochromeMode || slide.pdfPageBoardData) return '#ffffff';
      if (slide.themeKey && this.canvasThemes && this.canvasThemes[slide.themeKey] && this.canvasThemes[slide.themeKey].bg) {
        return this.canvasThemes[slide.themeKey].bg;
      }
      return this._resolveSlideViewerIsLightTheme(slide) ? '#ffffff' : '#13151a';
    }

    _doesSlideViewerPaperNeedUpsize(slide, viewport = null, allowDownsize = false) {
      if (!slide || slide._viewerPendingAsyncPaper) return false;
      const srcCv = slide._viewerPaperCanvas;
      if (!srcCv || srcCv.width <= 4 || srcCv.height <= 4) return false;
      const hasLivePdfVec = Boolean(
        slide.pdfPageBoardData &&
        typeof this._hasLivePdfSourceForBoard === 'function' &&
        this._hasLivePdfSourceForBoard(slide.pdfPageBoardData)
      );
      if (!slide._viewerDynamicSnapGenerated && !hasLivePdfVec) return false;
      const sb = slide.viewerSmartBounds;
      const refW = Math.max(1, (sb && sb.width > 0 ? sb.width : 0) || slide.viewerSnapshotWidth || srcCv.width);
      const refH = Math.max(1, (sb && sb.height > 0 ? sb.height : 0) || slide.viewerSnapshotHeight || srcCv.height);
      const fit = this._calcSmartViewerFitSize(refW, refH, viewport, slide);
      const { rawDpr, bakeDpr, useWebKitCap, maxSnapSide, maxSnapArea } = this._getSmartViewerDprProfile(false);
      const isDirectLivePdf = Boolean(hasLivePdfVec && !slide._viewerDynamicSnapGenerated);
      const capSide = isDirectLivePdf ? (useWebKitCap ? 2688 : 3584) : maxSnapSide;
      const capArea = isDirectLivePdf ? (useWebKitCap ? 5600000 : 10800000) : maxSnapArea;
      const minBakeW = isDirectLivePdf ? 640 : 64;
      const desiredPxW = Math.max(minBakeW, Math.round(fit.displayW * bakeDpr));
      const rawScale = desiredPxW / Math.max(1, refW);
      const sideCapScale = capSide / Math.max(1, refW, refH);
      const areaCapScale = Math.sqrt(capArea / Math.max(1, refW * refH));
      const effScale = Math.min(rawScale, sideCapScale, areaCapScale);
      const expectedW = Math.max(minBakeW, Math.round(refW * effScale));
      if (srcCv._hitMaxCap && expectedW >= srcCv.width - 12) return false;
      if (isDirectLivePdf && srcCv._hitMinFloor && expectedW <= srcCv.width + 4) return false;
      if (allowDownsize) {
        return rawDpr >= 1.75
          ? (Math.abs(expectedW - srcCv.width) >= 4)
          : (expectedW > srcCv.width + 8 || expectedW < Math.round(srcCv.width * 0.72));
      }
      return expectedW > srcCv.width + (rawDpr >= 1.75 ? 4 : 8);
    }

    _scheduleActiveViewerSlideUpsizeIfNeeded(delayMs = 150) {
      if (this._viewerResizeRebakeTimer) {
        clearTimeout(this._viewerResizeRebakeTimer);
        this._viewerResizeRebakeTimer = null;
      }
      const runCheck = async () => {
        this._viewerResizeRebakeTimer = null;
        if (!this._isSmartNoteViewerOverlayOpen() || this.isStudentAudioVideoOnlyMode || this._isAudioReplayActive) return;
        if (typeof document !== 'undefined' && document.body && document.body.classList.contains('viewer-graph-touch-mode')) return;
        if (this._isSmartViewerBusyForBackgroundWork(100)) {
          this._viewerResizeRebakeTimer = setTimeout(runCheck, 160);
          return;
        }
        const slides = (this._viewerPkg && Array.isArray(this._viewerPkg.playlistSlides)) ? this._viewerPkg.playlistSlides : null;
        const curIdx = this._viewerSlideIdx || 0;
        const curSlide = slides ? slides[curIdx] : null;
        if (curSlide && this._doesSlideViewerPaperNeedUpsize(curSlide, null, true)) {
          await this._ensureSlideViewerSnapshot(curSlide, { forceRebake: true, skipDecodeWait: true });
          if (
            this._isSmartNoteViewerOverlayOpen() &&
            !this.isStudentAudioVideoOnlyMode &&
            !this._isAudioReplayActive &&
            (this._viewerSlideIdx || 0) === curIdx
          ) {
            this._syncSmartViewerThemeForSlide(curSlide);
            this._renderSmartViewerHotspots(curSlide, curIdx);
            this.fitSmartViewerStageToScreen(false, null, { preserveViewState: true });
          }
        }
        if (this._isSmartNoteViewerOverlayOpen() && !this.isStudentAudioVideoOnlyMode && !this._isAudioReplayActive) {
          this._prewarmNeighborSlideSnapshots(this._viewerSlideIdx || 0);
        }
      };
      this._viewerResizeRebakeTimer = setTimeout(runCheck, Math.max(60, Number(delayMs) || 150));
    }

    _paintViewerPaperCanvas(canvasEl, slide, targetCssW = 0, targetCssH = 0, isNeighbor = false) {
      if (!canvasEl) return;
      const srcCv = slide && slide._viewerPaperCanvas;
      if (!srcCv || srcCv.width <= 4 || srcCv.height <= 4) {
        if (canvasEl.width > 0 || canvasEl.height > 0) {
          try { canvasEl.width = 0; canvasEl.height = 0; } catch (_) { }
        }
        if (canvasEl.style.display !== 'none') canvasEl.style.display = 'none';
        canvasEl._renderedKey = '';
        return;
      }
      if (!slide._viewerRuntimeUid) {
        const uid = 'vsl_' + (++this._viewerSlideRuntimeSeq || (this._viewerSlideRuntimeSeq = 1));
        try {
          Object.defineProperty(slide, '_viewerRuntimeUid', { value: uid, writable: true, configurable: true, enumerable: false });
        } catch (_) {
          slide._viewerRuntimeUid = uid;
        }
      }
      // 🌟 [100% 배율 기기 맞춤 1:1 물리 픽셀 직결]:
      // 패드·Retina는 도화지(bakeDpr)와 표시 버퍼(paintDpr)가 1:1 일치하여 무보간 전사(세로 짝수 반올림 1~4px 오차 포함)되고,
      // 저배율 PC(1x/1.25x/1.5x)는 2x 슈퍼샘플링 도화지를 물리 픽셀 크기로 단 1회('high') 정밀 다운샘플링합니다!
      const { paintDpr: screenDpr } = this._getSmartViewerDprProfile(isNeighbor);
      const cssW = Math.max(2, Math.round(targetCssW || (this._viewerBaseW || 1000)));
      const cssH = Math.max(2, Math.round(targetCssH || (this._viewerBaseH || 1400)));
      const reqOutW = Math.max(2, Math.round(cssW * screenDpr));
      const reqOutH = Math.max(2, Math.round(cssH * screenDpr));
      const exactHeightTol = Math.ceil(2 * screenDpr);
      const isDirectPixelMatch = (srcCv.width === reqOutW && Math.abs(srcCv.height - reqOutH) <= exactHeightTol);
      const outW = isDirectPixelMatch ? reqOutW : Math.max(2, Math.min(srcCv.width, reqOutW));
      const outH = isDirectPixelMatch ? reqOutH : Math.max(2, Math.min(srcCv.height, reqOutH));
      const key = `${slide._viewerRuntimeUid}|${outW}x${outH}|${isDirectPixelMatch ? 'd1' : 'r1'}|${slide._viewerPaperGen || 1}`;
      if (canvasEl._renderedKey === key && canvasEl.width === outW && canvasEl.height === outH && canvasEl.style.display === 'block') {
        return;
      }
      canvasEl.width = outW;
      canvasEl.height = outH;
      canvasEl.style.display = 'block';
      canvasEl._renderedKey = key;
      const ctx = canvasEl.getContext('2d', { alpha: false }) || canvasEl.getContext('2d');
      if (ctx) {
        if (isDirectPixelMatch) {
          ctx.imageSmoothingEnabled = false;
          if (srcCv.height !== outH) {
            ctx.fillStyle = srcCv._bgFill || this._resolveSlideViewerPaperBgColor(slide);
            ctx.fillRect(0, 0, outW, outH);
          }
          ctx.drawImage(srcCv, 0, Math.round((outH - srcCv.height) * 0.5));
          return;
        }
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        let drawSrc = srcCv;
        if (outW < srcCv.width * 0.49) {
          if (!srcCv._halfMipCanvas || srcCv._halfMipCanvas.width <= 4) {
            try {
              const mip = document.createElement('canvas');
              mip.width = Math.max(2, Math.round(srcCv.width * 0.5));
              mip.height = Math.max(2, Math.round(srcCv.height * 0.5));
              const mCtx = mip.getContext('2d', { alpha: false }) || mip.getContext('2d');
              if (mCtx) {
                mCtx.imageSmoothingEnabled = true;
                mCtx.imageSmoothingQuality = 'high';
                mCtx.drawImage(srcCv, 0, 0, mip.width, mip.height);
                srcCv._halfMipCanvas = mip;
              }
            } catch (_) { }
          }
          if (srcCv._halfMipCanvas && srcCv._halfMipCanvas.width >= outW) {
            drawSrc = srcCv._halfMipCanvas;
          }
        }
        ctx.drawImage(drawSrc, 0, 0, outW, outH);
      }
    }

    _setSlideViewerBlobUrl(slide, blobUrl) {
      if (!slide) return;
      if (slide._viewerBlobUrl && slide._viewerBlobUrl !== blobUrl) {
        this._revokeSlideViewerBlobUrl(slide);
      }
      try {
        Object.defineProperty(slide, '_viewerBlobUrl', {
          value: blobUrl || '',
          writable: true,
          configurable: true,
          enumerable: false
        });
      } catch (_) {
        slide._viewerBlobUrl = blobUrl || '';
      }
    }

    _setSlideViewerPaperBlobUrl(slide, blobUrl) {
      if (!slide) return;
      if (slide._viewerPaperBlobUrl && slide._viewerPaperBlobUrl !== blobUrl) {
        this._revokeSlideViewerPaperBlobUrl(slide);
      }
      try {
        Object.defineProperty(slide, '_viewerPaperBlobUrl', {
          value: blobUrl || '',
          writable: true,
          configurable: true,
          enumerable: false
        });
      } catch (_) {
        slide._viewerPaperBlobUrl = blobUrl || '';
      }
    }

    _revokeSlideViewerPaperBlobUrl(slide) {
      if (!slide || !slide._viewerPaperBlobUrl) return;
      const oldBlobUrl = slide._viewerPaperBlobUrl;
      slide._viewerPaperBlobUrl = '';
      if (this._viewerPreloadedImages && this._viewerPreloadedImages.has(oldBlobUrl)) {
        const oldIm = this._viewerPreloadedImages.get(oldBlobUrl);
        this._viewerPreloadedImages.delete(oldBlobUrl);
        if (oldIm) {
          try { oldIm.onload = null; oldIm.onerror = null; oldIm.src = ''; } catch (_) { }
        }
      }
      if (typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function' && oldBlobUrl.startsWith('blob:')) {
        try { URL.revokeObjectURL(oldBlobUrl); } catch (_) { }
      }
    }

    _revokeSlideViewerBlobUrl(slide) {
      if (!slide) return;
      if (slide._viewerPaperCanvas) {
        if (slide._viewerPaperCanvas._halfMipCanvas) {
          try { slide._viewerPaperCanvas._halfMipCanvas.width = 0; slide._viewerPaperCanvas._halfMipCanvas.height = 0; } catch (_) { }
          slide._viewerPaperCanvas._halfMipCanvas = null;
        }
        try { slide._viewerPaperCanvas.width = 0; slide._viewerPaperCanvas.height = 0; } catch (_) { }
        slide._viewerPaperCanvas = null;
      }
      if (slide._viewerPendingAsyncPaper) {
        slide._viewerPendingAsyncPaper = false;
      }
      if (slide._viewerUsesVectorInk) {
        slide._viewerUsesVectorInk = false;
      }
      if (slide._viewerPaperBlobUrl) {
        this._revokeSlideViewerPaperBlobUrl(slide);
      }
      if (!slide._viewerBlobUrl) return;
      const oldBlobUrl = slide._viewerBlobUrl;
      slide._viewerBlobUrl = '';
      if (this._viewerPreloadedImages && this._viewerPreloadedImages.has(oldBlobUrl)) {
        const oldIm = this._viewerPreloadedImages.get(oldBlobUrl);
        this._viewerPreloadedImages.delete(oldBlobUrl);
        if (oldIm) {
          try { oldIm.onload = null; oldIm.onerror = null; oldIm.src = ''; } catch (_) { }
        }
      }
      if (typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function' && oldBlobUrl.startsWith('blob:')) {
        try { URL.revokeObjectURL(oldBlobUrl); } catch (_) { }
      }
    }

    _revokeAllViewerPkgBlobUrls(pkg) {
      if (!pkg || !Array.isArray(pkg.playlistSlides)) return;
      for (let i = 0; i < pkg.playlistSlides.length; i++) {
        this._revokeSlideViewerBlobUrl(pkg.playlistSlides[i]);
      }
    }

    async _canvasToViewerBlobUrl(canvas, quality = 0.86, destroyCanvas = true) {
      if (!canvas) return '';
      try {
        if (typeof canvas.toBlob === 'function' && typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
          const preferWebP = this._canEncodeCanvasWebP();
          const mime = preferWebP ? 'image/webp' : 'image/jpeg';
          const q = preferWebP ? quality : Math.min(0.85, Math.max(0.76, quality - 0.04));
          let blob = await new Promise((resolve) => {
            try {
              canvas.toBlob((b) => resolve(b || null), mime, q);
            } catch (_) {
              resolve(null);
            }
          });
          if (!blob && preferWebP) {
            blob = await new Promise((resolve) => {
              try {
                canvas.toBlob((b) => resolve(b || null), 'image/jpeg', 0.82);
              } catch (_) {
                resolve(null);
              }
            });
          }
          if (blob) {
            return URL.createObjectURL(blob);
          }
        }
        return this.encodeCanvasSmartWebP(canvas, quality, true);
      } finally {
        if (destroyCanvas !== false) {
          try { canvas.width = 1; canvas.height = 1; } catch (_) { }
        }
      }
    }

    _incViewerPdfPageInflight(docUid, pageNum) {
      const safePage = Number(pageNum) || 0;
      if (!docUid || !(safePage >= 1)) return '';
      const key = `${docUid}|${safePage}`;
      if (!(this._viewerPdfPageInflightCountMap instanceof Map)) {
        this._viewerPdfPageInflightCountMap = new Map();
      }
      this._viewerPdfPageInflightCountMap.set(key, (this._viewerPdfPageInflightCountMap.get(key) || 0) + 1);
      return key;
    }

    _decViewerPdfPageInflight(key) {
      if (!key || !(this._viewerPdfPageInflightCountMap instanceof Map)) return;
      const nextCnt = (this._viewerPdfPageInflightCountMap.get(key) || 1) - 1;
      if (nextCnt <= 0) this._viewerPdfPageInflightCountMap.delete(key);
      else this._viewerPdfPageInflightCountMap.set(key, nextCnt);
    }

    _cleanupViewerPdfPageIfIdle(page, docUid, pageNum) {
      if (!page || typeof page.cleanup !== 'function' || typeof this._canSafelyCleanupPdfPage !== 'function') return;
      const safePage = Number(pageNum) || 0;
      if (!(safePage >= 1)) return;
      if (docUid && this._viewerPdfPageInflightCountMap instanceof Map && (this._viewerPdfPageInflightCountMap.get(`${docUid}|${safePage}`) || 0) > 0) {
        return;
      }
      const bypassIdleEditorPin = Boolean(
        typeof this._isSmartNoteViewerOverlayOpen === 'function' &&
        this._isSmartNoteViewerOverlayOpen() &&
        !this.isStudentAudioVideoOnlyMode &&
        !this._isAudioReplayActive &&
        !this._pdfBoardHiResTileRenderTask &&
        !(this.pdfPageBoardData && this.pdfPageBoardData._loadingPromise)
      );
      let canClean = false;
      if (bypassIdleEditorPin) {
        const savedPbd = this.pdfPageBoardData;
        const savedSusp = this._suspendedPdfBoardState;
        try {
          this.pdfPageBoardData = null;
          this._suspendedPdfBoardState = null;
          canClean = this._canSafelyCleanupPdfPage(docUid, safePage);
        } finally {
          this.pdfPageBoardData = savedPbd;
          this._suspendedPdfBoardState = savedSusp;
        }
      } else {
        canClean = this._canSafelyCleanupPdfPage(docUid, safePage);
      }
      if (canClean) {
        try { page.cleanup(); } catch (_) { }
      }
    }

    _deserializeSlideForViewerTask(slide) {
      const prevCapFlag = this._isCapturingExportSnapshots;
      this._isCapturingExportSnapshots = true;
      try {
        this.deserializeFullSlideState(slide);
      } finally {
        this._isCapturingExportSnapshots = prevCapFlag;
      }
    }

    _setSlideViewerBakedStageMeta(slide, stageW, stageH) {
      if (!slide || !(stageW >= 320) || !(stageH >= 240)) return;
      const w = Math.round(stageW);
      const h = Math.round(stageH);
      try {
        Object.defineProperty(slide, '_viewerBakedStageW', { value: w, writable: true, configurable: true, enumerable: false });
        Object.defineProperty(slide, '_viewerBakedStageH', { value: h, writable: true, configurable: true, enumerable: false });
      } catch (_) {
        slide._viewerBakedStageW = w;
        slide._viewerBakedStageH = h;
      }
    }

    _resolveSlideViewerTargetStageSize(slide) {
      const liveW = Math.max(320, Math.round(
        (this.canvas && parseFloat(this.canvas.style.width)) ||
        this.screenWidth ||
        (typeof window !== 'undefined' && window.innerWidth) ||
        1280
      ));
      const liveH = Math.max(240, Math.round(
        (this.canvas && parseFloat(this.canvas.style.height)) ||
        this.screenHeight ||
        (typeof window !== 'undefined' && window.innerHeight) ||
        720
      ));
      if (slide && slide._viewerBakedStageW >= 320 && slide._viewerBakedStageH >= 240) {
        return { w: Math.round(slide._viewerBakedStageW), h: Math.round(slide._viewerBakedStageH) };
      }
      if (this._restoredAuthorStageW >= 800 && this._restoredAuthorStageH >= 500) {
        return { w: Math.round(this._restoredAuthorStageW), h: Math.round(this._restoredAuthorStageH) };
      }
      return { w: liveW, h: liveH };
    }

    _applyViewerLogicalStageSizeAndSyncCards(stageW, stageH) {
      this.screenWidth = stageW;
      this.screenHeight = stageH;
      if (typeof this.updateProblemCardPosition === 'function') {
        this.updateProblemCardPosition();
      }
      if (typeof this.syncProblemCardRectFromWidget === 'function') {
        this.syncProblemCardRectFromWidget();
      }
      if (typeof this.syncGraphCardRectFromWidget === 'function') {
        this.syncGraphCardRectFromWidget();
      }
    }

    _restoreEditorLogicalStageSizeAfterViewerTask(fallbackSw, fallbackSh) {
      const realW = (this.canvas && Math.round(parseFloat(this.canvas.style.width))) || fallbackSw;
      const realH = (this.canvas && Math.round(parseFloat(this.canvas.style.height))) || fallbackSh;
      if (realW > 0) this.screenWidth = realW;
      if (realH > 0) this.screenHeight = realH;
      if (this.isGraphCovered && this.pdfPageBoardData && typeof this.updateProblemCardPosition === 'function') {
        this.updateProblemCardPosition();
      }
    }

    async _renderLivePdfBoardToViewerPaperCanvas(pbd, slide = null) {
      if (!pbd || !pbd.pdfDocUid) return null;
      const srcPageNum = pbd.pdfSourcePageNum || pbd.pageNum || 1;
      const aspect = pbd.aspect || ((pbd.mathW > 0 && pbd.mathH > 0) ? (pbd.mathH / pbd.mathW) : 1.414);
      const estW = Math.max(200, pbd.pixelW || 2400);
      const estH = Math.max(200, pbd.pixelH || Math.round(estW * aspect));
      const fit = this._calcSmartViewerFitSize(estW, estH, null, slide || { pdfPageBoardData: pbd });
      const { bakeDpr, useWebKitCap } = this._getSmartViewerDprProfile(false);
      const desiredPxW = Math.max(640, Math.round(fit.displayW * bakeDpr));
      const maxSidePx = useWebKitCap ? 2688 : 3584;
      const maxAreaPx = useWebKitCap ? 5600000 : 10800000;
      const isTouchPad = this._isViewerTouchTabletOrMobile();

      if (!isTouchPad && typeof this._getPdfPageCanvasFromCache === 'function') {
        const cachedCv = this._getPdfPageCanvasFromCache(pbd.pageNum, '', pbd.pdfDocUid, srcPageNum);
        if (cachedCv && !cachedCv._evicted && cachedCv.width > 4 && Math.abs(cachedCv.width - desiredPxW) <= 12) {
          if (typeof this._syncPdfBoardResolvedAspectIfNeeded === 'function') {
            this._syncPdfBoardResolvedAspectIfNeeded(pbd, cachedCv);
          }
          const copyCv = document.createElement('canvas');
          copyCv.width = cachedCv.width;
          copyCv.height = cachedCv.height;
          const cCtx = copyCv.getContext('2d', { alpha: false }) || copyCv.getContext('2d');
          if (cCtx) cCtx.drawImage(cachedCv, 0, 0);
          copyCv._bgFill = '#ffffff';
          copyCv._hitMaxCap = false;
          pbd.pixelW = copyCv.width;
          pbd.pixelH = copyCv.height;
          return copyCv;
        }
      }
      if (typeof this._getOrWaitLivePdfDocForUid !== 'function') {
        return null;
      }
      const liveDoc = await this._getOrWaitLivePdfDocForUid(pbd.pdfDocUid);
      if (!liveDoc || typeof liveDoc.getPage !== 'function') return null;

      const safePage = Math.max(1, Math.min(liveDoc.numPages || 1, Number(srcPageNum) || 1));
      const docUid = liveDoc._graphlyDocUid || pbd.pdfDocUid || '';
      const inflightKey = this._incViewerPdfPageInflight(docUid, safePage);
      let page = null;
      try {
        page = await liveDoc.getPage(safePage);
        const baseVp = page.getViewport({ scale: 1.0 });
        let effDesiredPxW = desiredPxW;
        if ((pbd.pendingAspectSync || pbd._pendingAspectSync) && baseVp.width > 0 && baseVp.height > 0) {
          delete pbd.pendingAspectSync;
          delete pbd._pendingAspectSync;
          const realAspect = baseVp.height / baseVp.width;
          if (realAspect > 0 && Math.abs(realAspect - (pbd.aspect || realAspect)) > 0.008 && pbd.mathW > 0) {
            const prevTop = (pbd.centerY || 0) + (pbd.mathH || 0) / 2;
            const nextMathH = pbd.mathW * realAspect;
            pbd.aspect = realAspect;
            pbd.mathH = nextMathH;
            pbd.centerY = prevTop - nextMathH / 2;
          } else if (realAspect > 0) {
            pbd.aspect = realAspect;
          }
          const resolvedEstW = Math.max(200, pbd.pixelW || 2400);
          const resolvedEstH = Math.max(200, Math.round(resolvedEstW * realAspect));
          const resolvedFit = this._calcSmartViewerFitSize(resolvedEstW, resolvedEstH, null, slide || { pdfPageBoardData: pbd });
          effDesiredPxW = Math.max(640, Math.round(resolvedFit.displayW * bakeDpr));
        }
        const rawScale = Math.max(1.0, Math.min(5.2, effDesiredPxW / Math.max(1, baseVp.width)));
        const maxSideScale = maxSidePx / Math.max(1, baseVp.width, baseVp.height);
        const maxAreaScale = Math.sqrt(maxAreaPx / Math.max(1, baseVp.width * baseVp.height));
        const capScale = Math.min(maxSideScale, maxAreaScale);
        const hitCap = (rawScale > capScale * 1.01) || (rawScale >= 5.15);
        const renderScale = Math.max(1.0, Math.min(rawScale, capScale));
        const vp = page.getViewport({ scale: renderScale });
        const offC = document.createElement('canvas');
        offC.width = Math.max(2, Math.round(vp.width));
        offC.height = Math.max(2, Math.round(vp.height));
        const ctx = offC.getContext('2d', { alpha: false }) || offC.getContext('2d');
        if (ctx) {
          ctx.imageSmoothingEnabled = true;
          ctx.imageSmoothingQuality = 'high';
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, offC.width, offC.height);
          await page.render({ canvasContext: ctx, viewport: vp }).promise;
        }
        offC._bgFill = '#ffffff';
        offC._hitMaxCap = Boolean(hitCap);
        offC._hitMinFloor = Boolean(effDesiredPxW < offC.width - 2);
        pbd.pixelW = offC.width;
        pbd.pixelH = offC.height;
        return offC;
      } finally {
        this._decViewerPdfPageInflight(inflightKey);
        this._cleanupViewerPdfPageIfIdle(page, docUid, safePage);
      }
    }

    async _dataUrlToViewerBlobUrl(dataUrl) {
      if (!dataUrl || typeof dataUrl !== 'string') return '';
      if (dataUrl.startsWith('blob:')) return dataUrl;
      if (!dataUrl.startsWith('data:') || typeof fetch !== 'function' || typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') {
        return dataUrl;
      }
      try {
        const res = await fetch(dataUrl);
        const blob = await res.blob();
        if (blob && blob.size > 0) {
          return URL.createObjectURL(blob);
        }
      } catch (_) { }
      return dataUrl;
    }

    _canBakeAnnotatedPdfBoardDirect(slide, effFilter = null) {
      if (!slide || !slide.pdfPageBoardData) {
        return false;
      }
      const pbd = slide.pdfPageBoardData;
      const hasPaperSrc = Boolean(
        (typeof pbd.dataUrl === 'string' && pbd.dataUrl) ||
        (typeof this._hasLivePdfSourceForBoard === 'function' && this._hasLivePdfSourceForBoard(pbd))
      );
      if (!hasPaperSrc) return false;
      if (!(pbd.mathW > 0 && pbd.mathH > 0)) return false;
      if (effFilter && effFilter.includeProblem === false) return false;
      if (slide.isGraphCovered === false) return false;
      if (slide.primaryProblemCard || (Array.isArray(slide.extraProblems) && slide.extraProblems.length > 0)) {
        return false;
      }
      const incGraph = !effFilter || effFilter.includeGraph !== false;
      if (incGraph && (slide.primaryGraphCard || (Array.isArray(slide.extraGraphs) && slide.extraGraphs.length > 0))) {
        return false;
      }
      if (!slide.historyJson) return true;
      try {
        const hObj = typeof slide.historyJson === 'string' ? JSON.parse(slide.historyJson) : slide.historyJson;
        if (!hObj) return true;
        if (Array.isArray(hObj.textLabels) && hObj.textLabels.length > 0) return false;
        if (Array.isArray(hObj.boardStickers) && hObj.boardStickers.length > 0) return false;
        if (Array.isArray(hObj.inkStrokes)) {
          for (let i = 0; i < hObj.inkStrokes.length; i++) {
            const st = hObj.inkStrokes[i];
            if (st && (st.isGraphStamp || st.isProblemStamp)) return false;
          }
        }
        return true;
      } catch (_) {
        return false;
      }
    }

    _isViewerTouchTabletOrMobile() {
      const ua = (typeof navigator !== 'undefined' && navigator.userAgent) ? navigator.userAgent : '';
      const hasMultiTouch = (typeof navigator !== 'undefined' && (navigator.maxTouchPoints || 0) > 1);
      if (/Android|iPhone|iPad|iPod/i.test(ua)) return true;
      if (/Macintosh/i.test(ua) && hasMultiTouch) return true;
      if (typeof window !== 'undefined' && (window.innerWidth <= 820 || window.innerHeight <= 500)) return true;
      return false;
    }

    _getViewerSlideSplitPdfStrokes(slide) {
      if (!slide || !slide.pdfPageBoardData) return { hObj: null, pdfStrokes: [] };
      const effFilter = (this._viewerPkg && this._viewerPkg.exportFilter) || null;
      const incInk = !effFilter || effFilter.includeInk !== false;
      if (!incInk || !slide.historyJson) {
        return { hObj: null, pdfStrokes: [] };
      }
      const cacheKey = incInk ? 'ink1' : 'ink0';
      if (slide._viewerSplitInkCache && slide._viewerSplitInkCache.key === cacheKey) {
        return slide._viewerSplitInkCache;
      }
      let hObj = null;
      try {
        hObj = typeof slide.historyJson === 'string' ? JSON.parse(slide.historyJson) : slide.historyJson;
      } catch (_) {
        hObj = null;
      }
      const rawStrokes = (hObj && Array.isArray(hObj.inkStrokes)) ? hObj.inkStrokes : [];
      const pdfStrokes = rawStrokes.filter(s => s && s.onPdfBoard && ((Array.isArray(s.points) && s.points.length > 0) || s.shape));
      const cached = { key: cacheKey, hObj, pdfStrokes };
      try {
        Object.defineProperty(slide, '_viewerSplitInkCache', {
          value: cached,
          writable: true,
          configurable: true,
          enumerable: false
        });
      } catch (_) { }
      return cached;
    }

    // 🚀 [무합성·무재압축 0.0ms 원본 2,800px PDF 종이 + 순수 벡터 필기 분리 준비]:
    // 배경 PDF 이미지를 캔버스에 다시 그리거나 toBlob JPEG 재압축하지 않고(화질 손실 0% · 인코딩 지연 0ms),
    // 원본 2,800px 바이트 그대로 Blob URL로 매핑한 뒤 필기만 상위 투명 벡터 캔버스에 실시간 렌더링합니다!
    async _prepareAnnotatedPdfBoardSlideSplit(slide, effFilter = null, options = null) {
      const isPrewarm = Boolean(options && options.isPrewarm);
      if (isPrewarm && this._isSmartViewerBusyForBackgroundWork(160)) {
        return 'ABORTED_BUSY';
      }
      const pbd = slide && slide.pdfPageBoardData;
      if (!pbd) return false;

      let paperBlobUrl = '';
      let paperCanvas = null;
      if (typeof pbd.dataUrl === 'string' && pbd.dataUrl) {
        paperBlobUrl = await this._dataUrlToViewerBlobUrl(pbd.dataUrl);
        if (!paperBlobUrl) return false;
      } else if (typeof this._hasLivePdfSourceForBoard === 'function' && this._hasLivePdfSourceForBoard(pbd)) {
        paperCanvas = await this._renderLivePdfBoardToViewerPaperCanvas(pbd, slide);
        if (!paperCanvas) return false;
      } else {
        return false;
      }

      const { pdfStrokes } = this._getViewerSlideSplitPdfStrokes(slide);
      const aspect = pbd.aspect || ((pbd.mathW > 0 && pbd.mathH > 0) ? (pbd.mathH / pbd.mathW) : 1.414);
      const nativeW = paperCanvas
        ? paperCanvas.width
        : Math.max(
            pbd.pixelW || 0,
            (pbd.canvas && !pbd.canvas._evicted && pbd.canvas.width > 4 ? pbd.canvas.width : 2800)
          );
      const nativeH = paperCanvas
        ? paperCanvas.height
        : ((pbd.pixelW && pbd.pixelH && pbd.pixelW === nativeW)
            ? pbd.pixelH
            : Math.round(nativeW * aspect));

      try {
        Object.defineProperty(slide, '_viewerUsesVectorInk', {
          value: Boolean(pdfStrokes && pdfStrokes.length > 0),
          writable: true,
          configurable: true,
          enumerable: false
        });
      } catch (_) {
        slide._viewerUsesVectorInk = Boolean(pdfStrokes && pdfStrokes.length > 0);
      }

      if (paperCanvas) {
        this._setSlideViewerPaperCanvas(slide, paperCanvas);
      } else if (pdfStrokes && pdfStrokes.length > 0) {
        // 필기가 있는 슬라이드는 PDF 내보내기(downloadViewerSlidesAsSinglePdf) 시 무필기 이미지로 오인되지 않도록 _viewerPaperBlobUrl 슬롯에 분리 저장
        this._setSlideViewerPaperBlobUrl(slide, paperBlobUrl);
      } else {
        this._setSlideViewerBlobUrl(slide, paperBlobUrl);
      }

      slide.viewerSnapshotWidth = nativeW;
      slide.viewerSnapshotHeight = nativeH;
      slide.viewerGraphHotspots = [];
      slide.viewerStickerHotspots = [];
      slide._viewerIsLightTheme = this._resolveSlideViewerIsLightTheme(slide);
      slide._viewerHiResRendered = true;
      return true;
    }

    _isStrokeInViewerBox(st, minX, maxX, minY, maxY) {
      if (!st) return false;
      if (st.shape || st.isGraphStamp || st.isProblemStamp || !Array.isArray(st.points) || st.points.length === 0) {
        return true;
      }
      let bb = st._vPtsBB;
      if (!bb || bb.n !== st.points.length) {
        let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
        const pts = st.points;
        for (let i = 0; i < pts.length; i++) {
          const p = pts[i];
          if (!p) continue;
          if (p.x < x0) x0 = p.x;
          if (p.x > x1) x1 = p.x;
          if (p.y < y0) y0 = p.y;
          if (p.y > y1) y1 = p.y;
        }
        bb = { minX: x0, maxX: x1, minY: y0, maxY: y1, n: pts.length };
        try {
          Object.defineProperty(st, '_vPtsBB', { value: bb, writable: true, configurable: true, enumerable: false });
        } catch (_) {
          st._vPtsBB = bb;
        }
      }
      return !(bb.maxX < minX || bb.minX > maxX || bb.maxY < minY || bb.minY > maxY);
    }

    _renderViewerPdfInkCanvas(canvasEl, slide, targetCssW, targetCssH, isNeighbor = false, onlyIfUncovered = false) {
      if (!canvasEl) return;
      if (!slide || !slide._viewerUsesVectorInk || !slide.pdfPageBoardData) {
        if (canvasEl.width > 0 || canvasEl.height > 0) {
          try { canvasEl.width = 0; canvasEl.height = 0; } catch (_) { }
        }
        if (canvasEl.style.display !== 'none') canvasEl.style.display = 'none';
        canvasEl._renderedKey = '';
        return;
      }

      const { hObj, pdfStrokes } = this._getViewerSlideSplitPdfStrokes(slide);
      if (!pdfStrokes || pdfStrokes.length === 0) {
        if (canvasEl.width > 0 || canvasEl.height > 0) {
          try { canvasEl.width = 0; canvasEl.height = 0; } catch (_) { }
        }
        if (canvasEl.style.display !== 'none') canvasEl.style.display = 'none';
        canvasEl._renderedKey = '';
        return;
      }

      if (!slide._viewerRuntimeUid) {
        const uid = 'vsl_' + (++this._viewerSlideRuntimeSeq || (this._viewerSlideRuntimeSeq = 1));
        try {
          Object.defineProperty(slide, '_viewerRuntimeUid', { value: uid, writable: true, configurable: true, enumerable: false });
        } catch (_) {
          slide._viewerRuntimeUid = uid;
        }
      }

      const isTouchPad = this._isViewerTouchTabletOrMobile();
      const dpr = isNeighbor ? Math.min(2.0, this.getCanvasDpr()) : this.getCanvasDpr();
      const fullCssW = Math.max(2, Math.round(targetCssW || 1000));
      const fullCssH = Math.max(2, Math.round(targetCssH || 1400));
      const fullW = Math.max(2, Math.round(fullCssW * dpr));
      const fullH = Math.max(2, Math.round(fullCssH * dpr));
      const maxSide = isNeighbor ? 2400 : 3360;
      const maxArea = isNeighbor ? 3400000 : 7800000;
      const rawSideScale = Math.min(1.0, maxSide / Math.max(1, fullW, fullH));
      const rawAreaScale = Math.min(1.0, Math.sqrt(maxArea / Math.max(1, fullW * fullH)));
      const fullCapScale = Math.min(rawSideScale, rawAreaScale);

      // 🌟 [230%~350% 초고배율 고정 크기 벡터 필기 타일링 & 패닝 중 GPU 버퍼 재할당 0회 보장]:
      // 1) 타일 치수(fixedW x fixedH)를 뷰포트 기준으로 고정하여 페이지 상·중·하 어디로 이동해도 canvas.width/height 재할당을 0회로 차단!
      // 2) 패닝 도중(onlyIfUncovered) 기존 오버스캔 타일이 현재 화면을 아직 덮고 있으면 0.000ms 즉시 리턴!
      let tileL = 0;
      let tileT = 0;
      let tileCssW = fullCssW;
      let tileCssH = fullCssH;
      let effDpr = dpr;
      const curViewerZoom = this._viewerZoom || 1.0;
      const useSubTile = Boolean(!isNeighbor && curViewerZoom > 1.05 && fullCapScale < 0.98);

      if (useSubTile) {
        const vpM = this._getSmartViewerViewportMetrics();
        const px = Math.round(this._viewerPanX || 0);
        const py = Math.round(this._viewerPanY || 0);
        const stLeft = (vpM.rawW * 0.5 + px) - fullCssW * 0.5;
        const stTop = (vpM.rawH * 0.5 + py) - fullCssH * 0.5;
        const visL = Math.max(0, -stLeft);
        const visT = Math.max(0, -stTop);
        const visR = Math.min(fullCssW, vpM.rawW - stLeft);
        const visB = Math.min(fullCssH, vpM.rawH - stTop);

        if (
          onlyIfUncovered &&
          canvasEl.style.display === 'block' &&
          canvasEl._renderedSlideUid === slide._viewerRuntimeUid &&
          canvasEl._renderedFullW === fullCssW &&
          canvasEl._renderedFullH === fullCssH &&
          typeof canvasEl._tileL === 'number'
        ) {
          const curL = canvasEl._tileL;
          const curT = canvasEl._tileT;
          const curR = curL + (canvasEl._tileCssW || 0);
          const curB = curT + (canvasEl._tileCssH || 0);
          if (curL <= visL + 1 && curT <= visT + 1 && curR >= visR - 1 && curB >= visB - 1) {
            return;
          }
        }

        const pad = isTouchPad ? 224 : 320;
        const qStep = 256;
        const fixedW = Math.min(fullCssW, Math.max(2, Math.ceil((vpM.rawW + pad * 2) / qStep) * qStep));
        const fixedH = Math.min(fullCssH, Math.max(2, Math.ceil((vpM.rawH + pad * 2) / qStep) * qStep));
        const midX = (visL + visR) * 0.5;
        const midY = (visT + visB) * 0.5;
        const rawL = Math.round((midX - fixedW * 0.5) / qStep) * qStep;
        const rawT = Math.round((midY - fixedH * 0.5) / qStep) * qStep;
        tileL = Math.max(0, Math.min(Math.max(0, fullCssW - fixedW), rawL));
        tileT = Math.max(0, Math.min(Math.max(0, fullCssH - fixedH), rawT));
        tileCssW = fixedW;
        tileCssH = fixedH;
        const tSide = maxSide / Math.max(1, tileCssW * dpr, tileCssH * dpr);
        const tArea = Math.sqrt(maxArea / Math.max(1, (tileCssW * dpr) * (tileCssH * dpr)));
        effDpr = dpr * Math.min(1.0, tSide, tArea);
      } else {
        if (
          onlyIfUncovered &&
          canvasEl.style.display === 'block' &&
          canvasEl._renderedSlideUid === slide._viewerRuntimeUid &&
          canvasEl._renderedFullW === fullCssW &&
          canvasEl._renderedFullH === fullCssH
        ) {
          return;
        }
        effDpr = dpr * fullCapScale;
      }

      const pxW = Math.max(2, Math.round(tileCssW * effDpr));
      const pxH = Math.max(2, Math.round(tileCssH * effDpr));

      const effFilter = (this._viewerPkg && this._viewerPkg.exportFilter) || null;
      const renderKey = `${slide._viewerRuntimeUid}|${fullCssW}x${fullCssH}|${tileL},${tileT},${pxW}x${pxH}|${pdfStrokes.length}|${Boolean(effFilter && effFilter.includeInk === false)}`;
      if (canvasEl._renderedKey === renderKey && canvasEl.width === pxW && canvasEl.height === pxH && canvasEl.style.display === 'block') {
        return;
      }

      if (canvasEl.width !== pxW || canvasEl.height !== pxH) {
        canvasEl.width = pxW;
        canvasEl.height = pxH;
      }
      canvasEl.style.left = `${tileL}px`;
      canvasEl.style.top = `${tileT}px`;
      canvasEl.style.width = `${tileCssW}px`;
      canvasEl.style.height = `${tileCssH}px`;
      canvasEl.style.display = 'block';
      canvasEl._renderedKey = renderKey;
      canvasEl._renderedSlideUid = slide._viewerRuntimeUid;
      canvasEl._renderedFullW = fullCssW;
      canvasEl._renderedFullH = fullCssH;
      canvasEl._tileL = tileL;
      canvasEl._tileT = tileT;
      canvasEl._tileCssW = tileCssW;
      canvasEl._tileCssH = tileCssH;
      const ctx = canvasEl.getContext('2d');
      if (!ctx) return;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, pxW, pxH);

      const pbd = slide.pdfPageBoardData;
      const shRef = (hObj && typeof hObj.authorStageH === 'number' && hObj.authorStageH >= 400)
        ? hObj.authorStageH
        : (this.screenHeight || 900);
      const z0 = (hObj && typeof hObj.zoomLevel === 'number' && hObj.zoomLevel > 0) ? hObj.zoomLevel : 1.0;
      const ySpan0 = (hObj && typeof hObj.ySpan === 'number' && hObj.ySpan > 0) ? hObj.ySpan : (pbd.baseYSpan || 8.4);
      const unitScale = (shRef / 2) / Math.max(0.05, ySpan0 / z0);
      const sw = Math.max(10, pbd.mathW * unitScale);
      const sh = Math.max(10, pbd.mathH * unitScale);
      const stageToMathPx = fullCssW / sw;
      const effScale = stageToMathPx * effDpr;

      const saved = {
        sw: this.screenWidth,
        sh: this.screenHeight,
        panX: this.panX,
        panY: this.panY,
        xSpan: this.xSpan,
        ySpan: this.ySpan,
        zoomLevel: this.zoomLevel,
        lockAspect: this.lockAspect,
        isMono: this.isMonochromeMode,
        themeKey: this.currentThemeKey,
        activeFilter: this._activeExportFilter
      };
      try {
        this.screenWidth = sw;
        this.screenHeight = sh;
        this.panX = -(pbd.centerX || 0) * unitScale;
        this.panY = (pbd.centerY || 0) * unitScale;
        this.ySpan = (sh / 2) / unitScale * z0;
        this.zoomLevel = z0;
        this.lockAspect = true;
        this.isMonochromeMode = Boolean(slide.isMonochromeMode);
        this.currentThemeKey = slide.themeKey || 'white_paper';
        this._activeExportFilter = effFilter || { includeProblem: true, includeGraph: true, includeInk: true };

        let cullMinX = -Infinity, cullMaxX = Infinity, cullMinY = -Infinity, cullMaxY = Infinity;
        const doCull = Boolean(useSubTile && (tileCssW < fullCssW - 2 || tileCssH < fullCssH - 2));
        if (doCull) {
          const mTL = this.screenToMath(tileL / stageToMathPx, tileT / stageToMathPx);
          const mBR = this.screenToMath((tileL + tileCssW) / stageToMathPx, (tileT + tileCssH) / stageToMathPx);
          const padM = Math.max(0.8, 72 / Math.max(1, unitScale));
          cullMinX = Math.min(mTL.x, mBR.x) - padM;
          cullMaxX = Math.max(mTL.x, mBR.x) + padM;
          cullMinY = Math.min(mTL.y, mBR.y) - padM;
          cullMaxY = Math.max(mTL.y, mBR.y) + padM;
        }

        ctx.save();
        if (tileL !== 0 || tileT !== 0) {
          ctx.translate(-tileL * effDpr, -tileT * effDpr);
        }
        ctx.scale(effScale, effScale);
        for (let i = 0; i < pdfStrokes.length; i++) {
          const st = pdfStrokes[i];
          if (!st || !st.isHighlighter) continue;
          if (doCull && !this._isStrokeInViewerBox(st, cullMinX, cullMaxX, cullMinY, cullMaxY)) continue;
          this.renderSingleStroke(ctx, st, null, false);
        }
        for (let i = 0; i < pdfStrokes.length; i++) {
          const st = pdfStrokes[i];
          if (!st || st.isHighlighter) continue;
          if (doCull && !this._isStrokeInViewerBox(st, cullMinX, cullMaxX, cullMinY, cullMaxY)) continue;
          this.renderSingleStroke(ctx, st, null, false);
        }
        ctx.restore();
      } finally {
        this.screenWidth = saved.sw;
        this.screenHeight = saved.sh;
        this.panX = saved.panX;
        this.panY = saved.panY;
        this.xSpan = saved.xSpan;
        this.ySpan = saved.ySpan;
        this.zoomLevel = saved.zoomLevel;
        this.lockAspect = saved.lockAspect;
        this.isMonochromeMode = saved.isMono;
        this.currentThemeKey = saved.themeKey;
        this._activeExportFilter = saved.activeFilter;
      }
    }

    _clearSmartViewerPdfHiResTile(releaseBuffer = false) {
      if (this._viewerPanSettleTimer) {
        clearTimeout(this._viewerPanSettleTimer);
        this._viewerPanSettleTimer = null;
      }
      if (this._viewerPdfHiResTileTimer) {
        clearTimeout(this._viewerPdfHiResTileTimer);
        this._viewerPdfHiResTileTimer = null;
      }
      if (this._viewerPdfHiResRenderTask && typeof this._viewerPdfHiResRenderTask.cancel === 'function') {
        try { this._viewerPdfHiResRenderTask.cancel(); } catch (_) { }
      }
      this._viewerPdfHiResRenderTask = null;
      this._viewerPdfHiResInFlightKey = null;
      const hiResCv = (typeof document !== 'undefined') ? document.getElementById('smartNoteViewerPdfHiResCanvas') : null;
      if (hiResCv && releaseBuffer) {
        hiResCv._tileKey = '';
        hiResCv._renderedStageW = 0;
        hiResCv._renderedStageH = 0;
        hiResCv.style.display = 'none';
        try { hiResCv.width = 0; hiResCv.height = 0; } catch (_) { }
      }
    }

    async _prepareViewerPdfCropVectorOverrides(opts = null) {
      const cleanupList = [];
      const usedPages = [];
      const cleanupCanvasesOnly = () => {
        for (let i = 0; i < cleanupList.length; i++) {
          const item = cleanupList[i];
          if (!item) continue;
          if (item.el && item.el._exportHiResCropCanvas === item.cv) {
            item.el._exportHiResCropCanvas = null;
          }
          if (item.stroke && item.stroke._exportHiResStampCanvas === item.cv) {
            item.stroke._exportHiResStampCanvas = null;
          }
          if (item.cv) {
            try { item.cv.width = 0; item.cv.height = 0; } catch (_) { }
          }
        }
        cleanupList.length = 0;
      };
      const cleanup = () => {
        cleanupCanvasesOnly();
        for (let i = 0; i < usedPages.length; i++) {
          const up = usedPages[i];
          if (up && up.page) {
            this._cleanupViewerPdfPageIfIdle(up.page, up.docUid, up.pageNum);
          }
        }
        usedPages.length = 0;
      };

      if (!opts || typeof document === 'undefined' || typeof this._getOrWaitLivePdfDocForUid !== 'function') {
        return cleanup;
      }
      const activeFilter = opts.activeFilter || this.exportFilter || { includeProblem: true, includeGraph: true, includeInk: true };
      if (activeFilter.includeProblem === false) return cleanup;

      const isCancelled = typeof opts.isCancelled === 'function' ? opts.isCancelled : () => false;
      const isTouchPad = typeof this._isViewerTouchTabletOrMobile === 'function' && this._isViewerTouchTabletOrMobile();
      const maxSideCap = opts.maxSideCap || (isTouchPad ? 2560 : 3200);
      const maxAreaCap = opts.maxAreaCap || (isTouchPad ? 4800000 : 7200000);
      const cropX = Number(opts.cropX) || 0;
      const cropY = Number(opts.cropY) || 0;
      const vecScaleX = Math.max(0.5, Number(opts.vecScaleX) || 2.4);
      const vecScaleY = Math.max(0.5, Number(opts.vecScaleY) || vecScaleX);
      const visRect = opts.visRect || null; // { l, t, r, b } in cropped logical coords
      const cameraAlreadyShifted = Boolean(opts.cameraAlreadyShifted);
      const cRect = this.canvas ? this.canvas.getBoundingClientRect() : { left: 0, top: 0 };

      const targets = [];
      const pWidget = document.getElementById('problemCardWidget');
      if (pWidget && pWidget.style.display !== 'none' && !pWidget.classList.contains('minimized') && this.problemCardData && this.problemCardData.pdfCropRef) {
        const bodyEl = pWidget.querySelector('.problem-card-body');
        if (bodyEl) {
          const bRect = bodyEl.getBoundingClientRect();
          if (bRect.width > 8 && bRect.height > 8) {
            targets.push({
              kind: 'card',
              el: pWidget,
              ref: this.problemCardData.pdfCropRef,
              bx: bRect.left - cRect.left - cropX,
              by: bRect.top - cRect.top - cropY,
              bw: bRect.width,
              bh: bRect.height
            });
          }
        }
      }
      if (Array.isArray(this.extraProblemCards)) {
        for (let i = 0; i < this.extraProblemCards.length; i++) {
          const ec = this.extraProblemCards[i];
          const ref = ec && (ec.pdfCropRef || (ec.el && ec.el._pdfCropRef));
          if (!ec || !ec.el || !ref || ec.el.style.display === 'none' || ec.el.classList.contains('minimized')) continue;
          const bodyEl = ec.el.querySelector('.problem-card-body');
          if (!bodyEl) continue;
          const bRect = bodyEl.getBoundingClientRect();
          if (bRect.width > 8 && bRect.height > 8) {
            targets.push({
              kind: 'card',
              el: ec.el,
              ref,
              bx: bRect.left - cRect.left - cropX,
              by: bRect.top - cRect.top - cropY,
              bw: bRect.width,
              bh: bRect.height
            });
          }
        }
      }
      if (Array.isArray(this.inkStrokes)) {
        const isPdfBoard = Boolean(this.isGraphCovered && this.pdfPageBoardData);
        for (let i = 0; i < this.inkStrokes.length; i++) {
          const st = this.inkStrokes[i];
          if (!st || !st.isProblemStamp || !st.graphStamp || !st.graphStamp.pdfCropRef || !Array.isArray(st.points) || st.points.length < 2) continue;
          if (Boolean(st.onPdfBoard) !== isPdfBoard) continue;
          const p0 = st.onPdfBoard ? this.mathToScreen(st.points[0].x, st.points[0].y) : this.boardToScreen(st.points[0].x, st.points[0].y);
          const p1 = st.onPdfBoard ? this.mathToScreen(st.points[1].x, st.points[1].y) : this.boardToScreen(st.points[1].x, st.points[1].y);
          const shiftX = cameraAlreadyShifted ? 0 : cropX;
          const shiftY = cameraAlreadyShifted ? 0 : cropY;
          const bx = Math.min(p0.x, p1.x) - shiftX;
          const by = Math.min(p0.y, p1.y) - shiftY;
          const bw = Math.abs(p1.x - p0.x);
          const bh = Math.abs(p1.y - p0.y);
          if (bw > 8 && bh > 8) {
            targets.push({
              kind: 'stamp',
              stroke: st,
              ref: st.graphStamp.pdfCropRef,
              bx, by, bw, bh
            });
          }
        }
      }

      for (let i = 0; i < targets.length; i++) {
        if (isCancelled()) {
          cleanupCanvasesOnly();
          return cleanup;
        }
        const t = targets[i];
        const ref = t.ref;
        if (!ref || !ref.normCrop || !ref.pdfDocUid) continue;

        let uL = 0, uT = 0, uW = 1, uH = 1;
        if (visRect) {
          const pad = 12;
          const ix0 = Math.max(t.bx, visRect.l - pad);
          const iy0 = Math.max(t.by, visRect.t - pad);
          const ix1 = Math.min(t.bx + t.bw, visRect.r + pad);
          const iy1 = Math.min(t.by + t.bh, visRect.b + pad);
          if ((ix1 - ix0) <= 2 || (iy1 - iy0) <= 2) continue;
          uL = Math.max(0, Math.min(1, (ix0 - t.bx) / t.bw));
          uT = Math.max(0, Math.min(1, (iy0 - t.by) / t.bh));
          uW = Math.max(0.002, Math.min(1 - uL, (ix1 - ix0) / t.bw));
          uH = Math.max(0.002, Math.min(1 - uT, (iy1 - iy0) / t.bh));
        }
        const isPartialSub = Boolean(visRect && (uL > 0.002 || uT > 0.002 || uW < 0.996 || uH < 0.996));

        const cDoc = await this._getOrWaitLivePdfDocForUid(ref.pdfDocUid);
        if (isCancelled()) {
          cleanupCanvasesOnly();
          return cleanup;
        }
        if (!cDoc || typeof cDoc.getPage !== 'function') continue;
        const safePageNum = Math.max(1, Math.min(cDoc.numPages || 1, Number(ref.pageNum) || 1));
        const docUid = cDoc._graphlyDocUid || ref.pdfDocUid || '';
        const pageInflightKey = this._incViewerPdfPageInflight(docUid, safePageNum);
        let cPage = null;
        let rTask = null;
        let renderedOk = false;
        let hiCv = null;
        let fullRawW = 1;
        let fullRawH = 1;
        try {
          cPage = await cDoc.getPage(safePageNum).catch(() => null);
          if (cPage) {
            usedPages.push({ page: cPage, docUid, pageNum: safePageNum });
          }
          if (!cPage || isCancelled()) {
            if (isCancelled()) { cleanupCanvasesOnly(); return cleanup; }
            continue;
          }

          const baseVp = cPage.getViewport({ scale: 1.0 });
          const nc = ref.normCrop;
          fullRawW = Math.max(1, nc.nw * baseVp.width);
          fullRawH = Math.max(1, nc.nh * baseVp.height);
          const subNx = nc.nx + uL * nc.nw;
          const subNy = nc.ny + uT * nc.nh;
          const subRawW = Math.max(1, uW * fullRawW);
          const subRawH = Math.max(1, uH * fullRawH);

          const reqSubPxW = Math.max(4, (t.bw * uW) * vecScaleX);
          let sc = Math.max(2.0, Math.min(20.0, reqSubPxW / subRawW));
          if (Math.max(subRawW, subRawH) * sc > maxSideCap) {
            sc = maxSideCap / Math.max(subRawW, subRawH);
          }
          if ((subRawW * sc) * (subRawH * sc) > maxAreaCap) {
            sc = Math.sqrt(maxAreaCap / Math.max(1, subRawW * subRawH));
          }
          const outW = Math.max(2, Math.round(subRawW * sc));
          const outH = Math.max(2, Math.round(subRawH * sc));
          const vp = cPage.getViewport({
            scale: sc,
            offsetX: -subNx * baseVp.width * sc,
            offsetY: -subNy * baseVp.height * sc
          });

          hiCv = document.createElement('canvas');
          hiCv.width = outW;
          hiCv.height = outH;
          const hCtx = hiCv.getContext('2d', { alpha: false }) || hiCv.getContext('2d');
          if (!hCtx) {
            try { hiCv.width = 0; hiCv.height = 0; } catch (_) { }
            hiCv = null;
            continue;
          }
          hCtx.fillStyle = '#ffffff';
          hCtx.fillRect(0, 0, outW, outH);

          try {
            rTask = cPage.render({ canvasContext: hCtx, viewport: vp });
            if (opts.trackViewerTask) {
              this._viewerPdfHiResRenderTask = rTask;
            }
            await rTask.promise;
            renderedOk = true;
          } catch (_) {
            renderedOk = false;
          }
        } finally {
          if (opts.trackViewerTask && rTask && this._viewerPdfHiResRenderTask === rTask) {
            this._viewerPdfHiResRenderTask = null;
          }
          this._decViewerPdfPageInflight(pageInflightKey);
        }

        if (!renderedOk || !hiCv || isCancelled()) {
          if (hiCv) {
            try { hiCv.width = 0; hiCv.height = 0; } catch (_) { }
          }
          if (isCancelled()) {
            cleanupCanvasesOnly();
            return cleanup;
          }
          continue;
        }

        hiCv._fullCropAspect = fullRawH / fullRawW;
        hiCv._subRect = isPartialSub ? { uL, uT, uW, uH } : null;
        if (t.kind === 'card' && t.el) {
          t.el._exportHiResCropCanvas = hiCv;
          cleanupList.push({ el: t.el, cv: hiCv });
        } else if (t.kind === 'stamp' && t.stroke) {
          t.stroke._exportHiResStampCanvas = hiCv;
          cleanupList.push({ stroke: t.stroke, cv: hiCv });
        } else {
          try { hiCv.width = 0; hiCv.height = 0; } catch (_) { }
        }
      }
      return cleanup;
    }

    async _renderCompositeViewerVectorTile(slide, effFilter, zoomedW, zoomedH, localX, localY, localW, localH, tileDpr, token) {
      if (!slide) return null;
      return await this._runExclusiveViewerSnapshotTask(async () => {
        if (this._viewerPdfHiResToken !== token || !this._isSmartNoteViewerOverlayOpen()) return null;
        const slides = (this._viewerPkg && Array.isArray(this._viewerPkg.playlistSlides)) ? this._viewerPkg.playlistSlides : null;
        if (!slides || slides[this._viewerSlideIdx || 0] !== slide) return null;

        const origEditorSw = this.screenWidth;
        const origEditorSh = this.screenHeight;
        const pWidgetCheck = (typeof document !== 'undefined') ? document.getElementById('problemCardWidget') : null;
        const primaryProbDomOk = !slide.primaryProblemCard || Boolean(pWidgetCheck && pWidgetCheck.style.display !== 'none' && this.problemCardData);
        const expectedExtraLen = Array.isArray(slide.extraProblems) ? slide.extraProblems.length : 0;
        const extraProbDomOk = expectedExtraLen === 0 || (Array.isArray(this.extraProblemCards) && this.extraProblemCards.length === expectedExtraLen);
        const cachedStageOk = Boolean(
          slide._viewerBakedStageW >= 320 &&
          slide._viewerBakedStageH >= 240 &&
          this._viewerCompositeScreenSig === `${Math.round(slide._viewerBakedStageW)}x${Math.round(slide._viewerBakedStageH)}`
        );
        let sb = (this._viewerCompositeMountedSlide === slide && cachedStageOk && primaryProbDomOk && extraProbDomOk)
          ? this._viewerCompositeSmartBounds
          : null;
        const targetIsLight = this._resolveSlideViewerIsLightTheme(slide);
        let targetStageW = 0;
        let targetStageH = 0;

        if (!sb || !(sb.width > 0 && sb.height > 0)) {
          this._viewerDidMutateLiveWorkspace = true;
          if (this._viewerPkg) this._viewerPkg._didMutateLiveWorkspace = true;
          const canDirectVectorPdf = Boolean(
            slide.pdfPageBoardData &&
            slide.pdfPageBoardData.pdfDocUid &&
            typeof this._hasLivePdfSourceForBoard === 'function' &&
            this._hasLivePdfSourceForBoard(slide.pdfPageBoardData)
          );
          this._deserializeSlideForViewerTask(slide);
          const resolvedSt = this._resolveSlideViewerTargetStageSize(slide);
          targetStageW = resolvedSt.w;
          targetStageH = resolvedSt.h;
          this._setSlideViewerBakedStageMeta(slide, targetStageW, targetStageH);
          this._applyViewerLogicalStageSizeAndSyncCards(targetStageW, targetStageH);
          await this._waitForSlideImagesReady({ skipPdfBoardRaster: canDirectVectorPdf });
          if (this._viewerPdfHiResToken !== token || !this._isSmartNoteViewerOverlayOpen()) {
            this._restoreEditorLogicalStageSizeAfterViewerTask(origEditorSw, origEditorSh);
            this._syncSmartViewerThemeForSlide(slides[this._viewerSlideIdx || 0] || slide);
            return null;
          }
          this._applyViewerLogicalStageSizeAndSyncCards(targetStageW, targetStageH);
          if (typeof document !== 'undefined' && document.body) {
            document.body.classList.toggle('theme-light', targetIsLight);
          }
          const activeFilter = effFilter || this.exportFilter || { includeProblem: true, includeGraph: true, includeInk: true };
          sb = this.getSmartExportBounds(activeFilter);
          this._viewerCompositeMountedSlide = slide;
          this._viewerCompositeSmartBounds = sb;
          this._viewerCompositeScreenSig = `${targetStageW}x${targetStageH}`;
        } else {
          targetStageW = Math.round(slide._viewerBakedStageW);
          targetStageH = Math.round(slide._viewerBakedStageH);
          this._applyViewerLogicalStageSizeAndSyncCards(targetStageW, targetStageH);
        }
        if (!sb || !(sb.width > 0 && sb.height > 0)) {
          this._restoreEditorLogicalStageSizeAfterViewerTask(origEditorSw, origEditorSh);
          return null;
        }

        const tilePxW = Math.max(2, Math.round(localW * tileDpr));
        const tilePxH = Math.max(2, Math.round(localH * tileDpr));
        const effDprX = tilePxW / Math.max(1, localW);
        const effDprY = tilePxH / Math.max(1, localH);
        const vecScaleX = (zoomedW / Math.max(1, sb.width)) * effDprX;
        const vecScaleY = (zoomedH / Math.max(1, sb.height)) * effDprY;

        const activeFilter = effFilter || this.exportFilter || { includeProblem: true, includeGraph: true, includeInk: true };
        const prevFilter = this._activeExportFilter;
        const prevOmitStickers = this._omitStickersForViewerSnapshot;
        const prevTransparent = this.exportTransparent;
        const prevBodyLight = (typeof document !== 'undefined' && document.body)
          ? document.body.classList.contains('theme-light')
          : targetIsLight;

        const cropX = sb.x;
        const cropY = sb.y;
        const sw = sb.width;
        const sh = sb.height;
        const baseSpanX = Math.abs(this.screenToMath(targetStageW, 0).x - this.screenToMath(0, 0).x);
        const backup = {
          sw: origEditorSw,
          sh: origEditorSh,
          panX: this.panX,
          panY: this.panY,
          xSpan: this.xSpan,
          ySpan: this.ySpan,
          lockAspect: this.lockAspect,
          boardPanX: this.boardPanX,
          boardPanY: this.boardPanY,
          boardZoom: this.boardZoom,
          boardZoomOffsetX: this.boardZoomOffsetX,
          boardZoomOffsetY: this.boardZoomOffsetY,
          exportCropOffset: this._exportCropOffset,
          exportBaseSpanX: this._exportBaseSpanX
        };
        const restoreUnshiftedStageAndCards = () => {
          this.panX = backup.panX;
          this.panY = backup.panY;
          this.xSpan = backup.xSpan;
          this.ySpan = backup.ySpan;
          this.lockAspect = backup.lockAspect;
          this.boardPanX = backup.boardPanX;
          this.boardPanY = backup.boardPanY;
          this.boardZoom = backup.boardZoom;
          this.boardZoomOffsetX = backup.boardZoomOffsetX;
          this.boardZoomOffsetY = backup.boardZoomOffsetY;
          this._exportCropOffset = backup.exportCropOffset;
          this._exportBaseSpanX = backup.exportBaseSpanX;
          this._applyViewerLogicalStageSizeAndSyncCards(targetStageW, targetStageH);
        };
        const applyCroppedCamera = () => {
          const origX = targetStageW / 2 + backup.panX;
          const origY = targetStageH / 2 + backup.panY;
          this.screenWidth = sw;
          this.screenHeight = sh;
          this.panX = (origX - cropX) - sw / 2;
          this.panY = (origY - cropY) - sh / 2;
          this.ySpan = backup.ySpan * (sh / Math.max(1, targetStageH));
          if (!backup.lockAspect) {
            this.xSpan = backup.xSpan * (sw / Math.max(1, targetStageW));
          }
          this.lockAspect = backup.lockAspect;
          this.boardPanX = (backup.boardPanX || 0) - cropX;
          this.boardPanY = (backup.boardPanY || 0) - cropY;
          this._exportCropOffset = { x: cropX, y: cropY };
          this._exportBaseSpanX = baseSpanX;
        };

        let pdfOverrideCv = null;
        let pdfOverridePage = null;
        let pdfOverrideDocUid = '';
        let pdfOverridePageNum = 0;
        let stagingCv = null;
        let savedCompositeInkStrokes = null;
        let cleanupCropOverrides = null;
        const prevViewerCompFlag = this._isRenderingViewerCompositeTile;
        try {
          this._isRenderingViewerCompositeTile = true;
          if (typeof document !== 'undefined' && document.body) {
            document.body.classList.toggle('theme-light', targetIsLight);
          }
          this._activeExportFilter = activeFilter;
          this._omitStickersForViewerSnapshot = true;
          this.exportTransparent = false;
          applyCroppedCamera();

          // 복합 슬라이드에 통PDF가 포함된 경우: 가시 교집합만 PDF.js 원본 벡터로 고해상도 선행 렌더링하여 주입!
          const pbd = this.pdfPageBoardData;
          if (pbd && activeFilter.includeProblem !== false && pbd.pdfDocUid && typeof this._getOrWaitLivePdfDocForUid === 'function') {
            const liveDoc = await this._getOrWaitLivePdfDocForUid(pbd.pdfDocUid);
            if (this._viewerPdfHiResToken !== token || !this._isSmartNoteViewerOverlayOpen()) return null;
            applyCroppedCamera();
            if (liveDoc && typeof liveDoc.getPage === 'function' && pbd.mathW > 0 && pbd.mathH > 0) {
              const cx = pbd.centerX || 0;
              const cy = pbd.centerY || 0;
              const tl = this.mathToScreen(cx - pbd.mathW / 2, cy + pbd.mathH / 2);
              const br = this.mathToScreen(cx + pbd.mathW / 2, cy - pbd.mathH / 2);
              const pdfX = Math.min(tl.x, br.x);
              const pdfY = Math.min(tl.y, br.y);
              const pdfW = Math.abs(br.x - tl.x);
              const pdfH = Math.abs(br.y - tl.y);
              const visL = (localX / Math.max(1, zoomedW)) * sw;
              const visT = (localY / Math.max(1, zoomedH)) * sh;
              const visR = ((localX + localW) / Math.max(1, zoomedW)) * sw;
              const visB = ((localY + localH) / Math.max(1, zoomedH)) * sh;
              const ix0 = Math.max(pdfX, visL);
              const iy0 = Math.max(pdfY, visT);
              const ix1 = Math.min(pdfX + pdfW, visR);
              const iy1 = Math.min(pdfY + pdfH, visB);
              if (pdfW > 4 && pdfH > 4 && (ix1 - ix0) > 2 && (iy1 - iy0) > 2) {
                const normL = Math.max(0, Math.min(1, (ix0 - pdfX) / pdfW));
                const normT = Math.max(0, Math.min(1, (iy0 - pdfY) / pdfH));
                const normW = Math.max(0.001, Math.min(1 - normL, (ix1 - ix0) / pdfW));
                const normH = Math.max(0.001, Math.min(1 - normT, (iy1 - iy0) / pdfH));
                const fullPdfPxW = pdfW * vecScaleX;
                const fullPdfPxH = pdfH * vecScaleY;
                const subPxW = Math.max(2, Math.min(3400, Math.round(normW * fullPdfPxW)));
                const subPxH = Math.max(2, Math.min(3400, Math.round(normH * fullPdfPxH)));
                const safeSrcPage = Math.max(1, Math.min(liveDoc.numPages || 1, Number(pbd.pdfSourcePageNum || pbd.pageNum) || 1));
                const pdfDocUid = liveDoc._graphlyDocUid || pbd.pdfDocUid || '';
                const pdfInflightKey = this._incViewerPdfPageInflight(pdfDocUid, safeSrcPage);
                let pdfTask = null;
                try {
                  const page = await liveDoc.getPage(safeSrcPage);
                  pdfOverridePage = page;
                  pdfOverrideDocUid = pdfDocUid;
                  pdfOverridePageNum = safeSrcPage;
                  if (this._viewerPdfHiResToken !== token || !this._isSmartNoteViewerOverlayOpen()) return null;
                  const baseVp = page.getViewport({ scale: 1.0 });
                  const effFullW = subPxW / normW;
                  const effFullH = subPxH / normH;
                  const pdfScale = effFullW / Math.max(1, baseVp.width);
                  const pdfVp = page.getViewport({
                    scale: pdfScale,
                    offsetX: -normL * effFullW,
                    offsetY: -normT * effFullH
                  });
                  pdfOverrideCv = document.createElement('canvas');
                  pdfOverrideCv.width = subPxW;
                  pdfOverrideCv.height = subPxH;
                  const pCtx = pdfOverrideCv.getContext('2d', { alpha: false }) || pdfOverrideCv.getContext('2d');
                  if (pCtx) {
                    pCtx.fillStyle = '#ffffff';
                    pCtx.fillRect(0, 0, subPxW, subPxH);
                    pdfTask = page.render({ canvasContext: pCtx, viewport: pdfVp });
                    this._viewerPdfHiResRenderTask = pdfTask;
                    await pdfTask.promise;
                    if (this._viewerPdfHiResToken !== token || !this._isSmartNoteViewerOverlayOpen()) return null;
                    this._exportPdfHiResOverride = {
                      canvas: pdfOverrideCv,
                      normL,
                      normT,
                      normW,
                      normH
                    };
                  }
                } finally {
                  if (pdfTask && this._viewerPdfHiResRenderTask === pdfTask) {
                    this._viewerPdfHiResRenderTask = null;
                  }
                  this._decViewerPdfPageInflight(pdfInflightKey);
                }
              }
            }
          }

          stagingCv = document.createElement('canvas');
          stagingCv.width = tilePxW;
          stagingCv.height = tilePxH;
          const sCtx = stagingCv.getContext('2d', { alpha: false }) || stagingCv.getContext('2d');
          if (!sCtx) return null;

          const visCropL = (localX / Math.max(1, zoomedW)) * sw;
          const visCropT = (localY / Math.max(1, zoomedH)) * sh;
          const visCropR = ((localX + localW) / Math.max(1, zoomedW)) * sw;
          const visCropB = ((localY + localH) / Math.max(1, zoomedH)) * sh;

          restoreUnshiftedStageAndCards();
          applyCroppedCamera();
          cleanupCropOverrides = await this._prepareViewerPdfCropVectorOverrides({
            activeFilter,
            cropX,
            cropY,
            vecScaleX,
            vecScaleY,
            visRect: { l: visCropL, t: visCropT, r: visCropR, b: visCropB },
            cameraAlreadyShifted: true,
            trackViewerTask: true,
            isCancelled: () => (this._viewerPdfHiResToken !== token || !this._isSmartNoteViewerOverlayOpen())
          });
          if (this._viewerPdfHiResToken !== token || !this._isSmartNoteViewerOverlayOpen()) return null;
          restoreUnshiftedStageAndCards();
          applyCroppedCamera();

          if ((localW < zoomedW - 4 || localH < zoomedH - 4) && Array.isArray(this.inkStrokes) && this.inkStrokes.length > 24) {
            savedCompositeInkStrokes = this.inkStrokes;
            const cullPad = 96;
            const cMinX = visCropL - cullPad;
            const cMaxX = visCropR + cullPad;
            const cMinY = visCropT - cullPad;
            const cMaxY = visCropB + cullPad;
            const filteredStrokes = [];
            for (let i = 0; i < savedCompositeInkStrokes.length; i++) {
              const st = savedCompositeInkStrokes[i];
              if (!st) continue;
              if (st.shape || st.isGraphStamp || st.isProblemStamp || !Array.isArray(st.points) || st.points.length === 0) {
                filteredStrokes.push(st);
                continue;
              }
              const sbSt = (typeof this._getStrokeScreenBounds === 'function')
                ? this._getStrokeScreenBounds(st, (st.target || 'board') === 'board')
                : null;
              if (!sbSt || !(sbSt.maxX < cMinX || sbSt.minX > cMaxX || sbSt.maxY < cMinY || sbSt.minY > cMaxY)) {
                filteredStrokes.push(st);
              }
            }
            this.inkStrokes = filteredStrokes;
          }

          sCtx.save();
          sCtx.translate(-localX * effDprX, -localY * effDprY);
          sCtx.scale(vecScaleX, vecScaleY);
          sCtx.beginPath();
          sCtx.rect(visCropL - 8, visCropT - 8, (visCropR - visCropL) + 16, (visCropB - visCropT) + 16);
          sCtx.clip();
          this.render(sCtx, sw, sh, true);
          sCtx.restore();

          if (savedCompositeInkStrokes) {
            this.inkStrokes = savedCompositeInkStrokes;
            savedCompositeInkStrokes = null;
          }

          const outCv = stagingCv;
          stagingCv = null;
          return { canvas: outCv, width: tilePxW, height: tilePxH };
        } finally {
          this._isRenderingViewerCompositeTile = prevViewerCompFlag;
          if (savedCompositeInkStrokes) {
            this.inkStrokes = savedCompositeInkStrokes;
            savedCompositeInkStrokes = null;
          }
          this._exportPdfHiResOverride = null;
          this._exportCropOffset = backup.exportCropOffset;
          this._exportBaseSpanX = backup.exportBaseSpanX;
          this._activeExportFilter = prevFilter;
          this._omitStickersForViewerSnapshot = prevOmitStickers;
          this.exportTransparent = prevTransparent;
          if (typeof cleanupCropOverrides === 'function') {
            cleanupCropOverrides();
            cleanupCropOverrides = null;
          }
          if (pdfOverridePage) {
            this._cleanupViewerPdfPageIfIdle(pdfOverridePage, pdfOverrideDocUid, pdfOverridePageNum);
            pdfOverridePage = null;
          }
          if (pdfOverrideCv) {
            try { pdfOverrideCv.width = 0; pdfOverrideCv.height = 0; } catch (_) { }
          }
          if (stagingCv) {
            try { stagingCv.width = 0; stagingCv.height = 0; } catch (_) { }
          }
          if (!this.isStudentAudioVideoOnlyMode && !this._isAudioReplayActive) {
            this.panX = backup.panX;
            this.panY = backup.panY;
            this.xSpan = backup.xSpan;
            this.ySpan = backup.ySpan;
            this.lockAspect = backup.lockAspect;
            this.boardPanX = backup.boardPanX;
            this.boardPanY = backup.boardPanY;
            this.boardZoom = backup.boardZoom;
            this.boardZoomOffsetX = backup.boardZoomOffsetX;
            this.boardZoomOffsetY = backup.boardZoomOffsetY;
            this._restoreEditorLogicalStageSizeAfterViewerTask(backup.sw, backup.sh);
            if (typeof document !== 'undefined' && document.body) {
              document.body.classList.toggle('theme-light', prevBodyLight);
            }
          }
        }
      });
    }

    _isSlideNeedingBaseCapVectorTile(slide, zoomedW) {
      if (!slide || !slide._viewerPaperCanvas || !slide._viewerPaperCanvas._hitMaxCap) return false;
      const srcW = slide._viewerPaperCanvas.width || 0;
      if (srcW <= 4) return false;
      const { paintDpr } = this._getSmartViewerDprProfile(false);
      const compareDpr = Math.max(1.5, paintDpr);
      return (zoomedW * compareDpr) > (srcW * 1.08);
    }

    _scheduleSmartViewerPdfHiResTile() {
      const zoom = this._viewerZoom || 1.0;
      const slides = (this._viewerPkg && Array.isArray(this._viewerPkg.playlistSlides)) ? this._viewerPkg.playlistSlides : null;
      const slide = slides ? slides[this._viewerSlideIdx || 0] : null;
      const pbd = slide && slide.pdfPageBoardData;
      const docUid = (pbd && pbd.pdfDocUid) || '';
      const liveVecDoc = (docUid && typeof this._getLivePdfDocForUid === 'function')
        ? this._getLivePdfDocForUid(docUid)
        : ((this.pdfDoc && this.pdfDoc._graphlyDocUid === docUid) ? this.pdfDoc : null);
      const effFilter = (this._viewerPkg && this._viewerPkg.exportFilter) || null;
      // 🛡️ [핵심 보호]: 순수 통PDF 분리 레이어(hasSplitPaperLayer)는 백지 PDF 벡터 타일 + 상위 InkCanvas로 구동하고,
      // 그래프 카드·그래프 도장·문제 카드·텍스트·일반 칠판이 포함된 슬라이드(!canOverlayRawPdfVectorTile)는
      // [배경 + 그래프 + 필기] 전체를 뷰포트 교집합 단위로 합성하는 통합 벡터 타일(canOverlayCompositeVectorTile)로 구동합니다!
      const hasSplitPaperLayer = Boolean(
        slide &&
        slide.pdfPageBoardData &&
        !slide._viewerDynamicSnapGenerated &&
        (slide._viewerPaperCanvas || slide._viewerPaperBlobUrl)
      );
      const canOverlayRawPdfVectorTile = Boolean(
        slide && (
          hasSplitPaperLayer ||
          (!slide._viewerDynamicSnapGenerated && this._isPureUnannotatedPdfPageSlide(slide, effFilter))
        )
      );
      const canOverlayCompositeVectorTile = Boolean(
        slide &&
        !canOverlayRawPdfVectorTile &&
        (
          slide.historyJson ||
          (Array.isArray(slide.graphs) && slide.graphs.length > 0) ||
          slide.primaryGraphCard ||
          (Array.isArray(slide.extraGraphs) && slide.extraGraphs.length > 0) ||
          slide.pdfPageBoardData ||
          slide.primaryProblemCard ||
          (Array.isArray(slide.extraProblems) && slide.extraProblems.length > 0)
        )
      );
      const curStageZoomedW = Math.max(2, Math.round(((this._viewerBaseW || 1000) * zoom) / 2) * 2);
      const needsBaseCapTile = (zoom >= 0.98 && zoom <= 1.05)
        ? this._isSlideNeedingBaseCapVectorTile(slide, curStageZoomedW)
        : false;
      const isViewerReadyForTile = Boolean(
        (zoom > 1.05 || needsBaseCapTile) &&
        !this._isViewerPinching &&
        !this._viewerBlankRiffleActive &&
        !this._viewerBlankRiffleRafId &&
        this._isSmartNoteViewerOverlayOpen()
      );
      const canRenderRawPdfVector = Boolean(
        isViewerReadyForTile &&
        canOverlayRawPdfVectorTile &&
        pbd &&
        liveVecDoc &&
        typeof liveVecDoc.getPage === 'function'
      );
      const canRenderCompositeVector = Boolean(
        isViewerReadyForTile &&
        canOverlayCompositeVectorTile
      );
      if (!canRenderRawPdfVector && !canRenderCompositeVector) {
        if ((!needsBaseCapTile && zoom <= 1.05) || (!canOverlayRawPdfVectorTile && !canOverlayCompositeVectorTile) || (canOverlayRawPdfVectorTile && (!pbd || !liveVecDoc))) {
          this._clearSmartViewerPdfHiResTile(true);
        }
        return;
      }

      if (this._viewerPdfHiResTileTimer) {
        clearTimeout(this._viewerPdfHiResTileTimer);
        this._viewerPdfHiResTileTimer = null;
      }
      const token = (this._viewerPdfHiResToken = (this._viewerPdfHiResToken || 0) + 1);
      const targetSlideIdx = this._viewerSlideIdx || 0;
      const srcPageNum = (pbd && (pbd.pdfSourcePageNum || pbd.pageNum)) || 1;
      const useCompositePath = Boolean(canRenderCompositeVector && !canRenderRawPdfVector);

      this._viewerPdfHiResTileTimer = setTimeout(async () => {
        this._viewerPdfHiResTileTimer = null;
        if (this._viewerPdfHiResToken !== token || !this._isSmartNoteViewerOverlayOpen()) return;
        if (this._isViewerPinching || this._viewerInertiaRafId || this._viewerWheelGlideRafId || this._viewerActivePointerCount > 0) {
          this._scheduleSmartViewerPdfHiResTile();
          return;
        }
        const stage = document.getElementById('smartNoteViewerStage');
        const viewport = document.getElementById('smartNoteViewerViewport');
        const hiResCv = document.getElementById('smartNoteViewerPdfHiResCanvas');
        if (!stage || !viewport || !hiResCv || (this._viewerSlideIdx || 0) !== targetSlideIdx) return;

        const curZoom = this._viewerZoom || 1.0;
        const zoomedW = Math.max(2, Math.round(((this._viewerBaseW || 1000) * curZoom) / 2) * 2);
        const zoomedH = Math.max(2, Math.round(((this._viewerBaseH || 700) * curZoom) / 2) * 2);
        const curNeedsBaseCapTile = (curZoom >= 0.98 && curZoom <= 1.05)
          ? this._isSlideNeedingBaseCapVectorTile(slide, zoomedW)
          : false;
        if ((curZoom <= 1.05 && !curNeedsBaseCapTile) || stage.classList.contains('swipe-animating')) return;
        const vpRect = viewport.getBoundingClientRect();
        const stRect = stage.getBoundingClientRect();
        const visL = Math.max(vpRect.left, stRect.left);
        const visT = Math.max(vpRect.top, stRect.top);
        const visR = Math.min(vpRect.right, stRect.right);
        const visB = Math.min(vpRect.bottom, stRect.bottom);
        const tilePad = 128;
        const localX = Math.max(0, Math.floor(visL - stRect.left) - tilePad);
        const localY = Math.max(0, Math.floor(visT - stRect.top) - tilePad);
        const localR = Math.min(zoomedW, Math.ceil(visR - stRect.left) + tilePad);
        const localB = Math.min(zoomedH, Math.ceil(visB - stRect.top) + tilePad);
        const localW = localR - localX;
        const localH = localB - localY;
        if (localW < 12 || localH < 12) return;

        const isTouchPadTile = this._isViewerTouchTabletOrMobile();
        let tileDpr = Math.min(isTouchPadTile ? 2.0 : 2.4, Math.max(1.6, this.getCanvasDpr()));
        const maxSideScale = (isTouchPadTile ? 2688 : 3400) / Math.max(1, localW, localH);
        const maxAreaScale = Math.sqrt((isTouchPadTile ? 5600000 : 9200000) / Math.max(1, localW * localH));
        tileDpr = Math.max(1.0, Math.min(tileDpr, maxSideScale, maxAreaScale));

        if (!slide._viewerRuntimeUid) {
          const uid = 'vsl_' + (++this._viewerSlideRuntimeSeq || (this._viewerSlideRuntimeSeq = 1));
          try {
            Object.defineProperty(slide, '_viewerRuntimeUid', { value: uid, writable: true, configurable: true, enumerable: false });
          } catch (_) {
            slide._viewerRuntimeUid = uid;
          }
        }
        const tileKey = useCompositePath
          ? `comp|${slide._viewerRuntimeUid}|${zoomedW}x${zoomedH}|${localX},${localY},${localW},${localH}|${Math.round(tileDpr * 100)}`
          : `${docUid}|${srcPageNum}|${zoomedW}x${zoomedH}|${localX},${localY},${localW},${localH}|${Math.round(tileDpr * 100)}`;
        if (hiResCv._tileKey === tileKey && hiResCv.style.display === 'block' && hiResCv.width > 4) return;
        if (this._viewerPdfHiResInFlightKey === tileKey) return;
        this._viewerPdfHiResInFlightKey = tileKey;

        let stagingCv = null;
        let rawPdfPage = null;
        let rawPdfDocUid = '';
        let rawPdfPageNum = 0;
        let rawPdfInflightKey = '';
        let rawRenderTask = null;
        try {
          if (useCompositePath) {
            const compRes = await this._renderCompositeViewerVectorTile(
              slide,
              effFilter,
              zoomedW,
              zoomedH,
              localX,
              localY,
              localW,
              localH,
              tileDpr,
              token
            );
            if (!compRes || !compRes.canvas || this._viewerPdfHiResToken !== token || !this._isSmartNoteViewerOverlayOpen()) {
              if (compRes && compRes.canvas) {
                try { compRes.canvas.width = 0; compRes.canvas.height = 0; } catch (_) { }
              }
              return;
            }
            stagingCv = compRes.canvas;
            if (hiResCv.width !== compRes.width || hiResCv.height !== compRes.height) {
              hiResCv.width = compRes.width;
              hiResCv.height = compRes.height;
            }
            const dstCtx = hiResCv.getContext('2d', { alpha: false }) || hiResCv.getContext('2d');
            if (dstCtx) {
              dstCtx.clearRect(0, 0, compRes.width, compRes.height);
              dstCtx.drawImage(stagingCv, 0, 0);
            }
            hiResCv.style.left = `${localX}px`;
            hiResCv.style.top = `${localY}px`;
            hiResCv.style.width = `${localW}px`;
            hiResCv.style.height = `${localH}px`;
            hiResCv.style.display = 'block';
            hiResCv._tileKey = tileKey;
            hiResCv._renderedStageW = zoomedW;
            hiResCv._renderedStageH = zoomedH;
            hiResCv._renderedLocalX = localX;
            hiResCv._renderedLocalY = localY;
            hiResCv._renderedLocalW = localW;
            hiResCv._renderedLocalH = localH;
            return;
          }

          const activeDoc = (typeof this._getOrWaitLivePdfDocForUid === 'function')
            ? await this._getOrWaitLivePdfDocForUid(docUid)
            : liveVecDoc;
          if (!activeDoc) return;
          rawPdfPageNum = Math.max(1, Math.min(activeDoc.numPages || 1, Number(srcPageNum) || 1));
          rawPdfDocUid = activeDoc._graphlyDocUid || docUid || '';
          rawPdfInflightKey = this._incViewerPdfPageInflight(rawPdfDocUid, rawPdfPageNum);
          const page = await activeDoc.getPage(rawPdfPageNum);
          rawPdfPage = page;
          if (this._viewerPdfHiResToken !== token || !this._isSmartNoteViewerOverlayOpen()) return;
          const baseVp = page.getViewport({ scale: 1.0 });
          const tilePxW = Math.max(2, Math.round(localW * tileDpr));
          const tilePxH = Math.max(2, Math.round(localH * tileDpr));
          const vecScale = (zoomedW / Math.max(1, baseVp.width)) * tileDpr;
          const tileVp = page.getViewport({
            scale: vecScale,
            offsetX: -localX * tileDpr,
            offsetY: -localY * tileDpr
          });

          stagingCv = document.createElement('canvas');
          stagingCv.width = tilePxW;
          stagingCv.height = tilePxH;
          const sCtx = stagingCv.getContext('2d', { alpha: false }) || stagingCv.getContext('2d');
          if (!sCtx) return;
          sCtx.fillStyle = '#ffffff';
          sCtx.fillRect(0, 0, tilePxW, tilePxH);

          rawRenderTask = page.render({ canvasContext: sCtx, viewport: tileVp });
          this._viewerPdfHiResRenderTask = rawRenderTask;
          await rawRenderTask.promise;
          if (this._viewerPdfHiResToken !== token || !this._isSmartNoteViewerOverlayOpen()) return;

          if (hiResCv.width !== tilePxW || hiResCv.height !== tilePxH) {
            hiResCv.width = tilePxW;
            hiResCv.height = tilePxH;
          }
          const dstCtx = hiResCv.getContext('2d', { alpha: false }) || hiResCv.getContext('2d');
          if (dstCtx) {
            dstCtx.clearRect(0, 0, tilePxW, tilePxH);
            dstCtx.drawImage(stagingCv, 0, 0);
          }
          hiResCv.style.left = `${localX}px`;
          hiResCv.style.top = `${localY}px`;
          hiResCv.style.width = `${localW}px`;
          hiResCv.style.height = `${localH}px`;
          hiResCv.style.display = 'block';
          hiResCv._tileKey = tileKey;
          hiResCv._renderedStageW = zoomedW;
          hiResCv._renderedStageH = zoomedH;
          hiResCv._renderedLocalX = localX;
          hiResCv._renderedLocalY = localY;
          hiResCv._renderedLocalW = localW;
          hiResCv._renderedLocalH = localH;
        } catch (_) {
        } finally {
          if (stagingCv) {
            try { stagingCv.width = 0; stagingCv.height = 0; } catch (_) { }
          }
          if (rawRenderTask && this._viewerPdfHiResRenderTask === rawRenderTask) {
            this._viewerPdfHiResRenderTask = null;
          }
          if (this._viewerPdfHiResToken === token) {
            this._viewerPdfHiResRenderTask = null;
            this._viewerPdfHiResInFlightKey = null;
          }
          this._decViewerPdfPageInflight(rawPdfInflightKey);
          if (rawPdfPage) {
            this._cleanupViewerPdfPageIfIdle(rawPdfPage, rawPdfDocUid, rawPdfPageNum);
            rawPdfPage = null;
          }
        }
      }, useCompositePath ? 75 : 60);
    }

    _startSmartViewerBlankRiffle(dir, pagesToAdvance) {
      if (!this._viewerPkg || !Array.isArray(this._viewerPkg.playlistSlides)) return;
      const slides = this._viewerPkg.playlistSlides;
      const total = slides.length;
      if (total <= 1) return;

      const sign = dir === 'next' ? 1 : -1;
      const curIdx = this._viewerSlideIdx || 0;
      const baseFrom = this._viewerBlankRiffleActive && typeof this._viewerBlankRiffleFloatIdx === 'number'
        ? this._viewerBlankRiffleFloatIdx
        : curIdx;
      const targetIdx = Math.max(0, Math.min(total - 1, Math.round(baseFrom) + sign * Math.max(1, pagesToAdvance)));
      if (targetIdx === curIdx && !this._viewerBlankRiffleActive) return;

      // 직전 비동기 switchSmartViewerSlide 대기열 무효화 및 가로 오프셋(dx) 즉시 정중앙(0px) 복원!
      this._viewerSwitchSeq = (this._viewerSwitchSeq || 0) + 1;
      if (!this._viewerBlankRiffleActive) {
        this._viewerBlankRiffleOriginIdx = curIdx;
      }
      this._commitPendingViewerCarouselImmediately(true);
      this._setSmartViewerCarouselAnimating(false);
      if (this._viewerSnapBackTimer) {
        clearTimeout(this._viewerSnapBackTimer);
        this._viewerSnapBackTimer = null;
      }
      this._stopSmartViewerInertia(true);
      this._clearSmartViewerPdfHiResTile(true);
      if (this._viewerBlankRiffleRafId) {
        cancelAnimationFrame(this._viewerBlankRiffleRafId);
        this._viewerBlankRiffleRafId = null;
      }
      this._viewerBlankRiffleActive = true;

      const stage = document.getElementById('smartNoteViewerStage');
      const badge = document.getElementById('smartNoteViewerRiffleBadge');
      const prevStage = document.getElementById('smartNoteViewerPrevStage');
      const nextStage = document.getElementById('smartNoteViewerNextStage');
      if (prevStage) prevStage.style.display = 'none';
      if (nextStage) nextStage.style.display = 'none';
      this._viewerPanX = 0;
      this._clampSmartViewerPan();
      if (stage) {
        stage.classList.add('is-riffle-blank');
      }
      this._applySmartViewerTransform();

      const renderRiffleBadge = (idxVal) => {
        if (!badge) return;
        const sl = slides[idxVal];
        const rawTitle = (sl && sl.slideTitle) ? String(sl.slideTitle).trim() : '';
        const mainText = /^p\.\d+$/i.test(rawTitle) ? rawTitle : `p.${idxVal + 1}`;
        badge.innerHTML = `<span class="riffle-page-main">${mainText}</span><span class="riffle-page-sub">${idxVal + 1} / ${total}</span>`;
        badge.style.display = 'flex';
      };

      const distPages = Math.max(1, Math.abs(targetIdx - baseFrom));
      const durMs = Math.min(900, Math.round(420 + distPages * 160));
      const startT = performance.now();
      this._viewerBlankRiffleStartIdx = baseFrom;
      this._viewerBlankRiffleTargetIdx = targetIdx;
      this._viewerBlankRiffleFloatIdx = baseFrom;
      renderRiffleBadge(Math.round(baseFrom));

      const stepRiffle = (now) => {
        if (!this._isSmartNoteViewerOverlayOpen()) {
          this._stopSmartViewerBlankRiffle(false);
          return;
        }
        const u = Math.max(0, Math.min(1, (now - startT) / durMs));
        const ease = 1 - Math.pow(1 - u, 1.85);
        const curFloat = baseFrom + (targetIdx - baseFrom) * ease;
        this._viewerBlankRiffleFloatIdx = curFloat;
        const roundedIdx = Math.max(0, Math.min(total - 1, Math.round(curFloat)));
        if (roundedIdx !== this._viewerSlideIdx) {
          this._viewerSlideIdx = roundedIdx;
          const curSl = slides[roundedIdx];
          this._syncSmartViewerThemeForSlide(curSl);
          this._syncSmartViewerHeaderControls(roundedIdx, total, curSl);
          renderRiffleBadge(roundedIdx);
        }
        if (u >= 1) {
          this._viewerSlideIdx = targetIdx;
          this._stopSmartViewerBlankRiffle(true);
          return;
        }
        this._viewerBlankRiffleRafId = requestAnimationFrame(stepRiffle);
      };
      this._viewerBlankRiffleRafId = requestAnimationFrame(stepRiffle);
    }

    _stopSmartViewerBlankRiffle(renderFinal = true) {
      const wasActive = Boolean(this._viewerBlankRiffleActive || this._viewerBlankRiffleRafId);
      this._viewerBlankRiffleActive = false;
      if (this._viewerBlankRiffleRafId) {
        cancelAnimationFrame(this._viewerBlankRiffleRafId);
        this._viewerBlankRiffleRafId = null;
      }
      const originIdx = this._viewerBlankRiffleOriginIdx;
      this._viewerBlankRiffleOriginIdx = null;
      const stage = (typeof document !== 'undefined') ? document.getElementById('smartNoteViewerStage') : null;
      const badge = (typeof document !== 'undefined') ? document.getElementById('smartNoteViewerRiffleBadge') : null;
      if (badge) badge.style.display = 'none';
      if (stage) stage.classList.remove('is-riffle-blank');
      this._viewerBlankRiffleTargetIdx = null;
      this._viewerBlankRiffleFloatIdx = null;
      if (wasActive && this._isSmartNoteViewerOverlayOpen()) {
        const viewport = (typeof document !== 'undefined') ? document.getElementById('smartNoteViewerViewport') : null;
        const { maxPanX } = this._getSmartViewerMaxPan(this._viewerBaseW, this._viewerBaseH, this._viewerZoom || 1.0, viewport);
        if (maxPanX <= 1) {
          this._viewerPanX = 0;
        }
        this._clampSmartViewerPan();
        this._applySmartViewerTransform();
      }
      if (wasActive && renderFinal && this._isSmartNoteViewerOverlayOpen() && this._viewerPkg) {
        const settleIdx = Math.max(0, Math.min((this._viewerPkg.playlistSlides.length || 1) - 1, this._viewerSlideIdx || 0));
        if (typeof originIdx === 'number' && originIdx !== settleIdx) {
          this._viewerSlideIdx = originIdx;
        }
        this.switchSmartViewerSlide(settleIdx, null, 0);
      }
      return { wasActive };
    }

    _putViewerPreloadedImageBounded(dataUrl, maxEntries = null) {
      if (!dataUrl || typeof dataUrl !== 'string' || dataUrl === '__SAME_AS_PDF_BOARD__' || dataUrl === this._getViewerTransparentSpacerGif()) return null;
      if (!this._viewerPreloadedImages) this._viewerPreloadedImages = new Map();
      const effMax = (typeof maxEntries === 'number' && maxEntries > 0)
        ? maxEntries
        : (this._isViewerTouchTabletOrMobile() ? 5 : 8);
      if (this._viewerPreloadedImages.has(dataUrl)) {
        const existing = this._viewerPreloadedImages.get(dataUrl);
        this._viewerPreloadedImages.delete(dataUrl);
        this._viewerPreloadedImages.set(dataUrl, existing);
        return existing;
      }
      while (this._viewerPreloadedImages.size >= effMax) {
        const oldestKey = this._viewerPreloadedImages.keys().next().value;
        if (oldestKey === undefined) break;
        const oldImg = this._viewerPreloadedImages.get(oldestKey);
        this._viewerPreloadedImages.delete(oldestKey);
        if (oldImg) {
          try {
            oldImg.onload = null;
            oldImg.onerror = null;
            oldImg.src = '';
          } catch (_) { }
        }
      }
      const im = new Image();
      im.decoding = 'async';
      im.src = dataUrl;
      im._decodePromise = (typeof im.decode === 'function')
        ? im.decode().catch(() => { })
        : Promise.resolve();
      this._viewerPreloadedImages.set(dataUrl, im);
      return im;
    }

    _clearSmartViewerPreloadedImages() {
      if (!this._viewerPreloadedImages) return;
      for (const im of this._viewerPreloadedImages.values()) {
        if (im) {
          try {
            im.onload = null;
            im.onerror = null;
            im.src = '';
          } catch (_) { }
        }
      }
      this._viewerPreloadedImages.clear();
    }

    _preloadSmartViewerSlides(pkg, centerIdx = null) {
      if (!pkg || !Array.isArray(pkg.playlistSlides) || !pkg.playlistSlides.length) return;
      const slides = pkg.playlistSlides;
      const baseIdx = Math.max(0, Math.min(slides.length - 1, typeof centerIdx === 'number' ? centerIdx : (pkg.currentIndex || 0)));
      const offsets = this._isViewerTouchTabletOrMobile() ? [-1, 1, 0] : [-2, 2, -1, 1, 0];
      for (let i = 0; i < offsets.length; i++) {
        const idx = baseIdx + offsets[i];
        if (idx < 0 || idx >= slides.length) continue;
        const src = this._getSlideViewerImageSrc(slides[idx]);
        if (src) {
          this._putViewerPreloadedImageBounded(src);
        }
      }
    }

    _setSmartViewerCarouselAnimating(enabled, durationMs = 400) {
      const ids = ['smartNoteViewerStage', 'smartNoteViewerPrevStage', 'smartNoteViewerNextStage'];
      const durStr = `${Math.max(180, Math.round(durationMs || 400))}ms`;
      ids.forEach((id) => {
        const el = document.getElementById(id);
        if (!el) return;
        if (enabled) {
          el.style.setProperty('--viewer-swipe-dur', durStr);
          el.classList.add('swipe-animating');
        } else {
          el.classList.remove('swipe-animating');
        }
      });
    }

    _markSmartViewerScrollInput() {
      this._viewerLastScrollInputAt = (typeof performance !== 'undefined' && typeof performance.now === 'function')
        ? performance.now()
        : Date.now();
    }

    _isSmartViewerActivelyScrolling() {
      if (this._viewerActivePointerCount > 0) return true;
      if (this._viewerInertiaRafId || this._viewerWheelGlideRafId || this._viewerPanFrameRafId) return true;
      const now = (typeof performance !== 'undefined' && typeof performance.now === 'function')
        ? performance.now()
        : Date.now();
      return Boolean(this._viewerLastScrollInputAt && (now - this._viewerLastScrollInputAt) < 460);
    }

    _isSmartViewerBusyForBackgroundWork(quietAfterSwitchMs = 160) {
      if (
        this._viewerCarouselTimer ||
        this._isViewerPinching ||
        this._viewerPinchSettleRafId ||
        this._viewerSwitchingSlide ||
        this._viewerPdfHiResTileTimer ||
        this._viewerPdfHiResInFlightKey ||
        this._isSmartViewerActivelyScrolling()
      ) {
        return true;
      }
      const now = (typeof performance !== 'undefined' && typeof performance.now === 'function')
        ? performance.now()
        : Date.now();
      return Boolean(this._viewerLastSlideSwitchAt && (now - this._viewerLastSlideSwitchAt) < quietAfterSwitchMs);
    }

    _scheduleSmartViewerPanFrame() {
      if (this._viewerPanFrameRafId) return;
      this._viewerPanFrameRafId = requestAnimationFrame(() => {
        this._viewerPanFrameRafId = null;
        const overlay = document.getElementById('smartNoteViewerOverlay');
        if (!overlay || overlay.style.display === 'none') return;
        this._applySmartViewerTransform({ panOnly: true });
      });
    }

    _stopSmartViewerWheelGlide() {
      if (this._viewerWheelGlideRafId) {
        cancelAnimationFrame(this._viewerWheelGlideRafId);
        this._viewerWheelGlideRafId = null;
      }
      this._viewerWheelTargetPanX = null;
      this._viewerWheelTargetPanY = null;
    }

    _startOrAddSmartViewerWheelGlide(addPanX = 0, addPanY = 0) {
      const viewport = document.getElementById('smartNoteViewerViewport');
      const { maxPanX, maxPanY } = this._getSmartViewerMaxPan(
        this._viewerBaseW,
        this._viewerBaseH,
        this._viewerZoom || 1.0,
        viewport
      );
      const baseTx = (typeof this._viewerWheelTargetPanX === 'number') ? this._viewerWheelTargetPanX : (this._viewerPanX || 0);
      const baseTy = (typeof this._viewerWheelTargetPanY === 'number') ? this._viewerWheelTargetPanY : (this._viewerPanY || 0);
      this._viewerWheelTargetPanX = maxPanX <= 0.5 ? 0 : Math.max(-maxPanX, Math.min(maxPanX, baseTx + addPanX));
      this._viewerWheelTargetPanY = maxPanY <= 0.5 ? 0 : Math.max(-maxPanY, Math.min(maxPanY, baseTy + addPanY));

      if (this._viewerWheelGlideRafId) return;
      let prevT = performance.now();
      const stepGlide = (now) => {
        const overlay = document.getElementById('smartNoteViewerOverlay');
        if (!overlay || overlay.style.display === 'none' || this._isViewerPinching) {
          this._stopSmartViewerWheelGlide();
          return;
        }
        const dt = Math.min(34, Math.max(4, now - prevT));
        prevT = now;
        const tx = (typeof this._viewerWheelTargetPanX === 'number') ? this._viewerWheelTargetPanX : (this._viewerPanX || 0);
        const ty = (typeof this._viewerWheelTargetPanY === 'number') ? this._viewerWheelTargetPanY : (this._viewerPanY || 0);
        const curX = this._viewerPanX || 0;
        const curY = this._viewerPanY || 0;
        const remX = tx - curX;
        const remY = ty - curY;
        if (Math.hypot(remX, remY) <= 0.45) {
          this._viewerPanX = tx;
          this._viewerPanY = ty;
          this._stopSmartViewerWheelGlide();
          this._applySmartViewerTransform();
          return;
        }
        const alpha = 1 - Math.pow(0.74, dt / 16.667);
        this._viewerPanX = curX + remX * alpha;
        this._viewerPanY = curY + remY * alpha;
        this._markSmartViewerScrollInput();
        this._applySmartViewerTransform({ panOnly: true });
        this._viewerWheelGlideRafId = requestAnimationFrame(stepGlide);
      };
      this._viewerWheelGlideRafId = requestAnimationFrame(stepGlide);
    }

    _stopSmartViewerInertia(stopWheelGlide = true) {
      const wasActive = Boolean(this._viewerInertiaRafId || (stopWheelGlide && this._viewerWheelGlideRafId));
      const speed = this._viewerInertiaRafId ? (this._viewerInertiaSpeed || 0) : 0;
      const vx = this._viewerInertiaRafId ? (this._viewerInertiaVx || 0) : 0;
      const vy = this._viewerInertiaRafId ? (this._viewerInertiaVy || 0) : 0;
      if (this._viewerInertiaRafId) {
        cancelAnimationFrame(this._viewerInertiaRafId);
        this._viewerInertiaRafId = null;
      }
      if (stopWheelGlide) {
        this._stopSmartViewerWheelGlide();
      }
      if (this._viewerPanFrameRafId) {
        cancelAnimationFrame(this._viewerPanFrameRafId);
        this._viewerPanFrameRafId = null;
      }
      if (this._viewerPinchSettleRafId) {
        cancelAnimationFrame(this._viewerPinchSettleRafId);
        this._viewerPinchSettleRafId = null;
      }
      if (this._viewerPanSettleTimer) {
        clearTimeout(this._viewerPanSettleTimer);
        this._viewerPanSettleTimer = null;
      }
      this._viewerInertiaSpeed = 0;
      this._viewerInertiaVx = 0;
      this._viewerInertiaVy = 0;
      return { wasActive, speed, vx, vy };
    }

    _scheduleSmartViewerPanSettle(delayMs = 85) {
      if (this._viewerPanSettleTimer) {
        clearTimeout(this._viewerPanSettleTimer);
      }
      this._viewerPanSettleTimer = setTimeout(() => {
        this._viewerPanSettleTimer = null;
        if (!this._isSmartNoteViewerOverlayOpen()) return;
        if (
          this._isViewerPinching ||
          this._viewerActivePointerCount > 0 ||
          this._viewerInertiaRafId ||
          this._viewerWheelGlideRafId ||
          this._viewerPanFrameRafId
        ) {
          return;
        }
        this._applySmartViewerTransform();
      }, delayMs);
    }

    _animateSmartViewerPinchSettle(fromPanX, fromPanY, toPanX, toPanY) {
      if (this._viewerPinchSettleRafId) {
        cancelAnimationFrame(this._viewerPinchSettleRafId);
        this._viewerPinchSettleRafId = null;
      }
      const durMs = 185;
      const startT = performance.now();
      this._viewerPanX = fromPanX;
      this._viewerPanY = fromPanY;
      const stepSettle = (now) => {
        const overlay = document.getElementById('smartNoteViewerOverlay');
        if (!overlay || overlay.style.display === 'none' || this._isViewerPinching) {
          this._viewerPinchSettleRafId = null;
          return;
        }
        const u = Math.max(0, Math.min(1, (now - startT) / durMs));
        const ease = 1 - Math.pow(1 - u, 3);
        if (u >= 1) {
          this._viewerPinchSettleRafId = null;
          this._viewerPanX = toPanX;
          this._viewerPanY = toPanY;
          this._applySmartViewerTransform();
          return;
        }
        this._viewerPanX = fromPanX + (toPanX - fromPanX) * ease;
        this._viewerPanY = fromPanY + (toPanY - fromPanY) * ease;
        this._applySmartViewerTransform();
        this._viewerPinchSettleRafId = requestAnimationFrame(stepSettle);
      };
      this._viewerPinchSettleRafId = requestAnimationFrame(stepSettle);
      this._applySmartViewerTransform();
    }

    _computeSmartViewerReleaseVelocity(samples, nowUp) {
      if (!Array.isArray(samples) || samples.length < 2) return { vx: 0, vy: 0 };
      const last = samples[samples.length - 1];
      if (!last || (nowUp - last.t) > 95) return { vx: 0, vy: 0 };
      for (let i = samples.length - 2; i >= 0; i--) {
        const s = samples[i];
        if ((last.t - s.t) >= 48) {
          if (Math.hypot(last.x - s.x, last.y - s.y) < 2.2) {
            return { vx: 0, vy: 0 };
          }
          break;
        }
      }
      let anchor = samples[samples.length - 2];
      for (let i = 0; i < samples.length - 1; i++) {
        const dtCandidate = last.t - samples[i].t;
        if (dtCandidate >= 12 && dtCandidate <= 90) {
          anchor = samples[i];
          break;
        }
      }
      const dt = last.t - anchor.t;
      if (dt < 4) return { vx: 0, vy: 0 };
      let vx = (last.x - anchor.x) / dt;
      let vy = (last.y - anchor.y) / dt;
      const mag = Math.hypot(vx, vy);
      const maxSpeed = 5.2;
      if (mag > maxSpeed) {
        vx = (vx / mag) * maxSpeed;
        vy = (vy / mag) * maxSpeed;
      }
      return { vx, vy };
    }

    _startSmartViewerInertia(initVx, initVy, verticalOnly = false) {
      this._stopSmartViewerInertia();
      this._setSmartViewerCarouselAnimating(false);
      let vx = verticalOnly ? 0 : (Number(initVx) || 0);
      let vy = Number(initVy) || 0;
      const mag = Math.hypot(vx, vy);
      if (mag < 0.16) {
        this._applySmartViewerTransform();
        return;
      }
      const maxSpeed = 5.4;
      if (mag > maxSpeed) {
        vx = (vx / mag) * maxSpeed;
        vy = (vy / mag) * maxSpeed;
      }
      this._viewerInertiaSpeed = Math.hypot(vx, vy);
      this._viewerInertiaVx = vx;
      this._viewerInertiaVy = vy;
      let prevT = performance.now();

      const step = (now) => {
        const overlay = document.getElementById('smartNoteViewerOverlay');
        if (!overlay || overlay.style.display === 'none' || document.body.classList.contains('viewer-graph-touch-mode') || this._isAudioReplayActive) {
          this._stopSmartViewerInertia();
          return;
        }
        const dt = Math.min(34, Math.max(6, now - prevT));
        prevT = now;
        const viewport = document.getElementById('smartNoteViewerViewport');
        const { maxPanX, maxPanY } = this._getSmartViewerMaxPan(
          this._viewerBaseW,
          this._viewerBaseH,
          this._viewerZoom || 1.0,
          viewport
        );

        if (verticalOnly || maxPanX <= 0.5) {
          this._viewerPanX = 0;
          vx = 0;
        } else {
          this._viewerPanX = (this._viewerPanX || 0) + vx * dt;
          if (this._viewerPanX <= -maxPanX) {
            this._viewerPanX = -maxPanX;
            vx = 0;
          } else if (this._viewerPanX >= maxPanX) {
            this._viewerPanX = maxPanX;
            vx = 0;
          }
        }

        if (maxPanY <= 0.5) {
          this._viewerPanY = 0;
          vy = 0;
        } else {
          this._viewerPanY = (this._viewerPanY || 0) + vy * dt;
          if (this._viewerPanY <= -maxPanY) {
            this._viewerPanY = -maxPanY;
            vy = 0;
          } else if (this._viewerPanY >= maxPanY) {
            this._viewerPanY = maxPanY;
            vy = 0;
          }
        }

        this._markSmartViewerScrollInput();
        this._applySmartViewerTransform({ panOnly: true });

        const decay = Math.pow(0.925, dt / 16.667);
        vx *= decay;
        vy *= decay;
        const nextSpeed = Math.hypot(vx, vy);
        this._viewerInertiaSpeed = nextSpeed;
        this._viewerInertiaVx = vx;
        this._viewerInertiaVy = vy;
        if (nextSpeed < 0.05) {
          this._viewerInertiaRafId = null;
          this._viewerInertiaSpeed = 0;
          this._viewerInertiaVx = 0;
          this._viewerInertiaVy = 0;
          this._applySmartViewerTransform();
          return;
        }
        this._viewerInertiaRafId = requestAnimationFrame(step);
      };

      this._viewerInertiaRafId = requestAnimationFrame(step);
    }

    _commitPendingViewerCarouselImmediately(lightweightInterrupt = false) {
      this._stopSmartViewerInertia();
      if (this._viewerCarouselTimer) {
        clearTimeout(this._viewerCarouselTimer);
        this._viewerCarouselTimer = null;
      }
      if (typeof this._viewerPendingCarouselCommit === 'function') {
        const fn = this._viewerPendingCarouselCommit;
        this._viewerPendingCarouselCommit = null;
        fn(Boolean(lightweightInterrupt));
      }
    }

    _scheduleDeferredSmartViewerPostTurnWork(targetIdx) {
      if (this._viewerDeferredPostTurnTimer) {
        clearTimeout(this._viewerDeferredPostTurnTimer);
        this._viewerDeferredPostTurnTimer = null;
      }
      if (this._viewerResizeRebakeTimer) {
        clearTimeout(this._viewerResizeRebakeTimer);
        this._viewerResizeRebakeTimer = null;
      }
      const runWhenQuiet = async () => {
        this._viewerDeferredPostTurnTimer = null;
        if (!this._isSmartNoteViewerOverlayOpen() || document.body.classList.contains('viewer-graph-touch-mode') || this._isAudioReplayActive) {
          return;
        }
        if (this._viewerSlideIdx !== targetIdx) return;
        if (this._isSmartViewerBusyForBackgroundWork(160)) {
          this._viewerDeferredPostTurnTimer = setTimeout(runWhenQuiet, 110);
          return;
        }
        const slides = (this._viewerPkg && Array.isArray(this._viewerPkg.playlistSlides)) ? this._viewerPkg.playlistSlides : null;
        const activeSl = slides ? slides[targetIdx] : null;
        if (activeSl && this._doesSlideViewerPaperNeedUpsize(activeSl, null, true)) {
          await this._ensureSlideViewerSnapshot(activeSl, { forceRebake: true, skipDecodeWait: true });
          if (!this._isSmartNoteViewerOverlayOpen() || this._viewerSlideIdx !== targetIdx || this._isAudioReplayActive) return;
          this._syncSmartViewerThemeForSlide(activeSl);
          this._renderSmartViewerHotspots(activeSl, targetIdx);
          this.fitSmartViewerStageToScreen(false, null, { preserveViewState: true });
        }
        if (this._viewerNeighborsSyncedIdx !== targetIdx) {
          this._syncSmartViewerNeighborStages(targetIdx);
        }
        this._evictDistantViewerSlideSnapshots(targetIdx, this._isViewerTouchTabletOrMobile() ? 1 : 3);
        this._prewarmNeighborSlideSnapshots(targetIdx);
      };
      this._viewerDeferredPostTurnTimer = setTimeout(runWhenQuiet, 140);
    }

    _invalidateSmartViewerViewportMetrics() {
      this._viewerCachedVpMetrics = null;
    }

    _getSmartViewerViewportMetrics(viewport = null) {
      if (this._viewerCachedVpMetrics) return this._viewerCachedVpMetrics;
      const vp = viewport || document.getElementById('smartNoteViewerViewport');
      const winW = (typeof window !== 'undefined' && window.innerWidth) ? window.innerWidth : 1280;
      const winH = (typeof window !== 'undefined' && window.innerHeight) ? window.innerHeight : 800;
      const isMobileViewport = (winW <= 768 || winH <= 500);
      const topGuard = (typeof this._getIosTopGuardPx === 'function') ? this._getIosTopGuardPx() : 0;
      const vpRect = (vp && typeof vp.getBoundingClientRect === 'function') ? vp.getBoundingClientRect() : null;
      const rawW = (vp && vp.clientWidth) ? vp.clientWidth : winW;
      const rawH = (vp && vp.clientHeight) ? vp.clientHeight : Math.max(160, winH - topGuard);
      const exactW = (vpRect && vpRect.width > 0) ? vpRect.width : rawW;
      const exactH = (vpRect && vpRect.height > 0) ? vpRect.height : rawH;
      const metrics = {
        rawW: Math.max(180, rawW),
        rawH: Math.max(160, rawH),
        exactW: Math.max(180, exactW),
        exactH: Math.max(160, exactH),
        isMobileViewport,
        edgePadY: isMobileViewport ? 0 : 16
      };
      this._viewerCachedVpMetrics = metrics;
      return metrics;
    }

    _calcSmartViewerFitSize(iw, ih, viewport = null, slide = null) {
      const m = this._getSmartViewerViewportMetrics(viewport);
      const padX = m.isMobileViewport ? 0 : 24;
      const padY = m.isMobileViewport ? 0 : 56;
      const vw = Math.max(180, m.rawW - padX);
      const vh = Math.max(160, m.rawH - padY);
      const safeW = Math.max(1, iw || 1000);
      const safeH = Math.max(1, ih || 700);
      let containScale = Math.min(vw / safeW, vh / safeH);

      // 🌟 세로형 시험지/PDF(safeH > safeW * 1.06)를 가로 화면(vw > vh * 1.02)에서 열 때:
      // PDF 통모드 슬라이드는 양옆 여백을 둔 가로폭 맞춤(100%) + 맨 위(상단) 시작으로 설정하고,
      // 일반 칠판/문제카드 판서 슬라이드는 가로맞춤/세로맞춤(containScale)으로 뷰어 한 화면에 100% 다 들어오도록 유지!
      const isPdfDocSlide = slide
        ? Boolean(
            slide.pdfPageBoardData ||
            slide.viewerSnapshotDataUrl === '__SAME_AS_PDF_BOARD__' ||
            (Array.isArray(slide.extraProblems) && slide.extraProblems.some(ep => ep && ep.isPdfPageCard))
          )
        : true;
      if (
        slide &&
        !isPdfDocSlide &&
        slide.viewerSmartBounds &&
        slide.viewerSmartBounds.isHomeScreen === false &&
        slide.viewerSmartBounds.logicalW > 0 &&
        slide.viewerSmartBounds.logicalH > 0 &&
        slide.viewerSmartBounds.logicalW < 420 &&
        slide.viewerSmartBounds.logicalH < 280
      ) {
        containScale = Math.min(
          containScale,
          slide.viewerSmartBounds.logicalW / safeW,
          slide.viewerSmartBounds.logicalH / safeH
        );
      }
      const isPortraitDoc = isPdfDocSlide && (safeH > safeW * 1.06);
      const isLandscapeScreen = vw > vh * 1.02;
      let fitScale = containScale;
      if (isPortraitDoc && isLandscapeScreen) {
        const maxReadableDocW = Math.max(1320, Math.round(vh * 1.18));
        const targetDocW = Math.min(vw, maxReadableDocW);
        fitScale = Math.max(containScale, targetDocW / safeW);
      }

      const displayW = Math.max(2, Math.round((safeW * fitScale) / 2) * 2);
      const displayH = Math.max(2, Math.round((safeH * fitScale) / 2) * 2);
      const rawMinZoom = Math.min(1.0, vw / displayW, vh / displayH);
      const minZoom = (rawMinZoom > 0.97)
        ? 1.0
        : Math.max(0.25, Math.round(rawMinZoom * 1000) / 1000);
      const isWidthFitScrollable = displayH > (m.rawH - m.edgePadY * 2 + 1);
      return { displayW, displayH, minZoom, isWidthFitScrollable };
    }

    _getSmartViewerMaxPan(baseW = this._viewerBaseW, baseH = this._viewerBaseH, zoom = (this._viewerZoom || 1.0), viewport = null) {
      const m = this._getSmartViewerViewportMetrics(viewport);
      const vw = m.rawW;
      const vh = m.rawH;
      const zoomedW = Math.max(2, (baseW || 1000) * zoom);
      const zoomedH = Math.max(2, (baseH || 700) * zoom);
      const maxPanX = zoomedW > vw + 1 ? Math.max(0, (zoomedW - vw) / 2) : 0;
      const maxPanY = zoomedH > (vh - m.edgePadY * 2 + 1)
        ? Math.max(0, (zoomedH - vh) / 2 + m.edgePadY)
        : 0;
      return { maxPanX, maxPanY, vw, vh, zoomedW, zoomedH };
    }

    _resolveNeighborViewerZoom(neighborMinZoom = 1.0, neighborBaseW = null, sourceZoom = (this._viewerZoom || 1.0), sourceMinZoom = (this._viewerMinZoom || 1.0), sourceMaxPanX = null, viewport = null) {
      const safeNeighborMin = Number.isFinite(neighborMinZoom) && neighborMinZoom > 0 ? neighborMinZoom : 1.0;
      const maxZ = this._viewerMaxZoom || 3.5;
      const currZ = Number.isFinite(sourceZoom) && sourceZoom > 0 ? sourceZoom : 1.0;
      const effSourceMaxPanX = typeof sourceMaxPanX === 'number'
        ? sourceMaxPanX
        : this._getSmartViewerMaxPan(this._viewerBaseW, this._viewerBaseH, currZ, viewport).maxPanX;

      if (effSourceMaxPanX > 1) return 1.0;

      if (currZ > 1.02) {
        const vw = this._getSmartViewerViewportMetrics(viewport).rawW;
        const nbW = neighborBaseW || this._viewerBaseW || vw;
        if (nbW * currZ <= vw + 1) {
          return Math.min(maxZ, currZ);
        }
        return 1.0;
      }

      if (currZ >= 0.98) return 1.0;

      if (sourceMinZoom < 0.98 && Math.abs(currZ - sourceMinZoom) <= 0.025) {
        return safeNeighborMin;
      }
      return Math.max(safeNeighborMin, Math.min(1.0, currZ));
    }

    _getSmartViewerSlideStride(viewport = null, neighborWOverride = null, currVisualWOverride = null) {
      const m = this._getSmartViewerViewportMetrics(viewport);
      const vw = Math.max(280, m.rawW);
      const zoom = this._viewerZoom || 1.0;
      const currW = Math.max(200, currVisualWOverride || Math.round((this._viewerBaseW || vw) * zoom));
      const neighborW = Math.max(200, neighborWOverride || currW);
      const pageGap = m.isMobileViewport ? 14 : 22;
      const minByPages = Math.round((currW + neighborW) / 2) + pageGap;
      const minByViewportEdge = Math.round((vw + neighborW) / 2) + 4;
      return Math.max(minByPages, minByViewportEdge);
    }

    _resolveSlideViewerIsLightTheme(slide) {
      if (!slide) {
        return (typeof document !== 'undefined' && document.body)
          ? document.body.classList.contains('theme-light')
          : true;
      }
      if (slide.isMonochromeMode) return true;
      if (slide.themeKey && this.canvasThemes && this.canvasThemes[slide.themeKey]) {
        return Boolean(this.canvasThemes[slide.themeKey].isLight);
      }
      if (typeof slide._viewerIsLightTheme === 'boolean') return slide._viewerIsLightTheme;
      if (slide.pdfPageBoardData) return true;
      return (typeof document !== 'undefined' && document.body)
        ? document.body.classList.contains('theme-light')
        : true;
    }

    _syncSmartViewerThemeForSlide(slide) {
      if (typeof document === 'undefined' || !document.body) return;
      const isLight = this._resolveSlideViewerIsLightTheme(slide);
      document.body.classList.toggle('theme-light', isLight);
      if (typeof this._syncIosTopGuardColor === 'function') {
        this._syncIosTopGuardColor();
      }
    }

    async _runExclusiveViewerSnapshotTask(taskFn) {
      const prev = this._viewerSnapshotMutexPromise || Promise.resolve();
      const next = prev.catch(() => { }).then(() => taskFn());
      this._viewerSnapshotMutexPromise = next;
      try {
        return await next;
      } finally {
        if (this._viewerSnapshotMutexPromise === next) {
          this._viewerSnapshotMutexPromise = null;
        }
      }
    }

    _evictDistantViewerSlideSnapshots(centerIdx = this._viewerSlideIdx, keepRadius = 4) {
      if (!this._viewerPkg || !Array.isArray(this._viewerPkg.playlistSlides)) return;
      const slides = this._viewerPkg.playlistSlides;
      if (slides.length <= keepRadius * 2 + 1) return;
      const safeCenter = typeof centerIdx === 'number' ? centerIdx : 0;
      for (let i = 0; i < slides.length; i++) {
        if (Math.abs(i - safeCenter) <= keepRadius) continue;
        const sl = slides[i];
        if (!sl) continue;
        const canRebake = Boolean(
          sl.historyJson ||
          sl.pdfPageBoardData ||
          sl.primaryProblemCard ||
          (Array.isArray(sl.extraProblems) && sl.extraProblems.length > 0) ||
          sl.primaryGraphCard ||
          (Array.isArray(sl.extraGraphs) && sl.extraGraphs.length > 0) ||
          sl.graphs
        );
        if (!canRebake) continue;
        if (sl._viewerBlobUrl || sl._viewerPaperBlobUrl || sl._viewerPaperCanvas) {
          this._revokeSlideViewerBlobUrl(sl);
        }
        if (sl._viewerDynamicSnapGenerated && sl.viewerSnapshotDataUrl) {
          if (!(sl.pdfPageBoardData && sl.viewerSnapshotDataUrl === sl.pdfPageBoardData.dataUrl)) {
            const oldUrl = sl.viewerSnapshotDataUrl;
            sl.viewerSnapshotDataUrl = '';
            if (this._viewerPreloadedImages && this._viewerPreloadedImages.has(oldUrl)) {
              const oldImg = this._viewerPreloadedImages.get(oldUrl);
              this._viewerPreloadedImages.delete(oldUrl);
              if (oldImg) {
                try { oldImg.onload = null; oldImg.onerror = null; oldImg.src = ''; } catch (_) { }
              }
            }
          }
        }
      }
    }

    _isViewerSlideOutsideKeepRadius(slide) {
      if (!slide || !this._viewerPkg || !Array.isArray(this._viewerPkg.playlistSlides)) return false;
      const slides = this._viewerPkg.playlistSlides;
      const keepRadius = this._isViewerTouchTabletOrMobile() ? 1 : 3;
      if (slides.length <= keepRadius * 2 + 1) return false;
      const sIdx = slides.indexOf(slide);
      if (sIdx < 0) return false;
      const curIdx = typeof this._viewerSlideIdx === 'number' ? this._viewerSlideIdx : 0;
      return Math.abs(sIdx - curIdx) > keepRadius;
    }

    async _ensureSlideViewerSnapshot(slide, options = null) {
      if (!slide) return false;
      if (slide._needsRefVisualHydration && this._viewerPkg) {
        const hydOk = await this._ensurePlaylistSlideVisualHydrated(this._viewerPkg, slide);
        if (!hydOk) return false;
      }
      const forceRebake = Boolean(options && options.forceRebake);
      const isPrewarm = Boolean(options && options.isPrewarm);
      const skipDecodeWait = Boolean(isPrewarm || (options && options.skipDecodeWait));
      const allowPendingPlaceholder = Boolean(options && options.allowPendingPlaceholder);
      if (slide._viewerPaperRenderPromise) {
        const inflightRes = await slide._viewerPaperRenderPromise;
        if (
          inflightRes === true &&
          this._getSlideViewerImageSrc(slide) &&
          (!slide._viewerPendingAsyncPaper || allowPendingPlaceholder) &&
          (!forceRebake || !this._doesSlideViewerPaperNeedUpsize(slide, null, !isPrewarm))
        ) {
          return inflightRes;
        }
      }
      if (!forceRebake && this._getSlideViewerImageSrc(slide) && (!slide._viewerPendingAsyncPaper || allowPendingPlaceholder)) {
        if (typeof slide._viewerIsLightTheme !== 'boolean') {
          slide._viewerIsLightTheme = this._resolveSlideViewerIsLightTheme(slide);
        }
        const readySrc = this._getSlideViewerImageSrc(slide);
        if (readySrc && readySrc !== this._getViewerTransparentSpacerGif()) {
          const preImg = this._putViewerPreloadedImageBounded(readySrc);
          if (!skipDecodeWait && preImg && preImg._decodePromise) {
            await Promise.race([preImg._decodePromise, new Promise((r) => setTimeout(r, 40))]);
          }
        }
        return true;
      }

      if (isPrewarm && this._isSmartViewerBusyForBackgroundWork(160)) {
        return 'ABORTED_BUSY';
      }

      const renderJob = (async () => {
        if (this._isViewerSlideOutsideKeepRadius(slide)) {
          if (slide._viewerPendingAsyncPaper) slide._viewerPendingAsyncPaper = false;
          return false;
        }
        const effFilter = (this._viewerPkg && this._viewerPkg.exportFilter) || null;
        if (slide.viewerSnapshotDataUrl === '__SAME_AS_PDF_BOARD__' || this._isPureUnannotatedPdfPageSlide(slide, effFilter)) {
          this._applyFastPdfBoardViewerSnapshot(slide);
          slide._viewerIsLightTheme = this._resolveSlideViewerIsLightTheme(slide);
          try {
            Object.defineProperty(slide, '_viewerUsesVectorInk', { value: false, writable: true, configurable: true, enumerable: false });
          } catch (_) {
            slide._viewerUsesVectorInk = false;
          }
          if (slide.pdfPageBoardData && slide.pdfPageBoardData.dataUrl) {
            const fastBlobUrl = await this._dataUrlToViewerBlobUrl(slide.pdfPageBoardData.dataUrl);
            if (fastBlobUrl && fastBlobUrl.startsWith('blob:')) {
              this._setSlideViewerBlobUrl(slide, fastBlobUrl);
            }
          }
        } else if (this._canBakeAnnotatedPdfBoardDirect(slide, effFilter)) {
          if (this._isViewerSlideOutsideKeepRadius(slide)) {
            if (slide._viewerPendingAsyncPaper) slide._viewerPendingAsyncPaper = false;
            return false;
          }
          const splitOk = await this._prepareAnnotatedPdfBoardSlideSplit(slide, effFilter, options);
          if (splitOk === 'ABORTED_BUSY') {
            return 'ABORTED_BUSY';
          }
          if (!splitOk) {
            await this._runExclusiveViewerSnapshotTask(async () => {
              if (!this._isSmartNoteViewerOverlayOpen() || this.isStudentAudioVideoOnlyMode || this._isAudioReplayActive) return;
              if (this._isViewerSlideOutsideKeepRadius(slide)) {
                if (slide._viewerPendingAsyncPaper) slide._viewerPendingAsyncPaper = false;
                return;
              }
              if (!forceRebake && this._getSlideViewerImageSrc(slide) && !slide._viewerPendingAsyncPaper) return;
              await this._bakeGeneralSlideViewerSnapshot(slide, effFilter);
            });
          }
        } else {
          await this._runExclusiveViewerSnapshotTask(async () => {
            if (!this._isSmartNoteViewerOverlayOpen() || this.isStudentAudioVideoOnlyMode || this._isAudioReplayActive) return;
            if (this._isViewerSlideOutsideKeepRadius(slide)) {
              if (slide._viewerPendingAsyncPaper) slide._viewerPendingAsyncPaper = false;
              return;
            }
            if (!forceRebake && this._getSlideViewerImageSrc(slide) && !slide._viewerPendingAsyncPaper) return;
            await this._bakeGeneralSlideViewerSnapshot(slide, effFilter);
          });
        }

        if (this._isViewerSlideOutsideKeepRadius(slide)) {
          this._revokeSlideViewerBlobUrl(slide);
          this._evictDistantViewerSlideSnapshots(
            this._viewerSlideIdx || 0,
            this._isViewerTouchTabletOrMobile() ? 1 : 3
          );
          return false;
        }
        const finalSrc = this._getSlideViewerImageSrc(slide);
        if (!finalSrc || (slide._viewerPendingAsyncPaper && !allowPendingPlaceholder)) {
          if (slide._viewerPendingAsyncPaper) slide._viewerPendingAsyncPaper = false;
          return false;
        }
        if (finalSrc !== this._getViewerTransparentSpacerGif()) {
          const preImg = this._putViewerPreloadedImageBounded(finalSrc);
          if (!skipDecodeWait && preImg && preImg._decodePromise) {
            await Promise.race([preImg._decodePromise, new Promise((r) => setTimeout(r, 40))]);
          }
        }
        return true;
      })();

      try {
        Object.defineProperty(slide, '_viewerPaperRenderPromise', {
          value: renderJob,
          writable: true,
          configurable: true,
          enumerable: false
        });
      } catch (_) {
        slide._viewerPaperRenderPromise = renderJob;
      }
      try {
        return await renderJob;
      } finally {
        if (slide._viewerPaperRenderPromise === renderJob) {
          slide._viewerPaperRenderPromise = null;
        }
      }
    }

    async _bakeGeneralSlideViewerSnapshot(slide, effFilter = null) {
      if (!slide || this.isStudentAudioVideoOnlyMode || this._isAudioReplayActive) return;
      this._viewerDidMutateLiveWorkspace = true;
      if (this._viewerPkg) this._viewerPkg._didMutateLiveWorkspace = true;
      const prevStickerHotspots = Array.isArray(slide.viewerStickerHotspots) ? slide.viewerStickerHotspots : null;
      const slides = (this._viewerPkg && Array.isArray(this._viewerPkg.playlistSlides))
        ? this._viewerPkg.playlistSlides
        : null;
      const activeSlide = (this._isSmartNoteViewerOverlayOpen() && slides && slides[this._viewerSlideIdx])
        ? slides[this._viewerSlideIdx]
        : null;
      const isBackgroundBake = Boolean(activeSlide && activeSlide !== slide);
      const origEditorSw = this.screenWidth;
      const origEditorSh = this.screenHeight;

      let snap = null;
      let cleanupBaseCropOverrides = null;
      let bakeStageW = 0;
      let bakeStageH = 0;
      const prevExportTransp = this.exportTransparent;
      try {
        this._deserializeSlideForViewerTask(slide);
        const resolvedSt = this._resolveSlideViewerTargetStageSize(slide);
        bakeStageW = resolvedSt.w;
        bakeStageH = resolvedSt.h;
        this._setSlideViewerBakedStageMeta(slide, bakeStageW, bakeStageH);
        this._applyViewerLogicalStageSizeAndSyncCards(bakeStageW, bakeStageH);

        const bakedIsLight = (typeof document !== 'undefined' && document.body)
          ? document.body.classList.contains('theme-light')
          : this._resolveSlideViewerIsLightTheme(slide);
        slide._viewerIsLightTheme = bakedIsLight;

        if (isBackgroundBake) {
          this._syncSmartViewerThemeForSlide(activeSlide);
        }
        await this._waitForSlideImagesReady();
        if (this.isStudentAudioVideoOnlyMode || this._isAudioReplayActive) return;
        this._applyViewerLogicalStageSizeAndSyncCards(bakeStageW, bakeStageH);

        if (typeof document !== 'undefined' && document.body) {
          document.body.classList.toggle('theme-light', bakedIsLight);
        }
        this.exportTransparent = false;
        const activeFilterForBase = effFilter || this.exportFilter || { includeProblem: true, includeGraph: true, includeInk: true };
        const baseBounds = this.getSmartExportBounds(activeFilterForBase);
        if (baseBounds) {
          slide.viewerSmartBounds = baseBounds;
        }
        const boundW = (baseBounds && baseBounds.width > 0) ? baseBounds.width : Math.max(320, bakeStageW || 1280);
        const boundH = (baseBounds && baseBounds.height > 0) ? baseBounds.height : Math.max(240, bakeStageH || 720);
        const fit = this._calcSmartViewerFitSize(boundW, boundH, null, slide);
        const { bakeDpr, useWebKitCap, maxSnapSide, maxSnapArea } = this._getSmartViewerDprProfile(false);
        const targetPxW = Math.max(64, Math.round(fit.displayW * bakeDpr));
        const rawFitScale = targetPxW / Math.max(1, boundW);
        const sideCapScale = maxSnapSide / Math.max(1, boundW, boundH);
        const areaCapScale = Math.sqrt(maxSnapArea / Math.max(1, boundW * boundH));
        const effBakeScale = Math.max(0.2, Math.min(rawFitScale, sideCapScale, areaCapScale));
        const cropVecScale = Math.min(useWebKitCap ? 2.6 : 3.2, Math.max(2.0, effBakeScale * 1.75));
        const bakedBgFill = this.isMonochromeMode
          ? '#ffffff'
          : ((this.canvasThemes && this.canvasThemes[this.currentThemeKey] && this.canvasThemes[this.currentThemeKey].bg)
              || (bakedIsLight ? '#ffffff' : '#13151a'));
        cleanupBaseCropOverrides = await this._prepareViewerPdfCropVectorOverrides({
          activeFilter: activeFilterForBase,
          cropX: baseBounds ? baseBounds.x : 0,
          cropY: baseBounds ? baseBounds.y : 0,
          vecScaleX: cropVecScale,
          vecScaleY: cropVecScale,
          visRect: null,
          cameraAlreadyShifted: false
        });
        this._applyViewerLogicalStageSizeAndSyncCards(bakeStageW, bakeStageH);
        snap = this.captureCurrentSlideViewerSnapshot(effFilter, false, {
          skipDataUrl: true,
          forViewerFitBase: true,
          targetPxW,
          maxSnapSide,
          maxSnapArea
        });
        if (snap && snap.canvas) {
          snap.canvas._bgFill = bakedBgFill;
        }
      } finally {
        this.exportTransparent = prevExportTransp;
        if (typeof cleanupBaseCropOverrides === 'function') {
          cleanupBaseCropOverrides();
          cleanupBaseCropOverrides = null;
        }
        if (!this.isStudentAudioVideoOnlyMode && !this._isAudioReplayActive) {
          this._restoreEditorLogicalStageSizeAfterViewerTask(origEditorSw, origEditorSh);
        }
        if (isBackgroundBake && activeSlide) {
          this._syncSmartViewerThemeForSlide(activeSlide);
        }
      }

      if (snap) {
        if (
          prevStickerHotspots &&
          Array.isArray(snap.stickerHotspots) &&
          prevStickerHotspots.length === snap.stickerHotspots.length
        ) {
          for (let si = 0; si < snap.stickerHotspots.length; si++) {
            if (prevStickerHotspots[si] && prevStickerHotspots[si].revealed) {
              snap.stickerHotspots[si].revealed = true;
            }
          }
        }
        // 🌟 [통PDF와 100% 동일한 무손실 1:1 물리 픽셀 종이 캔버스 직결]:
        // JPEG 손실 압축(toBlob)과 <img> 비정수 축소 흐림을 완전히 제거하고 #smartNoteViewerPaperCanvas에 직결!
        this._setSlideViewerPaperCanvas(slide, snap.canvas);
        slide.viewerSnapshotWidth = snap.width;
        slide.viewerSnapshotHeight = snap.height;
        slide.viewerGraphHotspots = snap.hotspots;
        slide.viewerStickerHotspots = snap.stickerHotspots;
        slide.viewerSmartBounds = snap.smartBounds;
        slide._viewerHiResRendered = true;
        slide._viewerDynamicSnapGenerated = true;
        if (!isBackgroundBake) {
          this._viewerCompositeMountedSlide = slide;
          this._viewerCompositeSmartBounds = snap.smartBounds;
          this._viewerCompositeScreenSig = `${bakeStageW}x${bakeStageH}`;
        } else {
          this._viewerCompositeMountedSlide = null;
          this._viewerCompositeSmartBounds = null;
        }
        if (this._isSmartNoteViewerOverlayOpen() && typeof this._releaseEditorIdleCanvasesForViewer === 'function') {
          this._releaseEditorIdleCanvasesForViewer();
        }
      }
    }

    _syncSmartViewerNeighborStages(centerIdx = this._viewerSlideIdx) {
      this._viewerNeighborsSyncedIdx = centerIdx;
      const viewport = document.getElementById('smartNoteViewerViewport');
      const prevStage = document.getElementById('smartNoteViewerPrevStage');
      const prevImg = document.getElementById('smartNoteViewerPrevImg');
      const prevPaper = document.getElementById('smartNoteViewerPrevPaperCanvas');
      const prevInk = document.getElementById('smartNoteViewerPrevInkCanvas');
      const nextStage = document.getElementById('smartNoteViewerNextStage');
      const nextImg = document.getElementById('smartNoteViewerNextImg');
      const nextPaper = document.getElementById('smartNoteViewerNextPaperCanvas');
      const nextInk = document.getElementById('smartNoteViewerNextInkCanvas');
      const slides = (this._viewerPkg && Array.isArray(this._viewerPkg.playlistSlides)) ? this._viewerPkg.playlistSlides : [];

      const bindNeighborStage = (stageEl, imgEl, paperEl, inkEl, neighborSlide) => {
        if (!stageEl || !imgEl) return;
        const nSrc = this._getSlideViewerImageSrc(neighborSlide);
        if (neighborSlide && nSrc) {
          const applyNeighborDataset = (fit) => {
            stageEl.dataset.fitW = String(fit.displayW);
            stageEl.dataset.fitH = String(fit.displayH);
            stageEl.dataset.minZoom = String(fit.minZoom);
            const nZoom = this._resolveNeighborViewerZoom(fit.minZoom, fit.displayW);
            const nW = Math.max(2, Math.round((fit.displayW * nZoom) / 2) * 2);
            const nH = Math.max(2, Math.round((fit.displayH * nZoom) / 2) * 2);
            imgEl.style.width = `${nW}px`;
            imgEl.style.height = `${nH}px`;
            this._paintViewerPaperCanvas(paperEl, neighborSlide, nW, nH, true);
            this._renderViewerPdfInkCanvas(inkEl, neighborSlide, nW, nH, true);
          };
          stageEl.dataset.ready = '1';
          if (imgEl.getAttribute('src') !== nSrc && imgEl.src !== nSrc) {
            imgEl.onload = () => {
              const fit = this._calcSmartViewerFitSize(
                neighborSlide.viewerSnapshotWidth || imgEl.naturalWidth || this._viewerBaseW || 1000,
                neighborSlide.viewerSnapshotHeight || imgEl.naturalHeight || this._viewerBaseH || 700,
                viewport,
                neighborSlide
              );
              applyNeighborDataset(fit);
              if (Math.abs(this._viewerPanX || 0) >= 1) {
                this._applySmartViewerTransform();
              }
            };
            imgEl.src = nSrc;
          }
          const fit = this._calcSmartViewerFitSize(
            neighborSlide.viewerSnapshotWidth || imgEl.naturalWidth || this._viewerBaseW || 1000,
            neighborSlide.viewerSnapshotHeight || imgEl.naturalHeight || this._viewerBaseH || 700,
            viewport,
            neighborSlide
          );
          applyNeighborDataset(fit);
        } else {
          stageEl.dataset.ready = '0';
          stageEl.dataset.fitW = '';
          stageEl.dataset.fitH = '';
          stageEl.dataset.minZoom = '';
          stageEl.style.display = 'none';
          this._paintViewerPaperCanvas(paperEl, null, 0, 0, true);
          this._renderViewerPdfInkCanvas(inkEl, null, 0, 0, true);
        }
      };

      bindNeighborStage(prevStage, prevImg, prevPaper, prevInk, centerIdx > 0 ? slides[centerIdx - 1] : null);
      bindNeighborStage(nextStage, nextImg, nextPaper, nextInk, centerIdx < slides.length - 1 ? slides[centerIdx + 1] : null);
      this._applySmartViewerTransform();
    }

    async _prewarmNeighborSlideSnapshots(centerIdx) {
      if (!this._viewerPkg || !Array.isArray(this._viewerPkg.playlistSlides)) return;
      const slides = this._viewerPkg.playlistSlides;
      if (slides.length <= 1) return;
      const token = (this._viewerPrewarmToken = (this._viewerPrewarmToken || 0) + 1);
      const neighborIndices = (this._isViewerTouchTabletOrMobile()
        ? [centerIdx + 1, centerIdx - 1]
        : [centerIdx + 1, centerIdx - 1, centerIdx + 2]
      ).filter(i => i >= 0 && i < slides.length);
      const missing = neighborIndices.filter(i => slides[i] && (
        !this._getSlideViewerImageSrc(slides[i]) ||
        slides[i]._viewerPendingAsyncPaper ||
        this._doesSlideViewerPaperNeedUpsize(slides[i])
      ));
      if (!missing.length) return;

      const waitQuietWindow = async () => {
        while (this._viewerPrewarmToken === token && this._isSmartViewerBusyForBackgroundWork(160)) {
          await new Promise((r) => setTimeout(r, 90));
        }
      };

      const prewarmTask = (async () => {
        await waitQuietWindow();
        if (this._viewerPrewarmToken !== token) return;
        const overlay = document.getElementById('smartNoteViewerOverlay');
        if (!overlay || overlay.style.display === 'none' || document.body.classList.contains('viewer-graph-touch-mode') || this._isAudioReplayActive) return;

        let generatedAny = false;
        let idxCursor = 0;
        while (idxCursor < missing.length && this._viewerPrewarmToken === token) {
          await waitQuietWindow();
          if (this._viewerPrewarmToken !== token) return;
          if (!overlay || overlay.style.display === 'none' || document.body.classList.contains('viewer-graph-touch-mode') || this._isAudioReplayActive) return;
          const nIdx = missing[idxCursor];
          const needUpsize = Boolean(slides[nIdx] && this._doesSlideViewerPaperNeedUpsize(slides[nIdx]));
          const res = await this._ensureSlideViewerSnapshot(slides[nIdx], { isPrewarm: true, forceRebake: needUpsize });
          if (res === 'ABORTED_BUSY') {
            await new Promise((r) => setTimeout(r, 120));
            continue;
          }
          generatedAny = true;
          idxCursor++;
          await new Promise((r) => setTimeout(r, 40));
        }
        if (
          generatedAny &&
          this._viewerPrewarmToken === token &&
          overlay &&
          overlay.style.display !== 'none' &&
          !document.body.classList.contains('viewer-graph-touch-mode') &&
          !this._isAudioReplayActive &&
          slides[this._viewerSlideIdx]
        ) {
          await waitQuietWindow();
          if (this._viewerPrewarmToken !== token) return;
          this._syncSmartViewerThemeForSlide(slides[this._viewerSlideIdx]);
          this._syncSmartViewerNeighborStages(this._viewerSlideIdx);
        }
      })();
      this._inflightViewerPrewarmPromise = prewarmTask;
      try {
        await prewarmTask;
      } finally {
        if (this._inflightViewerPrewarmPromise === prewarmTask) {
          this._inflightViewerPrewarmPromise = null;
        }
      }
    }

    _renderSmartViewerHotspots(slide, idx) {
      const hotspotsEl = document.getElementById('smartNoteViewerHotspots');
      if (!hotspotsEl) return;
      if (hotspotsEl.firstChild) hotspotsEl.textContent = '';
      if (!slide) return;

      const hotspots = Array.isArray(slide.viewerGraphHotspots) ? slide.viewerGraphHotspots : [];
      hotspots.forEach((hs) => {
        if (!hs || !hs.graphSnapshot) return;
        const box = document.createElement('div');
        box.className = 'viewer-graph-hotspot';
        box.style.left = `${(hs.nx * 100).toFixed(2)}%`;
        box.style.top = `${(hs.ny * 100).toFixed(2)}%`;
        box.style.width = `${(hs.nw * 100).toFixed(2)}%`;
        box.style.height = `${(hs.nh * 100).toFixed(2)}%`;
        box.title = '';

        box.onclick = (e) => {
          e.stopPropagation();
          if (this._viewerSuppressHotspotClickUntil && performance.now() < this._viewerSuppressHotspotClickUntil) {
            return;
          }
          this.enterViewerGraphTouchMode(hs, idx);
        };
        hotspotsEl.appendChild(box);
      });

      const stickerHotspots = Array.isArray(slide.viewerStickerHotspots) ? slide.viewerStickerHotspots : [];
      const refStageW = Math.max(240, this._viewerBaseW || Math.min(1200, (typeof window !== 'undefined' && window.innerWidth) || 960));
      const refStageH = Math.max(180, this._viewerBaseH || Math.min(840, (typeof window !== 'undefined' && window.innerHeight) || 680));
      stickerHotspots.forEach((sh) => {
        if (!sh) return;
        const estPxW = (Number(sh.nw) || 0) * refStageW;
        const estPxH = (Number(sh.nh) || 0) * refStageH;
        const isCompactSticker = Boolean(estPxW < 84 || estPxH < 40 || sh.nw < 0.085 || sh.nh < 0.055);
        const isTinySticker = Boolean(estPxW < 30 || estPxH < 22);
        const showTouchLabel = !isTinySticker && !isCompactSticker;
        const renderViewerBadgeHtml = (rev) => (typeof this.getStickerBadgeHtml === 'function')
          ? this.getStickerBadgeHtml(Boolean(rev), showTouchLabel)
          : (rev ? '' : (showTouchLabel ? '터치' : ''));
        const sBox = document.createElement('div');
        sBox.className = 'viewer-sticker-hotspot' +
          (isCompactSticker ? ' is-compact-sticker' : '') +
          (isTinySticker ? ' is-tiny-sticker' : '') +
          (sh.revealed ? ' revealed' : '');
        sBox.style.left = `${(sh.nx * 100).toFixed(2)}%`;
        sBox.style.top = `${(sh.ny * 100).toFixed(2)}%`;
        sBox.style.width = `${(sh.nw * 100).toFixed(2)}%`;
        sBox.style.height = `${(sh.nh * 100).toFixed(2)}%`;
        const b = document.createElement('span');
        b.className = 'card-sticker-badge';
        b.innerHTML = renderViewerBadgeHtml(sh.revealed);
        sBox.appendChild(b);
        sBox.onclick = (e) => {
          e.stopPropagation();
          if (this._viewerSuppressHotspotClickUntil && performance.now() < this._viewerSuppressHotspotClickUntil) {
            return;
          }
          sh.revealed = !sh.revealed;
          sBox.classList.toggle('revealed', sh.revealed);
          b.innerHTML = renderViewerBadgeHtml(sh.revealed);
        };
        hotspotsEl.appendChild(sBox);
      });
    }

    _isSmartViewerLocalPreviewPkg(pkg = this._viewerPkg) {
      if (pkg && pkg._isOriginSolutionOverlay) return true;
      return Boolean(
        pkg && (
          pkg._isLocalPreview ||
          pkg._isLocalDirectWorkspacePreview ||
          pkg._isLocalFilteredPreview ||
          pkg._isPromoBannerDraftPreview
        ) && !pkg._viewerShareUrl && !pkg._fromVaultPointer
      );
    }

    _syncSmartViewerEditOrCloseButtonUI(pkg = this._viewerPkg) {
      const btnEdit = (typeof document !== 'undefined') ? document.getElementById('btnViewerEnterEdit') : null;
      if (!btnEdit) return;
      const isLocalPreview = this._isSmartViewerLocalPreviewPkg(pkg);
      const iconPencil = btnEdit.querySelector('.viewer-edit-icon-pencil');
      const iconClose = btnEdit.querySelector('.viewer-edit-icon-close');
      const lblEl = document.getElementById('lblViewerEnterEdit') || btnEdit.querySelector('span');
      if (iconPencil) iconPencil.style.display = isLocalPreview ? 'none' : '';
      if (iconClose) iconClose.style.display = isLocalPreview ? '' : 'none';
      if (lblEl) lblEl.textContent = isLocalPreview ? '닫기' : '편집';
      btnEdit.title = isLocalPreview ? '미리보기 닫기 (ESC)' : '노트 편집';
    }

    _syncSmartViewerHeaderControls(idx, total, slide, didChangeSlide = false) {
      const btnWatchVideo = document.getElementById('btnViewerWatchVideo');
      const bottomFabWrap = document.getElementById('viewerBottomWatchVideoWrap');
      const pkgSlides = (this._viewerPkg && Array.isArray(this._viewerPkg.playlistSlides)) ? this._viewerPkg.playlistSlides : [];
      const hasSlideAudio = Boolean(slide && slide.audioSyncData && (Number(slide.audioSyncData.durationMs) > 0 || slide.audioSyncData._isLazyAudioStub));
      const hasAnyPkgAudio = hasSlideAudio || pkgSlides.some((s) => Boolean(s && s.audioSyncData && (Number(s.audioSyncData.durationMs) > 0 || s.audioSyncData._isLazyAudioStub)));
      if (bottomFabWrap) {
        bottomFabWrap.style.display = hasAnyPkgAudio ? 'inline-flex' : 'none';
      }
      if (btnWatchVideo) {
        btnWatchVideo.style.display = hasAnyPkgAudio ? 'inline-flex' : 'none';
        const shouldDisableBtn = !hasSlideAudio || Boolean(this._isEnteringAudioLecture);
        btnWatchVideo.disabled = shouldDisableBtn;
        btnWatchVideo.setAttribute('aria-disabled', shouldDisableBtn ? 'true' : 'false');
        btnWatchVideo.title = hasSlideAudio ? '해설 영상 보기' : '해설 영상 없음';
      }
      const btnShareLink = document.getElementById('btnViewerShareLink');
      if (btnShareLink) {
        const canShareLink = Boolean(this._getSmartViewerShareableUrl(this._viewerPkg));
        btnShareLink.style.display = canShareLink ? 'inline-flex' : 'none';
      }
      this._syncSmartViewerEditOrCloseButtonUI(this._viewerPkg);

      const navGroup = document.getElementById('viewerSlideNavGroup');
      const btnCounter = document.getElementById('btnViewerSlideCounter');
      const lblCounter = document.getElementById('lblViewerSlideCounter');
      const gridPopover = document.getElementById('viewerSlideGridPopover');
      const chipsBox = document.getElementById('viewerSlideChips');
      const btnPrev = document.getElementById('btnViewerPrevSlide');
      const btnNext = document.getElementById('btnViewerNextSlide');
      const btnEdgePrev = document.getElementById('btnViewerEdgePrev');
      const btnEdgeNext = document.getElementById('btnViewerEdgeNext');

      if (navGroup) navGroup.style.display = 'inline-flex';
      if (lblCounter) lblCounter.textContent = `${idx + 1} / ${total}`;
      if (btnCounter) {
        btnCounter.style.cursor = total > 1 ? 'pointer' : 'default';
        btnCounter.title = total > 1 ? '페이지 목록' : '현재 페이지';
      }
      if (gridPopover) gridPopover.style.display = 'none';
      if (btnPrev) {
        btnPrev.style.display = total > 1 ? 'inline-flex' : 'none';
        btnPrev.disabled = (idx <= 0);
      }
      if (btnNext) {
        btnNext.style.display = total > 1 ? 'inline-flex' : 'none';
        btnNext.disabled = (idx >= total - 1);
      }
      if (btnEdgePrev) {
        btnEdgePrev.style.display = total > 1 ? 'inline-flex' : 'none';
        btnEdgePrev.disabled = (idx <= 0);
      }
      if (btnEdgeNext) {
        btnEdgeNext.style.display = total > 1 ? 'inline-flex' : 'none';
        btnEdgeNext.disabled = (idx >= total - 1);
      }
      if (chipsBox && this._viewerPkg && Array.isArray(this._viewerPkg.playlistSlides)) {
        const slidesRef = this._viewerPkg.playlistSlides;
        const syncChipContent = (chipEl, sIdx) => {
          const sObj = slidesRef[sIdx];
          const sTitle = (sObj && sObj.slideTitle) ? String(sObj.slideTitle).trim() : '';
          const baseLbl = /^p\.\d+$/i.test(sTitle) ? sTitle : String(sIdx + 1);
          const hasAud = Boolean(sObj && sObj.audioSyncData && (Number(sObj.audioSyncData.durationMs) > 0 || sObj.audioSyncData._isLazyAudioStub));
          chipEl.classList.toggle('active', sIdx === idx);
          chipEl.classList.toggle('has-audio', hasAud);
          chipEl.title = hasAud ? `${baseLbl} (영상 포함)` : baseLbl;
          const sig = `${baseLbl}|${hasAud ? 1 : 0}`;
          if (chipEl._chipSig !== sig) {
            chipEl._chipSig = sig;
            chipEl.textContent = '';
            const numSpan = document.createElement('span');
            numSpan.textContent = baseLbl;
            chipEl.appendChild(numSpan);
            if (hasAud) {
              const audSpan = document.createElement('span');
              audSpan.className = 'viewer-slide-chip-audio-mark';
              audSpan.setAttribute('aria-hidden', 'true');
              audSpan.textContent = '▶';
              chipEl.appendChild(audSpan);
            }
          }
        };
        if (chipsBox.children.length === total) {
          for (let i = 0; i < total; i++) {
            syncChipContent(chipsBox.children[i], i);
          }
        } else {
          chipsBox.innerHTML = '';
          for (let i = 0; i < total; i++) {
            const chip = document.createElement('button');
            chip.type = 'button';
            chip.className = 'viewer-slide-chip';
            syncChipContent(chip, i);
            chip.onclick = (e) => {
              e.stopPropagation();
              if (gridPopover) gridPopover.style.display = 'none';
              this.switchSmartViewerSlide(i);
              this._refreshSmartViewerAutoHideIfVisible(3000);
            };
            chipsBox.appendChild(chip);
          }
        }
      }

      const overlay = document.getElementById('smartNoteViewerOverlay');
      // 🔇 몰입(숨김) 상태에서 스와이프로 페이지를 넘길 때: 영상 유무와 무관하게 툴바를 강제 깨우지 않고 조용히 미니 페이지 번호만 잠깐 표시!
      if (
        overlay &&
        overlay.classList.contains('viewer-immersive-fullscreen') &&
        !overlay.classList.contains('viewer-entry-gate-active') &&
        total > 1 &&
        didChangeSlide &&
        !this._viewerBlankRiffleActive
      ) {
        this._flashViewerFloatingPageToast(idx, total);
      } else if (didChangeSlide && this._isSmartViewerControlsVisible()) {
        this._refreshSmartViewerAutoHideIfVisible(3000);
      }
    }

    _releaseEditorIdleCanvasesForViewer() {
      // 🧹 iPadOS Safari WebKit 전체 캔버스 메모리 상한(288MB)을 여유 있게 확보하기 위해
      // 뷰어 열람 중 보이지 않는 뒤쪽 편집기의 대형 오버스캔 베이크 버퍼·고배율 타일·여분 PDF 캐시를 임시 반환합니다.
      if (this.inkBakeCanvas && this.inkBakeCanvas.width > 4) {
        try { this.inkBakeCanvas.width = 1; this.inkBakeCanvas.height = 1; } catch (_) { }
      }
      if (this.inkGraphBakeCanvas && this.inkGraphBakeCanvas.width > 4) {
        try { this.inkGraphBakeCanvas.width = 1; this.inkGraphBakeCanvas.height = 1; } catch (_) { }
      }
      if (this.sceneFreezeCanvas && this.sceneFreezeCanvas.width > 4) {
        try { this.sceneFreezeCanvas.width = 1; this.sceneFreezeCanvas.height = 1; } catch (_) { }
      }
      this._hasSceneFreeze = false;
      this._hasBakedStrokes = false;
      this._hasBakedBoardStrokes = false;
      this._hasBakedGraphStrokes = false;
      this._inkBakeDirty = true;
      this._inkBakeCamera = null;
      if (typeof this._invalidateInkOverview === 'function') {
        this._invalidateInkOverview(true);
      }
      if (typeof this._releaseAudioReplayInkCanvases === 'function') {
        this._releaseAudioReplayInkCanvases();
      }
      if (this._pdfBoardHiResTile && this._pdfBoardHiResTile.canvas) {
        try { this._pdfBoardHiResTile.canvas.width = 0; this._pdfBoardHiResTile.canvas.height = 0; } catch (_) { }
        this._pdfBoardHiResTile = null;
      }
      if (typeof this._invalidatePdfModalHiResTile === 'function') {
        this._invalidatePdfModalHiResTile(true);
      }
      if (typeof document !== 'undefined') {
        const modalCanvases = document.querySelectorAll('#pdfPagesContainer .pdf-page-canvas');
        for (let i = 0; i < modalCanvases.length; i++) {
          const mCv = modalCanvases[i];
          if (mCv && mCv.width > 4) {
            try { mCv.width = 1; mCv.height = 1; } catch (_) { }
            mCv._renderedZoom = null;
            mCv._renderedScale = null;
            mCv._hitMaxCap = false;
          }
        }
        if (this.pdfPageRenderStates) this.pdfPageRenderStates = {};
      }
      if (this._pdfPageCanvasCache && typeof this._pdfPageCanvasCache === 'object') {
        const keepCv = (this.pdfPageBoardData && this.pdfPageBoardData.canvas && !this.pdfPageBoardData.canvas._evicted)
          ? this.pdfPageBoardData.canvas
          : null;
        Object.keys(this._pdfPageCanvasCache).forEach((k) => {
          const cv = this._pdfPageCanvasCache[k];
          if (cv && cv !== keepCv) {
            cv._evicted = true;
            if (cv._mipCanvas) {
              try { cv._mipCanvas.width = 0; cv._mipCanvas.height = 0; } catch (_) { }
              cv._mipCanvas = null;
            }
            try { cv.width = 1; cv.height = 1; } catch (_) { }
            delete this._pdfPageCanvasCache[k];
          }
        });
        if (Array.isArray(this._pdfPageCanvasCacheOrder)) {
          this._pdfPageCanvasCacheOrder = this._pdfPageCanvasCacheOrder.filter(k => Boolean(this._pdfPageCanvasCache[k]));
        }
      }
    }

    async openSmartNoteViewer(pkg, forceNoteViewer = false) {
      if (!pkg || !Array.isArray(pkg.playlistSlides) || !pkg.playlistSlides.length) {
        this._clearSharedViewerBooting();
        return;
      }
      try {
        if (this._viewerPkg && this._viewerPkg !== pkg) {
          this._revokeAllViewerPkgBlobUrls(this._viewerPkg);
        }
        this._releaseEditorIdleCanvasesForViewer();
        this._invalidateSmartViewerViewportMetrics();
        this._restoreDeduplicatedSlideSnapshots(pkg);
        if (typeof this._mountEmbeddedPdfFromSlidesIfPresent === 'function') {
          await this._mountEmbeddedPdfFromSlidesIfPresent(pkg.playlistSlides);
        }
        this._commitPendingViewerCarouselImmediately();
        if (typeof this._resetSmartViewerGestureState === 'function') {
          this._resetSmartViewerGestureState();
        }
        if ((this.isAudioPlaying || this._isAudioReplayActive) && typeof this.stopAudioPlayback === 'function') {
          this.stopAudioPlayback(true);
        }
        this.exitStudentAudioVideoOnlyMode();
        if (this.virtualStylusEl) {
          this.virtualStylusEl.style.display = 'none';
        }
        if (typeof pkg._savedBodyThemeLight !== 'boolean') {
          pkg._savedBodyThemeLight = Boolean(typeof document !== 'undefined' && document.body && document.body.classList.contains('theme-light'));
        }
        if (
          !pkg._savedLocalInkColorPrefs &&
          (pkg._isLocalPreview || pkg._isLocalDirectWorkspacePreview || pkg._isLocalFilteredPreview || pkg._isPromoBannerDraftPreview || pkg._isOriginSolutionOverlay)
        ) {
          pkg._savedLocalInkColorPrefs = this._captureInkColorPrefsBackup();
        }
        this._viewerSavedBodyThemeLight = pkg._savedBodyThemeLight;
        this._viewerDidMutateLiveWorkspace = Boolean(pkg._didMutateLiveWorkspace);
        this._viewerPkg = pkg;
        if (!forceNoteViewer) {
          this._mobileViewerFsAttempted = false;
        }
        this._viewerZoom = 1.0;
        this._viewerMinZoom = 1.0;
        this._viewerPanX = 0;
        this._viewerPanY = 0;
        const btnShareInit = document.getElementById('btnViewerShareLink');
        if (btnShareInit) {
          this._resetViewerShareBtnFeedback(btnShareInit, '공유');
          btnShareInit.style.display = this._getSmartViewerShareableUrl(pkg) ? 'inline-flex' : 'none';
        }
        this._syncSmartViewerEditOrCloseButtonUI(pkg);
        this.syncSmartViewerPromoBannerUI(pkg);
        const startIdx = Math.max(0, Math.min(pkg.playlistSlides.length - 1, pkg.currentIndex || 0));
        const startSlide = pkg.playlistSlides[startIdx] || null;
        this._viewerSlideIdx = startIdx;
        this._syncSmartViewerThemeForSlide(startSlide);

        // 이전 열람 노트의 잔상이 새 노트 로딩 중 1프레임 비치지 않도록 초기 스테이지 정리
        this._stopSmartViewerBlankRiffle(false);
        this._clearSmartViewerPdfHiResTile(true);
        const initImgEl = document.getElementById('smartNoteViewerImg');
        if (initImgEl) {
          const expectedSrc = this._getSlideViewerImageSrc(startSlide);
          if (!expectedSrc || initImgEl.src !== expectedSrc) {
            initImgEl.removeAttribute('src');
          }
        }
        [
          'smartNoteViewerPaperCanvas', 'smartNoteViewerPrevPaperCanvas', 'smartNoteViewerNextPaperCanvas',
          'smartNoteViewerInkCanvas', 'smartNoteViewerPrevInkCanvas', 'smartNoteViewerNextInkCanvas'
        ].forEach((cid) => {
          const cvEl = document.getElementById(cid);
          if (cvEl) {
            cvEl._renderedKey = '';
            cvEl.style.display = 'none';
            try { cvEl.width = 0; cvEl.height = 0; } catch (_) { }
          }
        });
        const initHotspotsEl = document.getElementById('smartNoteViewerHotspots');
        if (initHotspotsEl) initHotspotsEl.innerHTML = '';
        ['smartNoteViewerPrevStage', 'smartNoteViewerNextStage'].forEach((sid) => {
          const stEl = document.getElementById(sid);
          if (stEl) {
            stEl.dataset.ready = '0';
            stEl.style.display = 'none';
          }
        });
        ['smartNoteViewerPrevImg', 'smartNoteViewerNextImg'].forEach((iid) => {
          const imEl = document.getElementById(iid);
          if (imEl) imEl.removeAttribute('src');
        });

        this._preloadSmartViewerSlides(pkg, startIdx);
        document.body.classList.remove('viewer-graph-touch-mode');
        const touchBar = document.getElementById('viewerGraphTouchBar');
        if (touchBar) touchBar.style.display = 'none';

        const overlay = document.getElementById('smartNoteViewerOverlay');
        const stageEl = document.getElementById('smartNoteViewerStage');
        const fsGate = document.getElementById('viewerFullscreenGate');
        const backDraftBtn = document.getElementById('btnExitPromoDraftPreview');
        const isPromoDraftPreview = Boolean(pkg && pkg._isPromoBannerDraftPreview);
        if (backDraftBtn) {
          backDraftBtn.style.display = isPromoDraftPreview ? 'inline-flex' : 'none';
        }
        const isLocalWorkspacePreview = Boolean(
          pkg && (pkg._isLocalPreview || pkg._isLocalDirectWorkspacePreview || pkg._isLocalFilteredPreview || pkg._isOriginSolutionOverlay)
        );
        this._syncViewerEntryGateUI(pkg, startIdx);
        const skipFullscreenGate = !isPromoDraftPreview && (
          Boolean(forceNoteViewer) ||
          isLocalWorkspacePreview ||
          !fsGate
        );
        this._clearSmartViewerAutoHide(true);
        this._hideSmartViewerFloatingPageToast();
        if (overlay) {
          overlay.classList.toggle('is-promo-draft-preview', isPromoDraftPreview);
          overlay.style.display = 'flex';
          if (skipFullscreenGate) {
            overlay.classList.remove('viewer-entry-gate-active', 'viewer-immersive-fullscreen');
            if (fsGate) fsGate.style.display = 'none';
          } else {
            overlay.classList.add('viewer-entry-gate-active');
            overlay.classList.remove('viewer-immersive-fullscreen');
            fsGate.style.display = 'flex';
          }
        }
        if (stageEl) {
          stageEl.style.willChange = '';
        }
        this._invalidateSmartViewerViewportMetrics();
        if (typeof this._syncIosTopGuardColor === 'function') this._syncIosTopGuardColor();

        await this.switchSmartViewerSlide(startIdx);
        if (skipFullscreenGate) {
          this._scheduleSmartViewerAutoHide(3000);
        }
      } finally {
        this._clearSharedViewerBooting();
      }
    }

    async switchSmartViewerSlide(idx, swipeDir = null, releaseVelocityX = 0, isRapidStep = false) {
      this._stopSmartViewerBlankRiffle(false);
      this._clearSmartViewerPdfHiResTile(true);
      this._commitPendingViewerCarouselImmediately();
      if (!this._viewerPkg || !this._viewerPkg.playlistSlides[idx]) return;
      if (this._viewerDeferredPostTurnTimer) {
        clearTimeout(this._viewerDeferredPostTurnTimer);
        this._viewerDeferredPostTurnTimer = null;
      }
      if (this._viewerResizeRebakeTimer) {
        clearTimeout(this._viewerResizeRebakeTimer);
        this._viewerResizeRebakeTimer = null;
      }
      this._viewerLastSlideSwitchAt = (typeof performance !== 'undefined' && typeof performance.now === 'function')
        ? performance.now()
        : Date.now();
      const switchSeq = (this._viewerSwitchSeq = (this._viewerSwitchSeq || 0) + 1);
      const prevIdx = typeof this._viewerSlideIdx === 'number' ? this._viewerSlideIdx : idx;
      this._viewerSlideIdx = idx;
      this._isViewerCarouselGliding = false;
      const slide = this._viewerPkg.playlistSlides[idx];
      if (this._viewerPkg._isRefPlaylistPointer) {
        if (slide && slide._needsRefVisualHydration) {
          await this._ensurePlaylistSlideVisualHydrated(this._viewerPkg, slide);
          if (this._viewerSwitchSeq !== switchSeq) return;
        }
        this._prefetchAdjacentPlaylistRefEntries(this._viewerPkg, idx);
      }
      const total = this._viewerPkg.playlistSlides.length;
      const keepEvictRadius = this._isViewerTouchTabletOrMobile() ? 1 : 3;
      if (total > keepEvictRadius * 2 + 1) {
        this._evictDistantViewerSlideSnapshots(idx, keepEvictRadius);
      }

      // 🚀 [네이티브 PDF급 0.00ms 논블로킹 가로 스와이프]:
      // 아직 프리워밍 전인 벡터 PDF 슬라이드도 메인 스레드 대기(await) 없이 종이+벡터 필기 스테이지가 0.00ms에 즉시 미끄러져 출발하고,
      // 백그라운드 Web Worker가 ~20ms 내에 렌더링을 마치는 즉시 해당 종이 캔버스에 무손실 페인팅합니다!
      const isHorizTurn = (swipeDir === 'next' || swipeDir === 'prev');
      const effFilterNow = (this._viewerPkg && this._viewerPkg.exportFilter) || null;
      const canAsyncPaperGlide = Boolean(
        isHorizTurn &&
        !this._getSlideViewerImageSrc(slide) &&
        slide.pdfPageBoardData &&
        !(slide.pdfPageBoardData.pendingAspectSync || slide.pdfPageBoardData._pendingAspectSync) &&
        !slide.pdfPageBoardData.dataUrl &&
        typeof this._hasLivePdfSourceForBoard === 'function' &&
        this._hasLivePdfSourceForBoard(slide.pdfPageBoardData) &&
        this._canBakeAnnotatedPdfBoardDirect(slide, effFilterNow)
      );
      if (canAsyncPaperGlide) {
        const pbdFast = slide.pdfPageBoardData;
        const fastW = pbdFast.pixelW || 2800;
        const fastAspect = pbdFast.aspect || ((pbdFast.mathW > 0 && pbdFast.mathH > 0) ? (pbdFast.mathH / pbdFast.mathW) : 1.414);
        const fastH = pbdFast.pixelH || Math.round(fastW * fastAspect);
        const { pdfStrokes: fastStrokes } = this._getViewerSlideSplitPdfStrokes(slide);
        slide.viewerSnapshotWidth = fastW;
        slide.viewerSnapshotHeight = fastH;
        slide.viewerGraphHotspots = [];
        slide.viewerStickerHotspots = [];
        slide._viewerIsLightTheme = this._resolveSlideViewerIsLightTheme(slide);
        try {
          Object.defineProperty(slide, '_viewerUsesVectorInk', {
            value: Boolean(fastStrokes && fastStrokes.length > 0),
            writable: true,
            configurable: true,
            enumerable: false
          });
          Object.defineProperty(slide, '_viewerPendingAsyncPaper', {
            value: true,
            writable: true,
            configurable: true,
            enumerable: false
          });
        } catch (_) {
          slide._viewerUsesVectorInk = Boolean(fastStrokes && fastStrokes.length > 0);
          slide._viewerPendingAsyncPaper = true;
        }
        this._ensureSlideViewerSnapshot(slide, { skipDecodeWait: true }).then(() => {
          if (!this._isSmartNoteViewerOverlayOpen()) {
            this._revokeSlideViewerBlobUrl(slide);
            return;
          }
          const slidesCur = (this._viewerPkg && this._viewerPkg.playlistSlides) || [];
          const curIdxNow = this._viewerSlideIdx || 0;
          const slideIdxNow = slidesCur.indexOf(slide);
          if (slideIdxNow < 0 || Math.abs(slideIdxNow - curIdxNow) > keepEvictRadius) {
            this._revokeSlideViewerBlobUrl(slide);
            return;
          }
          if (slideIdxNow === curIdxNow) {
            const stNow = document.getElementById('smartNoteViewerStage');
            if (stNow && stNow.classList.contains('swipe-animating') && this._isViewerCarouselGliding) {
              const nPaperNow = document.getElementById(swipeDir === 'next' ? 'smartNoteViewerNextPaperCanvas' : 'smartNoteViewerPrevPaperCanvas');
              const nImgNow = document.getElementById(swipeDir === 'next' ? 'smartNoteViewerNextImg' : 'smartNoteViewerPrevImg');
              const nw = (nImgNow && parseFloat(nImgNow.style.width)) || this._viewerBaseW || 1000;
              const nh = (nImgNow && parseFloat(nImgNow.style.height)) || this._viewerBaseH || 1400;
              this._paintViewerPaperCanvas(nPaperNow, slide, nw, nh, true);
            } else {
              const mainPaperNow = document.getElementById('smartNoteViewerPaperCanvas');
              const mw = Math.max(2, Math.round((this._viewerBaseW || 1000) / 2) * 2);
              const mh = Math.max(2, Math.round((this._viewerBaseH || 1400) / 2) * 2);
              this._paintViewerPaperCanvas(mainPaperNow, slide, mw, mh, false);
            }
          } else if (Math.abs(slideIdxNow - curIdxNow) === 1 && !this._isViewerCarouselGliding) {
            const isNextNeighbor = (slideIdxNow === curIdxNow + 1);
            const nbPaper = document.getElementById(isNextNeighbor ? 'smartNoteViewerNextPaperCanvas' : 'smartNoteViewerPrevPaperCanvas');
            const nbImg = document.getElementById(isNextNeighbor ? 'smartNoteViewerNextImg' : 'smartNoteViewerPrevImg');
            const nw = (nbImg && parseFloat(nbImg.style.width)) || this._viewerBaseW || 1000;
            const nh = (nbImg && parseFloat(nbImg.style.height)) || this._viewerBaseH || 1400;
            this._paintViewerPaperCanvas(nbPaper, slide, nw, nh, true);
          }
        }).catch(() => { }).finally(() => {
          if (slide._viewerPendingAsyncPaper) {
            slide._viewerPendingAsyncPaper = false;
          }
        });
      } else if (!this._getSlideViewerImageSrc(slide)) {
        await this._ensureSlideViewerSnapshot(slide, { skipDecodeWait: isHorizTurn });
        if (this._viewerSwitchSeq !== switchSeq) return;
      }
      const targetSlideSrc = this._getSlideViewerImageSrc(slide);
      if (targetSlideSrc) {
        this._putViewerPreloadedImageBounded(targetSlideSrc);
      }

      const viewport = document.getElementById('smartNoteViewerViewport');
      const stage = document.getElementById('smartNoteViewerStage');
      const imgEl = document.getElementById('smartNoteViewerImg');

      const sourceZoomBeforeSwitch = this._viewerZoom || 1.0;
      const sourceMinZoomBeforeSwitch = this._viewerMinZoom || 1.0;
      const { maxPanX: preSwitchMaxPanX } = this._getSmartViewerMaxPan(
        this._viewerBaseW,
        this._viewerBaseH,
        sourceZoomBeforeSwitch,
        viewport
      );
      const canCarouselGlide = Boolean(
        (swipeDir === 'next' || swipeDir === 'prev') &&
        preSwitchMaxPanX <= 1 &&
        stage &&
        imgEl &&
        imgEl.getAttribute('src') &&
        prevIdx !== idx &&
        targetSlideSrc
      );

      if (canCarouselGlide) {
        const nStageId = swipeDir === 'next' ? 'smartNoteViewerNextStage' : 'smartNoteViewerPrevStage';
        const nImgId = swipeDir === 'next' ? 'smartNoteViewerNextImg' : 'smartNoteViewerPrevImg';
        const nPaperId = swipeDir === 'next' ? 'smartNoteViewerNextPaperCanvas' : 'smartNoteViewerPrevPaperCanvas';
        const nInkId = swipeDir === 'next' ? 'smartNoteViewerNextInkCanvas' : 'smartNoteViewerPrevInkCanvas';
        const nStage = document.getElementById(nStageId);
        const nImg = document.getElementById(nImgId);
        const nPaper = document.getElementById(nPaperId);
        const nInk = document.getElementById(nInkId);
        const targetFit = this._calcSmartViewerFitSize(
          slide.viewerSnapshotWidth || (nImg && nImg.naturalWidth) || this._viewerBaseW || 1000,
          slide.viewerSnapshotHeight || (nImg && nImg.naturalHeight) || this._viewerBaseH || 700,
          viewport,
          slide
        );
        const nextSlideZoom = this._resolveNeighborViewerZoom(
          targetFit.minZoom,
          targetFit.displayW,
          sourceZoomBeforeSwitch,
          sourceMinZoomBeforeSwitch,
          preSwitchMaxPanX,
          viewport
        );
        const targetVisualW = Math.max(2, Math.round((targetFit.displayW * nextSlideZoom) / 2) * 2);
        const targetVisualH = Math.max(2, Math.round((targetFit.displayH * nextSlideZoom) / 2) * 2);

        if (nStage && nImg) {
          nStage.dataset.ready = '1';
          nStage.dataset.fitW = String(targetFit.displayW);
          nStage.dataset.fitH = String(targetFit.displayH);
          nStage.dataset.minZoom = String(targetFit.minZoom);
          if (nImg.getAttribute('src') !== targetSlideSrc && nImg.src !== targetSlideSrc) {
            nImg.src = targetSlideSrc;
          }
          nImg.style.width = `${targetVisualW}px`;
          nImg.style.height = `${targetVisualH}px`;
          this._paintViewerPaperCanvas(nPaper, slide, targetVisualW, targetVisualH, true);
          this._renderViewerPdfInkCanvas(nInk, slide, targetVisualW, targetVisualH, true);
        }

        if (Math.abs(this._viewerPanX || 0) < 1) {
          this._setSmartViewerCarouselAnimating(false);
          this._viewerPanX = 0;
          this._applySmartViewerTransform();
          void stage.offsetWidth;
        }

        const currVisualW = Math.max(2, Math.round(((this._viewerBaseW || targetFit.displayW) * sourceZoomBeforeSwitch) / 2) * 2);
        const stride = this._getSmartViewerSlideStride(viewport, targetVisualW, currVisualW);
        const alreadyMoved = Math.min(stride, Math.abs(this._viewerPanX || 0));
        const remainRatio = Math.max(0.22, 1 - (alreadyMoved / Math.max(1, stride)));
        const absVel = Math.min(2.4, Math.abs(releaseVelocityX || 0));
        const durationMs = isRapidStep
          ? Math.max(200, Math.min(270, Math.round(215 + 55 * remainRatio)))
          : Math.max(280, Math.min(410, Math.round((275 + 135 * remainRatio) - Math.min(60, absVel * 36))));

        this._syncSmartViewerThemeForSlide(slide);
        this._isViewerCarouselGliding = true;
        this._setSmartViewerCarouselAnimating(true, durationMs);
        this._viewerPanX = swipeDir === 'next' ? -stride : stride;
        this._applySmartViewerTransform();
        this._syncSmartViewerHeaderControls(idx, total, slide, prevIdx !== idx);

        const commitCarousel = (lightweightInterrupt = false) => {
          this._isViewerCarouselGliding = false;
          this._viewerLastSlideSwitchAt = (typeof performance !== 'undefined' && typeof performance.now === 'function')
            ? performance.now()
            : Date.now();
          this._setSmartViewerCarouselAnimating(false);
          const freshSrc = this._getSlideViewerImageSrc(slide) || targetSlideSrc;
          if (imgEl && freshSrc && imgEl.getAttribute('src') !== freshSrc && imgEl.src !== freshSrc) {
            imgEl.src = freshSrc;
          }
          const finalFit = this._calcSmartViewerFitSize(
            slide.viewerSnapshotWidth || (imgEl && imgEl.naturalWidth) || targetFit.displayW,
            slide.viewerSnapshotHeight || (imgEl && imgEl.naturalHeight) || targetFit.displayH,
            viewport,
            slide
          );
          const committedZoom = this._resolveNeighborViewerZoom(
            finalFit.minZoom,
            finalFit.displayW,
            sourceZoomBeforeSwitch,
            sourceMinZoomBeforeSwitch,
            preSwitchMaxPanX,
            viewport
          );
          const { maxPanY: committedMaxPanY } = this._getSmartViewerMaxPan(
            finalFit.displayW,
            finalFit.displayH,
            committedZoom,
            viewport
          );
          this._viewerBaseW = finalFit.displayW;
          this._viewerBaseH = finalFit.displayH;
          this._viewerMinZoom = finalFit.minZoom;
          this._viewerIsWidthFitScrollable = finalFit.isWidthFitScrollable;
          this._viewerZoom = committedZoom;
          this._viewerPanX = 0;
          this._viewerPanY = committedMaxPanY;
          this._syncSmartViewerThemeForSlide(slide);
          this._renderSmartViewerHotspots(slide, idx);
          if (lightweightInterrupt) {
            this._viewerNeighborsSyncedIdx = -1;
            this._applySmartViewerTransform();
            this._scheduleDeferredSmartViewerPostTurnWork(idx);
          } else {
            this._syncSmartViewerNeighborStages(idx);
            this._scheduleDeferredSmartViewerPostTurnWork(idx);
          }
        };

        this._viewerPendingCarouselCommit = commitCarousel;
        this._viewerCarouselTimer = setTimeout(() => {
          this._viewerCarouselTimer = null;
          if (this._viewerPendingCarouselCommit === commitCarousel) {
            this._viewerPendingCarouselCommit = null;
            commitCarousel(false);
          }
        }, durationMs + 10);
        return;
      }

      this._syncSmartViewerThemeForSlide(slide);
      this._syncSmartViewerHeaderControls(idx, total, slide, prevIdx !== idx);

      if (imgEl && targetSlideSrc) {
        if (imgEl.getAttribute('src') !== targetSlideSrc && imgEl.src !== targetSlideSrc) {
          this._viewerSwitchingSlide = true;
          try {
            await new Promise((res) => {
              let done = false;
              const finish = () => {
                if (done) return;
                done = true;
                imgEl.onload = null;
                imgEl.onerror = null;
                res();
              };
              imgEl.onload = finish;
              imgEl.onerror = finish;
              imgEl.src = targetSlideSrc;
              if (imgEl.complete && imgEl.naturalWidth > 0) finish();
              setTimeout(finish, 180);
            });
          } finally {
            this._viewerSwitchingSlide = false;
          }
          if (this._viewerSwitchSeq !== switchSeq) return;
        }
      }

      this._renderSmartViewerHotspots(slide, idx);
      const preserveZoomOnSwitch = (prevIdx !== idx && preSwitchMaxPanX <= 1)
        ? {
            preserveZoomFrom: sourceZoomBeforeSwitch,
            preserveMinZoomFrom: sourceMinZoomBeforeSwitch,
            preserveMaxPanXFrom: preSwitchMaxPanX
          }
        : null;
      this.fitSmartViewerStageToScreen(false, swipeDir, preserveZoomOnSwitch);
      this._syncSmartViewerNeighborStages(idx);
      this._preloadSmartViewerSlides(this._viewerPkg, idx);
      this._scheduleDeferredSmartViewerPostTurnWork(idx);
    }

    fitSmartViewerStageToScreen(preserveZoomResetOnly = false, swipeDir = null, options = null) {
      this._commitPendingViewerCarouselImmediately();
      const viewport = document.getElementById('smartNoteViewerViewport');
      const stage = document.getElementById('smartNoteViewerStage');
      const imgEl = document.getElementById('smartNoteViewerImg');
      if (!viewport || !imgEl) return;

      const prevZoom = this._viewerZoom || 1.0;
      const prevMinZoom = this._viewerMinZoom || 1.0;
      const { maxPanX: prevMaxPanX, maxPanY: prevMaxPanY } = this._getSmartViewerMaxPan(this._viewerBaseW, this._viewerBaseH, prevZoom, viewport);
      const prevScrollProgressX = prevMaxPanX > 2
        ? Math.max(0, Math.min(1, (prevMaxPanX - (this._viewerPanX || 0)) / (2 * prevMaxPanX)))
        : 0.5;
      const prevScrollProgressY = prevMaxPanY > 2
        ? Math.max(0, Math.min(1, (prevMaxPanY - (this._viewerPanY || 0)) / (2 * prevMaxPanY)))
        : 0;

      const slide = (this._viewerPkg && Array.isArray(this._viewerPkg.playlistSlides))
        ? this._viewerPkg.playlistSlides[this._viewerSlideIdx || 0]
        : null;
      const iw = Math.max(1, (slide && slide.viewerSnapshotWidth) || imgEl.naturalWidth || 1000);
      const ih = Math.max(1, (slide && slide.viewerSnapshotHeight) || imgEl.naturalHeight || 700);
      const { displayW, displayH, minZoom, isWidthFitScrollable } = this._calcSmartViewerFitSize(iw, ih, viewport, slide);

      this._viewerBaseW = displayW;
      this._viewerBaseH = displayH;
      this._viewerMinZoom = minZoom;
      this._viewerIsWidthFitScrollable = isWidthFitScrollable;

      const maxZ = this._viewerMaxZoom || 3.5;
      let nextZoom = 1.0;
      if (options && options.preserveViewState) {
        if (prevZoom > 1.02) {
          nextZoom = Math.max(minZoom, Math.min(maxZ, prevZoom));
        } else {
          nextZoom = this._resolveNeighborViewerZoom(minZoom, displayW, prevZoom, prevMinZoom, 0, viewport);
        }
      } else if (options && typeof options.preserveZoomFrom === 'number') {
        nextZoom = this._resolveNeighborViewerZoom(
          minZoom,
          displayW,
          options.preserveZoomFrom,
          options.preserveMinZoomFrom || 1.0,
          options.preserveMaxPanXFrom || 0,
          viewport
        );
      }
      this._viewerZoom = nextZoom;

      const { maxPanX: nextMaxPanX, maxPanY: nextMaxPanY } = this._getSmartViewerMaxPan(displayW, displayH, nextZoom, viewport);
      if (options && options.preserveViewState && nextMaxPanY > 2 && prevMaxPanY > 2) {
        this._viewerPanY = nextMaxPanY - prevScrollProgressY * (2 * nextMaxPanY);
      } else {
        this._viewerPanY = nextMaxPanY;
      }

      if (stage && (swipeDir === 'next' || swipeDir === 'prev')) {
        this._setSmartViewerCarouselAnimating(false);
        this._viewerPanX = swipeDir === 'next' ? 56 : -56;
        this._applySmartViewerTransform();
        void stage.offsetWidth;
        this._setSmartViewerCarouselAnimating(true, 360);
        if (this._viewerSnapBackTimer) clearTimeout(this._viewerSnapBackTimer);
        this._viewerSnapBackTimer = setTimeout(() => {
          this._viewerSnapBackTimer = null;
          if (!this._viewerCarouselTimer) {
            this._setSmartViewerCarouselAnimating(false);
            this._applySmartViewerTransform();
          }
        }, 370);
        this._viewerPanX = 0;
        this._applySmartViewerTransform();
      } else {
        this._setSmartViewerCarouselAnimating(false);
        if (options && options.preserveViewState && nextMaxPanX > 2 && prevMaxPanX > 2) {
          this._viewerPanX = nextMaxPanX - prevScrollProgressX * (2 * nextMaxPanX);
        } else {
          this._viewerPanX = 0;
        }
        this._clampSmartViewerPan();
        this._syncSmartViewerNeighborStages(this._viewerSlideIdx || 0);
      }
    }

    _clampSmartViewerPan() {
      const viewport = document.getElementById('smartNoteViewerViewport');
      if (!viewport) return;
      const zoom = this._viewerZoom || 1.0;
      const { maxPanX, maxPanY } = this._getSmartViewerMaxPan(this._viewerBaseW, this._viewerBaseH, zoom, viewport);
      if (maxPanX <= 0.5) {
        this._viewerPanX = 0;
      } else {
        this._viewerPanX = Math.max(-maxPanX, Math.min(maxPanX, this._viewerPanX || 0));
      }
      if (maxPanY <= 0.5) {
        this._viewerPanY = 0;
      } else {
        this._viewerPanY = Math.max(-maxPanY, Math.min(maxPanY, this._viewerPanY || 0));
      }
    }

    setSmartViewerZoom(nextZoom, focalClientX = null, focalClientY = null) {
      this._isViewerPinching = false;
      this._commitPendingViewerCarouselImmediately();
      this._setSmartViewerCarouselAnimating(false);
      const viewport = document.getElementById('smartNoteViewerViewport');
      const prevZoom = this._viewerZoom || 1.0;
      const minZoom = this._viewerMinZoom || 1.0;
      const maxZoom = this._viewerMaxZoom || 3.5;
      let clampedZoom = Math.max(minZoom, Math.min(maxZoom, nextZoom));

      if (Math.abs(clampedZoom - 1.0) < 0.02 && Math.abs(nextZoom - minZoom) > 0.02) {
        clampedZoom = 1.0;
      }

      if (viewport && Number.isFinite(focalClientX) && Number.isFinite(focalClientY)) {
        const rect = viewport.getBoundingClientRect();
        const cx = rect.left + rect.width / 2;
        const cy = rect.top + rect.height / 2;
        const ratio = clampedZoom / Math.max(0.1, prevZoom);
        this._viewerPanX = (focalClientX - cx) - ((focalClientX - cx - (this._viewerPanX || 0)) * ratio);
        this._viewerPanY = (focalClientY - cy) - ((focalClientY - cy - (this._viewerPanY || 0)) * ratio);
      } else if (prevZoom > 0.05) {
        const ratio = clampedZoom / prevZoom;
        this._viewerPanX = (this._viewerPanX || 0) * ratio;
        this._viewerPanY = (this._viewerPanY || 0) * ratio;
      }

      this._viewerZoom = clampedZoom;
      this._clampSmartViewerPan();
      this._applySmartViewerTransform();
    }

    _snapViewerStagePanToPhysicalPixel(panX, panY, stageW, stageH, viewport = null) {
      const vpM = this._getSmartViewerViewportMetrics(viewport);
      const rawDpr = (typeof window !== 'undefined' && Number(window.devicePixelRatio) > 0)
        ? Number(window.devicePixelRatio)
        : 1.0;
      const exactW = vpM.exactW || vpM.rawW;
      const exactH = vpM.exactH || vpM.rawH;
      const rawLeft = exactW * 0.5 - stageW * 0.5 + panX;
      const rawTop = exactH * 0.5 - stageH * 0.5 + panY;
      const snappedLeft = Math.round(rawLeft * rawDpr) / rawDpr;
      const snappedTop = Math.round(rawTop * rawDpr) / rawDpr;
      const adjX = panX + (snappedLeft - rawLeft);
      const adjY = panY + (snappedTop - rawTop);
      return {
        xStr: Number(adjX.toFixed(4)).toString(),
        yStr: Number(adjY.toFixed(4)).toString()
      };
    }

    _applySmartViewerTransform(opts = null) {
      const stage = document.getElementById('smartNoteViewerStage');
      if (opts && opts.horizDragOnly && !this._isViewerPinching && stage) {
        const fpx = Math.round(Number(this._viewerPanX) || 0);
        const fpy = Math.round(Number(this._viewerPanY) || 0);
        if (stage.style.willChange !== 'transform') stage.style.willChange = 'transform';
        stage.style.transform = `translate3d(calc(-50% + ${fpx}px), calc(-50% + ${fpy}px), 0)`;
        const prevStageFast = document.getElementById('smartNoteViewerPrevStage');
        const nextStageFast = document.getElementById('smartNoteViewerNextStage');
        if (prevStageFast && prevStageFast.dataset.ready === '1') {
          if (prevStageFast.style.display !== 'inline-block') prevStageFast.style.display = 'inline-block';
          prevStageFast.style.transform = `translate3d(calc(-50% + ${fpx - (this._viewerCachedPrevStride || 1200)}px), calc(-50% + ${this._viewerCachedPrevPy || 0}px), 0)`;
        }
        if (nextStageFast && nextStageFast.dataset.ready === '1') {
          if (nextStageFast.style.display !== 'inline-block') nextStageFast.style.display = 'inline-block';
          nextStageFast.style.transform = `translate3d(calc(-50% + ${fpx + (this._viewerCachedNextStride || 1200)}px), calc(-50% + ${this._viewerCachedNextPy || 0}px), 0)`;
        }
        return;
      }
      if (opts && opts.panOnly && !this._isViewerPinching && stage) {
        const zoomFast = this._viewerZoom || 1.0;
        const fpx = Number(this._viewerPanX) || 0;
        const fpy = Number(this._viewerPanY) || 0;
        const use2dFast = zoomFast > 1.05 && !stage.classList.contains('swipe-animating');
        if (use2dFast) {
          if (stage.style.willChange) stage.style.willChange = '';
          const zwFastSnap = Math.max(2, Math.round(((this._viewerBaseW || 1000) * zoomFast) / 2) * 2);
          const zhFastSnap = Math.max(2, Math.round(((this._viewerBaseH || 700) * zoomFast) / 2) * 2);
          const snappedFast = this._snapViewerStagePanToPhysicalPixel(Math.round(fpx), Math.round(fpy), zwFastSnap, zhFastSnap);
          stage.style.transform = `translate(calc(-50% + ${snappedFast.xStr}px), calc(-50% + ${snappedFast.yStr}px))`;
          if (this._viewerPdfHiResTileTimer) {
            clearTimeout(this._viewerPdfHiResTileTimer);
            this._viewerPdfHiResTileTimer = null;
          }
          this._scheduleSmartViewerPanSettle(85);
          const curSlFast = (this._viewerPkg && Array.isArray(this._viewerPkg.playlistSlides))
            ? this._viewerPkg.playlistSlides[this._viewerSlideIdx || 0]
            : null;
          if (curSlFast && curSlFast._viewerUsesVectorInk) {
            const mainInkFast = document.getElementById('smartNoteViewerInkCanvas');
            this._renderViewerPdfInkCanvas(mainInkFast, curSlFast, zwFastSnap, zhFastSnap, false, true);
          }
        } else {
          if (stage.style.willChange !== 'transform') stage.style.willChange = 'transform';
          const useSubpixel = Boolean(this._viewerWheelGlideRafId || this._viewerInertiaRafId || this._viewerPinchSettleRafId);
          stage.style.transform = useSubpixel
            ? `translate3d(calc(-50% + ${fpx.toFixed(2)}px), calc(-50% + ${fpy.toFixed(2)}px), 0)`
            : `translate3d(calc(-50% + ${Math.round(fpx)}px), calc(-50% + ${Math.round(fpy)}px), 0)`;
          if (!useSubpixel && (this._viewerActivePointerCount || 0) === 0) {
            this._scheduleSmartViewerPanSettle(95);
          }
        }
        return;
      }

      if (this._viewerPanSettleTimer) {
        clearTimeout(this._viewerPanSettleTimer);
        this._viewerPanSettleTimer = null;
      }

      const viewport = document.getElementById('smartNoteViewerViewport');
      const prevStage = document.getElementById('smartNoteViewerPrevStage');
      const nextStage = document.getElementById('smartNoteViewerNextStage');
      const prevImg = document.getElementById('smartNoteViewerPrevImg');
      const nextImg = document.getElementById('smartNoteViewerNextImg');
      const prevPaper = document.getElementById('smartNoteViewerPrevPaperCanvas');
      const nextPaper = document.getElementById('smartNoteViewerNextPaperCanvas');
      const mainPaper = document.getElementById('smartNoteViewerPaperCanvas');
      const prevInk = document.getElementById('smartNoteViewerPrevInkCanvas');
      const nextInk = document.getElementById('smartNoteViewerNextInkCanvas');
      const mainInk = document.getElementById('smartNoteViewerInkCanvas');
      const imgEl = document.getElementById('smartNoteViewerImg');
      const lblZoom = document.getElementById('lblViewerZoom');
      const btnZoomFit = document.getElementById('btnViewerZoomFit');
      const slides = (this._viewerPkg && Array.isArray(this._viewerPkg.playlistSlides)) ? this._viewerPkg.playlistSlides : [];
      const curIdx = this._viewerSlideIdx || 0;
      const curSlide = slides[curIdx] || null;
      const zoom = this._viewerZoom || 1.0;
      const baseW = this._viewerBaseW || 1000;
      const baseH = this._viewerBaseH || 700;
      const zoomedW = Math.max(2, Math.round((baseW * zoom) / 2) * 2);
      const zoomedH = Math.max(2, Math.round((baseH * zoom) / 2) * 2);

      const px = Math.round(this._viewerPanX || 0);
      const py = Math.round(this._viewerPanY || 0);
      const isOverlayVisible = this._isSmartNoteViewerOverlayOpen();
      if (this._isViewerPinching && this._viewerPinchBaseW > 2 && this._viewerPinchBaseH > 2) {
        this._clearSmartViewerPdfHiResTile(true);
        const w0 = this._viewerPinchBaseW;
        const h0 = this._viewerPinchBaseH;
        if (imgEl) {
          imgEl.style.width = `${w0}px`;
          imgEl.style.height = `${h0}px`;
        }
        const sX = (baseW * zoom) / w0;
        const sY = (baseH * zoom) / h0;
        const fpx = Number(this._viewerPanX) || 0;
        const fpy = Number(this._viewerPanY) || 0;
        if (stage) {
          stage.style.willChange = 'transform';
          stage.style.transform = `translate3d(calc(-50% + ${fpx.toFixed(2)}px), calc(-50% + ${fpy.toFixed(2)}px), 0) scale(${sX.toFixed(5)}, ${sY.toFixed(5)})`;
        }
      } else {
        if (imgEl) {
          imgEl.style.width = `${zoomedW}px`;
          imgEl.style.height = `${zoomedH}px`;
        }
        if (stage) {
          const isSwipeAnim = stage.classList.contains('swipe-animating');
          const isActivelyMoving = Boolean(
            isSwipeAnim ||
            this._viewerPinchSettleRafId ||
            this._viewerInertiaRafId ||
            this._viewerWheelGlideRafId ||
            this._viewerActivePointerCount > 0
          );
          // 🌟 정지 상태(100% 배율 포함)에서는 항상 will-change 해제 + 2D translate로 안착하여
          // 스와이프 직후 저해상도 GPU 밉맵 고착 및 4,096px 텍스처 다운스케일 흐림을 100% 원천 차단!
          const use2dTiledRaster = !isActivelyMoving || (zoom > 1.05 && !isSwipeAnim);
          const keepGpuLayer = isOverlayVisible && !use2dTiledRaster;
          stage.style.willChange = (keepGpuLayer || (this._viewerPinchSettleRafId && !use2dTiledRaster)) ? 'transform' : '';
          if (this._viewerPinchSettleRafId) {
            const fpx = Number(this._viewerPanX) || 0;
            const fpy = Number(this._viewerPanY) || 0;
            if (use2dTiledRaster) {
              const snappedSettle = this._snapViewerStagePanToPhysicalPixel(Math.round(fpx), Math.round(fpy), zoomedW, zoomedH, viewport);
              stage.style.transform = `translate(calc(-50% + ${snappedSettle.xStr}px), calc(-50% + ${snappedSettle.yStr}px))`;
            } else {
              stage.style.transform = `translate3d(calc(-50% + ${fpx.toFixed(2)}px), calc(-50% + ${fpy.toFixed(2)}px), 0)`;
            }
          } else if (use2dTiledRaster) {
            const snappedPos = this._snapViewerStagePanToPhysicalPixel(px, py, zoomedW, zoomedH, viewport);
            stage.style.transform = `translate(calc(-50% + ${snappedPos.xStr}px), calc(-50% + ${snappedPos.yStr}px))`;
          } else {
            stage.style.transform = `translate3d(calc(-50% + ${px}px), calc(-50% + ${py}px), 0)`;
          }
          // 캐러셀 슬라이드 중에는 메인 스테이지에 아직 직전 슬라이드가 떠 있으므로 커밋 직후에만 종이·잉크 갱신!
          if (!isSwipeAnim) {
            const hiResCv = document.getElementById('smartNoteViewerPdfHiResCanvas');
            if (hiResCv && hiResCv.style.display === 'block') {
              const keepBaseCapTile = (zoom >= 0.98 && zoom <= 1.05) && this._isSlideNeedingBaseCapVectorTile(curSlide, zoomedW);
              if (zoom <= 1.05 && !keepBaseCapTile) {
                this._clearSmartViewerPdfHiResTile(true);
              } else if (
                hiResCv._renderedStageW > 0 &&
                hiResCv._renderedStageH > 0 &&
                (hiResCv._renderedStageW !== zoomedW || hiResCv._renderedStageH !== zoomedH)
              ) {
                const sx = zoomedW / hiResCv._renderedStageW;
                const sy = zoomedH / hiResCv._renderedStageH;
                hiResCv.style.left = `${(hiResCv._renderedLocalX * sx).toFixed(2)}px`;
                hiResCv.style.top = `${(hiResCv._renderedLocalY * sy).toFixed(2)}px`;
                hiResCv.style.width = `${(hiResCv._renderedLocalW * sx).toFixed(2)}px`;
                hiResCv.style.height = `${(hiResCv._renderedLocalH * sy).toFixed(2)}px`;
              }
            }
            // 기본 종이 캔버스(mainPaper)는 100% 기준 크기(baseW x baseH)로 고정하여 확대 중 불필요한 44MB 재할당을 0회로 차단!
            this._paintViewerPaperCanvas(mainPaper, curSlide, baseW, baseH, false);
            this._renderViewerPdfInkCanvas(mainInk, curSlide, zoomedW, zoomedH, false);
            this._scheduleSmartViewerPdfHiResTile();
          }
        }
      }

      const { maxPanX: currMaxPanX } = this._getSmartViewerMaxPan(baseW, baseH, zoom, viewport);
      const isHorizActive = Math.abs(px) >= 1 || Boolean(stage && stage.classList.contains('swipe-animating'));
      const showNeighbors = !this._isViewerPinching && (currMaxPanX <= 1) && isHorizActive;
      if (prevStage) {
        if (prevStage.dataset.ready === '1') {
          const prevBaseW = Number(prevStage.dataset.fitW) || baseW;
          const prevBaseH = Number(prevStage.dataset.fitH) || baseH;
          const prevMinZ = Number(prevStage.dataset.minZoom) || 1.0;
          const prevZoom = this._resolveNeighborViewerZoom(prevMinZ, prevBaseW, zoom, this._viewerMinZoom || 1.0, currMaxPanX, viewport);
          const prevW = Math.max(2, Math.round((prevBaseW * prevZoom) / 2) * 2);
          const prevH = Math.max(2, Math.round((prevBaseH * prevZoom) / 2) * 2);
          const prevStride = this._getSmartViewerSlideStride(viewport, prevW, zoomedW);
          const { maxPanY: prevMaxPanY } = this._getSmartViewerMaxPan(prevBaseW, prevBaseH, prevZoom, viewport);
          const prevPy = Math.round(prevMaxPanY);
          this._viewerCachedPrevStride = prevStride;
          this._viewerCachedPrevPy = prevPy;
          if (showNeighbors) {
            if (prevImg) {
              prevImg.style.width = `${prevW}px`;
              prevImg.style.height = `${prevH}px`;
            }
            if (!stage || !stage.classList.contains('swipe-animating')) {
              const prevSl = curIdx > 0 ? slides[curIdx - 1] : null;
              this._paintViewerPaperCanvas(prevPaper, prevSl, prevW, prevH, true);
              this._renderViewerPdfInkCanvas(prevInk, prevSl, prevW, prevH, true);
            }
            prevStage.style.display = 'inline-block';
            prevStage.style.transform = `translate3d(calc(-50% + ${px - prevStride}px), calc(-50% + ${prevPy}px), 0)`;
          } else {
            prevStage.style.display = 'none';
          }
        } else {
          prevStage.style.display = 'none';
        }
      }
      if (nextStage) {
        if (nextStage.dataset.ready === '1') {
          const nextBaseW = Number(nextStage.dataset.fitW) || baseW;
          const nextBaseH = Number(nextStage.dataset.fitH) || baseH;
          const nextMinZ = Number(nextStage.dataset.minZoom) || 1.0;
          const nextZoom = this._resolveNeighborViewerZoom(nextMinZ, nextBaseW, zoom, this._viewerMinZoom || 1.0, currMaxPanX, viewport);
          const nextW = Math.max(2, Math.round((nextBaseW * nextZoom) / 2) * 2);
          const nextH = Math.max(2, Math.round((nextBaseH * nextZoom) / 2) * 2);
          const nextStride = this._getSmartViewerSlideStride(viewport, nextW, zoomedW);
          const { maxPanY: nextMaxPanY } = this._getSmartViewerMaxPan(nextBaseW, nextBaseH, nextZoom, viewport);
          const nextPy = Math.round(nextMaxPanY);
          this._viewerCachedNextStride = nextStride;
          this._viewerCachedNextPy = nextPy;
          if (showNeighbors) {
            if (nextImg) {
              nextImg.style.width = `${nextW}px`;
              nextImg.style.height = `${nextH}px`;
            }
            if (!stage || !stage.classList.contains('swipe-animating')) {
              const nextSl = curIdx < slides.length - 1 ? slides[curIdx + 1] : null;
              this._paintViewerPaperCanvas(nextPaper, nextSl, nextW, nextH, true);
              this._renderViewerPdfInkCanvas(nextInk, nextSl, nextW, nextH, true);
            }
            nextStage.style.display = 'inline-block';
            nextStage.style.transform = `translate3d(calc(-50% + ${px + nextStride}px), calc(-50% + ${nextPy}px), 0)`;
          } else {
            nextStage.style.display = 'none';
          }
        } else {
          nextStage.style.display = 'none';
        }
      }

      if (lblZoom) {
        lblZoom.textContent = `${Math.round(zoom * 100)}%`;
      }
      if (btnZoomFit) {
        const minZ = this._viewerMinZoom || 1.0;
        btnZoomFit.title = (Math.abs(zoom - 1.0) <= 0.02 && minZ < 0.96)
          ? `전체 페이지 맞춤 (${Math.round(minZ * 100)}%)`
          : '가로폭 맞춤 (100%)';
      }
    }

    _resolveFallbackViewerHotspotGraphInk(hotspot, slideIdx = 0) {
      if (!hotspot || !hotspot.graphSnapshot) return [];
      let parsedSnap = null;
      try {
        parsedSnap = typeof hotspot.graphSnapshot === 'string' ? JSON.parse(hotspot.graphSnapshot) : hotspot.graphSnapshot;
      } catch (_) {
        parsedSnap = null;
      }
      const hsId = String(hotspot.id || '');
      const hsCase = Number(hotspot.caseIdx) || 1;

      // 1. 슬라이드 데이터(뷰어 패키지 / 수업 플레이리스트) 내부의 카드 필기 확인
      const slideList = (this._viewerPkg && Array.isArray(this._viewerPkg.playlistSlides) && this._viewerPkg.playlistSlides.length > 0)
        ? this._viewerPkg.playlistSlides
        : (Array.isArray(this.lessonPlaylistSlides) ? this.lessonPlaylistSlides : []);
      const slideData = slideList[slideIdx] || null;
      if (slideData) {
        if ((hsId === 'graph_card_1' || hsCase === 1) && slideData.primaryGraphCard && Array.isArray(slideData.primaryGraphCard.graphInkStrokes) && slideData.primaryGraphCard.graphInkStrokes.length > 0) {
          const parsedW = parseFloat(slideData.primaryGraphCard.width) || slideData.primaryGraphCard.cardW || 430;
          const effAspect = slideData.primaryGraphCard.graphCardAspect || slideData.primaryGraphCard.aspect || 0.82;
          const cw = (parsedSnap && parsedSnap._pipCardW) || parsedW;
          const ch = (parsedSnap && parsedSnap._pipCardH) || Math.round(cw * effAspect);
          return this._convertCardStrokeListToFullGraphInkStrokes(
            JSON.parse(JSON.stringify(slideData.primaryGraphCard.graphInkStrokes)),
            parsedSnap,
            cw,
            ch
          );
        }
        if (Array.isArray(slideData.extraGraphs) && slideData.extraGraphs.length > 0) {
          const eg = slideData.extraGraphs.find((item, idx) => (Number(item && item.caseIdx) || (idx + 2)) === hsCase);
          const egStrokes = eg
            ? ((Array.isArray(eg.cardInkStrokes) && eg.cardInkStrokes.length > 0) ? eg.cardInkStrokes : eg.graphInkStrokes)
            : null;
          if (eg && Array.isArray(egStrokes) && egStrokes.length > 0) {
            const parsedW = parseFloat(eg.width) || eg.cardW || 430;
            const effAspect = eg.aspect || eg.graphCardAspect || 0.82;
            const cw = (parsedSnap && parsedSnap._pipCardW) || parsedW;
            const ch = (parsedSnap && parsedSnap._pipCardH) || Math.round(cw * effAspect);
            return this._convertCardStrokeListToFullGraphInkStrokes(
              JSON.parse(JSON.stringify(egStrokes)),
              parsedSnap,
              cw,
              ch
            );
          }
        }
      }

      // 2. 현재 라이브 워크스페이스의 창모드 카드 필기 확인
      if (hsId === 'graph_card_1' || hsCase === 1) {
        const gWidget = document.getElementById('graphCardWidget');
        if (gWidget && gWidget.style.display !== 'none' && Array.isArray(this.graphInkStrokes) && this.graphInkStrokes.length > 0) {
          return this._buildFullGraphInkStrokesFromPipCard('primary');
        }
      } else if (Array.isArray(this.extraGraphCards) && this.extraGraphCards.length > 0) {
        const foundCard = this.extraGraphCards.find((c, idx) => c && (Number(c.caseIdx) || (idx + 2)) === hsCase);
        if (foundCard && foundCard.el && Array.isArray(foundCard.el._cardInkStrokes) && foundCard.el._cardInkStrokes.length > 0) {
          return this._buildFullGraphInkStrokesFromPipCard(foundCard);
        }
      }

      return [];
    }

    enterViewerGraphTouchMode(hotspot, slideIdx = 0) {
      if (!hotspot || !hotspot.graphSnapshot) return;
      this._commitPendingViewerCarouselImmediately();
      this._setSmartViewerCarouselAnimating(false);
      this._clearSmartViewerPdfHiResTile(true);
      this._viewerCompositeMountedSlide = null;
      this._viewerCompositeSmartBounds = null;
      this._viewerDidMutateLiveWorkspace = true;
      if (this._viewerPkg) this._viewerPkg._didMutateLiveWorkspace = true;
      try {
        const parsed = typeof hotspot.graphSnapshot === 'string' ? JSON.parse(hotspot.graphSnapshot) : hotspot.graphSnapshot;
        if (parsed && this._isToolkitCard(parsed)) {
          if (typeof this._openToolkitCardModal === 'function' && this._openToolkitCardModal(parsed, { silent: true })) {
            return;
          }
          if (parsed.nAxisStudioState && typeof this.openNAxisStudioModal === 'function') {
            this.openNAxisStudioModal(parsed.nAxisStudioState);
            return;
          }
        }
      } catch (_) { }
      this._activeViewerHotspot = hotspot;
      this._viewerSlideIdx = slideIdx;
      if (typeof this._resetSmartViewerGestureState === 'function') {
        this._resetSmartViewerGestureState();
      }
      if (!this._viewerGraphTouchHistoryArmed && typeof window !== 'undefined' && window.history && typeof window.history.pushState === 'function') {
        try {
          const curState = (window.history.state && typeof window.history.state === 'object') ? window.history.state : {};
          window.history.pushState({ ...curState, _graphlyViewerGraphTouch: 1 }, document.title, window.location.href);
          this._viewerGraphTouchHistoryArmed = true;
        } catch (_) { }
      }

      this._clearSmartViewerAutoHide(true);
      this._hideSmartViewerFloatingPageToast();
      const overlay = document.getElementById('smartNoteViewerOverlay');
      if (overlay) overlay.style.display = 'none';
      if (typeof this._syncIosTopGuardColor === 'function') this._syncIosTopGuardColor();

      this._isAudioSyncPlayerVisible = false;
      if (typeof this.syncAudioRecordUI === 'function') this.syncAudioRecordUI();
      if (this.virtualStylusEl) {
        this.virtualStylusEl.style.display = 'none';
      }
      document.body.classList.add('viewer-graph-touch-mode');
      if (this.activeEditingLabel && typeof this.commitEditingDropLineLabel === 'function') {
        this.commitEditingDropLineLabel();
      }
      if (this.activeEditingTextId && typeof this.commitEditingTextLabel === 'function') {
        this.commitEditingTextLabel();
      }
      if (!this._viewerTouchSavedGraphModePrefs) {
        this._viewerTouchSavedGraphModePrefs = {
          showGuides: Boolean(this.showGuides),
          isDropLineMode: Boolean(this.isDropLineMode),
          preDropLineInkTool: this._preDropLineInkTool || null,
          isTextToolMode: Boolean(this.isTextToolMode),
          isGraphSnapMode: Boolean(this.isGraphSnapMode),
          isPdfToGraphCropMode: Boolean(this.isPdfToGraphCropMode),
          isPdfCropChoiceMenuOpen: Boolean(this._isPdfCropChoiceMenuOpen)
        };
      }
      this.isDropLineMode = false;
      this.dropLineHoverCandidate = null;
      this._isAimingDropLine = false;
      this.isTextToolMode = false;
      this.isGraphSnapMode = false;
      this.isGraphSnapDragging = false;
      this.isPdfToGraphCropMode = false;
      this.isPdfToGraphCropDragging = false;
      this._isPdfCropChoiceMenuOpen = false;
      this._activeSnapDragRect = null;
      const touchDragBox = document.getElementById('graphSnapDragBox');
      if (touchDragBox) touchDragBox.style.display = 'none';
      const touchCanvasParent = this.canvas && this.canvas.parentElement;
      if (touchCanvasParent) {
        touchCanvasParent.classList.remove('drop-line-active', 'text-tool-active');
      }
      document.body.classList.remove('graph-snap-crosshair');
      if (this.canvas && this.canvas.classList) {
        this.canvas.classList.remove('graph-snap-crosshair');
      }
      if (typeof this._viewerTouchSavedUseViewfinder !== 'boolean') {
        this._viewerTouchSavedUseViewfinder = Boolean(this.useViewfinder);
      }
      this.useViewfinder = false;
      const pwPopTouch = document.getElementById('pwRegionPopover');
      if (pwPopTouch) pwPopTouch.style.display = 'none';
      if (this.pdfPageBoardData) {
        this._viewerTouchSavedPdfBoardData = this.pdfPageBoardData;
        this.pdfPageBoardData = null;
      }
      this._viewerTouchSavedGraphInkStrokes = Array.isArray(this.inkStrokes)
        ? this._fastCloneSlideValue(this.inkStrokes.filter(s => s && s.target === 'graph'))
        : [];
      this.inkStrokes = (this.inkStrokes || []).filter(s => s && ((s.target || 'board') === 'board' || s.onPdfBoard || s.isGraphStamp));
      const touchTargetSlide = (this._viewerPkg && Array.isArray(this._viewerPkg.playlistSlides))
        ? this._viewerPkg.playlistSlides[slideIdx]
        : null;
      if (
        touchTargetSlide &&
        typeof this._applyReplayVisualThemeAndPaper === 'function' &&
        (touchTargetSlide.themeKey !== undefined || touchTargetSlide.boardPaperType !== undefined || touchTargetSlide.isMonochromeMode !== undefined)
      ) {
        this._applyReplayVisualThemeAndPaper(touchTargetSlide.themeKey, touchTargetSlide.boardPaperType, touchTargetSlide.isMonochromeMode);
      }
      this.isGraphCovered = false;
      if (typeof this._viewerTouchSavedIsInkMode !== 'boolean') {
        this._viewerTouchSavedIsInkMode = Boolean(this.isInkMode);
        this._viewerTouchSavedActiveInkTool = this.activeInkTool || 'pen';
      }
      this.isInkMode = false;
      if (typeof this.syncInkUiVisibility === 'function') {
        this.syncInkUiVisibility();
      }
      document.body.classList.remove('ink-mode-active');
      this.updateInkCursor();

      this.applyPureGraphSnapshot(hotspot.graphSnapshot);
      const hasLoadedGraphInk = Array.isArray(this.inkStrokes) && this.inkStrokes.some(s => s && s.target === 'graph' && !s.onPdfBoard && !s.isGraphStamp);
      if (!hasLoadedGraphInk) {
        const fallbackStrokes = this._resolveFallbackViewerHotspotGraphInk(hotspot, slideIdx);
        if (Array.isArray(fallbackStrokes) && fallbackStrokes.length > 0) {
          if (!Array.isArray(this.inkStrokes)) this.inkStrokes = [];
          this.inkStrokes.push(...fallbackStrokes);
        }
      }
      this.showAxes = true;
      this.showGuides = false;
      this.activeGraphIdx = (this.graphs && this.graphs.length > 0) ? 0 : -1;
      this.isCurveSelected = (this.activeGraphIdx >= 0);
      this.selectedHandleIdx = null;

      this.resizeCanvas();
      this.autoCenterGraphForTouchViewer(hotspot.graphSnapshot);
      this._inkBakeDirty = true;
      if (typeof this.clearInkCache === 'function') this.clearInkCache();

      const touchBar = document.getElementById('viewerGraphTouchBar');
      const lblTitle = document.getElementById('lblViewerGraphTouchTitle');
      if (lblTitle) {
        lblTitle.textContent = '그래프';
      }
      this._renderViewerGraphCurveChips();
      if (touchBar) touchBar.style.display = 'flex';

      this.updateIntersections();
      this.render();
    }

    _renderViewerGraphCurveChips() {
      const box = document.getElementById('viewerGraphCurveChips');
      const touchBar = document.getElementById('viewerGraphTouchBar');
      const leftGroup = touchBar ? touchBar.querySelector('.viewer-graph-touch-left') : null;
      if (!box) return;
      box.innerHTML = '';
      const hasMulti = Boolean(this.graphs && this.graphs.length > 1);
      if (leftGroup) {
        leftGroup.style.display = hasMulti ? 'inline-flex' : 'none';
      }
      if (!hasMulti) return;
      this.graphs.forEach((g, idx) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'viewer-curve-chip' + (idx === this.activeGraphIdx ? ' active' : '');
        btn.textContent = `f${idx + 1}`;
        btn.style.borderColor = (typeof this.resolveGraphDisplayColor === 'function')
          ? this.resolveGraphDisplayColor(g.color || '#60a5fa')
          : (g.color || '#60a5fa');
        btn.onclick = () => {
          this.activeGraphIdx = idx;
          this.isCurveSelected = true;
          this.selectedHandleIdx = null;
          this._renderViewerGraphCurveChips();
          this.render();
        };
        box.appendChild(btn);
      });
    }

    autoCenterGraphForTouchViewer(rawSnapshot = null) {
      if (!this.graphs || this.graphs.length === 0) return;

      let parsedSnap = null;
      const srcSnap = rawSnapshot || (this._activeViewerHotspot && this._activeViewerHotspot.graphSnapshot) || null;
      if (srcSnap) {
        try {
          parsedSnap = typeof srcSnap === 'string' ? JSON.parse(srcSnap) : srcSnap;
        } catch (_) {
          parsedSnap = null;
        }
      }

      const isPipHotspot = Boolean(
        (parsedSnap && parsedSnap._isPipCardSnapshot) ||
        (this._activeViewerHotspot && String(this._activeViewerHotspot.id || '').startsWith('graph_card_'))
      );

      // 1. 창모드(PiP 그래프 카드) 핫스팟: 원점이나 핸들 평균이 아니라, 창모드에서 보고 있던 센터 좌표(centerMathX, centerMathY)에 100% 초점 동기화!
      if (parsedSnap && isPipHotspot) {
        const isTrig = Array.isArray(this.graphs) && this.graphs.some(g => g && ["sin_1period", "cos_1period", "tan_1period"].includes(g.type));
        const cardH = Math.max(60, parsedSnap._pipCardH || 353);
        const cardYSpan = (typeof parsedSnap.ySpan === 'number' && parsedSnap.ySpan > 0) ? parsedSnap.ySpan : (isTrig ? 5.0 : 5.1);
        const cardZoom = (typeof parsedSnap.zoomLevel === 'number' && parsedSnap.zoomLevel > 0) ? parsedSnap.zoomLevel : 1.0;
        const cardUnitScale = (cardH / 2) / Math.max(0.1, cardYSpan / cardZoom);
        const centerMathX = -(parsedSnap.panX || 0) / Math.max(1e-6, cardUnitScale);
        const centerMathY = (parsedSnap.panY || 0) / Math.max(1e-6, cardUnitScale);

        const baseCardYSpan = isTrig ? 5.0 : 5.1;
        const baseFullYSpan = isTrig ? 5.5 : 6.0;
        const spanScale = cardYSpan / baseCardYSpan;
        this.xSpan = isTrig ? 20.0 : 8.5;
        this.ySpan = Math.max(2.0, Math.min(18.0, (baseFullYSpan * spanScale) / Math.max(0.25, cardZoom)));
        this.zoomLevel = 1.0;
        this.targetZoom = 1.0;

        const sw = Math.max(300, this.screenWidth || window.innerWidth || 1440);
        const sh = Math.max(300, this.screenHeight || window.innerHeight || 900);
        const fullUnitScale = (sh / 2) / (this.ySpan / this.zoomLevel);
        this.panX = Math.round(-centerMathX * fullUnitScale);
        this.panY = Math.round(centerMathY * fullUnitScale);
        return;
      }

      // 2. 전체화면 그래프 모드 스냅샷(graph_live_1): 문제 카드 오프셋을 제거하고 보고 있던 시야 중심을 화면 정중앙에 배치
      if (parsedSnap && typeof parsedSnap.panX === 'number' && typeof parsedSnap.ySpan === 'number') {
        const sh = Math.max(300, this.screenHeight || window.innerHeight || 900);
        const snapYSpan = parsedSnap.ySpan || 6.0;
        const snapZoom = parsedSnap.zoomLevel || 1.0;
        const snapUnitScale = (sh / 2) / Math.max(0.1, snapYSpan / snapZoom);
        const pushOffsetX = (typeof this._lastFullGraphProblemPushX === 'number') ? this._lastFullGraphProblemPushX : 0;
        const effPanX = (parsedSnap.panX || 0) - pushOffsetX;
        const centerMathX = -effPanX / Math.max(1e-6, snapUnitScale);
        const centerMathY = (parsedSnap.panY || 0) / Math.max(1e-6, snapUnitScale);

        this.xSpan = parsedSnap.xSpan || 8.5;
        this.ySpan = snapYSpan;
        this.zoomLevel = snapZoom;
        this.targetZoom = snapZoom;
        const fullUnitScale = (sh / 2) / Math.max(0.1, this.ySpan / this.zoomLevel);
        this.panX = Math.round(-centerMathX * fullUnitScale);
        this.panY = Math.round(centerMathY * fullUnitScale);
        return;
      }

      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
      const expandPt = (x, y) => {
        if (!Number.isFinite(x) || !Number.isFinite(y)) return;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      };
      expandPt(0, 0);
      this.graphs.forEach(g => {
        if (g && Array.isArray(g.handles)) {
          g.handles.forEach(h => {
            const wPos = this.engine.getHandleWorldPos(g, h);
            if (wPos) expandPt(wPos.x, wPos.y);
          });
        }
      });
      if (!Number.isFinite(minX) || !Number.isFinite(maxX)) return;

      const midX = (minX + maxX) / 2;
      const midY = (minY + maxY) / 2;
      const spanX = Math.max(4.5, (maxX - minX) * 1.65);
      const spanY = Math.max(4.5, (maxY - minY) * 1.65);

      const sw = Math.max(300, this.screenWidth || window.innerWidth);
      const sh = Math.max(300, this.screenHeight || window.innerHeight);
      const aspect = sw / sh;
      const neededYSpan = Math.max(spanY / 2, (spanX / 2) / Math.max(0.45, aspect));
      this.ySpan = Math.max(3.2, Math.min(14.0, neededYSpan));
      this.zoomLevel = 1.0;

      const unitPx = (sh / 2) / this.ySpan;
      this.panX = -midX * unitPx;
      this.panY = midY * unitPx;
    }

    _restoreSavedViewerTouchInkState(keepStylusHidden = false) {
      if (this._viewerTouchSavedGraphModePrefs) {
        const gp = this._viewerTouchSavedGraphModePrefs;
        this._viewerTouchSavedGraphModePrefs = null;
        this.showGuides = Boolean(gp.showGuides);
        this.isDropLineMode = Boolean(gp.isDropLineMode);
        this._preDropLineInkTool = gp.preDropLineInkTool || null;
        this.dropLineHoverCandidate = null;
        this._isAimingDropLine = false;
        this.isTextToolMode = Boolean(gp.isTextToolMode);
        this.isGraphSnapMode = Boolean(gp.isGraphSnapMode);
        this.isGraphSnapDragging = false;
        this.isPdfToGraphCropMode = Boolean(gp.isPdfToGraphCropMode);
        this.isPdfToGraphCropDragging = false;
        this._isPdfCropChoiceMenuOpen = Boolean(gp.isPdfCropChoiceMenuOpen);
        this._activeSnapDragRect = null;
        if (typeof document !== 'undefined') {
          const chkG = document.getElementById('chkGuides');
          if (chkG) chkG.checked = this.showGuides;
          const btnGrid = document.getElementById('btnQuickGrid');
          if (btnGrid) btnGrid.classList.toggle('active', this.showGuides);
          const btnDl = document.getElementById('btnQuickDropLine');
          if (btnDl) btnDl.classList.toggle('active', this.isDropLineMode);
          const btnTxt = document.getElementById('btnQuickText');
          if (btnTxt) btnTxt.classList.toggle('active', this.isTextToolMode);
          const dragBox = document.getElementById('graphSnapDragBox');
          if (dragBox) dragBox.style.display = 'none';
          const cParent = this.canvas && this.canvas.parentElement;
          if (cParent) {
            cParent.classList.toggle('drop-line-active', this.isDropLineMode);
            cParent.classList.toggle('text-tool-active', this.isTextToolMode);
          }
          const hasSnapCross = Boolean(this.isGraphSnapMode || this.isPdfToGraphCropMode);
          if (document.body) document.body.classList.toggle('graph-snap-crosshair', hasSnapCross);
          if (this.canvas && this.canvas.classList) this.canvas.classList.toggle('graph-snap-crosshair', hasSnapCross);
        }
        if (typeof this.syncGraphSnapBarUI === 'function') {
          this.syncGraphSnapBarUI();
        }
      }
      if (typeof this._viewerTouchSavedIsInkMode !== 'boolean') return;
      const savedInkMode = this._viewerTouchSavedIsInkMode;
      const savedTool = this._viewerTouchSavedActiveInkTool;
      this._viewerTouchSavedIsInkMode = null;
      this._viewerTouchSavedActiveInkTool = null;
      this.isInkMode = savedInkMode;
      if (savedTool) {
        this.activeInkTool = savedTool;
      }
      if (typeof this.syncInkUiVisibility === 'function') {
        this.syncInkUiVisibility({ clampPillPosition: Boolean(this.isInkMode && this.isQuickPillRemoteOpen) });
      }
      if (typeof document !== 'undefined' && document.body) {
        document.body.classList.toggle('ink-mode-active', Boolean(this.isInkMode));
        document.body.classList.toggle('ink-select-tool-active', Boolean(this.isInkMode && this.activeInkTool === 'select'));
        document.body.classList.toggle('ink-laser-tool-active', Boolean(this.isInkMode && this.activeInkTool === 'laser'));
        document.body.classList.toggle('ink-sticker-tool-active', Boolean(this.isInkMode && this.activeInkTool === 'sticker'));
        document.body.classList.toggle('ink-lasso-tool-active', Boolean(this.isInkMode && this.activeInkTool === 'lasso'));
      }
      if (typeof this.updateInkCursor === 'function') {
        this.updateInkCursor();
      }
      if (keepStylusHidden && this.virtualStylusEl) {
        this.virtualStylusEl.style.display = 'none';
      }
    }

    exitViewerGraphTouchModeToViewer(options = null) {
      const fromPopstate = Boolean(options && options.fromPopstate);
      if (fromPopstate) {
        this._viewerGraphTouchHistoryArmed = false;
      } else if (this._viewerGraphTouchHistoryArmed) {
        this._viewerGraphTouchHistoryArmed = false;
        if (typeof window !== 'undefined' && window.history && typeof window.history.back === 'function') {
          this._suppressStudentVideoPopstateUntilMs = ((typeof performance !== 'undefined') ? performance.now() : Date.now()) + 450;
          try {
            window.history.back();
          } catch (_) {
            this._suppressStudentVideoPopstateUntilMs = 0;
          }
        }
      }
      document.body.classList.remove('viewer-graph-touch-mode');
      if (typeof this._viewerTouchSavedUseViewfinder === 'boolean') {
        this.useViewfinder = this._viewerTouchSavedUseViewfinder;
        this._viewerTouchSavedUseViewfinder = null;
      }
      const pwPopBack = document.getElementById('pwRegionPopover');
      if (pwPopBack) pwPopBack.style.display = 'none';
      if (this._viewerTouchSavedPdfBoardData && !this.pdfPageBoardData) {
        this.pdfPageBoardData = this._viewerTouchSavedPdfBoardData;
      }
      this._viewerTouchSavedPdfBoardData = null;
      if (Array.isArray(this._viewerTouchSavedGraphInkStrokes)) {
        if (!Array.isArray(this.inkStrokes)) this.inkStrokes = [];
        this.inkStrokes = this.inkStrokes.filter(s => s && s.target !== 'graph');
        this.inkStrokes.push(...this._viewerTouchSavedGraphInkStrokes);
        this._viewerTouchSavedGraphInkStrokes = null;
        this._inkBakeDirty = true;
        if (typeof this.clearInkCache === 'function') this.clearInkCache();
      }
      const touchBar = document.getElementById('viewerGraphTouchBar');
      if (touchBar) touchBar.style.display = 'none';

      const overlay = document.getElementById('smartNoteViewerOverlay');
      if (overlay) {
        overlay.style.display = 'flex';
        const curViewerSlide = (this._viewerPkg && Array.isArray(this._viewerPkg.playlistSlides))
          ? this._viewerPkg.playlistSlides[this._viewerSlideIdx || 0]
          : null;
        this._syncSmartViewerThemeForSlide(curViewerSlide);
        this.fitSmartViewerStageToScreen(false, null, { preserveViewState: true });
      }
      this._restoreSavedViewerTouchInkState(true);
      this._refreshSmartViewerAutoHideIfVisible(3000);
    }

    _teardownSmartViewerGpuAndDomResources(revokePkgBlobs = true) {
      if (typeof this._clearSmartViewerAutoHide === 'function') {
        this._clearSmartViewerAutoHide(true);
      }
      if (typeof this._hideSmartViewerFloatingPageToast === 'function') {
        this._hideSmartViewerFloatingPageToast();
      }
      if (this._viewerDeferredPostTurnTimer) {
        clearTimeout(this._viewerDeferredPostTurnTimer);
        this._viewerDeferredPostTurnTimer = null;
      }
      if (this._viewerResizeRebakeTimer) {
        clearTimeout(this._viewerResizeRebakeTimer);
        this._viewerResizeRebakeTimer = null;
      }
      this._stopSmartViewerBlankRiffle(false);
      this._clearSmartViewerPdfHiResTile(true);
      this._viewerCompositeMountedSlide = null;
      this._viewerCompositeSmartBounds = null;
      this._viewerNeighborsSyncedIdx = -1;
      this._viewerActivePointerCount = 0;
      this._stopSmartViewerInertia(true);
      this._invalidateSmartViewerViewportMetrics();
      this._clearSmartViewerPreloadedImages();
      if (revokePkgBlobs && this._viewerPkg) {
        this._revokeAllViewerPkgBlobUrls(this._viewerPkg);
      }
      [
        'smartNoteViewerPaperCanvas', 'smartNoteViewerPrevPaperCanvas', 'smartNoteViewerNextPaperCanvas',
        'smartNoteViewerInkCanvas', 'smartNoteViewerPrevInkCanvas', 'smartNoteViewerNextInkCanvas'
      ].forEach((cid) => {
        const cvEl = document.getElementById(cid);
        if (cvEl) {
          cvEl._renderedKey = '';
          cvEl.style.display = 'none';
          try { cvEl.width = 0; cvEl.height = 0; } catch (_) { }
        }
      });
      ['smartNoteViewerImg', 'smartNoteViewerPrevImg', 'smartNoteViewerNextImg'].forEach((iid) => {
        const imEl = document.getElementById(iid);
        if (imEl) {
          try {
            imEl.onload = null;
            imEl.onerror = null;
            imEl.removeAttribute('src');
          } catch (_) { }
        }
      });
      ['smartNoteViewerPrevStage', 'smartNoteViewerNextStage'].forEach((sid) => {
        const stEl = document.getElementById(sid);
        if (stEl) {
          stEl.dataset.ready = '0';
          stEl.style.display = 'none';
          stEl.style.willChange = '';
        }
      });
      const mainStage = document.getElementById('smartNoteViewerStage');
      if (mainStage) {
        mainStage.style.willChange = '';
      }
      const hotspotsEl = document.getElementById('smartNoteViewerHotspots');
      if (hotspotsEl) hotspotsEl.innerHTML = '';
    }

    _slideHasProblemLayer(slide) {
      if (!slide || typeof slide !== 'object') return false;
      if (slide.pdfPageBoardData) return true;
      if (slide.primaryProblemCard) {
        const pc = slide.primaryProblemCard;
        if (pc.imgSrc || pc.pdfCropRef || (pc.problemCardData && (pc.problemCardData.imgUrl || pc.problemCardData.pdfCropRef))) {
          return true;
        }
      }
      if (Array.isArray(slide.extraProblems) && slide.extraProblems.some(Boolean)) {
        return true;
      }
      if (slide.historyJson) {
        try {
          const hObj = typeof slide.historyJson === 'string' ? JSON.parse(slide.historyJson) : slide.historyJson;
          if (hObj && Array.isArray(hObj.inkStrokes) && hObj.inkStrokes.some(st => Boolean(st && st.isProblemStamp))) {
            return true;
          }
        } catch (_) { }
      }
      return false;
    }

    _hasAnyProblemLayerInSlides(slides) {
      if (!Array.isArray(slides) || !slides.length) return false;
      return slides.some(s => this._slideHasProblemLayer(s));
    }

    // 🔍 [문제만 가져오기] 필터(_applyExportFilterToSlideData)가 실제로 제거하는 필기·그래프·수식스탬프 요소 유무 1:1 정밀 판별
    //    (빠른 캡처 자동 고정 문제 스탬프 isProblemStamp 및 문제 원본 가림막 스티커는 문제 레이어이므로 제외!)
    _slideHasEditableInkOrGraph(slide) {
      if (!slide || typeof slide !== 'object') return false;
      if (slide.primaryGraphCard) return true;
      if (Array.isArray(slide.extraGraphs) && slide.extraGraphs.some(Boolean)) return true;
      if (
        slide.coveredGraphStateBackup &&
        Array.isArray(slide.coveredGraphStateBackup.graphs) &&
        slide.coveredGraphStateBackup.graphs.length > 0
      ) {
        return true;
      }
      if (
        slide.primaryProblemCard &&
        Array.isArray(slide.primaryProblemCard.problemInkStrokes) &&
        slide.primaryProblemCard.problemInkStrokes.length > 0
      ) {
        return true;
      }
      if (
        Array.isArray(slide.extraProblems) &&
        slide.extraProblems.some(ep => Boolean(
          ep && (
            (Array.isArray(ep.problemInkStrokes) && ep.problemInkStrokes.length > 0) ||
            (Array.isArray(ep.cardInkStrokes) && ep.cardInkStrokes.length > 0)
          )
        ))
      ) {
        return true;
      }
      if (Array.isArray(slide.graphs) && slide.graphs.length > 0) return true;
      if (Array.isArray(slide.inkStrokes) && slide.inkStrokes.some(st => Boolean(st && !st.isProblemStamp))) {
        return true;
      }
      if (slide.historyJson) {
        try {
          const hObj = typeof slide.historyJson === 'string' ? JSON.parse(slide.historyJson) : slide.historyJson;
          if (hObj && typeof hObj === 'object') {
            if (Array.isArray(hObj.graphs) && hObj.graphs.length > 0) return true;
            if (Array.isArray(hObj.dropLines) && hObj.dropLines.length > 0) return true;
            if (Array.isArray(hObj.textLabels) && hObj.textLabels.length > 0) return true;
            if (Array.isArray(hObj.inkStrokes) && hObj.inkStrokes.some(st => Boolean(st && !st.isProblemStamp))) {
              return true;
            }
            if (
              Array.isArray(hObj.boardStickers) &&
              hObj.boardStickers.some(stk => Boolean(stk && !stk.fromProblemStamp && !stk.onPdfBoard))
            ) {
              return true;
            }
          }
        } catch (_) { }
      }
      return false;
    }

    _hasAnyEditableInkOrGraphInSlides(slides) {
      if (!Array.isArray(slides) || !slides.length) return false;
      return slides.some(s => this._slideHasEditableInkOrGraph(s));
    }

    _slideHasPureInkAnnotation(slide) {
      if (!slide || typeof slide !== 'object') return false;
      if (
        slide.primaryProblemCard &&
        Array.isArray(slide.primaryProblemCard.problemInkStrokes) &&
        slide.primaryProblemCard.problemInkStrokes.length > 0
      ) {
        return true;
      }
      if (
        Array.isArray(slide.extraProblems) &&
        slide.extraProblems.some(ep => Boolean(
          ep && (
            (Array.isArray(ep.problemInkStrokes) && ep.problemInkStrokes.length > 0) ||
            (Array.isArray(ep.cardInkStrokes) && ep.cardInkStrokes.length > 0)
          )
        ))
      ) {
        return true;
      }
      if (
        slide.primaryGraphCard &&
        Array.isArray(slide.primaryGraphCard.graphInkStrokes) &&
        slide.primaryGraphCard.graphInkStrokes.length > 0
      ) {
        return true;
      }
      if (
        Array.isArray(slide.extraGraphs) &&
        slide.extraGraphs.some(eg => Boolean(
          eg && (
            (Array.isArray(eg.graphInkStrokes) && eg.graphInkStrokes.length > 0) ||
            (Array.isArray(eg.cardInkStrokes) && eg.cardInkStrokes.length > 0)
          )
        ))
      ) {
        return true;
      }
      if (Array.isArray(slide.inkStrokes) && slide.inkStrokes.some(st => Boolean(st && !st.isProblemStamp && !st.isGraphStamp))) {
        return true;
      }
      if (slide.historyJson) {
        try {
          const hObj = typeof slide.historyJson === 'string' ? JSON.parse(slide.historyJson) : slide.historyJson;
          if (hObj && typeof hObj === 'object') {
            if (Array.isArray(hObj.inkStrokes) && hObj.inkStrokes.some(st => Boolean(st && !st.isProblemStamp && !st.isGraphStamp))) {
              return true;
            }
            if (
              Array.isArray(hObj.boardStickers) &&
              hObj.boardStickers.some(stk => Boolean(stk && !stk.fromProblemStamp && !stk.onPdfBoard))
            ) {
              return true;
            }
          }
        } catch (_) { }
      }
      return false;
    }

    _slideHasGraphElement(slide) {
      if (!slide || typeof slide !== 'object') return false;
      if (slide.primaryGraphCard) return true;
      if (Array.isArray(slide.extraGraphs) && slide.extraGraphs.some(Boolean)) return true;
      if (
        slide.coveredGraphStateBackup &&
        Array.isArray(slide.coveredGraphStateBackup.graphs) &&
        slide.coveredGraphStateBackup.graphs.length > 0
      ) {
        return true;
      }
      if (Array.isArray(slide.graphs) && slide.graphs.length > 0) return true;
      if (Array.isArray(slide.inkStrokes) && slide.inkStrokes.some(st => Boolean(st && st.isGraphStamp))) return true;
      if (slide.historyJson) {
        try {
          const hObj = typeof slide.historyJson === 'string' ? JSON.parse(slide.historyJson) : slide.historyJson;
          if (hObj && typeof hObj === 'object') {
            if (Array.isArray(hObj.graphs) && hObj.graphs.length > 0) return true;
            if (Array.isArray(hObj.dropLines) && hObj.dropLines.length > 0) return true;
            if (Array.isArray(hObj.textLabels) && hObj.textLabels.length > 0) return true;
            if (Array.isArray(hObj.inkStrokes) && hObj.inkStrokes.some(st => Boolean(st && st.isGraphStamp))) return true;
          }
        } catch (_) { }
      }
      return false;
    }

    promptSharedViewerImportChoiceModal({ hasProblemLayer = true, isGraphOnlyWithoutInk = false } = {}) {
      if (typeof document === 'undefined' || !document.body) {
        return Promise.resolve('problem_and_ink');
      }
      return new Promise((resolve) => {
        this._dismissExistingCloudDupResolveModal();

        const fullTitleText = isGraphOnlyWithoutInk ? '문제와 그래프 가져오기' : '문제와 필기 가져오기';
        const fullSubText = isGraphOnlyWithoutInk
          ? '선생님이 세팅한 그래프와 문제를 함께 가져와 조작·풀이합니다'
          : '기존 풀이와 그래프를 가져와 첨삭하거나 이어서 편집합니다';
        const probBtnDisabledAttr = hasProblemLayer ? '' : ' disabled aria-disabled="true"';
        const probBtnDisabledCls = hasProblemLayer ? '' : ' is-disabled';
        const probTitleText = hasProblemLayer
          ? (isGraphOnlyWithoutInk ? '문제만 가져오기 (그래프 제외)' : '문제만 가져오기')
          : '문제만 가져오기 (문제 이미지 없음)';
        const probSubText = hasProblemLayer
          ? (isGraphOnlyWithoutInk
            ? '세팅된 그래프 없이 순수 문제 이미지만 가져와 직접 풀어봅니다'
            : '필기·그래프 없이 순수 문제만 가져와 직접 풀어봅니다')
          : '이 노트에는 분리된 문제 이미지나 PDF 배경이 없습니다';

        const backdrop = document.createElement('div');
        backdrop.id = 'modalCloudDupResolve';
        backdrop.className = 'cloud-dup-modal-backdrop';
        backdrop.setAttribute('data-modal-kind', 'viewer-edit-import-choice');
        backdrop.innerHTML = `
        <div class="cloud-dup-modal-card" role="dialog" aria-modal="true" aria-label="편집 데이터 가져오기 선택">
          <div class="cloud-dup-modal-title">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M12 20h9" />
              <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z" />
            </svg>
            <span>편집으로 가져오기</span>
          </div>
          <div class="cloud-dup-modal-desc">
            내 캔버스로 가져올 데이터를 선택해 주세요.<br>
            <span style="color:#64748b;font-size:11.5px;">음성은 제외되며, 기존 공유 링크와는 분리된 새 작업으로 열립니다.</span>
          </div>
          <div class="cloud-dup-modal-actions">
            <button type="button" class="cloud-dup-choice-btn is-overwrite" data-viewer-import-act="problem_and_ink">
              <span class="cloud-dup-choice-main">
                <svg width="13.5" height="13.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/></svg>
                <span>${fullTitleText}</span>
              </span>
              <span class="cloud-dup-choice-sub">${fullSubText}</span>
            </button>
            <button type="button" class="cloud-dup-choice-btn${probBtnDisabledCls}" data-viewer-import-act="problem_only"${probBtnDisabledAttr}>
              <span class="cloud-dup-choice-main">
                <svg width="13.5" height="13.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>
                <span>${probTitleText}</span>
              </span>
              <span class="cloud-dup-choice-sub">${probSubText}</span>
            </button>
          </div>
          <div class="cloud-dup-modal-footer" style="justify-content: flex-end;">
            <button type="button" class="cloud-dup-cancel-btn" data-viewer-import-act="cancel">취소</button>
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
          }
        };

        window.addEventListener('keydown', onKeyDown, true);
        backdrop.addEventListener('click', (e) => {
          if (e.target === backdrop) cleanupAndResolve('cancel');
        });
        backdrop.querySelectorAll('[data-viewer-import-act]').forEach((btn) => {
          btn.onclick = (e) => {
            e.stopPropagation();
            if (btn.disabled || btn.classList.contains('is-disabled')) return;
            cleanupAndResolve(btn.getAttribute('data-viewer-import-act') || 'cancel');
          };
        });

        document.body.appendChild(backdrop);
        const defaultBtn = backdrop.querySelector('[data-viewer-import-act="problem_and_ink"]');
        if (defaultBtn) setTimeout(() => defaultBtn.focus(), 20);
      });
    }

    _buildDetachedWorkspaceSlidesFromViewerPkg(closingPkg, importMode = 'problem_and_ink') {
      const rawSlides = (closingPkg && Array.isArray(closingPkg.playlistSlides) && closingPkg.playlistSlides.length > 0)
        ? closingPkg.playlistSlides
        : (closingPkg && closingPkg.slideData ? [closingPkg.slideData] : []);
      const isProblemOnly = (importMode === 'problem_only');
      const filterOpts = isProblemOnly
        ? { includeProblem: true, includeGraph: false, includeInk: false, includeAudio: false }
        : { includeProblem: true, includeGraph: true, includeInk: true, includeAudio: false };

      return rawSlides.map((rawSlide, rawIdx) => {
        const slide = this._applyExportFilterToSlideData(rawSlide, filterOpts);
        if (!slide || typeof slide !== 'object') return slide;

        slide._originSharedSlideIdx = rawIdx;
        slide.audioSyncData = null;
        if (slide.uiWorkspaceState && typeof slide.uiWorkspaceState === 'object') {
          slide.uiWorkspaceState.allUIHidden = false;
          slide.uiWorkspaceState.inkBarHidden = false;
        }
        delete slide._runtimeUndoStack;
        delete slide._runtimeRedoStack;
        delete slide.viewerSnapshotDataUrl;
        delete slide._viewerHiResRendered;
        delete slide._viewerBlobUrl;
        delete slide._viewerPaperBlobUrl;
        delete slide._viewerPaperCanvas;
        delete slide.viewerGraphHotspots;
        delete slide.viewerStickerHotspots;
        delete slide.viewerSmartBounds;
        delete slide._refEntryIdx;
        delete slide._refLocalSlideIdx;
        delete slide._needsRefVisualHydration;
        delete slide._hasRefSourceTitle;

        if (isProblemOnly) {
          // 흰색 해설 필기가 제거되므로 어두운 칠판 배경이 남지 않도록 깔끔한 라이트 기본 배경으로 정합화
          const prefLight = (
            this._userPreferredThemeKey &&
            this.canvasThemes &&
            this.canvasThemes[this._userPreferredThemeKey] &&
            this.canvasThemes[this._userPreferredThemeKey].isLight
          ) ? this._userPreferredThemeKey : 'white_paper';
          slide.themeKey = prefLight;
          slide.boardPaperType = 'blank';
          slide.isMonochromeMode = false;
          // 전체 그래프 모드였던 슬라이드라도 문제가 존재하면 칠판 모드로 열어 문제 카드가 숨겨지지 않게 보장
          if (this._slideHasProblemLayer(slide)) {
            slide.isGraphCovered = true;
          }
          // 문제 위 정답 가림막 스티커가 열려 있던 상태(revealed: true)였다면 다시 가려진 상태로 초기화
          if (slide.primaryProblemCard && Array.isArray(slide.primaryProblemCard.problemCardStickers)) {
            slide.primaryProblemCard.problemCardStickers.forEach((stk) => {
              if (stk) stk.revealed = false;
            });
          }
          if (Array.isArray(slide.extraProblems)) {
            slide.extraProblems.forEach((ep) => {
              if (ep && Array.isArray(ep.cardStickers)) {
                ep.cardStickers.forEach((stk) => {
                  if (stk) stk.revealed = false;
                });
              }
            });
          }
          if (slide.historyJson) {
            try {
              const hObj = typeof slide.historyJson === 'string' ? JSON.parse(slide.historyJson) : slide.historyJson;
              if (hObj && Array.isArray(hObj.boardStickers)) {
                hObj.boardStickers.forEach((stk) => {
                  if (stk) stk.revealed = false;
                });
              }
              slide.historyJson = hObj;
            } catch (_) { }
          }
        }
        return slide;
      });
    }

    _severSharedLinkSessionCompletely() {
      this._viewerPkg = null;
      this._initialSharedCloudPkg = null;
      this._initialSharedData = null;
      this._activeLoadedCloudLibraryMeta = null;
      this._syncWorkspaceTitleInputs('');
      this._isPureSharedViewerSession = false;
      this._sharedEnteredEditCleanState = null;
      this._viewerDidMutateLiveWorkspace = false;
      this._resetActiveShareSessionCache();
      if (typeof this._invalidateShareModalLinkCache === 'function') {
        this._invalidateShareModalLinkCache();
      }
      if (typeof window !== 'undefined' && window.location && window.history && window.history.replaceState) {
        let nextSearch = window.location.search || '';
        if (nextSearch) {
          try {
            const params = new URLSearchParams(nextSearch);
            let mutated = false;
            ['cloud', 'share', 'student', 's', 'view', 'vault'].forEach((k) => {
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
    }

    _cloneCleanOriginViewerPkgForRecall(closingPkg) {
      if (!closingPkg || typeof closingPkg !== 'object') return null;
      const cloned = this._fastCloneSlideValue(closingPkg);
      if (!cloned || typeof cloned !== 'object') return null;
      delete cloned._didMutateLiveWorkspace;
      delete cloned._savedBodyThemeLight;
      if (Array.isArray(cloned.playlistSlides)) {
        for (let i = 0; i < cloned.playlistSlides.length; i++) {
          const sl = cloned.playlistSlides[i];
          if (!sl || typeof sl !== 'object') continue;
          delete sl._viewerBlobUrl;
          delete sl._viewerPaperBlobUrl;
          delete sl._viewerPaperCanvas;
          delete sl._viewerHiResRendered;
          delete sl._viewerPaperRenderPromise;
          delete sl._runtimeUndoStack;
          delete sl._runtimeRedoStack;
        }
      }
      return cloned;
    }

    _restoreFromLocalPreviewSnapshotBackup(bk, targetIdx = 0) {
      if (!bk || !Array.isArray(bk.slides) || !bk.slides.length) return false;
      this._hasImportedSlideThemeContext = Boolean(bk.hasImportedThemeCtx);
      const safeIdx = bk.slides.length > 1
        ? Math.max(0, Math.min(bk.slides.length - 1, Number(targetIdx) || 0))
        : 0;
      if (bk.isPlaylist || bk.slides.length > 1) {
        if (bk.savedSlideUndoMap instanceof Map) {
          for (let i = 0; i < bk.slides.length; i++) {
            const sl = bk.slides[i];
            if (!sl || !sl.slideUid) continue;
            const uEntry = bk.savedSlideUndoMap.get(sl.slideUid);
            if (uEntry) {
              this._setHiddenSlideUndoStacks(
                sl,
                uEntry.u !== undefined ? uEntry.u : undefined,
                uEntry.r !== undefined ? uEntry.r : undefined
              );
            }
          }
        }
        const origSlide = bk.slides[bk.index];
        if (origSlide) {
          this._setHiddenSlideUndoStacks(
            origSlide,
            Array.isArray(bk.liveUndoStack) ? [...bk.liveUndoStack] : [],
            Array.isArray(bk.liveRedoStack) ? [...bk.liveRedoStack] : []
          );
        }
        this.lessonPlaylistSlides = bk.slides;
        this.isLessonPlaylistActive = true;
        this.lessonPlaylistIndex = safeIdx;
        if (typeof this._applyReplayVisualThemeAndPaper === 'function') {
          const destSl = this.lessonPlaylistSlides[safeIdx];
          this._applyReplayVisualThemeAndPaper(
            (destSl && destSl.themeKey) || bk.themeKey || 'white_paper',
            (destSl && destSl.boardPaperType) || bk.boardPaperType || 'blank',
            Boolean(destSl && destSl.isMonochromeMode !== undefined ? destSl.isMonochromeMode : bk.isMonochromeMode)
          );
        }
        this.deserializeFullSlideState(this.lessonPlaylistSlides[safeIdx]);
        if (safeIdx === bk.index) {
          this.undoStack = Array.isArray(bk.liveUndoStack) ? [...bk.liveUndoStack] : [];
          this.redoStack = Array.isArray(bk.liveRedoStack) ? [...bk.liveRedoStack] : [];
        } else {
          const destSlide = this.lessonPlaylistSlides[safeIdx];
          this.undoStack = (destSlide && Array.isArray(destSlide._runtimeUndoStack)) ? [...destSlide._runtimeUndoStack] : [];
          this.redoStack = (destSlide && Array.isArray(destSlide._runtimeRedoStack)) ? [...destSlide._runtimeRedoStack] : [];
        }
        this.syncLessonPlaylistNavBarUI();
        if (bk.inkColorPrefs) {
          this._restoreInkColorPrefsBackup(bk.inkColorPrefs);
        }
        if (typeof this.updateUndoRedoUI === 'function') this.updateUndoRedoUI();
        return true;
      }

      this.isLessonPlaylistActive = false;
      this.syncLessonPlaylistNavBarUI();
      if (typeof this._applyReplayVisualThemeAndPaper === 'function') {
        this._applyReplayVisualThemeAndPaper(bk.themeKey || 'white_paper', bk.boardPaperType || 'blank', Boolean(bk.isMonochromeMode));
      }
      this.deserializeFullSlideState(bk.slides[0]);
      this.undoStack = Array.isArray(bk.liveUndoStack) ? [...bk.liveUndoStack] : [];
      this.redoStack = Array.isArray(bk.liveRedoStack) ? [...bk.liveRedoStack] : [];
      if (bk.inkColorPrefs) {
        this._restoreInkColorPrefsBackup(bk.inkColorPrefs);
      }
      if (typeof this.updateUndoRedoUI === 'function') this.updateUndoRedoUI();
      return true;
    }

    async openOriginSharedSolutionViewer() {
      if (!this._originSharedViewerPkg || !Array.isArray(this._originSharedViewerPkg.playlistSlides) || !this._originSharedViewerPkg.playlistSlides.length) {
        return;
      }
      if (this._isSmartNoteViewerOverlayOpen() || this.isStudentAudioVideoOnlyMode) {
        return;
      }
      if (typeof this._blockActionDuringAudioRecording === 'function' && this._blockActionDuringAudioRecording()) {
        return;
      }
      if (this.activeEditingLabel && typeof this.commitEditingDropLineLabel === 'function') {
        this.commitEditingDropLineLabel();
      }
      if (this.activeEditingTextId && typeof this.commitEditingTextLabel === 'function') {
        this.commitEditingTextLabel();
      }
      if ((this.isAudioPlaying || this._isAudioReplayActive) && typeof this.stopAudioPlayback === 'function') {
        this.stopAudioPlayback(true);
      }
      const preOriginInkPrefs = this._captureInkColorPrefsBackup();
      if (!this.isDrawerCollapsed && typeof this.closeDrawer === 'function') {
        this.closeDrawer();
      }
      if (this._stoppingAudioRecordingPromise) {
        await this._stoppingAudioRecordingPromise.catch(() => { });
      }
      if (Array.isArray(this._pendingSlideAudioFinalizers) && this._pendingSlideAudioFinalizers.length > 0) {
        await Promise.all([...this._pendingSlideAudioFinalizers]).catch(() => { });
      }
      if (this.isLessonPlaylistActive && Array.isArray(this.lessonPlaylistSlides) && this.lessonPlaylistSlides.length > 0) {
        this.saveCurrentSlideIntoPlaylist();
      }
      const rawSlides = this._getActiveSlidesForExport('내 풀이');
      if (!rawSlides || !rawSlides.length) return;

      const activeIdx = (this.isLessonPlaylistActive && typeof this.lessonPlaylistIndex === 'number')
        ? Math.max(0, Math.min(rawSlides.length - 1, this.lessonPlaylistIndex))
        : 0;
      const savedSlideUndoMap = new Map();
      if (this.isLessonPlaylistActive && Array.isArray(this.lessonPlaylistSlides)) {
        for (let i = 0; i < this.lessonPlaylistSlides.length; i++) {
          const sl = this.lessonPlaylistSlides[i];
          if (sl && sl.slideUid && (sl._runtimeUndoStack || sl._runtimeRedoStack)) {
            savedSlideUndoMap.set(sl.slideUid, {
              u: sl._runtimeUndoStack,
              r: sl._runtimeRedoStack
            });
          }
        }
      }
      this._localEditBackupBeforeOriginSolution = {
        isPlaylist: Boolean(this.isLessonPlaylistActive),
        index: activeIdx,
        slides: this._fastCloneSlideValue(rawSlides),
        liveUndoStack: Array.isArray(this.undoStack) ? [...this.undoStack] : [],
        liveRedoStack: Array.isArray(this.redoStack) ? [...this.redoStack] : [],
        savedSlideUndoMap,
        hasImportedThemeCtx: Boolean(this._hasImportedSlideThemeContext),
        themeKey: this.currentThemeKey || 'white_paper',
        boardPaperType: this.boardPaperType || 'blank',
        isMonochromeMode: Boolean(this.isMonochromeMode),
        inkColorPrefs: preOriginInkPrefs
      };

      let matchedOriginIdx = 0;
      if (this.isLessonPlaylistActive && Array.isArray(this.lessonPlaylistSlides) && this.lessonPlaylistSlides.length > 0) {
        for (let k = activeIdx; k >= 0; k--) {
          const candidate = this.lessonPlaylistSlides[k];
          if (candidate && typeof candidate._originSharedSlideIdx === 'number' && Number.isFinite(candidate._originSharedSlideIdx)) {
            matchedOriginIdx = candidate._originSharedSlideIdx;
            break;
          }
        }
      } else if (typeof this._activeSlideOriginSharedIdx === 'number' && Number.isFinite(this._activeSlideOriginSharedIdx)) {
        matchedOriginIdx = this._activeSlideOriginSharedIdx;
      }

      const originPkgClone = this._cloneCleanOriginViewerPkgForRecall(this._originSharedViewerPkg);
      if (!originPkgClone) {
        this._localEditBackupBeforeOriginSolution = null;
        return;
      }
      const maxOriginIdx = Math.max(0, originPkgClone.playlistSlides.length - 1);
      originPkgClone._isOriginSolutionOverlay = true;
      originPkgClone._savedLocalInkColorPrefs = preOriginInkPrefs;
      originPkgClone.currentIndex = Math.max(0, Math.min(maxOriginIdx, matchedOriginIdx));
      await this.openSmartNoteViewer(originPkgClone, true);
    }

    async exitSmartNoteViewerToEditMode() {
      const closingPkg = this._viewerPkg;
      if (closingPkg && closingPkg._isRefPlaylistPointer) {
        await this._ensureAllPlaylistRefVisualLayersHydrated(closingPkg);
      }
      const isLocalPreview = Boolean(
        closingPkg && (
          closingPkg._isLocalPreview ||
          closingPkg._isLocalDirectWorkspacePreview ||
          closingPkg._isLocalFilteredPreview ||
          closingPkg._isPromoBannerDraftPreview ||
          closingPkg._isOriginSolutionOverlay
        )
      );

      let chosenImportMode = null;
      let isGraphOnlyWithoutInk = false;
      let slidesForCheck = [];
      let hasInkOrGraphLayer = false;
      if (closingPkg && !isLocalPreview) {
        slidesForCheck = Array.isArray(closingPkg.playlistSlides) && closingPkg.playlistSlides.length > 0
          ? closingPkg.playlistSlides
          : (closingPkg.slideData ? [closingPkg.slideData] : []);
        const hasProblemLayer = this._hasAnyProblemLayerInSlides(slidesForCheck);
        hasInkOrGraphLayer = this._hasAnyEditableInkOrGraphInSlides(slidesForCheck);
        if (!hasInkOrGraphLayer) {
          // 필기·그래프·해설스탬프가 전혀 없는 순수 문제(또는 완전 백지) 링크는 중복 질문 없이 즉시 편집 직행!
          chosenImportMode = hasProblemLayer ? 'problem_only' : 'problem_and_ink';
        } else {
          const hasPureInk = slidesForCheck.some(s => this._slideHasPureInkAnnotation(s));
          const hasGraphElem = slidesForCheck.some(s => this._slideHasGraphElement(s));
          isGraphOnlyWithoutInk = Boolean(!hasPureInk && hasGraphElem);
          chosenImportMode = await this._withSmartViewerAutoHideHold(() => this.promptSharedViewerImportChoiceModal({
            hasProblemLayer,
            isGraphOnlyWithoutInk
          }));
          if (!chosenImportMode || chosenImportMode === 'cancel') {
            return;
          }
        }
      }

      this._clearSmartViewerAutoHide(true);
      this._hideSmartViewerFloatingPageToast();
      this._viewerPrewarmToken = (this._viewerPrewarmToken || 0) + 1;
      this._commitPendingViewerCarouselImmediately();
      this._setSmartViewerCarouselAnimating(false);
      if (this._inflightViewerPrewarmPromise) {
        try { await this._inflightViewerPrewarmPromise; } catch (_) { }
      }

      const overlay = document.getElementById('smartNoteViewerOverlay');
      if (overlay) {
        overlay.style.display = 'none';
        overlay.classList.remove('viewer-immersive-fullscreen', 'viewer-entry-gate-active', 'is-promo-draft-preview');
      }
      const fsGate = document.getElementById('viewerFullscreenGate');
      if (fsGate) fsGate.style.display = 'none';
      document.body.classList.remove('viewer-graph-touch-mode');
      document.body.classList.remove('student-mode');
      this._isAudioSyncPlayerVisible = false;
      if (typeof this.syncAudioRecordUI === 'function') this.syncAudioRecordUI();
      const touchBar = document.getElementById('viewerGraphTouchBar');
      if (touchBar) touchBar.style.display = 'none';

      if (closingPkg) {
        const targetIdx = this._viewerSlideIdx || 0;
        if (!isLocalPreview && chosenImportMode) {
          let originShortId = '';
          if (typeof closingPkg.id === 'string' && /^s[a-z0-9]+/i.test(closingPkg.id)) {
            originShortId = closingPkg.id;
          } else if (typeof window !== 'undefined' && window.location) {
            const qm = String(window.location.search || '').match(/(?:\?|&)(?:s|cloud)=([A-Za-z0-9_-]{6,64})(?:&|$)/);
            const hm = String(window.location.hash || '').match(/cloud=([A-Za-z0-9_-]+)/);
            if (qm && qm[1]) originShortId = qm[1];
            else if (hm && hm[1]) originShortId = hm[1];
          }
          const hasAnyAudioInOrigin = slidesForCheck.some(
            s => Boolean(s && s.audioSyncData && (Number(s.audioSyncData.durationMs) > 0 || s.audioSyncData._isLazyAudioStub))
          );
          const canShowOriginSolutionBtn = Boolean(chosenImportMode === 'problem_only' && (hasInkOrGraphLayer || hasAnyAudioInOrigin));
          const originViewerPkgForRecall = canShowOriginSolutionBtn
            ? this._cloneCleanOriginViewerPkgForRecall(closingPkg)
            : null;

          // ✂️ [외부 공유 링크 -> 내 캔버스 사본 가져오기]: 음성 제외 + 선택한 레이어만 복제 + 기존 공유 링크와 100% 물리 단절!
          const detachedSlides = this._buildDetachedWorkspaceSlidesFromViewerPkg(closingPkg, chosenImportMode);
          const safeTargetIdx = detachedSlides.length > 0
            ? Math.max(0, Math.min(detachedSlides.length - 1, targetIdx))
            : 0;
          this._teardownSmartViewerGpuAndDomResources(true);
          this._severSharedLinkSessionCompletely();
          this._restoreSavedViewerTouchInkState(false);

          if (chosenImportMode === 'problem_only') {
            const prefLight = (
              this._userPreferredThemeKey &&
              this.canvasThemes &&
              this.canvasThemes[this._userPreferredThemeKey] &&
              this.canvasThemes[this._userPreferredThemeKey].isLight
            ) ? this._userPreferredThemeKey : 'white_paper';
            const needPreserveUserThemeOrPaper = Boolean(
              (this._userPreferredThemeKey && this._userPreferredThemeKey !== prefLight) ||
              (this._userPreferredBoardPaperType && this._userPreferredBoardPaperType !== 'blank')
            );
            if (needPreserveUserThemeOrPaper) {
              this._enterImportedSlideThemeContext();
            } else {
              this._hasImportedSlideThemeContext = false;
            }
            if (typeof this._applyReplayVisualThemeAndPaper === 'function') {
              this._applyReplayVisualThemeAndPaper(prefLight, 'blank', false);
            }
          } else {
            this._enterImportedSlideThemeContext();
          }

          this._setSharedEditDerivedSessionState({
            active: true,
            originShortId,
            originViewerPkg: originViewerPkgForRecall,
            showOriginSolutionBtn: canShowOriginSolutionBtn
          });

          if (detachedSlides.length > 0) {
            this.applyCloudSharePackage({
              id: 'fork_' + Date.now().toString(36),
              createdAt: Date.now(),
              playlistSlides: detachedSlides,
              isPlaylist: detachedSlides.length > 1 || Boolean(closingPkg.isPlaylist),
              currentIndex: safeTargetIdx
            });
          }
          this.undoStack = [];
          this.redoStack = [];
          if (typeof this.updateUndoRedoUI === 'function') {
            this.updateUndoRedoUI();
          }

          this._ensureStandardVisibleEditorUI(true);
          const resetBar = document.getElementById('sharedResetBar');
          if (resetBar) resetBar.style.display = 'none';
          if (typeof this._syncIosTopGuardColor === 'function') this._syncIosTopGuardColor();
          this._inkBakeDirty = true;
          this.resizeCanvas();
          if (this.isGraphCovered && this.pdfPageBoardData && typeof this._fitPdfBoardToCurrentViewport === 'function') {
            this._fitPdfBoardToCurrentViewport({ mode: 'enter_edit' });
          }
          if (typeof this.updateProblemCardPosition === 'function') {
            this.updateProblemCardPosition();
          }
          this.render();
          this._sharedEnteredEditCleanState = {
            sig: typeof this._computeLiveWorkspaceFastSignature === 'function' ? this._computeLiveWorkspaceFastSignature() : '',
            undoLen: 0,
            slidesLen: (this.isLessonPlaylistActive && Array.isArray(this.lessonPlaylistSlides)) ? this.lessonPlaylistSlides.length : 1,
            hadPdfDoc: Boolean(this.pdfDoc)
          };
          this._markWorkspaceCleanBaseline();
          if (typeof this.showToast === 'function') {
            this.showToast(
              chosenImportMode === 'problem_only'
                ? '📝 문제만 내 캔버스로 가져왔습니다.'
                : (isGraphOnlyWithoutInk
                  ? '📐 문제와 그래프를 내 캔버스로 가져왔습니다.'
                  : '✏️ 문제와 필기를 내 캔버스로 가져왔습니다.')
            );
          }
          return;
        }

        if (closingPkg._isOriginSolutionOverlay && this._localEditBackupBeforeOriginSolution) {
          // 원본 해설 열람 중 온디맨드 로드된 음성 데이터가 있다면 원본 캐시에 보존하여 재열람 시 0.0초 재생 보장
          if (
            this._originSharedViewerPkg &&
            Array.isArray(this._originSharedViewerPkg.playlistSlides) &&
            Array.isArray(closingPkg.playlistSlides)
          ) {
            const minLen = Math.min(this._originSharedViewerPkg.playlistSlides.length, closingPkg.playlistSlides.length);
            for (let i = 0; i < minLen; i++) {
              const srcSl = closingPkg.playlistSlides[i];
              const dstSl = this._originSharedViewerPkg.playlistSlides[i];
              if (
                srcSl &&
                dstSl &&
                srcSl.audioSyncData &&
                !srcSl.audioSyncData._isLazyAudioStub &&
                (!dstSl.audioSyncData || dstSl.audioSyncData._isLazyAudioStub)
              ) {
                dstSl.audioSyncData = this._fastCloneSlideValue(srcSl.audioSyncData);
              }
            }
          }
          const originBk = this._localEditBackupBeforeOriginSolution;
          this._localEditBackupBeforeOriginSolution = null;
          this._restoreFromLocalPreviewSnapshotBackup(originBk, originBk.index);
        } else {
          const canSkipWorkspaceReDeserialize = Boolean(
            closingPkg._isLocalDirectWorkspacePreview &&
            !this._viewerDidMutateLiveWorkspace &&
            (!this.isLessonPlaylistActive || targetIdx === this.lessonPlaylistIndex)
          );
          if (canSkipWorkspaceReDeserialize) {
            this._localPreviewOriginalBackup = null;
            if (typeof this._viewerSavedBodyThemeLight === 'boolean' && document.body) {
              document.body.classList.toggle('theme-light', this._viewerSavedBodyThemeLight);
            }
            if (this.isLessonPlaylistActive) {
              this.syncLessonPlaylistNavBarUI();
            }
          } else if (closingPkg._isLocalDirectWorkspacePreview && this._localPreviewOriginalBackup) {
            const directBk = this._localPreviewOriginalBackup;
            this._localPreviewOriginalBackup = null;
            this._restoreFromLocalPreviewSnapshotBackup(directBk, targetIdx);
          } else if (closingPkg._isLocalFilteredPreview && this._localEditBackupBeforeFilteredPreview) {
            const bk = this._localEditBackupBeforeFilteredPreview;
            this._localEditBackupBeforeFilteredPreview = null;
            const safeIdx = bk.slides.length > 1
              ? Math.max(0, Math.min(bk.slides.length - 1, closingPkg.exportScope === 'all' ? targetIdx : bk.index))
              : 0;
            if (bk.isPlaylist || bk.slides.length > 1) {
              this.startLessonPlaylist(bk.slides, safeIdx);
            } else if (bk.slides[0]) {
              this.isLessonPlaylistActive = false;
              this.syncLessonPlaylistNavBarUI();
              this.deserializeFullSlideState(bk.slides[0]);
            }
          } else if (
            closingPkg._isLocalDirectWorkspacePreview &&
            this.isLessonPlaylistActive &&
            Array.isArray(this.lessonPlaylistSlides) &&
            this.lessonPlaylistSlides.length > 0 &&
            this.lessonPlaylistSlides[targetIdx]
          ) {
            this.lessonPlaylistIndex = targetIdx;
            this.deserializeFullSlideState(this.lessonPlaylistSlides[targetIdx]);
            this.syncLessonPlaylistNavBarUI();
          } else {
            closingPkg.currentIndex = targetIdx;
            this.applyCloudSharePackage(closingPkg);
          }
          if (closingPkg && closingPkg._savedLocalInkColorPrefs) {
            this._restoreInkColorPrefsBackup(closingPkg._savedLocalInkColorPrefs);
          }
        }
      }

      // 🧹 [내 작업 중 뷰어 미리보기 -> 편집 복귀 시 VRAM·Blob·30페이지 복제 패키지 잔류 메모리 0바이트 완전 소각]
      this._teardownSmartViewerGpuAndDomResources(true);
      if (this._initialSharedCloudPkg && this._initialSharedCloudPkg._isLocalPreview) {
        this._initialSharedCloudPkg = null;
      }
      this._viewerPkg = null;
      this._viewerDidMutateLiveWorkspace = false;
      this._localPreviewOriginalBackup = null;
      if (typeof this._syncIosTopGuardColor === 'function') this._syncIosTopGuardColor();

      const resetBar = document.getElementById('sharedResetBar');
      if (resetBar) {
        resetBar.style.display = 'none';
      }
      this._restoreSavedViewerTouchInkState(false);
      this._inkBakeDirty = true;
      this.resizeCanvas();
      if (this.isGraphCovered && this.pdfPageBoardData && typeof this._fitPdfBoardToCurrentViewport === 'function') {
        this._fitPdfBoardToCurrentViewport({ mode: 'enter_edit' });
      }
      if (typeof this.updateProblemCardPosition === 'function') {
        this.updateProblemCardPosition();
      }
      this.render();
    }

    applyCloudSharePackage(pkg) {
      if (!pkg || !Array.isArray(pkg.playlistSlides) || !pkg.playlistSlides.length) return;
      if (pkg.playlistSlides.length > 1 || pkg.isPlaylist) {
        this.startLessonPlaylist(pkg.playlistSlides, pkg.currentIndex || 0);
      } else {
        this.isLessonPlaylistActive = false;
        this.deserializeFullSlideState(pkg.playlistSlides[0]);
        this._syncLessonTeachingModeForSlides(pkg.playlistSlides);
        this.syncLessonPlaylistNavBarUI();
      }
    }

    // 역직렬화된 데이터를 캔버스에 완벽 복원
    applyState(data) {
      if (!data || !data.g) return;
      if (this.isGraphCovered) {
        this.enterGraphModeFromBoard();
      }

      // 1. 그래프 레이어 복원
      const baseStamp = Date.now();
      this.graphs = data.g.map((gItem, idx) => {
        const g = {
          id: `g_${baseStamp}_${idx}`,
          type: gItem.t,
          category: (this.meta[gItem.t] && this.meta[gItem.t].category) || '📐 다항함수',
          color: gItem.c || this.colorPalette[idx % this.colorPalette.length],
          lineWidth: gItem.w || 2.8,
          isAbsolute: gItem.a === 1,
          shapeMode: gItem.qm || 'free',
          originCenter: Boolean(gItem.qo),
          isTransposedYX: gItem.tyx === 1,
          linkedInverseId: null,
          handles: []
        };

        if (gItem.qm) g.quadMode = gItem.qm;
        if (gItem.qo) g.quadOriginCenter = true;
        g.isFrozen = gItem.fz === 1;
        g.freezeOffset = (gItem.fzo && Array.isArray(gItem.fzo)) ? { x: gItem.fzo[0], y: gItem.fzo[1] } : { x: 0, y: 0 };
        g.frozenInvertH = gItem.fzh === 1;
        g.frozenInvertV = gItem.fzv === 1;
        g.frozenAbsolute = gItem.fza === 1;
        if (gItem.ind === 1 || g.isTransposedYX) g.isIndependent = true;
        if (Array.isArray(gItem.tr) && gItem.tr.length > 0) {
          g.transforms = gItem.tr.map(tItem => ({
            offset: (tItem && Array.isArray(tItem.o))
              ? { x: Number(tItem.o[0]) || 0, y: Number(tItem.o[1]) || 0 }
              : { x: Number(tItem && tItem.ox) || 0, y: Number(tItem && tItem.oy) || 0 },
            invertH: Boolean(tItem && tItem.ih === 1),
            invertV: Boolean(tItem && tItem.iv === 1),
            abs: Boolean(tItem && tItem.ab === 1)
          }));
        }

        if (gItem.h && Array.isArray(gItem.h)) {
          g.handles = gItem.h.map((pt, hIdx) => {
            const hObj = {
              x: pt[0],
              y: pt[1]
            };
            const metaHandles = (this.meta[gItem.t] && this.meta[gItem.t].handles) || [];
            if (metaHandles[hIdx]) {
              hObj.name = metaHandles[hIdx].name;
              hObj.type = metaHandles[hIdx].type;
            } else {
              hObj.name = `핸들 ${hIdx + 1}`;
              hObj.type = 'point';
            }

            if (gItem.t === 'general_expr') {
              const raw = pt[2] || 'x^2';
              hObj.rawExpr = raw;
              hObj.reflectX = pt[3] === 1;
              hObj.reflectY = pt[4] === 1;
              const comp = (typeof SafeMathCompiler !== 'undefined' && SafeMathCompiler)
                ? SafeMathCompiler.compile(raw)
                : (typeof window !== 'undefined' && window.SafeMathCompiler ? window.SafeMathCompiler.compile(raw) : null);
              if (comp && comp.success) {
                hObj.fn = comp.fn;
              }
            }
            return hObj;
          });

          // #share= 역직렬화 시 뒤집힌 다항함수의 극대/극소 핸들 성격·라벨 정밀 복원 (구버전 3핸들 4th_skew 2핸들 하위호환 포함)
          if ((g.type === '4th_skew' || g.type === '4th_basic_bowl') && g.handles.length >= 2) {
            if (g.type === '4th_skew' && g.handles.length > 2) {
              g.handles = g.handles.slice(0, 2);
            }
            const isUp = g.handles[1].y >= g.handles[0].y;
            g.handles[0].type = isUp ? 'min' : 'max';
            g.handles[0].name = isUp ? '극소' : '극대';
          } else if (g.type === '4th_inflection' && g.handles.length >= 2) {
            const isMin = g.handles[1].y <= g.handles[0].y;
            g.handles[1].type = isMin ? 'min' : 'max';
            g.handles[1].name = isMin ? '극소' : '극대';
          }
        }

        return g;
      });

      // 역함수 연동 쌍(linkedInverseId) 복원
      data.g.forEach((gItem, idx) => {
        if (gItem && typeof gItem.li === 'number' && gItem.li >= 0 && gItem.li < this.graphs.length && gItem.li !== idx) {
          this.graphs[idx].linkedInverseId = this.graphs[gItem.li].id;
        }
      });

      this.activeGraphIdx = this.graphs.length > 0 ? 0 : -1;
      this.isCurveSelected = false;
      this.selectedHandleIdx = null;

      // 2. 옵션 복원
      const o = data.o || {};
      if (o.th && this.canvasThemes[o.th]) {
        this.currentThemeKey = o.th;
        document.querySelectorAll('.theme-chip').forEach(c => {
          c.classList.toggle('active', c.dataset.theme === o.th);
        });
      }

      if (o.ax !== undefined) this.showAxes = o.ax === 1;
      if (o.ar !== undefined) this.showArrows = o.ar === 1;
      if (o.as !== undefined) this.showAsymptotes = o.as === 1;
      if (o.gd !== undefined) this.showGuides = o.gd === 1;
      if (o.ig !== undefined) {
        this.showInverseGuide = o.ig === 1;
        const chkInv = document.getElementById('chkInverseGuide');
        if (chkInv) chkInv.checked = this.showInverseGuide;
      }
      if (o.zm !== undefined) this.zoomLevel = o.zm;
      if (typeof o.px === 'number') this.panX = o.px;
      if (typeof o.py === 'number') this.panY = o.py;
      if (o.int !== undefined) this.useIntersectionDetector = o.int === 1;
      if (Array.isArray(o.dl)) this.dropLines = JSON.parse(JSON.stringify(o.dl));
      if (Array.isArray(o.tl)) this.textLabels = JSON.parse(JSON.stringify(o.tl));

      // 구간 분할 복원
      if (o.pw === 1) {
        this.usePiecewise = true;
        if (o.pwbs && Array.isArray(o.pwbs)) {
          this.piecewiseBoundaries = [...o.pwbs];
          this.piecewiseFuncMap = o.pwm ? [...o.pwm] : [];
          this.pwK = this.piecewiseBoundaries[0] || 0.0;
        } else if (o.pwb !== undefined) {
          this.piecewiseBoundaries = [Number(o.pwb)];
          this.piecewiseFuncMap = [0, 1];
          this.pwK = Number(o.pwb);
        }
        if (Array.isArray(o.pwi)) this.piecewiseInclusions = [...o.pwi];
        this.isPiecewisePeriodic = o.pwp === 1;
        if (typeof o.pws === 'number') this.periodicStepY = o.pws;
        this.isPiecewiseLocked = o.pwl === 1;
        if (o.pwg !== undefined) this.showPiecewiseGhost = o.pwg === 1;
        const btnQuick = document.getElementById('btnQuickPiecewise');
        if (btnQuick) btnQuick.classList.add('active');
        const chk = document.getElementById('chkPiecewise');
        if (chk) chk.checked = true;
      } else {
        this.usePiecewise = false;
        this.isPiecewiseLocked = false;
        this.isPiecewisePeriodic = false;
        this.piecewiseBoundaries = [];
        this.piecewiseFuncMap = [];
        const btnQuick = document.getElementById('btnQuickPiecewise');
        if (btnQuick) btnQuick.classList.remove('active');
        const chk = document.getElementById('chkPiecewise');
        if (chk) chk.checked = false;
      }

      // 캡처영역 복원
      if (o.vf === 1) {
        this.useViewfinder = true;
        if (o.vfa) this.vfAspectName = o.vfa;
        if (o.vfw) this.vfScreenW = o.vfw;
        if (typeof o.vfti === 'number' && o.vfti > 0) this.vfTargetWIn = o.vfti;
      } else {
        this.useViewfinder = false;
      }

      // 3. UI 동기화 및 렌더링
      this.syncControls();
      this.renderLayerList();
      this.renderFuncList();
      this.resizeCanvas();
      this.render();
    }

    updateCanvasRect() {
      if (this.canvas) {
        this.canvasRect = this.canvas.getBoundingClientRect();
      }
      return this.canvasRect;
    }

    _canEncodeCanvasWebP() {
      if (typeof this._cachedCanEncodeWebP === 'boolean') {
        return this._cachedCanEncodeWebP;
      }
      if (typeof document === 'undefined') {
        return false;
      }
      try {
        const probe = document.createElement('canvas');
        probe.width = 1;
        probe.height = 1;
        const url = probe.toDataURL('image/webp', 0.8);
        this._cachedCanEncodeWebP = Boolean(url && url.startsWith('data:image/webp'));
      } catch (e) {
        this._cachedCanEncodeWebP = false;
      }
      return this._cachedCanEncodeWebP;
    }

    encodeCanvasSmartWebP(canvas, quality = 1.0, allowJpegFallback = true) {
      if (!canvas) return '';
      if (typeof quality === 'number' && quality < 0.99) {
        if (this._canEncodeCanvasWebP()) {
          try {
            const webp = canvas.toDataURL('image/webp', quality);
            if (webp && webp.startsWith('data:image/webp')) return webp;
          } catch (e) { }
        }
        if (allowJpegFallback !== false) {
          try {
            const jpegQuality = Math.min(0.80, Math.max(0.74, quality - 0.12));
            const jpeg = canvas.toDataURL('image/jpeg', jpegQuality);
            if (jpeg && jpeg.startsWith('data:image/jpeg')) return jpeg;
          } catch (e) { }
        }
      }
      return canvas.toDataURL('image/png');
    }

    getCanvasDpr() {
      const baseDpr = Math.min(2.5, Math.max(2.0, (typeof window !== 'undefined' && window.devicePixelRatio) || 2.0));
      if (typeof this._isFixedReplayStageActive === 'function' && this._isFixedReplayStageActive()) {
        const hwDpr = Math.max(1.0, (typeof window !== 'undefined' && Number(window.devicePixelRatio)) || 1.0);
        const stageScale = Math.max(0.35, Number(this._replayStageSettledScale || this._replayStageTotalScale) || 1.0);
        const physPerStageCss = hwDpr * stageScale;
        const targetDpr = physPerStageCss * (hwDpr >= 1.85 ? 1.25 : 2.0);
        const stageSz = (typeof this._getActiveAudioReplayStageSize === 'function')
          ? this._getActiveAudioReplayStageSize()
          : { w: this.screenWidth || 1440, h: this.screenHeight || 900 };
        const sw = Math.max(320, Number(stageSz && stageSz.w) || 1440);
        const sh = Math.max(240, Number(stageSz && stageSz.h) || 900);
        const isIOS = (typeof this.isIOSOrIPad === 'function') && this.isIOSOrIPad();
        const maxSide = isIOS ? 3200 : 4096;
        const maxArea = isIOS ? 6400000 : 11500000;
        const capBySide = maxSide / Math.max(sw, sh);
        const capByArea = Math.sqrt(maxArea / (sw * sh));
        const minFloor = isIOS ? 1.5 : 1.35;
        return Math.max(minFloor, Math.min(targetDpr, capBySide, capByArea, 4.0));
      }
      return baseDpr;
    }

    _syncIosTopGuardColor() {
      if (typeof document === 'undefined' || !document.body) return;
      const docEl = document.documentElement;
      const isScreenAnnotate = Boolean(
        document.body.classList.contains('screen-annotate-mode') ||
        document.body.classList.contains('gdesk-sa-isolated-canvas') ||
        (docEl && docEl.classList.contains('screen-annotate-html'))
      );
      const curTheme = (this.canvasThemes && this.canvasThemes[this.currentThemeKey]) || null;
      const baseBg = this.isMonochromeMode
        ? '#ffffff'
        : ((curTheme && curTheme.bg) ? curTheme.bg : '#ffffff');
      const rootFill = isScreenAnnotate ? 'transparent' : baseBg;
      if (docEl) {
        docEl.style.setProperty('--app-root-bg', rootFill);
        docEl.style.backgroundColor = rootFill;
      }
      document.body.style.setProperty('--app-root-bg', rootFill);
      document.body.style.backgroundColor = rootFill;

      const isBootingVeil = Boolean(docEl && docEl.classList.contains('shared-viewer-booting'));
      const isLight = isBootingVeil || document.body.classList.contains('theme-light');
      const svOverlay = document.getElementById('smartNoteViewerOverlay');
      const isViewerVisible = Boolean(
        svOverlay &&
        svOverlay.style.display !== 'none' &&
        !document.body.classList.contains('viewer-graph-touch-mode')
      );
      const isReplayFixed = document.body.classList.contains('replay-fixed-stage');

      let guardBg = baseBg;
      if (isBootingVeil) {
        guardBg = '#eef2f6';
      } else if (isViewerVisible) {
        guardBg = isLight ? '#eef2f6' : '#0b0f19';
      } else if (isReplayFixed) {
        guardBg = isLight ? '#eef2f6' : baseBg;
      }
      document.body.style.setProperty('--ios-top-guard-bg', guardBg);
      if (docEl) {
        docEl.style.setProperty('--ios-top-guard-bg', guardBg);
      }

      const targetScheme = isLight ? 'only light' : 'dark';
      if (docEl && docEl.style.colorScheme !== targetScheme) {
        docEl.style.colorScheme = targetScheme;
      }
      if (document.body.style.colorScheme !== targetScheme) {
        document.body.style.colorScheme = targetScheme;
      }
      const metaScheme = this._metaColorSchemeEl || (this._metaColorSchemeEl = document.querySelector('meta[name="color-scheme"]'));
      if (metaScheme && metaScheme.getAttribute('content') !== targetScheme) {
        metaScheme.setAttribute('content', targetScheme);
      }
      const metaTheme = this._metaThemeColorEl || (this._metaThemeColorEl = document.querySelector('meta[name="theme-color"]'));
      if (metaTheme && metaTheme.getAttribute('content') !== guardBg) {
        metaTheme.setAttribute('content', guardBg);
      }
    }

    _syncIosTopStatusGuard() {
      if (typeof window === 'undefined' || typeof document === 'undefined' || !document.body) return;
      const isIOS = this.isIOSOrIPad();
      if (!isIOS) {
        document.body.classList.remove('ios-top-guard-active', 'ios-standalone-pwa');
        this._syncIosTopGuardColor();
        return;
      }
      const isNativeDomFs = Boolean(document.fullscreenElement || document.webkitFullscreenElement);
      const isStandalone = Boolean(
        window.navigator.standalone === true ||
        (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches)
      );
      document.body.classList.toggle('ios-standalone-pwa', isStandalone);
      const shouldGuard = isStandalone && !isNativeDomFs;
      const prevGuard = document.body.classList.contains('ios-top-guard-active');
      document.body.classList.toggle('ios-top-guard-active', shouldGuard);
      this._syncIosTopGuardColor();
      if (prevGuard !== shouldGuard && this.canvas) {
        this.updateCanvasRect();
      }
    }

    resizeCanvas() {
      this._syncIosTopStatusGuard();
      const prevW = this.screenWidth;
      const prevH = this.screenHeight;
      let targetCssW = 0;
      let targetCssH = 0;
      if (typeof this._isFixedReplayStageActive === 'function' && this._isFixedReplayStageActive()) {
        const stageSz = this._getActiveAudioReplayStageSize();
        targetCssW = stageSz.w;
        targetCssH = stageSz.h;
      } else {
        const rect = this.canvas.parentElement.getBoundingClientRect();
        targetCssW = Math.round(rect.width || window.innerWidth || 1280);
        targetCssH = Math.round(rect.height || window.innerHeight || 720);
      }
      const dpr = this.getCanvasDpr();
      this.canvas.width = Math.round(targetCssW * dpr);
      this.canvas.height = Math.round(targetCssH * dpr);
      this.canvas.style.width = `${targetCssW}px`;
      this.canvas.style.height = `${targetCssH}px`;
      this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      this.ctx.imageSmoothingEnabled = true;
      this.ctx.imageSmoothingQuality = 'high';
      this.screenWidth = targetCssW;
      this.screenHeight = targetCssH;
      this.updateCanvasRect();

      if (
        prevW > 0 &&
        prevH > 0 &&
        this.isGraphCovered &&
        this.pdfPageBoardData &&
        typeof this._fitPdfBoardToCurrentViewport === 'function'
      ) {
        if (this._fitPdfBoardToCurrentViewport({ mode: 'resize', prevW, prevH })) {
          if (typeof this.updateProblemCardPosition === 'function') {
            this.updateProblemCardPosition();
          }
        }
      }

      // 🌟 [오프스크린 잉크 베이크 버퍼 크기(Overscan 포함) 및 dpr 스케일 동기화 — 무획 레이어는 1×1 대기 유지]
      if (typeof this.clearInkCache === 'function') {
        this.clearInkCache();
      } else if (this.inkBakeCanvas && this.inkGraphBakeCanvas) {
        const { padX, padY, width: bakeW, height: bakeH } = this._getInkBakeMetrics();
        this.inkBakeCanvas.width = bakeW;
        this.inkBakeCanvas.height = bakeH;
        this.inkBakeCtx.setTransform(dpr, 0, 0, dpr, padX * dpr, padY * dpr);

        this.inkGraphBakeCanvas.width = bakeW;
        this.inkGraphBakeCanvas.height = bakeH;
        this.inkGraphBakeCtx.setTransform(dpr, 0, 0, dpr, padX * dpr, padY * dpr);

        if (typeof this._invalidateInkOverview === 'function') {
          this._invalidateInkOverview(false);
        }
        this._inkBakeDirty = true;
      }
      if (this.sceneFreezeCanvas && this.sceneFreezeCtx) {
        if (!this.isDrawingInk && !this.isStylusDrawing && !this.isDraggingLassoSelection) {
          if (this.sceneFreezeCanvas.width > 1 || this.sceneFreezeCanvas.height > 1) {
            try {
              this.sceneFreezeCanvas.width = 1;
              this.sceneFreezeCanvas.height = 1;
            } catch (_) { }
          }
        } else {
          this.sceneFreezeCanvas.width = this.canvas.width;
          this.sceneFreezeCanvas.height = this.canvas.height;
          this.sceneFreezeCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
        }
        this._hasSceneFreeze = false;
      }

      // [대표님 기획: 처음 켜거나 창 크기 변경 시 시원하고 넉넉한 황금 여백으로 자동 설정!]
      if (!this.hasInitializedVf || this.vfScreenW > this.screenWidth - 40) {
        this.vfScreenW = this.calcIdealVfWidth(this.vfAspect);
        this.hasInitializedVf = true;
        const sl = document.getElementById('sliderVfWidth');
        if (sl) sl.value = this.vfScreenW;
        const lbl = document.getElementById('lblVfWidth');
        if (lbl) lbl.textContent = `${this.vfScreenW} px`;
      }

      if (
        !this._isSyncingReplayFixedStage &&
        typeof this._isFixedReplayStageActive === 'function' &&
        this._isFixedReplayStageActive() &&
        typeof this._syncReplayFixedStageLayout === 'function'
      ) {
        this._syncReplayFixedStageLayout();
        this.updateCanvasRect();
      }

      if (
        !this._isCapturingExportSnapshots &&
        (prevW !== targetCssW || prevH !== targetCssH) &&
        typeof this._scheduleSettledCardHiDpiRefresh === 'function'
      ) {
        this._scheduleSettledCardHiDpiRefresh();
      }
    }

    calcIdealVfWidth(aspect = this.vfAspect) {
      // 캔버스 화면 크기에 맞춰 시원하게 작업할 수 있는 황금 여백(가로 68%, 세로 72%) 자동 계산!
      const maxW = Math.max(320, this.screenWidth * 0.68);
      const maxH = Math.max(260, this.screenHeight * 0.72);
      let targetW = maxH * aspect;
      if (targetW > maxW) {
        targetW = maxW;
      }
      return Math.round(targetW);
    }

    // ============================================================================
    // 📑 [참조형 플레이리스트: 3단 조립·편집 모달 · 무티켓 볼트 공유 · 2단계 슬라이딩 프리페치 뷰어]
    // - 본문 슬라이드 복제 없이 원본 볼트 키(vaultRefs)만 연결해 추가 클라우드 용량 0B 달성
    // - 공유 옵션별 playlistRefs 목록을 cloud_share_vault/vlt_sk_* 에 보관하여 [목록 편집] 시
    //   기존 공유 링크·영구 QR 주소 변경 및 재티켓(403) 없이 전 기기 즉시 반영
    // ============================================================================
    _getPlaylistStackIconSvg(size = 14) {
      const s = Math.max(10, Number(size) || 14);
      return `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.95" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="12 2 2 7 12 12 22 7 12 2"/><polyline points="2 17 12 22 22 17"/><polyline points="2 12 12 17 22 12"/></svg>`;
    }

    _setNonEnumProp(obj, key, val) {
      if (!obj || typeof obj !== 'object') return;
      try {
        Object.defineProperty(obj, key, {
          value: val,
          writable: true,
          configurable: true,
          enumerable: false
        });
      } catch (_) {
        obj[key] = val;
      }
    }

    _getRefPlaylistCountsSummary(item) {
      const refs = (item && Array.isArray(item.playlistRefs)) ? item.playlistRefs : [];
      const cacheMap = new Map();
      if (Array.isArray(this.myLibraryCache)) {
        this.myLibraryCache.forEach(it => {
          if (it && it.id) cacheMap.set(String(it.id), it);
        });
      }
      let pageCount = 0;
      let validCount = 0;
      refs.forEach(r => {
        if (!r) return;
        validCount++;
        const liveIt = r.originLibraryId ? cacheMap.get(String(r.originLibraryId)) : null;
        const sc = (liveIt && !liveIt.isRefPlaylist && Number(liveIt.slideCount) > 0)
          ? Number(liveIt.slideCount)
          : Math.max(1, Number(r.slideCount) || 1);
        pageCount += sc;
      });
      if (!validCount && Number(item && item.slideCount) > 0) {
        pageCount = Number(item.slideCount);
      }
      return {
        fileCount: validCount,
        pageCount: Math.max(0, pageCount)
      };
    }

    _findActivePlaylistsReferencingItemIds(targetIdSet) {
      if (!targetIdSet || !targetIdSet.size || !Array.isArray(this.myLibraryCache)) return [];
      const strIds = new Set(Array.from(targetIdSet).map(x => String(x)));
      return this.myLibraryCache.filter(it => {
        if (!it || !it.isRefPlaylist || !this._isOwnedByCurrentCloudUser(it) || this._isCloudItemTrashed(it)) return false;
        if (strIds.has(String(it.id))) return false;
        const refs = Array.isArray(it.playlistRefs) ? it.playlistRefs : [];
        return refs.some(r => r && r.originLibraryId && strIds.has(String(r.originLibraryId)));
      });
    }

    async _deleteCloudVaultSingleLayerFromServerSafe(vaultKey) {
      if (!vaultKey || typeof this._deleteCloudVaultSingleLayer !== 'function') return;
      try {
        await this._deleteCloudVaultSingleLayer(String(vaultKey), 0);
      } catch (_) { }
    }

    _itemLikelyHasAudio(item) {
      if (!item) return false;
      if (item.vaultLayerMeta && item.vaultLayerMeta.au) {
        return item.vaultLayerMeta.au.exists !== false;
      }
      if (item._hasLazyAudio || (Number(item._audioChunkCount) > 0)) return true;
      if (typeof item.summary === 'string' && /음성|녹음|🎙/.test(item.summary)) return true;
      return false;
    }

    _initPlaylistBuilderModalEvents() {
      if (this._playlistBuilderEventsBound || typeof document === 'undefined') return;
      this._playlistBuilderEventsBound = true;

      const modal = document.getElementById('modalPlaylistBuilder');
      const btnClose = document.getElementById('btnClosePlaylistBuilder');
      const inpSearch = document.getElementById('inputPlaylistPickerSearch');
      const btnClearSearch = document.getElementById('btnClearPlaylistPickerSearch');
      const btnSort = document.getElementById('btnPlaylistPickerSort');
      const btnAddAll = document.getElementById('btnPlaylistAddWholeFolder');
      const btnClearDraft = document.getElementById('btnClearPlaylistDraft');
      const btnSave = document.getElementById('btnSavePlaylistBuilder');
      const inpTitle = document.getElementById('inputPlaylistBuilderTitle');

      if (btnClose) {
        btnClose.onclick = () => this.closePlaylistBuilderModal();
      }
      if (modal) {
        modal.addEventListener('mousedown', (e) => {
          if (e.target === modal) this._plBackdropMouseDownOnSelf = true;
          else this._plBackdropMouseDownOnSelf = false;
        });
        modal.addEventListener('click', (e) => {
          if (e.target === modal && this._plBackdropMouseDownOnSelf) {
            this.closePlaylistBuilderModal();
          }
          this._plBackdropMouseDownOnSelf = false;
        });
      }

      window.addEventListener('keydown', (e) => {
        if (e.defaultPrevented || e.isComposing) return;
        const m = document.getElementById('modalPlaylistBuilder');
        if (!m || !m.classList.contains('show')) return;
        if (document.getElementById('modalCloudDupResolve')) return;
        if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          this.closePlaylistBuilderModal();
        }
      }, true);

      if (inpSearch) {
        inpSearch.addEventListener('input', () => {
          if (!this._plBuilderState) return;
          this._plBuilderState.searchQuery = inpSearch.value || '';
          this._renderPlaylistBuilderPickerPane();
          this._renderPlaylistBuilderFolderTree();
        });
      }
      if (btnClearSearch) {
        btnClearSearch.onclick = () => {
          if (!this._plBuilderState) return;
          this._plBuilderState.searchQuery = '';
          if (inpSearch) inpSearch.value = '';
          this._renderPlaylistBuilderFolderTree();
          this._renderPlaylistBuilderPickerPane();
        };
      }
      if (btnSort) {
        btnSort.onclick = () => {
          if (!this._plBuilderState) return;
          this._plBuilderState.sortMode = (this._plBuilderState.sortMode === 'name') ? 'recent' : 'name';
          this._renderPlaylistBuilderPickerPane();
        };
      }
      if (btnAddAll) {
        btnAddAll.onclick = () => this._handlePlaylistBuilderAddWholeVisibleList();
      }
      if (btnClearDraft) {
        btnClearDraft.onclick = () => {
          if (!this._plBuilderState) return;
          this._plBuilderState.draftEntries = [];
          this._renderPlaylistBuilderPickerPane();
          this._renderPlaylistBuilderStatusPane();
        };
      }
      if (btnSave) {
        btnSave.onclick = () => this.savePlaylistFromBuilderModal();
      }
      if (inpTitle) {
        inpTitle.addEventListener('keydown', (e) => {
          if (e.key === 'Enter' && !e.isComposing) {
            e.preventDefault();
            this.savePlaylistFromBuilderModal();
          }
        });
      }
    }

    openPlaylistBuilderModalFromExplorer() {
      if (!this.cloudUser || !this.cloudUser.uid) {
        this.promptCloudLoginForLibrary('🔒 플레이리스트는 로그인 후 이용할 수 있습니다.');
        return;
      }
      if (typeof this.closeCloudItemSharePopover === 'function') {
        this.closeCloudItemSharePopover();
      }
      const curActive = String(this._activeCloudFolder || '').trim();
      const isSourceNoteFolder = Boolean(
        curActive &&
        curActive !== '__ALL_RECENT__' &&
        curActive !== '__TRASH__' &&
        curActive !== '__UNCATEGORIZED__' &&
        !this._isPlaylistSpacePath(curActive)
      );
      const initPickerFolder = isSourceNoteFolder ? curActive : '__ALL_RECENT__';

      // 보관함에서 일반 노트들을 미리 체크(☑)해 둔 상태라면 우측 초안에 자동 프리셋 (100페이지 상한 내)
      const maxSlides = typeof this.getMaxLessonSlidesLimit === 'function' ? this.getMaxLessonSlidesLimit() : 100;
      const preDraftEntries = [];
      let accumPages = 0;
      if (this._selectedCloudExplorerKeys && this._selectedCloudExplorerKeys.size > 0) {
        const orderedKeys = typeof this._getOrderedSelectedCloudKeys === 'function'
          ? this._getOrderedSelectedCloudKeys()
          : Array.from(this._selectedCloudExplorerKeys);
        orderedKeys.forEach(k => {
          if (!k.startsWith('file:')) return;
          const fId = k.slice(5);
          const it = (this.myLibraryCache || []).find(x => x && x.id === fId);
          if (!it || it.isRefPlaylist || this._isCloudItemTrashed(it) || !this._isOwnedByCurrentCloudUser(it)) return;
          const sc = Math.max(1, Number(it.slideCount) || 1);
          if (accumPages + sc > maxSlides) return;
          accumPages += sc;
          preDraftEntries.push({
            originLibraryId: String(it.id),
            title: String(it.title || '수업 노트'),
            folder: String(it.folder || ''),
            slideCount: sc,
            hasAudio: this._itemLikelyHasAudio(it),
            fallbackRef: null
          });
        });
      }

      this._openPlaylistBuilderModalInternal({
        editingItem: null,
        initialPickerFolder: initPickerFolder,
        initialTitle: '',
        draftEntries: preDraftEntries
      });
    }

    openPlaylistBuilderModalForEdit(playlistItem) {
      if (!playlistItem || !playlistItem.isRefPlaylist) return;
      if (!this.cloudUser || !this.cloudUser.uid) {
        this.promptCloudLoginForLibrary('🔒 플레이리스트 편집은 로그인 후 이용할 수 있습니다.');
        return;
      }
      const cacheMap = new Map();
      (this.myLibraryCache || []).forEach(it => {
        if (it && it.id) cacheMap.set(String(it.id), it);
      });
      const rawRefs = Array.isArray(playlistItem.playlistRefs) ? playlistItem.playlistRefs : [];
      const draftEntries = rawRefs.filter(Boolean).map(ref => {
        const liveIt = ref.originLibraryId ? cacheMap.get(String(ref.originLibraryId)) : null;
        if (liveIt && !liveIt.isRefPlaylist) {
          const isTrashed = this._isCloudItemTrashed(liveIt);
          return {
            originLibraryId: String(liveIt.id),
            title: String(liveIt.title || ref.title || '수업 노트'),
            folder: String(isTrashed ? (liveIt.originalFolder || liveIt.folder || '') : (liveIt.folder || '')),
            slideCount: Math.max(1, Number(liveIt.slideCount) || Number(ref.slideCount) || 1),
            hasAudio: this._itemLikelyHasAudio(liveIt) || Boolean(ref.hasAudio),
            missingState: isTrashed ? 'trashed' : '',
            fallbackRef: ref
          };
        }
        return {
          originLibraryId: String(ref.originLibraryId || ''),
          title: String(ref.title || '삭제된 원본 노트'),
          folder: String(ref.folder || ''),
          slideCount: Math.max(1, Number(ref.slideCount) || 1),
          hasAudio: Boolean(ref.hasAudio),
          missingState: 'deleted',
          fallbackRef: ref
        };
      });

      this._openPlaylistBuilderModalInternal({
        editingItem: playlistItem,
        initialPickerFolder: '__ALL_RECENT__',
        initialTitle: String(playlistItem.title || ''),
        draftEntries
      });
    }

    _openPlaylistBuilderModalInternal(cfg) {
      this._initPlaylistBuilderModalEvents();
      this._plBuilderState = {
        editingItemId: (cfg.editingItem && cfg.editingItem.id) ? String(cfg.editingItem.id) : null,
        activeFolder: cfg.initialPickerFolder || '__ALL_RECENT__',
        searchQuery: '',
        sortMode: (this._cloudExplorerSortMode === 'name') ? 'name' : 'recent',
        draftEntries: Array.isArray(cfg.draftEntries) ? cfg.draftEntries : []
      };

      const lblTitle = document.getElementById('lblPlaylistBuilderModalTitle');
      if (lblTitle) {
        lblTitle.textContent = this._plBuilderState.editingItemId ? '플레이리스트 목록 편집' : '플레이리스트 만들기';
      }
      const inpSearch = document.getElementById('inputPlaylistPickerSearch');
      if (inpSearch) inpSearch.value = '';
      const inpTitle = document.getElementById('inputPlaylistBuilderTitle');
      if (inpTitle) inpTitle.value = cfg.initialTitle || '';

      this._renderPlaylistBuilderFolderTree();
      this._renderPlaylistBuilderPickerPane();
      this._renderPlaylistBuilderStatusPane();

      const modal = document.getElementById('modalPlaylistBuilder');
      if (modal) {
        modal.classList.add('show');
      }
    }

    closePlaylistBuilderModal() {
      const modal = document.getElementById('modalPlaylistBuilder');
      if (modal) {
        modal.classList.remove('show', 'is-vv-kb-open', 'is-vv-kb-tight');
        modal.style.removeProperty('--vv-modal-top');
        modal.style.removeProperty('--vv-modal-height');
      }
      this._plBuilderState = null;
    }

    _getEligibleSourceNotesForPlaylist() {
      if (!Array.isArray(this.myLibraryCache)) return [];
      return this.myLibraryCache.filter(it => (
        it &&
        it.id &&
        !it.isRefPlaylist &&
        this._isOwnedByCurrentCloudUser(it) &&
        !this._isCloudItemTrashed(it)
      ));
    }

    _renderPlaylistBuilderFolderTree() {
      const treeEl = document.getElementById('playlistBuilderFolderTree');
      if (!treeEl || !this._plBuilderState) return;
      const st = this._plBuilderState;
      const eligible = this._getEligibleSourceNotesForPlaylist();
      const allFolders = this.getNoteCloudFoldersList();
      const hasSearch = Boolean(String(st.searchQuery || '').trim());

      treeEl.innerHTML = '';

      const appendFolderBtn = (pathVal, labelText, depth, countVal, iconType) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        const isAct = !hasSearch && (st.activeFolder === pathVal);
        btn.className = 'pl-folder-btn' + (isAct ? ' active' : '');
        if (depth > 0) {
          btn.style.paddingLeft = `${9 + Math.min(4, depth) * 13}px`;
        }
        const iconSvg = iconType === 'all'
          ? this._getCloudVaultIconSvg('allFiles')
          : (iconType === 'root' ? this._getCloudVaultIconSvg('cloudRoot') : this._getCloudVaultIconSvg('folderClosed'));
        btn.innerHTML = `
          <span class="pl-folder-left">
            ${iconSvg}
            <span class="pl-folder-name" title="${this._escapeHtmlStr(labelText)}">${this._escapeHtmlStr(labelText)}</span>
          </span>
          <span class="pl-folder-cnt">${countVal}</span>
        `;
        btn.onclick = () => {
          st.activeFolder = pathVal;
          st.searchQuery = '';
          const inpSearch = document.getElementById('inputPlaylistPickerSearch');
          if (inpSearch) inpSearch.value = '';
          this._renderPlaylistBuilderFolderTree();
          this._renderPlaylistBuilderPickerPane();
        };
        treeEl.appendChild(btn);
      };

      appendFolderBtn('__ALL_RECENT__', '전체 노트 (최근순)', 0, eligible.length, 'all');
      const rootOnlyCnt = eligible.filter(it => !String(it.folder || '').trim()).length;
      appendFolderBtn('', '내 클라우드', 0, rootOnlyCnt, 'root');

      if (allFolders.length > 0) {
        const div = document.createElement('div');
        div.className = 'pl-folder-divider';
        treeEl.appendChild(div);

        const getChildren = (parentPath) => {
          const pLow = String(parentPath || '').toLowerCase();
          return allFolders.filter(p => {
            if (!parentPath) return !p.includes('/');
            return p.toLowerCase().startsWith(pLow + '/') && !p.slice(parentPath.length + 1).includes('/');
          });
        };

        const walkTree = (parentPath, depth) => {
          const children = getChildren(parentPath);
          children.forEach(fp => {
            const fpLow = fp.toLowerCase();
            const branchCnt = eligible.filter(it => {
              const fLow = String(it.folder || '').trim().toLowerCase();
              return fLow === fpLow || fLow.startsWith(fpLow + '/');
            }).length;
            const segLabel = this._cleanCloudFolderDisplayLabel(fp.split('/').pop());
            appendFolderBtn(fp, segLabel, depth, branchCnt, 'folder');
            walkTree(fp, depth + 1);
          });
        };
        walkTree('', 0);
      }
    }

    _getFilteredPlaylistPickerNotes() {
      const st = this._plBuilderState;
      if (!st) return [];
      const eligible = this._getEligibleSourceNotesForPlaylist();
      const q = String(st.searchQuery || '').trim();
      let list = eligible.filter(it => {
        const itFolder = String(it.folder || '').trim();
        if (q) {
          const cleanF = itFolder ? this._cleanCloudFolderPathLabel(itFolder) : '';
          const hay = `${it.title || ''} ${it.tags || ''} ${itFolder} ${cleanF} ${it.summary || ''}`;
          if (typeof this.matchesSmartKoreanSearch === 'function') {
            return this.matchesSmartKoreanSearch(hay, q);
          }
          return hay.toLowerCase().includes(q.toLowerCase());
        }
        if (st.activeFolder === '__ALL_RECENT__') return true;
        if (!st.activeFolder) return itFolder === '';
        const targetLow = st.activeFolder.toLowerCase();
        const fLow = itFolder.toLowerCase();
        return fLow === targetLow || fLow.startsWith(targetLow + '/');
      });

      if (st.sortMode === 'name') {
        list.sort((a, b) => (
          this._compareCloudStringsNatural(a && a.title, b && b.title) ||
          (this._getCloudItemEffectiveTimestamp(b) - this._getCloudItemEffectiveTimestamp(a))
        ));
      } else {
        list.sort((a, b) => this._getCloudItemEffectiveTimestamp(b) - this._getCloudItemEffectiveTimestamp(a));
      }
      return list;
    }

    _getPlaylistDraftTotalPages() {
      if (!this._plBuilderState || !Array.isArray(this._plBuilderState.draftEntries)) return 0;
      return this._plBuilderState.draftEntries.reduce((acc, ent) => {
        if (!ent || ent.missingState === 'deleted') return acc;
        return acc + Math.max(1, Number(ent.slideCount) || 1);
      }, 0);
    }

    _toggleSourceNoteInPlaylistDraft(noteItem) {
      if (!this._plBuilderState || !noteItem || !noteItem.id) return;
      const draft = this._plBuilderState.draftEntries;
      const targetId = String(noteItem.id);
      const existIdx = draft.findIndex(e => e && String(e.originLibraryId) === targetId);
      if (existIdx >= 0) {
        draft.splice(existIdx, 1);
      } else {
        const maxSlides = typeof this.getMaxLessonSlidesLimit === 'function' ? this.getMaxLessonSlidesLimit() : 100;
        const sc = Math.max(1, Number(noteItem.slideCount) || 1);
        if (this._getPlaylistDraftTotalPages() + sc > maxSlides) {
          this.showToast(`⚠️ 한 플레이리스트에는 최대 ${maxSlides}페이지까지만 담을 수 있습니다.`);
          return;
        }
        draft.push({
          originLibraryId: targetId,
          title: String(noteItem.title || '수업 노트'),
          folder: String(noteItem.folder || ''),
          slideCount: sc,
          hasAudio: this._itemLikelyHasAudio(noteItem),
          missingState: '',
          fallbackRef: null
        });
      }
      this._renderPlaylistBuilderPickerPane();
      this._renderPlaylistBuilderStatusPane();
    }

    _handlePlaylistBuilderAddWholeVisibleList() {
      if (!this._plBuilderState) return;
      const visible = this._getFilteredPlaylistPickerNotes();
      if (!visible.length) {
        this.showToast('담을 수 있는 노트가 없습니다.');
        return;
      }
      const maxSlides = typeof this.getMaxLessonSlidesLimit === 'function' ? this.getMaxLessonSlidesLimit() : 100;
      const draft = this._plBuilderState.draftEntries;
      let added = 0;
      let hitCap = false;
      for (let i = 0; i < visible.length; i++) {
        const it = visible[i];
        if (draft.some(e => e && String(e.originLibraryId) === String(it.id))) continue;
        const sc = Math.max(1, Number(it.slideCount) || 1);
        if (this._getPlaylistDraftTotalPages() + sc > maxSlides) {
          hitCap = true;
          break;
        }
        draft.push({
          originLibraryId: String(it.id),
          title: String(it.title || '수업 노트'),
          folder: String(it.folder || ''),
          slideCount: sc,
          hasAudio: this._itemLikelyHasAudio(it),
          missingState: '',
          fallbackRef: null
        });
        added++;
      }
      this._renderPlaylistBuilderPickerPane();
      this._renderPlaylistBuilderStatusPane();
      if (hitCap) {
        this.showToast(`⚠️ ${maxSlides}페이지 상한에 도달하여 ${added}개 노트까지만 담았습니다.`);
      } else if (added > 0) {
        this.showToast(`${added}개 노트를 플레이리스트에 담았습니다.`);
      } else {
        this.showToast('현재 목록의 노트가 이미 모두 담겨 있습니다.');
      }
    }

    _renderPlaylistBuilderPickerPane() {
      const listEl = document.getElementById('playlistPickerFileList');
      const lblCtx = document.getElementById('lblPlaylistPickerContext');
      const lblSort = document.getElementById('lblPlaylistPickerSort');
      const btnClearSearch = document.getElementById('btnClearPlaylistPickerSearch');
      if (!listEl || !this._plBuilderState) return;

      const st = this._plBuilderState;
      const q = String(st.searchQuery || '').trim();
      if (btnClearSearch) btnClearSearch.style.display = q ? 'inline-flex' : 'none';
      if (lblSort) lblSort.textContent = (st.sortMode === 'name') ? '이름순' : '최신순';

      const notes = this._getFilteredPlaylistPickerNotes();
      if (lblCtx) {
        if (q) {
          lblCtx.textContent = `통합 검색 "${q}" · ${notes.length}개 노트`;
        } else if (st.activeFolder === '__ALL_RECENT__') {
          lblCtx.textContent = `전체 노트 · ${notes.length}개`;
        } else if (!st.activeFolder) {
          lblCtx.textContent = `내 클라우드 (최상위) · ${notes.length}개`;
        } else {
          lblCtx.textContent = `${this._cleanCloudFolderPathLabel(st.activeFolder).replace(/\//g, ' / ')} · ${notes.length}개`;
        }
      }

      listEl.innerHTML = '';
      if (!notes.length) {
        listEl.innerHTML = `<div class="playlist-empty-msg">${q ? '검색 조건에 맞는 노트가 없습니다.' : '이 폴더에 담을 수 있는 일반 노트가 없습니다.'}</div>`;
        return;
      }

      const orderMap = new Map();
      st.draftEntries.forEach((ent, idx) => {
        if (ent && ent.originLibraryId) orderMap.set(String(ent.originLibraryId), idx);
      });
      const showFolderCrumb = Boolean(q || st.activeFolder === '__ALL_RECENT__');

      notes.forEach(note => {
        const orderIdx = orderMap.has(String(note.id)) ? orderMap.get(String(note.id)) : -1;
        const isAdded = orderIdx >= 0;
        const sc = Math.max(1, Number(note.slideCount) || 1);
        const hasAud = this._itemLikelyHasAudio(note);
        const noteFolder = String(note.folder || '').trim();
        const showSubFolder = showFolderCrumb || (st.activeFolder && noteFolder.toLowerCase() !== st.activeFolder.toLowerCase());
        const crumbHtml = (showSubFolder && noteFolder)
          ? `<span class="pl-picker-crumb">${this._escapeHtmlStr(this._cleanCloudFolderPathLabel(noteFolder).replace(/\//g, ' / '))}</span>`
          : '';
        const audHtml = hasAud
          ? `<span class="pl-meta-pill" title="음성 해설 포함"><svg width="10.5" height="10.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1"><path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><line x1="12" y1="19" x2="12" y2="22"/></svg><span>음성</span></span>`
          : '';

        const row = document.createElement('div');
        row.className = 'pl-picker-row' + (isAdded ? ' is-added' : '');
        row.innerHTML = `
          <div class="pl-picker-left">
            <span class="pl-check-box" aria-hidden="true">
              <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">
                <polyline points="20 6 9 17 4 12"/>
              </svg>
            </span>
            <div class="pl-picker-title-col">
              <span class="pl-picker-title" title="${this._escapeHtmlStr(note.title || '')}">${this._escapeHtmlStr(note.title || '제목 없음')}</span>
              ${crumbHtml}
            </div>
          </div>
          <div class="pl-picker-right">
            ${audHtml}
            <span class="pl-meta-pill">${sc}p</span>
          </div>
        `;
        row.onclick = () => this._toggleSourceNoteInPlaylistDraft(note);
        listEl.appendChild(row);
      });
    }

    _renderPlaylistBuilderStatusPane() {
      const cardsEl = document.getElementById('playlistDraftCardsList');
      const lblCnt = document.getElementById('lblPlaylistStatusCount');
      const lblPages = document.getElementById('lblPlaylistStatusPages');
      const barFill = document.getElementById('barPlaylistPageMeter');
      const btnSave = document.getElementById('btnSavePlaylistBuilder');
      const lblSaveBtn = document.getElementById('lblSavePlaylistBuilderBtn');
      if (!cardsEl || !this._plBuilderState) return;

      const st = this._plBuilderState;
      const draft = st.draftEntries;
      const maxSlides = typeof this.getMaxLessonSlidesLimit === 'function' ? this.getMaxLessonSlidesLimit() : 100;
      const validDraftCount = draft.filter(e => e && e.missingState !== 'deleted').length;
      const totalPages = this._getPlaylistDraftTotalPages();

      if (lblCnt) lblCnt.textContent = `담긴 노트 ${draft.length}개`;
      if (lblPages) lblPages.textContent = `${totalPages} / ${maxSlides}p`;
      if (barFill) {
        const pct = Math.min(100, Math.max(0, (totalPages / Math.max(1, maxSlides)) * 100));
        barFill.style.width = `${pct.toFixed(1)}%`;
      }

      const isEdit = Boolean(st.editingItemId);
      const baseVerb = isEdit ? '플레이리스트 업데이트' : '플레이리스트 저장';
      if (btnSave) btnSave.disabled = (validDraftCount === 0 || Boolean(this._isSavingRefPlaylist));
      if (lblSaveBtn) {
        lblSaveBtn.textContent = validDraftCount > 0
          ? `${baseVerb} (${validDraftCount}개 · ${totalPages}p)`
          : baseVerb;
      }

      cardsEl.innerHTML = '';
      if (!draft.length) {
        cardsEl.innerHTML = `<div class="playlist-empty-msg">중앙에서 노트를 클릭해 담아주세요.<br><span style="font-size:11px;opacity:0.82;">저장 시 [플레이리스트] 폴더에 보관됩니다.</span></div>`;
        return;
      }

      let pageCursor = 1;
      draft.forEach((ent, idx) => {
        if (!ent) return;
        const sc = Math.max(1, Number(ent.slideCount) || 1);
        const isDeleted = (ent.missingState === 'deleted');
        const isTrashed = (ent.missingState === 'trashed');
        let rangeText = '제외';
        if (!isDeleted) {
          const startP = pageCursor;
          const endP = pageCursor + sc - 1;
          pageCursor = endP + 1;
          rangeText = (startP === endP) ? `p.${startP}` : `p.${startP}~${endP}`;
        }

        const folderLabel = ent.folder ? this._cleanCloudFolderPathLabel(ent.folder).replace(/ › /g, ' / ') : '내 클라우드';
        const statusNoticeHtml = isDeleted
          ? `<span class="pl-card-missing-tag">원본 영구 삭제됨 · 저장 시 제외</span>`
          : (isTrashed
            ? `<span class="pl-card-missing-tag">휴지통 보관 중</span> · ${this._escapeHtmlStr(folderLabel)}`
            : `${this._escapeHtmlStr(folderLabel)}`);

        const card = document.createElement('div');
        card.className = 'pl-draft-card' + ((isDeleted || isTrashed) ? ' is-missing-source' : '');
        card.innerHTML = `
          <span class="pl-card-range">${rangeText}</span>
          <div class="pl-card-info">
            <div class="pl-card-title" title="${this._escapeHtmlStr(ent.title || '')}">${this._escapeHtmlStr(ent.title || '노트')}</div>
            <div class="pl-card-sub">${statusNoticeHtml}</div>
          </div>
          <div class="pl-card-btns">
            <button type="button" class="pl-card-icon-btn btn-pl-up" title="위로 이동" ${idx === 0 ? 'style="opacity:0.25;pointer-events:none;"' : ''}>
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><polyline points="18 15 12 9 6 15"/></svg>
            </button>
            <button type="button" class="pl-card-icon-btn btn-pl-down" title="아래로 이동" ${idx === draft.length - 1 ? 'style="opacity:0.25;pointer-events:none;"' : ''}>
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><polyline points="6 9 12 15 18 9"/></svg>
            </button>
            <button type="button" class="pl-card-icon-btn btn-pl-del" title="목록에서 빼기">
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
            </button>
          </div>
        `;

        card.querySelector('.btn-pl-up').onclick = (e) => {
          e.stopPropagation();
          if (idx > 0) {
            const tmp = draft[idx - 1];
            draft[idx - 1] = draft[idx];
            draft[idx] = tmp;
            this._renderPlaylistBuilderPickerPane();
            this._renderPlaylistBuilderStatusPane();
          }
        };
        card.querySelector('.btn-pl-down').onclick = (e) => {
          e.stopPropagation();
          if (idx < draft.length - 1) {
            const tmp = draft[idx + 1];
            draft[idx + 1] = draft[idx];
            draft[idx] = tmp;
            this._renderPlaylistBuilderPickerPane();
            this._renderPlaylistBuilderStatusPane();
          }
        };
        card.querySelector('.btn-pl-del').onclick = (e) => {
          e.stopPropagation();
          draft.splice(idx, 1);
          this._renderPlaylistBuilderPickerPane();
          this._renderPlaylistBuilderStatusPane();
        };

        cardsEl.appendChild(card);
      });
    }

    async _ensureSourceLibraryItemHasVaultKeys(srcItem) {
      if (!srcItem || srcItem.isRefPlaylist) return null;
      if (srcItem._isVaultLayered && srcItem.vaultKeys && srcItem.vaultKeys.skeletonKey) {
        if (this.cloudUser && this.cloudUser.uid && !srcItem._vaultEmptySeeded) {
          try {
            const vk = srcItem.vaultKeys;
            const m = (srcItem.vaultLayerMeta && typeof srcItem.vaultLayerMeta === 'object') ? srcItem.vaultLayerMeta : {};
            const seedPairs = [['pr', vk.probKey], ['gr', vk.graphKey], ['ik', vk.inkKey], ['au', vk.audioKey], ['sn', vk.snapKey]];
            await Promise.all(seedPairs.map(([c, k]) => (k && (!m[c] || m[c].exists === false))
              ? this._writeCloudVaultSingleLayer(k, null, 0, this.cloudUser.uid)
              : Promise.resolve()));
            srcItem._vaultEmptySeeded = true;
          } catch (_) { }
        }
        return srcItem;
      }

      // 구버전(비-볼트) 클라우드 노트가 포함된 경우 최초 1회 자동 6채널 볼트 승격
      return await this._runWithBatchPinnedPdfSafe(async () => {
        const resolved = await this._resolveChunkedItem(srcItem);
        const rawSlides = (Array.isArray(resolved && resolved.playlistSlides) && resolved.playlistSlides.length > 0)
          ? JSON.parse(JSON.stringify(resolved.playlistSlides))
          : ((resolved && resolved.slideData) ? [JSON.parse(JSON.stringify(resolved.slideData))] : []);
        if (!rawSlides.length) return null;
        if (typeof this._pinSlidePdfDocUidsToBatchSet === 'function') {
          this._pinSlidePdfDocUidsToBatchSet(rawSlides);
        }
        const fullFilter = { includeProblem: true, includeGraph: true, includeInk: true, includeAudio: true };
        await this._populateSlideViewerSnapshotsForExport(rawSlides, fullFilter, false);
        const migrateObj = {
          ...resolved,
          ...srcItem,
          playlistSlides: rawSlides,
          slideData: null,
          slideCount: rawSlides.length,
          isPlaylist: rawSlides.length > 1 || Boolean(srcItem.isPlaylist)
        };
        const migRes = await this._saveLibraryItemWithVaultOrFallback(migrateObj, srcItem, null, true, '플레이리스트 볼트 전환');
        if (migRes && migRes.ok && migRes.manifestItem && migRes.usedVault) {
          const idxInCache = (this.myLibraryCache || []).findIndex(x => x && x.id === srcItem.id);
          if (idxInCache >= 0) {
            this.myLibraryCache[idxInCache] = migRes.manifestItem;
          }
          this._saveMyLibraryCacheForCurrentUser();
          return migRes.manifestItem;
        }
        return null;
      });
    }

    _buildRefEntryFromSourceItem(srcItem, fallbackRef = null) {
      if (srcItem && srcItem.vaultKeys && srcItem.vaultKeys.skeletonKey) {
        const vk = srcItem.vaultKeys;
        const meta = (srcItem.vaultLayerMeta && typeof srcItem.vaultLayerMeta === 'object') ? srcItem.vaultLayerMeta : {};
        return {
          originLibraryId: String(srcItem.id),
          title: String(srcItem.title || '수업 노트'),
          folder: String(srcItem.folder || ''),
          slideCount: Math.max(1, Number(srcItem.slideCount) || 1),
          hasAudio: Boolean(meta.au ? meta.au.exists !== false : this._itemLikelyHasAudio(srcItem)),
          hasSnapLayer: Boolean(meta.sn ? meta.sn.exists !== false : true),
          vaultUpdatedAt: Number(srcItem.vaultUpdatedAt || srcItem.updatedAt) || Date.now(),
          vaultRefs: {
            skeletonKey: vk.skeletonKey,
            probKey: vk.probKey || null,
            graphKey: vk.graphKey || null,
            inkKey: vk.inkKey || null,
            audioKey: vk.audioKey || null,
            snapKey: vk.snapKey || null
          }
        };
      }
      if (fallbackRef && fallbackRef.vaultRefs && fallbackRef.vaultRefs.skeletonKey) {
        return JSON.parse(JSON.stringify(fallbackRef));
      }
      return null;
    }

    _buildFilteredPlaylistVaultDocPayload(playlistItem, effFilter, nowMs = Date.now()) {
      const f = effFilter || { includeProblem: true, includeGraph: true, includeInk: true, includeAudio: true };
      const incProb = f.includeProblem !== false;
      const incGraph = f.includeGraph !== false;
      const incInk = f.includeInk !== false;
      const incAudio = f.includeAudio !== false;
      const isFullVisual = Boolean(incProb && incGraph && incInk);
      const rawRefs = (playlistItem && Array.isArray(playlistItem.playlistRefs)) ? playlistItem.playlistRefs : [];

      const maskedRefs = rawRefs
        .filter(r => r && r.vaultRefs && r.vaultRefs.skeletonKey)
        .map(r => {
          const vr = r.vaultRefs;
          const allowSnap = Boolean(isFullVisual && r.hasSnapLayer !== false && vr.snapKey);
          return {
            originLibraryId: String(r.originLibraryId || ''),
            title: String(r.title || '문항'),
            slideCount: Math.max(1, Number(r.slideCount) || 1),
            vaultRefs: {
              skeletonKey: vr.skeletonKey,
              probKey: incProb ? (vr.probKey || null) : null,
              graphKey: incGraph ? (vr.graphKey || null) : null,
              inkKey: incInk ? (vr.inkKey || null) : null,
              audioKey: incAudio ? (vr.audioKey || null) : null,
              snapKey: allowSnap ? (vr.snapKey || null) : null
            }
          };
        });

      const isPrem = (typeof this.isPremiumSubscriber === 'function') ? this.isPremiumSubscriber() : false;
      const promoBanner = (isPrem && typeof this.getEffectiveSharePromoBanner === 'function')
        ? this.getEffectiveSharePromoBanner()
        : null;

      return {
        v: 1,
        _isRefPlaylistVaultManifest: true,
        vaultUpdatedAt: nowMs,
        title: String((playlistItem && playlistItem.title) || '플레이리스트'),
        slideCount: maskedRefs.reduce((s, r) => s + r.slideCount, 0),
        _hasVaultPromoBanner: true,
        promoBanner,
        playlistRefs: maskedRefs
      };
    }

    _parseFilterSignatureToFilterObj(filterSig) {
      const sig = String(filterSig || '1111');
      return {
        includeProblem: sig[0] !== '0',
        includeGraph: sig[1] !== '0',
        includeInk: sig[2] !== '0',
        includeAudio: sig[3] !== '0'
      };
    }

    async _syncAllActivePlaylistShareVaultDocs(playlistItem) {
      if (!playlistItem || !playlistItem.isRefPlaylist || !this.cloudUser || !this.cloudUser.uid) return;
      const keyMap = (playlistItem.playlistShareVaultKeys && typeof playlistItem.playlistShareVaultKeys === 'object')
        ? playlistItem.playlistShareVaultKeys
        : {};
      const entries = Object.entries(keyMap).filter(([, vk]) => Boolean(vk));
      if (!entries.length) return;
      const nowMs = Date.now();
      const effUid = this.cloudUser.uid;
      await Promise.all(entries.map(async ([sig, vk]) => {
        const filterObj = this._parseFilterSignatureToFilterObj(sig);
        const docPayload = this._buildFilteredPlaylistVaultDocPayload(playlistItem, filterObj, nowMs);
        const jsonStr = JSON.stringify(docPayload);
        await this._firestoreRestWriteSingleDoc('cloud_share_vault', String(vk), jsonStr, {
          ownerUid: effUid,
          expireAtMs: 0
        });
        if (typeof this._idbCacheSet === 'function') {
          await this._idbCacheSet('graphly_vault_layer_' + vk, jsonStr, 0).catch(() => { });
        }
      }));
    }

    async savePlaylistFromBuilderModal() {
      if (this._isSavingRefPlaylist || !this._plBuilderState) return null;
      if (!this.cloudUser || !this.cloudUser.uid) {
        this.promptCloudLoginForLibrary('🔒 클라우드에 플레이리스트를 저장하려면 먼저 로그인해 주세요.');
        return null;
      }

      const st = this._plBuilderState;
      const activeDrafts = st.draftEntries.filter(e => e && e.missingState !== 'deleted');
      if (!activeDrafts.length) {
        this.showToast('⚠️ 최소 1개 이상의 유효한 노트를 담아주세요.');
        return null;
      }

      const maxSlides = typeof this.getMaxLessonSlidesLimit === 'function' ? this.getMaxLessonSlidesLimit() : 100;
      const btnSave = document.getElementById('btnSavePlaylistBuilder');
      const lblSave = document.getElementById('lblSavePlaylistBuilderBtn');
      const inpTitle = document.getElementById('inputPlaylistBuilderTitle');

      this._isSavingRefPlaylist = true;
      if (btnSave) btnSave.disabled = true;
      if (lblSave) lblSave.textContent = '저장 중...';

      try {
        await this._awaitPendingLibrarySyncBeforeWrite();
        const editingTarget = st.editingItemId
          ? (this.myLibraryCache || []).find(it => it && String(it.id) === String(st.editingItemId) && it.isRefPlaylist)
          : null;

        if (editingTarget) {
          await this._mergeLatestRemoteLibraryManifestIntoItem(editingTarget, { playlistRefs: true, title: true });
          this._normalizePlaylistItemFolderInPlace(editingTarget);
        }

        // 신규 생성 시 무조건 플레이리스트 전용 루트('__PLAYLISTS__')에 기본 저장 · [목록 편집] 시에는 이미 옮겨둔 하위 폴더가 있으면 그대로 유지
        let targetFolder = (editingTarget && this._isPlaylistSpacePath(editingTarget.folder))
          ? String(editingTarget.folder).trim()
          : '__PLAYLISTS__';
        if (this._isPlaylistSubfolderPath(targetFolder)) {
          const canon = this.getPlaylistCloudSubfoldersList().find(f => f.toLowerCase() === targetFolder.toLowerCase());
          if (canon) targetFolder = canon;
        }

        const typedTitle = (inpTitle && inpTitle.value.trim()) ? inpTitle.value.trim() : '';
        let finalTitle = typedTitle || (editingTarget ? String(editingTarget.title || '').trim() : '');
        if (!finalTitle) {
          finalTitle = this._getNextAvailableCloudTitle('새 플레이리스트', targetFolder, editingTarget ? editingTarget.id : null);
        }

        let overwritePlaylistTarget = editingTarget || null;
        const dupInFolder = this._findDuplicateCloudItem(finalTitle, targetFolder, editingTarget ? editingTarget.id : null);
        if (dupInFolder) {
          if (!dupInFolder.isRefPlaylist) {
            // 일반 원본 노트와는 절대 교차 덮어쓰지 않고 번호 자동 부여
            finalTitle = this._getNextAvailableCloudTitle(finalTitle, targetFolder, editingTarget ? editingTarget.id : null);
          } else {
            const nextTitle = this._getNextAvailableCloudTitle(finalTitle, targetFolder, editingTarget ? editingTarget.id : null);
            const res = await this.promptCloudDuplicateResolution(finalTitle, targetFolder, nextTitle, 0);
            if (!res || res.action === 'cancel') {
              return null;
            }
            if (res.action === 'rename') {
              finalTitle = nextTitle;
            } else if (res.action === 'overwrite') {
              overwritePlaylistTarget = dupInFolder;
            }
          }
        }

        // 참조된 원본 노트들의 볼트 키 확보 (구버전 노트 포함 시 자동 볼트 전환)
        const cacheMap = new Map();
        (this.myLibraryCache || []).forEach(it => {
          if (it && it.id) cacheMap.set(String(it.id), it);
        });

        const builtRefs = [];
        let totalSlides = 0;
        for (let i = 0; i < activeDrafts.length; i++) {
          const d = activeDrafts[i];
          let liveSrc = d.originLibraryId ? cacheMap.get(String(d.originLibraryId)) : null;
          if (liveSrc && !liveSrc.isRefPlaylist) {
            const upgraded = await this._ensureSourceLibraryItemHasVaultKeys(liveSrc);
            if (!upgraded || !upgraded.vaultKeys || !upgraded.vaultKeys.skeletonKey) {
              this.showToast(`⚠️ [${liveSrc.title || '원본 노트'}] 데이터를 확인하지 못해 저장을 중단했습니다.`);
              return null;
            }
            liveSrc = upgraded;
          }
          const refObj = this._buildRefEntryFromSourceItem(liveSrc, d.fallbackRef);
          if (!refObj) continue;
          if (totalSlides + refObj.slideCount > maxSlides) {
            this.showToast(`⚠️ 총 페이지 수가 ${maxSlides}페이지를 초과하여 저장할 수 없습니다.`);
            return null;
          }
          totalSlides += refObj.slideCount;
          builtRefs.push(refObj);
        }

        if (!builtRefs.length) {
          this.showToast('⚠️ 저장할 수 있는 유효한 원본 노트가 없습니다.');
          return null;
        }

        const nowMs = Date.now();
        const itemId = overwritePlaylistTarget
          ? String(overwritePlaylistTarget.id)
          : ('lib_pl_' + nowMs + '_' + Math.random().toString(36).slice(2, 7));

        // 편집 중인 플레이리스트가 같은 폴더의 다른 플레이리스트를 덮어쓰기로 선택한 경우 이전 편집 원본 정리
        const abandonedEditingItem = (editingTarget && overwritePlaylistTarget && editingTarget.id !== overwritePlaylistTarget.id)
          ? editingTarget
          : null;

        const preservedShareMap = (overwritePlaylistTarget && overwritePlaylistTarget._shareLinksMap && typeof overwritePlaylistTarget._shareLinksMap === 'object')
          ? { ...overwritePlaylistTarget._shareLinksMap }
          : undefined;
        const preservedVaultKeyMap = (overwritePlaylistTarget && overwritePlaylistTarget.playlistShareVaultKeys && typeof overwritePlaylistTarget.playlistShareVaultKeys === 'object')
          ? { ...overwritePlaylistTarget.playlistShareVaultKeys }
          : {};

        const playlistManifest = {
          id: itemId,
          isRefPlaylist: true,
          isPlaylist: true,
          title: finalTitle,
          tags: (overwritePlaylistTarget && overwritePlaylistTarget.tags) || '#플레이리스트',
          folder: targetFolder,
          summary: `플레이리스트 · ${builtRefs.length}개 노트 · ${totalSlides}p`,
          slideCount: totalSlides,
          byteSize: 0,
          rawByteSize: 0,
          vaultKeys: null,
          playlistRefs: builtRefs,
          playlistShareVaultKeys: preservedVaultKeyMap,
          ownerUid: (overwritePlaylistTarget && overwritePlaylistTarget.ownerUid && this._isOwnedByCurrentCloudUser(overwritePlaylistTarget))
            ? overwritePlaylistTarget.ownerUid
            : this.cloudUser.uid,
          ownerEmail: this.cloudUser.email || '',
          authProvider: this.cloudUser.authProvider || 'email',
          authorName: this.cloudUser.displayName || '내 보관함',
          createdAt: (overwritePlaylistTarget && overwritePlaylistTarget.createdAt) || nowMs,
          updatedAt: nowMs,
          vaultUpdatedAt: nowMs,
          playlistSlides: null,
          slideData: null
        };
        if (preservedShareMap && Object.keys(preservedShareMap).length > 0) {
          playlistManifest._shareLinksMap = preservedShareMap;
        }
        if (overwritePlaylistTarget && overwritePlaylistTarget.linkedShareId) {
          playlistManifest.linkedShareId = overwritePlaylistTarget.linkedShareId;
        }
        if (overwritePlaylistTarget && overwritePlaylistTarget._tempShareId) {
          playlistManifest._tempShareId = overwritePlaylistTarget._tempShareId;
          playlistManifest._tempShareExpiresAt = overwritePlaylistTarget._tempShareExpiresAt || 0;
        }

        await this._firestoreRestWriteSingleDoc('user_library', itemId, JSON.stringify(playlistManifest), {
          ownerUid: playlistManifest.ownerUid,
          expireAtMs: 0
        });
        await this._syncAllActivePlaylistShareVaultDocs(playlistManifest);

        if (abandonedEditingItem) {
          await this._deleteCloudLibraryItemCompletely(abandonedEditingItem).catch(() => { });
        }

        this.myLibraryCache = (this.myLibraryCache || []).filter(x => x && x.id !== itemId);
        this.myLibraryCache.unshift(playlistManifest);
        if (this._activeCloudFolder !== '__ALL_RECENT__') {
          this._activeCloudFolder = targetFolder;
        }
        this._selectedCloudExplorerKeys.clear();
        this._flashSavedLibraryItemRow(itemId, 2000);
        this._saveMyLibraryCacheForCurrentUser();
        this.syncExportCloudFolderSelect();
        this.closePlaylistBuilderModal();
        this.renderMyLibraryList();

        this.showToast(editingTarget
          ? `플레이리스트 [${finalTitle}] 구성이 업데이트되었습니다!`
          : `플레이리스트 [${finalTitle}] (${builtRefs.length}개 · ${totalSlides}p)가 저장되었습니다!`);
        return playlistManifest;
      } catch (err) {
        this.showToast('⚠️ 플레이리스트 저장에 실패했습니다. 네트워크 상태를 확인해 주세요.');
        return null;
      } finally {
        this._isSavingRefPlaylist = false;
        if (this._plBuilderState) {
          this._renderPlaylistBuilderStatusPane();
        }
      }
    }

    async _duplicateRefPlaylistItemToFolder(srcPlaylist, finalTitle, destFolder) {
      if (!srcPlaylist || !srcPlaylist.isRefPlaylist || !this.cloudUser || !this.cloudUser.uid) return null;
      const nowMs = Date.now();
      const newId = 'lib_pl_' + nowMs + '_' + Math.random().toString(36).slice(2, 7);
      const canonDest = (destFolder && this._isPlaylistSpacePath(destFolder))
        ? (this._ensureCloudFolderPathRegistered(destFolder, true) || destFolder)
        : '__PLAYLISTS__';
      const refsClone = Array.isArray(srcPlaylist.playlistRefs)
        ? JSON.parse(JSON.stringify(srcPlaylist.playlistRefs))
        : [];
      const counts = this._getRefPlaylistCountsSummary({ playlistRefs: refsClone, slideCount: srcPlaylist.slideCount });
      const copyManifest = {
        id: newId,
        isRefPlaylist: true,
        isPlaylist: true,
        title: finalTitle,
        tags: srcPlaylist.tags || '#플레이리스트',
        folder: canonDest,
        summary: `플레이리스트 · ${counts.fileCount}개 노트 · ${counts.pageCount}p`,
        slideCount: Math.max(1, counts.pageCount || 1),
        byteSize: 0,
        rawByteSize: 0,
        vaultKeys: null,
        playlistRefs: refsClone,
        playlistShareVaultKeys: {},
        ownerUid: this.cloudUser.uid,
        ownerEmail: this.cloudUser.email || '',
        authProvider: this.cloudUser.authProvider || 'email',
        authorName: this.cloudUser.displayName || '내 보관함',
        createdAt: nowMs,
        updatedAt: nowMs,
        vaultUpdatedAt: nowMs,
        playlistSlides: null,
        slideData: null
      };
      try {
        await this._firestoreRestWriteSingleDoc('user_library', newId, JSON.stringify(copyManifest), {
          ownerUid: this.cloudUser.uid,
          expireAtMs: 0
        });
        this.myLibraryCache = (this.myLibraryCache || []).filter(x => x && x.id !== newId);
        this.myLibraryCache.unshift(copyManifest);
        return copyManifest;
      } catch (_) {
        this.showToast('⚠️ 플레이리스트 복사에 실패했습니다.');
        return null;
      }
    }

    async _overwriteRefPlaylistWithAnotherRefPlaylist(sourcePl, targetPl, finalTitle, finalFolder, keepSourceItem = false) {
      if (!sourcePl || !targetPl || !this.cloudUser || !this.cloudUser.uid) return { ok: false };
      const nowMs = Date.now();
      const refsClone = Array.isArray(sourcePl.playlistRefs)
        ? JSON.parse(JSON.stringify(sourcePl.playlistRefs))
        : [];
      const counts = this._getRefPlaylistCountsSummary({ playlistRefs: refsClone, slideCount: sourcePl.slideCount });
      const updatedTarget = {
        ...targetPl,
        isRefPlaylist: true,
        isPlaylist: true,
        title: finalTitle,
        folder: finalFolder,
        summary: `플레이리스트 · ${counts.fileCount}개 노트 · ${counts.pageCount}p`,
        slideCount: Math.max(1, counts.pageCount || 1),
        byteSize: 0,
        rawByteSize: 0,
        vaultKeys: null,
        playlistRefs: refsClone,
        updatedAt: nowMs,
        vaultUpdatedAt: nowMs,
        playlistSlides: null,
        slideData: null
      };
      try {
        const ownerUid = (updatedTarget.ownerUid && this._isOwnedByCurrentCloudUser(updatedTarget))
          ? updatedTarget.ownerUid
          : this.cloudUser.uid;
        await this._firestoreRestWriteSingleDoc('user_library', updatedTarget.id, JSON.stringify(updatedTarget), {
          ownerUid,
          expireAtMs: 0
        });
        await this._syncAllActivePlaylistShareVaultDocs(updatedTarget);
        if (!keepSourceItem && sourcePl.id !== updatedTarget.id) {
          await this._deleteCloudLibraryItemCompletely(sourcePl);
        }
        this.myLibraryCache = (this.myLibraryCache || []).filter(x => (
          x && x.id !== updatedTarget.id && (keepSourceItem || x.id !== sourcePl.id)
        ));
        this.myLibraryCache.unshift(updatedTarget);
        this._flashSavedLibraryItemRow(updatedTarget.id);
        this._saveMyLibraryCacheForCurrentUser();
        return { ok: true, item: updatedTarget };
      } catch (_) {
        this.showToast('⚠️ 플레이리스트 덮어쓰기에 실패하여 기존 항목을 보존했습니다.');
        return { ok: false };
      }
    }

    async _issueOrSyncRefPlaylistShareLink(ctx) {
      const {
        item,
        effFilter,
        filterSig,
        wantCopy,
        wantQr,
        triggerBtnEl,
        deferredClip,
        base,
        stageToastPrefix,
        preUsage
      } = ctx;
      let cacheTarget = ctx.cacheTarget;
      const maxSlides = typeof this.getMaxLessonSlidesLimit === 'function' ? this.getMaxLessonSlidesLimit() : 100;
      const rawRefs = Array.isArray(cacheTarget.playlistRefs) ? cacheTarget.playlistRefs : [];
      if (!rawRefs.length) {
        this.showToast('공유할 수 있는 노트가 플레이리스트에 없습니다.');
        return null;
      }

      // 혹시 최신 원본의 볼트 키가 갱신되어 있으면 최신 캐시 기준으로 반영
      const cacheMap = new Map();
      (this.myLibraryCache || []).forEach(it => {
        if (it && it.id) cacheMap.set(String(it.id), it);
      });
      let refreshedAny = false;
      for (let i = 0; i < rawRefs.length; i++) {
        const r = rawRefs[i];
        const liveIt = (r && r.originLibraryId) ? cacheMap.get(String(r.originLibraryId)) : null;
        if (liveIt && !liveIt.isRefPlaylist && !this._isCloudItemTrashed(liveIt)) {
          if (!liveIt.vaultKeys || !liveIt.vaultKeys.skeletonKey) {
            const up = await this._ensureSourceLibraryItemHasVaultKeys(liveIt);
            if (up && up.vaultKeys && up.vaultKeys.skeletonKey) {
              rawRefs[i] = this._buildRefEntryFromSourceItem(up, r);
              refreshedAny = true;
            }
          } else {
            const nextRef = this._buildRefEntryFromSourceItem(liveIt, r);
            if (nextRef) {
              rawRefs[i] = nextRef;
            }
          }
        }
      }

      const totalSlides = rawRefs.reduce((s, r) => s + Math.max(1, Number(r && r.slideCount) || 1), 0);
      if (totalSlides > maxSlides) {
        this.showToast(`공유 링크는 한 번에 최대 ${maxSlides}페이지까지만 생성할 수 있습니다. (현재 ${totalSlides}페이지)`);
        return null;
      }

      const nowMs = Date.now();
      if (!cacheTarget.playlistShareVaultKeys || typeof cacheTarget.playlistShareVaultKeys !== 'object') {
        cacheTarget.playlistShareVaultKeys = {};
      }
      let playlistVaultKey = cacheTarget.playlistShareVaultKeys[filterSig];
      if (!playlistVaultKey || !/^vlt_sk_[a-z0-9]{20,36}$/.test(playlistVaultKey)) {
        playlistVaultKey = 'vlt_sk_' + this._generateSecureRandomAlphaNum(26);
        cacheTarget.playlistShareVaultKeys[filterSig] = playlistVaultKey;
      }

      const effOwnerUid = (this.cloudUser && this.cloudUser.uid)
        ? this.cloudUser.uid
        : this._getOrCreateGuestShareDeviceId();

      // 1) 공유 옵션(필터)별 마스킹된 playlistRefs 목록을 cloud_share_vault/{playlistVaultKey}에 먼저 기록
      const plVaultPayload = this._buildFilteredPlaylistVaultDocPayload(cacheTarget, effFilter, nowMs);
      try {
        const plVaultJson = JSON.stringify(plVaultPayload);
        await this._firestoreRestWriteSingleDoc('cloud_share_vault', playlistVaultKey, plVaultJson, {
          ownerUid: effOwnerUid,
          expireAtMs: 0
        });
        if (typeof this._idbCacheSet === 'function') {
          await this._idbCacheSet('graphly_vault_layer_' + playlistVaultKey, plVaultJson, 0).catch(() => { });
        }
      } catch (_) {
        this.showToast('공유 주소표 생성에 실패했습니다. 네트워크 연결을 확인해 주세요.');
        return null;
      }

      // 2) 서버 업로드 티켓 발급
      const quota = typeof this.getCurrentTierQuota === 'function'
        ? this.getCurrentTierQuota()
        : { tier: 'free', isGuest: !(this.cloudUser && this.cloudUser.uid), shareDailyLimit: 5, shareExpiryDays: 3, isPermanentShare: false };
      const isGuest = Boolean(quota.isGuest || !this.cloudUser || !this.cloudUser.uid);
      let isPerm = Boolean(!isGuest && quota.isPermanentShare && quota.tier === 'premium');
      let expDays = isPerm ? 0 : (Number(quota.shareExpiryDays) > 0 ? Number(quota.shareExpiryDays) : (quota.tier === 'pro' ? 7 : 3));
      let expiresAtMs = isPerm ? 0 : (nowMs + expDays * 24 * 60 * 60 * 1000);
      let premUntilMs = isPerm
        ? (Number(this._subStateMeta && (this._subStateMeta.premiumExpiresAt || this._subStateMeta.expiresAt)) || (nowMs + 31 * 24 * 60 * 60 * 1000))
        : 0;
      let shortId = 's' + this._generateSecureRandomAlphaNum(10);
      const isPremiumUser = Boolean(!isGuest && quota.tier === 'premium');
      const effPromoBanner = isPremiumUser ? this.getEffectiveSharePromoBanner() : null;

      const ticketRes = await this._requestShareUploadTicket(shortId, Math.max(1, totalSlides), false, 'cloud_vault');
      if (!ticketRes || !ticketRes.ok) {
        if (ticketRes && ticketRes.code === 'DAILY_SHARE_LIMIT_EXCEEDED') {
          this._syncLocalShareDailyUsage(ticketRes.kstDate, ticketRes.dailyUsed || preUsage.dailyLimit || 5);
          this._handleShareDailyLimitExceeded(preUsage.isGuest);
        } else if (ticketRes && ticketRes.code === 'SHARE_BURST_RATE_LIMIT') {
          this.showToast('⚠️ 단시간에 너무 많은 공유 링크 생성이 감지되었습니다. 잠시 후 다시 시도해 주세요.');
        } else {
          this.showToast('공유 링크 티켓 발급에 실패했습니다. 네트워크 연결을 확인해 주세요.');
        }
        return null;
      }
      if (ticketRes.shortId && ticketRes.shortId !== shortId) {
        shortId = String(ticketRes.shortId);
      }
      if (typeof this._recordClientShareBurstStamp === 'function') {
        this._recordClientShareBurstStamp();
      }

      let verifiedShareTier = isGuest ? 'guest' : (quota.tier || 'free');
      let verifiedPromoBanner = effPromoBanner;
      if (!ticketRes.fallbackLocal) {
        if (ticketRes.tier) verifiedShareTier = String(ticketRes.tier);
        if (verifiedShareTier !== 'premium') verifiedPromoBanner = null;
        isPerm = Boolean(ticketRes.isPermanentShare);
        expDays = Number(ticketRes.shareExpiryDays) || 0;
        expiresAtMs = isPerm ? 0 : (Number(ticketRes.expiresAtMs) || expiresAtMs);
        premUntilMs = isPerm ? (Number(ticketRes.premiumActiveUntilMs) || premUntilMs) : 0;
      }

      // 3) shared_workspaces/{shortId} 에는 불변 playlistVaultKey 포인터만 기록
      const pointerPkg = {
        id: shortId,
        _isVaultPointer: true,
        _isRefPlaylistPointer: true,
        originLibraryId: cacheTarget.id,
        playlistVaultKey,
        vaultUpdatedAt: nowMs,
        title: cacheTarget.title || item.title || '공유 플레이리스트',
        createdAt: nowMs,
        updatedAt: nowMs,
        expiresAt: expiresAtMs,
        shareTier: verifiedShareTier,
        shareExpiryDays: expDays,
        isPermanentShare: isPerm,
        premiumActiveUntil: premUntilMs,
        promoBanner: verifiedPromoBanner,
        ownerUid: effOwnerUid,
        exportScope: 'all',
        exportFilter: { ...effFilter },
        isPlaylist: true,
        slideCount: Math.max(1, totalSlides),
        currentIndex: 0
      };

      try {
        await this._firestoreRestWriteSingleDoc('shared_workspaces', shortId, JSON.stringify(pointerPkg), {
          ownerUid: effOwnerUid,
          expireAtMs: isPerm ? 0 : (expiresAtMs || 0),
          isPermanentShare: Boolean(isPerm),
          premiumActiveUntilMs: Number(premUntilMs) || 0,
          shareTier: pointerPkg.shareTier
        });
        if (!ticketRes.fallbackLocal) {
          await this._lockShareUploadTicketOnServer(shortId);
        }
      } catch (_) {
        await this._lockShareUploadTicketOnServer(shortId).catch(() => { });
        this.showToast('공유 링크 서버 업로드에 실패했습니다. 네트워크 상태를 확인해 주세요.');
        return null;
      }

      if (ticketRes && Number(ticketRes.dailyLimit) > 0) {
        this._syncLocalShareDailyUsage(ticketRes.kstDate, ticketRes.dailyUsed);
      }

      if (!cacheTarget._shareLinksMap || typeof cacheTarget._shareLinksMap !== 'object') {
        cacheTarget._shareLinksMap = {};
      }
      const prevMapEnt = cacheTarget._shareLinksMap[filterSig];
      const prevPermId = (prevMapEnt && typeof prevMapEnt === 'object')
        ? String(prevMapEnt.permShortId || (prevMapEnt.isPermanent && prevMapEnt.shortId ? prevMapEnt.shortId : '') || '')
        : '';
      const resolvedPermShortId = isPerm ? String(shortId) : prevPermId;
      cacheTarget._shareLinksMap[filterSig] = {
        shortId,
        isPermanent: Boolean(isPerm),
        expiresAt: expiresAtMs,
        createdAt: nowMs,
        ...(resolvedPermShortId ? { permShortId: resolvedPermShortId } : {})
      };
      if (filterSig === '1111') {
        if (isPerm) {
          cacheTarget.linkedShareId = shortId;
          delete cacheTarget._tempShareId;
          delete cacheTarget._tempShareExpiresAt;
        } else {
          cacheTarget._tempShareId = shortId;
          cacheTarget._tempShareExpiresAt = expiresAtMs;
        }
      }
      if (refreshedAny) {
        cacheTarget.slideCount = totalSlides;
      }

      this._saveMyLibraryCacheForCurrentUser();
      this.renderMyLibraryList();
      try {
        await this._persistCloudItemMetadataChange(cacheTarget);
      } catch (_) { }

      const shareUrl = `${base}?s=${shortId}`;
      let copied = false;
      if (wantQr) {
        this._downloadQrCodePngForUrl(shareUrl, cacheTarget.title || item.title, effFilter);
      }
      if (wantCopy) {
        copied = deferredClip
          ? await deferredClip.complete(shareUrl)
          : await this._copyCloudTextToClipboard(shareUrl);
      }
      if (wantQr && !wantCopy) {
        this._flashCloudShareBtnSuccess(item.id, 'QR 저장됨');
        this.showToast(isPerm
          ? `${stageToastPrefix}영구 QR 코드 이미지가 생성·저장되었습니다!`
          : `${stageToastPrefix}QR 코드 이미지(${expDays}일 유효)가 생성·저장되었습니다!`);
      } else if (copied) {
        if (triggerBtnEl) triggerBtnEl._needsSyncRetryCopy = false;
        this._flashCloudShareBtnSuccess(item.id, '링크 복사됨');
        const validLabel = isPerm ? '영구 공유 링크' : `공유 링크(${expDays}일 유효)`;
        this.showToast(`${stageToastPrefix}${validLabel}가 생성되어 클립보드에 복사되었습니다!`);
      } else {
        if (triggerBtnEl) triggerBtnEl._needsSyncRetryCopy = true;
        this.showToast('⚠️ 공유 링크가 생성되었습니다. 링크 버튼을 한 번 더 눌러 복사해 주세요.');
      }
      return shareUrl;
    }

    // -------------------------------------------------------------------------
    // 🚀 [참조형 플레이리스트 복원 엔진: 칠판/다운로드 전체 병합 & 공유 뷰어 2단계 슬라이딩 프리페치]
    // -------------------------------------------------------------------------
    async _readVaultLayerWithStampValidation(vaultKey, expectedStamp = 0, forceNetwork = false) {
      if (!vaultKey) return null;
      const stampStorageKey = 'graphly_vlt_stamp_' + vaultKey;
      let shouldSkipCache = Boolean(forceNetwork);
      if (!shouldSkipCache && expectedStamp > 0) {
        try {
          const prevStamp = Number(localStorage.getItem(stampStorageKey)) || 0;
          if (prevStamp !== expectedStamp) {
            shouldSkipCache = true;
          }
        } catch (_) { }
      }
      const data = await this._readCloudVaultLayerData(vaultKey, shouldSkipCache);
      if (data && expectedStamp > 0) {
        try {
          localStorage.setItem(stampStorageKey, String(expectedStamp));
        } catch (_) { }
      }
      return data;
    }

    _resolveRefPlaylistSlideDisplayTitle(rawSlideTitle, sourceNoteTitle, localIdx = 0, entrySlideCount = 1, fallbackGlobalIdx = 0) {
      const src = String(sourceNoteTitle || '').trim();
      const raw = String(rawSlideTitle || '').trim();
      const isGenericSrc = !src || /^(?:문항|수업\s*노트|노트|공유\s*노트)$/.test(src);
      if (!isGenericSrc) {
        if (entrySlideCount <= 1) {
          return src;
        }
        if (/^p\.\d+$/i.test(raw)) {
          return `${src} (${raw})`;
        }
        return `${src} (${localIdx + 1})`;
      }
      if (raw) return raw;
      return `문항 ${fallbackGlobalIdx + 1}`;
    }

    async _resolveRefPlaylistLibraryItemFull(playlistItem, skipLocalCache = false) {
      if (!playlistItem || !Array.isArray(playlistItem.playlistRefs)) return playlistItem;
      const maxSlides = typeof this.getMaxLessonSlidesLimit === 'function' ? this.getMaxLessonSlidesLimit() : 100;
      const cacheMap = new Map();
      (this.myLibraryCache || []).forEach(it => {
        if (it && it.id) cacheMap.set(String(it.id), it);
      });
      const isOnline = Boolean(typeof navigator === 'undefined' || navigator.onLine !== false);
      const refs = playlistItem.playlistRefs.filter(Boolean);

      // 각 참조 원본 노트를 순차/병렬 복원 (영구 삭제된 404 원본은 자동 건너뛰고 나머지 복원)
      const entrySlideGroups = await Promise.all(refs.map(async (ref) => {
        const liveIt = ref.originLibraryId ? cacheMap.get(String(ref.originLibraryId)) : null;
        if (liveIt && !liveIt.isRefPlaylist) {
          const resolvedLive = await this._resolveChunkedItem(liveIt, '', skipLocalCache);
          if (resolvedLive && resolvedLive._vaultLayerLoadFailed) {
            return { networkFailed: true, slides: [] };
          }
          const sl = (Array.isArray(resolvedLive && resolvedLive.playlistSlides) && resolvedLive.playlistSlides.length > 0)
            ? resolvedLive.playlistSlides
            : ((resolvedLive && resolvedLive.slideData) ? [resolvedLive.slideData] : []);
          return { networkFailed: false, title: liveIt.title || ref.title, slides: sl };
        }

        const vr = ref.vaultRefs;
        if (!vr || !vr.skeletonKey) return { networkFailed: false, slides: [] };
        const skData = await this._readCloudVaultLayerData(vr.skeletonKey, Boolean(skipLocalCache || isOnline));
        if (!skData || !Array.isArray(skData.slides)) {
          return { networkFailed: false, slides: [] };
        }
        const skStamp = Number(skData.vaultUpdatedAt) || 0;
        const useSmartCache = (skStamp > 0 && !skipLocalCache);
        const forceLayerNet = !useSmartCache && Boolean(skipLocalCache);
        const [probData, graphData, inkData, audioData, snapData] = await Promise.all([
          vr.probKey ? this._readVaultLayerWithStampValidation(vr.probKey, skStamp, forceLayerNet) : Promise.resolve(null),
          vr.graphKey ? this._readVaultLayerWithStampValidation(vr.graphKey, skStamp, forceLayerNet) : Promise.resolve(null),
          vr.inkKey ? this._readVaultLayerWithStampValidation(vr.inkKey, skStamp, forceLayerNet) : Promise.resolve(null),
          vr.audioKey ? this._readVaultLayerWithStampValidation(vr.audioKey, skStamp, forceLayerNet) : Promise.resolve(null),
          vr.snapKey ? this._readVaultLayerWithStampValidation(vr.snapKey, skStamp, forceLayerNet) : Promise.resolve(null)
        ]);
        const fullFilter = { includeProblem: true, includeGraph: true, includeInk: true, includeAudio: true };
        const slides = this._recomposeSlidesFromVaultLayers(
          { skeleton: skData, prob: probData, graph: graphData, ink: inkData, audio: audioData, snap: snapData },
          fullFilter,
          ''
        );
        return { networkFailed: false, title: ref.title, slides };
      }));

      if (entrySlideGroups.some(g => g && g.networkFailed)) {
        return {
          ...playlistItem,
          playlistSlides: null,
          slideData: null,
          _vaultLayerLoadFailed: true
        };
      }

      const combinedSlides = [];
      const usedMergeSlideUids = new Set();
      const usedMergeSessionIds = new Set();
      for (let gIdx = 0; gIdx < entrySlideGroups.length; gIdx++) {
        const grp = entrySlideGroups[gIdx];
        if (!grp || !Array.isArray(grp.slides) || !grp.slides.length) continue;
        if (typeof this._pinSlidePdfDocUidsToBatchSet === 'function') {
          this._pinSlidePdfDocUidsToBatchSet(grp.slides);
        }
        const clones = grp.slides.map(sl => this._fastCloneSlideValue(sl));
        this._isolateDeckSlideUidsAndAudioJumps(clones, usedMergeSlideUids, usedMergeSessionIds, false);
        for (let sIdx = 0; sIdx < clones.length; sIdx++) {
          if (combinedSlides.length >= maxSlides) break;
          const sl = clones[sIdx];
          sl.slideTitle = this._resolveRefPlaylistSlideDisplayTitle(
            sl.slideTitle,
            grp.title,
            sIdx,
            clones.length,
            combinedSlides.length
          );
          if (grp.title && String(grp.title).trim()) {
            sl._hasRefSourceTitle = true;
          }
          combinedSlides.push(sl);
        }
        if (combinedSlides.length >= maxSlides) break;
      }

      if (combinedSlides.length > 0) {
        this._remapPlaylistAudioNextSlideIndices(combinedSlides);
      }

      return {
        ...playlistItem,
        isRefPlaylist: true,
        isPlaylist: combinedSlides.length > 1,
        playlistSlides: combinedSlides,
        slideData: null,
        slideCount: combinedSlides.length,
        _hasLazyAudio: false,
        _lazyAudioLoaded: true
      };
    }

    async _resolveRefPlaylistSharePointerPackage(pointerPkg, skipLocalCache = false) {
      if (!pointerPkg || !pointerPkg.playlistVaultKey) return pointerPkg;
      const isOnline = Boolean(typeof navigator === 'undefined' || navigator.onLine !== false);
      const plManifest = await this._readCloudVaultLayerData(pointerPkg.playlistVaultKey, Boolean(skipLocalCache || isOnline));
      if (!plManifest || !Array.isArray(plManifest.playlistRefs) || !plManifest.playlistRefs.length) {
        return { ...pointerPkg, _vaultOriginDeleted: true, playlistSlides: [] };
      }

      const maxSlides = typeof this.getMaxLessonSlidesLimit === 'function' ? this.getMaxLessonSlidesLimit() : 100;
      const rawRefs = plManifest.playlistRefs.filter(r => r && r.vaultRefs && r.vaultRefs.skeletonKey);
      if (!rawRefs.length) {
        return { ...pointerPkg, _vaultOriginDeleted: true, playlistSlides: [] };
      }

      // 1단계: 모든 참조 항목의 초경량 skeletonKey(~1~2KB)만 병렬 선조회하여
      //        삭제된 원본(404) 제외 + 정확한 전체 슬라이드 배열 & 음성 존재 유무 확정 (인덱스 밀림 0%)
      const skResults = await Promise.all(rawRefs.map(async (ref) => {
        const sk = await this._readCloudVaultLayerData(ref.vaultRefs.skeletonKey, Boolean(skipLocalCache || isOnline));
        return { ref, sk };
      }));

      const effFilter = pointerPkg.exportFilter || {
        includeProblem: true,
        includeGraph: true,
        includeInk: true,
        includeAudio: true
      };

      const runtimeEntries = [];
      const allSlides = [];
      const usedSlideUids = new Set();
      let latestPromoBanner = plManifest._hasVaultPromoBanner ? (plManifest.promoBanner || null) : pointerPkg.promoBanner;
      let latestPromoStamp = Number(plManifest.vaultUpdatedAt || pointerPkg.createdAt) || 0;
      let hasAnyAudioStub = false;

      for (let i = 0; i < skResults.length; i++) {
        const { ref, sk } = skResults[i];
        if (!sk || !Array.isArray(sk.slides) || !sk.slides.length) continue;
        if (allSlides.length >= maxSlides) break;

        const skStamp = Number(sk.vaultUpdatedAt) || 0;
        if (sk._hasVaultPromoBanner && skStamp > latestPromoStamp) {
          latestPromoStamp = skStamp;
          latestPromoBanner = sk.promoBanner || null;
        }

        const vr = ref.vaultRefs;
        const entryFilter = {
          includeProblem: effFilter.includeProblem !== false && Boolean(vr.probKey),
          includeGraph: effFilter.includeGraph !== false && Boolean(vr.graphKey),
          includeInk: effFilter.includeInk !== false && Boolean(vr.inkKey),
          includeAudio: effFilter.includeAudio !== false && Boolean(vr.audioKey)
        };
        const skSlides = this._recomposeSlidesFromVaultLayers(
          { skeleton: sk, prob: null, graph: null, ink: null, snap: null, audio: null },
          entryFilter,
          entryFilter.includeAudio ? (vr.audioKey || '') : ''
        );

        const globalStartIdx = allSlides.length;
        const allowedCount = Math.min(skSlides.length, maxSlides - globalStartIdx);
        const trimmedSlides = skSlides.slice(0, allowedCount);
        const entryIdx = runtimeEntries.length;
        const slideUids = [];

        trimmedSlides.forEach((sl, localIdx) => {
          let freshUid = this._allocateSlideUid();
          while (usedSlideUids.has(freshUid)) freshUid = this._allocateSlideUid();
          usedSlideUids.add(freshUid);
          sl.slideUid = freshUid;
          slideUids.push(freshUid);

          sl.slideTitle = this._resolveRefPlaylistSlideDisplayTitle(
            sl.slideTitle,
            ref.title,
            localIdx,
            trimmedSlides.length,
            globalStartIdx + localIdx
          );
          if (ref.title && String(ref.title).trim()) {
            sl._hasRefSourceTitle = true;
          }
          if (sl.audioSyncData && sl.audioSyncData._isLazyAudioStub && vr.audioKey) {
            hasAnyAudioStub = true;
            sl.audioSyncData._sourceVaultAudioKey = vr.audioKey;
            sl.audioSyncData._refEntryIdx = entryIdx;
            sl.audioSyncData._lazySlideIdx = localIdx;
          }
          sl._refEntryIdx = entryIdx;
          sl._refLocalSlideIdx = localIdx;
          sl._needsRefVisualHydration = true;
          allSlides.push(sl);
        });

        runtimeEntries.push({
          entryIdx,
          title: ref.title || '문항',
          vaultRefs: vr,
          entryFilter,
          skeletonData: { ...sk, slides: sk.slides.slice(0, allowedCount) },
          skStamp,
          globalStartIdx,
          slideCount: allowedCount,
          slideUids,
          visualHydrated: false,
          audioHydrated: !entryFilter.includeAudio || !vr.audioKey
        });
      }

      if (!allSlides.length || !runtimeEntries.length) {
        return { ...pointerPkg, _vaultOriginDeleted: true, playlistSlides: [] };
      }

      const runtimeKey = String(
        pointerPkg.playlistVaultKey ||
        pointerPkg.id ||
        ('pl_rt_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7))
      );
      if (!(this._refPlaylistRuntimeMap instanceof Map)) {
        this._refPlaylistRuntimeMap = new Map();
      }
      if (this._refPlaylistRuntimeMap.has(runtimeKey)) {
        this._refPlaylistRuntimeMap.delete(runtimeKey);
      } else if (this._refPlaylistRuntimeMap.size >= 8) {
        const oldestKey = this._refPlaylistRuntimeMap.keys().next().value;
        if (oldestKey !== undefined) this._refPlaylistRuntimeMap.delete(oldestKey);
      }
      const runtimeContainer = {
        _refRuntimeKey: runtimeKey,
        _refRuntimeEntries: runtimeEntries,
        _refVisualPromises: new Map(),
        _refAudioPromises: new Map(),
        playlistSlides: allSlides
      };
      this._refPlaylistRuntimeMap.set(runtimeKey, runtimeContainer);

      const assembled = {
        ...pointerPkg,
        _refRuntimeKey: runtimeKey,
        title: plManifest.title || pointerPkg.title || '공유 플레이리스트',
        promoBanner: latestPromoBanner,
        playlistSlides: allSlides,
        isPlaylist: allSlides.length > 1,
        slideCount: allSlides.length,
        _fromVaultPointer: true,
        _isRefPlaylistPointer: true,
        _hasPerSlideRefAudio: hasAnyAudioStub,
        _hasLazyAudio: hasAnyAudioStub,
        _lazyAudioLoaded: !hasAnyAudioStub
      };
      this._setNonEnumProp(assembled, '_refRuntimeEntries', runtimeEntries);
      this._setNonEnumProp(assembled, '_refVisualPromises', runtimeContainer._refVisualPromises);
      this._setNonEnumProp(assembled, '_refAudioPromises', runtimeContainer._refAudioPromises);

      // 2단계: 첫 화면(0번 참조 항목)의 시각 레이어만 즉시 조립하여 ~0.2초 내 뷰어 오픈! (최신 skStamp 대조로 미수정 원본은 IDB 0ms 로드)
      await this._hydrateSinglePlaylistRefEntryVisual(assembled, 0, false);
      return assembled;
    }

    _getSharedRefRuntimeContainer(pkg) {
      const candidatePkgs = [pkg, this._viewerPkg, this._initialSharedCloudPkg, this._originSharedViewerPkg];
      if (this._refPlaylistRuntimeMap instanceof Map) {
        for (let i = 0; i < candidatePkgs.length; i++) {
          const p = candidatePkgs[i];
          const key = p && (p._refRuntimeKey || p.playlistVaultKey || (p._isRefPlaylistPointer ? p.id : ''));
          if (key && this._refPlaylistRuntimeMap.has(String(key))) {
            return this._refPlaylistRuntimeMap.get(String(key));
          }
        }
      }
      for (let i = 0; i < candidatePkgs.length; i++) {
        const p = candidatePkgs[i];
        if (p && Array.isArray(p._refRuntimeEntries)) return p;
      }
      return null;
    }

    _syncHydratedRefSlidesAcrossLivePackages(masterPkg, callerPkg, globalStartIdx, hydratedSlides) {
      const totalLen = (masterPkg && Array.isArray(masterPkg.playlistSlides)) ? masterPkg.playlistSlides.length : 0;
      const runtimeKey = masterPkg && masterPkg._refRuntimeKey;
      const matchesMaster = (p) => Boolean(
        p && Array.isArray(p.playlistSlides) &&
        (!totalLen || p.playlistSlides.length === totalLen) &&
        (!runtimeKey || !p._refRuntimeKey || p._refRuntimeKey === runtimeKey)
      );

      const candidateArrays = [];
      const pushUniqueArr = (arr) => {
        if (Array.isArray(arr) && !candidateArrays.includes(arr)) candidateArrays.push(arr);
      };

      if (masterPkg && Array.isArray(masterPkg.playlistSlides)) pushUniqueArr(masterPkg.playlistSlides);
      if (matchesMaster(callerPkg)) pushUniqueArr(callerPkg.playlistSlides);
      if (matchesMaster(this._viewerPkg)) pushUniqueArr(this._viewerPkg.playlistSlides);
      if (matchesMaster(this._initialSharedCloudPkg)) pushUniqueArr(this._initialSharedCloudPkg.playlistSlides);
      if (matchesMaster(this._originSharedViewerPkg)) pushUniqueArr(this._originSharedViewerPkg.playlistSlides);
      if (
        this.isLessonPlaylistActive &&
        Array.isArray(this.lessonPlaylistSlides) &&
        totalLen > 0 &&
        this.lessonPlaylistSlides.length === totalLen &&
        (
          this._isPureSharedViewerSession ||
          this.isStudentAudioVideoOnlyMode ||
          Boolean(this._viewerPkg && this._viewerPkg._isRefPlaylistPointer)
        )
      ) {
        pushUniqueArr(this.lessonPlaylistSlides);
      }

      for (let localIdx = 0; localIdx < hydratedSlides.length; localIdx++) {
        const gIdx = globalStartIdx + localIdx;
        const baseHydrated = hydratedSlides[localIdx];
        if (!baseHydrated) continue;
        const mutatedSlideObjs = new WeakSet();
        let usedPrimaryInstance = false;

        for (let aIdx = 0; aIdx < candidateArrays.length; aIdx++) {
          const arr = candidateArrays[aIdx];
          const targetSlide = arr[gIdx];
          if (!targetSlide || typeof targetSlide !== 'object') continue;
          if (mutatedSlideObjs.has(targetSlide)) continue;
          mutatedSlideObjs.add(targetSlide);

          const preservedAudio = (targetSlide.audioSyncData && !targetSlide.audioSyncData._isLazyAudioStub)
            ? targetSlide.audioSyncData
            : null;

          if (typeof this._revokeSlideViewerBlobUrl === 'function') {
            this._revokeSlideViewerBlobUrl(targetSlide);
          }
          if (typeof this._setSlideViewerPaperCanvas === 'function') {
            this._setSlideViewerPaperCanvas(targetSlide, null);
          }
          targetSlide._viewerUsesVectorInk = false;
          targetSlide._viewerPaperRenderPromise = null;
          targetSlide._viewerHiResRendered = false;

          const usePrimary = !usedPrimaryInstance && targetSlide !== baseHydrated;
          if (usePrimary) usedPrimaryInstance = true;
          const srcSlide = usePrimary
            ? baseHydrated
            : this._fastCloneSlideValue(baseHydrated);

          Object.keys(targetSlide).forEach((k) => {
            delete targetSlide[k];
          });
          Object.assign(targetSlide, srcSlide);

          if (preservedAudio) {
            targetSlide.audioSyncData = usePrimary
              ? preservedAudio
              : this._fastCloneSlideValue(preservedAudio);
          }
          targetSlide._refEntryIdx = baseHydrated._refEntryIdx;
          targetSlide._refLocalSlideIdx = localIdx;
          delete targetSlide._needsRefVisualHydration;
        }
      }
    }

    async _hydrateSinglePlaylistRefEntryVisual(pkg, entryIdx, forceNetwork = false) {
      const master = this._getSharedRefRuntimeContainer(pkg);
      if (!master) return true;
      const entries = master._refRuntimeEntries;
      const entry = entries[entryIdx];
      if (!entry) return false;
      const checkSlides = (pkg && Array.isArray(pkg.playlistSlides))
        ? pkg.playlistSlides
        : ((this._viewerPkg && Array.isArray(this._viewerPkg.playlistSlides)) ? this._viewerPkg.playlistSlides : null);
      const pkgStillNeedsVisual = Boolean(
        checkSlides &&
        checkSlides[entry.globalStartIdx] &&
        checkSlides[entry.globalStartIdx]._needsRefVisualHydration
      );
      if (entry.visualHydrated && !pkgStillNeedsVisual && !forceNetwork) return true;

      if (!(master._refVisualPromises instanceof Map)) {
        master._refVisualPromises = new Map();
      }
      if (master._refVisualPromises.has(entryIdx)) {
        return await master._refVisualPromises.get(entryIdx);
      }

      const task = (async () => {
        try {
          const vr = entry.vaultRefs;
          const st = entry.skStamp;
          const [probData, graphData, inkData, snapData] = await Promise.all([
            vr.probKey ? this._readVaultLayerWithStampValidation(vr.probKey, st, forceNetwork) : Promise.resolve(null),
            vr.graphKey ? this._readVaultLayerWithStampValidation(vr.graphKey, st, forceNetwork) : Promise.resolve(null),
            vr.inkKey ? this._readVaultLayerWithStampValidation(vr.inkKey, st, forceNetwork) : Promise.resolve(null),
            vr.snapKey ? this._readVaultLayerWithStampValidation(vr.snapKey, st, forceNetwork) : Promise.resolve(null)
          ]);

          const recomposed = this._recomposeSlidesFromVaultLayers(
            { skeleton: entry.skeletonData, prob: probData, graph: graphData, ink: inkData, snap: snapData, audio: null },
            entry.entryFilter,
            entry.entryFilter.includeAudio ? (vr.audioKey || '') : ''
          );
          if (!Array.isArray(recomposed) || !recomposed.length) return false;

          const dedupWrap = this._restoreDeduplicatedSlideSnapshots({ playlistSlides: recomposed });
          const cleanSlides = dedupWrap.playlistSlides;

          cleanSlides.forEach((sl, localIdx) => {
            sl.slideUid = entry.slideUids[localIdx] || sl.slideUid || this._allocateSlideUid();
            sl.slideTitle = this._resolveRefPlaylistSlideDisplayTitle(
              sl.slideTitle,
              entry.title,
              localIdx,
              cleanSlides.length,
              entry.globalStartIdx + localIdx
            );
            if (entry.title && String(entry.title).trim()) {
              sl._hasRefSourceTitle = true;
            }
            if (sl.audioSyncData && sl.audioSyncData._isLazyAudioStub && vr.audioKey) {
              sl.audioSyncData._sourceVaultAudioKey = vr.audioKey;
              sl.audioSyncData._refEntryIdx = entryIdx;
              sl.audioSyncData._lazySlideIdx = localIdx;
            }
            sl._refEntryIdx = entryIdx;
            sl._refLocalSlideIdx = localIdx;
            delete sl._needsRefVisualHydration;
          });

          if (typeof this._extractAndQueueEmbeddedPdfFromSlidesSync === 'function') {
            this._extractAndQueueEmbeddedPdfFromSlidesSync(cleanSlides);
          }
          if (typeof this._mountEmbeddedPdfFromSlidesIfPresent === 'function') {
            await this._mountEmbeddedPdfFromSlidesIfPresent(cleanSlides);
          }

          this._syncHydratedRefSlidesAcrossLivePackages(master, pkg, entry.globalStartIdx, cleanSlides);
          entry.visualHydrated = true;
          return true;
        } catch (_) {
          return false;
        } finally {
          master._refVisualPromises.delete(entryIdx);
        }
      })();

      master._refVisualPromises.set(entryIdx, task);
      return await task;
    }

    async _ensurePlaylistSlideVisualHydrated(pkg, slide) {
      if (!slide || !slide._needsRefVisualHydration) return true;
      const master = this._getSharedRefRuntimeContainer(pkg);
      if (!master) return true;
      let entryIdx = typeof slide._refEntryIdx === 'number' ? slide._refEntryIdx : -1;
      if (entryIdx < 0 && Array.isArray(master.playlistSlides)) {
        const sIdx = master.playlistSlides.findIndex(s => s && s.slideUid && s.slideUid === slide.slideUid);
        if (sIdx >= 0) {
          const found = master._refRuntimeEntries.find(e => sIdx >= e.globalStartIdx && sIdx < e.globalStartIdx + e.slideCount);
          if (found) entryIdx = found.entryIdx;
        }
      }
      if (entryIdx < 0) return true;
      return await this._hydrateSinglePlaylistRefEntryVisual(pkg || master, entryIdx, false);
    }

    _prefetchAdjacentPlaylistRefEntries(pkg, slideIdx) {
      const master = this._getSharedRefRuntimeContainer(pkg);
      if (!master) return;
      const entries = master._refRuntimeEntries;
      const curEntry = entries.find(e => slideIdx >= e.globalStartIdx && slideIdx < e.globalStartIdx + e.slideCount);
      if (!curEntry) return;
      const candidates = [curEntry.entryIdx + 1, curEntry.entryIdx - 1];
      candidates.forEach(eIdx => {
        if (eIdx >= 0 && eIdx < entries.length && !entries[eIdx].visualHydrated) {
          this._hydrateSinglePlaylistRefEntryVisual(pkg || master, eIdx, false).catch(() => { });
        }
      });
    }

    async _ensureAllPlaylistRefVisualLayersHydrated(pkg) {
      const master = this._getSharedRefRuntimeContainer(pkg);
      if (!master) return;
      const pkgSlides = (pkg && Array.isArray(pkg.playlistSlides)) ? pkg.playlistSlides : null;
      const pending = master._refRuntimeEntries.filter(e => e && (
        !e.visualHydrated ||
        Boolean(pkgSlides && pkgSlides[e.globalStartIdx] && pkgSlides[e.globalStartIdx]._needsRefVisualHydration)
      ));
      if (!pending.length) return;
      const BATCH = 4;
      for (let i = 0; i < pending.length; i += BATCH) {
        const slice = pending.slice(i, i + BATCH);
        await Promise.all(slice.map(e => this._hydrateSinglePlaylistRefEntryVisual(pkg || master, e.entryIdx, false)));
      }
    }

    async _ensureRefPlaylistAudioAndVisualLoaded(pkg, explicitSlideIdx = null) {
      const master = this._getSharedRefRuntimeContainer(pkg);
      if (!master) return pkg;
      const slides = master.playlistSlides;
      if (!Array.isArray(slides) || !slides.length) return pkg;

      let targetIdx = 0;
      if (typeof explicitSlideIdx === 'number' && Number.isFinite(explicitSlideIdx)) {
        targetIdx = explicitSlideIdx;
      } else if (typeof this._pendingViewerAudioSlideIdx === 'number' && Number.isFinite(this._pendingViewerAudioSlideIdx)) {
        targetIdx = this._pendingViewerAudioSlideIdx;
      } else if (pkg && typeof pkg.currentIndex === 'number' && pkg.currentIndex > 0) {
        targetIdx = pkg.currentIndex;
      } else if (typeof this._viewerSlideIdx === 'number' && this._viewerSlideIdx >= 0) {
        targetIdx = this._viewerSlideIdx;
      }
      this._pendingViewerAudioSlideIdx = null;
      targetIdx = Math.max(0, Math.min(slides.length - 1, targetIdx));

      const entry = master._refRuntimeEntries.find(e => targetIdx >= e.globalStartIdx && targetIdx < e.globalStartIdx + e.slideCount);
      if (!entry) return pkg;

      // 1) 대상 항목의 시각 레이어 & 서브셋 PDF 마운트 먼저 보장 (진입 게이트 Np 직행 및 3초 자동 넘김 백지 원천 차단)
      await this._hydrateSinglePlaylistRefEntryVisual(pkg || master, entry.entryIdx, false);

      const audioKey = entry.vaultRefs && entry.vaultRefs.audioKey;
      const checkSlides = (pkg && Array.isArray(pkg.playlistSlides))
        ? pkg.playlistSlides
        : ((this._viewerPkg && Array.isArray(this._viewerPkg.playlistSlides)) ? this._viewerPkg.playlistSlides : slides);
      const slideStillAudioStub = Boolean(
        (checkSlides && checkSlides[targetIdx] && checkSlides[targetIdx].audioSyncData && checkSlides[targetIdx].audioSyncData._isLazyAudioStub) ||
        (this.isLessonPlaylistActive && Array.isArray(this.lessonPlaylistSlides) && this.lessonPlaylistSlides[targetIdx] && this.lessonPlaylistSlides[targetIdx].audioSyncData && this.lessonPlaylistSlides[targetIdx].audioSyncData._isLazyAudioStub)
      );
      if (!audioKey || !entry.entryFilter.includeAudio || (entry.audioHydrated && !slideStillAudioStub)) {
        return pkg;
      }

      if (!(master._refAudioPromises instanceof Map)) {
        master._refAudioPromises = new Map();
      }
      if (master._refAudioPromises.has(entry.entryIdx)) {
        await master._refAudioPromises.get(entry.entryIdx);
        return pkg;
      }

      const audioTask = (async () => {
        try {
          const vaultAudioObj = await this._readVaultLayerWithStampValidation(audioKey, entry.skStamp, false);
          const audioMap = (vaultAudioObj && vaultAudioObj.audioMap && typeof vaultAudioObj.audioMap === 'object')
            ? vaultAudioObj.audioMap
            : null;
          if (!audioMap) return;

          const f = entry.entryFilter;
          const needsAudioFilter = Boolean((!f.includeProblem || !f.includeGraph || !f.includeInk) && typeof this._applyExportFilterToAudioSyncData === 'function');

          // 해당 참조 항목에 속한 모든 슬라이드(다중 슬라이드 연속 해설 포함)에 오디오 주입 + 전역 nextSlideIdx / slideUid 보정
          const entryAudioByLocalIdx = new Map();
          for (let localIdx = 0; localIdx < entry.slideCount; localIdx++) {
            const rawAud = audioMap[localIdx] || audioMap[String(localIdx)];
            if (!rawAud) continue;
            let audClone = JSON.parse(JSON.stringify(rawAud));
            if (needsAudioFilter) {
              audClone = this._applyExportFilterToAudioSyncData(audClone, {
                includeProblem: f.includeProblem,
                includeGraph: f.includeGraph,
                includeInk: f.includeInk
              });
            }
            if (audClone.sessionId) {
              audClone.sessionId = `${audClone.sessionId}_ref${entry.entryIdx}`;
            }
            if (Array.isArray(audClone.audioSegments)) {
              audClone.audioSegments.forEach(seg => {
                if (!seg) return;
                const localNext = (typeof seg.nextSlideIdx === 'number' && Number.isFinite(seg.nextSlideIdx))
                  ? seg.nextSlideIdx
                  : -1;
                if (localNext >= 0 && localNext < entry.slideCount && localNext !== localIdx) {
                  seg.nextSlideIdx = entry.globalStartIdx + localNext;
                  seg.nextSlideUid = entry.slideUids[localNext];
                } else {
                  seg.nextSlideIdx = null;
                  seg.nextSlideStartMs = 0;
                  delete seg.nextSlideUid;
                }
              });
            }
            entryAudioByLocalIdx.set(localIdx, audClone);
          }

          const totalLen = Array.isArray(master.playlistSlides) ? master.playlistSlides.length : 0;
          const runtimeKey = master._refRuntimeKey;
          const matchesMaster = (p) => Boolean(
            p && Array.isArray(p.playlistSlides) &&
            (!totalLen || p.playlistSlides.length === totalLen) &&
            (!runtimeKey || !p._refRuntimeKey || p._refRuntimeKey === runtimeKey)
          );
          const targetArrays = [];
          const pushUniqueArr = (arr) => {
            if (Array.isArray(arr) && !targetArrays.includes(arr)) targetArrays.push(arr);
          };
          if (Array.isArray(master.playlistSlides)) pushUniqueArr(master.playlistSlides);
          if (matchesMaster(pkg)) pushUniqueArr(pkg.playlistSlides);
          if (matchesMaster(this._viewerPkg)) pushUniqueArr(this._viewerPkg.playlistSlides);
          if (matchesMaster(this._initialSharedCloudPkg)) pushUniqueArr(this._initialSharedCloudPkg.playlistSlides);
          if (matchesMaster(this._originSharedViewerPkg)) pushUniqueArr(this._originSharedViewerPkg.playlistSlides);
          if (
            this.isLessonPlaylistActive &&
            Array.isArray(this.lessonPlaylistSlides) &&
            totalLen > 0 &&
            this.lessonPlaylistSlides.length === totalLen &&
            (
              this._isPureSharedViewerSession ||
              this.isStudentAudioVideoOnlyMode ||
              Boolean(this._viewerPkg && this._viewerPkg._isRefPlaylistPointer)
            )
          ) {
            pushUniqueArr(this.lessonPlaylistSlides);
          }

          entryAudioByLocalIdx.forEach((audObj, localIdx) => {
            const gIdx = entry.globalStartIdx + localIdx;
            const mutatedAudSlides = new WeakSet();
            let usedPrimaryAud = false;
            for (let aIdx = 0; aIdx < targetArrays.length; aIdx++) {
              const arr = targetArrays[aIdx];
              const slObj = arr[gIdx];
              if (!slObj || mutatedAudSlides.has(slObj)) continue;
              mutatedAudSlides.add(slObj);
              if (!usedPrimaryAud) {
                usedPrimaryAud = true;
                slObj.audioSyncData = audObj;
              } else {
                slObj.audioSyncData = this._fastCloneSlideValue(audObj);
              }
            }
          });

          targetArrays.forEach((arr) => {
            if (typeof this._extractAndQueueEmbeddedPdfFromSlidesSync === 'function') {
              const entrySlice = arr.slice(entry.globalStartIdx, entry.globalStartIdx + entry.slideCount);
              this._extractAndQueueEmbeddedPdfFromSlidesSync(entrySlice);
            }
          });

          if (typeof this._mountEmbeddedPdfFromSlidesIfPresent === 'function') {
            const entrySlice = master.playlistSlides.slice(entry.globalStartIdx, entry.globalStartIdx + entry.slideCount);
            await this._mountEmbeddedPdfFromSlidesIfPresent(entrySlice);
          }

          entry.audioHydrated = true;
          const allAudDone = master._refRuntimeEntries.every(e => e.audioHydrated);
          if (allAudDone) {
            [master, pkg, this._viewerPkg, this._initialSharedCloudPkg, this._originSharedViewerPkg].forEach(p => {
              if (p) {
                p._hasLazyAudio = false;
                p._lazyAudioLoaded = true;
              }
            });
          }
        } finally {
          master._refAudioPromises.delete(entry.entryIdx);
        }
      })();

      master._refAudioPromises.set(entry.entryIdx, audioTask);
      await audioTask;
      return pkg;
    }
  }.prototype);
  delete _desc.constructor;
  Object.defineProperties(GraphApp.prototype, _desc);
}
