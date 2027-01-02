/**
 * Graph Master Web - PDF Textbook Viewer, 2-Column Problem Crop & PDF Board Mode Engine (app-pdf.js)
 */
{
  const _desc = Object.getOwnPropertyDescriptors(class {
    // ==========================================================================
    // [📑 닥줌(DocZoom)형 PDF 교재 연속 세로 뷰어 & 2단 문제 박스 크롭 엔진]
    // ==========================================================================
    initPdfEngine() {
      if (window.pdfjsLib) {
        if (!window.pdfjsWorker) {
          window.pdfjsLib.GlobalWorkerOptions.workerSrc = 'lib/pdf.worker.min.js';
        }
      }

      const btnImport = document.getElementById('btnPdfImport');
      const fileInput = document.getElementById('pdfFileInput');
      const btnQuick = document.getElementById('btnQuickPdfCrop');
      const btnOpenAnother = document.getElementById('btnPdfOpenAnother');
      const btnReturnToBoard = document.getElementById('btnReturnToBoard');

      const prewarmDefaultCursorOnButtonHover = () => {
        if (this._isAudioReplayActive || this.isStudentAudioVideoOnlyMode) return;
        if (this.virtualStylusEl && !this.isAudioPlaying) {
          this.virtualStylusEl.style.display = 'none';
        }
        if (this.canvas) {
          this.canvas.classList.remove(
            'ink-cursor-pen',
            'ink-cursor-highlighter',
            'ink-cursor-eraser'
          );
          this.canvas.style.cursor = 'default';
        }
        this._needsInkCursorRefreshOnMove = true;
      };
      this._prewarmDefaultCursorOnButtonHover = prewarmDefaultCursorOnButtonHover;

      const restoreDefaultCursorForFilePicker = () => {
        if (this._uiPointerIds) this._uiPointerIds.clear();
        if (document.body) {
          document.body.classList.add('file-picker-open');
        }
        prewarmDefaultCursorOnButtonHover();
        // OS 파일 탐색기 창이 떠 있는 동안 뒤쪽 캔버스 애니메이션 루프 일시정지 (GPU/CPU 경합 방지)
        if (this.pulseAnimId) {
          cancelAnimationFrame(this.pulseAnimId);
          this.pulseAnimId = null;
        }
        if (this.intersectionAnimId) {
          cancelAnimationFrame(this.intersectionAnimId);
          this.intersectionAnimId = null;
        }
        if (this._mainLaserRafId) {
          cancelAnimationFrame(this._mainLaserRafId);
          this._mainLaserRafId = null;
        }
        if (document.body) {
          void document.body.offsetHeight;
        }
      };
      this._restoreDefaultCursorForFilePicker = restoreDefaultCursorForFilePicker;

      const finishWaitingForFilePicker = () => {
        this.isWaitingForFilePicker = false;
        if (this._uiPointerIds) this._uiPointerIds.clear();
        if (document.body) {
          document.body.classList.remove('file-picker-open');
        }
        // 파일창 닫힌 직후 마우스를 움직이기 전까지는 OS 기본 화살표 커서를 유지하고,
        // 캔버스 위로 마우스가 움직이는 즉시(pointermove) 가상 펜 커서로 자연스럽게 전환합니다.
        this._needsInkCursorRefreshOnMove = true;
        if (this.canvas) {
          this.canvas.classList.remove(
            'ink-cursor-pen',
            'ink-cursor-highlighter',
            'ink-cursor-eraser'
          );
          this.canvas.style.cursor = 'default';
        }
      };
      this._finishWaitingForFilePicker = finishWaitingForFilePicker;

      const triggerFileOpen = (preserveReplaceFlag = false) => {
        if (typeof this._blockActionDuringAudioRecording === 'function' && this._blockActionDuringAudioRecording('⚠️ 녹화 중에는 새 파일을 열 수 없습니다. 녹화를 종료한 뒤 열어 주세요.', { preserveRecentToast: true })) {
          this._isReplacingViaNextCrop = false;
          this._appendToCurrentSlideOnNextCrop = false;
          return;
        }
        if (fileInput) {
          if (!preserveReplaceFlag) {
            this._isReplacingViaNextCrop = false;
          }
          // 🌟 [대표님 기획]: 파일 선택창 열리며 전체화면 풀리는 현상 방어 + Windows 파일 열기 창 cursor:none 상속 증발 원천 차단
          this.wasFullscreenBeforeFile = document.body.classList.contains('fullscreen-mode') || Boolean(document.fullscreenElement);
          this.isWaitingForFilePicker = true;
          this._filePickerOpenedAt = performance.now();
          restoreDefaultCursorForFilePicker();
          if (typeof this._syncGraphlyFileInputAcceptForDevice === 'function') {
            this._syncGraphlyFileInputAcceptForDevice(fileInput, '.pdf,.png,.jpg,.jpeg,.webp,.graphly');
          }
          fileInput.value = '';
          fileInput.click();
        }
      };
      this.triggerLocalFileExplorer = triggerFileOpen;

      if (btnImport) {
        btnImport.addEventListener('pointerenter', prewarmDefaultCursorOnButtonHover);
        btnImport.addEventListener('pointerdown', prewarmDefaultCursorOnButtonHover);
        btnImport.onclick = () => {
          this.handleRailFileImportClick();
        };
      }

      if (btnQuick) {
        btnQuick.onclick = () => {
          this._isReplacingViaNextCrop = false;
          if (this.pdfDoc) {
            this.openPdfModal();
          } else {
            this.loadSamplePdf();
          }
        };
      }

      const btnSample = document.getElementById('btnPdfOpenSample');
      if (btnSample) {
        btnSample.onclick = () => this.loadSamplePdf();
      }

      const btnDropSample = document.getElementById('btnDropOpenSample');
      if (btnDropSample) {
        btnDropSample.onclick = () => {
          const overlay = document.getElementById('pdfDropOverlay');
          if (overlay) overlay.style.display = 'none';
          this.loadSamplePdf();
        };
      }

      if (btnOpenAnother) {
        btnOpenAnother.addEventListener('pointerenter', prewarmDefaultCursorOnButtonHover);
        btnOpenAnother.addEventListener('pointerdown', prewarmDefaultCursorOnButtonHover);
        btnOpenAnother.onclick = (e) => {
          if (e && e.stopPropagation) e.stopPropagation();
          // [다음 캡처] 클릭으로 PDF 모달이 열리는 순간 같은 좌표에 위치한 [다른 파일 열기]가 고스트 클릭/더블탭으로 눌리는 현상 원천 차단!
          if (this._lastPdfModalOpenAt && (performance.now() - this._lastPdfModalOpenAt < 650)) {
            return;
          }
          triggerFileOpen(Boolean(this._isReplacingViaNextCrop));
        };
      }
      if (btnReturnToBoard) btnReturnToBoard.onclick = () => this.finishPdfBatchCropOrClose();

      if (fileInput) {
        fileInput.addEventListener('cancel', () => {
          this._appendToCurrentSlideOnNextCrop = false;
          finishWaitingForFilePicker();
        });
        fileInput.onchange = async (e) => {
          finishWaitingForFilePicker();
          const rawFiles = e.target.files ? Array.from(e.target.files) : [];
          if (rawFiles.length === 0) {
            this._appendToCurrentSlideOnNextCrop = false;
            return;
          }

          const imageFiles = rawFiles.filter(f => (f.type && f.type.startsWith('image/')) || (f.name && /\.(png|jpe?g|webp|gif|bmp)$/i.test(f.name)));
          const graphlyFile = imageFiles.length === 0
            ? rawFiles.find(f => f && (typeof this._isGraphlyFileName === 'function'
              ? this._isGraphlyFileName(f.name)
              : (f.name && /\.graphly$/i.test(f.name.trim()))))
            : null;

          // 0) .graphly 전용 수업 파일: 미저장 편집 보호창에서 [취소] 시 열려 있던 모달(클라우드/PDF)이 닫히지 않도록 선(先) 처리
          if (graphlyFile) {
            const loadedPack = await this.importGraphlyDeckFile(graphlyFile);
            if (loadedPack) {
              this._activeLessonPdfDocUid = null;
              this._suppressStaleIdbPdfForImportedDeck = true;
            }
            if (loadedPack && this.wasFullscreenBeforeFile) {
              try {
                const fsEl = document.fullscreenElement || document.webkitFullscreenElement;
                if (!fsEl && document.documentElement.requestFullscreen) {
                  await document.documentElement.requestFullscreen({ navigationUI: 'hide' }).catch(() => { return document.documentElement.requestFullscreen(); });
                }
              } catch (err) { }
              this.syncFullscreenButtonUI(true);
            }
            return;
          }

          this._returnToShareModalAfterCloudSave = false;
          const modalCloud = document.getElementById('modalCloudHub');
          if (modalCloud) modalCloud.classList.remove('show');

          // 🌟 [대표님 기획]: 파일 선택 완료 즉시 전체화면 100% 복귀
          if (this.wasFullscreenBeforeFile) {
            try {
              const fsEl = document.fullscreenElement || document.webkitFullscreenElement;
              if (!fsEl && document.documentElement.requestFullscreen) {
                await document.documentElement.requestFullscreen({ navigationUI: 'hide' }).catch(() => { return document.documentElement.requestFullscreen(); });
              }
            } catch (err) { }
            this.syncFullscreenButtonUI(true);
          }

          // 1) 이미지 파일(1개 또는 N개 선택) 불러오기 -> 슬라이드당 1문제씩 펼쳐진 상태(▾)로 즉시 배치!
          if (imageFiles.length >= 1) {
            if (typeof this._preparePdfModalCloseBeforeImageImport === 'function') {
              this._preparePdfModalCloseBeforeImageImport();
            }
            await this.loadImagesOnePerSlide(imageFiles);
            return;
          }

          // 3) PDF 파일 불러오기
          const pdfFile = rawFiles.find(f => f.type === 'application/pdf' || (f.name && f.name.toLowerCase().endsWith('.pdf')));
          if (pdfFile) {
            if (this._pendingImportLessonMode) {
              this.setLessonTeachingMode(this._pendingImportLessonMode);
              this._pendingImportLessonMode = null;
            }
            this.loadPdfFromFile(pdfFile);
            return;
          }

          this.showToast('⚠️ PDF, 이미지 또는 Graphly 파일(.graphly)만 열 수 있습니다.');
        };
      }

      // 파일 선택창 취소 시에도 상태 보호 및 커서 복원
      window.addEventListener('focus', () => {
        if (this._uiPointerIds) this._uiPointerIds.clear();
        if (this.isWaitingForFilePicker && (performance.now() - (this._filePickerOpenedAt || 0) > 250)) {
          setTimeout(() => {
            if (this.isWaitingForFilePicker) {
              this._appendToCurrentSlideOnNextCrop = false;
            }
            finishWaitingForFilePicker();
            if (this.wasFullscreenBeforeFile && !document.fullscreenElement) {
              this.syncFullscreenButtonUI(true);
            }
          }, 120);
        }
      });

      // 모달 닫기 (연속 캡처로 추가된 슬라이드가 있으면 첫 추가 슬라이드로 복귀, 없으면 기존과 동일하게 닫기)
      const btnClose = document.getElementById('btnClosePdfModal');
      if (btnClose) {
        btnClose.onclick = () => {
          this.finishPdfBatchCropOrClose();
        };
      }

      // ✂️ 영역 캡처 온/오프 토글 스위치 (단건 즉시 이동 모드)
      const btnCropToggle = document.getElementById('btnPdfCropToggle');
      if (btnCropToggle) {
        btnCropToggle.onclick = () => this.handleSinglePdfCropButtonClick();
      }

      // 📑 연속 영역 캡처 컨트롤 (연속 캡처 토글 · 직전 취소 · 캔버스로 이동)
      const btnBatchCropToggle = document.getElementById('btnPdfBatchCropToggle');
      if (btnBatchCropToggle) {
        btnBatchCropToggle.onclick = () => this.handleBatchPdfCropButtonClick();
      }
      const btnBatchUndo = document.getElementById('btnPdfBatchUndo');
      if (btnBatchUndo) {
        btnBatchUndo.onclick = () => this.undoLastPdfBatchCrop();
      }
      const btnBatchGoBoard = document.getElementById('btnPdfBatchGoBoard');
      if (btnBatchGoBoard) {
        btnBatchGoBoard.onclick = () => this.finishPdfBatchCropOrClose();
      }

      // 📄 페이지 삽입 그룹 (빈칸: 현재 페이지 삽입 ⇄ 입력 시: N페이지 일괄 삽입)
      const inputRangeSpec = document.getElementById('inputPdfPageRangeSpec');
      if (inputRangeSpec) {
        inputRangeSpec.addEventListener('input', () => {
          this.syncPdfPageRangeInsertUI();
        });
        inputRangeSpec.addEventListener('focus', () => {
          if (this.isPdfCropModeActive) {
            this.togglePdfCropMode(false);
          }
          this.syncPdfPageRangeInsertUI();
        });
        inputRangeSpec.addEventListener('keydown', (e) => {
          if (e.key === 'Escape') {
            if (inputRangeSpec.value.trim()) {
              e.preventDefault();
              e.stopPropagation();
              inputRangeSpec.value = '';
              this.syncPdfPageRangeInsertUI();
              return;
            }
            return;
          }
          e.stopPropagation();
          if (e.key === 'Enter' && !e.isComposing) {
            e.preventDefault();
            this.handlePdfInsertPagesAction();
          }
        });
      }

      const btnOpenFullPage = document.getElementById('btnPdfOpenFullPage');
      if (btnOpenFullPage) {
        btnOpenFullPage.onclick = () => {
          this.handlePdfInsertPagesAction();
        };
      }

      // 📄 PDF 페이지 통째 칠판 모드 상단 미니 네비게이션 바
      const btnBoardPrev = document.getElementById('btnPdfBoardPrev');
      const btnBoardNext = document.getElementById('btnPdfBoardNext');
      const btnBoardInfo = document.getElementById('btnPdfBoardPageInfo');
      const btnBoardOpenModal = document.getElementById('btnPdfBoardOpenModal');
      const btnBoardDelCur = document.getElementById('btnPdfBoardDeleteCurrent');
      const btnBoardClose = document.getElementById('btnPdfBoardClose');
      const btnBoardClearAll = document.getElementById('btnPdfBoardClearAll');
      const btnBoardHideBar = document.getElementById('btnPdfBoardHideBar');
      this.bindRepeatableStepButton(btnBoardPrev, () => this.navigatePdfBoardPage(-1), { minIntervalMs: 105 });
      this.bindRepeatableStepButton(btnBoardNext, () => this.navigatePdfBoardPage(1), { minIntervalMs: 105 });
      if (btnBoardInfo) {
        btnBoardInfo.onclick = (e) => {
          e.stopPropagation();
          this.toggleSlideGridPopover();
        };
      }
      if (btnBoardOpenModal) btnBoardOpenModal.onclick = () => this.openPdfModal();
      if (btnBoardDelCur) {
        btnBoardDelCur.onclick = (e) => {
          e.stopPropagation();
          const curP = (this.pdfPageBoardData && this.pdfPageBoardData.pageNum) || 1;
          this.deletePdfPageSlide(curP);
        };
      }
      if (btnBoardClose) btnBoardClose.onclick = () => this.closePdfPageBoard();
      if (btnBoardClearAll) btnBoardClearAll.onclick = () => this.clearAllSlidesAndReset();
      if (btnBoardHideBar) btnBoardHideBar.onclick = () => this.toggleTopSlideBarHidden(true);

      // 페이지 네비게이션
      const btnPrev = document.getElementById('btnPdfPrevPage');
      const btnNext = document.getElementById('btnPdfNextPage');
      const inputPage = document.getElementById('inputPdfCurrentPage');

      this.bindRepeatableStepButton(btnPrev, () => this.scrollToPdfPage(this.pdfCurrentPage - 1), { minIntervalMs: 105 });
      this.bindRepeatableStepButton(btnNext, () => this.scrollToPdfPage(this.pdfCurrentPage + 1), { minIntervalMs: 105 });
      if (inputPage) {
        inputPage.onchange = () => {
          const p = parseInt(inputPage.value, 10);
          if (!isNaN(p)) this.scrollToPdfPage(p);
        };
        inputPage.onkeydown = (e) => {
          if (e.key === 'Enter') {
            const p = parseInt(inputPage.value, 10);
            if (!isNaN(p)) this.scrollToPdfPage(p);
          }
        };
      }

      // 줌 컨트롤
      const btnZoomIn = document.getElementById('btnPdfZoomIn');
      const btnZoomOut = document.getElementById('btnPdfZoomOut');
      const btnZoomFit = document.getElementById('btnPdfZoomFit');

      this.bindRepeatableStepButton(btnZoomIn, () => this.setPdfZoom(this.pdfZoom + 0.15), { minIntervalMs: 85 });
      this.bindRepeatableStepButton(btnZoomOut, () => this.setPdfZoom(Math.max(0.6, this.pdfZoom - 0.15)), { minIntervalMs: 85 });
      if (btnZoomFit) btnZoomFit.onclick = () => this.fitPdfWidth();

      // 뷰포트 스크롤 감지: 현재 화면 중앙에 있는 페이지 번호 실시간 계산 (passive: true로 브라우저 C++ 컴포지터 스레드 100% 직결)
      const viewport = document.getElementById('pdfViewport');
      if (viewport) {
        viewport.addEventListener('scroll', () => {
          this.onPdfViewportScroll();
        }, { passive: true });
      }

      // PDF 파일 드래그 앤 드롭
      const dropOverlay = document.getElementById('pdfDropOverlay');
      let dragCounter = 0;
      this._resetPdfDropOverlayState = () => {
        dragCounter = 0;
        if (dropOverlay) dropOverlay.style.display = 'none';
      };

      window.addEventListener('dragenter', (e) => {
        e.preventDefault();
        if (typeof this._isViewerOrReplayBlockingEdit === 'function' && this._isViewerOrReplayBlockingEdit()) return;
        const modalCloud = document.getElementById('modalCloudHub');
        if (modalCloud && modalCloud.classList.contains('show')) return;
        dragCounter++;
        if (dropOverlay) dropOverlay.style.display = 'flex';
      });

      window.addEventListener('dragleave', (e) => {
        e.preventDefault();
        dragCounter--;
        if (dragCounter <= 0 && dropOverlay) {
          dropOverlay.style.display = 'none';
          dragCounter = 0;
        }
      });

      window.addEventListener('dragover', (e) => {
        e.preventDefault();
      });

      window.addEventListener('drop', (e) => {
        e.preventDefault();
        dragCounter = 0;
        if (dropOverlay) dropOverlay.style.display = 'none';
        if (typeof this._isViewerOrReplayBlockingEdit === 'function' && this._isViewerOrReplayBlockingEdit()) return;
        const modalCloud = document.getElementById('modalCloudHub');
        if (modalCloud && modalCloud.classList.contains('show')) return;
        if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length > 0) {
          const droppedArr = Array.from(e.dataTransfer.files);
          const hasImage = droppedArr.some(f => f && ((f.type && f.type.startsWith('image/')) || (f.name && /\.(png|jpe?g|webp|gif|bmp)$/i.test(f.name))));
          const pdfFile = droppedArr.find(f => f && (f.type === 'application/pdf' || (f.name && f.name.toLowerCase().endsWith('.pdf'))));
          if (!hasImage && pdfFile) {
            if (typeof this._blockActionDuringAudioRecording === 'function' && this._blockActionDuringAudioRecording('⚠️ 녹화 중에는 새 파일을 열 수 없습니다. 녹화를 종료한 뒤 열어 주세요.')) {
              this._isReplacingViaNextCrop = false;
              return;
            }
            this._isReplacingViaNextCrop = false;
            this.loadPdfFromFile(pdfFile);
            return;
          }
          if (!pdfFile && !hasImage) {
            this.showToast('⚠️ PDF, 이미지 또는 Graphly 파일(.graphly)만 열 수 있습니다.');
          }
        }
      });

      // 크롭 드래그 인터랙션 & 문제 카드 초기화
      this.initPdfCropInteractions();
      this.initProblemCardInteractions();
      this.initGraphCardInteractions();
      this._preloadLastPdfFromIndexedDBOnBoot();
    }

    loadSamplePdf() {
      this.showToast('⏳ 2025 수능 수학 샘플 시험지를 여는 중입니다...');
      try {
        const b64 = 'JVBERi0xLjQKMSAwIG9iago8PCAvVHlwZSAvQ2F0YWxvZyAvUGFnZXMgMiAwIFIgPj4KZW5kb2JqCjIgMCBvYmoKPDwgL1R5cGUgL1BhZ2VzIC9LaWRzIFszIDAgUl0gL0NvdW50IDEgPj4KZW5kb2JqCjMgMCBvYmoKPDwgL1R5cGUgL1BhZ2UgL1BhcmVudCAyIDAgUiAvTWVkaWFCb3ggWzAgMCA1OTUgODQyXSAvQ29udGVudHMgNCAwIFIgL1Jlc291cmNlcyA8PCAvRm9udCA8PCAvRjEgNSAwIFIgL0YyIDYgMCBSID4+ID4+ID4+CmVuZG9iago0IDAgb2JqCjw8IC9MZW5ndGggMjA4OCA+PgpzdHJlYW0KCnEKMC45IDAuOSAwLjkgcmcKMC41IHcKMzAgODA1IDUzNSAwLjUgcmUgZgozMCAzNSA1MzUgMC41IHJlIGYKUQoKQlQKL0YxIDE1IFRmCjAuMSAwLjEgMC4xIHJnCjMwIDgxNSBUZAooMjAyNSBDb2xsZWdlIFNjaG9sYXN0aWMgQWJpbGl0eSBUZXN0IC0gTWF0aGVtYXRpY3MgKE1vY2sgRXhhbSkpIFRqCkVUCgpCVAovRjEgMTAgVGYKMC4zIDAuMyAwLjMgcmcKNTEwIDgxNSBUZAooUGFnZSAxIC8gMSkgVGoKRVQKCnEKMC44IDAuOCAwLjggcmcKMC41IHcKMjk3IDUwIDAuNSA3MzAgcmUgZgpRCgolIExlZnQgQ29sdW1uOiBQcm9ibGVtIDE0CkJUCi9GMiAxMyBUZgowIDAgMCByZwozNSA3NzAgVGQKKFtQcm9ibGVtIDE0XSBDdWJpYyBGdW5jdGlvbiAmIFJhdGlvIEd1aWRlKSBUagpFVAoKQlQKL0YxIDEwLjUgVGYKMC4xNSAwLjE1IDAuMTUgcmcKMzUgNzQ1IFRkCihMZXQgZih4KSA9IHheMyAtIDN4IGJlIGEgY3ViaWMgZnVuY3Rpb24uKSBUagpFVAoKQlQKL0YxIDEwLjUgVGYKMzUgNzI1IFRkCihGaW5kIHRoZSBsb2NhbCBtYXhpbXVtLCBsb2NhbCBtaW5pbXVtLCBhbmQgaW5mbGVjdGlvbiBwb2ludHMuKSBUagpFVAoKQlQKL0YxIDEwLjUgVGYKMzUgNzA1IFRkCihEZXRlcm1pbmUgdGhlIG51bWJlciBvZiByZWFsIHJvb3RzIG9mIGVxdWF0aW9uIGYoeCkgPSB0LikgVGoKRVQKCkJUCi9GMSAxMCBUZgowLjI1IDAuMjUgMC4yNSByZwozNSA2NzAgVGQKKCgxKSBMb2NhbCBtYXhpbXVtIGF0IHggPSAtMSwgeSA9IDIpIFRqCkVUCgpCVAovRjEgMTAgVGYKMzUgNjUwIFRkCigoMikgTG9jYWwgbWluaW11bSBhdCB4ID0gMSwgeSA9IC0yKSBUagpFVAoKQlQKL0YxIDEwIFRmCjM1IDYzMCBUZAooKDMpIFN5bW1ldHJ5IGNlbnRlciAoaW5mbGVjdGlvbikgYXQgKDAsIDApKSBUagpFVAoKQlQKL0YxIDEwIFRmCjM1IDYxMCBUZAooKDQpIDI6MSBhbmQgMTpzcXJ0KDMpIHJhdGlvIHByb3BlcnRpZXMgaG9sZCBzdHJpY3RseS4pIFRqCkVUCgolIFJpZ2h0IENvbHVtbjogUHJvYmxlbSAyMiAoS2lsbGVyKQpCVAovRjIgMTMgVGYKMCAwIDAgcmcKMzE1IDc3MCBUZAooW1Byb2JsZW0gMjJdIFF1YXJ0aWMgRnVuY3Rpb24gJiBTeW1tZXRyeSkgVGoKRVQKCkJUCi9GMSAxMC41IFRmCjAuMTUgMC4xNSAwLjE1IHJnCjMxNSA3NDUgVGQKKExldCBnKHgpID0geF40IC0gMnheMiBiZSBhIHN5bW1ldHJpYyBXLXNoYXBlIHF1YXJ0aWMuKSBUagpFVAoKQlQKL0YxIDEwLjUgVGYKMzE1IDcyNSBUZAooRGV0ZXJtaW5lIHRoZSB2YWx1ZXMgb2YgdCBmb3Igd2hpY2ggfGcoeCkgLSB0fCBpcykgVGoKRVQKCkJUCi9GMSAxMC41IFRmCjMxNSA3MDUgVGQKKGRpZmZlcmVudGlhYmxlIGZvciBhbGwgcmVhbCBudW1iZXJzIGV4Y2VwdCBhdCBleGFjdGx5IDIgcG9pbnRzLikgVGoKRVQKCkJUCi9GMSAxMCBUZgowLjI1IDAuMjUgMC4yNSByZwozMTUgNjcwIFRkCigoQSkgSGVpZ2h0IGRpZmZlcmVuY2U6IERlbHRhIHkgPSBhICogcF40KSBUagpFVAoKQlQKL0YxIDEwIFRmCjMxNSA2NTAgVGQKKChCKSAxOnNxcnQoMikgcmF0aW8gZ3VpZGUgYmV0d2VlbiBleHRyZW1hIGFuZCByb290cy4pIFRqCkVUCgpCVAovRjEgMTAgVGYKMzE1IDYzMCBUZAooKEMpIEhvcml6b250YWwgdGFuZ2VudCBzbmFwIGFuZCAzRCBoYW5kbGUgY29udHJvbHMuKSBUagpFVAoKJSBEZWNvcmF0aXZlIEJveCBmb3IgUHJvYmxlbSAxNApxCjAuOTYgMC45NyAwLjk5IHJnCjAuNSAwLjYgMC44IFJHCjEgdwozNSA0ODAgMjM1IDEwMCByZSBCClEKCkJUCi9GMiAxMSBUZgowLjEgMC4zIDAuNiByZwo0NSA1NjAgVGQKKFtIaW50IENhcmQ6IEdyYXBoIE1hc3RlciBDcm9wXSkgVGoKRVQKCkJUCi9GMSA5LjUgVGYKMC4yIDAuMiAwLjIgcmcKNDUgNTM1IFRkCihEcmFnIGEgYm94IGFyb3VuZCB0aGlzIHByb2JsZW0gY2FyZCB0byBjcm9wISkgVGoKRVQKCkJUCi9GMSA5LjUgVGYKNDUgNTE1IFRkCihJdCB3aWxsIGltbWVkaWF0ZWx5IHBpbiB0byB0aGUgdG9wLWxlZnQgYmxhY2tib2FyZC4pIFRqCkVUCgpCVAovRjEgOS41IFRmCjQ1IDQ5NSBUZAooMS1zZWNvbmQgY3JvcCAmIGluZmluaXRlIGJsYWNrYm9hcmQgcGVuIHRlYWNoaW5nISkgVGoKRVQKCmVuZHN0cmVhbQplbmRvYmoKNSAwIG9iago8PCAvVHlwZSAvRm9udCAvU3VidHlwZSAvVHlwZTEgL0Jhc2VGb250IC9IZWx2ZXRpY2EgPj4KZW5kb2JqCjYgMCBvYmoKPDwgL1R5cGUgL0ZvbnQgL1N1YnR5cGUgL1R5cGUxIC9CYXNlRm9udCAvSGVsdmV0aWNhLUJvbGQgPj4KZW5kb2JqCnhyZWYKMCA3CjAwMDAwMDAwMDAgNjU1MzUgZiAKMDAwMDAwMDAwOSAwMDAwMCBuIAowMDAwMDAwMDU4IDAwMDAwIG4gCjAwMDAwMDAxMTUgMDAwMDAgbiAKMDAwMDAwMDI1MSAwMDAwMCBuIAowMDAwMDAyMzkxIDAwMDAwIG4gCjAwMDAwMDI0NjEgMDAwMDAgbiAKdHJhaWxlcgo8PCAvU2l6ZSA3IC9Sb290IDEgMCBSID4+CnN0YXJ0eHJlZgoyNTM2CiUlRU9GCg==';
        const binaryStr = atob(b64);
        const len = binaryStr.length;
        const bytes = new Uint8Array(len);
        for (let i = 0; i < len; i++) {
          bytes[i] = binaryStr.charCodeAt(i);
        }
        return this.loadPdfFromArrayBuffer(bytes.buffer, '2025_수능_수학_모의고사.pdf');
      } catch (err) {
        console.error('샘플 PDF 파싱 실패:', err);
        const fileInput = document.getElementById('pdfFileInput');
        if (fileInput) fileInput.click();
        return Promise.reject(err);
      }
    }

    loadPdfFromFile(file) {
      if (!file) return;
      if (
        !this._isReplacingViaNextCrop &&
        !this._appendToCurrentSlideOnNextCrop &&
        !this.isLessonPlaylistActive &&
        (typeof this.hasAnyWorkspaceContent !== 'function' || !this.hasAnyWorkspaceContent())
      ) {
        if (typeof this._resetActiveShareSessionCache === 'function') {
          this._resetActiveShareSessionCache();
        }
        if (typeof this._invalidateShareModalLinkCache === 'function') {
          this._invalidateShareModalLinkCache();
        }
      }
      this.pdfFileName = file.name;
      const titleEl = document.getElementById('pdfFileName');
      if (titleEl) { titleEl.textContent = file.name; titleEl.title = file.name; }

      const reader = new FileReader();
      reader.onload = () => {
        this.loadPdfFromArrayBuffer(reader.result, file.name, { ownBuffer: true });
      };
      reader.readAsArrayBuffer(file);
    }

    _savePdfViewStateMeta() {
      try {
        const docUid = (this.pdfDoc && this.pdfDoc._graphlyDocUid)
          ? String(this.pdfDoc._graphlyDocUid)
          : (this._activeLessonPdfDocUid ? String(this._activeLessonPdfDocUid) : '');
        const meta = {
          pdfDocUid: docUid,
          fileName: this.pdfFileName || '교재.pdf',
          currentPage: this.pdfCurrentPage || 1,
          scrollTop: typeof this.savedPdfScrollTop === 'number' ? this.savedPdfScrollTop : 0,
          scrollLeft: typeof this.savedPdfScrollLeft === 'number' ? this.savedPdfScrollLeft : 0,
          zoom: typeof this.pdfZoom === 'number' ? this.pdfZoom : 1.75,
          savedAt: Date.now()
        };
        if (docUid) {
          if (!(this._pdfViewMetaByDocUid instanceof Map)) {
            this._pdfViewMetaByDocUid = new Map();
          }
          this._pdfViewMetaByDocUid.set(docUid, { ...meta });
        }
        localStorage.setItem('graphly_last_pdf_view_state_v1', JSON.stringify(meta));
      } catch (err) { }
    }

    _loadPdfViewStateMeta() {
      try {
        const raw = localStorage.getItem('graphly_last_pdf_view_state_v1');
        return raw ? JSON.parse(raw) : null;
      } catch (err) {
        return null;
      }
    }

    async _preloadLastPdfFromIndexedDBOnBoot() {
      try {
        if (typeof this._isSharedUrlViewActive === 'function' && this._isSharedUrlViewActive()) {
          return;
        }
        // 🛡️ [아이패드 Safari 부팅 메모리 보호]: 새로고침/초기 부팅 시에는 가벼운 뷰 메타데이터만 복원하고,
        // 수십~수백 MB 원본 PDF 바이트는 실제 이어 열기(resumeOrOpenCurrentPdf / appendNextPdfPageSlide) 시점에 온디맨드로 로드합니다.
        const meta = this._loadPdfViewStateMeta();
        if (meta) {
          if (meta.fileName && !this.pdfFileName) this.pdfFileName = meta.fileName;
          if (typeof meta.currentPage === 'number' && meta.currentPage >= 1) this.pdfCurrentPage = meta.currentPage;
          if (typeof meta.scrollTop === 'number') this.savedPdfScrollTop = meta.scrollTop;
          if (typeof meta.scrollLeft === 'number') this.savedPdfScrollLeft = meta.scrollLeft;
          if (typeof meta.zoom === 'number' && meta.zoom >= 0.5) this.pdfZoom = Math.min(5.0, meta.zoom);
        }
      } catch (err) { }
    }

    _saveLastPdfToIndexedDB(uint8Bytes, fileName) {
      this._savePdfViewStateMeta();
      const p = new Promise((resolve) => {
        try {
          if (!window.indexedDB || !uint8Bytes) return resolve(false);
          const req = window.indexedDB.open('graphly_pdf_cache_db', 1);
          req.onupgradeneeded = (e) => {
            const db = e.target.result;
            if (!db.objectStoreNames.contains('last_pdf')) {
              db.createObjectStore('last_pdf');
            }
          };
          req.onsuccess = (e) => {
            try {
              const db = e.target.result;
              const tx = db.transaction('last_pdf', 'readwrite');
              tx.objectStore('last_pdf').put({
                bytes: uint8Bytes,
                fileName: fileName || '교재.pdf',
                currentPage: this.pdfCurrentPage || 1,
                scrollTop: this.savedPdfScrollTop || 0,
                scrollLeft: this.savedPdfScrollLeft || 0,
                zoom: this.pdfZoom || 1.75,
                savedAt: Date.now()
              }, 'current');
              tx.oncomplete = () => resolve(true);
              tx.onerror = () => resolve(false);
            } catch (err) {
              resolve(false);
            }
          };
          req.onerror = () => resolve(false);
        } catch (err) {
          resolve(false);
        }
      });
      this._lastPdfIdbSavePromise = p;
      return p;
    }

    _loadLastPdfFromIndexedDB() {
      return new Promise((resolve) => {
        try {
          if (!window.indexedDB) return resolve(null);
          const req = window.indexedDB.open('graphly_pdf_cache_db', 1);
          req.onupgradeneeded = (e) => {
            const db = e.target.result;
            if (!db.objectStoreNames.contains('last_pdf')) {
              db.createObjectStore('last_pdf');
            }
          };
          req.onsuccess = (e) => {
            try {
              const db = e.target.result;
              const tx = db.transaction('last_pdf', 'readonly');
              const getReq = tx.objectStore('last_pdf').get('current');
              getReq.onsuccess = () => resolve(getReq.result || null);
              getReq.onerror = () => resolve(null);
            } catch (err) {
              resolve(null);
            }
          };
          req.onerror = () => resolve(null);
        } catch (err) {
          resolve(null);
        }
      });
    }

    _workspaceReferencesPdfDocUid(targetUid) {
      if (!targetUid) return false;
      if (this.pdfPageBoardData && this.pdfPageBoardData.pdfDocUid === targetUid) return true;
      if (this._suspendedPdfBoardState && this._suspendedPdfBoardState.pdfPageBoardData && this._suspendedPdfBoardState.pdfPageBoardData.pdfDocUid === targetUid) return true;
      if (this.problemCardData && this.problemCardData.pdfCropRef && this.problemCardData.pdfCropRef.pdfDocUid === targetUid) return true;
      if (Array.isArray(this.extraProblemCards) && this.extraProblemCards.some(c => {
        const ref = c && (c.pdfCropRef || (c.el && c.el._pdfCropRef));
        return Boolean(ref && ref.pdfDocUid === targetUid);
      })) {
        return true;
      }
      if (Array.isArray(this.inkStrokes) && this.inkStrokes.some(st => Boolean(st && st.isProblemStamp && st.graphStamp && st.graphStamp.pdfCropRef && st.graphStamp.pdfCropRef.pdfDocUid === targetUid))) {
        return true;
      }
      if (this.isLessonPlaylistActive && Array.isArray(this.lessonPlaylistSlides)) {
        return this.lessonPlaylistSlides.some(s => {
          if (!s) return false;
          const pbd = s.pdfPageBoardData || (s.suspendedPdfBoardState && s.suspendedPdfBoardState.pdfPageBoardData);
          if (pbd && pbd.pdfDocUid === targetUid) return true;
          let hit = false;
          this._forEachPdfCropRefInSlide(s, (ref) => {
            if (ref && ref.pdfDocUid === targetUid) hit = true;
          });
          return hit;
        });
      }
      return false;
    }

    _hasPdfSourceInActiveLesson() {
      if (this._activeLessonPdfDocUid && (this.pdfDoc || (this._cachedPdfBytes && this._cachedPdfBytes.byteLength > 0))) {
        return true;
      }
      const livePreferred = this._resolvePreferredRestoredPdfDocUid();
      if (livePreferred && livePreferred.docUid) {
        return true;
      }
      if (this._activeLoadedCloudLibraryMeta || this._suppressStaleIdbPdfForImportedDeck) {
        return false;
      }
      if (this.pdfPageBoardData || (this._suspendedPdfBoardState && this._suspendedPdfBoardState.pdfPageBoardData) || (this.problemCardData && this.problemCardData.pdfCropRef)) {
        return true;
      }
      if (Array.isArray(this.extraProblemCards) && this.extraProblemCards.some(c => c && (c.pdfCropRef || (c.el && c.el._pdfCropRef)))) {
        return true;
      }
      if (Array.isArray(this.inkStrokes) && this.inkStrokes.some(st => Boolean(st && st.isProblemStamp && st.graphStamp && st.graphStamp.pdfCropRef))) {
        return true;
      }
      if (this.isLessonPlaylistActive && Array.isArray(this.lessonPlaylistSlides)) {
        return this.lessonPlaylistSlides.some(s => {
          if (!s) return false;
          if (s.pdfPageBoardData || (s.suspendedPdfBoardState && s.suspendedPdfBoardState.pdfPageBoardData)) return true;
          let hasCrop = false;
          this._forEachPdfCropRefInSlide(s, (ref) => {
            if (ref && ref.pdfDocUid) hasCrop = true;
          });
          return hasCrop;
        });
      }
      return false;
    }

    _resolvePreferredRestoredPdfDocUid(slides = null, activeIdx = null) {
      const isLiveFullPdfUid = (uid) => Boolean(
        typeof uid === 'string' &&
        uid.startsWith('pdfdoc_') &&
        this._hasLivePdfSourceForBoard({ pdfDocUid: uid })
      );
      const extractFromSlide = (s) => {
        if (!s || typeof s !== 'object') return null;
        const pbd = s.pdfPageBoardData || (s.suspendedPdfBoardState && s.suspendedPdfBoardState.pdfPageBoardData);
        if (pbd && isLiveFullPdfUid(pbd.pdfDocUid)) {
          return { docUid: String(pbd.pdfDocUid), pageNum: Number(pbd.pdfSourcePageNum || pbd.pageNum) || 1 };
        }
        let found = null;
        this._forEachPdfCropRefInSlide(s, (ref) => {
          if (!found && ref && isLiveFullPdfUid(ref.pdfDocUid)) {
            found = { docUid: String(ref.pdfDocUid), pageNum: Number(ref.pageNum) || 1 };
          }
        });
        return found;
      };

      if (!Array.isArray(slides)) {
        const livePbd = this.pdfPageBoardData || (this._suspendedPdfBoardState && this._suspendedPdfBoardState.pdfPageBoardData);
        if (livePbd && isLiveFullPdfUid(livePbd.pdfDocUid)) {
          return { docUid: String(livePbd.pdfDocUid), pageNum: Number(livePbd.pdfSourcePageNum || livePbd.pageNum) || 1 };
        }
        if (this.problemCardData && this.problemCardData.pdfCropRef && isLiveFullPdfUid(this.problemCardData.pdfCropRef.pdfDocUid)) {
          return {
            docUid: String(this.problemCardData.pdfCropRef.pdfDocUid),
            pageNum: Number(this.problemCardData.pdfCropRef.pageNum || this.problemCardData.pageNum) || 1
          };
        }
        if (Array.isArray(this.extraProblemCards)) {
          for (let i = 0; i < this.extraProblemCards.length; i++) {
            const c = this.extraProblemCards[i];
            const ref = c && (c.pdfCropRef || (c.el && c.el._pdfCropRef));
            if (ref && isLiveFullPdfUid(ref.pdfDocUid)) {
              return { docUid: String(ref.pdfDocUid), pageNum: Number(ref.pageNum || c.pdfPageNum) || 1 };
            }
          }
        }
        if (Array.isArray(this.inkStrokes)) {
          for (let i = 0; i < this.inkStrokes.length; i++) {
            const st = this.inkStrokes[i];
            const ref = st && st.isProblemStamp && st.graphStamp && st.graphStamp.pdfCropRef;
            if (ref && isLiveFullPdfUid(ref.pdfDocUid)) {
              return { docUid: String(ref.pdfDocUid), pageNum: Number(ref.pageNum) || 1 };
            }
          }
        }
      }

      const effSlides = Array.isArray(slides)
        ? slides
        : ((this.isLessonPlaylistActive && Array.isArray(this.lessonPlaylistSlides)) ? this.lessonPlaylistSlides : []);
      if (!effSlides.length) return null;
      const startIdx = Math.max(0, Math.min(effSlides.length - 1, Number(activeIdx !== null ? activeIdx : this.lessonPlaylistIndex) || 0));
      for (let i = startIdx; i >= 0; i--) {
        const hit = extractFromSlide(effSlides[i]);
        if (hit) return hit;
      }
      for (let i = startIdx + 1; i < effSlides.length; i++) {
        const hit = extractFromSlide(effSlides[i]);
        if (hit) return hit;
      }
      return null;
    }

    async _attachRestoredLessonPdfDocByUid(docUid, opts = null) {
      const cleanUid = typeof docUid === 'string' ? docUid.trim() : '';
      if (!cleanUid || !cleanUid.startsWith('pdfdoc_')) return false;
      const pdf = await this._getOrWaitLivePdfDocForUid(cleanUid);
      if (!pdf || typeof pdf.getPage !== 'function') return false;

      pdf._graphlyDocUid = cleanUid;
      const rawBytes = (this._pdfBytesByDocUid && this._pdfBytesByDocUid.get(cleanUid)) || null;
      this._invalidatePdfBoardHiResTile(true);
      this.pdfDoc = pdf;
      this._activeLessonPdfDocUid = cleanUid;
      if (rawBytes && rawBytes.byteLength > 64) {
        this._cachedPdfBytes = rawBytes;
      }
      this._suppressStaleIdbPdfForImportedDeck = false;
      this.pdfTotalPages = pdf.numPages || 1;

      const memMeta = (this._pdfViewMetaByDocUid instanceof Map) ? this._pdfViewMetaByDocUid.get(cleanUid) : null;
      const lsMeta = this._loadPdfViewStateMeta();
      const matchedMeta = memMeta || ((lsMeta && (lsMeta.pdfDocUid === cleanUid || (!lsMeta.pdfDocUid && !(Number(lsMeta.currentPage) > this.pdfTotalPages)))) ? lsMeta : null);
      if (matchedMeta) {
        if (matchedMeta.fileName) this.pdfFileName = matchedMeta.fileName;
        this.pdfCurrentPage = Math.max(1, Math.min(this.pdfTotalPages, Number(matchedMeta.currentPage) || 1));
        this.savedPdfScrollTop = typeof matchedMeta.scrollTop === 'number' ? matchedMeta.scrollTop : 0;
        this.savedPdfScrollLeft = typeof matchedMeta.scrollLeft === 'number' ? matchedMeta.scrollLeft : 0;
        if (typeof matchedMeta.zoom === 'number' && matchedMeta.zoom >= 0.5) {
          this.pdfZoom = Math.min(5.0, matchedMeta.zoom);
        }
      } else {
        const hintPage = (opts && Number(opts.fallbackPageNum) >= 1) ? Number(opts.fallbackPageNum) : 1;
        this.pdfCurrentPage = Math.max(1, Math.min(this.pdfTotalPages, Math.floor(hintPage)));
        this.savedPdfScrollTop = 0;
        this.savedPdfScrollLeft = 0;
        if (!this.pdfFileName || (lsMeta && lsMeta.pdfDocUid && lsMeta.pdfDocUid !== cleanUid && this.pdfFileName === lsMeta.fileName)) {
          this.pdfFileName = '문서.pdf';
        }
      }
      if (!this.pdfFileName) this.pdfFileName = '문서.pdf';

      try {
        const firstPage = await pdf.getPage(1);
        const unscaledVp = firstPage.getViewport({ scale: 1.0 });
        this.pdfDefaultPageSize = { width: unscaledVp.width || 595, height: unscaledVp.height || 842 };
        if (typeof this.pdfZoom !== 'number' || this.pdfZoom < 0.5) {
          const availW = (typeof window !== 'undefined' && window.innerWidth > 200) ? (window.innerWidth * 0.90) : 1100;
          const autoZoom = Math.max(1.5, Math.min(2.4, (availW * 0.86) / (unscaledVp.width || 600)));
          this.pdfZoom = Math.round(autoZoom * 20) / 20;
        }
      } catch (_) {
        this.pdfDefaultPageSize = { width: 595, height: 842 };
        if (typeof this.pdfZoom !== 'number' || this.pdfZoom < 0.5) this.pdfZoom = 1.75;
      }

      if (typeof document !== 'undefined') {
        const totalEl = document.getElementById('lblPdfTotalPages');
        if (totalEl) totalEl.textContent = this.pdfTotalPages;
        const titleEl = document.getElementById('pdfFileName');
        if (titleEl) {
          titleEl.textContent = this.pdfFileName;
          titleEl.title = this.pdfFileName;
        }
        const lblZoom = document.getElementById('lblPdfZoom');
        if (lblZoom) lblZoom.textContent = `${Math.round((this.pdfZoom || 1.75) * 100)}%`;
      }
      if (typeof this.syncPdfPageRangeInsertUI === 'function') this.syncPdfPageRangeInsertUI();
      if (typeof this.syncLessonPlaylistNavBarUI === 'function') this.syncLessonPlaylistNavBarUI();
      return true;
    }

    handleRailFileImportClick() {
      this._hideLockedFileImportHint();
      if (typeof this.closeRailResetPopover === 'function') {
        this.closeRailResetPopover();
      }
      if (this._isAddSlideMenuOpen || this._isSlideGridOpen) {
        this._isAddSlideMenuOpen = false;
        this._isSlideGridOpen = false;
        this._isSlideSelectDeleteMode = false;
        this._selectedSlideDeleteIndices = new Set();
        if (typeof this.syncPdfBoardNavBarUI === 'function') this.syncPdfBoardNavBarUI();
        if (typeof this.syncLessonPlaylistNavBarUI === 'function') this.syncLessonPlaylistNavBarUI();
      }

      if (this.lessonTeachingMode === 'crop' || this.lessonTeachingMode === 'page') {
        const autoNextSlide = this.hasAnyWorkspaceContent();
        this.resumeOrOpenCurrentPdf(autoNextSlide, { startInPanMode: true });
        return;
      }

      this._isReplacingViaNextCrop = false;
      if (this.triggerLocalFileExplorer) {
        this.triggerLocalFileExplorer(false);
      }
    }

    async resumeOrOpenCurrentPdf(isNextCaptureSlide = false, options = null) {
      if (isNextCaptureSlide && typeof this.canAddMoreSlidesWithQuota === 'function' && !this.canAddMoreSlidesWithQuota(1)) {
        this._isReplacingViaNextCrop = false;
        return false;
      }
      this._isReplacingViaNextCrop = Boolean(isNextCaptureSlide);
      const preferredRestoredPdf = this._resolvePreferredRestoredPdfDocUid();
      if (
        preferredRestoredPdf &&
        preferredRestoredPdf.docUid &&
        (!this.pdfDoc || this.pdfDoc._graphlyDocUid !== preferredRestoredPdf.docUid || this._activeLessonPdfDocUid !== preferredRestoredPdf.docUid)
      ) {
        await this._attachRestoredLessonPdfDocByUid(preferredRestoredPdf.docUid, { fallbackPageNum: preferredRestoredPdf.pageNum });
      }
      if (!this._activeLessonPdfDocUid && this.pdfDoc && this.pdfDoc._graphlyDocUid && this._workspaceReferencesPdfDocUid(this.pdfDoc._graphlyDocUid)) {
        this._activeLessonPdfDocUid = this.pdfDoc._graphlyDocUid;
        this._suppressStaleIdbPdfForImportedDeck = false;
      }
      // 순수 이미지 카드 전용 세션이거나 클라우드 보관함 노트를 새로 열어 현재 세션 PDF가 없는 경우 과거 캐시 PDF 대신 곧바로 파일 탐색기 오픈
      if ((this.lessonTeachingMode === 'crop' || this.lessonTeachingMode === 'page') && !this._hasPdfSourceInActiveLesson()) {
        if (this.triggerLocalFileExplorer) {
          this.triggerLocalFileExplorer(Boolean(isNextCaptureSlide));
        }
        return false;
      }
      // 🌟 [대표님 핵심 지침]: 어디서든 PDF를 열면 먼저 캡처할 문제 위치로 화면을 이동시켜야 하므로 무조건 [✋ 이동] 모드가 기본 우선!
      const autoCrop = Boolean(options && options.startInCropMode);
      if (this.pdfDoc && this._activeLessonPdfDocUid) {
        this._isReplacingViaNextCrop = Boolean(isNextCaptureSlide);
        this.openPdfModal(false, autoCrop);
        return true;
      }
      if (this._lastPdfIdbSavePromise) {
        try { await this._lastPdfIdbSavePromise; } catch (e) { }
      }
      const meta = this._loadPdfViewStateMeta();
      if (meta) {
        if (typeof meta.currentPage === 'number' && meta.currentPage >= 1) this.pdfCurrentPage = meta.currentPage;
        if (typeof meta.scrollTop === 'number') this.savedPdfScrollTop = meta.scrollTop;
        if (typeof meta.scrollLeft === 'number') this.savedPdfScrollLeft = meta.scrollLeft;
        if (typeof meta.zoom === 'number' && meta.zoom >= 0.5) this.pdfZoom = Math.min(5.0, meta.zoom);
      } else if (this.problemCardData && typeof this.problemCardData.pageNum === 'number' && this.problemCardData.pageNum >= 1) {
        this.pdfCurrentPage = this.problemCardData.pageNum;
      }
      if (this._activeLessonPdfDocUid && this._cachedPdfBytes && this._cachedPdfBytes.byteLength > 0) {
        this._isReplacingViaNextCrop = Boolean(isNextCaptureSlide);
        await this.loadPdfFromArrayBuffer(this._cachedPdfBytes, this.pdfFileName || (meta && meta.fileName) || '문서.pdf', { preserveScroll: true, skipIdbSave: true });
        this._isReplacingViaNextCrop = Boolean(isNextCaptureSlide);
        this.togglePdfCropMode(autoCrop);
        return true;
      }
      const cachedRec = await this._loadLastPdfFromIndexedDB();
      if (cachedRec && cachedRec.bytes) {
        const rawBytes = cachedRec.bytes;
        const normBytes = rawBytes instanceof Uint8Array
          ? rawBytes
          : (rawBytes instanceof ArrayBuffer ? new Uint8Array(rawBytes) : (rawBytes && rawBytes.buffer ? new Uint8Array(rawBytes.buffer) : null));
        if (normBytes && normBytes.byteLength > 0) {
          if (!meta) {
            if (typeof cachedRec.currentPage === 'number' && cachedRec.currentPage >= 1) this.pdfCurrentPage = cachedRec.currentPage;
            if (typeof cachedRec.scrollTop === 'number') this.savedPdfScrollTop = cachedRec.scrollTop;
            if (typeof cachedRec.scrollLeft === 'number') this.savedPdfScrollLeft = cachedRec.scrollLeft;
            if (typeof cachedRec.zoom === 'number' && cachedRec.zoom >= 0.5) this.pdfZoom = Math.min(5.0, cachedRec.zoom);
          }
          this._isReplacingViaNextCrop = Boolean(isNextCaptureSlide);
          await this.loadPdfFromArrayBuffer(normBytes, cachedRec.fileName || '문서.pdf', { preserveScroll: true, skipIdbSave: true });
          this._isReplacingViaNextCrop = Boolean(isNextCaptureSlide);
          this.togglePdfCropMode(autoCrop);
          return true;
        }
      }
      if (this.triggerLocalFileExplorer) {
        this._isReplacingViaNextCrop = Boolean(isNextCaptureSlide);
        this.triggerLocalFileExplorer(Boolean(isNextCaptureSlide));
      }
      return false;
    }

    loadPdfFromArrayBuffer(arrayBuffer, fileName = '문서.pdf', options = null) {
      if (!window.pdfjsLib) {
        this.showToast('⚠️ PDF.js 라이브러리를 불러오지 못했습니다.');
        return Promise.reject(new Error('PDF.js not loaded'));
      }

      // PDF.js Worker가 ArrayBuffer를 transfer(detach)해도 원본이 손실되지 않도록 안전 복제본 보관
      // (FileReader.result 등 일회성 소유 버퍼 ownBuffer=true 전달 시 불필요한 2중 slice 복제 생략)
      const srcView = arrayBuffer instanceof Uint8Array ? arrayBuffer : new Uint8Array(arrayBuffer);
      const clonedBytes = (options && options.ownBuffer === true) ? srcView : srcView.slice();
      this._cachedPdfBytes = clonedBytes;
      this.pdfFileName = fileName;
      const preserveScroll = Boolean(options && options.preserveScroll);
      if (!preserveScroll) {
        this.pdfCurrentPage = 1;
        this.savedPdfScrollTop = 0;
        this.savedPdfScrollLeft = 0;
      }
      if (!(options && options.skipIdbSave)) {
        this._pendingPdfIdbSavePayload = { bytes: clonedBytes, fileName };
        if (this._deferredIdbSaveTimer) clearTimeout(this._deferredIdbSaveTimer);
        this._deferredIdbSaveTimer = setTimeout(() => {
          this._deferredIdbSaveTimer = null;
          this._flushPendingPdfIdbSaveIfIdle(false);
        }, 8000);
      } else {
        this._pendingPdfIdbSavePayload = null;
      }

      this.showToast('⏳ PDF 문서를 불러오는 중입니다...');
      const { cMapUrl, standardFontDataUrl } = this._getPdfJsFontResourceUrls();
      const loadingTask = window.pdfjsLib.getDocument({
        data: clonedBytes.slice(),
        cMapUrl,
        cMapPacked: true,
        standardFontDataUrl
      });

      return loadingTask.promise.then(async pdf => {
        if (pdf && !pdf._graphlyDocUid) {
          const explicitUid = (options && typeof options.explicitDocUid === 'string' && options.explicitDocUid.trim())
            ? options.explicitDocUid.trim()
            : '';
          pdf._graphlyDocUid = explicitUid || `pdfdoc_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
        }
        this._invalidatePdfBoardHiResTile(true);
        this.pdfDoc = pdf;
        this._activeLessonPdfDocUid = (pdf && pdf._graphlyDocUid) || 'active_pdf';
        if (pdf && pdf._graphlyDocUid) {
          this._registerPdfBytesForDocUid(pdf._graphlyDocUid, clonedBytes, pdf);
        }
        this._suppressStaleIdbPdfForImportedDeck = false;
        this.pdfTotalPages = pdf.numPages;
        if (!preserveScroll) {
          this.pdfCurrentPage = 1;
          this.savedPdfScrollTop = 0;
          this.savedPdfScrollLeft = 0;
        } else {
          this.pdfCurrentPage = Math.max(1, Math.min(pdf.numPages, this.pdfCurrentPage || 1));
        }

        const totalEl = document.getElementById('lblPdfTotalPages');
        if (totalEl) totalEl.textContent = pdf.numPages;
        this.syncPdfPageRangeInsertUI();

        const titleEl = document.getElementById('pdfFileName');
        if (titleEl) { titleEl.textContent = fileName; titleEl.title = fileName; }

        // 처음 열 때도 무조건 [✋ 이동] 모드로 먼저 열려 원하는 문제 위치로 자유롭게 이동한 뒤 [✂️ 영역 캡처]를 누를 수 있도록 통일!
        this.openPdfModal(true, false);
        try {
          const firstPage = await pdf.getPage(1);
          const unscaledVp = firstPage.getViewport({ scale: 1.0 });
          this.pdfDefaultPageSize = { width: unscaledVp.width || 595, height: unscaledVp.height || 842 };
          if (!preserveScroll || typeof this.pdfZoom !== 'number' || this.pdfZoom < 0.5) {
            const viewportEl = document.getElementById('pdfViewport');
            const availW = (viewportEl && viewportEl.clientWidth > 200) ? (viewportEl.clientWidth - 64) : (window.innerWidth * 0.90);
            const autoZoom = Math.max(1.5, Math.min(2.4, (availW * 0.86) / (unscaledVp.width || 600)));
            this.pdfZoom = Math.round(autoZoom * 20) / 20;
          }
        } catch (e) {
          this.pdfDefaultPageSize = { width: 595, height: 842 };
          if (!preserveScroll || typeof this.pdfZoom !== 'number') this.pdfZoom = 1.75;
        }
        const lbl = document.getElementById('lblPdfZoom');
        if (lbl) lbl.textContent = `${Math.round(this.pdfZoom * 100)}%`;

        this.renderAllPdfPages(true);
        if (preserveScroll) {
          const viewport = document.getElementById('pdfViewport');
          if (viewport) {
            if (typeof this.savedPdfScrollTop === 'number' && this.savedPdfScrollTop > 0) {
              const targetTop = this.savedPdfScrollTop;
              const targetLeft = typeof this.savedPdfScrollLeft === 'number' ? this.savedPdfScrollLeft : 0;
              viewport.scrollTop = targetTop;
              viewport.scrollLeft = targetLeft;
              requestAnimationFrame(() => {
                viewport.scrollTop = targetTop;
                viewport.scrollLeft = targetLeft;
              });
            } else if (this.pdfCurrentPage > 1) {
              this.scrollToPdfPage(this.pdfCurrentPage);
            }
          }
        }
        this._savePdfViewStateMeta();
        this.syncPdfModalModeUI();
        this.syncLessonPlaylistNavBarUI();
        this.showToast(`📑 ${fileName} (총 ${pdf.numPages}페이지) 로드 완료! 상단에서 [✂️ 영역 캡처] 또는 [📄 현재 페이지 삽입]을 선택하세요.`);
        return pdf;
      }).catch(err => {
        console.error('PDF 로드 실패:', err);
        const errMsg = String((err && err.message) || '');
        if ((err && err.name === 'PasswordException') || /password/i.test(errMsg)) {
          this.showToast('🔒 암호가 설정된 PDF 파일은 지원하지 않습니다. 암호를 해제한 뒤 열어주세요.');
        } else {
          this.showToast('❌ PDF 파일을 파싱하는 데 실패했습니다: ' + errMsg);
        }
        throw err;
      });
    }

    _getPdfJsFontResourceUrls() {
      const isFileProtocol = typeof window !== 'undefined' && window.location && window.location.protocol === 'file:';
      const pdfLibScriptEl = (!isFileProtocol && typeof document !== 'undefined')
        ? document.querySelector('script[src*="lib/pdf.min.js"]')
        : null;
      const pdfLibBaseHref = (pdfLibScriptEl && pdfLibScriptEl.src)
        ? pdfLibScriptEl.src
        : ((typeof window !== 'undefined' && window.location) ? new URL('lib/', window.location.href).href : 'lib/');
      const cMapUrl = isFileProtocol
        ? 'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/cmaps/'
        : new URL('cmaps/', pdfLibBaseHref).href;
      const standardFontDataUrl = isFileProtocol
        ? 'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/standard_fonts/'
        : new URL('standard_fonts/', pdfLibBaseHref).href;
      if (!isFileProtocol && typeof window !== 'undefined' && window.pdfjsLib && window.pdfjsLib.GlobalWorkerOptions && !window.pdfjsLib.GlobalWorkerOptions.workerSrc) {
        try {
          window.pdfjsLib.GlobalWorkerOptions.workerSrc = new URL('pdf.worker.min.js', pdfLibBaseHref).href;
        } catch (_) { }
      }
      return { isFileProtocol, pdfLibBaseHref, cMapUrl, standardFontDataUrl };
    }

    _uint8ArrayToBase64Fast(bytes) {
      if (!bytes || !bytes.length) return '';
      const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
      const CHUNK = 0x8000;
      const parts = [];
      for (let i = 0; i < u8.length; i += CHUNK) {
        parts.push(String.fromCharCode.apply(null, u8.subarray(i, i + CHUNK)));
      }
      return btoa(parts.join(''));
    }

    _base64ToUint8ArrayFast(b64) {
      if (!b64 || typeof b64 !== 'string') return null;
      const commaIdx = b64.indexOf(',');
      const clean = commaIdx >= 0 ? b64.slice(commaIdx + 1).trim() : b64.trim();
      if (!clean) return null;
      const bin = atob(clean);
      const len = bin.length;
      const u8 = new Uint8Array(len);
      for (let i = 0; i < len; i++) {
        u8[i] = bin.charCodeAt(i);
      }
      return u8;
    }

    _normalizePdfCropRef(ref) {
      if (!ref || typeof ref !== 'object' || !ref.pdfDocUid) return null;
      const nc = ref.normCrop;
      if (!nc || typeof nc !== 'object') return null;
      const nx = Math.max(0, Math.min(1, Number(nc.nx) || 0));
      const ny = Math.max(0, Math.min(1, Number(nc.ny) || 0));
      const nw = Math.max(0.001, Math.min(1 - nx, Number(nc.nw) || 0));
      const nh = Math.max(0.001, Math.min(1 - ny, Number(nc.nh) || 0));
      if (!(nw > 0 && nh > 0)) return null;
      const out = {
        pdfDocUid: String(ref.pdfDocUid),
        pageNum: Math.max(1, Math.floor(Number(ref.pageNum) || 1)),
        normCrop: {
          nx: +nx.toFixed(6),
          ny: +ny.toFixed(6),
          nw: +nw.toFixed(6),
          nh: +nh.toFixed(6)
        }
      };
      if (typeof ref.aspect === 'number' && ref.aspect > 0) {
        out.aspect = +ref.aspect.toFixed(5);
      }
      if (typeof ref._embeddedPdfBase64 === 'string' && ref._embeddedPdfBase64.length > 32) {
        out._embeddedPdfBase64 = ref._embeddedPdfBase64;
      }
      return out;
    }

    _forEachPdfCropRefInSlide(slide, visitor) {
      if (!slide || typeof slide !== 'object' || typeof visitor !== 'function') return;
      if (slide.primaryProblemCard && typeof slide.primaryProblemCard === 'object') {
        const pc = slide.primaryProblemCard;
        const ref = pc.pdfCropRef || (pc.problemCardData && pc.problemCardData.pdfCropRef);
        if (ref && ref.pdfDocUid) {
          visitor(ref, pc, 'primary');
        }
      }
      if (Array.isArray(slide.extraProblems)) {
        for (let i = 0; i < slide.extraProblems.length; i++) {
          const ep = slide.extraProblems[i];
          if (ep && ep.pdfCropRef && ep.pdfCropRef.pdfDocUid) {
            visitor(ep.pdfCropRef, ep, 'extra');
          }
        }
      }
      const isStrHist = Boolean(slide.historyJson && typeof slide.historyJson === 'string');
      const hObj = isStrHist
        ? (() => { try { return JSON.parse(slide.historyJson); } catch (_) { return null; } })()
        : slide.historyJson;
      if (hObj && Array.isArray(hObj.inkStrokes)) {
        let touchedStrHist = false;
        for (let i = 0; i < hObj.inkStrokes.length; i++) {
          const st = hObj.inkStrokes[i];
          if (st && st.isProblemStamp && st.graphStamp && st.graphStamp.pdfCropRef && st.graphStamp.pdfCropRef.pdfDocUid) {
            visitor(st.graphStamp.pdfCropRef, st.graphStamp, 'stamp');
            touchedStrHist = true;
          }
        }
        if (isStrHist && touchedStrHist) {
          slide.historyJson = JSON.stringify(hObj);
        }
      }
      if (slide.audioSyncData && typeof slide.audioSyncData === 'object') {
        const pool = slide.audioSyncData.cardAssetPool;
        if (pool && typeof pool === 'object') {
          Object.values(pool).forEach((item) => {
            if (item && item.pdfCropRef && item.pdfCropRef.pdfDocUid) {
              visitor(item.pdfCropRef, item, 'audioPool');
            }
          });
        }
        if (Array.isArray(slide.audioSyncData.strokes)) {
          for (let i = 0; i < slide.audioSyncData.strokes.length; i++) {
            const st = slide.audioSyncData.strokes[i];
            if (st && st.isProblemStamp && st.graphStamp && st.graphStamp.pdfCropRef && st.graphStamp.pdfCropRef.pdfDocUid) {
              visitor(st.graphStamp.pdfCropRef, st.graphStamp, 'audioStamp');
            }
          }
        }
        if (Array.isArray(slide.audioSyncData.erasedStrokes)) {
          for (let i = 0; i < slide.audioSyncData.erasedStrokes.length; i++) {
            const st = slide.audioSyncData.erasedStrokes[i];
            if (st && st.isProblemStamp && st.graphStamp && st.graphStamp.pdfCropRef && st.graphStamp.pdfCropRef.pdfDocUid) {
              visitor(st.graphStamp.pdfCropRef, st.graphStamp, 'audioErasedStamp');
            }
          }
        }
      }
    }

    _getCropRefCacheKey(ref) {
      const norm = this._normalizePdfCropRef(ref);
      if (!norm) return '';
      const nc = norm.normCrop;
      return `${norm.pdfDocUid}|${norm.pageNum}|${nc.nx},${nc.ny},${nc.nw},${nc.nh}`;
    }

    _registerLiveCropBlobUrl(url) {
      if (!url || typeof url !== 'string' || !url.startsWith('blob:')) return;
      if (!this._liveCropBlobUrlSet) this._liveCropBlobUrlSet = new Set();
      this._liveCropBlobUrlSet.add(url);
    }

    _isLiveCropBlobUrl(url) {
      if (!url || typeof url !== 'string') return false;
      if (!url.startsWith('blob:')) return true;
      return Boolean(this._liveCropBlobUrlSet && this._liveCropBlobUrlSet.has(url));
    }

    _collectReferencedCropBlobUrls() {
      const keep = new Set();
      const addIfBlob = (u) => {
        if (typeof u === 'string' && u.startsWith('blob:')) keep.add(u);
      };
      const addFromJsonStr = (str) => {
        if (typeof str !== 'string' || str.indexOf('blob:') === -1) return;
        const re = /blob:[^\s"'\\<>]+/g;
        let m;
        while ((m = re.exec(str)) !== null) {
          if (m[0]) keep.add(m[0]);
        }
      };
      const scanStrokes = (arr) => {
        if (!Array.isArray(arr)) return;
        for (let i = 0; i < arr.length; i++) {
          const raw = arr[i];
          const st = (raw && raw.stroke) ? raw.stroke : raw;
          if (!st) continue;
          if (st.graphStamp && st.graphStamp.dataUrl) addIfBlob(st.graphStamp.dataUrl);
          if (st._stampCache && st._stampCache.imgUrl) addIfBlob(st._stampCache.imgUrl);
        }
      };
      const scanAudioObj = (aud) => {
        if (!aud || typeof aud !== 'object') return;
        if (aud.cardAssetPool && typeof aud.cardAssetPool === 'object') {
          Object.values(aud.cardAssetPool).forEach((it) => {
            if (it && it.dataUrl) addIfBlob(it.dataUrl);
          });
        }
        scanStrokes(aud.strokes);
        scanStrokes(aud.erasedStrokes);
      };
      const visitedSlides = new Set();
      const visitedStacks = new Set();
      const scanSlides = (slides) => {
        if (!Array.isArray(slides) || visitedSlides.has(slides)) return;
        visitedSlides.add(slides);
        for (let i = 0; i < slides.length; i++) {
          const s = slides[i];
          if (!s) continue;
          if (s.primaryProblemCard) {
            addIfBlob(s.primaryProblemCard.imgSrc);
            if (s.primaryProblemCard.problemCardData) addIfBlob(s.primaryProblemCard.problemCardData.imgUrl);
          }
          if (Array.isArray(s.extraProblems)) {
            for (let j = 0; j < s.extraProblems.length; j++) {
              if (s.extraProblems[j]) addIfBlob(s.extraProblems[j].dataUrl);
            }
          }
          if (typeof s.historyJson === 'string') addFromJsonStr(s.historyJson);
          else if (s.historyJson && typeof s.historyJson === 'object') scanStrokes(s.historyJson.inkStrokes);
          scanAudioObj(s.audioSyncData);
          if (Array.isArray(s._runtimeUndoStack)) scanStack(s._runtimeUndoStack);
          if (Array.isArray(s._runtimeRedoStack)) scanStack(s._runtimeRedoStack);
        }
      };
      const scanWorkspaceSnap = (ws) => {
        if (!ws || typeof ws !== 'object') return;
        if (ws.primaryProblemCard) {
          addIfBlob(ws.primaryProblemCard.imgSrc);
          if (ws.primaryProblemCard.problemCardData) addIfBlob(ws.primaryProblemCard.problemCardData.imgUrl);
        }
        if (ws.problemCardData) addIfBlob(ws.problemCardData.imgUrl);
        if (Array.isArray(ws.extraProblemCards)) {
          for (let j = 0; j < ws.extraProblemCards.length; j++) {
            const ep = ws.extraProblemCards[j];
            if (!ep) continue;
            addIfBlob(ep.dataUrl || ep.imgSrc);
            const epImgEl = (ep.el && typeof ep.el.querySelector === 'function')
              ? ep.el.querySelector('.problem-card-img')
              : null;
            if (epImgEl) addIfBlob(epImgEl.getAttribute('src') || epImgEl.src);
          }
        }
        if (typeof ws.historyJson === 'string') addFromJsonStr(ws.historyJson);
        else if (ws.historyJson && typeof ws.historyJson === 'object') scanStrokes(ws.historyJson.inkStrokes);
        if (Array.isArray(ws.stampCaches)) {
          for (let j = 0; j < ws.stampCaches.length; j++) {
            const sc = ws.stampCaches[j];
            if (!sc) continue;
            addIfBlob(sc.dataUrl);
            if (sc.cache && sc.cache.imgUrl) addIfBlob(sc.cache.imgUrl);
          }
        }
        scanStrokes(ws.inkStrokes);
        scanAudioObj(ws.savedAudioSyncData);
        if (Array.isArray(ws.lessonPlaylistSlides)) scanSlides(ws.lessonPlaylistSlides);
        if (ws.sharedDerivedState && ws.sharedDerivedState.originViewerPkg && Array.isArray(ws.sharedDerivedState.originViewerPkg.playlistSlides)) {
          scanSlides(ws.sharedDerivedState.originViewerPkg.playlistSlides);
        }
      };
      const scanStack = (stack) => {
        if (!Array.isArray(stack) || visitedStacks.has(stack)) return;
        visitedStacks.add(stack);
        for (let i = 0; i < stack.length; i++) {
          const entry = stack[i];
          if (!entry) continue;
          if (typeof entry === 'string') {
            addFromJsonStr(entry);
            continue;
          }
          if (typeof entry !== 'object') continue;
          if (entry.stroke) scanStrokes([entry.stroke]);
          if (Array.isArray(entry.batches)) {
            for (let b = 0; b < entry.batches.length; b++) {
              if (Array.isArray(entry.batches[b])) scanStrokes(entry.batches[b]);
            }
          }
          if (Array.isArray(entry.items)) scanStrokes(entry.items);
          if (Array.isArray(entry.removed)) scanStrokes(entry.removed);
          if (entry.stampedStroke) scanStrokes([entry.stampedStroke]);
          if (entry.type === 'workspace_snapshot' && entry.snapshot && typeof entry.snapshot === 'object') {
            scanWorkspaceSnap(entry.snapshot);
          }
        }
      };

      if (this._cropBlobUrlCache instanceof Map) {
        for (const val of this._cropBlobUrlCache.values()) {
          if (val && val.blobUrl) addIfBlob(val.blobUrl);
        }
      }
      if (this.problemCardData) addIfBlob(this.problemCardData.imgUrl);
      if (typeof document !== 'undefined') {
        const pImg = document.getElementById('problemCardImg');
        if (pImg) addIfBlob(pImg.getAttribute('src') || pImg.src);
      }
      if (Array.isArray(this.extraProblemCards)) {
        for (let i = 0; i < this.extraProblemCards.length; i++) {
          const c = this.extraProblemCards[i];
          if (!c || !c.el) continue;
          const imgEl = c.el.querySelector('.problem-card-img');
          if (imgEl) addIfBlob(imgEl.getAttribute('src') || imgEl.src);
        }
      }
      scanStrokes(this.inkStrokes);
      scanAudioObj(this.audioSyncData);
      if (this._replayLiveCardsBackup) {
        const bk = this._replayLiveCardsBackup;
        if (bk.primaryProb) {
          addIfBlob(bk.primaryProb.imgSrc);
          if (bk.primaryProb.problemCardData) addIfBlob(bk.primaryProb.problemCardData.imgUrl);
        }
        if (bk.byUid && typeof bk.byUid === 'object') {
          Object.values(bk.byUid).forEach((v) => { if (v) addIfBlob(v.dataUrl); });
        }
        if (Array.isArray(bk.extraProbs)) {
          bk.extraProbs.forEach((ep) => { if (ep) addIfBlob(ep.dataUrl); });
        }
      }
      scanSlides(this.lessonPlaylistSlides);
      if (this._viewerPkg && Array.isArray(this._viewerPkg.playlistSlides)) {
        scanSlides(this._viewerPkg.playlistSlides);
      }
      if (this._originSharedViewerPkg && Array.isArray(this._originSharedViewerPkg.playlistSlides)) {
        scanSlides(this._originSharedViewerPkg.playlistSlides);
      }
      if (this._initialSharedCloudPkg && Array.isArray(this._initialSharedCloudPkg.playlistSlides)) {
        scanSlides(this._initialSharedCloudPkg.playlistSlides);
      }
      if (this._pdfBatchPreSessionState && typeof this._pdfBatchPreSessionState === 'object') {
        const pre = this._pdfBatchPreSessionState;
        if (Array.isArray(pre.prevSlides)) scanSlides(pre.prevSlides);
        if (pre.initialWorkspaceSlide) scanSlides([pre.initialWorkspaceSlide]);
        if (pre.batchPreFullSnap) scanWorkspaceSnap(pre.batchPreFullSnap);
      }
      scanStack(this.undoStack);
      scanStack(this.redoStack);
      return keep;
    }

    _retireAndFlushCropBlobUrls(candidateUrl = '', maxRetiredKeep = 20) {
      if (!Array.isArray(this._retiredCropBlobUrls)) this._retiredCropBlobUrls = [];
      if (candidateUrl && typeof candidateUrl === 'string' && candidateUrl.startsWith('blob:')) {
        if (!this._retiredCropBlobUrls.includes(candidateUrl)) {
          this._retiredCropBlobUrls.push(candidateUrl);
        }
      }
      if (this._retiredCropBlobUrls.length <= maxRetiredKeep) return;
      const inUse = this._collectReferencedCropBlobUrls();
      const survivors = [];
      let revocableCount = 0;
      for (let i = 0; i < this._retiredCropBlobUrls.length; i++) {
        const u = this._retiredCropBlobUrls[i];
        if (!u || !u.startsWith('blob:')) continue;
        if (!inUse.has(u)) revocableCount++;
      }
      let toRevoke = Math.max(0, this._retiredCropBlobUrls.length - maxRetiredKeep);
      for (let i = 0; i < this._retiredCropBlobUrls.length; i++) {
        const u = this._retiredCropBlobUrls[i];
        if (!u || !u.startsWith('blob:')) continue;
        if (toRevoke > 0 && revocableCount > 0 && !inUse.has(u)) {
          toRevoke--;
          revocableCount--;
          if (this._liveCropBlobUrlSet) this._liveCropBlobUrlSet.delete(u);
          try { URL.revokeObjectURL(u); } catch (_) { }
        } else {
          survivors.push(u);
        }
      }
      this._retiredCropBlobUrls = survivors;
    }

    _calcCardTargetDisplayPxW(widgetEl = null, fallbackCssW = 520, explicitCardUid = '') {
      const isIOS = (typeof this.isIOSOrIPad === 'function') && this.isIOSOrIPad();
      const hwDpr = Math.min(3.0, Math.max(1.0, (typeof window !== 'undefined' && window.devicePixelRatio) || 1.0));
      const maxCap = isIOS ? 2880 : 3584;
      if (this._isOfflineMp4Encoding) {
        const outFitScale = Math.max(0.5, Number(this._offlineMp4OutFitScale) || 1.0);
        const cardUid = String(
          explicitCardUid ||
          (widgetEl && (widgetEl._cardUid || (widgetEl.id === 'problemCardWidget' ? (this.problemCardUid || '') : ''))) ||
          ''
        );
        const effMap = (this._offlineMp4CardMaxEffWMap instanceof Map) ? this._offlineMp4CardMaxEffWMap : null;
        const rawStyleW = (widgetEl && widgetEl.style && parseFloat(widgetEl.style.width)) || fallbackCssW || 520;
        const baseInnerW = Math.max(120, rawStyleW - 2);
        const maxCardZoom = Math.max(1.0, Math.min(4.0, Number(this._offlineMp4MaxCardZoom) || 1.0));
        const mappedEffW = (cardUid && effMap && effMap.has(cardUid))
          ? Math.max(baseInnerW, Number(effMap.get(cardUid)) || 0)
          : (baseInnerW * maxCardZoom);
        const desiredPxW = Math.round(mappedEffW * outFitScale * 1.35);
        const pxW = Math.max(96, Math.min(maxCap, desiredPxW));
        return {
          pxW,
          supersampleLowDpr: false,
          maxSideCap: maxCap,
          maxAreaCap: isIOS ? 6200000 : 8800000
        };
      }
      const isFixedReplayStage = (typeof this._isFixedReplayStageActive === 'function') && this._isFixedReplayStageActive();
      let innerCssW = 0;
      if (
        widgetEl &&
        widgetEl.isConnected !== false &&
        widgetEl.style &&
        widgetEl.style.display !== 'none' &&
        (!widgetEl.classList || !widgetEl.classList.contains('minimized'))
      ) {
        const imgEl = (widgetEl.id === 'problemCardWidget')
          ? ((typeof document !== 'undefined') ? document.getElementById('problemCardImg') : null)
          : (widgetEl.querySelector ? widgetEl.querySelector('.problem-card-img') : null);
        const imgRect = (imgEl && typeof imgEl.getBoundingClientRect === 'function') ? imgEl.getBoundingClientRect() : null;
        if (imgRect && imgRect.width > 8) {
          innerCssW = imgRect.width;
        } else {
          const wRect = typeof widgetEl.getBoundingClientRect === 'function' ? widgetEl.getBoundingClientRect() : null;
          const stageScale = (typeof this._getCardCurrentStageScale === 'function')
            ? Math.max(0.2, this._getCardCurrentStageScale(widgetEl))
            : 1.0;
          if (wRect && wRect.width > 8) {
            innerCssW = Math.max(24, wRect.width - 2 * stageScale);
          } else {
            const rawStyleW = parseFloat(widgetEl.style.width) || fallbackCssW || 520;
            innerCssW = Math.max(24, rawStyleW - 2) * stageScale;
          }
        }
      } else {
        const stageScale = (this.isGraphCovered && !this.pdfPageBoardData)
          ? Math.max(0.25, Math.min(4.0, this.boardZoom || 1.0))
          : 1.0;
        const rawW = (widgetEl && widgetEl.style && parseFloat(widgetEl.style.width)) || fallbackCssW || 520;
        innerCssW = Math.max(24, rawW - 2) * stageScale;
      }
      let targetRawPxW = Math.round(innerCssW * hwDpr);
      if (isFixedReplayStage) {
        const rawLogicalW = (widgetEl && widgetEl.style && parseFloat(widgetEl.style.width)) || fallbackCssW || 520;
        const logicalInnerW = Math.max(120, rawLogicalW - 2);
        let innerCardScale = 1.0;
        if (this.isGraphCovered) {
          if (this.pdfPageBoardData) {
            const anc = (widgetEl && widgetEl._pdfAnchor) || ((widgetEl && widgetEl.id === 'problemCardWidget') ? this.problemCardPdfAnchor : null);
            const curUS = (typeof this.getCurrentMathUnitScale === 'function') ? this.getCurrentMathUnitScale() : 0;
            if (anc && anc.unitScale > 0 && curUS > 0) {
              innerCardScale = Math.max(0.5, Math.min(3.5, curUS / anc.unitScale));
            }
          } else {
            innerCardScale = Math.max(0.5, Math.min(3.5, this.boardZoom || 1.0));
          }
        }
        const userZoom = Math.max(1.0, Number(this._replayViewerZoom) || 1.0);
        const minReplayFloorPxW = isIOS ? 1360 : 1600;
        const logicalTargetPxW = Math.round(logicalInnerW * (isIOS ? 2.6 : 3.0) * Math.max(innerCardScale, innerCardScale * Math.min(2.2, userZoom * 0.75)));
        targetRawPxW = Math.max(targetRawPxW, minReplayFloorPxW, logicalTargetPxW);
      }
      const pxW = Math.max(96, Math.min(maxCap, targetRawPxW));
      return {
        pxW,
        supersampleLowDpr: hwDpr < 1.75,
        maxSideCap: maxCap,
        maxAreaCap: isIOS ? 6200000 : 8800000
      };
    }

    _calcStampTargetDisplayPxW(stroke) {
      const isIOS = (typeof this.isIOSOrIPad === 'function') && this.isIOSOrIPad();
      const canvasDpr = (typeof this.getCanvasDpr === 'function')
        ? this.getCanvasDpr()
        : Math.min(2.5, Math.max(2.0, (typeof window !== 'undefined' && window.devicePixelRatio) || 2.0));
      const isFixedReplayStage = (typeof this._isFixedReplayStageActive === 'function') && this._isFixedReplayStageActive();
      const hwDpr = Math.max(1.0, (typeof window !== 'undefined' && Number(window.devicePixelRatio)) || 1.0);
      const replayPhysScale = isFixedReplayStage
        ? (Math.max(1.0, Number(this._replayStageTotalScale) || 1.0) * hwDpr)
        : 0;
      const effScale = Math.min(4.0, Math.max(2.0, canvasDpr, replayPhysScale));
      const maxCap = isIOS ? 2880 : 3584;
      const maxArea = isIOS ? 6800000 : 10000000;
      if (this._isOfflineMp4Encoding) {
        const outFitScale = Math.max(0.5, Number(this._offlineMp4OutFitScale) || 1.0);
        const isPdfSt = Boolean(stroke && stroke.onPdfBoard);
        const refAspect = (stroke && stroke.graphStamp && stroke.graphStamp.pdfCropRef && stroke.graphStamp.pdfCropRef.aspect)
          || ((stroke && stroke.graphStamp && stroke.graphStamp.logicalW > 0 && stroke.graphStamp.logicalH > 0)
            ? (stroke.graphStamp.logicalH / stroke.graphStamp.logicalW)
            : 0.72);
        let maxStageW = 0;
        if (stroke && Array.isArray(stroke.points) && stroke.points.length >= 2) {
          const spanX = Math.abs((Number(stroke.points[1].x) || 0) - (Number(stroke.points[0].x) || 0));
          if (spanX > 1e-4) {
            if (isPdfSt) {
              const curUS = (typeof this.getCurrentMathUnitScale === 'function') ? this.getCurrentMathUnitScale() : 60;
              const maxUnitScale = Math.max(1, Number(this._offlineMp4MaxPdfUnitScale) || 0, curUS);
              maxStageW = spanX * maxUnitScale;
            } else {
              const maxBoardZ = Math.max(1.0, Math.min(4.0, Number(this._offlineMp4MaxBoardZoom) || Number(this.boardZoom) || 1.0));
              maxStageW = spanX * maxBoardZ;
            }
          }
        }
        if (!(maxStageW > 8)) {
          const baseLogicalW = (stroke && stroke.graphStamp && Number(stroke.graphStamp.logicalW)) || 520;
          const maxZ = isPdfSt
            ? Math.max(1.0, Number(this._offlineMp4MaxPdfZoomRatio) || 1.0)
            : Math.max(1.0, Math.min(4.0, Number(this._offlineMp4MaxBoardZoom) || 1.0));
          maxStageW = baseLogicalW * maxZ;
        }
        const rawPxW = Math.max(96, maxStageW * outFitScale * 1.35);
        const rawPxH = Math.max(48, rawPxW * refAspect);
        let clampRatio = 1.0;
        if (rawPxW > maxCap || rawPxH > maxCap) {
          clampRatio = Math.min(clampRatio, maxCap / Math.max(rawPxW, rawPxH));
        }
        if (rawPxW * rawPxH > maxArea) {
          clampRatio = Math.min(clampRatio, Math.sqrt(maxArea / (rawPxW * rawPxH)));
        }
        const pxW = Math.max(96, Math.min(maxCap, Math.round((rawPxW * clampRatio) / 2) * 2));
        return {
          pxW,
          supersampleLowDpr: false,
          maxSideCap: maxCap,
          maxAreaCap: maxArea
        };
      }
      let sw = 0;
      let sh = 0;
      if (stroke && Array.isArray(stroke.points) && stroke.points.length >= 2) {
        const isPdfSt = Boolean(stroke.onPdfBoard);
        const p0 = isPdfSt
          ? (typeof this.mathToScreen === 'function' ? this.mathToScreen(stroke.points[0].x, stroke.points[0].y) : null)
          : (typeof this.boardToScreen === 'function' ? this.boardToScreen(stroke.points[0].x, stroke.points[0].y) : null);
        const p1 = isPdfSt
          ? (typeof this.mathToScreen === 'function' ? this.mathToScreen(stroke.points[1].x, stroke.points[1].y) : null)
          : (typeof this.boardToScreen === 'function' ? this.boardToScreen(stroke.points[1].x, stroke.points[1].y) : null);
        if (p0 && p1) {
          sw = Math.abs(p1.x - p0.x);
          sh = Math.abs(p1.y - p0.y);
        }
      }
      if (!(sw > 8)) {
        sw = (stroke && stroke.graphStamp && Number(stroke.graphStamp.logicalW)) || 520;
      }
      if (!(sh > 8)) {
        const refAspect = (stroke && stroke.graphStamp && stroke.graphStamp.pdfCropRef && stroke.graphStamp.pdfCropRef.aspect) || 0.72;
        sh = Math.max(24, sw * refAspect);
      }
      const rawPxW = Math.max(96, sw * effScale);
      const rawPxH = Math.max(48, sh * effScale);
      let clampRatio = 1.0;
      if (rawPxW > maxCap || rawPxH > maxCap) {
        clampRatio = Math.min(clampRatio, maxCap / Math.max(rawPxW, rawPxH));
      }
      if (rawPxW * rawPxH > maxArea) {
        clampRatio = Math.min(clampRatio, Math.sqrt(maxArea / (rawPxW * rawPxH)));
      }
      const pxW = Math.max(96, Math.min(maxCap, Math.round((rawPxW * clampRatio) / 2) * 2));
      return {
        pxW,
        supersampleLowDpr: false,
        maxSideCap: maxCap,
        maxAreaCap: maxArea
      };
    }

    async _canvasToRuntimeCropBlobUrl(canvas, quality = 0.94, useLosslessPng = true) {
      if (!canvas || typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') {
        return canvas ? this.encodeCanvasSmartWebP(canvas, useLosslessPng ? 1.0 : quality, !useLosslessPng) : '';
      }
      const mime = useLosslessPng
        ? 'image/png'
        : ((typeof this._canEncodeCanvasWebP === 'function' && this._canEncodeCanvasWebP()) ? 'image/webp' : 'image/jpeg');
      const effQ = useLosslessPng
        ? undefined
        : ((mime === 'image/jpeg') ? Math.min(0.95, Math.max(0.82, quality)) : quality);
      if (typeof canvas.toBlob === 'function') {
        try {
          const blob = await new Promise((resolve) => {
            canvas.toBlob((b) => resolve(b || null), mime, effQ);
          });
          if (blob && blob.size > 0) {
            const url = URL.createObjectURL(blob);
            this._registerLiveCropBlobUrl(url);
            return url;
          }
        } catch (_) { }
      }
      return this.encodeCanvasSmartWebP(canvas, useLosslessPng ? 1.0 : quality, !useLosslessPng);
    }

    async _ensureProblemCropBlobUrlFromRef(rawRef, opts = null) {
      const norm = this._normalizePdfCropRef(rawRef);
      if (!norm) return null;
      if (!this._cropBlobUrlCache) this._cropBlobUrlCache = new Map();
      if (!this._cropBlobInFlightMap) this._cropBlobInFlightMap = new Map();
      const exactPxW = (opts && opts.exactDisplayPxW > 0) ? Math.round(opts.exactDisplayPxW) : 0;
      const reqMinW = exactPxW > 0
        ? exactPxW
        : ((opts && opts.targetMinWidthPx > 0) ? Math.round(opts.targetMinWidthPx) : 0);
      const supersampleLowDpr = Boolean(opts && opts.supersampleLowDpr);
      const isIOSCheck = (typeof this.isIOSOrIPad === 'function') && this.isIOSOrIPad();
      const checkSideCap = (opts && opts.maxSideCap > 0) ? opts.maxSideCap : (isIOSCheck ? 2880 : 3584);
      const checkAreaCap = (opts && opts.maxAreaCap > 0) ? opts.maxAreaCap : (isIOSCheck ? 6200000 : 8800000);
      const baseKey = this._getCropRefCacheKey(norm);
      if (!baseKey) return null;

      let effectiveExactPxW = exactPxW;
      let useDefaultScreenFit = false;
      if (!effectiveExactPxW && !reqMinW) {
        const defaultSpec = this._calcCardTargetDisplayPxW(null, 520);
        effectiveExactPxW = defaultSpec.pxW;
        useDefaultScreenFit = true;
      }
      const wantSupersample = (exactPxW > 0)
        ? supersampleLowDpr
        : (useDefaultScreenFit ? (((typeof window !== 'undefined' && window.devicePixelRatio) || 1.0) < 1.75) : false);
      const bucketW = effectiveExactPxW > 0 ? effectiveExactPxW : (reqMinW || 0);
      const cacheKey = bucketW > 0
        ? `${baseKey}|w${bucketW}${wantSupersample ? 's' : 'd'}`
        : baseKey;

      const isHitSufficient = (h) => {
        if (!h || !h.blobUrl || !this._isLiveCropBlobUrl(h.blobUrl)) return false;
        if (effectiveExactPxW > 0) {
          if (Math.abs((h.pxW || 0) - effectiveExactPxW) <= Math.max(2, Math.round(effectiveExactPxW * 0.02))) {
            return true;
          }
          if (
            (h.pxW || 0) < effectiveExactPxW &&
            (h.hitScaleCap ||
              Math.max(h.pxW || 0, h.pxH || 0) >= (checkSideCap - 4) ||
              ((h.pxW || 0) * (h.pxH || 0)) >= (checkAreaCap * 0.95))
          ) {
            return true;
          }
          return false;
        }
        return Boolean(
          !reqMinW ||
          (h.pxW || 0) >= reqMinW * 0.94 ||
          h.hitScaleCap ||
          Math.max(h.pxW || 0, h.pxH || 0) >= (checkSideCap - 4) ||
          ((h.pxW || 0) * (h.pxH || 0)) >= (checkAreaCap * 0.95)
        );
      };

      const trimOldCropDecodedImages = () => {
        if (!this._cropBlobUrlCache || this._cropBlobUrlCache.size <= 16) return;
        const staleCount = this._cropBlobUrlCache.size - 16;
        let idx = 0;
        for (const val of this._cropBlobUrlCache.values()) {
          if (idx >= staleCount) break;
          if (val && val.img) val.img = null;
          idx++;
        }
      };

      if (cacheKey && this._cropBlobUrlCache.has(cacheKey)) {
        const hit = this._cropBlobUrlCache.get(cacheKey);
        if (isHitSufficient(hit)) {
          this._cropBlobUrlCache.delete(cacheKey);
          this._cropBlobUrlCache.set(cacheKey, hit);
          this._cropBlobUrlCache.set(baseKey, hit);
          trimOldCropDecodedImages();
          return hit;
        }
      }
      if (cacheKey && this._cropBlobInFlightMap.has(cacheKey)) {
        const inflightRes = await this._cropBlobInFlightMap.get(cacheKey);
        if (isHitSufficient(inflightRes)) {
          return inflightRes;
        }
      }

      const buildTask = (async () => {
        // 이미 열려 있는 단일 PDF 문서(this.pdfDoc)를 그대로 재사용 (이중 로드 0회)
        const liveDoc = await this._getOrWaitLivePdfDocForUid(norm.pdfDocUid);
        if (!liveDoc || typeof liveDoc.getPage !== 'function') return null;

        // 동시 오프스크린 <canvas> 생성을 무조건 1개로 직렬화하여 iPad Safari VRAM 피크 원천 차단
        const prevChain = this._cropBlobRenderChain || Promise.resolve();
        let releaseSlot = null;
        this._cropBlobRenderChain = new Promise((r) => { releaseSlot = r; });
        await prevChain.catch(() => { });

        let blobUrl = '';
        let aspect = 0.72;
        let targetW = 0;
        let targetH = 0;
        let hitScaleCap = false;
        try {
          const safeP = Math.max(1, Math.min(liveDoc.numPages || 1, norm.pageNum));
          const page = await liveDoc.getPage(safeP);
          const baseVp = page.getViewport({ scale: 1.0 });
          const nc = norm.normCrop;
          const rawCropW = Math.max(1, nc.nw * baseVp.width);
          const rawCropH = Math.max(1, nc.nh * baseVp.height);
          const isIOS = (typeof this.isIOSOrIPad === 'function') && this.isIOSOrIPad();
          const desiredWidthPx = effectiveExactPxW > 0
            ? effectiveExactPxW
            : (reqMinW > 0 ? reqMinW : (isIOS ? 1040 : 1200));
          const maxSideCap = (opts && opts.maxSideCap > 0) ? opts.maxSideCap : (isIOS ? 2880 : 3584);
          const maxAreaCap = (opts && opts.maxAreaCap > 0) ? opts.maxAreaCap : (isIOS ? 6200000 : 8800000);
          const maxVecScale = 24.0;
          const minVecScale = effectiveExactPxW > 0 ? 0.25 : 1.0;
          let outScale = Math.max(minVecScale, Math.min(maxVecScale, desiredWidthPx / rawCropW));
          if (Math.max(rawCropW, rawCropH) * outScale > maxSideCap) {
            outScale = maxSideCap / Math.max(rawCropW, rawCropH);
          }
          if ((rawCropW * outScale) * (rawCropH * outScale) > maxAreaCap) {
            outScale = Math.sqrt(maxAreaCap / Math.max(1, rawCropW * rawCropH));
          }
          targetW = Math.max(2, Math.round(rawCropW * outScale));
          targetH = Math.max(2, Math.round(rawCropH * outScale));
          hitScaleCap = Boolean(outScale >= (maxVecScale - 0.05));
          aspect = +((rawCropH / rawCropW) || (targetH / Math.max(1, targetW))).toFixed(5);

          // 저배율 PC(DPR < 1.75)의 DOM <img> 카드는 2x 슈퍼샘플링 후 물리 픽셀(1:1)로 단 1회 정밀 다운샘플링
          let renderW = targetW;
          let renderH = targetH;
          if (wantSupersample) {
            const ssSideCap = Math.min(3840, Math.max(maxSideCap, targetW * 2, targetH * 2));
            const ssAreaCap = Math.min(10500000, Math.max(maxAreaCap, (targetW * 2) * (targetH * 2)));
            let ssFactor = 2.0;
            if (Math.max(targetW, targetH) * ssFactor > ssSideCap) {
              ssFactor = ssSideCap / Math.max(1, targetW, targetH);
            }
            if ((targetW * ssFactor) * (targetH * ssFactor) > ssAreaCap) {
              ssFactor = Math.sqrt(ssAreaCap / Math.max(1, targetW * targetH));
            }
            if (ssFactor >= 1.25) {
              renderW = Math.max(targetW, Math.round(targetW * ssFactor));
              renderH = Math.max(targetH, Math.round(targetH * ssFactor));
            }
          }

          const renderScale = renderW / rawCropW;
          const cropVp = page.getViewport({
            scale: renderScale,
            offsetX: -nc.nx * baseVp.width * renderScale,
            offsetY: -nc.ny * baseVp.height * renderScale
          });
          const vecCanvas = document.createElement('canvas');
          vecCanvas.width = renderW;
          vecCanvas.height = renderH;
          const vCtx = vecCanvas.getContext('2d', { alpha: false }) || vecCanvas.getContext('2d');
          if (!vCtx) {
            try { vecCanvas.width = 0; vecCanvas.height = 0; } catch (_) { }
            return null;
          }
          vCtx.imageSmoothingEnabled = true;
          vCtx.imageSmoothingQuality = 'high';
          vCtx.fillStyle = '#ffffff';
          vCtx.fillRect(0, 0, renderW, renderH);
          await page.render({ canvasContext: vCtx, viewport: cropVp }).promise;

          if (renderW !== targetW || renderH !== targetH) {
            const outCanvas = document.createElement('canvas');
            outCanvas.width = targetW;
            outCanvas.height = targetH;
            const oCtx = outCanvas.getContext('2d', { alpha: false }) || outCanvas.getContext('2d');
            if (oCtx) {
              oCtx.fillStyle = '#ffffff';
              oCtx.fillRect(0, 0, targetW, targetH);
              oCtx.imageSmoothingEnabled = true;
              try { oCtx.imageSmoothingQuality = 'high'; } catch (_) { }
              oCtx.drawImage(vecCanvas, 0, 0, targetW, targetH);
              vecCanvas._evicted = true;
              try { vecCanvas.width = 1; vecCanvas.height = 1; } catch (_) { }
              blobUrl = await this._canvasToRuntimeCropBlobUrl(outCanvas, 1.0, true);
              outCanvas._evicted = true;
              try { outCanvas.width = 1; outCanvas.height = 1; } catch (_) { }
            } else {
              blobUrl = await this._canvasToRuntimeCropBlobUrl(vecCanvas, 1.0, true);
              vecCanvas._evicted = true;
              try { vecCanvas.width = 1; vecCanvas.height = 1; } catch (_) { }
            }
          } else {
            blobUrl = await this._canvasToRuntimeCropBlobUrl(vecCanvas, 1.0, true);
            vecCanvas._evicted = true;
            try { vecCanvas.width = 1; vecCanvas.height = 1; } catch (_) { }
          }
        } finally {
          if (releaseSlot) releaseSlot();
        }
        if (!blobUrl) return null;

        let decodedImg = null;
        if (typeof Image !== 'undefined') {
          try {
            const preImg = new Image();
            preImg.decoding = 'async';
            preImg.src = blobUrl;
            if (typeof preImg.decode === 'function') {
              await preImg.decode().catch(() => { });
            } else if (!preImg.complete) {
              await new Promise((res) => {
                preImg.onload = () => res();
                preImg.onerror = () => res();
                setTimeout(res, 120);
              });
            }
            decodedImg = preImg;
          } catch (_) { }
        }

        const entry = { blobUrl, aspect, img: decodedImg, pxW: targetW, pxH: targetH, hitScaleCap };
        let replacedOldUrl = '';
        if (cacheKey && this._cropBlobUrlCache.has(cacheKey)) {
          const prevEntry = this._cropBlobUrlCache.get(cacheKey);
          this._cropBlobUrlCache.delete(cacheKey);
          if (prevEntry && prevEntry.blobUrl && prevEntry.blobUrl !== blobUrl && String(prevEntry.blobUrl).startsWith('blob:')) {
            replacedOldUrl = prevEntry.blobUrl;
          }
        }
        while (this._cropBlobUrlCache.size >= 64) {
          const oldestK = this._cropBlobUrlCache.keys().next().value;
          if (oldestK === undefined) break;
          const oldVal = this._cropBlobUrlCache.get(oldestK);
          this._cropBlobUrlCache.delete(oldestK);
          if (oldVal) oldVal.img = null;
          if (oldVal && typeof oldVal.blobUrl === 'string' && oldVal.blobUrl.startsWith('blob:') && oldVal.blobUrl !== blobUrl) {
            if (!Array.isArray(this._retiredCropBlobUrls)) this._retiredCropBlobUrls = [];
            if (!this._retiredCropBlobUrls.includes(oldVal.blobUrl)) {
              this._retiredCropBlobUrls.push(oldVal.blobUrl);
            }
          }
        }
        this._cropBlobUrlCache.set(cacheKey, entry);
        if (baseKey && baseKey !== cacheKey) {
          this._cropBlobUrlCache.delete(baseKey);
          this._cropBlobUrlCache.set(baseKey, entry);
        }
        this._retireAndFlushCropBlobUrls(replacedOldUrl, 20);
        trimOldCropDecodedImages();
        return entry;
      })().catch(() => null).finally(() => {
        if (cacheKey) this._cropBlobInFlightMap.delete(cacheKey);
      });

      if (cacheKey) this._cropBlobInFlightMap.set(cacheKey, buildTask);
      return await buildTask;
    }

    async _hydrateCurrentWorkspacePdfCropRefs() {
      const tasks = [];
      const canEditActivePlaylistSlide = () => Boolean(
        !this._isAudioReplayActive &&
        !this.isStudentAudioVideoOnlyMode &&
        !this._isCapturingExportSnapshots &&
        this.isLessonPlaylistActive &&
        Array.isArray(this.lessonPlaylistSlides) &&
        this.lessonPlaylistSlides[this.lessonPlaylistIndex]
      );
      const needsVectorCropHydration = (ref, curUrl, hasDomLoaded, spec = null, curNatW = 0, curNatH = 0) => {
        if (!curUrl || !this._isLiveCropBlobUrl(curUrl)) return true;
        if (!hasDomLoaded) return true;
        const hasLivePdf = Boolean(
          ref &&
          ref.pdfDocUid &&
          typeof this._hasLivePdfSourceForBoard === 'function' &&
          this._hasLivePdfSourceForBoard({ pdfDocUid: ref.pdfDocUid })
        );
        if (!hasLivePdf) return false;
        const desiredPxW = (spec && spec.pxW > 0) ? spec.pxW : 0;
        if (desiredPxW > 0 && curNatW > 0) {
          const hitCap = Boolean(
            curNatW < desiredPxW &&
            spec &&
            (Math.max(curNatW, curNatH || 0) >= (spec.maxSideCap - 4) ||
              (curNatW * (curNatH || 0)) >= (spec.maxAreaCap * 0.95))
          );
          if (!hitCap && Math.abs(curNatW - desiredPxW) >= Math.max(2, Math.round(desiredPxW * 0.025))) {
            return true;
          }
        }
        const cacheKey = typeof this._getCropRefCacheKey === 'function' ? this._getCropRefCacheKey(ref) : '';
        const hasValidBlobCache = Boolean(
          String(curUrl).startsWith('blob:') &&
          cacheKey &&
          this._cropBlobUrlCache &&
          this._cropBlobUrlCache.has(cacheKey)
        );
        return !hasValidBlobCache;
      };

      const pWidgetHydrate = (typeof document !== 'undefined') ? document.getElementById('problemCardWidget') : null;
      if (this.problemCardData && this.problemCardData.pdfCropRef) {
        const curUrl = this.problemCardData.imgUrl || '';
        const pImg = (typeof document !== 'undefined') ? document.getElementById('problemCardImg') : null;
        const curNatW = (pImg && pImg.complete && pImg.naturalWidth > 4) ? pImg.naturalWidth : 0;
        const curNatH = (pImg && pImg.complete && pImg.naturalHeight > 4) ? pImg.naturalHeight : 0;
        const hasLoaded = Boolean(curUrl && pImg && pImg.src && curNatW > 4);
        const cardSpec = this._calcCardTargetDisplayPxW(pWidgetHydrate, 520);
        if (needsVectorCropHydration(this.problemCardData.pdfCropRef, curUrl, hasLoaded, cardSpec, curNatW, curNatH)) {
          const capturedData = this.problemCardData;
          const capturedUid = this.problemCardUid || null;
          tasks.push(this._ensureProblemCropBlobUrlFromRef(capturedData.pdfCropRef, {
            exactDisplayPxW: cardSpec.pxW,
            supersampleLowDpr: cardSpec.supersampleLowDpr,
            maxSideCap: cardSpec.maxSideCap,
            maxAreaCap: cardSpec.maxAreaCap
          }).then((res) => {
            if (!res || !res.blobUrl || this.problemCardData !== capturedData) return;
            capturedData.imgUrl = res.blobUrl;
            if (res.aspect > 0) this.problemCardAspect = res.aspect;
            const liveImg = (typeof document !== 'undefined') ? document.getElementById('problemCardImg') : null;
            if (liveImg && liveImg.src !== res.blobUrl) liveImg.src = res.blobUrl;
            this.problemCardImage = res.img || liveImg || null;
            this._whiteCardRectsCacheSig = null;
            if (canEditActivePlaylistSlide()) {
              const curSlide = this.lessonPlaylistSlides[this.lessonPlaylistIndex];
              if (curSlide && curSlide.primaryProblemCard && (!capturedUid || !curSlide.primaryProblemCard.cardUid || curSlide.primaryProblemCard.cardUid === capturedUid)) {
                curSlide.primaryProblemCard.imgSrc = res.blobUrl;
                if (res.aspect > 0) curSlide.primaryProblemCard.problemCardAspect = res.aspect;
                delete curSlide.viewerSnapshotDataUrl;
              }
            }
            if (this._replayLiveCardsBackup) {
              const bk = this._replayLiveCardsBackup;
              if (bk.primaryProb) {
                bk.primaryProb.imgSrc = res.blobUrl;
                if (res.aspect > 0) bk.primaryProb.problemCardAspect = res.aspect;
                bk.primaryProb.problemCardImage = this.problemCardImage;
                if (bk.primaryProb.problemCardData) bk.primaryProb.problemCardData.imgUrl = res.blobUrl;
              }
              const pUid = this.problemCardUid || (bk.primaryProb && bk.primaryProb.uid);
              if (pUid && bk.byUid && bk.byUid[pUid]) {
                bk.byUid[pUid].dataUrl = res.blobUrl;
                if (res.aspect > 0) bk.byUid[pUid].aspect = res.aspect;
              }
            }
            if (!res.img && liveImg && !liveImg.complete) {
              liveImg.onload = () => {
                if (this.problemCardData === capturedData) {
                  this._whiteCardRectsCacheSig = null;
                  this.syncProblemCardRectFromWidget();
                  this.renderProblemCardCanvas();
                  this.requestRender();
                }
              };
            }
            this.syncProblemCardRectFromWidget();
            this.renderProblemCardCanvas();
            this.requestRender();
          }));
        }
      }
      if (Array.isArray(this.extraProblemCards)) {
        for (let i = 0; i < this.extraProblemCards.length; i++) {
          const c = this.extraProblemCards[i];
          const ref = c && (c.pdfCropRef || (c.el && c.el._pdfCropRef));
          if (!ref || !c.el) continue;
          const imgEl = c.el.querySelector('.problem-card-img');
          const curExtraUrl = (imgEl && imgEl.getAttribute('src')) || '';
          const curNatW = (imgEl && imgEl.complete && imgEl.naturalWidth > 4) ? imgEl.naturalWidth : 0;
          const curNatH = (imgEl && imgEl.complete && imgEl.naturalHeight > 4) ? imgEl.naturalHeight : 0;
          const hasLoaded = Boolean(curExtraUrl && curNatW > 4);
          const extraSpec = this._calcCardTargetDisplayPxW(c.el, 480);
          if (needsVectorCropHydration(ref, curExtraUrl, hasLoaded, extraSpec, curNatW, curNatH)) {
            const extraIdx = i;
            tasks.push(this._ensureProblemCropBlobUrlFromRef(ref, {
              exactDisplayPxW: extraSpec.pxW,
              supersampleLowDpr: extraSpec.supersampleLowDpr,
              maxSideCap: extraSpec.maxSideCap,
              maxAreaCap: extraSpec.maxAreaCap
            }).then((res) => {
              if (!res || !res.blobUrl || !c.el) return;
              const liveImg = c.el.querySelector('.problem-card-img');
              if (liveImg && liveImg.src !== res.blobUrl) liveImg.src = res.blobUrl;
              c.el._cachedRawBodyH = 0;
              this._whiteCardRectsCacheSig = null;
              if (canEditActivePlaylistSlide()) {
                const curSlide = this.lessonPlaylistSlides[this.lessonPlaylistIndex];
                if (curSlide && Array.isArray(curSlide.extraProblems)) {
                  const cUid = c.cardUid || c.el._cardUid || '';
                  const matchedEp = (cUid && curSlide.extraProblems.find((ep) => ep && ep.cardUid === cUid))
                    || curSlide.extraProblems[extraIdx]
                    || null;
                  if (matchedEp) {
                    matchedEp.dataUrl = res.blobUrl;
                    delete curSlide.viewerSnapshotDataUrl;
                  }
                }
              }
              if (this._replayLiveCardsBackup) {
                const bk = this._replayLiveCardsBackup;
                const cUid = c.cardUid || c.el._cardUid;
                if (cUid && bk.byUid && bk.byUid[cUid]) {
                  bk.byUid[cUid].dataUrl = res.blobUrl;
                }
                if (Array.isArray(bk.extraProbs)) {
                  bk.extraProbs.forEach((ep) => {
                    if (ep && ep.uid === cUid) ep.dataUrl = res.blobUrl;
                  });
                }
              }
              const extraCvs = c.el.querySelector('.problem-card-canvas');
              if (extraCvs) extraCvs._needsSizeSync = true;
              if (typeof c.el._renderCardInkCanvas === 'function') c.el._renderCardInkCanvas();
              this.requestRender();
            }));
          }
        }
      }
      if (Array.isArray(this.inkStrokes)) {
        for (let i = 0; i < this.inkStrokes.length; i++) {
          const st = this.inkStrokes[i];
          if (!st || !st.isProblemStamp || !st.graphStamp || !st.graphStamp.pdfCropRef) continue;
          const curStampUrl = st.graphStamp.dataUrl || '';
          const curNatW = (st._stampCache && st._stampCache.img && st._stampCache.img.complete && st._stampCache.img.naturalWidth > 4)
            ? st._stampCache.img.naturalWidth
            : 0;
          const curNatH = (st._stampCache && st._stampCache.img && st._stampCache.img.complete && st._stampCache.img.naturalHeight > 4)
            ? st._stampCache.img.naturalHeight
            : 0;
          const hasLoaded = Boolean(curStampUrl && curNatW > 4);
          const stampSpec = this._calcStampTargetDisplayPxW(st);
          if (needsVectorCropHydration(st.graphStamp.pdfCropRef, curStampUrl, hasLoaded, stampSpec, curNatW, curNatH)) {
            tasks.push(this._ensureProblemCropBlobUrlFromRef(st.graphStamp.pdfCropRef, {
              exactDisplayPxW: stampSpec.pxW,
              supersampleLowDpr: false,
              maxSideCap: stampSpec.maxSideCap,
              maxAreaCap: stampSpec.maxAreaCap
            }).then((res) => {
              if (!res || !res.blobUrl || !st.graphStamp) return;
              st.graphStamp.dataUrl = res.blobUrl;
              if (!st._stampCache && typeof document !== 'undefined') {
                try {
                  Object.defineProperty(st, '_stampCache', {
                    value: { canvas: document.createElement('canvas'), key: '', img: null, imgUrl: '' },
                    writable: true,
                    configurable: true,
                    enumerable: false
                  });
                } catch (_) { }
              }
              if (st._stampCache) {
                st._stampCache.key = '';
                if (res.img) {
                  st._stampCache.img = res.img;
                  st._stampCache.imgUrl = res.blobUrl;
                  st._stampCache.liveDrawable = null;
                }
              }
              if (canEditActivePlaylistSlide()) {
                this._slideDirty = true;
              }
              if (typeof this._invalidateInkOverview === 'function') {
                this._invalidateInkOverview();
              }
              this._inkBakeDirty = true;
              this.requestRender();
            }));
          }
        }
      }
      if (this.audioSyncData && typeof this.audioSyncData === 'object') {
        const pool = this.audioSyncData.cardAssetPool;
        if (pool && typeof pool === 'object') {
          Object.entries(pool).forEach(([poolUid, item]) => {
            if (item && item.pdfCropRef && (!item.dataUrl || !this._isLiveCropBlobUrl(item.dataUrl))) {
              const effUid = item.uid || poolUid;
              const poolSpec = this._calcCardTargetDisplayPxW(null, item.cardW || 520, effUid);
              tasks.push(this._ensureProblemCropBlobUrlFromRef(item.pdfCropRef, {
                exactDisplayPxW: poolSpec.pxW,
                supersampleLowDpr: poolSpec.supersampleLowDpr,
                maxSideCap: poolSpec.maxSideCap,
                maxAreaCap: poolSpec.maxAreaCap
              }).then((res) => {
                if (res && res.blobUrl) {
                  item.dataUrl = res.blobUrl;
                  if (effUid && this._replayLiveCardsBackup && this._replayLiveCardsBackup.byUid && this._replayLiveCardsBackup.byUid[effUid]) {
                    this._replayLiveCardsBackup.byUid[effUid].dataUrl = res.blobUrl;
                    if (res.aspect > 0) this._replayLiveCardsBackup.byUid[effUid].aspect = res.aspect;
                  }
                }
              }));
            }
          });
        }
        for (const strokeArr of [this.audioSyncData.strokes, this.audioSyncData.erasedStrokes]) {
          if (Array.isArray(strokeArr)) {
            strokeArr.forEach((st) => {
              if (st && st.isProblemStamp && st.graphStamp && st.graphStamp.pdfCropRef && (!st.graphStamp.dataUrl || !this._isLiveCropBlobUrl(st.graphStamp.dataUrl))) {
                const audStampSpec = this._calcStampTargetDisplayPxW(st);
                tasks.push(this._ensureProblemCropBlobUrlFromRef(st.graphStamp.pdfCropRef, {
                  exactDisplayPxW: audStampSpec.pxW,
                  supersampleLowDpr: false,
                  maxSideCap: audStampSpec.maxSideCap,
                  maxAreaCap: audStampSpec.maxAreaCap
                }).then((res) => {
                  if (!res || !res.blobUrl || !st.graphStamp) return;
                  st.graphStamp.dataUrl = res.blobUrl;
                  if (!st._stampCache && typeof document !== 'undefined') {
                    try {
                      Object.defineProperty(st, '_stampCache', {
                        value: { canvas: document.createElement('canvas'), key: '', img: null, imgUrl: '' },
                        writable: true,
                        configurable: true,
                        enumerable: false
                      });
                    } catch (_) { }
                  }
                  if (st._stampCache) {
                    st._stampCache.key = '';
                    if (res.img) {
                      st._stampCache.img = res.img;
                      st._stampCache.imgUrl = res.blobUrl;
                      st._stampCache.liveDrawable = null;
                    }
                  }
                }));
              }
            });
          }
        }
      }
      if (tasks.length > 0) {
        await Promise.all(tasks);
      }
    }

    _collectProtectedPdfDocUids() {
      const keep = new Set();
      const visitedSlideArrays = new Set();
      const visitedUndoStacks = new Set();

      const scanAudioSyncObj = (aud) => {
        if (!aud || typeof aud !== 'object') return;
        if (aud.archivedPdfBoards && typeof aud.archivedPdfBoards === 'object') {
          Object.values(aud.archivedPdfBoards).forEach((ap) => {
            if (ap && ap.pdfDocUid) keep.add(ap.pdfDocUid);
          });
        }
        if (aud.cardAssetPool && typeof aud.cardAssetPool === 'object') {
          Object.values(aud.cardAssetPool).forEach((item) => {
            if (item && item.pdfCropRef && item.pdfCropRef.pdfDocUid) keep.add(item.pdfCropRef.pdfDocUid);
          });
        }
        for (const strokeArr of [aud.strokes, aud.erasedStrokes]) {
          if (!Array.isArray(strokeArr)) continue;
          for (let i = 0; i < strokeArr.length; i++) {
            const st = strokeArr[i];
            if (st && st.isProblemStamp && st.graphStamp && st.graphStamp.pdfCropRef && st.graphStamp.pdfCropRef.pdfDocUid) {
              keep.add(st.graphStamp.pdfCropRef.pdfDocUid);
            }
          }
        }
      };

      const scanStrokeList = (arr) => {
        if (!Array.isArray(arr)) return;
        for (let i = 0; i < arr.length; i++) {
          const st = arr[i];
          const sObj = (st && st.stroke) ? st.stroke : st;
          if (sObj && sObj.isProblemStamp && sObj.graphStamp && sObj.graphStamp.pdfCropRef && sObj.graphStamp.pdfCropRef.pdfDocUid) {
            keep.add(sObj.graphStamp.pdfCropRef.pdfDocUid);
          }
        }
      };

      const scanSlides = (arr) => {
        if (!Array.isArray(arr) || visitedSlideArrays.has(arr)) return;
        visitedSlideArrays.add(arr);
        for (let i = 0; i < arr.length; i++) {
          const s = arr[i];
          if (!s) continue;
          if (s.pdfPageBoardData && s.pdfPageBoardData.pdfDocUid) keep.add(s.pdfPageBoardData.pdfDocUid);
          if (s.suspendedPdfBoardState && s.suspendedPdfBoardState.pdfPageBoardData && s.suspendedPdfBoardState.pdfPageBoardData.pdfDocUid) {
            keep.add(s.suspendedPdfBoardState.pdfPageBoardData.pdfDocUid);
          }
          if (s.audioSyncData && s.audioSyncData.archivedPdfBoards && typeof s.audioSyncData.archivedPdfBoards === 'object') {
            Object.values(s.audioSyncData.archivedPdfBoards).forEach((ap) => {
              if (ap && ap.pdfDocUid) keep.add(ap.pdfDocUid);
            });
          }
          this._forEachPdfCropRefInSlide(s, (ref) => {
            if (ref && ref.pdfDocUid) keep.add(ref.pdfDocUid);
          });
          if (Array.isArray(s._runtimeUndoStack)) scanHistoryStack(s._runtimeUndoStack);
          if (Array.isArray(s._runtimeRedoStack)) scanHistoryStack(s._runtimeRedoStack);
        }
      };

      const addDocUidsFromJsonStr = (str) => {
        if (typeof str !== 'string' || str.indexOf('pdfDocUid') === -1) return;
        const re = /"pdfDocUid"\s*:\s*"([^"]+)"/g;
        let m;
        while ((m = re.exec(str)) !== null) {
          if (m[1]) keep.add(m[1]);
        }
      };

      const scanWorkspaceSnap = (ws) => {
        if (!ws || typeof ws !== 'object') return;
        if (ws.pdfPageBoardData && ws.pdfPageBoardData.pdfDocUid) keep.add(ws.pdfPageBoardData.pdfDocUid);
        if (ws.suspendedPdfBoardState && ws.suspendedPdfBoardState.pdfPageBoardData && ws.suspendedPdfBoardState.pdfPageBoardData.pdfDocUid) {
          keep.add(ws.suspendedPdfBoardState.pdfPageBoardData.pdfDocUid);
        }
        if (ws.primaryProblemCard) {
          const pRef = ws.primaryProblemCard.pdfCropRef || (ws.primaryProblemCard.problemCardData && ws.primaryProblemCard.problemCardData.pdfCropRef);
          if (pRef && pRef.pdfDocUid) keep.add(pRef.pdfDocUid);
        }
        if (ws.problemCardData && ws.problemCardData.pdfCropRef && ws.problemCardData.pdfCropRef.pdfDocUid) {
          keep.add(ws.problemCardData.pdfCropRef.pdfDocUid);
        }
        if (Array.isArray(ws.extraProblemCards)) {
          for (let j = 0; j < ws.extraProblemCards.length; j++) {
            const ep = ws.extraProblemCards[j];
            const epRef = ep && (ep.pdfCropRef || (ep.el && ep.el._pdfCropRef));
            if (epRef && epRef.pdfDocUid) keep.add(epRef.pdfDocUid);
          }
        }
        if (typeof ws.historyJson === 'string') addDocUidsFromJsonStr(ws.historyJson);
        else if (ws.historyJson && typeof ws.historyJson === 'object') scanStrokeList(ws.historyJson.inkStrokes);
        scanStrokeList(ws.inkStrokes);
        scanAudioSyncObj(ws.savedAudioSyncData);
        if (Array.isArray(ws.lessonPlaylistSlides)) scanSlides(ws.lessonPlaylistSlides);
        if (ws.sharedDerivedState && ws.sharedDerivedState.originViewerPkg && Array.isArray(ws.sharedDerivedState.originViewerPkg.playlistSlides)) {
          scanSlides(ws.sharedDerivedState.originViewerPkg.playlistSlides);
        }
      };

      const scanHistoryStack = (stack) => {
        if (!Array.isArray(stack) || visitedUndoStacks.has(stack)) return;
        visitedUndoStacks.add(stack);
        for (let i = 0; i < stack.length; i++) {
          const entry = stack[i];
          if (!entry) continue;
          if (typeof entry === 'string') {
            addDocUidsFromJsonStr(entry);
            continue;
          }
          if (typeof entry !== 'object') continue;
          if (entry.stroke) scanStrokeList([entry.stroke]);
          if (Array.isArray(entry.batches)) {
            for (let b = 0; b < entry.batches.length; b++) {
              if (Array.isArray(entry.batches[b])) scanStrokeList(entry.batches[b]);
            }
          }
          if (Array.isArray(entry.items)) scanStrokeList(entry.items);
          if (Array.isArray(entry.removed)) scanStrokeList(entry.removed);
          if (entry.stampedStroke) scanStrokeList([entry.stampedStroke]);
          if (entry.type === 'workspace_snapshot' && entry.snapshot && typeof entry.snapshot === 'object') {
            scanWorkspaceSnap(entry.snapshot);
          }
        }
      };

      if (this.pdfDoc && this.pdfDoc._graphlyDocUid) keep.add(this.pdfDoc._graphlyDocUid);
      if (this.pdfPageBoardData && this.pdfPageBoardData.pdfDocUid) keep.add(this.pdfPageBoardData.pdfDocUid);
      if (this._suspendedPdfBoardState && this._suspendedPdfBoardState.pdfPageBoardData && this._suspendedPdfBoardState.pdfPageBoardData.pdfDocUid) {
        keep.add(this._suspendedPdfBoardState.pdfPageBoardData.pdfDocUid);
      }
      if (this.problemCardData && this.problemCardData.pdfCropRef && this.problemCardData.pdfCropRef.pdfDocUid) {
        keep.add(this.problemCardData.pdfCropRef.pdfDocUid);
      }
      if (Array.isArray(this.extraProblemCards)) {
        for (let i = 0; i < this.extraProblemCards.length; i++) {
          const c = this.extraProblemCards[i];
          const ref = c && (c.pdfCropRef || (c.el && c.el._pdfCropRef));
          if (ref && ref.pdfDocUid) keep.add(ref.pdfDocUid);
        }
      }
      scanStrokeList(this.inkStrokes);
      scanAudioSyncObj(this.audioSyncData);
      if (this.audioArchivedPdfBoards && typeof this.audioArchivedPdfBoards === 'object') {
        Object.values(this.audioArchivedPdfBoards).forEach((ap) => {
          if (ap && ap.pdfDocUid) keep.add(ap.pdfDocUid);
        });
      }
      scanSlides(this.lessonPlaylistSlides);
      if (this._viewerPkg && Array.isArray(this._viewerPkg.playlistSlides)) {
        scanSlides(this._viewerPkg.playlistSlides);
      }
      if (this._originSharedViewerPkg && Array.isArray(this._originSharedViewerPkg.playlistSlides)) {
        scanSlides(this._originSharedViewerPkg.playlistSlides);
      }
      if (this._initialSharedCloudPkg && Array.isArray(this._initialSharedCloudPkg.playlistSlides)) {
        scanSlides(this._initialSharedCloudPkg.playlistSlides);
      }
      if (this._pdfBatchPreSessionState && typeof this._pdfBatchPreSessionState === 'object') {
        const pre = this._pdfBatchPreSessionState;
        if (Array.isArray(pre.prevSlides)) scanSlides(pre.prevSlides);
        if (pre.initialWorkspaceSlide) scanSlides([pre.initialWorkspaceSlide]);
        if (pre.batchPreFullSnap) scanWorkspaceSnap(pre.batchPreFullSnap);
      }
      scanHistoryStack(this.undoStack);
      scanHistoryStack(this.redoStack);
      if (this._tempPinnedPdfDocUids instanceof Set) {
        this._tempPinnedPdfDocUids.forEach((uid) => {
          if (uid) keep.add(uid);
        });
      }
      if (this._transientPinnedPdfDocUidCounts instanceof Map) {
        this._transientPinnedPdfDocUidCounts.forEach((cnt, uid) => {
          if (uid && cnt > 0) keep.add(uid);
        });
      }
      return keep;
    }

    _acquireTransientSlidePdfDocPins(slides) {
      const pinned = [];
      if (!Array.isArray(slides) || !slides.length) {
        return () => { };
      }
      if (!(this._transientPinnedPdfDocUidCounts instanceof Map)) {
        this._transientPinnedPdfDocUidCounts = new Map();
      }
      const uidSet = new Set();
      for (let i = 0; i < slides.length; i++) {
        const s = slides[i];
        if (!s) continue;
        if (s.pdfPageBoardData && s.pdfPageBoardData.pdfDocUid) uidSet.add(s.pdfPageBoardData.pdfDocUid);
        if (s.suspendedPdfBoardState && s.suspendedPdfBoardState.pdfPageBoardData && s.suspendedPdfBoardState.pdfPageBoardData.pdfDocUid) {
          uidSet.add(s.suspendedPdfBoardState.pdfPageBoardData.pdfDocUid);
        }
        if (s.audioSyncData && s.audioSyncData.archivedPdfBoards && typeof s.audioSyncData.archivedPdfBoards === 'object') {
          Object.values(s.audioSyncData.archivedPdfBoards).forEach((ap) => {
            if (ap && ap.pdfDocUid) uidSet.add(ap.pdfDocUid);
          });
        }
        this._forEachPdfCropRefInSlide(s, (ref) => {
          if (ref && ref.pdfDocUid) uidSet.add(ref.pdfDocUid);
        });
      }
      const inBatch = (this._batchPdfPinDepth || 0) > 0;
      if (inBatch && !this._tempPinnedPdfDocUids) {
        this._tempPinnedPdfDocUids = new Set();
      }
      uidSet.forEach((uid) => {
        if (!uid) return;
        this._transientPinnedPdfDocUidCounts.set(uid, (this._transientPinnedPdfDocUidCounts.get(uid) || 0) + 1);
        pinned.push(uid);
        if (inBatch) {
          this._tempPinnedPdfDocUids.add(uid);
        }
      });
      let released = false;
      return () => {
        if (released) return;
        released = true;
        if (!(this._transientPinnedPdfDocUidCounts instanceof Map)) return;
        for (let i = 0; i < pinned.length; i++) {
          const uid = pinned[i];
          const nextCnt = (this._transientPinnedPdfDocUidCounts.get(uid) || 1) - 1;
          if (nextCnt <= 0) this._transientPinnedPdfDocUidCounts.delete(uid);
          else this._transientPinnedPdfDocUidCounts.set(uid, nextCnt);
        }
      };
    }

    _pinSlidePdfDocUidsToBatchSet(slides) {
      if (!Array.isArray(slides) || !slides.length) return;
      if (!this._tempPinnedPdfDocUids) this._tempPinnedPdfDocUids = new Set();
      for (let i = 0; i < slides.length; i++) {
        const s = slides[i];
        if (!s) continue;
        if (s.pdfPageBoardData && s.pdfPageBoardData.pdfDocUid) {
          this._tempPinnedPdfDocUids.add(s.pdfPageBoardData.pdfDocUid);
        }
        if (s.suspendedPdfBoardState && s.suspendedPdfBoardState.pdfPageBoardData && s.suspendedPdfBoardState.pdfPageBoardData.pdfDocUid) {
          this._tempPinnedPdfDocUids.add(s.suspendedPdfBoardState.pdfPageBoardData.pdfDocUid);
        }
        if (s.audioSyncData && s.audioSyncData.archivedPdfBoards && typeof s.audioSyncData.archivedPdfBoards === 'object') {
          Object.values(s.audioSyncData.archivedPdfBoards).forEach((ap) => {
            if (ap && ap.pdfDocUid) this._tempPinnedPdfDocUids.add(ap.pdfDocUid);
          });
        }
        this._forEachPdfCropRefInSlide(s, (ref) => {
          if (ref && ref.pdfDocUid) this._tempPinnedPdfDocUids.add(ref.pdfDocUid);
        });
      }
    }

    async _withBatchPinnedPdfDocUids(asyncFn) {
      if (!this._tempPinnedPdfDocUids) this._tempPinnedPdfDocUids = new Set();
      this._batchPdfPinDepth = (this._batchPdfPinDepth || 0) + 1;
      try {
        return await asyncFn();
      } finally {
        this._batchPdfPinDepth = Math.max(0, (this._batchPdfPinDepth || 1) - 1);
        if (this._batchPdfPinDepth === 0) {
          if (this._tempPinnedPdfDocUids) {
            this._tempPinnedPdfDocUids.clear();
          }
          if (this._pdfBytesByDocUid && this._pdfBytesByDocUid.size > 0 && typeof this._collectProtectedPdfDocUids === 'function') {
            const keep = this._collectProtectedPdfDocUids();
            for (const k of Array.from(this._pdfBytesByDocUid.keys())) {
              if (keep.has(k)) continue;
              this._pdfBytesByDocUid.delete(k);
              const oldDoc = this._embeddedPdfDocs && this._embeddedPdfDocs.get(k);
              if (this._embeddedPdfDocs) this._embeddedPdfDocs.delete(k);
              if (oldDoc && oldDoc !== this.pdfDoc && typeof oldDoc.destroy === 'function') {
                try { oldDoc.destroy(); } catch (_) { }
              }
            }
          }
        }
      }
    }

    _registerPdfBytesForDocUid(docUid, bytes, pdfDocProxy = null) {
      if (!docUid || !bytes) return;
      if (!this._pdfBytesByDocUid) this._pdfBytesByDocUid = new Map();
      if (!this._embeddedPdfDocs) this._embeddedPdfDocs = new Map();
      if ((this._batchPdfPinDepth || 0) > 0) {
        if (!this._tempPinnedPdfDocUids) this._tempPinnedPdfDocUids = new Set();
        this._tempPinnedPdfDocUids.add(docUid);
      }
      const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
      this._pdfBytesByDocUid.delete(docUid);
      this._pdfBytesByDocUid.set(docUid, u8);
      if (pdfDocProxy) {
        pdfDocProxy._graphlyDocUid = docUid;
        this._embeddedPdfDocs.delete(docUid);
        this._embeddedPdfDocs.set(docUid, pdfDocProxy);
      }
      if (this._pdfBytesByDocUid.size > 1) {
        const keep = this._collectProtectedPdfDocUids();
        keep.add(docUid);
        for (const k of Array.from(this._pdfBytesByDocUid.keys())) {
          if (keep.has(k)) continue;
          this._pdfBytesByDocUid.delete(k);
          const oldDoc = this._embeddedPdfDocs.get(k);
          this._embeddedPdfDocs.delete(k);
          if (oldDoc && oldDoc !== this.pdfDoc && typeof oldDoc.destroy === 'function') {
            try { oldDoc.destroy(); } catch (_) { }
          }
        }
      }
    }

    _getLivePdfDocForUid(docUid) {
      if (!docUid) return null;
      if (this.pdfDoc && this.pdfDoc._graphlyDocUid === docUid && typeof this.pdfDoc.getPage === 'function') {
        return this.pdfDoc;
      }
      if (this._embeddedPdfDocs && this._embeddedPdfDocs.has(docUid)) {
        const emb = this._embeddedPdfDocs.get(docUid);
        if (emb && typeof emb.getPage === 'function') return emb;
      }
      return null;
    }

    _hasLivePdfSourceForBoard(pbd) {
      if (!pbd || !pbd.pdfDocUid) return false;
      const uid = pbd.pdfDocUid;
      if (this._getLivePdfDocForUid(uid)) return true;
      if (this._pdfBytesByDocUid && this._pdfBytesByDocUid.has(uid)) return true;
      if (this._embeddedPdfDocPromises && this._embeddedPdfDocPromises.has(uid)) return true;
      return false;
    }

    async _mountEmbeddedPdfBytes(docUid, rawBytes) {
      if (!docUid || !rawBytes || typeof window === 'undefined' || !window.pdfjsLib) return null;
      const existing = this._getLivePdfDocForUid(docUid);
      if (existing) {
        this._registerPdfBytesForDocUid(docUid, rawBytes, existing);
        return existing;
      }
      if (!this._embeddedPdfDocPromises) this._embeddedPdfDocPromises = new Map();
      if (this._embeddedPdfDocPromises.has(docUid)) {
        return this._embeddedPdfDocPromises.get(docUid);
      }
      const u8 = rawBytes instanceof Uint8Array ? rawBytes : new Uint8Array(rawBytes);
      this._registerPdfBytesForDocUid(docUid, u8, null);
      const { cMapUrl, standardFontDataUrl } = this._getPdfJsFontResourceUrls();
      const mountPromise = window.pdfjsLib.getDocument({
        data: u8.slice(),
        cMapUrl,
        cMapPacked: true,
        standardFontDataUrl
      }).promise.then((pdf) => {
        if (pdf) {
          if (this._pdfBytesByDocUid && !this._pdfBytesByDocUid.has(docUid)) {
            if (pdf !== this.pdfDoc && typeof pdf.destroy === 'function') {
              try { pdf.destroy(); } catch (_) { }
            }
            return null;
          }
          pdf._graphlyDocUid = docUid;
          if (!this._embeddedPdfDocs) this._embeddedPdfDocs = new Map();
          this._embeddedPdfDocs.set(docUid, pdf);
        }
        return pdf || null;
      }).catch((err) => {
        console.warn('내장 PDF 마운트 실패:', err);
        return null;
      }).finally(() => {
        if (this._embeddedPdfDocPromises) this._embeddedPdfDocPromises.delete(docUid);
      });
      this._embeddedPdfDocPromises.set(docUid, mountPromise);
      return mountPromise;
    }

    async _getOrWaitLivePdfDocForUid(docUid) {
      if (!docUid) return null;
      const live = this._getLivePdfDocForUid(docUid);
      if (live) return live;
      if (this._embeddedPdfDocPromises && this._embeddedPdfDocPromises.has(docUid)) {
        return await this._embeddedPdfDocPromises.get(docUid);
      }
      if (this._pdfBytesByDocUid && this._pdfBytesByDocUid.has(docUid)) {
        return await this._mountEmbeddedPdfBytes(docUid, this._pdfBytesByDocUid.get(docUid));
      }
      return null;
    }

    _extractAndQueueEmbeddedPdfFromSlidesSync(slides) {
      if (!Array.isArray(slides) || !slides.length) return;
      const releasePins = this._acquireTransientSlidePdfDocPins(slides);
      try {
        const inspectCarrier = (carrier) => {
          if (!carrier || typeof carrier !== 'object') return;
          if ((this._batchPdfPinDepth || 0) > 0 && carrier.pdfDocUid) {
            if (!this._tempPinnedPdfDocUids) this._tempPinnedPdfDocUids = new Set();
            this._tempPinnedPdfDocUids.add(carrier.pdfDocUid);
          }
          if (typeof carrier._embeddedPdfBase64 === 'string' && carrier._embeddedPdfBase64.length > 32 && carrier.pdfDocUid) {
            try {
              if (!this._pdfBytesByDocUid || !this._pdfBytesByDocUid.has(carrier.pdfDocUid)) {
                const u8 = this._base64ToUint8ArrayFast(carrier._embeddedPdfBase64);
                if (u8 && u8.byteLength > 64) {
                  this._registerPdfBytesForDocUid(carrier.pdfDocUid, u8, null);
                  this._mountEmbeddedPdfBytes(carrier.pdfDocUid, u8);
                }
              } else if (!this._getLivePdfDocForUid(carrier.pdfDocUid)) {
                this._mountEmbeddedPdfBytes(carrier.pdfDocUid, this._pdfBytesByDocUid.get(carrier.pdfDocUid));
              }
              delete carrier._embeddedPdfBase64;
            } catch (_) { }
          } else if (carrier.pdfDocUid && this._pdfBytesByDocUid && this._pdfBytesByDocUid.has(carrier.pdfDocUid) && !this._getLivePdfDocForUid(carrier.pdfDocUid)) {
            this._mountEmbeddedPdfBytes(carrier.pdfDocUid, this._pdfBytesByDocUid.get(carrier.pdfDocUid));
          }
        };
        for (let i = 0; i < slides.length; i++) {
          const s = slides[i];
          if (!s) continue;
          inspectCarrier(s.pdfPageBoardData);
          if (s.suspendedPdfBoardState && s.suspendedPdfBoardState.pdfPageBoardData) {
            inspectCarrier(s.suspendedPdfBoardState.pdfPageBoardData);
          }
          if (s.audioSyncData && s.audioSyncData.archivedPdfBoards && typeof s.audioSyncData.archivedPdfBoards === 'object') {
            Object.values(s.audioSyncData.archivedPdfBoards).forEach((ap) => {
              inspectCarrier(ap);
            });
          }
          this._forEachPdfCropRefInSlide(s, (ref) => {
            inspectCarrier(ref);
          });
        }
      } finally {
        releasePins();
      }
    }

    async _mountEmbeddedPdfFromSlidesIfPresent(slides) {
      if (!Array.isArray(slides) || !slides.length) return;
      const releasePins = this._acquireTransientSlidePdfDocPins(slides);
      try {
        this._extractAndQueueEmbeddedPdfFromSlidesSync(slides);
        const uids = new Set();
        for (let i = 0; i < slides.length; i++) {
          const s = slides[i];
          if (!s) continue;
          if (s.pdfPageBoardData && s.pdfPageBoardData.pdfDocUid) uids.add(s.pdfPageBoardData.pdfDocUid);
          if (s.suspendedPdfBoardState && s.suspendedPdfBoardState.pdfPageBoardData && s.suspendedPdfBoardState.pdfPageBoardData.pdfDocUid) {
            uids.add(s.suspendedPdfBoardState.pdfPageBoardData.pdfDocUid);
          }
          if (s.audioSyncData && s.audioSyncData.archivedPdfBoards && typeof s.audioSyncData.archivedPdfBoards === 'object') {
            Object.values(s.audioSyncData.archivedPdfBoards).forEach((ap) => {
              if (ap && ap.pdfDocUid) uids.add(ap.pdfDocUid);
            });
          }
          this._forEachPdfCropRefInSlide(s, (ref) => {
            if (ref && ref.pdfDocUid) uids.add(ref.pdfDocUid);
          });
        }
        if (uids.size > 0) {
          await Promise.all(Array.from(uids).map((u) => this._getOrWaitLivePdfDocForUid(u)));
        }
      } finally {
        releasePins();
      }
    }

    async _ensurePdfLibLoaded() {
      if (typeof window !== 'undefined' && window.PDFLib && window.PDFLib.PDFDocument) {
        return window.PDFLib;
      }
      if (this._pdfLibLoadPromise) return this._pdfLibLoadPromise;
      const { isFileProtocol, pdfLibBaseHref } = this._getPdfJsFontResourceUrls();
      const scriptUrl = isFileProtocol
        ? 'https://cdn.jsdelivr.net/npm/@cantoo/pdf-lib@2.11.1/dist/pdf-lib.min.js'
        : new URL('pdf-lib.min.js', pdfLibBaseHref).href;
      this._pdfLibLoadPromise = new Promise((resolve, reject) => {
        const sc = document.createElement('script');
        sc.src = scriptUrl;
        sc.async = true;
        sc.onload = () => {
          if (window.PDFLib && window.PDFLib.PDFDocument) resolve(window.PDFLib);
          else reject(new Error('PDFLib_MISSING'));
        };
        sc.onerror = () => reject(new Error('PDFLib_LOAD_FAILED'));
        document.head.appendChild(sc);
      }).catch((err) => {
        this._pdfLibLoadPromise = null;
        throw err;
      });
      return this._pdfLibLoadPromise;
    }

    async _renderPdfDocPageToCanvas(pdfDocProxy, srcPageNum, targetMinPxW = 2400, opts = null) {
      if (!pdfDocProxy || typeof pdfDocProxy.getPage !== 'function') return null;
      const safePage = Math.max(1, Math.min(pdfDocProxy.numPages || 1, Number(srcPageNum) || 1));
      const docUid = pdfDocProxy._graphlyDocUid || '';
      const inflightKey = docUid ? `uid_${docUid}_${safePage}` : '';
      if (inflightKey) {
        if (!(this._pdfPageActiveRenderCountMap instanceof Map)) {
          this._pdfPageActiveRenderCountMap = new Map();
        }
        this._pdfPageActiveRenderCountMap.set(inflightKey, (this._pdfPageActiveRenderCountMap.get(inflightKey) || 0) + 1);
      }
      let page = null;
      try {
        page = await pdfDocProxy.getPage(safePage);
        const baseVp = page.getViewport({ scale: 1.0 });
        const forExport = Boolean(opts && opts.forExport === true);
        const forViewerPaper = Boolean(opts && opts.forViewerPaper === true);
        const isIOS = (typeof this.isIOSOrIPad === 'function') && this.isIOSOrIPad();
        const defaultMinPxW = isIOS ? 2400 : 2800;
        const maxNormalMinPxW = (isIOS && !forViewerPaper) ? 2400 : 2800;
        const effMinPxW = forExport
          ? Math.max(2800, Number(targetMinPxW) || 2800)
          : Math.min(maxNormalMinPxW, Math.max(1600, Number(targetMinPxW) || defaultMinPxW));
        const maxSidePx = forExport ? 4032 : (isIOS ? 2688 : 3584);
        const maxAreaPx = forExport ? 15500000 : (isIOS ? 5800000 : 10800000);
        const rawScale = Math.max(2.0, Math.min(4.7, effMinPxW / Math.max(1, baseVp.width)));
        const maxSideScale = maxSidePx / Math.max(1, baseVp.width, baseVp.height);
        const maxAreaScale = Math.sqrt(maxAreaPx / Math.max(1, baseVp.width * baseVp.height));
        const renderScale = Math.max(1.0, Math.min(rawScale, maxSideScale, maxAreaScale));
        const vp = page.getViewport({ scale: renderScale });
        const offC = document.createElement('canvas');
        offC.width = Math.round(vp.width);
        offC.height = Math.round(vp.height);
        const ctx = offC.getContext('2d', { alpha: false }) || offC.getContext('2d');
        if (ctx) {
          ctx.imageSmoothingEnabled = true;
          ctx.imageSmoothingQuality = 'high';
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, offC.width, offC.height);
          await page.render({ canvasContext: ctx, viewport: vp }).promise;
        }
        return offC;
      } finally {
        if (inflightKey && this._pdfPageActiveRenderCountMap instanceof Map) {
          const nextCnt = (this._pdfPageActiveRenderCountMap.get(inflightKey) || 1) - 1;
          if (nextCnt <= 0) this._pdfPageActiveRenderCountMap.delete(inflightKey);
          else this._pdfPageActiveRenderCountMap.set(inflightKey, nextCnt);
        }
        if (
          page &&
          typeof page.cleanup === 'function' &&
          typeof this._canSafelyCleanupPdfPage === 'function' &&
          this._canSafelyCleanupPdfPage(docUid, safePage)
        ) {
          try { page.cleanup(); } catch (_) { }
        }
      }
    }

    async _embedSubsetPdfIntoSlidesIfAvailable(slides, effFilter = null) {
      if (!Array.isArray(slides) || !slides.length) return slides;
      if (effFilter && effFilter.includeProblem === false) return slides;
      this._extractAndQueueEmbeddedPdfFromSlidesSync(slides);

      const pbdTargets = [];
      const cropTargets = [];
      let carrierPbd = null;
      let carrierCropRef = null;
      let fallbackAudioCropRef = null;
      let fallbackAudioPbd = null;
      for (let i = 0; i < slides.length; i++) {
        const s = slides[i];
        if (!s) continue;
        const addIfBacked = (pbd, allowCarrier) => {
          if (!pbd || !pbd.pdfDocUid) return;
          if (!this._pdfBytesByDocUid || !this._pdfBytesByDocUid.has(pbd.pdfDocUid)) return;
          pbdTargets.push(pbd);
          if (allowCarrier && !carrierPbd) carrierPbd = pbd;
        };
        addIfBacked(s.pdfPageBoardData, true);
        if (s.suspendedPdfBoardState && s.suspendedPdfBoardState.pdfPageBoardData) {
          addIfBacked(s.suspendedPdfBoardState.pdfPageBoardData, !carrierPbd);
        }
        if (s.audioSyncData && s.audioSyncData.archivedPdfBoards && typeof s.audioSyncData.archivedPdfBoards === 'object') {
          Object.values(s.audioSyncData.archivedPdfBoards).forEach((ap) => {
            addIfBacked(ap, false);
            if (!fallbackAudioPbd && ap && ap.pdfDocUid && this._pdfBytesByDocUid && this._pdfBytesByDocUid.has(ap.pdfDocUid)) {
              fallbackAudioPbd = ap;
            }
          });
        }
        this._forEachPdfCropRefInSlide(s, (ref, owner, kind) => {
          if (!ref || !ref.pdfDocUid) return;
          if (!this._pdfBytesByDocUid || !this._pdfBytesByDocUid.has(ref.pdfDocUid)) return;
          cropTargets.push({ ref, owner, kind });
          if (!carrierCropRef && (kind === 'primary' || kind === 'extra' || kind === 'stamp')) {
            carrierCropRef = ref;
          } else if (!fallbackAudioCropRef) {
            fallbackAudioCropRef = ref;
          }
        });
      }
      const carrierTarget = carrierPbd || carrierCropRef || fallbackAudioCropRef || fallbackAudioPbd;
      if ((!pbdTargets.length && !cropTargets.length) || !carrierTarget) return slides;

      try {
        const PDFLib = await this._ensurePdfLibLoaded();
        const subDoc = await PDFLib.PDFDocument.create();
        const loadedSrcDocs = new Map();
        const pageMap = new Map(); // `${uid}:${srcPage}` -> 1-based page in subDoc
        const orderedRequests = [];

        const enqueuePageReq = (uid, srcPageRaw) => {
          const srcPage = Math.max(1, Number(srcPageRaw) || 1);
          const mapKey = `${uid}:${srcPage}`;
          if (!pageMap.has(mapKey)) {
            pageMap.set(mapKey, 0);
            orderedRequests.push({ uid, srcPage, mapKey });
          }
        };

        for (let i = 0; i < pbdTargets.length; i++) {
          const pbd = pbdTargets[i];
          enqueuePageReq(pbd.pdfDocUid, pbd.pdfSourcePageNum || pbd.pageNum || 1);
        }
        for (let i = 0; i < cropTargets.length; i++) {
          const ct = cropTargets[i];
          enqueuePageReq(ct.ref.pdfDocUid, ct.ref.pageNum || 1);
        }

        let nextSubPageNum = 1;
        // 동일 원본 문서 단위로 묶어 copyPages 배치 실행
        const byUid = new Map();
        for (let i = 0; i < orderedRequests.length; i++) {
          const req = orderedRequests[i];
          if (!byUid.has(req.uid)) byUid.set(req.uid, []);
          byUid.get(req.uid).push(req);
        }

        for (const [uid, reqList] of byUid.entries()) {
          const srcBytes = this._pdfBytesByDocUid.get(uid);
          if (!srcBytes) throw new Error('MISSING_SRC_PDF_BYTES');
          let srcDoc = loadedSrcDocs.get(uid);
          if (!srcDoc) {
            srcDoc = await PDFLib.PDFDocument.load(srcBytes, { password: '', ignoreEncryption: true });
            loadedSrcDocs.set(uid, srcDoc);
          }
          const maxP = srcDoc.getPageCount();
          const zeroBasedIndices = reqList.map((r) => Math.max(0, Math.min(maxP - 1, r.srcPage - 1)));
          const copiedPages = await subDoc.copyPages(srcDoc, zeroBasedIndices);
          for (let j = 0; j < copiedPages.length; j++) {
            subDoc.addPage(copiedPages[j]);
            pageMap.set(reqList[j].mapKey, nextSubPageNum++);
          }
        }

        const subBytes = await subDoc.save();
        if (!subBytes || subBytes.byteLength < 64) throw new Error('EMPTY_SUBSET_PDF');

        const newSubDocUid = `pdfsub_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
        // 저장 전 PDF.js 파싱 가능 여부 자가 검증 (무결성 100% 보장)
        const verifiedProxy = await this._mountEmbeddedPdfBytes(newSubDocUid, subBytes);
        if (!verifiedProxy || !verifiedProxy.numPages) throw new Error('SUBSET_VERIFY_FAILED');
        const testPage1 = await verifiedProxy.getPage(1);
        if (!testPage1) throw new Error('SUBSET_PAGE1_FAILED');

        const b64Str = this._uint8ArrayToBase64Fast(subBytes);
        for (let i = 0; i < pbdTargets.length; i++) {
          const pbd = pbdTargets[i];
          const oldKey = `${pbd.pdfDocUid}:${Math.max(1, Number(pbd.pdfSourcePageNum) || Number(pbd.pageNum) || 1)}`;
          const mappedSubPage = pageMap.get(oldKey) || 1;
          pbd.pdfDocUid = newSubDocUid;
          pbd.pdfSourcePageNum = mappedSubPage;
          pbd.dataUrl = '';
          delete pbd._embeddedPdfBase64;
        }
        for (let i = 0; i < cropTargets.length; i++) {
          const { ref, owner, kind } = cropTargets[i];
          const oldKey = `${ref.pdfDocUid}:${Math.max(1, Number(ref.pageNum) || 1)}`;
          const mappedSubPage = pageMap.get(oldKey) || 1;
          ref.pdfDocUid = newSubDocUid;
          ref.pageNum = mappedSubPage;
          delete ref._embeddedPdfBase64;
          if (owner && typeof owner === 'object') {
            if (kind === 'primary') {
              owner.pdfCropRef = ref;
              if (owner.problemCardData && typeof owner.problemCardData === 'object') {
                owner.problemCardData.pdfCropRef = { ...ref };
              }
              owner.imgSrc = '';
            } else if (kind === 'extra' || kind === 'stamp' || kind === 'audioPool' || kind === 'audioStamp' || kind === 'audioErasedStamp') {
              owner.dataUrl = '';
            }
          }
        }
        carrierTarget._embeddedPdfBase64 = b64Str;
        return slides;
      } catch (err) {
        console.warn('PDF 벡터 발췌 폴백(고해상도 이미지 저장 전환):', err);
        for (let i = 0; i < pbdTargets.length; i++) {
          const pbd = pbdTargets[i];
          if (pbd.dataUrl && !String(pbd.dataUrl).startsWith('blob:')) continue;
          const liveDoc = await this._getOrWaitLivePdfDocForUid(pbd.pdfDocUid);
          if (liveDoc) {
            const cv = await this._renderPdfDocPageToCanvas(liveDoc, pbd.pdfSourcePageNum || pbd.pageNum || 1, 2800, { forExport: true });
            if (cv) {
              this._syncPdfBoardResolvedAspectIfNeeded(pbd, cv);
              pbd.dataUrl = this.encodeCanvasSmartWebP(cv, 0.88, true);
              try { cv.width = 1; cv.height = 1; } catch (_) { }
            }
          }
        }
        for (let i = 0; i < cropTargets.length; i++) {
          const { ref, owner, kind } = cropTargets[i];
          if (!owner) continue;
          const curStr = (kind === 'primary') ? (owner.imgSrc || '') : (owner.dataUrl || '');
          if (curStr && curStr.startsWith('data:image/')) continue;
          const liveDoc = await this._getOrWaitLivePdfDocForUid(ref.pdfDocUid);
          if (liveDoc) {
            const page = await liveDoc.getPage(Math.max(1, Math.min(liveDoc.numPages || 1, ref.pageNum || 1))).catch(() => null);
            if (page && ref.normCrop) {
              const baseVp = page.getViewport({ scale: 1.0 });
              const nc = ref.normCrop;
              const sc = Math.min(3.5, 1800 / Math.max(1, nc.nw * baseVp.width));
              const vp = page.getViewport({ scale: sc, offsetX: -nc.nx * baseVp.width * sc, offsetY: -nc.ny * baseVp.height * sc });
              const cv = document.createElement('canvas');
              cv.width = Math.max(2, Math.round(nc.nw * baseVp.width * sc));
              cv.height = Math.max(2, Math.round(nc.nh * baseVp.height * sc));
              const cctx = cv.getContext('2d', { alpha: false }) || cv.getContext('2d');
              if (cctx) {
                cctx.fillStyle = '#ffffff';
                cctx.fillRect(0, 0, cv.width, cv.height);
                await page.render({ canvasContext: cctx, viewport: vp }).promise.catch(() => { });
                const fallbackUrl = this.encodeCanvasSmartWebP(cv, 0.88, true);
                if (kind === 'primary') owner.imgSrc = fallbackUrl;
                else owner.dataUrl = fallbackUrl;
              }
              try { cv.width = 1; cv.height = 1; } catch (_) { }
            }
          }
        }
        return slides;
      }
    }

    setLessonTeachingMode(mode) {
      if (mode === 'page' || mode === 'crop') {
        this.lessonTeachingMode = mode;
      } else {
        this.lessonTeachingMode = null;
      }
      if (this.lessonTeachingMode === 'page') {
        if (this.isPdfCropModeActive) {
          this.togglePdfCropMode(false);
        }
      }
      this.syncCloudHubRailLockUI();
      this.syncPdfModalModeUI();
      this.syncLessonPlaylistNavBarUI();
    }

    _hideLockedFileImportHint() {
      const pill = (typeof document !== 'undefined') ? document.getElementById('lockedImportHintPill') : null;
      if (!pill) return;
      if (pill._hideTimer) {
        clearTimeout(pill._hideTimer);
        pill._hideTimer = null;
      }
      pill.classList.remove('show');
    }

    _showLockedFileImportHint() {
      if (typeof document === 'undefined' || !document.body) return;
      const btnImport = document.getElementById('btnPdfImport');
      if (!btnImport) return;
      let pill = document.getElementById('lockedImportHintPill');
      if (!pill) {
        pill = document.createElement('div');
        pill.id = 'lockedImportHintPill';
        pill.className = 'locked-import-hint-pill';
        pill.setAttribute('aria-live', 'polite');
        document.body.appendChild(pill);
        window.addEventListener('pointerdown', (ev) => {
          if (!pill.classList.contains('show')) return;
          if (ev.target && ev.target.closest && ev.target.closest('#btnPdfImport')) return;
          this._hideLockedFileImportHint();
        }, { passive: true, capture: true });
      }
      pill.textContent = (this.lessonTeachingMode === 'page')
        ? '페이지 추가는 우상단 [+] · 새 파일은 초기화 후 열기'
        : '문제 추가는 우상단 [+] · 새 파일은 초기화 후 열기';
      const rect = btnImport.getBoundingClientRect();
      pill.style.left = `${Math.round(rect.right + 10)}px`;
      pill.style.top = `${Math.round(rect.top + rect.height * 0.5)}px`;
      if (pill._hideTimer) clearTimeout(pill._hideTimer);
      pill.classList.remove('show');
      void pill.offsetWidth;
      pill.classList.add('show');
      pill._hideTimer = setTimeout(() => {
        pill._hideTimer = null;
        pill.classList.remove('show');
      }, 1800);
    }

    syncCloudHubRailLockUI() {
      const btnImport = document.getElementById('btnPdfImport');
      const btnCloudHub = document.getElementById('btnCloudHub');
      const isLocked = (this.lessonTeachingMode === 'crop' || this.lessonTeachingMode === 'page');
      if (!isLocked && !this.isPdfModalOpen && typeof this.hasAnyWorkspaceContent === 'function' && !this.hasAnyWorkspaceContent()) {
        this._activeLessonPdfDocUid = null;
        this._suppressStaleIdbPdfForImportedDeck = false;
      }
      this._hideLockedFileImportHint();
      if (btnImport) {
        btnImport.classList.remove('rail-btn-locked-disabled');
        if (typeof this.syncShortcutTooltipsAndGuideUI === 'function' && typeof this.getShortcutDefinitions === 'function') {
          const eff = (typeof this._getEffectiveShortcutsMap === 'function') ? this._getEffectiveShortcutsMap(this.customShortcuts) : null;
          const curKey = String((eff && eff.pdf_open_or_crop) || '').trim();
          const keyLabel = (curKey && typeof this.formatShortcutKeyForDisplay === 'function') ? ` (${this.formatShortcutKeyForDisplay(curKey)})` : '';
          btnImport.title = `파일 열기${keyLabel}`;
        } else {
          btnImport.title = '파일 열기';
        }
      }
      if (btnCloudHub) {
        btnCloudHub.classList.remove('rail-btn-locked-disabled');
        btnCloudHub.title = '클라우드 보관함';
      }
    }

    syncPdfModalModeUI() {
      const batchAddedCount = Array.isArray(this._pdfBatchSessionRecords) ? this._pdfBatchSessionRecords.length : 0;
      const isBatchMode = Boolean(this._isPdfBatchCropMode);
      const isCropActive = Boolean(this.isPdfCropModeActive);
      const isInCropFlow = isCropActive || isBatchMode || (batchAddedCount > 0);

      // 단건 [영역 캡처] 버튼: 아직 연속 캡처 슬라이드가 쌓이기 전(0개)일 때 노출
      const showSingleCropBtn = (batchAddedCount === 0);
      // [연속 캡처] 그룹: 영역 캡처/연속 캡처가 활성화되었거나 연속 캡처 슬라이드가 쌓였을 때 [페이지 삽입] 자리와 맞교대 노출
      const showBatchGroup = isInCropFlow;
      // [페이지 삽입] 그룹: 영역 캡처 흐름이 아닐 때 노출 ([영역 캡처] 클릭 시 즉시 숨겨져 246px 공간 확보, 캡처 해제 시 즉시 복귀)
      const showPageBtn = !isInCropFlow;

      const btnCropToggle = document.getElementById('btnPdfCropToggle');
      const batchGroup = document.getElementById('pdfBatchCropGroup');
      const btnBatchToggle = document.getElementById('btnPdfBatchCropToggle');
      const btnBatchUndo = document.getElementById('btnPdfBatchUndo');
      const btnBatchGoBoard = document.getElementById('btnPdfBatchGoBoard');
      const lblBatchGoBoard = document.getElementById('lblPdfBatchGoBoard');
      const insertGroup = document.getElementById('pdfPageInsertGroup');
      const btnOpenFullPage = document.getElementById('btnPdfOpenFullPage');

      const singleBtnActive = Boolean(isCropActive && !isBatchMode);
      const batchBtnActive = Boolean(isCropActive && isBatchMode);

      if (btnCropToggle) {
        btnCropToggle.style.display = showSingleCropBtn ? 'inline-flex' : 'none';
        btnCropToggle.classList.toggle('active', singleBtnActive);
        btnCropToggle.setAttribute('aria-pressed', singleBtnActive ? 'true' : 'false');
      }
      if (batchGroup) {
        batchGroup.style.display = showBatchGroup ? 'inline-flex' : 'none';
      }
      if (btnBatchToggle) {
        btnBatchToggle.classList.toggle('active', batchBtnActive);
        btnBatchToggle.setAttribute('aria-pressed', batchBtnActive ? 'true' : 'false');
      }
      if (btnBatchUndo) {
        btnBatchUndo.style.display = (batchAddedCount > 0) ? 'inline-flex' : 'none';
      }
      if (btnBatchGoBoard) {
        btnBatchGoBoard.style.display = (batchAddedCount > 0) ? 'inline-flex' : 'none';
      }
      if (lblBatchGoBoard && batchAddedCount > 0) {
        lblBatchGoBoard.textContent = `캔버스로 (${batchAddedCount})`;
      }
      if (insertGroup) {
        insertGroup.style.display = showPageBtn ? 'inline-flex' : 'none';
      } else if (btnOpenFullPage) {
        btnOpenFullPage.style.display = showPageBtn ? 'inline-flex' : 'none';
      }
      this.syncPdfPageRangeInsertUI();
    }

    handleSinglePdfCropButtonClick() {
      if (this._isPdfBatchCropMode && (!Array.isArray(this._pdfBatchSessionRecords) || this._pdfBatchSessionRecords.length === 0)) {
        // 아직 0개 캡처 상태에서 [연속 캡처] 켜짐 -> [영역 캡처] 클릭 시 단건 캡처 모드로 전환
        this._isPdfBatchCropMode = false;
        this.togglePdfCropMode(true, { silentToast: true });
        this.showToast('✂️ 단건 영역 캡처: 1개 드래그 즉시 캔버스로 이동합니다');
        return;
      }
      this._isPdfBatchCropMode = false;
      this.togglePdfCropMode();
    }

    handleBatchPdfCropButtonClick() {
      this._appendToCurrentSlideOnNextCrop = false;
      const addedCount = Array.isArray(this._pdfBatchSessionRecords) ? this._pdfBatchSessionRecords.length : 0;
      if (!this._isPdfBatchCropMode) {
        this._isPdfBatchCropMode = true;
        this.togglePdfCropMode(true, { silentToast: true });
        this.showToast('📑 연속 캡처 켜짐: 드래그마다 슬라이드로 추가되고 이동 상태로 전환됩니다 (단축키 X)');
        return;
      }
      if (this.isPdfCropModeActive) {
        // 드래그 대기 중에 다시 누르면 이동 상태로 전환 (이미 추가한 슬라이드가 없으면 초기 상태로 복귀)
        if (addedCount === 0) {
          this._isPdfBatchCropMode = false;
        }
        this.togglePdfCropMode(false, { silentToast: true });
        this.showToast(addedCount > 0
          ? '✋ 이동 상태: 다음 문제로 옮긴 뒤 [연속 캡처 (X)]를 눌러 계속 추가하세요'
          : '✋ 연속 캡처 꺼짐: 드래그하여 PDF 화면을 이동할 수 있습니다');
      } else {
        this.togglePdfCropMode(true, { silentToast: true });
        this.showToast('📑 문제 영역을 드래그하면 다음 슬라이드로 자동 추가됩니다');
      }
    }

    _clearPdfBatchCropOverlays() {
      const container = (typeof document !== 'undefined') ? document.getElementById('pdfPagesContainer') : null;
      if (!container) return;
      container.querySelectorAll('.pdf-batch-captured-mark').forEach((el) => {
        if (el && el.parentNode) el.parentNode.removeChild(el);
      });
    }

    _renderPdfBatchCropOverlays() {
      this._clearPdfBatchCropOverlays();
      const recs = Array.isArray(this._pdfBatchSessionRecords) ? this._pdfBatchSessionRecords : [];
      if (recs.length === 0 || !this.pdfDoc) return;
      const curDocUid = this.pdfDoc._graphlyDocUid || '';
      for (let i = 0; i < recs.length; i++) {
        const rec = recs[i];
        if (!rec || !rec.normCrop || !rec.pageNum) continue;
        if (curDocUid && rec.pdfDocUid && rec.pdfDocUid !== curDocUid) continue;
        const wrapper = document.getElementById(`pdfPageWrapper_${rec.pageNum}`);
        if (!wrapper) continue;
        const mark = document.createElement('div');
        mark.className = 'pdf-batch-captured-mark';
        mark.style.left = `${(rec.normCrop.nx * 100).toFixed(3)}%`;
        mark.style.top = `${(rec.normCrop.ny * 100).toFixed(3)}%`;
        mark.style.width = `${(rec.normCrop.nw * 100).toFixed(3)}%`;
        mark.style.height = `${(rec.normCrop.nh * 100).toFixed(3)}%`;
        const badge = document.createElement('span');
        badge.className = 'pdf-batch-captured-badge';
        badge.textContent = `✓ #${rec.slideNum}`;
        mark.appendChild(badge);
        wrapper.appendChild(mark);
      }
    }

    undoLastPdfBatchCrop() {
      const recs = Array.isArray(this._pdfBatchSessionRecords) ? this._pdfBatchSessionRecords : [];
      if (recs.length === 0) return false;
      const removed = recs.pop();
      let removedAtIdx = -1;
      if (Array.isArray(this.lessonPlaylistSlides) && this.lessonPlaylistSlides.length > 0) {
        if (removed && removed.slideUid) {
          removedAtIdx = this.lessonPlaylistSlides.findIndex(s => s && s.slideUid === removed.slideUid);
        }
        if (removedAtIdx < 0 && removed && typeof removed.slideIdx === 'number' && removed.slideIdx >= 0 && removed.slideIdx < this.lessonPlaylistSlides.length) {
          removedAtIdx = removed.slideIdx;
        }
        if (removedAtIdx >= 0 && removedAtIdx < this.lessonPlaylistSlides.length) {
          this.lessonPlaylistSlides.splice(removedAtIdx, 1);
        } else {
          removedAtIdx = this.lessonPlaylistSlides.length - 1;
          this.lessonPlaylistSlides.pop();
        }
        if (typeof this._pdfBatchInsertCursor === 'number' && removedAtIdx >= 0) {
          this._pdfBatchInsertCursor = Math.max(0, Math.min(this.lessonPlaylistSlides.length, removedAtIdx));
        }
        this._renumberDefaultPlaylistSlideTitles();
        if (typeof this._remapPlaylistAudioNextSlideIndices === 'function') {
          this._remapPlaylistAudioNextSlideIndices(this.lessonPlaylistSlides);
        }
        if (recs.length > 0) {
          recs.forEach((r) => {
            if (!r || !r.slideUid) return;
            const latestIdx = this.lessonPlaylistSlides.findIndex(s => s && s.slideUid === r.slideUid);
            if (latestIdx >= 0) {
              r.slideIdx = latestIdx;
              r.slideNum = latestIdx + 1;
            }
          });
        }
      }

      if (recs.length === 0 && this._pdfBatchPreSessionState) {
        const pre = this._pdfBatchPreSessionState;
        this._pdfBatchInsertCursor = null;
        if (!pre.audioSegmentFinalized) {
          this.lessonTeachingMode = pre.prevTeachingMode;
          this._isReplacingViaNextCrop = Boolean(pre.prevReplacingFlag);
          this.isLessonPlaylistActive = Boolean(pre.wasPlaylistActive);
          this.lessonPlaylistSlides = Array.isArray(pre.prevSlides) ? this._fastCloneSlideValue(pre.prevSlides) : [];
          this.lessonPlaylistIndex = pre.prevPlaylistIndex || 0;
          if (pre.initialWorkspaceSlide) {
            this.deserializeFullSlideState(pre.initialWorkspaceSlide);
          }
          this._pdfBatchPreSessionState = null;
        } else {
          // 녹음 중 기존 슬라이드가 이미 아카이브 마감된 경우 원래 작업하던 슬라이드 인덱스로 정확히 복원
          const maxValidIdx = Math.max(0, (this.lessonPlaylistSlides ? this.lessonPlaylistSlides.length : 1) - 1);
          const fallbackIdx = (typeof pre.prevPlaylistIndex === 'number') ? pre.prevPlaylistIndex : maxValidIdx;
          this.lessonPlaylistIndex = Math.max(0, Math.min(maxValidIdx, fallbackIdx));
          if (this.lessonPlaylistSlides && this.lessonPlaylistSlides[this.lessonPlaylistIndex]) {
            this.deserializeFullSlideState(this.lessonPlaylistSlides[this.lessonPlaylistIndex]);
          }
        }
        this.syncCloudHubRailLockUI();
      } else if (Array.isArray(this.lessonPlaylistSlides) && this.lessonPlaylistSlides.length > 0) {
        const lastRec = recs.length > 0 ? recs[recs.length - 1] : null;
        const nextFocusIdx = (lastRec && typeof lastRec.slideIdx === 'number')
          ? lastRec.slideIdx
          : (this.lessonPlaylistSlides.length - 1);
        this.lessonPlaylistIndex = Math.max(0, Math.min(this.lessonPlaylistSlides.length - 1, nextFocusIdx));
      }

      this._renderPdfBatchCropOverlays();
      this.syncLessonPlaylistNavBarUI();
      this.syncPdfModalModeUI();
      this.showToast(`↩ 방금 캡처한 #${removed ? removed.slideNum : ''} 슬라이드를 취소했습니다`);
      return true;
    }

    finishPdfBatchCropOrClose() {
      const recs = Array.isArray(this._pdfBatchSessionRecords) ? this._pdfBatchSessionRecords.slice() : [];
      const pre = this._pdfBatchPreSessionState || null;
      const hadFinalizedInModal = Boolean(
        this.isAudioRecording &&
        ((pre && pre.audioSegmentFinalized) || this._alreadyArchivedBeforePdfModal)
      );
      const shouldAutoUnpause = Boolean(this._autoPausedByPdfModal || this._autoPausedByAppBackground);
      const archivedPrevIdx = (pre && typeof pre.prevPlaylistIndex === 'number')
        ? pre.prevPlaylistIndex
        : (typeof this._lastPdfModalArchivedSlideIdx === 'number' ? this._lastPdfModalArchivedSlideIdx : null);

      this._isPdfBatchCropMode = false;
      this._pdfBatchSessionRecords = [];
      this._pdfBatchPreSessionState = null;
      this._pdfBatchInsertCursor = null;
      this._appendToCurrentSlideOnNextCrop = false;
      this._clearPdfBatchCropOverlays();

      if (recs.length === 0) {
        // 녹음 중 1번째 캡처로 아카이브했다가 Ctrl+Z로 취소하고 나가는 예외 케이스 보호
        this._isReplacingViaNextCrop = false;
        this._isAudioWaitingForNextSlideSetup = false;
        this._alreadyArchivedBeforePdfModal = false;
        this._lastPdfModalArchivedSlideIdx = null;
        if (hadFinalizedInModal) {
          if (typeof archivedPrevIdx === 'number' && Array.isArray(this.lessonPlaylistSlides) && this.lessonPlaylistSlides.length > 0) {
            const restoredIdx = Math.max(0, Math.min(this.lessonPlaylistSlides.length - 1, archivedPrevIdx));
            if (this.lessonPlaylistIndex !== restoredIdx) {
              this.lessonPlaylistIndex = restoredIdx;
              if (this.lessonPlaylistSlides[restoredIdx]) {
                this.deserializeFullSlideState(this.lessonPlaylistSlides[restoredIdx]);
              }
            }
          }
          if (shouldAutoUnpause) {
            const pausedDelta = (this.isAudioRecordPaused && this.audioRecordPauseStartMs)
              ? Math.max(0, performance.now() - this.audioRecordPauseStartMs)
              : 0;
            this.audioRecordTotalPausedMs = (this.audioRecordTotalPausedMs || 0) + pausedDelta;
            this.audioSessionTotalPausedMs = (this.audioSessionTotalPausedMs || 0) + pausedDelta;
            this._autoPausedByPdfModal = false;
            this._autoPausedByAppBackground = false;
            this._isAudioRecMenuOpen = false;
            this.isAudioRecordPaused = false;
            this.audioRecordPauseStartMs = 0;
          }
          this.closePdfModal({ skipAutoResumeAudio: true });
          if (typeof this._beginNextSlideAudioSegmentAfterSwitch === 'function') {
            this._beginNextSlideAudioSegmentAfterSwitch();
          }
          this.syncLessonPlaylistNavBarUI();
          this.render();
          return;
        }
        this.closePdfModal();
        return;
      }

      this._isReplacingViaNextCrop = false;
      const firstRec = recs[0];
      let resolvedFirstIdx = (firstRec && firstRec.slideUid && Array.isArray(this.lessonPlaylistSlides))
        ? this.lessonPlaylistSlides.findIndex(s => s && s.slideUid === firstRec.slideUid)
        : -1;
      if (resolvedFirstIdx < 0 && firstRec && typeof firstRec.slideIdx === 'number') {
        resolvedFirstIdx = firstRec.slideIdx;
      }
      const targetIdx = (Array.isArray(this.lessonPlaylistSlides) && this.lessonPlaylistSlides.length > 0)
        ? Math.max(0, Math.min(this.lessonPlaylistSlides.length - 1, Math.max(0, resolvedFirstIdx)))
        : 0;
      this.lessonPlaylistIndex = targetIdx;
      this.isLessonPlaylistActive = true;

      if (Array.isArray(this.lessonPlaylistSlides) && this.lessonPlaylistSlides[targetIdx]) {
        this.deserializeFullSlideState(this.lessonPlaylistSlides[targetIdx]);
      }

      if (!this.isAudioRecording && pre && pre.batchPreFullSnap && typeof this._injectPostSlideDeleteUndoEntry === 'function') {
        this._injectPostSlideDeleteUndoEntry(
          pre.batchPreFullSnap,
          recs.length > 1
            ? `↺ 연속 캡처한 ${recs.length}개의 캔버스를 취소했습니다`
            : '↺ 추가한 캡처 캔버스를 취소했습니다',
          '↻ 연속 캡처 캔버스 다시 추가됨'
        );
      }

      if (hadFinalizedInModal) {
        const isManualPaused = Boolean(this.isAudioRecordPaused && !shouldAutoUnpause);
        if (!isManualPaused && typeof archivedPrevIdx === 'number' && Array.isArray(this.lessonPlaylistSlides)) {
          const prevSlide = this.lessonPlaylistSlides[archivedPrevIdx];
          const tgtSlide = this.lessonPlaylistSlides[targetIdx];
          if (prevSlide && prevSlide.audioSyncData && Array.isArray(prevSlide.audioSyncData.audioSegments) && prevSlide.audioSyncData.audioSegments.length > 0 && tgtSlide) {
            const tgtUid = (typeof this._ensureSlideHasUid === 'function')
              ? this._ensureSlideHasUid(tgtSlide)
              : (tgtSlide.slideUid || '');
            const lastSeg = prevSlide.audioSyncData.audioSegments[prevSlide.audioSyncData.audioSegments.length - 1];
            if (lastSeg && archivedPrevIdx !== targetIdx) {
              lastSeg.nextSlideIdx = targetIdx;
              lastSeg.nextSlideUid = tgtUid;
              lastSeg.nextSlideStartMs = 0;
            }
          }
        }
        if (shouldAutoUnpause) {
          const pausedDelta = (this.isAudioRecordPaused && this.audioRecordPauseStartMs)
            ? Math.max(0, performance.now() - this.audioRecordPauseStartMs)
            : 0;
          this.audioRecordTotalPausedMs = (this.audioRecordTotalPausedMs || 0) + pausedDelta;
          this.audioSessionTotalPausedMs = (this.audioSessionTotalPausedMs || 0) + pausedDelta;
          this._autoPausedByPdfModal = false;
          this._autoPausedByAppBackground = false;
          this._isAudioRecMenuOpen = false;
          this.isAudioRecordPaused = false;
          this.audioRecordPauseStartMs = 0;
        }
      }

      this.closePdfModal({ skipAutoResumeAudio: hadFinalizedInModal });

      this._isAudioWaitingForNextSlideSetup = false;
      this._alreadyArchivedBeforePdfModal = false;
      this._lastPdfModalArchivedSlideIdx = null;
      if (hadFinalizedInModal && typeof this._beginNextSlideAudioSegmentAfterSwitch === 'function') {
        this._beginNextSlideAudioSegmentAfterSwitch();
      }

      if (!this.isInkMode && typeof this.toggleInkMode === 'function') {
        this.toggleInkMode(true);
      }
      this.setActiveInkTool('pen');
      this.syncLessonPlaylistNavBarUI();
      this.render();

      if (recs.length === 1) {
        this.showToast(`✂️ p.${firstRec.pageNum} 문제가 고정되었습니다! 문제 위나 빈 캔버스 어디든 바로 필기하세요.`);
      } else {
        this.showToast(`📑 ${recs.length}개 문제를 슬라이드로 추가했습니다! [${targetIdx + 1}번 캔버스]부터 바로 수업하세요.`);
      }
    }

    _preparePdfModalCloseBeforeImageImport() {
      const hadBatchRecs = Array.isArray(this._pdfBatchSessionRecords) && this._pdfBatchSessionRecords.length > 0;
      if (!this.isPdfModalOpen && !hadBatchRecs) return;
      const savedAppend = Boolean(this._appendToCurrentSlideOnNextCrop);
      const savedReplace = Boolean(this._isReplacingViaNextCrop);
      const lastBatchRec = hadBatchRecs
        ? this._pdfBatchSessionRecords[this._pdfBatchSessionRecords.length - 1]
        : null;
      if (hadBatchRecs) {
        this.finishPdfBatchCropOrClose();
        if (lastBatchRec && lastBatchRec.slideUid && Array.isArray(this.lessonPlaylistSlides)) {
          const lastIdx = this.lessonPlaylistSlides.findIndex(s => s && s.slideUid === lastBatchRec.slideUid);
          if (lastIdx >= 0) {
            this.lessonPlaylistIndex = lastIdx;
            if (this.lessonPlaylistSlides[lastIdx]) {
              this.deserializeFullSlideState(this.lessonPlaylistSlides[lastIdx]);
            }
          }
        }
      } else if (this.isPdfModalOpen) {
        this.closePdfModal();
        this._appendToCurrentSlideOnNextCrop = savedAppend;
        this._isReplacingViaNextCrop = savedReplace;
      }
    }

    handlePdfModalKeyDown(e) {
      if (!e || !this.isPdfModalOpen) return false;
      const batchAddedCount = Array.isArray(this._pdfBatchSessionRecords) ? this._pdfBatchSessionRecords.length : 0;

      // 0. PC 설치 버전 스크린 판서 단축키(기본 F9) 호환 유지
      if (
        typeof window !== 'undefined' &&
        window.__GRAPHLY_DESKTOP__ &&
        window.__GRAPHLY_DESKTOP__.isDesktopApp &&
        this.pcScreenAnnotateHotkey &&
        typeof this.normalizeShortcutEventToKey === 'function'
      ) {
        const deskKey = this.normalizeShortcutEventToKey(e);
        if (deskKey && deskKey.toUpperCase() === String(this.pcScreenAnnotateHotkey).trim().toUpperCase()) {
          e.preventDefault();
          if (!e.repeat && typeof this.toggleScreenAnnotateMode === 'function') {
            this.toggleScreenAnnotateMode();
          }
          return true;
        }
      }

      // 1. Escape: 드래그 취소 -> 캡처 대기 해제 -> 모달 닫기(연속 캡처분이 있으면 첫 추가 슬라이드로 복귀)
      if (e.key === 'Escape') {
        e.preventDefault();
        if (this.isPdfCropping) {
          this._abortActivePdfCropDrag();
          return true;
        }
        if (this.isPdfCropModeActive) {
          if (batchAddedCount === 0) {
            this._isPdfBatchCropMode = false;
          }
          this.togglePdfCropMode(false, { keepBatchMode: batchAddedCount > 0 });
          return true;
        }
        this.finishPdfBatchCropOrClose();
        return true;
      }

      // 2. Enter: 연속 캡처한 슬라이드가 1개 이상 있을 때 즉시 캔버스로 이동 (헤더 버튼 포커스 중복 클릭 차단)
      if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        if (batchAddedCount > 0) {
          e.preventDefault();
          e.stopPropagation();
          if (!e.repeat) {
            this.finishPdfBatchCropOrClose();
          }
          return true;
        }
        return false;
      }

      // 3. Ctrl+Z / Cmd+Z: 방금 추가한 연속 캡처 슬라이드 취소 (뒤쪽 칠판 Undo 오작동 원천 차단)
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && (e.code === 'KeyZ' || e.key === 'z' || e.key === 'Z')) {
        e.preventDefault();
        if (!e.repeat && batchAddedCount > 0) {
          this.undoLastPdfBatchCrop();
        }
        return true;
      }

      // 4. 페이지 이동: PageUp / PageDown / [ / ]
      if (!e.ctrlKey && !e.metaKey && !e.altKey) {
        if (e.key === 'PageUp' || e.key === '[') {
          e.preventDefault();
          this.scrollToPdfPage((this.pdfCurrentPage || 1) - 1);
          return true;
        }
        if (e.key === 'PageDown' || e.key === ']') {
          e.preventDefault();
          this.scrollToPdfPage((this.pdfCurrentPage || 1) + 1);
          return true;
        }
      }

      // 5. X 키: PDF 창 전용 [연속 캡처] 즉시 켜기 / 전환 (한/영 상태 무관 물리 키코드 인식)
      if (!e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey && (e.code === 'KeyX' || e.key === 'x' || e.key === 'X')) {
        e.preventDefault();
        if (!e.repeat) {
          this.handleBatchPdfCropButtonClick();
        }
        return true;
      }

      // 6. C 키(또는 사용자 지정 파일열기/캡처 키) 및 줌(+ / -) / 전체화면 단축키 연동
      const pressedKey = (typeof this.normalizeShortcutEventToKey === 'function')
        ? this.normalizeShortcutEventToKey(e)
        : '';
      if (pressedKey) {
        const eff = (typeof this._getEffectiveShortcutsMap === 'function')
          ? this._getEffectiveShortcutsMap(this.customShortcuts)
          : null;
        const pUpper = pressedKey.toUpperCase();
        const cropKey = String((eff && eff.pdf_open_or_crop) || 'C').trim().toUpperCase();
        const zoomInKey = String((eff && eff.sys_zoom_in) || '=').trim().toUpperCase();
        const zoomOutKey = String((eff && eff.sys_zoom_out) || '-').trim().toUpperCase();
        const fsKey = String((eff && eff.sys_fullscreen_toggle) || '').trim().toUpperCase();

        if (cropKey && pUpper === cropKey) {
          e.preventDefault();
          if (!e.repeat) {
            if (this._isPdfBatchCropMode || batchAddedCount > 0) {
              this.handleBatchPdfCropButtonClick();
            } else {
              this.handleSinglePdfCropButtonClick();
            }
          }
          return true;
        }

        const isZoomIn = (zoomInKey && pUpper === zoomInKey) || (pUpper === 'SHIFT+=' && zoomInKey === '=');
        const isZoomOut = (zoomOutKey && pUpper === zoomOutKey) || (pUpper === 'SHIFT+-' && zoomOutKey === '-');
        if (isZoomIn || isZoomOut) {
          e.preventDefault();
          if (e.repeat && this._lastZoomKeyRepeatAt && (performance.now() - this._lastZoomKeyRepeatAt) < 75) {
            return true;
          }
          this._lastZoomKeyRepeatAt = performance.now();
          const btnPdf = document.getElementById(isZoomIn ? 'btnPdfZoomIn' : 'btnPdfZoomOut');
          if (btnPdf) btnPdf.click();
          return true;
        }

        if (fsKey && pUpper === fsKey) {
          if (!(typeof document !== 'undefined' && document.body && document.body.classList.contains('ios-standalone-pwa'))) {
            const btnFs = document.getElementById('btnFullscreen');
            if (btnFs) {
              e.preventDefault();
              if (!e.repeat) btnFs.click();
              return true;
            }
          }
        }
      }

      // 7. 스페이스바 입력 시 포커스된 헤더 버튼이 의도치 않게 재클릭되는 현상만 방지하고 부드럽게 뷰포트 스크롤 지원
      if ((e.code === 'Space' || e.key === ' ' || e.key === 'Spacebar') && !e.ctrlKey && !e.metaKey && !e.altKey) {
        const activeEl = (typeof document !== 'undefined') ? document.activeElement : null;
        if (activeEl && activeEl.tagName === 'BUTTON') {
          try { activeEl.blur(); } catch (_) { }
        }
        const vp = (typeof document !== 'undefined') ? document.getElementById('pdfViewport') : null;
        if (vp) {
          e.preventDefault();
          const dir = e.shiftKey ? -1 : 1;
          vp.scrollTop += Math.round(vp.clientHeight * 0.72) * dir;
          this.savedPdfScrollTop = vp.scrollTop;
        }
        return true;
      }

      return false;
    }

    async appendNextPdfPageSlide() {
      let refPdfBoard = this.pdfPageBoardData || (this._suspendedPdfBoardState && this._suspendedPdfBoardState.pdfPageBoardData) || null;
      if (!refPdfBoard && Array.isArray(this.lessonPlaylistSlides) && this.lessonPlaylistSlides.length > 0) {
        for (let i = Math.min(this.lessonPlaylistIndex || 0, this.lessonPlaylistSlides.length - 1); i >= 0; i--) {
          const s = this.lessonPlaylistSlides[i];
          const spbd = s && (s.pdfPageBoardData || (s.suspendedPdfBoardState && s.suspendedPdfBoardState.pdfPageBoardData));
          if (spbd && typeof spbd.pageNum === 'number') {
            refPdfBoard = spbd;
            break;
          }
        }
        if (!refPdfBoard) {
          for (let i = this.lessonPlaylistSlides.length - 1; i >= 0; i--) {
            const s = this.lessonPlaylistSlides[i];
            const spbd = s && (s.pdfPageBoardData || (s.suspendedPdfBoardState && s.suspendedPdfBoardState.pdfPageBoardData));
            if (spbd && typeof spbd.pageNum === 'number') {
              refPdfBoard = spbd;
              break;
            }
          }
        }
      }
      const expectedDocUid = (refPdfBoard && refPdfBoard.pdfDocUid) ? String(refPdfBoard.pdfDocUid) : '';
      if (
        expectedDocUid &&
        expectedDocUid.startsWith('pdfdoc_') &&
        (!this.pdfDoc || String(this.pdfDoc._graphlyDocUid || '') !== expectedDocUid) &&
        this._hasLivePdfSourceForBoard({ pdfDocUid: expectedDocUid })
      ) {
        await this._attachRestoredLessonPdfDocByUid(expectedDocUid, {
          fallbackPageNum: refPdfBoard && (refPdfBoard.pdfSourcePageNum || refPdfBoard.pageNum)
        });
      }
      const blockStaleAutoPdf = Boolean(
        this._suppressStaleIdbPdfForImportedDeck ||
        this._activeLoadedCloudLibraryMeta
      );

      if (!blockStaleAutoPdf) {
        if (!this.pdfDoc && (!this._cachedPdfBytes || !this._cachedPdfBytes.byteLength)) {
          const cachedRec = await this._loadLastPdfFromIndexedDB();
          if (cachedRec && cachedRec.bytes) {
            const rawBytes = cachedRec.bytes;
            const normBytes = rawBytes instanceof Uint8Array
              ? rawBytes
              : (rawBytes instanceof ArrayBuffer ? new Uint8Array(rawBytes) : (rawBytes && rawBytes.buffer ? new Uint8Array(rawBytes.buffer) : null));
            if (normBytes && normBytes.byteLength > 0) {
              this._cachedPdfBytes = normBytes;
              if (cachedRec.fileName && !this.pdfFileName) this.pdfFileName = cachedRec.fileName;
            }
          }
        }
        if (!this.pdfDoc && this._cachedPdfBytes && this._cachedPdfBytes.byteLength > 0) {
          await this.loadPdfFromArrayBuffer(this._cachedPdfBytes, this.pdfFileName || '교재.pdf', { preserveScroll: true, skipIdbSave: true });
          this.closePdfModal();
        }
      }

      if (!this.pdfDoc || (expectedDocUid && String(this.pdfDoc._graphlyDocUid || '') !== expectedDocUid)) {
        this.showToast('⚠️ 추가할 원본 PDF 파일을 먼저 선택해 주세요.');
        if (typeof this.triggerLocalFileExplorer === 'function') {
          this.triggerLocalFileExplorer(this.hasAnyWorkspaceContent());
        }
        return;
      }
      this.setLessonTeachingMode('page');
      let basePage = 0;
      const activePdfBoard = this.pdfPageBoardData || (this._suspendedPdfBoardState && this._suspendedPdfBoardState.pdfPageBoardData) || null;
      if (activePdfBoard && typeof activePdfBoard.pageNum === 'number') {
        basePage = activePdfBoard.pdfSourcePageNum || activePdfBoard.pageNum;
      } else if (refPdfBoard && typeof refPdfBoard.pageNum === 'number') {
        basePage = refPdfBoard.pdfSourcePageNum || refPdfBoard.pageNum;
      }
      if (!basePage) {
        basePage = this.pdfCurrentPage || 1;
      }
      const total = this.pdfTotalPages || this.pdfDoc.numPages || 1;
      const nextPage = basePage + 1;
      if (nextPage > total) {
        this.showToast(`📄 마지막 페이지(p.${total})입니다.`);
        return;
      }
      if (typeof this.canAddMoreSlidesWithQuota === 'function' && (this.isLessonPlaylistActive || this.hasAnyWorkspaceContent()) && !this.canAddMoreSlidesWithQuota(1)) {
        return;
      }
      this._isReplacingViaNextCrop = true;
      await this.openPdfPageOnBoard(nextPage);
      this.showToast(`📄 새 캔버스에 다음 페이지(p.${nextPage})를 열었습니다!`);
    }

    openPdfModal(isInitialLoad = false, autoCropMode = false) {
      const modal = document.getElementById('modalPdfViewer');
      if (modal) {
        const wasAlreadyOpen = Boolean(this.isPdfModalOpen);
        // 닫혀 있다가 새로 열리는 세션이면 연속 캡처 기록을 초기화하고,
        // 이미 열린 상태에서 [다른 파일 열기]로 이어 여는 경우에는 진행 중인 연속 캡처 기록을 보존합니다.
        if (!wasAlreadyOpen) {
          this._isPdfBatchCropMode = false;
          this._pdfBatchSessionRecords = [];
          this._pdfBatchPreSessionState = null;
          this._pdfBatchInsertCursor = null;
          this._alreadyArchivedBeforePdfModal = false;
          this._lastPdfModalArchivedSlideIdx = null;
          this._clearPdfBatchCropOverlays();
        } else if (!Array.isArray(this._pdfBatchSessionRecords) || this._pdfBatchSessionRecords.length === 0) {
          this._isPdfBatchCropMode = false;
          this._clearPdfBatchCropOverlays();
        }
        // 🌟 [핵심: 다음 캡처 / PDF 모달 진입 순간 자동 녹화 컷 & 대기 엔진]:
        // 녹음 중 [다음 캡처]를 눌러 PDF 창에 들어가는 즉시 이전 슬라이드 녹화를 종료(저장)하고,
        // PDF에서 문제를 고르는 동안에는 음성 녹음과 포인터 추적을 100% 중단하여 허공 포인터/공백 녹음을 원천 차단합니다!
        if (this.isAudioRecording && !this.isAudioRecordPaused) {
          if (typeof this._flushRecorderBootHoldIfActive === 'function') {
            this._flushRecorderBootHoldIfActive(true, true);
          }
          if (!this.isPdfModalOpen && !this._isPausedStandbyOnSlide && typeof this._recordAudioWorkspaceStateIfNeeded === 'function') {
            this._recordAudioWorkspaceStateIfNeeded(true);
          }
          this._autoPausedByPdfModal = true;
          if (typeof this._releaseAudioRecordWakeLock === 'function') this._releaseAudioRecordWakeLock();
          this.isAudioRecordPaused = true;
          this.audioRecordPauseStartMs = performance.now();
          if (this.audioMediaRecorder && this.audioMediaRecorder.state === 'recording') {
            try {
              if (typeof this.audioMediaRecorder.requestData === 'function') this.audioMediaRecorder.requestData();
            } catch (e) { }
            try { this.audioMediaRecorder.pause(); } catch (e) { }
          }
          this.syncAudioRecordUI();
        }
        this._stopPdfViewportInertia();
        this._clearPdfViewerPinchPreviewTransforms();
        if (this._pdfTouchPointers) this._pdfTouchPointers.clear();
        modal.style.display = 'flex';
        document.body.classList.add('pdf-modal-open');
        this.isPdfModalOpen = true;
        this._lastPdfModalOpenAt = performance.now();
        const inputRangeSpec = document.getElementById('inputPdfPageRangeSpec');
        if (inputRangeSpec) {
          inputRangeSpec.value = '';
        }

        // 🛑 [백그라운드 메인 칠판/그래프 루프 100% 일시정지 (Freeze)]:
        // PDF 뷰어가 열려 있는 동안에는 뒤쪽 칠판의 requestAnimationFrame 루프를 즉시 정지시켜 CPU/GPU 자원을 100% 뷰어에 집중!
        if (this.pulseAnimId) {
          cancelAnimationFrame(this.pulseAnimId);
          this.pulseAnimId = null;
        }
        if (this.intersectionAnimId) {
          cancelAnimationFrame(this.intersectionAnimId);
          this.intersectionAnimId = null;
        }
        if (this._mainLaserRafId) {
          cancelAnimationFrame(this._mainLaserRafId);
          this._mainLaserRafId = null;
        }
        if (!this.isDrawingInk && !this.isStylusDrawing && this.sceneFreezeCanvas && (this.sceneFreezeCanvas.width > 1 || this.sceneFreezeCanvas.height > 1)) {
          this._hasSceneFreeze = false;
          try {
            this.sceneFreezeCanvas.width = 1;
            this.sceneFreezeCanvas.height = 1;
          } catch (_) { }
        }

        const allowCrop = Boolean(autoCropMode);
        this.togglePdfCropMode(allowCrop, {
          silentToast: !allowCrop,
          keepBatchMode: Boolean(wasAlreadyOpen && this._isPdfBatchCropMode)
        });
        this.syncPdfModalModeUI();
        if (this.pdfDoc && !isInitialLoad) {
          const container = document.getElementById('pdfPagesContainer');
          const viewport = document.getElementById('pdfViewport');
          const curDocUid = (this.pdfDoc && this.pdfDoc._graphlyDocUid) ? String(this.pdfDoc._graphlyDocUid) : '';
          if (!container || container.children.length === 0 || (curDocUid && container._renderedDocUid && container._renderedDocUid !== curDocUid)) {
            this.renderAllPdfPages(true);
            if (viewport) {
              if (typeof this.savedPdfScrollTop === 'number' && this.savedPdfScrollTop > 0) {
                const targetTop = this.savedPdfScrollTop;
                const targetLeft = typeof this.savedPdfScrollLeft === 'number' ? this.savedPdfScrollLeft : 0;
                viewport.scrollTop = targetTop;
                viewport.scrollLeft = targetLeft;
                requestAnimationFrame(() => {
                  viewport.scrollTop = targetTop;
                  viewport.scrollLeft = targetLeft;
                  if (typeof this._schedulePdfModalHiResTile === 'function') {
                    this._schedulePdfModalHiResTile(90);
                  }
                });
              } else if (this.pdfCurrentPage > 1 && typeof this.scrollToPdfPage === 'function') {
                this.scrollToPdfPage(this.pdfCurrentPage);
              }
            }
          } else if (viewport) {
            this._renderPdfBatchCropOverlays();
            // 🌟 [핵심 개선]: 다시 크롭을 눌렀을 때 문서 맨 처음으로 올라가지 않고 직전에 보던 스크롤 위치 그대로 100% 복원!
            const targetTop = (typeof this.savedPdfScrollTop === 'number') ? this.savedPdfScrollTop : viewport.scrollTop;
            const targetLeft = (typeof this.savedPdfScrollLeft === 'number') ? this.savedPdfScrollLeft : viewport.scrollLeft;
            viewport.scrollTop = targetTop;
            viewport.scrollLeft = targetLeft;
            this._lastPdfScrollSampleTop = targetTop;
            this._lastPdfScrollSampleLeft = targetLeft;
            this._lastPdfScrollSampleT = performance.now();
            this._isPdfModalFastScrolling = false;
            requestAnimationFrame(() => {
              viewport.scrollTop = targetTop;
              viewport.scrollLeft = targetLeft;
              this._lastPdfScrollSampleTop = targetTop;
              this._lastPdfScrollSampleLeft = targetLeft;
              this._lastPdfScrollSampleT = performance.now();
              if (typeof this._schedulePdfModalHiResTile === 'function') {
                this._schedulePdfModalHiResTile(90);
              }
            });
            this.renderVisiblePdfWindow(this.pdfCurrentPage || 1, !wasAlreadyOpen);
          }
        }
      }
    }

    _flushPendingPdfIdbSaveIfIdle(forceNow = false) {
      const payload = this._pendingPdfIdbSavePayload;
      if (!payload || !payload.bytes) return;
      if (
        !forceNow &&
        this.isPdfModalOpen &&
        (this._pdfPinchState || this._isPdfModalFastScrolling || this._isPdfViewportPanning || this._pdfViewportInertiaRaf || this._cropEdgeScrollRaf)
      ) {
        if (this._deferredIdbSaveTimer) clearTimeout(this._deferredIdbSaveTimer);
        this._deferredIdbSaveTimer = setTimeout(() => {
          this._deferredIdbSaveTimer = null;
          this._flushPendingPdfIdbSaveIfIdle(false);
        }, 3000);
        return;
      }
      this._pendingPdfIdbSavePayload = null;
      if (this._deferredIdbSaveTimer) {
        clearTimeout(this._deferredIdbSaveTimer);
        this._deferredIdbSaveTimer = null;
      }
      this._saveLastPdfToIndexedDB(payload.bytes, payload.fileName);
    }

    _clearPdfViewerPinchPreviewTransforms() {
      if (this._pdfPinchMoveRaf) {
        cancelAnimationFrame(this._pdfPinchMoveRaf);
        this._pdfPinchMoveRaf = null;
      }
      const st = this._pdfPinchState;
      this._pdfPinchState = null;
      if (st && Array.isArray(st.previewItems)) {
        for (let i = 0; i < st.previewItems.length; i++) {
          const el = st.previewItems[i] && st.previewItems[i].el;
          if (el) {
            el.style.transform = '';
            el.style.transformOrigin = '';
            el.style.willChange = '';
          }
        }
      }
      const vp = (typeof document !== 'undefined') ? document.getElementById('pdfViewport') : null;
      if (vp) vp.classList.remove('pinching-gpu');
    }

    _isPdfModalPageProtectedInView(pageNum, viewportEl = null) {
      const pNum = Number(pageNum) || 0;
      if (!(pNum >= 1)) return false;
      if (this.isPdfCropping && Number(this.cropTargetPageNum) === pNum) return true;
      const center = this.pdfCurrentPage || 1;
      const keepRadius = (this.pdfZoom || 1.75) < 1.15 ? 2 : 1;
      const dist = Math.abs(pNum - center);
      if (dist <= keepRadius) return true;
      const isIOS = (typeof this.isIOSOrIPad === 'function') && this.isIOSOrIPad();
      const maxVisibleCap = isIOS ? 3 : 4;
      if (dist > maxVisibleCap) return false;
      if (!this.isPdfModalOpen || typeof document === 'undefined') return false;
      const vp = viewportEl || document.getElementById('pdfViewport');
      const w = document.getElementById(`pdfPageWrapper_${pNum}`);
      if (!vp || !w) return false;
      const vpH = vp.clientHeight || 0;
      if (vpH <= 0) return false;
      const wTop = w.offsetTop;
      const wH = w.offsetHeight || parseFloat(w.style.height) || 0;
      const wBottom = wTop + wH;
      const viewTop = vp.scrollTop - 64;
      const viewBottom = vp.scrollTop + vpH + 64;
      return (wBottom > viewTop && wTop < viewBottom);
    }

    _canSafelyCleanupPdfPage(docUid, pageNum) {
      const safePage = Number(pageNum) || 0;
      if (!(safePage >= 1)) return false;
      if (this._isCapturingExportSnapshots || this._activeExportFilter || this._pendingCropVectorUpgradePromise) {
        return false;
      }
      if (typeof this._isSmartNoteViewerOverlayOpen === 'function' && this._isSmartNoteViewerOverlayOpen() && this._viewerPdfHiResRenderTask) {
        return false;
      }
      const pbd = this.pdfPageBoardData;
      if (pbd && (!docUid || !pbd.pdfDocUid || pbd.pdfDocUid === docUid) && (Number(pbd.pdfSourcePageNum || pbd.pageNum) || 1) === safePage) {
        return false;
      }
      const spbd = this._suspendedPdfBoardState && this._suspendedPdfBoardState.pdfPageBoardData;
      if (spbd && (!docUid || !spbd.pdfDocUid || spbd.pdfDocUid === docUid) && (Number(spbd.pdfSourcePageNum || spbd.pageNum) || 1) === safePage) {
        return false;
      }
      if (this.isPdfModalOpen && this.pdfDoc && (!docUid || this.pdfDoc._graphlyDocUid === docUid)) {
        if (this._isPdfModalPageProtectedInView(safePage)) return false;
        if (this._activePdfModalRenderJob && this._activePdfModalRenderJob.pageNum === safePage) return false;
        if (this._pdfModalHiResTileRenderTask) return false;
      }
      if (this._pdfBoardHiResTileRenderTask) return false;
      if (this._slideOvActiveRenderTask) return false;
      if (this._pdfPageActiveRenderCountMap instanceof Map && this._pdfPageActiveRenderCountMap.size > 0) {
        if (docUid) {
          if ((this._pdfPageActiveRenderCountMap.get(`uid_${docUid}_${safePage}`) || 0) > 0) return false;
        } else {
          const suffix = `_${safePage}`;
          for (const [k, cnt] of this._pdfPageActiveRenderCountMap.entries()) {
            if (cnt > 0 && typeof k === 'string' && k.endsWith(suffix)) return false;
          }
        }
      }
      if (this._viewerPdfPageInflightCountMap instanceof Map && this._viewerPdfPageInflightCountMap.size > 0) {
        if (docUid) {
          if ((this._viewerPdfPageInflightCountMap.get(`${docUid}|${safePage}`) || 0) > 0) return false;
        } else {
          const suffix = `|${safePage}`;
          for (const [k, cnt] of this._viewerPdfPageInflightCountMap.entries()) {
            if (cnt > 0 && typeof k === 'string' && k.endsWith(suffix)) return false;
          }
        }
      }
      if (this._cropBlobInFlightMap instanceof Map && this._cropBlobInFlightMap.size > 0) {
        const prefix = docUid ? `${docUid}|${safePage}|` : `|${safePage}|`;
        for (const k of this._cropBlobInFlightMap.keys()) {
          if (typeof k === 'string' && (docUid ? k.startsWith(prefix) : k.indexOf(prefix) !== -1)) {
            return false;
          }
        }
      }
      return true;
    }

    _cancelAndTrimHiddenPdfModalPages() {
      if (typeof this._cancelActivePdfModalRenderJob === 'function') {
        this._cancelActivePdfModalRenderJob(true);
      }
      if (typeof this._invalidatePdfModalHiResTile === 'function') {
        this._invalidatePdfModalHiResTile(true);
      }
      const container = (typeof document !== 'undefined') ? document.getElementById('pdfPagesContainer') : null;
      if (!container) return;
      const keepCenter = this.pdfCurrentPage || 1;
      const activeModalDocUid = (this.pdfDoc && this.pdfDoc._graphlyDocUid) || '';
      // 모달이 닫혔을 때(!this.isPdfModalOpen)는 crop 모드 포함 모든 페이지 캔버스를 1×1로 즉시 반환해 VRAM 절감!
      const releaseAllHidden = Boolean(!this.isPdfModalOpen || this.lessonTeachingMode === 'page');
      const canvases = container.querySelectorAll('.pdf-page-canvas');
      for (let i = 0; i < canvases.length; i++) {
        const cv = canvases[i];
        if (!cv) continue;
        if (cv._pdfRenderTask && typeof cv._pdfRenderTask.cancel === 'function') {
          try { cv._pdfRenderTask.cancel(); } catch (e) { }
          cv._pdfRenderTask = null;
        }
        if (cv._pdfStagingCanvas) {
          try {
            cv._pdfStagingCanvas.width = 0;
            cv._pdfStagingCanvas.height = 0;
          } catch (e) { }
          cv._pdfStagingCanvas = null;
        }
        cv._isRenderingPdfPage = false;
        cv._renderingZoom = null;

        const pNum = parseInt((cv.id || '').replace('pdfPageCanvas_', ''), 10);
        if (releaseAllHidden && cv.parentElement) {
          cv.parentElement._isIntersectingPdfViewport = false;
        }
        const shouldTrim = releaseAllHidden ? Boolean(pNum) : Boolean(pNum && Math.abs(pNum - keepCenter) > 0);
        if (shouldTrim && (cv.width > 4 || (this.pdfPageRenderStates && this.pdfPageRenderStates[pNum]) || cv._pdfPageRef)) {
          try {
            cv.width = 1;
            cv.height = 1;
          } catch (e) { }
          if (cv._pdfPageRef) {
            const pageRef = cv._pdfPageRef;
            cv._pdfPageRef = null;
            if (typeof pageRef.cleanup === 'function' && this._canSafelyCleanupPdfPage(activeModalDocUid, pNum)) {
              try { pageRef.cleanup(); } catch (_) { }
            }
          }
          cv._renderedZoom = null;
          cv._renderedScale = null;
          cv._hitMaxCap = false;
          if (this.pdfPageRenderStates) delete this.pdfPageRenderStates[pNum];
        }
      }
    }

    closePdfModal(options = null) {
      const skipAutoResumeAudio = Boolean(options && options.skipAutoResumeAudio);
      const hadPendingFinalizedBeforeClose = Boolean(
        !skipAutoResumeAudio &&
        this.isAudioRecording &&
        ((this._pdfBatchPreSessionState && this._pdfBatchPreSessionState.audioSegmentFinalized) || this._alreadyArchivedBeforePdfModal)
      );
      this._stopPdfViewportInertia();
      this._clearPdfViewerPinchPreviewTransforms();
      if (this._pdfTouchPointers) this._pdfTouchPointers.clear();
      this._isPdfBatchCropMode = false;
      this._pdfBatchSessionRecords = [];
      this._pdfBatchPreSessionState = null;
      this._pdfBatchInsertCursor = null;
      this._appendToCurrentSlideOnNextCrop = false;
      if (!skipAutoResumeAudio) {
        this._isAudioWaitingForNextSlideSetup = false;
        this._alreadyArchivedBeforePdfModal = false;
        this._lastPdfModalArchivedSlideIdx = null;
      }
      this._clearPdfBatchCropOverlays();
      const viewport = document.getElementById('pdfViewport');
      if (viewport && this.isPdfModalOpen) {
        this.savedPdfScrollTop = viewport.scrollTop;
        this.savedPdfScrollLeft = viewport.scrollLeft;
      }
      this._savePdfViewStateMeta();
      const modal = document.getElementById('modalPdfViewer');
      if (modal) {
        modal.style.display = 'none';
        this.isPdfModalOpen = false;
        document.body.classList.remove('pdf-modal-open');
        this.togglePdfCropMode(false, { silentToast: true });
      }
      this._cancelAndTrimHiddenPdfModalPages();
      if (this._pendingPdfIdbSavePayload) {
        if (this._deferredIdbSaveTimer) clearTimeout(this._deferredIdbSaveTimer);
        this._deferredIdbSaveTimer = setTimeout(() => {
          this._deferredIdbSaveTimer = null;
          this._flushPendingPdfIdbSaveIfIdle(true);
        }, 350);
      }
      if (this._uiPointerIds) this._uiPointerIds.clear();
      this.updateInkCursor();
      // PDF 뷰어 닫힘 즉시 메인 칠판 루프 및 화면 복원
      if (this.useIntersectionDetector) {
        this.startIntersectionLoop();
      }
      if (this.selectedHandleIdx !== null) {
        this.startPulseLoop();
      }
      this.requestRender();
      if (hadPendingFinalizedBeforeClose) {
        const shouldAutoUnpauseDirect = Boolean(this._autoPausedByPdfModal || this._autoPausedByAppBackground);
        if (shouldAutoUnpauseDirect) {
          const pausedDelta = (this.isAudioRecordPaused && this.audioRecordPauseStartMs)
            ? Math.max(0, performance.now() - this.audioRecordPauseStartMs)
            : 0;
          this.audioRecordTotalPausedMs = (this.audioRecordTotalPausedMs || 0) + pausedDelta;
          this.audioSessionTotalPausedMs = (this.audioSessionTotalPausedMs || 0) + pausedDelta;
          this._autoPausedByPdfModal = false;
          this._autoPausedByAppBackground = false;
          this._isAudioRecMenuOpen = false;
          this.isAudioRecordPaused = false;
          this.audioRecordPauseStartMs = 0;
        }
        if (typeof this._beginNextSlideAudioSegmentAfterSwitch === 'function') {
          this._beginNextSlideAudioSegmentAfterSwitch();
        }
        return;
      }
      // 만약 PDF 창을 열었다가 자동 일시정지된 상태(_autoPausedByPdfModal)에서 돌아온 경우 즉시 녹화 재개!
      if (!skipAutoResumeAudio && this.isAudioRecording && this._autoPausedByPdfModal) {
        this._autoPausedByPdfModal = false;
        if (this.isAudioRecordPaused) {
          const pausedDelta = Math.max(0, performance.now() - (this.audioRecordPauseStartMs || performance.now()));
          this.audioRecordTotalPausedMs = (this.audioRecordTotalPausedMs || 0) + pausedDelta;
          this.audioSessionTotalPausedMs = (this.audioSessionTotalPausedMs || 0) + pausedDelta;
          this.isAudioRecordPaused = false;
          this.audioRecordPauseStartMs = 0;
          if (typeof this._resumeOrRolloverAudioRecorderAfterPause === 'function') {
            this._resumeOrRolloverAudioRecorderAfterPause();
          } else if (this.audioMediaRecorder && this.audioMediaRecorder.state === 'paused') {
            try { this.audioMediaRecorder.resume(); } catch (e) { }
          }
        }
        const canInitInitialState = !this.audioInitialState || (
          this.getAudioRecordElapsedMs() < 400 &&
          (!this.audioTimeline || this.audioTimeline.length <= 1) &&
          (this._resumedSlideBaseOffsetMs || 0) === 0
        );
        if (canInitInitialState) {
          this.audioInitialState = this._captureAudioWorkspaceKeyframe();
        }
        this._recordAudioWorkspaceStateIfNeeded(true);
        this.syncAudioRecordUI();
      }
    }

    // ==========================================================================
    // [📄 PDF 페이지 통째 칠판 모드 (Concept Page Board Mode) & 좌상단 p.N 자동 접기 엔진]
    // ==========================================================================
    syncPdfBoardNavBarUI() {
      // 🌟 [상단 슬라이드 바 100% 일원화]:
      // PDF 한 페이지 통째 삽입 시에도 별도의 #pdfBoardNavBar(📄 p.1/10)를 띄우지 않고,
      // 모든 슬라이드(문제 캡처, PDF 통째 페이지, 백지/그래프)를 단일 #lessonPlaylistNavBar(📑 1 / 2)로 일원화합니다!
      const bar = document.getElementById('pdfBoardNavBar');
      if (bar) bar.style.display = 'none';
      const gridPop = document.getElementById('pdfBoardGridPopover');
      if (gridPop) gridPop.style.display = 'none';
      if (typeof this.syncLessonPlaylistNavBarUI === 'function') {
        this.syncLessonPlaylistNavBarUI();
      } else {
        this._syncTopSlideMiniTabUI();
      }
    }

    // 🛡️ [아이패드 Safari RAM 보호용 고해상도 PDF 캔버스 최대 6장 LRU 캐시 엔진]
    _isValidPdfBoardCanvas(cv) {
      return Boolean(cv && typeof cv.getContext === 'function' && !cv._evicted && cv.width > 4 && cv.height > 4);
    }

    _getPdfBoardCacheKey(pageNum, dataUrl = '', pdfDocUid = '', srcPageNum = 0) {
      if (pdfDocUid) {
        return `uid_${pdfDocUid}_${srcPageNum || pageNum || 1}`;
      }
      if (this._pdfPageCanvasCacheDoc && this.pdfDoc && this._pdfPageCanvasCacheDoc === this.pdfDoc && pageNum) {
        return `doc_${pageNum}`;
      }
      if (typeof dataUrl === 'string' && dataUrl.length > 64) {
        return `url_${dataUrl.length}_${dataUrl.slice(-48)}`;
      }
      if (pageNum) {
        return `page_${pageNum}`;
      }
      return '';
    }

    _getPdfPageCanvasFromCache(pageNum, dataUrl = '', pdfDocUid = '', srcPageNum = 0) {
      if (!this._pdfPageCanvasCache) return null;
      const key = this._getPdfBoardCacheKey(pageNum, dataUrl, pdfDocUid, srcPageNum);
      let cv = (key && this._pdfPageCanvasCache[key]) ||
        ((!pdfDocUid && this._pdfPageCanvasCacheDoc && this.pdfDoc && this._pdfPageCanvasCacheDoc === this.pdfDoc && pageNum) ? this._pdfPageCanvasCache[pageNum] : null);
      if (!this._isValidPdfBoardCanvas(cv)) {
        if (key && this._pdfPageCanvasCache[key]) delete this._pdfPageCanvasCache[key];
        if (!pdfDocUid && pageNum && this._pdfPageCanvasCache[pageNum] === cv) delete this._pdfPageCanvasCache[pageNum];
        return null;
      }
      if (key) {
        if (!Array.isArray(this._pdfPageCanvasCacheOrder)) this._pdfPageCanvasCacheOrder = [];
        const existingIdx = this._pdfPageCanvasCacheOrder.indexOf(key);
        if (existingIdx !== -1) this._pdfPageCanvasCacheOrder.splice(existingIdx, 1);
        this._pdfPageCanvasCacheOrder.push(key);
      }
      return cv;
    }

    _putPdfPageCanvasInCache(pageNum, pageCanvas, dataUrl = '', pdfDocUid = '', srcPageNum = 0) {
      if (!this._isValidPdfBoardCanvas(pageCanvas)) return;
      if (!this._pdfPageCanvasCache) this._pdfPageCanvasCache = {};
      if (!Array.isArray(this._pdfPageCanvasCacheOrder)) this._pdfPageCanvasCacheOrder = [];
      const hasLiveVec = Boolean(pdfDocUid && this._hasLivePdfSourceForBoard({ pdfDocUid }));
      if (!pageCanvas._cachedDataUrl) {
        pageCanvas._cachedDataUrl = (typeof dataUrl === 'string' && dataUrl.startsWith('data:image/'))
          ? dataUrl
          : (hasLiveVec ? '' : this.encodeCanvasSmartWebP(pageCanvas, 0.88));
      }
      const key = this._getPdfBoardCacheKey(pageNum, pageCanvas._cachedDataUrl, pdfDocUid, srcPageNum);
      if (!key) return;
      this._pdfPageCanvasCache[key] = pageCanvas;
      if (this._pdfPageCanvasCacheDoc && this.pdfDoc && this._pdfPageCanvasCacheDoc === this.pdfDoc && (!pdfDocUid || this.pdfDoc._graphlyDocUid === pdfDocUid) && pageNum) {
        this._pdfPageCanvasCache[pageNum] = pageCanvas;
      }
      const existingIdx = this._pdfPageCanvasCacheOrder.indexOf(key);
      if (existingIdx !== -1) this._pdfPageCanvasCacheOrder.splice(existingIdx, 1);
      this._pdfPageCanvasCacheOrder.push(key);

      const isIOSDevice = (typeof this.isIOSOrIPad === 'function') && this.isIOSOrIPad();
      const MAX_CACHED_PDF_CANVASES = isIOSDevice ? 2 : 3;
      const activeCv = (this.pdfPageBoardData && this.pdfPageBoardData.canvas) || null;
      const suspendedCv = (this._suspendedPdfBoardState && this._suspendedPdfBoardState.pdfPageBoardData && this._suspendedPdfBoardState.pdfPageBoardData.canvas) || null;
      let guard = 0;
      while (this._pdfPageCanvasCacheOrder.length > MAX_CACHED_PDF_CANVASES && guard < 24) {
        guard++;
        let evictIdx = 0;
        for (let i = 0; i < this._pdfPageCanvasCacheOrder.length; i++) {
          const candidateKey = this._pdfPageCanvasCacheOrder[i];
          const candidateCv = this._pdfPageCanvasCache[candidateKey];
          if (candidateKey !== key && candidateCv !== activeCv && candidateCv !== suspendedCv) {
            evictIdx = i;
            break;
          }
        }
        const evictKey = this._pdfPageCanvasCacheOrder.splice(evictIdx, 1)[0];
        if (!evictKey || evictKey === key) continue;
        const oldCv = this._pdfPageCanvasCache[evictKey];
        delete this._pdfPageCanvasCache[evictKey];
        if (oldCv) {
          Object.keys(this._pdfPageCanvasCache).forEach((k) => {
            if (this._pdfPageCanvasCache[k] === oldCv) delete this._pdfPageCanvasCache[k];
          });
          if (oldCv !== activeCv && oldCv !== suspendedCv) {
            oldCv._evicted = true;
            if (oldCv._mipCanvas) {
              try {
                oldCv._mipCanvas.width = 1;
                oldCv._mipCanvas.height = 1;
              } catch (e) { }
              oldCv._mipCanvas = null;
            }
            try {
              oldCv.width = 1;
              oldCv.height = 1;
            } catch (e) { }
          }
        }
      }
    }

    _syncPdfBoardResolvedAspectIfNeeded(pbd, resolvedCv) {
      if (!pbd || !(pbd.pendingAspectSync || pbd._pendingAspectSync) || !this._isValidPdfBoardCanvas(resolvedCv)) return false;
      delete pbd.pendingAspectSync;
      delete pbd._pendingAspectSync;
      const realAspect = resolvedCv.height / Math.max(1, resolvedCv.width);
      let changed = false;
      if (realAspect > 0 && Math.abs(realAspect - (pbd.aspect || realAspect)) > 0.008 && pbd.mathW > 0) {
        const prevTop = (pbd.centerY || 0) + (pbd.mathH || 0) / 2;
        const nextMathH = pbd.mathW * realAspect;
        pbd.aspect = realAspect;
        pbd.mathH = nextMathH;
        pbd.centerY = prevTop - nextMathH / 2;
        changed = true;
      }
      pbd.pixelW = resolvedCv.width;
      pbd.pixelH = resolvedCv.height;
      if (pbd === this.pdfPageBoardData) {
        if (changed) {
          this._invalidatePdfBoardHiResTile(true);
          this._inkBakeDirty = true;
        }
        const loadedPbd = this._loadedSlideRef && this._loadedSlideRef.pdfPageBoardData;
        if (loadedPbd && loadedPbd !== pbd && (loadedPbd.pendingAspectSync || loadedPbd._pendingAspectSync)) {
          this._syncPdfBoardResolvedAspectIfNeeded(loadedPbd, resolvedCv);
        }
        if (changed && !this._slideDirty && typeof this._computeLiveWorkspaceFastSignature === 'function') {
          this._loadedSlideFastSig = this._computeLiveWorkspaceFastSignature();
        }
      }
      return changed;
    }

    _ensurePdfBoardCanvasFromDataUrl(pbd) {
      if (!pbd) return Promise.resolve(null);
      if (this._isValidPdfBoardCanvas(pbd.canvas)) {
        this._syncPdfBoardResolvedAspectIfNeeded(pbd, pbd.canvas);
        return Promise.resolve(pbd.canvas);
      }
      pbd.canvas = null;
      const srcPageNum = pbd.pdfSourcePageNum || pbd.pageNum || 1;
      const cached = this._getPdfPageCanvasFromCache(pbd.pageNum, pbd.dataUrl, pbd.pdfDocUid || '', srcPageNum);
      if (cached) {
        this._syncPdfBoardResolvedAspectIfNeeded(pbd, cached);
        pbd.canvas = cached;
        pbd.pixelW = cached.width;
        pbd.pixelH = cached.height;
        return Promise.resolve(cached);
      }
      if (pbd._loadingPromise) return pbd._loadingPromise;

      const setHiddenRuntimeProp = (obj, k, v) => {
        try {
          Object.defineProperty(obj, k, {
            value: v,
            writable: true,
            configurable: true,
            enumerable: false
          });
        } catch (_) {
          obj[k] = v;
        }
      };

      const nowMs = Date.now();
      const hasLiveSource = Boolean(pbd.pdfDocUid && this._hasLivePdfSourceForBoard(pbd));
      const canTryLiveVec = Boolean(hasLiveSource && !((pbd._pdfLoadRetryBlockedUntil || 0) > nowMs));
      const hasUsableDataUrl = () => Boolean(
        typeof pbd.dataUrl === 'string' &&
        pbd.dataUrl.length > 32 &&
        typeof Image !== 'undefined' &&
        pbd._imgLoadFailedUrl !== pbd.dataUrl
      );

      if (!canTryLiveVec && !hasUsableDataUrl()) {
        return Promise.resolve(null);
      }

      pbd._loadingPromise = (async () => {
        try {
          if (canTryLiveVec) {
            const inflightKey = `uid_${pbd.pdfDocUid}_${srcPageNum}`;
            if (!this._pdfPageInflightRenderMap) this._pdfPageInflightRenderMap = new Map();
            let resolvedCv = null;
            try {
              let sharedPromise = this._pdfPageInflightRenderMap.get(inflightKey);
              if (!sharedPromise) {
                sharedPromise = (async () => {
                  const liveDoc = await this._getOrWaitLivePdfDocForUid(pbd.pdfDocUid);
                  if (!liveDoc) return null;
                  const existingCv = this._getPdfPageCanvasFromCache(pbd.pageNum, pbd.dataUrl, pbd.pdfDocUid || '', srcPageNum);
                  if (existingCv) return existingCv;
                  const isIOSBoard = (typeof this.isIOSOrIPad === 'function') && this.isIOSOrIPad();
                  const offC = await this._renderPdfDocPageToCanvas(liveDoc, srcPageNum, isIOSBoard ? 2400 : 2800);
                  if (this._isValidPdfBoardCanvas(offC)) {
                    offC._cachedDataUrl = pbd.dataUrl || '';
                    this._putPdfPageCanvasInCache(pbd.pageNum, offC, pbd.dataUrl || '', pbd.pdfDocUid || '', srcPageNum);
                    return offC;
                  }
                  return null;
                })().finally(() => {
                  if (this._pdfPageInflightRenderMap) this._pdfPageInflightRenderMap.delete(inflightKey);
                });
                this._pdfPageInflightRenderMap.set(inflightKey, sharedPromise);
              }
              resolvedCv = await sharedPromise;
              if (!this._isValidPdfBoardCanvas(resolvedCv)) {
                const liveDocRetry = await this._getOrWaitLivePdfDocForUid(pbd.pdfDocUid);
                if (liveDocRetry) {
                  const isIOSRetry = (typeof this.isIOSOrIPad === 'function') && this.isIOSOrIPad();
                  const retryCv = await this._renderPdfDocPageToCanvas(liveDocRetry, srcPageNum, isIOSRetry ? 2400 : 2800);
                  if (this._isValidPdfBoardCanvas(retryCv)) {
                    retryCv._cachedDataUrl = pbd.dataUrl || '';
                    this._putPdfPageCanvasInCache(pbd.pageNum, retryCv, pbd.dataUrl || '', pbd.pdfDocUid || '', srcPageNum);
                    resolvedCv = retryCv;
                  }
                }
              }
            } catch (_) {
              resolvedCv = null;
            }

            if (this._isValidPdfBoardCanvas(resolvedCv)) {
              setHiddenRuntimeProp(pbd, '_pdfLoadFailCount', 0);
              setHiddenRuntimeProp(pbd, '_pdfLoadRetryBlockedUntil', 0);
              if (!this._isValidPdfBoardCanvas(pbd.canvas)) {
                this._syncPdfBoardResolvedAspectIfNeeded(pbd, resolvedCv);
                pbd.canvas = resolvedCv;
                pbd.pixelW = resolvedCv.width;
                pbd.pixelH = resolvedCv.height;
              }
              this.requestRender();
              return pbd.canvas || null;
            }
          }

          if (hasUsableDataUrl()) {
            const fallbackCv = await new Promise((resolve) => {
              const imgObj = new Image();
              imgObj.onload = () => {
                try {
                  setHiddenRuntimeProp(pbd, '_imgLoadFailedUrl', '');
                  if (!this._isValidPdfBoardCanvas(pbd.canvas)) {
                    const offC = document.createElement('canvas');
                    offC.width = imgObj.naturalWidth || pbd.pixelW || 1200;
                    offC.height = imgObj.naturalHeight || pbd.pixelH || 1680;
                    const offCtx = offC.getContext('2d');
                    if (offCtx) {
                      offCtx.drawImage(imgObj, 0, 0);
                    }
                    offC._cachedDataUrl = pbd.dataUrl;
                    this._syncPdfBoardResolvedAspectIfNeeded(pbd, offC);
                    pbd.canvas = offC;
                    pbd.pixelW = offC.width;
                    pbd.pixelH = offC.height;
                    this._putPdfPageCanvasInCache(pbd.pageNum, offC, pbd.dataUrl, pbd.pdfDocUid || '', srcPageNum);
                  }
                  this.requestRender();
                  resolve(pbd.canvas || null);
                } catch (err) {
                  console.error('[PDFBoard] image rasterize error:', err);
                  setHiddenRuntimeProp(pbd, '_imgLoadFailedUrl', pbd.dataUrl);
                  resolve(null);
                }
              };
              imgObj.onerror = () => {
                setHiddenRuntimeProp(pbd, '_imgLoadFailedUrl', pbd.dataUrl);
                resolve(null);
              };
              imgObj.src = pbd.dataUrl;
              pbd.img = imgObj;
            });
            if (this._isValidPdfBoardCanvas(fallbackCv)) {
              return fallbackCv;
            }
          }

          if (hasLiveSource) {
            const nextFail = (pbd._pdfLoadFailCount || 0) + 1;
            setHiddenRuntimeProp(pbd, '_pdfLoadFailCount', nextFail);
            if (nextFail <= 2) {
              setHiddenRuntimeProp(pbd, '_pdfLoadRetryBlockedUntil', Date.now() + 180 * nextFail);
              setTimeout(() => {
                if (this.pdfPageBoardData === pbd && !this._isValidPdfBoardCanvas(pbd.canvas)) {
                  this.requestRender();
                }
              }, 185 * nextFail);
            } else {
              setHiddenRuntimeProp(pbd, '_pdfLoadRetryBlockedUntil', Date.now() + 5000);
            }
          }
          return null;
        } finally {
          pbd._loadingPromise = null;
        }
      })();
      return pbd._loadingPromise;
    }

    drawPdfPageBoardLayer(ctx, isExport = false) {
      if (this.pdfPageBoardData && this.pdfPageBoardData.canvas && !this._isValidPdfBoardCanvas(this.pdfPageBoardData.canvas)) {
        this.pdfPageBoardData.canvas = null;
        this._ensurePdfBoardCanvasFromDataUrl(this.pdfPageBoardData);
      }
      const hasExportOverride = Boolean(
        isExport &&
        this._exportPdfHiResOverride &&
        this._exportPdfHiResOverride.canvas &&
        this._exportPdfHiResOverride.canvas.width > 2
      );
      const pageCanvas = this.pdfPageBoardData && (
        (this._isValidPdfBoardCanvas(this.pdfPageBoardData.canvas) ? this.pdfPageBoardData.canvas : null) ||
        (this.pdfPageBoardData.img && this.pdfPageBoardData.img.complete && this.pdfPageBoardData.img.naturalWidth > 0 ? this.pdfPageBoardData.img : null)
      );
      if (!this.pdfPageBoardData) {
        this._lastPdfPageScreenRect = null;
        return;
      }
      const { mathW, mathH } = this.pdfPageBoardData;
      const cx = this.pdfPageBoardData.centerX || 0;
      const cy = this.pdfPageBoardData.centerY || 0;
      const tl = this.mathToScreen(cx - mathW / 2, cy + mathH / 2);
      const br = this.mathToScreen(cx + mathW / 2, cy - mathH / 2);
      const x = Math.min(tl.x, br.x);
      const y = Math.min(tl.y, br.y);
      const w = Math.abs(br.x - tl.x);
      const h = Math.abs(br.y - tl.y);
      if (w < 2 || h < 2) {
        this._lastPdfPageScreenRect = null;
        return;
      }
      if (!pageCanvas && !hasExportOverride) {
        if (!this.pdfPageBoardData.canvas && (this.pdfPageBoardData.dataUrl || this.pdfPageBoardData.pdfDocUid)) {
          this._ensurePdfBoardCanvasFromDataUrl(this.pdfPageBoardData);
        }
        if (!isExport && !this._isRenderingGraphSnapshot && ctx === this.ctx) {
          // 비동기 렌더링 완료 전에도 흰색 용지 프레임과 클리핑 사각형을 즉시 유지하여 배경 깜빡임 0% 보장
          this._lastPdfPageScreenRect = { x, y, w, h };
          const curThemePending = this.canvasThemes[this.currentThemeKey] || this.canvasThemes.white_paper;
          const isLightPending = Boolean(curThemePending.isLight || this.isMonochromeMode);
          const rx = Math.round(x);
          const ry = Math.round(y);
          const rw = Math.round(w);
          const rh = Math.round(h);
          ctx.save();
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(rx, ry, rw, rh);
          ctx.strokeStyle = isLightPending ? 'rgba(148, 163, 184, 0.55)' : 'rgba(255, 255, 255, 0.24)';
          ctx.lineWidth = 1.2;
          ctx.strokeRect(rx, ry, rw, rh);
          ctx.restore();
          return;
        }
        this._lastPdfPageScreenRect = null;
        return;
      }
      this._lastPdfPageScreenRect = { x, y, w, h };

      const curTheme = this.canvasThemes[this.currentThemeKey] || this.canvasThemes.white_paper;
      const isLight = Boolean(curTheme.isLight || this.isMonochromeMode);

      // 🚀 [구형 내장그래픽(Intel HD/UHD) 60fps 무손실 가속 & 정지 시 캡처모드급 초고화질 렌더링]:
      // 카메라가 이동·줌인 중일 때만 경량 Mipmap 텍스처 + 하드웨어 이중선형 보간('medium')으로 랙을 0%로 방어하며,
      // 이동이 멈추는 즉시(정지·판서·내보내기 시) 0.00초 만에 원본 초고해상도(3.4x~4.2x) 캔버스 + 최고 화질('high')로 복원합니다!
      const isReplayCamMoving = !isExport && (typeof this._isReplayOrStageCameraActivelyMoving === 'function') && this._isReplayOrStageCameraActivelyMoving();
      const isActivelyMovingCamera = !isExport && Boolean(
        this.isPanning ||
        this.isBoardPanning ||
        this._isZoomAnimating ||
        this._pinchState ||
        this._isWheelZooming ||
        isReplayCamMoving
      );
      const isActivelyInkingAny = !isExport && Boolean(this.isDrawingInk || this.isStylusDrawing || this._isDrawingCardInk);
      const isSmoothReplayFrame = !isExport && Boolean(this._isAudioReplayActive || this.isStudentAudioVideoOnlyMode);
      const snapToCssPixel = !isExport && !isActivelyMovingCamera && !(isSmoothReplayFrame && isReplayCamMoving);
      const drawX = snapToCssPixel ? Math.round(x) : x;
      const drawY = snapToCssPixel ? Math.round(y) : y;
      const drawW = snapToCssPixel ? Math.round(w) : w;
      const drawH = snapToCssPixel ? Math.round(h) : h;
      const effDpr = (typeof this.getCanvasDpr === 'function')
        ? this.getCanvasDpr()
        : Math.min(2.5, Math.max(1.5, window.devicePixelRatio || 2.0));
      const canUseMipWithoutBlur = Boolean(
        isActivelyMovingCamera &&
        pageCanvas &&
        pageCanvas._mipCanvas &&
        pageCanvas._mipCanvas.width > 4 &&
        (drawW * effDpr) <= (pageCanvas._mipCanvas.width * 1.15)
      );
      const sourceTex = canUseMipWithoutBlur ? pageCanvas._mipCanvas : pageCanvas;

      if (isActivelyMovingCamera || isActivelyInkingAny) {
        this._cancelPdfBoardHiResTilePending();
        if (this._pdfReplayUnderlayTimer || this._pdfReplayUnderlayRenderTask) {
          this._cancelPdfReplayUnderlayPending();
        }
      }

      const isLiveMainCanvas = Boolean(!isExport && ctx === this.ctx && !this._isRenderingGraphSnapshot);
      const sw = Math.max(1, this.screenWidth || (typeof window !== 'undefined' ? window.innerWidth : 1280) || 1280);
      const sh = Math.max(1, this.screenHeight || (typeof window !== 'undefined' ? window.innerHeight : 720) || 720);
      const visL = isLiveMainCanvas ? Math.max(0, drawX) : drawX;
      const visT = isLiveMainCanvas ? Math.max(0, drawY) : drawY;
      const visR = isLiveMainCanvas ? Math.min(sw, drawX + drawW) : (drawX + drawW);
      const visB = isLiveMainCanvas ? Math.min(sh, drawY + drawH) : (drawY + drawH);
      if (isLiveMainCanvas && (visR <= visL || visB <= visT)) {
        if (this._pdfReplayUnderlayActive) this._hidePdfReplayUnderlay();
        return;
      }

      let hasMatchingDocTile = false;
      let readyTile = null;
      let needsHiResZoom = false;
      let wantsReplayStaticUnderlay = false;
      let isFixedReplayStage = false;
      let replayUserZoom = 1.0;
      let stageTotalScale = 1.0;
      let physPerStageCss = effDpr;
      let docUid = '';
      let pageNum = 1;
      let srcPageNum = 1;
      let tileCoversVisiblePaper = false;

      if (isLiveMainCanvas) {
        docUid = this.pdfPageBoardData.pdfDocUid || '';
        pageNum = this.pdfPageBoardData.pageNum || 1;
        srcPageNum = this.pdfPageBoardData.pdfSourcePageNum || pageNum;
        const liveVecDoc = docUid ? this._getLivePdfDocForUid(docUid) : null;
        const hasLiveVectorDoc = Boolean(liveVecDoc && typeof liveVecDoc.getPage === 'function');
        const baseTexW = (pageCanvas && (pageCanvas.width || pageCanvas.naturalWidth)) || 2400;
        const targetMainTexW = drawW * effDpr;
        isFixedReplayStage = (typeof this._isFixedReplayStageActive === 'function') && this._isFixedReplayStageActive();
        replayUserZoom = isFixedReplayStage ? Math.max(1.0, Number(this._replayViewerZoom) || 1.0) : 1.0;
        stageTotalScale = isFixedReplayStage ? Math.max(0.35, Number(this._replayStageTotalScale) || 1.0) : 1.0;
        const hwDpr = Math.max(1.0, (typeof window !== 'undefined' && Number(window.devicePixelRatio)) || 1.0);
        physPerStageCss = isFixedReplayStage ? (stageTotalScale * hwDpr) : effDpr;
        const physDisplayPaperW = drawW * physPerStageCss;
        wantsReplayStaticUnderlay = Boolean(
          isFixedReplayStage &&
          hasLiveVectorDoc &&
          replayUserZoom > 1.05 &&
          physPerStageCss > effDpr * 1.12 &&
          physDisplayPaperW > targetMainTexW * 1.12
        );
        if (!wantsReplayStaticUnderlay && (this._pdfReplayUnderlayState || this._pdfReplayUnderlayActive || this._pdfReplayUnderlayTimer || this._pdfReplayUnderlayRenderTask)) {
          this._invalidatePdfReplayUnderlay(true);
        }
        const allowDownsampleTile = !this._isOfflineMp4Encoding && (!isFixedReplayStage || (replayUserZoom <= 1.02 && physDisplayPaperW < baseTexW * 0.90));
        needsHiResZoom = Boolean(
          hasLiveVectorDoc &&
          !wantsReplayStaticUnderlay &&
          (targetMainTexW > baseTexW * 1.03 || (allowDownsampleTile && targetMainTexW < baseTexW * 0.97))
        );
        if (!needsHiResZoom) {
          if (this._pdfBoardHiResTile || this._pdfBoardHiResTileTimer || this._pdfBoardHiResTileRenderTask) {
            this._invalidatePdfBoardHiResTile(true);
          }
        } else {
          readyTile = this._pdfBoardHiResTile;
          hasMatchingDocTile = Boolean(
            readyTile &&
            readyTile.docUid === docUid &&
            readyTile.srcPageNum === srcPageNum &&
            readyTile.canvas &&
            readyTile.canvas.width > 2 &&
            readyTile.canvas.height > 2
          );
          if (hasMatchingDocTile) {
            const tileFullEquivPxW = (readyTile.uW > 0.001)
              ? (readyTile.canvas.width / readyTile.uW)
              : readyTile.canvas.width;
            const isUpscaledDownsampleTile = Boolean(
              readyTile.renderedDrawW > 0 &&
              drawW > readyTile.renderedDrawW * 1.04 &&
              tileFullEquivPxW < Math.min(baseTexW, targetMainTexW) * 0.97
            );
            const isHeavilyZoomedOutSubTile = Boolean(
              readyTile.renderedDrawW > 0 &&
              (readyTile.uW < 0.98 || readyTile.uH < 0.98) &&
              drawW < readyTile.renderedDrawW * 0.72
            );
            if (isUpscaledDownsampleTile || isHeavilyZoomedOutSubTile) {
              hasMatchingDocTile = false;
              readyTile = null;
            }
          }
          if (hasMatchingDocTile) {
            const tileL = drawX + readyTile.uL * drawW;
            const tileT = drawY + readyTile.uT * drawH;
            const tileR = tileL + readyTile.uW * drawW;
            const tileB = tileT + readyTile.uH * drawH;
            tileCoversVisiblePaper = Boolean(
              tileL <= visL + 0.5 &&
              tileT <= visT + 0.5 &&
              tileR >= visR - 0.5 &&
              tileB >= visB - 0.5
            );
          }
        }
      }

      const allEdgesOffscreen = Boolean(
        isLiveMainCanvas &&
        drawX <= -32 &&
        drawY <= -32 &&
        (drawX + drawW) >= sw + 32 &&
        (drawY + drawH) >= sh + 32
      );
      const isManipulatingLasso = !isExport && Boolean(
        this.isDraggingLassoSelection ||
        this.isResizingLassoSelection ||
        this.isRotatingLassoSelection ||
        this._lassoFlipAnim
      );
      const usePaperShadow = Boolean(!isExport && !isActivelyMovingCamera && !isManipulatingLasso && !allEdgesOffscreen);

      ctx.save();
      if (usePaperShadow) {
        ctx.shadowColor = isLight ? 'rgba(15, 23, 42, 0.14)' : 'rgba(0, 0, 0, 0.50)';
        ctx.shadowBlur = isLight ? 20 : 26;
        ctx.shadowOffsetX = 0;
        ctx.shadowOffsetY = 5;
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(drawX, drawY, drawW, drawH);
        ctx.shadowColor = 'transparent';
        ctx.shadowBlur = 0;
        ctx.shadowOffsetY = 0;
      } else if (!tileCoversVisiblePaper) {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(visL, visT, visR - visL, visB - visT);
      }

      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = (isActivelyMovingCamera || isManipulatingLasso) ? 'medium' : 'high';
      if (sourceTex && !tileCoversVisiblePaper) {
        const texW = sourceTex.width || sourceTex.naturalWidth || 0;
        const texH = sourceTex.height || sourceTex.naturalHeight || 0;
        if (isLiveMainCanvas && texW > 16 && texH > 16 && (drawW > sw * 1.18 || drawH > sh * 1.18)) {
          const padCss = 4;
          const cL = Math.max(drawX, visL - padCss);
          const cT = Math.max(drawY, visT - padCss);
          const cR = Math.min(drawX + drawW, visR + padCss);
          const cB = Math.min(drawY + drawH, visB + padCss);
          const sx0 = Math.max(0, Math.floor(((cL - drawX) / drawW) * texW));
          const sy0 = Math.max(0, Math.floor(((cT - drawY) / drawH) * texH));
          const sx1 = Math.min(texW, Math.ceil(((cR - drawX) / drawW) * texW));
          const sy1 = Math.min(texH, Math.ceil(((cB - drawY) / drawH) * texH));
          const sW = sx1 - sx0;
          const sH = sy1 - sy0;
          if (sW > 0 && sH > 0) {
            const dx0 = drawX + (sx0 / texW) * drawW;
            const dy0 = drawY + (sy0 / texH) * drawH;
            const dW = (sW / texW) * drawW;
            const dH = (sH / texH) * drawH;
            ctx.drawImage(sourceTex, sx0, sy0, sW, sH, dx0, dy0, dW, dH);
          }
        } else {
          ctx.drawImage(sourceTex, drawX, drawY, drawW, drawH);
        }
      }

      if (isExport && this._exportPdfHiResOverride && this._exportPdfHiResOverride.canvas && this._exportPdfHiResOverride.canvas.width > 2) {
        const ov = this._exportPdfHiResOverride;
        ctx.save();
        ctx.beginPath();
        ctx.rect(drawX, drawY, drawW, drawH);
        ctx.clip();
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(
          ov.canvas,
          drawX + ov.normL * drawW,
          drawY + ov.normT * drawH,
          ov.normW * drawW,
          ov.normH * drawH
        );
        ctx.restore();
      }

      // 🌟 [고배율(132%~350%) 정지 시 현재 화면 영역만 1:1 원본 벡터 타일로 선명화 & 사파리 메모리 즉시 반환]:
      if (isLiveMainCanvas && needsHiResZoom) {
        if (hasMatchingDocTile) {
          ctx.save();
          if (!allEdgesOffscreen) {
            ctx.beginPath();
            ctx.rect(drawX, drawY, drawW, drawH);
            ctx.clip();
          }
          ctx.imageSmoothingEnabled = true;
          ctx.imageSmoothingQuality = isActivelyMovingCamera ? 'medium' : 'high';
          ctx.drawImage(
            readyTile.canvas,
            drawX + readyTile.uL * drawW,
            drawY + readyTile.uT * drawH,
            readyTile.uW * drawW,
            readyTile.uH * drawH
          );
          ctx.restore();
        }

        if (!isActivelyMovingCamera && !isActivelyInkingAny) {
          const strictL = Math.max(0, Math.floor(-drawX));
          const strictT = Math.max(0, Math.floor(-drawY));
          const strictR = Math.min(Math.ceil(drawW), Math.ceil(sw - drawX));
          const strictB = Math.min(Math.ceil(drawH), Math.ceil(sh - drawY));
          if ((strictR - strictL) > 8 && (strictB - strictT) > 8) {
            const zoomCloseEnough = Boolean(
              hasMatchingDocTile &&
              readyTile.renderedDrawW > 0 &&
              Math.abs(drawW - readyTile.renderedDrawW) <= Math.max(2, drawW * 0.035)
            );
            const coversStrictViewport = Boolean(
              zoomCloseEnough &&
              (readyTile.uL * drawW) <= (strictL + 1.5) &&
              (readyTile.uT * drawH) <= (strictT + 1.5) &&
              ((readyTile.uL + readyTile.uW) * drawW) >= (strictR - 1.5) &&
              ((readyTile.uT + readyTile.uH) * drawH) >= (strictB - 1.5)
            );
            if (!coversStrictViewport) {
              const isIOS = (typeof this.isIOSOrIPad === 'function') && this.isIOSOrIPad();
              const pad = isIOS ? 96 : 160;
              const localL = Math.max(0, Math.floor(-pad - drawX));
              const localT = Math.max(0, Math.floor(-pad - drawY));
              const localR = Math.min(Math.ceil(drawW), Math.ceil(sw + pad - drawX));
              const localB = Math.min(Math.ceil(drawH), Math.ceil(sh + pad - drawY));
              const localW = localR - localL;
              const localH = localB - localT;
              if (localW > 8 && localH > 8) {
                const tileKey = `${docUid}|${srcPageNum}|${Math.round(drawW)}|${localL},${localT},${localW},${localH}|${Math.round(Math.max(effDpr, physPerStageCss) * 100)}`;
                this._schedulePdfBoardHiResTile({
                  key: tileKey,
                  docUid,
                  pageNum,
                  srcPageNum,
                  drawW,
                  drawH,
                  localL,
                  localT,
                  localW,
                  localH,
                  effDpr: Math.max(effDpr, physPerStageCss)
                });
              }
            }
          }
        }
      }

      // 🌟 [학생 단독 고배율 확대(2.0~4.5x) 정지 시 #graphCanvas 상한과 독립된 정적 PDF 언더레이 1장 투과 렌더링]:
      if (isLiveMainCanvas && wantsReplayStaticUnderlay) {
        const uState = this._pdfReplayUnderlayState;
        const uEl = (uState && this._pdfReplayUnderlayEl && this._pdfReplayUnderlayEl.isConnected)
          ? this._pdfReplayUnderlayEl
          : null;
        const uFullEquivPxW = (uState && uEl && uState.uW > 0.001)
          ? (uEl.width / uState.uW)
          : 0;
        const hasValidUnderlay = Boolean(
          uState &&
          uEl &&
          uState.docUid === docUid &&
          uState.srcPageNum === srcPageNum &&
          uEl.width > 4 &&
          uEl.height > 4 &&
          uFullEquivPxW > (drawW * effDpr * 1.02)
        );
        if (hasValidUnderlay) {
          const tileCssL = drawX + uState.uL * drawW;
          const tileCssT = drawY + uState.uT * drawH;
          const tileCssW = uState.uW * drawW;
          const tileCssH = uState.uH * drawH;
          const lStr = `${tileCssL.toFixed(2)}px`;
          const tStr = `${tileCssT.toFixed(2)}px`;
          const wStr = `${tileCssW.toFixed(2)}px`;
          const hStr = `${tileCssH.toFixed(2)}px`;
          if (uEl.style.left !== lStr) uEl.style.left = lStr;
          if (uEl.style.top !== tStr) uEl.style.top = tStr;
          if (uEl.style.width !== wStr) uEl.style.width = wStr;
          if (uEl.style.height !== hStr) uEl.style.height = hStr;
          if (uEl.style.display !== 'block') uEl.style.display = 'block';
          this._pdfReplayUnderlayActive = true;

          // 1px 인셋 투명 창문으로 .canvas-container 배경 틈새 비침 0% & 바깥쪽은 기본 2,800px sourceTex 무봉제 연결
          const holeL = Math.max(visL, tileCssL + 1);
          const holeT = Math.max(visT, tileCssT + 1);
          const holeR = Math.min(visR, tileCssL + tileCssW - 1);
          const holeB = Math.min(visB, tileCssT + tileCssH - 1);
          if ((holeR - holeL) > 2 && (holeB - holeT) > 2) {
            ctx.clearRect(holeL, holeT, holeR - holeL, holeB - holeT);
          }
        } else if (this._pdfReplayUnderlayActive) {
          this._hidePdfReplayUnderlay();
        }

        if (!isActivelyMovingCamera && !isActivelyInkingAny) {
          const vw = Math.max(240, (typeof window !== 'undefined' && window.innerWidth) || sw);
          const vh = Math.max(200, (typeof window !== 'undefined' && window.innerHeight) || sh);
          const cRect = (this.canvas && typeof this.canvas.getBoundingClientRect === 'function')
            ? this.canvas.getBoundingClientRect()
            : null;
          const safeScaleX = (cRect && cRect.width > 16) ? (cRect.width / sw) : Math.max(0.25, stageTotalScale);
          const safeScaleY = (cRect && cRect.height > 16) ? (cRect.height / sh) : safeScaleX;
          const cLeft = cRect ? cRect.left : (Number(this._replayStageTranslateX) || 0);
          const cTop = cRect ? cRect.top : (Number(this._replayStageTranslateY) || 0);
          const stageViewL = Math.max(0, -cLeft / safeScaleX);
          const stageViewT = Math.max(0, -cTop / safeScaleY);
          const stageViewR = Math.min(sw, (vw - cLeft) / safeScaleX);
          const stageViewB = Math.min(sh, (vh - cTop) / safeScaleY);

          const strictL = Math.max(0, Math.floor(stageViewL - drawX));
          const strictT = Math.max(0, Math.floor(stageViewT - drawY));
          const strictR = Math.min(Math.ceil(drawW), Math.ceil(stageViewR - drawX));
          const strictB = Math.min(Math.ceil(drawH), Math.ceil(stageViewB - drawY));
          if ((strictR - strictL) > 8 && (strictB - strictT) > 8) {
            const scaleCloseEnough = Boolean(
              hasValidUnderlay &&
              uState.renderedPhysScale > 0 &&
              Math.abs(physPerStageCss - uState.renderedPhysScale) <= Math.max(0.06, physPerStageCss * 0.045) &&
              uState.renderedDrawW > 0 &&
              Math.abs(drawW - uState.renderedDrawW) <= Math.max(2, drawW * 0.035)
            );
            const coversStrictView = Boolean(
              scaleCloseEnough &&
              (uState.uL * drawW) <= (strictL + 1.5) &&
              (uState.uT * drawH) <= (strictT + 1.5) &&
              ((uState.uL + uState.uW) * drawW) >= (strictR - 1.5) &&
              ((uState.uT + uState.uH) * drawH) >= (strictB - 1.5)
            );
            if (!coversStrictView) {
              const isIOS = (typeof this.isIOSOrIPad === 'function') && this.isIOSOrIPad();
              const padStage = Math.max(20, Math.round((isIOS ? 76 : 128) / Math.max(1.0, safeScaleX)));
              const localL = Math.max(0, Math.floor(stageViewL - padStage - drawX));
              const localT = Math.max(0, Math.floor(stageViewT - padStage - drawY));
              const localR = Math.min(Math.ceil(drawW), Math.ceil(stageViewR + padStage - drawX));
              const localB = Math.min(Math.ceil(drawH), Math.ceil(stageViewB + padStage - drawY));
              const localW = localR - localL;
              const localH = localB - localT;
              if (localW > 8 && localH > 8) {
                const uKey = `${docUid}|${srcPageNum}|${Math.round(drawW)}|${localL},${localT},${localW},${localH}|${Math.round(physPerStageCss * 100)}`;
                this._schedulePdfReplayUnderlayTile({
                  key: uKey,
                  docUid,
                  pageNum,
                  srcPageNum,
                  drawW,
                  drawH,
                  localL,
                  localT,
                  localW,
                  localH,
                  physPerStageCss
                });
              }
            }
          }
        }
      }

      if (!isExport && !allEdgesOffscreen) {
        ctx.strokeStyle = isLight ? 'rgba(148, 163, 184, 0.55)' : 'rgba(255, 255, 255, 0.24)';
        ctx.lineWidth = 1.2;
        ctx.strokeRect(drawX, drawY, drawW, drawH);
      }
      ctx.restore();
    }

    async deletePdfPageSlide(pageNum) {
      if (!Array.isArray(this.pdfWorkedPages)) return;
      const idx = this.pdfWorkedPages.indexOf(pageNum);
      if (idx === -1) return;

      this.pdfWorkedPages.splice(idx, 1);
      if (this.pdfSavedPageStates) {
        delete this.pdfSavedPageStates[pageNum];
      }

      if (this.pdfWorkedPages.length === 0) {
        this.resetNewCanvas();
        return;
      }

      if (this.pdfPageBoardData && this.pdfPageBoardData.pageNum === pageNum) {
        const nextTarget = this.pdfWorkedPages[Math.min(idx, this.pdfWorkedPages.length - 1)];
        await this.openPdfPageOnBoard(nextTarget, { skipArchiveCurrent: true });
      } else {
        this.syncPdfBoardNavBarUI();
      }
      this.showToast(`🗑️ p.${pageNum} 캔버스를 삭제했습니다.`);
    }

    parsePdfPageSelectionSpec(specStr, totalPages = 1) {
      const maxPage = Math.max(1, Math.floor(Number(totalPages) || 1));
      const raw = (typeof specStr === 'string') ? specStr.trim() : '';
      if (!raw) {
        return { pages: [], hasInput: false, hasInvalidToken: false };
      }

      if (/^(전체|all|\*)$/i.test(raw)) {
        const allPages = [];
        for (let p = 1; p <= maxPage; p++) allPages.push(p);
        return { pages: allPages, hasInput: true, hasInvalidToken: false };
      }

      // 공백 포함 구간("3 - 8", "3 ~ 8") 및 전각 기호 정규화
      const normalized = raw
        .replace(/[，、；;]/g, ',')
        .replace(/[～〜–—−]/g, '-')
        .replace(/(\d+)\s*[-~]\s*(\d+)/g, '$1-$2')
        .replace(/(\d+)\s*[-~]\s*(?=,|$)/g, '$1-');

      const tokens = normalized.split(/[,\s]+/).filter(Boolean);
      const pages = [];
      const seen = new Set();
      let hasInvalidToken = false;

      const pushValid = (p) => {
        if (p >= 1 && p <= maxPage && !seen.has(p)) {
          seen.add(p);
          pages.push(p);
        }
      };

      for (let i = 0; i < tokens.length; i++) {
        const tk = tokens[i];
        if (/^\d+$/.test(tk)) {
          const num = parseInt(tk, 10);
          if (num >= 1 && num <= maxPage) {
            pushValid(num);
          } else {
            hasInvalidToken = true;
          }
          continue;
        }
        // 타이핑 도중 미완성 하이픈("3-")은 시작 페이지가 유효하면 에러 깜빡임 없이 시작 페이지만 인정
        const trailingMatch = tk.match(/^(\d+)[-~]$/);
        if (trailingMatch) {
          const startNum = parseInt(trailingMatch[1], 10);
          if (startNum >= 1 && startNum <= maxPage) {
            pushValid(startNum);
          } else {
            hasInvalidToken = true;
          }
          continue;
        }
        const rangeMatch = tk.match(/^(\d+)[-~](\d+)$/);
        if (rangeMatch) {
          const a = parseInt(rangeMatch[1], 10);
          const b = parseInt(rangeMatch[2], 10);
          const lo = Math.min(a, b);
          const hi = Math.max(a, b);
          if (hi < 1 || lo > maxPage) {
            hasInvalidToken = true;
          } else {
            const clampedLo = Math.max(1, lo);
            const clampedHi = Math.min(maxPage, hi);
            for (let p = clampedLo; p <= clampedHi; p++) {
              pushValid(p);
            }
          }
          continue;
        }
        hasInvalidToken = true;
      }

      return { pages, hasInput: true, hasInvalidToken };
    }

    syncPdfPageRangeInsertUI() {
      const inputEl = document.getElementById('inputPdfPageRangeSpec');
      const groupEl = document.getElementById('pdfPageInsertGroup');
      const btnEl = document.getElementById('btnPdfOpenFullPage');
      const lblEl = document.getElementById('lblPdfOpenFullPage') || (btnEl && btnEl.querySelector('.open-page-btn-text'));
      const total = this.pdfTotalPages || (this.pdfDoc && this.pdfDoc.numPages) || 1;
      const rawVal = inputEl ? inputEl.value : '';
      const { pages, hasInput } = this.parsePdfPageSelectionSpec(rawVal, total);

      const maxSlides = (typeof this.getMaxLessonSlidesLimit === 'function') ? this.getMaxLessonSlidesLimit() : 100;
      const replaceMode = Boolean(this._isReplacingViaNextCrop || this.hasAnyWorkspaceContent());
      const existingPlaylistLen = (this.isLessonPlaylistActive && Array.isArray(this.lessonPlaylistSlides) && this.lessonPlaylistSlides.length > 0)
        ? this.lessonPlaylistSlides.length
        : 0;
      const occupiedBefore = replaceMode
        ? Math.max(1, existingPlaylistLen)
        : (existingPlaylistLen > 1 ? (existingPlaylistLen - 1) : 0);
      const isOverQuota = Boolean(hasInput && pages.length > 0 && (occupiedBefore + pages.length > maxSlides));
      const isInvalid = Boolean((hasInput && pages.length === 0) || isOverQuota);
      const isValidSelection = Boolean(hasInput && pages.length > 0 && !isOverQuota);

      if (inputEl) {
        inputEl.title = rawVal.trim()
          ? (isOverQuota
            ? `최대 ${maxSlides}장 제한 초과 (현재 선택: ${pages.length}장)`
            : `선택됨: ${pages.length}장 (${rawVal.trim()})`)
          : '페이지 범위 입력 (예: 1-5, 8)';
      }

      if (groupEl) {
        groupEl.classList.toggle('has-invalid-range', isInvalid);
      }
      if (btnEl) {
        btnEl.classList.toggle('has-range-selection', isValidSelection);
        btnEl.classList.toggle('has-invalid-range', isInvalid);
      }
      if (lblEl) {
        if (!hasInput) {
          lblEl.textContent = '현재 페이지 삽입';
        } else if (isOverQuota) {
          lblEl.textContent = `${maxSlides}장 초과 (${pages.length})`;
        } else if (pages.length > 0) {
          lblEl.textContent = `${pages.length}페이지 삽입`;
        } else {
          lblEl.textContent = '범위 확인';
        }
      }
    }

    async handlePdfInsertPagesAction() {
      if (!this.pdfDoc) {
        this.showToast('⚠️ 먼저 PDF 문서를 열어주세요.');
        return;
      }
      this._isPdfBatchCropMode = false;
      if (this.isPdfCropModeActive) {
        this.togglePdfCropMode(false, { silentToast: true });
      }
      const total = this.pdfTotalPages || this.pdfDoc.numPages || 1;
      const inputEl = document.getElementById('inputPdfPageRangeSpec');
      const rawVal = inputEl ? inputEl.value : '';
      const { pages, hasInput } = this.parsePdfPageSelectionSpec(rawVal, total);

      if (!hasInput) {
        await this.openMultiplePdfPagesOnBoard([this.pdfCurrentPage || 1]);
        return;
      }
      if (pages.length === 0) {
        this.showToast(`⚠️ 유효한 페이지 번호(1~${total})를 입력해 주세요. (예: 1-5, 8)`);
        if (inputEl) inputEl.focus();
        return;
      }
      await this.openMultiplePdfPagesOnBoard(pages);
    }

    _renumberDefaultPlaylistSlideTitles() {
      if (!Array.isArray(this.lessonPlaylistSlides)) return;
      for (let i = 0; i < this.lessonPlaylistSlides.length; i++) {
        const s = this.lessonPlaylistSlides[i];
        if (!s) continue;
        if (!s.title || /^\d+$/.test(String(s.title).trim())) {
          s.title = String(i + 1);
        }
        if (!s.slideTitle || /^\d+$/.test(String(s.slideTitle).trim())) {
          s.slideTitle = String(i + 1);
        }
      }
    }

    _scheduleNextPdfSlidePrefetch(direction = 1) {
      if (this._nextPdfSlidePrefetchTimer) {
        clearTimeout(this._nextPdfSlidePrefetchTimer);
        this._nextPdfSlidePrefetchTimer = null;
      }
      this._pdfPrefetchSeq = (this._pdfPrefetchSeq || 0) + 1;
      const seq = this._pdfPrefetchSeq;
      if (!this.isLessonPlaylistActive || !Array.isArray(this.lessonPlaylistSlides)) return;
      const len = this.lessonPlaylistSlides.length;
      if (len <= 1) return;

      const isIOS = (typeof this.isIOSOrIPad === 'function') && this.isIOSOrIPad();
      const dir = (Number(direction) < 0) ? -1 : 1;
      const baseIdx = Math.max(0, Math.min(len - 1, this.lessonPlaylistIndex || 0));
      // PC(3장 캐시): 현재 + 진행 방향 +1 ➔ +2(다음·다다음) 순차 준비 / iPad(2장 캐시): 현재 + 진행 방향 +1 단 1장만 안전 준비
      const candidateOffsets = isIOS ? [dir] : [dir, dir * 2];
      const hasUncachedTarget = candidateOffsets.some((off) => {
        const idx = baseIdx + off;
        if (idx < 0 || idx >= len) return false;
        const sl = this.lessonPlaylistSlides[idx];
        const pbd = sl && (sl.pdfPageBoardData || (sl.suspendedPdfBoardState && sl.suspendedPdfBoardState.pdfPageBoardData));
        if (!pbd || (!pbd.pdfDocUid && !pbd.dataUrl)) return false;
        const srcPageNum = pbd.pdfSourcePageNum || pbd.pageNum || 1;
        return !this._getPdfPageCanvasFromCache(pbd.pageNum, pbd.dataUrl || '', pbd.pdfDocUid || '', srcPageNum);
      });
      if (!hasUncachedTarget) return;

      const isModalBlocking = () => Boolean(
        this.isPdfModalOpen ||
        (typeof this.isSlideOverviewModalOpen === 'function' && this.isSlideOverviewModalOpen())
      );
      const isPointerBusy = () => Boolean(
        this.isDrawingInk ||
        this.isStylusDrawing ||
        this._isDrawingCardInk ||
        this.isPanning ||
        this.isBoardPanning ||
        this._pinchState
      );

      const delayMs = isIOS ? 85 : 28;
      this._nextPdfSlidePrefetchTimer = setTimeout(async () => {
        this._nextPdfSlidePrefetchTimer = null;
        if (seq !== this._pdfPrefetchSeq) return;
        if (!this.isLessonPlaylistActive || !Array.isArray(this.lessonPlaylistSlides)) return;
        if (isModalBlocking()) return;
        if (isPointerBusy()) {
          this._nextPdfSlidePrefetchTimer = setTimeout(() => {
            if (seq === this._pdfPrefetchSeq) this._scheduleNextPdfSlidePrefetch(dir);
          }, 220);
          return;
        }

        const curBase = Math.max(0, Math.min(this.lessonPlaylistSlides.length - 1, this.lessonPlaylistIndex || 0));
        const curSlide = this.lessonPlaylistSlides[curBase];
        const curPbd = (this.pdfPageBoardData && (this.pdfPageBoardData.pdfDocUid || this.pdfPageBoardData.dataUrl))
          ? this.pdfPageBoardData
          : (curSlide && (curSlide.pdfPageBoardData || (curSlide.suspendedPdfBoardState && curSlide.suspendedPdfBoardState.pdfPageBoardData)));
        if (curPbd && curPbd._loadingPromise) {
          try { await curPbd._loadingPromise; } catch (_) { }
          if (seq !== this._pdfPrefetchSeq || isModalBlocking() || isPointerBusy()) return;
        }

        const offsets = isIOS ? [dir] : [dir, dir * 2];
        for (let k = 0; k < offsets.length; k++) {
          if (seq !== this._pdfPrefetchSeq || isModalBlocking() || isPointerBusy()) break;
          if (!this.isLessonPlaylistActive || !Array.isArray(this.lessonPlaylistSlides)) break;
          const idx = (this.lessonPlaylistIndex || 0) + offsets[k];
          if (idx < 0 || idx >= this.lessonPlaylistSlides.length) continue;
          const sl = this.lessonPlaylistSlides[idx];
          const pbd = sl && (sl.pdfPageBoardData || (sl.suspendedPdfBoardState && sl.suspendedPdfBoardState.pdfPageBoardData));
          if (!pbd || (!pbd.pdfDocUid && !pbd.dataUrl)) continue;
          const srcPageNum = pbd.pdfSourcePageNum || pbd.pageNum || 1;
          const preCached = this._getPdfPageCanvasFromCache(pbd.pageNum, pbd.dataUrl || '', pbd.pdfDocUid || '', srcPageNum);
          if (preCached) {
            this._syncPdfBoardResolvedAspectIfNeeded(pbd, preCached);
            continue;
          }
          if (typeof this._ensurePdfBoardCanvasFromDataUrl === 'function') {
            try {
              const prefetchedCv = await this._ensurePdfBoardCanvasFromDataUrl({ ...pbd, canvas: null });
              if (prefetchedCv) {
                this._syncPdfBoardResolvedAspectIfNeeded(pbd, prefetchedCv);
              }
            } catch (_) { }
            if (k + 1 < offsets.length) {
              await new Promise((r) => setTimeout(r, 16));
            }
          }
        }
      }, delayMs);
    }

    async openPdfPageOnBoard(pageNum, options = {}) {
      const target = pageNum || this.pdfCurrentPage || 1;
      return this.openMultiplePdfPagesOnBoard([target], options);
    }

    async openMultiplePdfPagesOnBoard(pageNumbers, options = {}) {
      if (!this.pdfDoc) {
        this.showToast('⚠️ 먼저 PDF 문서를 열어주세요.');
        return false;
      }
      const total = this.pdfTotalPages || this.pdfDoc.numPages || 1;
      const rawList = Array.isArray(pageNumbers) ? pageNumbers : [pageNumbers];
      const validPages = [];
      const seenPages = new Set();
      for (let i = 0; i < rawList.length; i++) {
        const p = Math.round(Number(rawList[i]));
        if (Number.isFinite(p) && p >= 1 && p <= total && !seenPages.has(p)) {
          seenPages.add(p);
          validPages.push(p);
        }
      }
      if (validPages.length === 0) {
        this.showToast(`⚠️ 유효한 페이지 번호(1~${total})를 입력해 주세요.`);
        return false;
      }

      const skipArchive = Boolean(options && options.skipArchiveCurrent);
      const hasExistingContent = !skipArchive && this.hasAnyWorkspaceContent();
      const replaceMode = Boolean(this._isReplacingViaNextCrop || hasExistingContent);
      const maxSlides = (typeof this.getMaxLessonSlidesLimit === 'function') ? this.getMaxLessonSlidesLimit() : 100;
      const existingPlaylistLen = (this.isLessonPlaylistActive && Array.isArray(this.lessonPlaylistSlides) && this.lessonPlaylistSlides.length > 0)
        ? this.lessonPlaylistSlides.length
        : 0;
      const occupiedBefore = replaceMode
        ? Math.max(1, existingPlaylistLen)
        : (existingPlaylistLen > 1 ? (existingPlaylistLen - 1) : 0);

      if (occupiedBefore + validPages.length > maxSlides) {
        const remain = Math.max(0, maxSlides - occupiedBefore);
        const msg = remain > 0
          ? `한 파일에는 최대 ${maxSlides}장까지 저장할 수 있습니다. (현재 ${remain}장 더 삽입 가능)`
          : `한 파일에는 최대 ${maxSlides}장까지 저장할 수 있습니다. 추가 내용은 새 파일에서 이어서 작성해 주세요.`;
        this.showToast(remain > 0
          ? `⚠️ 최대 ${maxSlides}장 제한: 현재 ${remain}장까지 추가할 수 있습니다.`
          : `⚠️ 한 파일에는 최대 ${maxSlides}장까지 추가할 수 있습니다.`);
        if (typeof this.showTossPaymentResultModal === 'function') {
          this.showTossPaymentResultModal({
            status: 'warning',
            title: `캔버스는 최대 ${maxSlides}장까지 추가할 수 있습니다`,
            message: msg
          });
        }
        return false;
      }

      this.setLessonTeachingMode('page');
      this._isReplacingViaNextCrop = false;

      if (typeof this._finalizeActiveInkBeforeSlideSwitch === 'function') {
        this._finalizeActiveInkBeforeSlideSwitch();
      }
      let insertStartIdx = 0;
      let preInsertPdfSnap = null;
      const isEmptySlotInDeck = Boolean(
        !replaceMode &&
        this.isLessonPlaylistActive &&
        Array.isArray(this.lessonPlaylistSlides) &&
        this.lessonPlaylistSlides.length > 1
      );
      const existingEmptySlotUid = (isEmptySlotInDeck && this.lessonPlaylistSlides[this.lessonPlaylistIndex || 0])
        ? String(this.lessonPlaylistSlides[this.lessonPlaylistIndex || 0].slideUid || '')
        : '';
      if (replaceMode) {
        if (this.isAudioRecording) {
          this._isAudioWaitingForNextSlideSetup = true;
          this._archiveCurrentBeforeNextCapture();
          insertStartIdx = this.lessonPlaylistSlides.length;
        } else {
          if (this._isAudioReplayActive || this.isAudioPlaying) {
            this.stopAudioPlayback(true);
          }
          if (!this.isLessonPlaylistActive || !Array.isArray(this.lessonPlaylistSlides) || this.lessonPlaylistSlides.length === 0) {
            const firstExisting = this.serializeFullSlideState('1', (typeof this._allocateSlideUid === 'function') ? this._allocateSlideUid() : '');
            if (typeof this._saveLiveUndoStackToSlide === 'function') {
              this._saveLiveUndoStackToSlide(firstExisting);
            }
            this.lessonPlaylistSlides = [firstExisting];
            this.lessonPlaylistIndex = 0;
            this.isLessonPlaylistActive = true;
          } else {
            if (typeof this._ensurePlaylistSlideUids === 'function') {
              this._ensurePlaylistSlideUids(this.lessonPlaylistSlides, true);
            }
            if (typeof this._bindAudioNextSlideUidsBeforePlaylistMutate === 'function') {
              this._bindAudioNextSlideUidsBeforePlaylistMutate(this.lessonPlaylistSlides);
            }
            this.saveCurrentSlideIntoPlaylist();
          }
          preInsertPdfSnap = (!this.isHistoryProcessing && typeof this._captureFullWorkspaceSnapshot === 'function')
            ? this._captureFullWorkspaceSnapshot({ includePlaylist: true })
            : null;
          insertStartIdx = Math.min(this.lessonPlaylistSlides.length, (this.lessonPlaylistIndex || 0) + 1);
        }
      } else {
        if (this.isAudioRecording) {
          this._isAudioWaitingForNextSlideSetup = true;
        } else if (isEmptySlotInDeck) {
          if (this._isAudioReplayActive || this.isAudioPlaying) {
            this.stopAudioPlayback(true);
          }
          if (typeof this._ensurePlaylistSlideUids === 'function') {
            this._ensurePlaylistSlideUids(this.lessonPlaylistSlides, true);
          }
          if (typeof this._bindAudioNextSlideUidsBeforePlaylistMutate === 'function') {
            this._bindAudioNextSlideUidsBeforePlaylistMutate(this.lessonPlaylistSlides);
          }
          this.saveCurrentSlideIntoPlaylist();
          preInsertPdfSnap = (!this.isHistoryProcessing && typeof this._captureFullWorkspaceSnapshot === 'function')
            ? this._captureFullWorkspaceSnapshot({ includePlaylist: true })
            : null;
        }
      }

      // 현재 캔버스의 이전 문제 카드·그래프 카드·필기·PDF 보드 데이터를 100% 깨끗하게 초기화하여 슬라이드 간 섞임 원천 차단!
      this.resetBoardAndProblemCardsForNext();

      if (this._pdfPageCanvasCacheDoc !== this.pdfDoc) {
        if (this._pdfPageCanvasCache) {
          Object.keys(this._pdfPageCanvasCache).forEach((k) => {
            const oldCv = this._pdfPageCanvasCache[k];
            if (oldCv && typeof oldCv === 'object') {
              oldCv._evicted = true;
              if (oldCv._mipCanvas) {
                try { oldCv._mipCanvas.width = 1; oldCv._mipCanvas.height = 1; } catch (e) { }
                oldCv._mipCanvas = null;
              }
              try { oldCv.width = 1; oldCv.height = 1; } catch (e) { }
            }
          });
        }
        this._pdfPageCanvasCacheDoc = this.pdfDoc;
        this._pdfPageCanvasCache = {};
        this._pdfPageCanvasCacheOrder = [];
      }
      if (this.pdfDoc && !this.pdfDoc._graphlyDocUid) {
        this.pdfDoc._graphlyDocUid = `pdfdoc_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      }
      const activeDocUid = (this.pdfDoc && this.pdfDoc._graphlyDocUid) || '';
      if (activeDocUid && this._cachedPdfBytes && this._cachedPdfBytes.byteLength > 0 && (!this._pdfBytesByDocUid || !this._pdfBytesByDocUid.has(activeDocUid))) {
        this._registerPdfBytesForDocUid(activeDocUid, this._cachedPdfBytes, this.pdfDoc);
      }
      const hasBackedVecPdf = Boolean(activeDocUid && this._hasLivePdfSourceForBoard({ pdfDocUid: activeDocUid }));

      // 🌟 [초고속 온디맨드 설계]: 첫 번째 선택 페이지(validPages[0]) 딱 1장만 즉시 렌더링하고, 나머지 N-1장은 0MB 메타데이터로만 세팅!
      const targetPage = validPages[0];
      let pageCanvas = this._getPdfPageCanvasFromCache(targetPage, '', activeDocUid, targetPage);
      if (!pageCanvas) {
        const isIOSOpen = (typeof this.isIOSOrIPad === 'function') && this.isIOSOrIPad();
        pageCanvas = await this._renderPdfDocPageToCanvas(this.pdfDoc, targetPage, isIOSOpen ? 2400 : 2800);
        if (!pageCanvas) {
          this.showToast('⚠️ 선택한 PDF 페이지를 렌더링하지 못했습니다.');
          return false;
        }
        pageCanvas._cachedDataUrl = hasBackedVecPdf ? '' : this.encodeCanvasSmartWebP(pageCanvas, 0.88);
        this._putPdfPageCanvasInCache(targetPage, pageCanvas, pageCanvas._cachedDataUrl, activeDocUid, targetPage);
      } else if (!pageCanvas._cachedDataUrl && !hasBackedVecPdf) {
        pageCanvas._cachedDataUrl = this.encodeCanvasSmartWebP(pageCanvas, 0.88);
      }

      const baseYSpan = 8.4;
      this.ySpan = baseYSpan;
      this.xSpan = 11.5;
      this._suspendedPdfBoardState = null;
      this._isTempPdfProblemCard = false;
      this.enterBoardMode();
      this.panX = 0;
      this.panY = 0;
      this.setZoomLevel(1.0);

      const aspect = pageCanvas.height / Math.max(1, pageCanvas.width);
      const sw = Math.max(360, this.screenWidth || window.innerWidth || 1920);
      const sh = Math.max(360, this.screenHeight || window.innerHeight || 1080);
      const unitScale = (sh / 2) / baseYSpan;
      const targetScreenW = this._calcPdfBoardTargetScreenWidth(sw, sh);
      const mathW = targetScreenW / unitScale;
      const mathH = mathW * aspect;

      const topMarginPx = 58;
      const yTopMath = (sh / 2 - topMarginPx) / unitScale;
      const centerX = 0;
      const centerY = yTopMath - mathH / 2;

      this._invalidatePdfBoardHiResTile(true);

      this.pdfPageBoardData = {
        pageNum: targetPage,
        pdfSourcePageNum: targetPage,
        totalPages: total,
        pdfDocUid: activeDocUid,
        canvas: pageCanvas,
        dataUrl: pageCanvas._cachedDataUrl || '',
        pixelW: pageCanvas.width,
        pixelH: pageCanvas.height,
        aspect,
        mathW,
        mathH,
        centerX,
        centerY,
        baseYSpan
      };
      this._setPdfBoardFittedStageMeta(this.pdfPageBoardData, sw, sh);

      if (!this.graphs || this.graphs.length === 0) {
        this.showAxes = false;
        this.updateAxesUI();
      }

      this._inkBakeDirty = true;

      this.updatePdfPageNavUI(targetPage, true);
      if (typeof this.closeDrawer === 'function' && !this.isDrawerCollapsed) {
        this.closeDrawer();
      }
      if (!this.isInkMode) {
        this.toggleInkMode(true);
      }
      if (this.activeInkTool !== 'highlighter') {
        this.setActiveInkTool('pen');
      }

      // 나머지 2..K번 슬라이드 경량 메타데이터 0ms 동기 생성 (<canvas> 할당 · getPage 워커 호출 · page.render 0회!)
      const defaultAspect = (pageCanvas && pageCanvas.width > 0)
        ? (pageCanvas.height / pageCanvas.width)
        : ((this.pdfDefaultPageSize && this.pdfDefaultPageSize.width > 0)
          ? (this.pdfDefaultPageSize.height / this.pdfDefaultPageSize.width)
          : aspect);
      const buildRestSlides = (templateSlide) => {
        if (validPages.length <= 1) return [];
        const restPages = validPages.slice(1);
        const mathW_i = targetScreenW / unitScale;
        const mathH_i = mathW_i * defaultAspect;
        const centerY_i = yTopMath - mathH_i / 2;
        return restPages.map((pNum, idx) => {
          const cloned = this._fastCloneSlideValue(templateSlide);
          delete cloned._inkLruId;
          delete cloned._runtimeUndoStack;
          delete cloned._runtimeRedoStack;
          cloned.slideUid = (typeof this._allocateSlideUid === 'function') ? this._allocateSlideUid() : `sl_pdf_${Date.now()}_${idx}`;
          cloned.audioSyncData = null;
          const nextPbd = {
            pageNum: pNum,
            pdfSourcePageNum: pNum,
            totalPages: total,
            pdfDocUid: activeDocUid,
            canvas: null,
            dataUrl: '',
            pixelW: 0,
            pixelH: 0,
            aspect: defaultAspect,
            mathW: mathW_i,
            mathH: mathH_i,
            centerX: 0,
            centerY: centerY_i,
            baseYSpan,
            pendingAspectSync: true
          };
          cloned.pdfPageBoardData = nextPbd;
          this._setPdfBoardFittedStageMeta(cloned.pdfPageBoardData, sw, sh);
          return cloned;
        });
      };

      if (replaceMode) {
        if (this.isAudioRecording) {
          this._finalizeAppendedCaptureSlide('');
          const firstInsertedSlide = this.lessonPlaylistSlides[this.lessonPlaylistIndex];
          const restSlides = await buildRestSlides(firstInsertedSlide);
          if (restSlides.length > 0) {
            this.lessonPlaylistSlides.push(...restSlides);
            this._renumberDefaultPlaylistSlideTitles();
            this.syncLessonPlaylistNavBarUI();
          }
        } else {
          if (typeof this._ensurePlaylistSlideUids === 'function') {
            this._ensurePlaylistSlideUids(this.lessonPlaylistSlides, true);
          }
          this.undoStack = [];
          this.redoStack = [];
          this.audioSyncData = null;
          const firstInsertedSlide = this.serializeFullSlideState(String(insertStartIdx + 1));
          const restSlides = await buildRestSlides(firstInsertedSlide);
          this.lessonPlaylistSlides.splice(insertStartIdx, 0, firstInsertedSlide, ...restSlides);
          if (typeof this._remapPlaylistAudioNextSlideIndices === 'function') {
            this._remapPlaylistAudioNextSlideIndices(this.lessonPlaylistSlides);
          }
          this.lessonPlaylistIndex = insertStartIdx;
          this.isLessonPlaylistActive = true;
          this._renumberDefaultPlaylistSlideTitles();
          this._isAudioWaitingForNextSlideSetup = false;
          this._alreadyArchivedBeforePdfModal = false;
          if (preInsertPdfSnap && typeof this._injectPostSlideDeleteUndoEntry === 'function') {
            this._injectPostSlideDeleteUndoEntry(
              preInsertPdfSnap,
              validPages.length > 1
                ? `↺ 추가한 PDF ${validPages.length}페이지를 취소했습니다`
                : `↺ 추가한 PDF 페이지(p.${targetPage})를 취소했습니다`,
              validPages.length > 1
                ? `↻ PDF ${validPages.length}페이지 다시 추가됨`
                : `↻ PDF 페이지(p.${targetPage}) 다시 추가됨`
            );
          } else {
            if (typeof this._saveLiveUndoStackToSlide === 'function') {
              this._saveLiveUndoStackToSlide(firstInsertedSlide);
            }
            if (typeof this.updateUndoRedoUI === 'function') {
              this.updateUndoRedoUI();
            }
          }
          this._loadedSlideRef = firstInsertedSlide;
          if (typeof this._computeLiveWorkspaceFastSignature === 'function') {
            this._loadedSlideFastSig = this._computeLiveWorkspaceFastSignature();
          }
          this._slideDirty = false;
          this.syncLessonPlaylistNavBarUI();
        }
      } else {
        this._isAudioWaitingForNextSlideSetup = false;
        if (this.isAudioRecording) {
          if (!this.audioInitialState || (this.getAudioRecordElapsedMs() < 400 && (!this.audioTimeline || this.audioTimeline.length <= 1))) {
            this.audioInitialState = this._captureAudioWorkspaceKeyframe();
          }
          this._recordAudioWorkspaceStateIfNeeded(true);
        } else {
          this.undoStack = [];
          this.redoStack = [];
          if (typeof this.updateUndoRedoUI === 'function') {
            this.updateUndoRedoUI();
          }
          if (typeof this._isCapturingLiveBroadcastNow === 'function' && this._isCapturingLiveBroadcastNow() && typeof this._recordAudioWorkspaceStateIfNeeded === 'function') {
            this._recordAudioWorkspaceStateIfNeeded(true);
          }
        }
        const firstSlide = this.serializeFullSlideState('1', existingEmptySlotUid || undefined);
        if (!this.isAudioRecording && !isEmptySlotInDeck && typeof this._saveLiveUndoStackToSlide === 'function') {
          this._saveLiveUndoStackToSlide(firstSlide);
        }
        const restSlides = await buildRestSlides(firstSlide);
        if (this.isLessonPlaylistActive && Array.isArray(this.lessonPlaylistSlides) && this.lessonPlaylistSlides.length > 1) {
          const curIdx = Math.max(0, Math.min(this.lessonPlaylistSlides.length - 1, this.lessonPlaylistIndex || 0));
          this.lessonPlaylistSlides.splice(curIdx, 1, firstSlide, ...restSlides);
          if (typeof this._remapPlaylistAudioNextSlideIndices === 'function') {
            this._remapPlaylistAudioNextSlideIndices(this.lessonPlaylistSlides);
          }
          this.lessonPlaylistIndex = curIdx;
          this._renumberDefaultPlaylistSlideTitles();
          if (!this.isAudioRecording && preInsertPdfSnap && typeof this._injectPostSlideDeleteUndoEntry === 'function') {
            this._injectPostSlideDeleteUndoEntry(
              preInsertPdfSnap,
              validPages.length > 1
                ? `↺ 추가한 PDF ${validPages.length}페이지를 취소했습니다`
                : `↺ 추가한 PDF 페이지(p.${targetPage})를 취소했습니다`,
              validPages.length > 1
                ? `↻ PDF ${validPages.length}페이지 다시 추가됨`
                : `↻ PDF 페이지(p.${targetPage}) 다시 추가됨`
            );
          }
        } else {
          this.lessonPlaylistSlides = [firstSlide, ...restSlides];
          this.lessonPlaylistIndex = 0;
          this.isLessonPlaylistActive = true;
          this._renumberDefaultPlaylistSlideTitles();
        }
        this._loadedSlideRef = firstSlide;
        if (typeof this._computeLiveWorkspaceFastSignature === 'function') {
          this._loadedSlideFastSig = this._computeLiveWorkspaceFastSignature();
        }
        this._slideDirty = false;
        this.syncLessonPlaylistNavBarUI();
      }

      this.closePdfModal();

      this.syncControls();
      this.renderLayerList();
      this.renderFuncList();
      this.syncPdfBoardNavBarUI();
      this.syncGraphSnapBarUI();
      this.render();
      this._scheduleNextPdfSlidePrefetch();

      if (validPages.length >= 2 && !(options && options.silentToast)) {
        this.showToast(`📑 선택한 ${validPages.length}페이지를 슬라이드로 삽입했습니다!`);
      }
      return true;
    }

    _calcPdfBoardTargetScreenWidth(sw = (this.screenWidth || window.innerWidth || 1280), sh = (this.screenHeight || window.innerHeight || 720)) {
      const safeW = Math.max(360, sw);
      const safeH = Math.max(360, sh);
      const isCompactTabletWidth = safeW <= 1440;
      const sideClearancePx = isCompactTabletWidth ? 112 : 148;
      const widthRatio = isCompactTabletWidth ? 0.91 : 0.84;
      return Math.min(safeW - sideClearancePx, Math.max(safeW * widthRatio, safeH * 1.18));
    }

    _setPdfBoardFittedStageMeta(pbd, stageW, stageH) {
      if (!pbd || typeof pbd !== 'object') return;
      try {
        Object.defineProperty(pbd, '_fittedStageW', {
          value: Math.round(Number(stageW) || 0),
          writable: true,
          configurable: true,
          enumerable: false
        });
        Object.defineProperty(pbd, '_fittedStageH', {
          value: Math.round(Number(stageH) || 0),
          writable: true,
          configurable: true,
          enumerable: false
        });
      } catch (_) {
        pbd._fittedStageW = Math.round(Number(stageW) || 0);
        pbd._fittedStageH = Math.round(Number(stageH) || 0);
      }
    }

    _stampPdfBoardStrokeUnitScales(strokesList, refStageH, refYSpan) {
      if (!Array.isArray(strokesList) || strokesList.length === 0) return;
      const safeH = Math.max(360, Number(refStageH) || this.screenHeight || 900);
      const safeYSpan = Math.max(0.05, Number(refYSpan) || this.ySpan || 8.4);
      const baseUnitScale100 = (safeH / 2) / safeYSpan;
      if (!(baseUnitScale100 > 0)) return;
      for (let i = 0; i < strokesList.length; i++) {
        const st = strokesList[i];
        if (!st || (st.target || 'board') === 'board' || !st.onPdfBoard) continue;
        if (!(st.pdfUnitScale > 0)) {
          st.pdfUnitScale = Number((baseUnitScale100 * (st.zoom || 1.0)).toFixed(4));
        }
      }
    }

    _resetPdfBoardViewToTopFit() {
      const pbd = this.pdfPageBoardData;
      if (!pbd || !(pbd.mathW > 0) || !(pbd.mathH > 0)) return false;
      const sw = Math.max(360, this.screenWidth || (typeof window !== 'undefined' && window.innerWidth) || 1280);
      const sh = Math.max(360, this.screenHeight || (typeof window !== 'undefined' && window.innerHeight) || 720);
      const targetScreenW = this._calcPdfBoardTargetScreenWidth(sw, sh);
      const unitScale100 = targetScreenW / pbd.mathW;
      const nextYSpan = (sh / 2) / Math.max(0.05, unitScale100);
      const topMarginPx = 58;
      const pageTopMY = (pbd.centerY || 0) + pbd.mathH / 2;
      this.ySpan = nextYSpan;
      pbd.baseYSpan = nextYSpan;
      this.panX = -(pbd.centerX || 0) * unitScale100;
      this.panY = topMarginPx - (sh / 2) + pageTopMY * unitScale100;
      this.setZoomLevel(1.0);
      this._setPdfBoardFittedStageMeta(pbd, sw, sh);
      this._restoredAuthorStageW = sw;
      this._restoredAuthorStageH = sh;
      this._invalidatePdfBoardHiResTile(true);
      this._inkBakeDirty = true;
      if (typeof this.clearInkCache === 'function') this.clearInkCache();
      if (typeof this.updateProblemCardPosition === 'function') this.updateProblemCardPosition();
      return true;
    }

    // 🌟 [편집기 통PDF 화면 가로폭 자동 리피팅]:
    // 세로모드(또는 타 해상도)에서 저장된 통PDF를 가로모드 [편집]으로 불러오거나 기기를 가로⇄세로 회전할 때,
    // 필기·도형·카드·음성 좌표는 1px도 변경하지 않고 카메라 기준 화각(ySpan)만 현재 화면 가로폭 맞춤(100%~350%)으로 자동 보정!
    _fitPdfBoardToCurrentViewport(options = null) {
      const pbd = this.pdfPageBoardData;
      if (!this.isGraphCovered || !pbd || !(pbd.mathW > 0) || !(pbd.mathH > 0)) return false;
      if (
        this._isCapturingExportSnapshots ||
        this._isRenderingViewerCompositeTile ||
        this._isRenderingGraphSnapshot ||
        this.isStudentAudioVideoOnlyMode ||
        this._isAudioReplayActive ||
        (typeof this._isFixedReplayStageActive === 'function' && this._isFixedReplayStageActive()) ||
        (typeof this._isSmartNoteViewerOverlayOpen === 'function' && this._isSmartNoteViewerOverlayOpen())
      ) {
        return false;
      }

      const sw = Math.max(360, this.screenWidth || (typeof window !== 'undefined' && window.innerWidth) || 1280);
      const sh = Math.max(360, this.screenHeight || (typeof window !== 'undefined' && window.innerHeight) || 720);
      const curYSpan = Math.max(0.05, Number(this.ySpan) || Number(pbd.baseYSpan) || 8.4);
      const targetScreenW = this._calcPdfBoardTargetScreenWidth(sw, sh);
      const curPdfW100 = pbd.mathW * ((sh / 2) / curYSpan);
      const prevW = Math.max(360, Number((options && options.prevW) || pbd._fittedStageW || this._restoredAuthorStageW || sw));
      const prevH = Math.max(360, Number((options && options.prevH) || pbd._fittedStageH || this._restoredAuthorStageH || sh));

      this._stampPdfBoardStrokeUnitScales(this.inkStrokes, prevH, curYSpan);

      if (Math.abs(curPdfW100 - targetScreenW) / Math.max(1, targetScreenW) <= 0.015) {
        if ((this.zoomLevel || 1.0) < 1.0) {
          this.setZoomLevel(1.0);
        }
        this._setPdfBoardFittedStageMeta(pbd, sw, sh);
        return false;
      }

      const clampedZoom = Math.max(1.0, Math.min(3.5, Number(this.zoomLevel) || 1.0));
      const oldUnitScale100 = (prevH / 2) / curYSpan;
      const oldUnitScale = oldUnitScale100 * clampedZoom;
      const newUnitScale100 = targetScreenW / pbd.mathW;
      const nextYSpan = (sh / 2) / Math.max(0.05, newUnitScale100);
      const newUnitScale = newUnitScale100 * clampedZoom;
      const topMarginPx = 58;
      const pageCenterX = pbd.centerX || 0;
      const pageCenterY = pbd.centerY || 0;
      const pageTopMY = pageCenterY + pbd.mathH / 2;
      const pageBottomMY = pageCenterY - pbd.mathH / 2;
      const prevPanX = Number(this.panX) || 0;
      const prevPanY = Number(this.panY) || 0;

      this.ySpan = nextYSpan;
      pbd.baseYSpan = nextYSpan;
      this.setZoomLevel(clampedZoom);

      if (clampedZoom <= 1.03) {
        const oldTopRefMY = ((prevH / 2 + prevPanY) - topMarginPx) / Math.max(1e-4, oldUnitScale);
        const minTopRefMY = Math.min(pageTopMY, pageBottomMY + Math.min(pbd.mathH * 0.25, 2.0));
        const safeTopRefMY = Math.max(minTopRefMY, Math.min(pageTopMY, oldTopRefMY));
        this.panX = -pageCenterX * newUnitScale;
        this.panY = topMarginPx - (sh / 2) + safeTopRefMY * newUnitScale;
      } else {
        const centerMX = -prevPanX / Math.max(1e-4, oldUnitScale);
        const centerMY = prevPanY / Math.max(1e-4, oldUnitScale);
        const halfPageW = pbd.mathW * 0.5;
        const halfPageH = pbd.mathH * 0.5;
        const safeCenterMX = Math.max(pageCenterX - halfPageW, Math.min(pageCenterX + halfPageW, centerMX));
        const safeCenterMY = Math.max(pageBottomMY, Math.min(pageTopMY, centerMY));
        this.panX = -safeCenterMX * newUnitScale;
        this.panY = safeCenterMY * newUnitScale;
      }

      this._setPdfBoardFittedStageMeta(pbd, sw, sh);
      this._restoredAuthorStageW = sw;
      this._restoredAuthorStageH = sh;
      this._invalidatePdfBoardHiResTile(true);
      this._inkBakeDirty = true;
      if (typeof this.clearInkCache === 'function') {
        this.clearInkCache();
      }
      return true;
    }

    // 🌟 [PDF 페이지 위에서 패닝/줌 후 첫 그래프 소환 시: 화면 속 PDF·필기는 0px도 움직이지 않고 현재 화면 중앙에 아담한 그래프 소환!] 🌟
    rebasePdfBoardOriginToScreenCenter() {
      if (!this.pdfPageBoardData) return;
      const z0 = this.zoomLevel || 1.0;
      const hasCameraShift = (Math.abs(this.panX || 0) > 0.5 || Math.abs(this.panY || 0) > 0.5 || Math.abs(z0 - 1.0) > 0.01);
      if (!hasCameraShift) return;

      const centerMath = this.screenToMath(this.screenWidth / 2, this.screenHeight / 2);
      const mx0 = centerMath.x;
      const my0 = centerMath.y;

      const tx = (x) => (x - mx0) * z0;
      const ty = (y) => (y - my0) * z0;

      // 1. PDF 페이지 보드 중심 좌표 및 크기 흡수
      const cx = this.pdfPageBoardData.centerX || 0;
      const cy = this.pdfPageBoardData.centerY || 0;
      this.pdfPageBoardData.centerX = tx(cx);
      this.pdfPageBoardData.centerY = ty(cy);
      this.pdfPageBoardData.mathW = this.pdfPageBoardData.mathW * z0;
      this.pdfPageBoardData.mathH = this.pdfPageBoardData.mathH * z0;

      // 2. 기존 PDF 위 개념 필기(target === 'graph') 좌표 및 줌 흡수
      const prevPdfInkSnap = (this.isAudioRecording && typeof this._snapshotInkListForReconcile === 'function')
        ? this._snapshotInkListForReconcile(this.inkStrokes)
        : null;
      if (this.inkStrokes && this.inkStrokes.length > 0) {
        this.inkStrokes.forEach(s => {
          if (!s || (s.target || 'board') === 'board') return;
          s.zoom = (s.zoom || 1.0) / z0;
          if (s.pdfUnitScale > 0) {
            s.pdfUnitScale = Number((s.pdfUnitScale / z0).toFixed(4));
          }
          if (s.points && s.points.length > 0) {
            s.points.forEach(pt => {
              pt.x = tx(pt.x);
              pt.y = ty(pt.y);
            });
          }
          if (s.shape) {
            const sh = s.shape;
            if (sh.start && sh.end) {
              sh.start = { x: tx(sh.start.x), y: ty(sh.start.y) };
              sh.end = { x: tx(sh.end.x), y: ty(sh.end.y) };
            }
            if (sh.center) {
              sh.center = { x: tx(sh.center.x), y: ty(sh.center.y) };
              if (typeof sh.radius === 'number') sh.radius *= z0;
              if (typeof sh.rx === 'number') sh.rx *= z0;
              if (typeof sh.ry === 'number') sh.ry *= z0;
            }
            if (sh.min && sh.max) {
              sh.min = { x: tx(sh.min.x), y: ty(sh.min.y) };
              sh.max = { x: tx(sh.max.x), y: ty(sh.max.y) };
            }
            if (sh.pts && sh.pts.length > 0) {
              sh.pts = sh.pts.map(pt => ({ x: tx(pt.x), y: ty(pt.y) }));
            }
          }
        });
      }

      this.panX = 0;
      this.panY = 0;
      this.setZoomLevel(1.0);
      if (prevPdfInkSnap && this.isAudioRecording && typeof this._reconcileInkStrokesForAudioRecording === 'function') {
        this._reconcileInkStrokesForAudioRecording(prevPdfInkSnap, this.inkStrokes);
      }
      if ((this.isAudioRecording || this.isLiveBroadcasting) && typeof this._recordAudioWorkspaceStateIfNeeded === 'function') {
        this._recordAudioWorkspaceStateIfNeeded(true);
      }
      this._inkBakeDirty = true;
      this.clearInkCache();
    }

    async navigatePdfBoardPage(delta) {
      if (!this.pdfDoc) return;
      if (this._suspendedPdfBoardState && !this.pdfPageBoardData) {
        this._restoreBoardModeStateAfterGraph();
      }
      const cur = (this.pdfPageBoardData && this.pdfPageBoardData.pageNum) || this.pdfCurrentPage || 1;
      const total = this.pdfTotalPages || this.pdfDoc.numPages || 1;
      const nextP = cur + delta;
      if (nextP < 1 || nextP > total) return;
      await this.openPdfPageOnBoard(nextP);
    }

    _getActiveCameraMotionSignature() {
      const isFixed = (typeof this._isFixedReplayStageActive === 'function') && this._isFixedReplayStageActive();
      return [
        Math.round((this.panX || 0) * 10),
        Math.round((this.panY || 0) * 10),
        Math.round((this.zoomLevel || 1) * 1000),
        Math.round((this.boardPanX || 0) * 10),
        Math.round((this.boardPanY || 0) * 10),
        Math.round((this.boardZoom || 1) * 1000),
        isFixed ? Math.round((Number(this._replayStageTotalScale) || 1) * 2000) : 1000,
        isFixed ? Math.round((Number(this._replayViewerPanX) || 0) * 2) : 0,
        isFixed ? Math.round((Number(this._replayViewerPanY) || 0) * 2) : 0
      ].join(':');
    }

    _isReplayOrStageCameraActivelyMoving() {
      if (this._isOfflineMp4Encoding) {
        return Boolean(this._offlineMp4CameraMoving);
      }
      const isFixed = (typeof this._isFixedReplayStageActive === 'function') && this._isFixedReplayStageActive();
      if (!this._isAudioReplayActive && !this.isStudentAudioVideoOnlyMode && !isFixed) {
        return false;
      }
      const now = (typeof performance !== 'undefined' && typeof performance.now === 'function') ? performance.now() : Date.now();
      const sig = this._getActiveCameraMotionSignature();
      if (this._lastObsReplayCamSig !== sig) {
        const hadPrev = Boolean(this._lastObsReplayCamSig);
        this._lastObsReplayCamSig = sig;
        if (hadPrev) {
          this._lastObsReplayCamMoveAt = now;
          return true;
        }
      }
      return Boolean(this._lastObsReplayCamMoveAt && (now - this._lastObsReplayCamMoveAt) < 115);
    }

    _ensurePdfReplayUnderlayEl() {
      if (this._pdfReplayUnderlayEl && this._pdfReplayUnderlayEl.isConnected) {
        return this._pdfReplayUnderlayEl;
      }
      if (typeof document === 'undefined' || !this.canvas || !this.canvas.parentElement) return null;
      let el = document.getElementById('pdfReplayUnderlayCanvas');
      if (!el) {
        el = document.createElement('canvas');
        el.id = 'pdfReplayUnderlayCanvas';
        el.setAttribute('aria-hidden', 'true');
        el.style.position = 'absolute';
        el.style.left = '0px';
        el.style.top = '0px';
        el.style.width = '0px';
        el.style.height = '0px';
        el.style.pointerEvents = 'none';
        el.style.display = 'none';
        el.style.userSelect = 'none';
        el.style.webkitUserSelect = 'none';
        this.canvas.parentElement.insertBefore(el, this.canvas);
      }
      this._pdfReplayUnderlayEl = el;
      return el;
    }

    _hidePdfReplayUnderlay() {
      this._pdfReplayUnderlayActive = false;
      if (this._pdfReplayUnderlayEl && this._pdfReplayUnderlayEl.style.display !== 'none') {
        this._pdfReplayUnderlayEl.style.display = 'none';
      }
    }

    _cancelPdfReplayUnderlayPending() {
      if (this._pdfReplayUnderlayTimer) {
        clearTimeout(this._pdfReplayUnderlayTimer);
        this._pdfReplayUnderlayTimer = null;
      }
      if (this._pdfReplayUnderlayRenderTask && typeof this._pdfReplayUnderlayRenderTask.cancel === 'function') {
        try { this._pdfReplayUnderlayRenderTask.cancel(); } catch (_) { }
      }
      this._pdfReplayUnderlayRenderTask = null;
      this._pdfReplayUnderlayInFlightKey = null;
      this._pdfReplayUnderlayToken = (this._pdfReplayUnderlayToken || 0) + 1;
    }

    _invalidatePdfReplayUnderlay(releaseBuffers = false) {
      this._cancelPdfReplayUnderlayPending();
      this._hidePdfReplayUnderlay();
      this._pdfReplayUnderlayState = null;
      if (releaseBuffers && this._pdfReplayUnderlayEl) {
        try {
          this._pdfReplayUnderlayEl.width = 0;
          this._pdfReplayUnderlayEl.height = 0;
        } catch (_) { }
      }
    }

    _schedulePdfReplayUnderlayTile(req) {
      if (!req || !req.key) return;
      if (this._pdfReplayUnderlayState && this._pdfReplayUnderlayState.key === req.key) return;
      if (this._pdfReplayUnderlayInFlightKey === req.key) return;

      this._cancelPdfReplayUnderlayPending();
      this._pdfReplayUnderlayInFlightKey = req.key;
      const token = (this._pdfReplayUnderlayToken || 0) + 1;
      this._pdfReplayUnderlayToken = token;

      const runUnderlayWhenSettled = () => {
        this._pdfReplayUnderlayTimer = null;
        if (this._pdfReplayUnderlayToken !== token) return;
        if (this._isReplayOrStageCameraActivelyMoving()) {
          this._pdfReplayUnderlayTimer = setTimeout(runUnderlayWhenSettled, 120);
          return;
        }
        (async () => {
          const isMatchingBoard = () => {
            if (!this.isGraphCovered || !this.pdfPageBoardData) return false;
            if (!(typeof this._isFixedReplayStageActive === 'function' && this._isFixedReplayStageActive())) return false;
            const curPbd = this.pdfPageBoardData;
            const curDocUid = curPbd.pdfDocUid || '';
            const curPageNum = curPbd.pageNum || 1;
            const curSrcPageNum = curPbd.pdfSourcePageNum || curPageNum;
            return (
              curDocUid === (req.docUid || '') &&
              curPageNum === (req.pageNum || 1) &&
              curSrcPageNum === (req.srcPageNum || req.pageNum || 1)
            );
          };
          const liveVecDoc = req.docUid ? this._getLivePdfDocForUid(req.docUid) : null;
          if (
            this._pdfReplayUnderlayToken !== token ||
            this.isPdfModalOpen ||
            !isMatchingBoard() ||
            !liveVecDoc
          ) {
            if (this._pdfReplayUnderlayInFlightKey === req.key) {
              this._pdfReplayUnderlayInFlightKey = null;
            }
            return;
          }

          let stagingCv = null;
          try {
            const page = await liveVecDoc.getPage(req.srcPageNum || req.pageNum || 1);
            if (this._pdfReplayUnderlayToken !== token || !isMatchingBoard()) {
              if (this._pdfReplayUnderlayInFlightKey === req.key) {
                this._pdfReplayUnderlayInFlightKey = null;
              }
              return;
            }

            const baseVp = page.getViewport({ scale: 1.0 });
            const safeDrawW = Math.max(1, req.drawW);
            const safeDrawH = Math.max(1, req.drawH);
            const uL = req.localL / safeDrawW;
            const uT = req.localT / safeDrawH;
            const uW = req.localW / safeDrawW;
            const rawUH = req.localH / safeDrawH;
            const vecAspect = baseVp.height / Math.max(1, baseVp.width);
            const drawAspect = safeDrawH / safeDrawW;
            const estLocalVecH = Math.max(1, req.localH * (vecAspect / Math.max(0.05, drawAspect)));

            const isIOS = (typeof this.isIOSOrIPad === 'function') && this.isIOSOrIPad();
            let tileDpr = Math.min(4.8, Math.max(1.5, req.physPerStageCss || 2.0));
            const maxSideScale = (isIOS ? 2560 : 3400) / Math.max(1, req.localW, estLocalVecH);
            const maxAreaScale = Math.sqrt((isIOS ? 4500000 : 7200000) / Math.max(1, req.localW * estLocalVecH));
            tileDpr = Math.max(1.0, Math.min(tileDpr, maxSideScale, maxAreaScale));

            const tilePxW = Math.max(2, Math.round(req.localW * tileDpr));
            const effTileDpr = tilePxW / Math.max(1, req.localW);
            const vecScale = (safeDrawW / Math.max(1, baseVp.width)) * effTileDpr;
            const vecFullPxW = Math.max(2, baseVp.width * vecScale);
            const vecFullPxH = Math.max(2, baseVp.height * vecScale);
            const tilePxH = Math.max(2, Math.round(rawUH * vecFullPxH));
            const tileVp = page.getViewport({
              scale: vecScale,
              offsetX: -uL * vecFullPxW,
              offsetY: -uT * vecFullPxH
            });

            stagingCv = document.createElement('canvas');
            stagingCv.width = tilePxW;
            stagingCv.height = tilePxH;
            const tCtx = stagingCv.getContext('2d', { alpha: false }) || stagingCv.getContext('2d');
            if (!tCtx) {
              try { stagingCv.width = 0; stagingCv.height = 0; } catch (_) { }
              stagingCv = null;
              this._pdfReplayUnderlayInFlightKey = null;
              return;
            }
            tCtx.fillStyle = '#ffffff';
            tCtx.fillRect(0, 0, tilePxW, tilePxH);

            const renderTask = page.render({ canvasContext: tCtx, viewport: tileVp });
            this._pdfReplayUnderlayRenderTask = renderTask;
            await renderTask.promise;

            if (this._pdfReplayUnderlayToken !== token || !isMatchingBoard()) {
              try { stagingCv.width = 0; stagingCv.height = 0; } catch (_) { }
              stagingCv = null;
              return;
            }
            this._pdfReplayUnderlayRenderTask = null;
            this._pdfReplayUnderlayInFlightKey = null;

            const uEl = this._ensurePdfReplayUnderlayEl();
            if (!uEl) {
              try { stagingCv.width = 0; stagingCv.height = 0; } catch (_) { }
              stagingCv = null;
              return;
            }
            if (uEl.width !== tilePxW) uEl.width = tilePxW;
            if (uEl.height !== tilePxH) uEl.height = tilePxH;
            const uCtx = uEl.getContext('2d', { alpha: false }) || uEl.getContext('2d');
            if (uCtx) {
              uCtx.drawImage(stagingCv, 0, 0);
            }
            try { stagingCv.width = 0; stagingCv.height = 0; } catch (_) { }
            stagingCv = null;

            this._pdfReplayUnderlayState = {
              key: req.key,
              docUid: req.docUid,
              srcPageNum: req.srcPageNum,
              renderedDrawW: req.drawW,
              renderedPhysScale: req.physPerStageCss,
              uL,
              uT,
              uW,
              uH: tilePxH / vecFullPxH
            };
            this._hasSceneFreeze = false;
            this.requestRender();
          } catch (_) {
            if (stagingCv) {
              try { stagingCv.width = 0; stagingCv.height = 0; } catch (_) { }
              stagingCv = null;
            }
            if (this._pdfReplayUnderlayToken === token) {
              this._pdfReplayUnderlayRenderTask = null;
              this._pdfReplayUnderlayInFlightKey = null;
            }
          }
        })();
      };

      this._pdfReplayUnderlayTimer = setTimeout(runUnderlayWhenSettled, 150);
    }

    _cancelPdfBoardHiResTilePending() {
      if (this._pdfBoardHiResTileTimer) {
        clearTimeout(this._pdfBoardHiResTileTimer);
        this._pdfBoardHiResTileTimer = null;
      }
      if (this._pdfBoardHiResTileRenderTask && typeof this._pdfBoardHiResTileRenderTask.cancel === 'function') {
        try { this._pdfBoardHiResTileRenderTask.cancel(); } catch (e) { }
      }
      this._pdfBoardHiResTileRenderTask = null;
      this._pdfBoardHiResTileInFlightKey = null;
      this._offlinePdfBoardTilePromise = null;
      this._pdfBoardHiResTileToken = (this._pdfBoardHiResTileToken || 0) + 1;
    }

    _invalidatePdfBoardHiResTile(releaseBuffers = false) {
      this._cancelPdfBoardHiResTilePending();
      this._invalidatePdfReplayUnderlay(releaseBuffers);
      const prevTile = this._pdfBoardHiResTile;
      this._pdfBoardHiResTile = null;
      if (prevTile && prevTile.canvas) {
        try { prevTile.canvas.width = 0; prevTile.canvas.height = 0; } catch (e) { }
      }
      if (releaseBuffers) {
        for (const k of ['_pdfBoardHiResCanvasA', '_pdfBoardHiResCanvasB']) {
          const cv = this[k];
          if (cv) {
            try { cv.width = 0; cv.height = 0; } catch (e) { }
            this[k] = null;
          }
        }
      }
    }

    _schedulePdfBoardHiResTile(req) {
      if (!req || !req.key) return;
      if (this._pdfBoardHiResTile && this._pdfBoardHiResTile.key === req.key) return;
      if (this._pdfBoardHiResTileInFlightKey === req.key) return;
      if (this._isOfflineMp4Encoding && this._offlineMp4CameraMoving) return;

      this._cancelPdfBoardHiResTilePending();
      this._pdfBoardHiResTileInFlightKey = req.key;
      const token = (this._pdfBoardHiResTileToken || 0) + 1;
      this._pdfBoardHiResTileToken = token;

      const executeTileRenderAsync = async () => {
        const isMatchingActivePdfBoard = () => {
          const curPbd = this.pdfPageBoardData;
          if (!curPbd) return false;
          const curDocUid = curPbd.pdfDocUid || '';
          const curPageNum = curPbd.pageNum || 1;
          const curSrcPageNum = curPbd.pdfSourcePageNum || curPageNum;
          return (
            curDocUid === (req.docUid || '') &&
            curPageNum === (req.pageNum || 1) &&
            curSrcPageNum === (req.srcPageNum || req.pageNum || 1)
          );
        };
        const liveVecDoc = req.docUid ? this._getLivePdfDocForUid(req.docUid) : null;
        if (
          this._pdfBoardHiResTileToken !== token ||
          this.isPdfModalOpen ||
          !isMatchingActivePdfBoard() ||
          this.isPanning ||
          this.isBoardPanning ||
          this._pinchState ||
          this._isZoomAnimating ||
          this._isWheelZooming ||
          this._isReplayOrStageCameraActivelyMoving() ||
          this.isDrawingInk ||
          !liveVecDoc
        ) {
          if (this._pdfBoardHiResTileInFlightKey === req.key) {
            this._pdfBoardHiResTileInFlightKey = null;
          }
          return;
        }

        let stagingCv = null;
        try {
          const page = await liveVecDoc.getPage(req.srcPageNum || req.pageNum || 1);
          if (this._pdfBoardHiResTileToken !== token || !isMatchingActivePdfBoard() || this.isDrawingInk) {
            if (this._pdfBoardHiResTileInFlightKey === req.key) {
              this._pdfBoardHiResTileInFlightKey = null;
            }
            return;
          }

          const baseVp = page.getViewport({ scale: 1.0 });
          const safeDrawW = Math.max(1, req.drawW);
          const safeDrawH = Math.max(1, req.drawH);
          const uL = req.localL / safeDrawW;
          const uT = req.localT / safeDrawH;
          const uW = req.localW / safeDrawW;
          const rawUH = req.localH / safeDrawH;
          const vecAspect = baseVp.height / Math.max(1, baseVp.width);
          const drawAspect = safeDrawH / safeDrawW;
          const estLocalVecH = Math.max(1, req.localH * (vecAspect / Math.max(0.05, drawAspect)));

          const isIOS = (typeof this.isIOSOrIPad === 'function') && this.isIOSOrIPad();
          const isFixedReplay = (typeof this._isFixedReplayStageActive === 'function') && this._isFixedReplayStageActive();
          const maxAllowedTileDpr = (isFixedReplay || this._isOfflineMp4Encoding) ? (isIOS ? 3.2 : 3.8) : (isIOS ? 2.1 : 2.5);
          let tileDpr = Math.min(maxAllowedTileDpr, Math.max(1.5, req.effDpr || 2.0));
          const maxSideScale = (isIOS ? 2880 : 3584) / Math.max(1, req.localW, estLocalVecH);
          const maxAreaScale = Math.sqrt((isIOS ? 6800000 : 10500000) / Math.max(1, req.localW * estLocalVecH));
          tileDpr = Math.max(1.0, Math.min(tileDpr, maxSideScale, maxAreaScale));

          const tilePxW = Math.max(2, Math.round(req.localW * tileDpr));
          const effTileDpr = tilePxW / Math.max(1, req.localW);
          const vecScale = (safeDrawW / Math.max(1, baseVp.width)) * effTileDpr;
          const vecFullPxW = Math.max(2, baseVp.width * vecScale);
          const vecFullPxH = Math.max(2, baseVp.height * vecScale);
          const tilePxH = Math.max(2, Math.round(rawUH * vecFullPxH));
          const tileVp = page.getViewport({
            scale: vecScale,
            offsetX: -uL * vecFullPxW,
            offsetY: -uT * vecFullPxH
          });

          stagingCv = document.createElement('canvas');
          stagingCv.width = tilePxW;
          stagingCv.height = tilePxH;
          const tCtx = stagingCv.getContext('2d', { alpha: false }) || stagingCv.getContext('2d');
          if (!tCtx) {
            try { stagingCv.width = 0; stagingCv.height = 0; } catch (_) { }
            stagingCv = null;
            this._pdfBoardHiResTileInFlightKey = null;
            return;
          }
          tCtx.fillStyle = '#ffffff';
          tCtx.fillRect(0, 0, tilePxW, tilePxH);

          const renderTask = page.render({ canvasContext: tCtx, viewport: tileVp });
          this._pdfBoardHiResTileRenderTask = renderTask;
          await renderTask.promise;

          if (this._pdfBoardHiResTileToken !== token || !isMatchingActivePdfBoard()) {
            try { stagingCv.width = 0; stagingCv.height = 0; } catch (_) { }
            stagingCv = null;
            return;
          }
          this._pdfBoardHiResTileRenderTask = null;
          this._pdfBoardHiResTileInFlightKey = null;

          const oldTile = this._pdfBoardHiResTile;
          const promotedCv = stagingCv;
          stagingCv = null;
          this._pdfBoardHiResTile = {
            key: req.key,
            docUid: req.docUid,
            srcPageNum: req.srcPageNum,
            renderedDrawW: req.drawW,
            uL,
            uT,
            uW,
            uH: tilePxH / vecFullPxH,
            canvas: promotedCv
          };
          if (oldTile && oldTile.canvas && oldTile.canvas !== promotedCv) {
            try { oldTile.canvas.width = 0; oldTile.canvas.height = 0; } catch (_) { }
          }
          this._hasSceneFreeze = false;
          if (!this._isOfflineMp4Encoding && !this.isDrawingInk && !this.isStylusDrawing && !this._isDrawingCardInk) {
            this.requestRender();
          }
        } catch (err) {
          if (stagingCv) {
            try { stagingCv.width = 0; stagingCv.height = 0; } catch (_) { }
            stagingCv = null;
          }
          if (this._pdfBoardHiResTileToken === token) {
            this._pdfBoardHiResTileRenderTask = null;
            this._pdfBoardHiResTileInFlightKey = null;
          }
        }
      };

      if (this._isOfflineMp4Encoding) {
        const p = executeTileRenderAsync();
        this._offlinePdfBoardTilePromise = p;
        p.finally(() => {
          if (this._offlinePdfBoardTilePromise === p) {
            this._offlinePdfBoardTilePromise = null;
          }
        });
        return;
      }

      const runTileWhenQuiet = () => {
        this._pdfBoardHiResTileTimer = null;
        if (this._pdfBoardHiResTileToken !== token) return;
        const sincePenMs = this._lastPenActiveTime ? (Date.now() - this._lastPenActiveTime) : 99999;
        if (
          this.isDrawingInk ||
          this.isStylusDrawing ||
          this._isDrawingCardInk ||
          sincePenMs < 160
        ) {
          this._pdfBoardHiResTileTimer = setTimeout(runTileWhenQuiet, 110);
          return;
        }
        executeTileRenderAsync();
      };

      this._pdfBoardHiResTileTimer = setTimeout(runTileWhenQuiet, 75);
    }

    closePdfPageBoard() {
      this._invalidatePdfBoardHiResTile(true);
      if (!this.pdfPageBoardData) return;
      if (this.isAudioRecording) {
        if (typeof this._archivePdfBoardForAudioRecording === 'function') {
          this._archivePdfBoardForAudioRecording(this.pdfPageBoardData);
        }
        if (Array.isArray(this.inkStrokes) && typeof this._archiveStrokeRemovedDuringRecording === 'function') {
          const recT = Math.max(0, Math.round(this.getAudioRecordElapsedMs()));
          this.inkStrokes.forEach(s => {
            if (s && s.onPdfBoard) {
              this._archiveStrokeRemovedDuringRecording(s, recT);
            }
          });
          this.inkStrokes = this.inkStrokes.filter(s => s && !s.onPdfBoard);
        }
      }
      this.pdfPageBoardData = null;
      if (typeof this._clearMainLassoSelectionSilent === 'function') {
        this._clearMainLassoSelectionSilent();
      }
      this._suspendedPdfBoardState = null;
      this._lastPdfPageScreenRect = null;
      this.ySpan = 6.0;
      this.syncPdfBoardNavBarUI();
      if (!this.hasBoardStateToReturn()) {
        this.isGraphCovered = false;
        this.showAxes = true;
        this.updateAxesUI();
      }
      this.syncWorkspaceModeUI();
      this.syncGraphSnapBarUI();
      if ((this.isAudioRecording || this.isLiveBroadcasting) && typeof this._recordAudioWorkspaceStateIfNeeded === 'function') {
        this._recordAudioWorkspaceStateIfNeeded(true);
      }
      this.render();
    }

    // 🌟 [무결점 더블 버퍼링(Double-Buffered) 단일 순차 PDF 렌더링 큐 & 순정 스크롤 보호 엔진] 🌟
    // 1) 화질: 모니터 물리 픽셀 밀도에 맞춘 선명한 Retina/HiDPI 표준 배율(dpr = 1.5 ~ 2.0) 복원!
    // 2) 떨림 원천 제거:
    //    - 화면에 보이는 DOM <canvas>에 직접 page.render()를 그리지 않고 오프스크린 버퍼(_pdfOffscreenRenderCanvas)에 완성한 뒤
    //      단 1프레임(ctx.drawImage)에 복사하여 렌더링 도중 캔버스 리사이즈/흰 화면 깜빡임/스크롤 떨림을 0.00%로 차단!
    //    - 동시에 여러 페이지의 page.render()가 겹쳐 실행되지 않도록 1장씩 순차 큐(_pdfRenderQueue)로만 처리!
    // 3) 스크롤 최우선 양보:
    //    - 스크롤이 발생하는 즉시 백그라운드 페이지 렌더 작업을 취소(_cancelCurrentPdfRenderJob)하여 메인 스레드를 100% 스크롤에 양보하고,
    //    - 마우스 휠 스무스 스크롤 애니메이션(약 180ms)이 완전히 멈춘 뒤(220ms)에만 조용히 다음 페이지를 준비합니다!
    // ==========================================================================
    // [📑 PDF 모달 뷰어 엔진: 중앙 우선 단일 순차 Zero-Copy 렌더링 큐 & iPad VRAM 안전 가드]
    // ==========================================================================
    _cancelActivePdfModalRenderJob(clearQueue = false) {
      if (clearQueue) {
        this._pdfModalRenderQueue = [];
      }
      if (this._pdfFastScrollSettleTimer && clearQueue) {
        clearTimeout(this._pdfFastScrollSettleTimer);
        this._pdfFastScrollSettleTimer = null;
        this._isPdfModalFastScrolling = false;
      }
      const job = this._activePdfModalRenderJob;
      if (!job) return;
      this._activePdfModalRenderJob = null;
      if (job.renderTask && typeof job.renderTask.cancel === 'function') {
        try { job.renderTask.cancel(); } catch (e) { }
      }
      if (job.stagingCanvas && job.stagingCanvas !== job.frontCanvas) {
        try {
          job.stagingCanvas.width = 0;
          job.stagingCanvas.height = 0;
        } catch (e) { }
      }
      if (job.frontCanvas) {
        job.frontCanvas._pdfRenderTask = null;
        job.frontCanvas._pdfStagingCanvas = null;
        job.frontCanvas._isRenderingPdfPage = false;
        job.frontCanvas._renderingZoom = null;
      }
    }

    _trimFarPdfModalCanvases() {
      if (!this.pdfPageRenderStates) return;
      const activeModalDocUid = (this.pdfDoc && this.pdfDoc._graphlyDocUid) || '';
      const vp = (typeof document !== 'undefined') ? document.getElementById('pdfViewport') : null;
      const renderedKeys = Object.keys(this.pdfPageRenderStates);
      for (let i = 0; i < renderedKeys.length; i++) {
        const pNum = parseInt(renderedKeys[i], 10);
        if (!pNum || this._isPdfModalPageProtectedInView(pNum, vp)) continue;
        const w = document.getElementById(`pdfPageWrapper_${pNum}`);
        if (w && w._hiResTileInfo && w._hiResTileInfo.canvas) {
          const oldT = w._hiResTileInfo.canvas;
          w._hiResTileInfo = null;
          if (oldT.parentNode === w) {
            try { w.removeChild(oldT); } catch (_) { }
          }
          try { oldT.width = 0; oldT.height = 0; } catch (_) { }
        }
        const cv = (w && w._canvasEl) || document.getElementById(`pdfPageCanvas_${pNum}`);
        if (cv) {
          if (cv._pdfRenderTask && typeof cv._pdfRenderTask.cancel === 'function') {
            try { cv._pdfRenderTask.cancel(); } catch (e) { }
            cv._pdfRenderTask = null;
          }
          if (cv._pdfStagingCanvas) {
            try { cv._pdfStagingCanvas.width = 0; cv._pdfStagingCanvas.height = 0; } catch (e) { }
            cv._pdfStagingCanvas = null;
          }
          cv._isRenderingPdfPage = false;
          cv._renderingZoom = null;
          try {
            cv.width = 1;
            cv.height = 1;
          } catch (e) { }
          if (cv._pdfPageRef) {
            const pageRef = cv._pdfPageRef;
            cv._pdfPageRef = null;
            if (typeof pageRef.cleanup === 'function' && this._canSafelyCleanupPdfPage(activeModalDocUid, pNum)) {
              try { pageRef.cleanup(); } catch (_) { }
            }
          }
          cv._renderedZoom = null;
          cv._renderedScale = null;
          cv._hitMaxCap = false;
        }
        delete this.pdfPageRenderStates[pNum];
      }
    }

    _cancelPdfModalHiResTilePending() {
      if (this._pdfModalHiResTileTimer) {
        clearTimeout(this._pdfModalHiResTileTimer);
        this._pdfModalHiResTileTimer = null;
      }
      if (this._pdfModalHiResTileRenderTask && typeof this._pdfModalHiResTileRenderTask.cancel === 'function') {
        try { this._pdfModalHiResTileRenderTask.cancel(); } catch (_) { }
      }
      this._pdfModalHiResTileRenderTask = null;
      if (this._pdfModalHiResStagingCv) {
        try {
          this._pdfModalHiResStagingCv.width = 0;
          this._pdfModalHiResStagingCv.height = 0;
        } catch (_) { }
        this._pdfModalHiResStagingCv = null;
      }
      this._pdfModalHiResToken = (this._pdfModalHiResToken || 0) + 1;
    }

    _releaseWrapperModalHiResTile(wrapper) {
      if (!wrapper || !wrapper._hiResTileInfo) return;
      const info = wrapper._hiResTileInfo;
      wrapper._hiResTileInfo = null;
      if (info.canvas) {
        if (info.canvas.parentNode === wrapper) {
          try { wrapper.removeChild(info.canvas); } catch (_) { }
        }
        try {
          info.canvas.width = 0;
          info.canvas.height = 0;
        } catch (_) { }
      }
    }

    _invalidatePdfModalHiResTile(releaseAll = true, keepPagesSet = null) {
      this._cancelPdfModalHiResTilePending();
      if (!releaseAll && !keepPagesSet) return;
      const container = (typeof document !== 'undefined') ? document.getElementById('pdfPagesContainer') : null;
      if (!container) return;
      const wrappers = container.querySelectorAll('.pdf-page-wrapper');
      for (let i = 0; i < wrappers.length; i++) {
        const w = wrappers[i];
        if (!w || !w._hiResTileInfo) continue;
        const p = parseInt(w.dataset.page, 10);
        if (releaseAll || !keepPagesSet || !keepPagesSet.has(p)) {
          this._releaseWrapperModalHiResTile(w);
        }
      }
    }

    _schedulePdfModalHiResTile(delayMs = 90) {
      if (!this.isPdfModalOpen || !this.pdfDoc) return;
      if (this._pdfModalHiResTileTimer) {
        clearTimeout(this._pdfModalHiResTileTimer);
        this._pdfModalHiResTileTimer = null;
      }
      const token = (this._pdfModalHiResToken || 0) + 1;
      this._pdfModalHiResToken = token;

      this._pdfModalHiResTileTimer = setTimeout(() => {
        this._pdfModalHiResTileTimer = null;
        if (this._pdfModalHiResToken !== token || !this.isPdfModalOpen || !this.pdfDoc) return;
        if (this._pdfPinchState || this._isPdfModalFastScrolling || this._isPdfViewportPanning || this._pdfViewportInertiaRaf || this._activePdfModalRenderJob || this._cropEdgeScrollRaf) {
          this._schedulePdfModalHiResTile(95);
          return;
        }
        const viewport = document.getElementById('pdfViewport');
        if (!viewport) return;
        const vRect = viewport.getBoundingClientRect();
        if (vRect.width < 20 || vRect.height < 20) return;

        const isIOS = (typeof this.isIOSOrIPad === 'function') && this.isIOSOrIPad();
        const dpr = Math.min(2.0, Math.max(1.5, window.devicePixelRatio || 1.5));
        const center = this.pdfCurrentPage || 1;
        const total = this.pdfTotalPages || 1;
        const loP = Math.max(1, center - 3);
        const hiP = Math.min(total, center + 3);

        const neededSpecs = [];
        const keepPages = new Set();

        for (let p = loP; p <= hiP; p++) {
          const w = document.getElementById(`pdfPageWrapper_${p}`);
          if (!w) continue;
          const wRect = w.getBoundingClientRect();
          if (wRect.bottom <= vRect.top + 2 || wRect.top >= vRect.bottom - 2 || wRect.right <= vRect.left + 2 || wRect.left >= vRect.right - 2) {
            continue;
          }
          const drawW = parseFloat(w.style.width) || wRect.width;
          const drawH = parseFloat(w.style.height) || wRect.height;
          const baseCv = w._canvasEl || w.querySelector('.pdf-page-canvas');
          const basePxW = (baseCv && baseCv.width > 10) ? baseCv.width : 0;
          if (!basePxW || (drawW * dpr) <= (basePxW * 1.06)) {
            this._releaseWrapperModalHiResTile(w);
            continue;
          }

          keepPages.add(p);
          const strictL = Math.max(0, Math.floor(vRect.left - wRect.left));
          const strictT = Math.max(0, Math.floor(vRect.top - wRect.top));
          const strictR = Math.min(Math.ceil(drawW), Math.ceil(vRect.right - wRect.left));
          const strictB = Math.min(Math.ceil(drawH), Math.ceil(vRect.bottom - wRect.top));
          if ((strictR - strictL) <= 8 || (strictB - strictT) <= 8) continue;

          const ready = w._hiResTileInfo;
          const zoomMatches = Boolean(
            ready &&
            ready.canvas &&
            ready.canvas.width > 2 &&
            Math.abs(drawW - ready.renderedDrawW) <= Math.max(2, drawW * 0.03)
          );
          const coversStrict = Boolean(
            zoomMatches &&
            (ready.uL * drawW) <= (strictL + 1.5) &&
            (ready.uT * drawH) <= (strictT + 1.5) &&
            ((ready.uL + ready.uW) * drawW) >= (strictR - 1.5) &&
            ((ready.uT + ready.uH) * drawH) >= (strictB - 1.5)
          );
          if (coversStrict) continue;

          const pad = isIOS ? 96 : 144;
          const localL = Math.max(0, Math.floor((vRect.left - pad) - wRect.left));
          const localT = Math.max(0, Math.floor((vRect.top - pad) - wRect.top));
          const localR = Math.min(Math.ceil(drawW), Math.ceil((vRect.right + pad) - wRect.left));
          const localB = Math.min(Math.ceil(drawH), Math.ceil((vRect.bottom + pad) - wRect.top));
          const localW = localR - localL;
          const localH = localB - localT;
          if (localW > 8 && localH > 8) {
            neededSpecs.push({ pageNum: p, wrapper: w, drawW, drawH, localL, localT, localW, localH, dpr, isIOS });
          }
        }

        // 화면 밖이거나 저배율로 복귀한 페이지들의 기존 고해상도 타일 즉시 회수
        this._invalidatePdfModalHiResTile(false, keepPages);
        // 주의: _invalidatePdfModalHiResTile 내부에서 token이 증가하므로 새 실행 토큰 재고정
        const runToken = (this._pdfModalHiResToken || 0) + 1;
        this._pdfModalHiResToken = runToken;

        if (neededSpecs.length === 0) return;

        (async () => {
          for (let i = 0; i < neededSpecs.length; i++) {
            const spec = neededSpecs[i];
            if (this._pdfModalHiResToken !== runToken || !this.isPdfModalOpen || !this.pdfDoc || this._pdfPinchState || this._isPdfModalFastScrolling) {
              return;
            }
            let stagingCv = null;
            try {
              const page = await this.pdfDoc.getPage(spec.pageNum);
              if (this._pdfModalHiResToken !== runToken || !this.isPdfModalOpen || this._pdfPinchState) return;

              const baseVp = page.getViewport({ scale: 1.0 });
              const maxSideScale = (spec.isIOS ? 2880 : 3584) / Math.max(1, spec.localW, spec.localH);
              const maxAreaScale = Math.sqrt((spec.isIOS ? 6800000 : 10500000) / Math.max(1, spec.localW * spec.localH));
              const effTileDpr = Math.max(1.0, Math.min(spec.dpr, maxSideScale, maxAreaScale));
              const tilePxW = Math.max(2, Math.round(spec.localW * effTileDpr));
              const tilePxH = Math.max(2, Math.round(spec.localH * effTileDpr));
              const actualDpr = tilePxW / Math.max(1, spec.localW);
              const vecScale = (spec.drawW / Math.max(1, baseVp.width)) * actualDpr;
              const tileVp = page.getViewport({
                scale: vecScale,
                offsetX: -spec.localL * actualDpr,
                offsetY: -spec.localT * actualDpr
              });

              stagingCv = document.createElement('canvas');
              stagingCv.width = tilePxW;
              stagingCv.height = tilePxH;
              this._pdfModalHiResStagingCv = stagingCv;
              const tCtx = stagingCv.getContext('2d', { alpha: false }) || stagingCv.getContext('2d');
              if (!tCtx) {
                try { stagingCv.width = 0; stagingCv.height = 0; } catch (_) { }
                this._pdfModalHiResStagingCv = null;
                return;
              }
              tCtx.fillStyle = '#ffffff';
              tCtx.fillRect(0, 0, tilePxW, tilePxH);

              const rTask = page.render({ canvasContext: tCtx, viewport: tileVp });
              this._pdfModalHiResTileRenderTask = rTask;
              await rTask.promise;
              this._pdfModalHiResTileRenderTask = null;
              this._pdfModalHiResStagingCv = null;

              if (this._pdfModalHiResToken !== runToken || !this.isPdfModalOpen || !spec.wrapper.isConnected) {
                try { stagingCv.width = 0; stagingCv.height = 0; } catch (_) { }
                return;
              }

              const uL = spec.localL / Math.max(1, spec.drawW);
              const uT = spec.localT / Math.max(1, spec.drawH);
              const uW = spec.localW / Math.max(1, spec.drawW);
              const uH = spec.localH / Math.max(1, spec.drawH);

              stagingCv.className = 'pdf-modal-hires-tile';
              stagingCv.style.left = `${(uL * 100).toFixed(4)}%`;
              stagingCv.style.top = `${(uT * 100).toFixed(4)}%`;
              stagingCv.style.width = `${(uW * 100).toFixed(4)}%`;
              stagingCv.style.height = `${(uH * 100).toFixed(4)}%`;
              stagingCv.setAttribute('draggable', 'false');

              const prevInfo = spec.wrapper._hiResTileInfo;
              if (prevInfo && prevInfo.canvas && prevInfo.canvas.parentNode === spec.wrapper) {
                spec.wrapper.replaceChild(stagingCv, prevInfo.canvas);
                try { prevInfo.canvas.width = 0; prevInfo.canvas.height = 0; } catch (_) { }
              } else {
                spec.wrapper.appendChild(stagingCv);
                if (prevInfo && prevInfo.canvas) {
                  try { prevInfo.canvas.width = 0; prevInfo.canvas.height = 0; } catch (_) { }
                }
              }
              spec.wrapper._hiResTileInfo = {
                canvas: stagingCv,
                renderedDrawW: spec.drawW,
                uL, uT, uW, uH,
                actualDpr
              };
              stagingCv = null;
            } catch (err) {
              this._pdfModalHiResTileRenderTask = null;
              this._pdfModalHiResStagingCv = null;
              if (stagingCv) {
                try { stagingCv.width = 0; stagingCv.height = 0; } catch (_) { }
              }
            }
          }
        })();
      }, Math.max(20, delayMs));
    }

    _setupPdfPageObserver() {
      if (this._pdfPageObserver) {
        this._pdfPageObserver.disconnect();
        this._pdfPageObserver = null;
      }
      const viewport = document.getElementById('pdfViewport');
      if (!viewport || typeof IntersectionObserver === 'undefined') return;
      const isIOS = (typeof this.isIOSOrIPad === 'function') && this.isIOSOrIPad();

      this._pdfPageObserver = new IntersectionObserver((entries) => {
        for (const entry of entries) {
          if (entry && entry.target) {
            entry.target._isIntersectingPdfViewport = Boolean(entry.isIntersecting);
          }
        }
        if (!this.pdfDoc || !this.isPdfModalOpen) return;
        for (const entry of entries) {
          const wrapper = entry.target;
          const pageNum = parseInt(wrapper.dataset.page, 10);
          if (!pageNum) continue;
          const canvas = wrapper._canvasEl || document.getElementById(`pdfPageCanvas_${pageNum}`);
          if (!canvas) continue;

          if (entry.isIntersecting) {
            if (!this._pdfPinchState && !this._isPdfModalFastScrolling) {
              this.renderPdfPageToCanvas(pageNum, canvas, wrapper);
            }
          } else {
            if (this._pdfModalRenderQueue && this._pdfModalRenderQueue.length > 0) {
              const qIdx = this._pdfModalRenderQueue.indexOf(pageNum);
              if (qIdx !== -1 && Math.abs(pageNum - (this.pdfCurrentPage || 1)) > 1) {
                this._pdfModalRenderQueue.splice(qIdx, 1);
              }
            }
            if (this._activePdfModalRenderJob && this._activePdfModalRenderJob.pageNum === pageNum && Math.abs(pageNum - (this.pdfCurrentPage || 1)) > 1) {
              this._cancelActivePdfModalRenderJob(false);
            }
            this._trimFarPdfModalCanvases();
          }
        }
        if (!this._pdfPinchState && !this._isPdfModalFastScrolling) {
          this._drainPdfModalRenderQueue();
        }
      }, {
        root: viewport,
        rootMargin: '50% 0px 50% 0px',
        threshold: 0.01
      });

      document.querySelectorAll('.pdf-page-wrapper').forEach((w) => {
        this._pdfPageObserver.observe(w);
      });
    }

    renderAllPdfPages(resetContainer = false) {
      if (!this.pdfDoc) return;
      const container = document.getElementById('pdfPagesContainer');
      if (!container) return;

      const currentPageToKeep = this.pdfCurrentPage || 1;
      const zoomNow = this.pdfZoom || 1.75;
      const defW = (((this.pdfDefaultPageSize && this.pdfDefaultPageSize.width) || 595) * zoomNow).toFixed(2);
      const defH = (((this.pdfDefaultPageSize && this.pdfDefaultPageSize.height) || 842) * zoomNow).toFixed(2);
      this._cachedPdfPageCssH = Math.round(parseFloat(defH));

      const curDocUid = (this.pdfDoc && this.pdfDoc._graphlyDocUid) ? String(this.pdfDoc._graphlyDocUid) : '';
      if (resetContainer || container.children.length !== this.pdfTotalPages || (curDocUid && container._renderedDocUid && container._renderedDocUid !== curDocUid)) {
        this._cancelActivePdfModalRenderJob(true);
        this._invalidatePdfModalHiResTile(true);
        if (this._pdfPageObserver) {
          this._pdfPageObserver.disconnect();
          this._pdfPageObserver = null;
        }
        // WebKit/iPadOS IOSurface VRAM 즉시 반환: DOM 제거 전 기존 캔버스 및 스테이징 버퍼 명시적 0×0 해제
        container.querySelectorAll('.pdf-page-canvas').forEach((oldCv) => {
          if (oldCv._pdfRenderTask && typeof oldCv._pdfRenderTask.cancel === 'function') {
            try { oldCv._pdfRenderTask.cancel(); } catch (e) { }
            oldCv._pdfRenderTask = null;
          }
          if (oldCv._pdfStagingCanvas) {
            try { oldCv._pdfStagingCanvas.width = 0; oldCv._pdfStagingCanvas.height = 0; } catch (e) { }
            oldCv._pdfStagingCanvas = null;
          }
          oldCv._pdfPageRef = null;
          try { oldCv.width = 0; oldCv.height = 0; } catch (e) { }
        });
        container.innerHTML = '';
        container._renderedDocUid = curDocUid;
        this.pdfPageRenderStates = {};

        const frag = document.createDocumentFragment();
        for (let p = 1; p <= this.pdfTotalPages; p++) {
          const wrapper = document.createElement('div');
          wrapper.className = 'pdf-page-wrapper';
          wrapper.id = `pdfPageWrapper_${p}`;
          wrapper.dataset.page = p;
          wrapper.style.width = `${defW}px`;
          wrapper.style.height = `${defH}px`;

          const tag = document.createElement('div');
          tag.className = 'pdf-page-number-tag';
          tag.textContent = `p.${p}`;
          wrapper.appendChild(tag);

          const canvas = document.createElement('canvas');
          canvas.width = 1;
          canvas.height = 1;
          canvas.className = 'pdf-page-canvas';
          canvas.id = `pdfPageCanvas_${p}`;
          canvas.style.width = `${defW}px`;
          canvas.style.height = `${defH}px`;
          canvas.setAttribute('draggable', 'false');
          canvas.addEventListener('dragstart', (e) => e.preventDefault());
          wrapper.appendChild(canvas);
          wrapper._canvasEl = canvas;

          frag.appendChild(wrapper);
        }
        container.appendChild(frag);
        this._renderPdfBatchCropOverlays();
        this._setupPdfPageObserver();
        this.renderVisiblePdfWindow(currentPageToKeep, true);
        this.updatePdfPageNavUI(currentPageToKeep, true);
      } else {
        if (!this._pdfPageObserver) {
          this._setupPdfPageObserver();
        }
        if (this._activePdfModalRenderJob && this._activePdfModalRenderJob.targetZoom !== zoomNow) {
          this._cancelActivePdfModalRenderJob(true);
        }
        this._trimFarPdfModalCanvases();
        this.renderVisiblePdfWindow(currentPageToKeep, false);
        container.querySelectorAll('.pdf-page-wrapper').forEach((w) => {
          if (!w._isIntersectingPdfViewport) return;
          const p = parseInt(w.dataset.page, 10);
          if (!p) return;
          const c = w._canvasEl || document.getElementById(`pdfPageCanvas_${p}`);
          if (c) this.renderPdfPageToCanvas(p, c, w);
        });
        this.updatePdfPageNavUI(currentPageToKeep, true);
      }
    }

    renderVisiblePdfWindow(centerPage = 1, forceReRender = false) {
      if (!this.pdfDoc) return;
      const total = this.pdfTotalPages || 1;
      centerPage = Math.max(1, Math.min(total, centerPage || 1));

      const baseCandidates = (this.pdfZoom || 1.75) < 1.15
        ? [centerPage, centerPage + 1, centerPage - 1, centerPage + 2, centerPage - 2]
        : [centerPage, centerPage + 1, centerPage - 1];
      const candidates = baseCandidates.slice();
      if (this.isPdfModalOpen && typeof document !== 'undefined') {
        const vp = document.getElementById('pdfViewport');
        if (vp && vp.clientHeight > 0) {
          const isIOS = (typeof this.isIOSOrIPad === 'function') && this.isIOSOrIPad();
          const maxCap = isIOS ? 3 : 4;
          const loVis = Math.max(1, centerPage - maxCap);
          const hiVis = Math.min(total, centerPage + maxCap);
          for (let p = loVis; p <= hiVis; p++) {
            if (candidates.indexOf(p) === -1 && this._isPdfModalPageProtectedInView(p, vp)) {
              candidates.push(p);
            }
          }
        }
      }
      for (const p of candidates) {
        if (p < 1 || p > total) continue;
        const wrapper = document.getElementById(`pdfPageWrapper_${p}`);
        const canvas = (wrapper && wrapper._canvasEl) || document.getElementById(`pdfPageCanvas_${p}`);
        if (!canvas || !wrapper) continue;
        if (forceReRender) {
          canvas._renderedZoom = null;
        }
        this.renderPdfPageToCanvas(p, canvas, wrapper);
      }
    }

    renderPdfPageToCanvas(pageNum, canvas, wrapper, onComplete = null) {
      if (!this.pdfDoc || !pageNum || (!this.isPdfModalOpen && !onComplete)) {
        if (onComplete) onComplete();
        return;
      }
      const targetZoom = this.pdfZoom || 1.75;
      const liveWrapper = wrapper || document.getElementById(`pdfPageWrapper_${pageNum}`);
      const liveCanvas = (liveWrapper && liveWrapper._canvasEl) || canvas || document.getElementById(`pdfPageCanvas_${pageNum}`);
      if (!liveCanvas) {
        if (onComplete) onComplete();
        return;
      }
      if (this.pdfPageRenderStates && this.pdfPageRenderStates[pageNum] && !liveCanvas._isRenderingPdfPage && liveCanvas.width > 10) {
        const dprCheck = Math.min(2.0, Math.max(1.5, (typeof window !== 'undefined' && window.devicePixelRatio) || 1.5));
        const alreadyAtMaxCap = Boolean(liveCanvas._hitMaxCap && liveCanvas._renderedScale && (targetZoom * dprCheck) >= (liveCanvas._renderedScale - 0.02));
        if (liveCanvas._renderedZoom === targetZoom || alreadyAtMaxCap) {
          liveCanvas._renderedZoom = targetZoom;
          this._schedulePdfModalHiResTile(35);
          if (onComplete) onComplete();
          return;
        }
      }
      if (this._activePdfModalRenderJob && this._activePdfModalRenderJob.pageNum === pageNum && this._activePdfModalRenderJob.targetZoom === targetZoom) {
        if (onComplete) {
          this._activePdfModalRenderJob.callbacks.push(onComplete);
        }
        return;
      }
      if (!Array.isArray(this._pdfModalRenderQueue)) {
        this._pdfModalRenderQueue = [];
      }
      if (!this._pdfModalRenderCallbacks) {
        this._pdfModalRenderCallbacks = {};
      }
      if (onComplete) {
        if (!Array.isArray(this._pdfModalRenderCallbacks[pageNum])) {
          this._pdfModalRenderCallbacks[pageNum] = [];
        }
        this._pdfModalRenderCallbacks[pageNum].push(onComplete);
      }
      if (this._pdfModalRenderQueue.indexOf(pageNum) === -1) {
        this._pdfModalRenderQueue.push(pageNum);
      }
      if (!this._pdfPinchState && (!this._isPdfModalFastScrolling || onComplete)) {
        this._drainPdfModalRenderQueue();
      }
    }

    _drainPdfModalRenderQueue() {
      if (!this.pdfDoc || this._activePdfModalRenderJob) return;
      if (this._pdfPinchState) return;
      if (!Array.isArray(this._pdfModalRenderQueue) || this._pdfModalRenderQueue.length === 0) return;

      const center = this.pdfCurrentPage || 1;
      const targetZoom = this.pdfZoom || 1.75;
      const isIOS = (typeof this.isIOSOrIPad === 'function') && this.isIOSOrIPad();
      const maxDist = targetZoom < 1.15 ? 2 : 1;

      // 현재 보고 있는 중앙 페이지를 1순위로, 그다음 아래쪽(+1)·위쪽(-1) 순으로 정렬
      this._pdfModalRenderQueue.sort((a, b) => {
        const da = Math.abs(a - center);
        const db = Math.abs(b - center);
        if (da !== db) return da - db;
        return b - a;
      });

      let nextPageNum = null;
      let nextWrapper = null;
      let nextCanvas = null;
      while (this._pdfModalRenderQueue.length > 0) {
        const candidate = this._pdfModalRenderQueue.shift();
        const cbs = (this._pdfModalRenderCallbacks && this._pdfModalRenderCallbacks[candidate]) || null;
        const hasExplicitCb = Boolean(cbs && cbs.length > 0);
        if (!this.isPdfModalOpen && !hasExplicitCb) {
          if (cbs) {
            delete this._pdfModalRenderCallbacks[candidate];
            cbs.forEach((fn) => { try { fn(); } catch (_) { } });
          }
          continue;
        }
        const w = document.getElementById(`pdfPageWrapper_${candidate}`);
        const c = (w && w._canvasEl) || document.getElementById(`pdfPageCanvas_${candidate}`);
        if (!w || !c) {
          if (cbs) {
            delete this._pdfModalRenderCallbacks[candidate];
            cbs.forEach((fn) => { try { fn(); } catch (_) { } });
          }
          continue;
        }
        if (!hasExplicitCb && !this._isPdfModalPageProtectedInView(candidate) && !w._isIntersectingPdfViewport) {
          continue;
        }
        if (this.pdfPageRenderStates && this.pdfPageRenderStates[candidate] && c.width > 10) {
          const dprCheck = Math.min(2.0, Math.max(1.5, (typeof window !== 'undefined' && window.devicePixelRatio) || 1.5));
          const alreadyAtMaxCap = Boolean(c._hitMaxCap && c._renderedScale && (targetZoom * dprCheck) >= (c._renderedScale - 0.02));
          if (c._renderedZoom === targetZoom || alreadyAtMaxCap) {
            c._renderedZoom = targetZoom;
            this._schedulePdfModalHiResTile(35);
            if (cbs) {
              delete this._pdfModalRenderCallbacks[candidate];
              cbs.forEach((fn) => { try { fn(); } catch (_) { } });
            }
            continue;
          }
        }
        nextPageNum = candidate;
        nextWrapper = w;
        nextCanvas = c;
        break;
      }

      if (!nextPageNum || !nextCanvas) return;

      const callbacks = (this._pdfModalRenderCallbacks && this._pdfModalRenderCallbacks[nextPageNum]) || [];
      if (this._pdfModalRenderCallbacks) delete this._pdfModalRenderCallbacks[nextPageNum];
      const finishCallbacks = () => {
        for (let i = 0; i < callbacks.length; i++) {
          try { callbacks[i](); } catch (_) { }
        }
      };

      const jobToken = (this._pdfModalJobTokenSeq || 0) + 1;
      this._pdfModalJobTokenSeq = jobToken;
      const job = {
        token: jobToken,
        pageNum: nextPageNum,
        targetZoom,
        frontCanvas: nextCanvas,
        wrapper: nextWrapper,
        stagingCanvas: null,
        renderTask: null,
        callbacks
      };
      this._activePdfModalRenderJob = job;
      nextCanvas._isRenderingPdfPage = true;
      nextCanvas._renderingZoom = targetZoom;

      this.pdfDoc.getPage(nextPageNum).then(page => {
        if (!this.pdfDoc || this._activePdfModalRenderJob !== job || (!this.isPdfModalOpen && callbacks.length === 0)) {
          if (this._activePdfModalRenderJob === job) {
            this._activePdfModalRenderJob = null;
          }
          nextCanvas._isRenderingPdfPage = false;
          nextCanvas._renderingZoom = null;
          finishCallbacks();
          this._drainPdfModalRenderQueue();
          return;
        }

        const baseVp = page.getViewport({ scale: 1.0 });
        const cssW = (baseVp.width * targetZoom).toFixed(2);
        const cssH = (baseVp.height * targetZoom).toFixed(2);
        this._cachedPdfPageCssH = Math.round(baseVp.height * targetZoom);

        // 베이스 해상도 경량화(~7.2MP ≈ 28.8MB/장, ±1장 최대 3장 유지) + 고배율 시 보이는 화면만 1:1 벡터 타일 자동 보강
        const dpr = Math.min(2.0, Math.max(1.5, window.devicePixelRatio || 1.5));
        const desiredScale = targetZoom * dpr;
        const maxSideScale = (isIOS ? 2688 : 2880) / Math.max(1, baseVp.width, baseVp.height);
        const maxAreaScale = Math.sqrt((isIOS ? 6200000 : 7200000) / Math.max(1, baseVp.width * baseVp.height));
        const renderScale = Math.max(1.0, Math.min(desiredScale, maxSideScale, maxAreaScale));
        const hitMaxCap = renderScale < (desiredScale - 0.02);
        const viewport = page.getViewport({ scale: renderScale });
        const targetPxW = Math.max(1, Math.round(viewport.width));
        const targetPxH = Math.max(1, Math.round(viewport.height));

        nextCanvas.style.width = `${cssW}px`;
        nextCanvas.style.height = `${cssH}px`;
        if (nextWrapper) {
          nextWrapper.style.width = `${cssW}px`;
          nextWrapper.style.height = `${cssH}px`;
          nextWrapper._basePdfW = baseVp.width;
          nextWrapper._basePdfH = baseVp.height;
        }

        // 🌟 [Zero-Copy 무깜빡임 원자적 캔버스 스왑]:
        // 빈 페이지는 직접 렌더링하고, 이미 그려진 페이지의 배율 재렌더링은 단 1장의 오프스크린 캔버스에 완성한 뒤
        // drawImage(20MB 복사)나 프론트 캔버스 리사이즈 없이 replaceChild로 0.00ms 교체 후 구 버퍼를 즉시 0×0 반환!
        const hasExistingBitmap = Boolean(this.pdfPageRenderStates && this.pdfPageRenderStates[nextPageNum] && nextCanvas.width > 10 && nextCanvas.height > 10);
        const targetSurface = hasExistingBitmap ? document.createElement('canvas') : nextCanvas;
        if (hasExistingBitmap) {
          job.stagingCanvas = targetSurface;
          nextCanvas._pdfStagingCanvas = targetSurface;
        }
        targetSurface.width = targetPxW;
        targetSurface.height = targetPxH;

        const releaseUnusedStaging = () => {
          if (!hasExistingBitmap || !job.stagingCanvas) return;
          try {
            job.stagingCanvas.width = 0;
            job.stagingCanvas.height = 0;
          } catch (e) { }
          job.stagingCanvas = null;
          nextCanvas._pdfStagingCanvas = null;
        };

        const renderCtx = targetSurface.getContext('2d', { alpha: false }) || targetSurface.getContext('2d');
        if (!renderCtx) {
          releaseUnusedStaging();
          if (this._activePdfModalRenderJob === job) {
            this._activePdfModalRenderJob = null;
          }
          nextCanvas._pdfRenderTask = null;
          nextCanvas._isRenderingPdfPage = false;
          nextCanvas._renderingZoom = null;
          finishCallbacks();
          this._drainPdfModalRenderQueue();
          return;
        }
        renderCtx.fillStyle = '#ffffff';
        renderCtx.fillRect(0, 0, targetPxW, targetPxH);

        const renderTask = page.render({ canvasContext: renderCtx, viewport });
        job.renderTask = renderTask;
        nextCanvas._pdfRenderTask = renderTask;

        renderTask.promise.then(() => {
          if (this._activePdfModalRenderJob === job) {
            this._activePdfModalRenderJob = null;
            let activeDomCanvas = nextCanvas;
            if (hasExistingBitmap && nextWrapper && nextCanvas.parentNode === nextWrapper) {
              targetSurface.className = 'pdf-page-canvas';
              targetSurface.id = `pdfPageCanvas_${nextPageNum}`;
              targetSurface.style.width = `${cssW}px`;
              targetSurface.style.height = `${cssH}px`;
              targetSurface.setAttribute('draggable', 'false');
              targetSurface.addEventListener('dragstart', (e) => e.preventDefault());
              nextWrapper.replaceChild(targetSurface, nextCanvas);
              nextWrapper._canvasEl = targetSurface;
              job.stagingCanvas = null;
              nextCanvas._pdfStagingCanvas = null;
              nextCanvas._pdfRenderTask = null;
              nextCanvas._pdfPageRef = null;
              nextCanvas._isRenderingPdfPage = false;
              nextCanvas._renderingZoom = null;
              try {
                nextCanvas.width = 0;
                nextCanvas.height = 0;
              } catch (e) { }
              activeDomCanvas = targetSurface;
            } else {
              releaseUnusedStaging();
            }
            activeDomCanvas._pdfPageRef = page;
            activeDomCanvas._pdfRenderTask = null;
            activeDomCanvas._isRenderingPdfPage = false;
            activeDomCanvas._renderingZoom = null;
            activeDomCanvas._renderedZoom = targetZoom;
            activeDomCanvas._renderedScale = renderScale;
            activeDomCanvas._hitMaxCap = hitMaxCap;
            if (!this.pdfPageRenderStates) this.pdfPageRenderStates = {};
            this.pdfPageRenderStates[nextPageNum] = true;
            if (hitMaxCap) {
              this._schedulePdfModalHiResTile(45);
            } else if (nextWrapper) {
              this._releaseWrapperModalHiResTile(nextWrapper);
            }
            this._trimFarPdfModalCanvases();
          } else {
            releaseUnusedStaging();
            nextCanvas._pdfRenderTask = null;
            nextCanvas._isRenderingPdfPage = false;
            nextCanvas._renderingZoom = null;
          }
          finishCallbacks();
          if (!this._pdfPinchState && !this._isPdfModalFastScrolling) {
            this._drainPdfModalRenderQueue();
          }
        }).catch(err => {
          releaseUnusedStaging();
          if (this._activePdfModalRenderJob === job) {
            this._activePdfModalRenderJob = null;
          }
          nextCanvas._pdfRenderTask = null;
          nextCanvas._isRenderingPdfPage = false;
          nextCanvas._renderingZoom = null;
          if (err && err.name !== 'RenderingCancelledException') {
            console.error(`p.${nextPageNum} 렌더링 에러:`, err);
          }
          finishCallbacks();
          if (!this._pdfPinchState && !this._isPdfModalFastScrolling) {
            this._drainPdfModalRenderQueue();
          }
        });
      }).catch(() => {
        if (this._activePdfModalRenderJob === job) {
          this._activePdfModalRenderJob = null;
        }
        nextCanvas._isRenderingPdfPage = false;
        nextCanvas._renderingZoom = null;
        finishCallbacks();
        if (!this._pdfPinchState && !this._isPdfModalFastScrolling) {
          this._drainPdfModalRenderQueue();
        }
      });
    }

    _stopPdfViewportInertia() {
      const wasActive = Boolean(this._pdfViewportInertiaRaf);
      if (this._pdfViewportInertiaRaf) {
        cancelAnimationFrame(this._pdfViewportInertiaRaf);
        this._pdfViewportInertiaRaf = null;
      }
      this._pdfViewportInertiaVx = 0;
      this._pdfViewportInertiaVy = 0;
      return wasActive;
    }

    _computePdfPanReleaseVelocity(samples, nowUp) {
      if (!Array.isArray(samples) || samples.length < 2) return { vx: 0, vy: 0 };
      const last = samples[samples.length - 1];
      if (!last || (nowUp - last.t) > 65) return { vx: 0, vy: 0 };
      for (let i = samples.length - 2; i >= 0; i--) {
        const s = samples[i];
        if ((last.t - s.t) >= 32) {
          if (Math.hypot(last.x - s.x, last.y - s.y) < 2.5) {
            return { vx: 0, vy: 0 };
          }
          break;
        }
      }
      let anchor = samples[samples.length - 2];
      for (let i = 0; i < samples.length - 1; i++) {
        const dtCandidate = last.t - samples[i].t;
        if (dtCandidate >= 14 && dtCandidate <= 85) {
          anchor = samples[i];
          break;
        }
      }
      const dt = last.t - anchor.t;
      if (dt < 6) return { vx: 0, vy: 0 };
      let vx = -(last.x - anchor.x) / dt;
      let vy = -(last.y - anchor.y) / dt;
      const mag = Math.hypot(vx, vy);
      const maxSpeed = 4.2;
      if (mag > maxSpeed) {
        vx = (vx / mag) * maxSpeed;
        vy = (vy / mag) * maxSpeed;
      }
      return { vx, vy };
    }

    _startPdfViewportInertia(viewport, initVx, initVy) {
      this._stopPdfViewportInertia();
      if (!viewport || !this.isPdfModalOpen || this.isPdfCropModeActive) return;
      let vx = Number(initVx) || 0;
      let vy = Number(initVy) || 0;
      const mag = Math.hypot(vx, vy);
      if (mag < 0.18) return;
      const maxSpeed = 4.2;
      if (mag > maxSpeed) {
        vx = (vx / mag) * maxSpeed;
        vy = (vy / mag) * maxSpeed;
      }
      this._pdfViewportInertiaVx = vx;
      this._pdfViewportInertiaVy = vy;
      let posLeft = viewport.scrollLeft;
      let posTop = viewport.scrollTop;
      let prevT = performance.now();

      const step = (now) => {
        if (!this.isPdfModalOpen || this.isPdfCropModeActive || this._isPdfViewportPanning || this._pdfPinchState) {
          this._stopPdfViewportInertia();
          return;
        }
        const dt = Math.min(34, Math.max(6, now - prevT));
        prevT = now;
        const maxLeft = Math.max(0, viewport.scrollWidth - viewport.clientWidth);
        const maxTop = Math.max(0, viewport.scrollHeight - viewport.clientHeight);

        if (maxLeft <= 0.5) {
          posLeft = 0;
          vx = 0;
        } else {
          posLeft += vx * dt;
          if (posLeft <= 0) {
            posLeft = 0;
            vx = 0;
          } else if (posLeft >= maxLeft) {
            posLeft = maxLeft;
            vx = 0;
          }
        }

        if (maxTop <= 0.5) {
          posTop = 0;
          vy = 0;
        } else {
          posTop += vy * dt;
          if (posTop <= 0) {
            posTop = 0;
            vy = 0;
          } else if (posTop >= maxTop) {
            posTop = maxTop;
            vy = 0;
          }
        }

        viewport.scrollLeft = posLeft;
        viewport.scrollTop = posTop;
        this.savedPdfScrollLeft = viewport.scrollLeft;
        this.savedPdfScrollTop = viewport.scrollTop;

        const decay = Math.pow(0.925, dt / 16.667);
        vx *= decay;
        vy *= decay;
        this._pdfViewportInertiaVx = vx;
        this._pdfViewportInertiaVy = vy;

        if (Math.hypot(vx, vy) < 0.05) {
          this._stopPdfViewportInertia();
          return;
        }
        this._pdfViewportInertiaRaf = requestAnimationFrame(step);
      };

      this._pdfViewportInertiaRaf = requestAnimationFrame(step);
    }

    scrollToPdfPage(pageNum) {
      this._stopPdfViewportInertia();
      if (!this.pdfDoc) return;
      pageNum = Math.max(1, Math.min(pageNum, this.pdfTotalPages));
      const target = document.getElementById(`pdfPageWrapper_${pageNum}`);
      const viewport = document.getElementById('pdfViewport');
      if (target && viewport) {
        viewport.scrollTop = Math.max(0, target.offsetTop - 20);
        this.savedPdfScrollTop = viewport.scrollTop;
        this._lastPdfScrollSampleTop = viewport.scrollTop;
        this._lastPdfScrollSampleLeft = viewport.scrollLeft;
        this._lastPdfScrollSampleT = performance.now();
      }
      this.updatePdfPageNavUI(pageNum, false);
    }

    _resolveVisiblePdfModalPage(viewport) {
      const total = this.pdfTotalPages || 1;
      if (!viewport || total <= 1) return 1;
      const curTop = viewport.scrollTop;
      const probeY = curTop + (viewport.clientHeight || 0) * 0.35;
      const pageH = this._cachedPdfPageCssH || Math.round(((this.pdfDefaultPageSize && this.pdfDefaultPageSize.height) || 842) * (this.pdfZoom || 1.75));
      const stride = Math.max(100, pageH + 28);
      const container = (typeof document !== 'undefined') ? document.getElementById('pdfPagesContainer') : null;
      const children = container && container.children;
      if (!children || children.length === 0) {
        return Math.max(1, Math.min(total, Math.floor((probeY - 24) / stride) + 1));
      }
      const n = children.length;
      const idx = Math.max(0, Math.min(n - 1, (this.pdfCurrentPage || (Math.floor((probeY - 24) / stride) + 1)) - 1));
      const elAt = children[idx];
      if (elAt) {
        const top0 = elAt.offsetTop;
        const bot0 = top0 + (elAt.offsetHeight || 0) + 14;
        if (probeY >= top0 - 14 && probeY <= bot0) {
          return parseInt(elAt.dataset.page, 10) || (idx + 1);
        }
        if (probeY > bot0 && idx + 1 < n) {
          for (let step = 1; step <= 2 && (idx + step) < n; step++) {
            const nxt = children[idx + step];
            const nTop = nxt.offsetTop;
            const nBot = nTop + (nxt.offsetHeight || 0) + 14;
            if (probeY <= nBot) return parseInt(nxt.dataset.page, 10) || (idx + step + 1);
          }
        } else if (probeY < top0 - 14 && idx - 1 >= 0) {
          for (let step = 1; step <= 2 && (idx - step) >= 0; step++) {
            const prv = children[idx - step];
            if (probeY >= prv.offsetTop - 14) return parseInt(prv.dataset.page, 10) || (idx - step + 1);
          }
        }
      }
      let lo = 0;
      let hi = n - 1;
      let best = 0;
      while (lo <= hi) {
        const mid = (lo + hi) >> 1;
        const midEl = children[mid];
        if (!midEl) break;
        if (midEl.offsetTop - 14 <= probeY) {
          best = mid;
          lo = mid + 1;
        } else {
          hi = mid - 1;
        }
      }
      const bestEl = children[best];
      return (bestEl && parseInt(bestEl.dataset.page, 10)) || (best + 1);
    }

    onPdfViewportScroll() {
      const viewport = document.getElementById('pdfViewport');
      if (!viewport || !this.pdfDoc) return;

      const curTop = viewport.scrollTop;
      const curLeft = viewport.scrollLeft;
      if (this.isPdfModalOpen) {
        this.savedPdfScrollTop = curTop;
        this.savedPdfScrollLeft = curLeft;
      }
      if (this.isPdfCropping && typeof this._syncActivePdfCropBoxOverlay === 'function') {
        this._syncActivePdfCropBoxOverlay();
      }

      const nowS = performance.now();
      const prevT = this._lastPdfScrollSampleT || 0;
      const prevTop = (typeof this._lastPdfScrollSampleTop === 'number') ? this._lastPdfScrollSampleTop : curTop;
      const prevLeft = (typeof this._lastPdfScrollSampleLeft === 'number') ? this._lastPdfScrollSampleLeft : curLeft;
      const dt = nowS - prevT;
      this._lastPdfScrollSampleT = nowS;
      this._lastPdfScrollSampleTop = curTop;
      this._lastPdfScrollSampleLeft = curLeft;

      const currentVisiblePage = this._resolveVisiblePdfModalPage(viewport);
      const pageChanged = (currentVisiblePage !== this.pdfCurrentPage);
      if (pageChanged) {
        this.updatePdfPageNavUI(currentVisiblePage, true);
      }

      // 고속 플릭 스크롤 중(> 1.8px/ms)에는 스쳐 지나가는 페이지들의 헛렌더링을 유예하고 감속 즉시 중앙 페이지부터 렌더링
      if (!this._pdfPinchState && dt > 4 && dt < 120) {
        const speed = Math.hypot(curTop - prevTop, curLeft - prevLeft) / dt;
        if (speed > 1.8) {
          this._isPdfModalFastScrolling = true;
          this._cancelPdfModalHiResTilePending();
          if (this._activePdfModalRenderJob && !this._isPdfModalPageProtectedInView(this._activePdfModalRenderJob.pageNum, viewport)) {
            this._cancelActivePdfModalRenderJob(false);
          }
          if (this._pdfFastScrollSettleTimer) {
            clearTimeout(this._pdfFastScrollSettleTimer);
          }
          this._pdfFastScrollSettleTimer = setTimeout(() => {
            this._pdfFastScrollSettleTimer = null;
            this._isPdfModalFastScrolling = false;
            if (!this.isPdfModalOpen || !this.pdfDoc || this._pdfPinchState) return;
            this._trimFarPdfModalCanvases();
            this.renderVisiblePdfWindow(this.pdfCurrentPage || 1, false);
            this._drainPdfModalRenderQueue();
            this._schedulePdfModalHiResTile(65);
          }, 85);
          return;
        }
      }
      if (pageChanged && !this._pdfPinchState && !this._isPdfModalFastScrolling) {
        this.renderVisiblePdfWindow(currentVisiblePage, false);
      }
      if (!this._pdfPinchState && !this._isPdfModalFastScrolling && (this.pdfZoom || 1.75) > 1.35) {
        this._schedulePdfModalHiResTile(95);
      }
    }

    updatePdfPageNavUI(pageNum, fromScroll = false) {
      const prevPage = this.pdfCurrentPage;
      this.pdfCurrentPage = pageNum;
      const input = document.getElementById('inputPdfCurrentPage');
      if (input) input.value = pageNum;

      const btnPrev = document.getElementById('btnPdfPrevPage');
      const btnNext = document.getElementById('btnPdfNextPage');
      if (btnPrev) btnPrev.disabled = (pageNum <= 1);
      if (btnNext) btnNext.disabled = (pageNum >= this.pdfTotalPages);

      if (!fromScroll && prevPage !== pageNum) {
        this.renderVisiblePdfWindow(pageNum, false);
      }
    }

    setPdfZoom(zoom, options = null) {
      this._stopPdfViewportInertia();
      const prevZoom = this.pdfZoom || 1.5;
      const nextZoom = Math.max(0.5, Math.min(zoom, 5.0));
      const isFastPreview = Boolean(options && options.fastPreview);
      const isImmediateCommit = Boolean(options && options.immediateCommit);
      if (!isFastPreview && !isImmediateCommit && Math.abs(nextZoom - prevZoom) < 0.002) return;

      const viewport = document.getElementById('pdfViewport');
      const ratio = nextZoom / prevZoom;
      const prevScrollTop = viewport ? viewport.scrollTop : 0;
      const prevScrollLeft = viewport ? viewport.scrollLeft : 0;
      const prevCenterOffset = viewport ? (prevScrollTop + viewport.clientHeight / 2) : 0;
      const prevCenterOffsetX = viewport ? (prevScrollLeft + viewport.clientWidth / 2) : 0;

      this.pdfZoom = nextZoom;
      const lbl = document.getElementById('lblPdfZoom');
      if (lbl) lbl.textContent = `${Math.round(this.pdfZoom * 100)}%`;

      // 기존 페이지 래퍼 크기를 즉시 비례 스케일링하여 스크롤 위치가 첫 페이지로 튀지 않게 고정!
      document.querySelectorAll('.pdf-page-wrapper').forEach(w => {
        const c = w._canvasEl || w.querySelector('.pdf-page-canvas');
        if (!w._basePdfW || !w._basePdfH) {
          const curW = parseFloat(w.style.width) || w.offsetWidth;
          const curH = parseFloat(w.style.height) || w.offsetHeight;
          if (curW > 0 && curH > 0) {
            w._basePdfW = curW / prevZoom;
            w._basePdfH = curH / prevZoom;
          }
        }
        if (w._basePdfW && w._basePdfH) {
          const nw = (w._basePdfW * nextZoom).toFixed(2);
          const nh = (w._basePdfH * nextZoom).toFixed(2);
          w.style.width = `${nw}px`;
          w.style.height = `${nh}px`;
          if (c) {
            c.style.width = `${nw}px`;
            c.style.height = `${nh}px`;
          }
        } else {
          const curW = parseFloat(w.style.width) || w.offsetWidth;
          const curH = parseFloat(w.style.height) || w.offsetHeight;
          if (curW > 0 && curH > 0) {
            const nw = (curW * ratio).toFixed(2);
            const nh = (curH * ratio).toFixed(2);
            w.style.width = `${nw}px`;
            w.style.height = `${nh}px`;
            if (c) {
              c.style.width = `${nw}px`;
              c.style.height = `${nh}px`;
            }
          }
        }
      });

      if (viewport) {
        if (options && options.anchorPageEl && typeof options.anchorRelX === 'number' && typeof options.anchorRelY === 'number') {
          // 🎯 페이지 래퍼의 실제 화면 좌표(margin: 0 auto 중앙 정렬 여백 및 페이지 간 gap: 28px 자동 반영)를 기준으로 0.0px 오차 보정!
          const newRect = options.anchorPageEl.getBoundingClientRect();
          const ptClientX = newRect.left + options.anchorRelX * newRect.width;
          const ptClientY = newRect.top + options.anchorRelY * newRect.height;
          const newScrollLeft = (viewport.scrollWidth > viewport.clientWidth)
            ? Math.max(0, viewport.scrollLeft + (ptClientX - options.currentMidClientX))
            : 0;
          const newScrollTop = Math.max(0, viewport.scrollTop + (ptClientY - options.currentMidClientY));
          viewport.scrollTop = newScrollTop;
          viewport.scrollLeft = newScrollLeft;
          this.savedPdfScrollTop = viewport.scrollTop;
          this.savedPdfScrollLeft = viewport.scrollLeft;
        } else if (options && typeof options.anchorContentY === 'number' && typeof options.anchorRatio === 'number') {
          const newScrollTop = Math.max(0, options.anchorContentY * options.anchorRatio - options.currentMidY);
          const newScrollLeft = Math.max(0, options.anchorContentX * options.anchorRatio - options.currentMidX);
          viewport.scrollTop = newScrollTop;
          viewport.scrollLeft = newScrollLeft;
          this.savedPdfScrollTop = newScrollTop;
          this.savedPdfScrollLeft = newScrollLeft;
        } else {
          if (prevScrollTop > 0 || ratio > 1) {
            const newScrollTop = Math.max(0, Math.round(prevCenterOffset * ratio - viewport.clientHeight / 2));
            viewport.scrollTop = newScrollTop;
            this.savedPdfScrollTop = newScrollTop;
          }
          if (viewport.scrollWidth > viewport.clientWidth) {
            const newScrollLeft = Math.max(0, Math.round(prevCenterOffsetX * ratio - viewport.clientWidth / 2));
            viewport.scrollLeft = newScrollLeft;
            this.savedPdfScrollLeft = newScrollLeft;
          } else {
            viewport.scrollLeft = 0;
            this.savedPdfScrollLeft = 0;
          }
        }
        this._lastPdfScrollSampleTop = viewport.scrollTop;
        this._lastPdfScrollSampleLeft = viewport.scrollLeft;
        this._lastPdfScrollSampleT = performance.now();
        this._isPdfModalFastScrolling = false;
        if (this._pdfFastScrollSettleTimer) {
          clearTimeout(this._pdfFastScrollSettleTimer);
          this._pdfFastScrollSettleTimer = null;
        }
      }
      if (this.isPdfCropping && typeof this._syncActivePdfCropBoxOverlay === 'function') {
        this._syncActivePdfCropBoxOverlay();
      }

      this._cachedPdfPageCssH = Math.round(((this.pdfDefaultPageSize && this.pdfDefaultPageSize.height) || 842) * nextZoom);
      if (nextZoom <= 1.4) {
        this._invalidatePdfModalHiResTile(true);
      } else {
        this._cancelPdfModalHiResTilePending();
      }
      if (this._pdfPinchRenderTimer) {
        clearTimeout(this._pdfPinchRenderTimer);
        this._pdfPinchRenderTimer = null;
      }
      if (isImmediateCommit) {
        this.onPdfViewportScroll();
        this.renderAllPdfPages(false);
        if (nextZoom > 1.4) this._schedulePdfModalHiResTile(45);
      } else if (!isFastPreview) {
        this._pdfPinchRenderTimer = setTimeout(() => {
          this._pdfPinchRenderTimer = null;
          this.renderAllPdfPages(false);
          if (this.pdfZoom > 1.4) this._schedulePdfModalHiResTile(45);
        }, 95);
      }
    }

    fitPdfWidth() {
      const viewport = document.getElementById('pdfViewport');
      if (!viewport || !this.pdfDoc) return;

      this.pdfDoc.getPage(1).then(page => {
        const unscaledViewport = page.getViewport({ scale: 1.0 });
        const availableWidth = viewport.clientWidth - 64;
        const newZoom = Math.max(0.8, Math.min(2.8, (availableWidth * 0.88) / unscaledViewport.width));
        this.setPdfZoom(newZoom);
      });
    }

    togglePdfCropMode(forceVal = null, options = null) {
      const silentToast = Boolean(options && options.silentToast);
      const keepBatchMode = Boolean(options && options.keepBatchMode);
      this._stopPdfViewportInertia();
      this._clearPdfViewerPinchPreviewTransforms();
      if (this._pdfTouchPointers) this._pdfTouchPointers.clear();
      const prevState = Boolean(this.isPdfCropModeActive);
      const nextState = (forceVal !== null) ? Boolean(forceVal) : !prevState;
      this.isPdfCropModeActive = nextState;

      if (!nextState && !keepBatchMode && (!Array.isArray(this._pdfBatchSessionRecords) || this._pdfBatchSessionRecords.length === 0)) {
        this._isPdfBatchCropMode = false;
      }

      const viewport = document.getElementById('pdfViewport');
      if (viewport) viewport.classList.toggle('crop-mode', this.isPdfCropModeActive);

      const statusText = document.getElementById('pdfCropStatusText');
      if (statusText) {
        if (this.isPdfCropModeActive) {
          statusText.innerHTML = '<b>문제 영역을 네모로 드래그하세요</b>';
        } else {
          statusText.innerHTML = '';
        }
      }

      this.syncPdfModalModeUI();

      if (!silentToast) {
        if (forceVal === null) {
          if (this.isPdfCropModeActive) {
            this.showToast(this._isPdfBatchCropMode
              ? '📑 연속 캡처: 문제 영역을 드래그하면 슬라이드로 자동 추가됩니다'
              : '✂️ 영역 캡처 켜짐: 원하는 문제 영역을 네모로 드래그하세요 (연속 추가는 옆 [연속 캡처])');
          } else {
            this.showToast('✋ 영역 캡처 꺼짐: 드래그하여 PDF 화면을 이동할 수 있습니다');
          }
        } else if (this.isPdfCropModeActive) {
          this.showToast('✂️ 문제 영역을 네모로 드래그하세요');
        }
      }

      this._abortActivePdfCropDrag();
    }

    _abortActivePdfCropDrag() {
      if (this._cropEdgeScrollRaf) {
        cancelAnimationFrame(this._cropEdgeScrollRaf);
        this._cropEdgeScrollRaf = null;
      }
      this._cropEdgeScrollCarryY = 0;
      this._cropEdgeScrollLastDir = 0;
      this._cropDownClientY = null;
      this._cropDownScrollTop = null;
      if (this._cropBoxRaf) {
        cancelAnimationFrame(this._cropBoxRaf);
        this._cropBoxRaf = null;
      }
      this.isPdfCropping = false;
      const vp = (typeof document !== 'undefined') ? document.getElementById('pdfViewport') : null;
      if (this.activeCropPointerId !== null && this.activeCropPointerId !== undefined) {
        if (vp) {
          try { vp.releasePointerCapture(this.activeCropPointerId); } catch (_) { }
        }
        this.activeCropPointerId = null;
      }
      this.activeCropPointerType = null;
      this.pdfCropStart = null;
      this.pdfCropStartNorm = null;
      this.cropTargetRect = null;
      const cropBox = (typeof document !== 'undefined') ? document.getElementById('pdfCropBox') : null;
      if (cropBox) {
        cropBox.style.display = 'none';
        cropBox.style.clipPath = 'none';
      }
    }

    initPdfCropInteractions() {
      const viewport = document.getElementById('pdfViewport');
      const cropBox = document.getElementById('pdfCropBox');
      if (!viewport || !cropBox) return;

      window.addEventListener('dragstart', (e) => {
        if (this.isPdfCropModeActive || this.isPdfCropping) {
          e.preventDefault();
        }
      });

      viewport.addEventListener('dragstart', (e) => e.preventDefault());

      // Safari 고유 멀티터치 제스처(탭 개요 창 축소 / 페이지 줌) 최상위 캡처 단계 원천 차단 & 트랙패드 핀치 지원
      this._lastPdfNativeTouchTs = 0;
      let trackpadGestureBaseZoom = null;
      let trackpadWheelCommitTimer = null;
      const schedulePdfTrackpadZoomCommit = () => {
        if (trackpadWheelCommitTimer) clearTimeout(trackpadWheelCommitTimer);
        trackpadWheelCommitTimer = setTimeout(() => {
          trackpadWheelCommitTimer = null;
          if (!this.isPdfModalOpen || !this.pdfDoc || this._pdfPinchState) return;
          this.onPdfViewportScroll();
          this.renderAllPdfPages(false);
          if ((this.pdfZoom || 1.5) > 1.4) this._schedulePdfModalHiResTile(45);
        }, 110);
      };

      const onDocPdfSafariGestureStart = (e) => {
        if (!this.isPdfModalOpen) return;
        if (e.cancelable !== false) e.preventDefault();
        const isRecentTouch = (performance.now() - (this._lastPdfNativeTouchTs || 0)) < 450;
        if (!isRecentTouch && !this._pdfPinchState && viewport.contains(e.target)) {
          trackpadGestureBaseZoom = this.pdfZoom || 1.5;
        } else {
          trackpadGestureBaseZoom = null;
        }
      };
      const onDocPdfSafariGestureChange = (e) => {
        if (!this.isPdfModalOpen) return;
        if (e.cancelable !== false) e.preventDefault();
        const isRecentTouch = (performance.now() - (this._lastPdfNativeTouchTs || 0)) < 450;
        if (
          !isRecentTouch &&
          !this._pdfPinchState &&
          typeof trackpadGestureBaseZoom === 'number' &&
          typeof e.scale === 'number' &&
          Number.isFinite(e.scale) &&
          e.scale > 0
        ) {
          const targetZoom = Math.max(0.6, Math.min(5.0, trackpadGestureBaseZoom * e.scale));
          const vRect = viewport.getBoundingClientRect();
          const cx = (typeof e.clientX === 'number' && e.clientX > 0) ? e.clientX : (vRect.left + vRect.width * 0.5);
          const cy = (typeof e.clientY === 'number' && e.clientY > 0) ? e.clientY : (vRect.top + vRect.height * 0.5);
          const { anchorPageEl, anchorRelX, anchorRelY } = capturePdfAnchorAtClientPoint(cx, cy);
          this.setPdfZoom(targetZoom, {
            anchorPageEl,
            anchorRelX,
            anchorRelY,
            currentMidClientX: cx,
            currentMidClientY: cy,
            fastPreview: true
          });
          schedulePdfTrackpadZoomCommit();
        }
      };
      const onDocPdfSafariGestureEnd = (e) => {
        if (!this.isPdfModalOpen) return;
        if (e.cancelable !== false) e.preventDefault();
        if (trackpadGestureBaseZoom !== null) {
          trackpadGestureBaseZoom = null;
          schedulePdfTrackpadZoomCommit();
        }
      };
      document.addEventListener('gesturestart', onDocPdfSafariGestureStart, { capture: true, passive: false });
      document.addEventListener('gesturechange', onDocPdfSafariGestureChange, { capture: true, passive: false });
      document.addEventListener('gestureend', onDocPdfSafariGestureEnd, { capture: true, passive: false });

      // 모달 헤더·테두리·백드롭에 손가락이 걸친 멀티터치 핀치도 최상위 캡처 단계에서 브라우저 전달 차단
      const blockPdfModalMultiTouch = (e) => {
        if (!this.isPdfModalOpen) return;
        if (e.touches && e.touches.length >= 2) {
          this._lastPdfNativeTouchTs = performance.now();
          if (e.cancelable !== false) e.preventDefault();
        }
      };
      document.addEventListener('touchstart', blockPdfModalMultiTouch, { capture: true, passive: false });
      document.addEventListener('touchmove', blockPdfModalMultiTouch, { capture: true, passive: false });

      // 마우스 측면 뒤로가기 버튼(버튼 3, 4) 오작동 방지
      window.addEventListener('pointerdown', (e) => {
        if (this.isPdfModalOpen && (e.button === 3 || e.button === 4)) {
          e.preventDefault();
        }
      });

      // 🌟 [아이패드 / 태블릿 PDF 모달 뷰어(#pdfViewport) 120Hz 무리플로우 GPU 핀치 줌 & 2손가락 이동] 🌟
      this._pdfTouchPointers = new Map();
      this._pdfPinchState = null;
      this._pdfPinchMoveRaf = null;

      const capturePdfAnchorAtClientPoint = (midClientX, midClientY) => {
        let anchorPageEl = null;
        let bestDistY = Infinity;
        const centerP = this.pdfCurrentPage || 1;
        const totalP = this.pdfTotalPages || 1;
        const loP = Math.max(1, centerP - 5);
        const hiP = Math.min(totalP, centerP + 5);
        for (let p = loP; p <= hiP; p++) {
          const w = document.getElementById(`pdfPageWrapper_${p}`);
          if (!w) continue;
          const r = w.getBoundingClientRect();
          const dy = (midClientY < r.top) ? (r.top - midClientY) : (midClientY > r.bottom ? (midClientY - r.bottom) : 0);
          if (dy < bestDistY) {
            bestDistY = dy;
            anchorPageEl = w;
          }
        }
        if (!anchorPageEl) {
          document.querySelectorAll('.pdf-page-wrapper').forEach(w => {
            const r = w.getBoundingClientRect();
            const dy = (midClientY < r.top) ? (r.top - midClientY) : (midClientY > r.bottom ? (midClientY - r.bottom) : 0);
            if (dy < bestDistY) {
              bestDistY = dy;
              anchorPageEl = w;
            }
          });
        }
        let anchorRelX = 0.5;
        let anchorRelY = 0.5;
        if (anchorPageEl) {
          const pRect = anchorPageEl.getBoundingClientRect();
          if (pRect.width > 0) anchorRelX = (midClientX - pRect.left) / pRect.width;
          if (pRect.height > 0) anchorRelY = (midClientY - pRect.top) / pRect.height;
        }
        return { anchorPageEl, anchorRelX, anchorRelY };
      };

      const endPdfViewerPinch = (opts = null) => {
        if (this._pdfPinchMoveRaf) {
          cancelAnimationFrame(this._pdfPinchMoveRaf);
          this._pdfPinchMoveRaf = null;
        }
        const st = this._pdfPinchState;
        if (!st) return;
        if (st._hasPendingMove) {
          applyPdfViewerPinchStep();
        }
        this._pdfPinchState = null;

        if (Array.isArray(st.previewItems)) {
          for (let i = 0; i < st.previewItems.length; i++) {
            const el = st.previewItems[i].el;
            if (el) {
              el.style.transform = '';
              el.style.transformOrigin = '';
              el.style.willChange = '';
            }
          }
        }
        viewport.classList.remove('pinching-gpu');

        if (this._pdfPinchRenderTimer) {
          clearTimeout(this._pdfPinchRenderTimer);
          this._pdfPinchRenderTimer = null;
        }

        const skipReRender = Boolean(opts && opts.skipReRender);
        if (st.hadZoomChange) {
          this.setPdfZoom(st.previewZoom, {
            anchorPageEl: st.anchorPageEl,
            anchorRelX: st.anchorRelX,
            anchorRelY: st.anchorRelY,
            currentMidClientX: st.smoothMidClientX,
            currentMidClientY: st.smoothMidClientY,
            immediateCommit: !skipReRender
          });
        } else if (st.hadPanChange && st.anchorPageEl) {
          const pRect = st.anchorPageEl.getBoundingClientRect();
          const ptClientX = pRect.left + st.anchorRelX * pRect.width;
          const ptClientY = pRect.top + st.anchorRelY * pRect.height;
          if (viewport.scrollWidth > viewport.clientWidth) {
            viewport.scrollLeft = Math.max(0, viewport.scrollLeft + (ptClientX - st.smoothMidClientX));
          }
          viewport.scrollTop = Math.max(0, viewport.scrollTop + (ptClientY - st.smoothMidClientY));
          this.savedPdfScrollLeft = viewport.scrollLeft;
          this.savedPdfScrollTop = viewport.scrollTop;
          if (!skipReRender) {
            this.onPdfViewportScroll();
            this._drainPdfModalRenderQueue();
            this._schedulePdfModalHiResTile(65);
          }
        } else if (!skipReRender) {
          this._drainPdfModalRenderQueue();
          this._schedulePdfModalHiResTile(85);
        }
      };

      const startPdfViewerPinch = (p1, p2) => {
        if (this._pdfPinchState) {
          endPdfViewerPinch({ skipReRender: true });
        }
        this._stopPdfViewportInertia();
        this._cancelActivePdfModalRenderJob(false);
        this._cancelPdfModalHiResTilePending();
        this._abortActivePdfCropDrag();
        if (this._pdfViewportPanStart && this._pdfViewportPanStart.pointerId !== undefined) {
          try { viewport.releasePointerCapture(this._pdfViewportPanStart.pointerId); } catch (_) { }
        }
        this._isPdfViewportPanning = false;
        this._pdfViewportPanStart = null;
        viewport.classList.remove('panning-active');

        // UIScrollView 잔여 관성을 레이아웃 변경 없이 즉시 브레이크
        const initScrollTop = viewport.scrollTop;
        const initScrollLeft = viewport.scrollLeft;
        viewport.scrollTop = initScrollTop;
        viewport.scrollLeft = initScrollLeft;

        const vRect = viewport.getBoundingClientRect();
        const midClientX = (p1.x + p2.x) * 0.5;
        const midClientY = (p1.y + p2.y) * 0.5;
        const midX = midClientX - vRect.left;
        const midY = midClientY - vRect.top;
        const dist = Math.max(24, Math.hypot(p2.x - p1.x, p2.y - p1.y));
        const { anchorPageEl, anchorRelX, anchorRelY } = capturePdfAnchorAtClientPoint(midClientX, midClientY);

        const anchorPageNum = (anchorPageEl && parseInt(anchorPageEl.dataset.page, 10)) || this.pdfCurrentPage || 1;
        const totalP = this.pdfTotalPages || 1;
        const loP = Math.max(1, anchorPageNum - 4);
        const hiP = Math.min(totalP, anchorPageNum + 4);
        const previewItems = [];
        for (let p = loP; p <= hiP; p++) {
          const w = document.getElementById(`pdfPageWrapper_${p}`);
          if (!w) continue;
          const r = w.getBoundingClientRect();
          w.style.transformOrigin = '0 0';
          w.style.willChange = 'transform';
          previewItems.push({
            el: w,
            initLeft: r.left - vRect.left,
            initTop: r.top - vRect.top
          });
        }
        viewport.classList.add('pinching-gpu');

        const startZoom = this.pdfZoom || 1.5;
        this._pdfPinchState = {
          id1: p1.id,
          id2: p2.id,
          startDist: dist,
          smoothDist: dist,
          startZoom,
          previewZoom: startZoom,
          hadZoomChange: false,
          hadPanChange: false,
          vRectLeft: vRect.left,
          vRectTop: vRect.top,
          initScrollLeft,
          initScrollTop,
          startMidX: midX,
          startMidY: midY,
          smoothMidClientX: midClientX,
          smoothMidClientY: midClientY,
          anchorPageEl,
          anchorRelX,
          anchorRelY,
          previewItems,
          lblEl: document.getElementById('lblPdfZoom'),
          latestP1: { id: p1.id, x: p1.x, y: p1.y },
          latestP2: { id: p2.id, x: p2.x, y: p2.y },
          _hasPendingMove: false
        };
      };

      const applyPdfViewerPinchStep = () => {
        const st = this._pdfPinchState;
        if (!st || !st._hasPendingMove || !st.latestP1 || !st.latestP2) return;
        st._hasPendingMove = false;
        const p1 = st.latestP1;
        const p2 = st.latestP2;
        const rawMidClientX = (p1.x + p2.x) * 0.5;
        const rawMidClientY = (p1.y + p2.y) * 0.5;
        const rawDist = Math.max(24, Math.hypot(p2.x - p1.x, p2.y - p1.y));

        // 정지 상태 미세 정전식 노이즈만 흡수하고 이동 시 손가락 끝을 1:1 즉각 추종
        const jitterMid = Math.hypot(rawMidClientX - st.smoothMidClientX, rawMidClientY - st.smoothMidClientY);
        const alphaMid = (jitterMid < 0.8) ? 0.45 : 0.88;
        st.smoothMidClientX += (rawMidClientX - st.smoothMidClientX) * alphaMid;
        st.smoothMidClientY += (rawMidClientY - st.smoothMidClientY) * alphaMid;

        const jitterDist = Math.abs(rawDist - st.smoothDist);
        const alphaDist = (jitterDist < 0.8) ? 0.45 : 0.88;
        st.smoothDist += (rawDist - st.smoothDist) * alphaDist;

        const distDelta = st.smoothDist - st.startDist;
        const deadzonePx = 2.5;
        const effDelta = Math.abs(distDelta) <= deadzonePx
          ? 0
          : (distDelta - Math.sign(distDelta) * deadzonePx);
        const effDist = Math.max(24, st.startDist + effDelta);
        const nextZoom = Math.max(0.6, Math.min(5.0, st.startZoom * (effDist / st.startDist)));
        const scaleRatio = nextZoom / st.startZoom;

        st.previewZoom = nextZoom;
        if (Math.abs(nextZoom - st.startZoom) > 0.002) {
          st.hadZoomChange = true;
        }
        const curMidX = st.smoothMidClientX - st.vRectLeft;
        const curMidY = st.smoothMidClientY - st.vRectTop;
        if (Math.hypot(curMidX - st.startMidX, curMidY - st.startMidY) > 1.5) {
          st.hadPanChange = true;
        }

        if (st.lblEl) {
          st.lblEl.textContent = `${Math.round(nextZoom * 100)}%`;
        }

        const scrollDriftX = viewport.scrollLeft - st.initScrollLeft;
        const scrollDriftY = viewport.scrollTop - st.initScrollTop;
        const panShiftX = (curMidX - st.startMidX) + scrollDriftX;
        const panShiftY = (curMidY - st.startMidY) + scrollDriftY;
        const scaleMinusOne = scaleRatio - 1;
        const scaleStr = scaleRatio.toFixed(5);

        const items = st.previewItems;
        for (let i = 0; i < items.length; i++) {
          const item = items[i];
          const dx = panShiftX + (item.initLeft - st.startMidX) * scaleMinusOne;
          const dy = panShiftY + (item.initTop - st.startMidY) * scaleMinusOne;
          item.el.style.transform = `translate3d(${dx.toFixed(2)}px, ${dy.toFixed(2)}px, 0) scale(${scaleStr})`;
        }
      };

      const movePdfViewerPinch = (p1, p2) => {
        if (!this._pdfPinchState) {
          startPdfViewerPinch(p1, p2);
          return;
        }
        let ptA = p1;
        let ptB = p2;
        if (
          p1.id !== undefined && p2.id !== undefined &&
          this._pdfPinchState.id1 !== undefined && this._pdfPinchState.id2 !== undefined
        ) {
          if (p1.id === this._pdfPinchState.id2 && p2.id === this._pdfPinchState.id1) {
            ptA = p2;
            ptB = p1;
          } else if (p1.id !== this._pdfPinchState.id1 || p2.id !== this._pdfPinchState.id2) {
            startPdfViewerPinch(p1, p2);
            return;
          }
        }
        this._pdfPinchState.latestP1 = { id: ptA.id, x: ptA.x, y: ptA.y };
        this._pdfPinchState.latestP2 = { id: ptB.id, x: ptB.x, y: ptB.y };
        this._pdfPinchState._hasPendingMove = true;
        if (!this._pdfPinchMoveRaf) {
          this._pdfPinchMoveRaf = requestAnimationFrame(() => {
            this._pdfPinchMoveRaf = null;
            applyPdfViewerPinchStep();
          });
        }
      };

      const hasNativeTouchEvents = ('ontouchstart' in window);
      const isPenActivelyControllingPdfModal = () => Boolean(
        (this.isPdfCropping && this.activeCropPointerType === 'pen') ||
        (this._isPdfViewportPanning && this._pdfViewportPanStart && this._pdfViewportPanStart.pointerType === 'pen')
      );

      // iOS / iPadOS Safari & Android TouchEvents 직결 지원:
      // #graphCanvas · #smartNoteViewerOverlay와 동일하게 첫 손가락 touchstart부터 즉시 preventDefault()를 수행하여
      // Safari 네이티브 '탭 개요 보기(Tab Overview)' 창 전체 축소 제스처 선점을 100% 원천 차단하고,
      // 1손가락 이동은 120Hz 직결 패닝 + 관성 플링(_startPdfViewportInertia) + 0ms Touch-to-Stop으로 구동!
      viewport.addEventListener('touchstart', (e) => {
        this._lastPdfNativeTouchTs = performance.now();
        if (e.cancelable !== false) e.preventDefault();
        if (isPenActivelyControllingPdfModal()) return;
        this._stopPdfViewportInertia();
        const ae = document.activeElement;
        if (ae && (ae.tagName === 'INPUT' || ae.tagName === 'TEXTAREA') && typeof ae.blur === 'function') {
          ae.blur();
        }
        if (e.touches && e.touches.length >= 2) {
          if (this._isPdfViewportPanning) {
            if (this._pdfViewportPanStart && this._pdfViewportPanStart.pointerId !== undefined) {
              try { viewport.releasePointerCapture(this._pdfViewportPanStart.pointerId); } catch (_) { }
            }
            this._isPdfViewportPanning = false;
            this._pdfViewportPanStart = null;
            viewport.classList.remove('panning-active');
          }
          if (this._pdfPinchState && this._pdfPinchState.id1 !== undefined && this._pdfPinchState.id2 !== undefined) {
            let has1 = false;
            let has2 = false;
            for (let i = 0; i < e.touches.length; i++) {
              if (e.touches[i].identifier === this._pdfPinchState.id1) has1 = true;
              if (e.touches[i].identifier === this._pdfPinchState.id2) has2 = true;
            }
            if (has1 && has2) return;
          }
          startPdfViewerPinch(
            { id: e.touches[0].identifier, x: e.touches[0].clientX, y: e.touches[0].clientY },
            { id: e.touches[1].identifier, x: e.touches[1].clientX, y: e.touches[1].clientY }
          );
          return;
        }
        if (e.touches && e.touches.length === 1 && !this.isPdfCropModeActive && !this._pdfPinchState) {
          const t0 = e.touches[0];
          const nowT = performance.now();
          this._isPdfViewportPanning = true;
          this._pdfViewportPanStart = {
            clientX: t0.clientX,
            clientY: t0.clientY,
            scrollLeft: viewport.scrollLeft,
            scrollTop: viewport.scrollTop,
            touchId: t0.identifier,
            isTouchPan: true,
            samples: [{ x: t0.clientX, y: t0.clientY, t: nowT }]
          };
          viewport.classList.add('panning-active');
        }
      }, { passive: false });

      viewport.addEventListener('touchmove', (e) => {
        this._lastPdfNativeTouchTs = performance.now();
        if (!e.touches || e.touches.length === 0) return;
        if (e.cancelable !== false) e.preventDefault();
        if (isPenActivelyControllingPdfModal()) return;
        if (e.touches.length >= 2) {
          if (this._isPdfViewportPanning) {
            this._isPdfViewportPanning = false;
            this._pdfViewportPanStart = null;
            viewport.classList.remove('panning-active');
          }
          let t1 = null;
          let t2 = null;
          if (this._pdfPinchState && this._pdfPinchState.id1 !== undefined && this._pdfPinchState.id2 !== undefined) {
            for (let i = 0; i < e.touches.length; i++) {
              const t = e.touches[i];
              if (t.identifier === this._pdfPinchState.id1) t1 = t;
              else if (t.identifier === this._pdfPinchState.id2) t2 = t;
            }
          }
          if (!t1 || !t2) {
            t1 = e.touches[0];
            t2 = e.touches[1];
          }
          movePdfViewerPinch(
            { id: t1.identifier, x: t1.clientX, y: t1.clientY },
            { id: t2.identifier, x: t2.clientX, y: t2.clientY }
          );
          return;
        }
        if (
          !this.isPdfCropModeActive &&
          !this._pdfPinchState &&
          this._isPdfViewportPanning &&
          this._pdfViewportPanStart &&
          this._pdfViewportPanStart.isTouchPan
        ) {
          let t0 = e.touches[0];
          if (this._pdfViewportPanStart.touchId !== undefined) {
            for (let i = 0; i < e.touches.length; i++) {
              if (e.touches[i].identifier === this._pdfViewportPanStart.touchId) {
                t0 = e.touches[i];
                break;
              }
            }
          }
          const nowM = performance.now();
          const samples = this._pdfViewportPanStart.samples;
          if (Array.isArray(samples)) {
            samples.push({ x: t0.clientX, y: t0.clientY, t: nowM });
            while (samples.length > 2 && (nowM - samples[0].t) > 100) {
              samples.shift();
            }
          }
          const dx = t0.clientX - this._pdfViewportPanStart.clientX;
          const dy = t0.clientY - this._pdfViewportPanStart.clientY;
          viewport.scrollLeft = this._pdfViewportPanStart.scrollLeft - dx;
          viewport.scrollTop = this._pdfViewportPanStart.scrollTop - dy;
          this.savedPdfScrollLeft = viewport.scrollLeft;
          this.savedPdfScrollTop = viewport.scrollTop;
        }
      }, { passive: false });

      const onPdfTouchEnd = (e) => {
        if (!this.isPdfModalOpen) return;
        this._lastPdfNativeTouchTs = performance.now();
        if (isPenActivelyControllingPdfModal() && !this._pdfPinchState) return;
        if (this._pdfPinchState) {
          if (!this._pdfViewportPanStart || this._pdfViewportPanStart.pointerType !== 'pen') {
            this._isPdfViewportPanning = false;
            this._pdfViewportPanStart = null;
            viewport.classList.remove('panning-active');
          }
          if (!e.touches || e.touches.length < 2) {
            if (!e.touches || e.touches.length === 0) {
              this._pdfTouchPointers.clear();
            }
            endPdfViewerPinch();
          }
          return;
        }
        if (!e.touches || e.touches.length === 0) {
          this._pdfTouchPointers.clear();
          if (
            this._isPdfViewportPanning &&
            this._pdfViewportPanStart &&
            this._pdfViewportPanStart.isTouchPan
          ) {
            const panState = this._pdfViewportPanStart;
            this._isPdfViewportPanning = false;
            this._pdfViewportPanStart = null;
            viewport.classList.remove('panning-active');
            if (e && e.type === 'touchend' && Array.isArray(panState.samples)) {
              const nowUp = performance.now();
              const ct = (e.changedTouches && e.changedTouches[0]) ? e.changedTouches[0] : null;
              const lastS = panState.samples[panState.samples.length - 1];
              if (ct && lastS && (nowUp - lastS.t) <= 28) {
                if (Math.hypot(ct.clientX - lastS.x, ct.clientY - lastS.y) >= 1.5) {
                  panState.samples.push({ x: ct.clientX, y: ct.clientY, t: nowUp });
                }
              }
              const { vx, vy } = this._computePdfPanReleaseVelocity(panState.samples, nowUp);
              if (Math.hypot(vx, vy) >= 0.18) {
                this._startPdfViewportInertia(viewport, vx, vy);
              }
            }
          }
        }
      };
      viewport.addEventListener('touchend', onPdfTouchEnd, { passive: true });
      viewport.addEventListener('touchcancel', onPdfTouchEnd, { passive: true });
      window.addEventListener('touchend', onPdfTouchEnd, { passive: true });
      window.addEventListener('touchcancel', onPdfTouchEnd, { passive: true });

      const clearPdfTouchPointerCapture = (e) => {
        if (!e || e.pointerType !== 'touch') return;
        if (this._pdfTouchPointers && this._pdfTouchPointers.has(e.pointerId)) {
          this._pdfTouchPointers.delete(e.pointerId);
          if (this._pdfTouchPointers.size < 2) {
            endPdfViewerPinch();
          }
        }
      };
      window.addEventListener('pointerup', clearPdfTouchPointerCapture, { capture: true, passive: true });
      window.addEventListener('pointercancel', clearPdfTouchPointerCapture, { capture: true, passive: true });

      viewport.addEventListener('pointerdown', (e) => {
        if (e.pointerType === 'touch' && isPenActivelyControllingPdfModal()) {
          if (e.cancelable !== false) e.preventDefault();
          return;
        }
        this._stopPdfViewportInertia();
        if (e.pointerType === 'pen') {
          if (this._pdfPinchState) {
            endPdfViewerPinch();
          }
          if (this._pdfTouchPointers) {
            this._pdfTouchPointers.clear();
          }
          if (this._isPdfViewportPanning && this._pdfViewportPanStart && this._pdfViewportPanStart.pointerType !== 'pen') {
            if (this._pdfViewportPanStart.pointerId !== undefined) {
              try { viewport.releasePointerCapture(this._pdfViewportPanStart.pointerId); } catch (_) { }
            }
            this._isPdfViewportPanning = false;
            this._pdfViewportPanStart = null;
            viewport.classList.remove('panning-active');
          }
          if (this.isPdfCropping && this.activeCropPointerType !== 'pen') {
            this._abortActivePdfCropDrag();
          }
        }
        if (e.pointerType === 'touch') {
          const nowP = performance.now();
          // W3C PointerEvent 불변식: touch의 isPrimary === true는 화면에 닿는 첫 번째 손가락일 때만 참이므로 이전 잔류 유령 포인터를 0ms 즉시 소거!
          if (e.isPrimary) {
            this._pdfTouchPointers.clear();
            endPdfViewerPinch();
          } else {
            for (const [pid, pt] of this._pdfTouchPointers.entries()) {
              if (nowP - (pt.t || 0) > 1200) this._pdfTouchPointers.delete(pid);
            }
          }
          if (
            !hasNativeTouchEvents &&
            this._pdfPinchState &&
            this._pdfPinchState.id1 !== undefined &&
            this._pdfPinchState.id2 !== undefined &&
            this._pdfTouchPointers.has(this._pdfPinchState.id1) &&
            this._pdfTouchPointers.has(this._pdfPinchState.id2) &&
            e.pointerId !== this._pdfPinchState.id1 &&
            e.pointerId !== this._pdfPinchState.id2
          ) {
            e.preventDefault();
            return;
          }
          this._pdfTouchPointers.set(e.pointerId, { id: e.pointerId, x: e.clientX, y: e.clientY, t: nowP });
          // TouchEvent 지원 기기(iPad/Android)의 이동 모드에서는 1손가락 터치를 100% 브라우저 순정 관성 스크롤에 위임
          if (hasNativeTouchEvents && !this.isPdfCropModeActive) {
            return;
          }
          if (this._pdfTouchPointers.size >= 2) {
            e.preventDefault();
            if (!hasNativeTouchEvents) {
              const pts = Array.from(this._pdfTouchPointers.values());
              startPdfViewerPinch(pts[0], pts[1]);
            } else {
              this._abortActivePdfCropDrag();
            }
            return;
          }
        }
        // ✋ [이동 모드(!this.isPdfCropModeActive)]:
        // TouchEvent 기기(iPad/Android)는 위 touchstart/touchmove 직결 경로가 담당하고, 비-TouchEvent 환경 및 애플펜슬(pen)·마우스 드래그는 PointerEvent 감속 관성 + 터치 즉시 정지(Touch-to-Stop) 지원!
        if (!this.isPdfCropModeActive) {
          if (hasNativeTouchEvents && e.pointerType === 'touch') return;
          if (e.button !== 0 && e.pointerType === 'mouse') return;
          if (this._isPdfViewportPanning && this._pdfViewportPanStart && this._pdfViewportPanStart.pointerId !== undefined && this._pdfViewportPanStart.pointerId !== e.pointerId) {
            if (this._pdfViewportPanStart.pointerType === 'pen' && e.pointerType !== 'pen') return;
            try { viewport.releasePointerCapture(this._pdfViewportPanStart.pointerId); } catch (_) { }
          }
          if (e.pointerType === 'mouse' || e.pointerType === 'pen' || e.pointerType === 'touch') {
            e.preventDefault();
          }
          try {
            viewport.setPointerCapture(e.pointerId);
          } catch (_) { }
          const nowP = performance.now();
          this._isPdfViewportPanning = true;
          this._pdfViewportPanStart = {
            clientX: e.clientX,
            clientY: e.clientY,
            scrollLeft: viewport.scrollLeft,
            scrollTop: viewport.scrollTop,
            pointerId: e.pointerId,
            pointerType: e.pointerType || 'mouse',
            samples: [{ x: e.clientX, y: e.clientY, t: nowP }]
          };
          viewport.classList.add('panning-active');
          return;
        }
        if (e.button !== 0) return;
        if (this.isPdfCropping && this.activeCropPointerId !== null && this.activeCropPointerId !== undefined && e.pointerId !== this.activeCropPointerId) {
          return;
        }

        // 네이티브 드래그 / 텍스트 선택 / 브라우저 제스처 원천 차단
        e.preventDefault();
        e.stopPropagation();

        // 포인터 캡처: 브라우저 밖으로 나가도 100% 드래그 추적 보장
        try {
          viewport.setPointerCapture(e.pointerId);
        } catch (err) { }
        this.activeCropPointerId = e.pointerId;
        this.activeCropPointerType = e.pointerType || 'mouse';

        // 클릭 위치 기준 페이지 탐색 (여백이나 그림자 클릭 시에도 현재 페이지로 자동 연결)
        let pageWrapper = e.target.closest('.pdf-page-wrapper');
        if (!pageWrapper) {
          const wrappers = Array.from(document.querySelectorAll('.pdf-page-wrapper'));
          for (const w of wrappers) {
            const r = w.getBoundingClientRect();
            if (e.clientY >= r.top - 40 && e.clientY <= r.bottom + 40) {
              pageWrapper = w;
              break;
            }
          }
          if (!pageWrapper && wrappers.length > 0) {
            const curId = `pdfPageWrapper_${this.pdfCurrentPage || 1}`;
            pageWrapper = document.getElementById(curId) || wrappers[0];
          }
        }
        if (!pageWrapper) return;

        const rect = pageWrapper.getBoundingClientRect();
        const startX = Math.max(0, Math.min(rect.width, e.clientX - rect.left));
        const startY = Math.max(0, Math.min(rect.height, e.clientY - rect.top));

        this.isPdfCropping = true;
        this.cropTargetWrapper = pageWrapper;
        this.cropTargetRect = null;
        this.cropTargetPageNum = parseInt(pageWrapper.dataset.page, 10);
        this.pdfCropStart = { x: startX, y: startY };
        this.pdfCropStartNorm = (rect.width > 0 && rect.height > 0)
          ? { nx: startX / rect.width, ny: startY / rect.height }
          : null;
        this._cropLastClientX = e.clientX;
        this._cropLastClientY = e.clientY;
        this._cropDownClientY = e.clientY;
        this._cropDownScrollTop = viewport.scrollTop;
        this._cropEdgeScrollCarryY = 0;
        this._cropEdgeScrollLastDir = 0;

        // 🌟 [독립 투명 오버레이 레이어 분리]:
        // 크롭 박스를 무거운 PDF 페이지(pageWrapper) 내부에 넣지 않고 모달 최상단 독립 고정 레이어(position: fixed)로 분리하여
        // 드래그 도중 PDF 캔버스의 리플로우/리페인트를 0.00%로 원천 차단합니다!
        const modalEl = document.getElementById('modalPdfViewer');
        if (modalEl && cropBox.parentElement !== modalEl) {
          modalEl.appendChild(cropBox);
        }
        cropBox.style.position = 'fixed';
        cropBox.style.display = 'none';
        cropBox.style.clipPath = 'none';
        cropBox.style.left = '0px';
        cropBox.style.top = '0px';
        cropBox.style.transform = `translate3d(${Math.round(rect.left + startX)}px, ${Math.round(rect.top + startY)}px, 0)`;
        cropBox.style.width = '0px';
        cropBox.style.height = '0px';
      }, { passive: false });

      const resolveLiveCropGeometry = (clientX, clientY) => {
        if (!this.cropTargetWrapper || !this.pdfCropStart) return null;
        const rect = this.cropTargetWrapper.getBoundingClientRect();
        if (!(rect.width > 0 && rect.height > 0)) return null;
        const anchorX = this.pdfCropStartNorm
          ? Math.max(0, Math.min(rect.width, this.pdfCropStartNorm.nx * rect.width))
          : Math.max(0, Math.min(rect.width, this.pdfCropStart.x));
        const anchorY = this.pdfCropStartNorm
          ? Math.max(0, Math.min(rect.height, this.pdfCropStartNorm.ny * rect.height))
          : Math.max(0, Math.min(rect.height, this.pdfCropStart.y));
        const curX = Math.max(0, Math.min(rect.width, clientX - rect.left));
        const curY = Math.max(0, Math.min(rect.height, clientY - rect.top));
        return {
          rect,
          x: Math.min(anchorX, curX),
          y: Math.min(anchorY, curY),
          w: Math.abs(curX - anchorX),
          h: Math.abs(curY - anchorY)
        };
      };

      const updateCropBoxFromPointer = (clientX, clientY) => {
        if (!this.isPdfCropping) return;
        const geo = resolveLiveCropGeometry(clientX, clientY);
        if (!geo) return;
        const { rect, x, y, w, h } = geo;
        if (w > 3 || h > 3) {
          const boxLeft = Math.round(rect.left + x);
          const boxTop = Math.round(rect.top + y);
          const boxW = Math.round(w);
          const boxH = Math.round(h);
          const boxRight = boxLeft + boxW;
          const boxBottom = boxTop + boxH;
          const vRect = viewport.getBoundingClientRect();
          cropBox.style.display = 'block';
          cropBox.style.transform = `translate3d(${boxLeft}px, ${boxTop}px, 0)`;
          cropBox.style.width = `${boxW}px`;
          cropBox.style.height = `${boxH}px`;
          if (
            vRect.height > 0 &&
            (boxTop - 6 < vRect.top || boxBottom + 6 > vRect.bottom || boxLeft - 6 < vRect.left || boxRight + 6 > vRect.right)
          ) {
            const clipT = (boxTop - 8 < vRect.top) ? (vRect.top - boxTop) : -8;
            const clipR = (boxRight + 8 > vRect.right) ? (boxRight - vRect.right) : -8;
            const clipB = (boxBottom + 8 > vRect.bottom) ? (boxBottom - vRect.bottom) : -8;
            const clipL = (boxLeft - 8 < vRect.left) ? (vRect.left - boxLeft) : -8;
            cropBox.style.clipPath = `inset(${Math.round(clipT)}px ${Math.round(clipR)}px ${Math.round(clipB)}px ${Math.round(clipL)}px)`;
          } else {
            cropBox.style.clipPath = 'none';
          }
        }
      };

      this._syncActivePdfCropBoxOverlay = () => {
        if (!this.isPdfCropping || typeof this._cropLastClientX !== 'number' || typeof this._cropLastClientY !== 'number') return;
        if (!this._cropBoxRaf) {
          this._cropBoxRaf = requestAnimationFrame(() => {
            this._cropBoxRaf = null;
            if (this.isPdfCropping && typeof this._cropLastClientX === 'number') {
              updateCropBoxFromPointer(this._cropLastClientX, this._cropLastClientY);
            }
          });
        }
      };

      // 🌟 [펜·마우스 긴 지문 캡처용 저속 0ms 즉시 반응 & 현재 페이지 경계 단방향 하드스톱 자동 스크롤] 🌟
      const stopCropEdgeAutoScroll = () => {
        if (this._cropEdgeScrollRaf) {
          cancelAnimationFrame(this._cropEdgeScrollRaf);
          this._cropEdgeScrollRaf = null;
        }
        this._cropEdgeScrollCarryY = 0;
        this._cropEdgeScrollLastDir = 0;
      };

      const computeCropEdgeAutoScrollSpec = () => {
        if (!this.isPdfModalOpen || !this.isPdfCropping || !this.cropTargetWrapper || !this.pdfCropStart) return null;
        if (typeof this._cropLastClientY !== 'number') return null;
        const vRect = viewport.getBoundingClientRect();
        if (!(vRect.height > 120)) return null;
        const pRect = this.cropTargetWrapper.getBoundingClientRect();
        if (!(pRect.height > 0)) return null;

        const zonePx = Math.round(Math.max(68, Math.min(96, vRect.height * 0.125)));
        const clientY = this._cropLastClientY;
        const anchorLocalY = this.pdfCropStartNorm
          ? Math.max(0, Math.min(pRect.height, this.pdfCropStartNorm.ny * pRect.height))
          : Math.max(0, Math.min(pRect.height, this.pdfCropStart.y));
        const anchorClientY = pRect.top + anchorLocalY;
        const downY = (typeof this._cropDownClientY === 'number') ? this._cropDownClientY : anchorClientY;
        const downScrollTop = (typeof this._cropDownScrollTop === 'number') ? this._cropDownScrollTop : viewport.scrollTop;

        const curScrollTop = viewport.scrollTop;
        const maxViewportScrollTop = Math.max(0, viewport.scrollHeight - viewport.clientHeight);
        const wTop = this.cropTargetWrapper.offsetTop;
        const wHeight = this.cropTargetWrapper.offsetHeight || pRect.height || 0;
        const maxPageScrollTop = Math.max(0, Math.min(maxViewportScrollTop, (wTop + wHeight) - viewport.clientHeight + 28));
        const minPageScrollTop = Math.max(0, wTop - 24);

        let dir = 0;
        let t = 0;
        let limitScrollTop = 0;
        if (
          clientY > (vRect.bottom - zonePx) &&
          clientY > (anchorClientY + 12) &&
          (clientY >= downY + 8 || curScrollTop > downScrollTop + 4)
        ) {
          if (curScrollTop >= maxPageScrollTop - 0.5) return null;
          dir = 1;
          t = Math.max(0, Math.min(1, (clientY - (vRect.bottom - zonePx)) / zonePx));
          limitScrollTop = maxPageScrollTop;
        } else if (clientY < (vRect.top + zonePx)) {
          const isUpwardCrop = (clientY < anchorClientY - 12) && (clientY <= downY - 8 || curScrollTop < downScrollTop - 4);
          const isOvershootRewind = (anchorClientY < vRect.top) && (curScrollTop > downScrollTop + 16);
          if (!isUpwardCrop && !isOvershootRewind) return null;
          const effMinTop = (isOvershootRewind && !isUpwardCrop)
            ? Math.max(minPageScrollTop, downScrollTop)
            : minPageScrollTop;
          if (curScrollTop <= effMinTop + 0.5) return null;
          dir = -1;
          t = Math.max(0, Math.min(1, ((vRect.top + zonePx) - clientY) / zonePx));
          limitScrollTop = effMinTop;
        } else {
          return null;
        }

        // 0~72% 구간: 50~130px/s 차분한 저속 / 72~100% 끝까지 밀었을 때만: 130~300px/s 완만한 중속
        const speedPxPerSec = (t <= 0.72)
          ? (50 + (t / 0.72) * 80)
          : (130 + Math.pow((t - 0.72) / 0.28, 1.8) * 170);
        return { dir, speedPxPerSec, limitScrollTop };
      };

      const syncCropEdgeAutoScroll = () => {
        const spec = computeCropEdgeAutoScrollSpec();
        if (!spec) {
          stopCropEdgeAutoScroll();
          return;
        }
        if (this._cropEdgeScrollRaf) return;
        let prevT = performance.now();
        this._cropEdgeScrollCarryY = 0;
        this._cropEdgeScrollLastDir = spec.dir;

        const stepAutoScroll = (now) => {
          this._cropEdgeScrollRaf = null;
          const liveSpec = computeCropEdgeAutoScrollSpec();
          if (!liveSpec) {
            this._cropEdgeScrollCarryY = 0;
            this._cropEdgeScrollLastDir = 0;
            return;
          }
          if (this._cropEdgeScrollLastDir !== liveSpec.dir) {
            this._cropEdgeScrollCarryY = 0;
            this._cropEdgeScrollLastDir = liveSpec.dir;
          }
          const dt = Math.min(40, Math.max(4, now - prevT));
          prevT = now;
          const rawDelta = liveSpec.dir * liveSpec.speedPxPerSec * (dt / 1000) + (this._cropEdgeScrollCarryY || 0);
          const stepPx = Math.trunc(rawDelta);
          this._cropEdgeScrollCarryY = rawDelta - stepPx;

          if (stepPx !== 0) {
            const curTop = viewport.scrollTop;
            const nextTop = (liveSpec.dir > 0)
              ? Math.min(liveSpec.limitScrollTop, curTop + stepPx)
              : Math.max(liveSpec.limitScrollTop, curTop + stepPx);
            if (Math.abs(nextTop - curTop) >= 0.5) {
              viewport.scrollTop = nextTop;
              this.savedPdfScrollTop = viewport.scrollTop;
              if (typeof this._cropLastClientX === 'number' && typeof this._cropLastClientY === 'number') {
                updateCropBoxFromPointer(this._cropLastClientX, this._cropLastClientY);
              }
            }
            if (
              (liveSpec.dir > 0 && viewport.scrollTop >= liveSpec.limitScrollTop - 0.5) ||
              (liveSpec.dir < 0 && viewport.scrollTop <= liveSpec.limitScrollTop + 0.5)
            ) {
              this._cropEdgeScrollCarryY = 0;
              this._cropEdgeScrollLastDir = 0;
              return;
            }
          }
          this._cropEdgeScrollRaf = requestAnimationFrame(stepAutoScroll);
        };

        this._cropEdgeScrollRaf = requestAnimationFrame(stepAutoScroll);
      };

      const handleCropMove = (e) => {
        if (!this.isPdfModalOpen) return;
        if (e.pointerType === 'touch' && isPenActivelyControllingPdfModal()) return;
        if (hasNativeTouchEvents && e.pointerType === 'touch' && !this.isPdfCropping) return;
        if (!this.isPdfCropping && !this._isPdfViewportPanning && (!this._pdfTouchPointers || this._pdfTouchPointers.size === 0)) return;
        if (e._pdfCropMoveHandled) return;
        e._pdfCropMoveHandled = true;
        if (e.pointerType === 'touch' && this._pdfTouchPointers && this._pdfTouchPointers.has(e.pointerId)) {
          this._pdfTouchPointers.set(e.pointerId, { id: e.pointerId, x: e.clientX, y: e.clientY, t: performance.now() });
          if (this._pdfTouchPointers.size >= 2) {
            e.preventDefault();
            if (!hasNativeTouchEvents) {
              const pts = Array.from(this._pdfTouchPointers.values());
              movePdfViewerPinch(pts[0], pts[1]);
            }
            return;
          }
        }
        if (this._isPdfViewportPanning && this._pdfViewportPanStart && (!this._pdfTouchPointers || this._pdfTouchPointers.size < 2)) {
          if (e.pointerId !== undefined && e.pointerId !== this._pdfViewportPanStart.pointerId) return;
          // 마우스 버튼을 이미 뗀 상태(buttons === 0)면 즉시 패닝 종료 (애플펜슬은 가벼운 접촉 시 buttons=0 오탐 방지를 위해 pointerup으로만 종료)
          if (e.pointerType === 'mouse' && typeof e.buttons === 'number' && e.buttons === 0) {
            try { viewport.releasePointerCapture(this._pdfViewportPanStart.pointerId); } catch (_) { }
            this._isPdfViewportPanning = false;
            this._pdfViewportPanStart = null;
            viewport.classList.remove('panning-active');
            return;
          }
          const nowM = performance.now();
          const samples = this._pdfViewportPanStart.samples;
          if (Array.isArray(samples)) {
            samples.push({ x: e.clientX, y: e.clientY, t: nowM });
            while (samples.length > 2 && (nowM - samples[0].t) > 100) {
              samples.shift();
            }
          }
          const dx = e.clientX - this._pdfViewportPanStart.clientX;
          const dy = e.clientY - this._pdfViewportPanStart.clientY;
          viewport.scrollLeft = this._pdfViewportPanStart.scrollLeft - dx;
          viewport.scrollTop = this._pdfViewportPanStart.scrollTop - dy;
          this.savedPdfScrollLeft = viewport.scrollLeft;
          this.savedPdfScrollTop = viewport.scrollTop;
          return;
        }
        if (this._isPdfViewportPanning) {
          if (this._pdfViewportPanStart && this._pdfViewportPanStart.pointerId !== undefined) {
            try { viewport.releasePointerCapture(this._pdfViewportPanStart.pointerId); } catch (_) { }
          }
          this._isPdfViewportPanning = false;
          this._pdfViewportPanStart = null;
          viewport.classList.remove('panning-active');
        }
        if (!this.isPdfCropping || !this.cropTargetWrapper || !this.pdfCropStart) return;
        if (e.pointerId !== undefined && this.activeCropPointerId !== null && this.activeCropPointerId !== undefined && e.pointerId !== this.activeCropPointerId) {
          return;
        }
        e.preventDefault();

        this._cropLastClientX = e.clientX;
        this._cropLastClientY = e.clientY;
        syncCropEdgeAutoScroll();
        if (!this._cropBoxRaf) {
          this._cropBoxRaf = requestAnimationFrame(() => {
            this._cropBoxRaf = null;
            if (this.isPdfCropping && typeof this._cropLastClientX === 'number') {
              updateCropBoxFromPointer(this._cropLastClientX, this._cropLastClientY);
            }
          });
        }
      };

      viewport.addEventListener('pointermove', handleCropMove, { passive: false });
      window.addEventListener('pointermove', handleCropMove, { passive: false });

      const handleCropUp = (e) => {
        if (e && this._pdfTouchPointers && this._pdfTouchPointers.has(e.pointerId)) {
          this._pdfTouchPointers.delete(e.pointerId);
          if (this._pdfTouchPointers.size < 2 && this._pdfPinchState) {
            endPdfViewerPinch();
          }
        }
        if (this._isPdfViewportPanning) {
          const panState = this._pdfViewportPanStart;
          if (!e || e.pointerId === undefined || !panState || e.pointerId === panState.pointerId) {
            if (panState && panState.pointerId !== undefined) {
              try { viewport.releasePointerCapture(panState.pointerId); } catch (_) { }
            }
            this._isPdfViewportPanning = false;
            this._pdfViewportPanStart = null;
            viewport.classList.remove('panning-active');
            if (e && e.type === 'pointerup' && panState && Array.isArray(panState.samples)) {
              const nowUp = performance.now();
              const lastS = panState.samples[panState.samples.length - 1];
              if (lastS && (nowUp - lastS.t) <= 28 && typeof e.clientX === 'number' && typeof e.clientY === 'number') {
                if (Math.hypot(e.clientX - lastS.x, e.clientY - lastS.y) >= 1.5) {
                  panState.samples.push({ x: e.clientX, y: e.clientY, t: nowUp });
                }
              }
              const { vx, vy } = this._computePdfPanReleaseVelocity(panState.samples, nowUp);
              if (Math.hypot(vx, vy) >= 0.18) {
                this._startPdfViewportInertia(viewport, vx, vy);
              }
            }
          }
        }
        if (!this.isPdfCropping || !this.cropTargetWrapper || !this.pdfCropStart) return;
        if (e && e.pointerId !== undefined && this.activeCropPointerId !== null && this.activeCropPointerId !== undefined && e.pointerId !== this.activeCropPointerId) {
          return;
        }
        stopCropEdgeAutoScroll();
        if (this._cropBoxRaf) {
          cancelAnimationFrame(this._cropBoxRaf);
          this._cropBoxRaf = null;
        }
        this.isPdfCropping = false;

        if (this.activeCropPointerId !== null && this.activeCropPointerId !== undefined) {
          try {
            viewport.releasePointerCapture(this.activeCropPointerId);
          } catch (err) { }
          this.activeCropPointerId = null;
        }
        this.activeCropPointerType = null;

        if (e && (e.type === 'pointercancel' || e.type === 'blur')) {
          this.pdfCropStart = null;
          this.pdfCropStartNorm = null;
          this.cropTargetRect = null;
          this._cropDownClientY = null;
          this._cropDownScrollTop = null;
          cropBox.style.display = 'none';
          cropBox.style.clipPath = 'none';
          return;
        }

        const clientX = (e && typeof e.clientX === 'number') ? e.clientX : (this._cropLastClientX || 0);
        const clientY = (e && typeof e.clientY === 'number') ? e.clientY : (this._cropLastClientY || 0);
        const geo = resolveLiveCropGeometry(clientX, clientY);
        this.pdfCropStart = null;
        this.pdfCropStartNorm = null;
        this.cropTargetRect = null;
        this._cropDownClientY = null;
        this._cropDownScrollTop = null;
        cropBox.style.display = 'none';
        cropBox.style.clipPath = 'none';
        if (!geo) return;
        const { rect, x, y, w, h } = geo;

        // ✂️ [0.01초 즉시 캡처 추출 (Direct Canvas Slicing)]:
        // 무거운 재렌더링이나 동기 PNG 압축 대기 없이, 이미 화면에 선명하게 그려진 PDF <canvas>에서
        // 드래그한 좌표(sx, sy, sw, sh)만 ctx.drawImage()로 즉시 오려내어 0.01초 만에 칠판에 꽂습니다!
        if (w >= 20 && h >= 20) {
          const canvas = this.cropTargetWrapper._canvasEl || this.cropTargetWrapper.querySelector('.pdf-page-canvas');
          if (canvas && rect.width > 0 && rect.height > 0) {
            const tileInfo = this.cropTargetWrapper._hiResTileInfo;
            const hasHiResTile = Boolean(tileInfo && tileInfo.canvas && tileInfo.canvas.width > 10 && tileInfo.uW > 0 && tileInfo.uH > 0);
            const scaleX = canvas.width / rect.width;
            const scaleY = canvas.height / rect.height;
            const hiResDpr = hasHiResTile ? Math.min(2.4, Math.max(1.0, tileInfo.actualDpr || 1.5)) : 0;
            const outScaleX = Math.max(scaleX, hiResDpr);
            const outScaleY = Math.max(scaleY, hiResDpr);

            const sx = x * scaleX;
            const sy = y * scaleY;
            const baseSw = Math.max(1, w * scaleX);
            const baseSh = Math.max(1, h * scaleY);
            const rawSw = Math.max(1, w * outScaleX);
            const rawSh = Math.max(1, h * outScaleY);
            const capScale = Math.min(1, 2600 / Math.max(rawSw, rawSh));
            const sw = Math.max(1, Math.round(rawSw * capScale));
            const sh = Math.max(1, Math.round(rawSh * capScale));

            const cropCanvas = document.createElement('canvas');
            cropCanvas.width = sw;
            cropCanvas.height = sh;
            const ctx = cropCanvas.getContext('2d', { alpha: false }) || cropCanvas.getContext('2d');
            ctx.imageSmoothingEnabled = true;
            ctx.imageSmoothingQuality = 'high';
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, sw, sh);
            ctx.drawImage(canvas, sx, sy, baseSw, baseSh, 0, 0, sw, sh);

            if (hasHiResTile) {
              const tileL = tileInfo.uL * rect.width;
              const tileT = tileInfo.uT * rect.height;
              const tileW = tileInfo.uW * rect.width;
              const tileH = tileInfo.uH * rect.height;
              const ix0 = Math.max(x, tileL);
              const iy0 = Math.max(y, tileT);
              const ix1 = Math.min(x + w, tileL + tileW);
              const iy1 = Math.min(y + h, tileT + tileH);
              if (ix1 > ix0 + 1 && iy1 > iy0 + 1) {
                const tsx = ((ix0 - tileL) / tileW) * tileInfo.canvas.width;
                const tsy = ((iy0 - tileT) / tileH) * tileInfo.canvas.height;
                const tsw = ((ix1 - ix0) / tileW) * tileInfo.canvas.width;
                const tsh = ((iy1 - iy0) / tileH) * tileInfo.canvas.height;
                const tdx = ((ix0 - x) / w) * sw;
                const tdy = ((iy0 - y) / h) * sh;
                const tdw = ((ix1 - ix0) / w) * sw;
                const tdh = ((iy1 - iy0) / h) * sh;
                ctx.drawImage(tileInfo.canvas, tsx, tsy, tsw, tsh, tdx, tdy, tdw, tdh);
              }
            }

            const dataUrl = this.encodeCanvasSmartWebP(cropCanvas, 0.88, true);
            const pageNum = this.cropTargetPageNum;
            const normCrop = {
              nx: x / rect.width,
              ny: y / rect.height,
              nw: w / rect.width,
              nh: h / rect.height
            };
            const activeDocUid = (this.pdfDoc && this.pdfDoc._graphlyDocUid) ? this.pdfDoc._graphlyDocUid : '';
            const pdfCropRef = activeDocUid
              ? this._normalizePdfCropRef({
                pdfDocUid: activeDocUid,
                pageNum,
                normCrop,
                aspect: sh / Math.max(1, sw)
              })
              : null;
            const targetCardWidth = Math.round(Math.max(480, Math.min(window.innerWidth * 0.65, w * 1.15)));

            // 📑 [연속 영역 캡처 분기]: 모달을 닫지 않고 백그라운드 슬라이드에 즉시 적재 후 [이동 상태]로 자동 복귀!
            const isBatchCapture = Boolean(
              this._isPdfBatchCropMode ||
              (Array.isArray(this._pdfBatchSessionRecords) && this._pdfBatchSessionRecords.length > 0)
            );
            if (isBatchCapture) {
              this._appendToCurrentSlideOnNextCrop = false;
              if (!Array.isArray(this._pdfBatchSessionRecords)) {
                this._pdfBatchSessionRecords = [];
              }
              const isFirstInBatch = (this._pdfBatchSessionRecords.length === 0);
              const existingFinalizedPre = (this._pdfBatchPreSessionState && this._pdfBatchPreSessionState.audioSegmentFinalized)
                ? this._pdfBatchPreSessionState
                : null;
              const wasMultiDeckBeforeBatch = Boolean(
                this.isLessonPlaylistActive &&
                Array.isArray(this.lessonPlaylistSlides) &&
                this.lessonPlaylistSlides.length > 1
              );
              const isEmptySlotInDeck = Boolean(
                isFirstInBatch &&
                !existingFinalizedPre &&
                wasMultiDeckBeforeBatch &&
                !this.hasAnyWorkspaceContent() &&
                !this._isReplacingViaNextCrop
              );
              const hadExistingBeforeBatch = isFirstInBatch
                ? Boolean(
                  existingFinalizedPre ||
                  this._isReplacingViaNextCrop ||
                  this.hasAnyWorkspaceContent() ||
                  (isEmptySlotInDeck && this.isAudioRecording)
                )
                : true;
              const needsExtraQuotaSlot = isFirstInBatch
                ? Boolean(hadExistingBeforeBatch)
                : true;

              if (needsExtraQuotaSlot && typeof this.canAddMoreSlidesWithQuota === 'function' && !this.canAddMoreSlidesWithQuota(1)) {
                cropCanvas._evicted = true;
                try { cropCanvas.width = 1; cropCanvas.height = 1; } catch (_) { }
                return;
              }

              if (isFirstInBatch) {
                if (existingFinalizedPre) {
                  // Ctrl+Z로 첫 연속 캡처를 취소한 직후 다시 재캡처하는 경우: 이미 마감된 이전 슬라이드를 중복 마감하지 않고 다음 슬라이드 UID만 재연결!
                  if (this.isAudioRecording) {
                    this._archiveCurrentBeforeNextCapture();
                    this._pdfBatchInsertCursor = Array.isArray(this.lessonPlaylistSlides) ? this.lessonPlaylistSlides.length : 0;
                  }
                } else {
                  const wasPlaylistBefore = Boolean(this.isLessonPlaylistActive && Array.isArray(this.lessonPlaylistSlides) && this.lessonPlaylistSlides.length > 0);
                  const prevIdxBefore = this.lessonPlaylistIndex || 0;
                  const prevModeBefore = this.lessonTeachingMode;
                  const prevReplaceBefore = Boolean(this._isReplacingViaNextCrop);
                  if (wasPlaylistBefore && !this.isAudioRecording) {
                    if (typeof this._ensurePlaylistSlideUids === 'function') {
                      this._ensurePlaylistSlideUids(this.lessonPlaylistSlides, true);
                    }
                    if (typeof this._bindAudioNextSlideUidsBeforePlaylistMutate === 'function') {
                      this._bindAudioNextSlideUidsBeforePlaylistMutate(this.lessonPlaylistSlides);
                    }
                    this.saveCurrentSlideIntoPlaylist();
                  }
                  const shouldSnapBeforeBatch = Boolean(!this.isAudioRecording && (hadExistingBeforeBatch || isEmptySlotInDeck));
                  const batchPreFullSnap = (shouldSnapBeforeBatch && !this.isHistoryProcessing && typeof this._captureFullWorkspaceSnapshot === 'function')
                    ? this._captureFullWorkspaceSnapshot({ includePlaylist: true })
                    : null;
                  const curExistingTitle = (wasPlaylistBefore && this.lessonPlaylistSlides[prevIdxBefore] && this.lessonPlaylistSlides[prevIdxBefore].slideTitle)
                    ? this.lessonPlaylistSlides[prevIdxBefore].slideTitle
                    : '1';
                  const preSnapSlide = this.serializeFullSlideState(curExistingTitle);
                  this._pdfBatchPreSessionState = {
                    wasPlaylistActive: Boolean(this.isLessonPlaylistActive),
                    prevSlides: wasPlaylistBefore
                      ? this._fastCloneSlideValue(this.lessonPlaylistSlides)
                      : null,
                    prevPlaylistIndex: prevIdxBefore,
                    prevTeachingMode: prevModeBefore,
                    prevReplacingFlag: prevReplaceBefore,
                    hadExistingContent: Boolean(hadExistingBeforeBatch || isEmptySlotInDeck),
                    audioSegmentFinalized: false,
                    initialWorkspaceSlide: preSnapSlide,
                    batchPreFullSnap
                  };

                  if (hadExistingBeforeBatch) {
                    if (this.isAudioRecording) {
                      this._archiveCurrentBeforeNextCapture();
                      this._pdfBatchPreSessionState.audioSegmentFinalized = true;
                      this._pdfBatchInsertCursor = Array.isArray(this.lessonPlaylistSlides) ? this.lessonPlaylistSlides.length : 1;
                    } else {
                      if (this._isAudioReplayActive || this.isAudioPlaying) {
                        this.stopAudioPlayback(true);
                      }
                      if (!wasPlaylistBefore) {
                        this.lessonPlaylistSlides = [preSnapSlide];
                        this.lessonPlaylistIndex = 0;
                        this.isLessonPlaylistActive = true;
                        this._pdfBatchInsertCursor = 1;
                      } else {
                        this._pdfBatchInsertCursor = Math.min(this.lessonPlaylistSlides.length, prevIdxBefore + 1);
                      }
                    }
                  } else if (isEmptySlotInDeck) {
                    if (this._isAudioReplayActive || this.isAudioPlaying) {
                      this.stopAudioPlayback(true);
                    }
                    const replaceSlotIdx = Math.max(0, Math.min(this.lessonPlaylistSlides.length - 1, prevIdxBefore));
                    this.lessonPlaylistSlides.splice(replaceSlotIdx, 1);
                    this.isLessonPlaylistActive = true;
                    this._pdfBatchInsertCursor = replaceSlotIdx;
                  } else {
                    if (this._isAudioReplayActive || this.isAudioPlaying) {
                      this.stopAudioPlayback(true);
                    }
                    this.lessonPlaylistSlides = [];
                    this.lessonPlaylistIndex = 0;
                    this.isLessonPlaylistActive = true;
                    this._pdfBatchInsertCursor = 0;
                  }
                }
              }

              this.setLessonTeachingMode('crop');
              this._isReplacingViaNextCrop = false;
              if (typeof this.closeDrawer === 'function' && !this.isDrawerCollapsed) {
                this.closeDrawer();
              }

              if (!Array.isArray(this.lessonPlaylistSlides)) {
                this.lessonPlaylistSlides = [];
              }
              const insertAt = (this.isAudioRecording || typeof this._pdfBatchInsertCursor !== 'number')
                ? this.lessonPlaylistSlides.length
                : Math.max(0, Math.min(this.lessonPlaylistSlides.length, this._pdfBatchInsertCursor));

              this._isBuildingBatchCropSlide = true;
              let newSlideObj = null;
              let batchPlacedTarget = null;
              try {
                this.resetBoardAndProblemCardsForNext();
                this.audioSyncData = null;
                this.setProblemCard(dataUrl, pageNum, cropCanvas, targetCardWidth, { pdfCropRef });
                if (this._lastPlacedProblemCardTarget) {
                  batchPlacedTarget = {
                    ...this._lastPlacedProblemCardTarget,
                    cardUid: this.problemCardUid || null,
                    initialCardWidth: targetCardWidth
                  };
                }
                newSlideObj = this.serializeFullSlideState(String(insertAt + 1));
              } finally {
                this._isBuildingBatchCropSlide = false;
              }

              cropCanvas._evicted = true;
              try { cropCanvas.width = 1; cropCanvas.height = 1; } catch (_) { }
              if (this.problemCardImage === cropCanvas) {
                this.problemCardImage = document.getElementById('problemCardImg') || null;
              }

              this.lessonPlaylistSlides.splice(insertAt, 0, newSlideObj);
              this.isLessonPlaylistActive = true;
              this._pdfBatchInsertCursor = insertAt + 1;
              this._renumberDefaultPlaylistSlideTitles();
              if (typeof this._remapPlaylistAudioNextSlideIndices === 'function') {
                this._remapPlaylistAudioNextSlideIndices(this.lessonPlaylistSlides);
              }

              if (batchPlacedTarget && newSlideObj) {
                batchPlacedTarget.slideRef = newSlideObj;
                this._upgradeCroppedProblemCardToVectorUltraHD(pageNum, normCrop, batchPlacedTarget, activeDocUid);
              }

              const insertedIdx = insertAt;
              const insertedSlideNum = insertedIdx + 1;
              this.lessonPlaylistIndex = insertedIdx;

              this._pdfBatchSessionRecords.push({
                slideIdx: insertedIdx,
                slideNum: insertedSlideNum,
                slideUid: newSlideObj ? newSlideObj.slideUid : '',
                pageNum,
                pdfDocUid: activeDocUid,
                normCrop: { ...normCrop }
              });
              this._pdfBatchSessionRecords.forEach((r) => {
                if (!r || !r.slideUid) return;
                const latestIdx = this.lessonPlaylistSlides.findIndex(s => s && s.slideUid === r.slideUid);
                if (latestIdx >= 0) {
                  r.slideIdx = latestIdx;
                  r.slideNum = latestIdx + 1;
                }
              });

              this._isPdfBatchCropMode = true;
              this.togglePdfCropMode(false, { silentToast: true, keepBatchMode: true });
              this._renderPdfBatchCropOverlays();
              this.syncLessonPlaylistNavBarUI();
              this.syncPdfModalModeUI();

              const totalBatch = this._pdfBatchSessionRecords.length;
              if (totalBatch === 1) {
                this.showToast(`✓ #${insertedSlideNum} 슬라이드 추가됨! 이동 후 [연속 캡처 (X)]로 다음 문제를 추가하세요`);
              } else {
                this.showToast(`✓ #${insertedSlideNum} 슬라이드 추가됨 (연속 ${totalBatch}개 · Enter로 캔버스 이동)`);
              }
              return;
            }

            this.setLessonTeachingMode('crop');
            const appendToCurrent = Boolean(
              this._appendToCurrentSlideOnNextCrop &&
              !this.isAudioRecording &&
              !this.pdfPageBoardData &&
              !(this._suspendedPdfBoardState && this._suspendedPdfBoardState.pdfPageBoardData)
            );
            this._appendToCurrentSlideOnNextCrop = false;
            const replaceMode = appendToCurrent
              ? false
              : Boolean(this._isReplacingViaNextCrop || this.hasAnyWorkspaceContent());
            this._isReplacingViaNextCrop = false;
            const isEmptySlotFill = Boolean(
              !replaceMode &&
              !appendToCurrent &&
              this.isLessonPlaylistActive &&
              Array.isArray(this.lessonPlaylistSlides) &&
              this.lessonPlaylistSlides.length > 1
            );

            if (replaceMode && typeof this.canAddMoreSlidesWithQuota === 'function' && !this.canAddMoreSlidesWithQuota(1)) {
              return;
            }

            if (isEmptySlotFill && !this.isAudioRecording) {
              if (typeof this._ensurePlaylistSlideUids === 'function') {
                this._ensurePlaylistSlideUids(this.lessonPlaylistSlides, true);
              }
              if (typeof this._bindAudioNextSlideUidsBeforePlaylistMutate === 'function') {
                this._bindAudioNextSlideUidsBeforePlaylistMutate(this.lessonPlaylistSlides);
              }
              this.saveCurrentSlideIntoPlaylist();
            }

            const preSingleCropSnap = (!this.isAudioRecording && (appendToCurrent || replaceMode || isEmptySlotFill) && !this.isHistoryProcessing && typeof this._captureFullWorkspaceSnapshot === 'function')
              ? this._captureFullWorkspaceSnapshot({ includePlaylist: true })
              : null;

            if (replaceMode) {
              this._archiveCurrentBeforeNextCapture();
              this.resetBoardAndProblemCardsForNext();
            }

            // 좌측 서랍이 열려있으면 문제 카드를 가리지 않도록 자동 접기
            if (typeof this.closeDrawer === 'function' && !this.isDrawerCollapsed) {
              this.closeDrawer();
            }

            // 문제 카드 고정 (일반 진입/새 캔버스 진입/[현재 캔버스에 추가] 시 현재 슬라이드에 추가/배치, [다음 캡처]로 진입 시 새 슬라이드 캔버스에 고정!)
            this.setProblemCard(dataUrl, pageNum, cropCanvas, targetCardWidth, { pdfCropRef });
            const placedTarget = this._lastPlacedProblemCardTarget || null;
            if (placedTarget) {
              placedTarget.initialCardWidth = targetCardWidth;
            }

            if (replaceMode) {
              this._finalizeAppendedCaptureSlide('');
              if (preSingleCropSnap && !this.isAudioRecording && typeof this._injectPostSlideDeleteUndoEntry === 'function') {
                this._injectPostSlideDeleteUndoEntry(
                  preSingleCropSnap,
                  '↺ 추가한 캡처 캔버스를 취소했습니다',
                  '↻ 캡처 캔버스 다시 추가됨'
                );
              }
            } else if (this.isLessonPlaylistActive) {
              this.saveCurrentSlideIntoPlaylist();
              if ((appendToCurrent || isEmptySlotFill) && preSingleCropSnap && !this.isAudioRecording && typeof this._injectPostSlideDeleteUndoEntry === 'function') {
                this._injectPostSlideDeleteUndoEntry(
                  preSingleCropSnap,
                  appendToCurrent
                    ? '↺ 현재 캔버스에 추가한 문제를 취소했습니다'
                    : '↺ 추가한 캡처 문제를 취소했습니다',
                  appendToCurrent
                    ? '↻ 현재 캔버스에 문제 다시 추가됨'
                    : '↻ 캡처 문제 다시 추가됨'
                );
              }
              this.syncLessonPlaylistNavBarUI();
            } else {
              const firstSlide = this.serializeFullSlideState('1');
              this.lessonPlaylistSlides = [firstSlide];
              this.lessonPlaylistIndex = 0;
              this.isLessonPlaylistActive = true;
              if (appendToCurrent && preSingleCropSnap && typeof this._injectPostSlideDeleteUndoEntry === 'function') {
                this._injectPostSlideDeleteUndoEntry(
                  preSingleCropSnap,
                  '↺ 현재 캔버스에 추가한 문제를 취소했습니다',
                  '↻ 현재 캔버스에 문제 다시 추가됨'
                );
              }
              this.syncLessonPlaylistNavBarUI();
            }
            if (placedTarget && Array.isArray(this.lessonPlaylistSlides) && this.lessonPlaylistSlides[this.lessonPlaylistIndex]) {
              placedTarget.slideRef = this.lessonPlaylistSlides[this.lessonPlaylistIndex];
              if (placedTarget.type === 'primary') {
                placedTarget.cardUid = this.problemCardUid || null;
              } else if (placedTarget.type === 'extra' && Array.isArray(this.extraProblemCards)) {
                placedTarget.extraIndex = Math.max(0, this.extraProblemCards.indexOf(placedTarget.cardItem));
                placedTarget.cardUid = (placedTarget.cardItem && placedTarget.cardItem.cardUid) || null;
              }
            }
            this.closePdfModal();
            this.togglePdfCropMode(false);

            // ✂️ [벡터 참조(pdfCropRef) + 런타임 경량 blob: URL 자동 보강]:
            this._upgradeCroppedProblemCardToVectorUltraHD(pageNum, normCrop, placedTarget, activeDocUid);

            // 6. 필기 펜 모드 자동 켜기
            if (!this.isInkMode) {
              this.toggleInkMode(true);
            }
            this.setActiveInkTool('pen');
            this.render();
            this.showToast(`✂️ p.${pageNum} 문제가 고정되었습니다! 문제 위나 빈 캔버스 어디든 바로 필기하세요.`);
          }
        }
      };

      viewport.addEventListener('pointerup', handleCropUp);
      window.addEventListener('pointerup', handleCropUp);
      window.addEventListener('pointercancel', handleCropUp);
      window.addEventListener('blur', handleCropUp);

      // 일반 마우스 휠은 preventDefault 없이 네이티브 스크롤에 위임하고, Ctrl/Cmd + 휠(트랙패드 핀치 포함)만 커서 중심 PDF 줌으로 직결!
      viewport.addEventListener('wheel', (e) => {
        this._stopPdfViewportInertia();
        if (e.ctrlKey || e.metaKey) {
          if (e.cancelable !== false) e.preventDefault();
          if (!e.deltaY) return;
          const isSmoothPinch = (e.deltaMode === 0 && Math.abs(e.deltaY) < 40);
          const factor = isSmoothPinch
            ? Math.exp(-e.deltaY * 0.01)
            : (e.deltaY < 0 ? 1.09 : (1 / 1.09));
          const targetZoom = Math.max(0.6, Math.min(5.0, (this.pdfZoom || 1.5) * factor));
          const { anchorPageEl, anchorRelX, anchorRelY } = capturePdfAnchorAtClientPoint(e.clientX, e.clientY);
          this.setPdfZoom(targetZoom, {
            anchorPageEl,
            anchorRelX,
            anchorRelY,
            currentMidClientX: e.clientX,
            currentMidClientY: e.clientY,
            fastPreview: true
          });
          schedulePdfTrackpadZoomCommit();
          return;
        }
        if (this.isPdfCropping && typeof this._cropLastClientX === 'number') {
          requestAnimationFrame(() => {
            updateCropBoxFromPointer(this._cropLastClientX, this._cropLastClientY);
          });
        }
      }, { passive: false });

      const handleCropCancel = (e) => {
        if (e && this._pdfTouchPointers && e.pointerId !== undefined) {
          this._pdfTouchPointers.delete(e.pointerId);
        }
        if ((!this._pdfTouchPointers || this._pdfTouchPointers.size < 2) && this._pdfPinchState) {
          endPdfViewerPinch();
        }
        if (this._isPdfViewportPanning) {
          const panState = this._pdfViewportPanStart;
          if (!e || e.pointerId === undefined || !panState || panState.pointerId === undefined || e.pointerId === panState.pointerId) {
            if (panState && panState.pointerId !== undefined) {
              try { viewport.releasePointerCapture(panState.pointerId); } catch (_) { }
            }
            this._isPdfViewportPanning = false;
            this._pdfViewportPanStart = null;
            viewport.classList.remove('panning-active');
          }
        }
        if (this.isPdfCropping) {
          if (!e || e.pointerId === undefined || this.activeCropPointerId === null || this.activeCropPointerId === undefined || e.pointerId === this.activeCropPointerId) {
            this._abortActivePdfCropDrag();
          }
        }
      };

      viewport.addEventListener('pointercancel', handleCropCancel);
      window.addEventListener('pointercancel', handleCropCancel);
    }

    // 🚀 [구형 CPU 메인 스레드 블로킹 0.00ms 보장 & 아이패드 Safari WebP 미지원 시 고화질 JPEG 자동 폴백 인코더]
    async encodeCanvasSmartWebPAsync(canvas, quality = 0.92, allowJpegFallback = true) {
      if (!canvas) return '';
      const isLossy = (typeof quality === 'number' && quality < 0.99);
      const canWebP = isLossy && typeof this._canEncodeCanvasWebP === 'function' && this._canEncodeCanvasWebP();
      const mime = !isLossy
        ? 'image/png'
        : (canWebP ? 'image/webp' : (allowJpegFallback !== false ? 'image/jpeg' : 'image/png'));
      const effQuality = (mime === 'image/jpeg')
        ? Math.min(0.80, Math.max(0.74, quality - 0.12))
        : quality;
      if (typeof canvas.toBlob === 'function' && typeof FileReader !== 'undefined') {
        try {
          const dataUrl = await new Promise((resolve) => {
            canvas.toBlob((blob) => {
              if (!blob || (mime !== 'image/png' && blob.type && blob.type !== mime)) {
                resolve('');
                return;
              }
              const reader = new FileReader();
              reader.onloadend = () => resolve(typeof reader.result === 'string' ? reader.result : '');
              reader.onerror = () => resolve('');
              reader.readAsDataURL(blob);
            }, mime, effQuality);
          });
          if (dataUrl && dataUrl.startsWith(`data:${mime}`)) {
            return dataUrl;
          }
        } catch (err) { }
      }
      return this.encodeCanvasSmartWebP(canvas, quality, allowJpegFallback);
    }

    async _upgradeCroppedProblemCardToVectorUltraHD(pageNum, normCrop, targetRef = null, explicitDocUid = '') {
      const prevUpgrade = this._pendingCropVectorUpgradePromise;
      const runUpgrade = async () => {
        if (prevUpgrade) {
          try { await prevUpgrade; } catch (_) { }
        }
        try {
          if (!normCrop || normCrop.nw <= 0 || normCrop.nh <= 0) return;
          if (this.isPdfModalOpen) {
            let waitGuard = 0;
            while (
              this.isPdfModalOpen &&
              waitGuard < 7 &&
              (this._pdfPinchState || this._isPdfModalFastScrolling || this._isPdfViewportPanning || this._pdfViewportInertiaRaf || this._activePdfModalRenderJob)
            ) {
              waitGuard++;
              await new Promise((r) => setTimeout(r, 90));
            }
          }
          if (
            targetRef &&
            targetRef.slideRef &&
            this.isLessonPlaylistActive &&
            Array.isArray(this.lessonPlaylistSlides) &&
            !this.lessonPlaylistSlides.includes(targetRef.slideRef)
          ) {
            return;
          }
          let resolvedUid = explicitDocUid || (this.pdfDoc && this.pdfDoc._graphlyDocUid) || '';
          if (!resolvedUid && this.pdfDoc) {
            resolvedUid = `pdfdoc_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
            this.pdfDoc._graphlyDocUid = resolvedUid;
          }
          const cropRef = resolvedUid
            ? this._normalizePdfCropRef({ pdfDocUid: resolvedUid, pageNum, normCrop })
            : null;
          if (!cropRef) return;

          let upgradeSpec = null;
          if (targetRef && targetRef.stampedStroke) {
            upgradeSpec = this._calcStampTargetDisplayPxW(targetRef.stampedStroke);
          } else {
            const curActiveForSpec = (this.isLessonPlaylistActive && Array.isArray(this.lessonPlaylistSlides))
              ? this.lessonPlaylistSlides[this.lessonPlaylistIndex]
              : null;
            const isDetachedBatchSlide = Boolean(targetRef && targetRef.slideRef && curActiveForSpec !== targetRef.slideRef);
            let liveWidgetEl = null;
            if (!isDetachedBatchSlide) {
              if (targetRef && targetRef.type === 'extra' && targetRef.cardItem && targetRef.cardItem.el) {
                liveWidgetEl = targetRef.cardItem.el;
              } else if (!targetRef || targetRef.type === 'primary') {
                liveWidgetEl = (typeof document !== 'undefined') ? document.getElementById('problemCardWidget') : null;
              }
            }
            const fallbackCardW = (targetRef && targetRef.initialCardWidth > 0)
              ? targetRef.initialCardWidth
              : ((targetRef && targetRef.type === 'extra') ? 480 : 520);
            upgradeSpec = this._calcCardTargetDisplayPxW(liveWidgetEl, fallbackCardW);
          }

          const hydrated = await this._ensureProblemCropBlobUrlFromRef(cropRef, {
            exactDisplayPxW: upgradeSpec.pxW,
            supersampleLowDpr: upgradeSpec.supersampleLowDpr,
            maxSideCap: upgradeSpec.maxSideCap,
            maxAreaCap: upgradeSpec.maxAreaCap
          });
          if (!hydrated || !hydrated.blobUrl) return;

          const ultraDataUrl = hydrated.blobUrl;
          const ultraAspect = hydrated.aspect || null;
          const decodedUltraImg = hydrated.img || null;
          if (ultraAspect) cropRef.aspect = ultraAspect;

          const releaseTempCropCanvas = (cv) => {
            if (cv && typeof cv.getContext === 'function' && cv.width > 1) {
              cv._evicted = true;
              try {
                cv.width = 1;
                cv.height = 1;
              } catch (e) { }
            }
          };

          if (
            targetRef &&
            targetRef.slideRef &&
            this.isLessonPlaylistActive &&
            Array.isArray(this.lessonPlaylistSlides) &&
            !this.lessonPlaylistSlides.includes(targetRef.slideRef)
          ) {
            return;
          }

          if (targetRef && targetRef.slideRef) {
            const sRef = targetRef.slideRef;
            if (targetRef.type === 'primary' && sRef.primaryProblemCard) {
              sRef.primaryProblemCard.imgSrc = ultraDataUrl;
              if (cropRef) {
                sRef.primaryProblemCard.pdfCropRef = { ...cropRef };
                if (sRef.primaryProblemCard.problemCardData) {
                  sRef.primaryProblemCard.problemCardData.pdfCropRef = { ...cropRef };
                }
              }
              if (ultraAspect) sRef.primaryProblemCard.problemCardAspect = ultraAspect;
            } else if (targetRef.type === 'extra' && Array.isArray(sRef.extraProblems)) {
              const eIdx = (typeof targetRef.extraIndex === 'number') ? targetRef.extraIndex : (sRef.extraProblems.length - 1);
              if (sRef.extraProblems[eIdx]) {
                sRef.extraProblems[eIdx].dataUrl = ultraDataUrl;
                if (cropRef) sRef.extraProblems[eIdx].pdfCropRef = { ...cropRef };
              }
            }
            delete sRef.viewerSnapshotDataUrl;
          }

          const isBusyWritingNow = () => Boolean(
            (typeof this.isActivelyWritingOrInteracting === 'function' && this.isActivelyWritingOrInteracting()) ||
            this.isDrawingInk ||
            this._isDrawingCardInk ||
            this.isStylusDrawing ||
            this.isErasingInk
          );

          const syncPlaylistIdle = () => {
            if (this.isPdfModalOpen) return;
            if (isBusyWritingNow()) {
              setTimeout(syncPlaylistIdle, 160);
              return;
            }
            if (this.isLessonPlaylistActive) {
              const curSlide = Array.isArray(this.lessonPlaylistSlides) ? this.lessonPlaylistSlides[this.lessonPlaylistIndex] : null;
              if (!targetRef || !targetRef.slideRef || curSlide === targetRef.slideRef) {
                this.saveCurrentSlideIntoPlaylist();
              }
            }
          };
          const schedulePlaylistSync = () => {
            if (!this.isLessonPlaylistActive || this.isPdfModalOpen) return;
            if (typeof window.requestIdleCallback === 'function') {
              window.requestIdleCallback(syncPlaylistIdle, { timeout: 300 });
            } else {
              setTimeout(syncPlaylistIdle, 80);
            }
          };

          const applyUltraDomSwapWhenIdle = () => {
            if (this.isPdfModalOpen && targetRef && targetRef.slideRef) return;
            if (
              targetRef &&
              targetRef.slideRef &&
              this.isLessonPlaylistActive &&
              Array.isArray(this.lessonPlaylistSlides) &&
              !this.lessonPlaylistSlides.includes(targetRef.slideRef)
            ) {
              return;
            }
            if (isBusyWritingNow()) {
              setTimeout(applyUltraDomSwapWhenIdle, 120);
              return;
            }
            if (targetRef && targetRef.stampedStroke && targetRef.stampedStroke.graphStamp) {
              targetRef.stampedStroke.graphStamp.dataUrl = ultraDataUrl;
              if (cropRef) targetRef.stampedStroke.graphStamp.pdfCropRef = { ...cropRef };
              if (targetRef.stampedStroke._stampCache) {
                targetRef.stampedStroke._stampCache.key = '';
                if (decodedUltraImg) {
                  targetRef.stampedStroke._stampCache.img = decodedUltraImg;
                  targetRef.stampedStroke._stampCache.imgUrl = ultraDataUrl;
                  targetRef.stampedStroke._stampCache.liveDrawable = null;
                }
              }
              if (typeof this._invalidateInkOverview === 'function') {
                this._invalidateInkOverview();
              }
              this._inkBakeDirty = true;
            }
            if (targetRef && targetRef.type === 'extra' && targetRef.cardItem) {
              const extraCard = targetRef.cardItem;
              if (extraCard && extraCard.el) {
                if (cropRef) {
                  extraCard.pdfCropRef = { ...cropRef };
                  extraCard.el._pdfCropRef = { ...cropRef };
                }
                const imgEl = extraCard.el.querySelector('.problem-card-img');
                if (imgEl) imgEl.src = ultraDataUrl;
                releaseTempCropCanvas(extraCard.sourceCanvas);
                extraCard.sourceCanvas = null;
                this._whiteCardRectsCacheSig = null;
                if (extraCard.el.isConnected !== false || (targetRef && targetRef.stampedStroke)) {
                  schedulePlaylistSync();
                  if (!isBusyWritingNow()) this.requestRender();
                }
                return;
              }
            } else if (!targetRef && this.extraProblemCards && this.extraProblemCards.length > 0) {
              const lastExtra = this.extraProblemCards[this.extraProblemCards.length - 1];
              if (lastExtra && lastExtra.el && !lastExtra.isPdfPageCard) {
                if (cropRef) {
                  lastExtra.pdfCropRef = { ...cropRef };
                  lastExtra.el._pdfCropRef = { ...cropRef };
                }
                const imgEl = lastExtra.el.querySelector('.problem-card-img');
                if (imgEl) imgEl.src = ultraDataUrl;
                releaseTempCropCanvas(lastExtra.sourceCanvas);
                lastExtra.sourceCanvas = null;
                this._whiteCardRectsCacheSig = null;
                if (lastExtra.el.isConnected !== false) {
                  schedulePlaylistSync();
                  if (!isBusyWritingNow()) this.requestRender();
                }
                return;
              }
            }
            const curActiveSlide = (this.isLessonPlaylistActive && Array.isArray(this.lessonPlaylistSlides))
              ? this.lessonPlaylistSlides[this.lessonPlaylistIndex]
              : null;
            const isMatchingPrimary = targetRef && (targetRef.problemCardData || targetRef.slideRef)
              ? Boolean(
                  (targetRef.problemCardData && this.problemCardData === targetRef.problemCardData) ||
                  (targetRef.slideRef && curActiveSlide === targetRef.slideRef && (!targetRef.cardUid || !this.problemCardUid || this.problemCardUid === targetRef.cardUid))
                )
              : Boolean(this.problemCardData && this.problemCardData.pageNum === pageNum);
            if (isMatchingPrimary && this.problemCardData) {
              this.problemCardData.imgUrl = ultraDataUrl;
              if (cropRef) this.problemCardData.pdfCropRef = { ...cropRef };
              releaseTempCropCanvas(this.problemCardImage);
              if (ultraAspect) this.problemCardAspect = ultraAspect;
              const pImg = document.getElementById('problemCardImg');
              if (pImg) pImg.src = ultraDataUrl;
              this.problemCardImage = decodedUltraImg || pImg || null;
              this._whiteCardRectsCacheSig = null;
              this.syncProblemCardRectFromWidget();
              schedulePlaylistSync();
              if (!isBusyWritingNow()) this.requestRender();
            } else if (targetRef && targetRef.stampedStroke) {
              schedulePlaylistSync();
              if (!isBusyWritingNow()) this.requestRender();
            }
          };
          applyUltraDomSwapWhenIdle();
        } catch (err) {
          // 벡터 보강 실패 시 기존 크롭 이미지 유지
        }
      };
      const task = runUpgrade();
      this._pendingCropVectorUpgradePromise = task;
      try {
        await task;
      } finally {
        if (this._pendingCropVectorUpgradePromise === task) {
          this._pendingCropVectorUpgradePromise = null;
        }
      }
    }

    hasActiveProblemCard() {
      return Boolean(this.problemCardData && !this.isProblemCardMinimized);
    }

    syncProblemCardRectFromWidget() {
      const widget = document.getElementById('problemCardWidget');
      const body = document.getElementById('problemCardBody');
      const pCanvas = document.getElementById('problemCardCanvas');
      if (!widget || !this.problemCardData || widget.style.display === 'none') {
        this.problemCardRect = null;
        return null;
      }

      const isMin = Boolean(this.isProblemCardMinimized || widget.classList.contains('minimized'));
      const rawStyleW = parseFloat(widget.style.width);
      if (!isMin && Number.isFinite(rawStyleW) && rawStyleW >= 180) {
        widget._savedExpandedWidth = `${Math.round(rawStyleW)}px`;
      }
      const measuredWidgetRect = typeof this._getStageElementRect === 'function'
        ? this._getStageElementRect(widget)
        : widget.getBoundingClientRect();
      const w = (!isMin && Number.isFinite(rawStyleW) && rawStyleW >= 180)
        ? rawStyleW
        : (parseFloat(widget._savedExpandedWidth) || (Number.isFinite(rawStyleW) && rawStyleW >= 180 ? rawStyleW : 0) || (!isMin && measuredWidgetRect ? measuredWidgetRect.width : 520) || 520);
      const effW = w;
      const aspect = this.problemCardAspect || 0.72;
      const innerImgW = Math.max(1, effW - 2);
      const imgH = Math.max(6, Math.round(innerImgW * aspect));
      const h = imgH + 2;

      if (body && !isMin) {
        body.style.height = `${h}px`;
      }

      if (pCanvas && !isMin) {
        const dpr = (typeof this._getEffectiveCardRenderDpr === 'function')
          ? this._getEffectiveCardRenderDpr(widget, effW, h)
          : this.getCanvasDpr();
        const targetW = Math.round(effW * dpr);
        const targetH = Math.round(h * dpr);
        pCanvas._logicalW = effW;
        pCanvas._logicalH = h;
        pCanvas._renderDpr = dpr;
        if (pCanvas.width !== targetW || pCanvas.height !== targetH) {
          pCanvas.width = targetW;
          pCanvas.height = targetH;
        }
        this.renderProblemCardCanvas();
      }
      if (!isMin && typeof widget._syncCardLaserSize === 'function') {
        widget._syncCardLaserSize();
      }

      if (!this.canvas) return null;
      const isFixedStage = typeof this._isFixedReplayStageActive === 'function' && this._isFixedReplayStageActive();
      const canvasRect = isFixedStage ? { left: 0, top: 0 } : this.canvas.getBoundingClientRect();
      const widgetRect = typeof this._getStageElementRect === 'function'
        ? this._getStageElementRect(widget)
        : widget.getBoundingClientRect();

      const x = widgetRect.left - canvasRect.left;
      const y = widgetRect.top - canvasRect.top;
      const screenW = (widgetRect && widgetRect.width > 0) ? widgetRect.width : w;
      const screenH = (widgetRect && widgetRect.height > 0) ? widgetRect.height : h;

      this.problemCardRect = {
        x,
        y,
        w: screenW,
        h: screenH,
        imgX: x + 10,
        imgY: y + 10,
        imgW: screenW,
        imgH: screenH
      };
      return this.problemCardRect;
    }

    // 🌟 [페이지 모드(pdfPageBoardData) 전용: 카드 위젯을 PDF 페이지 수학 좌표(_pdfAnchor)에 핀처럼 고정!] 🌟
    _pinCardToPdfBoardAtScreenPos(el, screenX, screenY, keepExistingScale = false) {
      if (!el || !this.pdfPageBoardData) return null;
      let sx = Math.round(screenX);
      let sy = Math.round(screenY);
      if (this.pdfPageBoardData.mathW && this.pdfPageBoardData.mathH) {
        const cx = this.pdfPageBoardData.centerX || 0;
        const cy = this.pdfPageBoardData.centerY || 0;
        const tl = this.mathToScreen(cx - this.pdfPageBoardData.mathW / 2, cy + this.pdfPageBoardData.mathH / 2);
        const br = this.mathToScreen(cx + this.pdfPageBoardData.mathW / 2, cy - this.pdfPageBoardData.mathH / 2);
        const pageLeft = Math.min(tl.x, br.x);
        const pageRight = Math.max(tl.x, br.x);
        const pageTop = Math.min(tl.y, br.y);
        const pageBottom = Math.max(tl.y, br.y);
        const isDraggingThisCard = Boolean(el.classList && el.classList.contains('is-dragging-card'));
        const cardW = (isDraggingThisCard && el._cachedDragW > 0)
          ? el._cachedDragW
          : (parseFloat(el.style.width) || el.offsetWidth || 180);
        const cardH = (isDraggingThisCard && el._cachedDragH > 0)
          ? el._cachedDragH
          : (el.offsetHeight || 120);
        const minX = pageLeft + 4;
        const maxX = Math.max(minX, pageRight - cardW - 4);
        const minY = pageTop + 4;
        const maxY = Math.max(minY, pageBottom - Math.min(cardH, Math.max(40, pageBottom - pageTop - 8)) - 4);
        sx = Math.round(Math.max(minX, Math.min(maxX, sx)));
        sy = Math.round(Math.max(minY, Math.min(maxY, sy)));
      }
      const m = this.screenToMath(sx, sy);
      const curUS = (typeof this.getCurrentMathUnitScale === 'function') ? this.getCurrentMathUnitScale() : 60;
      const prevUS = (keepExistingScale && el._pdfAnchor && el._pdfAnchor.unitScale > 0)
        ? el._pdfAnchor.unitScale
        : (curUS > 0 ? curUS : 60);
      const anchor = {
        mx: Number(m.x.toFixed(4)),
        my: Number(m.y.toFixed(4)),
        unitScale: Number(prevUS.toFixed(4))
      };
      el._pdfAnchor = anchor;
      if (!(el.classList && el.classList.contains('is-dragging-card') && typeof el._dragDomLeft === 'number')) {
        el.style.left = `${sx}px`;
        el.style.top = `${sy}px`;
      }
      if (el.id === 'graphCardWidget') {
        this.graphCardBaseX = sx;
        this.graphCardBaseY = sy;
        this.graphCardPdfAnchor = { ...anchor };
      } else if (el.id === 'problemCardWidget') {
        this.problemCardBaseX = sx;
        this.problemCardBaseY = sy;
        this.problemCardPdfAnchor = { ...anchor };
      } else {
        const eg = (this.extraGraphCards || []).find(c => c && c.el === el);
        if (eg) {
          eg.baseX = sx;
          eg.baseY = sy;
          eg.pdfAnchor = { ...anchor };
        }
        const ep = (this.extraProblemCards || []).find(c => c && c.el === el);
        if (ep) {
          ep.baseX = sx;
          ep.baseY = sy;
          ep.pdfAnchor = { ...anchor };
        }
      }
      return anchor;
    }

    // 🌟 [문제 창 + 그래프 창 + 칠판/PDF 페이지 위치 및 줌 100% 동기화] 🌟
    // - 캡처 판서 모드(isGraphCovered && !pdfPageBoardData): 칠판 좌표계(boardToScreen)와 줌(boardZoom)에 맞춰 필기와 100% 한 몸으로 이동·확대/축소!
    // - 페이지 모드(isGraphCovered && pdfPageBoardData): PDF 페이지 수학 좌표(_pdfAnchor)에 핀을 박듯 고정되어 PDF 이동(panX, panY) 및 줌(zoomLevel)과 100% 한 몸으로 이동·스케일링!
    updateProblemCardPosition(transformOnly = false, singleEl = null) {
      const isPdfBoard = Boolean(this.isGraphCovered && this.pdfPageBoardData);
      const curUS = (isPdfBoard && typeof this.getCurrentMathUnitScale === 'function')
        ? this.getCurrentMathUnitScale()
        : 60;
      const bz = Math.max(0.2, Math.min(4.0, this.boardZoom || 1.0));
      const isLassoBusy = Boolean(
        this.isDraggingLassoSelection ||
        this.isResizingLassoSelection ||
        this.isRotatingLassoSelection ||
        this.isLassoSelecting ||
        this._lassoFlipAnim
      );
      const isCameraMovingLive = Boolean(
        this._pinchState ||
        this.isPanning ||
        this.isBoardPanning ||
        this._isZoomAnimating ||
        this._isWheelZooming
      );
      let needCardHiDpiSchedule = false;
      if (!singleEl && !isLassoBusy && !(transformOnly && isCameraMovingLive) && Array.isArray(this.inkStrokes) && this.inkStrokes.length > 0) {
        let stampSpanSum = 0;
        let hasRefStamp = false;
        for (let si = 0; si < this.inkStrokes.length; si++) {
          const st = this.inkStrokes[si];
          if (st && st.isProblemStamp && st.graphStamp && st.graphStamp.pdfCropRef && Array.isArray(st.points) && st.points.length >= 2) {
            hasRefStamp = true;
            stampSpanSum += Math.abs((st.points[1].x || 0) - (st.points[0].x || 0));
          }
        }
        if (hasRefStamp) {
          const curStageZoom = isPdfBoard ? (this.zoomLevel || 1.0) : bz;
          const prevStageZ = this._settledProblemStampStageZoom || 1.0;
          const prevSpanSum = this._settledProblemStampSpanSum || 0;
          if (
            Math.abs(curStageZoom - prevStageZ) > 0.04 ||
            Math.abs(stampSpanSum - prevSpanSum) > Math.max(4, prevSpanSum * 0.03)
          ) {
            needCardHiDpiSchedule = true;
          }
        }
      }

      const setCardTransformCached = (el, nextOrigin, nextTransform) => {
        if (el._lastCardOriginStr !== nextOrigin) {
          el._lastCardOriginStr = nextOrigin;
          el.style.transformOrigin = nextOrigin;
        }
        if (el._lastCardTransformStr !== nextTransform || el.style.transform !== nextTransform) {
          el._lastCardTransformStr = nextTransform;
          el.style.transform = nextTransform;
        }
      };

      const applyCardTransform = (el, baseX, baseY, savedAnchorOwner) => {
        if (!el || el.style.display === 'none') return;
        const isCardDragging = Boolean(
          el.classList &&
          el.classList.contains('is-dragging-card') &&
          typeof el._dragDomLeft === 'number' &&
          typeof el._dragDomTop === 'number'
        );
        const isSmoothReplay = Boolean(this._isAudioReplayActive || this.isStudentAudioVideoOnlyMode);
        const useSubpixelGpuTransform = Boolean(isSmoothReplay || isCameraMovingLive);
        const domLeft = isCardDragging ? el._dragDomLeft : (isSmoothReplay ? Math.round(baseX) : baseX);
        const domTop = isCardDragging ? el._dragDomTop : (isSmoothReplay ? Math.round(baseY) : baseY);
        let screenLeft = baseX;
        let screenTop = baseY;
        let effScale = 1.0;
        if (isPdfBoard) {
          let anchor = el._pdfAnchor || (savedAnchorOwner && savedAnchorOwner.pdfAnchor) || null;
          if (!anchor || typeof anchor.mx !== 'number' || typeof anchor.my !== 'number') {
            anchor = this._pinCardToPdfBoardAtScreenPos(el, baseX, baseY, false);
          } else {
            el._pdfAnchor = anchor;
            if (savedAnchorOwner) savedAnchorOwner.pdfAnchor = anchor;
          }
          const s = this.mathToScreen(anchor.mx, anchor.my);
          const tx = s.x - domLeft;
          const ty = s.y - domTop;
          const scaleRatio = (anchor.unitScale > 0 && curUS > 0)
            ? Math.max(0.2, Math.min(4.0, curUS / anchor.unitScale))
            : 1.0;
          screenLeft = s.x;
          screenTop = s.y;
          effScale = scaleRatio;
          let nextTf = '';
          if (isCardDragging) {
            nextTf = Math.abs(scaleRatio - 1.0) > 0.002
              ? `translate3d(${Math.round(tx)}px, ${Math.round(ty)}px, 0) scale(${scaleRatio.toFixed(4)})`
              : `translate3d(${Math.round(tx)}px, ${Math.round(ty)}px, 0)`;
          } else if (Math.abs(scaleRatio - 1.0) > 0.002) {
            nextTf = `translate3d(${tx.toFixed(2)}px, ${ty.toFixed(2)}px, 0) scale(${scaleRatio.toFixed(4)})`;
          } else if (useSubpixelGpuTransform) {
            if (Math.abs(tx) > 0.005 || Math.abs(ty) > 0.005) {
              nextTf = `translate3d(${tx.toFixed(2)}px, ${ty.toFixed(2)}px, 0)`;
            }
          } else if (Math.round(tx) !== 0 || Math.round(ty) !== 0) {
            nextTf = `translate3d(${Math.round(tx)}px, ${Math.round(ty)}px, 0)`;
          }
          setCardTransformCached(el, '0 0', nextTf);
        } else if (this.isGraphCovered) {
          const s = this.boardToScreen(baseX, baseY);
          const tx = s.x - domLeft;
          const ty = s.y - domTop;
          screenLeft = s.x;
          screenTop = s.y;
          effScale = bz;
          let nextTf = '';
          if (isCardDragging) {
            nextTf = Math.abs(bz - 1.0) > 0.002
              ? `translate3d(${Math.round(tx)}px, ${Math.round(ty)}px, 0) scale(${bz.toFixed(4)})`
              : `translate3d(${Math.round(tx)}px, ${Math.round(ty)}px, 0)`;
          } else if (Math.abs(bz - 1.0) > 0.002) {
            nextTf = `translate3d(${tx.toFixed(2)}px, ${ty.toFixed(2)}px, 0) scale(${bz.toFixed(4)})`;
          } else if (useSubpixelGpuTransform) {
            if (Math.abs(tx) > 0.005 || Math.abs(ty) > 0.005) {
              nextTf = `translate3d(${tx.toFixed(2)}px, ${ty.toFixed(2)}px, 0)`;
            }
          } else if (Math.round(tx) !== 0 || Math.round(ty) !== 0) {
            nextTf = `translate3d(${Math.round(tx)}px, ${Math.round(ty)}px, 0)`;
          }
          setCardTransformCached(el, '0 0', nextTf);
        } else if (isCardDragging) {
          const tx = baseX - domLeft;
          const ty = baseY - domTop;
          setCardTransformCached(el, '0 0', `translate3d(${Math.round(tx)}px, ${Math.round(ty)}px, 0)`);
        } else if (isSmoothReplay) {
          const tx = baseX - domLeft;
          const ty = baseY - domTop;
          if (Math.abs(tx) > 0.005 || Math.abs(ty) > 0.005) {
            setCardTransformCached(el, '0 0', `translate3d(${tx.toFixed(2)}px, ${ty.toFixed(2)}px, 0)`);
          } else {
            setCardTransformCached(el, '', '');
          }
        } else {
          setCardTransformCached(el, '', '');
        }

        if (el.classList && !el.classList.contains('minimized')) {
          const isGraphWidget = el.classList.contains('graph-card-widget');
          let cssCardW = 480;
          let rawBodyH = 0;
          if (!isGraphWidget && typeof this._measureProblemCardBodyCssSize === 'function') {
            const measured = this._measureProblemCardBodyCssSize(el, isCardDragging);
            cssCardW = measured.cssW || 480;
            rawBodyH = measured.rawBodyH || 0;
          } else {
            if (el._cachedLastWidthStr !== el.style.width) {
              el._cachedLastWidthStr = el.style.width;
              el._cachedCssW = 0;
              el._cachedRawBodyH = 0;
            }
            cssCardW = (isCardDragging && el._cachedDragW > 0)
              ? el._cachedDragW
              : (parseFloat(el.style.width) || el._cachedCssW || (el._cachedCssW = el.offsetWidth) || 480);
          }
          const screenRight = screenLeft + cssCardW * effScale;
          const viewW = this.screenWidth || (typeof window !== 'undefined' ? window.innerWidth : 1440);
          const viewH = this.screenHeight || (typeof window !== 'undefined' ? window.innerHeight : 900);
          const targetScaleForBoost = ((this._isAudioReplayActive || this.isStudentAudioVideoOnlyMode) && typeof this._getCardCurrentStageScale === 'function')
            ? this._getCardCurrentStageScale(el)
            : effScale;
          const desiredBoost = (this.isGraphCovered && screenRight >= -40 && screenLeft <= viewW + 40 && screenTop <= viewH + 40)
            ? Math.max(0.2, Math.min(4.0, Math.round(targetScaleForBoost * 20) / 20))
            : 1.0;
          if (Math.abs((el._settledZoomBoost || 1.0) - desiredBoost) > 0.04) {
            needCardHiDpiSchedule = true;
          }
          const dockSpanPx = 42 * effScale;
          const flipLeft = (screenRight + dockSpanPx > viewW - 6) && (screenLeft >= dockSpanPx);
          if (el._probSideDockLeft !== flipLeft) {
            el._probSideDockLeft = flipLeft;
            el.classList.toggle('prob-side-dock-left', flipLeft);
          }
          if (!isGraphWidget) {
            const hdrEl = el._cachedHdrEl || (el._cachedHdrEl = el.querySelector('.problem-card-header'));
            el._cachedScreenBodyRect = rawBodyH > 2
              ? {
                x: screenLeft,
                y: screenTop,
                w: cssCardW * effScale,
                h: rawBodyH * effScale
              }
              : null;
            const dockBodyH = rawBodyH > 0 ? rawBodyH : 200;
            let dockTopPx = 0;
            if (screenTop < 0) {
              dockTopPx = Math.max(0, Math.min(Math.max(0, Math.round(dockBodyH - 64)), Math.round((4 - screenTop) / Math.max(0.2, effScale))));
            }
            if (el._probDockTopPx !== dockTopPx) {
              el._probDockTopPx = dockTopPx;
              if (hdrEl) {
                hdrEl.style.top = dockTopPx > 0 ? `${dockTopPx}px` : '';
              }
            }
          }
        } else if (el) {
          el._cachedScreenBodyRect = null;
        }
      };

      const gWidget = document.getElementById('graphCardWidget');
      if (gWidget && (!singleEl || singleEl === gWidget) && this.graphCardData && gWidget.style.display !== 'none') {
        const gx = (typeof this.graphCardBaseX === 'number') ? this.graphCardBaseX : (parseFloat(gWidget.style.left) || 560);
        const gy = (typeof this.graphCardBaseY === 'number') ? this.graphCardBaseY : (parseFloat(gWidget.style.top) || 68);
        if (isPdfBoard && !gWidget._pdfAnchor && this.graphCardPdfAnchor) {
          gWidget._pdfAnchor = this.graphCardPdfAnchor;
        }
        applyCardTransform(gWidget, gx, gy, null);
        if (gWidget._pdfAnchor) this.graphCardPdfAnchor = gWidget._pdfAnchor;
        if (!transformOnly) this.syncGraphCardRectFromWidget();
        if (singleEl === gWidget) return;
      }
      if (this.extraGraphCards && this.extraGraphCards.length > 0) {
        for (let i = 0; i < this.extraGraphCards.length; i++) {
          const c = this.extraGraphCards[i];
          if (c && c.el && (!singleEl || singleEl === c.el) && c.el.style.display !== 'none') {
            const cx = (typeof c.baseX === 'number') ? c.baseX : (parseFloat(c.el.style.left) || 560);
            const cy = (typeof c.baseY === 'number') ? c.baseY : (parseFloat(c.el.style.top) || 68);
            applyCardTransform(c.el, cx, cy, c);
            if (singleEl === c.el) return;
          }
        }
      }
      if (this.extraProblemCards && this.extraProblemCards.length > 0) {
        for (let i = 0; i < this.extraProblemCards.length; i++) {
          const c = this.extraProblemCards[i];
          if (c && c.el && (!singleEl || singleEl === c.el) && c.el.style.display !== 'none') {
            const cx = (typeof c.baseX === 'number') ? c.baseX : (parseFloat(c.el.style.left) || 72);
            const cy = (typeof c.baseY === 'number') ? c.baseY : (parseFloat(c.el.style.top) || 120);
            applyCardTransform(c.el, cx, cy, c);
            if (singleEl === c.el) return;
          }
        }
      }
      const widget = document.getElementById('problemCardWidget');
      if (!widget || (singleEl && singleEl !== widget)) {
        if (needCardHiDpiSchedule && !singleEl) {
          this._scheduleSettledCardHiDpiRefresh();
        }
        return;
      }
      if (!this.problemCardData || widget.style.display === 'none') {
        this.problemCardRect = null;
        if (!this.problemCardData) {
          widget.style.transform = '';
        }
        if (needCardHiDpiSchedule && !singleEl) {
          this._scheduleSettledCardHiDpiRefresh();
        }
        return;
      }
      const px = (typeof this.problemCardBaseX === 'number') ? this.problemCardBaseX : (parseFloat(widget.style.left) || 72);
      const py = (typeof this.problemCardBaseY === 'number') ? this.problemCardBaseY : (parseFloat(widget.style.top) || 18);
      if (isPdfBoard && !widget._pdfAnchor && this.problemCardPdfAnchor) {
        widget._pdfAnchor = this.problemCardPdfAnchor;
      }
      applyCardTransform(widget, px, py, null);
      if (widget._pdfAnchor) this.problemCardPdfAnchor = widget._pdfAnchor;
      if (!transformOnly) this.syncProblemCardRectFromWidget();
      if (needCardHiDpiSchedule && !singleEl) {
        this._scheduleSettledCardHiDpiRefresh();
      }
    }

    _scheduleSettledCardHiDpiRefresh() {
      if (this._isDeserializingSlide) return;
      const hasRefStamp = Array.isArray(this.inkStrokes) && this.inkStrokes.some(
        (st) => st && st.isProblemStamp && st.graphStamp && st.graphStamp.pdfCropRef
      );
      if (
        !this.graphCardData &&
        !this.problemCardData &&
        !hasRefStamp &&
        !(Array.isArray(this.extraGraphCards) && this.extraGraphCards.length > 0) &&
        !(Array.isArray(this.extraProblemCards) && this.extraProblemCards.length > 0)
      ) {
        return;
      }
      if (typeof this._isSmartNoteViewerOverlayOpen === 'function' && this._isSmartNoteViewerOverlayOpen()) return;
      const isReplayLike = Boolean(this._isAudioReplayActive || this.isStudentAudioVideoOnlyMode);
      const curCamSig = isReplayLike ? this._getActiveCameraMotionSignature() : '';
      if (
        this._settledCardHiDpiTimer &&
        (this.isPanning || this.isBoardPanning || this._pinchState || this._isZoomAnimating || this._isWheelZooming || this.isDraggingLassoSelection || this.isResizingLassoSelection || this.isRotatingLassoSelection || this.isLassoSelecting)
      ) {
        return;
      }
      // 60fps 리플레이 필기 루프 중 카메라가 멈춰 있을 때 타이머가 매 16ms마다 리셋되는 기아(Starvation) 원천 방지
      if (isReplayLike && this._settledCardHiDpiTimer && this._settledCardHiDpiScheduledCamSig === curCamSig) {
        return;
      }
      if (this._settledCardHiDpiTimer) {
        clearTimeout(this._settledCardHiDpiTimer);
        this._settledCardHiDpiTimer = null;
      }
      this._settledCardHiDpiScheduledCamSig = curCamSig;
      const settleDelayMs = isReplayLike ? 160 : 80;
      this._settledCardHiDpiTimer = setTimeout(() => {
        this._settledCardHiDpiTimer = null;
        if (this._isDeserializingSlide) return;
        if (typeof this._isSmartNoteViewerOverlayOpen === 'function' && this._isSmartNoteViewerOverlayOpen()) return;
        const isReplayNow = Boolean(this._isAudioReplayActive || this.isStudentAudioVideoOnlyMode);
        const isBusy = Boolean(
          this.isPanning ||
          this.isBoardPanning ||
          this._pinchState ||
          this._isZoomAnimating ||
          this._isWheelZooming ||
          this._isDraggingOrResizingAnyCard ||
          this.isDrawingInk ||
          this.isDraggingLassoSelection ||
          this.isResizingLassoSelection ||
          this.isRotatingLassoSelection ||
          this.isLassoSelecting ||
          this._lassoFlipAnim ||
          (isReplayNow && this._isReplayOrStageCameraActivelyMoving())
        );
        if (isBusy) {
          this._settledCardHiDpiScheduledCamSig = '';
          this._scheduleSettledCardHiDpiRefresh();
          return;
        }
        const isFixedStageView = (typeof this._isFixedReplayStageActive === 'function') && this._isFixedReplayStageActive();
        const clientViewW = isFixedStageView
          ? ((typeof window !== 'undefined' && window.innerWidth) || this.screenWidth || 1440)
          : (this.screenWidth || (typeof window !== 'undefined' ? window.innerWidth : 1440));
        const clientViewH = isFixedStageView
          ? ((typeof window !== 'undefined' && window.innerHeight) || this.screenHeight || 900)
          : (this.screenHeight || (typeof window !== 'undefined' ? window.innerHeight : 900));
        const updateOne = (el, onChanged) => {
          if (!el || el.style.display === 'none' || el.classList.contains('minimized')) return;
          const r = el.getBoundingClientRect();
          const inView = r.width > 4 && r.height > 4 && r.right >= -40 && r.left <= clientViewW + 40 && r.bottom >= -40 && r.top <= clientViewH + 40;
          const rawScale = (typeof this._getCardCurrentStageScale === 'function')
            ? this._getCardCurrentStageScale(el)
            : 1.0;
          const desired = (this.isGraphCovered && inView)
            ? Math.max(0.2, Math.min(4.0, Math.round(rawScale * 20) / 20))
            : 1.0;
          if (Math.abs((el._settledZoomBoost || 1.0) - desired) <= 0.03) return;
          el._settledZoomBoost = desired;
          onChanged();
        };

        const gWidget = document.getElementById('graphCardWidget');
        if (gWidget && this.graphCardData) {
          updateOne(gWidget, () => {
            this.syncGraphCardRectFromWidget();
          });
        }
        if (Array.isArray(this.extraGraphCards)) {
          this.extraGraphCards.forEach((c) => {
            if (!c || !c.el) return;
            updateOne(c.el, () => {
              this.renderPipGraphCard(c);
              const extraCvs = c.el.querySelector('.problem-card-canvas');
              if (extraCvs) extraCvs._needsSizeSync = true;
              if (c.el._cardInkStrokes && c.el._cardInkStrokes.length > 0 && typeof c.el._renderCardInkCanvas === 'function') {
                c.el._renderCardInkCanvas();
              }
            });
          });
        }
        const pWidget = document.getElementById('problemCardWidget');
        if (pWidget && this.problemCardData) {
          updateOne(pWidget, () => {
            if ((this.problemInkStrokes && this.problemInkStrokes.length > 0) || isReplayNow) {
              this.syncProblemCardRectFromWidget();
            }
          });
        }
        if (Array.isArray(this.extraProblemCards)) {
          this.extraProblemCards.forEach((c) => {
            if (!c || !c.el) return;
            updateOne(c.el, () => {
              const extraCvs = c.el.querySelector('.problem-card-canvas');
              if (extraCvs) extraCvs._needsSizeSync = true;
              if (c.el._cardInkStrokes && c.el._cardInkStrokes.length > 0 && typeof c.el._renderCardInkCanvas === 'function') {
                c.el._renderCardInkCanvas();
              }
            });
          });
        }
        this._refreshVisibleBoardPdfCropsWhenSettled(clientViewW, clientViewH);
      }, settleDelayMs);
    }

    _refreshVisibleBoardPdfCropsWhenSettled(viewW, viewH) {
      if (this.isPdfModalOpen || this._isDeserializingSlide) return;
      if (typeof this._isSmartNoteViewerOverlayOpen === 'function' && this._isSmartNoteViewerOverlayOpen()) return;
      const isReplayNow = Boolean(this._isAudioReplayActive || this.isStudentAudioVideoOnlyMode);
      if (
        this.isPanning ||
        this.isBoardPanning ||
        this._pinchState ||
        this._isZoomAnimating ||
        this._isWheelZooming ||
        this._isDraggingOrResizingAnyCard ||
        this.isDrawingInk ||
        this.isStylusDrawing ||
        this._isDrawingCardInk ||
        this.isDraggingLassoSelection ||
        this.isResizingLassoSelection ||
        this.isRotatingLassoSelection ||
        this.isLassoSelecting ||
        this._lassoFlipAnim ||
        (isReplayNow && this._isReplayOrStageCameraActivelyMoving())
      ) {
        return;
      }

      const isPdfBoard = Boolean(this.isGraphCovered && this.pdfPageBoardData);
      const bz = Math.max(0.2, Math.min(4.0, this.boardZoom || 1.0));
      this._settledProblemStampStageZoom = isPdfBoard ? (this.zoomLevel || 1.0) : bz;
      if (Array.isArray(this.inkStrokes)) {
        let spanSum = 0;
        for (let i = 0; i < this.inkStrokes.length; i++) {
          const st = this.inkStrokes[i];
          if (st && st.isProblemStamp && st.graphStamp && st.graphStamp.pdfCropRef && Array.isArray(st.points) && st.points.length >= 2) {
            spanSum += Math.abs((st.points[1].x || 0) - (st.points[0].x || 0));
          }
        }
        this._settledProblemStampSpanSum = spanSum;
      }

      const jobs = [];
      const needsResRefresh = (curNatW, curNatH, spec) => {
        if (!(curNatW > 0)) return true;
        const reqPxW = spec.pxW;
        if (
          curNatW < reqPxW &&
          (Math.max(curNatW, curNatH || 0) >= (spec.maxSideCap - 4) ||
            (curNatW * (curNatH || 0)) >= (spec.maxAreaCap * 0.95))
        ) {
          return false;
        }
        return Math.abs(reqPxW - curNatW) >= Math.max(2, Math.round(curNatW * 0.025));
      };

      const pWidget = (typeof document !== 'undefined') ? document.getElementById('problemCardWidget') : null;
      if (
        pWidget &&
        pWidget.style.display !== 'none' &&
        !pWidget.classList.contains('minimized') &&
        this.problemCardData &&
        this.problemCardData.pdfCropRef
      ) {
        const r = pWidget.getBoundingClientRect();
        const inView = r.width > 8 && r.height > 8 && r.right >= -40 && r.left <= viewW + 40 && r.bottom >= -40 && r.top <= viewH + 40;
        if (inView) {
          const pImg = document.getElementById('problemCardImg');
          const curNatW = (pImg && pImg.complete && pImg.naturalWidth) || (this.problemCardImage && this.problemCardImage.naturalWidth) || 0;
          const curNatH = (pImg && pImg.complete && pImg.naturalHeight) || (this.problemCardImage && this.problemCardImage.naturalHeight) || 0;
          const spec = this._calcCardTargetDisplayPxW(pWidget, 520);
          if (needsResRefresh(curNatW, curNatH, spec)) {
            jobs.push({ kind: 'primary', ref: this.problemCardData.pdfCropRef, spec, pData: this.problemCardData });
          }
        }
      }

      if (Array.isArray(this.extraProblemCards)) {
        for (let i = 0; i < this.extraProblemCards.length; i++) {
          const c = this.extraProblemCards[i];
          const ref = c && (c.pdfCropRef || (c.el && c.el._pdfCropRef));
          if (!c || !c.el || !ref || c.el.style.display === 'none' || c.el.classList.contains('minimized')) continue;
          const r = c.el.getBoundingClientRect();
          const inView = r.width > 8 && r.height > 8 && r.right >= -40 && r.left <= viewW + 40 && r.bottom >= -40 && r.top <= viewH + 40;
          if (!inView) continue;
          const imgEl = c.el.querySelector('.problem-card-img');
          const curNatW = (imgEl && imgEl.complete && imgEl.naturalWidth) || 0;
          const curNatH = (imgEl && imgEl.complete && imgEl.naturalHeight) || 0;
          const spec = this._calcCardTargetDisplayPxW(c.el, 480);
          if (needsResRefresh(curNatW, curNatH, spec)) {
            jobs.push({ kind: 'extra', ref, spec, card: c });
          }
        }
      }

      if (Array.isArray(this.inkStrokes)) {
        const isFixedStageStamp = (typeof this._isFixedReplayStageActive === 'function') && this._isFixedReplayStageActive();
        const cRectSt = (isFixedStageStamp && this.canvas && typeof this.canvas.getBoundingClientRect === 'function')
          ? this.canvas.getBoundingClientRect()
          : null;
        const stSw = Math.max(1, this.screenWidth || 1440);
        const stSh = Math.max(1, this.screenHeight || 900);
        const stScaleX = (cRectSt && cRectSt.width > 16)
          ? (cRectSt.width / stSw)
          : (isFixedStageStamp ? Math.max(0.25, Number(this._replayStageTotalScale) || 1.0) : 1.0);
        const stScaleY = (cRectSt && cRectSt.height > 16) ? (cRectSt.height / stSh) : stScaleX;
        const stLeft = cRectSt ? cRectSt.left : (isFixedStageStamp ? (Number(this._replayStageTranslateX) || 0) : 0);
        const stTop = cRectSt ? cRectSt.top : (isFixedStageStamp ? (Number(this._replayStageTranslateY) || 0) : 0);
        const stageVisMinX = isFixedStageStamp ? (-stLeft / stScaleX) : 0;
        const stageVisMaxX = isFixedStageStamp ? ((viewW - stLeft) / stScaleX) : (this.screenWidth || viewW);
        const stageVisMinY = isFixedStageStamp ? (-stTop / stScaleY) : 0;
        const stageVisMaxY = isFixedStageStamp ? ((viewH - stTop) / stScaleY) : (this.screenHeight || viewH);
        for (let i = 0; i < this.inkStrokes.length; i++) {
          const st = this.inkStrokes[i];
          if (!st || !st.isProblemStamp || !st.graphStamp || !st.graphStamp.pdfCropRef || !Array.isArray(st.points) || st.points.length < 2) continue;
          if (Boolean(st.onPdfBoard) !== isPdfBoard) continue;
          const p0 = isPdfBoard
            ? (typeof this.mathToScreen === 'function' ? this.mathToScreen(st.points[0].x, st.points[0].y) : null)
            : (typeof this.boardToScreen === 'function' ? this.boardToScreen(st.points[0].x, st.points[0].y) : null);
          const p1 = isPdfBoard
            ? (typeof this.mathToScreen === 'function' ? this.mathToScreen(st.points[1].x, st.points[1].y) : null)
            : (typeof this.boardToScreen === 'function' ? this.boardToScreen(st.points[1].x, st.points[1].y) : null);
          if (!p0 || !p1) continue;
          const minX = Math.min(p0.x, p1.x);
          const maxX = Math.max(p0.x, p1.x);
          const minY = Math.min(p0.y, p1.y);
          const maxY = Math.max(p0.y, p1.y);
          const sw = maxX - minX;
          const sh = maxY - minY;
          if (!(sw > 8 && sh > 8 && maxX >= stageVisMinX - 40 && minX <= stageVisMaxX + 40 && maxY >= stageVisMinY - 40 && minY <= stageVisMaxY + 40)) continue;
          const curNatW = (st._stampCache && st._stampCache.img && st._stampCache.img.complete && st._stampCache.img.naturalWidth) || 0;
          const curNatH = (st._stampCache && st._stampCache.img && st._stampCache.img.complete && st._stampCache.img.naturalHeight) || 0;
          const spec = this._calcStampTargetDisplayPxW(st);
          if (needsResRefresh(curNatW, curNatH, spec)) {
            jobs.push({ kind: 'stamp', ref: st.graphStamp.pdfCropRef, spec, stroke: st });
          }
        }
      }

      if (jobs.length === 0) return;

      const token = (this._boardCropHiResToken || 0) + 1;
      this._boardCropHiResToken = token;

      (async () => {
        let stampUpdated = false;
        let cardUpdated = false;
        for (let i = 0; i < jobs.length; i++) {
          const job = jobs[i];
          if (this._boardCropHiResToken !== token || this.isPdfModalOpen || this.isDrawingInk || this.isStylusDrawing || this._isDrawingCardInk) {
            break;
          }
          const res = await this._ensureProblemCropBlobUrlFromRef(job.ref, {
            exactDisplayPxW: job.spec.pxW,
            supersampleLowDpr: job.spec.supersampleLowDpr,
            maxSideCap: job.spec.maxSideCap,
            maxAreaCap: job.spec.maxAreaCap
          });
          if (!res || !res.blobUrl || this._boardCropHiResToken !== token) continue;

          const canSyncSlideNow = Boolean(
            !this._isAudioReplayActive &&
            !this.isStudentAudioVideoOnlyMode &&
            !this._isCapturingExportSnapshots &&
            this.isLessonPlaylistActive &&
            Array.isArray(this.lessonPlaylistSlides) &&
            this.lessonPlaylistSlides[this.lessonPlaylistIndex]
          );
          const curSlideForSync = canSyncSlideNow ? this.lessonPlaylistSlides[this.lessonPlaylistIndex] : null;

          if (job.kind === 'primary' && this.problemCardData === job.pData) {
            this.problemCardData.imgUrl = res.blobUrl;
            if (res.aspect > 0) this.problemCardAspect = res.aspect;
            const liveImg = (typeof document !== 'undefined') ? document.getElementById('problemCardImg') : null;
            if (liveImg && liveImg.src !== res.blobUrl) liveImg.src = res.blobUrl;
            if (res.img) this.problemCardImage = res.img;
            this._whiteCardRectsCacheSig = null;
            this.syncProblemCardRectFromWidget();
            cardUpdated = true;
            if (curSlideForSync && curSlideForSync.primaryProblemCard) {
              curSlideForSync.primaryProblemCard.imgSrc = res.blobUrl;
              if (res.aspect > 0) curSlideForSync.primaryProblemCard.problemCardAspect = res.aspect;
              delete curSlideForSync.viewerSnapshotDataUrl;
            }
          } else if (job.kind === 'extra' && job.card && job.card.el && job.card.el.isConnected !== false) {
            const liveImg = job.card.el.querySelector('.problem-card-img');
            if (liveImg && liveImg.src !== res.blobUrl) liveImg.src = res.blobUrl;
            job.card.el._cachedRawBodyH = 0;
            this._whiteCardRectsCacheSig = null;
            cardUpdated = true;
            if (curSlideForSync && Array.isArray(curSlideForSync.extraProblems)) {
              const cUid = job.card.cardUid || job.card.el._cardUid || '';
              const eIdx = Array.isArray(this.extraProblemCards) ? this.extraProblemCards.indexOf(job.card) : -1;
              const matchedEp = (cUid && curSlideForSync.extraProblems.find((ep) => ep && ep.cardUid === cUid))
                || (eIdx >= 0 ? curSlideForSync.extraProblems[eIdx] : null);
              if (matchedEp) {
                matchedEp.dataUrl = res.blobUrl;
                delete curSlideForSync.viewerSnapshotDataUrl;
              }
            }
          } else if (job.kind === 'stamp' && job.stroke && job.stroke.graphStamp) {
            job.stroke.graphStamp.dataUrl = res.blobUrl;
            if (job.stroke._stampCache) {
              job.stroke._stampCache.key = '';
              if (res.img) {
                job.stroke._stampCache.img = res.img;
                job.stroke._stampCache.imgUrl = res.blobUrl;
                job.stroke._stampCache.liveDrawable = null;
              }
            }
            if (canSyncSlideNow) {
              this._slideDirty = true;
            }
            stampUpdated = true;
          }
        }
        if ((stampUpdated || cardUpdated) && !this.isDrawingInk && !this.isStylusDrawing && !this._isDrawingCardInk) {
          if (stampUpdated && typeof this._invalidateInkOverview === 'function') {
            this._invalidateInkOverview();
          }
          if (stampUpdated) {
            this._inkBakeDirty = true;
            if (this._replayInkBakeMap && typeof this._replayInkBakeMap === 'object') {
              Object.keys(this._replayInkBakeMap).forEach((slot) => {
                const entry = this._replayInkBakeMap[slot];
                if (entry) entry.metaKey = '';
              });
            }
          }
          this.requestRender();
        }
      })();
    }

    // 문제 카드는 이제 전용 독립 캔버스(#problemCardCanvas)를 가진 독립 위젯으로 렌더링되므로
    // 메인 칠판 캔버스에는 그리지 않아 메인 칠판 스크롤/줌과 100% 완벽 분리!
    drawProblemCardLayer(ctx, isExport = false) {
      return;
    }
  }.prototype);
  delete _desc.constructor;
  Object.defineProperties(GraphApp.prototype, _desc);
}
