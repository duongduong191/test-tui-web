/**
 * ============================================================================
 * CLOUDFLARE PAGES FUNCTION: /api/cloud (v16.0 — 100% GITHUB + CLOUDFLARE D1)
 * ============================================================================
 * Thay thế hoàn toàn Google Apps Script + Google Sheets + Google Drive!
 * - Database: Cloudflare D1 (binding tên: DB) — tự tạo bảng, miễn phí 0 đồng
 * - Media (ảnh/clip ≤ 20MB): 100% trực tiếp Telegram (phát qua /api/tg-media)
 * - Bot Telegram Webhook: https://thongtintui.pages.dev/api/cloud
 * - Web Dashboard API:   https://thongtintui.pages.dev/api/cloud
 *
 * Biến môi trường Cloudflare Pages:
 *   - TELEGRAM_BOT_TOKEN (bắt buộc — đã có sẵn từ /api/tg-media)
 *   - WEB_PASSWORD       (tùy chọn, mặc định: "123456")
 *   - WEB_ADMIN_PASSWORD (tùy chọn, mặc định: "admin123")
 *   - WEB_URL            (tùy chọn, mặc định: "https://thongtintui.pages.dev")
 *   - DB                 (D1 Database Binding)
 */

const SLOT_ORDER = ['weight', 'bag_size', 'sealed_bag', 'carton_packing'];
const SLOT_LABELS = {
  weight: '⚖️ Ảnh khối lượng túi',
  bag_size: '📏 Ảnh size túi (Rộng & Dài)',
  sealed_bag: '📦 Ảnh đóng hàng & seal',
  carton_packing: '📥 Ảnh đóng thùng carton',
};

const EDITABLE_FIELDS = [
  ['test_date', '📅 Ngày test'],
  ['project_name', '🏷️ Tên dự án'],
  ['bag_type', '🛍️ Loại túi'],
  ['bag_size', '📐 Size túi'],
  ['bag_weight', '⚖️ Khối lượng / túi'],
  ['bags_per_carton', '🔢 SL túi / thùng'],
  ['trial_carton_size', '📦 Size thùng thử'],
  ['required_carton_size', '🆕 Loại thùng mới'],
  ['notes', '📝 Ghi chú'],
];

const RETEST_EDIT_FIELDS = [
  ['test_date', '📅 Ngày thử lại'],
  ['bag_type', '🛍️ Loại túi mới'],
  ['bag_size', '📐 Size túi mới'],
  ['bag_weight', '⚖️ Khối lượng mới'],
  ['bags_per_carton', '🔢 SL / thùng mới'],
  ['trial_carton_size', '📦 Size thùng mới'],
  ['required_carton_size', '🆕 Thùng đề xuất'],
  ['notes', '📝 Ghi chú / Nội dung'],
];

const BOT_COMMANDS_LIST = [
  { command: 'menu', description: 'Mở bảng chọn nhanh chức năng' },
  { command: 'tao_moi', description: 'Tạo dự án thử túi mới' },
  { command: 'bosung', description: 'Bổ sung thông tin thử lại (dự án không phù hợp)' },
  { command: 'bosung_media', description: 'Bổ sung thêm Ảnh / Clip (≤ 20MB) vào dự án' },
  { command: 'web', description: 'Mở Web Thông Tin Thử Túi' },
  { command: 'ds_test', description: 'Xem danh sách dự án (Tên, SP, Khối lượng)' },
  { command: 'anh_test', description: 'Xem lại ảnh mẫu của dự án' },
  { command: 'xoa', description: '[Admin] Xóa dự án đã lưu (có xác nhận)' },
  { command: 'setgroup', description: '[Admin] Đặt nhóm nhận thông báo' },
  { command: 'help', description: 'Xem hướng dẫn chi tiết' },
  { command: 'cancel', description: 'Hủy thao tác đang nhập' },
];

const DIM_3D_RE = /(\d+(?:[.,]\d+)?\s*[xX×*]\s*\d+(?:[.,]\d+)?\s*[xX×*]\s*\d+(?:[.,]\d+)?(?:\s*(?:mm|cm|m))?)/i;
const DIM_2D_RE = /(\d+(?:[.,]\d+)?\s*[xX×*]\s*\d+(?:[.,]\d+)?(?:\s*\+\s*\d+(?:[.,]\d+)?)?(?:\s*(?:mm|cm|m))?)/i;
const WEIGHT_RE = /(\d+(?:[.,]\d+)?\s*(?:kg|g|gr|gram|ml|l|lít|lit|oz|lb)\b)/i;

let _schemaReady = false;

function getCfg(env) {
  return {
    token: String(env.TELEGRAM_BOT_TOKEN || '').trim(),
    webPassword: env.WEB_PASSWORD !== undefined ? String(env.WEB_PASSWORD).trim() : '123456',
    adminPassword: env.WEB_ADMIN_PASSWORD !== undefined ? String(env.WEB_ADMIN_PASSWORD).trim() : 'admin123',
    webUrl: String(env.WEB_URL || 'https://thongtintui.pages.dev').replace(/\/+$/, ''),
  };
}

function corsHeaders(extra = {}) {
  return Object.assign(
    {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
      'Cache-Control': 'no-store',
    },
    extra
  );
}

function jsonResp(obj, status = 200) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: corsHeaders({ 'Content-Type': 'application/json; charset=utf-8' }),
  });
}

function vnDateObj() {
  return new Date(Date.now() + 7 * 3600 * 1000);
}

function pad2(n) {
  return n < 10 ? '0' + n : String(n);
}

function todayYyyymmdd() {
  const d = vnDateObj();
  return `${d.getUTCFullYear()}${pad2(d.getUTCMonth() + 1)}${pad2(d.getUTCDate())}`;
}

function nowVnDateTime() {
  const d = vnDateObj();
  return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())} ${pad2(d.getUTCHours())}:${pad2(d.getUTCMinutes())}`;
}

function nowVnShort() {
  const d = vnDateObj();
  return `${pad2(d.getUTCDate())}/${pad2(d.getUTCMonth() + 1)}/${d.getUTCFullYear()} ${pad2(d.getUTCHours())}:${pad2(d.getUTCMinutes())}`;
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function parseJsonSafe(raw, fallback) {
  if (raw === null || raw === undefined || raw === '') return fallback;
  if (typeof raw === 'object') return raw;
  try {
    return JSON.parse(String(raw));
  } catch (_) {
    return fallback;
  }
}

function resolveWebRole(cfg, provided) {
  const key = String(provided || '').trim();
  if (cfg.adminPassword && key === cfg.adminPassword) return 'admin';
  if (!cfg.webPassword && !cfg.adminPassword) return 'admin';
  if (!cfg.webPassword) return 'viewer';
  if (key === cfg.webPassword) return 'viewer';
  return '';
}

// ============================================================================
// 1. CLOUDFLARE D1 DATABASE LAYER
// ============================================================================

async function ensureSchema(db) {
  if (_schemaReady) return;
  await db.batch([
    db.prepare(`
      CREATE TABLE IF NOT EXISTS projects (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        test_date TEXT DEFAULT '',
        project_name TEXT DEFAULT '',
        bag_type TEXT DEFAULT '',
        bag_size TEXT DEFAULT '',
        bag_weight TEXT DEFAULT '',
        bags_per_carton TEXT DEFAULT '',
        trial_carton_size TEXT DEFAULT '',
        carton_fit TEXT DEFAULT 'unknown',
        required_carton_size TEXT DEFAULT '',
        notes TEXT DEFAULT '',
        photo_slots_json TEXT DEFAULT '{}',
        video_ids_json TEXT DEFAULT '[]',
        drive_folder_url TEXT DEFAULT '',
        created_at TEXT DEFAULT '',
        extra_meta_json TEXT DEFAULT '{}'
      )
    `),
    db.prepare(`
      CREATE TABLE IF NOT EXISTS kv_store (
        k TEXT PRIMARY KEY,
        v TEXT DEFAULT '',
        updated_at INTEGER DEFAULT 0
      )
    `),
  ]);
  _schemaReady = true;
}

async function kvGet(db, key) {
  const row = await db.prepare('SELECT v FROM kv_store WHERE k = ?').bind(String(key)).first();
  return row ? String(row.v || '') : '';
}

async function kvSet(db, key, val) {
  await db
    .prepare('INSERT INTO kv_store (k, v, updated_at) VALUES (?, ?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v, updated_at = excluded.updated_at')
    .bind(String(key), String(val), Date.now())
    .run();
}

async function kvDel(db, key) {
  await db.prepare('DELETE FROM kv_store WHERE k = ?').bind(String(key)).run();
}

function normalizeRow(row) {
  if (!row) return null;
  const slots = parseJsonSafe(row.photo_slots_json, {});
  const normSlots = {
    weight: Array.isArray(slots.weight) ? slots.weight : [],
    bag_size: Array.isArray(slots.bag_size) ? slots.bag_size : [],
    sealed_bag: Array.isArray(slots.sealed_bag) ? slots.sealed_bag : [],
    carton_packing: Array.isArray(slots.carton_packing) ? slots.carton_packing : [],
  };
  const vids = parseJsonSafe(row.video_ids_json, []);
  const extraRaw = parseJsonSafe(row.extra_meta_json, {});
  const extra = {
    initial_spec: extraRaw && typeof extraRaw.initial_spec === 'object' ? extraRaw.initial_spec : null,
    retests: Array.isArray(extraRaw && extraRaw.retests) ? extraRaw.retests : [],
    hidden_media: Array.isArray(extraRaw && extraRaw.hidden_media) ? extraRaw.hidden_media : [],
    hidden_project: Boolean(extraRaw && extraRaw.hidden_project),
    media_phase_overrides:
      extraRaw && extraRaw.media_phase_overrides && typeof extraRaw.media_phase_overrides === 'object'
        ? extraRaw.media_phase_overrides
        : {},
    media_rotations:
      extraRaw && extraRaw.media_rotations && typeof extraRaw.media_rotations === 'object'
        ? extraRaw.media_rotations
        : {},
  };
  return {
    id: Number(row.id),
    test_date: String(row.test_date || ''),
    project_name: String(row.project_name || ''),
    bag_type: String(row.bag_type || ''),
    bag_size: String(row.bag_size || ''),
    bag_weight: String(row.bag_weight || ''),
    bags_per_carton: String(row.bags_per_carton || ''),
    trial_carton_size: String(row.trial_carton_size || ''),
    carton_fit: String(row.carton_fit || 'unknown'),
    required_carton_size: String(row.required_carton_size || ''),
    notes: String(row.notes || ''),
    photo_slots: normSlots,
    video_ids: Array.isArray(vids) ? vids : [],
    drive_folder_url: String(row.drive_folder_url || ''),
    created_at: String(row.created_at || ''),
    extra_meta: extra,
  };
}

async function readAllRows(db) {
  const res = await db.prepare('SELECT * FROM projects ORDER BY test_date DESC, id DESC').all();
  return (res.results || []).map(normalizeRow);
}

async function getRowById(db, recId) {
  const row = await db.prepare('SELECT * FROM projects WHERE id = ?').bind(Number(recId)).first();
  return normalizeRow(row);
}

function distributePhotoIds(ids) {
  const slots = { weight: [], bag_size: [], sealed_bag: [], carton_packing: [] };
  (ids || []).forEach((id, idx) => {
    if (!id) return;
    if (idx === 0) slots.weight.push(id);
    else if (idx === 1) slots.bag_size.push(id);
    else if (idx === 2) slots.sealed_bag.push(id);
    else slots.carton_packing.push(id);
  });
  return slots;
}

async function insertProject(db, draft) {
  const nowStr = nowVnDateTime();
  const initTestDate = String(draft.test_date || todayYyyymmdd()).trim();
  const photoSlots = draft.photo_slots || distributePhotoIds(draft.photo_drive_ids || []);
  const videoIds = Array.isArray(draft.video_drive_ids) ? draft.video_drive_ids : [];
  const extraMeta = draft.extra_meta || {
    initial_spec: {
      test_date: initTestDate,
      bag_type: String(draft.bag_type || ''),
      bag_size: String(draft.bag_size || ''),
      bag_weight: String(draft.bag_weight || ''),
      bags_per_carton: String(draft.bags_per_carton || ''),
      trial_carton_size: String(draft.trial_carton_size || ''),
      carton_fit: String(draft.carton_fit || 'unknown'),
      required_carton_size: String(draft.required_carton_size || ''),
      notes: String(draft.notes || ''),
    },
    retests: [],
    hidden_media: [],
    hidden_project: false,
    media_phase_overrides: {},
    media_rotations: {},
  };

  const res = await db
    .prepare(`
      INSERT INTO projects (
        test_date, project_name, bag_type, bag_size, bag_weight,
        bags_per_carton, trial_carton_size, carton_fit, required_carton_size,
        notes, photo_slots_json, video_ids_json, drive_folder_url, created_at, extra_meta_json
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `)
    .bind(
      initTestDate,
      String(draft.project_name || 'Chưa rõ tên dự án').trim(),
      String(draft.bag_type || '').trim(),
      String(draft.bag_size || '').trim(),
      String(draft.bag_weight || '').trim(),
      String(draft.bags_per_carton || '').trim(),
      String(draft.trial_carton_size || '').trim(),
      String(draft.carton_fit || 'unknown').trim(),
      String(draft.required_carton_size || '').trim(),
      String(draft.notes || '').trim(),
      JSON.stringify(photoSlots),
      JSON.stringify(videoIds),
      '',
      nowStr,
      JSON.stringify(extraMeta)
    )
    .run();

  const newId = res.meta && res.meta.last_row_id ? Number(res.meta.last_row_id) : 0;
  return newId ? await getRowById(db, newId) : null;
}

async function saveProjectObj(db, obj) {
  await db
    .prepare(`
      UPDATE projects SET
        test_date = ?, project_name = ?, bag_type = ?, bag_size = ?, bag_weight = ?,
        bags_per_carton = ?, trial_carton_size = ?, carton_fit = ?, required_carton_size = ?,
        notes = ?, photo_slots_json = ?, video_ids_json = ?, drive_folder_url = ?, extra_meta_json = ?
      WHERE id = ?
    `)
    .bind(
      obj.test_date,
      obj.project_name,
      obj.bag_type,
      obj.bag_size,
      obj.bag_weight,
      obj.bags_per_carton,
      obj.trial_carton_size,
      obj.carton_fit,
      obj.required_carton_size,
      obj.notes,
      JSON.stringify(obj.photo_slots),
      JSON.stringify(obj.video_ids),
      obj.drive_folder_url || '',
      JSON.stringify(obj.extra_meta),
      Number(obj.id)
    )
    .run();
  return await getRowById(db, obj.id);
}

async function updateProject(db, recId, updates) {
  const obj = await getRowById(db, recId);
  if (!obj) return null;
  const extra = obj.extra_meta;
  const applyProposed = Boolean(updates._apply_proposed);
  const proposedSizeInput = String(updates.proposed_size || updates.required_carton_size || obj.required_carton_size || '').trim();

  if (applyProposed) {
    if (updates.carton_fit === 'fit') {
      if (proposedSizeInput) updates.trial_carton_size = proposedSizeInput;
      updates.required_carton_size = '';
    } else {
      updates.carton_fit = 'not_fit';
      if (proposedSizeInput) updates.required_carton_size = proposedSizeInput;
    }
  } else {
    if (updates.carton_fit === 'fit') {
      updates.required_carton_size = '';
    } else if (String(updates.required_carton_size || '').trim() && updates.carton_fit !== 'fit') {
      updates.carton_fit = 'not_fit';
    }
  }

  const trackedSpecFields = ['bag_type', 'bag_size', 'bag_weight', 'bags_per_carton', 'trial_carton_size'];
  const changedFields = [];
  const oldValues = {};
  const newValues = {};
  const prevFit = obj.carton_fit || 'unknown';
  const nextFit = updates.carton_fit !== undefined && updates.carton_fit !== null ? String(updates.carton_fit).trim() : prevFit;

  trackedSpecFields.forEach((k) => {
    if (updates[k] !== undefined && updates[k] !== null) {
      const nextV = String(updates[k]).trim();
      const prevV = String(obj[k] || '').trim();
      if (nextV !== prevV) {
        changedFields.push(k);
        oldValues[k] = prevV;
        newValues[k] = nextV;
      }
    }
  });

  if (nextFit !== prevFit) {
    changedFields.push('carton_fit');
    oldValues.carton_fit = prevFit;
    newValues.carton_fit = nextFit;
  }

  if (applyProposed) {
    if (!extra.initial_spec) {
      extra.initial_spec = {
        test_date: obj.test_date || '',
        bag_type: obj.bag_type || '',
        bag_size: obj.bag_size || '',
        bag_weight: obj.bag_weight || '',
        bags_per_carton: obj.bags_per_carton || '',
        trial_carton_size: obj.trial_carton_size || '',
        carton_fit: prevFit,
        required_carton_size: obj.required_carton_size || '',
        notes: obj.notes || '',
      };
    }
    if (nextFit === 'not_fit' && proposedSizeInput) {
      newValues.proposed_tested = proposedSizeInput;
    }
    extra.retests.push({
      retest_date: todayYyyymmdd(),
      prev_date: obj.test_date || '',
      prev_carton_fit: prevFit,
      carton_fit: nextFit,
      added_at: nowVnShort(),
      source: 'web_proposed_check',
      updated_fields: changedFields,
      old_values: oldValues,
      changes: newValues,
      new_photos: [],
      new_videos: [],
    });
  } else {
    // Sửa tay trên Web: chỉ cập nhật thẳng thông số mới, không tạo thẻ "Cũ / Mới" gạch bỏ
    extra.retests = (extra.retests || []).filter((rt) => rt && rt.source !== 'web_edit');
  }

  if (updates._initial_spec && typeof updates._initial_spec === 'object') {
    const prevInit = extra.initial_spec || {};
    const inc = updates._initial_spec;
    extra.initial_spec = {
      test_date: inc.test_date !== undefined ? String(inc.test_date).trim() : prevInit.test_date || obj.test_date || '',
      bag_type: inc.bag_type !== undefined ? String(inc.bag_type).trim() : prevInit.bag_type || '',
      bag_size: inc.bag_size !== undefined ? String(inc.bag_size).trim() : prevInit.bag_size || '',
      bag_weight: inc.bag_weight !== undefined ? String(inc.bag_weight).trim() : prevInit.bag_weight || '',
      bags_per_carton: inc.bags_per_carton !== undefined ? String(inc.bags_per_carton).trim() : prevInit.bags_per_carton || '',
      trial_carton_size: inc.trial_carton_size !== undefined ? String(inc.trial_carton_size).trim() : prevInit.trial_carton_size || '',
      carton_fit: prevInit.carton_fit || 'not_fit',
      required_carton_size: prevInit.required_carton_size || '',
      notes: prevInit.notes || '',
    };
  }

  ['test_date', 'project_name', 'bag_type', 'bag_size', 'bag_weight', 'bags_per_carton', 'trial_carton_size', 'carton_fit', 'required_carton_size', 'notes'].forEach((k) => {
    if (updates[k] !== undefined && updates[k] !== null) obj[k] = String(updates[k]).trim();
  });

  // Nếu dự án chưa từng có đợt bổ sung thật (/bosung), đồng bộ initial_spec theo bản đã sửa sạch
  if (!applyProposed && (!extra.retests || extra.retests.length === 0) && !updates._initial_spec) {
    extra.initial_spec = {
      test_date: obj.test_date || '',
      bag_type: obj.bag_type || '',
      bag_size: obj.bag_size || '',
      bag_weight: obj.bag_weight || '',
      bags_per_carton: obj.bags_per_carton || '',
      trial_carton_size: obj.trial_carton_size || '',
      carton_fit: obj.carton_fit || 'unknown',
      required_carton_size: obj.required_carton_size || '',
      notes: obj.notes || '',
    };
  }

  obj.extra_meta = extra;
  return await saveProjectObj(db, obj);
}

async function applyRetest(db, recId, rtDraft, newFit) {
  const obj = await getRowById(db, recId);
  if (!obj) return null;
  const extra = obj.extra_meta;

  if (!extra.initial_spec) {
    extra.initial_spec = {
      test_date: obj.test_date || '',
      bag_type: obj.bag_type || '',
      bag_size: obj.bag_size || '',
      bag_weight: obj.bag_weight || '',
      bags_per_carton: obj.bags_per_carton || '',
      trial_carton_size: obj.trial_carton_size || '',
      carton_fit: obj.carton_fit || 'unknown',
      required_carton_size: obj.required_carton_size || '',
      notes: obj.notes || '',
    };
  }

  const retestDate = String(rtDraft.test_date || todayYyyymmdd()).trim();
  const updatedFields = [];
  const entry = {
    retest_date: retestDate,
    prev_date: obj.test_date || '',
    prev_carton_fit: obj.carton_fit || 'unknown',
    carton_fit: newFit || 'fit',
    added_at: nowVnShort(),
    updated_fields: [],
    old_values: {},
    changes: {},
    new_photos: [],
    new_videos: [],
  };

  if (retestDate && retestDate !== obj.test_date) {
    entry.old_values.test_date = obj.test_date || '';
    entry.changes.test_date = retestDate;
    obj.test_date = retestDate;
    updatedFields.push('test_date');
  }

  const normCmp = (s) => String(s || '').toLowerCase().replace(/\s+/g, '').trim();
  ['bag_type', 'bag_size', 'bag_weight', 'bags_per_carton', 'trial_carton_size', 'required_carton_size', 'notes'].forEach((k) => {
    const v = String(rtDraft[k] || '').trim();
    if (!v) return;
    const prevVal = String(obj[k] || '').trim();
    // Nếu thông số cũ không thay đổi → giữ nguyên, không ghi đè và không đánh dấu thay đổi
    if (prevVal && normCmp(v) === normCmp(prevVal)) return;
    entry.old_values[k] = prevVal;
    if (k === 'notes' && obj.notes && !obj.notes.includes(v)) {
      obj.notes = `${obj.notes}\n[Bổ sung ${retestDate}] ${v}`;
    } else {
      obj[k] = v;
    }
    updatedFields.push(k);
    entry.changes[k] = v;
  });

  if (newFit === 'fit') {
    obj.carton_fit = 'fit';
    obj.required_carton_size = '';
    updatedFields.push('carton_fit');
  } else if (newFit === 'not_fit') {
    obj.carton_fit = 'not_fit';
    updatedFields.push('carton_fit');
  }

  (rtDraft.photo_drive_ids || []).forEach((pid) => {
    if (!pid) return;
    if (!obj.photo_slots.carton_packing.includes(pid)) obj.photo_slots.carton_packing.push(pid);
    if (!entry.new_photos.includes(pid)) entry.new_photos.push(pid);
  });
  (rtDraft.video_drive_ids || []).forEach((vid) => {
    if (!vid) return;
    if (!obj.video_ids.includes(vid)) obj.video_ids.push(vid);
    if (!entry.new_videos.includes(vid)) entry.new_videos.push(vid);
  });

  entry.updated_fields = updatedFields;
  extra.retests.push(entry);
  obj.extra_meta = extra;
  return await saveProjectObj(db, obj);
}

async function appendMediaOnly(db, recId, photoIds, videoIds, targetPhase) {
  const obj = await getRowById(db, recId);
  if (!obj) return null;
  const phaseVal = targetPhase === 'retest' ? 'retest' : targetPhase === 'initial' ? 'initial' : '';
  (photoIds || []).forEach((pid) => {
    if (!pid) return;
    if (!obj.photo_slots.carton_packing.includes(pid)) obj.photo_slots.carton_packing.push(pid);
    if (phaseVal) obj.extra_meta.media_phase_overrides[String(pid)] = phaseVal;
  });
  (videoIds || []).forEach((vid) => {
    if (!vid) return;
    if (!obj.video_ids.includes(vid)) obj.video_ids.push(vid);
    if (phaseVal) obj.extra_meta.media_phase_overrides[String(vid)] = phaseVal;
  });
  return await saveProjectObj(db, obj);
}

// ============================================================================
// 2. FORMAT DỮ LIỆU CHO WEB DASHBOARD
// ============================================================================

function collectFacets(rows) {
  const fields = ['test_date', 'project_name', 'bag_type', 'bag_size', 'bag_weight', 'bags_per_carton', 'trial_carton_size'];
  const facets = {};
  fields.forEach((f) => {
    const set = new Set();
    rows.forEach((r) => {
      const val = String(r[f] || '').trim();
      if (val) set.add(val);
    });
    const list = Array.from(set);
    if (f === 'test_date') list.sort().reverse();
    else list.sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase()));
    facets[f] = list;
  });
  return facets;
}

function formatRecordForWeb(r, role) {
  const isAdminRole = role === 'admin';
  const extra = r.extra_meta;
  const hiddenSet = new Set((extra.hidden_media || []).map(String));

  const retestMediaMap = {};
  const retestsArr = (extra.retests || []).filter((rt) => rt && rt.source !== 'web_edit');
  const latestRetestDate = retestsArr.length ? String(retestsArr[retestsArr.length - 1].retest_date || '') : '';
  retestsArr.forEach((rt) => {
    const dt = String(rt.retest_date || '');
    (rt.new_photos || []).forEach((id) => { if (id) retestMediaMap[String(id)] = dt; });
    (rt.new_videos || []).forEach((id) => { if (id) retestMediaMap[String(id)] = dt; });
  });
  const phaseOverrides = extra.media_phase_overrides || {};
  const mediaRotations = extra.media_rotations || {};

  function resolveMediaMeta(mediaKey) {
    const ov = phaseOverrides[mediaKey];
    let phase = 'initial';
    if (ov === 'retest' || ov === 'initial') phase = ov;
    else if (Object.prototype.hasOwnProperty.call(retestMediaMap, mediaKey)) phase = 'retest';
    const phaseDate = phase === 'retest'
      ? retestMediaMap[mediaKey] || latestRetestDate || r.test_date || ''
      : extra.initial_spec ? extra.initial_spec.test_date : r.test_date || '';
    const rotation = Number(mediaRotations[mediaKey] || 0);
    return { phase, phaseDate, rotation };
  }

  const photoSlots = {};
  SLOT_ORDER.forEach((slot) => {
    const arr = [];
    (r.photo_slots[slot] || []).forEach((fid) => {
      const s = String(fid || '');
      const isHidden = hiddenSet.has(s);
      if (isHidden && !isAdminRole) return;
      const meta = resolveMediaMeta(s);
      const tgId = s.startsWith('tg:') ? s.slice(3) : s;
      arr.push({
        id: s,
        source: 'telegram',
        tg_file_id: tgId,
        hidden: isHidden,
        phase: meta.phase,
        phase_date: meta.phaseDate,
        rotation: meta.rotation,
        thumb: '',
        full: '',
        download: '',
      });
    });
    photoSlots[slot] = arr;
  });

  const videoItems = [];
  (r.video_ids || []).forEach((fid) => {
    const s = String(fid || '');
    const isHidden = hiddenSet.has(s);
    if (isHidden && !isAdminRole) return;
    const meta = resolveMediaMeta(s);
    const tgId = s.startsWith('tg:') ? s.slice(3) : s;
    videoItems.push({
      id: s,
      source: 'telegram',
      tg_file_id: tgId,
      hidden: isHidden,
      phase: meta.phase,
      phase_date: meta.phaseDate,
      rotation: meta.rotation,
      preview: '',
      download: '',
    });
  });

  return {
    id: r.id,
    test_date: r.test_date,
    project_name: r.project_name,
    bag_type: r.bag_type,
    bag_size: r.bag_size,
    bag_weight: r.bag_weight,
    bags_per_carton: r.bags_per_carton,
    trial_carton_size: r.trial_carton_size,
    carton_fit: r.carton_fit,
    required_carton_size: r.required_carton_size,
    notes: r.notes,
    photo_slots: photoSlots,
    video_items: videoItems,
    drive_folder_url: '',
    created_at: r.created_at,
    initial_spec: extra.initial_spec || null,
    retests: retestsArr,
    hidden_media: isAdminRole ? extra.hidden_media || [] : [],
    hidden_project: Boolean(extra.hidden_project),
  };
}

async function buildListPayload(db, keyword, fitFilter, role) {
  let allRows = await readAllRows(db);
  if (role !== 'admin') {
    allRows = allRows.filter((r) => !r.extra_meta.hidden_project);
  }
  let fitCount = 0;
  let notFitCount = 0;
  let totalPhotos = 0;
  let totalVideos = 0;

  allRows.forEach((r) => {
    if (r.carton_fit === 'fit') fitCount++;
    else if (r.carton_fit === 'not_fit') notFitCount++;
    SLOT_ORDER.forEach((s) => { totalPhotos += (r.photo_slots[s] || []).length; });
    totalVideos += (r.video_ids || []).length;
  });

  const facets = collectFacets(allRows);
  const items = [];
  allRows.forEach((r) => {
    if ((fitFilter === 'fit' || fitFilter === 'not_fit' || fitFilter === 'unknown') && r.carton_fit !== fitFilter) return;
    if (keyword) {
      const hay = [r.test_date, r.project_name, r.bag_type, r.bag_size, r.bag_weight, r.bags_per_carton, r.trial_carton_size, r.required_carton_size, r.notes].join(' ').toLowerCase();
      if (!hay.includes(keyword)) return;
    }
    items.push(formatRecordForWeb(r, role));
  });

  return {
    ok: true,
    role: role || 'viewer',
    items,
    facets,
    export_xlsx_url: '',
    drive_root_url: '',
    media_storage: 'telegram_direct',
    bot_status: {
      telegram_state: 'connected',
      mode: 'Cloudflare 24/7 • Ảnh trực tiếp Telegram',
    },
    stats: {
      total: allRows.length,
      fit: fitCount,
      not_fit: notFitCount,
      unknown: allRows.length - fitCount - notFitCount,
      photo_files: totalPhotos,
      video_files: totalVideos,
    },
  };
}

// ============================================================================
// 3. TELEGRAM API & PARSERS
// ============================================================================

async function tgApi(token, method, body) {
  if (!token) return { ok: false, description: 'Thiếu TELEGRAM_BOT_TOKEN' };
  const resp = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body || {}),
  });
  try {
    return await resp.json();
  } catch (_) {
    return { ok: false, description: `HTTP ${resp.status}` };
  }
}

async function tgSend(token, chatId, htmlText, replyMarkup) {
  const payload = {
    chat_id: chatId,
    text: htmlText,
    parse_mode: 'HTML',
    disable_web_page_preview: true,
  };
  if (replyMarkup) payload.reply_markup = replyMarkup;
  return await tgApi(token, 'sendMessage', payload);
}

async function tgEdit(token, chatId, msgId, htmlText, replyMarkup) {
  const payload = {
    chat_id: chatId,
    message_id: msgId,
    text: htmlText,
    parse_mode: 'HTML',
    disable_web_page_preview: true,
  };
  if (replyMarkup) payload.reply_markup = replyMarkup;
  return await tgApi(token, 'editMessageText', payload);
}

function normalizeDim(str) {
  return String(str || '').trim().replace(/\s*[xX×*]\s*/g, 'x').replace(/\s*\+\s*/g, '+').replace(/\s+(mm|cm|m)\b/gi, '$1');
}

function normalizeDate(str) {
  let m = String(str || '').match(/\b(20\d{2})(0[1-9]|1[0-2])(0[1-9]|[12]\d|3[01])\b/);
  if (m) return m[1] + m[2] + m[3];
  m = String(str || '').match(/\b(20\d{2})[-/.](\d{1,2})[-/.](\d{1,2})\b/);
  if (m) return m[1] + ('0' + m[2]).slice(-2) + ('0' + m[3]).slice(-2);
  m = String(str || '').match(/\b(\d{1,2})[-/.](\d{1,2})[-/.](20\d{2})\b/);
  if (m) return m[3] + ('0' + m[2]).slice(-2) + ('0' + m[1]).slice(-2);
  return '';
}

function shouldAutoParse(text) {
  const s = String(text || '').trim();
  if (!s || s.startsWith('/')) return false;
  if (/(^|\s)#test\b/i.test(s)) return true;
  if (/^\s*(20\d{6}|\d{1,2}[\/-]\d{1,2}[\/-]20\d{2}|20\d{2}[\/-]\d{1,2}[\/-]\d{1,2})/.test(s)) return true;
  const lines = s.split(/\r?\n/).filter((l) => l.trim());
  if (lines.length >= 3 && (DIM_2D_RE.test(s) || WEIGHT_RE.test(s))) return true;
  return false;
}

const WEIGHT_QTY_RE = /(\d+(?:[.,]\d+)?)\s*(kg|g|gr|gram|gam|ml|l|lít|lit|oz|lb)\b\s*[xX×*]\s*(\d+)/i;

function parseWeightAndQty(line) {
  const m = String(line || '').match(WEIGHT_QTY_RE);
  if (!m) return null;
  const weight = `${m[1]} ${m[2]}`.replace(/\s+/g, ' ').trim();
  const qty = `${m[3]} túi / thùng`;
  return { weight, qty };
}

function splitBagTypeAndSize(line) {
  const s = String(line || '').trim();
  const m = s.match(/(\(\s*)?\d+(?:[.,]\d+)?\s*[xX×*]\s*\d+(?:[.,]\d+)?(?:\s*\+\s*\d+(?:[.,]\d+)?)?(?:\s*(?:mm|cm|m))?/i);
  if (!m || m.index === undefined) return null;
  const idx = m.index;
  const rawType = s.slice(0, idx).replace(/[:\-–—,]+$/, '').trim();
  const rawSize = s.slice(idx).trim();
  const bagType = /^(pe|pp|opp|pa\/pe|pet\/pe|cpp)$/i.test(rawType) ? rawType.toUpperCase() : rawType;
  return { bag_type: bagType, bag_size: rawSize };
}

function parseBagTestMessage(raw) {
  const cleaned = String(raw || '').replace(/(^|\s)#test\b/gi, ' ').trim();
  const lines = cleaned.split(/\r?\n/).map((l) => l.replace(/^[\s•\-*–—]+/, '').trim()).filter(Boolean);
  const res = {
    test_date: todayYyyymmdd(),
    project_name: '',
    bag_type: '',
    bag_size: '',
    bag_weight: '',
    bags_per_carton: '',
    trial_carton_size: '',
    carton_fit: 'unknown',
    required_carton_size: '',
    notes: '',
  };
  const extraNotes = [];

  lines.forEach((line, idx) => {
    if (idx === 0) {
      const dt = normalizeDate(line);
      if (dt) {
        res.test_date = dt;
        const rest = line.replace(dt, '').replace(/^[\s\-:|]+/, '').trim();
        if (rest && !res.project_name) res.project_name = rest;
        return;
      }
    }
    if (/^(thùng\s*yêu\s*cầu|thùng\s*mới|thùng\s*đề\s*xuất|box\s*khách\s*yêu\s*cầu|box\s*yêu\s*cầu|box\s*mới|box\s*đề\s*xuất|thùng\s*khách\s*yêu\s*cầu)\b/i.test(line)) {
      const m3 = line.match(DIM_3D_RE);
      res.required_carton_size = m3 ? normalizeDim(m3[1]) : line.split(/[:\-]/).slice(1).join(':').trim();
      res.carton_fit = 'not_fit';
      return;
    }
    if (/^(thùng|thung|carton|box)\b/i.test(line) && DIM_3D_RE.test(line)) {
      const m3 = line.match(DIM_3D_RE);
      const dim = normalizeDim(m3[1]);
      if (res.trial_carton_size && /dự\s*tính|đề\s*xuất|mới|yêu\s*cầu/i.test(line)) {
        res.required_carton_size = dim;
      } else {
        res.trial_carton_size = dim;
      }
      if (/không\s*vừa|ko\s*vừa|chật|bị\s*đội|không\s*đạt/i.test(line)) res.carton_fit = 'not_fit';
      else if (/\bvừa\b|\bđạt\b|\bok\b/i.test(line)) res.carton_fit = 'fit';
      return;
    }
    const wq = parseWeightAndQty(line);
    if (wq) {
      res.bag_weight = wq.weight;
      res.bags_per_carton = wq.qty;
      return;
    }
    if (!res.trial_carton_size && DIM_3D_RE.test(line) && !/túi|bag|pillow|zip/i.test(line)) {
      res.trial_carton_size = normalizeDim(line.match(DIM_3D_RE)[1]);
      if (/không\s*vừa|ko\s*vừa|chật|bị\s*đội|không\s*đạt/i.test(line)) res.carton_fit = 'not_fit';
      else if (/\bvừa\b|\bđạt\b|\bok\b/i.test(line)) res.carton_fit = 'fit';
      return;
    }
    if (res.project_name && !res.bag_size && DIM_2D_RE.test(line)) {
      const split = splitBagTypeAndSize(line);
      if (split) {
        if (split.bag_type) res.bag_type = split.bag_type;
        if (split.bag_size) res.bag_size = split.bag_size;
      }
      return;
    }
    if (!res.project_name) {
      res.project_name = line.replace(/^(dự\s*án|tên\s*dự\s*án)\s*:\s*/i, '').trim();
      return;
    }
    if (/không\s*vừa|ko\s*vừa/i.test(line)) res.carton_fit = 'not_fit';
    else if (/\bvừa\b|\bđạt\b/i.test(line) && res.carton_fit === 'unknown') res.carton_fit = 'fit';
    extraNotes.push(line);
  });

  if (extraNotes.length) res.notes = extraNotes.join('; ');
  return res;
}

function parseRetestInput(text, existingProjectName = '') {
  const out = { test_date: '', bag_type: '', bag_size: '', bag_weight: '', bags_per_carton: '', trial_carton_size: '', required_carton_size: '', notes: '' };
  const lines = String(text || '').split(/\r?\n/).map((l) => l.replace(/^[\s•\-*–—]+/, '').trim()).filter(Boolean);
  const freeNotes = [];
  const normProj = String(existingProjectName || '').trim().toLowerCase();

  lines.forEach((line) => {
    if (/^(ngày|date)\s*[:\-]/i.test(line)) {
      const val = line.replace(/^(ngày|date)\s*[:\-]\s*/i, '').trim();
      out.test_date = normalizeDate(val) || val;
    } else if (/^\d{8}$/.test(line) || /^\d{1,2}[\/\-]\d{1,2}[\/\-]\d{2,4}$/.test(line)) {
      out.test_date = normalizeDate(line) || line;
    } else if (/^(loại\s*túi|sản\s*phẩm|túi)\s*[:\-]/i.test(line)) {
      out.bag_type = line.replace(/^(loại\s*túi|sản\s*phẩm|túi)\s*[:\-]\s*/i, '').trim();
    } else if (/^(size\s*túi|kích\s*thước\s*túi)\s*[:\-]/i.test(line)) {
      out.bag_size = line.replace(/^(size\s*túi|kích\s*thước\s*túi)\s*[:\-]\s*/i, '').trim();
    } else if (/^(khối\s*lượng|kl|trọng\s*lượng)\s*[:\-]/i.test(line)) {
      out.bag_weight = line.replace(/^(khối\s*lượng|kl|trọng\s*lượng)\s*[:\-]\s*/i, '').trim();
    } else if (/^(số\s*lượng|sl|quy\s*cách)\s*[:\-]/i.test(line)) {
      out.bags_per_carton = line.replace(/^(số\s*lượng|sl|quy\s*cách)\s*[:\-]\s*/i, '').trim();
    } else if (/^(đề\s*xuất|size\s*đề\s*xuất|thùng\s*yêu\s*cầu|box\s*yêu\s*cầu|box\s*đề\s*xuất)\s*[:\-]?/i.test(line) && DIM_3D_RE.test(line)) {
      const m3 = line.match(DIM_3D_RE);
      out.required_carton_size = m3 ? normalizeDim(m3[1]) : line.replace(/^[^:\-]+[:\-]\s*/, '').trim();
    } else if (/^(size\s*thùng|thùng\s*thử|thùng\s*mới|thùng|carton|box)\b/i.test(line) && DIM_3D_RE.test(line)) {
      const m3 = line.match(DIM_3D_RE);
      const dim = normalizeDim(m3[1]);
      if (out.trial_carton_size && /dự\s*tính|đề\s*xuất|mới|yêu\s*cầu/i.test(line)) {
        out.required_carton_size = dim;
      } else {
        out.trial_carton_size = dim;
      }
    } else if (/^(ghi\s*chú|note|nội\s*dung)\s*[:\-]/i.test(line)) {
      freeNotes.push(line.replace(/^(ghi\s*chú|note|nội\s*dung)\s*[:\-]\s*/i, '').trim());
    } else if (normProj && line.toLowerCase() === normProj) {
      return;
    } else if (WEIGHT_QTY_RE.test(line)) {
      const wq = parseWeightAndQty(line);
      if (wq) {
        out.bag_weight = wq.weight;
        out.bags_per_carton = wq.qty;
      }
    } else if (!out.trial_carton_size && DIM_3D_RE.test(line) && !/túi|bag|pillow|zip/i.test(line)) {
      const m3 = line.match(DIM_3D_RE);
      out.trial_carton_size = normalizeDim(m3[1]);
      const restNote = line.replace(m3[0], '').replace(/[()]/g, ' ').replace(/\s+/g, ' ').trim();
      if (restNote) freeNotes.push(restNote);
    } else if (!out.bag_size && DIM_2D_RE.test(line)) {
      const split = splitBagTypeAndSize(line);
      if (split) {
        if (split.bag_type && !out.bag_type) out.bag_type = split.bag_type;
        if (split.bag_size) out.bag_size = split.bag_size;
      }
    } else {
      freeNotes.push(line);
    }
  });
  if (freeNotes.length) out.notes = freeNotes.join('; ');
  return out;
}

function getVideoFromMsg(msg) {
  if (!msg) return null;
  if (msg.video) return msg.video;
  if (msg.document && String(msg.document.mime_type || '').startsWith('video/')) return msg.document;
  return null;
}

function fitLabel(fit) {
  if (fit === 'fit') return '✅ Phù Hợp';
  if (fit === 'not_fit') return '❌ Không Phù Hợp';
  return '❔ Chưa chọn';
}

function formatPreviewHtml(d) {
  const pCnt = (d.photo_drive_ids || []).length;
  const vCnt = (d.video_drive_ids || []).length;
  let txt =
    '🤖 <b>BOT CLOUD 24/7 ĐÃ ĐỌC HIỂU THÔNG TIN:</b>\n\n' +
    `1️⃣ <b>Ngày test:</b> <code>${escapeHtml(d.test_date)}</code>\n` +
    `2️⃣ <b>Dự án:</b> <b>${escapeHtml(d.project_name || 'Chưa rõ')}</b>\n` +
    `3️⃣ <b>Loại túi:</b> ${escapeHtml(d.bag_type || 'Chưa rõ')}\n` +
    `4️⃣ <b>Size túi:</b> <code>${escapeHtml(d.bag_size || 'Chưa rõ')}</code>\n` +
    `5️⃣ <b>Khối lượng / túi:</b> <code>${escapeHtml(d.bag_weight || 'Chưa rõ')}</code>\n` +
    `6️⃣ <b>SL túi / thùng:</b> <code>${escapeHtml(d.bags_per_carton || 'Chưa rõ')}</code>\n` +
    `7️⃣ <b>Size thùng:</b> <code>${escapeHtml(d.trial_carton_size || 'Chưa rõ')}</code>\n` +
    `8️⃣ <b>Đánh giá thùng:</b> ${fitLabel(d.carton_fit)}\n`;
  if (d.carton_fit === 'not_fit' || d.required_carton_size) {
    txt += `9️⃣ <b>Thùng đề xuất:</b> <code>${escapeHtml(d.required_carton_size || '⚠️ Chưa nhập')}</code>\n`;
  }
  if (d.notes) txt += `📝 <b>Ghi chú:</b> ${escapeHtml(d.notes)}\n`;
  txt += `📷 <b>Ảnh đính kèm:</b> ${pCnt} ảnh`;
  if (vCnt) txt += `\n🎬 <b>Clip đính kèm:</b> ${vCnt} video`;
  if (d.video_warning) txt += `\n⚠️ <i>${escapeHtml(d.video_warning)}</i>`;
  return txt;
}

function buildPreviewKeyboard() {
  return {
    inline_keyboard: [
      [{ text: '✅ Xác nhận & Lưu dự án', callback_data: 'bt:save' }],
      [
        { text: '✅ Phù Hợp', callback_data: 'bt:setfit:fit' },
        { text: '❌ Không Phù Hợp → Đề xuất', callback_data: 'bt:setfit:not_fit' },
      ],
      [
        { text: '✏️ Sửa mục', callback_data: 'bt:edit_menu' },
        { text: '📷 Thêm ảnh / Clip', callback_data: 'bt:add_photo' },
      ],
      [{ text: '🗑️ Hủy bỏ', callback_data: 'bt:cancel' }],
    ],
  };
}

function buildMainMenuKeyboard() {
  return {
    inline_keyboard: [
      [{ text: '➕ Tạo dự án mới', callback_data: 'menu:tao_moi' }],
      [{ text: '🔄 Bổ sung dự án thử lại (Không Phù Hợp)', callback_data: 'menu:bosung' }],
      [{ text: '📎 Bổ sung Ảnh / Clip vào dự án', callback_data: 'menu:bosung_media' }],
      [
        { text: '🌐 Mở Web Thông Tin Thử Túi', callback_data: 'menu:web' },
        { text: '📦 DS dự án đã lưu', callback_data: 'menu:ds_test' },
      ],
      [
        { text: '📷 Xem ảnh dự án', callback_data: 'menu:anh_test' },
        { text: '🗑️ Xóa dự án (Admin)', callback_data: 'menu:xoa' },
      ],
    ],
  };
}

async function sendCreateProjectPrompt(db, token, chatId, userId) {
  await kvDel(db, 'WAIT_' + userId);
  await kvDel(db, 'DRAFT_' + userId);
  const today = todayYyyymmdd();
  await tgSend(
    token,
    chatId,
    '➕ <b>TẠO DỰ ÁN THỬ TÚI MỚI</b>\n\n' +
      '👉 Hãy gửi <b>Ảnh / Clip (≤ 20 MB)</b> kèm 5 dòng thông tin theo mẫu dưới đây (hoặc gửi chữ trước rồi bấm <i>📷 Thêm ảnh / Clip</i> sau đều được):\n' +
      `<pre>${today}\nTên dự án (vd: ALASKO mango CHUNK 25 mm)\nLoại túi + Size túi (vd: ép 2 biên 33.2 x 34.29 cm)\n2.27 kg x 2 túi / thùng\nThùng: 28 x 25.4 x 15.2 cm (vừa / không vừa)</pre>\n` +
      '<i>Gửi xong bot sẽ hiện bảng xem trước để bạn chỉnh sửa &amp; xác nhận lưu lên Web!</i>'
  );
}

function countRecordMedia(r) {
  let photos = 0;
  SLOT_ORDER.forEach((k) => { photos += (r.photo_slots[k] || []).length; });
  return { photos, videos: (r.video_ids || []).length };
}

async function getAdminIds(db) {
  const raw = await kvGet(db, 'ADMIN_IDS');
  return parseJsonSafe(raw, []).map(Number).filter((n) => !isNaN(n) && n > 0);
}

async function isAdminUser(db, userId) {
  const list = await getAdminIds(db);
  return list.includes(Number(userId));
}

async function requireAdminOrWarn(db, token, chatId, userId) {
  const admins = await getAdminIds(db);
  if (!admins.length) {
    await tgSend(token, chatId, `🔐 <b>Chưa thiết lập Admin!</b>\n👉 Gõ lệnh <code>/claim_admin</code> để nhận quyền Admin đầu tiên (User ID: <code>${userId}</code>).`);
    return false;
  }
  if (!admins.includes(Number(userId))) {
    await tgSend(token, chatId, `🔒 Bạn chưa có quyền <b>Admin</b> để xóa dự án.\nMã ID của bạn: <code>${userId}</code>`);
    return false;
  }
  return true;
}

// ============================================================================
// 4. TELEGRAM BOT HANDLERS
// ============================================================================

async function sendMenuMessage(token, chatId, firstName = '', isStart = false) {
  const title = isStart
    ? `👋 Xin chào <b>${escapeHtml(firstName || 'bạn')}</b>!\n<b>HỆ THỐNG THÔNG TIN THỬ TÚI (CLOUDFLARE 24/7)</b>`
    : '📋 <b>MENU CHỨC NĂNG — THÔNG TIN THỬ TÚI</b>';
  await tgSend(
    token,
    chatId,
    `${title}\n\n👉 Gửi trực tiếp <b>Ảnh + 5 dòng thông tin</b> để tạo dự án mới, hoặc chọn nhanh bên dưới:`,
    buildMainMenuKeyboard()
  );
}

async function sendRecentList(db, token, chatId, kwRaw = '') {
  const kw = String(kwRaw || '').trim().toLowerCase();
  let rows = await readAllRows(db);
  if (kw) {
    rows = rows.filter((r) => [r.id, r.project_name, r.bag_type, r.bag_weight].join(' ').toLowerCase().includes(kw));
  }
  const top = rows.slice(0, 15);
  if (!top.length) {
    await tgSend(token, chatId, kw ? `Không tìm thấy dự án nào khớp <code>${escapeHtml(kwRaw)}</code>.` : 'Chưa có dự án nào được lưu.');
    return;
  }
  const lines = [
    kw ? `📦 <b>KẾT QUẢ TÌM DỰ ÁN (<code>${escapeHtml(kwRaw)}</code>):</b>` : `📦 <b>DANH SÁCH DỰ ÁN (${top.length}/${rows.length}):</b>`,
    '',
  ];
  top.forEach((r) => {
    lines.push(
      `• <b>#${r.id} — ${escapeHtml(r.project_name)}</b>\n   Sản phẩm: ${escapeHtml(r.bag_type || '-')} | Khối lượng: <code>${escapeHtml(r.bag_weight || '-')}</code>`
    );
  });
  lines.push('', '👉 <i>Xem ảnh: gõ <code>/anh_test ID</code> • Bổ sung thử lại: gõ <code>/bosung</code></i>');
  await tgSend(token, chatId, lines.join('\n'));
}

async function sendPhotosOfRecord(db, token, chatId, argStr = '') {
  const clean = String(argStr || '').trim().replace(/^#/, '');
  if (!clean) {
    const latest = (await readAllRows(db)).slice(0, 8);
    if (!latest.length) {
      await tgSend(token, chatId, 'Chưa có dự án nào được lưu.');
      return;
    }
    const kb = latest.map((r) => {
      const parts = [`#${r.id} ${(r.project_name || '').slice(0, 22)}`, (r.bag_type || '').slice(0, 14), (r.bag_weight || '').slice(0, 12)].filter(Boolean);
      return [{ text: '📷 ' + parts.join(' | '), callback_data: 'bt:view_photos:' + r.id }];
    });
    await tgSend(token, chatId, '📷 <b>XEM ẢNH DỰ ÁN</b>\nChọn dự án bên dưới (Tên dự án | Sản phẩm | Khối lượng):', { inline_keyboard: kb });
    return;
  }
  const recId = Number(clean);
  if (!recId || isNaN(recId)) {
    await tgSend(token, chatId, '⚠️ ID phiếu phải là số nguyên (ví dụ: <code>/anh_test 1</code>).');
    return;
  }
  const rec = await getRowById(db, recId);
  if (!rec) {
    await tgSend(token, chatId, `❌ Không tìm thấy dự án <code>#${recId}</code>.`);
    return;
  }
  const items = [];
  SLOT_ORDER.forEach((slot) => {
    (rec.photo_slots[slot] || []).forEach((fid) => {
      if (fid) items.push({ fid: String(fid), label: SLOT_LABELS[slot] });
    });
  });
  const summary =
    `📦 <b>#${rec.id} — ${escapeHtml(rec.project_name)}</b>\n` +
    `🛍️ Sản phẩm: ${escapeHtml(rec.bag_type || '-')}\n` +
    `⚖️ Khối lượng: <code>${escapeHtml(rec.bag_weight || '-')}</code>`;

  if (!items.length && !rec.video_ids.length) {
    await tgSend(token, chatId, summary + '\n\nℹ️ <i>Dự án này chưa có ảnh hay clip đính kèm.</i>');
    return;
  }
  let sentCount = 0;
  for (let i = 0; i < Math.min(items.length, 10); i++) {
    const it = items[i];
    const cap = i === 0 ? `${summary}\n\n${it.label}` : `Phiếu #${rec.id} — ${it.label}`;
    const res = await tgApi(token, 'sendPhoto', {
      chat_id: chatId,
      photo: it.fid.replace(/^tg:/, ''),
      caption: cap.slice(0, 1020),
      parse_mode: 'HTML',
    });
    if (res && res.ok) sentCount++;
  }
  for (let i = 0; i < rec.video_ids.length; i++) {
    const fid = String(rec.video_ids[i] || '').replace(/^tg:/, '');
    if (!fid) continue;
    const vCap = sentCount === 0 && i === 0 ? summary : `🎬 Clip đóng thùng #${i + 1} — Phiếu #${rec.id}`;
    const res = await tgApi(token, 'sendVideo', { chat_id: chatId, video: fid, caption: vCap.slice(0, 1020), parse_mode: 'HTML' });
    if (res && res.ok) sentCount++;
  }
  if (!sentCount) await tgSend(token, chatId, summary);
}

async function handleRetestCommand(db, token, chatId, userId, argStr) {
  const clean = String(argStr || '').trim().replace(/^#/, '');
  if (clean && !isNaN(Number(clean))) {
    await startRetestForRecord(db, token, chatId, userId, Number(clean));
    return;
  }
  const all = await readAllRows(db);
  if (!all.length) {
    await tgSend(token, chatId, 'Chưa có dự án nào được lưu.');
    return;
  }
  const notFit = all.filter((r) => r.carton_fit === 'not_fit');
  const list = notFit.length ? notFit.slice(0, 10) : all.slice(0, 6);
  const header = notFit.length
    ? '🔄 <b>BỔ SUNG DỰ ÁN THỬ LẠI (KHÔNG PHÙ HỢP / CẦN ĐỔI SIZE)</b>\nChọn dự án cần điền lại thông tin đã thử lại:'
    : '🔄 <b>BỔ SUNG THỬ LẠI DỰ ÁN</b>\nChọn dự án gần nhất bên dưới:';
  const kb = list.map((r) => [
    { text: `🔄 #${r.id} — ${(r.project_name || '').slice(0, 26)}${r.bag_weight ? ' | ' + r.bag_weight : ''}`, callback_data: 'bt:retest_pick:' + r.id },
  ]);
  await tgSend(token, chatId, header, { inline_keyboard: kb });
}

async function startRetestForRecord(db, token, chatId, userId, recId) {
  const rec = await getRowById(db, recId);
  if (!rec) {
    await tgSend(token, chatId, `❌ Không tìm thấy dự án <code>#${recId}</code>.`);
    return;
  }
  await kvSet(db, 'WAIT_' + userId, 'retest:' + rec.id);
  await kvDel(db, 'RETEST_' + userId);
  const today = todayYyyymmdd();
  await tgSend(
    token,
    chatId,
    `🔄 <b>BỔ SUNG THÔNG TIN THỬ LẠI — #${rec.id} ${escapeHtml(rec.project_name)}</b>\n` +
      `• Sản phẩm hiện tại: ${escapeHtml(rec.bag_type || '-')} • <code>${escapeHtml(rec.bag_size || '-')}</code>\n` +
      `• Khối lượng: <code>${escapeHtml(rec.bag_weight || '-')}</code>\n` +
      `• Thùng thử cũ: <code>${escapeHtml(rec.trial_carton_size || '-')}</code>` +
      (rec.required_carton_size ? ` → Đề xuất: <code>${escapeHtml(rec.required_carton_size)}</code>` : '') +
      '\n\n✍️ <b>Hãy gửi thông tin thử lại mới</b> (kèm ảnh/clip mới nếu có) theo mẫu gọn:\n' +
      `<pre>Ngày: ${today}\nSize túi: 40 x 28 cm\nSize thùng: 28.5 x 19.1 x 17.5 cm\nGhi chú: Đóng thử lại vừa khít</pre>\n` +
      '<i>(Chỉ cần ghi những dòng thay đổi, hoặc gõ /cancel để hủy)</i>'
  );
}

function formatRetestPreviewHtml(rec, rtDraft) {
  const name = rec ? rec.project_name : '#' + rtDraft.rec_id;
  const lines = [
    `🔄 <b>XÁC NHẬN BỔ SUNG THỬ LẠI — #${rtDraft.rec_id} ${escapeHtml(name)}</b>`,
    `📅 Ngày thử lại: <code>${escapeHtml(rtDraft.test_date || todayYyyymmdd())}</code>`,
  ];
  if (rtDraft.bag_type) lines.push(`🛍️ Loại túi mới: <b>${escapeHtml(rtDraft.bag_type)}</b>`);
  if (rtDraft.bag_size) lines.push(`📐 Size túi mới: <code>${escapeHtml(rtDraft.bag_size)}</code>`);
  if (rtDraft.bag_weight) lines.push(`⚖️ Khối lượng mới: <code>${escapeHtml(rtDraft.bag_weight)}</code>`);
  if (rtDraft.bags_per_carton) lines.push(`🔢 SL/thùng mới: <code>${escapeHtml(rtDraft.bags_per_carton)}</code>`);
  if (rtDraft.trial_carton_size) lines.push(`📦 Size thùng thử mới: <code>${escapeHtml(rtDraft.trial_carton_size)}</code>`);
  if (rtDraft.required_carton_size) lines.push(`🆕 Thùng đề xuất mới: <code>${escapeHtml(rtDraft.required_carton_size)}</code>`);
  if (rtDraft.notes) lines.push(`📝 Nội dung / Ghi chú: ${escapeHtml(rtDraft.notes)}`);
  const pCnt = (rtDraft.photo_drive_ids || []).length;
  const vCnt = (rtDraft.video_drive_ids || []).length;
  if (pCnt || vCnt) lines.push(`📎 Đính kèm mới: 📷 ${pCnt} ảnh • 🎬 ${vCnt} clip`);
  lines.push('\n<i>Kiểm tra lại thông số (bấm ✏️ Chỉnh sửa nội dung nếu cần) rồi chọn kết quả để lưu:</i>');
  return lines.join('\n');
}

function buildRetestPreviewKeyboard() {
  return {
    inline_keyboard: [
      [{ text: '✅ Phù Hợp (Lưu bổ sung)', callback_data: 'bt:retest_save:fit' }],
      [{ text: '❌ Vẫn Không Phù Hợp (Lưu bổ sung)', callback_data: 'bt:retest_save:not_fit' }],
      [
        { text: '✏️ Chỉnh sửa nội dung', callback_data: 'bt:retest_edit_menu' },
        { text: '📷 Thêm ảnh / Clip', callback_data: 'bt:retest_add_media' },
      ],
      [{ text: '🗑️ Hủy', callback_data: 'bt:retest_cancel' }],
    ],
  };
}

async function sendRetestPreview(db, token, chatId, rtDraft, editMsgId = 0) {
  const rec = await getRowById(db, rtDraft.rec_id);
  const html = formatRetestPreviewHtml(rec, rtDraft);
  const kb = buildRetestPreviewKeyboard();
  if (editMsgId) {
    await tgEdit(token, chatId, editMsgId, html, kb);
  } else {
    await tgSend(token, chatId, html, kb);
  }
}

async function handleAddMediaCommand(db, token, chatId, userId, argText) {
  const clean = String(argText || '').trim().replace(/^#/, '');
  if (clean && !isNaN(Number(clean))) {
    await startAddMediaForRecord(db, token, chatId, userId, Number(clean));
    return;
  }
  const all = (await readAllRows(db)).slice(0, 12);
  if (!all.length) {
    await tgSend(token, chatId, 'Chưa có dự án nào được lưu.');
    return;
  }
  const kb = all.map((r) => {
    const cnt = countRecordMedia(r);
    return [{ text: `#${r.id} — ${(r.project_name || '').slice(0, 24)} (📷${cnt.photos} 🎬${cnt.videos})`, callback_data: 'bt:addmedia_pick:' + r.id }];
  });
  await tgSend(token, chatId, '📎 <b>BỔ SUNG THÊM ẢNH / CLIP VÀO DỰ ÁN</b>\nChọn dự án cần thêm ảnh hoặc clip (≤ 20 MB) bên dưới:', { inline_keyboard: kb });
}

async function startAddMediaForRecord(db, token, chatId, userId, recId) {
  const rec = await getRowById(db, recId);
  if (!rec) {
    await tgSend(token, chatId, `❌ Không tìm thấy dự án <code>#${recId}</code>.`);
    return;
  }
  await kvSet(db, 'WAIT_' + userId, 'addmedia:' + rec.id);
  await kvDel(db, 'ADDMEDIA_' + userId);
  const cnt = countRecordMedia(rec);
  await tgSend(
    token,
    chatId,
    `📎 <b>BỔ SUNG ẢNH / CLIP CHO DỰ ÁN #${rec.id} — ${escapeHtml(rec.project_name)}</b>\n` +
      `• Hiện có: 📷 <b>${cnt.photos} ảnh</b> • 🎬 <b>${cnt.videos} clip</b>\n\n` +
      '👉 Hãy gửi thêm <b>Ảnh</b> hoặc <b>Clip (≤ 20 MB)</b> ngay vào khung chat này.\n' +
      '<i>Quy cách túi &amp; thùng vẫn giữ nguyên. Gõ /cancel để hủy.</i>'
  );
}

async function sendAddMediaPreview(db, token, chatId, amDraft) {
  const rec = await getRowById(db, amDraft.rec_id);
  const name = rec ? rec.project_name : '#' + amDraft.rec_id;
  const pCnt = (amDraft.photo_drive_ids || []).length;
  const vCnt = (amDraft.video_drive_ids || []).length;
  const hasRetests = Boolean(rec && rec.extra_meta && rec.extra_meta.retests.length > 0);
  const txt =
    `📎 <b>ĐANG BỔ SUNG MEDIA — #${amDraft.rec_id} ${escapeHtml(name)}</b>\n` +
    `• Đã nhận thêm: 📷 <b>${pCnt} ảnh</b> • 🎬 <b>${vCnt} clip</b>\n\n` +
    (hasRetests
      ? '👉 Dự án này có <b>Quy cách CŨ và Quy cách MỚI</b> — chọn nhóm cần gắn ảnh/clip bên dưới:'
      : '👉 Bạn có thể gửi tiếp ảnh/clip khác, hoặc bấm <b>✅ Lưu vào dự án</b> bên dưới:');
  const kb = hasRetests
    ? [
        [{ text: '🆕 Lưu vào Quy cách MỚI (Bổ sung)', callback_data: 'bt:addmedia_save:retest' }],
        [{ text: '📂 Lưu vào Quy cách CŨ (Ban đầu)', callback_data: 'bt:addmedia_save:initial' }],
        [{ text: '🗑️ Hủy', callback_data: 'bt:addmedia_cancel' }],
      ]
    : [
        [{ text: '✅ Lưu Ảnh / Clip vào dự án', callback_data: 'bt:addmedia_save:initial' }],
        [{ text: '🗑️ Hủy', callback_data: 'bt:addmedia_cancel' }],
      ];
  await tgSend(token, chatId, txt, { inline_keyboard: kb });
}

async function handleDeleteCommand(db, token, chatId, userId, argStr) {
  if (!(await requireAdminOrWarn(db, token, chatId, userId))) return;
  const clean = String(argStr || '').trim().replace(/^#/, '');
  if (clean && !isNaN(Number(clean))) {
    const rec = await getRowById(db, Number(clean));
    if (!rec) {
      await tgSend(token, chatId, `❌ Không tìm thấy dự án <code>#${clean}</code>.`);
      return;
    }
    await tgSend(
      token,
      chatId,
      `⚠️ <b>XÁC NHẬN XÓA DỰ ÁN #${rec.id}</b>\n• Dự án: <b>${escapeHtml(rec.project_name)}</b>\n• Ngày: <code>${escapeHtml(rec.test_date)}</code>`,
      {
        inline_keyboard: [
          [{ text: `🗑️ Xóa vĩnh viễn #${rec.id}`, callback_data: 'bt:del_ok:' + rec.id }],
          [{ text: '❌ Hủy bỏ', callback_data: 'bt:del_cancel' }],
        ],
      }
    );
    return;
  }
  const latest = (await readAllRows(db)).slice(0, 10);
  if (!latest.length) {
    await tgSend(token, chatId, 'Chưa có dự án nào để xóa.');
    return;
  }
  const kb = latest.map((r) => [{ text: `🗑️ #${r.id} — ${(r.project_name || '').slice(0, 28)}`, callback_data: 'bt:del_ask:' + r.id }]);
  await tgSend(token, chatId, '🗑️ <b>CHỌN DỰ ÁN CẦN XÓA (ADMIN):</b>', { inline_keyboard: kb });
}

async function handleCallbackQuery(db, cfg, cq) {
  const token = cfg.token;
  const userId = cq.from ? cq.from.id : 0;
  const chatId = cq.message.chat.id;
  const msgId = cq.message.message_id;
  const data = String(cq.data || '');

  await tgApi(token, 'answerCallbackQuery', { callback_query_id: cq.id });
  await kvSet(db, 'LAST_CHAT_ID', String(chatId));

  const draftKey = 'DRAFT_' + userId;
  const waitKey = 'WAIT_' + userId;

  if (data === 'menu:bosung_media') return await handleAddMediaCommand(db, token, chatId, userId, '');
  if (data.startsWith('bt:addmedia_pick:')) return await startAddMediaForRecord(db, token, chatId, userId, Number(data.split(':')[2]));
  if (data === 'bt:addmedia_cancel') {
    await kvDel(db, waitKey);
    await kvDel(db, 'ADDMEDIA_' + userId);
    return await tgEdit(token, chatId, msgId, '✅ Đã hủy bổ sung Ảnh / Clip.');
  }
  if (data === 'bt:addmedia_save' || data === 'bt:addmedia_save:initial' || data === 'bt:addmedia_save:retest') {
    const targetPhase = data === 'bt:addmedia_save:retest' ? 'retest' : data === 'bt:addmedia_save:initial' ? 'initial' : '';
    const amDraft = parseJsonSafe(await kvGet(db, 'ADDMEDIA_' + userId), null);
    if (!amDraft || !amDraft.rec_id) {
      return await tgEdit(token, chatId, msgId, '⚠️ Không tìm thấy danh sách Ảnh / Clip đang chờ. Gõ /bosung_media để chọn lại nhé.');
    }
    const pCnt = (amDraft.photo_drive_ids || []).length;
    const vCnt = (amDraft.video_drive_ids || []).length;
    if (!pCnt && !vCnt) {
      return await tgEdit(token, chatId, msgId, '⚠️ Bạn chưa gửi thêm ảnh hoặc clip nào (≤ 20 MB).');
    }
    const updated = await appendMediaOnly(db, amDraft.rec_id, amDraft.photo_drive_ids, amDraft.video_drive_ids, targetPhase);
    await kvDel(db, waitKey);
    await kvDel(db, 'ADDMEDIA_' + userId);
    if (!updated) return await tgEdit(token, chatId, msgId, `❌ Không tìm thấy dự án #${amDraft.rec_id}.`);
    const phaseNote =
      targetPhase === 'retest' ? '\n• Đã gắn thẻ: 🆕 <b>Quy cách MỚI (Bổ sung)</b>'
      : targetPhase === 'initial' ? '\n• Đã gắn thẻ: 📂 <b>Quy cách CŨ (Ban đầu)</b>'
      : '';
    return await tgEdit(
      token,
      chatId,
      msgId,
      `✅ <b>ĐÃ BỔ SUNG THÊM MEDIA CHO DỰ ÁN #${updated.id} — ${escapeHtml(updated.project_name)}</b>\n` +
        `• Đã thêm mới: 📷 <b>${pCnt} ảnh</b> • 🎬 <b>${vCnt} clip</b>${phaseNote}\n` +
        `👉 Xem ngay trên Web: ${cfg.webUrl}`
    );
  }

  if (data === 'menu:tao_moi') return await sendCreateProjectPrompt(db, token, chatId, userId);
  if (data === 'menu:bosung') return await handleRetestCommand(db, token, chatId, userId, '');
  if (data.startsWith('bt:retest_pick:')) return await startRetestForRecord(db, token, chatId, userId, Number(data.split(':')[2]));
  if (data === 'bt:retest_cancel') {
    await kvDel(db, waitKey);
    await kvDel(db, 'RETEST_' + userId);
    return await tgEdit(token, chatId, msgId, '✅ Đã hủy bổ sung dự án thử lại.');
  }
  if (data === 'bt:retest_back') {
    const rtDraft = parseJsonSafe(await kvGet(db, 'RETEST_' + userId), null);
    if (!rtDraft || !rtDraft.rec_id) {
      return await tgEdit(token, chatId, msgId, '⚠️ Không tìm thấy bản nháp bổ sung. Gõ /bosung để chọn lại nhé.');
    }
    await kvSet(db, waitKey, 'retest:' + rtDraft.rec_id);
    return await sendRetestPreview(db, token, chatId, rtDraft, msgId);
  }
  if (data === 'bt:retest_add_media') {
    const rtDraft = parseJsonSafe(await kvGet(db, 'RETEST_' + userId), null);
    if (!rtDraft || !rtDraft.rec_id) {
      return await tgEdit(token, chatId, msgId, '⚠️ Không tìm thấy bản nháp bổ sung. Gõ /bosung để chọn lại nhé.');
    }
    await kvSet(db, waitKey, 'retest:' + rtDraft.rec_id);
    return await tgEdit(token, chatId, msgId, '📷🎬 Hãy <b>gửi thêm ảnh hoặc clip (≤ 20 MB)</b> của lần thử lại ngay vào khung chat này!', {
      inline_keyboard: [[{ text: '⬅️ Quay lại bản xem trước', callback_data: 'bt:retest_back' }]],
    });
  }
  if (data === 'bt:retest_edit_menu') {
    const rtDraft = parseJsonSafe(await kvGet(db, 'RETEST_' + userId), null);
    if (!rtDraft || !rtDraft.rec_id) {
      return await tgEdit(token, chatId, msgId, '⚠️ Không tìm thấy bản nháp bổ sung. Gõ /bosung để chọn lại nhé.');
    }
    const rows = [];
    for (let i = 0; i < RETEST_EDIT_FIELDS.length; i += 2) {
      const r = [{ text: RETEST_EDIT_FIELDS[i][1], callback_data: 'bt:retest_edit:' + RETEST_EDIT_FIELDS[i][0] }];
      if (RETEST_EDIT_FIELDS[i + 1]) r.push({ text: RETEST_EDIT_FIELDS[i + 1][1], callback_data: 'bt:retest_edit:' + RETEST_EDIT_FIELDS[i + 1][0] });
      rows.push(r);
    }
    rows.push([{ text: '⬅️ Quay lại bản xem trước', callback_data: 'bt:retest_back' }]);
    return await tgEdit(token, chatId, msgId, '✏️ <b>CHỌN NỘI DUNG BỔ SUNG CẦN SỬA / CHỐT LẠI:</b>', { inline_keyboard: rows });
  }
  if (data.startsWith('bt:retest_edit:')) {
    const fKey = data.slice('bt:retest_edit:'.length);
    const rtDraft = parseJsonSafe(await kvGet(db, 'RETEST_' + userId), null);
    if (!rtDraft || !rtDraft.rec_id) {
      return await tgEdit(token, chatId, msgId, '⚠️ Không tìm thấy bản nháp bổ sung. Gõ /bosung để chọn lại nhé.');
    }
    const labelObj = RETEST_EDIT_FIELDS.find((it) => it[0] === fKey);
    const label = labelObj ? labelObj[1] : fKey;
    await kvSet(db, waitKey, 'retest_edit:' + fKey);
    return await tgEdit(
      token,
      chatId,
      msgId,
      `✏️ Nhập nội dung mới cho <b>${escapeHtml(label)}</b>\n• Hiện tại: <code>${escapeHtml(rtDraft[fKey] || 'Trống')}</code>\n<i>(Gõ <code>-</code> để xóa trắng mục này)</i>`,
      { inline_keyboard: [[{ text: '⬅️ Hủy sửa', callback_data: 'bt:retest_back' }]] }
    );
  }
  if (data === 'bt:retest_save:fit' || data === 'bt:retest_save:not_fit') {
    const newFit = data.split(':')[2];
    const rtDraft = parseJsonSafe(await kvGet(db, 'RETEST_' + userId), null);
    if (!rtDraft || !rtDraft.rec_id) {
      return await tgEdit(token, chatId, msgId, '⚠️ Không tìm thấy bản nháp bổ sung. Gõ /bosung để làm lại nhé.');
    }
    const updated = await applyRetest(db, rtDraft.rec_id, rtDraft, newFit);
    await kvDel(db, waitKey);
    await kvDel(db, 'RETEST_' + userId);
    if (!updated) return await tgEdit(token, chatId, msgId, `❌ Không tìm thấy dự án #${rtDraft.rec_id}.`);
    return await tgEdit(
      token,
      chatId,
      msgId,
      `✅ <b>ĐÃ LƯU BỔ SUNG THỬ LẠI CHO DỰ ÁN #${updated.id} — ${escapeHtml(updated.project_name)}</b>\n` +
        `• Ngày mới: <code>${escapeHtml(updated.test_date)}</code>\n` +
        `• Kết quả: ${fitLabel(updated.carton_fit)}\n` +
        `👉 Xem ngay trên Web: ${cfg.webUrl}`
    );
  }

  if (data === 'menu:web') {
    return await tgSend(token, chatId, `🌐 <b>WEB THÔNG TIN THỬ TÚI (24/7)</b>\n👉 <a href="${cfg.webUrl}">${cfg.webUrl}</a>`);
  }
  if (data === 'menu:ds_test') return await sendRecentList(db, token, chatId, '');
  if (data === 'menu:anh_test') return await sendPhotosOfRecord(db, token, chatId, '');
  if (data === 'menu:xoa') return await handleDeleteCommand(db, token, chatId, userId, '');
  if (data === 'bt:del_cancel') return await tgEdit(token, chatId, msgId, '✅ Đã hủy thao tác xóa.');
  if (data.startsWith('bt:del_ask:')) {
    if (!(await requireAdminOrWarn(db, token, chatId, userId))) return;
    const recId = Number(data.split(':')[2]);
    const rec = await getRowById(db, recId);
    if (!rec) return await tgSend(token, chatId, `❌ Không tìm thấy dự án #${recId}.`);
    return await tgSend(
      token,
      chatId,
      `⚠️ <b>XÁC NHẬN XÓA DỰ ÁN #${rec.id}</b>\n• Dự án: <b>${escapeHtml(rec.project_name)}</b>`,
      {
        inline_keyboard: [
          [{ text: `🗑️ Xóa vĩnh viễn #${rec.id}`, callback_data: 'bt:del_ok:' + rec.id }],
          [{ text: '❌ Hủy bỏ', callback_data: 'bt:del_cancel' }],
        ],
      }
    );
  }
  if (data.startsWith('bt:del_ok:')) {
    if (!(await requireAdminOrWarn(db, token, chatId, userId))) return;
    const recId = Number(data.split(':')[2]);
    await db.prepare('DELETE FROM projects WHERE id = ?').bind(recId).run();
    return await tgEdit(token, chatId, msgId, `✅ Đã xóa vĩnh viễn dự án <b>#${recId}</b> khỏi hệ thống.`);
  }
  if (data.startsWith('bt:view_photos:')) return await sendPhotosOfRecord(db, token, chatId, data.split(':')[2] || '');
  if (data === 'bt:dismiss_vid') {
    await kvDel(db, 'PENDING_VID_' + userId);
    return await tgEdit(token, chatId, msgId, 'Đã bỏ qua clip vừa gửi.');
  }
  if (data.startsWith('bt:attach_vid:')) {
    const recId = Number(data.split(':')[2]);
    const vidId = await kvGet(db, 'PENDING_VID_' + userId);
    await kvDel(db, 'PENDING_VID_' + userId);
    if (!vidId) return await tgEdit(token, chatId, msgId, '⚠️ Clip chờ gắn đã hết hạn, vui lòng gửi lại.');
    const updated = await appendMediaOnly(db, recId, [], [vidId], '');
    if (!updated) return await tgEdit(token, chatId, msgId, `❌ Không tìm thấy dự án #${recId}.`);
    return await tgEdit(token, chatId, msgId, `✅ Đã gắn clip vào dự án <b>#${updated.id} (${escapeHtml(updated.project_name)})</b>!`);
  }

  const draft = parseJsonSafe(await kvGet(db, draftKey), null);
  if (data === 'bt:cancel') {
    await kvDel(db, draftKey);
    await kvDel(db, waitKey);
    return await tgEdit(token, chatId, msgId, '❌ Đã hủy phiếu test đang nháp.');
  }
  if (!draft) {
    return await tgEdit(token, chatId, msgId, '⚠️ Phiếu nháp đã hết hạn hoặc đã lưu. Gửi ảnh + 5 dòng thông tin để tạo mới!');
  }

  if (data === 'bt:back') {
    await kvDel(db, waitKey);
    return await tgEdit(token, chatId, msgId, formatPreviewHtml(draft), buildPreviewKeyboard());
  }
  if (data === 'bt:add_photo') {
    await kvSet(db, waitKey, 'add_photo');
    return await tgEdit(token, chatId, msgId, '📷🎬 Hãy <b>gửi thêm ảnh hoặc clip đóng thùng</b> ngay vào khung chat này!', {
      inline_keyboard: [[{ text: '⬅️ Quay lại', callback_data: 'bt:back' }]],
    });
  }
  if (data === 'bt:edit_menu') {
    const rows = [];
    for (let i = 0; i < EDITABLE_FIELDS.length; i += 2) {
      const r = [{ text: EDITABLE_FIELDS[i][1], callback_data: 'bt:edit:' + EDITABLE_FIELDS[i][0] }];
      if (EDITABLE_FIELDS[i + 1]) r.push({ text: EDITABLE_FIELDS[i + 1][1], callback_data: 'bt:edit:' + EDITABLE_FIELDS[i + 1][0] });
      rows.push(r);
    }
    rows.push([{ text: '⬅️ Quay lại bản xem trước', callback_data: 'bt:back' }]);
    return await tgEdit(token, chatId, msgId, '✏️ <b>CHỌN MỤC CẦN SỬA:</b>', { inline_keyboard: rows });
  }
  if (data.startsWith('bt:edit:')) {
    const fKey = data.slice(8);
    await kvSet(db, waitKey, 'edit:' + fKey);
    return await tgEdit(
      token,
      chatId,
      msgId,
      `✏️ Nhập giá trị mới cho <b>${escapeHtml(fKey)}</b> (hiện tại: <code>${escapeHtml(draft[fKey] || 'Trống')}</code> — gõ <code>-</code> để xóa):`,
      { inline_keyboard: [[{ text: '⬅️ Hủy sửa', callback_data: 'bt:back' }]] }
    );
  }
  if (data.startsWith('bt:setfit:')) {
    const newFit = data.split(':')[2];
    draft.carton_fit = newFit;
    if (newFit === 'fit') draft.required_carton_size = '';
    await kvSet(db, draftKey, JSON.stringify(draft));
    if (newFit === 'not_fit' && !draft.required_carton_size) {
      await kvSet(db, waitKey, 'edit:required_carton_size');
      return await tgEdit(
        token,
        chatId,
        msgId,
        '❌ Đã đánh dấu <b>KHÔNG PHÙ HỢP</b>.\n👉 Nhập <b>Kích thước thùng mới đề xuất</b> (vd: <code>42 x 28 x 32 cm</code>):',
        { inline_keyboard: [[{ text: '⏭️ Để sau / Quay lại', callback_data: 'bt:back' }]] }
      );
    }
    return await tgEdit(token, chatId, msgId, formatPreviewHtml(draft), buildPreviewKeyboard());
  }
  if (data === 'bt:save') {
    const saved = await insertProject(db, draft);
    await kvDel(db, draftKey);
    await kvDel(db, waitKey);
    let txt =
      `✅ <b>ĐÃ LƯU PHIẾU TEST #${saved.id} LÊN CLOUDFLARE 24/7!</b>\n\n` +
      `📅 Ngày: <code>${escapeHtml(saved.test_date)}</code>\n` +
      `🏷️ Dự án: <b>${escapeHtml(saved.project_name)}</b>\n` +
      `🛍️ Túi: ${escapeHtml(saved.bag_type || '-')} • <code>${escapeHtml(saved.bag_size || '-')}</code>\n` +
      `⚖️ KL & SL: <code>${escapeHtml(saved.bag_weight || '-')}</code> • <code>${escapeHtml(saved.bags_per_carton || '-')}</code>\n` +
      `📦 Thùng: <code>${escapeHtml(saved.trial_carton_size || '-')}</code> — ${fitLabel(saved.carton_fit)}\n`;
    if (saved.required_carton_size) txt += `🆕 Thùng đề xuất: <code>${escapeHtml(saved.required_carton_size)}</code>\n`;
    txt += `🌐 <a href="${cfg.webUrl}">Mở Web Thông Tin Thử Túi</a>`;
    await tgEdit(token, chatId, msgId, txt, {
      inline_keyboard: [[{ text: `🗑️ Xóa phiếu #${saved.id} này (Admin)`, callback_data: 'bt:del_ask:' + saved.id }]],
    });
  }
}

async function handleTelegramUpdate(db, cfg, update) {
  const token = cfg.token;
  if (update.update_id) {
    const dupKey = 'DUP_' + update.update_id;
    if (await kvGet(db, dupKey)) return;
    await kvSet(db, dupKey, '1');
  }

  if (update.callback_query) {
    return await handleCallbackQuery(db, cfg, update.callback_query);
  }
  const msg = update.message;
  if (!msg) return;

  const userId = msg.from ? msg.from.id : 0;
  const chatId = msg.chat.id;
  await kvSet(db, 'LAST_CHAT_ID', String(chatId));

  const rawText = String(msg.text || '').trim();
  if (/^\/myid(@\w+)?$/i.test(rawText)) {
    const isAdm = await isAdminUser(db, userId);
    return await tgSend(
      token,
      chatId,
      `🆔 <b>THÔNG TIN TELEGRAM</b>\n• User ID: <code>${userId}</code>\n• Chat ID: <code>${chatId}</code>\n• Quyền: ${isAdm ? '👑 <b>Admin</b>' : '👤 Thành viên'}`
    );
  }
  if (/^\/claim_admin(@\w+)?$/i.test(rawText)) {
    const admins = await getAdminIds(db);
    if (admins.includes(Number(userId))) return await tgSend(token, chatId, '👑 Bạn đã là <b>Admin</b> rồi.');
    if (admins.length > 0) return await tgSend(token, chatId, '🔒 Hệ thống đã có Admin. Nhờ Admin gõ <code>/add_admin ' + userId + '</code> để cấp quyền.');
    await kvSet(db, 'ADMIN_IDS', JSON.stringify([Number(userId)]));
    return await tgSend(token, chatId, `👑 Đã kích hoạt quyền <b>Admin</b> cho bạn (ID: <code>${userId}</code>)!`);
  }
  const mAddAdm = rawText.match(/^\/add_admin(?:@\w+)?(?:\s+(\d+))?$/i);
  if (mAddAdm) {
    if (!(await requireAdminOrWarn(db, token, chatId, userId))) return;
    const tid = Number(mAddAdm[1] || 0);
    if (!tid) return await tgSend(token, chatId, 'Cú pháp: <code>/add_admin 123456789</code>');
    const admins = await getAdminIds(db);
    if (!admins.includes(tid)) admins.push(tid);
    await kvSet(db, 'ADMIN_IDS', JSON.stringify(admins));
    return await tgSend(token, chatId, `✅ Đã thêm Admin ID <code>${tid}</code>.`);
  }
  const mRemAdm = rawText.match(/^\/remove_admin(?:@\w+)?(?:\s+(\d+))?$/i);
  if (mRemAdm) {
    if (!(await requireAdminOrWarn(db, token, chatId, userId))) return;
    const tid = Number(mRemAdm[1] || 0);
    const admins = (await getAdminIds(db)).filter((id) => id !== tid);
    await kvSet(db, 'ADMIN_IDS', JSON.stringify(admins));
    return await tgSend(token, chatId, `✅ Đã gỡ quyền Admin ID <code>${tid}</code>.`);
  }
  if (/^\/admins(@\w+)?$/i.test(rawText)) {
    const admins = await getAdminIds(db);
    return await tgSend(token, chatId, '👑 <b>Danh sách Admin ID:</b> ' + (admins.length ? admins.map((i) => `<code>${i}</code>`).join(', ') : 'Chưa có (gõ /claim_admin)'));
  }
  if (/^\/setgroup(@\w+)?$/i.test(rawText)) {
    await kvSet(db, 'ALERT_CHAT_ID', String(chatId));
    return await tgSend(token, chatId, `✅ Đã đặt chat này (<code>${chatId}</code>) làm nơi nhận thông báo & clip.`);
  }
  if (/^\/start(@\w+)?(\s+.*)?$/i.test(rawText)) return await sendMenuMessage(token, chatId, msg.from && msg.from.first_name, true);
  if (/^\/menu(@\w+)?$/i.test(rawText)) return await sendMenuMessage(token, chatId, '', false);
  if (/^\/(tao_moi|test_tui)(@\w+)?$/i.test(rawText)) return await sendCreateProjectPrompt(db, token, chatId, userId);
  if (/^\/web(@\w+)?$/i.test(rawText)) return await tgSend(token, chatId, `🌐 <b>WEB THÔNG TIN THỬ TÚI (24/7)</b>\n👉 <a href="${cfg.webUrl}">${cfg.webUrl}</a>`);
  if (/^\/help(@\w+)?$/i.test(rawText)) {
    return await tgSend(
      token,
      chatId,
      '📖 <b>HƯỚNG DẪN NHANH</b>\n' +
        '• Gửi ảnh/clip (≤ 20 MB) kèm 5 dòng thông tin để lưu dự án mới.\n' +
        '• <code>/menu</code> — Mở bảng nút chọn nhanh\n' +
        '• <code>/bosung</code> — Bổ sung thông tin thử lại (quy cách mới)\n' +
        '• <code>/bosung_media</code> — Bổ sung thêm ảnh / clip vào dự án có sẵn\n' +
        '• <code>/ds_test</code> — Xem danh sách dự án\n' +
        '• <code>/anh_test</code> — Xem ảnh dự án\n' +
        '• <code>/xoa</code> — Xóa dự án (Admin)\n' +
        '• <code>/cancel</code> — Hủy thao tác đang nhập'
    );
  }
  if (/^\/cancel(@\w+)?$/i.test(rawText)) {
    await kvDel(db, 'DRAFT_' + userId);
    await kvDel(db, 'WAIT_' + userId);
    await kvDel(db, 'RETEST_' + userId);
    await kvDel(db, 'ADDMEDIA_' + userId);
    return await tgSend(token, chatId, '✅ Đã hủy thao tác đang nhập.');
  }
  const mXoa = rawText.match(/^\/(xoa|delete)(?:@\w+)?(?:\s+([\s\S]+))?$/i);
  if (mXoa) return await handleDeleteCommand(db, token, chatId, userId, mXoa[2] || '');
  const mBm = rawText.match(/^\/(?:bosung_media|bosung_clip|them_media)(?:@\w+)?(?:\s+([\s\S]+))?$/i);
  if (mBm) return await handleAddMediaCommand(db, token, chatId, userId, mBm[1] || '');
  const mBs = rawText.match(/^\/bosung(?:@\w+)?(?:\s+([\s\S]+))?$/i);
  if (mBs) return await handleRetestCommand(db, token, chatId, userId, mBs[1] || '');
  const mDs = rawText.match(/^\/ds_test(?:@\w+)?(?:\s+([\s\S]+))?$/i);
  if (mDs) return await sendRecentList(db, token, chatId, mDs[1] || '');
  const mAnh = rawText.match(/^\/anh_test(?:@\w+)?(?:\s+([\s\S]+))?$/i);
  if (mAnh) return await sendPhotosOfRecord(db, token, chatId, mAnh[1] || '');

  // Xử lý ảnh / clip / văn bản dự án
  const photoObj = msg.photo && msg.photo.length ? msg.photo[msg.photo.length - 1] : null;
  const videoObj = getVideoFromMsg(msg);
  const content = String(photoObj || videoObj ? msg.caption || '' : msg.text || '').trim();
  const mgId = msg.media_group_id ? String(msg.media_group_id) : '';

  let uploadedPhotoId = '';
  let uploadedVideoId = '';
  let videoWarn = '';

  if (photoObj) {
    uploadedPhotoId = 'tg:' + photoObj.file_id;
  } else if (videoObj) {
    const fsize = Number(videoObj.file_size || 0);
    const fdur = Number(videoObj.duration || 0);
    const mb = fsize > 0 ? (fsize / (1024 * 1024)).toFixed(1) : '';
    if (fsize > 20 * 1024 * 1024) {
      const recPreset = fsize > 32 * 1024 * 1024 ? '360p (hoặc tách thành 2 clip ngắn)' : '480p';
      const durTxt = fdur > 0 ? ` • dài ${fdur} giây` : '';
      videoWarn =
        `Clip vừa gửi nặng ${mb} MB${durTxt} — vượt giới hạn cứng 20 MB của Telegram Bot nên Web KHÔNG thể phát được (bot chưa lưu clip này).\n` +
        `👉 Gửi lại clip trên Telegram → bấm ⚙️ chỉnh xuống ${recPreset} (≤ 19 MB) là Web phát mượt 100%!`;
    } else {
      uploadedVideoId = 'tg:' + videoObj.file_id;
    }
  }

  const draftKey = 'DRAFT_' + userId;
  const waitKey = 'WAIT_' + userId;
  const mgKey = mgId ? `MG_${userId}_${mgId}` : '';

  const draft = parseJsonSafe(await kvGet(db, draftKey), null);
  const waiting = await kvGet(db, waitKey);

  // 1A. Chờ thêm ảnh/clip cho phiếu nháp
  if (waiting === 'add_photo' && draft && (uploadedPhotoId || uploadedVideoId || videoWarn)) {
    if (uploadedPhotoId) draft.photo_drive_ids.push(uploadedPhotoId);
    if (uploadedVideoId) draft.video_drive_ids.push(uploadedVideoId);
    if (videoWarn) draft.video_warning = videoWarn;
    await kvSet(db, draftKey, JSON.stringify(draft));
    await kvDel(db, waitKey);
    const sent = await tgSend(token, chatId, formatPreviewHtml(draft), buildPreviewKeyboard());
    if (sent && sent.result && sent.result.message_id) {
      draft.preview_chat_id = chatId;
      draft.preview_msg_id = sent.result.message_id;
      await kvSet(db, draftKey, JSON.stringify(draft));
    }
    return;
  }

  // 1B. Chờ sửa trường text
  if (waiting.startsWith('edit:') && draft && msg.text) {
    const fieldKey = waiting.slice(5);
    const val = rawText === '-' ? '' : rawText;
    draft[fieldKey] = val;
    if (fieldKey === 'required_carton_size' && val) draft.carton_fit = 'not_fit';
    await kvSet(db, draftKey, JSON.stringify(draft));
    await kvDel(db, waitKey);
    const sent = await tgSend(token, chatId, formatPreviewHtml(draft), buildPreviewKeyboard());
    if (sent && sent.result && sent.result.message_id) {
      draft.preview_chat_id = chatId;
      draft.preview_msg_id = sent.result.message_id;
      await kvSet(db, draftKey, JSON.stringify(draft));
    }
    return;
  }

  // 1C-edit. Chờ sửa 1 trường trong bản nháp bổ sung (/bosung -> ✏️ Chỉnh sửa nội dung)
  if (waiting.startsWith('retest_edit:') && msg.text) {
    const fieldKey = waiting.slice('retest_edit:'.length);
    const rtKey = 'RETEST_' + userId;
    const rtDraft = parseJsonSafe(await kvGet(db, rtKey), null);
    if (rtDraft && rtDraft.rec_id) {
      let val = rawText === '-' ? '' : rawText;
      if (fieldKey === 'test_date' && val) val = normalizeDate(val) || val;
      rtDraft[fieldKey] = val;
      await kvSet(db, rtKey, JSON.stringify(rtDraft));
      await kvSet(db, waitKey, 'retest:' + rtDraft.rec_id);
      return await sendRetestPreview(db, token, chatId, rtDraft);
    }
    await kvDel(db, waitKey);
    return await tgSend(token, chatId, '⚠️ Không tìm thấy bản nháp bổ sung. Gõ /bosung để chọn lại nhé.');
  }

  // 1C. Chờ bổ sung thử lại (/bosung)
  if (waiting.startsWith('retest:')) {
    const targetRecId = Number(waiting.slice(7));
    const rtKey = 'RETEST_' + userId;
    let rtDraft = parseJsonSafe(await kvGet(db, rtKey), null);
    if (!rtDraft || Number(rtDraft.rec_id) !== targetRecId) {
      rtDraft = {
        rec_id: targetRecId,
        test_date: todayYyyymmdd(),
        bag_type: '',
        bag_size: '',
        bag_weight: '',
        bags_per_carton: '',
        trial_carton_size: '',
        required_carton_size: '',
        notes: '',
        photo_drive_ids: [],
        video_drive_ids: [],
      };
    }
    if (uploadedPhotoId && !rtDraft.photo_drive_ids.includes(uploadedPhotoId)) rtDraft.photo_drive_ids.push(uploadedPhotoId);
    if (uploadedVideoId && !rtDraft.video_drive_ids.includes(uploadedVideoId)) rtDraft.video_drive_ids.push(uploadedVideoId);
    if (content) {
      const existingRec = await getRowById(db, targetRecId);
      const parsedRt = parseRetestInput(content, existingRec ? existingRec.project_name : '');
      ['test_date', 'bag_type', 'bag_size', 'bag_weight', 'bags_per_carton', 'trial_carton_size', 'required_carton_size', 'notes'].forEach((k) => {
        if (parsedRt[k]) rtDraft[k] = parsedRt[k];
      });
    }
    await kvSet(db, rtKey, JSON.stringify(rtDraft));
    if (videoWarn && !uploadedPhotoId && !uploadedVideoId) return await tgSend(token, chatId, '⚠️ ' + escapeHtml(videoWarn));
    if ((photoObj || videoObj) && mgKey && !content) return;
    return await sendRetestPreview(db, token, chatId, rtDraft);
  }

  // 1D. Chờ bổ sung ảnh/clip (/bosung_media)
  if (waiting.startsWith('addmedia:')) {
    const targetRecId = Number(waiting.slice(9));
    const amKey = 'ADDMEDIA_' + userId;
    let amDraft = parseJsonSafe(await kvGet(db, amKey), null);
    if (!amDraft || Number(amDraft.rec_id) !== targetRecId) {
      amDraft = { rec_id: targetRecId, photo_drive_ids: [], video_drive_ids: [] };
    }
    if (uploadedPhotoId && !amDraft.photo_drive_ids.includes(uploadedPhotoId)) amDraft.photo_drive_ids.push(uploadedPhotoId);
    if (uploadedVideoId && !amDraft.video_drive_ids.includes(uploadedVideoId)) amDraft.video_drive_ids.push(uploadedVideoId);
    await kvSet(db, amKey, JSON.stringify(amDraft));
    if (videoWarn && !uploadedPhotoId && !uploadedVideoId) return await tgSend(token, chatId, '⚠️ ' + escapeHtml(videoWarn));
    if ((photoObj || videoObj) && mgKey && !content) {
      const seenKey = `AM_MG_${userId}_${mgId}`;
      if (await kvGet(db, seenKey)) return;
      await kvSet(db, seenKey, '1');
    }
    return await sendAddMediaPreview(db, token, chatId, amDraft);
  }

  // 2A. Item ảnh/clip thuộc album không caption
  if ((photoObj || videoObj) && mgKey && !content) {
    if (draft && draft.media_group_id === mgId) {
      if (uploadedPhotoId && !draft.photo_drive_ids.includes(uploadedPhotoId)) draft.photo_drive_ids.push(uploadedPhotoId);
      if (uploadedVideoId && !draft.video_drive_ids.includes(uploadedVideoId)) draft.video_drive_ids.push(uploadedVideoId);
      if (videoWarn) draft.video_warning = videoWarn;
      await kvSet(db, draftKey, JSON.stringify(draft));
      if (draft.preview_chat_id && draft.preview_msg_id) {
        await tgEdit(token, draft.preview_chat_id, draft.preview_msg_id, formatPreviewHtml(draft), buildPreviewKeyboard());
      }
      return;
    }
    const early = parseJsonSafe(await kvGet(db, mgKey), { photos: [], videos: [], warn: '' });
    if (uploadedPhotoId) early.photos.push(uploadedPhotoId);
    if (uploadedVideoId) early.videos.push(uploadedVideoId);
    if (videoWarn) early.warn = videoWarn;
    await kvSet(db, mgKey, JSON.stringify(early));
    return;
  }

  // 2B. Video rời không caption
  if (videoObj && !shouldAutoParse(content)) {
    if (draft) {
      if (uploadedVideoId) draft.video_drive_ids.push(uploadedVideoId);
      if (videoWarn) draft.video_warning = videoWarn;
      await kvSet(db, draftKey, JSON.stringify(draft));
      if (draft.preview_chat_id && draft.preview_msg_id) {
        await tgEdit(token, draft.preview_chat_id, draft.preview_msg_id, formatPreviewHtml(draft), buildPreviewKeyboard());
      }
      return await tgSend(token, chatId, videoWarn ? '⚠️ ' + escapeHtml(videoWarn) : '🎬 Đã gắn clip đóng thùng vào phiếu nháp!');
    }
    if (videoWarn) return await tgSend(token, chatId, '⚠️ ' + escapeHtml(videoWarn));
    if (uploadedVideoId) {
      await kvSet(db, 'PENDING_VID_' + userId, uploadedVideoId);
      const all = await readAllRows(db);
      if (!all.length) return await tgSend(token, chatId, 'ℹ️ Chưa có dự án nào được lưu để gắn clip.');
      const latest = all[0];
      return await tgSend(
        token,
        chatId,
        `🎬 Bạn muốn gắn clip vừa gửi vào dự án mới nhất <b>#${latest.id} — ${escapeHtml(latest.project_name)}</b> không?`,
        {
          inline_keyboard: [
            [{ text: `🎬 Gắn vào #${latest.id} (${latest.project_name.slice(0, 22)})`, callback_data: 'bt:attach_vid:' + latest.id }],
            [{ text: '❌ Bỏ qua', callback_data: 'bt:dismiss_vid' }],
          ],
        }
      );
    }
    return;
  }

  // 3. Tin nhắn / caption dự án mới
  if (shouldAutoParse(content)) {
    const parsed = parseBagTestMessage(content);
    parsed.photo_drive_ids = [];
    parsed.video_drive_ids = [];
    parsed.video_warning = '';
    parsed.media_group_id = mgId;
    if (uploadedPhotoId) parsed.photo_drive_ids.push(uploadedPhotoId);
    if (uploadedVideoId) parsed.video_drive_ids.push(uploadedVideoId);
    if (videoWarn) parsed.video_warning = videoWarn;

    if (mgKey) {
      const early = parseJsonSafe(await kvGet(db, mgKey), null);
      if (early) {
        (early.photos || []).forEach((id) => { if (!parsed.photo_drive_ids.includes(id)) parsed.photo_drive_ids.push(id); });
        (early.videos || []).forEach((id) => { if (!parsed.video_drive_ids.includes(id)) parsed.video_drive_ids.push(id); });
        if (early.warn) parsed.video_warning = early.warn;
        await kvDel(db, mgKey);
      }
    }

    const sent = await tgSend(token, chatId, formatPreviewHtml(parsed), buildPreviewKeyboard());
    if (sent && sent.result && sent.result.message_id) {
      parsed.preview_chat_id = chatId;
      parsed.preview_msg_id = sent.result.message_id;
    }
    await kvSet(db, draftKey, JSON.stringify(parsed));
    await kvDel(db, waitKey);
  }
}

// ============================================================================
// 5. WEB API POST HANDLER
// ============================================================================

async function handleWebApiPost(db, cfg, payload) {
  const role = resolveWebRole(cfg, payload.key || '');
  if (!role) {
    return jsonResp({ error: 'Mật khẩu truy cập chưa đúng.', auth_required: true });
  }
  const action = String(payload.api_action || '');

  if (action === 'send_clip_to_tg') {
    const fileId = String(payload.file_id || '').trim().replace(/^tg:/, '');
    const recId = payload.rec_id ? Number(payload.rec_id) : 0;
    if (!fileId) return jsonResp({ error: 'Thiếu file_id clip Telegram.' });
    const admins = await getAdminIds(db);
    const targetChatId = (await kvGet(db, 'ALERT_CHAT_ID')) || (await kvGet(db, 'LAST_CHAT_ID')) || (admins.length ? String(admins[0]) : '');
    if (!targetChatId) return jsonResp({ error: 'Hãy nhắn /menu vào bot Telegram trước để nhận clip.' });
    const rec = recId ? await getRowById(db, recId) : null;
    const caption = rec ? `🎬 <b>Clip đóng thùng #${rec.id} — ${escapeHtml(rec.project_name)}</b>` : '🎬 <b>Clip đóng thùng</b>';
    let res = await tgApi(cfg.token, 'sendVideo', { chat_id: targetChatId, video: fileId, caption, parse_mode: 'HTML' });
    if (!res || !res.ok) res = await tgApi(cfg.token, 'sendDocument', { chat_id: targetChatId, document: fileId, caption, parse_mode: 'HTML' });
    if (!res || !res.ok) return jsonResp({ error: 'Telegram không gửi được clip: ' + String((res && res.description) || 'Lỗi') });
    return jsonResp({ ok: true, sent_to_chat: true });
  }

  if (role !== 'admin') {
    return jsonResp({ error: '🔒 Chỉ Admin mới có quyền chỉnh sửa!', admin_required: true });
  }

  if (action === 'create') {
    const d = payload.draft || {};
    const saved = await insertProject(db, {
      test_date: normalizeDate(String(d.test_date || '')) || todayYyyymmdd(),
      project_name: String(d.project_name || 'Dự án nhập từ Web').trim(),
      bag_type: String(d.bag_type || '').trim(),
      bag_size: String(d.bag_size || '').trim(),
      bag_weight: String(d.bag_weight || '').trim(),
      bags_per_carton: String(d.bags_per_carton || '').trim(),
      trial_carton_size: String(d.trial_carton_size || '').trim(),
      carton_fit: String(d.carton_fit || 'unknown').trim(),
      required_carton_size: String(d.required_carton_size || '').trim(),
      notes: String(d.notes || '').trim(),
      photo_drive_ids: [],
      video_drive_ids: [],
    });
    return jsonResp({ ok: true, item: formatRecordForWeb(saved, role) });
  }

  if (action === 'update') {
    const updated = await updateProject(db, Number(payload.id), payload.updates || {});
    if (!updated) return jsonResp({ error: 'Không tìm thấy phiếu #' + payload.id });
    return jsonResp({ ok: true, item: formatRecordForWeb(updated, role) });
  }

  if (action === 'toggle_media_visibility') {
    const obj = await getRowById(db, Number(payload.id));
    if (!obj) return jsonResp({ error: 'Không tìm thấy phiếu #' + payload.id });
    const mediaId = String(payload.media_id || '').trim();
    const hidden = Boolean(payload.hidden);
    const list = obj.extra_meta.hidden_media || [];
    const idx = list.indexOf(mediaId);
    if (hidden && idx === -1) list.push(mediaId);
    else if (!hidden && idx !== -1) list.splice(idx, 1);
    obj.extra_meta.hidden_media = list;
    const saved = await saveProjectObj(db, obj);
    return jsonResp({ ok: true, item: formatRecordForWeb(saved, role) });
  }

  if (action === 'toggle_project_visibility') {
    const obj = await getRowById(db, Number(payload.id));
    if (!obj) return jsonResp({ error: 'Không tìm thấy phiếu #' + payload.id });
    obj.extra_meta.hidden_project = Boolean(payload.hidden);
    const saved = await saveProjectObj(db, obj);
    return jsonResp({ ok: true, item: formatRecordForWeb(saved, role) });
  }

  if (action === 'set_media_phase') {
    const obj = await getRowById(db, Number(payload.id));
    if (!obj) return jsonResp({ error: 'Không tìm thấy phiếu #' + payload.id });
    const mediaId = String(payload.media_id || '').trim();
    obj.extra_meta.media_phase_overrides[mediaId] = payload.phase === 'retest' ? 'retest' : 'initial';
    const saved = await saveProjectObj(db, obj);
    return jsonResp({ ok: true, item: formatRecordForWeb(saved, role) });
  }

  if (action === 'set_media_rotation') {
    const obj = await getRowById(db, Number(payload.id));
    if (!obj) return jsonResp({ error: 'Không tìm thấy phiếu #' + payload.id });
    const mediaId = String(payload.media_id || '').trim();
    const rot = ((Number(payload.rotation || 0) % 360) + 360) % 360;
    if (rot === 0) delete obj.extra_meta.media_rotations[mediaId];
    else obj.extra_meta.media_rotations[mediaId] = rot;
    const saved = await saveProjectObj(db, obj);
    return jsonResp({ ok: true, item: formatRecordForWeb(saved, role) });
  }

  if (action === 'delete_media') {
    const obj = await getRowById(db, Number(payload.id));
    if (!obj) return jsonResp({ error: 'Không tìm thấy phiếu #' + payload.id });
    const target = String(payload.media_id || '').trim();
    SLOT_ORDER.forEach((s) => {
      obj.photo_slots[s] = (obj.photo_slots[s] || []).filter((id) => String(id) !== target);
    });
    obj.video_ids = (obj.video_ids || []).filter((id) => String(id) !== target);
    obj.extra_meta.hidden_media = (obj.extra_meta.hidden_media || []).filter((id) => String(id) !== target);
    delete obj.extra_meta.media_phase_overrides[target];
    delete obj.extra_meta.media_rotations[target];
    (obj.extra_meta.retests || []).forEach((rt) => {
      if (Array.isArray(rt.new_photos)) rt.new_photos = rt.new_photos.filter((id) => String(id) !== target);
      if (Array.isArray(rt.new_videos)) rt.new_videos = rt.new_videos.filter((id) => String(id) !== target);
    });
    const saved = await saveProjectObj(db, obj);
    return jsonResp({ ok: true, item: formatRecordForWeb(saved, role) });
  }

  if (action === 'delete') {
    const recId = Number(payload.id);
    const existing = await getRowById(db, recId);
    if (!existing) return jsonResp({ error: 'Không tìm thấy phiếu #' + recId });
    await db.prepare('DELETE FROM projects WHERE id = ?').bind(recId).run();
    return jsonResp({ ok: true, deleted: true, id: recId });
  }

  return jsonResp({ error: 'api_action không hỗ trợ: ' + action });
}

// ============================================================================
// 6. MAIN CLOUDFLARE PAGES FUNCTION ENTRYPOINT
// ============================================================================

export async function onRequest(context) {
  const { request, env } = context;

  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: corsHeaders() });
  }

  const cfg = getCfg(env);
  if (!env.DB) {
    return jsonResp(
      {
        ok: false,
        error: 'Chưa gắn Cloudflare D1 Database (binding tên: DB) trong Cloudflare Pages → Settings → Bindings!',
      },
      500
    );
  }

  try {
    await ensureSchema(env.DB);
  } catch (err) {
    return jsonResp({ ok: false, error: 'Lỗi khởi tạo D1: ' + (err && err.message ? err.message : String(err)) }, 500);
  }

  const url = new URL(request.url);

  if (request.method === 'GET') {
    const action = String(url.searchParams.get('action') || 'list').trim();

    if (action === 'health') {
      const cntRow = await env.DB.prepare('SELECT COUNT(*) AS cnt FROM projects').first();
      return jsonResp({
        status: 'ok',
        mode: 'cloudflare_d1_24_7',
        media_storage: 'telegram_direct',
        auth_required: Boolean(cfg.webPassword),
        admin_enabled: Boolean(cfg.adminPassword),
        total_projects: Number((cntRow && cntRow.cnt) || 0),
        has_bot_token: Boolean(cfg.token),
      });
    }

    if (action === 'setup_webhook') {
      const role = resolveWebRole(cfg, url.searchParams.get('key') || '');
      if (role !== 'admin') {
        return jsonResp({ ok: false, error: 'Cần truyền ?key=admin123 để kích hoạt Webhook.' }, 403);
      }
      if (!cfg.token) {
        return jsonResp({ ok: false, error: 'Chưa có biến TELEGRAM_BOT_TOKEN trong Cloudflare Pages.' }, 500);
      }
      const webhookUrl = `${url.origin}/api/cloud`;
      const whRes = await tgApi(cfg.token, 'setWebhook', {
        url: webhookUrl,
        allowed_updates: ['message', 'callback_query'],
        drop_pending_updates: true,
      });
      await tgApi(cfg.token, 'setMyCommands', { commands: BOT_COMMANDS_LIST });
      for (const sc of ['all_private_chats', 'all_group_chats', 'all_chat_administrators']) {
        await tgApi(cfg.token, 'setMyCommands', { commands: BOT_COMMANDS_LIST, scope: { type: sc } });
      }
      return jsonResp({
        ok: Boolean(whRes && whRes.ok),
        message: '✅ ĐÃ KẾT NỐI BOT TELEGRAM VÀO CLOUDFLARE D1 THÀNH CÔNG! (0% Google Drive)',
        webhook_url: webhookUrl,
        telegram_response: whRes,
      });
    }

    if (action === 'webhook_status') {
      const role = resolveWebRole(cfg, url.searchParams.get('key') || '');
      if (role !== 'admin') return jsonResp({ ok: false, error: 'Cần ?key=admin123' }, 403);
      const info = await tgApi(cfg.token, 'getWebhookInfo', {});
      return jsonResp({ ok: true, webhook: info });
    }

    const role = resolveWebRole(cfg, url.searchParams.get('key') || '');
    if (!role) {
      return jsonResp({ error: 'Cần mật khẩu truy cập Web Dashboard.', auth_required: true });
    }

    if (action === 'list') {
      const keyword = String(url.searchParams.get('q') || '').trim().toLowerCase();
      const fitFilter = String(url.searchParams.get('fit') || 'all').trim().toLowerCase();
      const payload = await buildListPayload(env.DB, keyword, fitFilter, role);
      return jsonResp(payload);
    }

    return jsonResp({ error: 'Action không hợp lệ: ' + action }, 400);
  }

  if (request.method === 'POST') {
    let body = {};
    try {
      const text = await request.text();
      body = text ? JSON.parse(text) : {};
    } catch (_) {
      return jsonResp({ ok: false, error: 'Body JSON không hợp lệ' }, 400);
    }

    if (body && body.api_action) {
      return await handleWebApiPost(env.DB, cfg, body);
    }

    if (body && (body.update_id || body.message || body.callback_query)) {
      try {
        await handleTelegramUpdate(env.DB, cfg, body);
      } catch (err) {
        console.error('handleTelegramUpdate error:', err);
      }
      return jsonResp({ ok: true });
    }

    return jsonResp({ ok: true });
  }

  return jsonResp({ error: 'Method not allowed' }, 405);
}

export {
  getCfg,
  resolveWebRole,
  ensureSchema,
  readAllRows,
  getRowById,
  insertProject,
  updateProject,
  applyRetest,
  formatRecordForWeb,
  buildListPayload,
  normalizeDim,
  normalizeDate,
  parseWeightAndQty,
  splitBagTypeAndSize,
  parseBagTestMessage,
  parseRetestInput,
};

