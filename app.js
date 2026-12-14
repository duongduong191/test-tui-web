(() => {
  const SLOT_META = [
    { key: "weight", label: "Ảnh khối lượng túi" },
    { key: "bag_size", label: "Ảnh size túi (Rộng & Dài)" },
    { key: "sealed_bag", label: "Ảnh đóng hàng & seal" },
    { key: "carton_packing", label: "Ảnh đóng thùng carton" },
  ];

  const COLUMN_DEFS = [
    { key: "test_date", label: "Ngày thực hiện", isMedia: false },
    { key: "project_name", label: "Tên dự án", isMedia: false },
    { key: "bag_type", label: "Loại túi", isMedia: false },
    { key: "bag_size", label: "Kích thước túi", isMedia: false },
    { key: "bag_weight", label: "Khối lượng / túi", isMedia: false },
    { key: "bags_per_carton", label: "SL túi / thùng", isMedia: false },
    { key: "trial_carton_size", label: "Size thùng", isMedia: false },
    { key: "required_carton_size", label: "Loại thùng mới", isMedia: false },
    { key: "img_weight", label: "Ảnh khối lượng", isMedia: true },
    { key: "img_bag_size", label: "Ảnh size túi (Rộng & Dài)", isMedia: true },
    { key: "img_sealed", label: "Ảnh đóng hàng & seal", isMedia: true },
    { key: "img_carton", label: "Ảnh đóng thùng carton", isMedia: true },
    { key: "video_clips", label: "Clip đóng thùng", isMedia: true },
  ];

  const COL_STORAGE_KEY = "ptb_cloud_hidden_cols_v1";
  const API_STORAGE_KEY = "ptb_gas_api_url_v1";

  function resolveInitialApiUrl() {
    const qs = new URLSearchParams(window.location.search);
    const fromQs = (qs.get("api") || "").trim();
    if (fromQs) {
      localStorage.setItem(API_STORAGE_KEY, fromQs);
      return fromQs;
    }
    const fromCfg = String(window.PTB_GAS_API_URL || "").trim();
    if (fromCfg) return fromCfg;
    return (localStorage.getItem(API_STORAGE_KEY) || "").trim();
  }

  function loadHiddenCols() {
    try {
      const raw = localStorage.getItem(COL_STORAGE_KEY);
      if (!raw) return new Set();
      const parsed = JSON.parse(raw);
      return new Set(Array.isArray(parsed) ? parsed : []);
    } catch (_) {
      return new Set();
    }
  }

  function saveHiddenCols(hiddenSet) {
    try {
      localStorage.setItem(COL_STORAGE_KEY, JSON.stringify(Array.from(hiddenSet)));
    } catch (_) {}
  }

  const state = {
    apiUrl: resolveInitialApiUrl(),
    exportXlsxUrl: "",
    items: [],
    facets: {},
    fit: "all",
    q: "",
    colFilters: {
      test_date: "",
      project_name: "",
      bag_type: "",
      bag_size: "",
      bag_weight: "",
      bags_per_carton: "",
      trial_carton_size: "",
    },
    mediaFilters: {
      new_carton: "",
      weight: "",
      bag_size: "",
      sealed_bag: "",
      carton_packing: "",
      video: "",
    },
    hiddenCols: loadHiddenCols(),
    password: sessionStorage.getItem("ptb_cloud_web_password") || "",
    lightbox: { list: [], index: 0, title: "", meta: "" },
  };

  const els = {
    dataTable: document.getElementById("dataTable"),
    tableBody: document.getElementById("tableBody"),
    searchInput: document.getElementById("searchInput"),
    refreshBtn: document.getElementById("refreshBtn"),
    exportBtn: document.getElementById("exportBtn"),
    driveRootBtn: document.getElementById("driveRootBtn"),
    apiConfigBtn: document.getElementById("apiConfigBtn"),
    resetFiltersBtn: document.getElementById("resetFiltersBtn"),
    activeFilterCount: document.getElementById("activeFilterCount"),
    visibleCountBadge: document.getElementById("visibleCountBadge"),
    colPickerBtn: document.getElementById("colPickerBtn"),
    colPickerMenu: document.getElementById("colPickerMenu"),
    colPickerList: document.getElementById("colPickerList"),
    colSelectAll: document.getElementById("colSelectAll"),
    colSpecsOnly: document.getElementById("colSpecsOnly"),
    statTotal: document.getElementById("statTotal"),
    statFit: document.getElementById("statFit"),
    statNotFit: document.getElementById("statNotFit"),
    statMedia: document.getElementById("statMedia"),
    statMediaSub: document.getElementById("statMediaSub"),
    toast: document.getElementById("toast"),
    lightbox: document.getElementById("lightbox"),
    lbImg: document.getElementById("lbImg"),
    lbVideo: document.getElementById("lbVideo"),
    lbFrame: document.getElementById("lbFrame"),
    lbTitle: document.getElementById("lbTitle"),
    lbSlotBadge: document.getElementById("lbSlotBadge"),
    lbMeta: document.getElementById("lbMeta"),
    lbCounter: document.getElementById("lbCounter"),
    lbDownload: document.getElementById("lbDownload"),
    lbPrev: document.getElementById("lbPrev"),
    lbNext: document.getElementById("lbNext"),
    editModal: document.getElementById("editModal"),
    editForm: document.getElementById("editForm"),
    fCartonFit: document.getElementById("fCartonFit"),
    fRequiredCarton: document.getElementById("fRequiredCarton"),
    fRequiredCartonWrap: document.getElementById("fRequiredCartonWrap"),
    apiModal: document.getElementById("apiModal"),
    apiForm: document.getElementById("apiForm"),
    apiUrlInput: document.getElementById("apiUrlInput"),
    authModal: document.getElementById("authModal"),
    authForm: document.getElementById("authForm"),
    authPasswordInput: document.getElementById("authPasswordInput"),
    authError: document.getElementById("authError"),
  };

  // Bộ nhớ đệm ảnh/clip lấy trực tiếp từ Telegram (tránh tải lại mỗi lần tự cập nhật)
  const tgMediaCache = new Map();
  const tgMediaInFlight = new Map();
  const TG_PLACEHOLDER_SVG =
    "data:image/svg+xml;charset=utf-8," +
    encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="80" height="80"><rect width="100%" height="100%" fill="#e2e8f0"/><text x="50%" y="54%" dominant-baseline="middle" text-anchor="middle" font-size="11" fill="#64748b">Đang tải…</text></svg>');

  async function fetchTelegramMedia(tgFileId) {
    if (!tgFileId) return null;
    if (tgMediaCache.has(tgFileId)) return tgMediaCache.get(tgFileId);
    if (tgMediaInFlight.has(tgFileId)) return tgMediaInFlight.get(tgFileId);

    const p = (async () => {
      try {
        const params = new URLSearchParams({ action: "tg_media", file_id: tgFileId });
        if (state.password) params.set("key", state.password);
        const resp = await fetch(`${state.apiUrl}?${params.toString()}`);
        if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
        const data = await resp.json();
        if (!data || !data.ok || !data.data_url) {
          return { ok: false, error: (data && data.error) || "Không tải được từ Telegram", too_large: Boolean(data && data.too_large) };
        }
        const entry = { ok: true, data_url: data.data_url, mime: data.mime || "image/jpeg" };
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

  let hydrateRunId = 0;
  function hydrateTelegramThumbs() {
    const runId = ++hydrateRunId;
    const imgs = Array.from(els.tableBody.querySelectorAll("img[data-tg-id]"));
    if (!imgs.length) return;
    let idx = 0;
    const MAX_CONCURRENT = 4;

    async function worker() {
      while (idx < imgs.length && runId === hydrateRunId) {
        const img = imgs[idx++];
        const fid = img.dataset.tgId;
        if (!fid) continue;
        const res = await fetchTelegramMedia(fid);
        if (runId !== hydrateRunId) return;
        if (res && res.ok && res.data_url) {
          img.src = res.data_url;
          img.removeAttribute("data-tg-id");
        }
      }
    }

    for (let i = 0; i < Math.min(MAX_CONCURRENT, imgs.length); i++) {
      worker();
    }
  }

  let toastTimer = null;
  function showToast(msg) {
    els.toast.textContent = msg;
    els.toast.classList.remove("hidden");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => els.toast.classList.add("hidden"), 2800);
  }

  function esc(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  // Gửi POST dạng text/plain để tránh CORS preflight trên Google Apps Script
  async function gasPost(payload) {
    const resp = await fetch(state.apiUrl, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify(Object.assign({}, payload, { key: state.password })),
    });
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const data = await resp.json();
    if (data.auth_required) {
      els.authModal.classList.remove("hidden");
      throw new Error("Cần nhập mật khẩu");
    }
    if (data.error) throw new Error(data.error);
    return data;
  }

  // --- Column Visibility Picker ---
  function buildColumnPicker() {
    els.colPickerList.innerHTML = COLUMN_DEFS.map((col) => {
      const checked = !state.hiddenCols.has(col.key) ? "checked" : "";
      return `<label class="col-picker-item">
        <input type="checkbox" data-col-toggle="${col.key}" ${checked} />
        <span>${esc(col.label)}</span>
      </label>`;
    }).join("");
  }

  function applyColumnVisibility() {
    COLUMN_DEFS.forEach((col) => {
      const hide = state.hiddenCols.has(col.key);
      els.dataTable.querySelectorAll(`[data-col="${col.key}"]`).forEach((cell) => {
        cell.classList.toggle("col-hidden", hide);
      });
    });
  }

  // --- Dropdown Filters ---
  function populateColumnDropdowns(facets) {
    const defaultLabels = {
      test_date: "Tất cả ngày",
      project_name: "Tất cả dự án",
      bag_type: "Tất cả loại túi",
      bag_size: "Tất cả size túi",
      bag_weight: "Tất cả KL",
      bags_per_carton: "Tất cả SL",
      trial_carton_size: "Tất cả size thùng",
    };

    Object.keys(state.colFilters).forEach((field) => {
      const sel = document.querySelector(`select[data-col-filter="${field}"]`);
      if (!sel) return;
      const curVal = state.colFilters[field] || "";
      const options = Array.isArray(facets[field]) ? facets[field] : [];
      const list = curVal && !options.includes(curVal) ? [curVal, ...options] : options;
      sel.innerHTML =
        `<option value="">${esc(defaultLabels[field] || "Tất cả")}</option>` +
        list.map((v) => `<option value="${esc(v)}">${esc(v)}</option>`).join("");
      sel.value = curVal;
      sel.classList.toggle("is-filtered", Boolean(curVal));
    });

    Object.keys(state.mediaFilters).forEach((key) => {
      const sel = document.querySelector(`select[data-media-filter="${key}"]`);
      if (!sel) return;
      sel.value = state.mediaFilters[key] || "";
      sel.classList.toggle("is-filtered", Boolean(sel.value));
    });
  }

  function countActiveFilters() {
    let c = 0;
    Object.values(state.colFilters).forEach((v) => { if (v) c++; });
    Object.values(state.mediaFilters).forEach((v) => { if (v) c++; });
    if (state.q) c++;
    if (state.fit !== "all") c++;
    return c;
  }

  function getFilteredItems() {
    return state.items.filter((item) => {
      for (const [field, expected] of Object.entries(state.colFilters)) {
        if (expected && String(item[field] || "").trim() !== expected) return false;
      }
      for (const [mKey, mode] of Object.entries(state.mediaFilters)) {
        if (!mode) continue;
        let hasIt = false;
        if (mKey === "new_carton") hasIt = Boolean(String(item.required_carton_size || "").trim());
        else if (mKey === "video") hasIt = Array.isArray(item.video_items) && item.video_items.length > 0;
        else hasIt = ((item.photo_slots && item.photo_slots[mKey]) || []).length > 0;
        if (mode === "has" && !hasIt) return false;
        if (mode === "missing" && hasIt) return false;
      }
      return true;
    });
  }

  // --- Fetch & Render ---
  let lastDataSignature = "";
  async function fetchTests(isAutoRefresh = false) {
    if (!state.apiUrl) {
      els.apiModal.classList.remove("hidden");
      els.tableBody.innerHTML = `<tr><td colspan="14" class="empty-cell">Chưa cấu hình link Google Apps Script. Bấm <b>⚙ Kết nối</b> ở góc trên để dán link Web App.</td></tr>`;
      return;
    }

    const params = new URLSearchParams({ action: "list" });
    if (state.q) params.set("q", state.q);
    if (state.fit !== "all") params.set("fit", state.fit);
    if (state.password) params.set("key", state.password);

    try {
      const resp = await fetch(`${state.apiUrl}?${params.toString()}`);
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const data = await resp.json();
      if (data.auth_required) {
        els.authModal.classList.remove("hidden");
        return;
      }
      if (data.error) throw new Error(data.error);

      els.authModal.classList.add("hidden");
      const sig = JSON.stringify({ items: data.items || [], stats: data.stats || {}, storage: data.media_storage || "" });
      if (isAutoRefresh && sig === lastDataSignature) {
        return;
      }
      const hadPrev = Boolean(lastDataSignature);
      lastDataSignature = sig;

      state.items = data.items || [];
      state.facets = data.facets || {};
      state.exportXlsxUrl = data.export_xlsx_url || "";
      state.mediaStorage = data.media_storage || "telegram_direct";
      if (data.drive_root_url) {
        els.driveRootBtn.href = data.drive_root_url;
        els.driveRootBtn.classList.remove("hidden");
      } else {
        els.driveRootBtn.classList.add("hidden");
      }

      populateColumnDropdowns(state.facets);
      renderStats(data.stats || {});
      renderFilteredTable();
      if (isAutoRefresh && hadPrev) {
        showToast("🔄 Đã tự động cập nhật dữ liệu mới nhất!");
      }
    } catch (err) {
      if (!isAutoRefresh) {
        els.tableBody.innerHTML = `<tr><td colspan="14" class="empty-cell">Không thể tải dữ liệu từ Google Cloud (${esc(err.message)}). Kiểm tra link Apps Script ở nút <b>⚙ Kết nối</b>.</td></tr>`;
      }
    }
  }

  function renderStats(st) {
    els.statTotal.textContent = st.total ?? 0;
    els.statFit.textContent = st.fit ?? 0;
    els.statNotFit.textContent = st.not_fit ?? 0;
    const pCnt = st.photo_files ?? 0;
    const vCnt = st.video_files ?? 0;
    els.statMedia.textContent = `${pCnt + vCnt} tệp`;
    const storageLabel = state.mediaStorage === "google_drive" ? "Google Drive" : "Telegram trực tiếp";
    els.statMediaSub.textContent = `${pCnt} ảnh • ${vCnt} clip (${storageLabel})`;
  }

  function renderCartonFitCell(item) {
    const trial = item.trial_carton_size || "—";
    const isFit = item.carton_fit === "fit";
    const isNotFit = item.carton_fit === "not_fit";
    return `<div class="mono carton-trial-val">${esc(trial)}</div>
      <div class="fit-check-group" role="group">
        <button type="button" class="fit-opt fit-yes ${isFit ? "is-active" : ""}" data-set-fit="${item.id}" data-fit-val="fit">
          ${isFit ? "☑" : "☐"} Vừa
        </button>
        <button type="button" class="fit-opt fit-no ${isNotFit ? "is-active" : ""}" data-set-fit="${item.id}" data-fit-val="not_fit">
          ${isNotFit ? "☑" : "☐"} Không vừa
        </button>
      </div>`;
  }

  function renderNewCartonCell(item) {
    const isNotFit = item.carton_fit === "not_fit";
    const req = String(item.required_carton_size || "").trim();
    if (isNotFit || req) {
      return `<div class="new-carton-box">
        <div class="new-carton-label">Loại thùng mới yêu cầu:</div>
        <div class="new-carton-row">
          <input type="text" class="new-carton-input" data-new-carton-input="${item.id}" value="${esc(req)}" placeholder="Nhập size thùng mới..." />
          <button type="button" class="btn btn-primary btn-xs" data-save-new-carton="${item.id}">Lưu</button>
        </div>
      </div>`;
    }
    if (item.carton_fit === "fit") return `<span class="carton-fit-ok-note">✓ Dùng thùng thử</span>`;
    return `<span class="no-photo">—</span>`;
  }

  function renderPhotoCell(item, slotKey) {
    const list = (item.photo_slots && item.photo_slots[slotKey]) || [];
    if (!list.length) return `<span class="no-photo">—</span>`;
    return `<div class="thumb-strip">${list
      .map((ph, idx) => {
        if (ph.source === "telegram" && ph.tg_file_id) {
          const cached = tgMediaCache.get(ph.tg_file_id);
          if (cached && cached.ok && cached.data_url) {
            return `<button class="thumb-btn" type="button" data-open-lb="${item.id}" data-slot="${slotKey}" data-idx="${idx}" title="Bấm để phóng to">
              <img src="${cached.data_url}" loading="lazy" alt="${esc(slotKey)}" />
            </button>`;
          }
          return `<button class="thumb-btn" type="button" data-open-lb="${item.id}" data-slot="${slotKey}" data-idx="${idx}" title="Bấm để phóng to">
            <img data-tg-id="${esc(ph.tg_file_id)}" src="${TG_PLACEHOLDER_SVG}" loading="lazy" alt="${esc(slotKey)}" />
          </button>`;
        }
        return `<button class="thumb-btn" type="button" data-open-lb="${item.id}" data-slot="${slotKey}" data-idx="${idx}" title="Bấm để phóng to">
          <img src="${esc(ph.thumb)}" loading="lazy" alt="${esc(slotKey)}" />
        </button>`;
      })
      .join("")}</div>`;
  }

  function renderVideoCell(item) {
    const vids = Array.isArray(item.video_items) ? item.video_items : [];
    const clipsHtml = vids
      .map(
        (v, idx) => `<button class="video-thumb-btn" type="button" data-open-lb="${item.id}" data-slot="video" data-idx="${idx}" title="Bấm để xem clip đóng thùng">
          <span class="video-play-icon" aria-hidden="true">▶</span>
          <span class="video-thumb-label">${v.source === "telegram" ? "TG Clip" : "Clip"} ${idx + 1}</span>
        </button>`
      )
      .join("");
    const addBtn = state.mediaStorage === "google_drive"
      ? `<button class="video-add-btn" type="button" data-upload-video="${item.id}" title="Tải thêm clip (≤ 25 MB) trực tiếp vào Google Drive">+ Thêm clip</button>`
      : "";
    const driveLink = item.drive_folder_url
      ? `<a class="drive-folder-link" href="${esc(item.drive_folder_url)}" target="_blank" rel="noopener">📁 Thư mục Drive</a>`
      : "";
    if (!clipsHtml && !addBtn && !driveLink) return `<span class="no-photo">—</span>`;
    return `<div class="video-cell-wrap">${clipsHtml ? `<div class="thumb-strip">${clipsHtml}</div>` : ""}${addBtn}${driveLink}</div>`;
  }

  function renderFilteredTable() {
    const cnt = countActiveFilters();
    els.activeFilterCount.textContent = String(cnt);
    els.resetFiltersBtn.classList.toggle("hidden", cnt === 0);

    const visibleItems = getFilteredItems();
    els.visibleCountBadge.textContent = `${visibleItems.length} phiếu`;

    if (!visibleItems.length) {
      els.tableBody.innerHTML = `<tr><td colspan="14" class="empty-cell">Chưa có phiếu nào khớp bộ lọc. Gửi ảnh + 5 dòng thông tin vào Bot Telegram để tạo phiếu mới 24/7!</td></tr>`;
      applyColumnVisibility();
      return;
    }

    els.tableBody.innerHTML = visibleItems
      .map((item) => {
        const notesHtml = item.notes ? `<div class="proj-notes">📝 ${esc(item.notes)}</div>` : "";
        return `<tr>
          <td data-col="test_date" class="mono"><strong>${esc(item.test_date)}</strong><div class="proj-meta">#${item.id}</div></td>
          <td data-col="project_name">
            <div class="proj-name">${esc(item.project_name)}</div>
            <div class="proj-meta">Cập nhật: ${esc(item.created_at || "")}</div>
            ${notesHtml}
          </td>
          <td data-col="bag_type">${esc(item.bag_type || "—")}</td>
          <td data-col="bag_size" class="mono">${esc(item.bag_size || "—")}</td>
          <td data-col="bag_weight" class="mono">${esc(item.bag_weight || "—")}</td>
          <td data-col="bags_per_carton" class="mono">${esc(item.bags_per_carton || "—")}</td>
          <td data-col="trial_carton_size">${renderCartonFitCell(item)}</td>
          <td data-col="required_carton_size">${renderNewCartonCell(item)}</td>
          <td data-col="img_weight">${renderPhotoCell(item, "weight")}</td>
          <td data-col="img_bag_size">${renderPhotoCell(item, "bag_size")}</td>
          <td data-col="img_sealed">${renderPhotoCell(item, "sealed_bag")}</td>
          <td data-col="img_carton">${renderPhotoCell(item, "carton_packing")}</td>
          <td data-col="video_clips">${renderVideoCell(item)}</td>
          <td>
            <div class="row-actions">
              <button class="btn btn-secondary btn-sm" type="button" data-edit="${item.id}">Sửa</button>
              <button class="btn btn-danger btn-sm" type="button" data-delete="${item.id}">Xóa</button>
            </div>
          </td>
        </tr>`;
      })
      .join("");
    applyColumnVisibility();
    hydrateTelegramThumbs();
  }

  // --- Updates & Video Upload ---
  async function handleQuickFitSelect(itemId, fitVal) {
    showToast("⏳ Đang lưu lên Google Sheets...");
    try {
      await gasPost({
        api_action: "update",
        id: itemId,
        updates: fitVal === "fit" ? { carton_fit: "fit", required_carton_size: "" } : { carton_fit: "not_fit" },
      });
      await fetchTests();
      if (fitVal === "fit") {
        showToast(`✓ Phiếu #${itemId}: Đã chốt thùng VỪA`);
      } else {
        showToast(`✕ Phiếu #${itemId}: Không vừa — Hãy nhập loại thùng mới kế bên`);
        const inp = els.tableBody.querySelector(`input[data-new-carton-input="${itemId}"]`);
        if (inp) { inp.focus(); inp.select(); }
      }
    } catch (err) {
      showToast(`⚠️ Lỗi: ${err.message}`);
    }
  }

  async function handleSaveNewCarton(itemId) {
    const inp = els.tableBody.querySelector(`input[data-new-carton-input="${itemId}"]`);
    if (!inp) return;
    const val = inp.value.trim();
    showToast("⏳ Đang lưu loại thùng mới...");
    try {
      await gasPost({
        api_action: "update",
        id: itemId,
        updates: { carton_fit: "not_fit", required_carton_size: val },
      });
      await fetchTests();
      showToast(val ? `✓ Đã lưu thùng mới: ${val}` : `✓ Đã cập nhật phiếu #${itemId}`);
    } catch (err) {
      showToast(`⚠️ Lỗi: ${err.message}`);
    }
  }

  function triggerDriveVideoUpload(itemId) {
    const picker = document.createElement("input");
    picker.type = "file";
    picker.accept = "video/mp4,video/quicktime,video/webm,.mp4,.mov,.webm,.m4v";
    picker.addEventListener("change", () => {
      const file = picker.files && picker.files[0];
      if (!file) return;
      if (file.size > 25 * 1024 * 1024) {
        showToast("⚠️ Clip > 25 MB: Hãy bấm link '📁 Thư mục Drive' ngay bên dưới để tải thẳng vào Google Drive nhé!");
        return;
      }
      showToast(`⏳ Đang tải clip "${file.name}" lên Google Drive...`);
      const reader = new FileReader();
      reader.onload = async () => {
        try {
          const dataUrl = String(reader.result || "");
          const b64 = dataUrl.includes(",") ? dataUrl.split(",")[1] : dataUrl;
          await gasPost({
            api_action: "upload_video",
            id: itemId,
            filename: file.name,
            mime_type: file.type || "video/mp4",
            base64: b64,
          });
          await fetchTests();
          showToast(`✓ Đã tải clip lên Google Drive cho phiếu #${itemId}!`);
        } catch (err) {
          showToast(`⚠️ Lỗi tải clip: ${err.message}`);
        }
      };
      reader.readAsDataURL(file);
    });
    picker.click();
  }

  // --- Lightbox (Telegram Direct Media + Drive Images/Video) ---
  function closeLightbox() {
    els.lbFrame.src = "";
    if (els.lbVideo) {
      els.lbVideo.pause();
      els.lbVideo.removeAttribute("src");
      els.lbVideo.load();
      els.lbVideo.classList.add("hidden");
    }
    els.lightbox.classList.add("hidden");
  }

  function openLightbox(itemId, startSlot, startIdx) {
    const item = state.items.find((x) => x.id === Number(itemId));
    if (!item) return;
    const list = [];
    let targetIndex = 0;

    SLOT_META.forEach((sm) => {
      const arr = (item.photo_slots && item.photo_slots[sm.key]) || [];
      arr.forEach((ph, idx) => {
        if (sm.key === startSlot && idx === Number(startIdx)) targetIndex = list.length;
        list.push({
          type: "image",
          source: ph.source || "drive",
          tg_file_id: ph.tg_file_id || "",
          url: ph.full,
          download: ph.download,
          slotLabel: sm.label,
        });
      });
    });

    (item.video_items || []).forEach((v, idx) => {
      if (startSlot === "video" && idx === Number(startIdx)) targetIndex = list.length;
      list.push({
        type: "video",
        source: v.source || "drive",
        tg_file_id: v.tg_file_id || "",
        url: v.preview,
        download: v.download,
        slotLabel: `🎬 Clip đóng thùng #${idx + 1}`,
      });
    });

    if (!list.length) return;
    state.lightbox = {
      list,
      index: targetIndex,
      itemId: item.id,
      title: `[${item.test_date}] ${item.project_name}`,
      meta: `${item.bag_type || ""} ${item.bag_size || ""} • ${item.bag_weight || ""} • ${item.bags_per_carton || ""} • Thùng: ${item.trial_carton_size || ""}`,
    };
    updateLightboxView();
    els.lightbox.classList.remove("hidden");
  }

  let lbLoadSeq = 0;
  async function updateLightboxView() {
    const lb = state.lightbox;
    const cur = lb.list[lb.index];
    if (!cur) return;
    const mySeq = ++lbLoadSeq;

    els.lbTitle.textContent = lb.title;
    els.lbSlotBadge.textContent = cur.slotLabel;
    els.lbMeta.textContent = lb.meta;
    els.lbCounter.textContent = `${lb.index + 1} / ${lb.list.length}`;
    els.lbPrev.style.display = lb.list.length > 1 ? "grid" : "none";
    els.lbNext.style.display = lb.list.length > 1 ? "grid" : "none";

    // Reset all media elements first
    els.lbFrame.classList.add("hidden");
    els.lbFrame.src = "";
    if (els.lbVideo) {
      els.lbVideo.pause();
      els.lbVideo.removeAttribute("src");
      els.lbVideo.classList.add("hidden");
    }

    if (cur.source === "telegram" && cur.tg_file_id) {
      if (cur.type === "video") {
        els.lbImg.classList.add("hidden");
        els.lbImg.src = "";
        els.lbDownload.textContent = "↓ Tải clip";
        showToast("⏳ Đang tải clip từ Telegram...");
        const res = await fetchTelegramMedia(cur.tg_file_id);
        if (mySeq !== lbLoadSeq) return;
        if (!res || !res.ok || !res.data_url) {
          showToast(res && res.too_large
            ? `⚠️ Clip > 15 MB: Gõ /anh_test ${lb.itemId} trên Telegram để xem mượt nhất!`
            : `⚠️ ${(res && res.error) || "Không tải được clip từ Telegram"}`);
          return;
        }
        if (els.lbVideo) {
          els.lbVideo.src = res.data_url;
          els.lbVideo.classList.remove("hidden");
        }
        els.lbDownload.href = res.data_url;
        els.lbDownload.setAttribute("download", `clip_${lb.itemId}.mp4`);
      } else {
        els.lbImg.classList.remove("hidden");
        els.lbImg.src = TG_PLACEHOLDER_SVG;
        els.lbDownload.textContent = "↓ Tải ảnh";
        const res = await fetchTelegramMedia(cur.tg_file_id);
        if (mySeq !== lbLoadSeq) return;
        if (res && res.ok && res.data_url) {
          els.lbImg.src = res.data_url;
          els.lbDownload.href = res.data_url;
          els.lbDownload.setAttribute("download", `photo_${lb.itemId}.jpg`);
        } else {
          showToast(`⚠️ ${(res && res.error) || "Không tải được ảnh từ Telegram"}`);
        }
      }
      return;
    }

    els.lbDownload.removeAttribute("download");
    if (cur.type === "video") {
      els.lbImg.classList.add("hidden");
      els.lbImg.src = "";
      els.lbFrame.classList.remove("hidden");
      els.lbFrame.src = cur.url;
      els.lbDownload.textContent = "↓ Tải clip";
    } else {
      els.lbImg.classList.remove("hidden");
      els.lbImg.src = cur.url;
      els.lbDownload.textContent = "↓ Tải ảnh";
    }
    els.lbDownload.href = cur.download || cur.url;
  }

  // --- Edit & Delete ---
  function syncEditRequired() {
    const isFit = els.fCartonFit.value === "fit";
    els.fRequiredCartonWrap.classList.toggle("hidden", isFit);
    if (isFit) els.fRequiredCarton.value = "";
  }

  function openEditModal(itemId) {
    const item = state.items.find((x) => x.id === Number(itemId));
    if (!item) return;
    document.getElementById("editId").value = item.id;
    document.getElementById("editIdLabel").textContent = `#${item.id}`;
    document.getElementById("fTestDate").value = item.test_date || "";
    document.getElementById("fProjectName").value = item.project_name || "";
    document.getElementById("fBagType").value = item.bag_type || "";
    document.getElementById("fBagSize").value = item.bag_size || "";
    document.getElementById("fBagWeight").value = item.bag_weight || "";
    document.getElementById("fBagsPerCarton").value = item.bags_per_carton || "";
    document.getElementById("fTrialCarton").value = item.trial_carton_size || "";
    els.fCartonFit.value = item.carton_fit || "unknown";
    els.fRequiredCarton.value = item.required_carton_size || "";
    document.getElementById("fNotes").value = item.notes || "";
    syncEditRequired();
    els.editModal.classList.remove("hidden");
  }

  async function deleteRecord(itemId) {
    const item = state.items.find((x) => x.id === Number(itemId));
    if (!item) return;
    if (!confirm(`Xóa phiếu #${item.id} (${item.project_name}) khỏi Google Sheets?`)) return;
    try {
      await gasPost({ api_action: "delete", id: item.id });
      showToast(`Đã xóa phiếu #${item.id}`);
      fetchTests();
    } catch (err) {
      showToast(`⚠️ Lỗi xóa: ${err.message}`);
    }
  }

  // --- Event Listeners ---
  let searchTimer = null;
  els.searchInput.addEventListener("input", () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      state.q = els.searchInput.value.trim();
      fetchTests();
    }, 250);
  });

  document.querySelectorAll(".chip[data-fit]").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".chip[data-fit]").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      state.fit = btn.dataset.fit;
      fetchTests();
    });
  });

  document.querySelectorAll("select[data-col-filter]").forEach((sel) => {
    sel.addEventListener("change", () => {
      state.colFilters[sel.dataset.colFilter] = sel.value;
      sel.classList.toggle("is-filtered", Boolean(sel.value));
      renderFilteredTable();
    });
  });

  document.querySelectorAll("select[data-media-filter]").forEach((sel) => {
    sel.addEventListener("change", () => {
      state.mediaFilters[sel.dataset.mediaFilter] = sel.value;
      sel.classList.toggle("is-filtered", Boolean(sel.value));
      renderFilteredTable();
    });
  });

  els.resetFiltersBtn.addEventListener("click", () => {
    state.q = "";
    els.searchInput.value = "";
    state.fit = "all";
    document.querySelectorAll(".chip[data-fit]").forEach((b) => b.classList.toggle("active", b.dataset.fit === "all"));
    Object.keys(state.colFilters).forEach((k) => { state.colFilters[k] = ""; });
    Object.keys(state.mediaFilters).forEach((k) => { state.mediaFilters[k] = ""; });
    populateColumnDropdowns(state.facets);
    fetchTests();
  });

  els.colPickerBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    const open = els.colPickerMenu.classList.toggle("hidden") === false;
    els.colPickerBtn.setAttribute("aria-expanded", String(open));
  });

  document.addEventListener("click", (e) => {
    if (!els.colPickerMenu.classList.contains("hidden") && !e.target.closest(".col-picker-wrap")) {
      els.colPickerMenu.classList.add("hidden");
      els.colPickerBtn.setAttribute("aria-expanded", "false");
    }
  });

  els.colPickerList.addEventListener("change", (e) => {
    const cb = e.target.closest("input[data-col-toggle]");
    if (!cb) return;
    if (cb.checked) state.hiddenCols.delete(cb.dataset.colToggle);
    else state.hiddenCols.add(cb.dataset.colToggle);
    saveHiddenCols(state.hiddenCols);
    applyColumnVisibility();
  });

  els.colSelectAll.addEventListener("click", () => {
    state.hiddenCols.clear();
    saveHiddenCols(state.hiddenCols);
    buildColumnPicker();
    applyColumnVisibility();
  });

  els.colSpecsOnly.addEventListener("click", () => {
    state.hiddenCols = new Set(COLUMN_DEFS.filter((c) => c.isMedia).map((c) => c.key));
    saveHiddenCols(state.hiddenCols);
    buildColumnPicker();
    applyColumnVisibility();
  });

  els.refreshBtn.addEventListener("click", fetchTests);
  els.exportBtn.addEventListener("click", () => {
    if (state.exportXlsxUrl) window.open(state.exportXlsxUrl, "_blank");
    else showToast("Chưa tải được link xuất Excel từ Google Sheets.");
  });

  els.apiConfigBtn.addEventListener("click", () => {
    els.apiUrlInput.value = state.apiUrl || "";
    els.apiModal.classList.remove("hidden");
  });

  els.apiForm.addEventListener("submit", (e) => {
    e.preventDefault();
    const url = els.apiUrlInput.value.trim();
    if (!url) return;
    state.apiUrl = url;
    localStorage.setItem(API_STORAGE_KEY, url);
    els.apiModal.classList.add("hidden");
    fetchTests();
  });

  els.tableBody.addEventListener("click", (e) => {
    const upBtn = e.target.closest("[data-upload-video]");
    if (upBtn) { triggerDriveVideoUpload(Number(upBtn.dataset.uploadVideo)); return; }
    const fitBtn = e.target.closest("[data-set-fit]");
    if (fitBtn) { handleQuickFitSelect(Number(fitBtn.dataset.setFit), fitBtn.dataset.fitVal); return; }
    const saveBtn = e.target.closest("[data-save-new-carton]");
    if (saveBtn) { handleSaveNewCarton(Number(saveBtn.dataset.saveNewCarton)); return; }
    const lbBtn = e.target.closest("[data-open-lb]");
    if (lbBtn) { openLightbox(lbBtn.dataset.openLb, lbBtn.dataset.slot, lbBtn.dataset.idx); return; }
    const editBtn = e.target.closest("[data-edit]");
    if (editBtn) { openEditModal(editBtn.dataset.edit); return; }
    const delBtn = e.target.closest("[data-delete]");
    if (delBtn) deleteRecord(delBtn.dataset.delete);
  });

  els.tableBody.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && e.target.matches("input[data-new-carton-input]")) {
      e.preventDefault();
      handleSaveNewCarton(Number(e.target.dataset.newCartonInput));
    }
  });

  document.querySelectorAll("[data-close]").forEach((el) => {
    el.addEventListener("click", () => {
      if (el.dataset.close === "lightbox") closeLightbox();
      else document.getElementById(el.dataset.close).classList.add("hidden");
    });
  });

  els.lbPrev.addEventListener("click", () => {
    state.lightbox.index = (state.lightbox.index - 1 + state.lightbox.list.length) % state.lightbox.list.length;
    updateLightboxView();
  });

  els.lbNext.addEventListener("click", () => {
    state.lightbox.index = (state.lightbox.index + 1) % state.lightbox.list.length;
    updateLightboxView();
  });

  document.addEventListener("keydown", (e) => {
    if (!els.lightbox.classList.contains("hidden")) {
      if (e.key === "Escape") closeLightbox();
      if (e.key === "ArrowLeft") els.lbPrev.click();
      if (e.key === "ArrowRight") els.lbNext.click();
    } else if (!els.editModal.classList.contains("hidden") && e.key === "Escape") {
      els.editModal.classList.add("hidden");
    }
  });

  els.fCartonFit.addEventListener("change", syncEditRequired);

  els.editForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const id = Number(document.getElementById("editId").value);
    const fitVal = els.fCartonFit.value;
    try {
      await gasPost({
        api_action: "update",
        id: id,
        updates: {
          test_date: document.getElementById("fTestDate").value,
          project_name: document.getElementById("fProjectName").value,
          bag_type: document.getElementById("fBagType").value,
          bag_size: document.getElementById("fBagSize").value,
          bag_weight: document.getElementById("fBagWeight").value,
          bags_per_carton: document.getElementById("fBagsPerCarton").value,
          trial_carton_size: document.getElementById("fTrialCarton").value,
          carton_fit: fitVal,
          required_carton_size: fitVal === "fit" ? "" : els.fRequiredCarton.value,
          notes: document.getElementById("fNotes").value,
        },
      });
      els.editModal.classList.add("hidden");
      showToast(`✓ Đã lưu thay đổi phiếu #${id}`);
      fetchTests();
    } catch (err) {
      showToast(`⚠️ Lỗi: ${err.message}`);
    }
  });

  els.authForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    state.password = els.authPasswordInput.value.trim();
    sessionStorage.setItem("ptb_cloud_web_password", state.password);
    els.authError.classList.add("hidden");
    await fetchTests();
    if (!els.authModal.classList.contains("hidden")) {
      els.authError.classList.remove("hidden");
    }
  });

  buildColumnPicker();
  applyColumnVisibility();
  fetchTests(false);
  setInterval(() => {
    if (document.visibilityState !== "visible") return;
    const activeEl = document.activeElement;
    const typingInline = activeEl && activeEl.matches && activeEl.matches("input[data-new-carton-input]");
    if (
      state.apiUrl &&
      !typingInline &&
      els.editModal.classList.contains("hidden") &&
      els.apiModal.classList.contains("hidden") &&
      els.authModal.classList.contains("hidden") &&
      els.lightbox.classList.contains("hidden")
    ) {
      fetchTests(true);
    }
  }, 10000);
})();
