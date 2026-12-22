/**
 * Graphly Cloud Storage Vault, IndexedDB Cache, .graphly File, Lesson Playlist & Auto-Backup (app-cloud-vault.js)
 * - Physical split from app-cloud.js (0-byte logic modification)
 */
{
  const _desc = Object.getOwnPropertyDescriptors(class {
    // ============================================================================
    // 🗄️ [IndexedDB 대용량 문서·음성 강의 로컬 캐시 엔진 (localStorage 5MB 한계 돌파)]
    // ============================================================================
    _openCloudCacheDB() {
      if (this._cloudCacheDbPromise) return this._cloudCacheDbPromise;
      if (typeof indexedDB === 'undefined') return Promise.resolve(null);
      this._cloudCacheDbPromise = new Promise((resolve) => {
        try {
          const req = indexedDB.open('GraphlyCloudCacheDB', 1);
          req.onupgradeneeded = (e) => {
            const db = e.target.result;
            if (!db.objectStoreNames.contains('kv')) {
              db.createObjectStore('kv', { keyPath: 'key' });
            }
          };
          req.onsuccess = (e) => resolve(e.target.result);
          req.onerror = () => {
            this._cloudCacheDbPromise = null;
            resolve(null);
          };
        } catch (e) {
          this._cloudCacheDbPromise = null;
          resolve(null);
        }
      });
      return this._cloudCacheDbPromise;
    }

    async _idbCacheGet(key) {
      if (!key) return null;
      try {
        const db = await this._openCloudCacheDB();
        if (!db) return null;
        return await new Promise((resolve) => {
          const tx = db.transaction('kv', 'readonly');
          const req = tx.objectStore('kv').get(key);
          req.onsuccess = () => resolve(req.result ? req.result.val : null);
          req.onerror = () => resolve(null);
        });
      } catch (e) {
        return null;
      }
    }

    async _idbCacheSet(key, val, expiresAt = 0) {
      if (!key) return false;
      try {
        const db = await this._openCloudCacheDB();
        if (!db) return false;
        const now = Date.now();
        return await new Promise((resolve) => {
          const tx = db.transaction('kv', 'readwrite');
          tx.objectStore('kv').put({
            key,
            val,
            updatedAt: now,
            expiresAt: Number(expiresAt) || 0
          });
          tx.oncomplete = () => resolve(true);
          tx.onerror = () => resolve(false);
        });
      } catch (e) {
        return false;
      }
    }

    async _idbCacheDelete(key) {
      if (!key) return false;
      try {
        const db = await this._openCloudCacheDB();
        if (!db) return false;
        return await new Promise((resolve) => {
          const tx = db.transaction('kv', 'readwrite');
          tx.objectStore('kv').delete(key);
          tx.oncomplete = () => resolve(true);
          tx.onerror = () => resolve(false);
        });
      } catch (e) {
        return false;
      }
    }

    async _idbCachePurgeExpired(nowMs = Date.now(), maxEntries = 80) {
      try {
        const db = await this._openCloudCacheDB();
        if (!db) return;
        await new Promise((resolve) => {
          const tx = db.transaction('kv', 'readwrite');
          const store = tx.objectStore('kv');
          const req = store.getAll();
          req.onsuccess = () => {
            const all = Array.isArray(req.result) ? req.result : [];
            const evictable = [];
            for (let i = 0; i < all.length; i++) {
              const entry = all[i];
              if (!entry || !entry.key) continue;
              const kStr = String(entry.key);
              if (kStr.startsWith('graphly_autosave_') || kStr.startsWith('graphly_rollback_')) {
                continue;
              }
              if (entry.expiresAt && entry.expiresAt > 0 && nowMs > entry.expiresAt) {
                try { store.delete(entry.key); } catch (_) { }
              } else {
                const isPinnedDraft = (kStr === 'graphly_pre_payment_workspace_v1');
                if (!isPinnedDraft) {
                  evictable.push(entry);
                }
              }
            }
            if (evictable.length > maxEntries) {
              evictable.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
              for (let i = maxEntries; i < evictable.length; i++) {
                try { store.delete(evictable[i].key); } catch (_) { }
              }
            }
          };
          tx.oncomplete = () => resolve();
          tx.onerror = () => resolve();
        });
        if (typeof this._pruneAndSweepAutoBackupStore === 'function') {
          await this._pruneAndSweepAutoBackupStore({ nowMs }).catch(() => { });
        }
        if (typeof this._pruneCloudRollbackStore === 'function') {
          await this._pruneCloudRollbackStore(nowMs).catch(() => { });
        }
      } catch (e) { }
    }

    _getCloudRollbackRetentionMs() {
      return 14 * 24 * 60 * 60 * 1000;
    }

    async _ensureCloudRollbackIndexHydrated() {
      if (this._cloudRollbackIndexHydrated && Array.isArray(this._cloudRollbackIndexEntries)) {
        return false;
      }
      if (this._inflightRollbackIndexPromise) {
        return await this._inflightRollbackIndexPromise;
      }
      this._inflightRollbackIndexPromise = (async () => {
        let loaded = [];
        try {
          if (typeof this._idbCacheGet === 'function') {
            const raw = await this._idbCacheGet('graphly_rollback_index_v1');
            const parsed = (typeof raw === 'string') ? JSON.parse(raw) : raw;
            if (Array.isArray(parsed)) {
              const nowMs = Date.now();
              loaded = parsed.filter(ent => (
                ent &&
                typeof ent === 'object' &&
                ent.key &&
                ent.itemId &&
                (!ent.expiresAt || Number(ent.expiresAt) > nowMs)
              ));
            }
          }
        } catch (_) {
          loaded = [];
        }
        const prevLen = Array.isArray(this._cloudRollbackIndexEntries) ? this._cloudRollbackIndexEntries.length : 0;
        this._cloudRollbackIndexEntries = loaded;
        this._cloudRollbackIndexHydrated = true;
        return loaded.length !== prevLen || loaded.length > 0;
      })().finally(() => {
        this._inflightRollbackIndexPromise = null;
      });
      return await this._inflightRollbackIndexPromise;
    }

    _getCloudItemRollbackEntries(itemId) {
      if (!itemId || !this.cloudUser || !this.cloudUser.uid) return [];
      if (!Array.isArray(this._cloudRollbackIndexEntries) || !this._cloudRollbackIndexEntries.length) return [];
      const nowMs = Date.now();
      const targetId = String(itemId);
      return this._cloudRollbackIndexEntries
        .filter(ent => (
          ent &&
          String(ent.itemId) === targetId &&
          (!ent.expiresAt || Number(ent.expiresAt) > nowMs) &&
          this._isOwnedByCurrentCloudUser({ ownerUid: ent.ownerUid, ownerEmail: ent.ownerEmail })
        ))
        .sort((a, b) => (Number(b.savedAt) || 0) - (Number(a.savedAt) || 0));
    }

    async _saveCloudRollbackIndexEntries(entries) {
      const clean = Array.isArray(entries) ? entries : [];
      this._cloudRollbackIndexEntries = clean;
      this._cloudRollbackIndexHydrated = true;
      if (typeof this._idbCacheSet === 'function') {
        await this._idbCacheSet('graphly_rollback_index_v1', JSON.stringify(clean), 0).catch(() => { });
      }
    }

    async _pruneCloudRollbackStore(nowMs = Date.now()) {
      await this._ensureCloudRollbackIndexHydrated();
      const MAX_PER_ITEM = 3;
      const MAX_TOTAL_ENTRIES = 12;
      const MAX_TOTAL_COMPRESSED_CHARS = 120 * 1024 * 1024;
      const all = Array.isArray(this._cloudRollbackIndexEntries) ? [...this._cloudRollbackIndexEntries] : [];
      all.sort((a, b) => (Number(b.savedAt) || 0) - (Number(a.savedAt) || 0));

      const kept = [];
      const deleteKeys = new Set();
      const perItemCounts = new Map();
      let totalChars = 0;

      for (const ent of all) {
        if (!ent || !ent.key || !ent.itemId) continue;
        const exp = Number(ent.expiresAt) || 0;
        const cLen = Math.max(0, Number(ent.compressedLen) || 0);
        const itemCnt = perItemCounts.get(ent.itemId) || 0;
        if (
          (exp > 0 && nowMs >= exp) ||
          itemCnt >= MAX_PER_ITEM ||
          kept.length >= MAX_TOTAL_ENTRIES ||
          (kept.length > 0 && (totalChars + cLen) > MAX_TOTAL_COMPRESSED_CHARS)
        ) {
          deleteKeys.add(String(ent.key));
          continue;
        }
        perItemCounts.set(ent.itemId, itemCnt + 1);
        totalChars += cLen;
        kept.push(ent);
      }

      if (typeof this._openCloudCacheDB === 'function') {
        try {
          const db = await this._openCloudCacheDB();
          if (db) {
            const validKeySet = new Set(kept.map(e => String(e.key)));
            validKeySet.add('graphly_rollback_index_v1');
            await new Promise((resolve) => {
              const tx = db.transaction('kv', 'readwrite');
              const st = tx.objectStore('kv');
              const req = st.getAllKeys();
              req.onsuccess = () => {
                (req.result || []).forEach(k => {
                  if (typeof k === 'string' && k.startsWith('graphly_rollback_') && !validKeySet.has(k)) {
                    try { st.delete(k); } catch (_) { }
                  }
                });
              };
              tx.oncomplete = tx.onerror = () => resolve();
            });
          }
        } catch (_) { }
      } else if (deleteKeys.size > 0 && typeof this._idbCacheDelete === 'function') {
        await Promise.all(Array.from(deleteKeys).map(k => this._idbCacheDelete(k).catch(() => { })));
      }

      if (kept.length !== all.length) {
        await this._saveCloudRollbackIndexEntries(kept);
      }
    }

    async _removeCloudRollbackEntriesForItem(itemId) {
      if (!itemId) return;
      await this._ensureCloudRollbackIndexHydrated();
      const targetId = String(itemId);
      const existing = Array.isArray(this._cloudRollbackIndexEntries) ? this._cloudRollbackIndexEntries : [];
      const toRemove = existing.filter(e => e && String(e.itemId) === targetId);
      if (!toRemove.length) return;
      const remaining = existing.filter(e => e && String(e.itemId) !== targetId);
      await this._saveCloudRollbackIndexEntries(remaining);
      if (typeof this._idbCacheDelete === 'function') {
        await Promise.all(toRemove.map(e => this._idbCacheDelete(e.key).catch(() => { })));
      }
    }

    async _capturePreOverwriteRollbackSnapshot(overwriteTarget) {
      if (!overwriteTarget || !overwriteTarget.id || overwriteTarget.isRefPlaylist || !this.cloudUser || !this.cloudUser.uid) return null;
      if (typeof this._idbCacheSet !== 'function' || typeof this._idbCacheGet !== 'function') return null;
      try {
        await this._ensureCloudRollbackIndexHydrated();
        const itemId = String(overwriteTarget.id);
        const reqStamp = Number(overwriteTarget.vaultUpdatedAt || overwriteTarget.updatedAt || 0);
        let compressedStr = '';
        let snapshotMetaSource = null;

        // 1) [0초 지름길]: 로컬 IDB의 graphly_full_doc_{id}가 서버 최신 타임스탬프와 일치하고 음성 스텁이 없는 완결본이면 재압축 0초 그대로 재활용
        const localRaw = await this._idbCacheGet('graphly_full_doc_' + itemId).catch(() => null);
        if (typeof localRaw === 'string' && localRaw.length > 0) {
          try {
            const uncomp = await this._decompressJsonStringGzipBase64(localRaw);
            const parsed = typeof uncomp === 'string' ? JSON.parse(uncomp) : uncomp;
            const hasSlides = Boolean(
              parsed &&
              ((Array.isArray(parsed.playlistSlides) && parsed.playlistSlides.length > 0) || parsed.slideData)
            );
            const locStamp = Number((parsed && (parsed.vaultUpdatedAt || parsed.updatedAt)) || 0);
            const isLocalStale = (reqStamp > 0 && locStamp > 0 && reqStamp > locStamp + 1000) ||
              Boolean(overwriteTarget._isVaultLayered && overwriteTarget.vaultUpdatedAt && !(parsed && parsed.vaultUpdatedAt));
            const hasLazyAudioStub = Boolean(
              parsed && (
                (parsed._hasLazyAudio && !parsed._lazyAudioLoaded) ||
                (Array.isArray(parsed.playlistSlides) && parsed.playlistSlides.some(s => s && s.audioSyncData && s.audioSyncData._isLazyAudioStub))
              )
            );
            if (hasSlides && !isLocalStale && !hasLazyAudioStub && !parsed._vaultLayerLoadFailed) {
              compressedStr = localRaw;
              snapshotMetaSource = parsed;
            }
          } catch (_) { }
        }

        // 2) [안전 폴백]: 다른 기기에서 만든 파일을 열지 않고 덮어쓰거나 로컬 캐시가 구버전인 경우 서버 최신 원본(음성 포함)을 1회 선확보
        if (!compressedStr) {
          const stubTarget = {
            ...overwriteTarget,
            playlistSlides: null,
            slideData: null
          };
          const resolvedOld = await this._resolveChunkedItem(stubTarget, '', true);
          const hasValidSlides = Boolean(
            resolvedOld &&
            !resolvedOld._vaultLayerLoadFailed &&
            ((Array.isArray(resolvedOld.playlistSlides) && resolvedOld.playlistSlides.length > 0) || resolvedOld.slideData)
          );
          if (!hasValidSlides) return null;
          compressedStr = await this._compressJsonStringGzipBase64(this._stringifyWithDeduplicatedSnapshots(resolvedOld));
          snapshotMetaSource = resolvedOld;
        }

        if (!compressedStr || typeof compressedStr !== 'string') return null;

        const slideCount = (snapshotMetaSource && Array.isArray(snapshotMetaSource.playlistSlides) && snapshotMetaSource.playlistSlides.length > 0)
          ? snapshotMetaSource.playlistSlides.length
          : Math.max(1, Number((snapshotMetaSource && snapshotMetaSource.slideCount) || overwriteTarget.slideCount) || 1);
        const sourceVaultStamp = Number(
          (snapshotMetaSource && (snapshotMetaSource.vaultUpdatedAt || snapshotMetaSource.updatedAt)) || reqStamp || 0
        );
        const existingForItem = this._getCloudItemRollbackEntries(itemId);
        if (
          existingForItem.length > 0 &&
          sourceVaultStamp > 0 &&
          Number(existingForItem[0].vaultUpdatedAt) === sourceVaultStamp &&
          Number(existingForItem[0].compressedLen) === compressedStr.length
        ) {
          return existingForItem[0];
        }

        const nowMs = Date.now();
        const expiresAt = nowMs + this._getCloudRollbackRetentionMs();
        const rbKey = `graphly_rollback_v1_${itemId}_${nowMs}_${Math.random().toString(36).slice(2, 6)}`;
        const entry = {
          key: rbKey,
          itemId,
          ownerUid: String(this.cloudUser.uid),
          ownerEmail: String(this.cloudUser.email || ''),
          title: String((snapshotMetaSource && snapshotMetaSource.title) || overwriteTarget.title || '수업 노트').trim(),
          folder: String((snapshotMetaSource && snapshotMetaSource.folder) || overwriteTarget.folder || '').trim(),
          tags: String((snapshotMetaSource && snapshotMetaSource.tags) || overwriteTarget.tags || '').trim(),
          slideCount,
          byteSize: Math.max(0, Number(overwriteTarget.byteSize || (snapshotMetaSource && snapshotMetaSource.byteSize)) || compressedStr.length),
          vaultUpdatedAt: sourceVaultStamp,
          compressedLen: compressedStr.length,
          savedAt: nowMs,
          expiresAt
        };

        await this._idbCacheSet(rbKey, compressedStr, expiresAt);
        const nextList = [entry, ...(Array.isArray(this._cloudRollbackIndexEntries) ? this._cloudRollbackIndexEntries : [])];
        await this._saveCloudRollbackIndexEntries(nextList);
        await this._pruneCloudRollbackStore(nowMs);
        return entry;
      } catch (_) {
        return null;
      }
    }

    async restoreCloudItemFromRollbackEntry(entry, mode = 'cloud') {
      if (!entry || !entry.key || typeof this._idbCacheGet !== 'function') return false;
      const rawComp = await this._idbCacheGet(entry.key).catch(() => null);
      if (!rawComp) {
        this.showToast('⚠️ 해당 로컬 백업 버전이 만료되었거나 찾을 수 없습니다.', { important: true });
        await this._pruneCloudRollbackStore(Date.now()).catch(() => { });
        this.renderMyLibraryList();
        return false;
      }
      let restoredObj = null;
      try {
        const uncomp = typeof rawComp === 'string'
          ? await this._decompressJsonStringGzipBase64(rawComp)
          : JSON.stringify(rawComp);
        const parsed = typeof uncomp === 'string' ? JSON.parse(uncomp) : uncomp;
        restoredObj = this._restoreDeduplicatedSlideSnapshots(parsed);
      } catch (_) {
        restoredObj = null;
      }
      const slides = (restoredObj && Array.isArray(restoredObj.playlistSlides) && restoredObj.playlistSlides.length > 0)
        ? JSON.parse(JSON.stringify(restoredObj.playlistSlides))
        : ((restoredObj && restoredObj.slideData) ? [JSON.parse(JSON.stringify(restoredObj.slideData))] : []);
      if (!slides.length) {
        this.showToast('⚠️ 백업 슬라이드 데이터를 복원하지 못했습니다.', { important: true });
        return false;
      }

      if (mode === 'download') {
        await this._runWithBatchPinnedPdfSafe(async () => {
          if (typeof this._pinSlidePdfDocUidsToBatchSet === 'function') {
            this._pinSlidePdfDocUidsToBatchSet(slides);
          }
          const dlTitle = `${entry.title || restoredObj.title || 'Graphly_Note'}_이전버전`;
          const fullFilter = { includeProblem: true, includeGraph: true, includeInk: true, includeAudio: true };
          await this.exportGraphlyDeckFile(dlTitle, restoredObj.tags || '#노트', slides, fullFilter);
        });
        return true;
      }

      if (!this.cloudUser || !this.cloudUser.uid) {
        this.promptCloudLoginForLibrary('🔒 클라우드로 이전 버전을 복원하려면 먼저 로그인해 주세요.');
        return false;
      }

      return await this._runWithBatchPinnedPdfSafe(async () => {
        if (typeof this._pinSlidePdfDocUidsToBatchSet === 'function') {
          this._pinSlidePdfDocUidsToBatchSet(slides);
        }
        await this._awaitPendingLibrarySyncBeforeWrite();
        const liveTarget = (this.myLibraryCache || []).find(x => x && x.id === entry.itemId) || null;
        const destFolder = liveTarget
          ? String((this._isCloudItemTrashed(liveTarget) ? (liveTarget.originalFolder || '') : liveTarget.folder) || '').trim()
          : String(entry.folder || '').trim();
        let finalTitle = String((liveTarget && liveTarget.title) || entry.title || restoredObj.title || '수업 노트').trim() || '수업 노트';
        if (!liveTarget && this._findDuplicateCloudItem(finalTitle, destFolder, entry.itemId)) {
          finalTitle = this._getNextAvailableCloudTitle(finalTitle, destFolder, entry.itemId);
        }
        const isDeck = slides.length > 1 || Boolean(restoredObj.isPlaylist);
        const summaryText = restoredObj.summary || (isDeck
          ? `📚 ${slides.length}문항 통째 수업 · ${this._buildSlideSummaryBadge(slides[0])}`
          : this._buildSlideSummaryBadge(slides[0]));

        const itemObj = {
          id: liveTarget ? liveTarget.id : String(entry.itemId),
          title: finalTitle,
          tags: (liveTarget && liveTarget.tags) || restoredObj.tags || entry.tags || (isDeck ? '#통째수업' : '#수학그래프'),
          folder: destFolder,
          summary: summaryText,
          isPlaylist: isDeck,
          slideCount: slides.length,
          playlistSlides: slides,
          ownerUid: this.cloudUser.uid,
          ownerEmail: this.cloudUser.email || '',
          authProvider: this.cloudUser.authProvider || 'email',
          authorName: this.cloudUser.displayName || '내 보관함',
          createdAt: (liveTarget && liveTarget.createdAt) || restoredObj.createdAt || Date.now(),
          slideData: null
        };

        const saveRes = await this._saveLibraryItemWithVaultOrFallback(itemObj, liveTarget, null, false, '이전 버전 복원');
        if (!saveRes || !saveRes.ok) {
          if (!saveRes || saveRes.reason !== 'QUOTA_EXCEEDED') {
            this.showToast('⚠️ 클라우드 서버 복원에 실패했습니다. 네트워크 상태를 확인해 주세요.', { important: true });
          }
          return false;
        }
        const savedManifest = saveRes.manifestItem || itemObj;
        delete savedManifest.deletedAt;
        delete savedManifest.originalFolder;
        if (entry.key && (!saveRes.rollbackEntry || saveRes.rollbackEntry.key !== entry.key)) {
          const keptRb = (Array.isArray(this._cloudRollbackIndexEntries) ? this._cloudRollbackIndexEntries : [])
            .filter(e => e && e.key !== entry.key);
          await this._saveCloudRollbackIndexEntries(keptRb);
          if (typeof this._idbCacheDelete === 'function') {
            await this._idbCacheDelete(entry.key).catch(() => { });
          }
        }
        if (destFolder) {
          const regFolder = this._ensureCloudFolderPathRegistered(destFolder, true);
          if (regFolder) savedManifest.folder = regFolder;
        }
        this.myLibraryCache = (this.myLibraryCache || []).filter(x => x && x.id !== savedManifest.id);
        this.myLibraryCache.unshift(savedManifest);
        this._saveMyLibraryCacheForCurrentUser();
        this._setCloudInlineUndoBanner(null);
        this._flashSavedLibraryItemRow(savedManifest.id, 1800);
        this.syncExportCloudFolderSelect();
        this.renderMyLibraryList();

        // 현재 칠판에 바로 그 파일이 열려 있었다면 칠판 화면도 함께 복원할지 확인하여 작업 불일치 방지
        if (this._activeLoadedCloudLibraryMeta && this._activeLoadedCloudLibraryMeta.id === savedManifest.id) {
          const loadNow = await this.promptCloudConfirmDialog({
            title: '클라우드 이전 버전 복원 완료',
            descHtml: `<strong>"${this._escapeHtmlStr(savedManifest.title)}"</strong> 파일이 선택한 이전 버전으로 클라우드에 복원되었습니다.<br>현재 열려 있는 칠판 화면도 이 버전으로 바로 교체할까요?`,
            confirmLabel: '칠판에도 불러오기',
            cancelLabel: '보관함만 복원 유지',
            isDanger: false
          });
          if (loadNow) {
            await this.loadCloudItemToWorkspace(savedManifest, false);
          }
        }
        return true;
      });
    }

    openCloudItemRollbackModal(item) {
      if (!item || !item.id || typeof document === 'undefined' || !document.body) return;
      const entries = this._getCloudItemRollbackEntries(item.id);
      if (!entries.length) {
        this.showToast('⚠️ 이 기기에 보관된 이전 덮어쓰기 버전이 없습니다.', { important: true });
        return;
      }
      this._dismissExistingCloudDupResolveModal();
      const esc = (s) => this._escapeHtmlStr(String(s || ''));
      const fmtTime = (ms) => {
        const d = new Date(Number(ms) || Date.now());
        const pad = (n) => String(n).padStart(2, '0');
        return `${d.getMonth() + 1}/${d.getDate()} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
      };

      const rowsHtml = entries.map((ent, idx) => {
        const verBadge = idx === 0 ? '직전 버전' : `${idx + 1}번째 이전`;
        const sizeLabel = (Number(ent.byteSize) > 0 && typeof this.formatBytesHuman === 'function')
          ? this.formatBytesHuman(ent.byteSize)
          : '';
        const metaLine = `${fmtTime(ent.savedAt)} · ${Math.max(1, Number(ent.slideCount) || 1)}문항${sizeLabel ? ` · ${sizeLabel}` : ''}`;
        return `
          <div class="cloud-rollback-slot-row">
            <div class="cloud-rollback-slot-info">
              <div class="cloud-rollback-slot-top">
                <span class="cloud-rollback-ver-pill${idx === 0 ? ' is-latest' : ''}">${verBadge}</span>
                <span class="cloud-rollback-slot-title">${esc(ent.title || item.title || '수업 노트')}</span>
              </div>
              <div class="cloud-rollback-slot-meta">${esc(metaLine)}</div>
            </div>
            <div class="cloud-rollback-slot-btns">
              <button type="button" class="cloud-rollback-act-btn is-primary" data-rb-idx="${idx}" data-rb-mode="cloud">복원</button>
              <button type="button" class="cloud-rollback-act-btn" data-rb-idx="${idx}" data-rb-mode="download" title=".graphly 파일로 내 기기에 내려받기">파일 저장</button>
            </div>
          </div>
        `;
      }).join('');

      const backdrop = document.createElement('div');
      backdrop.id = 'modalCloudDupResolve';
      backdrop.className = 'cloud-dup-modal-backdrop';
      backdrop.setAttribute('data-modal-kind', 'cloud-item-rollback');
      backdrop.innerHTML = `
        <div class="cloud-dup-modal-card cloud-rollback-modal-card" role="dialog" aria-modal="true">
          <div class="cloud-dup-modal-title">
            ${this._getCloudVaultIconSvg('historyRollback')}
            <span>이전 버전 복원 (이 기기 자동 백업)</span>
          </div>
          <div class="cloud-dup-modal-desc">
            <strong>"${esc(item.title || '수업 노트')}"</strong> 덮어쓰기 직전에 이 기기에 자동 보관된 원본입니다.<br>
            <span style="font-size:11.8px;color:#64748b;">복원 시 기존 공유 링크와 인쇄된 영구 QR 주소는 그대로 유지됩니다. (최근 3개 · 14일 보관)</span>
          </div>
          <div class="cloud-rollback-slot-list">
            ${rowsHtml}
          </div>
          <div class="cloud-dup-modal-footer">
            <span></span>
            <button type="button" class="cloud-dup-cancel-btn" data-rb-close="1">닫기</button>
          </div>
        </div>
      `;

      let settled = false;
      const closeDialog = () => {
        if (settled) return;
        settled = true;
        window.removeEventListener('keydown', onKeyDown, true);
        if (backdrop.parentNode) backdrop.parentNode.removeChild(backdrop);
      };
      backdrop._forceCancelModal = () => closeDialog();
      const onKeyDown = (e) => {
        if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          if (typeof e.stopImmediatePropagation === 'function') {
            e.stopImmediatePropagation();
          }
          closeDialog();
        }
      };
      window.addEventListener('keydown', onKeyDown, true);
      backdrop.addEventListener('click', (e) => {
        if (e.target === backdrop) closeDialog();
      });
      const btnClose = backdrop.querySelector('[data-rb-close]');
      if (btnClose) btnClose.onclick = () => closeDialog();

      backdrop.querySelectorAll('[data-rb-idx]').forEach(btn => {
        btn.onclick = async (e) => {
          e.stopPropagation();
          const idx = parseInt(btn.getAttribute('data-rb-idx'), 10);
          const mode = btn.getAttribute('data-rb-mode') || 'cloud';
          const targetEntry = entries[idx];
          if (!targetEntry) return;
          btn.disabled = true;
          const prevTxt = btn.textContent;
          btn.textContent = mode === 'download' ? '추출 중...' : '복원 중...';
          try {
            const ok = await this.restoreCloudItemFromRollbackEntry(targetEntry, mode);
            if (ok && mode === 'cloud') {
              closeDialog();
            } else {
              btn.disabled = false;
              btn.textContent = prevTxt;
            }
          } catch (_) {
            btn.disabled = false;
            btn.textContent = prevTxt;
          }
        };
      });

      document.body.appendChild(backdrop);
    }

    // 현재 로그인 계정의 클라우드 보관함 총 사용 용량(바이트) 계산 (요금제 용량 가드 연동용)
    getUserCloudLibraryTotalBytes() {
      if (!Array.isArray(this.myLibraryCache)) return 0;
      let total = 0;
      for (let i = 0; i < this.myLibraryCache.length; i++) {
        const it = this.myLibraryCache[i];
        if (!it || !this._isOwnedByCurrentCloudUser(it) || it.isRefPlaylist) continue;
        const sz = Number(it.byteSize) || Number(it.rawByteSize) || 0;
        total += Math.max(0, sz);
      }
      return total;
    }

    // 요금제별 클라우드 용량 한도(Free 100MB / Pro 5GB / Premium 20GB) 및 단일 노트 용량 상한(150MB) 사전 점검
    checkCanUploadBytesToCloud(newBytes, replacingBytes = 0, contextLabel = '클라우드 저장', maxSingleEntryBytes = null) {
      const cfg = typeof this.getSubscriptionQuotaConfig === 'function' ? this.getSubscriptionQuotaConfig() : null;
      const maxSingleBytes = (cfg && Number(cfg.maxSingleSharePayloadBytes) > 0)
        ? Number(cfg.maxSingleSharePayloadBytes)
        : (150 * 1024 * 1024);
      const quota = typeof this.getCurrentTierQuota === 'function'
        ? this.getCurrentTierQuota()
        : { tier: 'free', tierLabel: '무료', maxCloudBytes: 100 * 1024 * 1024, maxCloudLabel: '100 MB' };
      const usedBytes = Math.max(0, this.getUserCloudLibraryTotalBytes() - Math.max(0, Number(replacingBytes) || 0));
      const addBytes = Math.max(0, Number(newBytes) || 0);
      const singleCheckBytes = (typeof maxSingleEntryBytes === 'number' && maxSingleEntryBytes >= 0)
        ? Math.max(0, maxSingleEntryBytes)
        : addBytes;
      if (singleCheckBytes > maxSingleBytes) {
        const limStr = typeof this.formatBytesHuman === 'function' ? this.formatBytesHuman(maxSingleBytes) : '150 MB';
        if (typeof this.showImportantAlertModal === 'function') {
          this.showImportantAlertModal({
            title: `${contextLabel} 용량 초과`,
            descHtml: `단일 수업 노트 최대 용량(<b>${limStr}</b>)을 초과했습니다.<br>쾌적한 열람과 저장을 위해 단원별로 나누어 저장해 주세요.`,
            isDanger: true
          });
        } else {
          this.showToast(`⚠️ ${contextLabel} 불가: 단일 수업 노트 권장 최대 용량(${limStr})을 초과했습니다. 쾌적한 열람을 위해 단원별로 나누어 저장해 주세요.`);
        }
        return false;
      }
      const projectedBytes = usedBytes + addBytes;
      if (projectedBytes > quota.maxCloudBytes) {
        const trashSummary = typeof this.getUserCloudTrashSummary === 'function'
          ? this.getUserCloudTrashSummary()
          : { count: 0, bytes: 0, items: [] };
        if (trashSummary.count > 0 && trashSummary.bytes > 0 && typeof this.promptCloudConfirmDialog === 'function') {
          const trashStr = typeof this.formatBytesHuman === 'function' ? this.formatBytesHuman(trashSummary.bytes) : `${trashSummary.bytes} B`;
          const usedStr = typeof this.formatBytesHuman === 'function' ? this.formatBytesHuman(usedBytes) : `${usedBytes} B`;
          const canFitAfterEmpty = (Math.max(0, usedBytes - trashSummary.bytes) + addBytes) <= quota.maxCloudBytes;
          const subGuideHtml = canFitAfterEmpty
            ? '지금 휴지통을 비우면 <strong>즉시 용량이 확보되어 바로 저장</strong>할 수 있습니다.'
            : `휴지통을 비워 <strong>${trashStr}</strong>를 먼저 확보하거나 요금제를 확장해 주세요.`;
          this.promptCloudConfirmDialog({
            title: `${contextLabel} 용량 부족 (휴지통 정리 가능)`,
            descHtml: `현재 사용량(<strong>${usedStr} / ${quota.maxCloudLabel}</strong>) 중 <strong>휴지통에 ${trashStr} (${trashSummary.count}개 파일)</strong>가 보관되어 용량을 차지하고 있습니다.<br>${subGuideHtml}`,
            confirmLabel: `휴지통 비우기 (${trashStr} 확보)`,
            cancelLabel: (!canFitAfterEmpty && quota.tier !== 'premium') ? '요금제 확장 보기' : '닫기',
            isDanger: false
          }).then(async (wantEmptyTrash) => {
            if (wantEmptyTrash) {
              const emptied = await this.emptyCloudTrashWithConfirm({ skipConfirm: true });
              if (emptied) {
                if (!canFitAfterEmpty && quota.tier !== 'premium' && typeof this.openProPricingModal === 'function') {
                  this.showToast(`⚠️ 휴지통(${trashStr})을 비웠으나 추가 저장 공간이 더 필요합니다.`, { important: true });
                  this.openProPricingModal(quota.tier === 'pro' ? 'premium' : 'pro');
                } else {
                  this.showToast(`🛡️ 휴지통을 비워 ${trashStr}를 확보했습니다! 다시 [저장]을 눌러 주세요.`, { important: true, durationMs: 3600 });
                }
              }
            } else if (!canFitAfterEmpty && quota.tier !== 'premium' && typeof this.openProPricingModal === 'function') {
              this.openProPricingModal(quota.tier === 'pro' ? 'premium' : 'pro');
            }
          }).catch(() => { });
          return false;
        }
        if (quota.tier === 'premium') {
          if (typeof this.showImportantAlertModal === 'function') {
            this.showImportantAlertModal({
              title: `${contextLabel} 용량 한도 도달`,
              descHtml: `Premium 클라우드 보관함 용량 한도(<b>${quota.maxCloudLabel}</b>)가 가득 찼습니다.<br>불필요한 파일을 정리한 뒤 다시 저장해 주세요.`,
              isDanger: true
            });
          } else {
            this.showToast(`⚠️ ${contextLabel} 불가: Premium 클라우드 용량 한도(${quota.maxCloudLabel})가 가득 찼습니다. 불필요한 파일을 정리해 주세요.`);
          }
        } else {
          const usedStr = typeof this.formatBytesHuman === 'function' ? this.formatBytesHuman(usedBytes) : `${usedBytes} B`;
          const addStr = typeof this.formatBytesHuman === 'function' ? this.formatBytesHuman(addBytes) : `${addBytes} B`;
          this.showToast(`⚠️ ${contextLabel} 불가: ${quota.tierLabel} 플랜 용량 한도(${quota.maxCloudLabel})를 초과합니다. (현재 ${usedStr} + 추가 ${addStr})`);
          if (typeof this.openProPricingModal === 'function') {
            this.openProPricingModal(quota.tier === 'pro' ? 'premium' : 'pro');
          }
        }
        return false;
      }
      return true;
    }

    // 이용권 만료로 현재 등급 용량 한도(무료 100MB / Pro 5GB)를 초과한 경우: 내 기기 다운로드·삭제만 허용하고 열기·공유 잠금
    isCloudLibraryOverQuotaLocked(showNotice = true) {
      if (!this.cloudUser || !this.cloudUser.uid) return false;
      const uid = String(this.cloudUser.uid);
      const quota = typeof this.getCurrentTierQuota === 'function'
        ? this.getCurrentTierQuota()
        : { tier: 'free', tierLabel: '무료', maxCloudBytes: 100 * 1024 * 1024, maxCloudLabel: '100 MB' };
      if (quota.tier === 'premium') return false;
      const maxBytes = Math.max(1, Number(quota.maxCloudBytes) || (100 * 1024 * 1024));
      const usedBytes = this.getUserCloudLibraryTotalBytes();
      if (usedBytes <= maxBytes) return false;

      // 새 기기 최초 로그인 직후 원격 이용권 상태 조회가 아직 진행 중인 수백 ms 구간에는 오인 모달 차단
      const hasLocalSubCache = Boolean(typeof this._readStoredSubStateForUid === 'function' && this._readStoredSubStateForUid(uid));
      if (!hasLocalSubCache && this._subSyncedOnceUid !== uid) {
        if (this._syncingSubUid === uid) {
          if (showNotice) {
            this.showToast('⏳ 이용권 정보를 확인하고 있습니다. 잠시 후 다시 시도해 주세요.');
          }
          return true;
        }
        if (this._fbAuth && this._fbAuth.currentUser && typeof this.syncUserProSubscriptionFromCloud === 'function') {
          this.syncUserProSubscriptionFromCloud();
          if (showNotice) {
            this.showToast('⏳ 이용권 정보를 확인하고 있습니다. 잠시 후 다시 시도해 주세요.');
          }
          return true;
        }
      }

      if (showNotice) {
        const cfg = typeof this.getSubscriptionQuotaConfig === 'function' ? this.getSubscriptionQuotaConfig() : null;
        const retentionDays = (cfg && Number(cfg.overQuotaRetentionDays) > 0) ? Number(cfg.overQuotaRetentionDays) : 60;
        const usedStr = typeof this.formatBytesHuman === 'function' ? this.formatBytesHuman(usedBytes) : `${usedBytes} B`;
        const cleanPlanName = quota.tier === 'pro' ? 'Pro' : '무료';
        const trashSummary = typeof this.getUserCloudTrashSummary === 'function'
          ? this.getUserCloudTrashSummary()
          : { count: 0, bytes: 0, items: [] };
        if (trashSummary.count > 0 && trashSummary.bytes > 0 && typeof this.promptCloudConfirmDialog === 'function') {
          const trashStr = typeof this.formatBytesHuman === 'function' ? this.formatBytesHuman(trashSummary.bytes) : `${trashSummary.bytes} B`;
          const unlocksAfterEmpty = Math.max(0, usedBytes - trashSummary.bytes) <= maxBytes;
          this.promptCloudConfirmDialog({
            title: '클라우드 용량 한도 초과 (휴지통 정리 가능)',
            descHtml: `현재 보관함 사용량(<strong>${usedStr} / ${quota.maxCloudLabel}</strong>) 중 <strong>휴지통에 ${trashStr} (${trashSummary.count}개)</strong>가 포함되어 있습니다.<br>${unlocksAfterEmpty ? '지금 휴지통을 비우면 한도 이하로 줄어들어 <strong>열기 및 공유 잠금이 즉시 해제</strong>됩니다.' : '휴지통을 먼저 비워 용량을 줄이거나 이용권을 연장해 주세요.'}`,
            confirmLabel: `휴지통 비우기 (${trashStr} 확보)`,
            cancelLabel: '이용권 연장 보기',
            isDanger: false
          }).then(async (wantEmpty) => {
            if (wantEmpty) {
              await this.emptyCloudTrashWithConfirm({ skipConfirm: true });
            } else if (typeof this.openProPricingModal === 'function') {
              this.openProPricingModal(quota.tier === 'pro' ? 'premium' : 'pro');
            }
          }).catch(() => { });
          return true;
        }
        if (typeof this.promptCloudConfirmDialog === 'function') {
          this.promptCloudConfirmDialog({
            title: '클라우드 용량 한도 초과',
            descHtml: `현재 보관함 사용량(<strong>${usedStr}</strong>)이 ${cleanPlanName} 플랜 한도(<strong>${quota.maxCloudLabel}</strong>)를 초과하여 열기 및 공유가 제한됩니다.<br>체크박스 선택 후 <strong>내 기기로 다운로드</strong>하거나 불필요한 파일을 정리해 주세요.<br><span style="display:inline-block;margin-top:5px;font-size:12px;color:#dc2626;">이용권 만료 ${retentionDays}일 경과 시 한도 초과 파일은 오래된 순으로 자동 삭제됩니다.</span>`,
            confirmLabel: '이용권 연장',
            cancelLabel: '닫기',
            isDanger: false
          }).then((wantUpgrade) => {
            if (wantUpgrade && typeof this.openProPricingModal === 'function') {
              this.openProPricingModal(quota.tier === 'pro' ? 'premium' : 'pro');
            }
          }).catch(() => { });
        } else if (typeof this.openProPricingModal === 'function') {
          this.openProPricingModal(quota.tier === 'pro' ? 'premium' : 'pro');
        }
      }
      return true;
    }

    // Firestore 단일 문서 직접 쓰기 헬퍼 (PATCH 원자적 Upsert 단독 사용 — 불필요 POST 409 에러 둔갑 제거 & 401/403 토큰 강제 갱신 1회 재시도)
    async _firestoreRestWriteSingleDoc(collectionName, docId, jsonStr, options = null) {
      if (typeof window !== 'undefined' && window.location && !/^https?:$/i.test(window.location.protocol)) {
        return docId;
      }
      const effOwnerUid = (options && options.ownerUid)
        ? String(options.ownerUid)
        : ((this.cloudUser && this.cloudUser.uid) ? this.cloudUser.uid : 'anonymous');
      let jsonPayloadField;
      if (options && typeof options.bytesBase64 === 'string' && options.bytesBase64.length > 0) {
        jsonPayloadField = { bytesValue: options.bytesBase64 };
      } else if (options && options.bytesPayload instanceof Uint8Array && options.bytesPayload.byteLength > 0) {
        jsonPayloadField = { bytesValue: this._cloudBytesToBase64(options.bytesPayload) };
      } else {
        jsonPayloadField = { stringValue: String(jsonStr == null ? '' : jsonStr) };
      }
      const fields = {
        jsonPayload: jsonPayloadField,
        createdAt: { integerValue: String(Date.now()) },
        ownerUid: { stringValue: effOwnerUid }
      };
      if (options && options.expireAtMs && Number(options.expireAtMs) > 0) {
        fields.expireAt = { timestampValue: new Date(Number(options.expireAtMs)).toISOString() };
      }
      if (options && options.isPermanentShare === true) {
        fields.isPermanentShare = { booleanValue: true };
      }
      if (options && typeof options.premiumActiveUntilMs === 'number' && options.premiumActiveUntilMs > 0) {
        fields.premiumActiveUntil = { integerValue: String(Math.round(options.premiumActiveUntilMs)) };
      }
      if (options && options.shareTier) {
        fields.shareTier = { stringValue: String(options.shareTier) };
      }
      const body = { fields };
      const requireAuth = Boolean(this.cloudUser && this.cloudUser.uid) || collectionName !== 'shared_workspaces';
      let reqHeaders = await this._buildFirestoreRestHeaders(true, requireAuth);
      const patchUrl = `https://firestore.googleapis.com/v1/projects/${this._firebaseProjectId}/databases/(default)/documents/${collectionName}/${encodeURIComponent(docId)}`;
      const bodyStr = JSON.stringify(body);
      const useKeepalive = (collectionName === 'user_preferences' || collectionName === 'user_custom_graphs') && bodyStr.length < 60000;
      const isTransientStatus = (st) => st === 408 || st === 409 || st === 429 || (st >= 500 && st <= 599);
      const retryBackoffMs = [0, 300, 750, 1500];
      let didForceTokenRefresh = false;
      let lastWriteErr = null;

      for (let attempt = 0; attempt < retryBackoffMs.length; attempt++) {
        if (attempt > 0) {
          const jitter = Math.floor(Math.random() * 90);
          await new Promise(r => setTimeout(r, retryBackoffMs[attempt] + jitter));
        }
        try {
          let res = await fetch(patchUrl, {
            method: 'PATCH',
            headers: reqHeaders,
            keepalive: useKeepalive,
            body: bodyStr
          });
          if (requireAuth && (res.status === 401 || res.status === 403) && !didForceTokenRefresh && this.cloudUser && this.cloudUser.uid) {
            didForceTokenRefresh = true;
            reqHeaders = await this._buildFirestoreRestHeaders(true, true, true);
            if (reqHeaders.Authorization || collectionName === 'shared_workspaces') {
              res = await fetch(patchUrl, {
                method: 'PATCH',
                headers: reqHeaders,
                keepalive: useKeepalive,
                body: bodyStr
              });
            }
          }
          if (res.ok) return docId;

          let fsStatus = '';
          let fsMessage = '';
          try {
            const errJson = await res.json();
            if (errJson && errJson.error) {
              fsStatus = String(errJson.error.status || '');
              fsMessage = String(errJson.error.message || '').slice(0, 180);
            }
          } catch (_) { }

          const httpErr = new Error(`FIRESTORE_WRITE_FAILED_${res.status || 'ERR'}`);
          httpErr.httpStatus = Number(res.status) || 0;
          httpErr.firestoreStatus = fsStatus;
          httpErr.firestoreMessage = fsMessage;
          lastWriteErr = httpErr;

          if (isTransientStatus(res.status) && attempt < retryBackoffMs.length - 1) {
            continue;
          }
          throw httpErr;
        } catch (err) {
          lastWriteErr = err;
          if (err && typeof err.message === 'string' && err.message.startsWith('FIRESTORE_WRITE_FAILED_') && !/408|409|429|5\d\d/.test(err.message)) {
            throw err;
          }
          if (attempt >= retryBackoffMs.length - 1) {
            const netErr = lastWriteErr || new Error('FIRESTORE_WRITE_FAILED_NET');
            if (!netErr.httpStatus && !(typeof netErr.message === 'string' && netErr.message.startsWith('FIRESTORE_WRITE_FAILED_'))) {
              netErr.isNetworkError = true;
            }
            throw netErr;
          }
        }
      }
      throw lastWriteErr || new Error('FIRESTORE_WRITE_FAILED_ERR');
    }

    _buildCloudSaveFailureModalDesc(err) {
      const isOffline = (typeof navigator !== 'undefined' && navigator.onLine === false);
      const status = Number(err && err.httpStatus) || (() => {
        const m = String((err && err.message) || '').match(/FIRESTORE_WRITE_FAILED_(\d{3})/);
        return m ? Number(m[1]) : 0;
      })();
      const fsStatus = String((err && err.firestoreStatus) || '').trim();
      const isNetErr = Boolean(
        isOffline ||
        (err && err.isNetworkError) ||
        status === 408 ||
        /FIRESTORE_WRITE_FAILED_NET|Failed to fetch|NetworkError|Load failed/i.test(String((err && err.message) || err || ''))
      );

      if (isNetErr) {
        return '인터넷 연결이 끊어졌거나 네트워크 응답이 지연되어 클라우드 서버 저장에 실패했습니다.<br>작업 내용은 현재 화면에 안전하게 보존되어 있으니 연결 확인 후 다시 저장해 주세요.';
      }
      if (status === 401 || fsStatus === 'UNAUTHENTICATED') {
        return '로그인 인증 세션이 만료되어 클라우드 서버 저장에 실패했습니다. <span style="opacity:0.75;">(오류 코드: 401)</span><br>현재 작업 내용을 먼저 <strong>내보내기 › 파일 저장 (.graphly)</strong>으로 백업한 뒤 다시 로그인해 주세요.';
      }
      if (status === 403 || fsStatus === 'PERMISSION_DENIED') {
        return '클라우드 서버 권한 검증에서 저장 요청이 거절되었습니다. <span style="opacity:0.75;">(오류 코드: 403)</span><br>계정 로그인 상태(이메일 인증 완료 여부)를 확인한 뒤 다시 저장해 주세요. 작업 내용은 현재 화면에 보존되어 있습니다.';
      }
      const codeBadge = status > 0
        ? `${status}${fsStatus ? ' · ' + this._escapeHtmlStr(fsStatus) : ''}`
        : (fsStatus ? this._escapeHtmlStr(fsStatus) : ' 응답 지연');
      return `클라우드 서버 일시 오류로 저장에 실패했습니다. <span style="opacity:0.75;">(오류 코드: ${codeBadge})</span><br>작업 내용은 현재 화면에 안전하게 보존되어 있으니 잠시 후 다시 저장해 주세요.`;
    }

    _flashSavedLibraryItemRow(itemId, durationMs = 1600) {
      if (!itemId) return;
      this._lastSavedLibraryItemFlash = {
        id: String(itemId),
        until: Date.now() + Math.max(400, Number(durationMs) || 1600)
      };
      if (this._lastSavedRowFlashTimer) {
        clearTimeout(this._lastSavedRowFlashTimer);
        this._lastSavedRowFlashTimer = null;
      }
      this._lastSavedRowFlashTimer = setTimeout(() => {
        this._lastSavedRowFlashTimer = null;
        if (this._lastSavedLibraryItemFlash && Date.now() >= this._lastSavedLibraryItemFlash.until) {
          this._lastSavedLibraryItemFlash = null;
        }
        const listEl = document.getElementById('myLibraryList');
        if (listEl) {
          listEl.querySelectorAll('.win-explorer-row.is-just-saved-row').forEach((el) => {
            el.classList.remove('is-just-saved-row');
          });
        }
      }, Math.max(420, (Number(durationMs) || 1600) + 40));
    }

    // 🌟 [브라우저 하드웨어 가속 Gzip 무손실 압축/복원 엔진 (클라우드·파일 용량 25~35% 다이어트, 하위 호환 100%)]
    async _compressJsonStringGzipBase64(jsonStr) {
      if (!jsonStr || typeof jsonStr !== 'string') return jsonStr;
      if (jsonStr.startsWith('GZ1:')) return jsonStr;
      if (typeof CompressionStream === 'undefined' || typeof Response === 'undefined') return jsonStr;
      try {
        const inputBytes = new TextEncoder().encode(jsonStr);
        const cs = new CompressionStream('gzip');
        const writer = cs.writable.getWriter();
        writer.write(inputBytes).catch(() => { });
        writer.close().catch(() => { });
        const compressedBuf = await new Response(cs.readable).arrayBuffer();
        const bytes = new Uint8Array(compressedBuf);
        let binary = '';
        const chunkSize = 0x8000;
        for (let i = 0; i < bytes.length; i += chunkSize) {
          binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunkSize));
        }
        const packed = 'GZ1:' + btoa(binary);
        return packed.length < jsonStr.length ? packed : jsonStr;
      } catch (e) {
        return jsonStr;
      }
    }

    async _decompressJsonStringGzipBase64(rawStr) {
      if (
        rawStr instanceof Uint8Array ||
        (typeof ArrayBuffer !== 'undefined' && (rawStr instanceof ArrayBuffer || ArrayBuffer.isView(rawStr)))
      ) {
        const u8 = rawStr instanceof Uint8Array
          ? rawStr
          : new Uint8Array(rawStr.buffer || rawStr, rawStr.byteOffset || 0, rawStr.byteLength || 0);
        return await this._decodeCloudPayloadBytesToUtf8(u8);
      }
      if (!rawStr || typeof rawStr !== 'string') return rawStr;
      const trimmed = rawStr.trim();
      if (!trimmed.startsWith('GZ1:')) return rawStr;
      if (typeof DecompressionStream === 'undefined' || typeof Response === 'undefined') {
        throw new Error('GZIP_DECOMPRESSION_UNSUPPORTED');
      }
      const bytes = this._cloudBase64ToBytes(trimmed.slice(4));
      const ds = new DecompressionStream('gzip');
      const writer = ds.writable.getWriter();
      writer.write(bytes).catch(() => { });
      writer.close().catch(() => { });
      const decompressedBuf = await new Response(ds.readable).arrayBuffer();
      return new TextDecoder('utf-8').decode(decompressedBuf);
    }

    _normalizeCloudBase64(b64) {
      let clean = String(b64 == null ? '' : b64).trim().replace(/\s+/g, '').replace(/-/g, '+').replace(/_/g, '/');
      if (!clean) return '';
      const rem = clean.length % 4;
      if (rem === 2) clean += '==';
      else if (rem === 3) clean += '=';
      return clean;
    }

    _cloudBytesToBase64(u8) {
      if (!u8 || !u8.byteLength) return '';
      const bytes = u8 instanceof Uint8Array
        ? u8
        : new Uint8Array(u8.buffer || u8, u8.byteOffset || 0, u8.byteLength || 0);
      if (typeof this._uint8ArrayToBase64Fast === 'function') {
        return this._uint8ArrayToBase64Fast(bytes);
      }
      let binary = '';
      const chunkSize = 0x8000;
      for (let i = 0; i < bytes.length; i += chunkSize) {
        binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunkSize));
      }
      return btoa(binary);
    }

    _cloudBase64ToBytes(b64) {
      const clean = this._normalizeCloudBase64(b64);
      if (!clean) return new Uint8Array(0);
      const binary = atob(clean);
      const len = binary.length;
      const bytes = new Uint8Array(len);
      for (let i = 0; i < len; i++) {
        bytes[i] = binary.charCodeAt(i);
      }
      return bytes;
    }

    async _compressUtf8StringToCloudPayload(jsonStr) {
      const str = String(jsonStr == null ? '' : jsonStr);
      const inputBytes = new TextEncoder().encode(str);
      const rawByteLength = inputBytes.byteLength;
      if (rawByteLength > 0 && typeof CompressionStream !== 'undefined' && typeof Response !== 'undefined') {
        try {
          const cs = new CompressionStream('gzip');
          const writer = cs.writable.getWriter();
          writer.write(inputBytes).catch(() => { });
          writer.close().catch(() => { });
          const compressedBuf = await new Response(cs.readable).arrayBuffer();
          const compressedBytes = new Uint8Array(compressedBuf);
          if (compressedBytes.byteLength > 0 && compressedBytes.byteLength < rawByteLength) {
            const b64 = this._cloudBytesToBase64(compressedBytes);
            return {
              bytes: compressedBytes,
              byteLength: compressedBytes.byteLength,
              rawByteLength,
              isGzip: true,
              b64,
              cacheStr: 'GZ1:' + b64
            };
          }
        } catch (_) { }
      }
      const b64 = this._cloudBytesToBase64(inputBytes);
      return {
        bytes: inputBytes,
        byteLength: rawByteLength,
        rawByteLength,
        isGzip: false,
        b64,
        cacheStr: str
      };
    }

    async _decodeCloudPayloadBytesToUtf8(bytes) {
      if (!bytes) return '';
      const u8 = bytes instanceof Uint8Array
        ? bytes
        : new Uint8Array(bytes.buffer || bytes, bytes.byteOffset || 0, bytes.byteLength || 0);
      if (u8.byteLength === 0) return '';
      if (u8.byteLength >= 2 && u8[0] === 0x1f && u8[1] === 0x8b) {
        return await this._decompressGzipBytesToUtf8(u8);
      }
      return new TextDecoder('utf-8').decode(u8);
    }

    _splitUint8ArrayIntoFirestoreChunks(u8, maxChunkBytes = 950000) {
      if (!u8 || !u8.byteLength) return [];
      const bytes = u8 instanceof Uint8Array
        ? u8
        : new Uint8Array(u8.buffer || u8, u8.byteOffset || 0, u8.byteLength || 0);
      const safeLimit = Math.max(1024, Math.min(950000, Number(maxChunkBytes) || 950000));
      const out = [];
      for (let i = 0; i < bytes.byteLength; i += safeLimit) {
        out.push(bytes.subarray(i, Math.min(bytes.byteLength, i + safeLimit)));
      }
      return out;
    }

    _concatUint8Arrays(chunks) {
      if (!Array.isArray(chunks) || chunks.length === 0) return new Uint8Array(0);
      if (chunks.length === 1 && chunks[0] instanceof Uint8Array) return chunks[0];
      let total = 0;
      for (let i = 0; i < chunks.length; i++) {
        total += (chunks[i] && chunks[i].byteLength) || 0;
      }
      const joined = new Uint8Array(total);
      let offset = 0;
      for (let i = 0; i < chunks.length; i++) {
        const c = chunks[i];
        if (c && c.byteLength) {
          joined.set(c, offset);
          offset += c.byteLength;
        }
      }
      return joined;
    }

    async _decodeFirestoreDocPayload(jsonPayloadField) {
      if (!jsonPayloadField || typeof jsonPayloadField !== 'object') {
        return { ok: false, utf8Text: '', cacheStr: '', byteLength: 0, isBytes: false };
      }
      if (typeof jsonPayloadField.bytesValue === 'string' && jsonPayloadField.bytesValue.length > 0) {
        try {
          const cleanB64 = this._normalizeCloudBase64(jsonPayloadField.bytesValue);
          const u8 = this._cloudBase64ToBytes(cleanB64);
          if (!u8.byteLength) {
            return { ok: false, utf8Text: '', cacheStr: '', byteLength: 0, isBytes: true };
          }
          const isGzip = u8.byteLength >= 2 && u8[0] === 0x1f && u8[1] === 0x8b;
          const utf8Text = await this._decodeCloudPayloadBytesToUtf8(u8);
          const cacheStr = isGzip ? ('GZ1:' + cleanB64) : utf8Text;
          return { ok: true, utf8Text, cacheStr, byteLength: u8.byteLength, isBytes: true };
        } catch (_) {
          return { ok: false, utf8Text: '', cacheStr: '', byteLength: 0, isBytes: true };
        }
      }
      if (typeof jsonPayloadField.stringValue === 'string') {
        const rawStr = jsonPayloadField.stringValue;
        if (!rawStr) {
          return { ok: false, utf8Text: '', cacheStr: '', byteLength: 0, isBytes: false };
        }
        try {
          const utf8Text = await this._decompressJsonStringGzipBase64(rawStr);
          return { ok: true, utf8Text, cacheStr: rawStr, byteLength: this._measureUtf8Bytes(rawStr), isBytes: false };
        } catch (_) {
          return { ok: false, utf8Text: '', cacheStr: '', byteLength: 0, isBytes: false };
        }
      }
      return { ok: false, utf8Text: '', cacheStr: '', byteLength: 0, isBytes: false };
    }

    _extractFirestoreChunkPart(docJson) {
      const jp = docJson && docJson.fields && docJson.fields.jsonPayload;
      if (!jp || typeof jp !== 'object') return null;
      if (typeof jp.bytesValue === 'string' && jp.bytesValue.length > 0) {
        try {
          const u8 = this._cloudBase64ToBytes(jp.bytesValue);
          return u8.byteLength > 0 ? { kind: 'bytes', u8 } : null;
        } catch (_) {
          return null;
        }
      }
      if (typeof jp.stringValue === 'string' && jp.stringValue.length > 0) {
        try {
          const pObj = JSON.parse(jp.stringValue);
          if (pObj && typeof pObj.data === 'string' && pObj.data.length > 0) {
            return { kind: 'string', str: pObj.data };
          }
        } catch (_) { }
      }
      return null;
    }

    async _reassembleFirestoreChunkParts(parts, expectedCount) {
      const exp = Number(expectedCount) || 0;
      if (exp <= 0 || !Array.isArray(parts) || parts.length !== exp || !parts.every(Boolean)) {
        return { ok: false, utf8Text: '', cacheStr: '', byteLength: 0 };
      }
      try {
        if (parts.every(p => p.kind === 'bytes' && p.u8 instanceof Uint8Array && p.u8.byteLength > 0)) {
          const joinedU8 = this._concatUint8Arrays(parts.map(p => p.u8));
          const isGzip = joinedU8.byteLength >= 2 && joinedU8[0] === 0x1f && joinedU8[1] === 0x8b;
          const utf8Text = await this._decodeCloudPayloadBytesToUtf8(joinedU8);
          const cacheStr = isGzip ? ('GZ1:' + this._cloudBytesToBase64(joinedU8)) : utf8Text;
          return { ok: true, utf8Text, cacheStr, byteLength: joinedU8.byteLength };
        }
        if (parts.every(p => p.kind === 'string' && typeof p.str === 'string' && p.str.length > 0)) {
          const joinedStr = parts.map(p => p.str).join('');
          const utf8Text = await this._decompressJsonStringGzipBase64(joinedStr);
          return { ok: true, utf8Text, cacheStr: joinedStr, byteLength: joinedStr.length };
        }
      } catch (_) { }
      return { ok: false, utf8Text: '', cacheStr: '', byteLength: 0 };
    }

    _measureUtf8Bytes(str) {
      if (!str || typeof str !== 'string') return 0;
      if (str.startsWith('GZ1:')) return str.length;
      try {
        if (typeof TextEncoder !== 'undefined') {
          if (!this._sharedUtf8Encoder) this._sharedUtf8Encoder = new TextEncoder();
          return this._sharedUtf8Encoder.encode(str).byteLength;
        }
      } catch (_) { }
      let bytes = 0;
      for (let i = 0; i < str.length; i++) {
        const c = str.charCodeAt(i);
        if (c < 0x80) bytes += 1;
        else if (c < 0x800) bytes += 2;
        else if (c >= 0xD800 && c <= 0xDBFF && i + 1 < str.length) {
          const next = str.charCodeAt(i + 1);
          if (next >= 0xDC00 && next <= 0xDFFF) {
            bytes += 4;
            i++;
          } else {
            bytes += 3;
          }
        } else {
          bytes += 3;
        }
      }
      return bytes;
    }

    _measureJsonEscapedUtf8Bytes(str) {
      if (!str || typeof str !== 'string') return 0;
      if (str.startsWith('GZ1:')) return str.length;
      let bytes = 0;
      for (let i = 0; i < str.length; i++) {
        const c = str.charCodeAt(i);
        if (c === 0x22 || c === 0x5C || c === 0x08 || c === 0x0C || c === 0x0A || c === 0x0D || c === 0x09) {
          bytes += 2;
        } else if (c < 0x20) {
          bytes += 6;
        } else if (c < 0x80) {
          bytes += 1;
        } else if (c < 0x800) {
          bytes += 2;
        } else if (c >= 0xD800 && c <= 0xDBFF) {
          const next = (i + 1 < str.length) ? str.charCodeAt(i + 1) : 0;
          if (next >= 0xDC00 && next <= 0xDFFF) {
            bytes += 4;
            i++;
          } else {
            bytes += 6;
          }
        } else if (c >= 0xDC00 && c <= 0xDFFF) {
          bytes += 6;
        } else {
          bytes += 3;
        }
      }
      return bytes;
    }

    // 🌟 [Firestore 1MiB 하드 리밋 방어 & UTF-16 서로게이트 쌍(이모지/수학기호) 경계 보호 청크 분할기]
    _splitStringIntoSafeFirestoreChunks(str, maxSafeBytes = 700000) {
      if (!str || typeof str !== 'string') return [];
      const safeLimit = Math.max(1024, Number(maxSafeBytes) || 700000);
      // GZ1: Base64 문자열은 순수 1바이트 ASCII([A-Za-z0-9+/=:])이므로 고속 고정폭 슬라이스
      if (str.startsWith('GZ1:')) {
        const fastChunks = [];
        for (let i = 0; i < str.length; i += safeLimit) {
          fastChunks.push(str.slice(i, i + safeLimit));
        }
        return fastChunks;
      }
      const chunks = [];
      let chunkStart = 0;
      let curBytes = 0;
      let i = 0;
      const len = str.length;
      while (i < len) {
        const c = str.charCodeAt(i);
        let stepUnits = 1;
        let charCost = 1;
        if (c === 0x22 || c === 0x5C || c === 0x08 || c === 0x0C || c === 0x0A || c === 0x0D || c === 0x09) {
          charCost = 2;
        } else if (c < 0x20) {
          charCost = 6;
        } else if (c < 0x80) {
          charCost = 1;
        } else if (c < 0x800) {
          charCost = 2;
        } else if (c >= 0xD800 && c <= 0xDBFF) {
          const next = (i + 1 < len) ? str.charCodeAt(i + 1) : 0;
          if (next >= 0xDC00 && next <= 0xDFFF) {
            stepUnits = 2;
            charCost = 4;
          } else {
            charCost = 6;
          }
        } else if (c >= 0xDC00 && c <= 0xDFFF) {
          charCost = 6;
        } else {
          charCost = 3;
        }
        if (curBytes + charCost > safeLimit && i > chunkStart) {
          chunks.push(str.slice(chunkStart, i));
          chunkStart = i;
          curBytes = 0;
        }
        curBytes += charCost;
        i += stepUnits;
      }
      if (chunkStart < len) {
        chunks.push(str.slice(chunkStart, len));
      }
      return chunks;
    }

    async _fetchFirestoreDocWithRetry(url, fetchOpts = undefined, maxRetries = 2) {
      const retryableStatuses = new Set([408, 429, 500, 502, 503, 504]);
      const TIMEOUT_MS = 15000;
      let lastRes = null;
      let lastErr = null;
      for (let attempt = 0; attempt <= maxRetries; attempt++) {
        if (attempt > 0) {
          const delayMs = attempt === 1 ? 220 : 550;
          await new Promise(r => setTimeout(r, delayMs));
        }
        const canAbort = typeof AbortController === 'function' && !(fetchOpts && fetchOpts.signal);
        const ctrl = canAbort ? new AbortController() : null;
        const timerId = ctrl ? setTimeout(() => { try { ctrl.abort(); } catch (_) { } }, TIMEOUT_MS) : null;
        try {
          const effOpts = ctrl
            ? (fetchOpts ? { ...fetchOpts, signal: ctrl.signal } : { signal: ctrl.signal })
            : fetchOpts;
          const r = effOpts ? await fetch(url, effOpts) : await fetch(url);
          if (r && r.ok) return r;
          lastRes = r;
          if (r && !retryableStatuses.has(r.status)) {
            return r;
          }
        } catch (err) {
          lastErr = err;
        } finally {
          if (timerId) clearTimeout(timerId);
        }
      }
      if (lastRes) return lastRes;
      throw (lastErr || new Error('FIRESTORE_FETCH_FAILED'));
    }

    // 🚀 [무필기 PDF 통페이지 이중 저장 원천 제거 & 0.00초 즉시 스냅샷 바인딩 엔진]
    _isPureUnannotatedPdfPageSlide(slide, filterOpts = null) {
      if (!slide || !slide.pdfPageBoardData || typeof slide.pdfPageBoardData.dataUrl !== 'string' || !slide.pdfPageBoardData.dataUrl.startsWith('data:image/')) {
        return false;
      }
      if (filterOpts && filterOpts.includeProblem === false) {
        return false;
      }
      if (slide.isGraphCovered === false) {
        return false;
      }
      if (slide.primaryProblemCard || (Array.isArray(slide.extraProblems) && slide.extraProblems.length > 0)) {
        return false;
      }
      const incProb = !filterOpts || filterOpts.includeProblem !== false;
      const incGraph = !filterOpts || filterOpts.includeGraph !== false;
      if (incGraph && (slide.primaryGraphCard || (Array.isArray(slide.extraGraphs) && slide.extraGraphs.length > 0))) {
        return false;
      }
      const incInk = !filterOpts || filterOpts.includeInk !== false;
      if (slide.historyJson) {
        try {
          const hObj = typeof slide.historyJson === 'string' ? JSON.parse(slide.historyJson) : slide.historyJson;
          if (hObj) {
            if (
              Array.isArray(hObj.inkStrokes) &&
              hObj.inkStrokes.some(st => st && (st.isProblemStamp ? incProb : (st.isGraphStamp ? incGraph : incInk)))
            ) {
              return false;
            }
            if (incInk && Array.isArray(hObj.textLabels) && hObj.textLabels.length > 0) {
              return false;
            }
            if (
              Array.isArray(hObj.boardStickers) &&
              hObj.boardStickers.some(stk => stk && (
                (stk.fromProblemStamp || stk.onPdfBoard)
                  ? incProb
                  : (((stk.isStampedCardSticker && !stk.fromProblemStamp) || stk.target === 'graph') ? incGraph : incInk)
              ))
            ) {
              return false;
            }
          }
        } catch (e) {
          return false;
        }
      }
      return true;
    }

    _applyFastPdfBoardViewerSnapshot(slide) {
      if (!slide || !slide.pdfPageBoardData || !slide.pdfPageBoardData.dataUrl) return false;
      const pbd = slide.pdfPageBoardData;
      const aspect = (typeof pbd.aspect === 'number' && pbd.aspect > 0) ? pbd.aspect : 1.414;
      const snapW = Math.max(600, Math.round(pbd.pixelW || 2800));
      const snapH = Math.max(600, Math.round(pbd.pixelH || (snapW * aspect)));
      slide.viewerSnapshotDataUrl = pbd.dataUrl;
      slide.viewerSnapshotWidth = snapW;
      slide.viewerSnapshotHeight = snapH;
      slide.viewerGraphHotspots = [];
      slide.viewerStickerHotspots = [];
      slide._viewerHiResRendered = true;
      return true;
    }

    _injectTempEmbeddedPdfBase64ForSlides(slides) {
      const cleanup = [];
      if (!Array.isArray(slides) || !slides.length || !this._pdfBytesByDocUid || typeof this._uint8ArrayToBase64Fast !== 'function') {
        return cleanup;
      }
      const alreadyHasBase64Uid = new Set();
      const bestCarrierByUid = new Map();
      const registerCandidate = (uid, carrier, prio) => {
        if (!uid || !carrier || !this._pdfBytesByDocUid.has(uid)) return;
        const prev = bestCarrierByUid.get(uid);
        if (!prev || prio < prev.prio) {
          bestCarrierByUid.set(uid, { carrier, prio });
        }
      };
      const visitPbd = (pbd, prio = 0) => {
        if (!pbd || !pbd.pdfDocUid) return;
        const uid = pbd.pdfDocUid;
        if (typeof pbd._embeddedPdfBase64 === 'string' && pbd._embeddedPdfBase64.length > 32) {
          alreadyHasBase64Uid.add(uid);
        } else if (!pbd.dataUrl) {
          registerCandidate(uid, pbd, prio);
        }
      };
      const kindPriority = (kind) => {
        if (kind === 'primary') return 1;
        if (kind === 'extra') return 2;
        if (kind === 'stamp') return 3;
        if (kind === 'audioPool') return 4;
        return 5;
      };
      for (let i = 0; i < slides.length; i++) {
        const s = slides[i];
        if (!s) continue;
        visitPbd(s.pdfPageBoardData, 0);
        if (s.suspendedPdfBoardState && s.suspendedPdfBoardState.pdfPageBoardData) {
          visitPbd(s.suspendedPdfBoardState.pdfPageBoardData, 0);
        }
        if (s.audioSyncData && s.audioSyncData.archivedPdfBoards && typeof s.audioSyncData.archivedPdfBoards === 'object') {
          Object.values(s.audioSyncData.archivedPdfBoards).forEach((ap) => {
            visitPbd(ap, 6);
          });
        }
        if (typeof this._forEachPdfCropRefInSlide === 'function') {
          this._forEachPdfCropRefInSlide(s, (ref, owner, kind) => {
            if (!ref || !ref.pdfDocUid) return;
            const uid = ref.pdfDocUid;
            const targetRef = (kind === 'primary' && owner && owner.pdfCropRef && typeof owner.pdfCropRef === 'object')
              ? owner.pdfCropRef
              : ref;
            if (
              (typeof targetRef._embeddedPdfBase64 === 'string' && targetRef._embeddedPdfBase64.length > 32) ||
              (typeof ref._embeddedPdfBase64 === 'string' && ref._embeddedPdfBase64.length > 32)
            ) {
              alreadyHasBase64Uid.add(uid);
              return;
            }
            const curUrl = (kind === 'primary')
              ? ((owner && (owner.imgSrc || (owner.problemCardData && owner.problemCardData.imgUrl))) || '')
              : ((owner && owner.dataUrl) || '');
            const hasPermanentRaster = (typeof curUrl === 'string' && curUrl.startsWith('data:image/') && curUrl.length > 256);
            if (!hasPermanentRaster) {
              registerCandidate(uid, targetRef, kindPriority(kind));
            }
          });
        }
      }
      for (const [uid, entry] of bestCarrierByUid.entries()) {
        if (alreadyHasBase64Uid.has(uid) || !entry || !entry.carrier) continue;
        const bytes = this._pdfBytesByDocUid.get(uid);
        if (bytes && bytes.byteLength > 64) {
          entry.carrier._embeddedPdfBase64 = this._uint8ArrayToBase64Fast(bytes);
          cleanup.push(entry.carrier);
        }
      }
      return cleanup;
    }

    _stringifyWithDeduplicatedSnapshots(obj) {
      if (!obj || typeof obj !== 'object') return JSON.stringify(obj);
      const slides = Array.isArray(obj.playlistSlides) ? obj.playlistSlides : (obj.slideData ? [obj.slideData] : []);
      this._stripEnumerableSlideRuntimeProps(slides);
      const restoredPairs = [];
      const tempPdfCarriers = this._injectTempEmbeddedPdfBase64ForSlides(slides);
      for (let i = 0; i < slides.length; i++) {
        const s = slides[i];
        if (s && s.pdfPageBoardData && s.pdfPageBoardData.dataUrl && s.viewerSnapshotDataUrl === s.pdfPageBoardData.dataUrl) {
          restoredPairs.push({ slide: s, url: s.viewerSnapshotDataUrl });
          s.viewerSnapshotDataUrl = '__SAME_AS_PDF_BOARD__';
        }
      }
      try {
        return JSON.stringify(obj);
      } finally {
        for (let i = 0; i < restoredPairs.length; i++) {
          restoredPairs[i].slide.viewerSnapshotDataUrl = restoredPairs[i].url;
        }
        for (let i = 0; i < tempPdfCarriers.length; i++) {
          delete tempPdfCarriers[i]._embeddedPdfBase64;
        }
      }
    }

    _restoreDeduplicatedSlideSnapshots(obj) {
      if (!obj || typeof obj !== 'object') return obj;
      const slides = Array.isArray(obj.playlistSlides)
        ? obj.playlistSlides
        : (obj.slideData ? [obj.slideData] : (obj.pdfPageBoardData ? [obj] : []));
      if (!obj._dedupRestored) {
        this._deleteAllSlideRuntimeProps(slides);
        try {
          Object.defineProperty(obj, '_dedupRestored', { value: true, writable: true, configurable: true, enumerable: false });
        } catch (_) { }
      }
      if (typeof this._extractAndQueueEmbeddedPdfFromSlidesSync === 'function') {
        this._extractAndQueueEmbeddedPdfFromSlidesSync(slides);
      }
      const effFilter = obj.exportFilter || null;
      for (let i = 0; i < slides.length; i++) {
        const s = slides[i];
        if (!s || !s.pdfPageBoardData || !s.pdfPageBoardData.dataUrl) continue;
        if (s.viewerSnapshotDataUrl === '__SAME_AS_PDF_BOARD__' || (!s.viewerSnapshotDataUrl && this._isPureUnannotatedPdfPageSlide(s, effFilter))) {
          this._applyFastPdfBoardViewerSnapshot(s);
        }
      }
      return obj;
    }

    async _populateSlideViewerSnapshotsForExport(slides, effFilter, forceRebuildAnnotated = false) {
      if (!Array.isArray(slides) || slides.length === 0) return slides;
      // 🌟 [원본 PDF 벡터 발췌 내장 + 사전 스캔(viewerSnapshotDataUrl) 2중 저장 폐기]:
      // 통PDF 페이지 슬라이드가 있는 경우 실제 사용된 페이지(최대 50장)만 벡터 PDF로 추출·내장하여 용량을 대폭 절감하고,
      // 뷰어/편집기 어디서 다시 열어도 230%~350% 확대 시 100% 네이티브 PDF 벡터 칼화질을 보장합니다!
      for (let i = 0; i < slides.length; i++) {
        const s = slides[i];
        if (!s) continue;
        delete s.viewerSnapshotDataUrl;
        delete s.viewerSnapshotWidth;
        delete s.viewerSnapshotHeight;
        delete s.viewerGraphHotspots;
        delete s.viewerStickerHotspots;
        delete s.viewerSmartBounds;
        delete s._viewerHiResRendered;
      }
      if (typeof this._embedSubsetPdfIntoSlidesIfAvailable === 'function') {
        await this._embedSubsetPdfIntoSlidesIfAvailable(slides, effFilter);
      }
      return slides;
    }

    // Firestore REST API 헬퍼 (대용량 30~50문항 풀세트도 1MB 제한 없이 자동 Gzip 이진(bytesValue) 압축 + 6개 단위 안전 배치 분할 업로드 지원!)
    async _firestoreRestWrite(collectionName, docId, payloadObj, options = null) {
      const fullStr = this._stringifyWithDeduplicatedSnapshots(payloadObj);
      const packed = await this._compressUtf8StringToCloudPayload(fullStr);
      const rawByteSize = packed.rawByteLength;
      const byteSize = packed.byteLength;
      if (payloadObj && typeof payloadObj === 'object') {
        payloadObj.byteSize = byteSize;
        payloadObj.rawByteSize = rawByteSize;
      }

      const skipLocalFullCache = Boolean(options && options.skipLocalFullCache);
      const expireAtMs = (options && options.expireAtMs !== undefined)
        ? Number(options.expireAtMs) || 0
        : ((payloadObj && payloadObj.expiresAt) || 0);
      const isPermanentShare = Boolean((options && options.isPermanentShare) || (payloadObj && payloadObj.isPermanentShare));
      const premiumActiveUntilMs = Number((options && options.premiumActiveUntilMs) || (payloadObj && payloadObj.premiumActiveUntil) || 0);
      const shareTier = String((options && options.shareTier) || (payloadObj && payloadObj.shareTier) || '').trim();
      const baseUid = (options && options.baseOwnerUid)
        ? String(options.baseOwnerUid)
        : ((this.cloudUser && this.cloudUser.uid) ? this.cloudUser.uid : 'anonymous');

      const BINARY_CHUNK_LIMIT = 950000; // 순수 이진 바이트 950KB 안전 분할 (firestore.rules 980KB & Firestore 1MiB 하드 리밋 방어)
      const isUserLibrary = (collectionName === 'user_library');

      // user_library는 로그인/목록 조회 시 본문 다운로드 트래픽을 0으로 만들기 위해 항상 경량 매니페스트 + 전용 청크(user_library 내 chunk_UID)로 분리!
      if (!isUserLibrary && packed.byteLength <= BINARY_CHUNK_LIMIT) {
        const singleRes = await this._firestoreRestWriteSingleDoc(collectionName, docId, '', {
          ownerUid: baseUid,
          expireAtMs,
          isPermanentShare,
          premiumActiveUntilMs,
          shareTier,
          bytesBase64: packed.b64,
          bytesPayload: packed.bytes
        });
        if (!skipLocalFullCache) {
          await this._idbCacheSet('graphly_full_doc_' + docId, packed.cacheStr, expireAtMs).catch(() => { });
          try { localStorage.removeItem('graphly_full_doc_' + docId); } catch (e) { }
        }
        return singleRes;
      }

      const chunks = this._splitUint8ArrayIntoFirestoreChunks(packed.bytes, BINARY_CHUNK_LIMIT);
      const prefix = `${docId}_part_`;
      const chunkCollection = isUserLibrary ? 'user_library' : 'shared_workspaces';
      const chunkOwnerUid = isUserLibrary ? `chunk_${baseUid}` : `chunk_share_${baseUid}`;

      const BATCH_SIZE = 6;
      for (let b = 0; b < chunks.length; b += BATCH_SIZE) {
        const batchSlice = chunks.slice(b, b + BATCH_SIZE);
        await Promise.all(batchSlice.map((cBytes, localIdx) => {
          const idx = b + localIdx;
          return this._firestoreRestWriteSingleDoc(
            chunkCollection,
            `${prefix}${idx}`,
            '',
            {
              bytesPayload: cBytes,
              ownerUid: chunkOwnerUid,
              expireAtMs: (isUserLibrary || isPermanentShare) ? 0 : expireAtMs
            }
          );
        }));
      }

      // 목록 조회용 경량 매니페스트 문서 생성 (보관함 목록 로딩 0.05초 보장 & 영구 보관함 청크 격리!)
      const manifestObj = {
        ...payloadObj,
        slideData: null,
        playlistSlides: null,
        byteSize,
        rawByteSize,
        _isChunked: true,
        _binaryChunks: true,
        _chunkCollection: chunkCollection,
        _chunkDocPrefix: prefix,
        _chunkCount: chunks.length
      };
      if (payloadObj && typeof payloadObj === 'object') {
        payloadObj._isChunked = true;
        payloadObj._binaryChunks = true;
        payloadObj._chunkCollection = chunkCollection;
        payloadObj._chunkDocPrefix = prefix;
        payloadObj._chunkCount = chunks.length;
      }
      const writeRes = await this._firestoreRestWriteSingleDoc(collectionName, docId, JSON.stringify(manifestObj), {
        ownerUid: baseUid,
        expireAtMs,
        isPermanentShare,
        premiumActiveUntilMs,
        shareTier
      });
      if (!skipLocalFullCache) {
        await this._idbCacheSet('graphly_full_doc_' + docId, packed.cacheStr, expireAtMs).catch(() => { });
        try { localStorage.removeItem('graphly_full_doc_' + docId); } catch (e) { }
      }
      return writeRes;
    }

    async _firestoreRestReadDoc(collectionName, docId, skipLocalCache = false, allowLockedForOwner = false, statusOut = null) {
      if (!skipLocalCache) {
        try {
          const idbVal = await this._idbCacheGet('graphly_full_doc_' + docId);
          const localFull = idbVal || localStorage.getItem('graphly_full_doc_' + docId);
          if (localFull) {
            const uncompLocal = typeof localFull === 'string'
              ? await this._decompressJsonStringGzipBase64(localFull)
              : JSON.stringify(localFull);
            const parsedLocal = typeof uncompLocal === 'string' ? JSON.parse(uncompLocal) : uncompLocal;
            if (parsedLocal) {
              if (statusOut && typeof statusOut === 'object') statusOut.httpStatus = 200;
              return this._restoreDeduplicatedSlideSnapshots(parsedLocal);
            }
          }
        } catch (e) { }
      }
      if (typeof window !== 'undefined' && window.location && !/^https?:$/i.test(window.location.protocol)) {
        if (statusOut && typeof statusOut === 'object') statusOut.httpStatus = 0;
        return null;
      }

      const url = `https://firestore.googleapis.com/v1/projects/${this._firebaseProjectId}/databases/(default)/documents/${collectionName}/${encodeURIComponent(docId)}`;
      const isPublicShareRead = (collectionName === 'shared_workspaces' || collectionName === 'cloud_share_vault');
      let reqHeaders = isPublicShareRead ? {} : await this._buildFirestoreRestHeaders(false, true);
      let res = await this._fetchFirestoreDocWithRetry(url, Object.keys(reqHeaders).length ? { headers: reqHeaders } : undefined);
      if (!isPublicShareRead && res && (res.status === 401 || (res.status === 403 && !reqHeaders.Authorization && this.cloudUser && this.cloudUser.uid))) {
        reqHeaders = await this._buildFirestoreRestHeaders(false, true, true);
        if (reqHeaders.Authorization) {
          res = await this._fetchFirestoreDocWithRetry(url, { headers: reqHeaders }, 1);
        }
      }
      if (statusOut && typeof statusOut === 'object') {
        statusOut.httpStatus = res ? (Number(res.status) || 0) : 0;
      }
      if (!res || !res.ok) return null;
      const data = await res.json();
      const pInfo = await this._decodeFirestoreDocPayload(data && data.fields && data.fields.jsonPayload);
      if (pInfo.ok && pInfo.utf8Text) {
        const parsed = JSON.parse(pInfo.utf8Text);
        const topIsPerm = Boolean(data.fields.isPermanentShare && data.fields.isPermanentShare.booleanValue);
        const hasTopPremUntil = Boolean(data.fields.premiumActiveUntil && data.fields.premiumActiveUntil.integerValue !== undefined);
        const topPremUntil = hasTopPremUntil
          ? (Number(data.fields.premiumActiveUntil.integerValue) || 0)
          : 0;
        const hasTopShareTier = Boolean(data.fields.shareTier && typeof data.fields.shareTier.stringValue === 'string' && data.fields.shareTier.stringValue.trim());
        const topShareTier = hasTopShareTier ? data.fields.shareTier.stringValue.trim() : '';
        const topExpireMs = (data.fields.expireAt && data.fields.expireAt.timestampValue)
          ? (Date.parse(data.fields.expireAt.timestampValue) || 0)
          : 0;
        if (parsed && typeof parsed === 'object') {
          if (topIsPerm) parsed._topIsPermanentShare = true;
          if (hasTopPremUntil) {
            parsed._hasTopPremiumActiveUntil = true;
            parsed._topPremiumActiveUntil = topPremUntil;
          }
          if (hasTopShareTier) {
            parsed._topShareTier = topShareTier;
          }
          if (collectionName === 'shared_workspaces' && !topIsPerm && topExpireMs > 0) {
            parsed.isPermanentShare = false;
            if (!parsed.expiresAt || Number(parsed.expiresAt) > topExpireMs) {
              parsed.expiresAt = topExpireMs;
            }
          }
        }

        // 외부 공유 링크 조회 시 만료(3일/7일)되었거나 Premium 유예기간(7일) 경과/환불 잠금 상태면 불필요한 청크 다운로드를 생략하고 매니페스트만 즉시 반환!
        if (collectionName === 'shared_workspaces' && !allowLockedForOwner && parsed && typeof parsed === 'object') {
          const isPermDoc = Boolean(parsed.isPermanentShare || topIsPerm || parsed.expiresAt === 0);
          if (isPermDoc) {
            const effPremUntil = hasTopPremUntil ? topPremUntil : (Number(parsed.premiumActiveUntil) || 0);
            const cfg = typeof this.getSubscriptionQuotaConfig === 'function' ? this.getSubscriptionQuotaConfig() : null;
            const graceMs = ((cfg && Number(cfg.premiumShareGraceDays)) || 7) * 86400000;
            if ((hasTopPremUntil && effPremUntil <= 0) || (effPremUntil > 0 && Date.now() > (effPremUntil + graceMs))) {
              return parsed;
            }
          } else {
            const expDays = Number(parsed.shareExpiryDays) || 7;
            const expMs = Number(parsed.expiresAt) || ((parsed.createdAt || 0) + expDays * 86400000);
            if (parsed.createdAt && Date.now() > expMs) {
              return parsed;
            }
          }
        }

        if (parsed && !parsed._isChunked && !parsed._isVaultPointer && !parsed._isVaultLayered && !parsed.isRefPlaylist && !skipLocalCache && docId && pInfo.cacheStr) {
          await this._idbCacheSet('graphly_full_doc_' + docId, pInfo.cacheStr, parsed.expiresAt || 0).catch(() => { });
        }
        const resolved = (collectionName === 'user_library' || collectionName === 'shared_workspaces')
          ? await this._resolveChunkedItem(parsed, collectionName, skipLocalCache)
          : parsed;
        if (resolved && typeof resolved === 'object') {
          if (topIsPerm) resolved._topIsPermanentShare = true;
          if (hasTopPremUntil) {
            resolved._hasTopPremiumActiveUntil = true;
            resolved._topPremiumActiveUntil = topPremUntil;
          }
          if (hasTopShareTier) {
            resolved._topShareTier = topShareTier;
          }
          if (collectionName === 'shared_workspaces' && !topIsPerm && topExpireMs > 0) {
            resolved.isPermanentShare = false;
            if (!resolved.expiresAt || Number(resolved.expiresAt) > topExpireMs) {
              resolved.expiresAt = topExpireMs;
            }
          }
        }
        return this._restoreDeduplicatedSlideSnapshots(resolved);
      }
      return null;
    }

    // 분할 저장된 대용량 수업 세트, 6-채널 볼트(cloud_share_vault) 원본, 또는 주소표(Vault Pointer)를 병렬 재조립하여 반환
    async _resolveChunkedItem(item, sourceCollection = '', skipLocalCache = false) {
      if (!item) return item;

      // 1-A) 참조형 플레이리스트 외부 공유 포인터 (_isRefPlaylistPointer): 볼트 주소표(playlistVaultKey) + 2단계 슬라이딩 프리페치 조립
      if (item._isVaultPointer && item._isRefPlaylistPointer && item.playlistVaultKey && typeof this._resolveRefPlaylistSharePointerPackage === 'function') {
        return await this._resolveRefPlaylistSharePointerPackage(item, skipLocalCache);
      }

      // 1-B) 참조형 플레이리스트 내 보관함 항목 (isRefPlaylist): 칠판 열기 · .graphly 다운로드 시 참조 원본 전체 병합 복원
      if (sourceCollection !== 'shared_workspaces' && item.isRefPlaylist && typeof this._resolveRefPlaylistLibraryItemFull === 'function') {
        return await this._resolveRefPlaylistLibraryItemFull(item, skipLocalCache);
      }

      // 1) 외부 공유 주소표(Vault Pointer): 주소표에 허가된 난수 볼트 키(vaultRefs)만 병렬 조회하여 즉석 조립
      if (item._isVaultPointer && item.vaultRefs && typeof this._resolveVaultPointerSharePackage === 'function') {
        return await this._resolveVaultPointerSharePackage(item, skipLocalCache);
      }

      const hydrateLibraryAudioIfNeeded = async (targetObj) => {
        if (!targetObj || sourceCollection === 'shared_workspaces') return targetObj;
        if (typeof this._ensureCloudShareAudioLoaded !== 'function') return targetObj;
        const hasLazyStub = Boolean(
          (targetObj._hasLazyAudio && (targetObj._audioChunkCount > 0 || targetObj._vaultAudioKey)) ||
          (Array.isArray(targetObj.playlistSlides) && targetObj.playlistSlides.some(s => s && s.audioSyncData && s.audioSyncData._isLazyAudioStub))
        );
        if (!hasLazyStub) return targetObj;
        const shareRefId = targetObj.linkedShareId || targetObj.id || '';
        if (!targetObj._audioChunkPrefix && !targetObj._vaultAudioKey && shareRefId) {
          targetObj._audioChunkPrefix = `${shareRefId}_audio_`;
        }
        await this._ensureCloudShareAudioLoaded(targetObj);
        return targetObj;
      };

      if ((Array.isArray(item.playlistSlides) && item.playlistSlides.length > 0) || item.slideData) {
        await hydrateLibraryAudioIfNeeded(item);
        return this._restoreDeduplicatedSlideSnapshots(item);
      }
      if (item.id && !skipLocalCache) {
        try {
          const idbVal = await this._idbCacheGet('graphly_full_doc_' + item.id);
          const localFull = idbVal || localStorage.getItem('graphly_full_doc_' + item.id);
          if (localFull) {
            const uncompLocal = typeof localFull === 'string'
              ? await this._decompressJsonStringGzipBase64(localFull)
              : JSON.stringify(localFull);
            const parsedLocal = typeof uncompLocal === 'string' ? JSON.parse(uncompLocal) : uncompLocal;
            if (parsedLocal && ((Array.isArray(parsedLocal.playlistSlides) && parsedLocal.playlistSlides.length > 0) || parsedLocal.slideData)) {
              const reqStamp = Number(item.vaultUpdatedAt || item.updatedAt || 0);
              const locStamp = Number(parsedLocal.vaultUpdatedAt || parsedLocal.updatedAt || 0);
              const isLocalStale = (reqStamp > 0 && locStamp > 0 && reqStamp > locStamp + 1000) ||
                Boolean(item._isVaultLayered && item.vaultUpdatedAt && !parsedLocal.vaultUpdatedAt);
              if (!isLocalStale) {
                const mergedLocal = {
                  ...parsedLocal,
                  ...item,
                  title: item.title || parsedLocal.title,
                  folder: item.folder !== undefined ? item.folder : parsedLocal.folder,
                  playlistSlides: parsedLocal.playlistSlides,
                  slideData: parsedLocal.slideData || null
                };
                await hydrateLibraryAudioIfNeeded(mergedLocal);
                return this._restoreDeduplicatedSlideSnapshots(mergedLocal);
              }
            }
          }
        } catch (e) { }
      }

      // 2) 클라우드 보관함 6-채널 원본 볼트(cloud_share_vault) 저장 항목: 전체 채널을 무손실 복원
      if (sourceCollection !== 'shared_workspaces' && item._isVaultLayered && item.vaultKeys && typeof this._resolveVaultLayeredLibraryItem === 'function') {
        const vaultResolved = await this._resolveVaultLayeredLibraryItem(item, true);
        if (vaultResolved && vaultResolved._vaultLayerLoadFailed) {
          return vaultResolved;
        }
        if (vaultResolved && Array.isArray(vaultResolved.playlistSlides) && vaultResolved.playlistSlides.length > 0) {
          return this._restoreDeduplicatedSlideSnapshots(vaultResolved);
        }
      }
      if (sourceCollection !== 'shared_workspaces' && item.linkedShareId) {
        try {
          const sharedPkg = await this._firestoreRestReadDoc('shared_workspaces', String(item.linkedShareId), false, true);
          if (sharedPkg && ((Array.isArray(sharedPkg.playlistSlides) && sharedPkg.playlistSlides.length > 0) || sharedPkg.slideData)) {
            await this._ensureCloudShareAudioLoaded(sharedPkg);
            const mergedSharedOrigin = {
              ...sharedPkg,
              ...item,
              id: item.id,
              title: item.title || sharedPkg.title || '공유 수업 노트',
              folder: item.folder !== undefined ? item.folder : (sharedPkg.folder || ''),
              playlistSlides: sharedPkg.playlistSlides,
              slideData: sharedPkg.slideData || null,
              _hasLazyAudio: Boolean(sharedPkg._hasLazyAudio),
              _lazyAudioLoaded: Boolean(sharedPkg._lazyAudioLoaded)
            };
            if (item.id && !mergedSharedOrigin._hasLazyAudio) {
              const compOrigin = await this._compressJsonStringGzipBase64(this._stringifyWithDeduplicatedSnapshots(mergedSharedOrigin));
              await this._idbCacheSet('graphly_full_doc_' + item.id, compOrigin, 0).catch(() => { });
            }
            return this._restoreDeduplicatedSlideSnapshots(mergedSharedOrigin);
          }
        } catch (e) { }
      }
      if (!item._isChunked || !item._chunkCount || !item._chunkDocPrefix) {
        if (sourceCollection !== 'shared_workspaces' && item.id && typeof window !== 'undefined' && window.location && /^https?:$/i.test(window.location.protocol)) {
          try {
            const authHeaders = await this._buildFirestoreRestHeaders(false, true);
            const url = `https://firestore.googleapis.com/v1/projects/${this._firebaseProjectId}/databases/(default)/documents/user_library/${encodeURIComponent(item.id)}`;
            const r = await this._fetchFirestoreDocWithRetry(url, Object.keys(authHeaders).length ? { headers: authHeaders } : undefined);
            if (r && r.ok) {
              const d = await r.json();
              const dInfo = await this._decodeFirestoreDocPayload(d && d.fields && d.fields.jsonPayload);
              if (dInfo.ok && dInfo.utf8Text) {
                const parsed = JSON.parse(dInfo.utf8Text);
                if (parsed && parsed._isVaultLayered && parsed.vaultKeys && typeof this._resolveVaultLayeredLibraryItem === 'function') {
                  const mergedVaultManifest = { ...item, ...parsed };
                  const vaultResolved = await this._resolveVaultLayeredLibraryItem(mergedVaultManifest, true);
                  if (vaultResolved && vaultResolved._vaultLayerLoadFailed) {
                    return vaultResolved;
                  }
                  if (vaultResolved && Array.isArray(vaultResolved.playlistSlides) && vaultResolved.playlistSlides.length > 0) {
                    return this._restoreDeduplicatedSlideSnapshots(vaultResolved);
                  }
                } else if (parsed && parsed._isChunked && parsed._chunkCount && parsed._chunkDocPrefix) {
                  item = { ...item, ...parsed };
                } else if (parsed && ((Array.isArray(parsed.playlistSlides) && parsed.playlistSlides.length > 0) || parsed.slideData)) {
                  if (item.id && dInfo.cacheStr) {
                    await this._idbCacheSet('graphly_full_doc_' + item.id, dInfo.cacheStr, parsed.expiresAt || 0).catch(() => { });
                  }
                  const mergedSingle = { ...item, ...parsed };
                  await hydrateLibraryAudioIfNeeded(mergedSingle);
                  return this._restoreDeduplicatedSlideSnapshots(mergedSingle);
                } else if (parsed && parsed.linkedShareId && sourceCollection !== 'shared_workspaces') {
                  const sharedFromDoc = await this._firestoreRestReadDoc('shared_workspaces', String(parsed.linkedShareId), false, true);
                  if (sharedFromDoc && ((Array.isArray(sharedFromDoc.playlistSlides) && sharedFromDoc.playlistSlides.length > 0) || sharedFromDoc.slideData)) {
                    await this._ensureCloudShareAudioLoaded(sharedFromDoc);
                    return this._restoreDeduplicatedSlideSnapshots({
                      ...sharedFromDoc,
                      ...item,
                      ...parsed,
                      playlistSlides: sharedFromDoc.playlistSlides,
                      slideData: sharedFromDoc.slideData || null,
                      _hasLazyAudio: Boolean(sharedFromDoc._hasLazyAudio)
                    });
                  }
                }
              }
            }
          } catch (e) { }
        }
        if (!item._isChunked || !item._chunkCount || !item._chunkDocPrefix) return this._restoreDeduplicatedSlideSnapshots(item);
      }
      if (typeof window !== 'undefined' && window.location && !/^https?:$/i.test(window.location.protocol)) {
        return this._restoreDeduplicatedSlideSnapshots(item);
      }
      try {
        const preferredCol = item._chunkCollection || 'shared_workspaces';
        const fallbackCol = preferredCol === 'user_library' ? 'shared_workspaces' : 'user_library';
        const authHeaders = (preferredCol === 'user_library' || this.cloudUser)
          ? await this._buildFirestoreRestHeaders(false, preferredCol === 'user_library')
          : {};
        const expectedCount = Number(item._chunkCount) || 0;
        const indices = Array.from({ length: expectedCount }, (_, i) => i);
        const parts = await Promise.all(indices.map(async (idx) => {
          const chunkDocId = `${item._chunkDocPrefix}${idx}`;
          const primaryUrl = `https://firestore.googleapis.com/v1/projects/${this._firebaseProjectId}/databases/(default)/documents/${preferredCol}/${encodeURIComponent(chunkDocId)}`;
          const primaryOpts = (preferredCol === 'user_library' && Object.keys(authHeaders).length) ? { headers: authHeaders } : undefined;
          let r = await this._fetchFirestoreDocWithRetry(primaryUrl, primaryOpts);
          if ((!r || !r.ok) && r && (r.status === 404 || r.status === 403)) {
            const fallbackUrl = `https://firestore.googleapis.com/v1/projects/${this._firebaseProjectId}/databases/(default)/documents/${fallbackCol}/${encodeURIComponent(chunkDocId)}`;
            const fallbackOpts = (fallbackCol === 'user_library' && Object.keys(authHeaders).length) ? { headers: authHeaders } : undefined;
            r = await this._fetchFirestoreDocWithRetry(fallbackUrl, fallbackOpts);
          }
          if (!r || !r.ok) return null;
          const d = await r.json();
          return this._extractFirestoreChunkPart(d);
        }));
        // 🚨 [데이터 무결성 · 독성 캐시 원천 차단]: 모든 청크가 1개도 빠짐없이 수신된 경우에만 조립 및 IndexedDB 캐싱! (bytesValue & 레거시 stringValue 100% 호환)
        const joinedRes = await this._reassembleFirestoreChunkParts(parts, expectedCount);
        if (joinedRes.ok && joinedRes.utf8Text) {
          const fullItem = JSON.parse(joinedRes.utf8Text);
          const mergedFull = {
            ...fullItem,
            ...item,
            playlistSlides: fullItem.playlistSlides || item.playlistSlides || null,
            slideData: fullItem.slideData || item.slideData || null
          };
          if (item.id && joinedRes.cacheStr) {
            await this._idbCacheSet('graphly_full_doc_' + item.id, joinedRes.cacheStr, mergedFull.expiresAt || 0).catch(() => { });
          }
          await hydrateLibraryAudioIfNeeded(mergedFull);
          return this._restoreDeduplicatedSlideSnapshots(mergedFull);
        }
      } catch (e) { }
      return item;
    }

    // ============================================================================
    // 🗄️ [6-채널 원본 볼트(cloud_share_vault) 분해 · 선택 재조립 · 주소표(Vault Pointer) 코어 엔진]
    // - 클라우드 파일 저장 시 6개 채널(skeleton / prob / graph / ink / audio / snap)로 원본 1벌만 저장
    // - 공유 링크 추출 시 사본 복제(0바이트) 없이 허가된 채널의 26자 보안 난수 키만 담은 주소표 발급
    // - 덮어쓰기 저장 시 동일한 vaultKeys 유지 + vaultUpdatedAt 갱신으로 인쇄된 QR 코드에 수정사항 즉시 반영
    // ============================================================================
    _generateCloudVaultKeys() {
      return {
        skeletonKey: 'vlt_sk_' + this._generateSecureRandomAlphaNum(26),
        probKey: 'vlt_pr_' + this._generateSecureRandomAlphaNum(26),
        graphKey: 'vlt_gr_' + this._generateSecureRandomAlphaNum(26),
        inkKey: 'vlt_ik_' + this._generateSecureRandomAlphaNum(26),
        audioKey: 'vlt_au_' + this._generateSecureRandomAlphaNum(26),
        snapKey: 'vlt_sn_' + this._generateSecureRandomAlphaNum(26)
      };
    }

    _getExportFilterSignatureKey(filterOpts = null) {
      const f = filterOpts || {};
      const p = f.includeProblem !== false ? '1' : '0';
      const g = f.includeGraph !== false ? '1' : '0';
      const i = f.includeInk !== false ? '1' : '0';
      const a = f.includeAudio !== false ? '1' : '0';
      return `${p}${g}${i}${a}`;
    }

    _decomposeSlidesIntoVaultLayers(rawSlides, vaultUpdatedAt = Date.now()) {
      const sanitizedInput = Array.isArray(rawSlides)
        ? rawSlides.map((rs) => {
            if (!rs || typeof rs !== 'object') return rs;
            const keys = Object.keys(rs);
            let hasLeak = false;
            for (let i = 0; i < keys.length; i++) {
              if (this._isTransientSlideRuntimeKey(keys[i])) {
                hasLeak = true;
                break;
              }
            }
            if (!hasLeak) return rs;
            const cleanRoot = {};
            for (let i = 0; i < keys.length; i++) {
              const k = keys[i];
              if (!this._isTransientSlideRuntimeKey(k)) cleanRoot[k] = rs[k];
            }
            return cleanRoot;
          })
        : [];
      const slides = sanitizedInput.length > 0 ? JSON.parse(JSON.stringify(sanitizedInput)) : [];
      this._injectTempEmbeddedPdfBase64ForSlides(slides);
      const KNOWN_ROOT_KEYS = new Set([
        'version', 'slideTitle', 'timestamp', 'historyJson',
        'isGraphCovered', 'coveredGraphStateBackup', 'savedLayer2BoardPan',
        'suspendedPdfBoardState', 'retainedPdfAudioProbCard', 'isTempPdfProblemCard', 'graphSessionArchived',
        'graphCaseCounter', 'primaryProblemCard', 'extraProblems',
        'primaryGraphCard', 'extraGraphs', 'pdfPageBoardData', 'audioSyncData',
        'viewerSnapshotDataUrl', 'viewerSnapshotWidth', 'viewerSnapshotHeight',
        'viewerGraphHotspots', 'viewerStickerHotspots', 'viewerSmartBounds', '_viewerHiResRendered'
      ]);
      const GRAPH_HISTORY_KEYS = [
        'graphs', 'activeGraphIdx', 'usePiecewise', 'piecewiseBoundaries',
        'piecewiseFuncMap', 'piecewiseInclusions', 'isPiecewisePeriodic',
        'periodicStepY', 'isPiecewiseLocked', 'showInverseGuide',
        'dropLines', 'textLabels'
      ];

      const splitGraphSnapshotInk = (snapVal) => {
        if (!snapVal) return { cleanSnap: snapVal, strokes: null };
        if (typeof snapVal === 'object') {
          const cloned = JSON.parse(JSON.stringify(snapVal));
          const hasProp = Object.prototype.hasOwnProperty.call(cloned, 'graphInkStrokes');
          const strokes = Array.isArray(cloned.graphInkStrokes) ? cloned.graphInkStrokes : (hasProp ? [] : null);
          if (hasProp) cloned.graphInkStrokes = [];
          return { cleanSnap: cloned, strokes };
        }
        if (typeof snapVal === 'string') {
          try {
            const parsed = JSON.parse(snapVal);
            if (parsed && typeof parsed === 'object') {
              const hasProp = Object.prototype.hasOwnProperty.call(parsed, 'graphInkStrokes');
              const strokes = Array.isArray(parsed.graphInkStrokes) ? parsed.graphInkStrokes : (hasProp ? [] : null);
              if (hasProp) parsed.graphInkStrokes = [];
              return { cleanSnap: JSON.stringify(parsed), strokes };
            }
          } catch (e) { }
        }
        return { cleanSnap: snapVal, strokes: null };
      };

      const skeletonSlides = [];
      const probSlides = [];
      const graphSlides = [];
      const inkSlides = [];
      const snapSlides = [];
      const audioMap = {};

      let hasProbContent = false;
      let hasGraphContent = false;
      let hasInkContent = false;
      let hasAudioContent = false;
      let hasSnapContent = false;

      for (let idx = 0; idx < slides.length; idx++) {
        const s = slides[idx] || {};
        const extraRootFields = {};
        Object.keys(s).forEach((k) => {
          if (!KNOWN_ROOT_KEYS.has(k) && !this._isTransientSlideRuntimeKey(k)) {
            extraRootFields[k] = s[k];
          }
        });

        const hasHistoryJson = Boolean(s.historyJson);
        const historyWasString = (typeof s.historyJson === 'string');
        let hObj = null;
        if (hasHistoryJson) {
          try {
            hObj = historyWasString ? JSON.parse(s.historyJson) : JSON.parse(JSON.stringify(s.historyJson));
          } catch (e) {
            hObj = null;
          }
        }

        const historyBase = {};
        const historyGraph = {};
        let boardInkStrokes = [];
        const probStampsIndexed = [];
        const graphStampsIndexed = [];
        const inkStrokesIndexed = [];
        const stampCardInkMap = {};
        const probStickersIndexed = [];
        const graphStickersIndexed = [];
        const inkStickersIndexed = [];
        let hadBoardStickersProp = false;

        if (hObj && typeof hObj === 'object') {
          hadBoardStickersProp = Object.prototype.hasOwnProperty.call(hObj, 'boardStickers');
          Object.keys(hObj).forEach((hk) => {
            if (hk === 'inkStrokes') {
              if (Array.isArray(hObj.inkStrokes)) {
                hObj.inkStrokes.forEach((st, stIdx) => {
                  if (!st) return;
                  if (st.isProblemStamp) {
                    const cleanSt = JSON.parse(JSON.stringify(st));
                    if (cleanSt.graphStamp && Array.isArray(cleanSt.graphStamp.cardStrokes) && cleanSt.graphStamp.cardStrokes.length > 0) {
                      stampCardInkMap[stIdx] = cleanSt.graphStamp.cardStrokes;
                      cleanSt.graphStamp.cardStrokes = [];
                      hasInkContent = true;
                    }
                    probStampsIndexed.push({ order: stIdx, st: cleanSt });
                    hasProbContent = true;
                  } else if (st.isGraphStamp) {
                    const cleanSt = JSON.parse(JSON.stringify(st));
                    if (cleanSt.graphStamp && Array.isArray(cleanSt.graphStamp.cardStrokes) && cleanSt.graphStamp.cardStrokes.length > 0) {
                      stampCardInkMap[stIdx] = cleanSt.graphStamp.cardStrokes;
                      cleanSt.graphStamp.cardStrokes = [];
                      hasInkContent = true;
                    }
                    graphStampsIndexed.push({ order: stIdx, st: cleanSt });
                    hasGraphContent = true;
                  } else {
                    inkStrokesIndexed.push({ order: stIdx, st });
                    boardInkStrokes.push(st);
                  }
                });
              }
            } else if (hk === 'boardStickers') {
              if (Array.isArray(hObj.boardStickers)) {
                hObj.boardStickers.forEach((stk, stkIdx) => {
                  if (!stk) return;
                  if (stk.fromProblemStamp || stk.onPdfBoard) {
                    probStickersIndexed.push({ order: stkIdx, stk });
                  } else if ((stk.isStampedCardSticker && !stk.fromProblemStamp) || stk.target === 'graph') {
                    graphStickersIndexed.push({ order: stkIdx, stk });
                  } else {
                    inkStickersIndexed.push({ order: stkIdx, stk });
                  }
                });
              }
            } else if (GRAPH_HISTORY_KEYS.includes(hk)) {
              historyGraph[hk] = hObj[hk];
            } else {
              historyBase[hk] = hObj[hk];
            }
          });
        }

        // 1) Problem Layer 분해 (순수 문제 이미지/PDF 보드만 보존, 내부 필기는 ink 채널로 격리)
        let cleanPrimaryProb = null;
        let primaryProbInk = null;
        if (s.primaryProblemCard && typeof s.primaryProblemCard === 'object') {
          cleanPrimaryProb = JSON.parse(JSON.stringify(s.primaryProblemCard));
          primaryProbInk = Array.isArray(cleanPrimaryProb.problemInkStrokes) ? cleanPrimaryProb.problemInkStrokes : [];
          cleanPrimaryProb.problemInkStrokes = [];
          hasProbContent = true;
          if (primaryProbInk.length > 0) hasInkContent = true;
        }

        const cleanExtraProbs = [];
        const extraProbsInk = [];
        if (Array.isArray(s.extraProblems)) {
          s.extraProblems.forEach((ep) => {
            if (!ep || typeof ep !== 'object') {
              cleanExtraProbs.push(ep);
              extraProbsInk.push(null);
              return;
            }
            hasProbContent = true;
            const cp = JSON.parse(JSON.stringify(ep));
            const hadProbInkProp = Object.prototype.hasOwnProperty.call(cp, 'problemInkStrokes');
            const hadCardInkProp = Object.prototype.hasOwnProperty.call(cp, 'cardInkStrokes');
            const pStrokes = Array.isArray(cp.problemInkStrokes) ? cp.problemInkStrokes : [];
            const cStrokes = Array.isArray(cp.cardInkStrokes) ? cp.cardInkStrokes : [];
            if (pStrokes.length > 0 || cStrokes.length > 0) hasInkContent = true;
            if (hadProbInkProp) cp.problemInkStrokes = [];
            if (hadCardInkProp) cp.cardInkStrokes = [];
            cleanExtraProbs.push(cp);
            extraProbsInk.push({
              hadProbInkProp,
              hadCardInkProp,
              problemInkStrokes: pStrokes,
              cardInkStrokes: cStrokes
            });
          });
        }

        const cleanPdfBoard = s.pdfPageBoardData ? JSON.parse(JSON.stringify(s.pdfPageBoardData)) : null;
        if (cleanPdfBoard || probStickersIndexed.length > 0 || probStampsIndexed.length > 0) hasProbContent = true;

        probSlides.push({
          primaryProblemCard: cleanPrimaryProb,
          extraProblems: cleanExtraProbs,
          pdfPageBoardData: cleanPdfBoard,
          probStickersIndexed,
          probStampsIndexed
        });

        // 2) Graph Layer 분해 (순수 그래프 카드/스냅샷/백업/실시간 함수만 보존, 내부 필기는 ink 채널로 격리)
        let cleanPrimaryGraph = null;
        let primaryGraphInk = null;
        if (s.primaryGraphCard && typeof s.primaryGraphCard === 'object') {
          hasGraphContent = true;
          cleanPrimaryGraph = JSON.parse(JSON.stringify(s.primaryGraphCard));
          const gCardStrokes = Array.isArray(cleanPrimaryGraph.graphInkStrokes) ? cleanPrimaryGraph.graphInkStrokes : [];
          cleanPrimaryGraph.graphInkStrokes = [];

          let primarySnapStrokes = null;
          if (cleanPrimaryGraph.primaryGraphCardSnapshot) {
            const sp = splitGraphSnapshotInk(cleanPrimaryGraph.primaryGraphCardSnapshot);
            cleanPrimaryGraph.primaryGraphCardSnapshot = sp.cleanSnap;
            primarySnapStrokes = sp.strokes;
          }
          let cardDataSnapStrokes = null;
          if (cleanPrimaryGraph.graphCardData && cleanPrimaryGraph.graphCardData.graphSnapshot) {
            const sp2 = splitGraphSnapshotInk(cleanPrimaryGraph.graphCardData.graphSnapshot);
            cleanPrimaryGraph.graphCardData.graphSnapshot = sp2.cleanSnap;
            cardDataSnapStrokes = sp2.strokes;
          }
          if (
            gCardStrokes.length > 0 ||
            (Array.isArray(primarySnapStrokes) && primarySnapStrokes.length > 0) ||
            (Array.isArray(cardDataSnapStrokes) && cardDataSnapStrokes.length > 0)
          ) {
            hasInkContent = true;
          }
          primaryGraphInk = {
            graphInkStrokes: gCardStrokes,
            primarySnapStrokes,
            cardDataSnapStrokes
          };
        }

        const cleanExtraGraphs = [];
        const extraGraphsInk = [];
        if (Array.isArray(s.extraGraphs)) {
          s.extraGraphs.forEach((eg) => {
            if (!eg || typeof eg !== 'object') {
              cleanExtraGraphs.push(eg);
              extraGraphsInk.push(null);
              return;
            }
            hasGraphContent = true;
            const cg = JSON.parse(JSON.stringify(eg));
            const hadGraphInkProp = Object.prototype.hasOwnProperty.call(cg, 'graphInkStrokes');
            const hadCardInkProp = Object.prototype.hasOwnProperty.call(cg, 'cardInkStrokes');
            const gStrokes = Array.isArray(cg.graphInkStrokes) ? cg.graphInkStrokes : [];
            const cStrokes = Array.isArray(cg.cardInkStrokes) ? cg.cardInkStrokes : [];
            let snapStrokes = null;
            if (cg.graphSnapshot) {
              const sp = splitGraphSnapshotInk(cg.graphSnapshot);
              cg.graphSnapshot = sp.cleanSnap;
              snapStrokes = sp.strokes;
            }
            if (
              gStrokes.length > 0 ||
              cStrokes.length > 0 ||
              (Array.isArray(snapStrokes) && snapStrokes.length > 0)
            ) {
              hasInkContent = true;
            }
            if (hadGraphInkProp) cg.graphInkStrokes = [];
            if (hadCardInkProp) cg.cardInkStrokes = [];
            cleanExtraGraphs.push(cg);
            extraGraphsInk.push({
              hadGraphInkProp,
              hadCardInkProp,
              graphInkStrokes: gStrokes,
              cardInkStrokes: cStrokes,
              snapStrokes
            });
          });
        }

        const cleanCoveredBackup = s.coveredGraphStateBackup ? JSON.parse(JSON.stringify(s.coveredGraphStateBackup)) : null;
        if (
          cleanCoveredBackup ||
          graphStickersIndexed.length > 0 ||
          graphStampsIndexed.length > 0 ||
          (Array.isArray(historyGraph.graphs) && historyGraph.graphs.length > 0) ||
          (Array.isArray(historyGraph.dropLines) && historyGraph.dropLines.length > 0) ||
          (Array.isArray(historyGraph.textLabels) && historyGraph.textLabels.length > 0) ||
          Boolean(historyGraph.usePiecewise)
        ) {
          hasGraphContent = true;
        }

        graphSlides.push({
          primaryGraphCard: cleanPrimaryGraph,
          extraGraphs: cleanExtraGraphs,
          coveredGraphStateBackup: cleanCoveredBackup,
          historyGraph,
          graphStickersIndexed,
          graphStampsIndexed
        });

        // 3) Ink Layer 분해
        if (boardInkStrokes.length > 0 || inkStickersIndexed.length > 0 || Object.keys(stampCardInkMap).length > 0) {
          hasInkContent = true;
        }
        inkSlides.push({
          boardInkStrokes,
          inkStrokesIndexed,
          stampCardInkMap,
          inkStickersIndexed,
          primaryProblemInk: primaryProbInk,
          extraProblemsInk: extraProbsInk,
          primaryGraphInk,
          extraGraphsInk
        });

        // 4) Audio Layer 분해 (skeleton에는 durationMs 경량 스텁 메타만 남김)
        let audioStubMeta = null;
        if (s.audioSyncData && typeof s.audioSyncData === 'object') {
          const compactedAudio = (typeof this._compactAudioSyncData === 'function' && !s.audioSyncData._compact && !s.audioSyncData._isLazyAudioStub)
            ? this._compactAudioSyncData(s.audioSyncData, s)
            : s.audioSyncData;
          if (compactedAudio && !compactedAudio._isLazyAudioStub) {
            audioMap[idx] = compactedAudio;
            hasAudioContent = true;
          }
          if (Number(s.audioSyncData.durationMs) > 0) {
            audioStubMeta = {
              durationMs: s.audioSyncData.durationMs,
              stageW: s.audioSyncData.stageW || 1440,
              stageH: s.audioSyncData.stageH || 900,
              createdAt: s.audioSyncData.createdAt || vaultUpdatedAt
            };
          }
        }

        // 5) Snapshot Layer 분해 (무필기 PDF 통페이지는 __SAME_AS_PDF_BOARD__ 중복 제거 토큰으로 저장!)
        let snapEntry = null;
        const hasSnapProps = Boolean(
          s.viewerSnapshotDataUrl ||
          s.viewerSnapshotWidth !== undefined ||
          s.viewerSnapshotHeight !== undefined ||
          s.viewerGraphHotspots !== undefined ||
          s.viewerStickerHotspots !== undefined ||
          s.viewerSmartBounds !== undefined ||
          s._viewerHiResRendered !== undefined
        );
        if (hasSnapProps) {
          hasSnapContent = true;
          const dedupSnapUrl = (s.pdfPageBoardData && s.pdfPageBoardData.dataUrl && s.viewerSnapshotDataUrl === s.pdfPageBoardData.dataUrl)
            ? '__SAME_AS_PDF_BOARD__'
            : s.viewerSnapshotDataUrl;
          snapEntry = {};
          if (s.viewerSnapshotDataUrl !== undefined) snapEntry.viewerSnapshotDataUrl = dedupSnapUrl;
          if (s.viewerSnapshotWidth !== undefined) snapEntry.viewerSnapshotWidth = s.viewerSnapshotWidth;
          if (s.viewerSnapshotHeight !== undefined) snapEntry.viewerSnapshotHeight = s.viewerSnapshotHeight;
          if (s.viewerGraphHotspots !== undefined) snapEntry.viewerGraphHotspots = s.viewerGraphHotspots;
          if (s.viewerStickerHotspots !== undefined) snapEntry.viewerStickerHotspots = s.viewerStickerHotspots;
          if (s.viewerSmartBounds !== undefined) snapEntry.viewerSmartBounds = s.viewerSmartBounds;
          if (s._viewerHiResRendered !== undefined) snapEntry._viewerHiResRendered = s._viewerHiResRendered;
        }
        snapSlides.push(snapEntry);

        // 6) Skeleton Layer (좌표계·뷰포트·슬라이드 기본 뼈대)
        skeletonSlides.push({
          version: s.version || '2.0',
          slideTitle: s.slideTitle !== undefined ? s.slideTitle : '문항',
          timestamp: s.timestamp || vaultUpdatedAt,
          isGraphCovered: s.isGraphCovered !== undefined ? Boolean(s.isGraphCovered) : true,
          savedLayer2BoardPan: s.savedLayer2BoardPan || null,
          suspendedPdfBoardState: s.suspendedPdfBoardState || null,
          retainedPdfAudioProbCard: Boolean(s.retainedPdfAudioProbCard),
          isTempPdfProblemCard: Boolean(s.isTempPdfProblemCard),
          graphSessionArchived: Boolean(s.graphSessionArchived),
          graphCaseCounter: s.graphCaseCounter || 0,
          hasHistoryJson,
          historyWasString,
          hadBoardStickersProp,
          hadGraphHistoryKeys: Object.keys(historyGraph),
          historyBase,
          audioStubMeta,
          extraRootFields: Object.keys(extraRootFields).length > 0 ? extraRootFields : null
        });
      }

      const vaultPromoBanner = (typeof this.getEffectiveSharePromoBanner === 'function')
        ? this.getEffectiveSharePromoBanner()
        : null;

      return {
        skeleton: {
          v: 1,
          vaultUpdatedAt,
          slideCount: slides.length,
          _hasVaultPromoBanner: true,
          promoBanner: vaultPromoBanner,
          slides: skeletonSlides
        },
        prob: { v: 1, vaultUpdatedAt, slides: probSlides },
        graph: { v: 1, vaultUpdatedAt, slides: graphSlides },
        ink: { v: 1, vaultUpdatedAt, slides: inkSlides },
        audio: { v: 1, vaultUpdatedAt, audioMap },
        snap: { v: 1, vaultUpdatedAt, slides: snapSlides },
        presence: {
          sk: true,
          pr: hasProbContent,
          gr: hasGraphContent,
          ik: hasInkContent,
          au: hasAudioContent,
          sn: hasSnapContent
        }
      };
    }

    _recomposeSlidesFromVaultLayers(layers, filterOpts = null, audioVaultKey = '') {
      if (!layers || !layers.skeleton || !Array.isArray(layers.skeleton.slides)) {
        return [];
      }
      const incProb = !filterOpts || filterOpts.includeProblem !== false;
      const incGraph = !filterOpts || filterOpts.includeGraph !== false;
      const incInk = !filterOpts || filterOpts.includeInk !== false;
      const incAudio = !filterOpts || filterOpts.includeAudio !== false;

      const injectGraphSnapshotInk = (snapVal, strokes) => {
        if (!snapVal || !Array.isArray(strokes)) return snapVal;
        if (typeof snapVal === 'object') {
          const cloned = JSON.parse(JSON.stringify(snapVal));
          cloned.graphInkStrokes = JSON.parse(JSON.stringify(strokes));
          return cloned;
        }
        if (typeof snapVal === 'string') {
          try {
            const parsed = JSON.parse(snapVal);
            if (parsed && typeof parsed === 'object') {
              parsed.graphInkStrokes = JSON.parse(JSON.stringify(strokes));
              return JSON.stringify(parsed);
            }
          } catch (e) { }
        }
        return snapVal;
      };

      const skSlides = layers.skeleton.slides;
      const prSlides = (incProb && layers.prob && Array.isArray(layers.prob.slides)) ? layers.prob.slides : null;
      const grSlides = (incGraph && layers.graph && Array.isArray(layers.graph.slides)) ? layers.graph.slides : null;
      const ikSlides = (incInk && layers.ink && Array.isArray(layers.ink.slides)) ? layers.ink.slides : null;
      const snSlides = (incProb && incGraph && incInk && layers.snap && Array.isArray(layers.snap.slides)) ? layers.snap.slides : null;
      const audioMap = (incAudio && layers.audio && layers.audio.audioMap && typeof layers.audio.audioMap === 'object')
        ? layers.audio.audioMap
        : null;

      const outSlides = [];
      for (let idx = 0; idx < skSlides.length; idx++) {
        const sk = skSlides[idx] || {};
        const pr = prSlides ? prSlides[idx] : null;
        const gr = grSlides ? grSlides[idx] : null;
        const ik = ikSlides ? ikSlides[idx] : null;
        const sn = snSlides ? snSlides[idx] : null;

        const slide = sk.extraRootFields ? JSON.parse(JSON.stringify(sk.extraRootFields)) : {};
        this._deleteAllSlideRuntimeProps(slide);
        slide.version = sk.version || '2.0';
        slide.slideTitle = sk.slideTitle !== undefined ? sk.slideTitle : '문항';
        slide.timestamp = sk.timestamp || Date.now();
        slide.isGraphCovered = sk.isGraphCovered !== undefined ? Boolean(sk.isGraphCovered) : true;
        slide.coveredGraphStateBackup = null;
        slide.savedLayer2BoardPan = sk.savedLayer2BoardPan ? JSON.parse(JSON.stringify(sk.savedLayer2BoardPan)) : null;
        slide.suspendedPdfBoardState = sk.suspendedPdfBoardState ? JSON.parse(JSON.stringify(sk.suspendedPdfBoardState)) : null;
        slide.retainedPdfAudioProbCard = Boolean(sk.retainedPdfAudioProbCard);
        slide.isTempPdfProblemCard = Boolean(sk.isTempPdfProblemCard);
        slide.graphSessionArchived = Boolean(sk.graphSessionArchived);
        slide.graphCaseCounter = sk.graphCaseCounter || 0;

        // 1) Problem 복원 + (필기 허용 시) 문제 필기 결합
        if (incProb && pr) {
          slide.primaryProblemCard = pr.primaryProblemCard ? JSON.parse(JSON.stringify(pr.primaryProblemCard)) : null;
          slide.extraProblems = Array.isArray(pr.extraProblems) ? JSON.parse(JSON.stringify(pr.extraProblems)) : [];
          slide.pdfPageBoardData = pr.pdfPageBoardData ? JSON.parse(JSON.stringify(pr.pdfPageBoardData)) : null;

          if (incInk && ik) {
            if (slide.primaryProblemCard) {
              slide.primaryProblemCard.problemInkStrokes = Array.isArray(ik.primaryProblemInk)
                ? JSON.parse(JSON.stringify(ik.primaryProblemInk))
                : [];
            }
            if (Array.isArray(slide.extraProblems) && Array.isArray(ik.extraProblemsInk)) {
              slide.extraProblems.forEach((ep, k) => {
                const epInk = ik.extraProblemsInk[k];
                if (!ep || !epInk) return;
                if (epInk.hadProbInkProp) {
                  ep.problemInkStrokes = JSON.parse(JSON.stringify(epInk.problemInkStrokes || []));
                }
                if (epInk.hadCardInkProp || Array.isArray(epInk.cardInkStrokes)) {
                  ep.cardInkStrokes = JSON.parse(JSON.stringify(epInk.cardInkStrokes || []));
                }
              });
            }
          } else {
            if (slide.primaryProblemCard) {
              slide.primaryProblemCard.problemInkStrokes = [];
              if (!incInk) {
                this._resetStickerArrayRevealedState(slide.primaryProblemCard.problemCardStickers);
              }
            }
            slide.extraProblems.forEach((ep) => {
              if (ep) {
                ep.problemInkStrokes = [];
                ep.cardInkStrokes = [];
                if (!incInk) {
                  this._resetStickerArrayRevealedState(ep.cardStickers);
                }
              }
            });
          }
        } else {
          slide.primaryProblemCard = null;
          slide.extraProblems = [];
          slide.pdfPageBoardData = null;
        }

        // 2) Graph 복원 + (필기 허용 시) 그래프 필기 결합
        if (incGraph && gr) {
          slide.primaryGraphCard = gr.primaryGraphCard ? JSON.parse(JSON.stringify(gr.primaryGraphCard)) : null;
          slide.extraGraphs = Array.isArray(gr.extraGraphs) ? JSON.parse(JSON.stringify(gr.extraGraphs)) : [];
          slide.coveredGraphStateBackup = gr.coveredGraphStateBackup ? JSON.parse(JSON.stringify(gr.coveredGraphStateBackup)) : null;

          if (incInk && ik) {
            if (slide.primaryGraphCard && ik.primaryGraphInk) {
              slide.primaryGraphCard.graphInkStrokes = JSON.parse(JSON.stringify(ik.primaryGraphInk.graphInkStrokes || []));
              if (slide.primaryGraphCard.primaryGraphCardSnapshot && Array.isArray(ik.primaryGraphInk.primarySnapStrokes)) {
                slide.primaryGraphCard.primaryGraphCardSnapshot = injectGraphSnapshotInk(
                  slide.primaryGraphCard.primaryGraphCardSnapshot,
                  ik.primaryGraphInk.primarySnapStrokes
                );
              }
              if (slide.primaryGraphCard.graphCardData && slide.primaryGraphCard.graphCardData.graphSnapshot && Array.isArray(ik.primaryGraphInk.cardDataSnapStrokes)) {
                slide.primaryGraphCard.graphCardData.graphSnapshot = injectGraphSnapshotInk(
                  slide.primaryGraphCard.graphCardData.graphSnapshot,
                  ik.primaryGraphInk.cardDataSnapStrokes
                );
              }
            }
            if (Array.isArray(slide.extraGraphs) && Array.isArray(ik.extraGraphsInk)) {
              slide.extraGraphs.forEach((eg, k) => {
                const egInk = ik.extraGraphsInk[k];
                if (!eg || !egInk) return;
                if (egInk.hadGraphInkProp) {
                  eg.graphInkStrokes = JSON.parse(JSON.stringify(egInk.graphInkStrokes || []));
                }
                if (egInk.hadCardInkProp || Array.isArray(egInk.cardInkStrokes)) {
                  eg.cardInkStrokes = JSON.parse(JSON.stringify(egInk.cardInkStrokes || []));
                }
                if (eg.graphSnapshot && Array.isArray(egInk.snapStrokes)) {
                  eg.graphSnapshot = injectGraphSnapshotInk(eg.graphSnapshot, egInk.snapStrokes);
                }
              });
            }
          } else {
            if (slide.primaryGraphCard) {
              slide.primaryGraphCard.graphInkStrokes = [];
              if (!incInk) {
                this._resetStickerArrayRevealedState(slide.primaryGraphCard.graphCardStickers);
                if (slide.primaryGraphCard.primaryGraphCardSnapshot) {
                  slide.primaryGraphCard.primaryGraphCardSnapshot = this._stripGraphSnapshotInkValue(slide.primaryGraphCard.primaryGraphCardSnapshot);
                }
                if (slide.primaryGraphCard.graphCardData && slide.primaryGraphCard.graphCardData.graphSnapshot) {
                  slide.primaryGraphCard.graphCardData.graphSnapshot = this._stripGraphSnapshotInkValue(slide.primaryGraphCard.graphCardData.graphSnapshot);
                }
              }
            }
            slide.extraGraphs.forEach((eg) => {
              if (eg) {
                eg.graphInkStrokes = [];
                eg.cardInkStrokes = [];
                if (!incInk) {
                  this._resetStickerArrayRevealedState(eg.cardStickers);
                  if (eg.graphSnapshot) {
                    eg.graphSnapshot = this._stripGraphSnapshotInkValue(eg.graphSnapshot);
                  }
                }
              }
            });
            if (!incInk && slide.coveredGraphStateBackup) {
              slide.coveredGraphStateBackup = this._stripGraphSnapshotInkValue(slide.coveredGraphStateBackup);
            }
          }
        } else {
          slide.primaryGraphCard = null;
          slide.extraGraphs = [];
          slide.coveredGraphStateBackup = null;
        }

        // 3) HistoryJson 재조립
        let recomposedHistoryObj = null;
        if (sk.hasHistoryJson) {
          const hObj = sk.historyBase ? JSON.parse(JSON.stringify(sk.historyBase)) : {};
          recomposedHistoryObj = hObj;
          if (incGraph && gr && gr.historyGraph && typeof gr.historyGraph === 'object') {
            Object.keys(gr.historyGraph).forEach((gk) => {
              hObj[gk] = JSON.parse(JSON.stringify(gr.historyGraph[gk]));
            });
          } else {
            const origGraphKeys = Array.isArray(sk.hadGraphHistoryKeys) ? sk.hadGraphHistoryKeys : [];
            if (origGraphKeys.includes('activeGraphIdx')) hObj.activeGraphIdx = -1;
            if (origGraphKeys.includes('piecewiseBoundaries')) hObj.piecewiseBoundaries = [];
            if (origGraphKeys.includes('piecewiseFuncMap')) hObj.piecewiseFuncMap = [];
            if (origGraphKeys.includes('piecewiseInclusions')) hObj.piecewiseInclusions = [];
            if (origGraphKeys.includes('isPiecewisePeriodic')) hObj.isPiecewisePeriodic = false;
            if (origGraphKeys.includes('periodicStepY')) hObj.periodicStepY = 0;
            if (origGraphKeys.includes('isPiecewiseLocked')) hObj.isPiecewiseLocked = false;
            if (origGraphKeys.includes('showInverseGuide')) hObj.showInverseGuide = false;
            hObj.graphs = [];
            hObj.dropLines = [];
            hObj.textLabels = [];
            hObj.usePiecewise = false;
          }

          const hasIndexedStrokes = Boolean(
            (pr && Array.isArray(pr.probStampsIndexed)) ||
            (gr && Array.isArray(gr.graphStampsIndexed)) ||
            (ik && Array.isArray(ik.inkStrokesIndexed))
          );
          if (hasIndexedStrokes) {
            const combinedStrokes = [];
            const cardInkMap = (incInk && ik && ik.stampCardInkMap && typeof ik.stampCardInkMap === 'object')
              ? ik.stampCardInkMap
              : null;
            if (incProb && pr && Array.isArray(pr.probStampsIndexed)) {
              pr.probStampsIndexed.forEach(entry => {
                if (!entry || !entry.st) return;
                const clonedSt = JSON.parse(JSON.stringify(entry.st));
                if (cardInkMap && Array.isArray(cardInkMap[entry.order]) && clonedSt.graphStamp) {
                  clonedSt.graphStamp.cardStrokes = JSON.parse(JSON.stringify(cardInkMap[entry.order]));
                } else if (!incInk && clonedSt.graphStamp) {
                  clonedSt.graphStamp.cardStrokes = [];
                  if (clonedSt.graphStamp.snap && typeof clonedSt.graphStamp.snap === 'object') {
                    clonedSt.graphStamp.snap.graphInkStrokes = [];
                  }
                }
                combinedStrokes.push({ order: entry.order || 0, st: clonedSt });
              });
            }
            if (incGraph && gr && Array.isArray(gr.graphStampsIndexed)) {
              gr.graphStampsIndexed.forEach(entry => {
                if (!entry || !entry.st) return;
                const clonedSt = JSON.parse(JSON.stringify(entry.st));
                if (cardInkMap && Array.isArray(cardInkMap[entry.order]) && clonedSt.graphStamp) {
                  clonedSt.graphStamp.cardStrokes = JSON.parse(JSON.stringify(cardInkMap[entry.order]));
                } else if (!incInk && clonedSt.graphStamp) {
                  clonedSt.graphStamp.cardStrokes = [];
                  if (clonedSt.graphStamp.snap && typeof clonedSt.graphStamp.snap === 'object') {
                    clonedSt.graphStamp.snap.graphInkStrokes = [];
                  }
                }
                combinedStrokes.push({ order: entry.order || 0, st: clonedSt });
              });
            }
            if (incInk && ik && Array.isArray(ik.inkStrokesIndexed)) {
              ik.inkStrokesIndexed.forEach(entry => {
                if (!entry || !entry.st) return;
                combinedStrokes.push({ order: entry.order || 0, st: JSON.parse(JSON.stringify(entry.st)) });
              });
            }
            combinedStrokes.sort((a, b) => (a.order || 0) - (b.order || 0));
            hObj.inkStrokes = combinedStrokes.map(entry => entry.st);
          } else {
            hObj.inkStrokes = (incInk && ik && Array.isArray(ik.boardInkStrokes))
              ? JSON.parse(JSON.stringify(ik.boardInkStrokes))
              : [];
          }

          const combinedStickers = [];
          if (incProb && pr && Array.isArray(pr.probStickersIndexed)) {
            combinedStickers.push(...pr.probStickersIndexed);
          }
          if (incGraph && gr && Array.isArray(gr.graphStickersIndexed)) {
            combinedStickers.push(...gr.graphStickersIndexed);
          }
          if (incInk && ik && Array.isArray(ik.inkStickersIndexed)) {
            combinedStickers.push(...ik.inkStickersIndexed);
          }
          if (sk.hadBoardStickersProp || combinedStickers.length > 0) {
            combinedStickers.sort((a, b) => (a.order || 0) - (b.order || 0));
            hObj.boardStickers = combinedStickers.map(entry => JSON.parse(JSON.stringify(entry.stk)));
            if (!incInk) {
              this._resetStickerArrayRevealedState(hObj.boardStickers);
            }
          }

          // 그래프만 단독 공유 시(!incProb && !incInk && incGraph) 칠판 덮개 아래 백업된 실시간 그래프 자동 언커버 (칠판 위 박제된 그래프 스탬프가 없을 때만)
          const hasBoardGraphStamp = Array.isArray(hObj.inkStrokes) && hObj.inkStrokes.some(st => st && st.isGraphStamp && !st.isProblemStamp);
          if (!incProb && !incInk && incGraph && slide.isGraphCovered && !hasBoardGraphStamp && !slide.primaryGraphCard && (!slide.extraGraphs || slide.extraGraphs.length === 0)) {
            if ((!hObj.graphs || hObj.graphs.length === 0) && slide.coveredGraphStateBackup && Array.isArray(slide.coveredGraphStateBackup.graphs) && slide.coveredGraphStateBackup.graphs.length > 0) {
              hObj.graphs = JSON.parse(JSON.stringify(slide.coveredGraphStateBackup.graphs));
            }
            slide.isGraphCovered = false;
          }

          slide.historyJson = sk.historyWasString ? JSON.stringify(hObj) : hObj;
        } else {
          slide.historyJson = null;
        }

        // 4) Audio 복원 또는 온디맨드 Lazy Stub 장착
        if (!incAudio) {
          slide.audioSyncData = null;
        } else if (audioMap && audioMap[idx]) {
          const rawAud = JSON.parse(JSON.stringify(audioMap[idx]));
          slide.audioSyncData = (!incProb || !incGraph || !incInk)
            ? this._applyExportFilterToAudioSyncData(rawAud, { includeProblem: incProb, includeGraph: incGraph, includeInk: incInk })
            : rawAud;
        } else if (audioVaultKey && sk.audioStubMeta && Number(sk.audioStubMeta.durationMs) > 0) {
          slide.audioSyncData = {
            durationMs: sk.audioStubMeta.durationMs,
            stageW: sk.audioStubMeta.stageW || 1440,
            stageH: sk.audioStubMeta.stageH || 900,
            createdAt: sk.audioStubMeta.createdAt || Date.now(),
            _isLazyAudioStub: true,
            _lazySlideIdx: idx
          };
        } else {
          slide.audioSyncData = null;
        }

        if (incProb && !incGraph) {
          this._restoreProblemBoardStateWhenGraphExcluded(slide, recomposedHistoryObj, Boolean(slide.audioSyncData));
          if (!incInk && !slide.audioSyncData) {
            this._realignProblemOnlyBoardCamera(slide, recomposedHistoryObj);
          }
          if (recomposedHistoryObj && sk.historyWasString) {
            slide.historyJson = JSON.stringify(recomposedHistoryObj);
          }
        }

        // 5) Snapshot 복원 (전체 통합본 공유 시 0.00초 즉시 오픈용)
        if (sn && typeof sn === 'object') {
          const clonedSn = JSON.parse(JSON.stringify(sn));
          Object.keys(clonedSn).forEach((skKey) => {
            slide[skKey] = clonedSn[skKey];
          });
        }

        outSlides.push(slide);
      }

      const wrapper = { playlistSlides: outSlides, exportFilter: filterOpts || null };
      this._restoreDeduplicatedSlideSnapshots(wrapper);
      return wrapper.playlistSlides;
    }

    async _prepareCloudVaultCompressedBundle(slides, vaultUpdatedAt = Date.now()) {
      const decomposed = this._decomposeSlidesIntoVaultLayers(slides, vaultUpdatedAt);
      const channelSpecs = [
        { code: 'sk', prop: 'skeleton', keyProp: 'skeletonKey' },
        { code: 'pr', prop: 'prob', keyProp: 'probKey' },
        { code: 'gr', prop: 'graph', keyProp: 'graphKey' },
        { code: 'ik', prop: 'ink', keyProp: 'inkKey' },
        { code: 'au', prop: 'audio', keyProp: 'audioKey' },
        { code: 'sn', prop: 'snap', keyProp: 'snapKey' }
      ];
      const CHUNK_LIMIT = 950000;
      const preparedLayers = {};
      const vaultLayerMeta = {};
      let totalByteSize = 0;
      let totalRawByteSize = 0;

      await Promise.all(channelSpecs.map(async (spec) => {
        const exists = Boolean(decomposed.presence[spec.code]);
        if (!exists) {
          vaultLayerMeta[spec.code] = { exists: false, chunks: 0, bytes: 0 };
          return;
        }
        const rawJson = JSON.stringify(decomposed[spec.prop]);
        const packed = await this._compressUtf8StringToCloudPayload(rawJson);
        const rawBytes = packed.rawByteLength;
        const netBytes = packed.byteLength;
        const chunks = netBytes > CHUNK_LIMIT
          ? this._splitUint8ArrayIntoFirestoreChunks(packed.bytes, CHUNK_LIMIT)
          : null;
        if (chunks && chunks.length > 999) {
          throw new Error('VAULT_LAYER_CHUNK_LIMIT_EXCEEDED');
        }
        preparedLayers[spec.code] = {
          code: spec.code,
          keyProp: spec.keyProp,
          vaultUpdatedAt,
          bytes: packed.bytes,
          b64: packed.b64,
          cacheStr: packed.cacheStr,
          chunks,
          chunkCount: chunks ? chunks.length : 0,
          byteSize: netBytes,
          rawByteSize: rawBytes
        };
        vaultLayerMeta[spec.code] = {
          exists: true,
          chunks: chunks ? chunks.length : 0,
          bytes: netBytes
        };
        totalByteSize += netBytes;
        totalRawByteSize += rawBytes;
      }));

      return {
        vaultUpdatedAt,
        preparedLayers,
        vaultLayerMeta,
        totalByteSize,
        totalRawByteSize
      };
    }

    async _writeCloudVaultSingleLayer(vaultKey, layerPrep, prevChunkCount = 0, baseUid = '') {
      const effUid = baseUid || ((this.cloudUser && this.cloudUser.uid) ? this.cloudUser.uid : 'anonymous');
      const chunkOwnerUid = `chunk_${effUid}`;
      const newChunkCount = (layerPrep && layerPrep.chunks) ? layerPrep.chunks.length : 0;

      if (!layerPrep) {
        if (!vaultKey) return;
        const emptyMarker = '{"_emptyVaultLayer":true}';
        await this._firestoreRestWriteSingleDoc('cloud_share_vault', vaultKey, emptyMarker, {
          ownerUid: effUid,
          expireAtMs: 0
        });
        if (prevChunkCount > 0) {
          const cleanTasks = [];
          for (let ci = 0; ci < prevChunkCount; ci++) {
            cleanTasks.push(this._firestoreRestDeleteDoc('cloud_share_vault', `${vaultKey}_part_${ci}`).catch(() => { }));
          }
          await Promise.all(cleanTasks);
        }
        if (typeof this._idbCacheSet === 'function') {
          await this._idbCacheSet('graphly_vault_layer_' + vaultKey, emptyMarker, 0).catch(() => { });
        }
        return;
      }

      if (newChunkCount > 0 && Array.isArray(layerPrep.chunks)) {
        const BATCH_SIZE = 3;
        for (let b = 0; b < newChunkCount; b += BATCH_SIZE) {
          const batchSlice = layerPrep.chunks.slice(b, b + BATCH_SIZE);
          await Promise.all(batchSlice.map((cBytes, localIdx) => {
            const idx = b + localIdx;
            return this._firestoreRestWriteSingleDoc(
              'cloud_share_vault',
              `${vaultKey}_part_${idx}`,
              '',
              { bytesPayload: cBytes, ownerUid: chunkOwnerUid, expireAtMs: 0 }
            );
          }));
        }
        const manifestPayload = JSON.stringify({
          _isVaultChunkManifest: true,
          _binaryChunks: true,
          vaultKey,
          chunkCount: newChunkCount,
          byteSize: layerPrep.byteSize,
          vaultUpdatedAt: Number(layerPrep.vaultUpdatedAt) || Date.now(),
          updatedAt: Date.now()
        });
        await this._firestoreRestWriteSingleDoc('cloud_share_vault', vaultKey, manifestPayload, {
          ownerUid: effUid,
          expireAtMs: 0
        });
      } else {
        await this._firestoreRestWriteSingleDoc('cloud_share_vault', vaultKey, '', {
          bytesBase64: layerPrep.b64,
          bytesPayload: layerPrep.bytes,
          ownerUid: effUid,
          expireAtMs: 0
        });
      }

      // 덮어쓰기 시 이전에 분할 청크가 더 많았으면 남은 꼬리 청크 자동 청소
      if (prevChunkCount > newChunkCount) {
        const tailCleanTasks = [];
        for (let ci = newChunkCount; ci < prevChunkCount; ci++) {
          tailCleanTasks.push(this._firestoreRestDeleteDoc('cloud_share_vault', `${vaultKey}_part_${ci}`).catch(() => { }));
        }
        if (tailCleanTasks.length) {
          await Promise.all(tailCleanTasks);
        }
      }

      if (typeof this._idbCacheSet === 'function' && layerPrep.cacheStr) {
        await this._idbCacheSet('graphly_vault_layer_' + vaultKey, layerPrep.cacheStr, 0).catch(() => { });
      }
    }

    async _deleteCloudVaultSingleLayer(vaultKey, maxChunkCount = 0) {
      if (!vaultKey) return;
      if (typeof this._idbCacheDelete === 'function') {
        await this._idbCacheDelete('graphly_vault_layer_' + vaultKey).catch(() => { });
      }
      let effChunks = Math.max(0, Number(maxChunkCount) || 0);
      if (typeof window !== 'undefined' && window.location && /^https?:$/i.test(window.location.protocol)) {
        try {
          const url = `https://firestore.googleapis.com/v1/projects/${this._firebaseProjectId}/databases/(default)/documents/cloud_share_vault/${encodeURIComponent(vaultKey)}`;
          const r = await fetch(url);
          if (r && r.ok) {
            const d = await r.json();
            const dInfo = await this._decodeFirestoreDocPayload(d && d.fields && d.fields.jsonPayload);
            if (dInfo.ok && dInfo.utf8Text) {
              const parsed = JSON.parse(dInfo.utf8Text);
              if (parsed && parsed._isVaultChunkManifest && Number(parsed.chunkCount) > 0) {
                effChunks = Math.max(effChunks, Number(parsed.chunkCount) || 0);
              }
            }
          }
        } catch (_) { }
      }
      const delTasks = [this._firestoreRestDeleteDoc('cloud_share_vault', vaultKey).catch(() => { })];
      for (let i = 0; i < effChunks; i++) {
        delTasks.push(this._firestoreRestDeleteDoc('cloud_share_vault', `${vaultKey}_part_${i}`).catch(() => { }));
      }
      await Promise.all(delTasks);
    }

    async _deleteCloudVaultLayersFromServer(item) {
      if (!item || !item.vaultKeys || typeof item.vaultKeys !== 'object') return;
      const vk = item.vaultKeys;
      const meta = (item.vaultLayerMeta && typeof item.vaultLayerMeta === 'object') ? item.vaultLayerMeta : {};
      const pairs = [
        [vk.skeletonKey, meta.sk && meta.sk.chunks],
        [vk.probKey, meta.pr && meta.pr.chunks],
        [vk.graphKey, meta.gr && meta.gr.chunks],
        [vk.inkKey, meta.ik && meta.ik.chunks],
        [vk.audioKey, meta.au && meta.au.chunks],
        [vk.snapKey, meta.sn && meta.sn.chunks]
      ];
      await Promise.all(pairs.map(([key, cnt]) => key ? this._deleteCloudVaultSingleLayer(key, cnt) : Promise.resolve()));
    }

    async _readCloudVaultLayerData(vaultKey, skipLocalCache = false, outStatus = null) {
      if (outStatus && typeof outStatus === 'object') outStatus.failed = false;
      if (!vaultKey) return null;
      if (!skipLocalCache && typeof this._idbCacheGet === 'function') {
        try {
          const cachedStr = await this._idbCacheGet('graphly_vault_layer_' + vaultKey);
          if (cachedStr) {
            const uncomp = typeof cachedStr === 'string'
              ? await this._decompressJsonStringGzipBase64(cachedStr)
              : JSON.stringify(cachedStr);
            const parsed = typeof uncomp === 'string' ? JSON.parse(uncomp) : uncomp;
            if (parsed && !parsed._isVaultChunkManifest) {
              return parsed._emptyVaultLayer ? null : parsed;
            }
          }
        } catch (e) { }
      }

      if (typeof window !== 'undefined' && window.location && !/^https?:$/i.test(window.location.protocol)) {
        return null;
      }

      try {
        const rootUrl = `https://firestore.googleapis.com/v1/projects/${this._firebaseProjectId}/databases/(default)/documents/cloud_share_vault/${encodeURIComponent(vaultKey)}`;
        const res = await this._fetchFirestoreDocWithRetry(rootUrl);
        if (!res || !res.ok) {
          if (outStatus && typeof outStatus === 'object') outStatus.failed = true;
          return null;
        }
        const data = await res.json();
        const rootInfo = await this._decodeFirestoreDocPayload(data && data.fields && data.fields.jsonPayload);
        if (!rootInfo.ok || !rootInfo.utf8Text) {
          if (outStatus && typeof outStatus === 'object') outStatus.failed = true;
          return null;
        }

        const parsedRoot = JSON.parse(rootInfo.utf8Text);

        if (parsedRoot && parsedRoot._isVaultChunkManifest && Number(parsedRoot.chunkCount) > 0) {
          const expectedCount = Number(parsedRoot.chunkCount) || 0;
          const indices = Array.from({ length: expectedCount }, (_, i) => i);
          const parts = await Promise.all(indices.map(async (idx) => {
            const partUrl = `https://firestore.googleapis.com/v1/projects/${this._firebaseProjectId}/databases/(default)/documents/cloud_share_vault/${encodeURIComponent(`${vaultKey}_part_${idx}`)}`;
            const r = await this._fetchFirestoreDocWithRetry(partUrl);
            if (!r || !r.ok) return null;
            const d = await r.json();
            return this._extractFirestoreChunkPart(d);
          }));
          const joinedRes = await this._reassembleFirestoreChunkParts(parts, expectedCount);
          if (!joinedRes.ok || !joinedRes.utf8Text) {
            if (outStatus && typeof outStatus === 'object') outStatus.failed = true;
            return null;
          }
          const fullLayerObj = JSON.parse(joinedRes.utf8Text);
          if (typeof this._idbCacheSet === 'function' && joinedRes.cacheStr) {
            await this._idbCacheSet('graphly_vault_layer_' + vaultKey, joinedRes.cacheStr, 0).catch(() => { });
          }
          return fullLayerObj;
        }

        if (typeof this._idbCacheSet === 'function' && rootInfo.cacheStr) {
          await this._idbCacheSet('graphly_vault_layer_' + vaultKey, rootInfo.cacheStr, 0).catch(() => { });
        }
        return (parsedRoot && parsedRoot._emptyVaultLayer) ? null : parsedRoot;
      } catch (_) {
        if (outStatus && typeof outStatus === 'object') outStatus.failed = true;
        return null;
      }
    }

    async _resolveVaultPointerSharePackage(pointerPkg, skipLocalCache = false) {
      if (!pointerPkg || !pointerPkg.vaultRefs) return pointerPkg;
      const refs = pointerPkg.vaultRefs;
      if (!refs.skeletonKey) {
        return { ...pointerPkg, _vaultOriginDeleted: true, playlistSlides: [] };
      }

      const [skeletonData, probData, graphData, inkData, snapData] = await Promise.all([
        this._readCloudVaultLayerData(refs.skeletonKey, skipLocalCache),
        refs.probKey ? this._readCloudVaultLayerData(refs.probKey, skipLocalCache) : Promise.resolve(null),
        refs.graphKey ? this._readCloudVaultLayerData(refs.graphKey, skipLocalCache) : Promise.resolve(null),
        refs.inkKey ? this._readCloudVaultLayerData(refs.inkKey, skipLocalCache) : Promise.resolve(null),
        refs.snapKey ? this._readCloudVaultLayerData(refs.snapKey, skipLocalCache) : Promise.resolve(null)
      ]);

      if (!skeletonData || !Array.isArray(skeletonData.slides)) {
        return {
          ...pointerPkg,
          _vaultOriginDeleted: true,
          playlistSlides: []
        };
      }

      const effFilter = pointerPkg.exportFilter || {
        includeProblem: Boolean(refs.probKey),
        includeGraph: Boolean(refs.graphKey),
        includeInk: Boolean(refs.inkKey),
        includeAudio: Boolean(refs.audioKey)
      };
      const slides = this._recomposeSlidesFromVaultLayers(
        { skeleton: skeletonData, prob: probData, graph: graphData, ink: inkData, snap: snapData, audio: null },
        effFilter,
        refs.audioKey || ''
      );
      const hasAudioStub = Boolean(
        refs.audioKey && slides.some(s => s && s.audioSyncData && s.audioSyncData._isLazyAudioStub)
      );

      const skStamp = Number(skeletonData.vaultUpdatedAt) || 0;
      const ptrStamp = Number(pointerPkg.vaultUpdatedAt) || 0;
      const wasOverwrittenAfterShare = ptrStamp > 0
        ? (skStamp > 0 && skStamp !== ptrStamp)
        : (skStamp > 0 && skStamp > Number(pointerPkg.createdAt || 0));
      const resolvedPromoBanner = (skeletonData._hasVaultPromoBanner && wasOverwrittenAfterShare)
        ? (skeletonData.promoBanner || null)
        : pointerPkg.promoBanner;

      const assembled = {
        ...pointerPkg,
        promoBanner: resolvedPromoBanner,
        playlistSlides: slides,
        isPlaylist: slides.length > 1 || Boolean(pointerPkg.isPlaylist),
        slideCount: slides.length,
        _fromVaultPointer: true,
        _vaultSkeletonKey: refs.skeletonKey,
        _vaultAudioKey: refs.audioKey || '',
        _vaultUpdatedAt: skStamp || ptrStamp,
        _hasLazyAudio: hasAudioStub,
        _lazyAudioLoaded: false
      };
      return this._restoreDeduplicatedSlideSnapshots(assembled);
    }

    async _resolveVaultLayeredLibraryItem(item, skipVaultCache = false) {
      if (!item || !item.vaultKeys || !item.vaultKeys.skeletonKey) return item;
      const vk = item.vaultKeys;
      const meta = (item.vaultLayerMeta && typeof item.vaultLayerMeta === 'object') ? item.vaultLayerMeta : null;
      const shouldFetch = (code, key) => Boolean(key && (!meta || !meta[code] || meta[code].exists !== false));
      const stMap = { sk: {}, pr: {}, gr: {}, ik: {}, au: {}, sn: {} };

      const [skeletonData, probData, graphData, inkData, audioData, snapData] = await Promise.all([
        this._readCloudVaultLayerData(vk.skeletonKey, skipVaultCache, stMap.sk),
        shouldFetch('pr', vk.probKey) ? this._readCloudVaultLayerData(vk.probKey, skipVaultCache, stMap.pr) : Promise.resolve(null),
        shouldFetch('gr', vk.graphKey) ? this._readCloudVaultLayerData(vk.graphKey, skipVaultCache, stMap.gr) : Promise.resolve(null),
        shouldFetch('ik', vk.inkKey) ? this._readCloudVaultLayerData(vk.inkKey, skipVaultCache, stMap.ik) : Promise.resolve(null),
        shouldFetch('au', vk.audioKey) ? this._readCloudVaultLayerData(vk.audioKey, skipVaultCache, stMap.au) : Promise.resolve(null),
        shouldFetch('sn', vk.snapKey) ? this._readCloudVaultLayerData(vk.snapKey, skipVaultCache, stMap.sn) : Promise.resolve(null)
      ]);

      // 🚨 [원본 음성·필기 증발 원천 차단]: 필수 레이어 중 하나라도 네트워크/청크 실패한 경우 불완전 조립 및 IDB 독성 캐싱을 즉시 중단!
      const criticalLayerFailed = Boolean(
        stMap.sk.failed ||
        stMap.pr.failed ||
        stMap.gr.failed ||
        stMap.ik.failed ||
        stMap.au.failed
      );
      if (!skeletonData || !Array.isArray(skeletonData.slides) || criticalLayerFailed) {
        return {
          ...item,
          playlistSlides: null,
          slideData: null,
          _vaultLayerLoadFailed: true
        };
      }

      const fullFilter = { includeProblem: true, includeGraph: true, includeInk: true, includeAudio: true };
      const slides = this._recomposeSlidesFromVaultLayers(
        { skeleton: skeletonData, prob: probData, graph: graphData, ink: inkData, audio: audioData, snap: snapData },
        fullFilter,
        ''
      );

      const hydratedObj = {
        ...item,
        vaultUpdatedAt: Number(skeletonData.vaultUpdatedAt) || Number(item.vaultUpdatedAt) || Date.now(),
        playlistSlides: slides,
        slideData: null,
        slideCount: slides.length,
        isPlaylist: slides.length > 1 || Boolean(item.isPlaylist),
        _hasLazyAudio: false,
        _lazyAudioLoaded: true
      };

      if (item.id && typeof this._idbCacheSet === 'function') {
        const compFull = await this._compressJsonStringGzipBase64(this._stringifyWithDeduplicatedSnapshots(hydratedObj));
        await this._idbCacheSet('graphly_full_doc_' + item.id, compFull, 0).catch(() => { });
      }

      return this._restoreDeduplicatedSlideSnapshots(hydratedObj);
    }

    async _saveLibraryItemWithVaultOrFallback(itemObj, overwriteTarget = null, precomputedBundle = null, skipQuotaCheck = false, contextLabel = '클라우드 저장') {
      const baseUid = (this.cloudUser && this.cloudUser.uid) ? this.cloudUser.uid : 'anonymous';
      const nowMs = Date.now();
      const slides = Array.isArray(itemObj.playlistSlides)
        ? itemObj.playlistSlides
        : (itemObj.slideData ? [itemObj.slideData] : []);

      // 다중 기기(교무실 PC ↔ 강의실 전자칠판) 구 캐시 덮어쓰기 방어: 서버의 최신 경량 매니페스트(<1KB, 본문 제외)를 선(先)병합하여 타 기기 발급 vaultKeys·영구 QR 링크(_shareLinksMap) 증발 원천 차단
      if (
        overwriteTarget &&
        overwriteTarget.id &&
        typeof window !== 'undefined' &&
        window.location &&
        /^https?:$/i.test(window.location.protocol) &&
        (typeof navigator === 'undefined' || navigator.onLine !== false)
      ) {
        try {
          let mHeaders = await this._buildFirestoreRestHeaders(false, true);
          const mUrl = `https://firestore.googleapis.com/v1/projects/${this._firebaseProjectId}/databases/(default)/documents/user_library/${encodeURIComponent(overwriteTarget.id)}`;
          let mRes = await fetch(mUrl, Object.keys(mHeaders).length ? { headers: mHeaders } : undefined);
          if (mRes && (mRes.status === 401 || mRes.status === 403) && this.cloudUser && this.cloudUser.uid) {
            mHeaders = await this._buildFirestoreRestHeaders(false, true, true);
            if (mHeaders.Authorization) {
              mRes = await fetch(mUrl, { headers: mHeaders });
            }
          }
          if (mRes && mRes.ok) {
            const mDoc = await mRes.json();
            const mInfo = await this._decodeFirestoreDocPayload(mDoc && mDoc.fields && mDoc.fields.jsonPayload);
            if (mInfo.ok && mInfo.utf8Text) {
              const remoteM = JSON.parse(mInfo.utf8Text);
              if (remoteM && typeof remoteM === 'object' && this._isOwnedByCurrentCloudUser(remoteM)) {
                const mergedLinks = this._mergeShareLinksMaps(
                  overwriteTarget._shareLinksMap,
                  remoteM._shareLinksMap
                );
                overwriteTarget = {
                  ...overwriteTarget,
                  ...remoteM,
                  vaultKeys: (remoteM.vaultKeys && remoteM.vaultKeys.skeletonKey) ? remoteM.vaultKeys : overwriteTarget.vaultKeys,
                  vaultLayerMeta: remoteM.vaultLayerMeta || overwriteTarget.vaultLayerMeta,
                  _vaultEmptySeeded: Boolean(remoteM._vaultEmptySeeded || overwriteTarget._vaultEmptySeeded),
                  _isVaultLayered: Boolean(remoteM._isVaultLayered || overwriteTarget._isVaultLayered),
                  linkedShareId: remoteM.linkedShareId || overwriteTarget.linkedShareId || '',
                  _tempShareId: remoteM._tempShareId || overwriteTarget._tempShareId || '',
                  _tempShareExpiresAt: Number(remoteM._tempShareExpiresAt || overwriteTarget._tempShareExpiresAt) || 0,
                  playlistSlides: null,
                  slideData: null
                };
                if (!overwriteTarget.linkedShareId) delete overwriteTarget.linkedShareId;
                if (!overwriteTarget._tempShareId) {
                  delete overwriteTarget._tempShareId;
                  delete overwriteTarget._tempShareExpiresAt;
                }
                if (Object.keys(mergedLinks).length > 0) {
                  overwriteTarget._shareLinksMap = mergedLinks;
                }
              }
            }
          }
        } catch (_) { }
      }

      const bundle = precomputedBundle || await this._prepareCloudVaultCompressedBundle(slides, nowMs);
      itemObj.byteSize = bundle.totalByteSize;
      itemObj.rawByteSize = bundle.totalRawByteSize;

      if (!skipQuotaCheck) {
        const replacingBytes = overwriteTarget
          ? (Number(overwriteTarget.byteSize) || Number(overwriteTarget.rawByteSize) || 0)
          : 0;
        if (!this.checkCanUploadBytesToCloud(itemObj.byteSize, replacingBytes, contextLabel)) {
          return { ok: false, reason: 'QUOTA_EXCEEDED' };
        }
      }

      // 🛡️ [덮어쓰기 직전 로컬(IndexedDB) 롤백 슬롯 박제 — 서버 과금 0원 · 타 기기 수정본 선확보 보장]:
      // 볼트 채널을 새 데이터로 덮어쓰기 직전에 기존 원본(음성 포함)을 파일당 최근 3버전(14일) 자동 백업
      let capturedRollbackEntry = null;
      if (overwriteTarget && overwriteTarget.id && contextLabel !== '공유 볼트 전환') {
        capturedRollbackEntry = await this._capturePreOverwriteRollbackSnapshot(overwriteTarget);
      }

      // 덮어쓰기 시 기존 파일 ID · 생성일 · 고정 볼트 키(vaultKeys) · 발급된 모든 공유 주소표(_shareLinksMap)를 100% 승계!
      if (overwriteTarget) {
        if (overwriteTarget.createdAt) itemObj.createdAt = overwriteTarget.createdAt;
        if (overwriteTarget.linkedShareId && !itemObj.linkedShareId) {
          itemObj.linkedShareId = overwriteTarget.linkedShareId;
        }
        if (overwriteTarget._tempShareId && !itemObj._tempShareId) {
          itemObj._tempShareId = overwriteTarget._tempShareId;
          itemObj._tempShareExpiresAt = overwriteTarget._tempShareExpiresAt || 0;
        }
        if (overwriteTarget._shareLinksMap && typeof overwriteTarget._shareLinksMap === 'object') {
          itemObj._shareLinksMap = itemObj._shareLinksMap
            ? this._mergeShareLinksMaps(overwriteTarget._shareLinksMap, itemObj._shareLinksMap)
            : JSON.parse(JSON.stringify(overwriteTarget._shareLinksMap));
        }
      }

      const hasExistingVaultKeys = Boolean(
        (overwriteTarget && (overwriteTarget._isVaultLayered || (overwriteTarget.vaultKeys && overwriteTarget.vaultKeys.skeletonKey))) ||
        (itemObj && (itemObj._isVaultLayered || (itemObj.vaultKeys && itemObj.vaultKeys.skeletonKey)))
      );
      const vaultKeys = (overwriteTarget && overwriteTarget.vaultKeys && overwriteTarget.vaultKeys.skeletonKey)
        ? { ...overwriteTarget.vaultKeys }
        : ((itemObj.vaultKeys && itemObj.vaultKeys.skeletonKey) ? { ...itemObj.vaultKeys } : this._generateCloudVaultKeys());
      const prevLayerMeta = (overwriteTarget && overwriteTarget.vaultLayerMeta && typeof overwriteTarget.vaultLayerMeta === 'object')
        ? overwriteTarget.vaultLayerMeta
        : {};

      try {
        const writePairs = [
          ['pr', vaultKeys.probKey],
          ['gr', vaultKeys.graphKey],
          ['ik', vaultKeys.inkKey],
          ['au', vaultKeys.audioKey],
          ['sn', vaultKeys.snapKey],
          ['sk', vaultKeys.skeletonKey]
        ];
        const scheduledWrites = [];
        for (const [code, vKey] of writePairs) {
          const layerPrep = bundle.preparedLayers[code] || null;
          const prevMetaEntry = prevLayerMeta[code];
          const prevChunks = prevMetaEntry ? (Number(prevMetaEntry.chunks) || 0) : 0;
          if (!layerPrep && (!prevMetaEntry || prevMetaEntry.exists === false) && overwriteTarget && overwriteTarget._vaultEmptySeeded) {
            continue;
          }
          const isChunkedLayer = Boolean(layerPrep && Array.isArray(layerPrep.chunks) && layerPrep.chunks.length > 0);
          scheduledWrites.push({ code, vKey, layerPrep, prevChunks, isChunkedLayer });
        }

        // 🛡️ [반쪽 덮어쓰기(Torn Write) 원천 차단]:
        // 1단계: 대용량 분할 청크 채널(au 등)을 채널별 순차 전송하여 먼저 100% 성공 보장 (실패 시 경량 채널·뼈대(sk)·매니페스트 오염 0%)
        for (const task of scheduledWrites) {
          if (task.isChunkedLayer) {
            await this._writeCloudVaultSingleLayer(task.vKey, task.layerPrep, task.prevChunks, baseUid);
          }
        }
        // 2단계: 비청크 일반 데이터 채널 병렬 기록 후, 슬라이드 뼈대·타임스탬프(sk)를 맨 마지막 볼트 채널로 기록
        const singleNonSkTasks = scheduledWrites.filter(t => !t.isChunkedLayer && t.code !== 'sk');
        if (singleNonSkTasks.length > 0) {
          await Promise.all(singleNonSkTasks.map(t => this._writeCloudVaultSingleLayer(t.vKey, t.layerPrep, t.prevChunks, baseUid)));
        }
        const skTask = scheduledWrites.find(t => !t.isChunkedLayer && t.code === 'sk');
        if (skTask) {
          await this._writeCloudVaultSingleLayer(skTask.vKey, skTask.layerPrep, skTask.prevChunks, baseUid);
        }

        itemObj.updatedAt = bundle.vaultUpdatedAt;
        itemObj.vaultUpdatedAt = bundle.vaultUpdatedAt;
        itemObj._isVaultLayered = true;
        itemObj.vaultKeys = vaultKeys;
        itemObj.vaultLayerMeta = bundle.vaultLayerMeta;
        itemObj._vaultEmptySeeded = true;
        itemObj._isChunked = false;
        itemObj._chunkCollection = '';
        itemObj._chunkDocPrefix = '';
        itemObj._chunkCount = 0;

        const manifestObj = {
          ...itemObj,
          slideData: null,
          playlistSlides: null
        };

        await this._firestoreRestWriteSingleDoc('user_library', itemObj.id, JSON.stringify(manifestObj), {
          ownerUid: baseUid,
          expireAtMs: 0
        });

        // 구버전 청크 파일에서 6-채널 볼트로 덮어쓰기 전환된 경우 남는 레거시 청크 정리
        if (overwriteTarget && overwriteTarget._isChunked && overwriteTarget._chunkDocPrefix && Number(overwriteTarget._chunkCount) > 0) {
          const oldCol = overwriteTarget._chunkCollection || 'user_library';
          const cleanTasks = [];
          for (let ci = 0; ci < Number(overwriteTarget._chunkCount); ci++) {
            cleanTasks.push(this._firestoreRestDeleteDoc(oldCol, `${overwriteTarget._chunkDocPrefix}${ci}`).catch(() => { }));
          }
          await Promise.all(cleanTasks);
        }

        if (typeof this._idbCacheSet === 'function') {
          const fullCompressed = await this._compressJsonStringGzipBase64(this._stringifyWithDeduplicatedSnapshots(itemObj));
          await this._idbCacheSet('graphly_full_doc_' + itemObj.id, fullCompressed, 0).catch(() => { });
          try { localStorage.removeItem('graphly_full_doc_' + itemObj.id); } catch (_) { }
        }

        const lightweightItem = { ...manifestObj };
        return { ok: true, usedVault: true, manifestItem: lightweightItem, rollbackEntry: capturedRollbackEntry };
      } catch (vaultErr) {
        const errMsg = String((vaultErr && vaultErr.message) || vaultErr || '');
        // 새 firestore.rules 배포 전 환경(403)인 경우에만 기존 user_library 분할 저장으로 무중단 폴백 (단, 이미 고정 vaultKeys가 존재하는 덮어쓰기 문서는 영구 QR 보호를 위해 제외)
        if (errMsg.includes('403') && !hasExistingVaultKeys) {
          try {
            delete itemObj._isVaultLayered;
            delete itemObj.vaultKeys;
            delete itemObj.vaultLayerMeta;
            await this._firestoreRestWrite('user_library', itemObj.id, itemObj);
            if (overwriteTarget && overwriteTarget._chunkDocPrefix && Number(overwriteTarget._chunkCount) > 0) {
              const oldPrefix = overwriteTarget._chunkDocPrefix || '';
              const newPrefix = itemObj._chunkDocPrefix || '';
              const oldCount = Number(overwriteTarget._chunkCount) || 0;
              const newCount = Number(itemObj._chunkCount) || 0;
              const oldCol = overwriteTarget._chunkCollection || 'user_library';
              const newCol = itemObj._chunkCollection || 'user_library';
              const startCleanIdx = (oldPrefix === newPrefix && oldCol === newCol) ? newCount : 0;
              const cleanTasks = [];
              for (let ci = startCleanIdx; ci < oldCount; ci++) {
                cleanTasks.push(this._firestoreRestDeleteDoc(oldCol, `${oldPrefix}${ci}`).catch(() => { }));
              }
              if (cleanTasks.length) await Promise.all(cleanTasks);
            }
            const lightweightFallback = { ...itemObj, slideData: null, playlistSlides: null };
            return { ok: true, usedVault: false, manifestItem: lightweightFallback, rollbackEntry: capturedRollbackEntry };
          } catch (fbErr) {
            return { ok: false, reason: 'WRITE_FAILED', error: fbErr };
          }
        }
        return { ok: false, reason: 'WRITE_FAILED', error: vaultErr };
      }
    }

    // 🌟 [본인 소유 문서만 서버에서精准 필터링 조회 (Firestore 단일 필드 자동 인덱스 :runQuery 사용 — 남의 문서 다운로드 0%!)]
    async _firestoreRestQueryByOwner(collectionName, ownerUids, maxResults = 500, options = null) {
      if (typeof window !== 'undefined' && window.location && !/^https?:$/i.test(window.location.protocol)) {
        return [];
      }
      const validUids = Array.from(new Set(
        (Array.isArray(ownerUids) ? ownerUids : [ownerUids])
          .map(u => String(u || '').trim())
          .filter(u => u && u !== 'anonymous' && u !== 'local_user')
      ));
      if (!validUids.length) return [];

      const pageSize = Math.min(500, Math.max(1, Number((options && options.pageSize) || maxResults) || 500));
      const totalCap = Math.max(pageSize, Number(maxResults) || 500);
      const maxPages = Math.max(1, Number((options && options.maxPages) || Math.ceil(totalCap / pageSize)) || 1);

      const url = `https://firestore.googleapis.com/v1/projects/${this._firebaseProjectId}/databases/(default)/documents:runQuery`;
      let reqHeaders = await this._buildFirestoreRestHeaders(true, true);
      const executeStructuredQuery = async (structuredQueryObj) => {
        const bodyStr = JSON.stringify({ structuredQuery: structuredQueryObj });
        let res = await fetch(url, {
          method: 'POST',
          headers: reqHeaders,
          body: bodyStr
        });
        if (res.status === 401 || (res.status === 403 && !reqHeaders.Authorization && this.cloudUser && this.cloudUser.uid)) {
          reqHeaders = await this._buildFirestoreRestHeaders(true, true, true);
          if (reqHeaders.Authorization) {
            res = await fetch(url, {
              method: 'POST',
              headers: reqHeaders,
              body: bodyStr
            });
          }
        }
        if (!res.ok) return null;
        const rows = await res.json();
        return Array.isArray(rows) ? rows : [];
      };

      const fieldFilter = validUids.length === 1
        ? {
          field: { fieldPath: 'ownerUid' },
          op: 'EQUAL',
          value: { stringValue: validUids[0] }
        }
        : {
          field: { fieldPath: 'ownerUid' },
          op: 'IN',
          value: {
            arrayValue: {
              values: validUids.map(u => ({ stringValue: u }))
            }
          }
        };

      const firstRows = await executeStructuredQuery({
        from: [{ collectionId: collectionName }],
        where: { fieldFilter },
        limit: pageSize
      });
      if (!firstRows) return null;

      const allDocs = [];
      const seenDocNames = new Set();
      const lastDocNameByUid = new Map();
      const collectDocsFromRows = (rowsArr) => {
        let docCount = 0;
        for (let i = 0; i < rowsArr.length; i++) {
          const doc = rowsArr[i] && rowsArr[i].document;
          if (!doc) continue;
          docCount++;
          const docName = String(doc.name || '');
          const docOwnerUid = String((doc.fields && doc.fields.ownerUid && doc.fields.ownerUid.stringValue) || '');
          if (docOwnerUid && docName) {
            const prevLast = lastDocNameByUid.get(docOwnerUid) || '';
            if (!prevLast || docName > prevLast) {
              lastDocNameByUid.set(docOwnerUid, docName);
            }
          }
          if (docName && seenDocNames.has(docName)) continue;
          if (docName) seenDocNames.add(docName);
          allDocs.push(doc);
        }
        return docCount;
      };

      const firstDocCount = collectDocsFromRows(firstRows);

      // 500개 미만 일반 유저는 추가 네트워크 요청 0회로 즉시 종료; 500개 도달 헤비 유저일 때만 무인덱스 (ownerUid EQUAL + __name__ ASC) 커서 페이지네이션 수행
      if (maxPages > 1 && firstDocCount >= pageSize && allDocs.length < totalCap) {
        for (const singleUid of validUids) {
          if (allDocs.length >= totalCap) break;
          let cursorDocName = lastDocNameByUid.get(singleUid) || '';
          for (let pageIdx = (cursorDocName ? 1 : 0); pageIdx < maxPages && allDocs.length < totalCap; pageIdx++) {
            const singleQuery = {
              from: [{ collectionId: collectionName }],
              where: {
                fieldFilter: {
                  field: { fieldPath: 'ownerUid' },
                  op: 'EQUAL',
                  value: { stringValue: singleUid }
                }
              },
              orderBy: [{ field: { fieldPath: '__name__' }, direction: 'ASCENDING' }],
              limit: pageSize
            };
            if (cursorDocName) {
              singleQuery.startAt = {
                values: [{ referenceValue: cursorDocName }],
                before: false
              };
            }
            const nextRows = await executeStructuredQuery(singleQuery).catch(() => null);
            if (!nextRows) break;
            let pageDocCount = 0;
            let pageLastName = '';
            for (let j = 0; j < nextRows.length; j++) {
              const d = nextRows[j] && nextRows[j].document;
              if (!d) continue;
              pageDocCount++;
              if (d.name) pageLastName = String(d.name);
              if (d.name && seenDocNames.has(d.name)) continue;
              if (d.name) seenDocNames.add(d.name);
              allDocs.push(d);
              if (allDocs.length >= totalCap) break;
            }
            if (pageDocCount < pageSize || !pageLastName || pageLastName === cursorDocName) {
              break;
            }
            cursorDocName = pageLastName;
          }
        }
      }

      const items = [];
      for (let i = 0; i < allDocs.length; i++) {
        const doc = allDocs[i];
        if (!doc || !doc.fields || !doc.fields.jsonPayload) continue;
        try {
          const pInfo = await this._decodeFirestoreDocPayload(doc.fields.jsonPayload);
          if (!pInfo.ok || !pInfo.utf8Text) continue;
          const parsed = JSON.parse(pInfo.utf8Text);
          if (!parsed || parsed._isChunkPart) continue;
          if (parsed.isRefPlaylist) {
            parsed.byteSize = 0;
            parsed.rawByteSize = 0;
            this._normalizePlaylistItemFolderInPlace(parsed);
          } else if (!parsed.byteSize) {
            parsed.byteSize = pInfo.byteLength || pInfo.utf8Text.length;
          }
          if (parsed.id && pInfo.cacheStr && ((Array.isArray(parsed.playlistSlides) && parsed.playlistSlides.length > 0) || parsed.slideData)) {
            this._idbCacheSet('graphly_full_doc_' + parsed.id, pInfo.cacheStr).catch(() => { });
          }
          items.push(parsed);
        } catch (e) { }
      }
      items.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
      return items;
    }

    async _firestoreRestListCollection(collectionName, pageSize = 50) {
      if (typeof window !== 'undefined' && window.location && !/^https?:$/i.test(window.location.protocol)) {
        return [];
      }
      const reqHeaders = await this._buildFirestoreRestHeaders(false, false);
      const url = `https://firestore.googleapis.com/v1/projects/${this._firebaseProjectId}/databases/(default)/documents/${collectionName}?pageSize=${pageSize}`;
      const res = await fetch(url, Object.keys(reqHeaders).length ? { headers: reqHeaders } : undefined);
      if (!res.ok) return [];
      const data = await res.json();
      if (!data || !Array.isArray(data.documents)) return [];
      const items = [];
      for (let i = 0; i < data.documents.length; i++) {
        const doc = data.documents[i];
        try {
          const pInfo = await this._decodeFirestoreDocPayload(doc && doc.fields && doc.fields.jsonPayload);
          if (pInfo.ok && pInfo.utf8Text) {
            items.push(JSON.parse(pInfo.utf8Text));
          }
        } catch (e) { }
      }
      items.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
      return items;
    }

    async _firestoreRestDeleteDoc(collectionName, docId) {
      if (typeof window !== 'undefined' && window.location && !/^https?:$/i.test(window.location.protocol)) {
        return;
      }
      const isPublicShare = (collectionName === 'shared_workspaces' && !this.cloudUser);
      let reqHeaders = await this._buildFirestoreRestHeaders(false, !isPublicShare);
      const url = `https://firestore.googleapis.com/v1/projects/${this._firebaseProjectId}/databases/(default)/documents/${collectionName}/${encodeURIComponent(docId)}`;
      const res = await fetch(url, {
        method: 'DELETE',
        headers: reqHeaders
      });
      if (!isPublicShare && (res.status === 401 || (res.status === 403 && !reqHeaders.Authorization && this.cloudUser && this.cloudUser.uid))) {
        reqHeaders = await this._buildFirestoreRestHeaders(false, true, true);
        if (reqHeaders.Authorization) {
          await fetch(url, {
            method: 'DELETE',
            headers: reqHeaders
          });
        }
      }
    }

    _isOwnedByCurrentCloudUser(item) {
      if (!this.cloudUser || !this.cloudUser.uid || !item || !item.ownerUid) return false;
      if (this.cloudUser.emailVerified === false) return false;
      if (item.ownerUid === 'local_user' || item.ownerUid === 'anonymous') return false;
      if (item.ownerUid === this.cloudUser.uid) return true;
      if (this.cloudUser.rawUid && item.ownerUid === this.cloudUser.rawUid) return true;
      const curEmail = String(this.cloudUser.email || '').trim().toLowerCase();
      const itemEmail = String(item.ownerEmail || '').trim().toLowerCase();
      if (curEmail && curEmail.includes('@')) {
        if (itemEmail && curEmail === itemEmail) return true;
        if (typeof this._getCanonicalUidForEmail === 'function') {
          if (
            item.ownerUid === this._getCanonicalUidForEmail(curEmail, '', 'google') ||
            item.ownerUid === this._getCanonicalUidForEmail(curEmail, '', 'email')
          ) {
            return true;
          }
        }
      }
      return false;
    }

    // 1. 내 보관함에 현재 칠판/그래프 또는 N문항 통째 수업 슬라이드 저장 (로그인 회원 전용 & 본인 계정 귀속)
    async saveCurrentToMyLibrary(customTitle = null, customTags = null, customSlidesArray = null, customFolder = null) {
      if (!this.cloudUser || !this.cloudUser.uid) {
        this.promptCloudLoginForLibrary('🔒 클라우드 저장은 로그인 후 이용할 수 있습니다.');
        return null;
      }
      const btnSave = document.getElementById('btnSaveToMyLibrary');
      if (btnSave && !btnSave._defaultSaveBtnHtml) {
        btnSave._defaultSaveBtnHtml = btnSave.innerHTML;
      }
      const prevBtnHtml = btnSave ? (btnSave._defaultSaveBtnHtml || btnSave.innerHTML) : '<span>저장</span>';
      if (btnSave) {
        if (btnSave._saveDoneTimer) {
          clearTimeout(btnSave._saveDoneTimer);
          btnSave._saveDoneTimer = null;
        }
        btnSave.classList.remove('is-save-success-fx');
        btnSave.disabled = true;
        btnSave.innerHTML = `${this._getCloudVaultIconSvg('spinner')}<span>저장 중...</span>`;
      }
      let didCompleteCloudSave = false;
      let completedWasOverwrite = false;
      try {
        if ((this.isAudioRecording || this._stoppingAudioRecordingPromise) && typeof this.stopAudioRecording === 'function') {
          await (this._stoppingAudioRecordingPromise || this.stopAudioRecording()).catch(() => { });
        }
        if (Array.isArray(this._pendingSlideAudioFinalizers) && this._pendingSlideAudioFinalizers.length > 0) {
          await Promise.all([...this._pendingSlideAudioFinalizers]).catch(() => { });
        }
        const inpTitle = document.getElementById('inputCloudSaveTitle');
        const inpTags = document.getElementById('inputCloudSaveTags');

        const effCloudScope = !customSlidesArray
          ? ((this._cloudExplorerSaveScope === 'current' || this._cloudExplorerSaveScope === 'range') ? this._cloudExplorerSaveScope : 'all')
          : 'all';
        const useCurrentOnly = (effCloudScope === 'current');
        const useRangeScope = (effCloudScope === 'range');
        const activePendingFilter = (!customSlidesArray && this._pendingExportCloudFilter)
          ? { ...this._pendingExportCloudFilter }
          : null;
        const prevExportRangeSpec = this.exportRangeSpec;
        if (useRangeScope && this._cloudExplorerSaveRangeSpec) {
          this.exportRangeSpec = this._cloudExplorerSaveRangeSpec;
        }
        let autoSlides = null;
        try {
          if (!customSlidesArray) {
            if (activePendingFilter || useRangeScope) {
              autoSlides = this._getFilteredSlidesForExport(
                (inpTitle && inpTitle.value.trim()) || '수업 세팅',
                effCloudScope,
                activePendingFilter || { includeProblem: true, includeGraph: true, includeInk: true, includeAudio: true }
              );
            } else if (useCurrentOnly) {
              autoSlides = [this.serializeFullSlideState('현재 캔버스')];
            } else {
              autoSlides = this._getActiveSlidesForExport();
            }
          }
        } finally {
          if (useRangeScope) {
            this.exportRangeSpec = prevExportRangeSpec;
          }
        }
        let slides = Array.isArray(customSlidesArray) && customSlidesArray.length > 0
          ? this._fastCloneSlideValue(customSlidesArray)
          : (autoSlides && autoSlides.length > 0 ? this._fastCloneSlideValue(autoSlides) : [this.serializeFullSlideState('수업 세팅')]);

        const maxSlides = typeof this.getMaxLessonSlidesLimit === 'function' ? this.getMaxLessonSlidesLimit() : 100;
        if (Array.isArray(slides) && slides.length > maxSlides) {
          this.showToast(`⚠️ 한 수업 노트에는 최대 ${maxSlides}문항까지만 저장할 수 있습니다. (현재 ${slides.length}문항)`);
          return null;
        }

        const isDeck = Boolean(slides && slides.length > 1);
        const isPartialSlideSave = Boolean(
          !customSlidesArray &&
          (useCurrentOnly || useRangeScope) &&
          this.isLessonPlaylistActive &&
          Array.isArray(this.lessonPlaylistSlides) &&
          this.lessonPlaylistSlides.length > slides.length
        );
        const isPartialFilteredCloudSave = Boolean(
          isPartialSlideSave ||
          (activePendingFilter &&
            (activePendingFilter.includeProblem === false ||
              activePendingFilter.includeGraph === false ||
              activePendingFilter.includeInk === false ||
              activePendingFilter.includeAudio === false))
        );
        const typedCloudTitle = (inpTitle && inpTitle.value.trim()) ? inpTitle.value.trim() : '';
        const hasExplicitTitle = Boolean(customTitle || typedCloudTitle);
        const rawTags = customTags || ((inpTags && inpTags.value.trim()) ? inpTags.value.trim() : (isDeck ? '#통째수업 #풀세트' : '#수학그래프'));
        const isAllRecentSaveTab = (this._activeCloudFolder === '__ALL_RECENT__' || this._isPlaylistSpacePath(this._activeCloudFolder));
        const rawActiveFolder = (this._activeCloudFolder === '__UNCATEGORIZED__' || this._activeCloudFolder === '__TRASH__' || isAllRecentSaveTab)
          ? ''
          : String(this._activeCloudFolder || '').trim();
        let folderName = customFolder !== null
          ? String(customFolder || '').trim()
          : rawActiveFolder;
        if (this._isPlaylistSpacePath(folderName)) {
          folderName = '';
        }

        // 같은 폴더 안에 동일한 이름의 파일이 이미 있는지 먼저 확인 (모달 오픈 직후 등 진행 중인 서버 목록 동기화가 있으면 우선 반영)
        await this._awaitPendingLibrarySyncBeforeWrite();
        if (
          customFolder === null &&
          isAllRecentSaveTab &&
          hasExplicitTitle &&
          this._activeLoadedCloudLibraryMeta &&
          this._activeLoadedCloudLibraryMeta.folder &&
          String(customTitle || typedCloudTitle).trim().toLowerCase() === String(this._activeLoadedCloudLibraryMeta.title || '').trim().toLowerCase()
        ) {
          const origFolder = String(this._activeLoadedCloudLibraryMeta.folder || '').trim();
          if (origFolder && !this._isPlaylistSpacePath(origFolder) && this._findDuplicateCloudItem(customTitle || typedCloudTitle, origFolder)) {
            folderName = origFolder;
          }
        }
        if (folderName) {
          const canonMatch = this.getCloudFoldersList().find(f => f.toLowerCase() === folderName.toLowerCase());
          if (canonMatch) folderName = canonMatch;
        }
        let finalTitle = '';
        let overwriteTargetItem = null;
        if (hasExplicitTitle) {
          const rawTitle = customTitle || typedCloudTitle;
          finalTitle = rawTitle;
          overwriteTargetItem = this._findDuplicateCloudItem(rawTitle, folderName);
          if (overwriteTargetItem && overwriteTargetItem.isRefPlaylist) {
            finalTitle = this._getNextAvailableCloudTitle(rawTitle, folderName);
            overwriteTargetItem = null;
          } else if (overwriteTargetItem) {
            const nextTitle = this._getNextAvailableCloudTitle(rawTitle, folderName);
            const res = await this.promptCloudDuplicateResolution(rawTitle, folderName, nextTitle, 0);
            if (!res || res.action === 'cancel') {
              return null;
            }
            if (res.action === 'rename') {
              finalTitle = nextTitle;
              overwriteTargetItem = null;
            } else if (res.action === 'overwrite') {
              finalTitle = rawTitle;
            }
          }
        } else {
          finalTitle = this._resolveNextAutoCloudDateTimeTitle(folderName);
          overwriteTargetItem = null;
        }

        // 뷰어 0.00초 즉시 오픈을 위해 스캔 이미지(viewerSnapshotDataUrl)가 없는 슬라이드는 사전 베이킹
        // (무필기 PDF 통페이지는 캔버스 재렌더링 없이 원본 PDF 이미지를 0.00초에 공유 바인딩!)
        const effFilter = activePendingFilter || { includeProblem: true, includeGraph: true, includeInk: true, includeAudio: true };
        await this._populateSlideViewerSnapshotsForExport(slides, effFilter, false);

        if (Array.isArray(slides)) {
          slides.forEach(s => {
            if (s && s.audioSyncData) s.audioSyncData = this._compactAudioSyncData(s.audioSyncData, s);
          });
        }
        const primarySlide = slides[0];
        const summaryText = isDeck
          ? `📚 ${slides.length}문항 통째 수업 · ${this._buildSlideSummaryBadge(primarySlide)}`
          : this._buildSlideSummaryBadge(primarySlide);

        const itemId = overwriteTargetItem
          ? overwriteTargetItem.id
          : ('lib_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7));
        const itemObj = {
          id: itemId,
          title: finalTitle,
          tags: rawTags,
          folder: folderName,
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

        // 6-채널 원본 볼트(cloud_share_vault) 분리 저장 & 요금제 용량 한도(Free 100MB / Pro 5GB / Premium 20GB) 사전 점검
        // 덮어쓰기 시 기존 id · 고정 vaultKeys · 발급된 공유 주소표(_shareLinksMap)를 100% 승계하여 인쇄된 교재 QR에 수정사항이 즉시 반영됨!
        const saveRes = await this._saveLibraryItemWithVaultOrFallback(itemObj, overwriteTargetItem, null, false, '클라우드 저장');
        if (!saveRes || !saveRes.ok) {
          if (!saveRes || saveRes.reason !== 'QUOTA_EXCEEDED') {
            if (typeof this.showImportantAlertModal === 'function') {
              this.showImportantAlertModal({
                title: '클라우드 저장 실패',
                descHtml: this._buildCloudSaveFailureModalDesc(saveRes && saveRes.error),
                isDanger: true
              });
            } else {
              this.showToast('⚠️ 클라우드 서버 저장에 실패했습니다. 네트워크 연결 또는 로그인 상태를 확인해 주세요.');
            }
          }
          return null;
        }
        const savedManifestItem = saveRes.manifestItem || itemObj;

        if (overwriteTargetItem) {
          this.myLibraryCache = (this.myLibraryCache || []).filter(x => x && x.id !== itemId);
        }

        if (folderName) {
          const registeredFolder = this._ensureCloudFolderPathRegistered(folderName, true);
          if (registeredFolder) {
            savedManifestItem.folder = registeredFolder;
          }
        }

        this.myLibraryCache.unshift(savedManifestItem);
        this._saveMyLibraryCacheForCurrentUser();
        if (!isPartialFilteredCloudSave) {
          this._activeLoadedCloudLibraryMeta = {
            id: savedManifestItem.id,
            title: savedManifestItem.title,
            folder: savedManifestItem.folder || '',
            tags: savedManifestItem.tags || ''
          };
          if (!customSlidesArray) {
            this._markWorkspaceCleanBaseline();
          }
        }
        if (this._selectedCloudExplorerKeys) {
          this._selectedCloudExplorerKeys.clear();
        }

        didCompleteCloudSave = true;
        completedWasOverwrite = Boolean(overwriteTargetItem);
        this._maybeTrackFirstBoardCreated('cloud_save');
        this._flashSavedLibraryItemRow(savedManifestItem.id, 1600);
        if (overwriteTargetItem && saveRes.rollbackEntry && saveRes.rollbackEntry.key) {
          this._setCloudInlineUndoBanner({
            kind: 'rollback',
            itemId: String(savedManifestItem.id),
            rollbackKey: String(saveRes.rollbackEntry.key),
            label: `[${finalTitle}] 파일을 최신 내용으로 덮어썼습니다`,
            actionLabel: '직전 버전 복원'
          });
        }
        this.syncExportCloudFolderSelect();
        if (!isPartialFilteredCloudSave && !customSlidesArray) {
          this._syncWorkspaceTitleInputs(finalTitle);
          if (typeof this._markWorkspaceCleanBaseline === 'function') {
            this._markWorkspaceCleanBaseline();
          }
          if (typeof this._clearWorkspaceAutoBackup === 'function') {
            this._clearWorkspaceAutoBackup().catch(() => { });
          }
        } else if (!isPartialFilteredCloudSave && !customTitle && inpTitle) {
          inpTitle.value = finalTitle;
        }
        const folderPrefix = folderName ? `[📁 ${folderName.replace(/\//g, ' › ')}] ` : '';
        this.showToast(overwriteTargetItem
          ? `🔄 ${folderPrefix}[${finalTitle}] 파일을 최신 내용으로 덮어썼습니다!`
          : (isDeck
            ? `📚 ${folderPrefix}[${finalTitle}] (${slides.length}문항 세트) 클라우드 저장 완료!`
            : `☁️ ${folderPrefix}[${finalTitle}] 클라우드 보관함에 저장되었습니다!`));

        this._pendingExportCloudFilter = null;
        if (this._cloudExplorerSaveScope === 'range') {
          this._cloudExplorerSaveScope = 'all';
        }
        this._cloudExplorerSaveRangeSpec = '';
        if (typeof this._syncCloudExplorerScopeUI === 'function') {
          this._syncCloudExplorerScopeUI();
        }

        return savedManifestItem;
      } finally {
        if (btnSave) {
          btnSave.disabled = false;
          if (didCompleteCloudSave) {
            const doneLabel = completedWasOverwrite ? '덮어쓰기 완료' : '저장 완료';
            btnSave.classList.remove('is-save-success-fx');
            void btnSave.offsetWidth;
            btnSave.classList.add('is-save-success-fx');
            btnSave.innerHTML = `${this._getCloudVaultIconSvg('checkCircle')}<span>${doneLabel}</span>`;
            btnSave._saveDoneTimer = setTimeout(() => {
              btnSave._saveDoneTimer = null;
              btnSave.classList.remove('is-save-success-fx');
              btnSave.innerHTML = prevBtnHtml;
            }, 1800);
          } else {
            btnSave.innerHTML = prevBtnHtml;
          }
        }
        this.renderMyLibraryList();
      }
    }

    // 내 보관함 / .graphly 파일을 뷰어 없이 곧장 편집 캔버스로 열 때 기존 공유·뷰어 잔상 및 오염 플래그를 선제 정리
    _prepareDirectWorkspaceOpenBeforeLoad() {
      this._returnToShareModalAfterCloudSave = false;
      this._pendingExportCloudFilter = null;
      if (typeof this.closeSlideOverviewModal === 'function') {
        this.closeSlideOverviewModal();
      }
      if (typeof this._clearSlideOverviewThumbCache === 'function') {
        this._clearSlideOverviewThumbCache();
      }
      this._viewerPrewarmToken = (this._viewerPrewarmToken || 0) + 1;
      if (typeof this._setSmartViewerCarouselAnimating === 'function') {
        this._setSmartViewerCarouselAnimating(false);
      }
      if (typeof this.exitStudentAudioVideoOnlyMode === 'function') {
        this.exitStudentAudioVideoOnlyMode({ skipHistoryBack: true });
      }
      if (typeof this._clearSmartViewerAutoHide === 'function') {
        this._clearSmartViewerAutoHide(true);
      }
      if (typeof this._hideSmartViewerFloatingPageToast === 'function') {
        this._hideSmartViewerFloatingPageToast();
      }
      const overlay = (typeof document !== 'undefined') ? document.getElementById('smartNoteViewerOverlay') : null;
      if (overlay) {
        overlay.style.display = 'none';
        overlay.classList.remove('viewer-immersive-fullscreen', 'viewer-entry-gate-active', 'is-promo-draft-preview');
      }
      const fsGate = (typeof document !== 'undefined') ? document.getElementById('viewerFullscreenGate') : null;
      if (fsGate) fsGate.style.display = 'none';
      ['viewerGraphTouchBar', 'sharedResetBar'].forEach((id) => {
        const el = (typeof document !== 'undefined') ? document.getElementById(id) : null;
        if (el) el.style.display = 'none';
      });
      if (typeof document !== 'undefined' && document.body) {
        document.body.classList.remove('viewer-graph-touch-mode', 'student-mode');
      }
      if (typeof this._teardownSmartViewerGpuAndDomResources === 'function') {
        this._teardownSmartViewerGpuAndDomResources(true);
      }
      if (typeof this._restoreSavedViewerTouchInkState === 'function') {
        this._restoreSavedViewerTouchInkState(false);
      }
      this._viewerPkg = null;
      this._initialSharedCloudPkg = null;
      this._initialSharedData = null;
      this._isPureSharedViewerSession = false;
      this._sharedEnteredEditCleanState = null;
      this._viewerDidMutateLiveWorkspace = false;
      this._localPreviewOriginalBackup = null;
      this._activeLessonPdfDocUid = null;
      this._suppressStaleIdbPdfForImportedDeck = true;
      if (typeof this._clearMp4SessionGuardToken === 'function') {
        this._clearMp4SessionGuardToken();
      }
      this._clearWorkspaceAutoBackup().catch(() => { });
      this._setSharedEditDerivedSessionState({ active: false });
      this._enterImportedSlideThemeContext();
      if (typeof this._resetActiveShareSessionCache === 'function') {
        this._resetActiveShareSessionCache();
      }
      if (typeof this._invalidateShareModalLinkCache === 'function') {
        this._invalidateShareModalLinkCache();
      }
      this._syncWorkspaceTitleInputs('');
      this._stripShareUrlParamsOnly();
    }

    _ensureStandardVisibleEditorUI(activateBoardInkBar = true) {
      if (this.isAllUIHidden && typeof this.toggleAllUIHidden === 'function') {
        this.toggleAllUIHidden(false);
      } else {
        this.isAllUIHidden = false;
        if (typeof document !== 'undefined' && document.body) {
          document.body.classList.remove('ui-all-hidden-mode', 'ui-hide-keep-ink', 'ui-hide-keep-slide');
        }
        const restoreTab = (typeof document !== 'undefined') ? document.getElementById('btnRestoreAllUITab') : null;
        if (restoreTab) {
          restoreTab.classList.remove('peek-highlight');
          restoreTab.style.display = 'none';
        }
      }
      if (typeof document !== 'undefined' && document.body) {
        document.body.classList.remove('ui-all-hidden-mode', 'ui-hide-keep-ink', 'ui-hide-keep-slide');
      }
      if (activateBoardInkBar && this.isGraphCovered) {
        const wantPill = (this.preferredInkUiMode === 'pill');
        this.isQuickPillRemoteOpen = wantPill;
        this.isBottomInkBarHidden = wantPill;
        if (!this.isInkMode && typeof this.toggleInkMode === 'function') {
          this.toggleInkMode(true);
        } else {
          this.isInkMode = true;
          if (typeof document !== 'undefined' && document.body) {
            document.body.classList.add('ink-mode-active');
          }
          if (typeof this.syncInkUiVisibility === 'function') {
            this.syncInkUiVisibility({ clampPillPosition: wantPill });
          }
        }
      } else if (typeof this.syncInkUiVisibility === 'function') {
        this.syncInkUiVisibility({ clampPillPosition: Boolean(this.isQuickPillRemoteOpen) });
      }
    }

    _finalizeDirectWorkspaceOpenAfterLoad() {
      this._ensureStandardVisibleEditorUI(true);
      if (typeof this._syncIosTopGuardColor === 'function') {
        this._syncIosTopGuardColor();
      }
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

    // ============================================================================
    // 🛡️ [편집 중 다른 파일 열기 시 미저장 변경 감지 & 2버튼 확인 모달 가드]
    //    - 시야 이동/배율(pan/zoom)·카드 접힘/위치·테마 변경은 제외하고 순수 수업 콘텐츠만 비교하여 오탐 0% 보장
    // ============================================================================
    _createPureEditHasher() {
      let h = 2166136261 >>> 0;
      const mix = (n) => {
        h ^= (n | 0);
        h = Math.imul(h, 16777619) >>> 0;
      };
      const mixStr = (s) => {
        if (!s) {
          mix(0);
          return;
        }
        const str = String(s);
        const l = str.length;
        mix(l);
        const step = l > 32 ? Math.floor(l / 16) : 1;
        for (let i = 0; i < l; i += step) mix(str.charCodeAt(i));
      };
      return {
        mix,
        mixStr,
        done: () => (h >>> 0).toString(36)
      };
    }

    _mixPureStrokesIntoHasher(hasher, strokes) {
      const arr = Array.isArray(strokes) ? strokes : [];
      hasher.mix(arr.length);
      for (let i = 0; i < arr.length; i++) {
        const st = arr[i];
        if (!st) continue;
        hasher.mixStr(st.tool || 'pen');
        hasher.mixStr(st.color || '');
        hasher.mix(Math.round((Number(st.width) || 0) * 10));
        hasher.mix(
          (st.isProblemStamp ? 1 : 0) |
          (st.isGraphStamp ? 2 : 0) |
          (st.isFormulaStamp ? 4 : 0) |
          (st.isDashed ? 8 : 0)
        );
        const isBoard = Boolean(st.isBoard);
        const pts = Array.isArray(st.points) ? st.points : [];
        const pLen = pts.length;
        hasher.mix(pLen);
        if (pLen > 0) {
          const idxs = pLen === 1 ? [0] : (pLen === 2 ? [0, 1] : [0, pLen >> 1, pLen - 1]);
          for (let k = 0; k < idxs.length; k++) {
            const pt = pts[idxs[k]];
            if (!pt) continue;
            if (pt.nx !== undefined || pt.ny !== undefined) {
              hasher.mix(Math.round((Number(pt.nx) || 0) * 10000));
              hasher.mix(Math.round((Number(pt.ny) || 0) * 10000));
            } else if (isBoard) {
              hasher.mix(Math.round((Number(pt.x) || 0) * 10));
              hasher.mix(Math.round((Number(pt.y) || 0) * 10));
            } else {
              hasher.mix(Math.round((Number(pt.x) || 0) * 1000));
              hasher.mix(Math.round((Number(pt.y) || 0) * 1000));
            }
          }
        }
        if (st.shape) {
          hasher.mixStr(st.shape.type || '');
          const sPts = Array.isArray(st.shape.pts) ? st.shape.pts : [];
          const isBoardShape = Boolean(isBoard || (st.target || 'board') === 'board');
          hasher.mix(sPts.length);
          for (let k = 0; k < sPts.length; k++) {
            const sp = sPts[k];
            if (!sp) continue;
            hasher.mix(Math.round((Number(sp.x) || 0) * (isBoardShape ? 10 : 1000)));
            hasher.mix(Math.round((Number(sp.y) || 0) * (isBoardShape ? 10 : 1000)));
          }
        }
        if (st.isProblemStamp || st.isGraphStamp || st.isFormulaStamp) {
          hasher.mix(Math.round((Number(st.x) || 0) * 10));
          hasher.mix(Math.round((Number(st.y) || 0) * 10));
          hasher.mix(Math.round((Number(st.w) || 0) * 10));
          hasher.mix(Math.round((Number(st.h) || 0) * 10));
          if (st.graphStamp && Array.isArray(st.graphStamp.cardStrokes)) {
            this._mixPureStrokesIntoHasher(hasher, st.graphStamp.cardStrokes);
          }
        }
      }
    }

    _mixPureStickersIntoHasher(hasher, stickers) {
      const arr = Array.isArray(stickers) ? stickers : [];
      hasher.mix(arr.length);
      for (let i = 0; i < arr.length; i++) {
        const stk = arr[i];
        if (!stk) continue;
        hasher.mixStr(stk.type || stk.kind || '');
        hasher.mixStr(stk.text || stk.label || '');
        if (stk.nx !== undefined || stk.ny !== undefined) {
          hasher.mix(Math.round((Number(stk.nx) || 0) * 1000));
          hasher.mix(Math.round((Number(stk.ny) || 0) * 1000));
        } else {
          hasher.mix(Math.round((Number(stk.x) || 0) * 10));
          hasher.mix(Math.round((Number(stk.y) || 0) * 10));
        }
      }
    }

    _mixPureGraphsListIntoHasher(hasher, graphs, usePiecewise, pwBoundaries, dropLines, textLabels) {
      const gs = Array.isArray(graphs) ? graphs : [];
      hasher.mix(gs.length);
      for (let i = 0; i < gs.length; i++) {
        const g = gs[i];
        if (!g) continue;
        hasher.mixStr(g.type || '');
        hasher.mixStr(g.color || '');
        hasher.mix(Math.round((Number(g.lineWidth) || 2.8) * 10));
        hasher.mix((g.isAbsolute ? 1 : 0) | (g.isFrozen ? 2 : 0) | (g.isTransposedYX ? 4 : 0));
        const hds = Array.isArray(g.handles) ? g.handles : [];
        hasher.mix(hds.length);
        for (let j = 0; j < hds.length; j++) {
          const hd = hds[j];
          if (hd) {
            hasher.mix(Math.round((Number(hd.x) || 0) * 1000));
            hasher.mix(Math.round((Number(hd.y) || 0) * 1000));
          }
        }
        if (g.freezeOffset) {
          hasher.mix(Math.round((Number(g.freezeOffset.x) || 0) * 1000));
          hasher.mix(Math.round((Number(g.freezeOffset.y) || 0) * 1000));
        }
        hasher.mix(Array.isArray(g.transforms) ? g.transforms.length : 0);
      }
      hasher.mix(usePiecewise ? 1 : 0);
      if (usePiecewise && Array.isArray(pwBoundaries)) {
        hasher.mix(pwBoundaries.length);
        for (let i = 0; i < pwBoundaries.length; i++) {
          hasher.mix(Math.round((Number(pwBoundaries[i]) || 0) * 100));
        }
      }
      const dls = Array.isArray(dropLines) ? dropLines : [];
      hasher.mix(dls.length);
      for (let i = 0; i < dls.length; i++) {
        const dl = dls[i];
        if (dl) {
          hasher.mix(Math.round((Number(dl.sourceX) || 0) * 100));
          hasher.mix(Math.round((Number(dl.sourceY) || 0) * 100));
          hasher.mixStr(dl.labelX || '');
          hasher.mixStr(dl.labelY || '');
        }
      }
      const tls = Array.isArray(textLabels) ? textLabels : [];
      hasher.mix(tls.length);
      for (let i = 0; i < tls.length; i++) {
        const tl = tls[i];
        if (tl) {
          hasher.mixStr(tl.text || '');
          hasher.mix(Math.round((Number(tl.mathX) || 0) * 100));
          hasher.mix(Math.round((Number(tl.mathY) || 0) * 100));
        }
      }
    }

    _mixPurePipGraphSnapIntoHasher(hasher, snapInput) {
      if (!snapInput) {
        hasher.mix(0);
        return;
      }
      let obj = snapInput;
      if (typeof snapInput === 'string') {
        try { obj = JSON.parse(snapInput); } catch (_) { obj = null; }
      }
      if (!obj || typeof obj !== 'object') {
        hasher.mix(0);
        return;
      }
      hasher.mix(1);
      this._mixPureGraphsListIntoHasher(
        hasher,
        obj.graphs,
        Boolean(obj.usePiecewise),
        obj.piecewiseBoundaries,
        obj.dropLines,
        obj.textLabels
      );
      if (typeof this._isToolkitCard === 'function' && this._isToolkitCard(obj) && typeof this._getToolkitCardMeta === 'function') {
        const tkMeta = this._getToolkitCardMeta(obj);
        hasher.mixStr(tkMeta ? (tkMeta.toolId || 'tk') : 'tk');
        if (tkMeta && tkMeta.state) {
          try { hasher.mixStr(JSON.stringify(tkMeta.state)); } catch (_) { }
        }
      }
    }

    _mixPureCropRefIntoHasher(hasher, ref) {
      if (!ref || typeof ref !== 'object') {
        hasher.mix(0);
        return;
      }
      hasher.mix(1);
      hasher.mix(Number(ref.pageNum) || 0);
      hasher.mix(Math.round((Number(ref.nx) || 0) * 1000));
      hasher.mix(Math.round((Number(ref.ny) || 0) * 1000));
      hasher.mix(Math.round((Number(ref.nw) || 0) * 1000));
      hasher.mix(Math.round((Number(ref.nh) || 0) * 1000));
    }

    _computeSlidePureEditSignature(slideObj) {
      if (!slideObj || typeof slideObj !== 'object') return 'empty';
      const hasher = this._createPureEditHasher();
      let hObj = null;
      if (slideObj.historyJson) {
        if (typeof slideObj.historyJson === 'string') {
          try { hObj = JSON.parse(slideObj.historyJson); } catch (_) { hObj = null; }
        } else if (typeof slideObj.historyJson === 'object') {
          hObj = slideObj.historyJson;
        }
      }
      const sCov = Boolean(slideObj.isGraphCovered);
      const hGraphs = (hObj && Array.isArray(hObj.graphs)) ? hObj.graphs : [];
      const bk = (slideObj.coveredGraphStateBackup && typeof slideObj.coveredGraphStateBackup === 'object')
        ? slideObj.coveredGraphStateBackup
        : null;
      const useBk = Boolean(sCov && hGraphs.length === 0 && bk && Array.isArray(bk.graphs) && bk.graphs.length > 0);
      const effGraphs = useBk ? bk.graphs : hGraphs;
      const effUsePw = useBk ? Boolean(bk.usePiecewise) : Boolean(hObj && hObj.usePiecewise);
      const effPwBounds = useBk ? bk.piecewiseBoundaries : (hObj && hObj.piecewiseBoundaries);
      const effDropLines = useBk && Array.isArray(bk.dropLines) ? bk.dropLines : (hObj && hObj.dropLines);
      const effTextLabels = useBk && Array.isArray(bk.textLabels) ? bk.textLabels : (hObj && hObj.textLabels);

      this._mixPureGraphsListIntoHasher(hasher, effGraphs, effUsePw, effPwBounds, effDropLines, effTextLabels);
      this._mixPureStrokesIntoHasher(hasher, hObj && hObj.inkStrokes);
      this._mixPureStickersIntoHasher(hasher, hObj && hObj.boardStickers);

      const pc = slideObj.primaryProblemCard || null;
      if (pc) {
        hasher.mix(1);
        this._mixPureCropRefIntoHasher(hasher, pc.pdfCropRef || (pc.problemCardData && pc.problemCardData.pdfCropRef));
        this._mixPureStrokesIntoHasher(hasher, pc.problemInkStrokes);
        this._mixPureStickersIntoHasher(hasher, pc.problemCardStickers);
      } else {
        hasher.mix(0);
      }

      const extraProbs = Array.isArray(slideObj.extraProblems) ? slideObj.extraProblems : [];
      hasher.mix(extraProbs.length);
      for (let i = 0; i < extraProbs.length; i++) {
        const ep = extraProbs[i];
        if (!ep) continue;
        hasher.mix(ep.isPdfPageCard ? 1 : 0);
        hasher.mix(Number(ep.pdfPageNum) || 0);
        this._mixPureCropRefIntoHasher(hasher, ep.pdfCropRef);
        this._mixPureStrokesIntoHasher(hasher, ep.cardInkStrokes || ep.problemInkStrokes);
        this._mixPureStickersIntoHasher(hasher, ep.cardStickers);
      }

      const gc = slideObj.primaryGraphCard || null;
      if (gc) {
        hasher.mix(1);
        this._mixPureStrokesIntoHasher(hasher, gc.graphInkStrokes);
        this._mixPureStickersIntoHasher(hasher, gc.graphCardStickers);
        this._mixPurePipGraphSnapIntoHasher(
          hasher,
          gc.primaryGraphCardSnapshot || (gc.graphCardData && gc.graphCardData.graphSnapshot)
        );
      } else {
        hasher.mix(0);
      }

      const extraGs = Array.isArray(slideObj.extraGraphs) ? slideObj.extraGraphs : [];
      hasher.mix(extraGs.length);
      for (let i = 0; i < extraGs.length; i++) {
        const eg = extraGs[i];
        if (!eg) continue;
        this._mixPureStrokesIntoHasher(hasher, eg.cardInkStrokes || eg.graphInkStrokes);
        this._mixPureStickersIntoHasher(hasher, eg.cardStickers);
        this._mixPurePipGraphSnapIntoHasher(hasher, eg.graphSnapshot);
      }

      const pb = slideObj.pdfPageBoardData || null;
      if (pb) {
        hasher.mix(1);
        hasher.mix(Number(pb.pdfSourcePageNum || pb.pageNum) || 0);
        hasher.mix(Number(pb.totalPages) || 0);
      } else {
        hasher.mix(0);
      }

      const aud = slideObj.audioSyncData || null;
      const audDur = aud ? (Math.round(Number(aud.durationMs) || 0)) : 0;
      hasher.mix(audDur > 0 ? 1 : 0);
      if (audDur > 0) {
        hasher.mix(audDur);
        hasher.mix(Array.isArray(aud.segments) ? aud.segments.length : 0);
      }
      return hasher.done();
    }

    _computeLiveSlidePureEditSignature() {
      const hasher = this._createPureEditHasher();
      const liveCov = Boolean(this.isGraphCovered);
      const liveGraphsArr = Array.isArray(this.graphs) ? this.graphs : [];
      const bk = (this._coveredGraphStateBackup && typeof this._coveredGraphStateBackup === 'object')
        ? this._coveredGraphStateBackup
        : null;
      const useBk = Boolean(liveCov && liveGraphsArr.length === 0 && bk && Array.isArray(bk.graphs) && bk.graphs.length > 0);
      const effGraphs = useBk ? bk.graphs : liveGraphsArr;
      const effUsePw = useBk ? Boolean(bk.usePiecewise) : Boolean(this.usePiecewise);
      const effPwBounds = useBk ? bk.piecewiseBoundaries : this.piecewiseBoundaries;
      const effDropLines = useBk && Array.isArray(bk.dropLines) ? bk.dropLines : this.dropLines;
      const effTextLabels = useBk && Array.isArray(bk.textLabels) ? bk.textLabels : this.textLabels;

      this._mixPureGraphsListIntoHasher(hasher, effGraphs, effUsePw, effPwBounds, effDropLines, effTextLabels);
      this._mixPureStrokesIntoHasher(hasher, this.inkStrokes);
      this._mixPureStickersIntoHasher(hasher, this.boardStickers);

      const pWidget = (typeof document !== 'undefined') ? document.getElementById('problemCardWidget') : null;
      const savedLiveProb = (this.problemCardData && this.problemCardData._tempFromProblemStamp)
        ? (this._replaySavedLivePrimaryProb || null)
        : null;
      const effProbData = savedLiveProb
        ? savedLiveProb.problemCardData
        : (this.problemCardData && !this.problemCardData._tempFromProblemStamp ? this.problemCardData : null);
      if (pWidget && effProbData) {
        hasher.mix(1);
        this._mixPureCropRefIntoHasher(hasher, effProbData.pdfCropRef);
        this._mixPureStrokesIntoHasher(hasher, savedLiveProb ? savedLiveProb.problemInkStrokes : this.problemInkStrokes);
        this._mixPureStickersIntoHasher(hasher, this.problemCardStickers);
      } else {
        hasher.mix(0);
      }

      const liveExtraProbs = Array.isArray(this.extraProblemCards)
        ? this.extraProblemCards.filter(c => c && !c._tempFromProblemStamp && c.el && (!document.body || document.body.contains(c.el)))
        : [];
      hasher.mix(liveExtraProbs.length);
      for (let i = 0; i < liveExtraProbs.length; i++) {
        const ep = liveExtraProbs[i];
        hasher.mix(ep.isPdfPageCard ? 1 : 0);
        hasher.mix(Number(ep.pdfPageNum) || 0);
        this._mixPureCropRefIntoHasher(hasher, ep.pdfCropRef || (ep.el && ep.el._pdfCropRef));
        this._mixPureStrokesIntoHasher(hasher, ep.el && ep.el._cardInkStrokes);
        this._mixPureStickersIntoHasher(hasher, ep.el && ep.el._cardStickers);
      }

      const gWidget = (typeof document !== 'undefined') ? document.getElementById('graphCardWidget') : null;
      if (gWidget && this._hasPrimaryGraphCard && this.graphCardData) {
        hasher.mix(1);
        this._mixPureStrokesIntoHasher(hasher, this.graphInkStrokes);
        this._mixPureStickersIntoHasher(hasher, this.graphCardStickers);
        this._mixPurePipGraphSnapIntoHasher(hasher, gWidget._pipSnapObj || this.primaryGraphCardSnapshot);
      } else {
        hasher.mix(0);
      }

      const liveExtraGs = Array.isArray(this.extraGraphCards)
        ? this.extraGraphCards.filter(c => c && c.el && (!document.body || document.body.contains(c.el)))
        : [];
      hasher.mix(liveExtraGs.length);
      for (let i = 0; i < liveExtraGs.length; i++) {
        const eg = liveExtraGs[i];
        this._mixPureStrokesIntoHasher(hasher, eg.el && eg.el._cardInkStrokes);
        this._mixPureStickersIntoHasher(hasher, eg.el && eg.el._cardStickers);
        this._mixPurePipGraphSnapIntoHasher(hasher, (eg.el && eg.el._pipSnapObj) || eg._pipSnapObj || eg.graphSnapshot);
      }

      const activePdfBoard = this.pdfPageBoardData || (this._suspendedPdfBoardState && this._suspendedPdfBoardState.pdfPageBoardData) || null;
      if (activePdfBoard) {
        hasher.mix(1);
        hasher.mix(Number(activePdfBoard.pdfSourcePageNum || activePdfBoard.pageNum) || 0);
        hasher.mix(Number(activePdfBoard.totalPages) || 0);
      } else {
        hasher.mix(0);
      }

      const aud = this.audioSyncData || null;
      const audDur = aud ? (Math.round(Number(aud.durationMs) || 0)) : 0;
      hasher.mix(audDur > 0 ? 1 : 0);
      if (audDur > 0) {
        hasher.mix(audDur);
        hasher.mix(Array.isArray(aud.segments) ? aud.segments.length : 0);
      }
      return hasher.done();
    }

    _computeWorkspacePureEditSignature() {
      const liveSig = this._computeLiveSlidePureEditSignature();
      if (this.isLessonPlaylistActive && Array.isArray(this.lessonPlaylistSlides) && this.lessonPlaylistSlides.length > 0) {
        const len = this.lessonPlaylistSlides.length;
        const curIdx = Math.max(0, Math.min(len - 1, Number(this.lessonPlaylistIndex) || 0));
        const parts = new Array(len);
        for (let i = 0; i < len; i++) {
          parts[i] = (i === curIdx)
            ? liveSig
            : this._computeSlidePureEditSignature(this.lessonPlaylistSlides[i]);
        }
        return `${len}:${parts.join('|')}`;
      }
      return `1:${liveSig}`;
    }

    _markWorkspaceCleanBaseline() {
      this._workspaceCleanEditSig = this._computeWorkspacePureEditSignature();
    }

    hasUnsavedEditsBeforeFileOpen() {
      if (this._restoringAuthRedirectWorkspace) return false;
      if (this.isAudioRecording || this._isStartingAudioRecording) return true;
      const hasMultiSlides = Boolean(
        this.isLessonPlaylistActive &&
        Array.isArray(this.lessonPlaylistSlides) &&
        this.lessonPlaylistSlides.length > 1
      );
      const hasRecordedAudioOnCurrent = Boolean(this.audioSyncData && Number(this.audioSyncData.durationMs) > 0);
      const hasRecordedAudioInDeck = hasMultiSlides && this.lessonPlaylistSlides.some(
        s => Boolean(s && s.audioSyncData && Number(s.audioSyncData.durationMs) > 0)
      );
      if (
        !hasMultiSlides &&
        !hasRecordedAudioOnCurrent &&
        !hasRecordedAudioInDeck &&
        typeof this.hasAnyWorkspaceContent === 'function' &&
        !this.hasAnyWorkspaceContent()
      ) {
        return false;
      }
      const curSig = this._computeWorkspacePureEditSignature();
      if (typeof this._workspaceCleanEditSig === 'string' && this._workspaceCleanEditSig.length > 0) {
        return curSig !== this._workspaceCleanEditSig;
      }
      return true;
    }

    async _abortActiveRecordingBeforeWorkspaceReplace() {
      if ((this.isAudioRecording || this._stoppingAudioRecordingPromise) && typeof this.stopAudioRecording === 'function') {
        await (this._stoppingAudioRecordingPromise || this.stopAudioRecording({ silentToast: true })).catch(() => { });
      }
      if (Array.isArray(this._pendingSlideAudioFinalizers) && this._pendingSlideAudioFinalizers.length > 0) {
        await Promise.all([...this._pendingSlideAudioFinalizers]).catch(() => { });
        this._pendingSlideAudioFinalizers = [];
      }
      if (typeof this.stopAudioPlayback === 'function') {
        this.stopAudioPlayback(false);
      }
    }

    async _confirmDiscardUnsavedBeforeFileOpen() {
      if (this._restoringAuthRedirectWorkspace) return true;
      if (this._isPromptingUnsavedOpenGuard) return false;
      if (!this.hasUnsavedEditsBeforeFileOpen()) return true;

      const isRec = Boolean(this.isAudioRecording || this._isStartingAudioRecording);
      this._isPromptingUnsavedOpenGuard = true;
      try {
        if (typeof this.promptCloudConfirmDialog !== 'function') {
          return true;
        }
        return await this.promptCloudConfirmDialog({
          title: isRec ? '현재 강의 녹화가 진행 중입니다' : '저장하지 않은 편집 내용이 있습니다',
          descHtml: isRec
            ? '다른 파일을 열면 진행 중인 녹화와 캔버스에서 편집한 내용이 사라집니다.<br>저장하지 않고 열까요?'
            : '다른 파일을 열면 현재 캔버스에서 편집한 내용이 사라집니다.<br>저장하지 않고 열까요?',
          confirmLabel: '저장 안 하고 열기',
          cancelLabel: '취소',
          isDanger: true,
          defaultFocus: 'cancel'
        });
      } finally {
        this._isPromptingUnsavedOpenGuard = false;
      }
    }

    // 내 클라우드 보관함 항목을 불러올 때 뷰어를 거치지 않고 곧장 편집 캔버스로 연결 (원본 음성·필기·그래프 100% 보존)
    async loadCloudItemToWorkspace(item, closeModal = true, openInViewer = false) {
      if (!item) return null;
      if (typeof this.isCloudLibraryOverQuotaLocked === 'function' && this.isCloudLibraryOverQuotaLocked(true)) {
        return null;
      }
      if (!openInViewer) {
        const canProceed = await this._confirmDiscardUnsavedBeforeFileOpen();
        if (!canProceed) return null;
      }
      this._returnToShareModalAfterCloudSave = false;
      this._pendingExportCloudFilter = null;
      const resolved = await this._resolveChunkedItem(item);
      const slides = Array.isArray(resolved.playlistSlides) && resolved.playlistSlides.length > 0
        ? resolved.playlistSlides
        : (resolved.slideData ? [resolved.slideData] : []);

      if (!slides.length) {
        if (typeof this.showImportantAlertModal === 'function') {
          this.showImportantAlertModal({
            title: '노트 불러오기 실패',
            descHtml: (resolved && resolved._vaultLayerLoadFailed)
              ? '네트워크 연결이 불안정하여 노트(또는 음성) 데이터를 완전히 불러오지 못했습니다.<br>원본 데이터 보호를 위해 열기를 중단했으니 연결 확인 후 다시 열어 주세요.'
              : '클라우드에서 노트 데이터를 불러오지 못했습니다.<br>네트워크 연결 상태를 확인한 뒤 다시 시도해 주세요.',
            isDanger: true
          });
        } else {
          this.showToast('⚠️ 불러올 캔버스 데이터가 없습니다.');
        }
        return null;
      }

      this._isLoadingSavedWorkspacePackage = true;
      try {
        if (!openInViewer) {
          await this._abortActiveRecordingBeforeWorkspaceReplace();
          this._prepareDirectWorkspaceOpenBeforeLoad();
        }

        if (item.isRefPlaylist || resolved.isRefPlaylist) {
          this._activeLoadedCloudLibraryMeta = null;
          if (!openInViewer) {
            this._syncWorkspaceTitleInputs('');
          }
        } else {
          this._activeLoadedCloudLibraryMeta = {
            id: String(resolved.id || item.id || ''),
            title: String(resolved.title || item.title || '').trim(),
            folder: String(resolved.folder !== undefined ? resolved.folder : (item.folder || '')).trim(),
            tags: String(resolved.tags || item.tags || '').trim()
          };
          if (!openInViewer) {
            this._syncWorkspaceTitleInputs(this._activeLoadedCloudLibraryMeta.title);
          }
        }

        if (slides.length > 1 || resolved.isPlaylist) {
          this.startLessonPlaylist(slides, 0);
          this.showToast(`🎯 [${resolved.title}] (${slides.length}문항 통째 수업) 시작! 1번부터 넘기며 그래프를 조작해 보세요.`);
        } else {
          this.lessonPlaylistSlides = this._fastCloneSlideValue(slides);
          this.lessonPlaylistIndex = 0;
          this.isLessonPlaylistActive = true;
          this.deserializeFullSlideState(slides[0]);
          this._syncLessonTeachingModeForSlides(slides);
          this.syncLessonPlaylistNavBarUI();
          this.showToast(`⚡ [${resolved.title}] 세팅을 내 캔버스로 가져왔습니다.`);
        }

        if (closeModal) {
          const modalCloud = document.getElementById('modalCloudHub');
          if (modalCloud) modalCloud.classList.remove('show');
        }

        if (openInViewer) {
          const previewSlides = this._fastCloneSlideValue(slides);
          const normalizedPkg = {
            ...resolved,
            playlistSlides: previewSlides,
            isPlaylist: previewSlides.length > 1 || Boolean(resolved.isPlaylist),
            currentIndex: 0
          };
          this._initialSharedCloudPkg = this._fastCloneSlideValue(normalizedPkg);
          this._isPureSharedViewerSession = true;
          this._sharedEnteredEditCleanState = null;
          await this.openSmartNoteViewer(normalizedPkg, true);
        } else {
          this._finalizeDirectWorkspaceOpenAfterLoad();
          this._markWorkspaceCleanBaseline();
        }
        return resolved;
      } finally {
        this._isLoadingSavedWorkspacePackage = false;
      }
    }

    // ============================================================================
    // 💾 [내 드라이브(구글 드라이브/PC/아이패드) .graphly 수업 세트 파일 저장 & 불러오기]
    // ============================================================================
    _isGraphlyFileName(name) {
      if (!name || typeof name !== 'string') return false;
      return /\.graphly$/i.test(name.trim());
    }

    _isMobileOrTabletFilePickerEnv() {
      if (typeof navigator === 'undefined') return false;
      const ua = navigator.userAgent || '';
      if (/iPad|iPhone|iPod|Android/i.test(ua)) return true;
      if (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1) return true;
      return false;
    }

    // iPadOS Safari / Android 파일 선택창에서 커스텀 확장자(.graphly)가 회색(비활성)으로 잠기는 OS 이슈 방어
    _syncGraphlyFileInputAcceptForDevice(inputEl, desktopAccept) {
      if (!inputEl) return;
      if (this._isMobileOrTabletFilePickerEnv()) {
        inputEl.removeAttribute('accept');
      } else if (desktopAccept) {
        inputEl.setAttribute('accept', desktopAccept);
      }
    }

    async _buildGraphlyDeckPayload(packObj) {
      const rawJsonStr = this._stringifyWithDeduplicatedSnapshots(packObj);
      return await this._compressJsonStringGzipBase64(rawJsonStr);
    }

    async _buildGraphlyDeckBinaryPayload(packObj) {
      const rawJsonStr = this._stringifyWithDeduplicatedSnapshots(packObj);
      const inputBytes = new TextEncoder().encode(rawJsonStr);
      if (typeof CompressionStream === 'undefined' || typeof Response === 'undefined') {
        return inputBytes;
      }
      try {
        const cs = new CompressionStream('gzip');
        const writer = cs.writable.getWriter();
        writer.write(inputBytes).catch(() => { });
        writer.close().catch(() => { });
        const compressedBuf = await new Response(cs.readable).arrayBuffer();
        const compressedBytes = new Uint8Array(compressedBuf);
        return (compressedBytes.byteLength > 0 && compressedBytes.byteLength < inputBytes.byteLength)
          ? compressedBytes
          : inputBytes;
      } catch (e) {
        return inputBytes;
      }
    }

    async _decompressGzipBytesToUtf8(bytes) {
      if (typeof DecompressionStream === 'undefined' || typeof Response === 'undefined') {
        throw new Error('GZIP_DECOMPRESSION_UNSUPPORTED');
      }
      const ds = new DecompressionStream('gzip');
      const writer = ds.writable.getWriter();
      writer.write(bytes).catch(() => { });
      writer.close().catch(() => { });
      const decompressedBuf = await new Response(ds.readable).arrayBuffer();
      return new TextDecoder('utf-8').decode(decompressedBuf);
    }

    async _extractGraphlyPackFromText(text) {
      if (!text || typeof text !== 'string') return null;
      const trimmed = text.replace(/^\uFEFF/, '').trim();
      if (trimmed.startsWith('{')) {
        return this._restoreDeduplicatedSlideSnapshots(JSON.parse(trimmed));
      }
      if (trimmed.startsWith('GZ1:')) {
        const jsonStr = await this._decompressJsonStringGzipBase64(trimmed);
        return this._restoreDeduplicatedSlideSnapshots(JSON.parse(jsonStr));
      }
      const fallbackStr = await this._decompressJsonStringGzipBase64(trimmed);
      return this._restoreDeduplicatedSlideSnapshots(JSON.parse(fallbackStr));
    }

    async _extractGraphlyPackFromInput(input) {
      if (!input) return null;
      if (typeof input === 'string') {
        return await this._extractGraphlyPackFromText(input);
      }
      let bytes = null;
      if (input instanceof Uint8Array) {
        bytes = input;
      } else if (typeof ArrayBuffer !== 'undefined' && input instanceof ArrayBuffer) {
        bytes = new Uint8Array(input);
      } else if (typeof ArrayBuffer !== 'undefined' && ArrayBuffer.isView(input)) {
        bytes = new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
      } else if (typeof input.arrayBuffer === 'function') {
        const buf = await input.arrayBuffer();
        bytes = new Uint8Array(buf);
      } else if (typeof input.text === 'function') {
        const text = await input.text();
        return await this._extractGraphlyPackFromText(text);
      }
      if (!bytes || bytes.byteLength === 0) return null;
      // 순수 바이너리 Gzip 매직 헤더(0x1f 0x8b) 감지 시 Base64/atob 없이 하드웨어 직통 복원
      if (bytes.byteLength >= 2 && bytes[0] === 0x1f && bytes[1] === 0x8b) {
        const jsonStr = await this._decompressGzipBytesToUtf8(bytes);
        return this._restoreDeduplicatedSlideSnapshots(JSON.parse(jsonStr.replace(/^\uFEFF/, '').trim()));
      }
      const decodedText = new TextDecoder('utf-8').decode(bytes);
      return await this._extractGraphlyPackFromText(decodedText);
    }

    loadGraphlyPackObject(pack, fallbackTitle = '불러온 수업 세트', autoPlayIfAudio = false) {
      if (!pack) return null;
      this._restoreDeduplicatedSlideSnapshots(pack);
      let slides = Array.isArray(pack.playlistSlides) && pack.playlistSlides.length > 0
        ? pack.playlistSlides
        : (pack.slideData ? [pack.slideData] : (pack.historyJson ? [pack] : []));
      if (!slides.length) {
        this.showToast('⚠️ 올바른 Graphly 수업 파일이 아닙니다.');
        return null;
      }
      this._isLoadingSavedWorkspacePackage = true;
      try {
        this._prepareDirectWorkspaceOpenBeforeLoad();
        this._activeLoadedCloudLibraryMeta = null;
        const resolvedPackTitle = (typeof fallbackTitle === 'string' && fallbackTitle.trim() && fallbackTitle.trim() !== '불러온 수업 세트')
          ? fallbackTitle.trim()
          : ((pack && typeof pack.title === 'string' && pack.title.trim()) ? pack.title.trim() : '');
        this._syncWorkspaceTitleInputs(resolvedPackTitle);
        const maxSlides = typeof this.getMaxLessonSlidesLimit === 'function' ? this.getMaxLessonSlidesLimit() : 100;
        if (slides.length > maxSlides) {
          this.showToast(`⚠️ 한 수업 노트는 최대 ${maxSlides}문항까지 지원되어 앞 ${maxSlides}문항만 불러왔습니다. (원본 ${slides.length}문항)`);
          slides = slides.slice(0, maxSlides);
        }
        const prevTeachingMode = this.lessonTeachingMode;
        const prevSuppressStalePdf = Boolean(this._suppressStaleIdbPdfForImportedDeck);
        try {
          if (slides.length > 1 || pack.isPlaylist) {
            this.startLessonPlaylist(slides, 0);
          } else {
            this.lessonPlaylistSlides = this._fastCloneSlideValue(slides);
            this.lessonPlaylistIndex = 0;
            this.isLessonPlaylistActive = true;
            this.deserializeFullSlideState(slides[0]);
            this._syncLessonTeachingModeForSlides(slides);
            this.syncLessonPlaylistNavBarUI();
          }
        } catch (loadErr) {
          this.setLessonTeachingMode(prevTeachingMode || null);
          if (prevSuppressStalePdf) this._suppressStaleIdbPdfForImportedDeck = true;
          throw loadErr;
        }
        const modalCloud = document.getElementById('modalCloudHub');
        if (modalCloud) modalCloud.classList.remove('show');
        this._finalizeDirectWorkspaceOpenAfterLoad();
        this._markWorkspaceCleanBaseline();
        return pack;
      } finally {
        this._isLoadingSavedWorkspacePackage = false;
      }
    }

    async exportGraphlyDeckFile(title = '', tags = '#통째수업', slidesArray = null, filterOverride = null) {
      const resolvedTitle = (title && String(title).trim())
        ? String(title).trim()
        : this._allocateNextLocalAutoDateTimeTitle();
      if (!slidesArray) {
        if ((this.isAudioRecording || this._stoppingAudioRecordingPromise) && typeof this.stopAudioRecording === 'function') {
          await (this._stoppingAudioRecordingPromise || this.stopAudioRecording()).catch(() => { });
        }
        if (Array.isArray(this._pendingSlideAudioFinalizers) && this._pendingSlideAudioFinalizers.length > 0) {
          await Promise.all([...this._pendingSlideAudioFinalizers]).catch(() => { });
        }
        if ((this._isAudioReplayActive || this.isAudioPlaying) && !this.isStudentAudioVideoOnlyMode && typeof this.stopAudioPlayback === 'function') {
          this.stopAudioPlayback(true);
        }
      }
      let slides = slidesArray;
      if (!Array.isArray(slides) || !slides.length) {
        if (this.isLessonPlaylistActive && Array.isArray(this.lessonPlaylistSlides) && this.lessonPlaylistSlides.length > 0) {
          this._ensurePlaylistSlideUids(this.lessonPlaylistSlides, true);
          this.saveCurrentSlideIntoPlaylist();
          slides = this._remapPlaylistAudioNextSlideIndices(this._fastCloneSlideValue(this.lessonPlaylistSlides));
        } else {
          slides = this._remapPlaylistAudioNextSlideIndices([this.serializeFullSlideState(resolvedTitle)]);
        }
      } else {
        this._stripEnumerableSlideRuntimeProps(slides);
      }
      const effFilter = filterOverride || this.exportFilter || { includeProblem: true, includeGraph: true, includeInk: true, includeAudio: true };
      await this._populateSlideViewerSnapshotsForExport(slides, effFilter, false);
      slides.forEach(s => {
        if (s && s.audioSyncData) {
          s.audioSyncData = this._compactAudioSyncData(s.audioSyncData, s);
        }
      });
      const isDeck = slides.length > 1;
      const packObj = {
        format: 'GraphlyLessonPack',
        version: '2.0',
        title: resolvedTitle,
        tags: tags || '#수학그래프',
        summary: isDeck
          ? `📚 ${slides.length}문항 통째 수업 · ${this._buildSlideSummaryBadge(slides[0])}`
          : this._buildSlideSummaryBadge(slides[0]),
        createdAt: Date.now(),
        isPlaylist: isDeck,
        slideCount: slides.length,
        playlistSlides: slides,
        slideData: null
      };

      const payloadBytes = await this._buildGraphlyDeckBinaryPayload(packObj);
      const blob = new Blob([payloadBytes], { type: 'application/octet-stream' });
      const safeFileName = String(packObj.title)
        .replace(/[\s.]+$/, '')
        .replace(/\.graphly(\.html)?$/i, '')
        .replace(/[\\/:*?"<>|\r\n]+/g, '_')
        .replace(/[\s.]+$/, '')
        .trim() || 'Graphly_Lesson';
      const fileName = `${safeFileName}.graphly`;

      const dlRes = await this._deliverBlobDownloadSafe(blob, fileName, 'application/octet-stream');
      if (!dlRes || !dlRes.ok) {
        return null;
      }

      if (!slidesArray) {
        const isUnfilteredFullExport = !filterOverride || (
          filterOverride.includeProblem !== false &&
          filterOverride.includeGraph !== false &&
          filterOverride.includeInk !== false &&
          filterOverride.includeAudio !== false
        );
        if (isUnfilteredFullExport) {
          if (typeof this._markWorkspaceCleanBaseline === 'function') {
            this._markWorkspaceCleanBaseline();
          }
          if (typeof this._clearWorkspaceAutoBackup === 'function') {
            this._clearWorkspaceAutoBackup().catch(() => { });
          }
        }
      }

      this.showToast(`💾 [${fileName}] 저장 완료!`);
      return packObj;
    }

    async importGraphlyDeckFile(file) {
      if (!file) return null;
      if (!this._isGraphlyFileName(file.name)) {
        this.showToast('⚠️ Graphly 파일(.graphly)만 열 수 있습니다.');
        return null;
      }
      try {
        const pack = await this._extractGraphlyPackFromInput(file);
        if (!pack) {
          this.showToast('⚠️ 올바른 Graphly 수업 파일이 아닙니다.');
          return null;
        }
        const previewSlides = Array.isArray(pack.playlistSlides) && pack.playlistSlides.length > 0
          ? pack.playlistSlides
          : (pack.slideData ? [pack.slideData] : (pack.historyJson ? [pack] : []));
        if (!previewSlides.length) {
          this.showToast('⚠️ 올바른 Graphly 수업 파일이 아닙니다.');
          return null;
        }
        const canProceed = await this._confirmDiscardUnsavedBeforeFileOpen();
        if (!canProceed) {
          return null;
        }
        await this._abortActiveRecordingBeforeWorkspaceReplace();
        if (this.isPdfModalOpen && typeof this.closePdfModal === 'function') {
          this.closePdfModal();
        }
        const cleanName = file.name ? file.name.trim().replace(/\.graphly$/i, '').trim() : '불러온 수업 세트';
        return this.loadGraphlyPackObject(pack, cleanName, false);
      } catch (err) {
        this.showToast('⚠️ 파일을 읽는 중 오류가 발생했습니다.');
        return null;
      }
    }

    // 내 기기(PC/아이패드)에 있는 .graphly 파일을 현재 칠판을 덮어쓰지 않고 클라우드 보관함(지정 폴더)으로 직행 업로드
    async uploadLocalGraphlyFilesToCloud(fileList, targetFolder = null) {
      if (!this.cloudUser || !this.cloudUser.uid) {
        this.promptCloudLoginForLibrary('🔒 내 기기의 파일을 클라우드 보관함에 올리려면 먼저 로그인해 주세요.');
        return [];
      }
      const files = Array.from(fileList || []).filter(Boolean);
      if (!files.length) return [];

      const runBatchUpload = async () => {
      const rawDest = (targetFolder !== null && targetFolder !== undefined)
        ? String(targetFolder).trim()
        : String(this._activeCloudFolder || '').trim();
      const destFolder = (rawDest === '__ALL_RECENT__' || rawDest === '__UNCATEGORIZED__' || rawDest === '__TRASH__' || this._isPlaylistSpacePath(rawDest)) ? '' : rawDest;

      const maxSlides = typeof this.getMaxLessonSlidesLimit === 'function' ? this.getMaxLessonSlidesLimit() : 100;
      const parsedCandidates = [];
      let skippedOverSlideLimit = 0;
      let skippedInvalidExt = 0;
      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        if (!this._isGraphlyFileName(file.name)) {
          skippedInvalidExt++;
          continue;
        }
        try {
          const pack = await this._extractGraphlyPackFromInput(file);
          if (!pack) continue;
          const slides = Array.isArray(pack.playlistSlides) && pack.playlistSlides.length > 0
            ? pack.playlistSlides
            : (pack.slideData ? [pack.slideData] : (pack.historyJson ? [pack] : []));
          if (!slides.length) continue;

          const cleanFileName = file.name
            ? file.name.trim().replace(/\.graphly$/i, '').trim()
            : '';
          const rawTitle = cleanFileName || (pack.title ? String(pack.title).trim() : 'Graphly 수업 노트');
          if (slides.length > maxSlides) {
            skippedOverSlideLimit++;
            this.showToast(`⚠️ [${rawTitle}] 파일은 최대 문항 수(${maxSlides}문항)를 초과하여 제외되었습니다. (${slides.length}문항)`);
            continue;
          }

          slides.forEach(s => {
            if (s && s.audioSyncData) s.audioSyncData = this._compactAudioSyncData(s.audioSyncData, s);
          });

          const isDeck = slides.length > 1 || Boolean(pack.isPlaylist);
          const rawTags = (pack.tags && String(pack.tags).trim()) || (isDeck ? '#통째수업' : '#수업노트');
          const primarySlide = slides[0];
          const summaryText = pack.summary || (isDeck
            ? `📚 ${slides.length}문항 통째 수업 · ${this._buildSlideSummaryBadge(primarySlide)}`
            : this._buildSlideSummaryBadge(primarySlide));

          parsedCandidates.push({
            rawTitle,
            rawTags,
            summaryText,
            isDeck,
            slides
          });
        } catch (err) { }
      }

      if (!parsedCandidates.length) {
        if (!skippedOverSlideLimit) {
          this.showToast(skippedInvalidExt > 0
            ? '⚠️ 클라우드 보관함에는 Graphly 파일(.graphly)만 업로드할 수 있습니다.'
            : '⚠️ 업로드할 수 있는 Graphly 수업 파일(.graphly)이 아닙니다.');
        }
        return [];
      }

      await this._awaitPendingLibrarySyncBeforeWrite();
      const pendingEntries = [];
      const reservedLowerTitles = new Set();
      (this.myLibraryCache || []).forEach(it => {
        if (!it || !this._isOwnedByCurrentCloudUser(it) || this._isCloudItemTrashed(it)) return;
        if (String(it.folder || '').trim() === destFolder) {
          const t = String(it.title || '').trim().toLowerCase();
          if (t) reservedLowerTitles.add(t);
        }
      });
      const getBatchNextTitle = (baseTitle) => {
        const cleanBase = String(baseTitle || '수업 노트').trim().replace(/\s*\(\d+\)$/, '').trim() || '수업 노트';
        if (!reservedLowerTitles.has(cleanBase.toLowerCase())) return cleanBase;
        let n = 2;
        while (n < 1000) {
          const candidate = `${cleanBase} (${n})`;
          if (!reservedLowerTitles.has(candidate.toLowerCase())) return candidate;
          n++;
        }
        return `${cleanBase} (${Date.now().toString().slice(-4)})`;
      };

      let batchAction = null;
      for (let i = 0; i < parsedCandidates.length; i++) {
        const cand = parsedCandidates[i];
        let finalTitle = cand.rawTitle;
        const normCandLower = String(cand.rawTitle || '').trim().toLowerCase();
        let overwriteTarget = this._findDuplicateCloudItem(cand.rawTitle, destFolder);
        if (overwriteTarget && overwriteTarget.isRefPlaylist) {
          overwriteTarget = null;
          finalTitle = getBatchNextTitle(cand.rawTitle);
          reservedLowerTitles.add(finalTitle.toLowerCase());
        }
        const dupPendingIdx = pendingEntries.findIndex(e => String(e.itemObj.title || '').trim().toLowerCase() === normCandLower);

        if (overwriteTarget || dupPendingIdx >= 0) {
          let remainingConflicts = 0;
          const futureSim = new Set(reservedLowerTitles);
          for (let j = i + 1; j < parsedCandidates.length; j++) {
            const jl = String(parsedCandidates[j].rawTitle || '').trim().toLowerCase();
            if (futureSim.has(jl)) remainingConflicts++;
            else futureSim.add(jl);
          }
          const nextTitle = getBatchNextTitle(cand.rawTitle);
          let chosenAction = batchAction;
          if (!chosenAction) {
            const res = await this.promptCloudDuplicateResolution(cand.rawTitle, destFolder, nextTitle, remainingConflicts);
            chosenAction = (res && res.action) || 'cancel';
            if (res && res.applyToAll && remainingConflicts > 0) {
              batchAction = chosenAction;
            }
          }
          if (chosenAction === 'cancel') {
            continue;
          } else if (chosenAction === 'rename') {
            finalTitle = nextTitle;
            overwriteTarget = null;
          } else if (chosenAction === 'overwrite') {
            if (dupPendingIdx >= 0) {
              if (!overwriteTarget && pendingEntries[dupPendingIdx].overwriteTarget) {
                overwriteTarget = pendingEntries[dupPendingIdx].overwriteTarget;
              }
              finalTitle = pendingEntries[dupPendingIdx].itemObj.title || cand.rawTitle;
              pendingEntries.splice(dupPendingIdx, 1);
            } else {
              finalTitle = (overwriteTarget && overwriteTarget.title) || cand.rawTitle;
            }
          }
        }

        reservedLowerTitles.add(String(finalTitle || '').trim().toLowerCase());

        const itemId = overwriteTarget
          ? overwriteTarget.id
          : ('lib_' + (Date.now() + i) + '_' + Math.random().toString(36).slice(2, 7));
        const itemObj = {
          id: itemId,
          title: finalTitle,
          tags: cand.rawTags,
          folder: destFolder,
          summary: cand.summaryText,
          isPlaylist: cand.isDeck,
          slideCount: cand.slides.length,
          playlistSlides: cand.slides,
          ownerUid: this.cloudUser.uid,
          ownerEmail: this.cloudUser.email || '',
          authProvider: this.cloudUser.authProvider || 'email',
          authorName: this.cloudUser.displayName || '내 보관함',
          createdAt: Date.now() + i,
          slideData: null
        };

        const preBundle = await this._prepareCloudVaultCompressedBundle(cand.slides, Date.now() + i);
        itemObj.rawByteSize = preBundle.totalRawByteSize;
        itemObj.byteSize = preBundle.totalByteSize;

        pendingEntries.push({ itemObj, overwriteTarget, preBundle });
      }

      if (!pendingEntries.length) {
        return [];
      }

      // 업로드 전 총 용량 사전 점검 (Free 100MB / Pro 5GB / Premium 20GB)
      let totalNewBytes = 0;
      let totalReplacingBytes = 0;
      let maxEntryBytes = 0;
      pendingEntries.forEach(({ itemObj, overwriteTarget }) => {
        const entrySz = Number(itemObj.byteSize) || 0;
        totalNewBytes += entrySz;
        if (entrySz > maxEntryBytes) maxEntryBytes = entrySz;
        if (overwriteTarget) {
          totalReplacingBytes += Number(overwriteTarget.byteSize) || Number(overwriteTarget.rawByteSize) || 0;
        }
      });
      if (!this.checkCanUploadBytesToCloud(totalNewBytes, totalReplacingBytes, '파일 업로드', maxEntryBytes)) {
        return [];
      }

      const uploadedItems = [];
      let lastUploadRollbackInfo = null;
      for (let i = 0; i < pendingEntries.length; i++) {
        const { itemObj, overwriteTarget, preBundle } = pendingEntries[i];
        try {
          const saveRes = await this._saveLibraryItemWithVaultOrFallback(itemObj, overwriteTarget, preBundle, true, '파일 업로드');
          if (!saveRes || !saveRes.ok) continue;
          const savedManifest = saveRes.manifestItem || itemObj;
          if (overwriteTarget && saveRes.rollbackEntry && saveRes.rollbackEntry.key) {
            lastUploadRollbackInfo = {
              itemId: String(savedManifest.id),
              title: String(savedManifest.title || itemObj.title || '파일'),
              rollbackKey: String(saveRes.rollbackEntry.key)
            };
          }
          if (overwriteTarget) {
            this.myLibraryCache = (this.myLibraryCache || []).filter(x => x && x.id !== itemObj.id);
          }
          this.myLibraryCache.unshift(savedManifest);
          uploadedItems.push(savedManifest);
        } catch (e) { }
      }

      if (!uploadedItems.length) {
        this.showToast('⚠️ 클라우드 서버 업로드에 실패했습니다. 네트워크 연결 또는 로그인 상태를 확인해 주세요.');
        return [];
      }
      this._flashSavedLibraryItemRow(uploadedItems[0].id, 1600);
      if (lastUploadRollbackInfo) {
        this._setCloudInlineUndoBanner({
          kind: 'rollback',
          itemId: lastUploadRollbackInfo.itemId,
          rollbackKey: lastUploadRollbackInfo.rollbackKey,
          label: `[${lastUploadRollbackInfo.title}] 업로드 덮어쓰기 완료`,
          actionLabel: '직전 버전 복원'
        });
      }

      if (destFolder) {
        this._ensureCloudFolderPathRegistered(destFolder, true);
      }

      this._saveMyLibraryCacheForCurrentUser();
      if (this._selectedCloudExplorerKeys) {
        this._selectedCloudExplorerKeys.clear();
      }
      this.syncExportCloudFolderSelect();
      this.renderMyLibraryList();

      const folderPrefix = destFolder ? `[📁 ${destFolder.replace(/\//g, ' › ')}] ` : '';
      this.showToast(uploadedItems.length === 1
        ? `📤 ${folderPrefix}[${uploadedItems[0].title}] 파일을 클라우드에 올렸습니다!`
        : `📤 ${folderPrefix}총 ${uploadedItems.length}개 파일을 클라우드에 올렸습니다!`);
      return uploadedItems;
      };
      return (typeof this._withBatchPinnedPdfDocUids === 'function')
        ? await this._withBatchPinnedPdfDocUids(runBatchUpload)
        : await runBatchUpload();
    }

    // 체크한 보관함 문항들을 하나의 N문항 풀세트로 묶어 슬라이드 배열 반환 (경량 매니페스트 항목도 자동 청크 복원)
    async _collectSelectedLibrarySlides() {
      this._lastCollectSlidesAborted = false;
      const selectedSlides = [];
      const usedMergeSlideUids = new Set();
      const usedMergeSessionIds = new Set();
      const maxSlides = typeof this.getMaxLessonSlidesLimit === 'function' ? this.getMaxLessonSlidesLimit() : 100;
      const selectedFileIds = Array.from(this._selectedCloudExplorerKeys || [])
        .filter(k => k.startsWith('file:'))
        .map(k => k.slice(5));
      const items = selectedFileIds.length > 0
        ? selectedFileIds.map(id => (this.myLibraryCache || []).find(it => it && it.id === id)).filter(Boolean)
        : Array.from(document.querySelectorAll('#myLibraryList .cloud-item-chk:checked'))
          .map(box => this.myLibraryCache[parseInt(box.getAttribute('data-lib-idx'), 10)])
          .filter(Boolean);
      for (const rawItem of items) {
        if (!rawItem || this._isCloudItemTrashed(rawItem)) continue;
        const item = await this._resolveChunkedItem(rawItem);
        if (item && item._vaultLayerLoadFailed) {
          this._lastCollectSlidesAborted = true;
          if (typeof this.showImportantAlertModal === 'function') {
            this.showImportantAlertModal({
              title: '노트 불러오기 실패',
              descHtml: '네트워크 연결이 불안정하여 선택한 노트(또는 음성) 데이터를 완전히 불러오지 못했습니다.<br>원본 데이터 보호를 위해 작업을 중단했으니 연결 확인 후 다시 시도해 주세요.',
              isDanger: true
            });
          } else {
            this.showToast('⚠️ 네트워크 연결이 불안정하여 노트 데이터를 완전히 불러오지 못했습니다.');
          }
          return [];
        }
        if (Array.isArray(item.playlistSlides) && item.playlistSlides.length > 0) {
          if (typeof this._pinSlidePdfDocUidsToBatchSet === 'function') {
            this._pinSlidePdfDocUidsToBatchSet(item.playlistSlides);
          }
          const fileClones = item.playlistSlides.map(sl => this._fastCloneSlideValue(sl));
          this._isolateDeckSlideUidsAndAudioJumps(fileClones, usedMergeSlideUids, usedMergeSessionIds, false);
          for (let sIdx = 0; sIdx < fileClones.length; sIdx++) {
            if (selectedSlides.length >= maxSlides) {
              this._lastCollectSlidesAborted = true;
              this.showToast(`⚠️ 한 수업 노트에는 최대 ${maxSlides}문항까지만 묶을 수 있습니다.`);
              return [];
            }
            const cloneSlide = fileClones[sIdx];
            if (!cloneSlide.slideTitle) {
              cloneSlide.slideTitle = fileClones.length > 1 ? `${item.title || '문항'} (${sIdx + 1})` : (item.title || `문항 ${selectedSlides.length + 1}`);
            }
            selectedSlides.push(cloneSlide);
          }
        } else if (item.slideData) {
          if (typeof this._pinSlidePdfDocUidsToBatchSet === 'function') {
            this._pinSlidePdfDocUidsToBatchSet([item.slideData]);
          }
          if (selectedSlides.length >= maxSlides) {
            this._lastCollectSlidesAborted = true;
            this.showToast(`⚠️ 한 수업 노트에는 최대 ${maxSlides}문항까지만 묶을 수 있습니다.`);
            return [];
          }
          const cloneSlide = this._fastCloneSlideValue(item.slideData);
          this._isolateDeckSlideUidsAndAudioJumps([cloneSlide], usedMergeSlideUids, usedMergeSessionIds, false);
          cloneSlide.slideTitle = item.title || cloneSlide.slideTitle || `문항 ${selectedSlides.length + 1}`;
          selectedSlides.push(cloneSlide);
        }
      }
      if (this._checkAndBlockMixedLessonModeSlides(selectedSlides)) {
        this._lastCollectSlidesAborted = true;
        return [];
      }
      return this._remapPlaylistAudioNextSlideIndices(selectedSlides);
    }

    _slideUsesPdfPageBoardMode(slide) {
      return Boolean(
        slide && (
          slide.pdfPageBoardData ||
          (slide.suspendedPdfBoardState && slide.suspendedPdfBoardState.pdfPageBoardData)
        )
      );
    }

    _slideUsesCropProblemCardMode(slide) {
      if (!slide || this._slideUsesPdfPageBoardMode(slide)) return false;
      const hasPrimaryProb = Boolean(
        slide.primaryProblemCard &&
        slide.primaryProblemCard.problemCardData &&
        !slide.isTempPdfProblemCard
      );
      const hasExtraProb = Boolean(Array.isArray(slide.extraProblems) && slide.extraProblems.length > 0);
      if (hasPrimaryProb || hasExtraProb) return true;
      const hObj = this._parseSlideHistoryObjectSafe(slide);
      if (hObj && Array.isArray(hObj.inkStrokes)) {
        return hObj.inkStrokes.some(st => Boolean(
          st &&
          st.isProblemStamp &&
          !st.onPdfBoard &&
          st.graphStamp &&
          (st.graphStamp.pdfCropRef || st.graphStamp.dataUrl)
        ));
      }
      return false;
    }

    _syncLessonTeachingModeForSlides(slides) {
      const arr = Array.isArray(slides) ? slides : [];
      const hasPageSlides = arr.some(s => this._slideUsesPdfPageBoardMode(s));
      const hasCropSlides = !hasPageSlides && arr.some(s => this._slideUsesCropProblemCardMode(s));
      const nextMode = hasPageSlides ? 'page' : (hasCropSlides ? 'crop' : null);
      const keepSuppress = Boolean(this._suppressStaleIdbPdfForImportedDeck);
      this.setLessonTeachingMode(nextMode);
      if (keepSuppress) {
        this._suppressStaleIdbPdfForImportedDeck = true;
      }
      return nextMode;
    }

    _checkAndBlockMixedLessonModeSlides(_slidesArray) {
      // 영역캡처(문제 카드) 슬라이드와 통 PDF 페이지 슬라이드의 자유 혼합을 허용 (슬라이드별 독립 렌더링 · 뷰어 맞춤 지원)
      return false;
    }

    async bundleSelectedLibraryItemsToFile() {
      return await this._withBatchPinnedPdfDocUids(async () => {
        const selectedSlides = await this._collectSelectedLibrarySlides();
        if (!selectedSlides.length) {
          if (!this._lastCollectSlidesAborted) {
            this.showToast('⚠️ 내 드라이브 파일로 저장할 문항을 1개 이상 체크해 주세요!');
          }
          return null;
        }
        const inpTitle = document.getElementById('inputCloudSaveTitle');
        const inpTags = document.getElementById('inputCloudSaveTags');
        const title = (inpTitle && inpTitle.value.trim())
          ? inpTitle.value.trim()
          : this._allocateNextLocalAutoDateTimeTitle();
        const tags = (inpTags && inpTags.value.trim()) ? inpTags.value.trim() : '#통째수업';
        const fullFilter = { includeProblem: true, includeGraph: true, includeInk: true, includeAudio: true };
        return await this.exportGraphlyDeckFile(title, tags, selectedSlides, fullFilter);
      });
    }

    async fetchMyLibraryFromCloud() {
      if (!this.cloudUser || !this.cloudUser.uid) {
        this.myLibraryCache = [];
        this.renderMyLibraryList();
        return [];
      }
      const reqUid = String(this.cloudUser.uid);
      if (this._inflightLibraryFetchObj && this._inflightLibraryFetchObj.uid === reqUid) {
        return await this._inflightLibraryFetchObj.promise;
      }
      const runFetchTask = (async () => {
        try {
          const idToken = await this._getFirebaseIdTokenForRest(true);
          if (typeof window !== 'undefined' && window.location && /^https?:$/i.test(window.location.protocol) && !idToken) {
            return this.myLibraryCache;
          }
          if (!this.cloudUser || this.cloudUser.uid !== reqUid) return [];
          const uid = reqUid;
        const authCurrentUid = (this._fbAuth && this._fbAuth.currentUser && this._fbAuth.currentUser.uid)
          ? String(this._fbAuth.currentUser.uid)
          : '';
        const normEmail = String(
          (this._fbAuth && this._fbAuth.currentUser && this._fbAuth.currentUser.email) ||
          this.cloudUser.email ||
          ''
        ).trim().toLowerCase();
        const emailVariants = (normEmail && normEmail.includes('@'))
          ? [
            this._getCanonicalUidForEmail(normEmail, '', 'google'),
            this._getCanonicalUidForEmail(normEmail, '', 'email')
          ]
          : [];
        const uidVariants = authCurrentUid
          ? [
            authCurrentUid,
            'acct_' + authCurrentUid.replace(/[^a-z0-9@._-]/g, '_'),
            'id_' + authCurrentUid.replace(/[^a-z0-9@._-]/g, '_')
          ]
          : [];
        const candidateUids = Array.from(new Set([uid, ...uidVariants, ...emailVariants].filter(Boolean)));
        const folderDocId = `folders_${uid}`;
        const altFolderProvider = (this.cloudUser && this.cloudUser.authProvider === 'google') ? 'email' : 'google';
        const sibFolderUid = (normEmail && normEmail.includes('@'))
          ? this._getCanonicalUidForEmail(normEmail, '', altFolderProvider)
          : '';
        const hasSibFolder = Boolean(sibFolderUid && sibFolderUid !== uid);
        const readFolderStatusFn = (typeof this._readUserPreferencesDocStatus === 'function')
          ? (dId) => this._readUserPreferencesDocStatus(dId).catch(() => ({ status: 'error', data: null }))
          : async (dId) => {
            const d = await this._firestoreRestReadDoc('user_preferences', dId, true).catch(() => null);
            return d ? { status: 'ok', data: d } : { status: 'error', data: null };
          };
        const [primaryFolderRes, sibFolderRes, remoteItems] = await Promise.all([
          readFolderStatusFn(folderDocId),
          hasSibFolder ? readFolderStatusFn(`folders_${sibFolderUid}`) : Promise.resolve({ status: 'not_found', data: null }),
          this._firestoreRestQueryByOwner('user_library', candidateUids, 5000, { pageSize: 500, maxPages: 10 }).catch(() => null)
        ]);
        if (!this.cloudUser || this.cloudUser.uid !== uid) return [];
        const priFOk = Boolean(primaryFolderRes && primaryFolderRes.status === 'ok' && primaryFolderRes.data && Array.isArray(primaryFolderRes.data.folders));
        const priFNotFound = Boolean(primaryFolderRes && primaryFolderRes.status === 'not_found');
        const sibFOk = Boolean(hasSibFolder && sibFolderRes && sibFolderRes.status === 'ok' && sibFolderRes.data && Array.isArray(sibFolderRes.data.folders));
        const sibFNotFound = Boolean(!hasSibFolder || (sibFolderRes && sibFolderRes.status === 'not_found'));
        let resolvedFolderDoc = null;
        let shouldSyncPrimaryFolder = false;
        if (priFOk || (priFNotFound && sibFOk)) {
          const useSibFolder = Boolean(
            sibFOk && (
              !priFOk ||
              (Number(sibFolderRes.data.updatedAt) || 0) > (Number(primaryFolderRes.data.updatedAt) || 0)
            )
          );
          resolvedFolderDoc = useSibFolder ? sibFolderRes.data : primaryFolderRes.data;
          if (useSibFolder) {
            const normFolders = (arr) => Array.from(
              new Set((arr || []).map((f) => String(f || '').trim().replace(/^\/+|\/+$/g, '')).filter(Boolean))
            ).sort();
            shouldSyncPrimaryFolder = Boolean(
              !priFOk ||
              JSON.stringify(normFolders(primaryFolderRes.data.folders)) !== JSON.stringify(normFolders(resolvedFolderDoc.folders))
            );
          }
        }
        if (!this.cloudUser || this.cloudUser.uid !== uid) return [];

        // 1. 수업 파일 목록 및 파일별 폴더 위치(folder)·제목(title) 클라우드 최신본 우선 반영
        if (Array.isArray(remoteItems)) {
          const deletingSet = (this._deletingCloudLibraryItemIds instanceof Set) ? this._deletingCloudLibraryItemIds : null;
          const filtered = remoteItems.filter(it => (
            it &&
            (!deletingSet || !deletingSet.has(String(it.id || ''))) &&
            this._isOwnedByCurrentCloudUser(it)
          ));
          const prevMap = new Map();
          (this.myLibraryCache || []).forEach(it => {
            if (it && it.id && (!deletingSet || !deletingSet.has(String(it.id))) && this._isOwnedByCurrentCloudUser(it)) {
              prevMap.set(it.id, it);
            }
          });

          const mergedMap = new Map();
          filtered.forEach(remoteIt => {
            if (!remoteIt || !remoteIt.id) return;
            const prev = prevMap.get(remoteIt.id);
            if (prev && (remoteIt._isChunked || remoteIt._isVaultLayered || remoteIt.isRefPlaylist) && !remoteIt.playlistSlides && !remoteIt.slideData) {
              const keepPrevSlides = (!remoteIt._isVaultLayered && !remoteIt.isRefPlaylist) &&
                !(Number(remoteIt.vaultUpdatedAt || 0) > Number(prev.vaultUpdatedAt || 0));
              const mergedShareLinks = (prev._shareLinksMap || remoteIt._shareLinksMap)
                ? this._mergeShareLinksMaps(prev._shareLinksMap, remoteIt._shareLinksMap)
                : undefined;
              const mergedLinkedShareId = remoteIt.linkedShareId || prev.linkedShareId || '';
              const mergedEntry = {
                ...prev,
                ...remoteIt,
                byteSize: remoteIt.isRefPlaylist ? 0 : (remoteIt.byteSize || prev.byteSize || 0),
                rawByteSize: remoteIt.isRefPlaylist ? 0 : (remoteIt.rawByteSize || prev.rawByteSize || 0),
                playlistSlides: keepPrevSlides ? (prev.playlistSlides || null) : null,
                slideData: keepPrevSlides ? (prev.slideData || null) : null
              };
              if (remoteIt.isRefPlaylist && (prev.playlistShareVaultKeys || remoteIt.playlistShareVaultKeys)) {
                mergedEntry.playlistShareVaultKeys = {
                  ...(prev.playlistShareVaultKeys || {}),
                  ...(remoteIt.playlistShareVaultKeys || {})
                };
              }
              if (mergedLinkedShareId) {
                mergedEntry.linkedShareId = mergedLinkedShareId;
              } else {
                delete mergedEntry.linkedShareId;
              }
              if (mergedShareLinks && Object.keys(mergedShareLinks).length > 0) {
                mergedEntry._shareLinksMap = mergedShareLinks;
              }
              const isInflightTrashTransition = Boolean(
                this._trashedTransitionItemIds instanceof Set &&
                this._trashedTransitionItemIds.has(String(remoteIt.id))
              );
              if (!isInflightTrashTransition) {
                if (Number(remoteIt.deletedAt) > 0) {
                  mergedEntry.deletedAt = Number(remoteIt.deletedAt);
                  mergedEntry.originalFolder = String(
                    remoteIt.originalFolder !== undefined ? remoteIt.originalFolder : (remoteIt.folder || '')
                  ).trim();
                } else {
                  delete mergedEntry.deletedAt;
                  delete mergedEntry.originalFolder;
                }
              }
              mergedMap.set(remoteIt.id, mergedEntry);
            } else {
              mergedMap.set(remoteIt.id, remoteIt);
            }
          });

          // 방금 현재 기기에서 생성 중이어서 아직 서버 응답에 반영 안 된 최신 항목(15초 이내)만 임시 보호
          const now = Date.now();
          prevMap.forEach((prevIt, id) => {
            if (deletingSet && deletingSet.has(String(id || ''))) return;
            if (!mergedMap.has(id) && prevIt.createdAt && (now - prevIt.createdAt < 15000)) {
              mergedMap.set(id, prevIt);
            }
          });

          this._librarySyncedOnceUid = uid;
          this.myLibraryCache = this._sortCloudLibraryItemsInPlace(
            Array.from(mergedMap.values()).map(it => this._normalizePlaylistItemFolderInPlace(it))
          );
          this._saveMyLibraryCacheForCurrentUser();
          this._sweepExpiredCloudTrashItemsInBackground(uid).catch(() => { });
        }

        // 2. 폴더 트리 클라우드 동기화 (교차 로그인 최신본을 단일 권위로 반영하여 유령 폴더 부활 및 중복 쓰기 차단)
        if (resolvedFolderDoc && Array.isArray(resolvedFolderDoc.folders)) {
          this._saveCloudFoldersList(resolvedFolderDoc.folders, shouldSyncPrimaryFolder);
        } else if (priFNotFound && sibFNotFound) {
          try {
            const fKey = this._getCloudFoldersStorageKey();
            const fSaved = fKey ? localStorage.getItem(fKey) : null;
            const fParsed = fSaved ? JSON.parse(fSaved) : null;
            if (Array.isArray(fParsed) && fParsed.length > 0) {
              this._saveCloudFoldersList(fParsed, true);
            }
          } catch (_) { }
        }

        this.syncExportCloudFolderSelect();
        this._requestBackgroundCloudLibraryRefresh();
        } catch (e) { }
        return this.myLibraryCache;
      })().finally(() => {
        if (this._inflightLibraryFetchObj && this._inflightLibraryFetchObj.promise === runFetchTask) {
          this._inflightLibraryFetchObj = null;
        }
      });
      this._inflightLibraryFetchObj = { uid: reqUid, promise: runFetchTask };
      return await runFetchTask;
    }

    // ============================================================================
    // [Stitch 정밀 벡터 아이콘 시스템 & 클라우드 보관함 직접 공유 링크 발급 엔진]
    // ============================================================================
    _clearCloudLibrarySearchInput() {
      this._cloudLibrarySearchQuery = '';
      const inp = document.getElementById('inputCloudLibrarySearch');
      if (inp && inp.value) {
        inp.value = '';
      }
    }

    _cleanCloudFolderDisplayLabel(rawSeg) {
      const rawTrim = String(rawSeg || '').trim();
      if (/^__PLAYLISTS__$/i.test(rawTrim)) return '플레이리스트';
      const cleaned = rawTrim.replace(/^(?:🔗|📁|📂)\s*/u, '').trim();
      return cleaned || rawTrim;
    }

    _cleanCloudFolderPathLabel(rawPath) {
      return String(rawPath || '')
        .split('/')
        .map(s => this._cleanCloudFolderDisplayLabel(s))
        .filter(Boolean)
        .join(' › ');
    }

    _getCloudVaultIconSvg(name) {
      switch (name) {
        case 'cloudRoot':
          return `<svg class="cv-svg cv-svg-cloud" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9Z"/></svg>`;
        case 'folderClosed':
          return `<svg class="cv-svg cv-svg-folder" width="16" height="16" viewBox="0 0 24 24" fill="currentColor" fill-opacity="0.14" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z"/></svg>`;
        case 'folderOpen':
          return `<svg class="cv-svg cv-svg-folder is-open" width="16" height="16" viewBox="0 0 24 24" fill="currentColor" fill-opacity="0.18" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="m6 14 1.5-2.9A2 2 0 0 1 9.24 10H20a2 2 0 0 1 1.94 2.5l-1.54 6a2 2 0 0 1-1.95 1.5H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h3.9a2 2 0 0 1 1.69.9l.81 1.2a2 2 0 0 0 1.67.9H18a2 2 0 0 1 2 2v2"/></svg>`;
        case 'folderMini':
          return `<svg class="cv-svg cv-svg-folder-mini" width="11.5" height="11.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z"/></svg>`;
        case 'allFiles':
          return `<svg class="cv-svg cv-svg-layers" width="14.5" height="14.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2 2 7 12 12 22 7 12 2"/><polyline points="2 17 12 22 22 17"/><polyline points="2 12 12 17 22 12"/></svg>`;
        case 'graphlyFile':
          return `<span class="graphly-file-tile-icon" aria-hidden="true"><svg width="15" height="15" viewBox="0 0 24 24" fill="none"><path d="M3.5 17.5C6.2 6.2 9.8 6.2 12 12C14.2 17.8 17.8 17.8 20.5 6.5" stroke="currentColor" stroke-width="2.05" stroke-linecap="round" stroke-linejoin="round"/><circle cx="7.9" cy="8.9" r="1.75" fill="currentColor"/></svg></span>`;
        case 'shareLink':
          return `<svg class="cv-svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><path d="M9 17H7A5 5 0 0 1 7 7h2"/><path d="M15 7h2a5 5 0 1 1 0 10h-2"/><line x1="8" y1="12" x2="16" y2="12"/></svg>`;
        case 'shareBadgeLink':
          return `<svg class="cv-svg" width="10.5" height="10.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M9 17H7A5 5 0 0 1 7 7h2"/><path d="M15 7h2a5 5 0 1 1 0 10h-2"/><line x1="8" y1="12" x2="16" y2="12"/></svg>`;
        case 'renamePencil':
          return `<svg class="cv-svg" width="13.5" height="13.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/><path d="m15 5 4 4"/></svg>`;
        case 'check':
          return `<svg class="cv-svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>`;
        case 'checkCircle':
          return `<svg class="cv-svg" width="14.5" height="14.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.25" stroke-linecap="round" stroke-linejoin="round"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>`;
        case 'spinner':
          return `<svg class="cv-svg cv-spin" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round"><path d="M21 12a9 9 0 1 1-6.219-8.56"/></svg>`;
        case 'search':
          return `<svg class="cv-svg cv-svg-search" width="13.5" height="13.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>`;
        case 'openCanvas':
          return `<svg class="cv-svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M15 3h6v6"/><path d="M10 14 21 3"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/></svg>`;
        case 'download':
          return `<svg class="cv-svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>`;
        case 'copyFile':
          return `<svg class="cv-svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><rect width="13" height="13" x="9" y="9" rx="2" ry="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>`;
        case 'moveFolder':
          return `<svg class="cv-svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><path d="M2 9V5a2 2 0 0 1 2-2h3.9a2 2 0 0 1 1.69.9l.81 1.2a2 2 0 0 0 1.67.9H20a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-1"/><path d="M2 13h10"/><path d="m9 16 3-3-3-3"/></svg>`;
        case 'trash':
          return `<svg class="cv-svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/></svg>`;
        case 'chevronUp':
          return `<svg class="cv-svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="m18 15-6-6-6 6"/></svg>`;
        case 'arrowUpRight':
          return `<svg class="cv-svg" width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><line x1="7" y1="17" x2="17" y2="7"/><polyline points="7 7 17 7 17 17"/></svg>`;
        case 'lock':
          return `<svg class="cv-svg" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect width="18" height="11" x="3" y="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>`;
        case 'qrCode':
          return `<svg class="cv-svg" width="13.5" height="13.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><path d="M14 14h3v3h-3z"/><path d="M20 14v3h-2"/><path d="M14 20h3"/><path d="M19 19h2v2h-2z"/></svg>`;
        case 'restoreTrash':
          return `<svg class="cv-svg" width="13.5" height="13.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.95" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/></svg>`;
        case 'historyRollback':
          return `<svg class="cv-svg" width="13.5" height="13.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/><path d="M12 7v5l3 2"/></svg>`;
        default:
          return '';
      }
    }

    _mergeShareLinksMaps(mapA, mapB) {
      const a = (mapA && typeof mapA === 'object') ? mapA : {};
      const b = (mapB && typeof mapB === 'object') ? mapB : {};
      const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
      const out = {};
      keys.forEach((sig) => {
        const entA = a[sig];
        const entB = b[sig];
        if (!entA || typeof entA !== 'object') {
          if (entB && typeof entB === 'object') out[sig] = { ...entB };
          return;
        }
        if (!entB || typeof entB !== 'object') {
          out[sig] = { ...entA };
          return;
        }
        const permA = entA.permShortId || (entA.isPermanent && entA.shortId ? entA.shortId : '');
        const permB = entB.permShortId || (entB.isPermanent && entB.shortId ? entB.shortId : '');
        const newerIsB = (Number(entB.createdAt) || 0) >= (Number(entA.createdAt) || 0);
        const keptPermId = String((newerIsB ? (permB || permA) : (permA || permB)) || '');
        const primary = newerIsB ? entB : entA;
        out[sig] = {
          ...primary,
          ...(keptPermId ? { permShortId: keptPermId } : {})
        };
      });
      return out;
    }

    _resolveShareEntryActiveId(entry, nowMs = Date.now()) {
      if (!entry || typeof entry !== 'object') return '';
      const tier = (typeof this.getUserSubscriptionTier === 'function') ? this.getUserSubscriptionTier() : 'free';
      const permId = String(entry.permShortId || (entry.isPermanent && entry.shortId ? entry.shortId : '') || '');
      if (tier === 'premium') {
        return permId;
      }
      if (!entry.isPermanent && entry.shortId) {
        const expMs = Number(entry.expiresAt) || 0;
        const notExpired = expMs <= 0 || expMs > nowMs + 60 * 1000;
        if (!notExpired) return '';
        if (tier === 'pro') {
          const entryDays = Number(entry.shareExpiryDays) || 0;
          const entryTier = String(entry.shareTier || '');
          if ((entryDays > 0 && entryDays < 7) || entryTier === 'free' || entryTier === 'guest') {
            return '';
          }
        }
        return String(entry.shortId);
      }
      return '';
    }

    _resolveLegacyRootTempShareId(item, nowMs = Date.now()) {
      if (!item || !item._tempShareId) return '';
      if (item._shareLinksMap && typeof item._shareLinksMap === 'object' && item._shareLinksMap['1111']) {
        return '';
      }
      const tier = (typeof this.getUserSubscriptionTier === 'function') ? this.getUserSubscriptionTier() : 'free';
      if (tier === 'premium') return '';
      const expMs = Number(item._tempShareExpiresAt) || 0;
      if (!(expMs <= 0 || expMs > nowMs + 60 * 1000)) return '';
      if (tier === 'pro' && expMs > 0) {
        const baseMs = Number(item.updatedAt || item.createdAt) || nowMs;
        if ((expMs - baseMs) < 4 * 86400000) return '';
      }
      return String(item._tempShareId);
    }

    _isShareLinkEntryActive(entry, nowMs = Date.now()) {
      return Boolean(this._resolveShareEntryActiveId(entry, nowMs));
    }

    _hasPermanentCloudItemShare(item) {
      if (!item) return false;
      if (item.linkedShareId) return true;
      if (item._shareLinksMap && typeof item._shareLinksMap === 'object') {
        return Object.values(item._shareLinksMap).some(ent => Boolean(ent && (ent.permShortId || (ent.shortId && ent.isPermanent))));
      }
      return false;
    }

    _getActiveCloudItemShareId(item, filterOpts = null) {
      if (!item) return '';
      const nowMs = Date.now();
      const isPrem = this.isPremiumSubscriber();
      const mapObj = (item._shareLinksMap && typeof item._shareLinksMap === 'object') ? item._shareLinksMap : null;

      if (filterOpts) {
        const sig = this._getExportFilterSignatureKey(filterOpts);
        const mappedId = (mapObj && mapObj[sig]) ? this._resolveShareEntryActiveId(mapObj[sig], nowMs) : '';
        if (mappedId) return mappedId;
        if (sig === '1111') {
          if (isPrem && item.linkedShareId) return String(item.linkedShareId);
          const legacyTempId = this._resolveLegacyRootTempShareId(item, nowMs);
          if (legacyTempId) return legacyTempId;
        }
        return '';
      }

      if (mapObj) {
        const rootId = mapObj['1111'] ? this._resolveShareEntryActiveId(mapObj['1111'], nowMs) : '';
        if (rootId) return rootId;
        for (const ent of Object.values(mapObj)) {
          const aid = this._resolveShareEntryActiveId(ent, nowMs);
          if (aid) return aid;
        }
      }

      if (isPrem && item.linkedShareId) return String(item.linkedShareId);
      const legacyTempId = this._resolveLegacyRootTempShareId(item, nowMs);
      if (legacyTempId) return legacyTempId;
      return '';
    }

    async _copyCloudTextToClipboard(text, opts = null) {
      return await this._copyTextToClipboardReliable(text, opts);
    }

    _countActiveCloudItemShares(item) {
      if (!item) return 0;
      const nowMs = Date.now();
      const activeIds = new Set();
      if (item._shareLinksMap && typeof item._shareLinksMap === 'object') {
        Object.values(item._shareLinksMap).forEach((ent) => {
          const aid = this._resolveShareEntryActiveId(ent, nowMs);
          if (aid) activeIds.add(aid);
        });
      }
      if (this.isPremiumSubscriber() && item.linkedShareId) {
        activeIds.add(String(item.linkedShareId));
      }
      const legacyTempId = this._resolveLegacyRootTempShareId(item, nowMs);
      if (legacyTempId) {
        activeIds.add(legacyTempId);
      }
      return activeIds.size;
    }

    _getCloudShareFilterStageInfo(filterOpts = null) {
      const f = filterOpts || {};
      const p = f.includeProblem !== false;
      const g = f.includeGraph !== false;
      const i = f.includeInk !== false;
      const a = f.includeAudio !== false;
      if (p && g && i && a) {
        return { summaryLabel: '전체 포함', fileSuffix: '전체' };
      }
      if (p && !g && !i && !a) {
        return { summaryLabel: '문제만', fileSuffix: '문제만' };
      }
      const parts = [];
      if (p) parts.push('문제');
      if (g) parts.push('그래프');
      if (i) parts.push('필기');
      if (a) parts.push('음성');
      const joined = parts.join('+') || '선택항목';
      return { summaryLabel: joined, fileSuffix: joined };
    }

    _downloadQrCodePngForUrl(urlStr, rawTitle = '', filterOpts = null) {
      if (!urlStr || typeof document === 'undefined') return { ok: false };
      const MQR = (typeof window !== 'undefined' && window.MiniQRCode)
        ? window.MiniQRCode
        : (typeof MiniQRCode !== 'undefined' ? MiniQRCode : null);
      if (!MQR || typeof MQR.drawToCanvas !== 'function') {
        return { ok: false };
      }
      let qrCanvas = document.getElementById('qrCanvas');
      if (!qrCanvas) {
        qrCanvas = document.createElement('canvas');
        qrCanvas.width = 240;
        qrCanvas.height = 240;
      }
      try {
        MQR.drawToCanvas(urlStr, qrCanvas, {
          size: 240,
          padding: 10,
          fgColor: '#0f172a',
          bgColor: '#ffffff'
        });
        const dataUrl = qrCanvas.toDataURL('image/png');
        const stageInfo = this._getCloudShareFilterStageInfo(filterOpts);
        const cleanBaseTitle = String(rawTitle || 'Graphly')
          .replace(/[\\/:*?"<>|\r\n]+/g, '_')
          .trim()
          .slice(0, 48) || 'Graphly';
        const fileName = `Graphly_QR_${cleanBaseTitle}_${stageInfo.fileSuffix}.png`;
        this._lastDownloadedCloudQrMeta = {
          url: urlStr,
          fileName,
          dataUrl,
          filterSig: this._getExportFilterSignatureKey(filterOpts || {}),
          createdAt: Date.now()
        };
        if (!this._suppressCloudQrBrowserDownload) {
          const env = (typeof this._detectInAppBrowserInfo === 'function') ? this._detectInAppBrowserInfo() : null;
          if (env && env.isInApp && env.isIOS) {
            const qrBlob = this._dataUrlToBlobSync(dataUrl, 'image/png');
            if (qrBlob) {
              this._deliverBlobDownloadSafe(qrBlob, fileName, 'image/png').catch(() => { });
            }
          } else {
            const link = document.createElement('a');
            link.download = fileName;
            link.href = dataUrl;
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
          }
        }
        return { ok: true, fileName, dataUrl };
      } catch (_) {
        return { ok: false };
      }
    }

    _flashCloudShareBtnSuccess(itemId, flashLabel = '링크 복사됨') {
      const listEl = document.getElementById('myLibraryList');
      if (!listEl || !itemId) return;
      const targetRow = listEl.querySelector(`.win-explorer-row[data-row-key="file:${CSS.escape ? CSS.escape(itemId) : itemId}"]`);
      if (!targetRow) return;
      const btn = targetRow.querySelector('.btn-cloud-share-item');
      const cacheTarget = (this.myLibraryCache || []).find(x => x && x.id === itemId) || null;
      const activeCnt = cacheTarget ? this._countActiveCloudItemShares(cacheTarget) : 1;
      if (!btn) return;
      if (btn._shareFlashTimer) {
        clearTimeout(btn._shareFlashTimer);
        btn._shareFlashTimer = null;
      }
      btn.classList.toggle('is-link-active', activeCnt > 0);
      btn.classList.add('is-copied-flash');
      btn.innerHTML = this._getCloudVaultIconSvg('check');
      btn._shareFlashTimer = setTimeout(() => {
        btn._shareFlashTimer = null;
        if (btn && btn.isConnected) {
          btn.classList.remove('is-copied-flash');
          const refreshedItem = (this.myLibraryCache || []).find(x => x && x.id === itemId) || cacheTarget;
          const refreshedCnt = refreshedItem ? this._countActiveCloudItemShares(refreshedItem) : activeCnt;
          const hasActiveNow = refreshedCnt > 0;
          btn.classList.toggle('is-link-active', hasActiveNow);
          const nextTitle = hasActiveNow ? '공유 링크 켜짐 · 클릭하여 복사/QR' : '공유 링크 · QR 뽑기';
          btn.title = nextTitle;
          btn.setAttribute('aria-label', nextTitle);
          if (!btn.classList.contains('is-loading')) {
            btn.innerHTML = this._getCloudVaultIconSvg('shareLink');
          }
        }
      }, 1600);
    }

    initCloudShareOptionPopoverEvents() {
      if (this._cloudShareOptionPopoverBound) return;
      this._cloudShareOptionPopoverBound = true;

      this._cloudSharePopoverFilter = {
        includeProblem: true,
        includeGraph: true,
        includeInk: true,
        includeAudio: true
      };
      this._activeCloudSharePopoverItemId = '';
      this._activeCloudSharePopoverItemRef = null;
      this._activeCloudSharePopoverAnchorBtn = null;

      const popEl = document.getElementById('cloudShareOptionPopover');
      const btnClose = document.getElementById('btnCloseCloudSharePop');
      const chkProblem = document.getElementById('chkCloudShareOptProblem');
      const chkGraph = document.getElementById('chkCloudShareOptGraph');
      const chkInk = document.getElementById('chkCloudShareOptInk');
      const chkAudio = document.getElementById('chkCloudShareOptAudio');
      const btnCopy = document.getElementById('btnCloudSharePopCopyLink');
      const lblCopy = document.getElementById('lblBtnCloudSharePopCopy');
      const btnQr = document.getElementById('btnCloudSharePopSaveQr');
      const lblQr = document.getElementById('lblBtnCloudSharePopQr');
      const listEl = document.getElementById('myLibraryList');

      if (btnClose) {
        btnClose.onclick = (e) => {
          if (e) e.stopPropagation();
          this.closeCloudItemSharePopover();
        };
      }

      const onOptToggle = (key, chkEl) => {
        if (!chkEl) return;
        if (!this._cloudSharePopoverFilter) {
          this._cloudSharePopoverFilter = { includeProblem: true, includeGraph: true, includeInk: true, includeAudio: true };
        }
        this._cloudSharePopoverFilter[key] = Boolean(chkEl.checked);
        const f = this._cloudSharePopoverFilter;
        if (!f.includeProblem && !f.includeGraph && !f.includeInk && !f.includeAudio) {
          this._cloudSharePopoverFilter[key] = true;
          chkEl.checked = true;
          this.showToast('공유에 포함할 항목을 최소 1개 이상 선택해 주세요.', { important: true });
        }
        this._syncCloudShareOptionPopoverUI();
      };

      if (chkProblem) chkProblem.onchange = () => onOptToggle('includeProblem', chkProblem);
      if (chkGraph) chkGraph.onchange = () => onOptToggle('includeGraph', chkGraph);
      if (chkInk) chkInk.onchange = () => onOptToggle('includeInk', chkInk);
      if (chkAudio) chkAudio.onchange = () => onOptToggle('includeAudio', chkAudio);

      const flashPopBtn = (btnEl, lblEl, tempText, origText) => {
        if (!btnEl || !lblEl) return;
        if (btnEl._popFlashTimer) {
          clearTimeout(btnEl._popFlashTimer);
          btnEl._popFlashTimer = null;
        }
        btnEl.classList.add('is-success-flash');
        lblEl.textContent = tempText;
        btnEl._popFlashTimer = setTimeout(() => {
          btnEl.classList.remove('is-success-flash');
          lblEl.textContent = origText;
          btnEl._popFlashTimer = null;
        }, 1500);
      };

      const runPopoverAction = async (mode) => {
        const targetId = this._activeCloudSharePopoverItemId;
        if (!targetId) return;
        const targetItem = (this.myLibraryCache || []).find(x => x && x.id === targetId) || this._activeCloudSharePopoverItemRef;
        if (!targetItem) return;

        const isQr = (mode === 'qr');
        const activeBtn = isQr ? btnQr : btnCopy;
        const activeLbl = isQr ? lblQr : lblCopy;
        const origText = isQr ? 'QR 저장' : '링크 복사';
        const hasExisting = Boolean(this._getActiveCloudItemShareId(targetItem, this._cloudSharePopoverFilter));

        if (btnCopy) btnCopy.disabled = true;
        if (btnQr) btnQr.disabled = true;
        if (!hasExisting && activeLbl) {
          activeLbl.textContent = isQr ? 'QR 생성 중...' : '링크 생성 중...';
        }

        try {
          const liveRowBtn = this._findCloudRowShareBtn(targetId) || this._activeCloudSharePopoverAnchorBtn;
          const shareUrl = await this.shareCloudLibraryItemDirect(
            targetItem,
            liveRowBtn,
            { ...this._cloudSharePopoverFilter },
            { copyClipboard: !isQr, downloadQr: isQr }
          );
          if (shareUrl) {
            flashPopBtn(activeBtn, activeLbl, isQr ? 'QR 저장됨' : '복사 완료', origText);
          } else if (activeLbl) {
            activeLbl.textContent = origText;
          }
        } finally {
          if (btnCopy) btnCopy.disabled = false;
          if (btnQr) btnQr.disabled = false;
          this._syncCloudShareOptionPopoverUI();
          this._positionCloudShareOptionPopover();
        }
      };

      if (btnCopy) {
        btnCopy.onclick = (e) => {
          if (e) e.stopPropagation();
          runPopoverAction('copy');
        };
      }
      if (btnQr) {
        btnQr.onclick = (e) => {
          if (e) e.stopPropagation();
          runPopoverAction('qr');
        };
      }

      if (listEl) {
        listEl.addEventListener('scroll', () => {
          const nowT = (typeof performance !== 'undefined' && typeof performance.now === 'function') ? performance.now() : Date.now();
          if (nowT < (this._restoringCloudListScrollUntil || 0)) return;
          if (this._activeCloudSharePopoverItemId) {
            this.closeCloudItemSharePopover();
          }
        }, { passive: true });
      }

      window.addEventListener('resize', () => {
        if (this._activeCloudSharePopoverItemId) {
          this._positionCloudShareOptionPopover();
        }
      }, { passive: true });

      window.addEventListener('pointerdown', (e) => {
        if (!this._activeCloudSharePopoverItemId || !popEl || popEl.style.display === 'none') return;
        const t = e.target;
        if (t && popEl.contains(t)) return;
        if (t && t.closest && (t.closest('.btn-cloud-share-item') || t.closest('.cloud-perm-link-badge'))) return;
        this.closeCloudItemSharePopover();
      }, { capture: true });

      window.addEventListener('keydown', (e) => {
        if (e.key !== 'Escape') return;
        if (!this._activeCloudSharePopoverItemId || !popEl || popEl.style.display === 'none') return;
        e.preventDefault();
        e.stopPropagation();
        this.closeCloudItemSharePopover();
      }, { capture: true });
    }

    _findCloudRowShareBtn(itemId) {
      const listEl = document.getElementById('myLibraryList');
      if (!listEl || !itemId) return null;
      const escapedId = (typeof CSS !== 'undefined' && CSS.escape) ? CSS.escape(itemId) : itemId;
      const row = listEl.querySelector(`.win-explorer-row[data-row-key="file:${escapedId}"]`);
      return row ? row.querySelector('.btn-cloud-share-item') : null;
    }

    openCloudItemSharePopover(item, anchorBtnEl = null) {
      if (!item || !item.id) return;
      if (typeof this.isCloudLibraryOverQuotaLocked === 'function' && this.isCloudLibraryOverQuotaLocked(true)) {
        return;
      }
      const popEl = document.getElementById('cloudShareOptionPopover');
      if (!popEl) {
        this.shareCloudLibraryItemDirect(item, anchorBtnEl);
        return;
      }

      // 동일 파일의 [🔗] 버튼을 다시 누르면 깔끔하게 토글 닫기
      if (this._activeCloudSharePopoverItemId === item.id && popEl.style.display !== 'none') {
        this.closeCloudItemSharePopover();
        return;
      }

      // 이전 열린 버튼 및 행 하이라이트 정리
      document.querySelectorAll('#myLibraryList .btn-cloud-share-item.is-popover-open').forEach((b) => {
        b.classList.remove('is-popover-open');
      });
      document.querySelectorAll('#myLibraryList .win-explorer-row.is-share-popover-row').forEach((r) => {
        r.classList.remove('is-share-popover-row');
      });

      // ★ 열 때마다 항상 [문제 · 그래프 · 필기 · 음성] 4개 항목 전체 체크 상태로 초기화!
      this._cloudSharePopoverFilter = {
        includeProblem: true,
        includeGraph: true,
        includeInk: true,
        includeAudio: true
      };
      this._activeCloudSharePopoverItemId = item.id;
      this._activeCloudSharePopoverItemRef = item;
      this._activeCloudSharePopoverAnchorBtn = anchorBtnEl || this._findCloudRowShareBtn(item.id);

      const btnCopy = document.getElementById('btnCloudSharePopCopyLink');
      const lblCopy = document.getElementById('lblBtnCloudSharePopCopy');
      const btnQr = document.getElementById('btnCloudSharePopSaveQr');
      const lblQr = document.getElementById('lblBtnCloudSharePopQr');
      [
        [btnCopy, lblCopy, '링크 복사'],
        [btnQr, lblQr, 'QR 저장']
      ].forEach(([b, l, txt]) => {
        if (b && b._popFlashTimer) {
          clearTimeout(b._popFlashTimer);
          b._popFlashTimer = null;
        }
        if (b) {
          b.disabled = false;
          b.classList.remove('is-success-flash');
        }
        if (l) l.textContent = txt;
      });

      if (this._activeCloudSharePopoverAnchorBtn) {
        this._activeCloudSharePopoverAnchorBtn.classList.add('is-popover-open');
        const anchorRow = this._activeCloudSharePopoverAnchorBtn.closest && this._activeCloudSharePopoverAnchorBtn.closest('.win-explorer-row');
        if (anchorRow) anchorRow.classList.add('is-share-popover-row');
      }

      this._syncCloudShareOptionPopoverUI();
      popEl.style.display = 'block';
      this._positionCloudShareOptionPopover();
    }

    closeCloudItemSharePopover() {
      const popEl = document.getElementById('cloudShareOptionPopover');
      if (popEl) {
        popEl.style.display = 'none';
      }
      document.querySelectorAll('#myLibraryList .btn-cloud-share-item.is-popover-open').forEach((b) => {
        b.classList.remove('is-popover-open');
      });
      document.querySelectorAll('#myLibraryList .win-explorer-row.is-share-popover-row').forEach((r) => {
        r.classList.remove('is-share-popover-row');
      });
      this._activeCloudSharePopoverItemId = '';
      this._activeCloudSharePopoverItemRef = null;
      this._activeCloudSharePopoverAnchorBtn = null;
    }

    _positionCloudShareOptionPopover() {
      const popEl = document.getElementById('cloudShareOptionPopover');
      if (!popEl || popEl.style.display === 'none' || !this._activeCloudSharePopoverItemId) return;
      let anchorBtn = this._activeCloudSharePopoverAnchorBtn;
      if (!anchorBtn || !anchorBtn.isConnected) {
        anchorBtn = this._findCloudRowShareBtn(this._activeCloudSharePopoverItemId);
        this._activeCloudSharePopoverAnchorBtn = anchorBtn;
      }
      if (!anchorBtn) {
        this.closeCloudItemSharePopover();
        return;
      }
      anchorBtn.classList.add('is-popover-open');
      const anchorRow = anchorBtn.closest && anchorBtn.closest('.win-explorer-row');
      if (anchorRow) anchorRow.classList.add('is-share-popover-row');

      const btnRect = anchorBtn.getBoundingClientRect();
      if (btnRect.width <= 0 && btnRect.height <= 0) {
        this.closeCloudItemSharePopover();
        return;
      }

      const listEl = document.getElementById('myLibraryList');
      if (listEl) {
        const listRect = listEl.getBoundingClientRect();
        if (listRect.height > 0 && (btnRect.bottom < listRect.top + 4 || btnRect.top > listRect.bottom - 4)) {
          this.closeCloudItemSharePopover();
          return;
        }
      }

      const popW = popEl.offsetWidth || 274;
      const popH = popEl.offsetHeight || 168;
      const vv = (typeof window !== 'undefined' && window.visualViewport) ? window.visualViewport : null;
      const vvLeft = vv ? (Number(vv.offsetLeft) || 0) : 0;
      const vvTop = vv ? (Number(vv.offsetTop) || 0) : 0;
      const vw = (vv && Number(vv.width) > 0) ? Number(vv.width) : (window.innerWidth || 1280);
      const vh = (vv && Number(vv.height) > 0) ? Number(vv.height) : (window.innerHeight || 800);
      const minLeft = Math.round(vvLeft + 12);
      const maxRight = Math.round(vvLeft + vw - 12);

      let left = Math.round(btnRect.left);
      if (left + popW > maxRight) left = maxRight - popW;
      if (left < minLeft) left = minLeft;

      const iosGuard = (typeof this._getIosTopGuardPx === 'function') ? this._getIosTopGuardPx() : 0;
      const deskGuard = (typeof document !== 'undefined' && document.body && document.body.classList.contains('graphly-desktop-app') && !document.body.classList.contains('fullscreen-mode')) ? 36 : 0;
      const minTop = Math.round(Math.max(vvTop + 12, 12 + Math.max(iosGuard, deskGuard)));
      const maxBottom = Math.round(vvTop + vh);
      let top = Math.round(btnRect.bottom + 6);
      if (top + popH > maxBottom - 14 && btnRect.top - popH - 6 >= minTop) {
        top = Math.round(btnRect.top - popH - 6);
      } else if (top + popH > maxBottom - 10) {
        top = Math.max(minTop, maxBottom - popH - 10);
      } else if (top < minTop) {
        top = minTop;
      }

      popEl.style.left = `${left}px`;
      popEl.style.top = `${top}px`;
      const placedRect = popEl.getBoundingClientRect();
      const dx = placedRect.left - left;
      const dy = placedRect.top - top;
      if (Math.abs(dx) > 0.5) {
        popEl.style.left = `${Math.round((left - dx) * 10) / 10}px`;
      }
      if (Math.abs(dy) > 0.5) {
        popEl.style.top = `${Math.round((top - dy) * 10) / 10}px`;
      }
    }

    _syncCloudShareOptionPopoverUI() {
      const popEl = document.getElementById('cloudShareOptionPopover');
      if (!popEl || !this._activeCloudSharePopoverItemId) return;
      const item = (this.myLibraryCache || []).find(x => x && x.id === this._activeCloudSharePopoverItemId) || this._activeCloudSharePopoverItemRef;
      if (!item) return;

      const f = this._cloudSharePopoverFilter || { includeProblem: true, includeGraph: true, includeInk: true, includeAudio: true };
      const lblTitle = document.getElementById('lblCloudSharePopTitle');
      const lblFilterTag = document.getElementById('lblCloudSharePopFilterSummary');
      const lblStatus = document.getElementById('lblCloudSharePopStatus');
      const chkProblem = document.getElementById('chkCloudShareOptProblem');
      const chkGraph = document.getElementById('chkCloudShareOptGraph');
      const chkInk = document.getElementById('chkCloudShareOptInk');
      const chkAudio = document.getElementById('chkCloudShareOptAudio');
      const lblProblem = document.getElementById('lblCloudShareOptProblem');
      const lblGraph = document.getElementById('lblCloudShareOptGraph');
      const lblInk = document.getElementById('lblCloudShareOptInk');
      const lblAudio = document.getElementById('lblCloudShareOptAudio');

      if (lblTitle) {
        lblTitle.textContent = item.title || '공유 링크 · QR';
        lblTitle.title = item.title || '';
      }

      const incP = f.includeProblem !== false;
      const incG = f.includeGraph !== false;
      const incI = f.includeInk !== false;
      const incA = f.includeAudio !== false;
      if (chkProblem) chkProblem.checked = incP;
      if (chkGraph) chkGraph.checked = incG;
      if (chkInk) chkInk.checked = incI;
      if (chkAudio) chkAudio.checked = incA;
      if (lblProblem) lblProblem.classList.toggle('active', incP);
      if (lblGraph) lblGraph.classList.toggle('active', incG);
      if (lblInk) lblInk.classList.toggle('active', incI);
      if (lblAudio) lblAudio.classList.toggle('active', incA);

      const stageInfo = this._getCloudShareFilterStageInfo(f);
      if (lblFilterTag) {
        lblFilterTag.textContent = stageInfo.summaryLabel;
        lblFilterTag.classList.toggle('is-partial', stageInfo.summaryLabel !== '전체 포함');
      }

      if (lblStatus) {
        const sig = this._getExportFilterSignatureKey(f);
        const existingId = this._getActiveCloudItemShareId(item, f);
        if (existingId) {
          const mapEntry = (item._shareLinksMap && item._shareLinksMap[sig]) || null;
          const isPermExisting = this.isPremiumSubscriber() && Boolean(
            (mapEntry && (mapEntry.isPermanent || mapEntry.permShortId)) ||
            (sig === '1111' && item.linkedShareId)
          );
          if (isPermExisting) {
            lblStatus.className = 'cloud-share-pop-status is-active-perm';
            lblStatus.innerHTML = `<span class="pop-status-dot"></span><span>영구 링크 사용 중 · 수정 시 자동 반영</span>`;
          } else {
            const expMs = Number((mapEntry && !mapEntry.isPermanent ? mapEntry.expiresAt : 0) || (sig === '1111' ? item._tempShareExpiresAt : 0)) || 0;
            const remDays = expMs > Date.now()
              ? Math.max(1, Math.ceil((expMs - Date.now()) / (24 * 60 * 60 * 1000)))
              : (Number(mapEntry && mapEntry.shareExpiryDays) || (this.getUserSubscriptionTier() === 'pro' ? 7 : 3));
            lblStatus.className = 'cloud-share-pop-status is-active';
            lblStatus.innerHTML = `<span class="pop-status-dot"></span><span>기간 제한 링크 사용 중 (${remDays}일 남음) · 수정 시 자동 반영</span>`;
          }
        } else {
          const quota = typeof this.getCurrentTierQuota === 'function' ? this.getCurrentTierQuota() : null;
          const tier = (this.cloudUser && this.cloudUser.uid && typeof this.getUserSubscriptionTier === 'function')
            ? this.getUserSubscriptionTier()
            : 'free';
          if (tier === 'premium') {
            lblStatus.className = 'cloud-share-pop-status is-new-perm';
            lblStatus.innerHTML = `<span class="pop-status-dot"></span><span>영구 링크 · 저장 시 자동 반영</span>`;
          } else if (tier === 'pro') {
            const days = (quota && Number(quota.shareExpiryDays) > 0) ? Number(quota.shareExpiryDays) : 7;
            lblStatus.className = 'cloud-share-pop-status';
            lblStatus.innerHTML = `<span class="pop-status-dot"></span><span>기간 제한 링크 (${days}일) · 저장 시 자동 반영</span>`;
          } else {
            const days = (quota && Number(quota.shareExpiryDays) > 0) ? Number(quota.shareExpiryDays) : 3;
            const usage = typeof this.getShareDailyUsageStatus === 'function' ? this.getShareDailyUsageStatus() : null;
            const limit = (usage && usage.dailyLimit) ? usage.dailyLimit : 5;
            const rem = (usage && typeof usage.remainingCount === 'number') ? usage.remainingCount : limit;
            lblStatus.className = 'cloud-share-pop-status';
            lblStatus.innerHTML = `<span class="pop-status-dot"></span><span>기간 제한 링크 (${days}일) · 오늘 ${rem}/${limit}회 남음</span>`;
          }
        }
      }
    }

    // 클라우드 보관함 리스트에서 현재 작업 칠판을 건드리지 않고 원클릭으로 즉시 초경량 주소표(Vault Pointer) 공유 링크 생성 & 복사 / QR 저장!
    // (사본 추가 0바이트 · 선택된 레이어 키만 노출되어 정답 유출 원천 차단 · 덮어쓰기 시 기존 QR 실시간 반영!)
    async shareCloudLibraryItemDirect(item, triggerBtnEl = null, customFilterOpts = null, actionOpts = null) {
      if (!item || !item.id) return null;
      if (typeof this.isCloudLibraryOverQuotaLocked === 'function' && this.isCloudLibraryOverQuotaLocked(true)) {
        return null;
      }
      const effFilter = customFilterOpts
        ? {
          includeProblem: customFilterOpts.includeProblem !== false,
          includeGraph: customFilterOpts.includeGraph !== false,
          includeInk: customFilterOpts.includeInk !== false,
          includeAudio: customFilterOpts.includeAudio !== false
        }
        : { includeProblem: true, includeGraph: true, includeInk: true, includeAudio: true };

      if (!effFilter.includeProblem && !effFilter.includeGraph && !effFilter.includeInk && !effFilter.includeAudio) {
        this.showToast('⚠️ 공유에 포함할 항목(문제·그래프·필기·음성)을 최소 1개 이상 선택해 주세요.');
        return null;
      }

      const wantQr = Boolean(actionOpts && actionOpts.downloadQr);
      const wantCopy = (actionOpts && actionOpts.copyClipboard !== undefined)
        ? Boolean(actionOpts.copyClipboard)
        : !wantQr;
      const stageInfo = this._getCloudShareFilterStageInfo(effFilter);
      const stageToastPrefix = (stageInfo.summaryLabel !== '전체 포함') ? `[${stageInfo.summaryLabel}] ` : '';

      const filterSig = this._getExportFilterSignatureKey(effFilter);
      const base = (typeof this.getPublicShareBaseUrl === 'function')
        ? this.getPublicShareBaseUrl()
        : 'https://graphly.net/';

      let cacheTarget = (this.myLibraryCache || []).find(x => x && x.id === item.id) || item;

      // 1) 동일 옵션(filterSig)에 대해 이미 유효한 영구 링크 또는 만료 전 공유 링크가 있으면 0.00초 즉시 재복사·QR저장 (서버 호출·차감 0!)
      const existingShareId = this._getActiveCloudItemShareId(cacheTarget, effFilter);
      if (existingShareId) {
        const shareUrl = `${base}?s=${existingShareId}`;
        const mapEntry = (cacheTarget._shareLinksMap && cacheTarget._shareLinksMap[filterSig]) || null;
        const isPermExisting = this.isPremiumSubscriber() && Boolean(
          (mapEntry && (mapEntry.isPermanent || mapEntry.permShortId)) ||
          (filterSig === '1111' && cacheTarget.linkedShareId)
        );
        if (wantQr) {
          this._downloadQrCodePngForUrl(shareUrl, cacheTarget.title || item.title, effFilter);
          this._flashCloudShareBtnSuccess(item.id, 'QR 저장됨');
          this.showToast(isPermExisting
            ? `${stageToastPrefix}영구 QR 코드 이미지가 저장되었습니다!`
            : `${stageToastPrefix}QR 코드 이미지가 저장되었습니다!`);
          if (!wantCopy) {
            this._trackWebAnalyticsEvent('share_link', {
              method: 'qr',
              source: 'cloud_library',
              is_permanent: Boolean(isPermExisting)
            });
          }
        }
        if (wantCopy) {
          const copied = await this._copyCloudTextToClipboard(shareUrl, {
            syncExecFirst: Boolean(triggerBtnEl && triggerBtnEl._needsSyncRetryCopy)
          });
          if (copied) {
            if (triggerBtnEl) triggerBtnEl._needsSyncRetryCopy = false;
            this._flashCloudShareBtnSuccess(item.id, '링크 복사됨');
            this.showToast(isPermExisting
              ? `${stageToastPrefix}영구 공유 링크가 클립보드에 복사되었습니다!`
              : `${stageToastPrefix}공유 링크가 클립보드에 복사되었습니다!`);
            this._trackWebAnalyticsEvent('share_link', {
              method: 'link',
              source: 'cloud_library',
              is_permanent: Boolean(isPermExisting)
            });
          } else {
            if (triggerBtnEl) triggerBtnEl._needsSyncRetryCopy = true;
            this.showToast('⚠️ 브라우저 보안 설정으로 자동 복사가 제한되었습니다. 링크 버튼을 한 번 더 눌러 복사해 주세요.');
          }
        }
        return shareUrl;
      }

      // 중복 클릭 가드
      if (!this._creatingDirectCloudShareIds) {
        this._creatingDirectCloudShareIds = new Set();
      }
      const lockKey = `${item.id}:${filterSig}`;
      if (this._creatingDirectCloudShareIds.has(lockKey)) return null;

      // 2) 일일 무료 공유 티켓(Free 일일 5회 / Pro·Premium 무제한) 및 분당 매크로 버스트 사전 점검
      const preUsage = this.getShareDailyUsageStatus();
      if (preUsage.dailyLimit > 0 && preUsage.remainingCount <= 0) {
        this._handleShareDailyLimitExceeded(preUsage.isGuest);
        return null;
      }
      if (typeof this._checkClientShareBurstGuard === 'function' && !this._checkClientShareBurstGuard()) {
        return null;
      }

      const deferredClip = (wantCopy && typeof this._beginDeferredGestureClipboardWrite === 'function')
        ? this._beginDeferredGestureClipboardWrite()
        : null;

      this._creatingDirectCloudShareIds.add(lockKey);
      if (triggerBtnEl) {
        triggerBtnEl.disabled = true;
        triggerBtnEl.classList.add('is-loading');
        triggerBtnEl.innerHTML = this._getCloudVaultIconSvg('spinner');
      }

      try {
        return await this._runWithBatchPinnedPdfSafe(async () => {
        this._purgeExpiredSharedWorkspaces().catch(() => { });
        await this._awaitPendingLibrarySyncBeforeWrite();
        cacheTarget = (this.myLibraryCache || []).find(x => x && x.id === item.id) || cacheTarget;
        await this._mergeLatestRemoteLibraryManifestIntoItem(cacheTarget, null);

        // 타 기기에서 이미 발급해 둔 활성/영구 공유 주소표가 선병합으로 발견되면 중복 티켓 차감 없이 즉시 재사용
        const syncedExistingShareId = this._getActiveCloudItemShareId(cacheTarget, effFilter);
        if (syncedExistingShareId) {
          const syncedShareUrl = `${base}?s=${syncedExistingShareId}`;
          const mapEntry = (cacheTarget._shareLinksMap && cacheTarget._shareLinksMap[filterSig]) || null;
          const isPermSynced = this.isPremiumSubscriber() && Boolean(
            (mapEntry && (mapEntry.isPermanent || mapEntry.permShortId)) ||
            (filterSig === '1111' && cacheTarget.linkedShareId)
          );
          let syncedCopied = false;
          if (wantQr) {
            this._downloadQrCodePngForUrl(syncedShareUrl, cacheTarget.title || item.title, effFilter);
          }
          if (wantCopy) {
            syncedCopied = deferredClip
              ? await deferredClip.complete(syncedShareUrl)
              : await this._copyCloudTextToClipboard(syncedShareUrl);
          }
          this._saveMyLibraryCacheForCurrentUser();
          this.renderMyLibraryList();
          if (wantQr && !wantCopy) {
            this._flashCloudShareBtnSuccess(item.id, 'QR 저장됨');
            this.showToast(isPermSynced
              ? `${stageToastPrefix}영구 QR 코드 이미지가 저장되었습니다!`
              : `${stageToastPrefix}QR 코드 이미지가 저장되었습니다!`);
            this._trackWebAnalyticsEvent('share_link', {
              method: 'qr',
              source: 'cloud_library',
              is_permanent: Boolean(isPermSynced)
            });
          } else if (syncedCopied) {
            if (triggerBtnEl) triggerBtnEl._needsSyncRetryCopy = false;
            this._flashCloudShareBtnSuccess(item.id, '링크 복사됨');
            this.showToast(isPermSynced
              ? `${stageToastPrefix}영구 공유 링크가 클립보드에 복사되었습니다!`
              : `${stageToastPrefix}공유 링크가 클립보드에 복사되었습니다!`);
            this._trackWebAnalyticsEvent('share_link', {
              method: 'link',
              source: 'cloud_library',
              is_permanent: Boolean(isPermSynced)
            });
          } else {
            if (triggerBtnEl) triggerBtnEl._needsSyncRetryCopy = true;
            this.showToast('⚠️ 브라우저 보안 설정으로 자동 복사가 제한되었습니다. 링크 버튼을 한 번 더 눌러 복사해 주세요.');
          }
          return syncedShareUrl;
        }

        if (cacheTarget && cacheTarget.isRefPlaylist) {
          return await this._issueOrSyncRefPlaylistShareLink({
            cacheTarget,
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
          });
        }

        const maxSlides = typeof this.getMaxLessonSlidesLimit === 'function' ? this.getMaxLessonSlidesLimit() : 100;
        let hasVaultKeys = Boolean(cacheTarget._isVaultLayered && cacheTarget.vaultKeys && cacheTarget.vaultKeys.skeletonKey);
        let fallbackResolvedSlides = null;

        // 3) 구버전 클라우드 파일이면 최초 1회만 백그라운드에서 6-채널 원본 볼트(cloud_share_vault)로 자동 전환!
        //    (신규 저장·덮어쓰기 파일은 이미 볼트 키를 보유하므로 슬라이드 다운로드 0바이트로 즉시 주소표만 발급!)
        if (!hasVaultKeys) {
          const resolved = await this._resolveChunkedItem(cacheTarget);
          const fullFilter = { includeProblem: true, includeGraph: true, includeInk: true, includeAudio: true };
          const rawSlides = (Array.isArray(resolved.playlistSlides) && resolved.playlistSlides.length > 0)
            ? JSON.parse(JSON.stringify(resolved.playlistSlides))
            : (resolved.slideData ? [JSON.parse(JSON.stringify(resolved.slideData))] : []);

          if (!rawSlides.length) {
            this.showToast('공유할 수 있는 슬라이드 데이터가 없습니다.');
            return null;
          }
          if (rawSlides.length > maxSlides) {
            this.showToast(`공유 링크는 한 번에 최대 ${maxSlides}문항까지만 생성할 수 있습니다. (현재 ${rawSlides.length}문항)`);
            return null;
          }
          if (typeof this._pinSlidePdfDocUidsToBatchSet === 'function') {
            this._pinSlidePdfDocUidsToBatchSet(rawSlides);
          }

          await this._populateSlideViewerSnapshotsForExport(rawSlides, fullFilter, false);
          fallbackResolvedSlides = rawSlides;

          const migrateObj = {
            ...resolved,
            ...cacheTarget,
            playlistSlides: rawSlides,
            slideData: null,
            slideCount: rawSlides.length,
            isPlaylist: rawSlides.length > 1 || Boolean(cacheTarget.isPlaylist)
          };
          const migRes = await this._saveLibraryItemWithVaultOrFallback(migrateObj, cacheTarget, null, true, '공유 볼트 전환');
          if (migRes && migRes.ok && migRes.manifestItem && migRes.usedVault) {
            const idxInCache = (this.myLibraryCache || []).findIndex(x => x && x.id === cacheTarget.id);
            if (idxInCache >= 0) {
              this.myLibraryCache[idxInCache] = migRes.manifestItem;
            }
            cacheTarget = migRes.manifestItem;
            this._saveMyLibraryCacheForCurrentUser();
            hasVaultKeys = Boolean(cacheTarget._isVaultLayered && cacheTarget.vaultKeys && cacheTarget.vaultKeys.skeletonKey);
          }
        } else {
          const currentSlideCount = Math.max(1, Number(cacheTarget.slideCount) || 1);
          if (currentSlideCount > maxSlides) {
            this.showToast(`공유 링크는 한 번에 최대 ${maxSlides}문항까지만 생성할 수 있습니다. (현재 ${currentSlideCount}문항)`);
            return null;
          }
          if (this.cloudUser && this.cloudUser.uid && !cacheTarget._vaultEmptySeeded && cacheTarget.vaultKeys) {
            try {
              const vk = cacheTarget.vaultKeys;
              const m = (cacheTarget.vaultLayerMeta && typeof cacheTarget.vaultLayerMeta === 'object') ? cacheTarget.vaultLayerMeta : {};
              const seedPairs = [['pr', vk.probKey], ['gr', vk.graphKey], ['ik', vk.inkKey], ['au', vk.audioKey], ['sn', vk.snapKey]];
              await Promise.all(seedPairs.map(([c, k]) => (k && (!m[c] || m[c].exists === false))
                ? this._writeCloudVaultSingleLayer(k, null, 0, this.cloudUser.uid)
                : Promise.resolve()));
              cacheTarget._vaultEmptySeeded = true;
            } catch (_) { }
          }
        }

        const slideCount = Math.max(
          1,
          Number(cacheTarget.slideCount) || (fallbackResolvedSlides ? fallbackResolvedSlides.length : 1)
        );
        const nowMs = Date.now();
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
        const effOwnerUid = (!isGuest && this.cloudUser && this.cloudUser.uid)
          ? this.cloudUser.uid
          : this._getOrCreateGuestShareDeviceId();
        const isPremiumUser = Boolean(!isGuest && quota.tier === 'premium');
        const effPromoBanner = isPremiumUser ? this.getEffectiveSharePromoBanner() : null;

        // 4) 서버 업로드 티켓 발급 및 일일 공유 한도 · 매크로 버스트 원자적 검증 ('cloud_vault' 트랙 명시)
        const ticketRes = await this._requestShareUploadTicket(shortId, slideCount, false, 'cloud_vault');
        if (!ticketRes || !ticketRes.ok) {
          if (ticketRes && ticketRes.code === 'DAILY_SHARE_LIMIT_EXCEEDED') {
            this._syncLocalShareDailyUsage(ticketRes.kstDate, ticketRes.dailyUsed || preUsage.dailyLimit || 5);
            this._handleShareDailyLimitExceeded(preUsage.isGuest);
          } else if (ticketRes && ticketRes.code === 'SHARE_BURST_RATE_LIMIT') {
            this.showToast('⚠️ 단시간에 너무 많은 공유 링크 생성이 감지되었습니다. 잠시 후 다시 시도해 주세요.');
          } else if (ticketRes && ticketRes.code === 'FAIR_USE_SHARE_LIMIT_EXCEEDED') {
            this.showToast('⚠️ 비정상 자동화 방지를 위한 일일 공정 사용 상한에 도달했습니다. 자정 이후 초기화됩니다.');
          } else if (ticketRes && ticketRes.code === 'IP_EMERGENCY_RATE_LIMIT') {
            this.promptCloudLoginForLibrary('현재 네트워크의 비로그인 일일 한도에 도달했습니다. 무료 로그인 후 이용해 주세요.');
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

        // 5) 6-채널 볼트 키 보유 시: shared_workspaces/{shortId}에 슬라이드 본문 없이 허용된 레이어 난수 키만 적힌 초경량 주소표(_isVaultPointer) 업로드!
        if (hasVaultKeys && cacheTarget.vaultKeys) {
          const vk = cacheTarget.vaultKeys;
          const isFullVisual = Boolean(effFilter.includeProblem && effFilter.includeGraph && effFilter.includeInk);
          const hasSnapVaultLayer = Boolean(
            isFullVisual &&
            cacheTarget.vaultLayerMeta &&
            cacheTarget.vaultLayerMeta.sn &&
            cacheTarget.vaultLayerMeta.sn.exists !== false
          );
          const pointerPkg = {
            id: shortId,
            _isVaultPointer: true,
            originLibraryId: cacheTarget.id,
            vaultRefs: {
              skeletonKey: vk.skeletonKey,
              probKey: effFilter.includeProblem ? (vk.probKey || null) : null,
              graphKey: effFilter.includeGraph ? (vk.graphKey || null) : null,
              inkKey: effFilter.includeInk ? (vk.inkKey || null) : null,
              audioKey: effFilter.includeAudio ? (vk.audioKey || null) : null,
              snapKey: hasSnapVaultLayer ? (vk.snapKey || null) : null
            },
            vaultUpdatedAt: Number(cacheTarget.vaultUpdatedAt) || nowMs,
            title: cacheTarget.title || item.title || '공유 수업 노트',
            createdAt: nowMs,
            updatedAt: nowMs,
            expiresAt: expiresAtMs,
            shareTier: verifiedShareTier,
            shareExpiryDays: expDays,
            isPermanentShare: isPerm,
            premiumActiveUntil: premUntilMs,
            promoBanner: verifiedPromoBanner,
            ownerUid: effOwnerUid,
            exportScope: slideCount > 1 ? 'all' : 'current',
            exportFilter: { ...effFilter },
            isPlaylist: slideCount > 1 || Boolean(cacheTarget.isPlaylist),
            slideCount,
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
          } catch (uploadErr) {
            await this._lockShareUploadTicketOnServer(shortId).catch(() => { });
            this.showToast('공유 링크 서버 업로드에 실패했습니다. 네트워크 상태를 확인해 주세요.');
            return null;
          }
        } else {
          // firestore.rules 배포 전(403) 비상 호환 폴백: 기존 필터링 패키지 업로드
          const filteredFallbackSlides = (fallbackResolvedSlides || []).map(s => this._applyExportFilterToSlideData(s, effFilter));
          await this._populateSlideViewerSnapshotsForExport(filteredFallbackSlides, effFilter, true);
          const legacyPkg = {
            id: shortId,
            title: cacheTarget.title || item.title || '공유 수업 노트',
            createdAt: nowMs,
            updatedAt: nowMs,
            expiresAt: expiresAtMs,
            shareTier: verifiedShareTier,
            shareExpiryDays: expDays,
            isPermanentShare: isPerm,
            premiumActiveUntil: premUntilMs,
            promoBanner: verifiedPromoBanner,
            ownerUid: effOwnerUid,
            exportScope: filteredFallbackSlides.length > 1 ? 'all' : 'current',
            exportFilter: { ...effFilter },
            isPlaylist: filteredFallbackSlides.length > 1,
            playlistSlides: filteredFallbackSlides,
            currentIndex: 0
          };
          const fullPkgJson = this._stringifyWithDeduplicatedSnapshots(legacyPkg);
          const cloudPkg = JSON.parse(fullPkgJson);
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
                  createdAt: sl.audioSyncData.createdAt || nowMs,
                  _isLazyAudioStub: true,
                  _lazySlideIdx: idx
                };
              }
            });
          }
          const audioPacked = hasAnyAudio
            ? await this._compressUtf8StringToCloudPayload(JSON.stringify(audioMap))
            : null;
          try {
            const BINARY_CHUNK_LIMIT = 950000;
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
                    { bytesPayload: cBytes, ownerUid: `chunk_audio_${effOwnerUid}`, expireAtMs: isPerm ? 0 : (expiresAtMs || 0) }
                  );
                }));
              }
              cloudPkg._hasLazyAudio = true;
              cloudPkg._binaryAudioChunks = true;
              cloudPkg._audioChunkCollection = 'shared_workspaces';
              cloudPkg._audioChunkPrefix = audioPrefix;
              cloudPkg._audioChunkCount = audioChunks.length;
            }
            await this._firestoreRestWrite('shared_workspaces', shortId, cloudPkg, {
              skipLocalFullCache: true,
              baseOwnerUid: effOwnerUid,
              expireAtMs: isPerm ? 0 : (expiresAtMs || 0),
              isPermanentShare: Boolean(isPerm),
              premiumActiveUntilMs: Number(premUntilMs) || 0
            });
            if (!ticketRes.fallbackLocal) {
              await this._lockShareUploadTicketOnServer(shortId);
            }
          } catch (uploadErr) {
            await this._lockShareUploadTicketOnServer(shortId).catch(() => { });
            this.showToast('공유 링크 서버 업로드에 실패했습니다. 네트워크 상태를 확인해 주세요.');
            return null;
          }
        }

        if (ticketRes && Number(ticketRes.dailyLimit) > 0) {
          this._syncLocalShareDailyUsage(ticketRes.kstDate, ticketRes.dailyUsed);
        }

        // 6) 현재 클라우드 파일 항목의 _shareLinksMap에 옵션별 주소표 ID 기록 및 매니페스트 즉시 동기화!
        if (!cacheTarget._shareLinksMap || typeof cacheTarget._shareLinksMap !== 'object') {
          cacheTarget._shareLinksMap = {};
        }
        const prevMapEnt = cacheTarget._shareLinksMap[filterSig];
        const prevPermId = (prevMapEnt && typeof prevMapEnt === 'object')
          ? String(prevMapEnt.permShortId || (prevMapEnt.isPermanent && prevMapEnt.shortId ? prevMapEnt.shortId : '') || '')
          : '';
        const fallbackRootPermId = (!prevPermId && filterSig === '1111' && cacheTarget.linkedShareId)
          ? String(cacheTarget.linkedShareId)
          : '';
        const resolvedPermShortId = isPerm ? String(shortId) : (prevPermId || fallbackRootPermId);
        cacheTarget._shareLinksMap[filterSig] = {
          shortId,
          isPermanent: Boolean(isPerm),
          ...(resolvedPermShortId ? { permShortId: resolvedPermShortId } : {}),
          shareTier: verifiedShareTier,
          expiresAt: isPerm ? 0 : (expiresAtMs || 0),
          shareExpiryDays: expDays,
          createdAt: nowMs,
          filter: { ...effFilter }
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
        cacheTarget.updatedAt = Date.now();
        this._saveMyLibraryCacheForCurrentUser();

        // 경량 매니페스트에도 링크 메타데이터(_shareLinksMap) 즉시 서버 동기화 (타 기기 최신 볼트/공유 맵 선병합 + await 보장)
        if (this.cloudUser && this.cloudUser.uid) {
          try {
            await this._mergeLatestRemoteLibraryManifestIntoItem(cacheTarget, null);
            if (!cacheTarget._shareLinksMap || typeof cacheTarget._shareLinksMap !== 'object') {
              cacheTarget._shareLinksMap = {};
            }
            cacheTarget._shareLinksMap[filterSig] = {
              shortId,
              isPermanent: Boolean(isPerm),
              ...(resolvedPermShortId ? { permShortId: resolvedPermShortId } : {}),
              shareTier: verifiedShareTier,
              expiresAt: isPerm ? 0 : (expiresAtMs || 0),
              shareExpiryDays: expDays,
              createdAt: nowMs,
              filter: { ...effFilter }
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
            cacheTarget.updatedAt = Date.now();
            this._saveMyLibraryCacheForCurrentUser();
            const ownerOpt = (cacheTarget.ownerUid && this._isOwnedByCurrentCloudUser(cacheTarget))
              ? cacheTarget.ownerUid
              : this.cloudUser.uid;
            if (this._isCloudLibraryItemManifestOnly(cacheTarget)) {
              const manifestObj = {
                ...cacheTarget,
                slideData: null,
                playlistSlides: null
              };
              await this._firestoreRestWriteSingleDoc('user_library', cacheTarget.id, JSON.stringify(manifestObj), {
                ownerUid: ownerOpt,
                expireAtMs: 0
              });
            } else {
              await this._firestoreRestWrite('user_library', cacheTarget.id, cacheTarget);
            }
          } catch (_) { }
        }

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
        this.renderMyLibraryList();
        if (wantQr && !wantCopy) {
          this._flashCloudShareBtnSuccess(item.id, 'QR 저장됨');
        } else if (copied) {
          if (triggerBtnEl) triggerBtnEl._needsSyncRetryCopy = false;
          this._flashCloudShareBtnSuccess(item.id, '링크 복사됨');
        } else if (triggerBtnEl) {
          triggerBtnEl._needsSyncRetryCopy = true;
        }

        const validLabel = isPerm
          ? '영구 공유 링크'
          : `공유 링크(${expDays}일 유효)`;
        if (wantQr && !wantCopy) {
          this.showToast(isPerm
            ? `${stageToastPrefix}영구 QR 코드 이미지가 생성·저장되었습니다!`
            : `${stageToastPrefix}QR 코드 이미지(${expDays}일 유효)가 생성·저장되었습니다!`);
          this._trackWebAnalyticsEvent('share_link', {
            method: 'qr',
            source: 'cloud_library',
            is_permanent: Boolean(isPerm)
          });
        } else if (copied) {
          this.showToast(`${stageToastPrefix}${validLabel}가 생성되어 클립보드에 복사되었습니다!`);
          this._trackWebAnalyticsEvent('share_link', {
            method: 'link',
            source: 'cloud_library',
            is_permanent: Boolean(isPerm)
          });
        } else {
          this.showToast('⚠️ 공유 링크가 생성되었습니다. 링크 버튼을 한 번 더 눌러 복사해 주세요.');
        }
        return shareUrl;
        });
      } finally {
        if (deferredClip) {
          await deferredClip.abort();
        }
        this._creatingDirectCloudShareIds.delete(lockKey);
        if (triggerBtnEl && triggerBtnEl.isConnected) {
          triggerBtnEl.disabled = false;
          triggerBtnEl.classList.remove('is-loading');
          triggerBtnEl.innerHTML = this._getCloudVaultIconSvg('shareLink');
        }
      }
    }

    _initCloudExplorerScrollGuards() {
      if (this._cloudExplorerScrollGuardsBound || typeof window === 'undefined' || typeof document === 'undefined') return;
      this._cloudExplorerScrollGuardsBound = true;
      this._isHoldingCloudScrollbar = false;
      this._cloudScrollbarHoldDeadline = 0;
      this._cloudListScrollActiveUntil = 0;
      this._suppressCloudListClearClickUntil = 0;

      const getNow = () => (typeof performance !== 'undefined' && typeof performance.now === 'function')
        ? performance.now()
        : Date.now();

      const isEventOnNativeScrollbar = (el, e) => {
        if (!el || !e) return false;
        const rect = el.getBoundingClientRect();
        if (!rect || rect.width <= 0 || rect.height <= 0) return false;
        const hasVScroll = el.scrollHeight > el.clientHeight + 1;
        const hasHScroll = el.scrollWidth > el.clientWidth + 1;
        const onRightBar = hasVScroll && typeof e.clientX === 'number' &&
          e.clientX >= (rect.left + el.clientWidth - 2) && e.clientX <= (rect.right + 4);
        const onBottomBar = hasHScroll && typeof e.clientY === 'number' &&
          e.clientY >= (rect.top + el.clientHeight - 2) && e.clientY <= (rect.bottom + 4);
        return Boolean(onRightBar || onBottomBar);
      };

      const releaseScrollbarHold = () => {
        if (!this._isHoldingCloudScrollbar) return;
        this._isHoldingCloudScrollbar = false;
        this._cloudScrollbarHoldDeadline = 0;
        if (this._pendingCloudBgRefreshAfterScroll) {
          this._scheduleDeferredCloudBgRender(80);
        }
      };

      const bindScrollablePane = (el) => {
        if (!el || el._cloudScrollGuardBound) return;
        el._cloudScrollGuardBound = true;
        const onDown = (e) => {
          if (e && typeof e.button === 'number' && e.button !== 0) return;
          const now = getNow();
          if (isEventOnNativeScrollbar(el, e)) {
            this._isHoldingCloudScrollbar = true;
            this._cloudScrollbarHoldDeadline = now + 2400;
            this._cloudListScrollActiveUntil = Math.max(this._cloudListScrollActiveUntil || 0, now + 600);
            this._suppressCloudListClearClickUntil = now + 900;
          }
        };
        el.addEventListener('pointerdown', onDown, { passive: true });
        el.addEventListener('mousedown', onDown, { passive: true });
        el.addEventListener('scroll', () => {
          const now = getNow();
          if (now < (this._restoringCloudListScrollUntil || 0)) return;
          this._cloudListScrollActiveUntil = now + 380;
          if (this._isHoldingCloudScrollbar) {
            this._cloudScrollbarHoldDeadline = now + 1800;
            this._suppressCloudListClearClickUntil = now + 650;
          }
        }, { passive: true });
      };

      bindScrollablePane(document.getElementById('myLibraryList'));
      bindScrollablePane(document.getElementById('cloudFolderChipBar'));

      window.addEventListener('pointerup', releaseScrollbarHold, { passive: true, capture: true });
      window.addEventListener('mouseup', releaseScrollbarHold, { passive: true, capture: true });
      window.addEventListener('pointercancel', releaseScrollbarHold, { passive: true, capture: true });
      window.addEventListener('blur', releaseScrollbarHold, { passive: true });
      window.addEventListener('pointermove', (e) => {
        if (this._isHoldingCloudScrollbar && typeof e.buttons === 'number' && e.buttons === 0) {
          releaseScrollbarHold();
        }
      }, { passive: true });
    }

    _isCloudListScrollActiveNow() {
      const now = (typeof performance !== 'undefined' && typeof performance.now === 'function')
        ? performance.now()
        : Date.now();
      if (this._isHoldingCloudScrollbar) {
        if (now < (this._cloudScrollbarHoldDeadline || 0)) return true;
        this._isHoldingCloudScrollbar = false;
        this._cloudScrollbarHoldDeadline = 0;
      }
      return now < (this._cloudListScrollActiveUntil || 0);
    }

    _scheduleDeferredCloudBgRender(delayMs = 240) {
      this._pendingCloudBgRefreshAfterScroll = true;
      if (this._deferredCloudBgRenderTimer) {
        clearTimeout(this._deferredCloudBgRenderTimer);
      }
      this._deferredCloudBgRenderTimer = setTimeout(() => {
        this._deferredCloudBgRenderTimer = null;
        if (!this._pendingCloudBgRefreshAfterScroll) return;
        this._pendingCloudBgRefreshAfterScroll = false;
        this._requestBackgroundCloudLibraryRefresh();
      }, Math.max(60, Number(delayMs) || 240));
    }

    _computeCloudLibraryViewSignature() {
      if (!this.cloudUser || !this.cloudUser.uid) return 'GUEST';
      const curUid = String(this.cloudUser.uid);
      const quota = typeof this.getCurrentTierQuota === 'function'
        ? this.getCurrentTierQuota()
        : { tier: 'free', maxCloudBytes: 100 * 1024 * 1024, maxCloudLabel: '100 MB' };
      const subInfo = typeof this.getSubscriptionRemainingInfo === 'function'
        ? this.getSubscriptionRemainingInfo()
        : null;
      const isInitialSubPending = Boolean(
        this._syncingSubUid === curUid &&
        this._subSyncedOnceUid !== curUid &&
        !(typeof this._readStoredSubStateForUid === 'function' && this._readStoredSubStateForUid(curUid))
      );
      const usedBytes = typeof this.getUserCloudLibraryTotalBytes === 'function'
        ? this.getUserCloudLibraryTotalBytes()
        : 0;
      const foldersSig = this.getCloudFoldersList().join('\u0001');
      const items = (this.myLibraryCache || []).filter(it => this._isOwnedByCurrentCloudUser(it));
      const itemsSig = items.map(it => {
        const shCnt = typeof this._countActiveCloudItemShares === 'function' ? this._countActiveCloudItemShares(it) : 0;
        const ts = typeof this._getCloudItemEffectiveTimestamp === 'function' ? this._getCloudItemEffectiveTimestamp(it) : 0;
        const rbCnt = typeof this._getCloudItemRollbackEntries === 'function' ? this._getCloudItemRollbackEntries(it.id).length : 0;
        const plRefCnt = (it && it.isRefPlaylist && Array.isArray(it.playlistRefs)) ? it.playlistRefs.length : 0;
        return `${it.id}\t${it.title || ''}\t${it.folder || ''}\t${Number(it.byteSize) || 0}\t${ts}\t${shCnt}\t${it.linkedShareId || ''}\t${Number(it.deletedAt) || 0}\t${it.originalFolder || ''}\t${rbCnt}\t${it.isRefPlaylist ? 1 : 0}\t${plRefCnt}\t${Number(it.slideCount) || 0}`;
      }).join('\n');
      const activeFolder = String(this._activeCloudFolder || '');
      const q = String(this._cloudLibrarySearchQuery || '').trim();
      const sortMode = String(this._cloudExplorerSortMode || 'recent');
      const bannerSig = (this._cloudInlineUndoBanner && Date.now() < Number(this._cloudInlineUndoBanner.expiresAt || 0))
        ? `${this._cloudInlineUndoBanner.kind}:${this._cloudInlineUndoBanner.expiresAt}`
        : '';
      const subSig = `${quota.tier}|${quota.maxCloudBytes}|${usedBytes}|${isInitialSubPending ? 1 : 0}|${subInfo ? subInfo.remainingDays : 0}|${subInfo ? (subInfo.formattedDate || '') : ''}`;
      return `${curUid}::${subSig}::${activeFolder}::${q}::${sortMode}::${bannerSig}::${foldersSig}::${itemsSig}`;
    }

    _requestBackgroundCloudLibraryRefresh() {
      const modalCloud = (typeof document !== 'undefined') ? document.getElementById('modalCloudHub') : null;
      if (!modalCloud || !modalCloud.classList.contains('show')) {
        this._lastRenderedCloudLibraryViewSig = '';
        this._pendingCloudBgRefreshAfterScroll = false;
        return;
      }
      const nextSig = this._computeCloudLibraryViewSignature();
      if (this._lastRenderedCloudLibraryViewSig && nextSig === this._lastRenderedCloudLibraryViewSig) {
        this._pendingCloudBgRefreshAfterScroll = false;
        return;
      }
      if (this._isCloudListScrollActiveNow() || this._renamingCloudFolderPath || this._renamingCloudItemId) {
        this._scheduleDeferredCloudBgRender(240);
        return;
      }
      this._pendingCloudBgRefreshAfterScroll = false;
      this.renderMyLibraryList();
    }

    renderMyLibraryList() {
      if (this._deferredCloudBgRenderTimer) {
        clearTimeout(this._deferredCloudBgRenderTimer);
        this._deferredCloudBgRenderTimer = null;
      }
      this._pendingCloudBgRefreshAfterScroll = false;

      const listEl = document.getElementById('myLibraryList');
      const badgeEl = document.getElementById('badgeMyLibraryCount');
      const toolbarEl = document.getElementById('cloudExplorerAddressToolbar');
      const btnNavUp = document.getElementById('btnCloudNavUp');
      const crumbBar = document.getElementById('cloudExplorerBreadcrumbBar');
      const searchWrap = document.getElementById('cloudLibrarySearchWrap');
      const chipBar = document.getElementById('cloudFolderChipBar');
      const newFolderRow = document.getElementById('cloudNewFolderInlineRow');
      const sidebarEl = document.getElementById('cloudExplorerSidebar');
      const splitterEl = document.getElementById('cloudExplorerSplitter');
      const saveBarEl = document.getElementById('cloudExplorerSaveBar');
      const lblSaveFolder = document.getElementById('lblCloudExplorerSaveFolder');
      const lblCurrentPath = document.getElementById('lblCloudExplorerCurrentPath');

      if (!this.cloudUser || !this.cloudUser.uid) {
        this._resetCloudExplorerScrollOnNextRender = false;
        this._lastRenderedCloudExplorerScrollCtx = '';
        this._lastRenderedCloudLibraryViewSig = 'GUEST';
        if (badgeEl) badgeEl.textContent = '0';
        if (toolbarEl) toolbarEl.style.display = 'none';
        if (searchWrap) searchWrap.style.display = 'none';
        if (sidebarEl) sidebarEl.style.display = 'none';
        if (splitterEl) splitterEl.style.display = 'none';
        if (saveBarEl) saveBarEl.style.display = 'none';
        if (newFolderRow) newFolderRow.style.display = 'none';
        if (lblCurrentPath) lblCurrentPath.textContent = '로그인 필요';
        if (listEl) {
          listEl.innerHTML = `
          <div class="cloud-empty-msg cloud-login-empty-state">
            <span class="cloud-login-empty-icon">${this._getCloudVaultIconSvg('lock')}</span>
            <strong>클라우드 보관함은 로그인 후 이용할 수 있습니다.</strong>
            <button type="button" id="btnCloudEmptyGoLogin" class="btn-cloud-go-settings-login">설정에서 로그인하기</button>
          </div>
        `;
          const btnGoLogin = document.getElementById('btnCloudEmptyGoLogin');
          if (btnGoLogin) {
            btnGoLogin.onclick = () => {
              this.promptCloudLoginForLibrary('계정에 로그인해 주세요.');
            };
          }
        }
        this.updateSelectedPlaylistCount();
        return;
      }

      if (toolbarEl) toolbarEl.style.display = 'flex';
      if (searchWrap) searchWrap.style.display = 'flex';
      if (sidebarEl) sidebarEl.style.display = 'flex';
      if (splitterEl) splitterEl.style.display = 'flex';
      if (saveBarEl) saveBarEl.style.display = 'flex';
      if (chipBar) chipBar.style.display = 'flex';
      if (typeof this._syncCloudExplorerScopeUI === 'function') {
        this._syncCloudExplorerScopeUI();
      }

      this.myLibraryCache = (this.myLibraryCache || []).filter(it => this._isOwnedByCurrentCloudUser(it));
      const trashSummary = this.getUserCloudTrashSummary();
      const totalCount = Math.max(0, this.myLibraryCache.length - trashSummary.count);
      if (badgeEl) badgeEl.textContent = String(totalCount);

      // 0. 좌측 하단 클라우드 사용 용량 게이지 동기화 (Free 100MB / Pro 5GB / Premium 20GB)
      const quotaBoxEl = document.getElementById('cloudStorageQuotaBox');
      if (quotaBoxEl) {
        const quota = typeof this.getCurrentTierQuota === 'function'
          ? this.getCurrentTierQuota()
          : { tier: 'free', tierLabel: '무료', maxCloudBytes: 100 * 1024 * 1024, maxCloudLabel: '100 MB' };
        const usedBytes = this.getUserCloudLibraryTotalBytes();
        const maxBytes = Math.max(1, Number(quota.maxCloudBytes) || (100 * 1024 * 1024));
        const ratioPct = Math.min(100, Math.max(0, (usedBytes / maxBytes) * 100));

        const badgeTierEl = document.getElementById('lblCloudQuotaTierBadge');
        const btnUpgEl = document.getElementById('btnCloudQuotaUpgrade');
        const barFillEl = document.getElementById('barCloudQuotaFill');
        const usageTxtEl = document.getElementById('lblCloudQuotaUsageText');

        if (badgeTierEl) {
          badgeTierEl.className = 'cloud-quota-tier-badge tier-' + quota.tier + ' is-' + quota.tier;
          badgeTierEl.textContent = quota.tier === 'premium'
            ? 'Premium 플랜'
            : (quota.tier === 'pro' ? 'Pro 플랜' : '무료 플랜');
          const subInfo = typeof this.getSubscriptionRemainingInfo === 'function'
            ? this.getSubscriptionRemainingInfo()
            : null;
          if (subInfo && subInfo.isPaid && subInfo.remainingDays > 0) {
            const dateSuffix = subInfo.formattedDate ? ` (${subInfo.formattedDate}까지)` : '';
            badgeTierEl.title = `${subInfo.remainingDays}일 남음${dateSuffix}`;
          } else {
            badgeTierEl.title = '';
          }
        }
        if (btnUpgEl) {
          if (quota.tier === 'premium') {
            btnUpgEl.style.display = 'none';
          } else {
            btnUpgEl.style.display = 'inline-flex';
            const upgLabel = quota.tier === 'pro' ? '20GB 확장' : '용량 확장';
            btnUpgEl.innerHTML = `<span>${upgLabel}</span>${this._getCloudVaultIconSvg('arrowUpRight')}`;
          }
        }
        if (barFillEl) {
          barFillEl.style.width = `${ratioPct.toFixed(1)}%`;
          barFillEl.classList.toggle('is-warn', ratioPct >= 80 && ratioPct < 95);
          barFillEl.classList.toggle('is-danger', ratioPct >= 95);
        }
        if (usageTxtEl) {
          const usedStr = typeof this.formatBytesHuman === 'function' ? this.formatBytesHuman(usedBytes) : `${usedBytes} B`;
          const curUid = (this.cloudUser && this.cloudUser.uid) ? String(this.cloudUser.uid) : '';
          const isInitialSubPending = Boolean(
            curUid &&
            this._syncingSubUid === curUid &&
            this._subSyncedOnceUid !== curUid &&
            !(typeof this._readStoredSubStateForUid === 'function' && this._readStoredSubStateForUid(curUid))
          );
          if (quota.tier !== 'premium' && usedBytes > maxBytes && !isInitialSubPending) {
            const cfg = typeof this.getSubscriptionQuotaConfig === 'function' ? this.getSubscriptionQuotaConfig() : null;
            const retDays = (cfg && Number(cfg.overQuotaRetentionDays) > 0) ? Number(cfg.overQuotaRetentionDays) : 60;
            usageTxtEl.textContent = `${usedStr} / ${quota.maxCloudLabel} (초과 · 만료 ${retDays}일 후 삭제)`;
            usageTxtEl.style.color = '#dc2626';
          } else {
            const pctStr = ratioPct < 0.1 && usedBytes > 0 ? '0.1' : ratioPct.toFixed(ratioPct >= 10 ? 0 : 1);
            usageTxtEl.textContent = `${usedStr} / ${quota.maxCloudLabel} (${pctStr}%)`;
            usageTxtEl.style.color = '';
          }
        }
        let trashQuotaRow = document.getElementById('cloudQuotaTrashHintRow');
        if (trashSummary.count > 0) {
          if (!trashQuotaRow) {
            trashQuotaRow = document.createElement('div');
            trashQuotaRow.id = 'cloudQuotaTrashHintRow';
            trashQuotaRow.className = 'cloud-quota-trash-hint-row';
            quotaBoxEl.appendChild(trashQuotaRow);
          }
          const trashSizeStr = typeof this.formatBytesHuman === 'function'
            ? this.formatBytesHuman(trashSummary.bytes)
            : `${trashSummary.bytes} B`;
          trashQuotaRow.style.display = 'flex';
          trashQuotaRow.innerHTML = `
            <span class="cloud-quota-trash-text">휴지통 ${this._escapeHtmlStr(trashSizeStr)} (${trashSummary.count}개)</span>
            <button type="button" class="cloud-quota-trash-empty-btn">비우기</button>
          `;
          const btnEmptySmall = trashQuotaRow.querySelector('.cloud-quota-trash-empty-btn');
          if (btnEmptySmall) {
            btnEmptySmall.onclick = (e) => {
              e.stopPropagation();
              this.emptyCloudTrashWithConfirm();
            };
          }
        } else if (trashQuotaRow) {
          trashQuotaRow.style.display = 'none';
        }
      }

      // 1. 폴더 트리 전체 경로 목록 조회 및 현재 경로 정규화
      this.myLibraryCache.forEach(it => this._normalizePlaylistItemFolderInPlace(it));
      const allFolderPaths = this.getCloudFoldersList();
      const noteFolderPaths = allFolderPaths.filter(fp => !this._isPlaylistSpacePath(fp));
      const playlistSubfolderPaths = allFolderPaths.filter(fp => this._isPlaylistSubfolderPath(fp));
      const canonicalFolderByLow = new Map();
      allFolderPaths.forEach(fp => canonicalFolderByLow.set(fp.toLowerCase(), fp));
      if (this._activeCloudFolder === '__UNCATEGORIZED__') {
        this._activeCloudFolder = '';
      }
      if (this._activeCloudFolder && this._activeCloudFolder !== '__ALL_RECENT__' && this._activeCloudFolder !== '__PLAYLISTS__' && this._activeCloudFolder !== '__TRASH__') {
        const prevRaw = String(this._activeCloudFolder);
        const matchedActive = canonicalFolderByLow.get(prevRaw.toLowerCase());
        this._activeCloudFolder = matchedActive || (this._isPlaylistSpacePath(prevRaw) ? '__PLAYLISTS__' : '');
      }
      const activeFolder = this._activeCloudFolder || '';
      const isAllRecentMode = (activeFolder === '__ALL_RECENT__');
      const isPlaylistsSpace = this._isPlaylistSpacePath(activeFolder);
      const isPlaylistsRoot = (activeFolder === '__PLAYLISTS__');
      const isTrashMode = (activeFolder === '__TRASH__');
      const saveTargetFolder = (isAllRecentMode || isPlaylistsSpace || isTrashMode) ? '' : activeFolder;
      const btnAddRootFolderEl = document.getElementById('btnCloudAddRootFolder');
      const btnUploadLocalEl = document.getElementById('btnCloudUploadLocalFiles');
      const btnOpenPlBuilderEl = document.getElementById('btnCloudOpenPlaylistBuilder');
      if (btnAddRootFolderEl) {
        btnAddRootFolderEl.style.display = isTrashMode ? 'none' : '';
      }
      if (btnUploadLocalEl) {
        btnUploadLocalEl.style.display = (isTrashMode || isPlaylistsSpace) ? 'none' : '';
      }
      if (btnOpenPlBuilderEl) {
        btnOpenPlBuilderEl.style.display = isTrashMode ? 'none' : '';
      }
      if (isTrashMode && newFolderRow) {
        newFolderRow.style.display = 'none';
      }

      if (lblSaveFolder) {
        lblSaveFolder.textContent = saveTargetFolder
          ? `(${this._cleanCloudFolderDisplayLabel(saveTargetFolder.split('/').pop())})`
          : '(내 클라우드)';
      }
      if (btnNavUp) {
        btnNavUp.disabled = (!activeFolder || isAllRecentMode || isPlaylistsRoot || isTrashMode);
      }

      if (!this._selectedCloudExplorerKeys) {
        this._selectedCloudExplorerKeys = new Set();
      }

      // 내 PC(윈도우 탐색기 등)에서 .graphly 파일을 끌어다 놓았을 때 해당 폴더로 즉시 업로드하는 외부 파일 드롭 전용 헬퍼
      const bindExternalFileDropTarget = (el, targetPath) => {
        if (!el) return;
        el.dataset.dropFolder = targetPath;
        el.ondragover = (e) => {
          const isExternalFiles = e.dataTransfer && Array.from(e.dataTransfer.types || []).includes('Files');
          if (!isExternalFiles) return;
          e.preventDefault();
          e.stopPropagation();
          if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
          if (listEl && listEl !== el) listEl.classList.remove('drop-target-hover');
          el.classList.add('drop-target-hover');
        };
        el.ondragleave = (e) => {
          if (!el.contains(e.relatedTarget)) {
            el.classList.remove('drop-target-hover');
          }
        };
        el.ondrop = (e) => {
          if (!e.dataTransfer || !e.dataTransfer.files || !e.dataTransfer.files.length) return;
          e.preventDefault();
          e.stopPropagation();
          el.classList.remove('drop-target-hover');
          this.uploadLocalGraphlyFilesToCloud(e.dataTransfer.files, targetPath);
        };
      };

      // 2. 상단 탐색기 주소 표시줄 (Breadcrumb) 렌더링
      if (crumbBar) {
        crumbBar.innerHTML = '';
        if (isPlaylistsSpace) {
          const plRootCrumb = document.createElement('button');
          plRootCrumb.type = 'button';
          plRootCrumb.className = 'win-crumb-item' + (isPlaylistsRoot ? ' active' : '');
          plRootCrumb.innerHTML = `${this._getPlaylistStackIconSvg(14)}<span>플레이리스트</span>`;
          plRootCrumb.onclick = () => {
            this._clearCloudLibrarySearchInput();
            this._activeCloudFolder = '__PLAYLISTS__';
            this._selectedCloudExplorerKeys.clear();
            this.renderMyLibraryList();
          };
          crumbBar.appendChild(plRootCrumb);

          if (!isPlaylistsRoot) {
            const subSegs = activeFolder.split('/').slice(1);
            let accum = '__PLAYLISTS__';
            subSegs.forEach((seg, idx) => {
              accum = `${accum}/${seg}`;
              const targetP = accum;
              const sep = document.createElement('span');
              sep.className = 'win-crumb-sep';
              sep.textContent = '›';
              crumbBar.appendChild(sep);

              const isLast = (idx === subSegs.length - 1);
              const cBtn = document.createElement('button');
              cBtn.type = 'button';
              cBtn.className = 'win-crumb-item' + (isLast ? ' active is-current-seg' : '');
              cBtn.innerHTML = `${this._getCloudVaultIconSvg(isLast ? 'folderOpen' : 'folderClosed')}<span>${this._escapeHtmlStr(this._cleanCloudFolderDisplayLabel(seg))}</span>`;
              cBtn.onclick = () => {
                this._clearCloudLibrarySearchInput();
                this._activeCloudFolder = targetP;
                this._selectedCloudExplorerKeys.clear();
                this.renderMyLibraryList();
              };
              crumbBar.appendChild(cBtn);
            });
          }
        } else {
          const homeCrumb = document.createElement('button');
          homeCrumb.type = 'button';
          homeCrumb.className = 'win-crumb-item' + (activeFolder === '' ? ' active' : '');
          homeCrumb.innerHTML = `${this._getCloudVaultIconSvg('cloudRoot')}<span>내 클라우드</span>`;
          homeCrumb.onclick = () => {
            this._clearCloudLibrarySearchInput();
            this._activeCloudFolder = '';
            this._selectedCloudExplorerKeys.clear();
            this.syncExportCloudFolderSelect();
            this.renderMyLibraryList();
          };
          bindExternalFileDropTarget(homeCrumb, '');
          crumbBar.appendChild(homeCrumb);

          if (isAllRecentMode) {
            const sep = document.createElement('span');
            sep.className = 'win-crumb-sep';
            sep.textContent = '›';
            crumbBar.appendChild(sep);

            const recCrumb = document.createElement('button');
            recCrumb.type = 'button';
            recCrumb.className = 'win-crumb-item active';
            recCrumb.innerHTML = `${this._getCloudVaultIconSvg('allFiles')}<span>전체 파일 보기</span>`;
            crumbBar.appendChild(recCrumb);
          } else if (isTrashMode) {
            const sep = document.createElement('span');
            sep.className = 'win-crumb-sep';
            sep.textContent = '›';
            crumbBar.appendChild(sep);

            const trashCrumb = document.createElement('button');
            trashCrumb.type = 'button';
            trashCrumb.className = 'win-crumb-item active';
            trashCrumb.innerHTML = `${this._getCloudVaultIconSvg('trash')}<span>휴지통 (7일 보관)</span>`;
            crumbBar.appendChild(trashCrumb);
          } else if (activeFolder) {
            const segs = activeFolder.split('/');
            let accum = '';
            segs.forEach((seg, idx) => {
              accum = accum ? `${accum}/${seg}` : seg;
              const targetP = accum;
              const sep = document.createElement('span');
              sep.className = 'win-crumb-sep';
              sep.textContent = '›';
              crumbBar.appendChild(sep);

              const isLast = (idx === segs.length - 1);
              const cBtn = document.createElement('button');
              cBtn.type = 'button';
              cBtn.className = 'win-crumb-item' + (isLast ? ' active is-current-seg' : '');
              cBtn.innerHTML = `${this._getCloudVaultIconSvg(isLast ? 'folderOpen' : 'folderClosed')}<span>${this._escapeHtmlStr(this._cleanCloudFolderDisplayLabel(seg))}</span>`;
              cBtn.onclick = () => {
                this._clearCloudLibrarySearchInput();
                this._activeCloudFolder = targetP;
                this._selectedCloudExplorerKeys.clear();
                this.syncExportCloudFolderSelect();
                this.renderMyLibraryList();
              };
              bindExternalFileDropTarget(cBtn, targetP);
              crumbBar.appendChild(cBtn);
            });
          }
        }
      }

      this._syncCloudExplorerSortButtonUI();
      const isNameSort = (this._cloudExplorerSortMode === 'name');
      const q = String(this._cloudLibrarySearchQuery || '').trim();
      const wasModalFreshOpen = Boolean(this._resetCloudExplorerScrollOnNextRender);
      this._resetCloudExplorerScrollOnNextRender = false;
      const scrollCtxKey = `${this.cloudUser.uid}|${activeFolder}|${q}|${isNameSort ? 'name' : 'recent'}`;
      const shouldResetListScroll = Boolean(wasModalFreshOpen || this._lastRenderedCloudExplorerScrollCtx !== scrollCtxKey);
      this._lastRenderedCloudExplorerScrollCtx = scrollCtxKey;
      const prevTreeScrollTop = (!wasModalFreshOpen && chipBar) ? chipBar.scrollTop : 0;
      const prevTreeScrollLeft = (!wasModalFreshOpen && chipBar) ? chipBar.scrollLeft : 0;
      const prevListScrollTop = (!shouldResetListScroll && listEl) ? listEl.scrollTop : 0;

      // 3. 좌측 폴더 트리 사이드바 렌더링
      if (!this._collapsedCloudFolders) {
        this._collapsedCloudFolders = new Set();
      }

      const getDirectChildFolders = (parentPath) => {
        const cleanParent = String(parentPath || '').trim();
        const pLow = cleanParent.toLowerCase();
        const pool = this._isPlaylistSpacePath(cleanParent) ? playlistSubfolderPaths : noteFolderPaths;
        const children = pool.filter(p => {
          if (!cleanParent) return !p.includes('/');
          return p.toLowerCase().startsWith(pLow + '/') && !p.slice(cleanParent.length + 1).includes('/');
        });
        if (isNameSort) {
          children.sort((a, b) => this._compareCloudStringsNatural(
            this._cleanCloudFolderDisplayLabel(a.split('/').pop()),
            this._cleanCloudFolderDisplayLabel(b.split('/').pop())
          ));
        }
        return children;
      };

      if (chipBar) {
        chipBar.innerHTML = '';

        // (A) 루트: 내 클라우드
        const homeNode = document.createElement('div');
        homeNode.className = 'cloud-tree-node' + (activeFolder === '' ? ' active' : '');
        homeNode.innerHTML = `
        <div class="cloud-tree-node-left">
          <span class="cloud-tree-icon">${this._getCloudVaultIconSvg('cloudRoot')}</span>
          <span class="cloud-tree-name">내 클라우드</span>
        </div>
      `;
        homeNode.onclick = () => {
          this._clearCloudLibrarySearchInput();
          this._activeCloudFolder = '';
          this._selectedCloudExplorerKeys.clear();
          this.syncExportCloudFolderSelect();
          this.renderMyLibraryList();
        };
        bindExternalFileDropTarget(homeNode, '');
        chipBar.appendChild(homeNode);

        // (B) 재귀 폴더 트리 노드 렌더링
        const renderFolderTreeLevel = (parentPath, ancestorContinuationFlags = []) => {
          const children = getDirectChildFolders(parentPath);
          children.forEach((fPath, idx) => {
            const isLastSibling = (idx === children.length - 1);
            const segName = fPath.split('/').pop();
            const subChildren = getDirectChildFolders(fPath);
            const hasSubs = subChildren.length > 0;
            const isCollapsed = this._collapsedCloudFolders.has(fPath);
            const isAct = (activeFolder === fPath);
            const isOpenBranch = isAct || activeFolder.startsWith(fPath + '/');

            let indentGuidesHtml = '<span class="cloud-tree-indent-group">';
            for (let d = 0; d < ancestorContinuationFlags.length; d++) {
              const keepVerticalLine = ancestorContinuationFlags[d];
              indentGuidesHtml += `<span class="cloud-tree-indent-guide${keepVerticalLine ? ' has-vline' : ' is-blank'}"></span>`;
            }
            indentGuidesHtml += `<span class="cloud-tree-indent-guide is-branch${isLastSibling ? ' is-last-branch' : ''}"></span>`;
            indentGuidesHtml += '</span>';

            const safeTreePathTitle = this._escapeHtmlStr(this._cleanCloudFolderPathLabel(fPath));
            const safeTreeSegName = this._escapeHtmlStr(this._cleanCloudFolderDisplayLabel(segName));
            const node = document.createElement('div');
            node.className = 'cloud-tree-node' + (isAct ? ' active' : '');
            node.innerHTML = `
            <div class="cloud-tree-node-left">
              ${indentGuidesHtml}
              <span class="cloud-tree-icon">${this._getCloudVaultIconSvg(isOpenBranch ? 'folderOpen' : 'folderClosed')}</span>
              <span class="cloud-tree-name" title="${safeTreePathTitle}">${safeTreeSegName}</span>
            </div>
          `;

            node.onclick = () => {
              this._clearCloudLibrarySearchInput();
              if (this._activeCloudFolder === fPath && hasSubs) {
                if (this._collapsedCloudFolders.has(fPath)) {
                  this._collapsedCloudFolders.delete(fPath);
                } else {
                  this._collapsedCloudFolders.add(fPath);
                }
              } else {
                this._activeCloudFolder = fPath;
                if (hasSubs && this._collapsedCloudFolders.has(fPath)) {
                  this._collapsedCloudFolders.delete(fPath);
                }
              }
              this._selectedCloudExplorerKeys.clear();
              this.syncExportCloudFolderSelect();
              this.renderMyLibraryList();
            };

            if (!this._isPlaylistSpacePath(fPath)) {
              bindExternalFileDropTarget(node, fPath);
            }
            chipBar.appendChild(node);

            if (hasSubs && !isCollapsed) {
              renderFolderTreeLevel(fPath, [...ancestorContinuationFlags, !isLastSibling]);
            }
          });
        };

        renderFolderTreeLevel('', []);

        // (C) 독립 루트: 플레이리스트 전용 공간 + 하위 폴더 트리
        const plDivider = document.createElement('div');
        plDivider.className = 'cloud-tree-divider';
        chipBar.appendChild(plDivider);

        const activePlaylistsCount = this.myLibraryCache.filter(it => it && it.isRefPlaylist && !this._isCloudItemTrashed(it)).length;
        const plRootSubs = getDirectChildFolders('__PLAYLISTS__');
        const plHasSubs = plRootSubs.length > 0;
        const plCollapsed = this._collapsedCloudFolders.has('__PLAYLISTS__');
        const playlistsNode = document.createElement('div');
        playlistsNode.className = 'cloud-tree-node' + (isPlaylistsRoot ? ' active' : '');
        const plCountBadgeHtml = activePlaylistsCount > 0
          ? `<span class="cloud-tree-trash-badge">${activePlaylistsCount}</span>`
          : '';
        playlistsNode.innerHTML = `
        <div class="cloud-tree-node-left">
          <span class="cloud-tree-icon">${this._getPlaylistStackIconSvg(14)}</span>
          <span class="cloud-tree-name">플레이리스트</span>
          ${plCountBadgeHtml}
        </div>
      `;
        playlistsNode.onclick = () => {
          this._clearCloudLibrarySearchInput();
          if (this._activeCloudFolder === '__PLAYLISTS__' && plHasSubs) {
            if (this._collapsedCloudFolders.has('__PLAYLISTS__')) {
              this._collapsedCloudFolders.delete('__PLAYLISTS__');
            } else {
              this._collapsedCloudFolders.add('__PLAYLISTS__');
            }
          } else {
            this._activeCloudFolder = '__PLAYLISTS__';
            if (plHasSubs && this._collapsedCloudFolders.has('__PLAYLISTS__')) {
              this._collapsedCloudFolders.delete('__PLAYLISTS__');
            }
          }
          this._selectedCloudExplorerKeys.clear();
          this.renderMyLibraryList();
        };
        chipBar.appendChild(playlistsNode);

        if (plHasSubs && !plCollapsed) {
          renderFolderTreeLevel('__PLAYLISTS__', []);
        }

        // (D) 하단 구분선 + 전체 파일 보기 + 휴지통
        const divider = document.createElement('div');
        divider.className = 'cloud-tree-divider';
        chipBar.appendChild(divider);

        const allRecentNode = document.createElement('div');
        allRecentNode.className = 'cloud-tree-node' + (isAllRecentMode ? ' active' : '');
        allRecentNode.innerHTML = `
        <div class="cloud-tree-node-left">
          <span class="cloud-tree-icon">${this._getCloudVaultIconSvg('allFiles')}</span>
          <span class="cloud-tree-name">전체 파일 보기</span>
        </div>
      `;
        allRecentNode.onclick = () => {
          this._clearCloudLibrarySearchInput();
          this._activeCloudFolder = '__ALL_RECENT__';
          this._selectedCloudExplorerKeys.clear();
          this.renderMyLibraryList();
        };
        chipBar.appendChild(allRecentNode);

        const trashNode = document.createElement('div');
        trashNode.className = 'cloud-tree-node cloud-tree-trash-node' + (isTrashMode ? ' active' : '');
        const trashBadgeHtml = trashSummary.count > 0
          ? `<span class="cloud-tree-trash-badge">${trashSummary.count}</span>`
          : '';
        trashNode.innerHTML = `
        <div class="cloud-tree-node-left">
          <span class="cloud-tree-icon">${this._getCloudVaultIconSvg('trash')}</span>
          <span class="cloud-tree-name">휴지통</span>
          ${trashBadgeHtml}
        </div>
      `;
        trashNode.onclick = () => {
          if (typeof this.closeCloudItemSharePopover === 'function') {
            this.closeCloudItemSharePopover();
          }
          this._clearCloudLibrarySearchInput();
          this._activeCloudFolder = '__TRASH__';
          this._selectedCloudExplorerKeys.clear();
          this.renderMyLibraryList();
        };
        chipBar.appendChild(trashNode);
        if (!wasModalFreshOpen && (prevTreeScrollTop > 0 || prevTreeScrollLeft > 0)) {
          chipBar.scrollTop = prevTreeScrollTop;
          chipBar.scrollLeft = prevTreeScrollLeft;
        }
      }

      if (!listEl) return;
      this._restoringCloudListScrollUntil = ((typeof performance !== 'undefined' && typeof performance.now === 'function') ? performance.now() : Date.now()) + 100;
      listEl.innerHTML = '';

      // 내 PC 탐색기에서 우측 파일 목록으로 .graphly 파일을 여러 개 드래그 앤 드롭하면 현재 열린 폴더에 즉시 업로드 (휴지통 · 플레이리스트 전용 뷰 제외)
      if (isTrashMode || isPlaylistsSpace) {
        listEl.classList.remove('drop-target-hover');
        listEl.ondragover = null;
        listEl.ondragleave = null;
        listEl.ondrop = null;
      } else {
        listEl.ondragover = (e) => {
          const isExternalFiles = e.dataTransfer && Array.from(e.dataTransfer.types || []).includes('Files');
          if (!isExternalFiles) return;
          e.preventDefault();
          if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
          listEl.classList.add('drop-target-hover');
        };
        listEl.ondragleave = (e) => {
          if (!listEl.contains(e.relatedTarget)) {
            listEl.classList.remove('drop-target-hover');
          }
        };
        listEl.ondrop = (e) => {
          if (!e.dataTransfer || !e.dataTransfer.files || !e.dataTransfer.files.length) return;
          e.preventDefault();
          e.stopPropagation();
          listEl.classList.remove('drop-target-hover');
          this.uploadLocalGraphlyFilesToCloud(e.dataTransfer.files, saveTargetFolder);
        };
      }

      const matchLibSearch = (targetStr) => {
        if (typeof this.matchesSmartKoreanSearch === 'function') {
          return this.matchesSmartKoreanSearch(targetStr, q);
        }
        return String(targetStr || '').toLowerCase().includes(q.toLowerCase());
      };

      // 폴더별 직계 항목 수(하위 폴더 + 활성 파일) 사전 집계
      const folderItemCountMap = new Map();
      allFolderPaths.forEach(fp => {
        folderItemCountMap.set(fp, getDirectChildFolders(fp).length);
      });
      this.myLibraryCache.forEach(it => {
        if (!it || this._isCloudItemTrashed(it)) return;
        const rawFp = String(it.folder || '').trim();
        if (rawFp) {
          const canonFp = canonicalFolderByLow.get(rawFp.toLowerCase()) || rawFp;
          folderItemCountMap.set(canonFp, (folderItemCountMap.get(canonFp) || 0) + 1);
        }
      });

      // 4. 우측 메인 탐색기 영역: (1) 하위 폴더 행 + (2) 파일 행
      const searchableFolderPool = isPlaylistsSpace
        ? playlistSubfolderPaths
        : (isAllRecentMode ? allFolderPaths : noteFolderPaths);
      const visibleFolders = isTrashMode
        ? []
        : (q
          ? searchableFolderPool.filter(f => matchLibSearch(`${this._cleanCloudFolderPathLabel(f)}`))
          : (isAllRecentMode ? [] : getDirectChildFolders(activeFolder)));
      if (q && isNameSort && visibleFolders.length > 1) {
        visibleFolders.sort((a, b) => this._compareCloudStringsNatural(
          this._cleanCloudFolderDisplayLabel(a.split('/').pop()),
          this._cleanCloudFolderDisplayLabel(b.split('/').pop())
        ));
      }

      const activeFolderLow = activeFolder.toLowerCase();
      const filteredItems = this.myLibraryCache.filter(item => {
        const isTrashed = this._isCloudItemTrashed(item);
        if (isTrashMode) {
          if (!isTrashed) return false;
          if (!q) return true;
          const origF = String(item.originalFolder !== undefined ? item.originalFolder : (item.folder || '')).trim();
          const cleanOrig = origF ? this._cleanCloudFolderPathLabel(origF) : '';
          const hay = `${item.title || ''} ${item.tags || ''} ${cleanOrig} ${item.summary || ''}`;
          return matchLibSearch(hay);
        }
        if (isTrashed) return false;
        const itemFolder = String(item.folder || '').trim();
        if (q) {
          if (isPlaylistsSpace && !item.isRefPlaylist) return false;
          const cleanFolder = itemFolder ? this._cleanCloudFolderPathLabel(itemFolder) : '';
          const hay = `${item.title || ''} ${item.tags || ''} ${cleanFolder} ${item.summary || ''}`;
          return matchLibSearch(hay);
        }
        if (isAllRecentMode) return true;
        if (isPlaylistsSpace) {
          return Boolean(item.isRefPlaylist) && itemFolder.toLowerCase() === activeFolderLow;
        }
        return !item.isRefPlaylist && itemFolder.toLowerCase() === activeFolderLow;
      });
      if (filteredItems.length > 1) {
        if (isTrashMode) {
          if (isNameSort) {
            filteredItems.sort((a, b) => (
              this._compareCloudStringsNatural(a && a.title, b && b.title) ||
              ((Number(b && b.deletedAt) || 0) - (Number(a && a.deletedAt) || 0))
            ));
          } else {
            filteredItems.sort((a, b) => (Number(b && b.deletedAt) || 0) - (Number(a && a.deletedAt) || 0));
          }
        } else {
          // 폴더 내 플레이리스트 상단 고정 정렬 (하위 폴더 ➔ 플레이리스트 ➔ 일반 노트)
          filteredItems.sort((a, b) => {
            const plDiff = (b && b.isRefPlaylist ? 1 : 0) - (a && a.isRefPlaylist ? 1 : 0);
            if (plDiff !== 0) return plDiff;
            if (isNameSort) {
              return this._compareCloudStringsNatural(a && a.title, b && b.title) ||
                (this._getCloudItemEffectiveTimestamp(b) - this._getCloudItemEffectiveTimestamp(a));
            }
            return this._getCloudItemEffectiveTimestamp(b) - this._getCloudItemEffectiveTimestamp(a);
          });
        }
      }

      this._currentVisibleCloudKeys = [
        ...visibleFolders.map(fPath => `folder:${fPath}`),
        ...filteredItems.map(it => `file:${it.id}`)
      ];
      const visibleKeySet = new Set(this._currentVisibleCloudKeys);
      Array.from(this._selectedCloudExplorerKeys).forEach(k => {
        if (!visibleKeySet.has(k)) {
          this._selectedCloudExplorerKeys.delete(k);
        }
      });

      const syncAllRowSelectionsInPlace = () => {
        const rows = listEl.querySelectorAll('.win-explorer-row[data-row-key]');
        rows.forEach(r => {
          const rk = r.dataset.rowKey;
          const sel = this._selectedCloudExplorerKeys.has(rk);
          r.classList.toggle('selected', sel);
          const chk = r.querySelector('.win-explorer-checkbox');
          if (chk) chk.checked = sel;
        });
        this._syncCloudExplorerSelectionButtons();
        this.updateSelectedPlaylistCount();
      };

      listEl.onclick = (e) => {
        if (e.target === listEl) {
          const nowT = (typeof performance !== 'undefined' && typeof performance.now === 'function') ? performance.now() : Date.now();
          if (nowT < (this._suppressCloudListClearClickUntil || 0)) return;
          const r = listEl.getBoundingClientRect();
          if (r && r.width > 0 && typeof e.clientX === 'number' && e.clientX >= (r.left + listEl.clientWidth - 2)) {
            return;
          }
          this._selectedCloudExplorerKeys.clear();
          syncAllRowSelectionsInPlace();
        }
      };

      const handleRowSelectionClick = (rowKey, e) => {
        if (e && e.detail >= 2) return;
        const visKeys = this._currentVisibleCloudKeys || [];
        if (e.shiftKey && this._lastClickedCloudExplorerKey && visKeys.includes(this._lastClickedCloudExplorerKey)) {
          const idxA = visKeys.indexOf(this._lastClickedCloudExplorerKey);
          const idxB = visKeys.indexOf(rowKey);
          if (idxA !== -1 && idxB !== -1) {
            const step = idxA <= idxB ? 1 : -1;
            for (let i = idxA; ; i += step) {
              this._selectedCloudExplorerKeys.add(visKeys[i]);
              if (i === idxB) break;
            }
          }
        } else if (e.ctrlKey || e.metaKey) {
          if (this._selectedCloudExplorerKeys.has(rowKey)) {
            this._selectedCloudExplorerKeys.delete(rowKey);
          } else {
            this._selectedCloudExplorerKeys.add(rowKey);
          }
        } else {
          if (this._selectedCloudExplorerKeys.size === 1 && this._selectedCloudExplorerKeys.has(rowKey)) {
            this._selectedCloudExplorerKeys.clear();
          } else {
            this._selectedCloudExplorerKeys.clear();
            this._selectedCloudExplorerKeys.add(rowKey);
          }
        }
        this._lastClickedCloudExplorerKey = rowKey;
        syncAllRowSelectionsInPlace();
      };

      // 상단 인라인 되돌리기 배너 (방금 덮어쓰기 또는 휴지통 이동 시 1클릭 즉시 구출)
      const activeUndoBanner = (
        this._cloudInlineUndoBanner &&
        this._cloudInlineUndoBanner.uid === String(this.cloudUser.uid) &&
        Date.now() < Number(this._cloudInlineUndoBanner.expiresAt || 0)
      ) ? this._cloudInlineUndoBanner : null;
      if (activeUndoBanner) {
        const bannerEl = document.createElement('div');
        bannerEl.className = 'cloud-inline-undo-banner';
        const bannerIcon = activeUndoBanner.kind === 'rollback'
          ? this._getCloudVaultIconSvg('historyRollback')
          : this._getCloudVaultIconSvg('trash');
        bannerEl.innerHTML = `
          <div class="cloud-inline-undo-left">
            <span class="cloud-inline-undo-icon">${bannerIcon}</span>
            <span class="cloud-inline-undo-text">${this._escapeHtmlStr(activeUndoBanner.label || '')}</span>
          </div>
          <div class="cloud-inline-undo-right">
            <button type="button" class="cloud-inline-undo-act-btn">${this._escapeHtmlStr(activeUndoBanner.actionLabel || '되돌리기')}</button>
            <button type="button" class="cloud-inline-undo-close-btn" title="닫기" aria-label="닫기">×</button>
          </div>
        `;
        const btnUndoAct = bannerEl.querySelector('.cloud-inline-undo-act-btn');
        const btnUndoClose = bannerEl.querySelector('.cloud-inline-undo-close-btn');
        if (btnUndoClose) {
          btnUndoClose.onclick = (e) => {
            e.stopPropagation();
            this._setCloudInlineUndoBanner(null);
            this.renderMyLibraryList();
          };
        }
        if (btnUndoAct) {
          btnUndoAct.onclick = async (e) => {
            e.stopPropagation();
            btnUndoAct.disabled = true;
            if (activeUndoBanner.kind === 'trash') {
              const idSet = new Set(Array.isArray(activeUndoBanner.itemIds) ? activeUndoBanner.itemIds : []);
              const targets = (this.myLibraryCache || []).filter(it => it && idSet.has(String(it.id)) && this._isCloudItemTrashed(it));
              this._setCloudInlineUndoBanner(null);
              if (targets.length > 0) {
                await this._restoreCloudLibraryItemsFromTrash(targets, { restoreFolders: activeUndoBanner.restorableFolders });
              } else {
                this.renderMyLibraryList();
              }
            } else if (activeUndoBanner.kind === 'rollback') {
              const entries = this._getCloudItemRollbackEntries(activeUndoBanner.itemId);
              const targetEntry = entries.find(ent => ent && ent.key === activeUndoBanner.rollbackKey) || entries[0];
              if (targetEntry) {
                btnUndoAct.textContent = '복원 중...';
                await this.restoreCloudItemFromRollbackEntry(targetEntry, 'cloud');
              } else {
                this._setCloudInlineUndoBanner(null);
                this.renderMyLibraryList();
              }
            }
          };
        }
        listEl.appendChild(bannerEl);
      }

      // 휴지통 뷰 전용 상단 안내 및 [휴지통 비우기] 바
      if (isTrashMode) {
        const trashBarEl = document.createElement('div');
        trashBarEl.className = 'cloud-trash-notice-bar';
        const trashSizeStr = typeof this.formatBytesHuman === 'function'
          ? this.formatBytesHuman(trashSummary.bytes)
          : `${trashSummary.bytes} B`;
        const emptyBtnHtml = trashSummary.count > 0
          ? `<button type="button" class="cloud-trash-empty-all-btn">${this._getCloudVaultIconSvg('trash')}<span>휴지통 비우기 (${this._escapeHtmlStr(trashSizeStr)})</span></button>`
          : '';
        trashBarEl.innerHTML = `
          <span class="cloud-trash-notice-text">휴지통 항목은 삭제 <strong>7일 후</strong> 자동으로 영구 삭제되며, 보관 중에는 클라우드 용량을 차지합니다.</span>
          ${emptyBtnHtml}
        `;
        const btnEmptyAll = trashBarEl.querySelector('.cloud-trash-empty-all-btn');
        if (btnEmptyAll) {
          btnEmptyAll.onclick = (e) => {
            e.stopPropagation();
            this.emptyCloudTrashWithConfirm();
          };
        }
        listEl.appendChild(trashBarEl);
      }

      visibleFolders.forEach(fPath => {
        const segName = fPath.split('/').pop();
        const displaySegName = this._cleanCloudFolderDisplayLabel(segName);
        const rowKey = `folder:${fPath}`;
        const isSelected = this._selectedCloudExplorerKeys.has(rowKey);
        const row = document.createElement('div');
        row.className = 'win-explorer-row is-folder-row' + (isSelected ? ' selected' : '');
        row.dataset.rowKey = rowKey;

        const safeRowSegName = this._escapeHtmlStr(displaySegName);
        const safeRawSegVal = this._escapeHtmlStr(segName);
        if (this._renamingCloudFolderPath === fPath) {
          row.classList.add('is-renaming-row');
          row.innerHTML = `
          <div class="win-inline-rename-wrap">
            <span class="win-row-icon is-folder-icon">${this._getCloudVaultIconSvg('folderClosed')}</span>
            <input type="text" class="cloud-item-rename-input" value="${safeRawSegVal}" />
            <button type="button" class="btn-primary cloud-item-rename-save">확인</button>
            <button type="button" class="btn-secondary cloud-item-rename-cancel">취소</button>
          </div>
        `;
          const inpRen = row.querySelector('.cloud-item-rename-input');
          const btnSaveRen = row.querySelector('.cloud-item-rename-save');
          const btnCancelRen = row.querySelector('.cloud-item-rename-cancel');
          if (inpRen) {
            inpRen.onclick = (e) => e.stopPropagation();
            inpRen.onkeydown = (e) => {
              e.stopPropagation();
              if (e.key === 'Enter') {
                e.preventDefault();
                this.renameCloudFolder(fPath, inpRen.value);
              } else if (e.key === 'Escape') {
                e.preventDefault();
                this._renamingCloudFolderPath = null;
                this.renderMyLibraryList();
              }
            };
            setTimeout(() => { inpRen.focus(); inpRen.select(); }, 20);
          }
          if (btnSaveRen) {
            btnSaveRen.onclick = (e) => {
              e.stopPropagation();
              this.renameCloudFolder(fPath, inpRen ? inpRen.value : segName);
            };
          }
          if (btnCancelRen) {
            btnCancelRen.onclick = (e) => {
              e.stopPropagation();
              this._renamingCloudFolderPath = null;
              this.renderMyLibraryList();
            };
          }
          listEl.appendChild(row);
          return;
        }

        const folderCnt = folderItemCountMap.get(fPath) || 0;
        const folderCntHtml = folderCnt > 0
          ? `<span class="win-folder-item-count">${folderCnt}개 항목</span>`
          : '';

        row.innerHTML = `
        <label class="win-row-chk-wrap">
          <input type="checkbox" class="win-explorer-checkbox" ${isSelected ? 'checked' : ''}>
        </label>
        <div class="win-row-name-col">
          <span class="win-row-icon is-folder-icon">${this._getCloudVaultIconSvg('folderClosed')}</span>
          <span class="win-row-title">${safeRowSegName}</span>
          ${folderCntHtml}
        </div>
        <div class="win-row-act-col">
          <button type="button" class="btn-cloud-edit-item" title="이름 변경">${this._getCloudVaultIconSvg('renamePencil')}</button>
        </div>
      `;

        const enterFolder = () => {
          this._clearCloudLibrarySearchInput();
          this._activeCloudFolder = fPath;
          this._selectedCloudExplorerKeys.clear();
          if (!this._collapsedCloudFolders) this._collapsedCloudFolders = new Set();
          this._collapsedCloudFolders.delete(fPath);
          this.syncExportCloudFolderSelect();
          this.renderMyLibraryList();
        };

        const chkEl = row.querySelector('.win-explorer-checkbox');
        const chkLabel = row.querySelector('.win-row-chk-wrap');
        if (chkLabel) {
          chkLabel.onclick = (e) => e.stopPropagation();
        }
        if (chkEl) {
          chkEl.onchange = (e) => {
            e.stopPropagation();
            if (chkEl.checked) {
              this._selectedCloudExplorerKeys.add(rowKey);
            } else {
              this._selectedCloudExplorerKeys.delete(rowKey);
            }
            this._lastClickedCloudExplorerKey = rowKey;
            syncAllRowSelectionsInPlace();
          };
        }

        row.onclick = (e) => {
          if (e.target && (e.target.closest('.win-row-chk-wrap') || e.target.closest('.win-row-act-col'))) {
            return;
          }
          if (e.shiftKey || e.ctrlKey || e.metaKey) {
            handleRowSelectionClick(rowKey, e);
            return;
          }
          enterFolder();
        };

        row.ondblclick = (e) => {
          if (e.target && (e.target.closest('.win-row-chk-wrap') || e.target.closest('.win-row-act-col'))) return;
          e.preventDefault();
          enterFolder();
        };

        const btnEditF = row.querySelector('.btn-cloud-edit-item');
        if (btnEditF) {
          btnEditF.onclick = (e) => {
            e.stopPropagation();
            this._renamingCloudFolderPath = fPath;
            this.renderMyLibraryList();
          };
        }

        if (!this._isPlaylistSpacePath(fPath)) {
          bindExternalFileDropTarget(row, fPath);
        }
        listEl.appendChild(row);
      });

      if (visibleFolders.length === 0 && filteredItems.length === 0) {
        const emptyDiv = document.createElement('div');
        emptyDiv.className = 'cloud-empty-msg';
        emptyDiv.innerHTML = isTrashMode
          ? (q ? '휴지통 내 검색 결과가 없습니다.' : '휴지통이 비어 있습니다.')
          : (isPlaylistsSpace
            ? (q ? '플레이리스트 검색 결과가 없습니다.' : (isPlaylistsRoot ? '만든 플레이리스트가 없습니다. 상단 [+ 플레이리스트] 버튼으로 만들어 보세요.' : '이 플레이리스트 폴더가 비어 있습니다.'))
            : (q ? `검색 결과가 없습니다.` : `이 폴더가 비어 있습니다.`));
        listEl.appendChild(emptyDiv);
        listEl.scrollTop = 0;
        this._syncCloudExplorerSelectionButtons();
        this.updateSelectedPlaylistCount();
        this._lastRenderedCloudLibraryViewSig = this._computeCloudLibraryViewSignature();
        return;
      }

      filteredItems.forEach((item) => {
        const rowKey = `file:${item.id}`;
        const isSelected = this._selectedCloudExplorerKeys.has(rowKey);
        const isJustSaved = Boolean(
          this._lastSavedLibraryItemFlash &&
          this._lastSavedLibraryItemFlash.id === String(item.id) &&
          Date.now() < this._lastSavedLibraryItemFlash.until
        );
        const activeShareCount = this._countActiveCloudItemShares(item);
        const hasActiveShare = activeShareCount > 0;
        const isPopoverOpenOnItem = (!isTrashMode && this._activeCloudSharePopoverItemId === item.id);
        const row = document.createElement('div');
        row.className = 'win-explorer-row is-file-row' +
          (isTrashMode ? ' is-trashed-row' : '') +
          (isSelected ? ' selected' : '') +
          (isJustSaved ? ' is-just-saved-row' : '') +
          (isPopoverOpenOnItem ? ' is-share-popover-row' : '');
        row.dataset.rowKey = rowKey;
        const curFolder = isTrashMode
          ? String(item.originalFolder !== undefined ? item.originalFolder : (item.folder || '')).trim()
          : String(item.folder || '').trim();
        const safeCurFolderBadge = this._escapeHtmlStr(
          curFolder ? this._cleanCloudFolderPathLabel(curFolder) : (isTrashMode ? '내 클라우드' : '')
        );
        const safeItemTitle = this._escapeHtmlStr(item.title || '제목 없음');
        const safeItemTitleVal = this._escapeHtmlStr(item.title || '');
        const folderBadgeHtml = (isTrashMode || ((isAllRecentMode || q) && curFolder))
          ? `<span class="cloud-item-folder-badge" title="${isTrashMode ? '원래 위치' : '소속 폴더'}">${this._getCloudVaultIconSvg('folderMini')}<span>${safeCurFolderBadge}</span></span>`
          : '';

        if (!isTrashMode && this._renamingCloudItemId === item.id) {
          row.classList.add('is-renaming-row');
          row.classList.remove('is-share-popover-row');
          row.innerHTML = `
          <div class="win-inline-rename-wrap">
            <button type="button" class="btn-cloud-share-item is-rename-locked${hasActiveShare ? ' is-link-active' : ''}" disabled tabindex="-1" aria-hidden="true">${this._getCloudVaultIconSvg('shareLink')}</button>
            <input type="text" class="cloud-item-rename-input" value="${safeItemTitleVal}" />
            <button type="button" class="btn-primary cloud-item-rename-save">확인</button>
            <button type="button" class="btn-secondary cloud-item-rename-cancel">취소</button>
          </div>
        `;
          const inpRen = row.querySelector('.cloud-item-rename-input');
          const btnSaveRen = row.querySelector('.cloud-item-rename-save');
          const btnCancelRen = row.querySelector('.cloud-item-rename-cancel');
          if (inpRen) {
            inpRen.onclick = (e) => e.stopPropagation();
            inpRen.onkeydown = (e) => {
              e.stopPropagation();
              if (e.key === 'Enter') {
                e.preventDefault();
                this.renameCloudLibraryItem(item, inpRen.value);
              } else if (e.key === 'Escape') {
                e.preventDefault();
                this._renamingCloudItemId = null;
                this.renderMyLibraryList();
              }
            };
            setTimeout(() => { inpRen.focus(); inpRen.select(); }, 20);
          }
          if (btnSaveRen) {
            btnSaveRen.onclick = (e) => {
              e.stopPropagation();
              this.renameCloudLibraryItem(item, inpRen ? inpRen.value : item.title);
            };
          }
          if (btnCancelRen) {
            btnCancelRen.onclick = (e) => {
              e.stopPropagation();
              this._renamingCloudItemId = null;
              this.renderMyLibraryList();
            };
          }
          listEl.appendChild(row);
          return;
        }

        const isRefPlItem = Boolean(item.isRefPlaylist);
        const refPlSummary = isRefPlItem ? this._getRefPlaylistCountsSummary(item) : null;
        const playlistBadgeHtml = isRefPlItem
          ? `<span class="cloud-playlist-row-badge" title="참조형 플레이리스트 (원본 수정 자동 반영)">${this._getPlaylistStackIconSvg(11)}<span>플레이리스트</span></span>`
          : '';
        const itemSizeHtml = isRefPlItem
          ? `<span class="cloud-playlist-row-meta" title="연결된 노트 ${refPlSummary.fileCount}개 · 총 ${refPlSummary.pageCount}페이지">${refPlSummary.fileCount}개 · ${refPlSummary.pageCount}p</span>`
          : ((Number(item.byteSize) > 0 && typeof this.formatBytesHuman === 'function')
            ? `<span class="win-row-byte-size">${this.formatBytesHuman(item.byteSize)}</span>`
            : '');
        const shareBtnTitle = hasActiveShare ? '공유 링크 켜짐 · 클릭하여 복사/QR' : '공유 링크 · QR 뽑기';
        const safeItemHoverTitle = this._escapeHtmlStr(this._formatCloudItemSavedAtTooltip(item));

        if (isTrashMode) {
          const remDays = this._getCloudItemTrashRemainingDays(item);
          const ddayText = remDays > 0 ? `${remDays}일 남음` : '곧 삭제';
          row.innerHTML = `
          <label class="win-row-chk-wrap">
            <input type="checkbox" class="win-explorer-checkbox" ${isSelected ? 'checked' : ''}>
          </label>
          <div class="win-row-name-col">
            <span class="win-row-icon is-trashed-file-icon">${this._getCloudVaultIconSvg('trash')}</span>
            ${folderBadgeHtml}
            ${playlistBadgeHtml}
            <span class="win-row-title" title="${safeItemHoverTitle}">${safeItemTitle}</span>
          </div>
          <div class="win-row-act-col">
            <span class="cloud-trash-dday-badge" title="삭제 7일 후 자동 영구 삭제">${ddayText}</span>
            ${itemSizeHtml}
            <button type="button" class="btn-cloud-restore-item" title="원래 폴더로 복원">${this._getCloudVaultIconSvg('restoreTrash')}<span>복원</span></button>
          </div>
        `;
        } else {
          const rollbackEntries = isRefPlItem ? [] : this._getCloudItemRollbackEntries(item.id);
          const rollbackBtnHtml = rollbackEntries.length > 0
            ? `<button type="button" class="btn-cloud-rollback-item" title="이전 덮어쓰기 버전 복원 (${rollbackEntries.length}개 보관 중)">${this._getCloudVaultIconSvg('historyRollback')}<span>이전 버전</span></button>`
            : '';
          const editPlaylistBtnHtml = isRefPlItem
            ? `<button type="button" class="btn-cloud-edit-playlist" title="플레이리스트 노트 추가·제거·순서 편집"><span>목록 편집</span></button>`
            : '';
          row.innerHTML = `
          <label class="win-row-chk-wrap">
            <input type="checkbox" class="win-explorer-checkbox" ${isSelected ? 'checked' : ''}>
          </label>
          <div class="win-row-name-col">
            <button type="button" class="btn-cloud-share-item${hasActiveShare ? ' is-link-active' : ''}${isPopoverOpenOnItem ? ' is-popover-open' : ''}" title="${shareBtnTitle}" aria-label="${shareBtnTitle}">${this._getCloudVaultIconSvg('shareLink')}</button>
            ${folderBadgeHtml}
            ${playlistBadgeHtml}
            <span class="win-row-title" title="${safeItemHoverTitle}">${safeItemTitle}</span>
          </div>
          <div class="win-row-act-col">
            ${rollbackBtnHtml}
            ${itemSizeHtml}
            ${editPlaylistBtnHtml}
            <button type="button" class="btn-cloud-edit-item" title="이름 변경">${this._getCloudVaultIconSvg('renamePencil')}</button>
          </div>
        `;
        }

        const chkEl = row.querySelector('.win-explorer-checkbox');
        const chkLabel = row.querySelector('.win-row-chk-wrap');
        if (chkLabel) {
          chkLabel.onclick = (e) => e.stopPropagation();
        }
        if (chkEl) {
          chkEl.onchange = (e) => {
            e.stopPropagation();
            if (chkEl.checked) {
              this._selectedCloudExplorerKeys.add(rowKey);
            } else {
              this._selectedCloudExplorerKeys.delete(rowKey);
            }
            this._lastClickedCloudExplorerKey = rowKey;
            syncAllRowSelectionsInPlace();
          };
        }

        row.onclick = (e) => {
          if (e.target && (e.target.closest('.win-row-chk-wrap') || e.target.closest('.btn-cloud-share-item') || e.target.closest('.win-row-act-col'))) {
            return;
          }
          handleRowSelectionClick(rowKey, e);
        };

        row.ondblclick = async (e) => {
          if (e.target && (e.target.closest('.win-row-chk-wrap') || e.target.closest('.btn-cloud-share-item') || e.target.closest('.win-row-act-col'))) {
            return;
          }
          e.preventDefault();
          if (typeof this.closeCloudItemSharePopover === 'function') {
            this.closeCloudItemSharePopover();
          }
          if (isTrashMode) {
            const destLabel = curFolder ? `[${this._cleanCloudFolderPathLabel(curFolder)}]` : '[내 클라우드]';
            const okRes = await this.promptCloudConfirmDialog({
              title: '휴지통 파일 복원',
              descHtml: `<strong>"${safeItemTitle}"</strong> 파일을 원래 위치(<strong>${this._escapeHtmlStr(destLabel)}</strong>)로 복원할까요?`,
              confirmLabel: '복원',
              cancelLabel: '취소',
              isDanger: false
            });
            if (okRes) {
              await this._restoreCloudLibraryItemsFromTrash([item]);
            }
            return;
          }
          this.loadCloudItemToWorkspace(item, true);
        };

        const btnRestore = row.querySelector('.btn-cloud-restore-item');
        if (btnRestore) {
          btnRestore.onclick = (e) => {
            e.stopPropagation();
            btnRestore.disabled = true;
            this._restoreCloudLibraryItemsFromTrash([item]);
          };
        }

        const btnRollback = row.querySelector('.btn-cloud-rollback-item');
        if (btnRollback) {
          btnRollback.onclick = (e) => {
            e.stopPropagation();
            if (typeof this.closeCloudItemSharePopover === 'function') {
              this.closeCloudItemSharePopover();
            }
            this.openCloudItemRollbackModal(item);
          };
        }

        const btnEditPl = row.querySelector('.btn-cloud-edit-playlist');
        if (btnEditPl) {
          btnEditPl.onclick = (e) => {
            e.stopPropagation();
            if (typeof this.closeCloudItemSharePopover === 'function') {
              this.closeCloudItemSharePopover();
            }
            this.openPlaylistBuilderModalForEdit(item);
          };
        }

        const btnShare = row.querySelector('.btn-cloud-share-item');
        if (btnShare) {
          btnShare.onclick = (e) => {
            e.stopPropagation();
            this.openCloudItemSharePopover(item, btnShare);
          };
          btnShare.ondblclick = (e) => {
            e.stopPropagation();
            e.preventDefault();
          };
        }

        const btnEdit = row.querySelector('.btn-cloud-edit-item');
        if (btnEdit) {
          btnEdit.onclick = (e) => {
            e.stopPropagation();
            if (typeof this.closeCloudItemSharePopover === 'function') {
              this.closeCloudItemSharePopover();
            }
            this._renamingCloudItemId = item.id;
            this.renderMyLibraryList();
          };
        }

        listEl.appendChild(row);
      });

      this._restoringCloudListScrollUntil = ((typeof performance !== 'undefined' && typeof performance.now === 'function') ? performance.now() : Date.now()) + 100;
      if (shouldResetListScroll) {
        listEl.scrollTop = 0;
      } else if (prevListScrollTop > 0) {
        listEl.scrollTop = prevListScrollTop;
      }
      const justSavedRowEl = listEl.querySelector('.win-explorer-row.is-just-saved-row');
      if (justSavedRowEl && typeof justSavedRowEl.scrollIntoView === 'function') {
        try { justSavedRowEl.scrollIntoView({ block: 'nearest' }); } catch (_) { }
      }

      if (this._activeCloudSharePopoverItemId) {
        const stillVisible = filteredItems.some(it => it && it.id === this._activeCloudSharePopoverItemId) &&
          this._renamingCloudItemId !== this._activeCloudSharePopoverItemId;
        if (!stillVisible) {
          this.closeCloudItemSharePopover();
        } else {
          this._activeCloudSharePopoverAnchorBtn = this._findCloudRowShareBtn(this._activeCloudSharePopoverItemId);
          this._syncCloudShareOptionPopoverUI();
          this._positionCloudShareOptionPopover();
        }
      }

      this._syncCloudExplorerSelectionButtons();
      this.updateSelectedPlaylistCount();
      this._lastRenderedCloudLibraryViewSig = this._computeCloudLibraryViewSignature();
    }

    updateSelectedPlaylistCount() {
      const fileCnt = Array.from(this._selectedCloudExplorerKeys || []).filter(k => k.startsWith('file:')).length;
      const lbl = document.getElementById('lblSelectedPlaylistCount');
      if (lbl) lbl.textContent = String(fileCnt);
    }

    // ============================================================================
    // 🎯 [수업 슬라이드(PPT) 플레이리스트 모드: 1번 ➔ 2번 ➔ 3번 연속 수업 & 필기 자동 보존]
    // ============================================================================
    async startPlaylistFromSelectedLibraryItems() {
      if (typeof this.isCloudLibraryOverQuotaLocked === 'function' && this.isCloudLibraryOverQuotaLocked(true)) {
        return;
      }
      const hasChecked = Boolean(
        (this._selectedCloudExplorerKeys && Array.from(this._selectedCloudExplorerKeys).some(k => String(k || '').startsWith('file:'))) ||
        (typeof document !== 'undefined' && document.querySelector('#myLibraryList input[type="checkbox"]:checked'))
      );
      if (hasChecked) {
        const canProceed = await this._confirmDiscardUnsavedBeforeFileOpen();
        if (!canProceed) return;
      }
      await this._withBatchPinnedPdfDocUids(async () => {
        const selectedSlides = await this._collectSelectedLibrarySlides();
        if (!selectedSlides.length) {
          if (!this._lastCollectSlidesAborted) {
            this.showToast('⚠️ 캔버스로 시작할 문항을 1개 이상 체크해 주세요!');
          }
          return;
        }
        if (!hasChecked) {
          const canProceed = await this._confirmDiscardUnsavedBeforeFileOpen();
          if (!canProceed) return;
        }
        await this._abortActiveRecordingBeforeWorkspaceReplace();
        this._isLoadingSavedWorkspacePackage = true;
        try {
          this._prepareDirectWorkspaceOpenBeforeLoad();
          this._activeLoadedCloudLibraryMeta = null;
          this.startLessonPlaylist(selectedSlides, 0);

          const modalCloud = document.getElementById('modalCloudHub');
          if (modalCloud) modalCloud.classList.remove('show');
          this._finalizeDirectWorkspaceOpenAfterLoad();
          this._markWorkspaceCleanBaseline();
        } finally {
          this._isLoadingSavedWorkspacePackage = false;
        }
      });
    }

    startLessonPlaylist(slidesArray, startIndex = 0) {
      if (!Array.isArray(slidesArray) || slidesArray.length === 0) return;
      this.lessonPlaylistSlides = this._fastCloneSlideValue(slidesArray);
      this.lessonPlaylistIndex = Math.max(0, Math.min(slidesArray.length - 1, startIndex));
      this.isLessonPlaylistActive = true;

      this.deserializeFullSlideState(this.lessonPlaylistSlides[this.lessonPlaylistIndex]);
      this._syncLessonTeachingModeForSlides(this.lessonPlaylistSlides);
      this.syncLessonPlaylistNavBarUI();
      this.showToast(`🎯 수업 캔버스 시작! (${this.lessonPlaylistIndex + 1} / ${this.lessonPlaylistSlides.length} : ${this.lessonPlaylistSlides[this.lessonPlaylistIndex].slideTitle || '문항'})`);
    }

    _finalizeActiveInkBeforeSlideSwitch() {
      if (this._isCapturingExportSnapshots) return;
      if (this._inkHoldTimer) {
        clearTimeout(this._inkHoldTimer);
        this._inkHoldTimer = null;
      }
      if (typeof this.commitPendingArcEditStroke === 'function') {
        this.commitPendingArcEditStroke(true);
      }
      if (typeof this._commitActiveGraphInlineEditors === 'function') {
        this._commitActiveGraphInlineEditors();
      }
      if (this.isDrawingInk) {
        if (this.activeInkTool === 'laser' && this.currentMainLaserStroke) {
          const nowPerf = (typeof performance !== 'undefined' && typeof performance.now === 'function') ? performance.now() : Date.now();
          if (this.isAudioRecording && this.currentMainLaserStroke._recLaserStroke && typeof this.getAudioRecordElapsedMs === 'function') {
            const recT = this.getAudioRecordElapsedMs();
            this.currentMainLaserStroke._recLaserStroke.tEnd = recT;
            this.currentMainLaserStroke._recLaserStroke.holdUntil = recT + 1650;
          }
          if (Array.isArray(this.mainLaserStrokes)) {
            this.mainLaserStrokes.forEach((st) => {
              if (st && !st.finished) {
                st.finished = true;
                st.finishedAt = nowPerf;
              }
            });
          }
          this.currentMainLaserStroke = null;
        } else if (this.currentInkStroke) {
          const st = this.currentInkStroke;
          if (this.isAudioRecording && typeof this.getAudioRecordElapsedMs === 'function') {
            st.tEnd = this.getAudioRecordElapsedMs();
          }
          delete st._isShiftLine;
          delete st._isQuickShapeStroke;
          delete st._instantShapeType;
          if (st.isShape && st.shape) {
            const isBoardTarget = (st.target || 'board') === 'board';
            const finalP = (typeof st.shapePressure === 'number') ? st.shapePressure : 0.5;
            st.shape.p = finalP;
            if (typeof this._buildMainShapeRepresentativePoints === 'function') {
              const repPts = this._buildMainShapeRepresentativePoints(st.shape, isBoardTarget, finalP, st.tStart, st.tEnd);
              if (repPts && repPts.length > 0) st.points = repPts;
            }
          }
          delete st._rawBounds;
          if (Array.isArray(st.points) && st.points.length > 0 && Array.isArray(this.undoStack)) {
            const alreadyInUndo = this.undoStack.some((u) => u && u.type === 'stroke_add' && u.stroke === st);
            if (!alreadyInUndo) {
              this.undoStack.push({ type: 'stroke_add', stroke: st });
              if (this.undoStack.length > (this.maxHistory || 80)) this.undoStack.shift();
              this.redoStack = [];
            }
          }
        }
        this.isDrawingInk = false;
        this.currentInkStroke = null;
        this._hasSceneFreeze = false;
        this._liveBezierScreenPts = null;
        this._pcMainStrokeFairer = null;
        this._inkHoldDetected = false;
        this._inkHoldTrackState = null;
        this._shiftLineStartScreen = null;
        this._quickShapeLastScreen = null;
        this._rawQuickShapeDownScreen = null;
        this._inkBakeDirty = true;
      }
      if (this.isDrawingSticker) {
        this.isDrawingSticker = false;
        this.stickerDraftStart = null;
        this.stickerDraftCurrent = null;
        this._pendingStickerTap = null;
      }
      if (Array.isArray(this._pendingIncrementalBakeStrokes) && this._pendingIncrementalBakeStrokes.length > 0 && typeof this._flushPendingIncrementalBakes === 'function') {
        if (!this._inkBakeDirty) {
          this._flushPendingIncrementalBakes();
        } else {
          if (this._pendingIncrementalBakeTimer) {
            clearTimeout(this._pendingIncrementalBakeTimer);
            this._pendingIncrementalBakeTimer = null;
          }
          this._pendingIncrementalBakeStrokes = [];
        }
      }
    }

    saveCurrentSlideIntoPlaylist() {
      if (this._isCapturingExportSnapshots || this.isStudentAudioVideoOnlyMode) return;
      if (!this.isLessonPlaylistActive || !this.lessonPlaylistSlides || !this.lessonPlaylistSlides.length) return;
      this._finalizeActiveInkBeforeSlideSwitch();
      if ((this._isAudioReplayActive || this.isAudioPlaying) && typeof this.stopAudioPlayback === 'function') {
        this.stopAudioPlayback(true);
      }
      const curSlide = this.lessonPlaylistSlides[this.lessonPlaylistIndex];
      const keepSlideUid = curSlide ? this._ensureSlideHasUid(curSlide) : this._allocateSlideUid();
      if (curSlide && typeof this._saveCurrentSlideInkBakeToLru === 'function') {
        this._saveCurrentSlideInkBakeToLru(curSlide);
      }
      if (
        !this._slideDirty &&
        curSlide &&
        this._loadedSlideRef === curSlide &&
        !this.isAudioRecording &&
        this._computeLiveWorkspaceFastSignature() === this._loadedSlideFastSig
      ) {
        if (typeof this._saveLiveUndoStackToSlide === 'function') {
          this._saveLiveUndoStackToSlide(curSlide);
        }
        return;
      }
      const title = curSlide ? curSlide.slideTitle : `문항 ${this.lessonPlaylistIndex + 1}`;
      const nextSlideObj = this.serializeFullSlideState(title, keepSlideUid);
      if (curSlide && typeof curSlide._originSharedSlideIdx === 'number' && Number.isFinite(curSlide._originSharedSlideIdx)) {
        nextSlideObj._originSharedSlideIdx = curSlide._originSharedSlideIdx;
      }
      if (curSlide && curSlide._hasRefSourceTitle) {
        nextSlideObj._hasRefSourceTitle = true;
      }
      if (curSlide && curSlide._inkLruId) {
        try {
          Object.defineProperty(nextSlideObj, '_inkLruId', {
            value: curSlide._inkLruId,
            writable: true,
            configurable: true,
            enumerable: false
          });
        } catch (_) { }
      }
      if (typeof this._saveLiveUndoStackToSlide === 'function') {
        this._saveLiveUndoStackToSlide(nextSlideObj);
      }
      this.lessonPlaylistSlides[this.lessonPlaylistIndex] = nextSlideObj;
      this._loadedSlideRef = nextSlideObj;
      this._loadedSlideFastSig = this._computeLiveWorkspaceFastSignature();
      this._slideDirty = false;
      if (typeof this._saveCurrentSlideInkBakeToLru === 'function') {
        this._saveCurrentSlideInkBakeToLru(nextSlideObj);
      }
    }

    _slideHasRecordedAudio(slide) {
      return Boolean(
        slide &&
        slide.audioSyncData &&
        Number(slide.audioSyncData.durationMs) > 0
      );
    }

    async _promptAndExecuteRecordedSlideJump(targetIdx) {
      if (this._isPromptingSlideAudioOverwrite || !this.isAudioRecording) return false;
      if (!this.isLessonPlaylistActive || !Array.isArray(this.lessonPlaylistSlides)) return false;
      if (targetIdx < 0 || targetIdx >= this.lessonPlaylistSlides.length || targetIdx === this.lessonPlaylistIndex) return false;

      this._isPromptingSlideAudioOverwrite = true;
      if (this._isSlideGridOpen || this._isAddSlideMenuOpen) {
        this._isSlideGridOpen = false;
        this._isAddSlideMenuOpen = false;
        this.syncLessonPlaylistNavBarUI();
      }
      const promptSessionId = this._currentAudioRecordingSessionId || null;
      const wasAlreadyPaused = Boolean(this.isAudioRecordPaused);
      let tempPauseStartedAt = 0;

      if (this._postUiRecTimer0) {
        clearTimeout(this._postUiRecTimer0);
        this._postUiRecTimer0 = null;
      }
      if (this._postUiRecTimer35) {
        clearTimeout(this._postUiRecTimer35);
        this._postUiRecTimer35 = null;
      }

      if (!wasAlreadyPaused) {
        if (typeof this._flushRecorderBootHoldIfActive === 'function') {
          this._flushRecorderBootHoldIfActive(true, true);
        }
        if (!this._isPausedStandbyOnSlide && typeof this._recordAudioWorkspaceStateIfNeeded === 'function') {
          this._recordAudioWorkspaceStateIfNeeded(true);
        }
        if (typeof this._releaseAudioRecordWakeLock === 'function') {
          this._releaseAudioRecordWakeLock();
        }
        this.isAudioRecordPaused = true;
        tempPauseStartedAt = performance.now();
        this.audioRecordPauseStartMs = tempPauseStartedAt;
        if (this.audioMediaRecorder && this.audioMediaRecorder.state === 'recording') {
          try {
            if (typeof this.audioMediaRecorder.requestData === 'function') this.audioMediaRecorder.requestData();
          } catch (_) { }
          try { this.audioMediaRecorder.pause(); } catch (_) { }
        }
        if (typeof this.syncAudioRecordUI === 'function') {
          this.syncAudioRecordUI();
        }
      }

      try {
        const slideLabel = `${targetIdx + 1}번`;
        const okOverwrite = (typeof this.promptCloudConfirmDialog === 'function')
          ? await this.promptCloudConfirmDialog({
            title: '기존 녹화 덮어쓰기 안내',
            descHtml: `선택한 <b>[${slideLabel}] 캔버스</b>에는 이미 녹화된 영상이 있습니다.<br>이동하면 <b>[${slideLabel}]의 기존 녹화를 덮어쓰고 새로 녹화</b>하게 됩니다. 이동하시겠습니까?`,
            confirmLabel: '덮어쓰고 이동',
            cancelLabel: '취소 (현재 녹화 계속)',
            isDanger: true,
            defaultFocus: 'cancel'
          })
          : false;

        if (!this.isAudioRecording || (promptSessionId && this._currentAudioRecordingSessionId !== promptSessionId)) {
          return false;
        }

        if (!okOverwrite) {
          if (!wasAlreadyPaused && this.isAudioRecordPaused) {
            const pausedDelta = Math.max(0, performance.now() - (this.audioRecordPauseStartMs || tempPauseStartedAt || performance.now()));
            this.audioRecordTotalPausedMs = (this.audioRecordTotalPausedMs || 0) + pausedDelta;
            this.audioSessionTotalPausedMs = (this.audioSessionTotalPausedMs || 0) + pausedDelta;
            this.isAudioRecordPaused = false;
            this.audioRecordPauseStartMs = 0;
            if (typeof this._acquireAudioRecordWakeLock === 'function') {
              this._acquireAudioRecordWakeLock();
            }
            if (typeof this._resumeOrRolloverAudioRecorderAfterPause === 'function') {
              this._resumeOrRolloverAudioRecorderAfterPause();
            }
            if (typeof this._recordAudioWorkspaceStateIfNeeded === 'function') {
              this._recordAudioWorkspaceStateIfNeeded(true);
            }
            if (typeof this.syncAudioRecordUI === 'function') {
              this.syncAudioRecordUI();
            }
          }
          return false;
        }

        if (!this.isLessonPlaylistActive || !Array.isArray(this.lessonPlaylistSlides) || targetIdx < 0 || targetIdx >= this.lessonPlaylistSlides.length) {
          return false;
        }

        if (!wasAlreadyPaused && this.isAudioRecordPaused) {
          const pausedDelta = Math.max(0, performance.now() - (this.audioRecordPauseStartMs || tempPauseStartedAt || performance.now()));
          this.audioRecordTotalPausedMs = (this.audioRecordTotalPausedMs || 0) + pausedDelta;
          this.audioSessionTotalPausedMs = (this.audioSessionTotalPausedMs || 0) + pausedDelta;
          this.isAudioRecordPaused = false;
          this.audioRecordPauseStartMs = 0;
          if (typeof this._acquireAudioRecordWakeLock === 'function') {
            this._acquireAudioRecordWakeLock();
          }
        }

        if (typeof this._clearDanglingNextSlideJumpsFromSession === 'function') {
          this._clearDanglingNextSlideJumpsFromSession(promptSessionId, targetIdx, true);
        }
        const tgtSlide = this.lessonPlaylistSlides[targetIdx];
        if (tgtSlide) {
          tgtSlide.audioSyncData = null;
        }
        this._suppressNextSlideAudioLinkOnce = true;
        this._allowConfirmedAudioOverwriteJump = true;
        try {
          this.jumpToPlaylistSlide(targetIdx);
        } finally {
          this._allowConfirmedAudioOverwriteJump = false;
          this._suppressNextSlideAudioLinkOnce = false;
        }
        return true;
      } finally {
        this._isPromptingSlideAudioOverwrite = false;
      }
    }

    stepLessonPlaylist(delta) {
      if (!this.isLessonPlaylistActive || !this.lessonPlaylistSlides || !this.lessonPlaylistSlides.length) return;
      if (this.isAudioRecording && this._isPromptingSlideAudioOverwrite) return;
      const nextIdx = this.lessonPlaylistIndex + delta;
      if (nextIdx < 0 || nextIdx >= this.lessonPlaylistSlides.length) return;
      if (this.isAudioRecording && !this.isAudioRecordPaused && !this._allowConfirmedAudioOverwriteJump && this._slideHasRecordedAudio(this.lessonPlaylistSlides[nextIdx])) {
        this._promptAndExecuteRecordedSlideJump(nextIdx);
        return;
      }
      this._finalizeActiveInkBeforeSlideSwitch();
      this._ensurePlaylistSlideUids(this.lessonPlaylistSlides, true);

      this.hideAudioLectureEndingOverlay();
      if (this.isStudentAudioVideoOnlyMode && !this._isAutoAdvancingAudioSlide) {
        this._studentLectureStartSlideIdx = nextIdx;
      }

      const wasRecording = Boolean(this.isAudioRecording);
      const wasPlayingAudio = Boolean(this.isAudioPlaying);
      if (wasRecording) {
        this._finalizeCurrentSlideAudioSegmentBeforeSwitch(nextIdx);
      } else if (this._isAudioReplayActive || this.isAudioPlaying) {
        this._replayViewerZoom = 1.0;
        this._replayViewerPanX = 0;
        this._replayViewerPanY = 0;
        this.stopAudioPlayback(true);
      }

      // 1. 현재 슬라이드에서 판서한 필기/그래프 카드 변동을 현재 슬라이드에 자동 백업!
      this.saveCurrentSlideIntoPlaylist();

      // 2. 목표 슬라이드 로드
      this.lessonPlaylistIndex = nextIdx;
      const targetSlide = this.lessonPlaylistSlides[this.lessonPlaylistIndex];
      this.deserializeFullSlideState(targetSlide);
      if (!this.isDrawerCollapsed && this.activeDrawerPanel === 'panelPresets') {
        document.querySelectorAll('.btn-card-add-func.active').forEach(b => b.classList.remove('active'));
        this._pipTargetCard = 'new';
        this._pipSessionOrigin = 'rail';
        const btnPresets = document.getElementById('btnRailPresets');
        if (btnPresets) btnPresets.classList.add('active');
      } else {
        this._pipTargetCard = null;
        this._pipSessionOrigin = null;
      }
      if (wasRecording) {
        this._beginNextSlideAudioSegmentAfterSwitch();
      } else if (wasPlayingAudio && this.audioSyncData && this.audioSyncData.durationMs > 0) {
        this.playAudioSync(0, 'video');
      } else if (this.isStudentAudioVideoOnlyMode && this.audioSyncData && this.audioSyncData.durationMs > 0) {
        this.audioPlayCurrentMs = 0;
        this._lastAppliedAudioStateObj = null;
        this._replayInkBakeKey = '';
        this._isAudioReplayActive = true;
        document.body.classList.add('audio-replay-active');
        if (typeof this._syncReplayFixedStageLayout === 'function') this._syncReplayFixedStageLayout();
        this._applyAudioTimelineStateAt(0);
        this._renderAudioReplayAtCurrentTime();
        this.syncAudioRecordUI();
      } else if (this.isStudentAudioVideoOnlyMode) {
        this.stopAudioPlayback(true);
        this.exitStudentAudioVideoOnlyMode();
        if (this._viewerPkg) {
          this._viewerPkg.currentIndex = this.lessonPlaylistIndex;
          this.openSmartNoteViewer(this._viewerPkg, true);
        }
        return;
      } else if (typeof this._syncReplayFixedStageLayout === 'function') {
        this._syncReplayFixedStageLayout();
      }
      this.syncLessonPlaylistNavBarUI();
      if (typeof this._scheduleNextPdfSlidePrefetch === 'function') {
        this._scheduleNextPdfSlidePrefetch(delta);
      }
      this.showToast(`🎯 [${this.lessonPlaylistIndex + 1} / ${this.lessonPlaylistSlides.length}] ${targetSlide.slideTitle || '문항'}`);
    }

    closeLessonPlaylistMode() {
      this.saveCurrentSlideIntoPlaylist();
      this.isLessonPlaylistActive = false;
      this.syncLessonPlaylistNavBarUI();
      this.showToast('캔버스 모드를 종료했습니다.');
    }

    hasAnyWorkspaceContent() {
      const pWidget = document.getElementById('problemCardWidget');
      const hasPrimaryProblem = Boolean(pWidget && this.problemCardData && !this._retainedPdfAudioProbCard);
      const hasExtraProblems = Boolean(this.extraProblemCards && this.extraProblemCards.length > 0);
      const hasGraphCards = Boolean(
        (this._hasPrimaryGraphCard && this.graphCardData) ||
        (this.extraGraphCards && this.extraGraphCards.length > 0)
      );
      const hasBackedUpGraphs = Boolean(
        this._coveredGraphStateBackup &&
        Array.isArray(this._coveredGraphStateBackup.graphs) &&
        this._coveredGraphStateBackup.graphs.length > 0
      );
      return Boolean(
        (this.graphs && this.graphs.length > 0) ||
        hasBackedUpGraphs ||
        (this.inkStrokes && this.inkStrokes.length > 0) ||
        (this.boardStickers && this.boardStickers.length > 0) ||
        (this.dropLines && this.dropLines.length > 0) ||
        (this.textLabels && this.textLabels.length > 0) ||
        hasPrimaryProblem ||
        hasExtraProblems ||
        hasGraphCards ||
        Boolean(this.pdfPageBoardData || (this._suspendedPdfBoardState && this._suspendedPdfBoardState.pdfPageBoardData))
      );
    }

    hasUnsavedWorkToProtect() {
      if (this._isPureSharedViewerSession) {
        if (this._isViewerOrReplayBlockingEdit() || !(Array.isArray(this.undoStack) && this.undoStack.length > 0)) {
          return false;
        }
        this._isPureSharedViewerSession = false;
      }
      if (this._sharedEnteredEditCleanState) {
        const clean = this._sharedEnteredEditCleanState;
        const curSlidesLen = (this.isLessonPlaylistActive && Array.isArray(this.lessonPlaylistSlides))
          ? this.lessonPlaylistSlides.length
          : 1;
        const stillUnmodified = (
          !this.isAudioRecording &&
          !this.audioBlob &&
          !(Array.isArray(this.audioTimeline) && this.audioTimeline.length > 0) &&
          this.undoStack.length === clean.undoLen &&
          (!this.pdfDoc || clean.hadPdfDoc) &&
          curSlidesLen === clean.slidesLen &&
          typeof this._computeLiveWorkspaceFastSignature === 'function' &&
          this._computeLiveWorkspaceFastSignature() === clean.sig
        );
        if (stillUnmodified) return false;
        this._sharedEnteredEditCleanState = null;
      }
      if (this.hasAnyWorkspaceContent()) return true;
      if (this.isLessonPlaylistActive && Array.isArray(this.lessonPlaylistSlides) && this.lessonPlaylistSlides.length > 1) return true;
      if (this.isAudioRecording || this.audioBlob || (Array.isArray(this.audioTimeline) && this.audioTimeline.length > 0)) return true;
      if (this.pdfDoc || (this._cachedPdfBytes && this._cachedPdfBytes.byteLength > 0)) return true;
      return false;
    }

    initAccidentalRefreshProtection() {
      if (this._boundRefreshProtection) return;
      this._boundRefreshProtection = true;

      // 1차 방어: 작업 중 실수로 눌린 새로고침 단축키(F5, Ctrl+R, Cmd+R) 즉시 차단!
      window.addEventListener('keydown', (e) => {
        if (!this.hasUnsavedWorkToProtect()) return;
        const isF5 = (e.key === 'F5' || e.code === 'F5');
        const isCtrlOrCmdR = (e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && (e.key === 'r' || e.key === 'R' || e.code === 'KeyR');
        if (isF5 || isCtrlOrCmdR) {
          e.preventDefault();
          e.stopPropagation();
          this.showToast('🛡️ 작업 보호: 실수로 인한 새로고침(F5 / Ctrl+R)을 방지했습니다.');
        }
      }, { capture: true });

      // 1.5차 방어: 마우스 측면 뒤로가기 · Alt+← · 아이패드/카톡 좌측 끝 스와이프 뒤로가기 실수 즉시 흡수!
      // + 스마트 뷰어 동영상 모드 중 안드로이드 뒤로가기 제스처 시 창 닫힘 대신 스마트 뷰어(노트)로 안전 복귀!
      window.addEventListener('popstate', () => {
        const nowTs = (typeof performance !== 'undefined') ? performance.now() : Date.now();
        if (this._suppressStudentVideoPopstateUntilMs && nowTs < this._suppressStudentVideoPopstateUntilMs) {
          this._suppressStudentVideoPopstateUntilMs = 0;
          return;
        }
        this._suppressStudentVideoPopstateUntilMs = 0;
        if (this._isNavigatingForTossPayment || this._suppressPopstateGuardOnce) return;
        if (this.isStudentAudioVideoOnlyMode) {
          this._studentVideoHistoryArmed = false;
          if (typeof this.returnToSmartViewerFromStudentVideo === 'function') {
            this.returnToSmartViewerFromStudentVideo({ fromPopstate: true });
          }
          return;
        }
        if (typeof document !== 'undefined' && document.body && document.body.classList.contains('viewer-graph-touch-mode')) {
          this._viewerGraphTouchHistoryArmed = false;
          this.exitViewerGraphTouchModeToViewer({ fromPopstate: true });
          return;
        }
        if (this._isAutoBackupBypassedContext()) return;
        if (this._isSmartNoteViewerOverlayOpen()) return;
        if (!this.hasUnsavedWorkToProtect()) {
          this._backNavGuardArmed = false;
          return;
        }
        try {
          if (window.history && typeof window.history.pushState === 'function') {
            const curState = (window.history.state && typeof window.history.state === 'object') ? window.history.state : {};
            window.history.pushState({ ...curState, _graphlyBackGuard: 1 }, document.title, window.location.href);
            this._backNavGuardArmed = true;
          }
        } catch (_) { }
        this.showToast('🛡️ 작업 보호: 실수로 인한 뒤로가기를 방지했습니다.');
      });

      // 2차 방어: 브라우저 새로고침 버튼 클릭, 탭 닫기(Ctrl+W / ✕), 뒤로가기 시 브라우저 확인 팝업 표출!
      const clearWsBeforeUnloadPrompted = () => {
        if (this._wsBeforeUnloadPrompted) {
          this._wsBeforeUnloadPrompted = false;
        }
      };
      ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart'].forEach((evName) => {
        window.addEventListener(evName, clearWsBeforeUnloadPrompted, { capture: true, passive: true });
      });
      window.addEventListener('pageshow', () => {
        this._wsBeforeUnloadPrompted = false;
        this._wsDiscardedOnUnload = false;
      });
      if (typeof document !== 'undefined') {
        document.addEventListener('click', (e) => {
          const t = e && e.target;
          if (t && t.closest && t.closest('#gdeskBtnExitConfirm') && !this._isSharedEditDerivedSession) {
            this._wsDiscardedUntilMs = Date.now() + 4000;
            if (typeof this._clearMp4SessionGuardToken === 'function') {
              this._clearMp4SessionGuardToken();
            }
            if (this._autoBackupIdleTimer) {
              clearTimeout(this._autoBackupIdleTimer);
              this._autoBackupIdleTimer = null;
            }
            try {
              localStorage.setItem('graphly_ws_autosave_discarded_at_v1', String(Date.now()));
            } catch (_) { }
            this._clearWorkspaceAutoBackup({ explicitManifestKey: 'graphly_autosave_manifest_v1' }).catch(() => { });
          }
        }, true);
      }

      window.addEventListener('beforeunload', (e) => {
        if (this._isNavigatingForTossPayment) return;
        if (!this.hasUnsavedWorkToProtect()) return;
        if (!this._isSharedEditDerivedSession) {
          this._wsBeforeUnloadPrompted = true;
        }
        e.preventDefault();
        e.returnValue = '';
        return '';
      });

      // 3차 방어: 아이패드 Safari · 모바일 카톡 인앱 웹뷰 백그라운드 전환/종료 시 무렉 증분 백업 플러시!
      // (단, 일반 홈페이지 칠판에서 사용자가 닫기 경고창의 [나가기]를 직접 선택한 경우에는 의사를 존중하여 일반 칠판 백업만 폐기하고,
      //  학생 숙제 세션(_isSharedEditDerivedSession)은 [나가기]를 눌러 닫아도 100% 그대로 백업 보존!)
      const flushOnHiddenOrHide = () => {
        if (this._isAutoBackupBypassedContext()) return;
        if (this.isAudioRecording || this._isStartingAudioRecording || this.isAudioPlaying || this._isAudioReplayActive) return;
        const keepMp4Guard = Boolean(this._getActiveMp4SessionGuardToken() && this.hasUnsavedWorkToProtect());
        this._flushWorkspaceAutoBackupNow({ reason: 'pagehide', forceSnapshot: keepMp4Guard }).catch(() => { });
      };
      window.addEventListener('pagehide', () => {
        if (!this._isSharedEditDerivedSession && this._wsBeforeUnloadPrompted) {
          this._wsBeforeUnloadPrompted = false;
          this._wsDiscardedOnUnload = true;
          if (typeof this._clearMp4SessionGuardToken === 'function') {
            this._clearMp4SessionGuardToken();
          }
          if (this._autoBackupIdleTimer) {
            clearTimeout(this._autoBackupIdleTimer);
            this._autoBackupIdleTimer = null;
          }
          try {
            localStorage.setItem('graphly_ws_autosave_discarded_at_v1', String(Date.now()));
          } catch (_) { }
          return;
        }
        flushOnHiddenOrHide();
      });
      if (typeof document !== 'undefined') {
        document.addEventListener('visibilitychange', () => {
          if (document.hidden) flushOnHiddenOrHide();
        });
      }
    }

    _enterImportedSlideThemeContext() {
      if (!this._hasImportedSlideThemeContext) {
        if (!this._userPreferredThemeKey) {
          this._userPreferredThemeKey = this.currentThemeKey || 'white_paper';
        }
        if (!this._userPreferredBoardPaperType) {
          this._userPreferredBoardPaperType = this.boardPaperType || 'blank';
        }
        this._hasImportedSlideThemeContext = true;
      }
    }

    _restoreUserPreferredThemeOnReset() {
      const wasImported = Boolean(this._hasImportedSlideThemeContext);
      this._hasImportedSlideThemeContext = false;
      if (!wasImported || typeof this._applyReplayVisualThemeAndPaper !== 'function') return;
      const prefTheme = (this._userPreferredThemeKey && this.canvasThemes && this.canvasThemes[this._userPreferredThemeKey])
        ? this._userPreferredThemeKey
        : 'white_paper';
      const prefPaper = (this._userPreferredBoardPaperType && ['blank', 'grid', 'lined', 'dot'].includes(this._userPreferredBoardPaperType))
        ? this._userPreferredBoardPaperType
        : 'blank';
      this._applyReplayVisualThemeAndPaper(prefTheme, prefPaper, false);
    }

    _setSharedEditDerivedSessionState({ active = false, originShortId = '', originViewerPkg = null, showOriginSolutionBtn = false } = {}) {
      const isAct = Boolean(active);
      this._isSharedEditDerivedSession = isAct;
      this._originSharedShortId = isAct ? String(originShortId || '').trim() : '';
      this._originSharedViewerPkg = isAct ? (originViewerPkg || null) : null;
      this._hasOriginSolutionBtnEnabled = Boolean(isAct && showOriginSolutionBtn && this._originSharedViewerPkg);
      if (!isAct) {
        this._localEditBackupBeforeOriginSolution = null;
        this._activeSlideOriginSharedIdx = null;
      }
      if (typeof document !== 'undefined' && document.body) {
        document.body.classList.remove('shared-edit-derived-session');
        const btnOriginSol = document.getElementById('btnQuickOriginSolution');
        if (btnOriginSol) {
          btnOriginSol.style.display = this._hasOriginSolutionBtnEnabled ? 'inline-flex' : 'none';
          if (typeof this.syncToolbarDividersVisibility === 'function') {
            this.syncToolbarDividersVisibility();
          }
        }
      }
    }

    _ensureAccidentalBackGuardArmed() {
      if (this._isAutoBackupBypassedContext()) return;
      if (this._isPureSharedViewerSession || this._isSmartNoteViewerOverlayOpen() || this.isStudentAudioVideoOnlyMode) return;
      if (typeof window === 'undefined' || !window.history || typeof window.history.pushState !== 'function') return;
      if (this._backNavGuardArmed && window.history.state && window.history.state._graphlyBackGuard === 1) return;
      try {
        const curState = (window.history.state && typeof window.history.state === 'object') ? window.history.state : {};
        window.history.pushState({ ...curState, _graphlyBackGuard: 1 }, document.title, window.location.href);
        this._backNavGuardArmed = true;
      } catch (_) { }
    }

    // ============================================================================
    // 🛡️ [출시 전 최종패치 4-3 & 4-5]: 학생 숙제 & 강사 판서·장시간 녹화 무렉 증분 자동 백업 엔진
    //    - 필기 중(isDrawingInk)·녹화 진행 중 직렬화 0% (입필 랙 0ms 보장)
    //    - 슬라이드 녹화 마감 즉시 해당 슬라이드 1장 증분 저장 + 유휴(3.8s)·pagehide 시 변경 슬라이드만 저장
    //    - 정상 저장(클라우드·.graphly)·공유 링크 복사·새 캔버스 초기화 시 백업 즉시 삭제 (일상 간섭 0%)
    // ============================================================================
    _isAutoBackupBypassedContext() {
      if (this._isStudentLiveViewerActive) return true;
      if (this.isScreenAnnotateMode) return true;
      if (typeof window !== 'undefined' && window.location) {
        const rawSearch = String(window.location.search || '');
        if (/[?&]sa_isolated=1(?:&|$)/.test(rawSearch)) return true;
        if (/(?:\?|&)live=lv_[A-Za-z0-9_-]{16,64}(?:&|$)/.test(rawSearch)) return true;
      }
      if (this._restoringAuthRedirectWorkspace || this._isNavigatingForTossPayment || this._isRestoringWorkspaceAutoBackup) {
        return true;
      }
      if (this._wsDiscardedOnUnload || (this._wsDiscardedUntilMs && Date.now() < this._wsDiscardedUntilMs)) {
        return true;
      }
      return false;
    }

    _isActivelyBusyForAutoBackup() {
      return Boolean(
        this.isDrawingInk ||
        this._isDrawingCardInk ||
        this.isStylusDrawing ||
        this.isDrawingLaser ||
        this.isErasingInk ||
        this.isLassoSelecting ||
        this.isDraggingCurve ||
        this.draggedHandleIdx !== null ||
        this._isDraggingOrResizingAnyCard ||
        this.isAudioRecording ||
        this._isStartingAudioRecording ||
        this._stoppingAudioRecordingPromise ||
        this.isAudioPlaying ||
        this._isAudioReplayActive ||
        this.activeEditingTextId ||
        this.activeEditingLabel
      );
    }

    _scheduleWorkspaceAutoBackup(delayMs = 3800) {
      if (this._isAutoBackupBypassedContext()) return;
      if (this._isPureSharedViewerSession || this._isSmartNoteViewerOverlayOpen() || this.isStudentAudioVideoOnlyMode) return;
      if (this._localPreviewOriginalBackup || this._localEditBackupBeforeOriginSolution) return;
      this._maybeTrackFirstBoardCreated('workspace_edit');
      if (this._autoBackupIdleTimer) {
        clearTimeout(this._autoBackupIdleTimer);
        this._autoBackupIdleTimer = null;
      }
      const waitMs = Math.max(800, Number(delayMs) || 3800);
      this._autoBackupIdleTimer = setTimeout(() => {
        this._autoBackupIdleTimer = null;
        if (this._isAutoBackupBypassedContext()) return;
        if (this._isActivelyBusyForAutoBackup()) {
          this._scheduleWorkspaceAutoBackup(2500);
          return;
        }
        this._flushWorkspaceAutoBackupNow({ reason: 'idle' }).catch(() => { });
      }, waitMs);
    }

    _computeAutoBackupSlideSig(slide) {
      if (!slide || typeof slide !== 'object') return 'empty';
      const pureSig = typeof this._computeSlidePureEditSignature === 'function'
        ? this._computeSlidePureEditSignature(slide)
        : '';
      const aud = slide.audioSyncData || null;
      const audDur = aud ? (Math.round(Number(aud.durationMs) || 0)) : 0;
      const segs = (aud && Array.isArray(aud.audioSegments)) ? aud.audioSegments : [];
      let segDataSum = 0;
      const segJumpParts = [];
      for (let i = 0; i < segs.length; i++) {
        const sg = segs[i];
        if (!sg) continue;
        if (typeof sg.audioDataUrl === 'string') {
          segDataSum += sg.audioDataUrl.length;
        }
        segJumpParts.push(`${sg.nextSlideIdx ?? ''}:${sg.nextSlideUid || ''}:${Math.round(Number(sg.nextSlideStartMs) || 0)}`);
      }
      const primaryLen = (aud && typeof aud.audioDataUrl === 'string') ? aud.audioDataUrl.length : 0;
      const layoutParts = [];
      const pc = slide.primaryProblemCard;
      if (pc) {
        layoutParts.push(`pc:${Math.round(Number(pc.problemCardBaseX) || 0)},${Math.round(Number(pc.problemCardBaseY) || 0)},${pc.width || ''},${pc.minimized ? 1 : 0},${pc.titleText || ''}`);
      }
      if (Array.isArray(slide.extraProblems)) {
        for (let i = 0; i < slide.extraProblems.length; i++) {
          const ep = slide.extraProblems[i];
          if (ep) layoutParts.push(`ep:${Math.round(Number(ep.baseX) || 0)},${Math.round(Number(ep.baseY) || 0)},${Math.round(Number(ep.cardW) || 0)},${ep.isMin ? 1 : 0},${ep.titleText || ''}`);
        }
      }
      const gc = slide.primaryGraphCard;
      if (gc) {
        layoutParts.push(`gc:${Math.round(Number(gc.graphCardBaseX) || 0)},${Math.round(Number(gc.graphCardBaseY) || 0)},${gc.width || ''},${gc.minimized ? 1 : 0},${gc.titleText || ''}`);
      }
      if (Array.isArray(slide.extraGraphs)) {
        for (let i = 0; i < slide.extraGraphs.length; i++) {
          const eg = slide.extraGraphs[i];
          if (eg) layoutParts.push(`eg:${Math.round(Number(eg.baseX) || 0)},${Math.round(Number(eg.baseY) || 0)},${Math.round(Number(eg.cardW) || 0)},${eg.isMin ? 1 : 0},${eg.titleText || ''}`);
        }
      }
      return `${pureSig}::${audDur}::${segs.length}::${segDataSum || primaryLen}::${segJumpParts.join('|')}::${slide.themeKey || ''}::${slide.boardPaperType || ''}::${slide.isMonochromeMode ? 1 : 0}::${slide.slideTitle || ''}::${layoutParts.join(';')}`;
    }

    _collectReferencedPdfUidsFromSlides(slides) {
      const uids = new Set();
      if (!Array.isArray(slides)) return [];
      for (let i = 0; i < slides.length; i++) {
        const s = slides[i];
        if (!s) continue;
        if (s.pdfPageBoardData && s.pdfPageBoardData.pdfDocUid) {
          uids.add(String(s.pdfPageBoardData.pdfDocUid));
        }
        if (s.suspendedPdfBoardState && s.suspendedPdfBoardState.pdfPageBoardData && s.suspendedPdfBoardState.pdfPageBoardData.pdfDocUid) {
          uids.add(String(s.suspendedPdfBoardState.pdfPageBoardData.pdfDocUid));
        }
        if (s.audioSyncData && s.audioSyncData.archivedPdfBoards && typeof s.audioSyncData.archivedPdfBoards === 'object') {
          Object.values(s.audioSyncData.archivedPdfBoards).forEach((ap) => {
            if (ap && ap.pdfDocUid) {
              uids.add(String(ap.pdfDocUid));
            }
          });
        }
        if (typeof this._forEachPdfCropRefInSlide === 'function') {
          this._forEachPdfCropRefInSlide(s, (ref) => {
            if (ref && ref.pdfDocUid) {
              uids.add(String(ref.pdfDocUid));
            }
          });
        }
      }
      return Array.from(uids);
    }

    _getAutoBackupTtlMs() {
      return 7 * 24 * 60 * 60 * 1000;
    }

    _getAutoBackupSlotInfo(explicitShortId = '') {
      const cleanExplicit = String(explicitShortId || '').trim();
      if (cleanExplicit) {
        return {
          slotKey: 'hw_' + cleanExplicit,
          manifestKey: 'graphly_autosave_hw_' + cleanExplicit,
          isHomeworkSlot: true,
          shortId: cleanExplicit
        };
      }
      if (this._isSharedEditDerivedSession && this._originSharedShortId) {
        const cleanOrigin = String(this._originSharedShortId).trim();
        if (cleanOrigin) {
          return {
            slotKey: 'hw_' + cleanOrigin,
            manifestKey: 'graphly_autosave_hw_' + cleanOrigin,
            isHomeworkSlot: true,
            shortId: cleanOrigin
          };
        }
      }
      return {
        slotKey: 'ws',
        manifestKey: 'graphly_autosave_manifest_v1',
        isHomeworkSlot: false,
        shortId: ''
      };
    }

    _buildAutoBackupSlideIdbKey(slotKey, slideUid) {
      const sUid = String(slideUid || '').trim();
      const sKey = String(slotKey || '').trim();
      return sKey ? `graphly_autosave_slide_${sKey}_${sUid}` : `graphly_autosave_slide_${sUid}`;
    }

    _scheduleIdleAutoBackupPurgeOnce() {
      if (this._scheduledBootAutoBackupSweep || this._isAutoBackupBypassedContext()) return;
      this._scheduledBootAutoBackupSweep = true;
      const runSweep = (attempt = 0) => {
        if (this._isActivelyBusyForAutoBackup()) {
          if (attempt < 3) {
            setTimeout(() => runSweep(attempt + 1), 4000);
          }
          return;
        }
        if (typeof this._idbCachePurgeExpired === 'function') {
          this._idbCachePurgeExpired(Date.now(), 80).catch(() => { });
        } else if (typeof this._pruneAndSweepAutoBackupStore === 'function') {
          this._pruneAndSweepAutoBackupStore({ nowMs: Date.now() }).catch(() => { });
        }
      };
      setTimeout(() => runSweep(0), 4200);
    }

    async _pruneAndSweepAutoBackupStore({ deleteManifestKeys = null, maxHomeworkSlots = 10, nowMs = Date.now() } = {}) {
      if (typeof this._openCloudCacheDB !== 'function') return;
      try {
        const db = await this._openCloudCacheDB();
        if (!db) return;
        const explicitDeleteSet = new Set(Array.isArray(deleteManifestKeys) ? deleteManifestKeys.filter(Boolean) : []);
        const hwCap = Math.max(1, Number(maxHomeworkSlots) || 10);
        await new Promise((resolve) => {
          const tx = db.transaction('kv', 'readwrite');
          const store = tx.objectStore('kv');
          const req = store.getAll();
          req.onsuccess = () => {
            const all = Array.isArray(req.result) ? req.result : [];
            const manifests = [];
            const slideEntries = [];
            const pdfEntries = [];
            const unknownAutosaveKeys = [];

            for (let i = 0; i < all.length; i++) {
              const entry = all[i];
              if (!entry || typeof entry.key !== 'string' || !entry.key.startsWith('graphly_autosave_')) continue;
              const k = entry.key;
              if (k === 'graphly_autosave_manifest_v1' || k.startsWith('graphly_autosave_hw_')) {
                manifests.push(entry);
              } else if (k.startsWith('graphly_autosave_slide_')) {
                slideEntries.push(entry);
              } else if (k.startsWith('graphly_autosave_pdf_')) {
                pdfEntries.push(entry);
              } else {
                unknownAutosaveKeys.push(k);
              }
            }

            const toDeleteManifestKeys = new Set();
            const validHwManifests = [];
            const validOtherManifests = [];

            for (let i = 0; i < manifests.length; i++) {
              const ent = manifests[i];
              const m = ent.val;
              const recExp = Number(ent.expiresAt) || 0;
              const manExp = (m && Number(m.expiresAt)) || 0;
              const isExpired = (recExp > 0 && nowMs > recExp) || (manExp > 0 && nowMs > manExp);
              const isValidStruct = Boolean(m && typeof m === 'object' && Array.isArray(m.slideUids) && m.slideUids.length > 0);
              if (explicitDeleteSet.has(ent.key) || isExpired || !isValidStruct) {
                toDeleteManifestKeys.add(ent.key);
                continue;
              }
              if (ent.key.startsWith('graphly_autosave_hw_')) {
                validHwManifests.push(ent);
              } else {
                validOtherManifests.push(ent);
              }
            }

            if (validHwManifests.length > hwCap) {
              validHwManifests.sort((a, b) => {
                const ta = Number((a.val && a.val.savedAt) || a.updatedAt || 0);
                const tb = Number((b.val && b.val.savedAt) || b.updatedAt || 0);
                return tb - ta;
              });
              for (let i = hwCap; i < validHwManifests.length; i++) {
                toDeleteManifestKeys.add(validHwManifests[i].key);
              }
              validHwManifests.length = hwCap;
            }

            for (const delKey of toDeleteManifestKeys) {
              try { store.delete(delKey); } catch (_) { }
            }
            for (let i = 0; i < unknownAutosaveKeys.length; i++) {
              try { store.delete(unknownAutosaveKeys[i]); } catch (_) { }
            }

            const survivingManifests = validOtherManifests.concat(validHwManifests);
            const keepSlideKeys = new Set();
            const keepPdfKeys = new Set();

            for (let i = 0; i < survivingManifests.length; i++) {
              const ent = survivingManifests[i];
              const m = ent.val;
              if (!m) continue;
              const mSlot = typeof m.slotKey === 'string' ? m.slotKey.trim() : '';
              const sUids = Array.isArray(m.slideUids) ? m.slideUids : [];
              for (let j = 0; j < sUids.length; j++) {
                const sUid = String(sUids[j] || '').trim();
                if (!sUid) continue;
                if (mSlot) {
                  keepSlideKeys.add(this._buildAutoBackupSlideIdbKey(mSlot, sUid));
                } else {
                  keepSlideKeys.add('graphly_autosave_slide_' + sUid);
                  keepSlideKeys.add(this._buildAutoBackupSlideIdbKey('ws', sUid));
                }
              }
              const pUids = Array.isArray(m.pdfDocUids) ? m.pdfDocUids : [];
              for (let j = 0; j < pUids.length; j++) {
                const pUid = String(pUids[j] || '').trim();
                if (pUid) keepPdfKeys.add('graphly_autosave_pdf_' + pUid);
              }
            }

            for (let i = 0; i < slideEntries.length; i++) {
              const sEnt = slideEntries[i];
              if (!keepSlideKeys.has(sEnt.key)) {
                try { store.delete(sEnt.key); } catch (_) { }
                if (this._autoSavedSlideSigMap) {
                  this._autoSavedSlideSigMap.delete(sEnt.key);
                }
              }
            }
            for (let i = 0; i < pdfEntries.length; i++) {
              const pEnt = pdfEntries[i];
              if (!keepPdfKeys.has(pEnt.key)) {
                try { store.delete(pEnt.key); } catch (_) { }
                if (this._autoSavedPdfTouchMap) {
                  const pUid = pEnt.key.slice('graphly_autosave_pdf_'.length);
                  this._autoSavedPdfTouchMap.delete(pUid);
                }
              }
            }
          };
          tx.oncomplete = tx.onerror = () => resolve();
        });
      } catch (_) { }
    }

    async _persistAutoBackupPdfBytesForSlides(slides, expiresAt) {
      const pdfUids = this._collectReferencedPdfUidsFromSlides(slides);
      if (!pdfUids.length || !this._pdfBytesByDocUid || typeof this._idbCacheSet !== 'function') {
        return pdfUids;
      }
      if (!this._autoSavedPdfTouchMap) {
        this._autoSavedPdfTouchMap = new Map();
      }
      const now = Date.now();
      for (let i = 0; i < pdfUids.length; i++) {
        const uid = pdfUids[i];
        const lastTouch = this._autoSavedPdfTouchMap.get(uid) || 0;
        if (lastTouch > 0 && (now - lastTouch) < 600000) continue;
        const bytes = this._pdfBytesByDocUid.get(uid);
        if (bytes && bytes.byteLength > 64) {
          const ok = await this._idbCacheSet('graphly_autosave_pdf_' + uid, bytes, expiresAt);
          if (ok) this._autoSavedPdfTouchMap.set(uid, now);
        }
      }
      return pdfUids;
    }

    _stripStalePdfCropBlobUrlsInSlide(slide, opts = null) {
      if (!slide || typeof slide !== 'object') return slide;
      const stripAll = Boolean(opts && opts.stripAllBlobOnPdfBacked);
      const shouldStrip = (u) => {
        if (typeof u !== 'string' || !u.startsWith('blob:')) return false;
        if (stripAll) return true;
        return !(typeof this._isLiveCropBlobUrl === 'function' && this._isLiveCropBlobUrl(u));
      };
      const cleanPbd = (pbd) => {
        if (pbd && typeof pbd === 'object' && pbd.pdfDocUid && shouldStrip(pbd.dataUrl)) {
          pbd.dataUrl = '';
        }
      };
      cleanPbd(slide.pdfPageBoardData);
      if (slide.suspendedPdfBoardState && slide.suspendedPdfBoardState.pdfPageBoardData) {
        cleanPbd(slide.suspendedPdfBoardState.pdfPageBoardData);
      }
      if (slide.audioSyncData && slide.audioSyncData.archivedPdfBoards && typeof slide.audioSyncData.archivedPdfBoards === 'object') {
        Object.values(slide.audioSyncData.archivedPdfBoards).forEach(cleanPbd);
      }
      if (typeof this._forEachPdfCropRefInSlide === 'function') {
        this._forEachPdfCropRefInSlide(slide, (ref, owner, kind) => {
          if (!ref || !ref.pdfDocUid || !owner || typeof owner !== 'object') return;
          if (kind === 'primary') {
            if (shouldStrip(owner.imgSrc)) owner.imgSrc = '';
            if (owner.problemCardData && typeof owner.problemCardData === 'object' && shouldStrip(owner.problemCardData.imgUrl)) {
              owner.problemCardData.imgUrl = '';
            }
          } else if (shouldStrip(owner.dataUrl)) {
            owner.dataUrl = '';
          }
        });
      }
      return slide;
    }

    _prepareCleanSlideCloneForAutoBackup(slide) {
      const cloned = this._fastCloneSlideValue(slide);
      if (!cloned || typeof cloned !== 'object') return cloned;
      delete cloned._runtimeUndoStack;
      delete cloned._runtimeRedoStack;
      delete cloned.viewerSnapshotDataUrl;
      delete cloned._viewerHiResRendered;
      delete cloned._viewerBlobUrl;
      delete cloned._viewerPaperBlobUrl;
      delete cloned._viewerPaperCanvas;
      delete cloned.viewerGraphHotspots;
      delete cloned.viewerStickerHotspots;
      delete cloned.viewerSmartBounds;
      this._stripStalePdfCropBlobUrlsInSlide(cloned, { stripAllBlobOnPdfBacked: true });
      return cloned;
    }

    async _checkpointFinalizedAudioSlideBackup(segUid) {
      if (!segUid || this._isAutoBackupBypassedContext() || typeof this._idbCacheSet !== 'function') return false;
      if (this._localPreviewOriginalBackup || this._localEditBackupBeforeOriginSolution) return false;
      const runCheckpoint = async () => {
        if (this._isAutoBackupBypassedContext() || typeof this._idbCacheSet !== 'function') return false;
        if (this._localPreviewOriginalBackup || this._localEditBackupBeforeOriginSolution) return false;
        const slides = (this.isLessonPlaylistActive && Array.isArray(this.lessonPlaylistSlides))
          ? this.lessonPlaylistSlides
          : [];
        let targetSlide = null;
        for (let i = 0; i < slides.length; i++) {
          const sl = slides[i];
          const segs = sl && sl.audioSyncData && Array.isArray(sl.audioSyncData.audioSegments)
            ? sl.audioSyncData.audioSegments
            : null;
          if (segs && segs.some(sg => Boolean(sg && sg.segUid === segUid))) {
            targetSlide = sl;
            break;
          }
        }
        if (!targetSlide) return false;

        const TTL_MS = this._getAutoBackupTtlMs();
        const now = Date.now();
        const expiresAt = now + TTL_MS;
        const { slotKey, manifestKey } = this._getAutoBackupSlotInfo();
        this._ensurePlaylistSlideUids(slides, true);
        const targetUid = this._ensureSlideHasUid(targetSlide);
        if (!this._autoSavedSlideSigMap) this._autoSavedSlideSigMap = new Map();

        await this._persistAutoBackupPdfBytesForSlides([targetSlide], expiresAt);
        const cleanSlide = this._prepareCleanSlideCloneForAutoBackup(targetSlide);
        const packedSlide = await this._compressJsonStringGzipBase64(JSON.stringify(cleanSlide));
        const targetIdbKey = this._buildAutoBackupSlideIdbKey(slotKey, targetUid);
        const savedTargetOk = await this._idbCacheSet(targetIdbKey, packedSlide, expiresAt);
        if (savedTargetOk) {
          this._autoSavedSlideSigMap.set(targetIdbKey, this._computeAutoBackupSlideSig(targetSlide));
        }

        // 미백업 또는 변경된 비녹화 슬라이드도 시그니처 비교로 함께 증분 보장
        for (let i = 0; i < slides.length; i++) {
          const sl = slides[i];
          if (!sl || sl === targetSlide) continue;
          const uid = this._ensureSlideHasUid(sl);
          const slIdbKey = this._buildAutoBackupSlideIdbKey(slotKey, uid);
          const nextSig = this._computeAutoBackupSlideSig(sl);
          if (this._autoSavedSlideSigMap.get(slIdbKey) !== nextSig) {
            await this._persistAutoBackupPdfBytesForSlides([sl], expiresAt);
            const cSl = this._prepareCleanSlideCloneForAutoBackup(sl);
            const pSl = await this._compressJsonStringGzipBase64(JSON.stringify(cSl));
            const savedSlOk = await this._idbCacheSet(slIdbKey, pSl, expiresAt);
            if (savedSlOk) {
              this._autoSavedSlideSigMap.set(slIdbKey, nextSig);
            }
          }
        }

        const allPdfUids = this._collectReferencedPdfUidsFromSlides(slides);
        const slideUids = slides.map(s => this._ensureSlideHasUid(s));
        const recCount = slides.filter(s => this._slideHasRecordedAudio(s)).length;
        const manifest = {
          version: 2,
          slotKey,
          savedAt: now,
          expiresAt,
          ownerUid: (this.cloudUser && this.cloudUser.uid) ? String(this.cloudUser.uid) : 'guest',
          isSharedDerived: Boolean(this._isSharedEditDerivedSession),
          originShortId: this._originSharedShortId || '',
          hasOriginSolutionBtn: Boolean(this._hasOriginSolutionBtnEnabled),
          isLessonPlaylistActive: true,
          lessonPlaylistIndex: Math.max(0, Math.min(slides.length - 1, Number(this.lessonPlaylistIndex) || 0)),
          slideUids,
          pdfDocUids: allPdfUids,
          recordedSlideCount: recCount,
          themeKey: this.currentThemeKey || 'white_paper',
          boardPaperType: this.boardPaperType || 'blank',
          userPreferredThemeKey: this._userPreferredThemeKey || '',
          userPreferredBoardPaperType: this._userPreferredBoardPaperType || '',
          hasImportedThemeCtx: Boolean(this._hasImportedSlideThemeContext),
          deckTitle: String((this._activeLoadedCloudLibraryMeta && this._activeLoadedCloudLibraryMeta.title) || this._lastShareModalDeckTitle || '').trim()
        };
        await this._idbCacheSet(manifestKey, manifest, expiresAt);
        if (slotKey === 'ws') {
          try { localStorage.removeItem('graphly_ws_autosave_discarded_at_v1'); } catch (_) { }
        }
        return true;
      };

      const prevChain = this._autoBackupCheckpointPromise || Promise.resolve();
      const chained = prevChain.catch(() => false).then(runCheckpoint);
      this._autoBackupCheckpointPromise = chained;
      try {
        return await chained;
      } finally {
        if (this._autoBackupCheckpointPromise === chained) {
          this._autoBackupCheckpointPromise = null;
        }
      }
    }

    _getActiveMp4SessionGuardToken() {
      try {
        return (typeof sessionStorage !== 'undefined' && sessionStorage.getItem('graphly_mp4_session_guard_v1')) || '';
      } catch (_) {
        return '';
      }
    }

    _armMp4SessionGuardToken() {
      let tok = this._getActiveMp4SessionGuardToken();
      if (!tok) {
        tok = 'mp4s_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8);
        try {
          if (typeof sessionStorage !== 'undefined') {
            sessionStorage.setItem('graphly_mp4_session_guard_v1', tok);
          }
        } catch (_) { }
      }
      return tok;
    }

    _clearMp4SessionGuardToken() {
      try {
        if (typeof sessionStorage !== 'undefined') {
          sessionStorage.removeItem('graphly_mp4_session_guard_v1');
        }
      } catch (_) { }
    }

    async _flushWorkspaceAutoBackupNow({ reason = 'idle', forceSnapshot = false } = {}) {
      if (this._isAutoBackupBypassedContext() || typeof this._idbCacheSet !== 'function') return false;
      if (this._isPureSharedViewerSession || this._isSmartNoteViewerOverlayOpen() || this.isStudentAudioVideoOnlyMode) return false;
      if (this._localPreviewOriginalBackup || this._localEditBackupBeforeOriginSolution) return false;
      if (reason === 'idle' && this._isActivelyBusyForAutoBackup()) return false;
      if (this.isAudioPlaying || this._isAudioReplayActive) return false;
      if (this.isAudioRecording && reason !== 'record_stop') return false;
      const wasCleanWorkspace = (typeof this.hasUnsavedEditsBeforeFileOpen === 'function')
        ? !this.hasUnsavedEditsBeforeFileOpen()
        : false;
      if (!forceSnapshot && wasCleanWorkspace) {
        return false;
      }
      if (reason === 'record_stop') {
        this._maybeTrackFirstBoardCreated('audio_record');
      }
      if (this._autoBackupFlushPromise) {
        if (forceSnapshot) {
          try { await this._autoBackupFlushPromise; } catch (_) { }
        } else {
          return this._autoBackupFlushPromise;
        }
      }

      const task = (async () => {
        try {
          if (this._autoBackupCheckpointPromise) {
            try { await this._autoBackupCheckpointPromise; } catch (_) { }
          }
          if (this._autoBackupIdleTimer) {
            clearTimeout(this._autoBackupIdleTimer);
            this._autoBackupIdleTimer = null;
          }
          const TTL_MS = this._getAutoBackupTtlMs();
          const now = Date.now();
          const expiresAt = now + TTL_MS;
          const { slotKey, manifestKey } = this._getAutoBackupSlotInfo();
          let slides = [];
          let curIdx = 0;
          if (this.isLessonPlaylistActive && Array.isArray(this.lessonPlaylistSlides) && this.lessonPlaylistSlides.length > 0) {
            this._ensurePlaylistSlideUids(this.lessonPlaylistSlides, true);
            this.saveCurrentSlideIntoPlaylist();
            slides = this.lessonPlaylistSlides;
            curIdx = Math.max(0, Math.min(slides.length - 1, Number(this.lessonPlaylistIndex) || 0));
          } else {
            const singleUid = this._singleSlideAutoBackupUid || (this._singleSlideAutoBackupUid = this._allocateSlideUid());
            slides = [this.serializeFullSlideState('자동 백업', singleUid)];
            curIdx = 0;
          }
          if (!slides.length) return false;

          if (!this._autoSavedSlideSigMap) this._autoSavedSlideSigMap = new Map();
          const bypassSigCache = (reason === 'mp4_handoff' || reason === 'mp4_keepalive');
          const pdfUids = await this._persistAutoBackupPdfBytesForSlides(slides, expiresAt);
          const slideUids = [];
          let recCount = 0;

          for (let i = 0; i < slides.length; i++) {
            const sl = slides[i];
            if (!sl) continue;
            const uid = this._ensureSlideHasUid(sl);
            slideUids.push(uid);
            if (this._slideHasRecordedAudio(sl)) recCount++;
            const slIdbKey = this._buildAutoBackupSlideIdbKey(slotKey, uid);
            const nextSig = this._computeAutoBackupSlideSig(sl);
            if (!bypassSigCache && this._autoSavedSlideSigMap.get(slIdbKey) === nextSig) {
              continue;
            }
            const cleanSl = this._prepareCleanSlideCloneForAutoBackup(sl);
            const packed = await this._compressJsonStringGzipBase64(JSON.stringify(cleanSl));
            const savedOk = await this._idbCacheSet(slIdbKey, packed, expiresAt);
            if (savedOk) {
              this._autoSavedSlideSigMap.set(slIdbKey, nextSig);
            }
          }

          const activeMp4Tok = this._getActiveMp4SessionGuardToken();
          const manifest = {
            version: 2,
            slotKey,
            savedAt: now,
            expiresAt,
            ownerUid: (this.cloudUser && this.cloudUser.uid) ? String(this.cloudUser.uid) : 'guest',
            isSharedDerived: Boolean(this._isSharedEditDerivedSession),
            originShortId: this._originSharedShortId || '',
            hasOriginSolutionBtn: Boolean(this._hasOriginSolutionBtnEnabled),
            isLessonPlaylistActive: Boolean(this.isLessonPlaylistActive) || slides.length > 1,
            lessonPlaylistIndex: curIdx,
            slideUids,
            pdfDocUids: pdfUids,
            recordedSlideCount: recCount,
            themeKey: this.currentThemeKey || 'white_paper',
            boardPaperType: this.boardPaperType || 'blank',
            userPreferredThemeKey: this._userPreferredThemeKey || '',
            userPreferredBoardPaperType: this._userPreferredBoardPaperType || '',
            hasImportedThemeCtx: Boolean(this._hasImportedSlideThemeContext),
            deckTitle: String((this._activeLoadedCloudLibraryMeta && this._activeLoadedCloudLibraryMeta.title) || this._lastShareModalDeckTitle || '').trim(),
            sessionOnlyToken: (wasCleanWorkspace && activeMp4Tok) ? activeMp4Tok : '',
            mp4TabSessionToken: activeMp4Tok || ''
          };
          await this._idbCacheSet(manifestKey, manifest, expiresAt);
          if (slotKey === 'ws') {
            try { localStorage.removeItem('graphly_ws_autosave_discarded_at_v1'); } catch (_) { }
          }
          await this._pruneAndSweepAutoBackupStore({ nowMs: now });
          return true;
        } catch (_) {
          return false;
        }
      })();

      this._autoBackupFlushPromise = task;
      try {
        return await task;
      } finally {
        if (this._autoBackupFlushPromise === task) {
          this._autoBackupFlushPromise = null;
        }
      }
    }

    async _clearWorkspaceAutoBackup(opts = null) {
      if (!opts && this._getActiveMp4SessionGuardToken() && typeof this.hasUnsavedWorkToProtect === 'function' && this.hasUnsavedWorkToProtect()) {
        await this._flushWorkspaceAutoBackupNow({ reason: 'mp4_keepalive', forceSnapshot: true });
        return;
      }
      if (this._autoBackupIdleTimer) {
        clearTimeout(this._autoBackupIdleTimer);
        this._autoBackupIdleTimer = null;
      }
      const targetKeys = [];
      if (opts && typeof opts === 'object') {
        if (opts.explicitManifestKey) {
          targetKeys.push(String(opts.explicitManifestKey));
        }
        if (opts.shortId) {
          targetKeys.push('graphly_autosave_hw_' + String(opts.shortId).trim());
        }
      }
      if (!targetKeys.length) {
        const { manifestKey } = this._getAutoBackupSlotInfo();
        targetKeys.push(manifestKey);
      }
      this._singleSlideAutoBackupUid = null;
      await this._pruneAndSweepAutoBackupStore({ deleteManifestKeys: targetKeys, nowMs: Date.now() });
    }

    async _peekWorkspaceAutoBackupManifest(shortId = '') {
      if (typeof this._openCloudCacheDB !== 'function') return null;
      try {
        const now = Date.now();
        const curUid = (this.cloudUser && this.cloudUser.uid) ? String(this.cloudUser.uid) : 'guest';
        const cleanShortId = String(shortId || '').trim();
        const isManifestAcceptable = (m) => {
          if (!m || typeof m !== 'object' || !Array.isArray(m.slideUids) || m.slideUids.length === 0) return false;
          if (m.expiresAt && now > Number(m.expiresAt)) return false;
          if (m.ownerUid && m.ownerUid !== 'guest' && curUid !== 'guest' && m.ownerUid !== curUid) return false;
          return true;
        };

        if (cleanShortId) {
          const hwKey = 'graphly_autosave_hw_' + cleanShortId;
          const hwManifest = await this._idbCacheGet(hwKey);
          if (hwManifest) {
            if (isManifestAcceptable(hwManifest)) {
              hwManifest._manifestIdbKey = hwKey;
              return hwManifest;
            }
            if (hwManifest.expiresAt && now > Number(hwManifest.expiresAt)) {
              await this._pruneAndSweepAutoBackupStore({ deleteManifestKeys: [hwKey], nowMs: now });
            }
          }
          // 기존 단일 슬롯(v1) 포맷으로 저장되어 있던 숙제 백업과의 무손실 하위호환
          const legacyM = await this._idbCacheGet('graphly_autosave_manifest_v1');
          if (legacyM && legacyM.isSharedDerived && legacyM.originShortId === cleanShortId) {
            if (isManifestAcceptable(legacyM)) {
              legacyM._manifestIdbKey = 'graphly_autosave_manifest_v1';
              return legacyM;
            }
            if (legacyM.expiresAt && now > Number(legacyM.expiresAt)) {
              await this._pruneAndSweepAutoBackupStore({ deleteManifestKeys: ['graphly_autosave_manifest_v1'], nowMs: now });
            }
          }
          return null;
        }

        const db = await this._openCloudCacheDB();
        if (!db) return null;
        const entries = await new Promise((resolve) => {
          const tx = db.transaction('kv', 'readonly');
          const req = tx.objectStore('kv').getAll();
          req.onsuccess = () => resolve(Array.isArray(req.result) ? req.result : []);
          req.onerror = () => resolve([]);
        });

        let wsDiscardedAt = 0;
        try {
          wsDiscardedAt = Number(localStorage.getItem('graphly_ws_autosave_discarded_at_v1')) || 0;
        } catch (_) { }

        const curMp4Tok = this._getActiveMp4SessionGuardToken();
        const orphanSessionManifestKeys = [];
        let bestManifest = null;
        let bestSavedAt = -1;
        let hasExpired = false;
        let shouldPurgeDiscardedWs = false;
        for (let i = 0; i < entries.length; i++) {
          const ent = entries[i];
          if (!ent || typeof ent.key !== 'string') continue;
          if (ent.key !== 'graphly_autosave_manifest_v1' && !ent.key.startsWith('graphly_autosave_hw_')) continue;
          const m = ent.val;
          const recExp = Number(ent.expiresAt) || 0;
          const manExp = (m && Number(m.expiresAt)) || 0;
          if ((recExp > 0 && now > recExp) || (manExp > 0 && now > manExp)) {
            hasExpired = true;
            continue;
          }
          if (m && m.sessionOnlyToken) {
            if (!curMp4Tok || m.sessionOnlyToken !== curMp4Tok) {
              orphanSessionManifestKeys.push(ent.key);
              continue;
            }
          }
          const isSameTabMp4Guard = Boolean(
            curMp4Tok &&
            m &&
            (m.sessionOnlyToken === curMp4Tok || m.mp4TabSessionToken === curMp4Tok)
          );
          // 일반 홈페이지(graphly.net) 접속 시에는 숙제 백업(hw_* 및 파생 세션)은 뒤에 그대로 보존하고 조회 대상에서 제외
          // (단, 동일 탭에서 [MP4 변환 ↗] 실행 중 백그라운드 탭 새로고침이 발생한 경우에는 즉시 복구 허용)
          if ((ent.key.startsWith('graphly_autosave_hw_') || (m && m.isSharedDerived)) && !isSameTabMp4Guard) {
            continue;
          }
          if (!isManifestAcceptable(m)) continue;
          const savedAt = Number(m.savedAt) || Number(ent.updatedAt) || 0;
          if (!isSameTabMp4Guard && wsDiscardedAt > 0 && savedAt <= wsDiscardedAt) {
            shouldPurgeDiscardedWs = true;
            continue;
          }
          if (savedAt >= bestSavedAt) {
            bestSavedAt = savedAt;
            bestManifest = m;
            bestManifest._manifestIdbKey = ent.key;
          }
        }
        if (orphanSessionManifestKeys.length > 0) {
          this._pruneAndSweepAutoBackupStore({ deleteManifestKeys: orphanSessionManifestKeys, nowMs: now }).catch(() => { });
        }
        if (shouldPurgeDiscardedWs) {
          try { localStorage.removeItem('graphly_ws_autosave_discarded_at_v1'); } catch (_) { }
          this._pruneAndSweepAutoBackupStore({ deleteManifestKeys: ['graphly_autosave_manifest_v1'], nowMs: now }).catch(() => { });
        } else {
          if (!bestManifest && wsDiscardedAt > 0) {
            try { localStorage.removeItem('graphly_ws_autosave_discarded_at_v1'); } catch (_) { }
          }
          if (hasExpired) {
            this._pruneAndSweepAutoBackupStore({ nowMs: now }).catch(() => { });
          }
        }
        return bestManifest;
      } catch (_) {
        return null;
      }
    }

    _formatAutoBackupElapsedLabel(savedAtMs) {
      const diffSec = Math.max(1, Math.floor((Date.now() - (Number(savedAtMs) || Date.now())) / 1000));
      if (diffSec < 60) return '방금 전';
      const diffMin = Math.floor(diffSec / 60);
      if (diffMin < 60) return `${diffMin}분 전`;
      const diffHr = Math.floor(diffMin / 60);
      if (diffHr < 24) return `${diffHr}시간 전`;
      return `${Math.floor(diffHr / 24)}일 전`;
    }

    promptAutoBackupRecoveryModal({ isHomework = false, slideCount = 1, recordedSlideCount = 0, savedAt = 0, isReopeningSameShare = false } = {}) {
      if (typeof document === 'undefined' || !document.body) {
        return Promise.resolve('discard');
      }
      return new Promise((resolve) => {
        const existing = document.getElementById('modalAutoBackupRestore');
        if (existing && existing.parentNode) {
          existing.parentNode.removeChild(existing);
        }
        const timeStr = this._formatAutoBackupElapsedLabel(savedAt);
        const titleText = isHomework
          ? '작성 중이던 풀이가 남아 있습니다'
          : '저장되지 않은 이전 작업이 남아 있습니다';
        const metaParts = [`${Math.max(1, Number(slideCount) || 1)}문항`, `${timeStr} 자동 백업`];
        if (!isHomework && Number(recordedSlideCount) > 0) {
          metaParts.push(`녹화 완료 ${recordedSlideCount}문항 포함`);
        }
        const descHtml = isHomework
          ? `이전에 풀던 숙제 필기가 안전하게 보관되어 있습니다.<br><span style="color:#64748b;font-size:11.5px;">${metaParts.join(' · ')}</span>`
          : `창이 닫히기 전 작업 중이던 캔버스 데이터가 보관되어 있습니다.<br><span style="color:#64748b;font-size:11.5px;">${metaParts.join(' · ')}</span>`;
        const restoreTitle = isHomework ? '이어서 풀기' : '이어서 작업하기';
        const restoreSub = isHomework
          ? '작성하던 풀이와 문제 화면을 그대로 복구합니다'
          : '보관된 판서·슬라이드·완료된 녹화본을 그대로 복구합니다';
        const discardTitle = isReopeningSameShare ? '처음부터 다시 보기' : '새 화면으로 시작';
        const discardSub = isReopeningSameShare
          ? '임시 풀이를 지우고 선생님 원본 노트를 처음부터 엽니다'
          : '임시 백업을 삭제하고 깨끗한 새 캔버스로 시작합니다';

        const backdrop = document.createElement('div');
        backdrop.id = 'modalAutoBackupRestore';
        backdrop.className = 'cloud-dup-modal-backdrop';
        backdrop.setAttribute('data-modal-kind', 'auto-backup-restore');
        backdrop.innerHTML = `
        <div class="cloud-dup-modal-card" role="dialog" aria-modal="true" aria-label="${titleText}">
          <div class="cloud-dup-modal-title">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
              <path d="M3 3v5h5" />
            </svg>
            <span>${titleText}</span>
          </div>
          <div class="cloud-dup-modal-desc">${descHtml}</div>
          <div class="cloud-dup-modal-actions">
            <button type="button" class="cloud-dup-choice-btn is-overwrite" data-backup-act="restore">
              <span class="cloud-dup-choice-main">
                <svg width="13.5" height="13.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg>
                <span>${restoreTitle}</span>
              </span>
              <span class="cloud-dup-choice-sub">${restoreSub}</span>
            </button>
            <button type="button" class="cloud-dup-choice-btn" data-backup-act="discard">
              <span class="cloud-dup-choice-main">
                <svg width="13.5" height="13.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>
                <span>${discardTitle}</span>
              </span>
              <span class="cloud-dup-choice-sub">${discardSub}</span>
            </button>
          </div>
        </div>
        `;

        const cleanup = (act) => {
          window.removeEventListener('keydown', onKey, true);
          if (backdrop.parentNode) backdrop.parentNode.removeChild(backdrop);
          resolve(act);
        };
        const onKey = (e) => {
          if (e.key === 'Escape') {
            e.preventDefault();
            e.stopPropagation();
            cleanup('restore');
          }
        };
        window.addEventListener('keydown', onKey, true);
        backdrop.querySelectorAll('[data-backup-act]').forEach((btn) => {
          btn.onclick = (e) => {
            e.stopPropagation();
            cleanup(btn.getAttribute('data-backup-act') || 'discard');
          };
        });
        document.body.appendChild(backdrop);
        const primaryBtn = backdrop.querySelector('[data-backup-act="restore"]');
        if (primaryBtn) setTimeout(() => primaryBtn.focus(), 20);
      });
    }

    async _tryHydrateOriginViewerPkgFromCache(shortId) {
      if (!shortId || typeof this._idbCacheGet !== 'function') return null;
      try {
        const raw = await this._idbCacheGet('graphly_cloud_share_' + shortId) || await this._idbCacheGet('graphly_full_doc_' + shortId);
        if (!raw) return null;
        const uncomp = typeof raw === 'string' ? await this._decompressJsonStringGzipBase64(raw) : JSON.stringify(raw);
        const pkg = typeof uncomp === 'string' ? JSON.parse(uncomp) : uncomp;
        if (pkg && Array.isArray(pkg.playlistSlides) && pkg.playlistSlides.length > 0) {
          this._restoreDeduplicatedSlideSnapshots(pkg);
          return pkg;
        }
      } catch (_) { }
      return null;
    }

    async _restoreWorkspaceFromAutoBackup(manifest, preloadedOriginPkg = null) {
      if (!manifest || !Array.isArray(manifest.slideUids) || !manifest.slideUids.length) return false;
      this._isRestoringWorkspaceAutoBackup = true;
      try {
        if (!this._pdfBytesByDocUid) this._pdfBytesByDocUid = new Map();
        const pdfUids = Array.isArray(manifest.pdfDocUids) ? manifest.pdfDocUids : [];
        for (let i = 0; i < pdfUids.length; i++) {
          const pUid = String(pdfUids[i] || '');
          if (!pUid) continue;
          const rawBytes = await this._idbCacheGet('graphly_autosave_pdf_' + pUid);
          if (rawBytes) {
            const u8 = rawBytes instanceof Uint8Array
              ? rawBytes
              : (rawBytes instanceof ArrayBuffer ? new Uint8Array(rawBytes) : null);
            if (u8 && u8.byteLength > 64) {
              this._pdfBytesByDocUid.set(pUid, u8);
            }
          }
        }

        const slides = [];
        const effSlotKey = (typeof manifest.slotKey === 'string' && manifest.slotKey.trim())
          ? manifest.slotKey.trim()
          : (manifest.isSharedDerived && manifest.originShortId ? ('hw_' + String(manifest.originShortId).trim()) : 'ws');
        if (!this._autoSavedSlideSigMap) this._autoSavedSlideSigMap = new Map();
        for (let i = 0; i < manifest.slideUids.length; i++) {
          const sUid = String(manifest.slideUids[i] || '');
          if (!sUid) continue;
          const scopedSlideKey = this._buildAutoBackupSlideIdbKey(effSlotKey, sUid);
          let packed = (typeof manifest.slotKey === 'string' && manifest.slotKey.trim())
            ? await this._idbCacheGet(scopedSlideKey)
            : null;
          if (!packed) {
            packed = await this._idbCacheGet('graphly_autosave_slide_' + sUid);
          }
          if (!packed) continue;
          const uncomp = typeof packed === 'string'
            ? await this._decompressJsonStringGzipBase64(packed)
            : JSON.stringify(packed);
          const slObj = typeof uncomp === 'string' ? JSON.parse(uncomp) : uncomp;
          if (slObj && typeof slObj === 'object') {
            slObj.slideUid = sUid;
            this._stripStalePdfCropBlobUrlsInSlide(slObj, { stripAllBlobOnPdfBacked: false });
            slides.push(slObj);
            if (typeof manifest.slotKey === 'string' && manifest.slotKey.trim()) {
              this._autoSavedSlideSigMap.set(scopedSlideKey, this._computeAutoBackupSlideSig(slObj));
            }
          }
        }
        if (!slides.length) {
          await this._clearWorkspaceAutoBackup({
            explicitManifestKey: manifest._manifestIdbKey || '',
            shortId: manifest.isSharedDerived ? (manifest.originShortId || '') : ''
          });
          return false;
        }

        const releaseRestorePins = (typeof this._acquireTransientSlidePdfDocPins === 'function')
          ? this._acquireTransientSlidePdfDocPins(slides)
          : () => { };
        try {
          if (typeof this._extractAndQueueEmbeddedPdfFromSlidesSync === 'function') {
            this._extractAndQueueEmbeddedPdfFromSlidesSync(slides);
          }
          if (typeof this._mountEmbeddedPdfFromSlidesIfPresent === 'function') {
            await this._mountEmbeddedPdfFromSlidesIfPresent(slides).catch(() => { });
          }

          if (manifest.userPreferredThemeKey && this.canvasThemes && this.canvasThemes[manifest.userPreferredThemeKey]) {
            this._userPreferredThemeKey = manifest.userPreferredThemeKey;
          }
          if (manifest.userPreferredBoardPaperType && ['blank', 'grid', 'lined', 'dot'].includes(manifest.userPreferredBoardPaperType)) {
            this._userPreferredBoardPaperType = manifest.userPreferredBoardPaperType;
          }
          if (manifest.hasImportedThemeCtx) {
            this._enterImportedSlideThemeContext();
          }
          if (manifest.themeKey && this.canvasThemes && this.canvasThemes[manifest.themeKey] && typeof this._applyReplayVisualThemeAndPaper === 'function') {
            this._applyReplayVisualThemeAndPaper(manifest.themeKey, manifest.boardPaperType || 'blank', false);
          }

          const safeIdx = Math.max(0, Math.min(slides.length - 1, Number(manifest.lessonPlaylistIndex) || 0));
          if (slides.length > 1 || manifest.isLessonPlaylistActive) {
            this.startLessonPlaylist(slides, safeIdx);
          } else {
            this._singleSlideAutoBackupUid = slides[0].slideUid || null;
            this.isLessonPlaylistActive = false;
            this.syncLessonPlaylistNavBarUI();
            this.deserializeFullSlideState(slides[0]);
          }
          const hasPageSlides = slides.some(s => this._slideUsesPdfPageBoardMode(s));
          const hasCropSlides = slides.some(s => this._slideUsesCropProblemCardMode(s));
          this.setLessonTeachingMode(hasPageSlides ? 'page' : (hasCropSlides ? 'crop' : null));

          const preferredPdf = (typeof this._resolvePreferredRestoredPdfDocUid === 'function')
            ? this._resolvePreferredRestoredPdfDocUid(slides, safeIdx)
            : null;
          if (preferredPdf && preferredPdf.docUid && typeof this._attachRestoredLessonPdfDocByUid === 'function') {
            await this._attachRestoredLessonPdfDocByUid(preferredPdf.docUid, { fallbackPageNum: preferredPdf.pageNum });
          } else {
            const allRefUids = this._collectReferencedPdfUidsFromSlides(slides);
            if (allRefUids.some(u => typeof u === 'string' && u.startsWith('pdfsub_'))) {
              this._activeLessonPdfDocUid = null;
              this._suppressStaleIdbPdfForImportedDeck = true;
              this.syncLessonPlaylistNavBarUI();
            }
          }
        } finally {
          releaseRestorePins();
        }

        if (manifest.deckTitle) {
          this._syncWorkspaceTitleInputs(manifest.deckTitle);
        }

        if (manifest.isSharedDerived) {
          let originPkg = preloadedOriginPkg || null;
          if (!originPkg && manifest.hasOriginSolutionBtn && manifest.originShortId) {
            originPkg = await this._tryHydrateOriginViewerPkgFromCache(manifest.originShortId);
          }
          this._setSharedEditDerivedSessionState({
            active: true,
            originShortId: manifest.originShortId || '',
            originViewerPkg: originPkg,
            showOriginSolutionBtn: Boolean(manifest.hasOriginSolutionBtn && originPkg)
          });
        } else {
          this._setSharedEditDerivedSessionState({ active: false });
        }

        this._ensureStandardVisibleEditorUI(true);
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
        this._ensureAccidentalBackGuardArmed();
        return true;
      } catch (_) {
        return false;
      } finally {
        this._isRestoringWorkspaceAutoBackup = false;
      }
    }

    async _maybePromptWorkspaceAutoBackupOnBoot() {
      if (this._checkedBootAutoBackupOnce || this._isAutoBackupBypassedContext()) return;
      this._checkedBootAutoBackupOnce = true;
      this._scheduleIdleAutoBackupPurgeOnce();
      const hash = (typeof window !== 'undefined' && window.location) ? String(window.location.hash || '') : '';
      const search = (typeof window !== 'undefined' && window.location) ? String(window.location.search || '') : '';
      if (/(?:#|&)(?:cloud|share|student)=/i.test(hash)) return;
      if (/(?:\?|&)(?:s|cloud)=[A-Za-z0-9_-]{6,64}(?:&|$)/.test(search) || /(?:\?|&)(?:share|student)=[^&]+/i.test(search)) return;
      if (/paymentStatus=/i.test(search) || this._pendingAuthRedirectReturn || this._bootPaymentConfirmScheduled) return;
      try {
        if (localStorage.getItem('graphly_pending_payment_confirm_v1')) return;
      } catch (_) { }

      const manifest = await this._peekWorkspaceAutoBackupManifest();
      if (!manifest) return;
      if (this._isSmartNoteViewerOverlayOpen() || this.isStudentAudioVideoOnlyMode || this.hasAnyWorkspaceContent()) return;

      const choice = await this.promptAutoBackupRecoveryModal({
        isHomework: Boolean(manifest.isSharedDerived),
        slideCount: manifest.slideUids.length,
        recordedSlideCount: Number(manifest.recordedSlideCount) || 0,
        savedAt: manifest.savedAt,
        isReopeningSameShare: false
      });
      if (choice === 'restore') {
        await this._restoreWorkspaceFromAutoBackup(manifest);
      } else {
        this._clearMp4SessionGuardToken();
        await this._clearWorkspaceAutoBackup({
          explicitManifestKey: manifest._manifestIdbKey || '',
          shortId: manifest.isSharedDerived ? (manifest.originShortId || '') : ''
        });
      }
    }

    async _maybeOfferSharedHomeworkAutoBackupRestore(shortId) {
      if (!shortId || this._isAutoBackupBypassedContext()) return false;
      this._scheduleIdleAutoBackupPurgeOnce();
      const manifest = await this._peekWorkspaceAutoBackupManifest(shortId);
      if (!manifest || !manifest.isSharedDerived || manifest.originShortId !== shortId) {
        return false;
      }
      this._clearSharedViewerBooting();
      const choice = await this.promptAutoBackupRecoveryModal({
        isHomework: true,
        slideCount: manifest.slideUids.length,
        recordedSlideCount: 0,
        savedAt: manifest.savedAt,
        isReopeningSameShare: true
      });
      if (choice === 'restore') {
        this._isPureSharedViewerSession = false;
        this._severSharedLinkSessionCompletely();
        const restored = await this._restoreWorkspaceFromAutoBackup(manifest);
        if (restored) return true;
      } else {
        await this._clearWorkspaceAutoBackup({
          explicitManifestKey: manifest._manifestIdbKey || '',
          shortId
        });
      }
      return false;
    }

    _archiveCurrentBeforeNextCapture() {
      if (this.isAudioRecording && this._alreadyArchivedBeforePdfModal) {
        if (this.isLessonPlaylistActive && Array.isArray(this.lessonPlaylistSlides) && this.lessonPlaylistSlides.length > 0) {
          this._ensurePlaylistSlideUids(this.lessonPlaylistSlides, true);
        }
        const pendingNextUid = this._allocateSlideUid();
        const archivedIdx = (typeof this._lastPdfModalArchivedSlideIdx === 'number')
          ? this._lastPdfModalArchivedSlideIdx
          : (this.lessonPlaylistIndex || 0);
        const archSlide = (Array.isArray(this.lessonPlaylistSlides) && this.lessonPlaylistSlides[archivedIdx])
          ? this.lessonPlaylistSlides[archivedIdx]
          : null;
        const isManualPausedSwitch = Boolean(this.isAudioRecordPaused && !this._autoPausedByPdfModal);
        if (!isManualPausedSwitch && archSlide && archSlide.audioSyncData && Array.isArray(archSlide.audioSyncData.audioSegments) && archSlide.audioSyncData.audioSegments.length > 0) {
          const lastSeg = archSlide.audioSyncData.audioSegments[archSlide.audioSyncData.audioSegments.length - 1];
          if (lastSeg) {
            lastSeg.nextSlideIdx = Array.isArray(this.lessonPlaylistSlides) ? this.lessonPlaylistSlides.length : 1;
            lastSeg.nextSlideUid = pendingNextUid;
            lastSeg.nextSlideStartMs = 0;
          }
        }
        this._isAudioWaitingForNextSlideSetup = true;
        this._pendingAppendedSlideUid = pendingNextUid;
        return;
      }

      if (!this.isLessonPlaylistActive || !Array.isArray(this.lessonPlaylistSlides) || this.lessonPlaylistSlides.length === 0) {
        this.lessonPlaylistIndex = 0;
      } else {
        this._ensurePlaylistSlideUids(this.lessonPlaylistSlides, true);
        if (!this.isAudioRecording) {
          this._bindAudioNextSlideUidsBeforePlaylistMutate(this.lessonPlaylistSlides);
        }
      }
      const nextAppendedIdx = (!this.isLessonPlaylistActive || !Array.isArray(this.lessonPlaylistSlides) || this.lessonPlaylistSlides.length === 0)
        ? 1
        : this.lessonPlaylistSlides.length;
      const pendingNextUid = this._allocateSlideUid();
      if (this.isAudioRecording) {
        this._isAudioWaitingForNextSlideSetup = true;
        this._finalizeCurrentSlideAudioSegmentBeforeSwitch(nextAppendedIdx, 0, pendingNextUid);
      } else if (this._isAudioReplayActive || this.isAudioPlaying) {
        this.stopAudioPlayback(true);
      }
      this._pendingAppendedSlideUid = '';
      if (!this.isLessonPlaylistActive || !Array.isArray(this.lessonPlaylistSlides) || this.lessonPlaylistSlides.length === 0) {
        const firstSlide = this.serializeFullSlideState('1', this._allocateSlideUid());
        if (typeof this._saveLiveUndoStackToSlide === 'function') {
          this._saveLiveUndoStackToSlide(firstSlide);
        }
        this.lessonPlaylistSlides = [firstSlide];
        this.lessonPlaylistIndex = 0;
        this.isLessonPlaylistActive = true;
      } else {
        this.saveCurrentSlideIntoPlaylist();
      }
      this._pendingCaptureInsertIdx = this.isAudioRecording
        ? this.lessonPlaylistSlides.length
        : Math.min(this.lessonPlaylistSlides.length, (this.lessonPlaylistIndex || 0) + 1);
      if (this.isAudioRecording && this.isPdfModalOpen) {
        this._alreadyArchivedBeforePdfModal = true;
        this._lastPdfModalArchivedSlideIdx = this.lessonPlaylistIndex || 0;
      }
      this._pendingAppendedSlideUid = pendingNextUid;
    }

    _finalizeAppendedCaptureSlide(title = '') {
      if (!this.isLessonPlaylistActive || !Array.isArray(this.lessonPlaylistSlides) || this.lessonPlaylistSlides.length === 0) {
        const firstSlide = this.serializeFullSlideState('1');
        if (typeof this._saveLiveUndoStackToSlide === 'function') {
          this._saveLiveUndoStackToSlide(firstSlide);
        }
        this.lessonPlaylistSlides = [firstSlide];
        this.isLessonPlaylistActive = true;
      }
      const wasRecording = Boolean(this.isAudioRecording);
      const rawTargetIdx = (typeof this._pendingCaptureInsertIdx === 'number')
        ? this._pendingCaptureInsertIdx
        : (wasRecording ? this.lessonPlaylistSlides.length : (this.lessonPlaylistIndex || 0) + 1);
      const insertIdx = wasRecording
        ? this.lessonPlaylistSlides.length
        : Math.max(0, Math.min(this.lessonPlaylistSlides.length, rawTargetIdx));
      this._pendingCaptureInsertIdx = null;
      // 새 슬라이드는 이전 슬라이드의 audioSyncData를 물려받지 않도록 초기화 후 직렬화
      this.audioSyncData = null;
      const newSlide = this.serializeFullSlideState(title || String(insertIdx + 1));
      this.lessonPlaylistSlides.splice(insertIdx, 0, newSlide);
      this.lessonPlaylistIndex = insertIdx;
      this._remapPlaylistAudioNextSlideIndices(this.lessonPlaylistSlides);
      if (typeof this._renumberDefaultPlaylistSlideTitles === 'function') {
        this._renumberDefaultPlaylistSlideTitles();
      }
      if (typeof this._restoreLiveUndoStackFromSlide === 'function') {
        this._restoreLiveUndoStackFromSlide(newSlide);
      }
      this._isAudioWaitingForNextSlideSetup = false;
      this._alreadyArchivedBeforePdfModal = false;
      // PDF 모달에서 문제 크롭/페이지 삽입 직후 새 슬라이드 초기 상태가 누락되지 않도록 isPdfModalOpen 선해제
      this.isPdfModalOpen = false;
      if (this._autoPausedByPdfModal || this._autoPausedByAppBackground) {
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
      if (this.isAudioRecording) {
        this._beginNextSlideAudioSegmentAfterSwitch();
      }
      this.syncLessonPlaylistNavBarUI();
    }

    handleNewCanvasButtonClick() {
      this._appendToCurrentSlideOnNextCrop = false;
      this._openSlideChipDelKey = null;
      if (typeof this.canAddMoreSlidesWithQuota === 'function' && !this.canAddMoreSlidesWithQuota(1)) {
        return;
      }
      const wasRecording = Boolean(this.isAudioRecording);
      if (!this.isLessonPlaylistActive || !Array.isArray(this.lessonPlaylistSlides) || this.lessonPlaylistSlides.length === 0) {
        this.lessonPlaylistIndex = 0;
      } else {
        this._ensurePlaylistSlideUids(this.lessonPlaylistSlides, true);
        if (!wasRecording) {
          this._bindAudioNextSlideUidsBeforePlaylistMutate(this.lessonPlaylistSlides);
        }
      }
      const nextAppendedIdx = (!this.isLessonPlaylistActive || !Array.isArray(this.lessonPlaylistSlides) || this.lessonPlaylistSlides.length === 0)
        ? 1
        : this.lessonPlaylistSlides.length;
      const nextBlankUid = this._allocateSlideUid();
      if (wasRecording) {
        this._isAudioWaitingForNextSlideSetup = true;
        this._finalizeCurrentSlideAudioSegmentBeforeSwitch(nextAppendedIdx, 0, nextBlankUid);
      } else if (this._isAudioReplayActive || this.isAudioPlaying) {
        this.stopAudioPlayback(true);
      }

      // 🌟 [슬라이드 저장소 100% 일원화 + 그래프 슬라이드 무손실 보존]:
      // enterBoardMode()를 호출하기 전에 현재 슬라이드를 먼저 저장하여 그래프 모드 슬라이드가 빈 칠판으로 덮이는 문제를 원천 차단합니다!
      if (!this.isLessonPlaylistActive || !Array.isArray(this.lessonPlaylistSlides) || this.lessonPlaylistSlides.length === 0) {
        const firstSlide = this.serializeFullSlideState('1', this._allocateSlideUid());
        if (typeof this._saveLiveUndoStackToSlide === 'function') {
          this._saveLiveUndoStackToSlide(firstSlide);
        }
        this.lessonPlaylistSlides = [firstSlide];
        this.lessonPlaylistIndex = 0;
        this.isLessonPlaylistActive = true;
      } else {
        this.saveCurrentSlideIntoPlaylist();
      }

      if (!this.isGraphCovered) {
        this.enterBoardMode();
      }

      this.resetBoardAndProblemCardsForNext();
      if (!this.isInkMode && typeof this.toggleInkMode === 'function') {
        this.toggleInkMode(true);
      }
      if (this.activeInkTool !== 'highlighter') {
        this.setActiveInkTool('pen');
      }
      this.audioSyncData = null;
      const insertIdx = wasRecording
        ? this.lessonPlaylistSlides.length
        : Math.min(this.lessonPlaylistSlides.length, (this.lessonPlaylistIndex || 0) + 1);
      const blankSlide = this.serializeFullSlideState(String(insertIdx + 1), nextBlankUid);
      this.lessonPlaylistSlides.splice(insertIdx, 0, blankSlide);
      this._remapPlaylistAudioNextSlideIndices(this.lessonPlaylistSlides);
      this.lessonPlaylistIndex = insertIdx;
      if (typeof this._restoreLiveUndoStackFromSlide === 'function') {
        this._restoreLiveUndoStackFromSlide(blankSlide);
      }
      if (typeof this._renumberDefaultPlaylistSlideTitles === 'function') {
        this._renumberDefaultPlaylistSlideTitles();
      }
      this._isAudioWaitingForNextSlideSetup = false;
      if (wasRecording) {
        this._beginNextSlideAudioSegmentAfterSwitch();
      }
      this.syncLessonPlaylistNavBarUI();
      this.showToast(`✨ [${insertIdx + 1}번] 위치에 깨끗한 빈 캔버스를 추가했습니다!`);
    }

    jumpToPlaylistSlide(targetIdx) {
      this._appendToCurrentSlideOnNextCrop = false;
      if (!this.isLessonPlaylistActive || !Array.isArray(this.lessonPlaylistSlides)) return;
      if (this.isAudioRecording && this._isPromptingSlideAudioOverwrite && !this._allowConfirmedAudioOverwriteJump) return;
      if (targetIdx < 0 || targetIdx >= this.lessonPlaylistSlides.length) return;
      const prevIdx = this.lessonPlaylistIndex || 0;
      if (targetIdx === prevIdx) return;
      if (this.isAudioRecording && !this.isAudioRecordPaused && !this._allowConfirmedAudioOverwriteJump && this._slideHasRecordedAudio(this.lessonPlaylistSlides[targetIdx])) {
        this._promptAndExecuteRecordedSlideJump(targetIdx);
        return;
      }
      this._finalizeActiveInkBeforeSlideSwitch();
      this._ensurePlaylistSlideUids(this.lessonPlaylistSlides, true);
      this.hideAudioLectureEndingOverlay();
      if (this.isStudentAudioVideoOnlyMode && !this._isAutoAdvancingAudioSlide) {
        this._studentLectureStartSlideIdx = targetIdx;
      }
      const wasRecording = Boolean(this.isAudioRecording);
      const wasPlayingAudio = Boolean(this.isAudioPlaying);
      if (wasRecording) {
        this._finalizeCurrentSlideAudioSegmentBeforeSwitch(targetIdx);
      } else if (this._isAudioReplayActive || this.isAudioPlaying) {
        this._replayViewerZoom = 1.0;
        this._replayViewerPanX = 0;
        this._replayViewerPanY = 0;
        this.stopAudioPlayback(true);
      }
      if (!this.isStudentAudioVideoOnlyMode) {
        this.saveCurrentSlideIntoPlaylist();
      }
      this.lessonPlaylistIndex = targetIdx;
      this.deserializeFullSlideState(this.lessonPlaylistSlides[this.lessonPlaylistIndex]);
      if (wasRecording) {
        this._beginNextSlideAudioSegmentAfterSwitch();
      } else if (wasPlayingAudio && this.audioSyncData && this.audioSyncData.durationMs > 0) {
        this.playAudioSync(0, 'video');
      } else if (this.isStudentAudioVideoOnlyMode && this.audioSyncData && this.audioSyncData.durationMs > 0) {
        this.audioPlayCurrentMs = 0;
        this._lastAppliedAudioStateObj = null;
        this._replayInkBakeKey = '';
        this._isAudioReplayActive = true;
        document.body.classList.add('audio-replay-active');
        if (typeof this._syncReplayFixedStageLayout === 'function') this._syncReplayFixedStageLayout();
        this._applyAudioTimelineStateAt(0);
        this._renderAudioReplayAtCurrentTime();
        this.syncAudioRecordUI();
      } else if (this.isStudentAudioVideoOnlyMode) {
        this.stopAudioPlayback(true);
        this.exitStudentAudioVideoOnlyMode();
        if (this._viewerPkg) {
          this._viewerPkg.currentIndex = this.lessonPlaylistIndex;
          this.openSmartNoteViewer(this._viewerPkg, true);
        }
        return;
      } else if (typeof this._syncReplayFixedStageLayout === 'function') {
        this._syncReplayFixedStageLayout();
      }
      this.syncLessonPlaylistNavBarUI();
      if (typeof this._scheduleNextPdfSlidePrefetch === 'function') {
        this._scheduleNextPdfSlidePrefetch(targetIdx >= prevIdx ? 1 : -1);
      }
    }

    _cleanupActiveEditOverlaysBeforeSolutionClear() {
      if (typeof this.commitPendingArcEditStroke === 'function') {
        this.commitPendingArcEditStroke(true);
      }
      this._hoverShapeSnapAnchor = null;
      this._quickShapeHoverSuppressGate = null;
      if (typeof this._clearQuickShapeSnapPulse === 'function') {
        this._clearQuickShapeSnapPulse();
      }
      if (this.activeEditingTextId || this.activeEditingLabel) {
        if (typeof this._commitActiveGraphInlineEditors === 'function') {
          this._commitActiveGraphInlineEditors();
        }
      }
      if (typeof this._clearMainLassoSelectionSilent === 'function') {
        this._clearMainLassoSelectionSilent();
      }
      this.selectedInkIndices = [];
      this.inkLassoBox = null;
      if (typeof document !== 'undefined') {
        const lassoBar = document.getElementById('lassoActionFloatingBar');
        if (lassoBar) lassoBar.style.display = 'none';
      }
      if (!this.isDrawerCollapsed && this.activeDrawerPanel === 'panelPresets') {
        if (typeof document !== 'undefined' && typeof document.querySelectorAll === 'function') {
          document.querySelectorAll('.btn-card-add-func.active').forEach(b => b.classList.remove('active'));
          const btnPresets = document.getElementById('btnRailPresets');
          if (btnPresets) btnPresets.classList.add('active');
        }
        this._pipTargetCard = 'new';
        this._pipSessionOrigin = 'rail';
      } else {
        this._pipTargetCard = null;
        this._pipSessionOrigin = null;
      }
      if ((this._isAudioReplayActive || this.isAudioPlaying) && typeof this.stopAudioPlayback === 'function') {
        this.stopAudioPlayback(false);
      }
    }

    _ensureSlidePdfBoardDataUrlBeforeStrip(slide) {
      if (!slide || !slide.pdfPageBoardData || slide.pdfPageBoardData.dataUrl) return;
      if (typeof this._hasLivePdfSourceForBoard === 'function' && this._hasLivePdfSourceForBoard(slide.pdfPageBoardData)) {
        return;
      }
      const pbd = slide.pdfPageBoardData;
      const cv = (pbd.canvas && !pbd.canvas._evicted && pbd.canvas.width > 4)
        ? pbd.canvas
        : ((typeof this._getPdfPageCanvasFromCache === 'function')
          ? this._getPdfPageCanvasFromCache(pbd.pageNum, '', pbd.pdfDocUid || '', pbd.pdfSourcePageNum || pbd.pageNum || 1)
          : null);
      if (cv && typeof this.encodeCanvasSmartWebP === 'function') {
        pbd.dataUrl = cv._cachedDataUrl || (cv._cachedDataUrl = this.encodeCanvasSmartWebP(cv, 0.88));
      }
    }

    _slideHasSolutionOrOpenBlindToClear(slide) {
      if (!slide || typeof slide !== 'object') return false;
      if (typeof this._slideHasEditableInkOrGraph === 'function' && this._slideHasEditableInkOrGraph(slide)) {
        return true;
      }
      if (slide.audioSyncData && Number(slide.audioSyncData.durationMs) > 0) {
        return true;
      }
      if (
        slide.primaryProblemCard &&
        Array.isArray(slide.primaryProblemCard.problemCardStickers) &&
        slide.primaryProblemCard.problemCardStickers.some(stk => Boolean(stk && stk.revealed))
      ) {
        return true;
      }
      if (
        Array.isArray(slide.extraProblems) &&
        slide.extraProblems.some(ep => Boolean(
          ep &&
          Array.isArray(ep.cardStickers) &&
          ep.cardStickers.some(stk => Boolean(stk && stk.revealed))
        ))
      ) {
        return true;
      }
      if (slide.historyJson) {
        try {
          const hObj = typeof slide.historyJson === 'string' ? JSON.parse(slide.historyJson) : slide.historyJson;
          if (
            hObj &&
            Array.isArray(hObj.boardStickers) &&
            hObj.boardStickers.some(stk => Boolean(stk && stk.revealed))
          ) {
            return true;
          }
        } catch (_) { }
      }
      if (!slide.isGraphCovered && typeof this._slideHasProblemLayer === 'function' && this._slideHasProblemLayer(slide)) {
        return true;
      }
      return false;
    }

    _stripSlideToProblemOnlyCleanState(rawSlide) {
      if (!rawSlide || typeof rawSlide !== 'object') return rawSlide;
      this._ensureSlidePdfBoardDataUrlBeforeStrip(rawSlide);
      const slide = this._applyExportFilterToSlideData(rawSlide, {
        includeProblem: true,
        includeGraph: false,
        includeInk: false,
        includeAudio: false
      });
      if (!slide || typeof slide !== 'object') return slide;

      slide.audioSyncData = null;
      slide.isGraphCovered = true;
      if (rawSlide.slideUid) slide.slideUid = rawSlide.slideUid;
      if (rawSlide.slideTitle) slide.slideTitle = rawSlide.slideTitle;

      delete slide._runtimeUndoStack;
      delete slide._runtimeRedoStack;
      delete slide._inkLruId;
      delete slide.viewerSnapshotDataUrl;
      delete slide._viewerHiResRendered;
      delete slide._viewerBlobUrl;
      delete slide._viewerPaperBlobUrl;
      delete slide._viewerPaperCanvas;
      delete slide.viewerGraphHotspots;
      delete slide.viewerStickerHotspots;
      delete slide.viewerSmartBounds;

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
      return slide;
    }

    clearCurrentCanvasSolutionOnly() {
      if (this.isAudioRecording) {
        if (typeof this.showImportantAlertModal === 'function') {
          this.showImportantAlertModal({
            title: '녹화 중 필기 초기화 불가',
            descHtml: '녹화가 진행 중일 때는 캔버스 초기화를 실행할 수 없습니다.<br>먼저 녹화를 종료한 뒤 진행해 주세요.',
            isDanger: false
          });
        } else {
          this.showToast('⚠️ 녹화 중에는 캔버스 초기화를 실행할 수 없습니다. 녹화를 종료한 뒤 진행해 주세요.');
        }
        return;
      }

      this._cleanupActiveEditOverlaysBeforeSolutionClear();

      if (this.isLessonPlaylistActive && Array.isArray(this.lessonPlaylistSlides) && this.lessonPlaylistSlides.length > 0) {
        this._ensurePlaylistSlideUids(this.lessonPlaylistSlides, true);
        this.saveCurrentSlideIntoPlaylist();
        const curIdx = Math.max(0, Math.min(this.lessonPlaylistSlides.length - 1, this.lessonPlaylistIndex || 0));
        const curSlide = this.lessonPlaylistSlides[curIdx];
        if (!this._slideHasSolutionOrOpenBlindToClear(curSlide)) {
          return;
        }
        const preSnap = (!this.isHistoryProcessing && typeof this._captureFullWorkspaceSnapshot === 'function')
          ? this._captureFullWorkspaceSnapshot({ includePlaylist: true })
          : null;
        if (curSlide && curSlide._inkLruId && this._slideInkBakeLruMap) {
          const oldEntry = this._slideInkBakeLruMap.get(curSlide._inkLruId);
          if (oldEntry && typeof this._disposeSlideInkBakeLruEntry === 'function') {
            this._disposeSlideInkBakeLruEntry(oldEntry);
          }
          this._slideInkBakeLruMap.delete(curSlide._inkLruId);
        }
        this.lessonPlaylistSlides[curIdx] = this._stripSlideToProblemOnlyCleanState(curSlide);
        this._remapPlaylistAudioNextSlideIndices(this.lessonPlaylistSlides);
        this.deserializeFullSlideState(this.lessonPlaylistSlides[curIdx]);
        if (!this.isInkMode && typeof this.toggleInkMode === 'function') {
          this.toggleInkMode(true);
        }
        if (typeof this.setActiveInkTool === 'function' && this.activeInkTool !== 'pen' && this.activeInkTool !== 'highlighter') {
          this.setActiveInkTool('pen');
        }
        this._inkBakeDirty = true;
        if (typeof this.clearInkCache === 'function') this.clearInkCache();
        this.syncLessonPlaylistNavBarUI();
        this.render();
        this._injectPostSlideDeleteUndoEntry(
          preSnap,
          `↺ [${curIdx + 1}번] 캔버스 필기가 복구되었습니다`,
          `↻ [${curIdx + 1}번] 캔버스 필기 다시 지워짐`
        );
        return;
      }

      const singleRaw = this.serializeFullSlideState('현재 캔버스');
      if (!this._slideHasSolutionOrOpenBlindToClear(singleRaw)) {
        return;
      }
      const preSnap = (!this.isHistoryProcessing && typeof this._captureFullWorkspaceSnapshot === 'function')
        ? this._captureFullWorkspaceSnapshot({ includePlaylist: true })
        : null;
      if (typeof this._clearAllSlideInkBakeLruCache === 'function') {
        this._clearAllSlideInkBakeLruCache();
      }
      const cleanedSingle = this._stripSlideToProblemOnlyCleanState(singleRaw);
      this.deserializeFullSlideState(cleanedSingle);
      if (!this.isInkMode && typeof this.toggleInkMode === 'function') {
        this.toggleInkMode(true);
      }
      if (typeof this.setActiveInkTool === 'function' && this.activeInkTool !== 'pen' && this.activeInkTool !== 'highlighter') {
        this.setActiveInkTool('pen');
      }
      this._inkBakeDirty = true;
      if (typeof this.clearInkCache === 'function') this.clearInkCache();
      this.render();
      this._injectPostSlideDeleteUndoEntry(
        preSnap,
        '↺ 지운 캔버스 필기가 복구되었습니다',
        '↻ 캔버스 필기 다시 지워짐'
      );
    }

    clearAllCanvasesSolutionOnly() {
      if (this.isAudioRecording) {
        if (typeof this.showImportantAlertModal === 'function') {
          this.showImportantAlertModal({
            title: '녹화 중 필기 초기화 불가',
            descHtml: '녹화가 진행 중일 때는 전체 캔버스 필기를 지울 수 없습니다.<br>먼저 녹화를 종료한 뒤 진행해 주세요.',
            isDanger: false
          });
        } else {
          this.showToast('⚠️ 녹화 중에는 전체 캔버스 필기를 지울 수 없습니다. 녹화를 종료한 뒤 진행해 주세요.');
        }
        return;
      }

      if (!this.isLessonPlaylistActive || !Array.isArray(this.lessonPlaylistSlides) || this.lessonPlaylistSlides.length === 0) {
        this.clearCurrentCanvasSolutionOnly();
        return;
      }

      this._cleanupActiveEditOverlaysBeforeSolutionClear();
      this._ensurePlaylistSlideUids(this.lessonPlaylistSlides, false);
      this.saveCurrentSlideIntoPlaylist();
      this._bindAudioNextSlideUidsBeforePlaylistMutate(this.lessonPlaylistSlides);

      const hasAnyToClear = this.lessonPlaylistSlides.some(sl => this._slideHasSolutionOrOpenBlindToClear(sl));
      if (!hasAnyToClear) {
        return;
      }

      const preSnap = (!this.isHistoryProcessing && typeof this._captureFullWorkspaceSnapshot === 'function')
        ? this._captureFullWorkspaceSnapshot({ includePlaylist: true })
        : null;
      if (typeof this._clearAllSlideInkBakeLruCache === 'function') {
        this._clearAllSlideInkBakeLruCache();
      }

      this.lessonPlaylistSlides = this.lessonPlaylistSlides.map(sl => this._stripSlideToProblemOnlyCleanState(sl));
      const curIdx = Math.max(0, Math.min(this.lessonPlaylistSlides.length - 1, this.lessonPlaylistIndex || 0));
      this.lessonPlaylistIndex = curIdx;
      this.deserializeFullSlideState(this.lessonPlaylistSlides[curIdx]);
      if (!this.isInkMode && typeof this.toggleInkMode === 'function') {
        this.toggleInkMode(true);
      }
      if (typeof this.setActiveInkTool === 'function' && this.activeInkTool !== 'pen' && this.activeInkTool !== 'highlighter') {
        this.setActiveInkTool('pen');
      }
      this._inkBakeDirty = true;
      if (typeof this.clearInkCache === 'function') this.clearInkCache();
      this.syncLessonPlaylistNavBarUI();
      this.render();
      this._injectPostSlideDeleteUndoEntry(
        preSnap,
        '↺ 전체 캔버스 필기가 복구되었습니다',
        '↻ 전체 캔버스 필기 다시 지워짐'
      );
    }

    _injectPostSlideDeleteUndoEntry(preDeleteFullSnap, toastUndo, toastRedo) {
      if (!preDeleteFullSnap || this.isHistoryProcessing) return;
      this.undoStack.push({
        type: 'workspace_snapshot',
        snapshot: preDeleteFullSnap,
        toastUndo: toastUndo || '↺ 삭제한 캔버스가 복구되었습니다',
        toastRedo: toastRedo || '↻ 캔버스 다시 삭제됨'
      });
      if (typeof this._trimPlaylistSnapshotsInUndoStack === 'function') {
        this._trimPlaylistSnapshotsInUndoStack(8);
      }
      if (this.undoStack.length > this.maxHistory) {
        this.undoStack.shift();
      }
      this.redoStack = [];
      if (this.isLessonPlaylistActive && Array.isArray(this.lessonPlaylistSlides)) {
        const activeSlide = this.lessonPlaylistSlides[this.lessonPlaylistIndex];
        if (activeSlide && typeof this._saveLiveUndoStackToSlide === 'function') {
          this._saveLiveUndoStackToSlide(activeSlide);
        }
      }
      if (typeof this.updateUndoRedoUI === 'function') {
        this.updateUndoRedoUI();
      }
    }

    deleteCurrentCanvasSlide() {
      if (this.isAudioRecording) {
        if (typeof this.showImportantAlertModal === 'function') {
          this.showImportantAlertModal({
            title: '녹화 중 캔버스 삭제 불가',
            descHtml: '녹화가 진행 중일 때는 캔버스를 삭제할 수 없습니다.<br>먼저 녹화를 종료한 뒤 삭제해 주세요.',
            isDanger: false
          });
        } else {
          this.showToast('⚠️ 녹화 중에는 캔버스를 삭제할 수 없습니다. 녹화를 종료한 뒤 삭제해 주세요.');
        }
        return;
      }
      this._isSlideSelectDeleteMode = false;
      this._selectedSlideDeleteIndices = new Set();

      // 다중 슬라이드(2장 이상)인 경우: 현재 슬라이드 칸 자체를 목록에서 제거 후 인접 슬라이드로 이동 (Ctrl+Z 100% 복구 보장)
      if (this.isLessonPlaylistActive && Array.isArray(this.lessonPlaylistSlides) && this.lessonPlaylistSlides.length >= 2) {
        this.deletePlaylistSlideAt(this.lessonPlaylistIndex || 0);
        return;
      }

      // 레거시 PDF 페이지 목록이 2장 이상 열린 경우 대응
      if (
        !this.isLessonPlaylistActive &&
        this.pdfPageBoardData &&
        Array.isArray(this.pdfWorkedPages) &&
        this.pdfWorkedPages.length >= 2 &&
        typeof this.deletePdfPageSlide === 'function'
      ) {
        const curPageNum = this.pdfPageBoardData.pageNum;
        const preSnap = (!this.isHistoryProcessing && typeof this._captureFullWorkspaceSnapshot === 'function')
          ? this._captureFullWorkspaceSnapshot({ includePlaylist: true })
          : null;
        Promise.resolve(this.deletePdfPageSlide(curPageNum)).then(() => {
          this._injectPostSlideDeleteUndoEntry(preSnap, `↺ 삭제한 p.${curPageNum} 캔버스가 복구되었습니다`, `↻ p.${curPageNum} 캔버스 다시 삭제됨`);
        });
        return;
      }

      // 단독 1장 작업 중인 경우: 깨끗한 빈 캔버스로 초기화 (resetNewCanvas 내부에서 includePlaylist: true 스냅샷 자동 백업)
      this.resetNewCanvas();
    }

    _syncLessonTeachingModeAfterSlideRemoval() {
      if (this.lessonTeachingMode !== 'page') return;
      const slides = (this.isLessonPlaylistActive && Array.isArray(this.lessonPlaylistSlides))
        ? this.lessonPlaylistSlides
        : [];
      const stillHasPageSlide = slides.some(s => this._slideUsesPdfPageBoardMode(s));
      if (stillHasPageSlide) return;
      const hasCropSlide = slides.some(s => this._slideUsesCropProblemCardMode(s));
      this.setLessonTeachingMode(hasCropSlide ? 'crop' : null);
    }

    deletePlaylistSlideAt(delIdx) {
      if (this.isAudioRecording) {
        if (typeof this.showImportantAlertModal === 'function') {
          this.showImportantAlertModal({
            title: '녹화 중 캔버스 삭제 불가',
            descHtml: '녹화가 진행 중일 때는 캔버스를 삭제할 수 없습니다.<br>먼저 녹화를 종료한 뒤 삭제해 주세요.',
            isDanger: false
          });
        } else {
          this.showToast('⚠️ 녹화 중에는 캔버스를 삭제할 수 없습니다. 녹화를 종료한 뒤 삭제해 주세요.');
        }
        return;
      }
      if ((this._isAudioReplayActive || this.isAudioPlaying) && typeof this.stopAudioPlayback === 'function') {
        this.stopAudioPlayback(false);
      }
      if (!this.isLessonPlaylistActive || !Array.isArray(this.lessonPlaylistSlides) || this.lessonPlaylistSlides.length <= 1) {
        this.resetNewCanvas();
        return;
      }
      if (delIdx < 0 || delIdx >= this.lessonPlaylistSlides.length) return;

      this._ensurePlaylistSlideUids(this.lessonPlaylistSlides, false);
      this.saveCurrentSlideIntoPlaylist();
      this._bindAudioNextSlideUidsBeforePlaylistMutate(this.lessonPlaylistSlides);
      const preDeleteFullSnap = (!this.isHistoryProcessing && typeof this._captureFullWorkspaceSnapshot === 'function')
        ? this._captureFullWorkspaceSnapshot({ includePlaylist: true })
        : null;

      this.lessonPlaylistSlides.splice(delIdx, 1);
      this._remapPlaylistAudioNextSlideIndices(this.lessonPlaylistSlides);

      if (this.lessonPlaylistSlides.length === 0) {
        this.resetNewCanvas();
        return;
      }

      if (this.lessonPlaylistSlides.length === 1) {
        // 1장만 남아도 상단 캔버스바(1/1 + [+ 다음 페이지] / [다음 캡처])를 그대로 유지하여 즉시 다음 캔버스 추가가 가능하도록 보장!
        this.lessonPlaylistIndex = 0;
        this.isLessonPlaylistActive = true;
        this._syncLessonTeachingModeAfterSlideRemoval();
        this.deserializeFullSlideState(this.lessonPlaylistSlides[0]);
        this.syncLessonPlaylistNavBarUI();
        this._injectPostSlideDeleteUndoEntry(
          preDeleteFullSnap,
          `↺ 삭제한 [${delIdx + 1}번] 캔버스가 복구되었습니다`,
          `↻ [${delIdx + 1}번] 캔버스 다시 삭제됨`
        );
        this.showToast(`🗑️ [${delIdx + 1}번] 캔버스를 삭제했습니다.`);
        return;
      }

      if (this.lessonPlaylistIndex >= this.lessonPlaylistSlides.length) {
        this.lessonPlaylistIndex = this.lessonPlaylistSlides.length - 1;
      } else if (delIdx < this.lessonPlaylistIndex) {
        this.lessonPlaylistIndex = Math.max(0, this.lessonPlaylistIndex - 1);
      }

      this._syncLessonTeachingModeAfterSlideRemoval();
      this.deserializeFullSlideState(this.lessonPlaylistSlides[this.lessonPlaylistIndex]);
      this.syncLessonPlaylistNavBarUI();
      if (typeof this._scheduleNextPdfSlidePrefetch === 'function') {
        this._scheduleNextPdfSlidePrefetch(1);
      }
      this._injectPostSlideDeleteUndoEntry(
        preDeleteFullSnap,
        `↺ 삭제한 [${delIdx + 1}번] 캔버스가 복구되었습니다`,
        `↻ [${delIdx + 1}번] 캔버스 다시 삭제됨`
      );
      this.showToast(`🗑️ [${delIdx + 1}번] 캔버스를 삭제했습니다.`);
    }

    clearCurrentCanvasOnly() {
      if (!this.isDrawerCollapsed && this.activeDrawerPanel === 'panelPresets') {
        document.querySelectorAll('.btn-card-add-func.active').forEach(b => b.classList.remove('active'));
        this._pipTargetCard = 'new';
        this._pipSessionOrigin = 'rail';
        const btnPresets = document.getElementById('btnRailPresets');
        if (btnPresets) btnPresets.classList.add('active');
      } else {
        this._pipTargetCard = null;
        this._pipSessionOrigin = null;
      }
      // 1) PDF 한 페이지 통째 모드인 경우: 현재 PDF 페이지 위에 그린 그래프·보관카드(#1,#2)·문제카드·판서만 싹 비움 (다른 페이지는 보존!)
      if (this.pdfPageBoardData) {
        const hasOnPage = (
          (this.graphs && this.graphs.length > 0) ||
          (this.inkStrokes && this.inkStrokes.length > 0) ||
          (this.dropLines && this.dropLines.length > 0) ||
          (this.textLabels && this.textLabels.length > 0) ||
          Boolean(this._hasPrimaryGraphCard && this.graphCardData) ||
          Boolean(this.extraGraphCards && this.extraGraphCards.length > 0)
        );
        if (!hasOnPage) {
          this.showToast('ℹ️ 현재 페이지에 지울 필기나 그래프가 없습니다.');
          return;
        }
        if (!this.isHistoryProcessing) {
          const fullSnap = this._captureFullWorkspaceSnapshot();
          this.undoStack.push({ type: 'workspace_snapshot', snapshot: fullSnap });
          if (this.undoStack.length > this.maxHistory) this.undoStack.shift();
          this.redoStack = [];
          this.updateUndoRedoUI();
        }
        if (typeof this._archiveCurrentWorkspaceBeforeInPlaceClear === 'function') {
          this._archiveCurrentWorkspaceBeforeInPlaceClear({ includeProblemCards: false, includePdfBoard: false });
        }
        this.closeGraphCard();
        if (this.extraGraphCards && this.extraGraphCards.length > 0) {
          this.extraGraphCards.forEach(c => { if (c && c.el) c.el.remove(); });
          this.extraGraphCards = [];
        }
        this._graphCaseCounter = 0;
        this._graphSessionArchived = false;
        this._coveredGraphStateBackup = null;
        this.graphs = [];
        this.activeGraphIdx = -1;
        this.selectedHandleIdx = null;
        this.isCurveSelected = false;
        this.usePiecewise = false;
        this.piecewiseBoundaries = [];
        this.piecewiseFuncMap = [];
        this.piecewiseInclusions = [];
        this.dropLines = [];
        this.textLabels = [];
        this.inkStrokes = [];
        this.selectedInkIndices = [];
        this.inkLassoBox = null;
        if (typeof this._clearMainLassoSelectionSilent === 'function') {
          this._clearMainLassoSelectionSilent();
        }
        this._inkBakeDirty = true;
        this.clearInkCache();
        if (this.isLessonPlaylistActive) {
          this.saveCurrentSlideIntoPlaylist();
        }
        this.syncControls();
        this.renderLayerList();
        this.renderFuncList();
        this.syncGraphSnapBarUI();
        if ((this.isAudioRecording || this.isLiveBroadcasting) && typeof this._recordAudioWorkspaceStateIfNeeded === 'function') {
          this._recordAudioWorkspaceStateIfNeeded(true);
        }
        this.render();
        this.showToast('🧹 현재 PDF 페이지의 필기·그래프만 깨끗하게 비웠습니다!');
        return;
      }

      // 2) 다중 슬라이드 묶음(1, 2, 3...) 작업 중인 경우: 다른 슬라이드는 그대로 두고 현재 보고 있는 캔버스 내용만 백지로 비움!
      if (this.isLessonPlaylistActive && Array.isArray(this.lessonPlaylistSlides) && this.lessonPlaylistSlides.length >= 1) {
        if (!this.hasAnyWorkspaceContent()) {
          this.showToast('ℹ️ 이미 현재 캔버스가 깨끗한 상태입니다.');
          return;
        }
        if (!this.isHistoryProcessing) {
          const fullSnap = this._captureFullWorkspaceSnapshot();
          this.undoStack.push({ type: 'workspace_snapshot', snapshot: fullSnap });
          if (this.undoStack.length > this.maxHistory) this.undoStack.shift();
          this.redoStack = [];
          this.updateUndoRedoUI();
        }
        if (typeof this._archiveCurrentWorkspaceBeforeInPlaceClear === 'function') {
          this._archiveCurrentWorkspaceBeforeInPlaceClear();
        }
        this.resetBoardAndProblemCardsForNext();
        const curNum = (this.lessonPlaylistIndex || 0) + 1;
        this.saveCurrentSlideIntoPlaylist();
        if ((this.isAudioRecording || this.isLiveBroadcasting) && typeof this._recordAudioWorkspaceStateIfNeeded === 'function') {
          this._recordAudioWorkspaceStateIfNeeded(true);
        }
        this.syncLessonPlaylistNavBarUI();
        this.showToast(`🧹 [${curNum}번 캔버스] 내용만 깨끗하게 비웠습니다!`);
        return;
      }

      // 3) 단독 1페이지 작업 중인 경우: 기존 전체 초기화(resetNewCanvas) 실행
      this.resetNewCanvas();
    }

    clearAllSlidesAndReset() {
      if (this.isAudioRecording) {
        if (typeof this.showImportantAlertModal === 'function') {
          this.showImportantAlertModal({
            title: '녹화 중 전체 삭제 불가',
            descHtml: '녹화가 진행 중일 때는 전체 캔버스를 삭제할 수 없습니다.<br>먼저 녹화를 종료한 뒤 삭제해 주세요.',
            isDanger: false
          });
        } else {
          this.showToast('⚠️ 녹화 중에는 전체 캔버스를 삭제할 수 없습니다. 녹화를 종료한 뒤 진행해 주세요.');
        }
        return;
      }
      this._isSlideSelectDeleteMode = false;
      this._selectedSlideDeleteIndices = new Set();
      if (typeof this.closeSlideOverviewModal === 'function') {
        this.closeSlideOverviewModal();
      }
      if (typeof this._clearSlideOverviewThumbCache === 'function') {
        this._clearSlideOverviewThumbCache();
      }
      this.resetNewCanvas();
      this.showToast('🗑️ 모든 캔버스를 비우고 깨끗한 초기 상태로 돌아왔습니다!');
    }

    handleSmartAddSlideFromTopBar(e) {
      if (e && e.stopPropagation) e.stopPropagation();
      this._isSlideGridOpen = false;
      this._isSlideSelectDeleteMode = false;
      this._selectedSlideDeleteIndices = new Set();

      const hasOpenPdf = Boolean(
        this.pdfDoc ||
        (this._cachedPdfBytes && this._cachedPdfBytes.byteLength > 0) ||
        this.lessonTeachingMode === 'crop' ||
        this.lessonTeachingMode === 'page' ||
        this.pdfPageBoardData
      );
      if (hasOpenPdf) {
        this._isAddSlideMenuOpen = !this._isAddSlideMenuOpen;
        this.syncLessonPlaylistNavBarUI();
        return;
      }

      this._isAddSlideMenuOpen = false;
      this.handleNewCanvasButtonClick();
    }

    toggleSlideGridPopover(forceOpen) {
      this._isAddSlideMenuOpen = false;
      if (forceOpen === false) {
        this._isSlideGridOpen = false;
        this._isSlideSelectDeleteMode = false;
        this._selectedSlideDeleteIndices = new Set();
        if (typeof this.closeSlideOverviewModal === 'function' && this.isSlideOverviewModalOpen()) {
          this.closeSlideOverviewModal();
        }
        this.syncPdfBoardNavBarUI();
        this.syncLessonPlaylistNavBarUI();
        return;
      }
      // 실시간 녹화 중이거나 영상 재생 중에는 칠판을 가리지 않고 리플레이와 연동되는 경량 미니 팝오버 유지
      if (this.isAudioRecording || this._isAudioReplayActive || this.isStudentAudioVideoOnlyMode) {
        this._isSlideGridOpen = typeof forceOpen === 'boolean' ? forceOpen : !this._isSlideGridOpen;
        this._isSlideSelectDeleteMode = false;
        this._selectedSlideDeleteIndices = new Set();
        this.syncPdfBoardNavBarUI();
        this.syncLessonPlaylistNavBarUI();
        return;
      }
      this._isSlideGridOpen = false;
      this._isSlideSelectDeleteMode = false;
      this._selectedSlideDeleteIndices = new Set();
      this.syncPdfBoardNavBarUI();
      this.syncLessonPlaylistNavBarUI();
      if (this.isSlideOverviewModalOpen()) {
        this.closeSlideOverviewModal();
      } else {
        this.openSlideOverviewModal('workspace');
      }
    }

    // =========================================================================
    // 🗂️ [본체 · 미리보기 · 스마트 뷰어 공용 넓직한 캔버스 전체 보기 모달 엔진]
    //    - 0ms 즉시 오픈 + 168px 단일 미니 캔버스 기반 화면 노출분(12장) 지연 로더
    //    - PC 마우스(6px) & 아이패드 터치·펜(220ms 롱프레스) 이원화 드래그 순서 변경
    //    - 영역캡처 전용 다중 슬라이드 합치기(통PDF 차단) & 선택 삭제 (Ctrl+Z 완벽 복원)
    // =========================================================================
    isSlideOverviewModalOpen() {
      if (typeof document === 'undefined') return false;
      const modal = document.getElementById('modalSlideOverview');
      return Boolean(modal && modal.classList.contains('show'));
    }

    _clearSlideOverviewThumbCache() {
      this._cancelSlideOverviewThumbLoader();
      if (this._slideOverviewThumbBlobMap instanceof Map) {
        for (const url of this._slideOverviewThumbBlobMap.values()) {
          if (typeof url === 'string' && url.startsWith('blob:') && typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
            try { URL.revokeObjectURL(url); } catch (_) { }
          }
        }
        this._slideOverviewThumbBlobMap.clear();
      }
    }

    _putSlideOverviewThumbBlob(cacheKey, blobUrl) {
      if (!cacheKey || !blobUrl) return;
      if (!(this._slideOverviewThumbBlobMap instanceof Map)) {
        this._slideOverviewThumbBlobMap = new Map();
      }
      if (this._slideOverviewThumbBlobMap.has(cacheKey)) {
        const prev = this._slideOverviewThumbBlobMap.get(cacheKey);
        if (prev && prev !== blobUrl && prev.startsWith('blob:') && typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
          try { URL.revokeObjectURL(prev); } catch (_) { }
        }
        this._slideOverviewThumbBlobMap.delete(cacheKey);
      }
      this._slideOverviewThumbBlobMap.set(cacheKey, blobUrl);
      while (this._slideOverviewThumbBlobMap.size > 60) {
        const oldestKey = this._slideOverviewThumbBlobMap.keys().next().value;
        const oldestUrl = this._slideOverviewThumbBlobMap.get(oldestKey);
        this._slideOverviewThumbBlobMap.delete(oldestKey);
        if (typeof oldestUrl === 'string' && oldestUrl.startsWith('blob:') && typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
          try { URL.revokeObjectURL(oldestUrl); } catch (_) { }
        }
      }
    }

    _cancelSlideOverviewThumbLoader() {
      this._slideOvSessionToken = (this._slideOvSessionToken || 0) + 1;
      if (this._slideOvObserver) {
        try { this._slideOvObserver.disconnect(); } catch (_) { }
        this._slideOvObserver = null;
      }
      this._slideOvThumbQueue = [];
      this._slideOvThumbQueuedKeys = new Set();
      if (this._slideOvActiveRenderTask && typeof this._slideOvActiveRenderTask.cancel === 'function') {
        try { this._slideOvActiveRenderTask.cancel(); } catch (_) { }
      }
      this._slideOvActiveRenderTask = null;
      this._slideOvThumbWorkerRunning = false;
    }

    _stopSlideOverviewScrollInertia() {
      const wasFast = Math.abs(this._slideOvScrollInertiaVel || 0) > 2.2;
      if (this._slideOvScrollInertiaRaf) {
        cancelAnimationFrame(this._slideOvScrollInertiaRaf);
        this._slideOvScrollInertiaRaf = null;
      }
      this._slideOvScrollInertiaVel = 0;
      return wasFast;
    }

    _startSlideOverviewScrollInertia(bodyEl, initialStepPx) {
      this._stopSlideOverviewScrollInertia();
      if (!bodyEl || !Number.isFinite(initialStepPx) || Math.abs(initialStepPx) < 0.6) return;
      let vel = Math.max(-52, Math.min(52, initialStepPx));
      this._slideOvScrollInertiaVel = vel;
      const tick = () => {
        if (!this.isSlideOverviewModalOpen() || !bodyEl.isConnected) {
          this._stopSlideOverviewScrollInertia();
          return;
        }
        const prev = bodyEl.scrollTop;
        bodyEl.scrollTop = prev + vel;
        const moved = bodyEl.scrollTop - prev;
        vel *= 0.93;
        this._slideOvScrollInertiaVel = vel;
        if (Math.abs(moved) < 0.2 || Math.abs(vel) < 0.45) {
          this._stopSlideOverviewScrollInertia();
          return;
        }
        this._slideOvScrollInertiaRaf = requestAnimationFrame(tick);
      };
      this._slideOvScrollInertiaRaf = requestAnimationFrame(tick);
    }

    _cancelSlideOverviewActiveDrag() {
      this._stopSlideOverviewScrollInertia();
      const st = this._slideOvDragState;
      if (!st) return;
      if (typeof st.cleanupListeners === 'function') {
        try { st.cleanupListeners(); } catch (_) { }
        st.cleanupListeners = null;
      }
      if (st.longPressTimer) {
        clearTimeout(st.longPressTimer);
        st.longPressTimer = null;
      }
      if (st.penCancelGraceTimer) {
        clearTimeout(st.penCancelGraceTimer);
        st.penCancelGraceTimer = null;
      }
      if (st.autoScrollRaf) {
        cancelAnimationFrame(st.autoScrollRaf);
        st.autoScrollRaf = null;
      }
      if (st.sourceCardEl && st.pointerId !== undefined && typeof st.sourceCardEl.releasePointerCapture === 'function') {
        try {
          if (st.sourceCardEl.hasPointerCapture && st.sourceCardEl.hasPointerCapture(st.pointerId)) {
            st.sourceCardEl.releasePointerCapture(st.pointerId);
          }
        } catch (_) { }
      }
      if (st.ghostEl && st.ghostEl.parentNode) {
        st.ghostEl.parentNode.removeChild(st.ghostEl);
      }
      if (st.dropSlotEl && st.dropSlotEl.parentNode) {
        st.dropSlotEl.parentNode.removeChild(st.dropSlotEl);
      }
      if (st.sourceCardEl) {
        st.sourceCardEl.classList.remove('is-reorder-source');
      }
      const gridEl = (typeof document !== 'undefined') ? document.getElementById('slideOverviewGrid') : null;
      if (gridEl) {
        gridEl.classList.remove('is-reordering');
        gridEl.querySelectorAll('.slide-overview-card[data-slide-idx]').forEach((el) => {
          el.classList.remove('drop-target-before', 'drop-target-after', 'is-reorder-source');
          el.style.transform = '';
          const origIdx = parseInt(el.dataset.slideIdx || '-1', 10);
          if (origIdx >= 0) {
            const numBadge = el.querySelector('.slide-ov-num-badge');
            if (numBadge) numBadge.textContent = String(origIdx + 1);
          }
        });
      }
      this._slideOvDragState = null;
    }

    _initSlideOverviewModalBindings() {
      if (this._slideOverviewBindingsInited || typeof document === 'undefined') return;
      this._slideOverviewBindingsInited = true;

      const modal = document.getElementById('modalSlideOverview');
      const btnClose = document.getElementById('btnCloseSlideOverview');
      const btnToggleSelect = document.getElementById('btnSlideOverviewToggleSelect');
      const btnMergeSelected = document.getElementById('btnSlideOverviewMergeSelected');
      const btnDeleteSelected = document.getElementById('btnSlideOverviewDeleteSelected');
      const btnClearAll = document.getElementById('btnSlideOverviewClearAll');

      if (btnClose) {
        btnClose.onclick = (e) => {
          e.stopPropagation();
          this.closeSlideOverviewModal();
        };
      }
      if (modal) {
        modal.addEventListener('pointerdown', (e) => {
          if (e.target === modal && !this._slideOvDragState) {
            this.closeSlideOverviewModal();
          }
        });
        modal.addEventListener('wheel', (e) => {
          e.stopPropagation();
          const bodyEl = document.getElementById('slideOverviewBody');
          if (!bodyEl || !bodyEl.contains(e.target)) {
            if (e.cancelable) e.preventDefault();
          }
        }, { passive: false });
      }
      if (btnToggleSelect) {
        btnToggleSelect.onclick = (e) => {
          e.stopPropagation();
          this._cancelSlideOverviewActiveDrag();
          this._isSlideOvSelectMode = !this._isSlideOvSelectMode;
          this._slideOvSelectedSet = new Set();
          this._renderSlideOverviewModalContent();
        };
      }
      if (btnMergeSelected) {
        btnMergeSelected.onclick = (e) => {
          e.stopPropagation();
          this.mergeSelectedProblemSlides();
        };
      }
      if (btnDeleteSelected) {
        btnDeleteSelected.onclick = (e) => {
          e.stopPropagation();
          this.deleteSelectedOverviewSlides();
        };
      }
      if (btnClearAll) {
        btnClearAll.onclick = (e) => {
          e.stopPropagation();
          this.closeSlideOverviewModal();
          this.clearAllSlidesAndReset();
        };
      }

      window.addEventListener('keydown', (e) => {
        if (!this.isSlideOverviewModalOpen()) return;
        const mTossTop = document.getElementById('modalTossPaymentResult');
        if (document.getElementById('modalCloudDupResolve') || document.getElementById('modalAutoBackupRestore') || (mTossTop && mTossTop.classList.contains('show'))) return;
        const activeTag = (document.activeElement && document.activeElement.tagName) || '';
        const isInput = activeTag === 'INPUT' || activeTag === 'TEXTAREA' || Boolean(document.activeElement && document.activeElement.isContentEditable);
        if (isInput) return;

        if (e.key === 'Escape') {
          e.preventDefault();
          e.stopImmediatePropagation();
          if (this._slideOvDragState && this._slideOvDragState.dragging) {
            this._cancelSlideOverviewActiveDrag();
            return;
          }
          if (this._isSlideOvSelectMode) {
            this._isSlideOvSelectMode = false;
            this._slideOvSelectedSet = new Set();
            this._renderSlideOverviewModalContent();
            return;
          }
          this.closeSlideOverviewModal();
          return;
        }

        // 본체 편집 모드에서 모달이 열린 상태에서도 Ctrl+Z / Ctrl+Y 즉시 지원
        if (this._slideOvMode === 'workspace' && (e.ctrlKey || e.metaKey) && !e.altKey) {
          const k = String(e.key || '').toLowerCase();
          if (k === 'z' && !e.shiftKey) {
            e.preventDefault();
            e.stopImmediatePropagation();
            if (typeof this.undo === 'function') {
              this.undo();
              if (!this.isAudioRecording && !this._isAudioReplayActive && !this.isStudentAudioVideoOnlyMode && this.isLessonPlaylistActive && Array.isArray(this.lessonPlaylistSlides) && this.lessonPlaylistSlides.length > 0) {
                this.saveCurrentSlideIntoPlaylist();
              }
              this._renderSlideOverviewModalContent();
            }
            return;
          }
          if (k === 'y' || (k === 'z' && e.shiftKey)) {
            e.preventDefault();
            e.stopImmediatePropagation();
            if (typeof this.redo === 'function') {
              this.redo();
              if (!this.isAudioRecording && !this._isAudioReplayActive && !this.isStudentAudioVideoOnlyMode && this.isLessonPlaylistActive && Array.isArray(this.lessonPlaylistSlides) && this.lessonPlaylistSlides.length > 0) {
                this.saveCurrentSlideIntoPlaylist();
              }
              this._renderSlideOverviewModalContent();
            }
            return;
          }
        }
      }, true);
    }

    openSlideOverviewModal(mode = 'workspace') {
      this._initSlideOverviewModalBindings();
      const modal = document.getElementById('modalSlideOverview');
      if (!modal) return;

      this._cancelSlideOverviewActiveDrag();
      this._cancelSlideOverviewThumbLoader();

      const resolvedMode = (mode === 'viewer' || this._isSmartNoteViewerOverlayOpen()) ? 'viewer' : 'workspace';
      this._slideOvMode = resolvedMode;
      this._isSlideOvSelectMode = false;
      this._slideOvSelectedSet = new Set();

      if (resolvedMode === 'workspace' && !this.isAudioRecording && !this._isAudioReplayActive && !this.isStudentAudioVideoOnlyMode) {
        if (this.isLessonPlaylistActive && Array.isArray(this.lessonPlaylistSlides) && this.lessonPlaylistSlides.length > 0) {
          this.saveCurrentSlideIntoPlaylist();
        }
      }

      modal.classList.add('show');
      this._renderSlideOverviewModalContent();

      requestAnimationFrame(() => {
        const bodyEl = document.getElementById('slideOverviewBody');
        if (!bodyEl) return;
        const curCard = bodyEl.querySelector('.slide-overview-card.is-current');
        if (curCard && typeof curCard.scrollIntoView === 'function') {
          curCard.scrollIntoView({ block: 'nearest' });
        }
      });
    }

    closeSlideOverviewModal() {
      this._cancelSlideOverviewActiveDrag();
      this._cancelSlideOverviewThumbLoader();
      if (this._slideOvMiniCanvas && (this._slideOvMiniCanvas.width > 1 || this._slideOvMiniCanvas.height > 1)) {
        try {
          this._slideOvMiniCanvas.width = 1;
          this._slideOvMiniCanvas.height = 1;
        } catch (_) { }
      }
      this._isSlideOvSelectMode = false;
      this._slideOvSelectedSet = new Set();
      const modal = (typeof document !== 'undefined') ? document.getElementById('modalSlideOverview') : null;
      if (modal) {
        modal.classList.remove('show');
      }
      if (this._slideOvMode === 'viewer' && typeof this._refreshSmartViewerAutoHideIfVisible === 'function') {
        this._refreshSmartViewerAutoHideIfVisible(3000);
      }
    }

    _formatSlideOverviewDuration(durMs, isLazyStub = false) {
      const ms = Number(durMs) || 0;
      if (ms > 0) {
        const totalSec = Math.max(1, Math.round(ms / 1000));
        const mins = Math.floor(totalSec / 60);
        const secs = totalSec % 60;
        return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
      }
      return isLazyStub ? '영상' : '';
    }

    _parseSlideHistoryObjectSafe(slide) {
      if (!slide || !slide.historyJson) return null;
      if (typeof slide.historyJson === 'object') return slide.historyJson;
      if (typeof slide.historyJson === 'string') {
        try { return JSON.parse(slide.historyJson); } catch (_) { return null; }
      }
      return null;
    }

    _extractSlideOverviewVisualMeta(slide, idx) {
      const isTinyGif = (u) => !u || u === 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7' || u === '__SAME_AS_PDF_BOARD__';
      const isUsableAssetUrl = (u) => Boolean(
        !isTinyGif(u) && (!String(u).startsWith('blob:') || (typeof this._isLiveCropBlobUrl === 'function' && this._isLiveCropBlobUrl(u)))
      );
      let immediateUrl = '';
      let lazyJob = null;
      let problemCount = 0;

      const lookupCropCacheUrl = (ref) => {
        if (!ref || typeof this._getCropRefCacheKey !== 'function') return '';
        const ck = this._getCropRefCacheKey(ref);
        if (ck && this._cropBlobUrlCache && this._cropBlobUrlCache.has(ck)) {
          const hit = this._cropBlobUrlCache.get(ck);
          if (hit && hit.blobUrl && isUsableAssetUrl(hit.blobUrl)) return hit.blobUrl;
        }
        const ovKey = ck ? `crop|${ck}` : '';
        if (ovKey && this._slideOverviewThumbBlobMap instanceof Map && this._slideOverviewThumbBlobMap.has(ovKey)) {
          return this._slideOverviewThumbBlobMap.get(ovKey) || '';
        }
        return '';
      };

      const pc = slide && slide.primaryProblemCard;
      if (pc) {
        const pcRef = pc.pdfCropRef || (pc.problemCardData && pc.problemCardData.pdfCropRef) || null;
        const pcSrc = (isUsableAssetUrl(pc.imgSrc) ? pc.imgSrc : '')
          || (pc.problemCardData && isUsableAssetUrl(pc.problemCardData.imgUrl) ? pc.problemCardData.imgUrl : '')
          || lookupCropCacheUrl(pcRef);
        if (pcSrc || pcRef) problemCount++;
        if (pcSrc) {
          immediateUrl = pcSrc;
        } else if (pcRef && typeof this._normalizePdfCropRef === 'function') {
          const norm = this._normalizePdfCropRef(pcRef);
          if (norm) {
            const ck = `crop|${this._getCropRefCacheKey(norm)}`;
            lazyJob = { cacheKey: ck, kind: 'crop', docUid: norm.pdfDocUid, pageNum: norm.pageNum || 1, normCrop: norm.normCrop };
          }
        }
      }

      if (slide && Array.isArray(slide.extraProblems)) {
        for (let i = 0; i < slide.extraProblems.length; i++) {
          const ep = slide.extraProblems[i];
          if (!ep) continue;
          const epRef = ep.pdfCropRef || null;
          const epSrc = (isUsableAssetUrl(ep.dataUrl) ? ep.dataUrl : '') || lookupCropCacheUrl(epRef);
          if (epSrc || epRef) problemCount++;
          if (!immediateUrl && !lazyJob) {
            if (epSrc) {
              immediateUrl = epSrc;
            } else if (epRef && typeof this._normalizePdfCropRef === 'function') {
              const norm = this._normalizePdfCropRef(epRef);
              if (norm) {
                const ck = `crop|${this._getCropRefCacheKey(norm)}`;
                lazyJob = { cacheKey: ck, kind: 'crop', docUid: norm.pdfDocUid, pageNum: norm.pageNum || 1, normCrop: norm.normCrop };
              }
            }
          }
        }
      }

      const hObj = this._parseSlideHistoryObjectSafe(slide);
      const rawStrokes = (hObj && Array.isArray(hObj.inkStrokes)) ? hObj.inkStrokes : [];
      let userInkCount = 0;
      for (let i = 0; i < rawStrokes.length; i++) {
        const st = rawStrokes[i];
        if (!st) continue;
        if (st.isProblemStamp && st.graphStamp) {
          const gs = st.graphStamp;
          const gsRef = gs.pdfCropRef || null;
          const gsSrc = (isUsableAssetUrl(gs.dataUrl) ? gs.dataUrl : '') || lookupCropCacheUrl(gsRef);
          if (gsSrc || gsRef) problemCount++;
          if (!immediateUrl && !lazyJob) {
            if (gsSrc) {
              immediateUrl = gsSrc;
            } else if (gsRef && typeof this._normalizePdfCropRef === 'function') {
              const norm = this._normalizePdfCropRef(gsRef);
              if (norm) {
                const ck = `crop|${this._getCropRefCacheKey(norm)}`;
                lazyJob = { cacheKey: ck, kind: 'crop', docUid: norm.pdfDocUid, pageNum: norm.pageNum || 1, normCrop: norm.normCrop };
              }
            }
          }
        } else {
          userInkCount++;
        }
      }

      const pbd = slide && (slide.pdfPageBoardData || (slide.suspendedPdfBoardState && slide.suspendedPdfBoardState.pdfPageBoardData));
      const pdfPageNum = pbd ? (Number(pbd.pdfSourcePageNum || pbd.pageNum) || 1) : 0;
      if (pbd && !immediateUrl) {
        const docUid = pbd.pdfDocUid || ((this._slideOvMode === 'workspace' && this.pdfDoc && this.pdfDoc._graphlyDocUid) ? this.pdfDoc._graphlyDocUid : '');
        const pageKey = `page|${docUid || 'live'}|${pdfPageNum}`;
        if (isUsableAssetUrl(pbd.dataUrl)) {
          immediateUrl = pbd.dataUrl;
        } else if (pbd.canvas && !pbd.canvas._evicted && isUsableAssetUrl(pbd.canvas._cachedDataUrl)) {
          immediateUrl = pbd.canvas._cachedDataUrl;
        } else if (typeof this._getPdfPageCanvasFromCache === 'function') {
          const cachedCv = this._getPdfPageCanvasFromCache(pbd.pageNum, '', docUid, pdfPageNum);
          if (cachedCv && isUsableAssetUrl(cachedCv._cachedDataUrl)) {
            immediateUrl = cachedCv._cachedDataUrl;
          }
        }
        if (!immediateUrl && this._slideOverviewThumbBlobMap instanceof Map && this._slideOverviewThumbBlobMap.has(pageKey)) {
          immediateUrl = this._slideOverviewThumbBlobMap.get(pageKey) || '';
        }
        if (!immediateUrl && (docUid || (this._slideOvMode === 'workspace' && this.pdfDoc))) {
          lazyJob = { cacheKey: pageKey, kind: 'page', docUid, pageNum: pdfPageNum };
        }
      }

      if (!immediateUrl && slide && typeof slide.viewerSnapshotDataUrl === 'string' && isUsableAssetUrl(slide.viewerSnapshotDataUrl)) {
        if (slide.viewerSnapshotDataUrl.startsWith('data:image/') || slide.viewerSnapshotDataUrl.startsWith('blob:')) {
          immediateUrl = slide.viewerSnapshotDataUrl;
        }
      }

      const isPendingRefVisual = Boolean(!immediateUrl && !lazyJob && slide && slide._needsRefVisualHydration);
      if (isPendingRefVisual) {
        lazyJob = {
          cacheKey: `refhyd|${(this._viewerPkg && (this._viewerPkg._refRuntimeKey || this._viewerPkg.id)) || 'pl'}|${slide.slideUid || idx}`,
          kind: 'ref_hydrate',
          slideIdx: idx
        };
      }

      const aud = slide && slide.audioSyncData;
      const audioLabel = aud
        ? this._formatSlideOverviewDuration(aud.durationMs, Boolean(aud._isLazyAudioStub))
        : '';

      const hasGraph = Boolean(
        (hObj && Array.isArray(hObj.graphs) && hObj.graphs.length > 0) ||
        (slide && slide.coveredGraphStateBackup && Array.isArray(slide.coveredGraphStateBackup.graphs) && slide.coveredGraphStateBackup.graphs.length > 0) ||
        (slide && slide.primaryGraphCard) ||
        (slide && Array.isArray(slide.extraGraphs) && slide.extraGraphs.length > 0)
      );
      const hasCardInk = Boolean(
        (pc && Array.isArray(pc.problemInkStrokes) && pc.problemInkStrokes.length > 0) ||
        (slide && Array.isArray(slide.extraProblems) && slide.extraProblems.some(ep => ep && Array.isArray(ep.cardInkStrokes) && ep.cardInkStrokes.length > 0))
      );

      let caption = `${idx + 1}번 캔버스`;
      if (slide && slide._hasRefSourceTitle && typeof slide.slideTitle === 'string' && slide.slideTitle.trim()) {
        caption = slide.slideTitle.trim();
      } else if (pbd) {
        caption = `PDF p.${pdfPageNum}`;
      } else if (pc && typeof pc.problemCardData === 'object' && pc.problemCardData && typeof pc.problemCardData.pageNum === 'number') {
        caption = `문제 (p.${pc.problemCardData.pageNum})`;
      } else if (slide && typeof slide.slideTitle === 'string' && slide.slideTitle.trim() && !/^\d+$/.test(slide.slideTitle.trim())) {
        caption = slide.slideTitle.trim();
      } else if (problemCount > 0) {
        caption = problemCount > 1 ? `캡처 문제 (${problemCount}개)` : '캡처 문제';
      } else if (hasGraph) {
        caption = '그래프 캔버스';
      } else {
        caption = '빈 캔버스';
      }

      const isDarkSlide = Boolean(
        !isPendingRefVisual &&
        !pbd &&
        problemCount === 0 &&
        slide &&
        typeof slide.themeKey === 'string' &&
        slide.themeKey !== 'white_paper' &&
        !slide.isMonochromeMode
      );

      return {
        immediateUrl,
        lazyJob,
        problemCount,
        pbd: Boolean(pbd),
        pdfPageNum,
        audioLabel,
        hasInkOrGraph: Boolean(userInkCount > 0 || hasCardInk || hasGraph),
        hasGraph,
        caption,
        isDarkSlide,
        isPendingRefVisual
      };
    }

    _enqueueSlideOverviewThumbJob(job, imgMountEl) {
      if (!job || !job.cacheKey || !imgMountEl) return;
      if (this._slideOverviewThumbBlobMap instanceof Map && this._slideOverviewThumbBlobMap.has(job.cacheKey)) {
        const hitUrl = this._slideOverviewThumbBlobMap.get(job.cacheKey);
        if (hitUrl) {
          this._mountThumbUrlIntoStage(imgMountEl, hitUrl);
          return;
        }
      }
      if (!Array.isArray(this._slideOvThumbQueue)) this._slideOvThumbQueue = [];
      if (!(this._slideOvThumbQueuedKeys instanceof Set)) this._slideOvThumbQueuedKeys = new Set();

      const existing = this._slideOvThumbQueue.find(item => item.cacheKey === job.cacheKey);
      if (existing) {
        if (!existing.mounts.includes(imgMountEl)) existing.mounts.push(imgMountEl);
        // 방금 화면에 들어온 카드를 큐 최상단으로 승격 (사용자가 스크롤 멈춘 화면 12장 최우선 렌더링!)
        const exIdx = this._slideOvThumbQueue.indexOf(existing);
        if (exIdx > 0) {
          this._slideOvThumbQueue.splice(exIdx, 1);
          this._slideOvThumbQueue.unshift(existing);
        }
      } else {
        this._slideOvThumbQueuedKeys.add(job.cacheKey);
        this._slideOvThumbQueue.unshift({ ...job, mounts: [imgMountEl] });
      }
      this._drainSlideOverviewThumbQueue(this._slideOvSessionToken || 0);
    }

    _mountThumbUrlIntoStage(stageEl, url) {
      if (!stageEl || !url || !stageEl.isConnected) return;
      stageEl.querySelectorAll('.slide-ov-placeholder, .slide-ov-thumb-img').forEach((el) => {
        if (el.parentNode) el.parentNode.removeChild(el);
      });
      stageEl.classList.remove('is-dark-canvas');
      const img = document.createElement('img');
      img.className = 'slide-ov-thumb-img';
      img.alt = '';
      img.decoding = 'async';
      img.draggable = false;
      img.src = url;
      stageEl.insertBefore(img, stageEl.firstChild);
    }

    async _drainSlideOverviewThumbQueue(token) {
      if (this._slideOvThumbWorkerRunning) return;
      this._slideOvThumbWorkerRunning = true;
      try {
        while (
          this.isSlideOverviewModalOpen() &&
          (this._slideOvSessionToken || 0) === token &&
          Array.isArray(this._slideOvThumbQueue) &&
          this._slideOvThumbQueue.length > 0
        ) {
          const task = this._slideOvThumbQueue.shift();
          if (!task) continue;
          if (this._slideOvThumbQueuedKeys) this._slideOvThumbQueuedKeys.delete(task.cacheKey);

          const liveMounts = (task.mounts || []).filter(el => el && el.isConnected);
          if (liveMounts.length === 0) continue;

          if (this._slideOverviewThumbBlobMap instanceof Map && this._slideOverviewThumbBlobMap.has(task.cacheKey)) {
            const cached = this._slideOverviewThumbBlobMap.get(task.cacheKey);
            if (cached) liveMounts.forEach(m => this._mountThumbUrlIntoStage(m, cached));
            continue;
          }

          if (task.kind === 'ref_hydrate') {
            const ovSlides = (this._slideOvMode === 'viewer' && this._viewerPkg && Array.isArray(this._viewerPkg.playlistSlides))
              ? this._viewerPkg.playlistSlides
              : null;
            const targetSl = ovSlides ? ovSlides[task.slideIdx] : null;
            if (targetSl && targetSl._needsRefVisualHydration && this._viewerPkg) {
              await this._ensurePlaylistSlideVisualHydrated(this._viewerPkg, targetSl);
            }
            if (!this.isSlideOverviewModalOpen() || (this._slideOvSessionToken || 0) !== token) break;
            const postSl = ovSlides ? ovSlides[task.slideIdx] : targetSl;
            if (postSl) {
              const postMeta = this._extractSlideOverviewVisualMeta(postSl, task.slideIdx);
              if (postMeta.immediateUrl) {
                liveMounts.forEach(m => this._mountThumbUrlIntoStage(m, postMeta.immediateUrl));
              } else if (postMeta.lazyJob && postMeta.lazyJob.kind !== 'ref_hydrate') {
                liveMounts.forEach(m => this._enqueueSlideOverviewThumbJob(postMeta.lazyJob, m));
              } else {
                const fallbackTxt = postMeta.pbd
                  ? `p.${postMeta.pdfPageNum}`
                  : (postMeta.hasGraph ? '그래프 캔버스' : (postMeta.problemCount > 0 ? '문제 이미지' : '판서 노트'));
                liveMounts.forEach((m) => {
                  m.classList.toggle('is-dark-canvas', Boolean(postMeta.isDarkSlide));
                  const sp = m.querySelector('.slide-ov-placeholder span');
                  if (sp) sp.textContent = fallbackTxt;
                });
              }
            }
            continue;
          }

          let pdfDoc = null;
          if (task.docUid && typeof this._getOrWaitLivePdfDocForUid === 'function') {
            pdfDoc = await this._getOrWaitLivePdfDocForUid(task.docUid);
          }
          if (!pdfDoc && this.pdfDoc && (!task.docUid || this.pdfDoc._graphlyDocUid === task.docUid)) {
            pdfDoc = this.pdfDoc;
          }
          if (!pdfDoc || !this.isSlideOverviewModalOpen() || (this._slideOvSessionToken || 0) !== token) {
            continue;
          }

          const totalP = pdfDoc.numPages || 1;
          const safePage = Math.max(1, Math.min(totalP, Number(task.pageNum) || 1));
          let page = null;
          try {
            page = await pdfDoc.getPage(safePage);
            if (!this.isSlideOverviewModalOpen() || (this._slideOvSessionToken || 0) !== token) break;

            const baseVp = page.getViewport({ scale: 1.0 });
            if (!this._slideOvMiniCanvas) {
              this._slideOvMiniCanvas = document.createElement('canvas');
            }
            const cv = this._slideOvMiniCanvas;
            let renderVp = null;

            if (task.kind === 'crop' && task.normCrop) {
              const nc = task.normCrop;
              const nx = Math.max(0, Math.min(0.98, Number(nc.nx) || 0));
              const ny = Math.max(0, Math.min(0.98, Number(nc.ny) || 0));
              const nw = Math.max(0.02, Math.min(1 - nx, Number(nc.nw) || 1));
              const nh = Math.max(0.02, Math.min(1 - ny, Number(nc.nh) || 1));
              const targetW = 176;
              const scale = Math.max(0.25, Math.min(2.2, targetW / Math.max(8, baseVp.width * nw)));
              cv.width = Math.max(16, Math.min(260, Math.round(baseVp.width * nw * scale)));
              cv.height = Math.max(16, Math.min(260, Math.round(baseVp.height * nh * scale)));
              renderVp = page.getViewport({
                scale,
                offsetX: -baseVp.width * scale * nx,
                offsetY: -baseVp.height * scale * ny
              });
            } else {
              const targetW = 168;
              const scale = Math.max(0.14, Math.min(0.65, targetW / Math.max(1, baseVp.width)));
              renderVp = page.getViewport({ scale });
              cv.width = Math.max(16, Math.round(renderVp.width));
              cv.height = Math.max(16, Math.round(renderVp.height));
            }

            const ctx = cv.getContext('2d', { alpha: false }) || cv.getContext('2d');
            if (!ctx) continue;
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, cv.width, cv.height);

            const renderJob = page.render({ canvasContext: ctx, viewport: renderVp });
            this._slideOvActiveRenderTask = renderJob;
            await renderJob.promise;
            this._slideOvActiveRenderTask = null;

            if (!this.isSlideOverviewModalOpen() || (this._slideOvSessionToken || 0) !== token) break;

            let outUrl = '';
            if (typeof cv.toBlob === 'function' && typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
              const mime = (typeof this._canEncodeCanvasWebP === 'function' && this._canEncodeCanvasWebP()) ? 'image/webp' : 'image/jpeg';
              const blob = await new Promise(res => cv.toBlob(b => res(b || null), mime, 0.75));
              if (blob) outUrl = URL.createObjectURL(blob);
            }
            if (!outUrl) {
              outUrl = cv.toDataURL('image/jpeg', 0.75);
            }
            if (outUrl) {
              this._putSlideOverviewThumbBlob(task.cacheKey, outUrl);
              liveMounts.forEach(m => this._mountThumbUrlIntoStage(m, outUrl));
            }
          } catch (_) {
            this._slideOvActiveRenderTask = null;
          } finally {
            this._slideOvActiveRenderTask = null;
            if (page && typeof page.cleanup === 'function') {
              const effDocUid = task.docUid || (pdfDoc && pdfDoc._graphlyDocUid) || '';
              const hasPendingSamePageThumb = Boolean(
                Array.isArray(this._slideOvThumbQueue) &&
                this._slideOvThumbQueue.some((q) => q && (q.docUid || '') === (task.docUid || '') && (Number(q.pageNum) || 1) === safePage)
              );
              if (
                !hasPendingSamePageThumb &&
                typeof this._canSafelyCleanupPdfPage === 'function' &&
                this._canSafelyCleanupPdfPage(effDocUid, safePage)
              ) {
                try { page.cleanup(); } catch (_) { }
              }
            }
          }

          await new Promise(r => setTimeout(r, 0));
        }
      } finally {
        this._slideOvActiveRenderTask = null;
        this._slideOvThumbWorkerRunning = false;
      }
    }

    _renderSlideOverviewModalContent() {
      if (!this.isSlideOverviewModalOpen() || typeof document === 'undefined') return;
      this._cancelSlideOverviewThumbLoader();
      const token = this._slideOvSessionToken || 0;

      const isViewer = (this._slideOvMode === 'viewer');
      let slides = [];
      let curIdx = 0;

      if (isViewer) {
        slides = (this._viewerPkg && Array.isArray(this._viewerPkg.playlistSlides))
          ? this._viewerPkg.playlistSlides
          : [];
        curIdx = Math.max(0, Math.min(Math.max(0, slides.length - 1), Number(this._viewerSlideIdx) || 0));
      } else {
        const hasPlaylist = Boolean(this.isLessonPlaylistActive && Array.isArray(this.lessonPlaylistSlides) && this.lessonPlaylistSlides.length > 0);
        if (hasPlaylist) {
          slides = this.lessonPlaylistSlides;
          curIdx = Math.max(0, Math.min(slides.length - 1, Number(this.lessonPlaylistIndex) || 0));
        } else {
          slides = [this.serializeFullSlideState('1')];
          curIdx = 0;
        }
      }

      // 스마트 뷰어 내장 PDF 바이트가 아직 언팩되지 않은 경우 1회 준비
      if (slides.length > 0 && typeof this._extractAndQueueEmbeddedPdfFromSlidesSync === 'function') {
        this._extractAndQueueEmbeddedPdfFromSlidesSync(slides);
      }

      const total = slides.length;
      const isSelectMode = Boolean(!isViewer && this._isSlideOvSelectMode);
      if (!(this._slideOvSelectedSet instanceof Set)) this._slideOvSelectedSet = new Set();
      const selectedSet = this._slideOvSelectedSet;
      for (const sIdx of Array.from(selectedSet)) {
        if (sIdx < 0 || sIdx >= total) selectedSet.delete(sIdx);
      }
      const selCount = selectedSet.size;

      const isPurePageMode = Boolean(
        !isViewer &&
        total > 0 &&
        slides.every(s => this._slideUsesPdfPageBoardMode(s))
      );

      const lblTitle = document.getElementById('lblSlideOverviewTitle');
      const badgeCount = document.getElementById('badgeSlideOverviewCount');
      const lblHint = document.getElementById('lblSlideOverviewSubHint');
      const editWrap = document.getElementById('slideOverviewEditActions');
      const btnToggleSelect = document.getElementById('btnSlideOverviewToggleSelect');
      const btnMerge = document.getElementById('btnSlideOverviewMergeSelected');
      const btnDelete = document.getElementById('btnSlideOverviewDeleteSelected');
      const btnClearAll = document.getElementById('btnSlideOverviewClearAll');
      const bodyEl = document.getElementById('slideOverviewBody');
      const gridEl = document.getElementById('slideOverviewGrid');

      if (lblTitle) {
        lblTitle.textContent = isViewer
          ? '페이지 목록'
          : (isSelectMode
            ? (selCount > 0 ? `${selCount}개 선택됨` : '캔버스 선택')
            : '캔버스 목록');
      }
      if (badgeCount) {
        badgeCount.textContent = `${curIdx + 1} / ${total}`;
      }
      if (lblHint) {
        if (isViewer) {
          lblHint.textContent = '문항을 클릭하면 바로 이동합니다';
        } else if (isSelectMode) {
          lblHint.textContent = isPurePageMode
            ? '삭제할 캔버스를 선택하세요'
            : '여러 캔버스를 선택해 한 화면으로 합치거나 삭제할 수 있습니다';
        } else {
          lblHint.textContent = total >= 2
            ? '클릭하여 이동 · 드래그하여 순서 변경'
            : '클릭하여 이동';
        }
      }

      if (editWrap) {
        editWrap.style.display = isViewer ? 'none' : 'inline-flex';
      }
      if (!isViewer) {
        if (btnToggleSelect) {
          btnToggleSelect.style.display = total >= 1 ? 'inline-flex' : 'none';
          btnToggleSelect.textContent = isSelectMode ? '취소' : '선택';
          btnToggleSelect.classList.toggle('is-active', isSelectMode);
        }
        if (btnMerge) {
          // 통 PDF 모드에서는 합치기 원천 비노출, 영역캡처 모드 선택 시에만 노출
          const showMerge = Boolean(isSelectMode && !isPurePageMode && total >= 2);
          btnMerge.style.display = showMerge ? 'inline-flex' : 'none';
          btnMerge.disabled = (selCount < 2);
          btnMerge.textContent = selCount >= 2 ? `합치기 (${selCount})` : '합치기';
        }
        if (btnDelete) {
          btnDelete.style.display = isSelectMode ? 'inline-flex' : 'none';
          btnDelete.disabled = (selCount === 0);
          btnDelete.textContent = selCount > 0 ? `삭제 (${selCount})` : '삭제';
        }
        if (btnClearAll) {
          btnClearAll.style.display = isSelectMode ? 'none' : 'inline-flex';
        }
      }

      if (!gridEl) return;
      gridEl.innerHTML = '';

      if (typeof IntersectionObserver === 'function' && bodyEl) {
        this._slideOvObserver = new IntersectionObserver((entries) => {
          if (!this.isSlideOverviewModalOpen() || (this._slideOvSessionToken || 0) !== token) return;
          for (let i = 0; i < entries.length; i++) {
            const ent = entries[i];
            if (!ent.isIntersecting) continue;
            const stageEl = ent.target;
            if (this._slideOvObserver) this._slideOvObserver.unobserve(stageEl);
            if (stageEl && stageEl._lazyThumbJob) {
              this._enqueueSlideOverviewThumbJob(stageEl._lazyThumbJob, stageEl);
            }
          }
        }, { root: bodyEl, rootMargin: '160px 0px' });
      }

      const canDragReorder = Boolean(!isViewer && !isSelectMode && total >= 2 && !this.isAudioRecording);

      slides.forEach((sl, idx) => {
        const meta = this._extractSlideOverviewVisualMeta(sl, idx);
        const isCurrent = (idx === curIdx);
        const isSelected = Boolean(isSelectMode && selectedSet.has(idx));

        const card = document.createElement('div');
        card.className = 'slide-overview-card'
          + (isCurrent ? ' is-current' : '')
          + (isSelected ? ' is-selected' : '');
        card.dataset.slideIdx = String(idx);
        card.setAttribute('role', 'button');

        const stage = document.createElement('div');
        stage.className = 'slide-ov-thumb-stage' + (meta.isDarkSlide ? ' is-dark-canvas' : '');

        if (meta.immediateUrl) {
          const img = document.createElement('img');
          img.className = 'slide-ov-thumb-img';
          img.alt = meta.caption;
          img.decoding = 'async';
          img.draggable = false;
          img.src = meta.immediateUrl;
          stage.appendChild(img);
        } else {
          const ph = document.createElement('div');
          ph.className = 'slide-ov-placeholder';
          if (meta.pbd) {
            const pSpan = document.createElement('span');
            pSpan.className = 'slide-ov-placeholder-page';
            pSpan.textContent = `p.${meta.pdfPageNum}`;
            const subSpan = document.createElement('span');
            subSpan.textContent = 'PDF 페이지';
            ph.appendChild(pSpan);
            ph.appendChild(subSpan);
          } else {
            const labelSpan = document.createElement('span');
            labelSpan.textContent = meta.isPendingRefVisual
              ? '불러오는 중…'
              : (meta.hasGraph ? '그래프 캔버스' : (meta.problemCount > 0 ? '문제 이미지' : '빈 캔버스'));
            ph.appendChild(labelSpan);
          }
          stage.appendChild(ph);

          if (meta.lazyJob) {
            stage._lazyThumbJob = meta.lazyJob;
            if (this._slideOvObserver) {
              this._slideOvObserver.observe(stage);
            } else {
              this._enqueueSlideOverviewThumbJob(meta.lazyJob, stage);
            }
          }
        }

        const numBadge = document.createElement('span');
        numBadge.className = 'slide-ov-num-badge';
        numBadge.textContent = String(idx + 1);
        card.appendChild(numBadge);

        if (isSelectMode) {
          const chk = document.createElement('span');
          chk.className = 'slide-ov-check-badge';
          chk.textContent = '✓';
          card.appendChild(chk);
        } else if (meta.problemCount >= 2) {
          const exBadge = document.createElement('span');
          exBadge.className = 'slide-ov-extra-badge';
          exBadge.textContent = `이미지 ${meta.problemCount}`;
          card.appendChild(exBadge);
        }

        if (meta.audioLabel) {
          const audBadge = document.createElement('span');
          audBadge.className = 'slide-ov-audio-badge';
          audBadge.textContent = `▶ ${meta.audioLabel}`;
          stage.appendChild(audBadge);
        }

        const footer = document.createElement('div');
        footer.className = 'slide-ov-card-footer';
        const capSpan = document.createElement('span');
        capSpan.className = 'slide-ov-card-caption';
        capSpan.textContent = meta.caption;
        footer.appendChild(capSpan);
        if (!isViewer && meta.hasInkOrGraph) {
          const inkDot = document.createElement('span');
          inkDot.className = 'slide-ov-ink-dot';
          inkDot.textContent = '필기됨';
          footer.appendChild(inkDot);
        }

        card.appendChild(stage);
        card.appendChild(footer);

        card.addEventListener('click', (ev) => {
          ev.stopPropagation();
          if (this._suppressNextOverviewCardClick) {
            this._suppressNextOverviewCardClick = false;
            return;
          }
          if (this._isSlideOvSelectMode) {
            if (selectedSet.has(idx)) selectedSet.delete(idx);
            else selectedSet.add(idx);
            this._renderSlideOverviewModalContent();
            return;
          }
          if (isViewer) {
            const prevIdx = this._viewerSlideIdx || 0;
            this.closeSlideOverviewModal();
            if (idx !== prevIdx && typeof this.switchSmartViewerSlide === 'function') {
              this.switchSmartViewerSlide(idx, idx > prevIdx ? 'next' : 'prev');
            }
            return;
          }
          this.closeSlideOverviewModal();
          if (this.isLessonPlaylistActive && idx !== this.lessonPlaylistIndex) {
            this.jumpToPlaylistSlide(idx);
          }
        });

        if (canDragReorder) {
          card.classList.add('is-draggable-card');
          this._bindSlideOverviewCardDragGesture(card, idx, gridEl, bodyEl);
        }

        gridEl.appendChild(card);
      });

      // 본체 일반 모드 맨 끝에 [+ 빈 캔버스 추가] 카드 배치
      if (!isViewer && !isSelectMode) {
        const addCard = document.createElement('div');
        addCard.className = 'slide-overview-card slide-ov-add-card';
        addCard.setAttribute('role', 'button');
        addCard.innerHTML = '<span style="font-size:20px;line-height:1;">＋</span><span>빈 캔버스 추가</span>';
        addCard.onclick = (ev) => {
          ev.stopPropagation();
          this.closeSlideOverviewModal();
          this.handleNewCanvasButtonClick();
        };
        gridEl.appendChild(addCard);
      }
    }

    _bindSlideOverviewCardDragGesture(cardEl, fromIdx, gridEl, bodyEl) {
      cardEl.addEventListener('pointerdown', (downEv) => {
        const prevSt = this._slideOvDragState;
        if (prevSt && prevSt.dragging && prevSt.pointerType === 'pen' && prevSt.penCancelGraceTimer && downEv.pointerType === 'pen') {
          clearTimeout(prevSt.penCancelGraceTimer);
          prevSt.penCancelGraceTimer = null;
          prevSt.pointerId = downEv.pointerId;
          try {
            if (prevSt.sourceCardEl && typeof prevSt.sourceCardEl.setPointerCapture === 'function') {
              prevSt.sourceCardEl.setPointerCapture(downEv.pointerId);
            }
          } catch (_) { }
          return;
        }

        if (downEv.button !== undefined && downEv.button !== 0) return;
        if (this._isSlideOvSelectMode || this.isAudioRecording || !this.isSlideOverviewModalOpen()) return;

        const wasFastInertia = this._stopSlideOverviewScrollInertia();
        this._cancelSlideOverviewActiveDrag();
        const pointerType = downEv.pointerType || 'mouse';
        const isMouse = (pointerType === 'mouse');
        const startX = downEv.clientX;
        const startY = downEv.clientY;
        const nowInit = (typeof performance !== 'undefined' && typeof performance.now === 'function') ? performance.now() : Date.now();

        const state = {
          pointerId: downEv.pointerId,
          pointerType,
          fromIdx,
          startX,
          startY,
          lastX: startX,
          lastY: startY,
          prevY: startY,
          dragging: false,
          scrolling: false,
          wasFastInertia,
          scrollSamples: [{ y: startY, t: nowInit }],
          targetIdx: fromIdx,
          insertBeforeIdx: null,
          sourceCardEl: cardEl,
          ghostEl: null,
          dropSlotEl: null,
          cards: null,
          slots: null,
          rows: null,
          longPressTimer: null,
          penCancelGraceTimer: null,
          autoScrollRaf: null,
          cleanupListeners: null
        };
        this._slideOvDragState = state;

        const captureSlotLayout = () => {
          const cardList = Array.from(gridEl.querySelectorAll('.slide-overview-card[data-slide-idx]'));
          const gRect = gridEl.getBoundingClientRect();
          const curScroll = bodyEl ? bodyEl.scrollTop : 0;
          const slotList = cardList.map((el) => {
            const r = el.getBoundingClientRect();
            const absTop = r.top + curScroll;
            return {
              left: r.left,
              top: absTop,
              width: r.width,
              height: r.height,
              cx: r.left + r.width * 0.5,
              cy: absTop + r.height * 0.5,
              relLeft: r.left - gRect.left,
              relTop: r.top - gRect.top
            };
          });
          // 행(Row) 단위 그룹화: 마지막 줄 오른쪽 빈 여백으로 끌어도 정확히 해당 줄 끝 슬롯을 가리키도록 보장
          const rowGroups = [];
          slotList.forEach((sl, idx) => {
            let row = rowGroups.find((rg) => Math.abs(sl.cy - rg.cy) < sl.height * 0.55);
            if (!row) {
              row = { cy: sl.cy, top: sl.top, bottom: sl.top + sl.height, indices: [] };
              rowGroups.push(row);
            }
            row.top = Math.min(row.top, sl.top);
            row.bottom = Math.max(row.bottom, sl.top + sl.height);
            row.indices.push(idx);
          });
          state.cards = cardList;
          state.slots = slotList;
          state.rows = rowGroups;
        };

        const applySlotShiftTransforms = (nextTargetIdx) => {
          if (!state.cards || !state.slots || !state.slots.length) return;
          const clamped = Math.max(0, Math.min(state.slots.length - 1, nextTargetIdx));
          state.targetIdx = clamped;
          state.insertBeforeIdx = (clamped === fromIdx)
            ? null
            : (clamped < fromIdx ? clamped : (clamped + 1));

          if (state.dropSlotEl && state.slots[clamped]) {
            const dst = state.slots[clamped];
            state.dropSlotEl.style.left = `${Math.round(dst.relLeft)}px`;
            state.dropSlotEl.style.top = `${Math.round(dst.relTop)}px`;
            state.dropSlotEl.style.width = `${Math.round(dst.width)}px`;
            state.dropSlotEl.style.height = `${Math.round(dst.height)}px`;
          }
          if (state.ghostEl) {
            const gBadge = state.ghostEl.querySelector('.slide-ov-num-badge');
            if (gBadge) gBadge.textContent = String(clamped + 1);
          }

          for (let i = 0; i < state.cards.length; i++) {
            if (i === fromIdx) continue;
            const cEl = state.cards[i];
            if (!cEl) continue;
            let mappedSlot = i;
            if (clamped > fromIdx && i > fromIdx && i <= clamped) {
              mappedSlot = i - 1;
            } else if (clamped < fromIdx && i >= clamped && i < fromIdx) {
              mappedSlot = i + 1;
            }
            const dx = state.slots[mappedSlot].relLeft - state.slots[i].relLeft;
            const dy = state.slots[mappedSlot].relTop - state.slots[i].relTop;
            cEl.style.transform = (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5)
              ? ''
              : `translate3d(${Math.round(dx)}px, ${Math.round(dy)}px, 0)`;
            const numBadge = cEl.querySelector('.slide-ov-num-badge');
            if (numBadge) numBadge.textContent = String(mappedSlot + 1);
          }
        };

        const resolveTargetSlotAt = (cx, cy) => {
          if (!state.slots || !state.slots.length || !state.rows || !state.rows.length) return fromIdx;
          if (bodyEl) {
            const bRect = bodyEl.getBoundingClientRect();
            if (cx < bRect.left - 80 || cx > bRect.right + 80 || cy < bRect.top - 80 || cy > bRect.bottom + 80) {
              return fromIdx;
            }
          }
          const curScroll = bodyEl ? bodyEl.scrollTop : 0;
          const py = cy + curScroll;
          let bestRow = state.rows[0];
          let bestRowDist = Infinity;
          for (let r = 0; r < state.rows.length; r++) {
            const rg = state.rows[r];
            const dy = py < rg.top ? (rg.top - py) : (py > rg.bottom ? (py - rg.bottom) : 0);
            if (dy < bestRowDist) {
              bestRowDist = dy;
              bestRow = rg;
            }
          }
          let bestIdx = bestRow.indices[0];
          let bestDx = Infinity;
          for (let k = 0; k < bestRow.indices.length; k++) {
            const sIdx = bestRow.indices[k];
            const dx = Math.abs(cx - state.slots[sIdx].cx);
            if (dx < bestDx) {
              bestDx = dx;
              bestIdx = sIdx;
            }
          }
          return bestIdx;
        };

        const enterDragging = () => {
          if (this._slideOvDragState !== state || state.dragging || state.scrolling) return;
          captureSlotLayout();
          if (!state.slots || !state.slots[fromIdx]) return;
          state.dragging = true;
          this._suppressNextOverviewCardClick = true;
          gridEl.classList.add('is-reordering');
          try {
            if (typeof cardEl.setPointerCapture === 'function') {
              cardEl.setPointerCapture(state.pointerId);
            }
          } catch (_) { }

          const srcSlot = state.slots[fromIdx];
          const dropSlot = document.createElement('div');
          dropSlot.className = 'slide-overview-drop-slot';
          dropSlot.style.left = `${Math.round(srcSlot.relLeft)}px`;
          dropSlot.style.top = `${Math.round(srcSlot.relTop)}px`;
          dropSlot.style.width = `${Math.round(srcSlot.width)}px`;
          dropSlot.style.height = `${Math.round(srcSlot.height)}px`;
          gridEl.appendChild(dropSlot);
          state.dropSlotEl = dropSlot;

          const ghost = cardEl.cloneNode(true);
          ghost.classList.remove('is-reorder-source', 'is-current', 'is-draggable-card');
          ghost.classList.add('slide-overview-drag-ghost');
          ghost.style.width = `${Math.round(srcSlot.width)}px`;
          ghost.style.left = `${state.lastX}px`;
          ghost.style.top = `${state.lastY}px`;
          document.body.appendChild(ghost);
          state.ghostEl = ghost;

          cardEl.classList.add('is-reorder-source');
          updateDropTarget(state.lastX, state.lastY);
        };

        const updateDropTarget = (cx, cy) => {
          if (!state.dragging) return;
          if (state.ghostEl) {
            state.ghostEl.style.left = `${cx}px`;
            state.ghostEl.style.top = `${cy}px`;
          }
          const nextIdx = resolveTargetSlotAt(cx, cy);
          if (nextIdx !== state.targetIdx) {
            applySlotShiftTransforms(nextIdx);
          }
        };

        const stepAutoScroll = () => {
          if (this._slideOvDragState !== state || !state.dragging || !bodyEl) {
            state.autoScrollRaf = null;
            return;
          }
          const bRect = bodyEl.getBoundingClientRect();
          const edgeZone = 44;
          let delta = 0;
          if (state.lastY < bRect.top + edgeZone) {
            delta = -Math.ceil(((bRect.top + edgeZone - state.lastY) / edgeZone) * 9);
          } else if (state.lastY > bRect.bottom - edgeZone) {
            delta = Math.ceil(((state.lastY - (bRect.bottom - edgeZone)) / edgeZone) * 9);
          }
          if (delta !== 0) {
            const prevScroll = bodyEl.scrollTop;
            bodyEl.scrollTop += delta;
            if (bodyEl.scrollTop !== prevScroll) {
              updateDropTarget(state.lastX, state.lastY);
            }
            state.autoScrollRaf = requestAnimationFrame(stepAutoScroll);
          } else {
            state.autoScrollRaf = null;
          }
        };

        if (!isMouse) {
          state.longPressTimer = setTimeout(() => {
            state.longPressTimer = null;
            enterDragging();
          }, 220);
        }

        const onTouchMoveGuard = (tmEv) => {
          if (this._slideOvDragState !== state) return;
          if ((state.dragging || state.scrolling) && tmEv.cancelable) {
            tmEv.preventDefault();
          }
        };

        const onMove = (mvEv) => {
          if (this._slideOvDragState !== state) return;
          // Windows Ink 펜 홀드 우클릭 판정 직후 pointercancel 유예 중 동일/신규 펜 스트림이 계속 닿아 움직이면 드래그 즉시 복구
          if (state.dragging && state.pointerType === 'pen' && state.penCancelGraceTimer && mvEv.pointerType === 'pen') {
            const stillContact = (mvEv.buttons > 0) || (typeof mvEv.pressure === 'number' && mvEv.pressure > 0.005);
            if (stillContact) {
              clearTimeout(state.penCancelGraceTimer);
              state.penCancelGraceTimer = null;
              state.pointerId = mvEv.pointerId;
              try {
                if (typeof cardEl.setPointerCapture === 'function') {
                  cardEl.setPointerCapture(state.pointerId);
                }
              } catch (_) { }
            }
          }
          if (mvEv.pointerId !== state.pointerId) return;

          const prevMoveY = state.prevY;
          state.prevY = mvEv.clientY;
          state.lastX = mvEv.clientX;
          state.lastY = mvEv.clientY;
          const dist = Math.hypot(mvEv.clientX - startX, mvEv.clientY - startY);

          if (!state.dragging && !state.scrolling) {
            if (isMouse) {
              if (dist >= 6) {
                enterDragging();
              }
            } else if (dist >= 10) {
              // 220ms 이전 이동: 카드 부양을 즉시 취소하고 모달 본문 상하 스크롤 모드로 전환 (카드 섞임 0%)
              if (state.longPressTimer) {
                clearTimeout(state.longPressTimer);
                state.longPressTimer = null;
              }
              state.scrolling = true;
              this._suppressNextOverviewCardClick = true;
              try {
                if (typeof cardEl.setPointerCapture === 'function') {
                  cardEl.setPointerCapture(state.pointerId);
                }
              } catch (_) { }
            }
          }

          if (state.scrolling) {
            if (mvEv.cancelable) mvEv.preventDefault();
            if (bodyEl) {
              const dy = mvEv.clientY - prevMoveY;
              if (dy !== 0) {
                bodyEl.scrollTop -= dy;
              }
              const nowT = (typeof performance !== 'undefined' && typeof performance.now === 'function') ? performance.now() : Date.now();
              state.scrollSamples.push({ y: mvEv.clientY, t: nowT });
              while (state.scrollSamples.length > 6 || (state.scrollSamples.length > 2 && nowT - state.scrollSamples[0].t > 100)) {
                state.scrollSamples.shift();
              }
            }
            return;
          }

          if (state.dragging) {
            if (mvEv.cancelable) mvEv.preventDefault();
            updateDropTarget(mvEv.clientX, mvEv.clientY);
            if (!state.autoScrollRaf && bodyEl) {
              const bRect = bodyEl.getBoundingClientRect();
              if (mvEv.clientY < bRect.top + 44 || mvEv.clientY > bRect.bottom - 44) {
                state.autoScrollRaf = requestAnimationFrame(stepAutoScroll);
              }
            }
          }
        };

        const finishGesture = (isCancel) => {
          const wasDragging = Boolean(state.dragging && this._slideOvDragState === state);
          const wasScrolling = Boolean(state.scrolling && this._slideOvDragState === state);
          const dropIdx = isCancel ? null : state.insertBeforeIdx;
          const samples = state.scrollSamples ? state.scrollSamples.slice() : [];
          const hadFastInertia = Boolean(state.wasFastInertia);

          this._cancelSlideOverviewActiveDrag();

          if (wasDragging) {
            setTimeout(() => { this._suppressNextOverviewCardClick = false; }, 80);
            if (typeof dropIdx === 'number' && dropIdx !== fromIdx && dropIdx !== fromIdx + 1) {
              this.movePlaylistSlide(fromIdx, dropIdx);
            }
            return;
          }

          if (wasScrolling) {
            setTimeout(() => { this._suppressNextOverviewCardClick = false; }, 80);
            if (!isCancel && bodyEl && samples.length >= 2) {
              const lastS = samples[samples.length - 1];
              const nowEnd = (typeof performance !== 'undefined' && typeof performance.now === 'function') ? performance.now() : Date.now();
              if (nowEnd - lastS.t < 90) {
                let baseS = samples[0];
                for (let i = samples.length - 2; i >= 0; i--) {
                  if (lastS.t - samples[i].t >= 28) {
                    baseS = samples[i];
                    break;
                  }
                }
                const dt = Math.max(8, lastS.t - baseS.t);
                const vyPerMs = -(lastS.y - baseS.y) / dt;
                if (Math.abs(vyPerMs) >= 0.14) {
                  this._startSlideOverviewScrollInertia(bodyEl, vyPerMs * 16.67);
                }
              }
            }
            return;
          }

          if (hadFastInertia) {
            this._suppressNextOverviewCardClick = true;
            setTimeout(() => { this._suppressNextOverviewCardClick = false; }, 80);
          }
        };

        const onUpOrCancel = (upEv) => {
          if (this._slideOvDragState !== state) return;
          const isCancel = Boolean(upEv.type === 'pointercancel');
          if (upEv.pointerId !== state.pointerId) {
            // 펜 홀드 유예 도중 새 pointerId로 pointerup이 들어온 경우 정상 착지로 수용
            if (!isCancel && state.dragging && state.pointerType === 'pen' && state.penCancelGraceTimer && upEv.pointerType === 'pen') {
              clearTimeout(state.penCancelGraceTimer);
              state.penCancelGraceTimer = null;
              state.pointerId = upEv.pointerId;
            } else {
              return;
            }
          }

          // Windows 스타일러스 Press & Hold(우클릭 홀드) 시 드라이버가 순간 발화하는 가짜 pointercancel 유예 방어
          if (
            isCancel &&
            state.dragging &&
            state.pointerType === 'pen' &&
            !state.penCancelGraceTimer &&
            this.isSlideOverviewModalOpen() &&
            (typeof document === 'undefined' || !document.hidden)
          ) {
            state.penCancelGraceTimer = setTimeout(() => {
              state.penCancelGraceTimer = null;
              if (this._slideOvDragState === state) {
                finishGesture(true);
              }
            }, 220);
            return;
          }

          finishGesture(isCancel);
        };

        const cleanupListeners = () => {
          window.removeEventListener('pointermove', onMove, { capture: true });
          window.removeEventListener('pointerup', onUpOrCancel, { capture: true });
          window.removeEventListener('pointercancel', onUpOrCancel, { capture: true });
          window.removeEventListener('touchmove', onTouchMoveGuard, { capture: true });
        };
        state.cleanupListeners = cleanupListeners;

        window.addEventListener('pointermove', onMove, { capture: true, passive: false });
        window.addEventListener('pointerup', onUpOrCancel, { capture: true });
        window.addEventListener('pointercancel', onUpOrCancel, { capture: true });
        window.addEventListener('touchmove', onTouchMoveGuard, { capture: true, passive: false });
      });
    }

    movePlaylistSlide(fromIdx, insertBeforeIdx) {
      if (this.isAudioRecording) {
        this.showToast('⚠️ 녹화 중에는 캔버스 순서를 변경할 수 없습니다.');
        return false;
      }
      if (!this.isLessonPlaylistActive || !Array.isArray(this.lessonPlaylistSlides) || this.lessonPlaylistSlides.length <= 1) {
        return false;
      }
      const len = this.lessonPlaylistSlides.length;
      if (fromIdx < 0 || fromIdx >= len) return false;
      const clampedTarget = Math.max(0, Math.min(len, Math.round(Number(insertBeforeIdx) || 0)));
      if (clampedTarget === fromIdx || clampedTarget === fromIdx + 1) return false;

      if (this._isAudioReplayActive || this.isAudioPlaying) {
        this.stopAudioPlayback(false);
      }
      this._ensurePlaylistSlideUids(this.lessonPlaylistSlides, false);
      this.saveCurrentSlideIntoPlaylist();
      this._bindAudioNextSlideUidsBeforePlaylistMutate(this.lessonPlaylistSlides);

      const activeUid = this.lessonPlaylistSlides[this.lessonPlaylistIndex]
        ? this.lessonPlaylistSlides[this.lessonPlaylistIndex].slideUid
        : '';
      const preMoveSnap = (!this.isHistoryProcessing && typeof this._captureFullWorkspaceSnapshot === 'function')
        ? this._captureFullWorkspaceSnapshot({ includePlaylist: true })
        : null;

      const [movedSlide] = this.lessonPlaylistSlides.splice(fromIdx, 1);
      const finalIdx = clampedTarget > fromIdx ? (clampedTarget - 1) : clampedTarget;
      this.lessonPlaylistSlides.splice(finalIdx, 0, movedSlide);

      this._remapPlaylistAudioNextSlideIndices(this.lessonPlaylistSlides);
      if (typeof this._renumberDefaultPlaylistSlideTitles === 'function') {
        this._renumberDefaultPlaylistSlideTitles();
      }

      if (activeUid) {
        const nextActiveIdx = this.lessonPlaylistSlides.findIndex(s => s && s.slideUid === activeUid);
        if (nextActiveIdx >= 0) {
          this.lessonPlaylistIndex = nextActiveIdx;
        }
      }
      this._syncLiveAudioSegmentsFromActivePlaylistSlide();
      this._loadedSlideRef = this.lessonPlaylistSlides[this.lessonPlaylistIndex] || null;
      this._loadedSlideFastSig = this._computeLiveWorkspaceFastSignature();

      this._injectPostSlideDeleteUndoEntry(
        preMoveSnap,
        '↺ 캔버스 순서 변경을 되돌렸습니다',
        '↻ 캔버스 순서 다시 변경됨'
      );
      this.syncLessonPlaylistNavBarUI();
      if (typeof this._scheduleNextPdfSlidePrefetch === 'function') {
        this._scheduleNextPdfSlidePrefetch(1);
      }
      if (this.isSlideOverviewModalOpen()) {
        this._renderSlideOverviewModalContent();
      }
      return true;
    }

    _extractProblemCardsFromSlideForMerge(slide) {
      if (!slide || typeof slide !== 'object') return [];
      const isTinyGif = (u) => !u || u === 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
      const isUsableMergeUrl = (u) => Boolean(
        !isTinyGif(u) && (!String(u).startsWith('blob:') || (typeof this._isLiveCropBlobUrl === 'function' && this._isLiveCropBlobUrl(u)))
      );
      const extracted = [];

      if (slide.primaryProblemCard) {
        const pc = slide.primaryProblemCard;
        const ref = pc.pdfCropRef || (pc.problemCardData && pc.problemCardData.pdfCropRef) || null;
        const url = (isUsableMergeUrl(pc.imgSrc) ? pc.imgSrc : '')
          || (pc.problemCardData && isUsableMergeUrl(pc.problemCardData.imgUrl) ? pc.problemCardData.imgUrl : '');
        if (url || ref) {
          extracted.push({
            dataUrl: url || '',
            pdfCropRef: ref ? { ...ref } : null,
            cardW: Math.max(240, Math.round(parseFloat(pc.width) || 480)),
            titleText: pc.titleText || '문제',
            pdfPageNum: (pc.problemCardData && pc.problemCardData.pageNum) || (ref && ref.pageNum) || 1,
            cardInkStrokes: Array.isArray(pc.problemInkStrokes) ? this._fastCloneSlideValue(pc.problemInkStrokes) : [],
            cardStickers: Array.isArray(pc.problemCardStickers) ? this._fastCloneSlideValue(pc.problemCardStickers) : []
          });
        }
      }

      if (Array.isArray(slide.extraProblems)) {
        slide.extraProblems.forEach((ep) => {
          if (!ep) return;
          const ref = ep.pdfCropRef || null;
          const url = isUsableMergeUrl(ep.dataUrl) ? ep.dataUrl : '';
          if (url || ref) {
            extracted.push({
              dataUrl: url || '',
              pdfCropRef: ref ? { ...ref } : null,
              cardW: Math.max(240, Math.round(Number(ep.cardW) || 460)),
              titleText: ep.titleText || '문제',
              pdfPageNum: ep.pdfPageNum || (ref && ref.pageNum) || 1,
              cardInkStrokes: Array.isArray(ep.cardInkStrokes) ? this._fastCloneSlideValue(ep.cardInkStrokes) : [],
              cardStickers: Array.isArray(ep.cardStickers) ? this._fastCloneSlideValue(ep.cardStickers) : []
            });
          }
        });
      }

      // S 고정(isProblemStamp)된 문제 이미지도 일반 카드와 혼합 여부 무관하게 모두 무손실 추출 지원
      const hObj = this._parseSlideHistoryObjectSafe(slide);
      const strokes = (hObj && Array.isArray(hObj.inkStrokes)) ? hObj.inkStrokes : [];
      strokes.forEach((st) => {
        if (!st || !st.isProblemStamp || !st.graphStamp) return;
        const gs = st.graphStamp;
        const ref = gs.pdfCropRef || null;
        const url = isUsableMergeUrl(gs.dataUrl) ? gs.dataUrl : '';
        if (url || ref) {
          extracted.push({
            dataUrl: url || '',
            pdfCropRef: ref ? { ...ref } : null,
            cardW: Math.max(240, Math.round(Number(gs.logicalW) || Number(gs.refCardW) || 480)),
            titleText: ref && ref.pageNum ? `문제 (p.${ref.pageNum})` : '문제',
            pdfPageNum: (ref && ref.pageNum) || 1,
            cardInkStrokes: Array.isArray(gs.cardStrokes) ? this._fastCloneSlideValue(gs.cardStrokes) : [],
            cardStickers: []
          });
        }
      });

      return extracted;
    }

    _donorSlideHasBoardInkOrGraphBlockingMerge(slide) {
      if (!slide || typeof slide !== 'object') return false;
      if (slide.primaryGraphCard) return true;
      if (Array.isArray(slide.extraGraphs) && slide.extraGraphs.some(Boolean)) return true;
      if (slide.coveredGraphStateBackup && Array.isArray(slide.coveredGraphStateBackup.graphs) && slide.coveredGraphStateBackup.graphs.length > 0) {
        return true;
      }
      const hObj = this._parseSlideHistoryObjectSafe(slide);
      if (hObj) {
        if (Array.isArray(hObj.graphs) && hObj.graphs.length > 0) return true;
        if (Array.isArray(hObj.textLabels) && hObj.textLabels.length > 0) return true;
        if (Array.isArray(hObj.inkStrokes) && hObj.inkStrokes.some(st => Boolean(st && !st.isProblemStamp))) {
          return true;
        }
      }
      return false;
    }

    mergeSelectedProblemSlides() {
      if (this.isAudioRecording) {
        this.showToast('⚠️ 녹화 중에는 캔버스를 합칠 수 없습니다.');
        return false;
      }
      if (!this.isLessonPlaylistActive || !Array.isArray(this.lessonPlaylistSlides) || this.lessonPlaylistSlides.length < 2) {
        return false;
      }
      const selectedSet = this._slideOvSelectedSet instanceof Set ? this._slideOvSelectedSet : new Set();
      const sortedIndices = Array.from(selectedSet)
        .filter(idx => typeof idx === 'number' && idx >= 0 && idx < this.lessonPlaylistSlides.length)
        .sort((a, b) => a - b);

      if (sortedIndices.length < 2) {
        this.showToast('⚠️ 합칠 캔버스를 2개 이상 선택해 주세요.');
        return false;
      }

      this._ensurePlaylistSlideUids(this.lessonPlaylistSlides, false);
      this.saveCurrentSlideIntoPlaylist();
      this._bindAudioNextSlideUidsBeforePlaylistMutate(this.lessonPlaylistSlides);

      for (let i = 0; i < sortedIndices.length; i++) {
        const s = this.lessonPlaylistSlides[sortedIndices[i]];
        if (!s) return false;
        if (s.pdfPageBoardData || (s.suspendedPdfBoardState && s.suspendedPdfBoardState.pdfPageBoardData)) {
          this.showToast('⚠️ 통 PDF 페이지 캔버스는 합칠 수 없습니다. 영역 캡처 문제만 선택해 주세요.');
          return false;
        }
        if (s.audioSyncData && (Number(s.audioSyncData.durationMs) > 0 || s.audioSyncData._isLazyAudioStub)) {
          this.showToast('⚠️ 음성 녹화가 포함된 캔버스는 합칠 수 없습니다.');
          return false;
        }
        if (this._extractProblemCardsFromSlideForMerge(s).length === 0) {
          this.showToast(`⚠️ [${sortedIndices[i] + 1}번] 캔버스에 합칠 문제 이미지가 없습니다.`);
          return false;
        }
        if (i > 0 && this._donorSlideHasBoardInkOrGraphBlockingMerge(s)) {
          this.showToast(`⚠️ [${sortedIndices[i] + 1}번] 캔버스에 이미 작성된 칠판 필기나 그래프가 있어 합칠 수 없습니다.`);
          return false;
        }
      }

      const preMergeSnap = (!this.isHistoryProcessing && typeof this._captureFullWorkspaceSnapshot === 'function')
        ? this._captureFullWorkspaceSnapshot({ includePlaylist: true })
        : null;

      const baseIdx = sortedIndices[0];
      const donorIndices = sortedIndices.slice(1);
      const donorSet = new Set(donorIndices);
      const targetSlide = this.lessonPlaylistSlides[baseIdx];
      const targetUid = targetSlide.slideUid;

      if (!Array.isArray(targetSlide.extraProblems)) {
        targetSlide.extraProblems = [];
      }

      const sw = Math.max(760, this.screenWidth || (typeof window !== 'undefined' ? window.innerWidth : 1440) || 1440);
      const sh = Math.max(540, this.screenHeight || (typeof window !== 'undefined' ? window.innerHeight : 900) || 900);

      let cursorRightX = 72 + 480;
      let anchorTopY = 18;
      if (targetSlide.primaryProblemCard) {
        const pc = targetSlide.primaryProblemCard;
        const px = typeof pc.problemCardBaseX === 'number' ? pc.problemCardBaseX : 72;
        const py = typeof pc.problemCardBaseY === 'number' ? pc.problemCardBaseY : 18;
        const pw = Math.max(240, Math.round(parseFloat(pc.width) || 480));
        cursorRightX = px + pw;
        anchorTopY = py;
      }
      targetSlide.extraProblems.forEach((ep) => {
        if (!ep) return;
        const ex = typeof ep.baseX === 'number' ? ep.baseX : 104;
        const ew = Math.max(240, Math.round(Number(ep.cardW) || 460));
        if (ex + ew > cursorRightX) cursorRightX = ex + ew;
      });

      let addedCardCount = 0;
      donorIndices.forEach((dIdx) => {
        const donorSlide = this.lessonPlaylistSlides[dIdx];
        const cards = this._extractProblemCardsFromSlideForMerge(donorSlide);
        cards.forEach((item) => {
          addedCardCount++;
          const cardNum = 1 + targetSlide.extraProblems.length + 1;
          const cw = Math.min(Math.round(sw * 0.44), item.cardW || 460);
          let bx = cursorRightX + 24;
          let by = anchorTopY;
          if (bx + cw > sw - 28) {
            const stepOffset = (addedCardCount % 5) * 34;
            bx = Math.max(72, Math.min(sw - cw - 32, 110 + stepOffset));
            by = Math.max(18, Math.min(sh - 220, anchorTopY + 36 + stepOffset));
          } else {
            cursorRightX = bx + cw;
          }
          const uid = (typeof this._nextAudioStrokeId === 'function')
            ? this._nextAudioStrokeId('problem_uid')
            : `problem_uid_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
          targetSlide.extraProblems.push({
            cardUid: uid,
            dataUrl: item.dataUrl || '',
            pdfCropRef: item.pdfCropRef ? { ...item.pdfCropRef } : null,
            cardW: cw,
            titleText: item.titleText && !/^문제\s*#\d+/u.test(item.titleText)
              ? `문제 #${cardNum}`
              : (item.titleText || `문제 #${cardNum}`),
            baseX: Math.round(bx),
            baseY: Math.round(by),
            zIndex: '',
            pdfAnchor: null,
            isMin: false,
            pipLocked: true,
            pipStealth: false,
            isPdfPageCard: false,
            pdfPageNum: item.pdfPageNum || 1,
            cardInkStrokes: item.cardInkStrokes || [],
            cardStickers: item.cardStickers || []
          });
        });
      });

      delete targetSlide.viewerSnapshotDataUrl;
      delete targetSlide._viewerHiResRendered;
      this.lessonPlaylistSlides = this.lessonPlaylistSlides.filter((_, idx) => !donorSet.has(idx));
      this._remapPlaylistAudioNextSlideIndices(this.lessonPlaylistSlides);
      if (typeof this._renumberDefaultPlaylistSlideTitles === 'function') {
        this._renumberDefaultPlaylistSlideTitles();
      }

      const newFocusIdx = Math.max(0, this.lessonPlaylistSlides.findIndex(s => s && s.slideUid === targetUid));
      this.lessonPlaylistIndex = newFocusIdx;
      this.isLessonPlaylistActive = true;

      this.closeSlideOverviewModal();
      this.deserializeFullSlideState(this.lessonPlaylistSlides[newFocusIdx]);
      this.syncLessonPlaylistNavBarUI();
      this.render();

      this._injectPostSlideDeleteUndoEntry(
        preMergeSnap,
        `↺ 합친 ${sortedIndices.length}개의 캔버스를 원래대로 분리했습니다`,
        `↻ ${sortedIndices.length}개의 캔버스 다시 합쳐짐`
      );
      return true;
    }

    deleteSelectedOverviewSlides() {
      const selectedSet = this._slideOvSelectedSet instanceof Set ? this._slideOvSelectedSet : new Set();
      if (selectedSet.size === 0) return;
      this._selectedSlideDeleteIndices = new Set(selectedSet);
      const totalBefore = (this.isLessonPlaylistActive && Array.isArray(this.lessonPlaylistSlides))
        ? this.lessonPlaylistSlides.length
        : 1;
      const deletingAll = (selectedSet.size >= totalBefore);
      if (deletingAll) {
        this.closeSlideOverviewModal();
      }
      this.deleteSelectedPlaylistSlides();
      this._isSlideOvSelectMode = false;
      this._slideOvSelectedSet = new Set();
      if (!deletingAll && this.isSlideOverviewModalOpen()) {
        this._renderSlideOverviewModalContent();
      }
    }

    toggleSlideSelectDeleteMode(forceMode) {
      this._isSlideSelectDeleteMode = typeof forceMode === 'boolean' ? forceMode : !this._isSlideSelectDeleteMode;
      this._selectedSlideDeleteIndices = new Set();
      this.syncLessonPlaylistNavBarUI();
    }

    deleteSelectedPlaylistSlides() {
      if (this.isAudioRecording) {
        if (typeof this.showImportantAlertModal === 'function') {
          this.showImportantAlertModal({
            title: '녹화 중 캔버스 삭제 불가',
            descHtml: '녹화가 진행 중일 때는 캔버스를 삭제할 수 없습니다.<br>먼저 녹화를 종료한 뒤 삭제해 주세요.',
            isDanger: false
          });
        } else {
          this.showToast('⚠️ 녹화 중에는 캔버스를 삭제할 수 없습니다. 녹화를 종료한 뒤 삭제해 주세요.');
        }
        return;
      }
      const selectedSet = this._selectedSlideDeleteIndices instanceof Set ? this._selectedSlideDeleteIndices : new Set();
      if (selectedSet.size === 0) {
        this.showToast('⚠️ 삭제할 캔버스 번호를 먼저 선택해 주세요.');
        return;
      }

      if (!this.isLessonPlaylistActive || !Array.isArray(this.lessonPlaylistSlides) || this.lessonPlaylistSlides.length === 0) {
        this._isSlideGridOpen = false;
        this._isSlideSelectDeleteMode = false;
        this._selectedSlideDeleteIndices = new Set();
        this.resetNewCanvas();
        this.showToast('🗑️ 선택한 캔버스를 비우고 초기화했습니다.');
        return;
      }

      this._ensurePlaylistSlideUids(this.lessonPlaylistSlides, false);
      this.saveCurrentSlideIntoPlaylist();
      this._bindAudioNextSlideUidsBeforePlaylistMutate(this.lessonPlaylistSlides);
      const totalBefore = this.lessonPlaylistSlides.length;
      const validSelected = Array.from(selectedSet)
        .filter(idx => typeof idx === 'number' && idx >= 0 && idx < totalBefore)
        .sort((a, b) => a - b);

      if (validSelected.length === 0) return;

      if (validSelected.length >= totalBefore) {
        this._isSlideGridOpen = false;
        this._isSlideSelectDeleteMode = false;
        this._selectedSlideDeleteIndices = new Set();
        this.clearAllSlidesAndReset();
        return;
      }

      const preSelectDelSnap = (!this.isHistoryProcessing && typeof this._captureFullWorkspaceSnapshot === 'function')
        ? this._captureFullWorkspaceSnapshot({ includePlaylist: true })
        : null;
      const oldIdx = this.lessonPlaylistIndex || 0;
      let deletedBeforeOld = 0;
      validSelected.forEach(idx => {
        if (idx < oldIdx) deletedBeforeOld++;
      });

      this.lessonPlaylistSlides = this.lessonPlaylistSlides.filter((_, idx) => !selectedSet.has(idx));
      this._remapPlaylistAudioNextSlideIndices(this.lessonPlaylistSlides);
      const newIdx = Math.min(this.lessonPlaylistSlides.length - 1, Math.max(0, oldIdx - deletedBeforeOld));
      this.lessonPlaylistIndex = newIdx;
      this.isLessonPlaylistActive = true;
      this._isSlideSelectDeleteMode = false;
      this._selectedSlideDeleteIndices = new Set();

      this._syncLessonTeachingModeAfterSlideRemoval();
      this.deserializeFullSlideState(this.lessonPlaylistSlides[this.lessonPlaylistIndex]);
      this.syncLessonPlaylistNavBarUI();
      if (typeof this._scheduleNextPdfSlidePrefetch === 'function') {
        this._scheduleNextPdfSlidePrefetch(1);
      }
      this._injectPostSlideDeleteUndoEntry(
        preSelectDelSnap,
        `↺ 삭제한 ${validSelected.length}개의 캔버스가 복구되었습니다`,
        `↻ ${validSelected.length}개의 캔버스 다시 삭제됨`
      );
      this.showToast(`🗑️ 선택한 ${validSelected.length}개의 캔버스를 삭제했습니다.`);
    }

    toggleTopSlideBarHidden(hide) {
      this.isTopSlideBarHidden = false;
      this.syncPdfBoardNavBarUI();
      this.syncLessonPlaylistNavBarUI();
    }

    _syncTopSlideMiniTabUI() {
      const miniTab = document.getElementById('topSlideBarMiniTab');
      if (miniTab) miniTab.style.display = 'none';
    }

    syncLessonPlaylistNavBarUI() {
      const navBar = document.getElementById('lessonPlaylistNavBar');
      if (!navBar) return;
      this.isTopSlideBarHidden = false;
      if (this.isStudentAudioVideoOnlyMode) {
        this._isSlideGridOpen = false;
        this._isAddSlideMenuOpen = false;
        const gridPop = document.getElementById('playlistGridPopover');
        if (gridPop) gridPop.style.display = 'none';
        navBar.classList.remove('is-grid-open', 'is-add-menu-open');
        navBar.style.display = 'none';
        this._syncTopSlideMiniTabUI();
        return;
      }
      if (!this.isGraphCovered) {
        navBar.style.display = 'none';
        this._syncTopSlideMiniTabUI();
        return;
      }

      if (!this._boundCloseSlideDelOnOutside) {
        this._boundCloseSlideDelOnOutside = true;
        window.addEventListener('pointerdown', (ev) => {
          if (!this._isSlideGridOpen && !this._isAddSlideMenuOpen && !this._openSlideChipDelKey) return;
          const t = ev.target;
          if (t && t.closest && (t.closest('.slide-grid-popover') || t.closest('.slide-add-menu-popover') || t.closest('#btnPlaylistSlideInfo') || t.closest('#btnPlaylistAddSlide') || t.closest('#btnPdfBoardPageInfo'))) return;
          this._isSlideGridOpen = false;
          this._isAddSlideMenuOpen = false;
          this._isSlideSelectDeleteMode = false;
          this._selectedSlideDeleteIndices = new Set();
          this._openSlideChipDelKey = null;
          this.syncLessonPlaylistNavBarUI();
        }, { capture: true });
      }

      const hasPlaylist = Boolean(this.isLessonPlaylistActive && Array.isArray(this.lessonPlaylistSlides) && this.lessonPlaylistSlides.length > 0);
      if (
        hasPlaylist &&
        !this.isHistoryProcessing &&
        !this._isRestoringWorkspaceAutoBackup &&
        !this._isSmartNoteViewerOverlayOpen() &&
        typeof this.hasUnsavedEditsBeforeFileOpen === 'function' &&
        this.hasUnsavedEditsBeforeFileOpen()
      ) {
        this._ensureAccidentalBackGuardArmed();
        this._scheduleWorkspaceAutoBackup();
      }
      const effectiveSlides = hasPlaylist ? this.lessonPlaylistSlides : [null];
      const total = effectiveSlides.length;
      const curIdx = hasPlaylist ? (this.lessonPlaylistIndex || 0) : 0;
      const cur = curIdx + 1;
      const lbl = document.getElementById('lblPlaylistSlideInfo');
      if (lbl) {
        lbl.innerHTML = `<span class="slide-cur-num">${cur}</span><span class="slide-total-num">/${total}</span>`;
      }
      navBar.classList.toggle('is-grid-open', Boolean(this._isSlideGridOpen));

      const gridPop = document.getElementById('playlistGridPopover');
      if (gridPop) {
        gridPop.style.display = this._isSlideGridOpen ? 'flex' : 'none';
      }

      const isSelectMode = Boolean(this._isSlideSelectDeleteMode);
      if (!(this._selectedSlideDeleteIndices instanceof Set)) {
        this._selectedSlideDeleteIndices = new Set();
      }
      const selectedSet = this._selectedSlideDeleteIndices;
      const selCount = selectedSet.size;
      const lblGridTitle = document.getElementById('lblSlideGridPopoverTitle');
      const btnToggleSelect = document.getElementById('btnPlaylistToggleSelectMode');
      const btnClearAll = document.getElementById('btnPlaylistClearAll');
      const btnConfirmDel = document.getElementById('btnPlaylistConfirmSelectedDelete');

      if (lblGridTitle) {
        lblGridTitle.textContent = isSelectMode
          ? (selCount > 0 ? `${selCount}개 선택됨` : '삭제할 번호 선택')
          : '캔버스 목록';
      }
      if (btnToggleSelect) {
        btnToggleSelect.textContent = isSelectMode ? '취소' : '선택';
        btnToggleSelect.classList.toggle('is-select-mode', isSelectMode);
      }
      if (btnClearAll) {
        btnClearAll.style.display = isSelectMode ? 'none' : 'inline-flex';
      }
      if (btnConfirmDel) {
        btnConfirmDel.style.display = isSelectMode ? 'inline-flex' : 'none';
        btnConfirmDel.disabled = (selCount === 0);
        btnConfirmDel.textContent = selCount > 0 ? `삭제 (${selCount})` : '삭제';
      }

      const chipsEl = document.getElementById('playlistSlideChips');
      if (chipsEl) {
        chipsEl.innerHTML = '';
        const isStudentVideo = Boolean(this.isStudentAudioVideoOnlyMode);
        effectiveSlides.forEach((s, idx) => {
          const isActive = (idx === curIdx);
          const isSelectedForDel = isSelectMode && selectedSet.has(idx);
          const hasSlideAud = Boolean(s && s.audioSyncData && Number(s.audioSyncData.durationMs) > 0);
          const chip = document.createElement('div');
          chip.className = 'slide-chip-item'
            + (hasSlideAud ? ' has-audio' : '')
            + (isSelectedForDel ? ' selected-for-delete' : (isActive ? ' active' : ''));
          chip.setAttribute('role', 'button');
          chip.dataset.slideIdx = String(idx);
          const shortLabel = String(idx + 1);
          chip.title = isSelectMode
            ? (isSelectedForDel ? `${idx + 1}번 삭제 선택 해제` : `${idx + 1}번 삭제 선택`)
            : (hasSlideAud ? `${idx + 1}번 (영상 포함)` : `${idx + 1}번 캔버스로 이동`);

          const span = document.createElement('span');
          span.className = 'slide-chip-label';
          span.textContent = shortLabel;
          chip.appendChild(span);
          if (hasSlideAud) {
            const audMark = document.createElement('span');
            audMark.className = 'slide-chip-audio-mark';
            audMark.setAttribute('aria-hidden', 'true');
            audMark.textContent = '▶';
            chip.appendChild(audMark);
          }

          chip.onclick = (e) => {
            e.stopPropagation();
            if (this._isSlideSelectDeleteMode) {
              if (selectedSet.has(idx)) {
                selectedSet.delete(idx);
              } else {
                selectedSet.add(idx);
              }
              this.syncLessonPlaylistNavBarUI();
              return;
            }
            this._isSlideGridOpen = false;
            if (hasPlaylist && idx !== this.lessonPlaylistIndex) {
              this.jumpToPlaylistSlide(idx);
            } else {
              this.syncLessonPlaylistNavBarUI();
            }
          };
          chipsEl.appendChild(chip);
        });
        if (isStudentVideo && this._isSlideGridOpen) {
          requestAnimationFrame(() => {
            const activeChipEl = chipsEl.querySelector('.slide-chip-item.active');
            if (activeChipEl && typeof activeChipEl.scrollIntoView === 'function') {
              activeChipEl.scrollIntoView({ block: 'nearest' });
            }
          });
        }
      }

      const btnPrev = document.getElementById('btnPlaylistPrev');
      const btnNext = document.getElementById('btnPlaylistNext');
      const btnNextPdfPage = document.getElementById('btnPlaylistNextPdfPage');
      const btnOpenPdf = document.getElementById('btnPlaylistOpenPdf');
      const btnAddSlide = document.getElementById('btnPlaylistAddSlide');
      const addMenuPop = document.getElementById('playlistAddSlideMenu');
      const lblMenuNextPdfPage = document.getElementById('lblAddSlideMenuNextPdfPage');
      if (btnPrev) btnPrev.disabled = (curIdx <= 0);
      if (btnNext) btnNext.disabled = (curIdx >= total - 1);
      if (btnNextPdfPage) btnNextPdfPage.style.display = 'none';
      if (btnOpenPdf) btnOpenPdf.style.display = 'none';

      const hasOpenPdf = Boolean(
        this.pdfDoc ||
        (this._cachedPdfBytes && this._cachedPdfBytes.byteLength > 0) ||
        this.lessonTeachingMode === 'crop' ||
        this.lessonTeachingMode === 'page' ||
        this.pdfPageBoardData
      );
      const isPdfPageMode = Boolean(
        this.pdfPageBoardData ||
        (this._suspendedPdfBoardState && this._suspendedPdfBoardState.pdfPageBoardData)
      );
      if (!hasOpenPdf) {
        this._isAddSlideMenuOpen = false;
      }
      const isAddMenuVisible = Boolean(this._isAddSlideMenuOpen && hasOpenPdf);
      if (addMenuPop) {
        addMenuPop.style.display = isAddMenuVisible ? 'flex' : 'none';
      }
      navBar.classList.toggle('is-add-menu-open', isAddMenuVisible);
      const btnMenuNextPdfPage = document.getElementById('btnAddSlideMenuNextPdfPage');
      const iconMenuPickPdf = document.getElementById('iconAddSlideMenuPickPdf');
      const lblMenuPickPdf = document.getElementById('lblAddSlideMenuPickPdf');
      let canOfferNextPdfPage = false;
      let nextPdfPageNum = 0;
      if (isPdfPageMode) {
        let basePage = 0;
        let slideDocUid = '';
        let refDocUid = (this.pdfDoc && this.pdfDoc._graphlyDocUid) || '';
        let pdfTotal = this.pdfTotalPages || (this.pdfDoc && this.pdfDoc.numPages) || 0;
        const activePbd = this.pdfPageBoardData || (this._suspendedPdfBoardState && this._suspendedPdfBoardState.pdfPageBoardData) || null;
        if (activePbd && typeof activePbd.pageNum === 'number') {
          basePage = activePbd.pdfSourcePageNum || activePbd.pageNum;
          if (activePbd.pdfDocUid) {
            slideDocUid = String(activePbd.pdfDocUid);
            refDocUid = slideDocUid;
          }
          if (activePbd.totalPages) pdfTotal = activePbd.totalPages;
        } else if (hasPlaylist) {
          for (let i = Math.min(curIdx, effectiveSlides.length - 1); i >= 0; i--) {
            const s = effectiveSlides[i];
            const spbd = s && (s.pdfPageBoardData || (s.suspendedPdfBoardState && s.suspendedPdfBoardState.pdfPageBoardData));
            if (spbd && typeof spbd.pageNum === 'number') {
              basePage = spbd.pdfSourcePageNum || spbd.pageNum;
              if (spbd.pdfDocUid) {
                slideDocUid = String(spbd.pdfDocUid);
                refDocUid = slideDocUid;
              }
              if (spbd.totalPages) pdfTotal = spbd.totalPages;
              break;
            }
          }
        }
        if (!basePage && this.pdfCurrentPage) {
          basePage = this.pdfCurrentPage;
        }
        const liveDocUid = (this.pdfDoc && this.pdfDoc._graphlyDocUid) ? String(this.pdfDoc._graphlyDocUid) : '';
        const liveMatchedDoc = (slideDocUid && slideDocUid.startsWith('pdfdoc_') && typeof this._getLivePdfDocForUid === 'function')
          ? this._getLivePdfDocForUid(slideDocUid)
          : null;
        if (liveMatchedDoc && liveMatchedDoc.numPages) {
          pdfTotal = liveMatchedDoc.numPages;
        }
        const hasMatchingLivePdfDoc = Boolean(
          !this._suppressStaleIdbPdfForImportedDeck && (
            (this.pdfDoc && (!slideDocUid || liveDocUid === slideDocUid)) ||
            (slideDocUid && slideDocUid.startsWith('pdfdoc_') && typeof this._hasLivePdfSourceForBoard === 'function' && this._hasLivePdfSourceForBoard({ pdfDocUid: slideDocUid }))
          )
        );
        nextPdfPageNum = basePage > 0 ? (basePage + 1) : 0;
        const alreadyInPlaylist = Boolean(
          nextPdfPageNum > 0 &&
          hasPlaylist &&
          effectiveSlides.some((sl) => {
            const spbd = sl && (sl.pdfPageBoardData || (sl.suspendedPdfBoardState && sl.suspendedPdfBoardState.pdfPageBoardData));
            if (!spbd) return false;
            if (refDocUid && spbd.pdfDocUid && spbd.pdfDocUid !== refDocUid) return false;
            return (spbd.pdfSourcePageNum || spbd.pageNum || 0) === nextPdfPageNum;
          })
        );
        canOfferNextPdfPage = Boolean(
          hasMatchingLivePdfDoc &&
          nextPdfPageNum > 0 &&
          (!pdfTotal || nextPdfPageNum <= pdfTotal) &&
          !alreadyInPlaylist
        );
      }
      if (btnMenuNextPdfPage) {
        btnMenuNextPdfPage.style.display = canOfferNextPdfPage ? 'flex' : 'none';
      }
      if (lblMenuNextPdfPage) {
        lblMenuNextPdfPage.textContent = (canOfferNextPdfPage && nextPdfPageNum > 0)
          ? `다음 페이지 (p.${nextPdfPageNum})`
          : '다음 페이지';
      }
      if (iconMenuPickPdf) {
        iconMenuPickPdf.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.95" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="12" y1="18" x2="12" y2="12"/><line x1="9" y1="15" x2="15" y2="15"/></svg>';
      }
      if (lblMenuPickPdf) {
        lblMenuPickPdf.textContent = 'PDF에서 추가';
      }
      const btnMenuAppendCurrent = document.getElementById('btnAddSlideMenuAppendCurrent');
      if (btnMenuAppendCurrent) {
        const canAppendToCurrent = Boolean(
          !isPdfPageMode &&
          !this.isAudioRecording &&
          this.hasAnyWorkspaceContent()
        );
        btnMenuAppendCurrent.style.display = canAppendToCurrent ? 'flex' : 'none';
      }
      if (btnAddSlide) {
        btnAddSlide.title = '캔버스 추가';
      }

      navBar.style.display = 'flex';
      this._syncTopSlideMiniTabUI();
    }
  }.prototype);
  delete _desc.constructor;
  Object.defineProperties(GraphApp.prototype, _desc);
}
