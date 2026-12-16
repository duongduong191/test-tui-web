import test from 'node:test';
import assert from 'node:assert/strict';
import {
  onRequest as cloudOnRequest,
  parseBagTestMessage,
  parseRetestInput,
  parseWeightAndQty,
  splitBagTypeAndSize,
  normalizeDate,
  resolveWebRole,
  getCfg,
  insertProject,
  updateProject,
  applyRetest,
  formatRecordForWeb,
} from '../functions/api/cloud.js';
import { onRequest as v1OnRequest } from '../functions/api/v1/[[route]].js';

/**
 * In-memory Cloudflare D1 Mock (giả lập đầy đủ prepare/bind/first/all/run/batch)
 * giúp chạy TDD siêu tốc (< 100ms) không cần kết nối mạng hay DB thật.
 */
function createMockD1() {
  let autoId = 1;
  const projects = [];
  const kv = new Map();

  function makeStmt(sql, params = []) {
    const q = sql.replace(/\s+/g, ' ').trim();
    return {
      bind(...args) {
        return makeStmt(sql, args);
      },
      async run() {
        if (/^CREATE TABLE/i.test(q)) return { success: true, meta: {} };
        if (/^INSERT INTO kv_store/i.test(q)) {
          kv.set(String(params[0]), String(params[1]));
          return { success: true, meta: {} };
        }
        if (/^DELETE FROM kv_store/i.test(q)) {
          kv.delete(String(params[0]));
          return { success: true, meta: {} };
        }
        if (/^INSERT INTO projects/i.test(q)) {
          const id = autoId++;
          projects.push({
            id,
            test_date: params[0],
            project_name: params[1],
            bag_type: params[2],
            bag_size: params[3],
            bag_weight: params[4],
            bags_per_carton: params[5],
            trial_carton_size: params[6],
            carton_fit: params[7],
            required_carton_size: params[8],
            notes: params[9],
            photo_slots_json: params[10],
            video_ids_json: params[11],
            drive_folder_url: params[12],
            created_at: params[13],
            extra_meta_json: params[14],
          });
          return { success: true, meta: { last_row_id: id } };
        }
        if (/^UPDATE projects SET/i.test(q)) {
          const targetId = Number(params[14]);
          const row = projects.find((r) => r.id === targetId);
          if (row) {
            row.test_date = params[0];
            row.project_name = params[1];
            row.bag_type = params[2];
            row.bag_size = params[3];
            row.bag_weight = params[4];
            row.bags_per_carton = params[5];
            row.trial_carton_size = params[6];
            row.carton_fit = params[7];
            row.required_carton_size = params[8];
            row.notes = params[9];
            row.photo_slots_json = params[10];
            row.video_ids_json = params[11];
            row.drive_folder_url = params[12];
            row.extra_meta_json = params[13];
          }
          return { success: true, meta: {} };
        }
        if (/^DELETE FROM projects WHERE id = \?/i.test(q)) {
          const idx = projects.findIndex((r) => r.id === Number(params[0]));
          if (idx !== -1) projects.splice(idx, 1);
          return { success: true, meta: {} };
        }
        throw new Error('MockD1 unhandled run SQL: ' + q);
      },
      async first() {
        if (/^SELECT COUNT\(\*\) AS cnt FROM projects/i.test(q)) {
          return { cnt: projects.length };
        }
        if (/^SELECT v FROM kv_store WHERE k = \?/i.test(q)) {
          return kv.has(String(params[0])) ? { v: kv.get(String(params[0])) } : null;
        }
        if (/^SELECT \* FROM projects WHERE id = \?/i.test(q)) {
          return projects.find((r) => r.id === Number(params[0])) || null;
        }
        return null;
      },
      async all() {
        if (/^SELECT \* FROM projects/i.test(q)) {
          const sorted = [...projects].sort((a, b) => {
            if (b.test_date !== a.test_date) return String(b.test_date).localeCompare(String(a.test_date));
            return b.id - a.id;
          });
          return { results: sorted };
        }
        return { results: [] };
      },
    };
  }

  return {
    prepare(sql) {
      return makeStmt(sql);
    },
    async batch(stmts) {
      const out = [];
      for (const s of stmts) out.push(await s.run());
      return out;
    },
  };
}

function makeEnv(db) {
  return {
    DB: db,
    TELEGRAM_BOT_TOKEN: 'TEST_TOKEN',
    WEB_PASSWORD: '123456',
    WEB_ADMIN_PASSWORD: 'admin123',
    WEB_URL: 'https://thongtintui.pages.dev',
  };
}

// ============================================================================
// 1. UNIT TESTS — TELEGRAM PARSERS
// ============================================================================

test('parseBagTestMessage đọc chuẩn form MBG (gram, SL/thùng, loại túi, size túi ngoặc, box & box dự tính)', () => {
  const sample = [
    '20261210',
    'MBG mango 20 x 20 mm',
    'doypack zipper (210 x 165 + 95) ( miệng túi 210 mm )',
    '226 gram x 8 túi / thùng',
    'box 28.5 x 19.1 x 17.5 cm',
    'box dự tính 29.5 x 18 x 12.5 cm',
  ].join('\n');

  const parsed = parseBagTestMessage(sample);
  assert.equal(parsed.test_date, '20261210');
  assert.equal(parsed.project_name, 'MBG mango 20 x 20 mm');
  assert.equal(parsed.bag_type, 'doypack zipper');
  assert.equal(parsed.bag_size, '(210 x 165 + 95) ( miệng túi 210 mm )');
  assert.equal(parsed.bag_weight, '226 gram');
  assert.equal(parsed.bags_per_carton, '8 túi / thùng');
  assert.equal(parsed.trial_carton_size, '28.5x19.1x17.5cm');
  assert.equal(parsed.required_carton_size, '29.5x18x12.5cm');
});

test('parseWeightAndQty & splitBagTypeAndSize hoạt động với cả kg và gram', () => {
  assert.deepEqual(parseWeightAndQty('2.27 kg x 2 túi / thùng'), {
    weight: '2.27 kg',
    qty: '2 túi / thùng',
  });
  assert.deepEqual(splitBagTypeAndSize('ép 2 biên bên (33.2 x 34.29 cm)'), {
    bag_type: 'ép 2 biên bên',
    bag_size: '(33.2 x 34.29 cm)',
  });
  assert.equal(normalizeDate('15/12/2026'), '20261215');
});

test('parseRetestInput bỏ qua dòng tên dự án lặp và tách đúng thông số 5 dòng', () => {
  const input = [
    '20261215',
    'MBG mango 20 x 20 mm',
    'doypack zipper (210 x 165 + 95) ( miệng túi 210 mm )',
    '226 gram x 8 túi / thùng',
    '29.5 x 18 x 12.5 cm (đóng vừa)',
  ].join('\n');

  const rt = parseRetestInput(input, 'MBG mango 20 x 20 mm');
  assert.equal(rt.test_date, '20261215');
  assert.equal(rt.bag_type, 'doypack zipper');
  assert.equal(rt.bag_weight, '226 gram');
  assert.equal(rt.trial_carton_size, '29.5x18x12.5cm');
});

// ============================================================================
// 2. UNIT TESTS — AUTH & DIFF BUSINESS LOGIC
// ============================================================================

test('resolveWebRole phân biệt đúng Viewer, Admin và sai mật khẩu', () => {
  const cfg = getCfg({ WEB_PASSWORD: '123456', WEB_ADMIN_PASSWORD: 'admin123' });
  assert.equal(resolveWebRole(cfg, 'admin123'), 'admin');
  assert.equal(resolveWebRole(cfg, '123456'), 'viewer');
  assert.equal(resolveWebRole(cfg, 'wrong'), '');
});

test('updateProject (sửa tay trên Web) KHÔNG tạo thẻ Cũ/Mới; applyRetest chỉ đánh dấu trường thực sự đổi', async () => {
  const db = createMockD1();
  const created = await insertProject(db, {
    test_date: '20261210',
    project_name: 'MBG mango 20 x 20 mm',
    bag_type: 'doypack zipper',
    bag_size: '(210 x 165 + 95) ( miệng túi 210 mm )',
    bag_weight: '226 gram',
    bags_per_carton: '8 túi / thùng',
    trial_carton_size: '28.5x19.1x17.5cm',
    carton_fit: 'not_fit',
  });

  // 1) Sửa tay trên Web → KHÔNG tạo retest
  const edited = await updateProject(db, created.id, { trial_carton_size: '28.5 x 19.1 x 17.5 cm' });
  assert.equal(edited.extra_meta.retests.length, 0);

  // 2) Bổ sung /bosung trên Telegram với các trường túi giữ nguyên, chỉ đổi size thùng
  const retested = await applyRetest(
    db,
    created.id,
    {
      test_date: '20261215',
      bag_type: 'doypack zipper',
      bag_size: '(210 x 165 + 95) ( miệng túi 210 mm )',
      bag_weight: '226gram',
      bags_per_carton: '8 túi/thùng',
      trial_carton_size: '29.5x18x12.5cm',
    },
    'fit'
  );
  assert.equal(retested.extra_meta.retests.length, 1);
  const fields = retested.extra_meta.retests[0].updated_fields;
  assert.ok(fields.includes('trial_carton_size'), 'Size thùng thay đổi phải được ghi nhận');
  assert.ok(!fields.includes('bag_type'), 'Loại túi không đổi không được đánh dấu Mới');
  assert.ok(!fields.includes('bag_size'), 'Size túi không đổi không được đánh dấu Mới');
  assert.ok(!fields.includes('bag_weight'), 'Khối lượng không đổi không được đánh dấu Mới');
  assert.ok(!fields.includes('bags_per_carton'), 'SL/thùng không đổi không được đánh dấu Mới');

  const webRec = formatRecordForWeb(retested, 'viewer');
  assert.equal(webRec.carton_fit, 'fit');
  assert.equal(webRec.retests.length, 1);
});

// ============================================================================
// 3. INTEGRATION TESTS — /api/cloud & REST API v1 (/api/v1/*)
// ============================================================================

test('REST API v1: health, docs (OpenAPI), auth 401/403, CRUD projects & stats', async () => {
  const db = createMockD1();
  const env = makeEnv(db);

  // 1) GET /api/v1/health (public)
  let resp = await v1OnRequest({
    request: new Request('https://thongtintui.pages.dev/api/v1/health'),
    env,
    params: { route: ['health'] },
  });
  assert.equal(resp.status, 200);
  let body = await resp.json();
  assert.equal(body.ok, true);
  assert.equal(body.api_version, 'v1');

  // 2) GET /api/v1/docs?format=json (OpenAPI 3.0)
  resp = await v1OnRequest({
    request: new Request('https://thongtintui.pages.dev/api/v1/docs?format=json'),
    env,
    params: { route: ['docs'] },
  });
  assert.equal(resp.status, 200);
  body = await resp.json();
  assert.equal(body.openapi, '3.0.3');

  // 3) Không có token → 401
  resp = await v1OnRequest({
    request: new Request('https://thongtintui.pages.dev/api/v1/projects'),
    env,
    params: { route: ['projects'] },
  });
  assert.equal(resp.status, 401);

  // 4) Viewer cố POST → 403 Forbidden
  resp = await v1OnRequest({
    request: new Request('https://thongtintui.pages.dev/api/v1/projects', {
      method: 'POST',
      headers: { Authorization: 'Bearer 123456', 'Content-Type': 'application/json' },
      body: JSON.stringify({ project_name: 'Test Viewer' }),
    }),
    env,
    params: { route: ['projects'] },
  });
  assert.equal(resp.status, 403);

  // 5) Admin POST tạo dự án → 201 Created
  resp = await v1OnRequest({
    request: new Request('https://thongtintui.pages.dev/api/v1/projects', {
      method: 'POST',
      headers: { Authorization: 'Bearer admin123', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        test_date: '20261216',
        project_name: 'ALASKO mango CHUNK 25 mm',
        bag_type: 'ép 2 biên bên',
        bag_size: '33.2 x 34.29cm',
        bag_weight: '2.27kg',
        bags_per_carton: '2 túi/thùng',
        trial_carton_size: '28 x 25.4 x 15.2cm',
        carton_fit: 'fit',
      }),
    }),
    env,
    params: { route: ['projects'] },
  });
  assert.equal(resp.status, 201);
  const created = (await resp.json()).data;
  assert.equal(created.project_name, 'ALASKO mango CHUNK 25 mm');

  // 6) GET /api/v1/projects/:id
  resp = await v1OnRequest({
    request: new Request(`https://thongtintui.pages.dev/api/v1/projects/${created.id}`, {
      headers: { Authorization: 'Bearer 123456' },
    }),
    env,
    params: { route: ['projects', String(created.id)] },
  });
  assert.equal(resp.status, 200);
  assert.equal((await resp.json()).data.id, created.id);

  // 7) PATCH /api/v1/projects/:id (Admin)
  resp = await v1OnRequest({
    request: new Request(`https://thongtintui.pages.dev/api/v1/projects/${created.id}`, {
      method: 'PATCH',
      headers: { Authorization: 'Bearer admin123', 'Content-Type': 'application/json' },
      body: JSON.stringify({ notes: 'Đã kiểm tra đóng thùng chuẩn' }),
    }),
    env,
    params: { route: ['projects', String(created.id)] },
  });
  assert.equal(resp.status, 200);
  assert.equal((await resp.json()).data.notes, 'Đã kiểm tra đóng thùng chuẩn');

  // 8) GET /api/v1/stats
  resp = await v1OnRequest({
    request: new Request('https://thongtintui.pages.dev/api/v1/stats', {
      headers: { Authorization: 'Bearer 123456' },
    }),
    env,
    params: { route: ['stats'] },
  });
  assert.equal(resp.status, 200);
  const stats = (await resp.json()).stats;
  assert.equal(stats.total, 1);
  assert.equal(stats.fit, 1);

  // 9) DELETE /api/v1/projects/:id (Admin)
  resp = await v1OnRequest({
    request: new Request(`https://thongtintui.pages.dev/api/v1/projects/${created.id}`, {
      method: 'DELETE',
      headers: { Authorization: 'Bearer admin123' },
    }),
    env,
    params: { route: ['projects', String(created.id)] },
  });
  assert.equal(resp.status, 200);
  assert.equal((await resp.json()).deleted, true);

  // 10) GET lại dự án đã xóa → 404
  resp = await v1OnRequest({
    request: new Request(`https://thongtintui.pages.dev/api/v1/projects/${created.id}`, {
      headers: { Authorization: 'Bearer admin123' },
    }),
    env,
    params: { route: ['projects', String(created.id)] },
  });
  assert.equal(resp.status, 404);
});

test('/api/cloud: ẩn dự án khỏi Người xem nhưng Admin vẫn thấy', async () => {
  const db = createMockD1();
  const env = makeEnv(db);

  // Tạo dự án qua /api/cloud
  let resp = await cloudOnRequest({
    request: new Request('https://thongtintui.pages.dev/api/cloud', {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain' },
      body: JSON.stringify({
        key: 'admin123',
        api_action: 'create',
        draft: { project_name: 'Hidden Test Project', carton_fit: 'fit' },
      }),
    }),
    env,
  });
  const item = (await resp.json()).item;

  // Ẩn dự án
  await cloudOnRequest({
    request: new Request('https://thongtintui.pages.dev/api/cloud', {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain' },
      body: JSON.stringify({
        key: 'admin123',
        api_action: 'toggle_project_visibility',
        id: item.id,
        hidden: true,
      }),
    }),
    env,
  });

  // Viewer không thấy dự án ẩn
  resp = await cloudOnRequest({
    request: new Request('https://thongtintui.pages.dev/api/cloud?action=list&key=123456'),
    env,
  });
  assert.equal((await resp.json()).items.length, 0);

  // Admin vẫn thấy dự án ẩn
  resp = await cloudOnRequest({
    request: new Request('https://thongtintui.pages.dev/api/cloud?action=list&key=admin123'),
    env,
  });
  assert.equal((await resp.json()).items.length, 1);
});
