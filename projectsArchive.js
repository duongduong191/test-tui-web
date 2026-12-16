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
          <h3 id="cloudAuthTitle" class="text-base font-bold text-slate-900">🔒 Đăng nhập</h3>
          <button type="button" id="btnCloseCloudAuth" class="text-slate-400 hover:text-slate-700 font-bold text-lg leading-none">×</button>
        </div>
        <p id="cloudAuthDesc" class="text-xs text-slate-500 leading-relaxed">
          • Nhập mật khẩu <strong>Người xem</strong><br>
          • Nhập mật khẩu <strong>Admin</strong>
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
        errEl.textContent = 'Đây là mật khẩu Người xem. Hãy nhập mật khẩu Admin để mở quyền chỉnh sửa!';
        errEl.classList.remove('hidden');
        return;
      }

      inp.value = '';
      el.classList.add('hidden');
      if (typeof window.showToast === 'function') {
        window.showToast(
          isAdmin() ? '👑 Đã mở khóa quyền Admin!' : '👁️ Đã đăng nhập chế độ Người xem.',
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
      if (titleEl) titleEl.textContent = '🔒 Đăng nhập';
      if (descEl) {
        descEl.innerHTML = 'Nhập mật khẩu <strong>Admin</strong>';
      }
      if (inp) inp.placeholder = 'Nhập mật khẩu Admin...';
    } else {
      if (titleEl) titleEl.textContent = '🔒 Đăng nhập';
      if (descEl) {
        descEl.innerHTML = '• Nhập mật khẩu <strong>Người xem</strong><br>• Nhập mật khẩu <strong>Admin</strong>';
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
          mediaId: String(ph.id || ''),
          hidden: Boolean(ph.hidden),
          phase: ph.phase === 'retest' ? 'retest' : 'initial',
          phaseDate: String(ph.phase_date || ''),
          rotation: Number(ph.rotation || 0),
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
        mediaId: String(v.id || ''),
        hidden: Boolean(v.hidden),
        phase: v.phase === 'retest' ? 'retest' : 'initial',
        phaseDate: String(v.phase_date || ''),
        rotation: Number(v.rotation || 0),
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
        ? 'Phù hợp quy cách'
        : fit === 'not_fit'
          ? 'Không phù hợp — Cần đổi kích thước thùng'
          : 'Đang đánh giá';

    const retests = Array.isArray(item.retests) ? item.retests : [];
    const latestRetest = retests.length ? retests[retests.length - 1] : null;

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
      initialSpec: item.initial_spec || null,
      retests,
      latestRetest,
      hiddenProject: Boolean(item.hidden_project),
      status: 'published',
      source: 'telegram',
      sender: '',
      updatedAt: item.created_at || ''
    };
  }

  // Tự động phát hiện Cloudflare Pages Function (/api/tg-media) để stream clip 720p/1080p & ảnh siêu mượt
  let cfMediaAvailable = null;
  let cfMediaCheckPromise = null;
  async function checkCfMediaProxy() {
    if (cfMediaAvailable !== null) return cfMediaAvailable;
    if (cfMediaCheckPromise) return cfMediaCheckPromise;
    cfMediaCheckPromise = (async () => {
      try {
        const resp = await fetch('/api/tg-media', { cache: 'no-store' });
        // HTTP 400 ("Thiếu file_id") nghĩa là Function đã bật và đã cài TELEGRAM_BOT_TOKEN!
        cfMediaAvailable = resp.status === 400;
      } catch (_) {
        cfMediaAvailable = false;
      }
      return cfMediaAvailable;
    })();
    return cfMediaCheckPromise;
  }

  function buildCfMediaUrl(tgFileId) {
    return `/api/tg-media?file_id=${encodeURIComponent(String(tgFileId || '').replace(/^tg:/, ''))}`;
  }

  function getRetestFieldClass(proj, fieldKey, normalCls) {
    const rt = proj && proj.latestRetest;
    if (rt && Array.isArray(rt.updated_fields) && rt.updated_fields.includes(fieldKey)) {
      return 'text-emerald-700 font-extrabold bg-emerald-50 px-1.5 py-0.5 rounded border border-emerald-200 inline-block';
    }
    return normalCls;
  }

  function getOldFieldValue(proj, fieldKey) {
    if (!proj || !proj.latestRetest) return '';
    const rt = proj.latestRetest;
    const oldMap = rt.old_values || {};
    if (Object.prototype.hasOwnProperty.call(oldMap, fieldKey) && oldMap[fieldKey]) {
      return String(oldMap[fieldKey]);
    }
    if (proj.initialSpec && proj.initialSpec[fieldKey]) {
      return String(proj.initialSpec[fieldKey]);
    }
    return '';
  }

  function renderOldNewFieldHtml(proj, fieldKey, currentValue, normalCls, mono = false) {
    const rt = proj && proj.latestRetest;
    const isUpdated = rt && Array.isArray(rt.updated_fields) && rt.updated_fields.includes(fieldKey);
    if (!isUpdated) {
      return `<span class="${normalCls}">${escapeHtml(currentValue)}</span>`;
    }
    const oldVal = getOldFieldValue(proj, fieldKey);
    const monoCls = mono ? 'font-mono ' : '';
    const oldHtml =
      oldVal && oldVal !== currentValue
        ? `<span class="block text-[10px] text-slate-400 line-through font-normal ${monoCls}">Cũ: ${escapeHtml(oldVal)}</span>`
        : '';
    return `${oldHtml}<span class="text-emerald-700 font-extrabold bg-emerald-50 px-1.5 py-0.5 rounded border border-emerald-200 inline-block ${monoCls}">Mới: ${escapeHtml(currentValue)}</span>`;
  }

  function buildRetestSummaryBoxHtml(proj) {
    const rt = proj && proj.latestRetest;
    if (!rt) return '';
    const labels = {
      bag_type: 'Loại túi',
      bag_size: 'Size túi',
      bag_weight: 'Khối lượng',
      bags_per_carton: 'SL/thùng',
      trial_carton_size: 'Size thùng thử',
      required_carton_size: 'Thùng đề xuất',
      notes: 'Ghi chú bổ sung'
    };
    const changes = rt.changes || {};
    const oldVals = rt.old_values || {};
    const rows = Object.keys(changes)
      .filter(k => k !== 'test_date' && changes[k])
      .map(k => {
        const oldV = oldVals[k] || (proj.initialSpec && proj.initialSpec[k]) || '';
        if (k === 'notes' || !oldV || oldV === changes[k]) {
          return `<div>• <strong>${escapeHtml(labels[k] || k)}:</strong> <span class="font-bold text-emerald-800">${escapeHtml(changes[k])}</span></div>`;
        }
        return `<div>• <strong>${escapeHtml(labels[k] || k)}:</strong> <span class="text-slate-400 line-through font-mono">${escapeHtml(oldV)}</span> ➔ <span class="font-mono font-extrabold text-emerald-800">${escapeHtml(changes[k])}</span></div>`;
      })
      .join('');

    const origDate = proj.initialSpec && proj.initialSpec.test_date ? formatDisplayDate(proj.initialSpec.test_date) : '';
    const newDate = formatDisplayDate(rt.retest_date || proj.date);
    const tsLabel = rt.added_at ? `Lúc ${rt.added_at}` : `Ngày ${newDate}`;

    return `
      <div class="mt-2 p-3 rounded-xl bg-emerald-50 border border-emerald-300 text-xs text-emerald-800 space-y-1.5">
        <div class="font-extrabold text-emerald-700 flex flex-wrap items-center justify-between gap-1.5">
          <span>🔄 Đã bổ sung thử lại</span>
          <span class="font-mono text-[10px] bg-emerald-100 px-2 py-0.5 rounded-full border border-emerald-300">🕒 ${escapeHtml(tsLabel)}</span>
        </div>
        ${origDate && origDate !== newDate ? `<div class="text-[11px] text-slate-600">📅 Ngày test: <span class="line-through text-slate-400">${escapeHtml(origDate)}</span> ➔ <strong class="text-emerald-700">${escapeHtml(newDate)}</strong></div>` : ''}
        ${rows ? `<div class="text-[11px] text-emerald-700 leading-relaxed space-y-0.5">${rows}</div>` : ''}
      </div>`;
  }

  function buildSingleSpecBoxHtml({ theme, title, badgeText, bagType, bagSize, bagWeight, bagsPerCarton, cartonSize, changedKeys, footerNote, mode }) {
    const isModal = mode === 'modal';
    const styles =
      theme === 'green'
        ? {
            box: 'bg-emerald-50/90 border border-emerald-300',
            headerBorder: 'border-emerald-200/80',
            title: 'text-emerald-800',
            pill: 'bg-emerald-100 text-emerald-800 border-emerald-300',
            label: 'text-emerald-700/75',
            val: 'text-slate-900',
            weightVal: 'text-emerald-800',
            hl: 'bg-emerald-200/75 text-emerald-950 px-1.5 py-0.5 rounded font-extrabold inline-block',
            noteBorder: 'border-emerald-200/80 text-emerald-900'
          }
        : theme === 'red'
          ? {
              box: 'bg-rose-50/90 border border-rose-300',
              headerBorder: 'border-rose-200/80',
              title: 'text-rose-800',
              pill: 'bg-rose-100 text-rose-800 border-rose-300',
              label: 'text-rose-700/75',
              val: 'text-rose-950',
              weightVal: 'text-rose-800',
              hl: 'text-rose-950 font-bold',
              noteBorder: 'border-rose-200/80 text-rose-900'
            }
          : {
              box: 'bg-amber-50/80 border border-amber-200',
              headerBorder: 'border-amber-200/80',
              title: 'text-amber-800',
              pill: 'bg-amber-100 text-amber-800 border-amber-300',
              label: 'text-amber-700/75',
              val: 'text-slate-900',
              weightVal: 'text-blue-700',
              hl: 'text-slate-900 font-bold',
              noteBorder: 'border-amber-200/80 text-amber-900'
            };

    const changed = changedKeys || {};
    const pad = isModal ? 'p-3.5' : 'p-3';
    const gridGap = isModal ? 'gap-3' : 'gap-2';
    const valSize = isModal ? 'text-sm mt-0.5' : 'text-xs';

    const weightPackText =
      bagsPerCarton && bagsPerCarton !== '--'
        ? `${bagWeight || '--'} (${bagsPerCarton})`
        : bagWeight || '--';

    const fmtVal = (key, text, isMono, isWeight) => {
      const safe = escapeHtml(text || '--');
      const monoCls = isMono ? 'font-mono ' : '';
      if (changed[key]) {
        return `<span class="${monoCls}${styles.hl}">${safe}</span>`;
      }
      return `<span class="${monoCls}font-bold ${isWeight ? styles.weightVal : styles.val}">${safe}</span>`;
    };

    const headerHtml = title
      ? `<div class="flex flex-wrap items-center justify-between gap-1.5 pb-2 mb-2.5 border-b ${styles.headerBorder}">
           <span class="text-[11px] font-extrabold uppercase tracking-wide ${styles.title}">${escapeHtml(title)}</span>
           ${badgeText ? `<span class="font-mono text-[10px] font-bold px-2 py-0.5 rounded-full border ${styles.pill}">${escapeHtml(badgeText)}</span>` : ''}
         </div>`
      : '';

    const footerHtml = footerNote
      ? `<div class="mt-2.5 pt-2 border-t ${styles.noteBorder} text-[11px] leading-relaxed whitespace-pre-line">
           <div class="font-extrabold mb-0.5">📋 Chi tiết thay đổi &amp; Kết quả:</div>${escapeHtml(footerNote)}
         </div>`
      : '';

    return `
      <div class="${pad} rounded-xl ${styles.box}">
        ${headerHtml}
        <div class="grid grid-cols-2 ${gridGap}">
          <div>
            <span class="text-[10px] uppercase tracking-wider font-bold block ${styles.label}">Loại Túi</span>
            <div class="${valSize}">${fmtVal('bag_type', bagType, false, false)}</div>
          </div>
          <div>
            <span class="text-[10px] uppercase tracking-wider font-bold block ${styles.label}">Size Túi</span>
            <div class="${valSize}">${fmtVal('bag_size', bagSize, true, false)}</div>
          </div>
          <div>
            <span class="text-[10px] uppercase tracking-wider font-bold block ${styles.label}">KL Túi &amp; SL / Thùng</span>
            <div class="${valSize}">${fmtVal('bag_weight', weightPackText, false, true)}</div>
          </div>
          <div>
            <span class="text-[10px] uppercase tracking-wider font-bold block ${styles.label}">Size Thùng Thử</span>
            <div class="${valSize}">${fmtVal('trial_carton_size', cartonSize, true, false)}</div>
          </div>
        </div>
        ${footerHtml}
      </div>`;
  }

  function buildSpecBoxesHtml(proj, mode = 'card') {
    const rt = proj && proj.latestRetest;

    // Trường hợp 1: Dự án ĐÃ BỔ SUNG / CẢI THIỆN -> Ô ĐỎ (Quy cách cũ) + Ô XANH LÁ (Quy cách mới y hệt bố cục)
    if (rt) {
      const init = proj.initialSpec || {};
      const oldVals = rt.old_values || {};
      const pickOld = (k, curFallback) => {
        if (init && init[k]) return String(init[k]);
        if (Object.prototype.hasOwnProperty.call(oldVals, k) && oldVals[k]) return String(oldVals[k]);
        return curFallback || '--';
      };

      const oldBagType = pickOld('bag_type', proj.bagType);
      const oldBagSize = pickOld('bag_size', proj.bagSize);
      const oldBagWeight = pickOld('bag_weight', proj.bagWeight);
      const oldBagsPerCarton = pickOld('bags_per_carton', proj.bagsPerCarton);
      const oldCartonSize = pickOld('trial_carton_size', proj.cartonSize);
      const oldDateRaw = init.test_date || rt.prev_date || '';
      const oldDateText = oldDateRaw ? `📅 ${formatDisplayDate(oldDateRaw)}` : '';

      const updatedArr = Array.isArray(rt.updated_fields) ? rt.updated_fields : [];
      const changedKeys = {
        bag_type: updatedArr.includes('bag_type') || oldBagType !== proj.bagType,
        bag_size: updatedArr.includes('bag_size') || oldBagSize !== proj.bagSize,
        bag_weight:
          updatedArr.includes('bag_weight') ||
          updatedArr.includes('bags_per_carton') ||
          oldBagWeight !== proj.bagWeight ||
          oldBagsPerCarton !== proj.bagsPerCarton,
        trial_carton_size: updatedArr.includes('trial_carton_size') || oldCartonSize !== proj.cartonSize
      };

      const newDate = formatDisplayDate(rt.retest_date || proj.date);
      const tsLabel = rt.added_at ? `🕒 Lúc ${rt.added_at}` : `📅 ${newDate}`;
      const retestNote = rt.changes && rt.changes.notes ? String(rt.changes.notes) : '';

      const fitLabel = v => (v === 'fit' ? '✔ Phù Hợp' : v === 'not_fit' ? '✘ Không Phù Hợp' : '⏳ Đang đánh giá');
      const diffLines = [];
      if (oldBagType !== proj.bagType) diffLines.push(`• Loại túi: ${oldBagType} ➔ ${proj.bagType}`);
      if (oldBagSize !== proj.bagSize) diffLines.push(`• Size túi: ${oldBagSize} ➔ ${proj.bagSize}`);
      const oldWP = oldBagsPerCarton && oldBagsPerCarton !== '--' ? `${oldBagWeight} (${oldBagsPerCarton})` : oldBagWeight;
      const newWP = proj.bagsPerCarton && proj.bagsPerCarton !== '--' ? `${proj.bagWeight} (${proj.bagsPerCarton})` : proj.bagWeight;
      if (oldWP !== newWP) diffLines.push(`• KL / SL thùng: ${oldWP} ➔ ${newWP}`);
      if (oldCartonSize !== proj.cartonSize) diffLines.push(`• Size thùng thử: ${oldCartonSize} ➔ ${proj.cartonSize}`);
      if (rt.changes && rt.changes.proposed_tested) {
        diffLines.push(`• Đã thử thùng đề xuất: ${rt.changes.proposed_tested}`);
      }
      const prevFitStr = rt.prev_carton_fit || (init && init.carton_fit) || '';
      const resultSummary =
        prevFitStr && prevFitStr !== proj.cartonFit
          ? `Kết quả sau sửa: ${fitLabel(prevFitStr)} ➔ ${fitLabel(proj.cartonFit)}`
          : `Kết quả sau sửa: ${fitLabel(proj.cartonFit)}`;

      const summaryParts = [];
      if (diffLines.length > 0) {
        summaryParts.push(diffLines.join('\n'));
      }
      summaryParts.push(`• ${resultSummary}`);
      if (retestNote) {
        summaryParts.push(`• Ghi chú bổ sung: ${retestNote}`);
      }
      const combinedFooter = summaryParts.join('\n');

      const oldBox = buildSingleSpecBoxHtml({
        theme: 'red',
        title: '✘ Quy cách cũ (Trước khi thay đổi)',
        badgeText: oldDateText,
        bagType: oldBagType,
        bagSize: oldBagSize,
        bagWeight: oldBagWeight,
        bagsPerCarton: oldBagsPerCarton,
        cartonSize: oldCartonSize,
        changedKeys: {},
        footerNote: '',
        mode
      });

      const isImprovedFit = proj.cartonFit === 'fit';
      const newBox = buildSingleSpecBoxHtml({
        theme: isImprovedFit ? 'green' : 'amber',
        title: isImprovedFit ? '✔ Quy cách mới (Đã cải thiện • Phù Hợp)' : '⚠ Quy cách thử lại (Không Phù Hợp)',
        badgeText: tsLabel,
        bagType: proj.bagType,
        bagSize: proj.bagSize,
        bagWeight: proj.bagWeight,
        bagsPerCarton: proj.bagsPerCarton,
        cartonSize: proj.cartonSize,
        changedKeys,
        footerNote: combinedFooter,
        mode
      });

      const spaceCls = mode === 'modal' ? 'space-y-3' : 'mt-3 space-y-2';
      return `<div class="${spaceCls}">${oldBox}${newBox}</div>`;
    }

    // Trường hợp 2: Dự án CHƯA BỔ SUNG -> Phù hợp = Ô XANH LÁ • Không phù hợp = Ô ĐỎ • Đang đánh giá = Ô VÀNG
    const theme = proj.cartonFit === 'fit' ? 'green' : proj.cartonFit === 'not_fit' ? 'red' : 'amber';
    const title =
      proj.cartonFit === 'fit'
        ? '✔ Quy cách Phù Hợp'
        : proj.cartonFit === 'not_fit'
          ? '✘ Quy cách Không Phù Hợp'
          : '⏳ Quy cách đang đánh giá';

    const singleBox = buildSingleSpecBoxHtml({
      theme,
      title,
      badgeText: '',
      bagType: proj.bagType,
      bagSize: proj.bagSize,
      bagWeight: proj.bagWeight,
      bagsPerCarton: proj.bagsPerCarton,
      cartonSize: proj.cartonSize,
      changedKeys: {},
      footerNote: '',
      mode
    });

    return mode === 'modal' ? singleBox : `<div class="mt-3">${singleBox}</div>`;
  }

  const MEDIA_BROWSER_CACHE = 'ptb_tg_media_cache_v1';

  function dataUrlToBlob(dataUrl, fallbackMime) {
    const parts = String(dataUrl || '').split(',');
    if (parts.length < 2) return null;
    const mimeMatch = parts[0].match(/data:([^;]+);base64/i);
    const mime = (mimeMatch && mimeMatch[1]) || fallbackMime || 'application/octet-stream';
    const bin = atob(parts[1]);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return { blob: new Blob([bytes], { type: mime }), mime };
  }

  function dataUrlToBlobUrl(dataUrl, fallbackMime) {
    try {
      const parsed = dataUrlToBlob(dataUrl, fallbackMime);
      return parsed ? URL.createObjectURL(parsed.blob) : dataUrl;
    } catch (_) {
      return dataUrl;
    }
  }

  async function readBrowserMediaCache(tgFileId) {
    if (typeof caches === 'undefined') return null;
    try {
      const cache = await caches.open(MEDIA_BROWSER_CACHE);
      const resp = await cache.match(`https://ptb-cache.local/${encodeURIComponent(tgFileId)}`);
      if (!resp) return null;
      const mime = resp.headers.get('Content-Type') || 'image/jpeg';
      const blob = await resp.blob();
      const blobUrl = URL.createObjectURL(blob);
      const entry = { ok: true, data_url: blobUrl, blob_url: blobUrl, drive_preview: '', mime };
      tgMediaCache.set(tgFileId, entry);
      return entry;
    } catch (_) {
      return null;
    }
  }

  async function writeBrowserMediaCache(tgFileId, dataUrl, fallbackMime) {
    if (typeof caches === 'undefined' || !dataUrl) return;
    try {
      const parsed = dataUrlToBlob(dataUrl, fallbackMime);
      if (!parsed) return;
      const cache = await caches.open(MEDIA_BROWSER_CACHE);
      await cache.put(
        `https://ptb-cache.local/${encodeURIComponent(tgFileId)}`,
        new Response(parsed.blob, { headers: { 'Content-Type': parsed.mime } })
      );
    } catch (_) {}
  }

  function cacheEntryFromPayload(tgFileId, data) {
    const mime = data.mime || 'image/jpeg';
    const isVid = mime.startsWith('video/');
    const blobUrl = data.data_url ? dataUrlToBlobUrl(data.data_url, mime) : '';
    const entry = {
      ok: true,
      data_url: isVid ? data.data_url : (blobUrl || data.data_url || ''),
      blob_url: blobUrl,
      drive_preview: data.drive_preview || '',
      mime
    };
    tgMediaCache.set(tgFileId, entry);
    if (data.data_url) {
      writeBrowserMediaCache(tgFileId, data.data_url, mime);
    }
    return entry;
  }

  // --- Tải ảnh / clip trực tiếp từ Telegram qua proxy Apps Script (0% Google Drive, hỗ trợ tới 20 MB) ---
  async function fetchTelegramMedia(tgFileId) {
    if (!tgFileId) return null;
    if (tgMediaCache.has(tgFileId)) return tgMediaCache.get(tgFileId);
    if (tgMediaInFlight.has(tgFileId)) return tgMediaInFlight.get(tgFileId);

    const p = (async () => {
      try {
        const cached = await readBrowserMediaCache(tgFileId);
        if (cached) return cached;

        const params = new URLSearchParams({ action: 'tg_media', file_id: tgFileId });
        if (ArchiveState.password) params.set('key', ArchiveState.password);
        const resp = await fetch(`${ArchiveState.apiUrl}?${params.toString()}`);
        if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
        const data = await resp.json();
        if (!data || !data.ok || (!data.data_url && !data.drive_preview)) {
          return {
            ok: false,
            too_large: Boolean(data && data.too_large),
            error: (data && data.error) || 'Không tải được từ Telegram'
          };
        }
        return cacheEntryFromPayload(tgFileId, data);
      } catch (err) {
        return { ok: false, error: err.message };
      } finally {
        tgMediaInFlight.delete(tgFileId);
      }
    })();

    tgMediaInFlight.set(tgFileId, p);
    return p;
  }

  function sleepMs(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  // --- Tải theo lô 4 ảnh / 1 lần gọi (tuần tự để tránh Google Apps Script chặn giới hạn đồng thời) ---
  async function fetchTelegramMediaBatch(fileIds) {
    if (!fileIds || !fileIds.length) return {};
    try {
      const params = new URLSearchParams({ action: 'tg_media_batch', file_ids: fileIds.join(',') });
      if (ArchiveState.password) params.set('key', ArchiveState.password);
      const resp = await fetch(`${ArchiveState.apiUrl}?${params.toString()}`);
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const data = await resp.json();
      if (!data || !data.ok || !data.items) throw new Error('Batch unsupported');
      const out = {};
      Object.keys(data.items).forEach(fid => {
        const item = data.items[fid];
        if (item && item.ok && item.data_url) {
          out[fid] = cacheEntryFromPayload(fid, item);
        }
      });
      return out;
    } catch (_) {
      // Fallback tuần tự từng ảnh (không bắn dồn cùng lúc gây nghẽn GAS)
      const out = {};
      for (const fid of fileIds) {
        const res = await fetchTelegramMedia(fid);
        if (res && res.ok) out[fid] = res;
      }
      return out;
    }
  }

  async function hydrateTelegramImages(rootSelector = '#tabProjects, #modalProjectDetail') {
    const imgs = Array.from(document.querySelectorAll(`${rootSelector} img[data-tg-id]`));
    if (!imgs.length) return;

    // Nếu đã bật Cloudflare Pages Function (/api/tg-media), gắn thẳng URL stream CDN siêu tốc!
    if (await checkCfMediaProxy()) {
      imgs.forEach(img => {
        if (!img.isConnected) return;
        const fid = img.getAttribute('data-tg-id');
        if (!fid) return;
        img.src = buildCfMediaUrl(fid);
        img.removeAttribute('data-tg-id');
      });
      return;
    }

    // Nhóm tất cả <img> theo file_id để không bao giờ tải trùng
    const idToImgs = new Map();
    const coverIds = [];
    const thumbIds = [];

    imgs.forEach(img => {
      const fid = img.getAttribute('data-tg-id');
      if (!fid) return;
      if (!idToImgs.has(fid)) {
        idToImgs.set(fid, []);
        if (img.hasAttribute('data-tg-cover')) coverIds.push(fid);
        else thumbIds.push(fid);
      } else if (img.hasAttribute('data-tg-cover') && !coverIds.includes(fid)) {
        coverIds.push(fid);
      }
      idToImgs.get(fid).push(img);
    });

    const applyEntry = (fid, entry) => {
      const src = entry && (entry.blob_url || entry.data_url);
      if (!src) return;
      (idToImgs.get(fid) || []).forEach(el => {
        if (!el.isConnected) return;
        el.src = src;
        el.removeAttribute('data-tg-id');
      });
    };

    // 1. Nạp ngay từ RAM & Browser Cache (hiển thị tức thì ~20ms khi F5 hoặc mở lại!)
    const orderedIds = [...coverIds, ...thumbIds.filter(id => !coverIds.includes(id))];
    const missingIds = [];
    await Promise.all(
      orderedIds.map(async fid => {
        if (tgMediaCache.has(fid)) {
          applyEntry(fid, tgMediaCache.get(fid));
          return;
        }
        const cached = await readBrowserMediaCache(fid);
        if (cached) {
          applyEntry(fid, cached);
        } else {
          missingIds.push(fid);
        }
      })
    );

    if (!missingIds.length) return;

    // 2. Ưu tiên ảnh bìa trước, mỗi lô 2 ảnh tuần tự để Apps Script không bị nghẽn bộ nhớ
    const sortedMissing = [
      ...coverIds.filter(id => missingIds.includes(id)),
      ...thumbIds.filter(id => missingIds.includes(id) && !coverIds.includes(id))
    ];
    const failedIds = [];

    for (let i = 0; i < sortedMissing.length; i += 2) {
      const batch = sortedMissing.slice(i, i + 2);
      const map = await fetchTelegramMediaBatch(batch);
      batch.forEach(fid => {
        if (map[fid]) applyEntry(fid, map[fid]);
        else failedIds.push(fid);
      });
    }

    // 3. Tự động thử lại những ảnh bị hụt (tối đa 2 lượt, nghỉ 500ms)
    let retryQueue = failedIds;
    for (let attempt = 0; attempt < 2 && retryQueue.length > 0; attempt++) {
      await sleepMs(500);
      const stillFailed = [];
      for (const fid of retryQueue) {
        const res = await fetchTelegramMedia(fid);
        if (res && res.ok && (res.blob_url || res.data_url)) {
          applyEntry(fid, res);
        } else {
          stillFailed.push(fid);
        }
      }
      retryQueue = stillFailed;
    }
  }

  // --- Cập nhật giao diện theo Phân quyền (Người xem: chỉ tab Dự Án • Admin: đủ 6 tab) ---
  function enforceViewerTabOnly() {
    if (isAdmin()) return;
    document.querySelectorAll('.tab-content-panel').forEach(sec => {
      sec.classList.toggle('hidden', sec.id !== 'tabProjects');
    });
    document.querySelectorAll('[data-tab-target]').forEach(btn => {
      const isProj = btn.getAttribute('data-tab-target') === 'tabProjects';
      btn.classList.toggle('border-blue-500', isProj);
      btn.classList.toggle('text-blue-400', isProj);
      btn.classList.toggle('font-semibold', isProj);
      btn.classList.toggle('border-transparent', !isProj);
      btn.classList.toggle('text-slate-400', !isProj);
    });
  }

  function updateRoleUI() {
    const admin = isAdmin();
    const badge = document.getElementById('webRoleBadge');
    const toggleBtn = document.getElementById('btnToggleAdminLogin');
    const btnSaveSpec = document.getElementById('btnSaveSpecToProjects');
    const btnNewProj = document.getElementById('btnOpenNewProjectModal');
    const thActions = document.getElementById('thTableActions');
    const headerActions = document.getElementById('headerAdminActions');
    const botLink = document.getElementById('botTelegramDirectLink');
    const botGuideBtn = document.getElementById('btnToggleBotGuide');
    const botGuidePanel = document.getElementById('botGuideCollapsePanel');

    // Ẩn/hiện 5 tab thiết kế & quản lý thùng theo quyền Admin
    document.querySelectorAll('[data-admin-only-tab="true"]').forEach(btn => {
      btn.classList.toggle('hidden', !admin);
    });
    if (headerActions) headerActions.classList.toggle('hidden', !admin);
    if (botLink) botLink.classList.toggle('hidden', !admin);
    if (botGuideBtn) botGuideBtn.classList.toggle('hidden', !admin);
    if (!admin && botGuidePanel) botGuidePanel.classList.add('hidden');

    if (badge) {
      if (admin) {
        badge.className =
          'inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-bold bg-amber-400/20 border border-amber-400 text-amber-200';
        badge.textContent = '👑 Quyền Admin (6 Tab • Chỉnh sửa)';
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

    if (!admin) {
      enforceViewerTabOnly();
    }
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

  async function confirmProposedCarton(projectId, fitVal, btnEl) {
    if (!isAdmin()) {
      showAuthOverlay('admin');
      return;
    }
    const proj = ArchiveState.projects.find(p => p.id === String(projectId));
    const input = document.querySelector(`[data-suggested-input="${CSS.escape(String(projectId))}"]`);
    const proposedSize = ((input ? input.value : '') || (proj && proj.suggestedCartonSize) || '').trim();
    if (!proposedSize) {
      alert('Vui lòng nhập kích thước Thùng đề xuất trước khi bấm check lần cuối!');
      return;
    }
    if (btnEl) btnEl.disabled = true;
    try {
      await gasPost({
        api_action: 'update',
        id: Number(projectId),
        updates: {
          _apply_proposed: true,
          carton_fit: fitVal,
          proposed_size: proposedSize
        }
      });
      await fetchProjects(false);
      const detailOpen = !document.getElementById('modalProjectDetail')?.classList.contains('hidden');
      if (detailOpen && String(detailState.projectId) === String(projectId)) {
        openProjectDetail(projectId, detailState.index);
      }
      if (typeof window.showToast === 'function') {
        window.showToast(
          fitVal === 'fit'
            ? `✅ Đã chốt ĐẠT với thùng mới (${proposedSize}) & lưu đối chiếu Cũ ➔ Mới!`
            : `⚠ Đã ghi nhận thử thùng đề xuất (${proposedSize}) vẫn KHÔNG VỪA!`,
          'success'
        );
      }
    } catch (err) {
      alert('Không thể xác nhận thùng đề xuất: ' + err.message);
    } finally {
      if (btnEl) btnEl.disabled = false;
    }
  }

  async function toggleProjectVisibility(projectId, nextHidden, btnEl) {
    if (!isAdmin()) {
      showAuthOverlay('admin');
      return;
    }
    if (btnEl) btnEl.disabled = true;
    try {
      await gasPost({
        api_action: 'toggle_project_visibility',
        id: Number(projectId),
        hidden: Boolean(nextHidden)
      });
      await fetchProjects(false);
      if (typeof window.showToast === 'function') {
        window.showToast(
          nextHidden
            ? `🙈 Đã ẩn dự án #${projectId} khỏi chế độ Khách xem!`
            : `👁️ Đã hiện lại dự án #${projectId} cho Khách xem!`,
          'success'
        );
      }
    } catch (err) {
      alert('Không đổi được trạng thái ẩn/hiện dự án: ' + err.message);
    } finally {
      if (btnEl) btnEl.disabled = false;
    }
  }

  // --- Gọi Cloud API lấy danh sách dự án ---
  async function fetchProjects(silent = false) {
    try {
      const cfCheckPromise = checkCfMediaProxy();
      const params = new URLSearchParams({ action: 'list' });
      if (ArchiveState.password) params.set('key', ArchiveState.password);
      const [resp] = await Promise.all([
        fetch(`${ArchiveState.apiUrl}?${params.toString()}`, { cache: 'no-store' }),
        cfCheckPromise
      ]);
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
        mapped.map(p => `${p.id}_${p.projectName}_${p.cartonFit}_${p.suggestedCartonSize}_${p.updatedAt}_${p.media.length}_${p.hiddenProject ? 1 : 0}_${p.retests.length}`)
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
      return `<span class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200 whitespace-nowrap">✔ Phù Hợp</span>`;
    }
    if (p.cartonFit === 'not_fit') {
      return `<span class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-rose-100 text-rose-800 border border-rose-200 whitespace-nowrap">✘ Không Phù Hợp</span>`;
    }
    return `<span class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-amber-100 text-amber-800 border border-amber-200 whitespace-nowrap">⏳ Đang Đánh Giá</span>`;
  }

  function renderImgTag(m, cls, altText, isCover = false) {
    if (m.source === 'telegram' && m.tg_file_id) {
      if (cfMediaAvailable === true) {
        return `<img src="${buildCfMediaUrl(m.tg_file_id)}" alt="${escapeHtml(altText || '')}" class="${cls}" loading="${isCover ? 'eager' : 'lazy'}">`;
      }
      const cached = tgMediaCache.get(m.tg_file_id);
      const cachedSrc = cached && cached.ok && (cached.blob_url || cached.data_url);
      if (cachedSrc) {
        return `<img src="${cachedSrc}" alt="${escapeHtml(altText || '')}" class="${cls}" loading="${isCover ? 'eager' : 'lazy'}">`;
      }
      return `<img data-tg-id="${escapeHtml(m.tg_file_id)}"${isCover ? ' data-tg-cover="1"' : ''} src="${TG_PLACEHOLDER_SVG}" alt="${escapeHtml(altText || '')}" class="${cls}" loading="${isCover ? 'eager' : 'lazy'}">`;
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
              <div class="relative h-44 bg-slate-900 cursor-pointer group overflow-hidden flex items-center justify-center" data-open-detail="${escapeHtml(p.id)}" data-media-idx="${firstIdx}">
                <div class="flex flex-col items-center gap-1.5 text-white">
                  <span class="w-11 h-11 rounded-full bg-white/90 text-slate-900 flex items-center justify-center shadow-lg font-bold text-base">▶</span>
                  <span class="text-[11px] font-semibold opacity-90">Bấm để xem chi tiết &amp; Clip</span>
                </div>
              </div>`;
          } else {
            coverHtml = `
              <div class="relative h-44 bg-slate-100 cursor-pointer group overflow-hidden" data-open-detail="${escapeHtml(p.id)}" data-media-idx="${firstIdx}">
                ${renderImgTag(firstMedia, 'w-full h-full object-cover group-hover:scale-105 transition duration-300', p.projectName, true)}
              </div>`;
          }
        } else {
          coverHtml = `
            <div class="h-44 bg-gradient-to-br from-slate-100 to-slate-200 cursor-pointer flex flex-col items-center justify-center text-slate-400 text-xs" data-open-detail="${escapeHtml(p.id)}" data-media-idx="0">
              <span>📷 Chưa có ảnh • Bấm xem chi tiết</span>
            </div>`;
        }

        const admin = isAdmin();
        const borderTone = p.hiddenProject
          ? 'bg-amber-50/40 border-2 border-dashed border-amber-400 opacity-80'
          : p.cartonFit === 'not_fit'
            ? 'bg-white border border-rose-200 hover:border-rose-400'
            : p.cartonFit === 'fit'
              ? 'bg-white border border-emerald-200 hover:border-emerald-400'
              : 'bg-white border border-slate-200 hover:border-blue-400';

        const cardCls = `${borderTone} rounded-2xl shadow-sm hover:shadow-md transition overflow-hidden flex flex-col`;

        const quickSub = [p.bagType !== '--' ? p.bagType : '', p.bagSize !== '--' ? p.bagSize : '']
          .filter(Boolean)
          .join(' • ');

        const weightPackCardLine =
          p.bagWeight && p.bagWeight !== '--'
            ? p.bagsPerCarton && p.bagsPerCarton !== '--'
              ? `${p.bagWeight} (${p.bagsPerCarton})`
              : p.bagWeight
            : p.bagsPerCarton && p.bagsPerCarton !== '--'
              ? p.bagsPerCarton
              : '';

        return `
          <article class="${cardCls}">
            <div class="relative">
              ${coverHtml}
              <div class="absolute top-2 left-2 flex flex-wrap items-center gap-1 pointer-events-none">
                ${buildFitBadgeHtml(p)}
                ${p.latestRetest ? `<span class="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-emerald-600 text-white shadow">🔄 Đã bổ sung</span>` : ''}
                ${p.hiddenProject ? `<span class="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-amber-400 text-slate-950 shadow">🙈 Đang ẩn</span>` : ''}
              </div>
              ${
                media.length > 0
                  ? `<div class="absolute bottom-2 right-2 bg-slate-900/80 text-white text-[10px] font-semibold px-2 py-0.5 rounded-md backdrop-blur-sm pointer-events-none">
                       ${imgCount > 0 ? `📷 ${imgCount}` : ''}${imgCount > 0 && vidCount > 0 ? ' • ' : ''}${vidCount > 0 ? `🎬 ${vidCount}` : ''}
                     </div>`
                  : ''
              }
            </div>

            <div class="p-3 flex-1 flex flex-col justify-between gap-2">
              <div class="cursor-pointer group" data-open-detail="${escapeHtml(p.id)}" data-media-idx="${firstIdx}">
                <div class="flex items-center justify-between gap-1 text-[10px] text-slate-400 mb-0.5">
                  <span class="font-semibold text-slate-500">📅 ${escapeHtml(formatDisplayDate(p.date))}</span>
                  ${
                    p.latestRetest && p.latestRetest.added_at
                      ? `<span class="text-emerald-700 font-bold truncate">🕒 ${escapeHtml(p.latestRetest.added_at)}</span>`
                      : ''
                  }
                </div>
                <h3 class="text-sm font-bold text-slate-900 group-hover:text-blue-600 transition leading-snug line-clamp-2">${escapeHtml(p.projectName)}</h3>
                ${weightPackCardLine ? `<div class="text-xs font-bold text-blue-700 truncate mt-0.5">⚖️ ${escapeHtml(weightPackCardLine)}</div>` : ''}
                ${quickSub ? `<div class="text-[11px] text-slate-500 truncate mt-0.5">${escapeHtml(quickSub)}</div>` : ''}
              </div>

              <div class="pt-2 border-t border-slate-100 flex items-center justify-between text-xs gap-2">
                <button type="button" data-open-detail="${escapeHtml(p.id)}" data-media-idx="${firstIdx}" class="text-blue-600 hover:text-blue-800 font-bold text-[11px] flex items-center gap-1 transition">
                  <span>Xem chi tiết</span>
                  <span>→</span>
                </button>
                ${
                  admin
                    ? `<div class="flex items-center gap-1">
                         <button type="button" data-toggle-hide-project="${escapeHtml(p.id)}" data-next-hidden="${p.hiddenProject ? '0' : '1'}" class="${p.hiddenProject ? 'bg-amber-400 text-slate-950 hover:bg-amber-300' : 'text-slate-600 hover:bg-slate-100'} font-bold px-1.5 py-0.5 rounded text-[11px] transition">${p.hiddenProject ? '🙈 Hiện' : '👁️ Ẩn'}</button>
                         <button type="button" data-edit-project="${escapeHtml(p.id)}" class="text-blue-600 hover:text-blue-800 font-semibold px-1.5 py-0.5 rounded hover:bg-blue-50 transition">Sửa</button>
                         <button type="button" data-delete-project="${escapeHtml(p.id)}" class="text-rose-600 hover:text-rose-800 font-semibold px-1.5 py-0.5 rounded hover:bg-rose-50 transition">Xóa</button>
                       </div>`
                    : ''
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
                 <button type="button" data-quick-fit="${escapeHtml(p.id)}" data-fit-val="fit" class="px-2 py-0.5 rounded-md text-[11px] font-bold border whitespace-nowrap transition ${
                   p.cartonFit === 'fit'
                     ? 'bg-emerald-600 text-white border-emerald-600'
                     : 'bg-white text-emerald-700 border-emerald-200 hover:bg-emerald-50'
                 }">✔ Phù Hợp</button>
                 <button type="button" data-quick-fit="${escapeHtml(p.id)}" data-fit-val="not_fit" class="px-2 py-0.5 rounded-md text-[11px] font-bold border whitespace-nowrap transition ${
                   p.cartonFit === 'not_fit'
                     ? 'bg-rose-600 text-white border-rose-600'
                     : 'bg-white text-rose-700 border-rose-200 hover:bg-rose-50'
                 }">✘ Không Phù Hợp</button>
               </div>
             </div>`
          : buildFitBadgeHtml(p);

        let suggestedCellHtml = `<span class="text-slate-400 text-[11px]">—</span>`;
        if (p.cartonFit === 'not_fit') {
          suggestedCellHtml = admin
            ? `<div class="space-y-1.5 min-w-[215px]">
                 <div class="flex items-center gap-1">
                   <input type="text" data-suggested-input="${escapeHtml(p.id)}" value="${escapeHtml(p.suggestedCartonSize || '')}" placeholder="Nhập thùng đề xuất..."
                     class="w-full bg-rose-50/70 border border-rose-300 rounded-lg px-2 py-1 text-[11px] font-mono text-slate-900 focus:outline-none focus:ring-2 focus:ring-rose-400">
                   <button type="button" data-save-suggested="${escapeHtml(p.id)}" class="px-2 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-bold text-[11px] whitespace-nowrap transition">
                     Lưu
                   </button>
                 </div>
                 ${
                   p.suggestedCartonSize
                     ? `<div class="flex items-center gap-1 text-[10px]">
                          <span class="text-slate-500 font-semibold whitespace-nowrap">Check cuối:</span>
                          <button type="button" data-confirm-proposed="${escapeHtml(p.id)}" data-proposed-fit="fit" class="px-1.5 py-0.5 rounded bg-emerald-600 hover:bg-emerald-700 text-white font-bold whitespace-nowrap transition" title="Áp dụng thùng đề xuất này & chốt Phù Hợp">✔ Phù Hợp</button>
                          <button type="button" data-confirm-proposed="${escapeHtml(p.id)}" data-proposed-fit="not_fit" class="px-1.5 py-0.5 rounded bg-amber-100 hover:bg-amber-200 text-amber-900 border border-amber-300 font-bold whitespace-nowrap transition" title="Ghi nhận đã thử thùng đề xuất nhưng vẫn Không Phù Hợp">✘ Không Phù Hợp</button>
                        </div>`
                     : ''
                 }
               </div>`
            : `<span class="font-mono font-bold text-rose-700">${escapeHtml(p.suggestedCartonSize || 'Chưa đề xuất')}</span>`;
        } else if (p.cartonFit === 'fit' && p.latestRetest) {
          const oldCarton = getOldFieldValue(p, 'trial_carton_size');
          const changedCarton = oldCarton && oldCarton !== p.cartonSize;
          suggestedCellHtml = changedCarton
            ? `<div class="text-[11px] leading-snug whitespace-nowrap">
                 <span class="inline-block px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 border border-emerald-300 font-bold whitespace-nowrap">✔ Đã đổi thùng đạt</span>
                 <div class="font-mono text-[10px] text-emerald-700 font-bold mt-0.5">${escapeHtml(p.cartonSize)}</div>
               </div>`
            : `<span class="inline-block px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold whitespace-nowrap">✔ Đã cải thiện Đạt</span>`;
        }

        const newMediaCount = media.filter(m => m.phase === 'retest').length;
        const oldMediaCount = media.length - newMediaCount;
        const mediaLabel =
          newMediaCount > 0
            ? `Xem ${media.length} tệp (${oldMediaCount} cũ • ${newMediaCount} mới)`
            : `Xem ${media.length} tệp`;
        const mediaBtn =
          media.length > 0
            ? `<button type="button" data-open-gallery="${escapeHtml(p.id)}" data-media-idx="0" class="px-2.5 py-1 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 font-semibold text-[11px] whitespace-nowrap">${escapeHtml(mediaLabel)}</button>`
            : `<span class="text-slate-400 text-[11px]">--</span>`;

        const actionsTd = admin
          ? `<td class="p-3 text-right whitespace-nowrap">
               <button type="button" data-toggle-hide-project="${escapeHtml(p.id)}" data-next-hidden="${p.hiddenProject ? '0' : '1'}" class="${p.hiddenProject ? 'text-amber-700 font-extrabold' : 'text-slate-600 font-semibold'} hover:underline mr-2">${p.hiddenProject ? '🙈 Hiện' : '👁️ Ẩn'}</button>
               <button type="button" data-edit-project="${escapeHtml(p.id)}" class="text-blue-600 hover:underline font-semibold mr-2">Sửa</button>
               <button type="button" data-delete-project="${escapeHtml(p.id)}" class="text-rose-600 hover:underline font-semibold">Xóa</button>
             </td>`
          : '';

        const rowCls = p.hiddenProject
          ? 'border-b border-amber-200 bg-amber-50/50 hover:bg-amber-50 transition opacity-80'
          : 'border-b border-slate-100 hover:bg-slate-50/80 transition';

        const origDateStr = p.initialSpec && p.initialSpec.test_date ? formatDisplayDate(p.initialSpec.test_date) : formatDisplayDate(p.date);
        const dateCellHtml = p.latestRetest
          ? `<div class="text-[11px] text-slate-400">Ban đầu: ${escapeHtml(origDateStr)}</div>
             <div class="text-[11px] font-bold text-emerald-700 mt-0.5">🔄 Bổ sung: ${escapeHtml(formatDisplayDate(p.latestRetest.retest_date || p.date))}</div>
             ${p.latestRetest.added_at ? `<div class="text-[10px] font-mono text-emerald-600">🕒 ${escapeHtml(p.latestRetest.added_at)}</div>` : ''}`
          : `<span class="font-semibold text-slate-700">${escapeHtml(formatDisplayDate(p.date))}</span>`;

        return `
          <tr class="${rowCls}">
            <td class="p-3 whitespace-nowrap">${dateCellHtml}</td>
            <td class="p-3">
              <div class="flex items-center gap-1.5 flex-wrap">
                <button type="button" data-open-detail="${escapeHtml(p.id)}" data-media-idx="0" class="font-bold text-slate-900 hover:text-blue-600 text-left transition">${escapeHtml(p.projectName)}</button>
                ${p.latestRetest ? `<span class="px-1.5 py-0.5 rounded text-[10px] font-bold bg-emerald-100 text-emerald-700 border border-emerald-200">🔄 Đã bổ sung</span>` : ''}
                ${p.hiddenProject ? `<span class="px-1.5 py-0.5 rounded text-[10px] font-bold bg-amber-200 text-amber-900">🙈 Đang ẩn</span>` : ''}
              </div>
            </td>
            <td class="p-3">${renderOldNewFieldHtml(p, 'bag_type', p.bagType, 'text-slate-700')}</td>
            <td class="p-3">${renderOldNewFieldHtml(p, 'bag_size', p.bagSize, 'font-mono font-semibold text-slate-800', true)}</td>
            <td class="p-3">
              <div>${renderOldNewFieldHtml(p, 'bag_weight', p.bagWeight, 'font-semibold text-slate-800')}</div>
              <div class="text-[11px] text-blue-600 font-bold">${renderOldNewFieldHtml(p, 'bags_per_carton', p.bagsPerCarton, 'text-[11px] text-blue-600 font-bold')}</div>
            </td>
            <td class="p-3">${renderOldNewFieldHtml(p, 'trial_carton_size', p.cartonSize, 'font-mono font-semibold text-slate-800', true)}</td>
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

    // Khối chỉnh sửa/khôi phục Quy cách CŨ (chỉ hiện khi Sửa dự án đã có bổ sung/thay đổi)
    const notesEl = document.getElementById('prjNotesInput');
    let oldBox = document.getElementById('prjInitialSpecEditorBox');
    if (!oldBox && notesEl && notesEl.parentElement && notesEl.parentElement.parentElement) {
      oldBox = document.createElement('div');
      oldBox.id = 'prjInitialSpecEditorBox';
      oldBox.className = 'hidden p-3 rounded-xl bg-rose-50 border border-rose-200 space-y-2';
      oldBox.innerHTML = `
        <div class="text-xs font-extrabold text-rose-800">✘ Quy cách CŨ (Trước khi thay đổi — luôn giữ cố định)</div>
        <div class="grid grid-cols-2 gap-2">
          <div>
            <label class="block text-[10px] font-bold text-rose-700 mb-0.5">Loại túi cũ</label>
            <input type="text" id="prjOldBagTypeInput" class="w-full bg-white border border-rose-200 rounded-lg px-2.5 py-1.5 text-xs text-slate-900">
          </div>
          <div>
            <label class="block text-[10px] font-bold text-rose-700 mb-0.5">Size túi cũ</label>
            <input type="text" id="prjOldBagSizeInput" class="w-full bg-white border border-rose-200 rounded-lg px-2.5 py-1.5 text-xs font-mono text-slate-900">
          </div>
          <div>
            <label class="block text-[10px] font-bold text-rose-700 mb-0.5">KL túi cũ</label>
            <input type="text" id="prjOldBagWeightInput" class="w-full bg-white border border-rose-200 rounded-lg px-2.5 py-1.5 text-xs text-slate-900">
          </div>
          <div>
            <label class="block text-[10px] font-bold text-rose-700 mb-0.5">SL / thùng cũ</label>
            <input type="text" id="prjOldBagsPerCartonInput" class="w-full bg-white border border-rose-200 rounded-lg px-2.5 py-1.5 text-xs text-slate-900">
          </div>
          <div class="col-span-2">
            <label class="block text-[10px] font-bold text-rose-700 mb-0.5">Size thùng thử CŨ (trước khi đổi)</label>
            <input type="text" id="prjOldCartonSizeInput" placeholder="VD: 40x25x11cm" class="w-full bg-white border border-rose-300 rounded-lg px-2.5 py-1.5 text-xs font-mono text-slate-900">
          </div>
        </div>
      `;
      notesEl.parentElement.parentElement.insertBefore(oldBox, notesEl.parentElement);
    }
    if (oldBox) {
      const showOldEditor = Boolean(ArchiveState.editingId && (project?.latestRetest || project?.initialSpec));
      oldBox.classList.toggle('hidden', !showOldEditor);
      if (showOldEditor) {
        const init = project.initialSpec || {};
        document.getElementById('prjOldBagTypeInput').value = init.bag_type || (project.bagType !== '--' ? project.bagType : '');
        document.getElementById('prjOldBagSizeInput').value = init.bag_size || (project.bagSize !== '--' ? project.bagSize : '');
        document.getElementById('prjOldBagWeightInput').value = init.bag_weight || (project.bagWeight !== '--' ? project.bagWeight : '');
        document.getElementById('prjOldBagsPerCartonInput').value = init.bags_per_carton || (project.bagsPerCarton !== '--' ? project.bagsPerCarton : '');
        document.getElementById('prjOldCartonSizeInput').value = init.trial_carton_size || (project.cartonSize !== '--' ? project.cartonSize : '');
      }
    }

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

    const oldBox = document.getElementById('prjInitialSpecEditorBox');
    if (ArchiveState.editingId && oldBox && !oldBox.classList.contains('hidden')) {
      fields._initial_spec = {
        bag_type: (document.getElementById('prjOldBagTypeInput')?.value || '').trim(),
        bag_size: (document.getElementById('prjOldBagSizeInput')?.value || '').trim(),
        bag_weight: (document.getElementById('prjOldBagWeightInput')?.value || '').trim(),
        bags_per_carton: (document.getElementById('prjOldBagsPerCartonInput')?.value || '').trim(),
        trial_carton_size: (document.getElementById('prjOldCartonSizeInput')?.value || '').trim()
      };
    }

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

  // --- Admin: Tải clip từ máy lên Google Drive của dự án để mọi khách xem trực tiếp trên Web ---
  async function uploadWebVideoForProject(projectId, file, statusEl) {
    if (!isAdmin()) {
      showAuthOverlay('admin');
      return;
    }
    if (!file) return;
    if (file.size > 35 * 1024 * 1024) {
      alert('Clip đang chọn lớn hơn 35 MB. Vui lòng nén nhẹ dưới 35 MB để tải lên Web mượt hơn.');
      return;
    }
    if (statusEl) statusEl.textContent = '⏳ Đang tải clip lên Web (Google Drive)... vui lòng chờ vài giây...';
    try {
      const b64 = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          const result = String(reader.result || '');
          const comma = result.indexOf(',');
          resolve(comma !== -1 ? result.slice(comma + 1) : result);
        };
        reader.onerror = () => reject(new Error('Không đọc được file clip'));
        reader.readAsDataURL(file);
      });
      await gasPost({
        api_action: 'upload_video',
        id: Number(projectId),
        base64: b64,
        filename: file.name || 'clip_dong_thung.mp4',
        mime_type: file.type || 'video/mp4'
      });
      if (statusEl) statusEl.textContent = '✅ Đã tải clip lên Web! Mọi khách đều có thể xem trực tiếp ngay.';
      await fetchProjects(false);
      // Nếu đang mở modal chi tiết của dự án này, nạp lại để phát clip mới ngay
      const detailOpen = !document.getElementById('modalProjectDetail')?.classList.contains('hidden');
      if (detailOpen && String(detailState.projectId) === String(projectId)) {
        const updatedProj = ArchiveState.projects.find(p => p.id === String(projectId));
        if (updatedProj) {
          openProjectDetail(updatedProj.id, Math.max(0, updatedProj.media.length - 1));
        }
      }
      if (typeof window.showToast === 'function') {
        window.showToast('✅ Đã tải clip lên Web thành công! Khách có thể xem trực tiếp.', 'success');
      }
    } catch (err) {
      if (statusEl) statusEl.innerHTML = `<span class="text-rose-400 font-semibold">Lỗi tải clip: ${escapeHtml(err.message)}</span>`;
      else alert('Lỗi tải clip lên Web: ' + err.message);
    }
  }

  function applyMediaRotationStyle(el, deg, isFullscreen) {
    if (!el) return;
    const norm = ((Number(deg || 0) % 360) + 360) % 360;
    el.style.transition = 'transform 0.2s ease';
    if (norm === 0) {
      el.style.transform = '';
      el.style.maxWidth = '';
      el.style.maxHeight = '';
    } else if (norm === 90 || norm === 270) {
      const lim = isFullscreen ? '66vh' : '42vh';
      el.style.transform = `rotate(${norm}deg)`;
      el.style.maxWidth = lim;
      el.style.maxHeight = lim;
    } else {
      el.style.transform = `rotate(${norm}deg)`;
      el.style.maxWidth = '';
      el.style.maxHeight = '';
    }
  }

  // --- Trình hiển thị Ảnh / Video dùng chung (cho cả Modal Chi Tiết và Lightbox Phóng To) ---
  async function renderMediaIntoStage(stage, item, projectId, seqRef, getCurrentSeq, isFullscreen) {
    const mySeq = seqRef();
    const maxH = isFullscreen ? 'max-h-[75vh]' : 'max-h-[52vh]';
    const iframeCls = isFullscreen
      ? 'w-[82vw] max-w-4xl h-[72vh] rounded-xl shadow-2xl bg-black border-0'
      : 'w-full h-[300px] sm:h-[380px] rounded-xl shadow-lg bg-black border-0';

    if (!item) {
      stage.innerHTML = `<div class="text-slate-400 text-xs py-12 text-center">Dự án này chưa có hình ảnh hoặc clip đính kèm.</div>`;
      return;
    }

    const rotDeg = Number(item.rotation || 0);

    if (item.source === 'telegram' && item.tg_file_id) {
      // Ưu tiên phát trực tiếp qua Cloudflare Pages Function (/api/tg-media) — mượt 100% cho clip 720p/1080p ≤ 20 MB!
      if (await checkCfMediaProxy()) {
        if (mySeq !== getCurrentSeq()) return;
        const cfUrl = buildCfMediaUrl(item.tg_file_id);
        if (item.type === 'video') {
          stage.innerHTML = `<video src="${cfUrl}" controls autoplay playsinline preload="metadata" class="${maxH} max-w-full rounded-xl shadow-2xl bg-black"></video>`;
          const vEl = stage.querySelector('video');
          applyMediaRotationStyle(vEl, rotDeg, isFullscreen);
          if (vEl) {
            vEl.addEventListener('error', async () => {
              if (mySeq !== getCurrentSeq()) return;
              let titleMsg = 'Không phát được clip này trên trình duyệt.';
              let subHtml = '';
              try {
                const probe = await fetch(cfUrl, { headers: { Range: 'bytes=0-1023' } });
                if (mySeq !== getCurrentSeq()) return;
                if (probe.status === 413) {
                  titleMsg = 'Clip này nặng hơn 20 MB (giới hạn cứng của Telegram Bot API).';
                  subHtml = `<div class="text-[11px] text-slate-300 leading-relaxed">💡 Clip 720p dài &gt; 40 giây thường vượt 20 MB. Hãy chọn nén <strong>480p</strong> hoặc cắt ngắn hơn (≤ 20 MB) khi gửi trên Telegram nhé!</div>`;
                } else if (probe.ok || probe.status === 206) {
                  titleMsg = 'Trình duyệt không hỗ trợ định dạng codec của clip này (VD: quay iPhone HEVC/MOV).';
                  subHtml = `
                    <div class="pt-1">
                      <a href="${cfUrl}&dl=1" target="_blank" rel="noopener" class="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs transition">
                        ⬇ Tải clip về máy xem ngay
                      </a>
                    </div>`;
                } else {
                  let errText = `HTTP ${probe.status}`;
                  try {
                    const j = await probe.json();
                    if (j && j.error) errText = j.error;
                  } catch (_) {}
                  titleMsg = `Không tải được clip từ Telegram (${errText}).`;
                }
              } catch (_) {
                titleMsg = 'Không kết nối được tới máy chủ phát clip. Vui lòng thử tải lại trang.';
              }
              stage.innerHTML = `
                <div class="bg-slate-900/95 border border-slate-700 rounded-2xl p-5 text-center max-w-md space-y-2.5 shadow-2xl">
                  <div class="text-3xl">🎬</div>
                  <div class="text-amber-300 text-xs sm:text-sm font-bold leading-relaxed">${escapeHtml(titleMsg)}</div>
                  ${subHtml}
                </div>`;
            }, { once: true });
          }
        } else {
          stage.innerHTML = `<img src="${cfUrl}" alt="${escapeHtml(item.name || '')}" class="${maxH} max-w-full rounded-xl shadow-2xl object-contain">`;
          applyMediaRotationStyle(stage.querySelector('img'), rotDeg, isFullscreen);
        }
        return;
      }

      stage.innerHTML = `<div class="text-white text-xs sm:text-sm font-semibold py-12 text-center">⏳ Đang tải ${item.type === 'video' ? 'clip (có thể mất vài giây lần đầu)' : 'ảnh Full HD'}...</div>`;
      const res = await fetchTelegramMedia(item.tg_file_id);
      if (mySeq !== getCurrentSeq()) return;

      if (!res || !res.ok || (!res.data_url && !res.drive_preview)) {
        const isVideo = item.type === 'video';
        const admin = isAdmin();
        const msg = isVideo
          ? (res && res.error) || 'Không tải được clip (Google Apps Script giới hạn bộ nhớ với clip > 6–8 MB — hãy bật Cloudflare /api/tg-media để phát mượt tới 20 MB!).'
          : (res && res.error) || 'Không tải được ảnh.';

        stage.innerHTML = `
          <div class="bg-slate-900/95 border border-slate-700 rounded-2xl p-5 text-center max-w-md space-y-3 shadow-2xl">
            <div class="text-3xl">${isVideo ? '🎬' : '🖼️'}</div>
            <div class="text-amber-300 text-xs sm:text-sm font-bold leading-relaxed">${escapeHtml(msg)}</div>
            ${
              isVideo && admin
                ? `<div class="space-y-2 pt-1">
                     <div class="text-[11px] text-slate-300 leading-relaxed">
                       💡 <strong>Mẹo 0 Drive:</strong> Khi gửi clip trên Telegram, chọn độ phân giải <strong>720p hoặc 480p</strong> (≤ 20 MB) là Web tự phát mượt cho mọi khách!
                     </div>
                     <button type="button" data-send-clip-tg="${escapeHtml(item.tg_file_id)}" data-send-clip-rec="${escapeHtml(projectId)}" class="w-full py-2 px-4 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-bold text-xs transition">
                       📲 Gửi clip gốc này về Telegram của Admin
                     </button>
                     <div data-clip-action-status class="text-[11px] text-slate-300 min-h-[16px]"></div>
                   </div>`
                : ''
            }
          </div>`;

        const stEl = stage.querySelector('[data-clip-action-status]');
        const sendBtn = stage.querySelector('[data-send-clip-tg]');
        if (sendBtn) {
          sendBtn.addEventListener('click', async () => {
            sendBtn.disabled = true;
            sendBtn.textContent = '⏳ Đang gửi clip về Telegram...';
            try {
              await gasPost({
                api_action: 'send_clip_to_tg',
                file_id: item.tg_file_id,
                rec_id: projectId
              });
              sendBtn.textContent = '✅ Đã gửi clip về Telegram!';
              if (stEl) stEl.textContent = 'Hãy mở Telegram của Admin để xem clip gốc.';
            } catch (err) {
              sendBtn.disabled = false;
              sendBtn.textContent = '📲 Thử gửi lại về Telegram';
              if (stEl) stEl.innerHTML = `<span class="text-rose-400">${escapeHtml(err.message)}</span>`;
            }
          });
        }
        return;
      }

      if (res.drive_preview) {
        stage.innerHTML = `<iframe src="${escapeHtml(res.drive_preview)}" allow="autoplay; fullscreen" allowfullscreen class="${iframeCls}"></iframe>`;
        return;
      }
      if (item.type === 'video') {
        const videoSrc = res.blob_url || res.data_url;
        stage.innerHTML = `<video src="${videoSrc}" controls autoplay playsinline class="${maxH} max-w-full rounded-xl shadow-2xl bg-black"></video>`;
        applyMediaRotationStyle(stage.querySelector('video'), rotDeg, isFullscreen);
      } else {
        stage.innerHTML = `<img src="${res.data_url}" alt="${escapeHtml(item.name || '')}" class="${maxH} max-w-full rounded-xl shadow-2xl object-contain">`;
        applyMediaRotationStyle(stage.querySelector('img'), rotDeg, isFullscreen);
      }
      return;
    }

    // Legacy Google Drive media (nếu có dự án cũ)
    if (item.type === 'video') {
      stage.innerHTML = `<iframe src="${escapeHtml(item.preview || item.url)}" allow="autoplay; fullscreen" allowfullscreen class="${iframeCls}"></iframe>`;
    } else {
      stage.innerHTML = `<img src="${escapeHtml(item.full || item.url)}" alt="${escapeHtml(item.name || '')}" class="${maxH} max-w-full rounded-xl shadow-2xl object-contain">`;
      applyMediaRotationStyle(stage.querySelector('img'), rotDeg, isFullscreen);
    }
  }

  // --- Modal Chi Tiết Dự Án (Thông tin đầy đủ + So sánh Cũ/Mới + Toàn bộ ảnh & clip) ---
  let detailSeq = 0;
  const detailState = { projectId: '', allMedia: [], media: [], index: 0, phaseFilter: 'all' };

  function renderDetailThumbsAndFilter() {
    const thumbsRow = document.getElementById('detailThumbsRow');
    if (!thumbsRow) return;

    const allMedia = detailState.allMedia || [];
    const oldCnt = allMedia.filter(m => m.phase !== 'retest').length;
    const newCnt = allMedia.filter(m => m.phase === 'retest').length;
    const hasBoth = oldCnt > 0 && newCnt > 0;

    // Thanh lọc Ảnh Cũ / Ảnh Mới (chỉ hiện khi dự án có ảnh bổ sung mới)
    let filterBar = document.getElementById('detailPhaseFilterBar');
    if (!filterBar && thumbsRow.parentElement) {
      filterBar = document.createElement('div');
      filterBar.id = 'detailPhaseFilterBar';
      filterBar.className = 'hidden flex flex-wrap items-center gap-1.5';
      thumbsRow.parentElement.insertBefore(filterBar, thumbsRow);
    }
    if (filterBar) {
      if (hasBoth) {
        filterBar.classList.remove('hidden');
        const btnCls = (active, color) =>
          active
            ? `px-2.5 py-1 rounded-lg text-[11px] font-bold ${color} shadow`
            : 'px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-slate-800 text-slate-300 hover:bg-slate-700 border border-slate-700';
        filterBar.innerHTML = `
          <button type="button" data-phase-tab="all" class="${btnCls(detailState.phaseFilter === 'all', 'bg-sky-500 text-slate-950')}">Tất cả (${allMedia.length})</button>
          <button type="button" data-phase-tab="initial" class="${btnCls(detailState.phaseFilter === 'initial', 'bg-slate-200 text-slate-900')}">📂 Quy cách cũ (${oldCnt})</button>
          <button type="button" data-phase-tab="retest" class="${btnCls(detailState.phaseFilter === 'retest', 'bg-emerald-500 text-slate-950')}">🆕 Bổ sung mới (${newCnt})</button>
        `;
        filterBar.querySelectorAll('[data-phase-tab]').forEach(btn => {
          btn.addEventListener('click', () => {
            const nextPhase = btn.getAttribute('data-phase-tab') || 'all';
            detailState.phaseFilter = nextPhase;
            detailState.media =
              nextPhase === 'all'
                ? detailState.allMedia
                : detailState.allMedia.filter(m => (nextPhase === 'retest' ? m.phase === 'retest' : m.phase !== 'retest'));
            detailState.index = 0;
            renderDetailThumbsAndFilter();
            renderDetailSlide();
          });
        });
      } else {
        filterBar.classList.add('hidden');
        filterBar.innerHTML = '';
      }
    }

    if (detailState.media.length > 0) {
      thumbsRow.innerHTML = detailState.media
        .map((m, idx) => {
          const isNew = m.phase === 'retest';
          const activeCls = idx === detailState.index
            ? 'ring-2 ring-sky-400 border-sky-400'
            : isNew
              ? 'border-emerald-500 opacity-90 hover:opacity-100'
              : 'border-slate-700 opacity-75 hover:opacity-100';
          const hiddenOverlay = m.hidden
            ? `<span class="absolute inset-0 bg-black/60 text-white text-[11px] font-bold flex items-center justify-center">🙈</span>`
            : '';
          const phaseTag = hasBoth
            ? isNew
              ? `<span class="absolute bottom-0 inset-x-0 bg-emerald-600/90 text-white text-[9px] font-extrabold text-center leading-tight py-0.5">Mới</span>`
              : `<span class="absolute bottom-0 inset-x-0 bg-slate-900/80 text-slate-300 text-[9px] font-semibold text-center leading-tight py-0.5">Cũ</span>`
            : '';
          if (m.type === 'video') {
            return `<button type="button" data-detail-thumb="${idx}" class="relative w-14 h-14 rounded-lg bg-slate-800 text-white text-[10px] font-bold flex-shrink-0 flex flex-col items-center justify-center border overflow-hidden ${activeCls}"><span>▶</span><span>Clip</span>${phaseTag}${hiddenOverlay}</button>`;
          }
          return `<button type="button" data-detail-thumb="${idx}" class="relative w-14 h-14 rounded-lg overflow-hidden flex-shrink-0 border ${activeCls}">${renderImgTag(m, 'w-full h-full object-cover', m.name)}${phaseTag}${hiddenOverlay}</button>`;
        })
        .join('');
      hydrateTelegramImages('#modalProjectDetail');
    } else {
      thumbsRow.innerHTML = '';
    }
  }

  // --- Bộ tải trực tiếp Dự án (KHÔNG cần nén .zip): Word kèm ảnh, Excel, và tải trực tiếp Ảnh & Clip ---
  function sanitizeExportFileName(str) {
    return String(str || '')
      .replace(/[\\/:*?"<>|]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 120);
  }

  function buildProjectExportBaseName(proj) {
    const parts = [proj.projectName || 'Du_an'];
    if (proj.bagWeight && proj.bagWeight !== '--') parts.push(proj.bagWeight);
    if (proj.bagsPerCarton && proj.bagsPerCarton !== '--') parts.push(proj.bagsPerCarton);
    return sanitizeExportFileName(parts.join(' - ')) || 'Du_an_thu_tui';
  }

  function triggerDirectBlobDownload(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 15000);
  }

  function buildProjectSpecDocHtml(proj, isExcel, embeddedImages = []) {
    const origDate = proj.initialSpec && proj.initialSpec.test_date
      ? formatDisplayDate(proj.initialSpec.test_date)
      : formatDisplayDate(proj.date);
    const retestTs = proj.latestRetest
      ? (proj.latestRetest.added_at || formatDisplayDate(proj.latestRetest.retest_date || proj.date))
      : '';
    const statusText = proj.cartonFit === 'fit' ? 'Phù Hợp' : proj.cartonFit === 'not_fit' ? 'Không Phù Hợp' : 'Đang Đánh Giá';
    const headerTag = isExcel
      ? '<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns="http://www.w3.org/TR/REC-html40">'
      : '<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40">';

    const oldRowHtml = proj.latestRetest && proj.initialSpec
      ? `<tr>
           <td style="font-weight:bold;background:#fff1f2;color:#9f1239;">Quy cách cũ (Trước khi thay đổi)</td>
           <td style="background:#fff1f2;color:#881337;">
             Loại túi: ${escapeHtml(proj.initialSpec.bag_type || '--')} | Size túi: ${escapeHtml(proj.initialSpec.bag_size || '--')} |
             KL: ${escapeHtml(proj.initialSpec.bag_weight || '--')} (${escapeHtml(proj.initialSpec.bags_per_carton || '--')}) |
             Size thùng cũ: ${escapeHtml(proj.initialSpec.trial_carton_size || '--')}
           </td>
         </tr>`
      : '';

    const imagesSectionHtml =
      !isExcel && embeddedImages.length > 0
        ? `<h3 style="color:#0f172a;margin-top:18px;border-bottom:1px solid #cbd5e1;padding-bottom:4px;">HÌNH ẢNH THỰC TẾ (${embeddedImages.length} ảnh)</h3>
           <div>
             ${embeddedImages
               .map(
                 (im, i) => `
               <div style="margin:12px 0;page-break-inside:avoid;">
                 <div style="font-size:12px;font-weight:bold;color:#334155;margin-bottom:4px;">${i + 1}. ${escapeHtml(im.caption)}</div>
                 <img src="${im.dataUrl}" width="480" style="max-width:480px;height:auto;border:1px solid #cbd5e1;" />
               </div>`
               )
               .join('')}
           </div>`
        : '';

    return `<html ${headerTag.slice(6)}<head><meta http-equiv="Content-Type" content="text/html; charset=utf-8"><title>${escapeHtml(proj.projectName)}</title>
      <style>
        body { font-family: Arial, sans-serif; font-size: 13px; color: #0f172a; }
        h2 { color: #065f46; margin-bottom: 4px; }
        table { border-collapse: collapse; width: 100%; margin-top: 10px; }
        th, td { border: 1px solid #94a3b8; padding: 8px 10px; text-align: left; vertical-align: top; }
        th { background: #ecfdf5; color: #065f46; font-weight: bold; width: 32%; }
      </style></head><body>
      <h2>THÔNG TIN QUY CÁCH THỬ TÚI &amp; ĐÓNG THÙNG</h2>
      <table>
        <tr><th>Tên dự án</th><td><b>${escapeHtml(proj.projectName)}</b></td></tr>
        <tr><th>Ngày thực hiện ban đầu</th><td>${escapeHtml(origDate)}</td></tr>
        ${retestTs ? `<tr><th>Mốc bổ sung / cải thiện</th><td style="color:#047857;font-weight:bold;">${escapeHtml(retestTs)}</td></tr>` : ''}
        <tr><th>Loại túi</th><td>${escapeHtml(proj.bagType)}</td></tr>
        <tr><th>Size túi</th><td>${escapeHtml(proj.bagSize)}</td></tr>
        <tr><th>Khối lượng túi</th><td><b>${escapeHtml(proj.bagWeight)}</b></td></tr>
        <tr><th>Số lượng túi / thùng</th><td><b>${escapeHtml(proj.bagsPerCarton)}</b></td></tr>
        <tr><th>Size thùng phù hợp</th><td><b>${escapeHtml(proj.cartonSize)}</b></td></tr>
        <tr><th>Đánh giá kết quả</th><td style="font-weight:bold;color:${proj.cartonFit === 'fit' ? '#047857' : '#be123c'};">${escapeHtml(statusText)}</td></tr>
        ${proj.suggestedCartonSize ? `<tr><th>Thùng đề xuất</th><td>${escapeHtml(proj.suggestedCartonSize)}</td></tr>` : ''}
        ${oldRowHtml}
        <tr><th>Ghi chú thực tế</th><td style="white-space:pre-line;">${escapeHtml(proj.notes || '--')}</td></tr>
      </table>
      ${imagesSectionHtml}
    </body></html>`;
  }

  function blobToDataUrl(blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('Không đọc được ảnh'));
      reader.readAsDataURL(blob);
    });
  }

  async function fetchMediaBlobDirect(item) {
    if (item.source === 'telegram' && item.tg_file_id) {
      if (await checkCfMediaProxy()) {
        const resp = await fetch(buildCfMediaUrl(item.tg_file_id));
        if (!resp.ok) return null;
        const mime = resp.headers.get('Content-Type') || (item.type === 'video' ? 'video/mp4' : 'image/jpeg');
        const rawBlob = await resp.blob();
        return { blob: new Blob([rawBlob], { type: mime }), mime };
      }
      const res = await fetchTelegramMedia(item.tg_file_id);
      if (!res || !res.ok || !res.data_url) return null;
      const parsed = dataUrlToBlob(res.data_url, item.type === 'video' ? 'video/mp4' : 'image/jpeg');
      return parsed ? { blob: parsed.blob, mime: parsed.mime } : null;
    }
    const url = item.download || item.full || item.url;
    if (!url) return null;
    try {
      const resp = await fetch(url);
      if (!resp.ok) return null;
      const mime = resp.headers.get('Content-Type') || (item.type === 'video' ? 'video/mp4' : 'image/jpeg');
      const rawBlob = await resp.blob();
      return { blob: new Blob([rawBlob], { type: mime }), mime };
    } catch (_) {
      return null;
    }
  }

  function extFromMime(mime, isVideo) {
    const m = String(mime || '').toLowerCase();
    if (m.includes('png')) return 'png';
    if (m.includes('webp')) return 'webp';
    if (m.includes('gif')) return 'gif';
    if (m.includes('webm')) return 'webm';
    if (m.includes('quicktime')) return 'mov';
    if (m.includes('mp4') || isVideo) return 'mp4';
    return 'jpg';
  }

  async function downloadProjectWordWithImages(proj, btnEl) {
    if (!proj) return;
    const statusEl = document.getElementById('downloadProjectStatus');
    const orig = btnEl ? btnEl.innerHTML : '';
    if (btnEl) {
      btnEl.disabled = true;
      btnEl.innerHTML = '<span>⏳ Đang tạo file Word...</span>';
    }
    try {
      const baseName = buildProjectExportBaseName(proj);
      const visibleImgs = (proj.media || []).filter(m => m.type === 'image' && (isAdmin() || !m.hidden));
      const embedded = [];
      for (let i = 0; i < visibleImgs.length; i++) {
        if (statusEl) statusEl.textContent = `Đang gắn ảnh ${i + 1}/${visibleImgs.length} vào file Word...`;
        try {
          const got = await fetchMediaBlobDirect(visibleImgs[i]);
          if (got && got.blob) {
            const dataUrl = await blobToDataUrl(got.blob);
            const phaseTag = visibleImgs[i].phase === 'retest' ? '[Quy cách mới] ' : '';
            embedded.push({ caption: phaseTag + (visibleImgs[i].name || `Ảnh #${i + 1}`), dataUrl });
          }
        } catch (_) {}
      }
      const html = '\uFEFF' + buildProjectSpecDocHtml(proj, false, embedded);
      const blob = new Blob([html], { type: 'application/msword;charset=utf-8' });
      triggerDirectBlobDownload(blob, `${baseName}.doc`);
      if (statusEl) statusEl.textContent = `✅ Đã tải "${baseName}.doc" (kèm ${embedded.length} ảnh)!`;
      if (typeof window.showToast === 'function') {
        window.showToast(`📄 Đã tải file Word "${baseName}.doc"!`, 'success');
      }
    } catch (err) {
      alert('Lỗi tạo file Word: ' + err.message);
    } finally {
      if (btnEl) {
        btnEl.disabled = false;
        btnEl.innerHTML = orig;
      }
    }
  }

  function downloadProjectExcelDirect(proj) {
    if (!proj) return;
    const baseName = buildProjectExportBaseName(proj);
    const html = '\uFEFF' + buildProjectSpecDocHtml(proj, true, []);
    const blob = new Blob([html], { type: 'application/vnd.ms-excel;charset=utf-8' });
    triggerDirectBlobDownload(blob, `${baseName}.xls`);
    const statusEl = document.getElementById('downloadProjectStatus');
    if (statusEl) statusEl.textContent = `✅ Đã tải bảng Excel "${baseName}.xls"!`;
    if (typeof window.showToast === 'function') {
      window.showToast(`📊 Đã tải file Excel "${baseName}.xls"!`, 'success');
    }
  }

  async function downloadSingleMediaDirect(proj, item, indexNum, btnEl) {
    if (!item) return;
    const baseName = buildProjectExportBaseName(proj || { projectName: 'Du_an' });
    const isVid = item.type === 'video';
    const orig = btnEl ? btnEl.textContent : '';
    if (btnEl) {
      btnEl.disabled = true;
      btnEl.textContent = '⏳ Đang tải...';
    }
    try {
      const got = await fetchMediaBlobDirect(item);
      if (!got || !got.blob) {
        alert(isVid ? 'Không tải được clip này (có thể vượt 20 MB của Telegram).' : 'Không tải được ảnh này.');
        return;
      }
      const ext = extFromMime(got.mime, isVid);
      const phaseTag = item.phase === 'retest' ? 'Moi_' : '';
      const fname = `${baseName} - ${phaseTag}${isVid ? 'Clip' : 'Anh'}_${String(indexNum).padStart(2, '0')}.${ext}`;
      triggerDirectBlobDownload(got.blob, fname);
    } finally {
      if (btnEl) {
        btnEl.disabled = false;
        btnEl.textContent = orig;
      }
    }
  }

  async function downloadAllMediaDirect(proj, btnEl) {
    if (!proj) return;
    const statusEl = document.getElementById('downloadProjectStatus');
    const orig = btnEl ? btnEl.innerHTML : '';
    const visibleMedia = (proj.media || []).filter(m => isAdmin() || !m.hidden);
    if (!visibleMedia.length) {
      alert('Dự án này chưa có hình ảnh hoặc clip để tải.');
      return;
    }
    if (btnEl) {
      btnEl.disabled = true;
      btnEl.innerHTML = `<span>⏳ Đang tải 0 / ${visibleMedia.length} tệp...</span>`;
    }
    let okCnt = 0;
    let skipCnt = 0;
    try {
      const baseName = buildProjectExportBaseName(proj);
      let imgIdx = 0;
      let vidIdx = 0;
      for (let i = 0; i < visibleMedia.length; i++) {
        const m = visibleMedia[i];
        if (btnEl) btnEl.innerHTML = `<span>⏳ Đang tải ${i + 1} / ${visibleMedia.length} tệp...</span>`;
        if (statusEl) statusEl.textContent = `Đang tải trực tiếp ${m.type === 'video' ? 'clip' : 'ảnh'} (${i + 1}/${visibleMedia.length})...`;
        try {
          const got = await fetchMediaBlobDirect(m);
          if (!got || !got.blob) {
            skipCnt++;
            continue;
          }
          const isVid = m.type === 'video';
          const num = String(isVid ? ++vidIdx : ++imgIdx).padStart(2, '0');
          const ext = extFromMime(got.mime, isVid);
          const phaseTag = m.phase === 'retest' ? 'Moi_' : '';
          const fname = `${baseName} - ${phaseTag}${isVid ? 'Clip' : 'Anh'}_${num}.${ext}`;
          triggerDirectBlobDownload(got.blob, fname);
          okCnt++;
          await sleepMs(400);
        } catch (_) {
          skipCnt++;
        }
      }
      if (statusEl) {
        statusEl.textContent = skipCnt
          ? `✅ Đã tải ${okCnt} tệp gốc về máy (bỏ qua ${skipCnt} tệp lỗi / > 20 MB).`
          : `✅ Đã tải xong toàn bộ ${okCnt} ảnh & clip gốc về thư mục Downloads!`;
      }
      if (typeof window.showToast === 'function') {
        window.showToast(`📥 Đã tải ${okCnt} ảnh/clip trực tiếp về máy (không cần giải nén)!`, 'success');
      }
    } finally {
      if (btnEl) {
        btnEl.disabled = false;
        btnEl.innerHTML = orig;
      }
    }
  }

  function showDownloadConfirmModal(message, onConfirm) {
    let modal = document.getElementById('prjDownloadConfirmModal');
    if (!modal) {
      modal = document.createElement('div');
      modal.id = 'prjDownloadConfirmModal';
      modal.className = 'fixed inset-0 z-[120] hidden flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4';
      modal.innerHTML = `
        <div class="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-sm w-full p-5 space-y-4">
          <div class="text-sm font-bold text-slate-900 leading-snug" id="prjDlConfirmText"></div>
          <div class="grid grid-cols-2 gap-2.5">
            <button type="button" id="btnPrjDlConfirmNo" class="py-2 px-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs transition">Không</button>
            <button type="button" id="btnPrjDlConfirmYes" class="py-2 px-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs shadow transition">Có, tải ngay</button>
          </div>
        </div>`;
      document.body.appendChild(modal);
    }
    const txtEl = document.getElementById('prjDlConfirmText');
    if (txtEl) txtEl.textContent = message;

    const yesBtn = document.getElementById('btnPrjDlConfirmYes');
    const noBtn = document.getElementById('btnPrjDlConfirmNo');
    const newYes = yesBtn.cloneNode(true);
    const newNo = noBtn.cloneNode(true);
    yesBtn.parentNode.replaceChild(newYes, yesBtn);
    noBtn.parentNode.replaceChild(newNo, noBtn);

    newNo.addEventListener('click', () => modal.classList.add('hidden'));
    newYes.addEventListener('click', () => {
      modal.classList.add('hidden');
      if (typeof onConfirm === 'function') onConfirm();
    });
    modal.classList.remove('hidden');
  }

  function buildSingleFileProjectReportHtml(proj, phaseMode, embeddedMedia) {
    const isOld = phaseMode === 'initial' && Boolean(proj.latestRetest);
    const isNew = phaseMode === 'retest' && Boolean(proj.latestRetest);
    const init = proj.initialSpec || {};
    const rt = proj.latestRetest || {};
    const pickOld = (k, fallback) => {
      if (init && init[k]) return String(init[k]);
      if (rt.old_values && rt.old_values[k]) return String(rt.old_values[k]);
      return fallback || '--';
    };

    const spec = isOld
      ? {
          titleBadge: 'QUY CÁCH CŨ (TRƯỚC KHI THAY ĐỔI)',
          themeBg: '#fff1f2',
          themeBorder: '#fda4af',
          themeText: '#9f1239',
          date: init.test_date ? formatDisplayDate(init.test_date) : formatDisplayDate(proj.date),
          bagType: pickOld('bag_type', proj.bagType),
          bagSize: pickOld('bag_size', proj.bagSize),
          bagWeight: pickOld('bag_weight', proj.bagWeight),
          bagsPerCarton: pickOld('bags_per_carton', proj.bagsPerCarton),
          cartonSize: pickOld('trial_carton_size', proj.cartonSize),
          status: (init.carton_fit || rt.prev_carton_fit) === 'fit' ? '✔ Phù Hợp' : '✘ Không Phù Hợp',
          notes: init.notes || proj.notes || '--'
        }
      : {
          titleBadge: isNew
            ? `QUY CÁCH MỚI (ĐÃ BỔ SUNG ${rt.added_at || formatDisplayDate(rt.retest_date || proj.date)})`
            : proj.cartonFit === 'fit'
              ? 'QUY CÁCH PHÙ HỢP'
              : 'QUY CÁCH KHÔNG PHÙ HỢP',
          themeBg: proj.cartonFit === 'fit' ? '#ecfdf5' : '#fff1f2',
          themeBorder: proj.cartonFit === 'fit' ? '#6ee7b7' : '#fda4af',
          themeText: proj.cartonFit === 'fit' ? '#065f46' : '#9f1239',
          date: isNew
            ? (rt.added_at || formatDisplayDate(rt.retest_date || proj.date))
            : formatDisplayDate(proj.date),
          bagType: proj.bagType,
          bagSize: proj.bagSize,
          bagWeight: proj.bagWeight,
          bagsPerCarton: proj.bagsPerCarton,
          cartonSize: proj.cartonSize,
          status: proj.cartonFit === 'fit' ? '✔ Phù Hợp' : proj.cartonFit === 'not_fit' ? '✘ Không Phù Hợp' : '⏳ Đang Đánh Giá',
          notes: proj.notes || '--'
        };

    const photos = embeddedMedia.filter(m => m.type === 'image');
    const videos = embeddedMedia.filter(m => m.type === 'video');

    const photosHtml = photos.length
      ? `<section class="card">
           <h3>📷 Hình ảnh thực tế (${photos.length} ảnh)</h3>
           <div class="gallery">
             ${photos
               .map(
                 (im, i) => `
               <figure class="photo-item">
                 <img src="${im.dataUrl}" alt="${escapeHtml(im.caption)}" onclick="openZoom(this.src)" style="${im.rotation ? `transform:rotate(${im.rotation}deg)` : ''}" />
                 <figcaption>${i + 1}. ${escapeHtml(im.caption)}</figcaption>
               </figure>`
               )
               .join('')}
           </div>
         </section>`
      : '';

    const videosHtml = videos.length
      ? `<section class="card">
           <h3>🎬 Clip thực tế (${videos.length} clip)</h3>
           <div class="videos">
             ${videos
               .map(
                 (v, i) => `
               <div class="video-item">
                 <div class="vid-cap">${i + 1}. ${escapeHtml(v.caption)}</div>
                 <video src="${v.dataUrl}" controls playsinline style="${v.rotation ? `transform:rotate(${v.rotation}deg)` : ''}"></video>
               </div>`
               )
               .join('')}
           </div>
         </section>`
      : '';

    return `<!DOCTYPE html>
<html lang="vi">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>${escapeHtml(proj.projectName)} — ${escapeHtml(spec.titleBadge)}</title>
<style>
  * { box-sizing: border-box; }
  body { margin: 0; padding: 20px; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif; background: #f1f5f9; color: #0f172a; }
  .wrap { max-width: 1000px; margin: 0 auto; display: flex; flex-direction: column; gap: 16px; }
  .header { background: #0f172a; color: #fff; padding: 18px 22px; border-radius: 14px; display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px; }
  .header h1 { margin: 0; font-size: 20px; }
  .header .sub { font-size: 12px; color: #94a3b8; margin-top: 4px; }
  .badge { display: inline-block; padding: 5px 12px; border-radius: 999px; font-size: 12px; font-weight: 700; background: ${spec.themeBg}; color: ${spec.themeText}; border: 1px solid ${spec.themeBorder}; }
  .btn-print { border: none; background: #2563eb; color: #fff; font-weight: 700; font-size: 12px; padding: 8px 14px; border-radius: 8px; cursor: pointer; }
  .card { background: #fff; border: 1px solid #e2e8f0; border-radius: 14px; padding: 18px; }
  .card h3 { margin: 0 0 12px; font-size: 15px; color: #0f172a; }
  .spec-table { width: 100%; border-collapse: collapse; font-size: 13.5px; }
  .spec-table th, .spec-table td { border: 1px solid #cbd5e1; padding: 9px 12px; text-align: left; }
  .spec-table th { width: 30%; background: ${spec.themeBg}; color: ${spec.themeText}; font-weight: 700; }
  .gallery { display: grid; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); gap: 12px; }
  .photo-item { margin: 0; border: 1px solid #e2e8f0; border-radius: 10px; overflow: hidden; background: #0f172a; }
  .photo-item img { width: 100%; height: 240px; object-fit: contain; display: block; cursor: zoom-in; background: #0b1120; }
  .photo-item figcaption { padding: 7px 10px; font-size: 12px; color: #e2e8f0; background: #1e293b; }
  .videos { display: flex; flex-direction: column; gap: 14px; }
  .video-item { border: 1px solid #e2e8f0; border-radius: 10px; overflow: hidden; background: #0b1120; padding: 10px; }
  .vid-cap { font-size: 12.5px; font-weight: 700; color: #e2e8f0; margin-bottom: 8px; }
  .video-item video { width: 100%; max-height: 520px; border-radius: 8px; background: #000; }
  #zoomOverlay { position: fixed; inset: 0; background: rgba(0,0,0,0.9); display: none; align-items: center; justify-content: center; z-index: 999; padding: 20px; cursor: zoom-out; }
  #zoomOverlay img { max-width: 95vw; max-height: 92vh; border-radius: 10px; }
  @media print { .btn-print, .videos { display: none !important; } body { background: #fff; padding: 0; } }
</style>
</head>
<body>
<div class="wrap">
  <div class="header">
    <div>
      <h1>${escapeHtml(proj.projectName)}</h1>
      <div class="sub">Ngày: ${escapeHtml(spec.date)} • ${escapeHtml(spec.bagWeight)} (${escapeHtml(spec.bagsPerCarton)})</div>
    </div>
    <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
      <span class="badge">${escapeHtml(spec.titleBadge)}</span>
      <button class="btn-print" onclick="window.print()">🖨️ In / Lưu PDF</button>
    </div>
  </div>

  <section class="card">
    <h3>📋 Thông tin quy cách thử túi &amp; thùng</h3>
    <table class="spec-table">
      <tr><th>Tên dự án</th><td><b>${escapeHtml(proj.projectName)}</b></td></tr>
      <tr><th>Ngày thực hiện</th><td>${escapeHtml(spec.date)}</td></tr>
      <tr><th>Loại túi</th><td>${escapeHtml(spec.bagType)}</td></tr>
      <tr><th>Size túi</th><td><b>${escapeHtml(spec.bagSize)}</b></td></tr>
      <tr><th>Khối lượng túi</th><td><b>${escapeHtml(spec.bagWeight)}</b></td></tr>
      <tr><th>Số lượng túi / thùng</th><td><b>${escapeHtml(spec.bagsPerCarton)}</b></td></tr>
      <tr><th>Size thùng</th><td><b>${escapeHtml(spec.cartonSize)}</b></td></tr>
      <tr><th>Đánh giá kết quả</th><td style="font-weight:700;color:${spec.themeText};">${escapeHtml(spec.status)}</td></tr>
      <tr><th>Ghi chú thực tế</th><td style="white-space:pre-line;">${escapeHtml(spec.notes)}</td></tr>
    </table>
  </section>

  ${photosHtml}
  ${videosHtml}
</div>
<div id="zoomOverlay" onclick="this.style.display='none'"><img id="zoomImg" src="" /></div>
<script>
function openZoom(src) {
  document.getElementById('zoomImg').src = src;
  document.getElementById('zoomOverlay').style.display = 'flex';
}
</script>
</body>
</html>`;
  }

  async function executeSingleFileProjectDownload(proj, phaseMode, btnEl) {
    if (!proj) return;
    const statusEl = document.getElementById('downloadProjectStatus');
    const orig = btnEl ? btnEl.innerHTML : '';

    const isOld = phaseMode === 'initial' && Boolean(proj.latestRetest);
    const isNew = phaseMode === 'retest' && Boolean(proj.latestRetest);
    const init = proj.initialSpec || {};

    const baseParts = [proj.projectName || 'Du_an'];
    const wVal = isOld ? (init.bag_weight || proj.bagWeight) : proj.bagWeight;
    const pVal = isOld ? (init.bags_per_carton || proj.bagsPerCarton) : proj.bagsPerCarton;
    if (wVal && wVal !== '--') baseParts.push(wVal);
    if (pVal && pVal !== '--') baseParts.push(pVal);
    if (isOld) baseParts.push('Quy cách cũ');
    else if (isNew) baseParts.push('Quy cách mới');
    const finalFileName = `${sanitizeExportFileName(baseParts.join(' - ')) || 'Du_an_thu_tui'}.html`;

    const allVisible = (proj.media || []).filter(m => isAdmin() || !m.hidden);
    const targetMedia = isOld
      ? allVisible.filter(m => m.phase !== 'retest')
      : isNew
        ? allVisible.filter(m => m.phase === 'retest')
        : allVisible;

    if (btnEl) {
      btnEl.disabled = true;
      btnEl.innerHTML = '<span>⏳ Đang gộp file...</span>';
    }

    const embedded = [];
    let skipCnt = 0;

    try {
      for (let i = 0; i < targetMedia.length; i++) {
        const m = targetMedia[i];
        if (btnEl) btnEl.innerHTML = `<span>⏳ Gộp tệp ${i + 1}/${targetMedia.length}...</span>`;
        if (statusEl) statusEl.textContent = `Đang nhúng ${m.type === 'video' ? 'clip' : 'ảnh'} (${i + 1}/${targetMedia.length}) vào 1 file tổng...`;
        try {
          const got = await fetchMediaBlobDirect(m);
          if (!got || !got.blob) {
            skipCnt++;
            continue;
          }
          const dataUrl = await blobToDataUrl(got.blob);
          embedded.push({
            type: m.type,
            caption: m.name || (m.type === 'video' ? `Clip #${i + 1}` : `Ảnh #${i + 1}`),
            rotation: Number(m.rotation || 0),
            dataUrl
          });
        } catch (_) {
          skipCnt++;
        }
      }

      if (btnEl) btnEl.innerHTML = '<span>💾 Đang xuất 1 file tổng...</span>';
      const htmlStr = buildSingleFileProjectReportHtml(proj, phaseMode, embedded);
      const blob = new Blob([htmlStr], { type: 'text/html;charset=utf-8' });
      triggerDirectBlobDownload(blob, finalFileName);

      if (statusEl) {
        statusEl.textContent = `✅ Đã tải 1 file tổng "${finalFileName}" (${embedded.length} ảnh/clip${skipCnt ? `, bỏ qua ${skipCnt} lỗi` : ''})!`;
      }
      if (typeof window.showToast === 'function') {
        window.showToast(`📥 Đã tải 1 file tổng "${finalFileName}" về Downloads!`, 'success');
      }
    } catch (err) {
      alert('Không thể tạo file tổng: ' + err.message);
      if (statusEl) statusEl.textContent = 'Lỗi tạo file: ' + err.message;
    } finally {
      if (btnEl) {
        btnEl.disabled = false;
        btnEl.innerHTML = orig;
      }
    }
  }

  function promptAndDownloadProject(proj, phaseMode, btnEl) {
    if (!proj) return;
    const label =
      phaseMode === 'initial' && proj.latestRetest
        ? `Quy cách CŨ của dự án "${proj.projectName}"`
        : phaseMode === 'retest' && proj.latestRetest
          ? `Quy cách MỚI của dự án "${proj.projectName}"`
          : `dự án "${proj.projectName}"`;
    showDownloadConfirmModal(`Bạn có muốn tải ${label} không?`, () => {
      executeSingleFileProjectDownload(proj, phaseMode, btnEl);
    });
  }

  function openProjectDetail(projectId, startIndex = 0) {
    const proj = ArchiveState.projects.find(p => p.id === String(projectId));
    if (!proj) return;

    detailState.projectId = proj.id;
    detailState.allMedia = proj.media || [];
    detailState.phaseFilter = 'all';
    detailState.media = detailState.allMedia;
    detailState.index = detailState.media.length
      ? Math.max(0, Math.min(startIndex, detailState.media.length - 1))
      : 0;

    document.getElementById('detailProjectTitle').textContent = proj.projectName;
    document.getElementById('detailProjectBadge').innerHTML = buildFitBadgeHtml(proj);

    const origDate = proj.initialSpec && proj.initialSpec.test_date ? formatDisplayDate(proj.initialSpec.test_date) : formatDisplayDate(proj.date);
    const metaEl = document.getElementById('detailProjectMeta');
    if (metaEl) {
      if (proj.latestRetest) {
        const ts = proj.latestRetest.added_at || formatDisplayDate(proj.latestRetest.retest_date || proj.date);
        metaEl.innerHTML = `Ngày ban đầu: <b>${escapeHtml(origDate)}</b> • <span class="text-emerald-300 font-bold">🔄 Bổ sung lúc: ${escapeHtml(ts)}</span>`;
      } else {
        metaEl.textContent = `Ngày thực hiện: ${formatDisplayDate(proj.date)}`;
      }
    }

    const infoGrid = document.getElementById('detailInfoGrid');
    const hasRetest = Boolean(proj.latestRetest);
    const downloadAreaHtml = hasRetest
      ? `<div class="pt-1 space-y-1.5">
           <div class="grid grid-cols-2 gap-2">
             <button type="button" id="btnDownloadOldSpec" class="py-2.5 px-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-[11px] shadow-sm flex items-center justify-center gap-1 transition">
               <span>📥 Tải Quy cách Cũ</span>
             </button>
             <button type="button" id="btnDownloadNewSpec" class="py-2.5 px-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px] shadow-sm flex items-center justify-center gap-1 transition">
               <span>📥 Tải Quy cách Mới</span>
             </button>
           </div>
           <div id="downloadProjectStatus" class="text-[10px] text-slate-400 text-center"></div>
         </div>`
      : `<div class="pt-1 space-y-1">
           <button type="button" id="btnDownloadProjectDirect" class="w-full py-2.5 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs shadow-sm flex items-center justify-center gap-1.5 transition">
             <span>📥 Tải thông tin dự án</span>
           </button>
           <div id="downloadProjectStatus" class="text-[10px] text-slate-400 text-center"></div>
         </div>`;

    infoGrid.innerHTML = `
      ${buildSpecBoxesHtml(proj, 'modal')}

      ${
        proj.cartonFit === 'not_fit'
          ? `<div class="p-3.5 rounded-xl bg-rose-50 border border-rose-200 space-y-2">
               <div class="font-bold text-rose-800">✘ Kết quả: Không Phù Hợp</div>
               <div class="text-rose-700">👉 <strong>Thùng đề xuất:</strong> <span class="font-mono font-bold underline">${escapeHtml(proj.suggestedCartonSize || 'Chưa cập nhật')}</span></div>
               ${
                 isAdmin() && proj.suggestedCartonSize
                   ? `<div class="pt-2 border-t border-rose-200/80 flex flex-wrap items-center gap-2 text-xs">
                        <span class="font-bold text-slate-700">Checklist lần cuối:</span>
                        <button type="button" id="btnDetailProposedFit" class="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px] transition">✔ Thùng đề xuất Phù Hợp (Chốt)</button>
                        <button type="button" id="btnDetailProposedNotFit" class="px-2.5 py-1 rounded-lg bg-amber-100 hover:bg-amber-200 text-amber-900 border border-amber-300 font-bold text-[11px] transition">✘ Vẫn Không Phù Hợp</button>
                      </div>`
                   : ''
               }
             </div>`
          : `<div class="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200">
               <div class="font-bold text-emerald-800">✔ Kết quả: ${escapeHtml(proj.cartonEvaluation)}</div>
             </div>`
      }

      ${
        proj.notes
          ? `<div class="p-3.5 rounded-xl bg-amber-50/70 border border-amber-200">
               <div class="text-[10px] uppercase tracking-wider text-amber-700 font-bold mb-1">Ghi chú thực tế</div>
               <div class="text-slate-700 leading-relaxed whitespace-pre-line">${escapeHtml(proj.notes)}</div>
             </div>`
          : ''
      }

      ${downloadAreaHtml}
    `;

    document.getElementById('btnDownloadProjectDirect')?.addEventListener('click', e => {
      promptAndDownloadProject(proj, 'all', e.currentTarget);
    });
    document.getElementById('btnDownloadOldSpec')?.addEventListener('click', e => {
      promptAndDownloadProject(proj, 'initial', e.currentTarget);
    });
    document.getElementById('btnDownloadNewSpec')?.addEventListener('click', e => {
      promptAndDownloadProject(proj, 'retest', e.currentTarget);
    });

    document.getElementById('btnDetailProposedFit')?.addEventListener('click', e => {
      confirmProposedCarton(proj.id, 'fit', e.currentTarget);
    });
    document.getElementById('btnDetailProposedNotFit')?.addEventListener('click', e => {
      confirmProposedCarton(proj.id, 'not_fit', e.currentTarget);
    });

    // Nút thao tác dành riêng cho Admin trong Modal Chi Tiết
    const adminBox = document.getElementById('detailAdminActions');
    if (adminBox) {
      if (isAdmin()) {
        adminBox.classList.remove('hidden');
        adminBox.innerHTML = `
          <button type="button" id="btnDetailEdit" class="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold transition">✏️ Chỉnh sửa</button>
          <button type="button" id="btnDetailToggleProjHide" class="px-3 py-1.5 rounded-lg ${proj.hiddenProject ? 'bg-amber-400 text-slate-950 hover:bg-amber-300' : 'bg-slate-100 hover:bg-slate-200 text-slate-800'} text-xs font-bold transition">${proj.hiddenProject ? '🙈 Hiện dự án' : '👁️ Ẩn dự án'}</button>
          <button type="button" id="btnDetailDelete" class="px-3 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-bold border border-rose-200 transition ml-auto">🗑️ Xóa</button>
        `;
        document.getElementById('btnDetailEdit')?.addEventListener('click', () => {
          closeProjectDetail();
          openProjectModal(proj);
        });
        document.getElementById('btnDetailToggleProjHide')?.addEventListener('click', async e => {
          await toggleProjectVisibility(proj.id, !proj.hiddenProject, e.currentTarget);
          openProjectDetail(proj.id, detailState.index);
        });
        document.getElementById('btnDetailDelete')?.addEventListener('click', async () => {
          closeProjectDetail();
          await deleteProjectById(proj.id);
        });
      } else {
        adminBox.classList.add('hidden');
        adminBox.innerHTML = '';
      }
    }

    document.getElementById('modalProjectDetail').classList.remove('hidden');
    renderDetailThumbsAndFilter();
    renderDetailSlide();
  }

  async function toggleCurrentDetailMediaVisibility() {
    if (!isAdmin()) return;
    const item = detailState.media[detailState.index];
    if (!item || !item.mediaId || !detailState.projectId) return;
    const btn = document.getElementById('btnDetailToggleHide');
    const nextHidden = !item.hidden;
    if (btn) {
      btn.disabled = true;
      btn.textContent = '⏳ Đang lưu...';
    }
    try {
      await gasPost({
        api_action: 'toggle_media_visibility',
        id: Number(detailState.projectId),
        media_id: item.mediaId,
        hidden: nextHidden
      });
      item.hidden = nextHidden;
      await fetchProjects(false);
      // Mở lại đúng vị trí slide hiện tại để cập nhật badge 🙈 & nút Ẩn/Hiện
      openProjectDetail(detailState.projectId, detailState.index);
      if (typeof window.showToast === 'function') {
        window.showToast(
          nextHidden ? '🙈 Đã ẩn ảnh/clip này khỏi chế độ Khách xem!' : '👁️ Đã hiện lại ảnh/clip này cho Khách xem!',
          'success'
        );
      }
    } catch (err) {
      alert('Không đổi được trạng thái hiển thị: ' + err.message);
      if (btn) btn.disabled = false;
    }
  }

  async function rotateCurrentDetailMedia() {
    const item = detailState.media[detailState.index];
    if (!item) return;
    const nextRot = ((Number(item.rotation || 0) + 90) % 360 + 360) % 360;
    item.rotation = nextRot;
    const stage = document.getElementById('detailMediaStage');
    const mediaEl = stage ? stage.querySelector('img, video') : null;
    applyMediaRotationStyle(mediaEl, nextRot, false);

    // Nếu là Admin, lưu vĩnh viễn góc xoay lên Cloud để mọi khách xem đều thấy đúng chiều!
    if (isAdmin() && item.mediaId && detailState.projectId) {
      const btn = document.getElementById('btnDetailRotate');
      if (btn) btn.textContent = `↻ Xoay (${nextRot}°)`;
      try {
        await gasPost({
          api_action: 'set_media_rotation',
          id: Number(detailState.projectId),
          media_id: item.mediaId,
          rotation: nextRot
        });
        // Cập nhật bộ nhớ cục bộ để khỏi cần reload giật video đang phát
        const proj = ArchiveState.projects.find(p => p.id === String(detailState.projectId));
        if (proj && Array.isArray(proj.media)) {
          const found = proj.media.find(m => m.mediaId === item.mediaId);
          if (found) found.rotation = nextRot;
        }
        if (typeof window.showToast === 'function') {
          window.showToast(`↻ Đã xoay ${nextRot}° & lưu cho tất cả người xem!`, 'success');
        }
      } catch (err) {
        if (typeof window.showToast === 'function') {
          window.showToast('Lỗi lưu góc xoay: ' + err.message, 'error');
        }
      }
    }
  }

  async function toggleCurrentDetailMediaPhase() {
    if (!isAdmin()) return;
    const item = detailState.media[detailState.index];
    if (!item || !item.mediaId || !detailState.projectId) return;
    const nextPhase = item.phase === 'retest' ? 'initial' : 'retest';
    const btn = document.getElementById('btnDetailTogglePhase');
    if (btn) {
      btn.disabled = true;
      btn.textContent = '⏳ Đang đổi...';
    }
    try {
      await gasPost({
        api_action: 'set_media_phase',
        id: Number(detailState.projectId),
        media_id: item.mediaId,
        phase: nextPhase
      });
      await fetchProjects(false);
      openProjectDetail(detailState.projectId, detailState.index);
      if (typeof window.showToast === 'function') {
        window.showToast(
          nextPhase === 'retest' ? '🆕 Đã chuyển thẻ sang Quy cách MỚI (Bổ sung)!' : '📂 Đã chuyển thẻ sang Quy cách CŨ (Ban đầu)!',
          'success'
        );
      }
    } catch (err) {
      alert('Không đổi được thẻ Cũ/Mới: ' + err.message);
      if (btn) btn.disabled = false;
    }
  }

  async function deleteCurrentDetailMedia() {
    if (!isAdmin()) return;
    const item = detailState.media[detailState.index];
    if (!item || !item.mediaId || !detailState.projectId) return;
    const label = item.type === 'video' ? 'clip' : 'hình ảnh';
    if (!confirm(`Bạn có chắc chắn muốn XÓA VĨNH VIỄN ${label} "${item.name || ''}" khỏi dự án này không?`)) {
      return;
    }
    const btn = document.getElementById('btnDetailDeleteMedia');
    if (btn) {
      btn.disabled = true;
      btn.textContent = '⏳ Đang xóa...';
    }
    try {
      await gasPost({
        api_action: 'delete_media',
        id: Number(detailState.projectId),
        media_id: item.mediaId
      });
      await fetchProjects(false);
      const nextIdx = Math.max(0, detailState.index - 1);
      openProjectDetail(detailState.projectId, nextIdx);
      if (typeof window.showToast === 'function') {
        window.showToast(`🗑️ Đã xóa ${label} khỏi dự án!`, 'info');
      }
    } catch (err) {
      alert('Không xóa được tệp: ' + err.message);
      if (btn) btn.disabled = false;
    }
  }

  function renderDetailSlide() {
    const stage = document.getElementById('detailMediaStage');
    const counter = document.getElementById('detailMediaCounter');
    const caption = document.getElementById('detailMediaCaption');
    const prevBtn = document.getElementById('btnDetailPrev');
    const nextBtn = document.getElementById('btnDetailNext');
    const fsBtn = document.getElementById('btnDetailFullscreen');
    const total = detailState.media.length;
    const item = detailState.media[detailState.index] || null;
    const curProj = ArchiveState.projects.find(p => p.id === String(detailState.projectId)) || null;
    const projHasRetests = Boolean(curProj && curProj.retests && curProj.retests.length > 0);

    if (counter) counter.textContent = total ? `${detailState.index + 1} / ${total}` : '0 / 0';
    if (caption) {
      const hasRetestMedia = projHasRetests || (detailState.allMedia || []).some(m => m.phase === 'retest');
      const phaseBadge =
        item && hasRetestMedia
          ? item.phase === 'retest'
            ? `[🆕 Bổ sung mới${item.phaseDate ? ' ' + formatDisplayDate(item.phaseDate) : ''}] `
            : `[📂 Quy cách cũ${item.phaseDate ? ' ' + formatDisplayDate(item.phaseDate) : ''}] `
          : '';
      const hiddenTag = item && item.hidden ? ' (🙈 Đang ẩn với khách)' : '';
      caption.textContent = item ? phaseBadge + (item.name || item.slotLabel || '') + hiddenTag : 'Chưa có ảnh / clip';
    }
    if (prevBtn) prevBtn.classList.toggle('hidden', total <= 1);
    if (nextBtn) nextBtn.classList.toggle('hidden', total <= 1);
    if (fsBtn) fsBtn.classList.toggle('hidden', total === 0);

    // Thanh công cụ Media: Xoay 90° (tất cả • Admin tự lưu) + Đổi thẻ Cũ/Mới + Ẩn/Hiện + Xóa tệp (Admin)
    if (fsBtn && fsBtn.parentElement) {
      fsBtn.parentElement.classList.add('flex-wrap');

      // 1. Nút Xoay 90°
      let rotBtn = document.getElementById('btnDetailRotate');
      if (!rotBtn) {
        rotBtn = document.createElement('button');
        rotBtn.type = 'button';
        rotBtn.id = 'btnDetailRotate';
        rotBtn.addEventListener('click', rotateCurrentDetailMedia);
        fsBtn.parentElement.insertBefore(rotBtn, fsBtn);
      }
      if (item) {
        const deg = Number(item.rotation || 0);
        rotBtn.classList.remove('hidden');
        rotBtn.className = 'px-2.5 py-1 rounded-lg bg-slate-700 hover:bg-slate-600 text-slate-100 font-semibold text-[11px] border border-slate-500 transition';
        rotBtn.textContent = deg ? `↻ Xoay (${deg}°)` : '↻ Xoay';
        rotBtn.title = isAdmin() ? 'Xoay 90° & tự lưu cho tất cả người xem' : 'Xoay 90° trên màn hình';
      } else {
        rotBtn.classList.add('hidden');
      }

      // 1b. Nút Tải trực tiếp ảnh / clip đang xem
      let dlOneBtn = document.getElementById('btnDetailDownloadOne');
      if (!dlOneBtn) {
        dlOneBtn = document.createElement('button');
        dlOneBtn.type = 'button';
        dlOneBtn.id = 'btnDetailDownloadOne';
        dlOneBtn.addEventListener('click', () => {
          const curItem = detailState.media[detailState.index];
          const pObj = ArchiveState.projects.find(p => p.id === String(detailState.projectId)) || null;
          downloadSingleMediaDirect(pObj, curItem, detailState.index + 1, dlOneBtn);
        });
        fsBtn.parentElement.insertBefore(dlOneBtn, fsBtn);
      }
      if (item) {
        dlOneBtn.disabled = false;
        dlOneBtn.classList.remove('hidden');
        dlOneBtn.className = 'px-2.5 py-1 rounded-lg bg-blue-600/90 hover:bg-blue-500 text-white font-semibold text-[11px] transition';
        dlOneBtn.textContent = item.type === 'video' ? '⬇️ Tải clip này' : '⬇️ Tải ảnh này';
      } else {
        dlOneBtn.classList.add('hidden');
      }

      // 2. Nút Đổi thẻ Quy cách Cũ ↔ Mới (Admin • khi dự án đã có bổ sung)
      let phaseBtn = document.getElementById('btnDetailTogglePhase');
      if (!phaseBtn) {
        phaseBtn = document.createElement('button');
        phaseBtn.type = 'button';
        phaseBtn.id = 'btnDetailTogglePhase';
        phaseBtn.addEventListener('click', toggleCurrentDetailMediaPhase);
        fsBtn.parentElement.insertBefore(phaseBtn, fsBtn);
      }
      if (isAdmin() && item && item.mediaId && projHasRetests) {
        phaseBtn.disabled = false;
        phaseBtn.classList.remove('hidden');
        if (item.phase === 'retest') {
          phaseBtn.className = 'px-2.5 py-1 rounded-lg bg-emerald-600/90 hover:bg-emerald-500 text-white font-bold text-[11px] transition';
          phaseBtn.textContent = '🏷️ Thẻ: Mới ➔ Cũ';
        } else {
          phaseBtn.className = 'px-2.5 py-1 rounded-lg bg-sky-600/90 hover:bg-sky-500 text-white font-bold text-[11px] transition';
          phaseBtn.textContent = '🏷️ Thẻ: Cũ ➔ Mới';
        }
      } else {
        phaseBtn.classList.add('hidden');
      }

      // 3. Nút Ẩn/Hiện với Khách (Admin)
      let toggleBtn = document.getElementById('btnDetailToggleHide');
      if (!toggleBtn) {
        toggleBtn = document.createElement('button');
        toggleBtn.type = 'button';
        toggleBtn.id = 'btnDetailToggleHide';
        toggleBtn.addEventListener('click', toggleCurrentDetailMediaVisibility);
        fsBtn.parentElement.insertBefore(toggleBtn, fsBtn);
      }
      if (isAdmin() && item && item.mediaId) {
        toggleBtn.disabled = false;
        toggleBtn.classList.remove('hidden');
        if (item.hidden) {
          toggleBtn.className = 'px-2.5 py-1 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-[11px] transition';
          toggleBtn.textContent = '🙈 Đang ẩn — Hiện';
        } else {
          toggleBtn.className = 'px-2.5 py-1 rounded-lg bg-slate-700 hover:bg-slate-600 text-slate-100 font-semibold text-[11px] border border-slate-500 transition';
          toggleBtn.textContent = '👁️ Ẩn';
        }
      } else {
        toggleBtn.classList.add('hidden');
      }

      // 4. Nút Xóa Ảnh/Clip (Admin)
      let delBtn = document.getElementById('btnDetailDeleteMedia');
      if (!delBtn) {
        delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.id = 'btnDetailDeleteMedia';
        delBtn.addEventListener('click', deleteCurrentDetailMedia);
        fsBtn.parentElement.insertBefore(delBtn, fsBtn);
      }
      if (isAdmin() && item && item.mediaId) {
        delBtn.disabled = false;
        delBtn.classList.remove('hidden');
        delBtn.className = 'px-2.5 py-1 rounded-lg bg-rose-600/90 hover:bg-rose-500 text-white font-bold text-[11px] transition';
        delBtn.textContent = '🗑️ Xóa tệp';
      } else {
        delBtn.classList.add('hidden');
      }
    }

    // Highlight thumbnail đang chọn
    document.querySelectorAll('#detailThumbsRow [data-detail-thumb]').forEach(btn => {
      const idx = parseInt(btn.getAttribute('data-detail-thumb') || '0', 10);
      const isAct = idx === detailState.index;
      btn.classList.toggle('ring-2', isAct);
      btn.classList.toggle('ring-sky-400', isAct);
      btn.classList.toggle('border-sky-400', isAct);
      btn.classList.toggle('opacity-75', !isAct);
    });

    if (stage) {
      renderMediaIntoStage(stage, item, detailState.projectId, () => ++detailSeq, () => detailSeq, false);
    }
  }

  function closeProjectDetail() {
    detailSeq++;
    const stage = document.getElementById('detailMediaStage');
    if (stage) stage.innerHTML = '';
    document.getElementById('modalProjectDetail')?.classList.add('hidden');
  }

  // --- Lightbox Phóng To Toàn Màn Hình ---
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

  function renderLightboxSlide() {
    const stage = document.getElementById('lightboxStage');
    const counter = document.getElementById('lightboxCounter');
    const item = ArchiveState.lightboxMedia[ArchiveState.lightboxIndex];
    if (!stage || !item) return;

    counter.textContent = `${ArchiveState.lightboxIndex + 1} / ${ArchiveState.lightboxMedia.length}`;
    renderMediaIntoStage(stage, item, ArchiveState.lightboxProjectId, () => ++lightboxSeq, () => lightboxSeq, true);
  }

  function closeLightbox() {
    lightboxSeq++;
    const stage = document.getElementById('lightboxStage');
    if (stage) stage.innerHTML = '';
    document.getElementById('modalMediaLightbox')?.classList.add('hidden');
  }

  // --- Khởi tạo sự kiện ---
  function bindProjectsArchiveEvents() {
    // Chặn Người xem mở 5 tab Admin nếu vô tình gọi qua script
    document.querySelectorAll('[data-admin-only-tab="true"]').forEach(btn => {
      btn.addEventListener('click', e => {
        if (!isAdmin()) {
          e.preventDefault();
          e.stopImmediatePropagation();
          enforceViewerTabOnly();
          showAuthOverlay('admin');
        }
      }, true);
    });

    document.getElementById('btnToggleAdminLogin')?.addEventListener('click', async () => {
      if (isAdmin()) {
        ArchiveState.role = 'viewer';
        ArchiveState.password = '';
        try { sessionStorage.removeItem(PWD_STORAGE_KEY); } catch (_) {}
        updateRoleUI();
        const ok = await fetchProjects(false);
        if (ok && typeof window.showToast === 'function') {
          window.showToast('👁️ Đã chuyển về chế độ Người xem (chỉ xem Dự án đã thực hiện).', 'info');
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

      const confirmPropBtn = e.target.closest('[data-confirm-proposed]');
      if (confirmPropBtn) {
        const pid = confirmPropBtn.getAttribute('data-confirm-proposed');
        const fitVal = confirmPropBtn.getAttribute('data-proposed-fit') || 'fit';
        confirmProposedCarton(pid, fitVal, confirmPropBtn);
        return;
      }

      const detailTrigger = e.target.closest('[data-open-detail]');
      if (detailTrigger) {
        const pid = detailTrigger.getAttribute('data-open-detail');
        const idx = parseInt(detailTrigger.getAttribute('data-media-idx') || '0', 10);
        openProjectDetail(pid, idx);
        return;
      }

      const galleryBtn = e.target.closest('[data-open-gallery]');
      if (galleryBtn) {
        const pid = galleryBtn.getAttribute('data-open-gallery');
        const idx = parseInt(galleryBtn.getAttribute('data-media-idx') || '0', 10);
        openProjectDetail(pid, idx);
        return;
      }

      const hideProjBtn = e.target.closest('[data-toggle-hide-project]');
      if (hideProjBtn) {
        if (!isAdmin()) { showAuthOverlay('admin'); return; }
        const pid = hideProjBtn.getAttribute('data-toggle-hide-project');
        const nextHidden = hideProjBtn.getAttribute('data-next-hidden') === '1';
        toggleProjectVisibility(pid, nextHidden, hideProjBtn);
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

    // Sự kiện Modal Chi Tiết Dự Án
    document.getElementById('btnCloseProjectDetail')?.addEventListener('click', closeProjectDetail);
    document.getElementById('modalProjectDetail')?.addEventListener('click', e => {
      if (e.target && e.target.id === 'modalProjectDetail') closeProjectDetail();
    });
    document.getElementById('btnDetailPrev')?.addEventListener('click', () => {
      if (detailState.media.length <= 1) return;
      detailState.index = (detailState.index - 1 + detailState.media.length) % detailState.media.length;
      renderDetailSlide();
    });
    document.getElementById('btnDetailNext')?.addEventListener('click', () => {
      if (detailState.media.length <= 1) return;
      detailState.index = (detailState.index + 1) % detailState.media.length;
      renderDetailSlide();
    });
    document.getElementById('detailThumbsRow')?.addEventListener('click', e => {
      const btn = e.target.closest('[data-detail-thumb]');
      if (!btn) return;
      detailState.index = parseInt(btn.getAttribute('data-detail-thumb') || '0', 10);
      renderDetailSlide();
    });
    document.getElementById('btnDetailFullscreen')?.addEventListener('click', () => {
      if (detailState.projectId && detailState.media.length) {
        openMediaLightbox(detailState.projectId, detailState.index);
      }
    });

    // Sự kiện Lightbox toàn màn hình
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

    document.addEventListener('keydown', e => {
      if (e.key === 'Escape') {
        if (!document.getElementById('modalMediaLightbox')?.classList.contains('hidden')) {
          closeLightbox();
        } else if (!document.getElementById('modalProjectDetail')?.classList.contains('hidden')) {
          closeProjectDetail();
        }
      }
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
      const detailOpen = !document.getElementById('modalProjectDetail')?.classList.contains('hidden');
      const lbOpen = !document.getElementById('modalMediaLightbox')?.classList.contains('hidden');
      const isTypingSuggested = document.activeElement && document.activeElement.hasAttribute('data-suggested-input');
      if (!modalOpen && !detailOpen && !lbOpen && !isTypingSuggested) {
        fetchProjects(true);
      }
    }, 10000);
  });

  window.ProjectsArchive = {
    refresh: () => fetchProjects(false),
    openModalFromCurrentSimulation
  };
})();
