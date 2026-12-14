/**
 * PROJECTSARCHIVE.JS (CLOUD 24/7 EDITION)
 * Đấu nối Tab 5 "Thư mục Các Dự Án Đã Thực Hiện" của V2.5 PRO thẳng vào Google Apps Script
 * + hiển thị ảnh/clip trực tiếp từ Telegram (không cần server.py, không tốn Google Drive).
 */

(function () {
  'use strict';

  const DEFAULT_GAS_API_URL =
    'https://script.google.com/macros/s/AKfycbyh8rtINacdFmNtP7ZtgFxWocBc4ujrtSxhffnDHq7v3nkt5VAv6BfONAS5-vLZnCLu3A/exec';
  const API_STORAGE_KEY = 'ptb_gas_api_url_v1';
  const PWD_STORAGE_KEY = 'ptb_cloud_web_password';

  const SLOT_META = [
    { key: 'weight', label: '⚖️ Ảnh khối lượng' },
    { key: 'bag_size', label: '📏 Ảnh size túi' },
    { key: 'sealed_bag', label: '📦 Ảnh seal túi' },
    { key: 'carton_packing', label: '📥 Ảnh đóng thùng' }
  ];

  const TG_PLACEHOLDER_SVG =
    'data:image/svg+xml;charset=utf-8,' +
    encodeURIComponent(
      '<svg xmlns="http://www.w3.org/2000/svg" width="160" height="120"><rect width="100%" height="100%" fill="#e2e8f0"/><text x="50%" y="52%" dominant-baseline="middle" text-anchor="middle" font-size="12" fill="#64748b">Đang tải ảnh…</text></svg>'
    );

  function resolveApiUrl() {
    const qs = new URLSearchParams(window.location.search);
    const fromQs = (qs.get('api') || '').trim();
    if (fromQs) {
      try { localStorage.setItem(API_STORAGE_KEY, fromQs); } catch (_) {}
      return fromQs;
    }
    if (window.PTB_GAS_API_URL) return String(window.PTB_GAS_API_URL).trim();
    try {
      const saved = (localStorage.getItem(API_STORAGE_KEY) || '').trim();
      if (saved) return saved;
    } catch (_) {}
    return DEFAULT_GAS_API_URL;
  }

  const ArchiveState = {
    apiUrl: resolveApiUrl(),
    password: (function () {
      try { return sessionStorage.getItem(PWD_STORAGE_KEY) || ''; } catch (_) { return ''; }
    })(),
    role: 'viewer',
    authMode: 'viewer',
    mediaStorage: 'telegram_direct',
    projects: [],
    draftCount: 0,
    showDrafts: false,
    filterSearch: '',
    filterFit: 'all',
    viewMode: 'cards',
    editingId: null,
    pendingMedia: [],
    lightboxMedia: [],
    lightboxProjectId: '',
    lightboxIndex: 0,
    lastKnownSignature: '',
    pollTimer: null
  };

  function isAdmin() {
    return ArchiveState.role === 'admin';
  }

  // Cache ảnh/clip lấy trực tiếp từ Telegram
  const tgMediaCache = new Map();
  const tgMediaInFlight = new Map();

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatDisplayDate(dateStr) {
    if (!dateStr) return '--';
    const s = String(dateStr).trim();
    const mIso = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (mIso) return `${mIso[3]}/${mIso[2]}/${mIso[1]}`;
    const mCompact = s.match(/^(\d{4})(\d{2})(\d{2})$/);
    if (mCompact) return `${mCompact[3]}/${mCompact[2]}/${mCompact[1]}`;
    return s;
  }

  function toInputDate(dateStr) {
    const s = String(dateStr || '').trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
    const m = s.match(/^(\d{4})(\d{2})(\d{2})$/);
    if (m) return `${m[1]}-${m[2]}-${m[3]}`;
    return new Date().toISOString().split('T')[0];
  }

  function toYyyymmdd(dateStr) {
    const s = String(dateStr || '').trim();
    const m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (m) return `${m[1]}${m[2]}${m[3]}`;
    const m2 = s.match(/^(\d{8})$/);
    if (m2) return m2[1];
    return new Date().toISOString().slice(0, 10).replace(/-/g, '');
  }

  // --- Modal nhập mật khẩu Cloud (Phân quyền Người xem & Admin) ---
  function ensureAuthOverlay() {
    let el = document.getElementById('cloudAuthOverlay');
    if (el) return el;
    el = document.createElement('div');
    el.id = 'cloudAuthOverlay';
    el.className = 'fixed inset-0 z-[100] hidden flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4';
    el.innerHTML = `
      <div class="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-sm w-full p-6 space-y-4">
        <div class="flex items-center justify-between">
          <h3 id="cloudAuthTitle" class="text-base font-bold text-slate-900">🔒 Đăng nhập Cloud 24/7</h3>
          <button type="button" id="btnCloseCloudAuth" class="text-slate-400 hover:text-slate-700 font-bold text-lg leading-none">×</button>
        </div>
        <p id="cloudAuthDesc" class="text-xs text-slate-500 leading-relaxed">
          • Nhập mật khẩu <strong>Người xem</strong> để xem &amp; lọc dự án.<br>
          • Nhập mật khẩu <strong>Admin</strong> để mở khóa Thêm / Sửa / Xóa &amp; nhập Thùng đề xuất.
        </p>
        <form id="cloudAuthForm" class="space-y-3">
          <input id="cloudAuthInput" type="password" required placeholder="Nhập mật khẩu..."
            class="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" />
          <div id="cloudAuthErr" class="hidden text-xs font-semibold text-rose-600">Mật khẩu chưa đúng, vui lòng thử lại.</div>
          <button type="submit" id="cloudAuthSubmitBtn" class="w-full py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-bold transition">
            Xác nhận &amp; Đồng bộ ngay
          </button>
        </form>
      </div>`;
    document.body.appendChild(el);
    document.getElementById('btnCloseCloudAuth').addEventListener('click', () => el.classList.add('hidden'));
    document.getElementById('cloudAuthForm').addEventListener('submit', async e => {
      e.preventDefault();
      const inp = document.getElementById('cloudAuthInput');
      const errEl = document.getElementById('cloudAuthErr');
      const prevPwd = ArchiveState.password;
      ArchiveState.password = (inp.value || '').trim();
      try { sessionStorage.setItem(PWD_STORAGE_KEY, ArchiveState.password); } catch (_) {}
      errEl.classList.add('hidden');

      const ok = await fetchProjects(false);
      if (!ok) {
        ArchiveState.password = prevPwd;
        try { sessionStorage.setItem(PWD_STORAGE_KEY, prevPwd); } catch (_) {}
        errEl.textContent = 'Mật khẩu chưa đúng, vui lòng thử lại.';
        errEl.classList.remove('hidden');
        return;
      }

      if (ArchiveState.authMode === 'admin' && !isAdmin()) {
        errEl.textContent = 'Đây là mật khẩu Người xem. Hãy nhập mật khẩu Admin (WEB_ADMIN_PASSWORD) để mở quyền chỉnh sửa!';
        errEl.classList.remove('hidden');
        return;
      }

      inp.value = '';
      el.classList.add('hidden');
      if (typeof window.showToast === 'function') {
        window.showToast(
          isAdmin() ? '👑 Đã mở khóa quyền Admin (Chỉnh sửa & Nhập thùng đề xuất)!' : '👁️ Đã đăng nhập chế độ Người xem.',
          'success'
        );
      }
    });
    return el;
  }

  function showAuthOverlay(mode = 'viewer') {
    ArchiveState.authMode = mode;
    const el = ensureAuthOverlay();
    const titleEl = document.getElementById('cloudAuthTitle');
    const descEl = document.getElementById('cloudAuthDesc');
    const inp = document.getElementById('cloudAuthInput');
    const errEl = document.getElementById('cloudAuthErr');
    if (errEl) errEl.classList.add('hidden');
    if (inp) inp.value = '';

    if (mode === 'admin') {
      if (titleEl) titleEl.textContent = '👑 Đăng nhập quyền Admin';
      if (descEl) {
        descEl.innerHTML =
          'Nhập mật khẩu <strong>Admin</strong> (<code>WEB_ADMIN_PASSWORD</code> trong Apps Script) để mở quyền Thêm / Sửa / Xóa và nhập cột <strong>Thùng Đề Xuất</strong>.';
      }
      if (inp) inp.placeholder = 'Nhập mật khẩu Admin...';
    } else {
      if (titleEl) titleEl.textContent = '🔒 Đăng nhập Cloud 24/7';
      if (descEl) {
        descEl.innerHTML =
          '• Nhập mật khẩu <strong>Người xem</strong> để xem &amp; lọc dự án.<br>• Nhập mật khẩu <strong>Admin</strong> để mở quyền chỉnh sửa &amp; nhập Thùng đề xuất.';
      }
      if (inp) inp.placeholder = 'Nhập mật khẩu Người xem hoặc Admin...';
    }

    el.classList.remove('hidden');
    setTimeout(() => inp?.focus(), 50);
  }

  // --- Gửi POST text/plain tới Google Apps Script (tránh lỗi CORS preflight) ---
  async function gasPost(payload) {
    const resp = await fetch(ArchiveState.apiUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(Object.assign({}, payload, { key: ArchiveState.password }))
    });
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const data = await resp.json();
    if (data.auth_required) {
      showAuthOverlay('viewer');
      throw new Error('Cần nhập mật khẩu Cloud 24/7');
    }
    if (data.admin_required) {
      showAuthOverlay('admin');
      throw new Error(data.error || 'Chỉ Admin mới có quyền chỉnh sửa!');
    }
    if (data.error) throw new Error(data.error);
    return data;
  }

  // --- Chuyển đổi bản ghi từ Google Sheets sang định dạng V2.5 PRO ---
  function mapGasItemToProject(item) {
    const media = [];
    SLOT_META.forEach(sm => {
      const arr = (item.photo_slots && item.photo_slots[sm.key]) || [];
      arr.forEach((ph, idx) => {
        media.push({
          type: 'image',
          source: ph.source || (String(ph.id || '').startsWith('tg:') ? 'telegram' : 'drive'),
          tg_file_id: ph.tg_file_id || (String(ph.id || '').startsWith('tg:') ? String(ph.id).slice(3) : ''),
          url: ph.thumb || ph.full || '',
          full: ph.full || ph.thumb || '',
          download: ph.download || ph.full || '',
          name: `${sm.label} #${idx + 1}`,
          slotLabel: sm.label
        });
      });
    });

    (item.video_items || []).forEach((v, idx) => {
      media.push({
        type: 'video',
        source: v.source || (String(v.id || '').startsWith('tg:') ? 'telegram' : 'drive'),
        tg_file_id: v.tg_file_id || (String(v.id || '').startsWith('tg:') ? String(v.id).slice(3) : ''),
        url: v.preview || '',
        preview: v.preview || '',
        download: v.download || '',
        name: `🎬 Clip đóng thùng #${idx + 1}`,
        slotLabel: `🎬 Clip #${idx + 1}`
      });
    });

    const fit = item.carton_fit || 'unknown';
    const evalText =
      fit === 'fit'
        ? 'Vừa chuẩn quy cách'
        : fit === 'not_fit'
          ? 'Không vừa — Cần đổi kích thước thùng'
          : 'Đang đánh giá';

    return {
      id: String(item.id),
      rawId: Number(item.id),
      date: toInputDate(item.test_date),
      rawDate: String(item.test_date || ''),
      projectName: item.project_name || 'Chưa rõ tên dự án',
      bagType: item.bag_type || '--',
      bagSize: item.bag_size || '--',
      bagWeight: item.bag_weight || '--',
      bagsPerCarton: item.bags_per_carton || '--',
      cartonSize: item.trial_carton_size || '--',
      cartonFit: fit,
      cartonEvaluation: evalText,
      suggestedCartonSize: item.required_carton_size || '',
      notes: item.notes || '',
      driveFolderUrl: item.drive_folder_url || '',
      media,
      status: 'published',
      source: 'telegram',
      sender: '',
      updatedAt: item.created_at || ''
    };
  }

  // --- Tải ảnh / clip trực tiếp từ Telegram qua proxy Apps Script ---
  async function fetchTelegramMedia(tgFileId) {
    if (!tgFileId) return null;
    if (tgMediaCache.has(tgFileId)) return tgMediaCache.get(tgFileId);
    if (tgMediaInFlight.has(tgFileId)) return tgMediaInFlight.get(tgFileId);

    const p = (async () => {
      try {
        const params = new URLSearchParams({ action: 'tg_media', file_id: tgFileId });
        if (ArchiveState.password) params.set('key', ArchiveState.password);
        const resp = await fetch(`${ArchiveState.apiUrl}?${params.toString()}`);
        if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
        const data = await resp.json();
        if (!data || !data.ok || !data.data_url) {
          return {
            ok: false,
            too_large: Boolean(data && data.too_large),
            error: (data && data.error) || 'Không tải được từ Telegram'
          };
        }
        const entry = { ok: true, data_url: data.data_url, mime: data.mime || 'image/jpeg' };
        tgMediaCache.set(tgFileId, entry);
        return entry;
      } catch (err) {
        return { ok: false, error: err.message };
      } finally {
        tgMediaInFlight.delete(tgFileId);
      }
    })();

    tgMediaInFlight.set(tgFileId, p);
    return p;
  }

  let hydrateRunSeq = 0;
  function hydrateTelegramImages() {
    const seq = ++hydrateRunSeq;
    const imgs = Array.from(document.querySelectorAll('#tabProjects img[data-tg-id]'));
    if (!imgs.length) return;
    let cursor = 0;
    const MAX_CONCURRENT = 4;

    async function worker() {
      while (cursor < imgs.length && seq === hydrateRunSeq) {
        const img = imgs[cursor++];
        const fid = img.getAttribute('data-tg-id');
        if (!fid) continue;
        const res = await fetchTelegramMedia(fid);
        if (seq !== hydrateRunSeq) return;
        if (res && res.ok && res.data_url) {
          img.src = res.data_url;
          img.removeAttribute('data-tg-id');
        }
      }
    }

    for (let i = 0; i < Math.min(MAX_CONCURRENT, imgs.length); i++) {
      worker();
    }
  }

  // --- Cập nhật giao diện theo Phân quyền (Người xem vs Admin) ---
  function updateRoleUI() {
    const admin = isAdmin();
    const badge = document.getElementById('webRoleBadge');
    const toggleBtn = document.getElementById('btnToggleAdminLogin');
    const btnSaveSpec = document.getElementById('btnSaveSpecToProjects');
    const btnNewProj = document.getElementById('btnOpenNewProjectModal');
    const thActions = document.getElementById('thTableActions');

    if (badge) {
      if (admin) {
        badge.className =
          'inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-bold bg-amber-400/20 border border-amber-400 text-amber-200';
        badge.textContent = '👑 Quyền Admin (Chỉnh sửa)';
      } else {
        badge.className =
          'inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-bold bg-slate-800/90 border border-slate-600 text-slate-200';
        badge.textContent = '👁️ Chế độ Người xem';
      }
    }

    if (toggleBtn) {
      if (admin) {
        toggleBtn.className =
          'text-xs bg-slate-700 hover:bg-slate-600 text-amber-200 border border-amber-400/50 px-3.5 py-2 rounded-xl font-bold shadow transition';
        toggleBtn.textContent = '🔓 Thoát Admin';
      } else {
        toggleBtn.className =
          'text-xs bg-amber-500 hover:bg-amber-400 text-slate-950 px-3.5 py-2 rounded-xl font-bold shadow transition';
        toggleBtn.textContent = '🔑 Đăng nhập Admin';
      }
    }

    if (btnSaveSpec) btnSaveSpec.classList.toggle('hidden', !admin);
    if (btnNewProj) btnNewProj.classList.toggle('hidden', !admin);
    if (thActions) thActions.classList.toggle('hidden', !admin);
  }

  function updateStatFilterCardsUI() {
    const active = ArchiveState.filterFit || 'all';
    document.querySelectorAll('#tabProjects [data-stat-filter]').forEach(btn => {
      const val = btn.getAttribute('data-stat-filter');
      const isSelected = val === active;
      if (val === 'all') {
        btn.className = isSelected
          ? 'stat-filter-card text-left bg-slate-50 p-4 rounded-2xl border-2 border-slate-900 ring-2 ring-slate-900/15 shadow-md transition cursor-pointer'
          : 'stat-filter-card text-left bg-white p-4 rounded-2xl border border-slate-200 shadow-sm hover:border-slate-400 hover:shadow-md transition cursor-pointer';
      } else if (val === 'fit') {
        btn.className = isSelected
          ? 'stat-filter-card text-left bg-emerald-50/70 p-4 rounded-2xl border-2 border-emerald-600 ring-2 ring-emerald-500/20 shadow-md transition cursor-pointer'
          : 'stat-filter-card text-left bg-white p-4 rounded-2xl border border-emerald-200 shadow-sm hover:border-emerald-400 hover:shadow-md transition cursor-pointer';
      } else if (val === 'not_fit') {
        btn.className = isSelected
          ? 'stat-filter-card text-left bg-rose-50/70 p-4 rounded-2xl border-2 border-rose-600 ring-2 ring-rose-500/20 shadow-md transition cursor-pointer'
          : 'stat-filter-card text-left bg-white p-4 rounded-2xl border border-rose-200 shadow-sm hover:border-rose-400 hover:shadow-md transition cursor-pointer';
      }
    });
  }

  function applyStatFilter(fitVal) {
    ArchiveState.filterFit = fitVal || 'all';
    const sel = document.getElementById('projectsFitFilterSelect');
    if (sel) sel.value = ArchiveState.filterFit;
    updateStatFilterCardsUI();
    renderProjectsView();
  }

  // --- Admin: Lưu nhanh trạng thái Vừa / Không vừa & Size thùng đề xuất ---
  async function quickUpdateCartonFit(projectId, newFit) {
    if (!isAdmin()) {
      showAuthOverlay('admin');
      return;
    }
    const proj = ArchiveState.projects.find(p => p.id === String(projectId));
    if (!proj) return;
    try {
      const updates = { carton_fit: newFit };
      if (newFit === 'fit') updates.required_carton_size = '';
      await gasPost({ api_action: 'update', id: Number(projectId), updates });
      await fetchProjects(false);
      if (typeof window.showToast === 'function') {
        window.showToast(
          newFit === 'fit'
            ? `✅ Đã đánh dấu #${projectId} là Thùng Vừa!`
            : `⚠ Đã đánh dấu #${projectId} là Không Vừa — hãy nhập size thùng đề xuất!`,
          'success'
        );
      }
    } catch (err) {
      alert('Không cập nhật được: ' + err.message);
    }
  }

  async function quickSaveSuggestedCarton(projectId, btnEl) {
    if (!isAdmin()) {
      showAuthOverlay('admin');
      return;
    }
    const input = document.querySelector(`[data-suggested-input="${CSS.escape(String(projectId))}"]`);
    const val = (input ? input.value : '').trim();
    if (btnEl) btnEl.disabled = true;
    try {
      await gasPost({
        api_action: 'update',
        id: Number(projectId),
        updates: { carton_fit: 'not_fit', required_carton_size: val }
      });
      await fetchProjects(false);
      if (typeof window.showToast === 'function') {
        window.showToast(`✅ Đã lưu thùng đề xuất cho dự án #${projectId}!`, 'success');
      }
    } catch (err) {
      alert('Không lưu được thùng đề xuất: ' + err.message);
    } finally {
      if (btnEl) btnEl.disabled = false;
    }
  }

  // --- Gọi Cloud API lấy danh sách dự án ---
  async function fetchProjects(silent = false) {
    try {
      const params = new URLSearchParams({ action: 'list' });
      if (ArchiveState.password) params.set('key', ArchiveState.password);
      const resp = await fetch(`${ArchiveState.apiUrl}?${params.toString()}`, { cache: 'no-store' });
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const data = await resp.json();

      if (data.auth_required) {
        updateBotBadgeUI({ connected: false, lastError: 'Cần nhập mật khẩu Cloud 24/7' });
        if (!silent) showAuthOverlay('viewer');
        return false;
      }
      if (!data.ok) throw new Error(data.error || 'Lỗi phản hồi Cloud');

      const prevRole = ArchiveState.role;
      ArchiveState.role = data.role === 'admin' ? 'admin' : 'viewer';
      ArchiveState.mediaStorage = data.media_storage || 'telegram_direct';
      updateRoleUI();
      updateBotBadgeUI({
        connected: true,
        botUsername: 'test_tui_baobi_bot',
        mode: data.media_storage === 'google_drive' ? 'Cloud 24/7 • Google Drive' : 'Cloud 24/7 • Ảnh trực tiếp Telegram'
      });

      const mapped = (data.items || []).map(mapGasItemToProject);
      const sig = JSON.stringify(
        mapped.map(p => `${p.id}_${p.projectName}_${p.cartonFit}_${p.suggestedCartonSize}_${p.updatedAt}_${p.media.length}`)
      );
      const isChanged = sig !== ArchiveState.lastKnownSignature || prevRole !== ArchiveState.role;
      const hadPrevious = ArchiveState.lastKnownSignature !== '';

      ArchiveState.projects = mapped;
      ArchiveState.draftCount = 0;
      ArchiveState.lastKnownSignature = sig;

      updateProjectCountBadge();
      updateStatFilterCardsUI();
      if (isChanged || !silent) {
        renderProjectsView();
        if (isChanged && hadPrevious && prevRole === ArchiveState.role && typeof window.showToast === 'function') {
          window.showToast('📩 Đã tự động đồng bộ dự án & ảnh mới từ Telegram!', 'success');
        }
      }
      return true;
    } catch (err) {
      updateBotBadgeUI({ connected: false, lastError: err.message || 'Lỗi kết nối Cloud 24/7' });
      return false;
    }
  }

  async function triggerManualSync() {
    const btn = document.getElementById('btnSyncTelegramNow');
    if (btn) btn.disabled = true;
    try {
      const ok = await fetchProjects(false);
      if (ok && typeof window.showToast === 'function') {
        window.showToast(`✅ Đã đồng bộ ${ArchiveState.projects.length} dự án mới nhất từ Cloud 24/7!`, 'success');
      }
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  function updateProjectCountBadge() {
    const count = ArchiveState.projects.length;
    const navBadge = document.getElementById('navProjectsCountBadge');
    if (navBadge) navBadge.textContent = count;

    const draftBadge = document.getElementById('draftCountBadge');
    if (draftBadge) {
      draftBadge.textContent = 0;
      draftBadge.className = 'ml-1 px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-slate-200 text-slate-600';
    }

    const totalEl = document.getElementById('statProjectsTotal');
    const fitEl = document.getElementById('statProjectsFit');
    const notFitEl = document.getElementById('statProjectsNotFit');

    const fitCount = ArchiveState.projects.filter(p => p.cartonFit === 'fit').length;
    const notFitCount = ArchiveState.projects.filter(p => p.cartonFit === 'not_fit').length;

    if (totalEl) totalEl.textContent = count;
    if (fitEl) fitEl.textContent = fitCount;
    if (notFitEl) notFitEl.textContent = notFitCount;
  }

  function updateBotBadgeUI(botStatus) {
    const dot = document.getElementById('botStatusDot');
    const label = document.getElementById('botStatusLabel');
    const linkEl = document.getElementById('botTelegramDirectLink');
    if (!dot || !label) return;

    if (botStatus && botStatus.connected) {
      dot.className = 'w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse';
      label.textContent = botStatus.mode || 'Cloud 24/7 • @test_tui_baobi_bot';
      if (linkEl && botStatus.botUsername) {
        linkEl.href = `https://t.me/${botStatus.botUsername}`;
        linkEl.textContent = `Mở @${botStatus.botUsername}`;
      }
    } else {
      dot.className = 'w-2.5 h-2.5 rounded-full bg-amber-400';
      label.textContent = botStatus?.lastError ? `Chờ kết nối (${botStatus.lastError})` : 'Đang kết nối Cloud 24/7...';
    }
  }

  // --- Lọc danh sách ---
  function getFilteredProjects() {
    const q = ArchiveState.filterSearch.trim().toLowerCase();
    return ArchiveState.projects.filter(p => {
      if (ArchiveState.filterFit !== 'all' && p.cartonFit !== ArchiveState.filterFit) {
        return false;
      }
      if (!q) return true;
      const hay = [
        p.id,
        p.date,
        p.rawDate,
        p.projectName,
        p.bagType,
        p.bagSize,
        p.bagWeight,
        p.bagsPerCarton,
        p.cartonSize,
        p.cartonEvaluation,
        p.suggestedCartonSize,
        p.notes
      ]
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }

  function buildFitBadgeHtml(p) {
    if (p.cartonFit === 'fit') {
      return `<span class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200">✔ Vừa Thùng</span>`;
    }
    if (p.cartonFit === 'not_fit') {
      return `<span class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-rose-100 text-rose-800 border border-rose-200">✘ Không Vừa</span>`;
    }
    return `<span class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-amber-100 text-amber-800 border border-amber-200">⏳ Đang Đánh Giá</span>`;
  }

  function renderImgTag(m, cls, altText) {
    if (m.source === 'telegram' && m.tg_file_id) {
      const cached = tgMediaCache.get(m.tg_file_id);
      if (cached && cached.ok && cached.data_url) {
        return `<img src="${cached.data_url}" alt="${escapeHtml(altText || '')}" class="${cls}" loading="lazy">`;
      }
      return `<img data-tg-id="${escapeHtml(m.tg_file_id)}" src="${TG_PLACEHOLDER_SVG}" alt="${escapeHtml(altText || '')}" class="${cls}" loading="lazy">`;
    }
    return `<img src="${escapeHtml(m.url)}" alt="${escapeHtml(altText || '')}" class="${cls}" loading="lazy">`;
  }

  // --- Render Giao diện Thư mục Dự án ---
  function renderProjectsView() {
    const cardsContainer = document.getElementById('projectsCardsContainer');
    const tableWrapper = document.getElementById('projectsTableWrapper');
    const tableBody = document.getElementById('projectsTableBody');
    const emptyState = document.getElementById('projectsEmptyState');

    if (!cardsContainer || !tableBody) return;

    const list = getFilteredProjects();

    if (list.length === 0) {
      cardsContainer.innerHTML = '';
      tableBody.innerHTML = '';
      cardsContainer.classList.add('hidden');
      tableWrapper.classList.add('hidden');
      emptyState.classList.remove('hidden');
      return;
    }

    emptyState.classList.add('hidden');

    if (ArchiveState.viewMode === 'table') {
      cardsContainer.classList.add('hidden');
      tableWrapper.classList.remove('hidden');
      renderTableRows(list, tableBody);
    } else {
      tableWrapper.classList.add('hidden');
      cardsContainer.classList.remove('hidden');
      renderCardsGrid(list, cardsContainer);
    }

    if (window.lucide) {
      window.lucide.createIcons();
    }
    hydrateTelegramImages();
  }

  function renderCardsGrid(list, container) {
    container.innerHTML = list
      .map(p => {
        const media = p.media || [];
        const firstImage = media.find(m => m.type === 'image');
        const firstMedia = firstImage || media[0];
        const firstIdx = firstMedia ? media.indexOf(firstMedia) : 0;
        const imgCount = media.filter(m => m.type === 'image').length;
        const vidCount = media.filter(m => m.type === 'video').length;

        let coverHtml = '';
        if (firstMedia) {
          if (firstMedia.type === 'video') {
            coverHtml = `
              <div class="relative h-48 bg-slate-900 cursor-pointer group overflow-hidden flex items-center justify-center" data-open-gallery="${escapeHtml(p.id)}" data-media-idx="${firstIdx}">
                <div class="flex flex-col items-center gap-2 text-white">
                  <span class="w-12 h-12 rounded-full bg-white/90 text-slate-900 flex items-center justify-center shadow-lg font-bold text-lg">▶</span>
                  <span class="text-xs font-semibold opacity-90">Bấm để phát Clip đóng thùng</span>
                </div>
              </div>`;
          } else {
            coverHtml = `
              <div class="relative h-48 bg-slate-100 cursor-pointer group overflow-hidden" data-open-gallery="${escapeHtml(p.id)}" data-media-idx="${firstIdx}">
                ${renderImgTag(firstMedia, 'w-full h-full object-cover group-hover:scale-105 transition duration-300', p.projectName)}
              </div>`;
          }
        } else {
          coverHtml = `
            <div class="h-32 bg-gradient-to-br from-slate-100 to-slate-200 flex flex-col items-center justify-center text-slate-400 text-xs">
              <span>Chưa có ảnh / clip đính kèm</span>
            </div>`;
        }

        let thumbsHtml = '';
        if (media.length > 1) {
          thumbsHtml = `
            <div class="flex items-center gap-1.5 px-4 pt-2.5 overflow-x-auto">
              ${media
                .slice(0, 6)
                .map((m, idx) => {
                  if (m.type === 'video') {
                    return `<button type="button" data-open-gallery="${escapeHtml(p.id)}" data-media-idx="${idx}" class="relative w-11 h-11 rounded-lg bg-slate-900 text-white text-[10px] font-bold flex-shrink-0 flex items-center justify-center border border-slate-300 hover:border-blue-500">▶ Clip</button>`;
                  }
                  return `<button type="button" data-open-gallery="${escapeHtml(p.id)}" data-media-idx="${idx}" class="w-11 h-11 rounded-lg overflow-hidden flex-shrink-0 border border-slate-200 hover:border-blue-500">${renderImgTag(m, 'w-full h-full object-cover', m.name)}</button>`;
                })
                .join('')}
              ${media.length > 6 ? `<span class="text-[11px] font-bold text-slate-500 pl-1">+${media.length - 6}</span>` : ''}
            </div>`;
        }

        const hasTgDirect = media.some(m => m.source === 'telegram');
        const sourceBadge = hasTgDirect
          ? `<span class="px-2 py-0.5 rounded bg-sky-100 text-sky-700 font-semibold text-[10px]">Telegram trực tiếp</span>`
          : `<span class="px-2 py-0.5 rounded bg-emerald-100 text-emerald-700 font-semibold text-[10px]">Cloud 24/7</span>`;

        const weightAndPack =
          p.bagsPerCarton && p.bagsPerCarton !== '--'
            ? `${escapeHtml(p.bagWeight)} <span class="text-blue-700 font-bold">(${escapeHtml(p.bagsPerCarton)})</span>`
            : escapeHtml(p.bagWeight);

        const admin = isAdmin();
        const adminFitToggleHtml = admin
          ? `<div class="mt-2 flex items-center gap-1.5 text-[11px]">
               <button type="button" data-quick-fit="${escapeHtml(p.id)}" data-fit-val="fit" class="px-2 py-0.5 rounded-lg font-bold border transition ${
                 p.cartonFit === 'fit'
                   ? 'bg-emerald-600 text-white border-emerald-600'
                   : 'bg-white text-emerald-700 border-emerald-200 hover:bg-emerald-50'
               }">✔ Vừa</button>
               <button type="button" data-quick-fit="${escapeHtml(p.id)}" data-fit-val="not_fit" class="px-2 py-0.5 rounded-lg font-bold border transition ${
                 p.cartonFit === 'not_fit'
                   ? 'bg-rose-600 text-white border-rose-600'
                   : 'bg-white text-rose-700 border-rose-200 hover:bg-rose-50'
               }">✘ Không vừa</button>
             </div>`
          : '';

        const notFitSuggestionBox =
          p.cartonFit === 'not_fit'
            ? admin
              ? `<div class="mt-2 p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-xs space-y-1.5">
                   <div class="font-bold text-rose-800">⚠ Thùng không vừa — Nhập thùng đề xuất:</div>
                   <div class="flex items-center gap-1.5">
                     <input type="text" data-suggested-input="${escapeHtml(p.id)}" value="${escapeHtml(p.suggestedCartonSize || '')}" placeholder="VD: 44 x 32 x 29 cm"
                       class="flex-1 min-w-0 bg-white border border-rose-300 rounded-lg px-2.5 py-1 text-xs font-mono text-slate-900 focus:outline-none focus:ring-2 focus:ring-rose-400">
                     <button type="button" data-save-suggested="${escapeHtml(p.id)}" class="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-bold text-[11px] whitespace-nowrap transition">
                       Lưu
                     </button>
                   </div>
                 </div>`
              : `<div class="mt-2 p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-xs">
                   <div class="font-bold text-rose-800">⚠ Thùng không vừa</div>
                   <div class="text-rose-700 mt-0.5">👉 <strong>Thùng đề xuất:</strong> <span class="font-mono font-bold underline">${escapeHtml(p.suggestedCartonSize || 'Chưa cập nhật')}</span></div>
                 </div>`
            : `<div class="mt-2 p-2 rounded-xl bg-emerald-50/70 border border-emerald-200/80 text-[11px] text-emerald-800">
                 <strong>Đánh giá thùng:</strong> ${escapeHtml(p.cartonEvaluation)}
               </div>`;

        return `
          <article class="bg-white rounded-2xl border border-slate-200 shadow-sm hover:shadow-md transition overflow-hidden flex flex-col">
            <div class="relative">
              ${coverHtml}
              <div class="absolute top-2.5 left-2.5 flex items-center gap-1.5">
                ${buildFitBadgeHtml(p)}
              </div>
              ${
                media.length > 0
                  ? `<div class="absolute bottom-2 right-2 bg-slate-900/80 text-white text-[10px] font-semibold px-2 py-0.5 rounded-md backdrop-blur-sm">
                       ${imgCount > 0 ? `📷 ${imgCount} ảnh` : ''} ${vidCount > 0 ? `🎬 ${vidCount} clip` : ''}
                     </div>`
                  : ''
              }
            </div>

            ${thumbsHtml}

            <div class="p-4 flex-1 flex flex-col justify-between space-y-3">
              <div>
                <div class="flex items-center justify-between gap-2 text-[11px] text-slate-400 mb-1">
                  <span class="font-semibold text-slate-500">📅 ${escapeHtml(formatDisplayDate(p.date))}</span>
                  ${sourceBadge}
                </div>
                <h3 class="text-sm font-bold text-slate-900 leading-snug">${escapeHtml(p.projectName)}</h3>

                <div class="mt-3 grid grid-cols-2 gap-2 text-xs bg-slate-50 p-3 rounded-xl border border-slate-100">
                  <div>
                    <span class="text-[10px] text-slate-400 block">Loại Túi</span>
                    <strong class="text-slate-800">${escapeHtml(p.bagType)}</strong>
                  </div>
                  <div>
                    <span class="text-[10px] text-slate-400 block">Size Túi</span>
                    <strong class="text-slate-800 font-mono">${escapeHtml(p.bagSize)}</strong>
                  </div>
                  <div>
                    <span class="text-[10px] text-slate-400 block">KL Túi (Túi / Thùng)</span>
                    <span class="text-slate-800 font-semibold">${weightAndPack}</span>
                  </div>
                  <div>
                    <span class="text-[10px] text-slate-400 block">Size Thùng Thử</span>
                    <strong class="text-slate-800 font-mono">${escapeHtml(p.cartonSize)}</strong>
                  </div>
                </div>

                ${adminFitToggleHtml}
                ${notFitSuggestionBox}

                ${
                  p.notes
                    ? `<p class="mt-2 text-[11px] text-slate-500 italic line-clamp-2">📝 ${escapeHtml(p.notes)}</p>`
                    : ''
                }
              </div>

              <div class="pt-2.5 border-t border-slate-100 flex items-center justify-between text-xs">
                <span class="text-[10px] font-mono text-slate-400">#${escapeHtml(p.id)}</span>
                ${
                  admin
                    ? `<div class="flex items-center gap-1.5">
                         <button type="button" data-edit-project="${escapeHtml(p.id)}" class="text-blue-600 hover:text-blue-800 font-semibold px-2 py-1 rounded hover:bg-blue-50 transition">Sửa</button>
                         <button type="button" data-delete-project="${escapeHtml(p.id)}" class="text-rose-600 hover:text-rose-800 font-semibold px-2 py-1 rounded hover:bg-rose-50 transition">Xóa</button>
                       </div>`
                    : `<span class="text-[10px] text-slate-400">Chỉ xem</span>`
                }
              </div>
            </div>
          </article>
        `;
      })
      .join('');
  }

  function renderTableRows(list, tbody) {
    const admin = isAdmin();
    const thActions = document.getElementById('thTableActions');
    if (thActions) thActions.classList.toggle('hidden', !admin);

    tbody.innerHTML = list
      .map(p => {
        const media = p.media || [];
        const fitCellHtml = admin
          ? `<div class="flex flex-col gap-1">
               <div class="flex items-center gap-1">
                 <button type="button" data-quick-fit="${escapeHtml(p.id)}" data-fit-val="fit" class="px-2 py-0.5 rounded-md text-[11px] font-bold border transition ${
                   p.cartonFit === 'fit'
                     ? 'bg-emerald-600 text-white border-emerald-600'
                     : 'bg-white text-emerald-700 border-emerald-200 hover:bg-emerald-50'
                 }">✔ Vừa</button>
                 <button type="button" data-quick-fit="${escapeHtml(p.id)}" data-fit-val="not_fit" class="px-2 py-0.5 rounded-md text-[11px] font-bold border transition ${
                   p.cartonFit === 'not_fit'
                     ? 'bg-rose-600 text-white border-rose-600'
                     : 'bg-white text-rose-700 border-rose-200 hover:bg-rose-50'
                 }">✘ Không vừa</button>
               </div>
             </div>`
          : buildFitBadgeHtml(p);

        let suggestedCellHtml = `<span class="text-slate-400 text-[11px]">—</span>`;
        if (p.cartonFit === 'not_fit') {
          suggestedCellHtml = admin
            ? `<div class="flex items-center gap-1 min-w-[190px]">
                 <input type="text" data-suggested-input="${escapeHtml(p.id)}" value="${escapeHtml(p.suggestedCartonSize || '')}" placeholder="Nhập thùng đề xuất..."
                   class="w-full bg-rose-50/70 border border-rose-300 rounded-lg px-2 py-1 text-[11px] font-mono text-slate-900 focus:outline-none focus:ring-2 focus:ring-rose-400">
                 <button type="button" data-save-suggested="${escapeHtml(p.id)}" class="px-2 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-bold text-[11px] whitespace-nowrap transition">
                   Lưu
                 </button>
               </div>`
            : `<span class="font-mono font-bold text-rose-700">${escapeHtml(p.suggestedCartonSize || 'Chưa đề xuất')}</span>`;
        }

        const mediaBtn =
          media.length > 0
            ? `<button type="button" data-open-gallery="${escapeHtml(p.id)}" data-media-idx="0" class="px-2.5 py-1 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 font-semibold text-[11px]">Xem ${media.length} tệp</button>`
            : `<span class="text-slate-400 text-[11px]">--</span>`;

        const actionsTd = admin
          ? `<td class="p-3 text-right whitespace-nowrap">
               <button type="button" data-edit-project="${escapeHtml(p.id)}" class="text-blue-600 hover:underline font-semibold mr-2">Sửa</button>
               <button type="button" data-delete-project="${escapeHtml(p.id)}" class="text-rose-600 hover:underline font-semibold">Xóa</button>
             </td>`
          : '';

        return `
          <tr class="border-b border-slate-100 hover:bg-slate-50/80 transition">
            <td class="p-3 whitespace-nowrap font-semibold text-slate-700">${escapeHtml(formatDisplayDate(p.date))}</td>
            <td class="p-3">
              <div class="font-bold text-slate-900">${escapeHtml(p.projectName)}</div>
              <div class="text-[10px] text-slate-400 font-mono">#${escapeHtml(p.id)} • Cloud 24/7</div>
            </td>
            <td class="p-3">${escapeHtml(p.bagType)}</td>
            <td class="p-3 font-mono font-semibold">${escapeHtml(p.bagSize)}</td>
            <td class="p-3">
              <div class="font-semibold">${escapeHtml(p.bagWeight)}</div>
              <div class="text-[11px] text-blue-600 font-bold">${escapeHtml(p.bagsPerCarton)}</div>
            </td>
            <td class="p-3 font-mono font-semibold">${escapeHtml(p.cartonSize)}</td>
            <td class="p-3">${fitCellHtml}</td>
            <td class="p-3">${suggestedCellHtml}</td>
            <td class="p-3">${mediaBtn}</td>
            ${actionsTd}
          </tr>
        `;
      })
      .join('');
  }

  // --- Modal Thêm / Sửa Dự Án hoặc Chốt Nhanh Từ Kết Quả Mô Phỏng Hiện Tại ---
  function openProjectModal(project = null) {
    const modal = document.getElementById('modalProjectForm');
    if (!modal) return;

    ArchiveState.editingId = project && project.id ? project.id : null;
    ArchiveState.pendingMedia = project && project.media ? JSON.parse(JSON.stringify(project.media)) : [];

    document.getElementById('modalProjectTitle').textContent = ArchiveState.editingId
      ? `Chỉnh Sửa Dự Án (#${ArchiveState.editingId})`
      : 'Lưu Dự Án Đã Thực Hiện Mới (Cloud 24/7)';

    const today = new Date().toISOString().split('T')[0];
    document.getElementById('prjDateInput').value = project?.date || today;
    document.getElementById('prjNameInput').value = project?.projectName || '';
    document.getElementById('prjBagTypeInput').value = project?.bagType && project.bagType !== '--' ? project.bagType : 'Túi Doypack Zipper';
    document.getElementById('prjBagSizeInput').value = project?.bagSize && project.bagSize !== '--' ? project.bagSize : '';
    document.getElementById('prjBagWeightInput').value = project?.bagWeight && project.bagWeight !== '--' ? project.bagWeight : '';
    document.getElementById('prjBagsPerCartonInput').value = project?.bagsPerCarton && project.bagsPerCarton !== '--' ? project.bagsPerCarton : '';
    document.getElementById('prjCartonSizeInput').value = project?.cartonSize && project.cartonSize !== '--' ? project.cartonSize : '';
    document.getElementById('prjCartonFitSelect').value = project?.cartonFit === 'not_fit' ? 'not_fit' : 'fit';
    document.getElementById('prjEvaluationInput').value = project?.cartonEvaluation || '';
    document.getElementById('prjSuggestedCartonInput').value = project?.suggestedCartonSize || '';
    document.getElementById('prjNotesInput').value = project?.notes || '';

    toggleSuggestedCartonRow();
    renderPendingMediaPreview();
    modal.classList.remove('hidden');
  }

  function openModalFromCurrentSimulation() {
    const st = window.AppState;
    if (!st) {
      openProjectModal(null);
      return;
    }

    const bagTypeObj = window.APP_CONFIG?.BAG_TYPES?.[st.bag.typeId?.toUpperCase()];
    const fruitList = window.APP_CONFIG?.DENSITY_PRESETS || [];
    const fruit = fruitList.find(f => f.id === st.bag.presetId);

    const gussetPart = st.bag.typeId === 'doypack_zipper' && st.bag.gusset ? ` x ${st.bag.gusset}` : '';
    const bagSizeStr = `${st.bag.flatWidth} x ${st.bag.flatHeight}${gussetPart} mm`;

    const cRes = st.cartonResult;
    const c = cRes?.carton;
    const cartonSizeStr = c
      ? `${c.outerLength} x ${c.outerWidth} x ${c.outerHeight} mm`
      : '';

    const isFit = cRes ? Boolean(cRes.isFit) : true;
    let suggestedSize = '';
    if (!isFit && st.bagResult && window.CartonOptimizer) {
      const sug = window.CartonOptimizer.suggestCartonDimensions(
        st.bagResult,
        st.carton.targetBags || 20,
        '5 Lớp BC (7mm)',
        st.carton.packingPreference || 'all'
      );
      if (sug) {
        suggestedSize = `${sug.outerLength} x ${sug.outerWidth} x ${sug.outerHeight} mm`;
      }
    }

    const draft = {
      id: null,
      date: new Date().toISOString().split('T')[0],
      projectName:
        document.getElementById('specOrderNameInput')?.value?.trim() ||
        (fruit ? `Thử túi & thùng ${fruit.name}` : 'Dự án thử túi & thùng trên Web'),
      bagType: bagTypeObj ? bagTypeObj.name : st.bag.typeId,
      bagSize: bagSizeStr,
      bagWeight: `${st.bag.netWeight} g`,
      bagsPerCarton: `${st.carton.targetBags} túi / thùng`,
      cartonSize: cartonSizeStr,
      cartonFit: isFit ? 'fit' : 'not_fit',
      cartonEvaluation: cRes ? cRes.fitStatusText : 'Vừa chuẩn quy cách',
      suggestedCartonSize: suggestedSize,
      notes: cRes ? cRes.recommendation : '',
      media: []
    };

    openProjectModal(draft);
  }

  function toggleSuggestedCartonRow() {
    const fitVal = document.getElementById('prjCartonFitSelect')?.value;
    const row = document.getElementById('prjSuggestedCartonRow');
    if (row) {
      row.classList.toggle('hidden', fitVal !== 'not_fit');
    }
  }

  function renderPendingMediaPreview() {
    const box = document.getElementById('prjMediaPreviewList');
    if (!box) return;
    if (ArchiveState.pendingMedia.length === 0) {
      box.innerHTML = `<span class="text-slate-400 text-[11px]">Mẹo: Gửi ảnh/clip trực tiếp vào Bot Telegram <b>@test_tui_baobi_bot</b> để lưu miễn phí không tốn Drive và tự hiện lên đây sau 10 giây!</span>`;
      return;
    }

    box.innerHTML = ArchiveState.pendingMedia
      .map(m => {
        if (m.type === 'video') {
          return `<div class="w-16 h-16 rounded-lg bg-slate-900 text-white text-[10px] font-bold flex items-center justify-center">▶ Clip</div>`;
        }
        return renderImgTag(m, 'w-16 h-16 rounded-lg object-cover border border-slate-200', m.name);
      })
      .join('');
    hydrateTelegramImages();
  }

  async function saveProjectForm() {
    const projectName = document.getElementById('prjNameInput').value.trim();
    if (!projectName) {
      alert('Vui lòng nhập Tên dự án!');
      return;
    }

    const fitVal = document.getElementById('prjCartonFitSelect').value;
    const suggested = document.getElementById('prjSuggestedCartonInput').value.trim();
    if (fitVal === 'not_fit' && !suggested) {
      const ok = confirm('Bạn đang chọn Thùng KHÔNG VỪA nhưng chưa nhập "Kích thước thùng tương ứng đề xuất". Vẫn tiếp tục lưu?');
      if (!ok) return;
    }

    const fields = {
      test_date: toYyyymmdd(document.getElementById('prjDateInput').value),
      project_name: projectName,
      bag_type: document.getElementById('prjBagTypeInput').value.trim(),
      bag_size: document.getElementById('prjBagSizeInput').value.trim(),
      bag_weight: document.getElementById('prjBagWeightInput').value.trim(),
      bags_per_carton: document.getElementById('prjBagsPerCartonInput').value.trim(),
      trial_carton_size: document.getElementById('prjCartonSizeInput').value.trim(),
      carton_fit: fitVal,
      required_carton_size: fitVal === 'fit' ? '' : suggested,
      notes: document.getElementById('prjNotesInput').value.trim()
    };

    const btn = document.getElementById('btnSubmitProjectForm');
    if (btn) btn.disabled = true;

    try {
      const isEdit = Boolean(ArchiveState.editingId);
      if (isEdit) {
        await gasPost({ api_action: 'update', id: Number(ArchiveState.editingId), updates: fields });
      } else {
        await gasPost({ api_action: 'create', draft: fields });
      }

      document.getElementById('modalProjectForm').classList.add('hidden');
      await fetchProjects(false);
      if (typeof window.showToast === 'function') {
        window.showToast(isEdit ? '✅ Đã cập nhật dự án lên Cloud 24/7!' : '✅ Đã lưu dự án mới lên Cloud 24/7!', 'success');
      }
    } catch (err) {
      alert('Không thể lưu dự án: ' + err.message);
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  async function deleteProjectById(projectId) {
    if (!confirm(`Bạn có chắc chắn muốn xóa dự án #${projectId} khỏi Cloud 24/7 không?`)) return;
    try {
      await gasPost({ api_action: 'delete', id: Number(projectId) });
      await fetchProjects(false);
      if (typeof window.showToast === 'function') {
        window.showToast(`Đã xóa dự án #${projectId} khỏi danh sách!`, 'info');
      }
    } catch (e) {
      alert('Lỗi khi xóa dự án: ' + e.message);
    }
  }

  // --- Lightbox Xem Ảnh Full HD & Phát Video (Telegram trực tiếp + Drive cũ) ---
  let lightboxSeq = 0;
  function openMediaLightbox(projectId, startIndex = 0) {
    const proj = ArchiveState.projects.find(p => p.id === String(projectId));
    if (!proj || !proj.media || proj.media.length === 0) return;

    ArchiveState.lightboxMedia = proj.media;
    ArchiveState.lightboxProjectId = proj.id;
    ArchiveState.lightboxIndex = Math.max(0, Math.min(startIndex, proj.media.length - 1));

    document.getElementById('lightboxProjectTitle').textContent = `${proj.projectName} (${formatDisplayDate(proj.date)})`;
    renderLightboxSlide();
    document.getElementById('modalMediaLightbox').classList.remove('hidden');
  }

  async function renderLightboxSlide() {
    const stage = document.getElementById('lightboxStage');
    const counter = document.getElementById('lightboxCounter');
    const item = ArchiveState.lightboxMedia[ArchiveState.lightboxIndex];
    if (!stage || !item) return;

    const mySeq = ++lightboxSeq;
    counter.textContent = `${ArchiveState.lightboxIndex + 1} / ${ArchiveState.lightboxMedia.length}`;

    if (item.source === 'telegram' && item.tg_file_id) {
      stage.innerHTML = `<div class="text-white text-sm font-semibold py-12">⏳ Đang tải ${item.type === 'video' ? 'clip' : 'ảnh Full HD'} trực tiếp từ Telegram...</div>`;
      const res = await fetchTelegramMedia(item.tg_file_id);
      if (mySeq !== lightboxSeq) return;
      if (!res || !res.ok || !res.data_url) {
        const isVideo = item.type === 'video';
        const msg = (res && res.error) || 'Không tải được từ Telegram (có thể clip > 20 MB).';
        stage.innerHTML = `
          <div class="bg-slate-900/95 border border-slate-700 rounded-2xl p-6 text-center max-w-md space-y-4 shadow-2xl">
            <div class="text-3xl">${isVideo ? '🎬' : '🖼️'}</div>
            <div class="text-amber-300 text-sm font-bold leading-relaxed">${escapeHtml(msg)}</div>
            ${
              isVideo
                ? `<div class="space-y-2.5 pt-1">
                     <button type="button" id="btnSendClipToTg" class="w-full py-2.5 px-4 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-extrabold text-sm shadow-lg transition">
                       📲 Gửi clip gốc về Telegram để xem ngay
                     </button>
                     <div id="sendClipStatus" class="text-xs text-slate-300 min-h-[16px]"></div>
                     <a href="https://t.me/test_tui_baobi_bot" target="_blank" rel="noopener" class="inline-block text-xs text-sky-300 hover:text-sky-200 underline font-semibold">
                       Mở @test_tui_baobi_bot trên Telegram ↗
                     </a>
                   </div>`
                : ''
            }
          </div>`;

        const sendBtn = document.getElementById('btnSendClipToTg');
        if (sendBtn) {
          sendBtn.addEventListener('click', async () => {
            const st = document.getElementById('sendClipStatus');
            sendBtn.disabled = true;
            sendBtn.textContent = '⏳ Đang gửi clip gốc về Telegram...';
            if (st) st.textContent = '';
            try {
              await gasPost({
                api_action: 'send_clip_to_tg',
                file_id: item.tg_file_id,
                rec_id: ArchiveState.lightboxProjectId
              });
              sendBtn.textContent = '✅ Đã gửi clip về Telegram!';
              sendBtn.className = 'w-full py-2.5 px-4 rounded-xl bg-emerald-500 text-slate-950 font-extrabold text-sm shadow-lg';
              if (st) st.textContent = 'Hãy mở Telegram (@test_tui_baobi_bot hoặc nhóm đã cài) để xem clip Full HD ngay!';
            } catch (err) {
              sendBtn.disabled = false;
              sendBtn.textContent = '📲 Thử gửi lại về Telegram';
              if (st) st.innerHTML = `<span class="text-rose-400 font-semibold">${escapeHtml(err.message)}</span>`;
            }
          });
        }
        return;
      }
      if (item.type === 'video') {
        stage.innerHTML = `<video src="${res.data_url}" controls autoplay class="max-h-[75vh] max-w-full rounded-xl shadow-2xl bg-black"></video>`;
      } else {
        stage.innerHTML = `<img src="${res.data_url}" alt="${escapeHtml(item.name || '')}" class="max-h-[75vh] max-w-full rounded-xl shadow-2xl object-contain">`;
      }
      return;
    }

    // Legacy Google Drive media
    if (item.type === 'video') {
      stage.innerHTML = `<iframe src="${escapeHtml(item.preview || item.url)}" allow="autoplay; fullscreen" allowfullscreen class="w-[80vw] max-w-3xl h-[70vh] rounded-xl shadow-2xl bg-black border-0"></iframe>`;
    } else {
      stage.innerHTML = `<img src="${escapeHtml(item.full || item.url)}" alt="${escapeHtml(item.name || '')}" class="max-h-[75vh] max-w-full rounded-xl shadow-2xl object-contain">`;
    }
  }

  function closeLightbox() {
    lightboxSeq++;
    const stage = document.getElementById('lightboxStage');
    if (stage) stage.innerHTML = '';
    document.getElementById('modalMediaLightbox')?.classList.add('hidden');
  }

  // --- Khởi tạo sự kiện ---
  function bindProjectsArchiveEvents() {
    document.getElementById('btnToggleAdminLogin')?.addEventListener('click', async () => {
      if (isAdmin()) {
        // Thoát quyền Admin về chế độ Người xem
        ArchiveState.role = 'viewer';
        ArchiveState.password = '';
        try { sessionStorage.removeItem(PWD_STORAGE_KEY); } catch (_) {}
        updateRoleUI();
        const ok = await fetchProjects(false);
        if (ok && typeof window.showToast === 'function') {
          window.showToast('👁️ Đã chuyển về chế độ Người xem (chỉ xem).', 'info');
        }
      } else {
        showAuthOverlay('admin');
      }
    });

    document.getElementById('btnSyncTelegramNow')?.addEventListener('click', triggerManualSync);
    document.getElementById('btnOpenNewProjectModal')?.addEventListener('click', () => {
      if (!isAdmin()) { showAuthOverlay('admin'); return; }
      openProjectModal(null);
    });
    document.getElementById('btnSaveCurrentSimToProjects')?.addEventListener('click', () => {
      document.querySelector('[data-tab-target="tabProjects"]')?.click();
      if (!isAdmin()) { showAuthOverlay('admin'); return; }
      openModalFromCurrentSimulation();
    });
    document.getElementById('btnSaveSpecToProjects')?.addEventListener('click', () => {
      if (!isAdmin()) { showAuthOverlay('admin'); return; }
      openModalFromCurrentSimulation();
    });

    document.getElementById('projectsSearchInput')?.addEventListener('input', e => {
      ArchiveState.filterSearch = e.target.value;
      renderProjectsView();
    });
    document.getElementById('projectsFitFilterSelect')?.addEventListener('change', e => {
      applyStatFilter(e.target.value);
    });
    document.getElementById('chkShowDraftProjects')?.addEventListener('change', e => {
      ArchiveState.showDrafts = e.target.checked;
      fetchProjects(false);
    });

    document.getElementById('btnViewProjectsCards')?.addEventListener('click', () => {
      ArchiveState.viewMode = 'cards';
      document.getElementById('btnViewProjectsCards').className = 'px-3 py-1.5 rounded-lg text-xs font-bold bg-blue-600 text-white';
      document.getElementById('btnViewProjectsTable').className = 'px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-600 hover:bg-slate-100';
      renderProjectsView();
    });
    document.getElementById('btnViewProjectsTable')?.addEventListener('click', () => {
      ArchiveState.viewMode = 'table';
      document.getElementById('btnViewProjectsTable').className = 'px-3 py-1.5 rounded-lg text-xs font-bold bg-blue-600 text-white';
      document.getElementById('btnViewProjectsCards').className = 'px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-600 hover:bg-slate-100';
      renderProjectsView();
    });

    // Copy mẫu 5 dòng chuẩn của Bot Cloud 24/7
    document.getElementById('btnCopyTelegramTemplate')?.addEventListener('click', () => {
      const today = toYyyymmdd(new Date().toISOString().split('T')[0]);
      const tpl = [
        today,
        'WTO',
        'pe 26 x 39 cm',
        '2.27 kg x 6',
        'thùng : 40 x 28 x 30.7 cm'
      ].join('\n');
      navigator.clipboard?.writeText(tpl);
      if (typeof window.showToast === 'function') {
        window.showToast('Đã copy mẫu 5 dòng chuẩn! Dán vào Telegram kèm album ảnh để gửi cho Bot.', 'success');
      }
    });

    document.getElementById('btnToggleBotGuide')?.addEventListener('click', () => {
      document.getElementById('botGuideCollapsePanel')?.classList.toggle('hidden');
    });

    document.getElementById('prjCartonFitSelect')?.addEventListener('change', toggleSuggestedCartonRow);
    document.getElementById('btnSubmitProjectForm')?.addEventListener('click', saveProjectForm);
    document.getElementById('btnCloseProjectModal')?.addEventListener('click', () => {
      document.getElementById('modalProjectForm').classList.add('hidden');
    });

    const tabEl = document.getElementById('tabProjects');
    tabEl?.addEventListener('click', e => {
      const statBtn = e.target.closest('[data-stat-filter]');
      if (statBtn) {
        applyStatFilter(statBtn.getAttribute('data-stat-filter'));
        return;
      }

      const quickFitBtn = e.target.closest('[data-quick-fit]');
      if (quickFitBtn) {
        const pid = quickFitBtn.getAttribute('data-quick-fit');
        const fitVal = quickFitBtn.getAttribute('data-fit-val');
        quickUpdateCartonFit(pid, fitVal);
        return;
      }

      const saveSugBtn = e.target.closest('[data-save-suggested]');
      if (saveSugBtn) {
        quickSaveSuggestedCarton(saveSugBtn.getAttribute('data-save-suggested'), saveSugBtn);
        return;
      }

      const galleryBtn = e.target.closest('[data-open-gallery]');
      if (galleryBtn) {
        const pid = galleryBtn.getAttribute('data-open-gallery');
        const idx = parseInt(galleryBtn.getAttribute('data-media-idx') || '0', 10);
        openMediaLightbox(pid, idx);
        return;
      }

      const editBtn = e.target.closest('[data-edit-project]');
      if (editBtn) {
        if (!isAdmin()) { showAuthOverlay('admin'); return; }
        const pid = editBtn.getAttribute('data-edit-project');
        const proj = ArchiveState.projects.find(p => p.id === String(pid));
        if (proj) openProjectModal(proj);
        return;
      }

      const delBtn = e.target.closest('[data-delete-project]');
      if (delBtn) {
        if (!isAdmin()) { showAuthOverlay('admin'); return; }
        deleteProjectById(delBtn.getAttribute('data-delete-project'));
      }
    });

    // Nhấn Enter trong ô Thùng Đề Xuất để lưu ngay
    tabEl?.addEventListener('keydown', e => {
      if (e.key === 'Enter' && e.target && e.target.hasAttribute('data-suggested-input')) {
        e.preventDefault();
        const pid = e.target.getAttribute('data-suggested-input');
        const btn = tabEl.querySelector(`[data-save-suggested="${CSS.escape(String(pid))}"]`);
        quickSaveSuggestedCarton(pid, btn);
      }
    });

    document.getElementById('btnCloseLightbox')?.addEventListener('click', closeLightbox);
    document.getElementById('btnLightboxPrev')?.addEventListener('click', () => {
      if (ArchiveState.lightboxMedia.length === 0) return;
      ArchiveState.lightboxIndex =
        (ArchiveState.lightboxIndex - 1 + ArchiveState.lightboxMedia.length) % ArchiveState.lightboxMedia.length;
      renderLightboxSlide();
    });
    document.getElementById('btnLightboxNext')?.addEventListener('click', () => {
      if (ArchiveState.lightboxMedia.length === 0) return;
      ArchiveState.lightboxIndex = (ArchiveState.lightboxIndex + 1) % ArchiveState.lightboxMedia.length;
      renderLightboxSlide();
    });
  }

  window.addEventListener('DOMContentLoaded', async () => {
    bindProjectsArchiveEvents();
    updateRoleUI();
    updateStatFilterCardsUI();
    await fetchProjects(false);

    // Tự động đồng bộ mỗi 10 giây khi đang mở tab (không chớp màn hình & không làm mất chữ đang gõ)
    ArchiveState.pollTimer = setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      const modalOpen = !document.getElementById('modalProjectForm')?.classList.contains('hidden');
      const lbOpen = !document.getElementById('modalMediaLightbox')?.classList.contains('hidden');
      const isTypingSuggested = document.activeElement && document.activeElement.hasAttribute('data-suggested-input');
      if (!modalOpen && !lbOpen && !isTypingSuggested) {
        fetchProjects(true);
      }
    }, 10000);
  });

  window.ProjectsArchive = {
    refresh: () => fetchProjects(false),
    openModalFromCurrentSimulation
  };
})();
