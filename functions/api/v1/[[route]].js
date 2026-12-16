/**
 * ============================================================================
 * REST API v1 — CLOUDFLARE PAGES FUNCTION: /api/v1/*
 * ============================================================================
 * Chuẩn RESTful JSON API + OpenAPI 3.0 Docs để tích hợp với:
 *   Excel / Power BI / n8n / Zapier / Mobile App / ERP / Script tự động.
 *
 * Xác thực:
 *   - Header: Authorization: Bearer <mật_khẩu>
 *   - Hoặc query: ?key=<mật_khẩu>
 *   (Mật khẩu Người xem: 123456 — Chỉ đọc | Mật khẩu Admin: admin123 — Toàn quyền)
 *
 * Endpoints:
 *   GET    /api/v1/health          — Kiểm tra trạng thái máy chủ & D1
 *   GET    /api/v1/docs            — Tài liệu API (HTML đẹp trên trình duyệt / ?format=json cho OpenAPI 3.0)
 *   GET    /api/v1/stats           — Thống kê tổng quan
 *   GET    /api/v1/projects        — Danh sách dự án (?q=, ?fit=fit|not_fit, ?limit=, ?offset=)
 *   GET    /api/v1/projects/:id    — Chi tiết 1 dự án
 *   POST   /api/v1/projects        — [Admin] Tạo dự án mới
 *   PATCH  /api/v1/projects/:id    — [Admin] Cập nhật dự án
 *   DELETE /api/v1/projects/:id    — [Admin] Xóa dự án
 */

import {
  getCfg,
  resolveWebRole,
  ensureSchema,
  getRowById,
  insertProject,
  updateProject,
  formatRecordForWeb,
  buildListPayload,
  normalizeDate,
} from '../cloud.js';

function corsHeaders(extra = {}) {
  return Object.assign(
    {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, PATCH, PUT, DELETE, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization',
      'Cache-Control': 'no-store',
    },
    extra
  );
}

function jsonResp(obj, status = 200) {
  return new Response(JSON.stringify(obj, null, 2), {
    status,
    headers: corsHeaders({ 'Content-Type': 'application/json; charset=utf-8' }),
  });
}

function extractAuthKey(request, url) {
  const auth = String(request.headers.get('Authorization') || '').trim();
  if (/^Bearer\s+/i.test(auth)) {
    return auth.replace(/^Bearer\s+/i, '').trim();
  }
  return String(url.searchParams.get('key') || '').trim();
}

function buildOpenApiSpec(origin) {
  return {
    openapi: '3.0.3',
    info: {
      title: 'Thông Tin Thử Túi — REST API v1',
      version: '1.0.0',
      description: 'REST API chuẩn cho hệ thống quản lý thử túi bao bì & đóng thùng carton (Cloudflare Pages + D1).',
    },
    servers: [{ url: `${origin}/api/v1` }],
    components: {
      securitySchemes: {
        BearerAuth: { type: 'http', scheme: 'bearer' },
      },
    },
    security: [{ BearerAuth: [] }],
    paths: {
      '/health': {
        get: { summary: 'Kiểm tra trạng thái hệ thống', security: [], responses: { 200: { description: 'OK' } } },
      },
      '/stats': {
        get: { summary: 'Thống kê nhanh dự án (Tổng, Phù Hợp, Không Phù Hợp, Media)', responses: { 200: { description: 'OK' } } },
      },
      '/projects': {
        get: {
          summary: 'Lấy danh sách dự án',
          parameters: [
            { name: 'q', in: 'query', schema: { type: 'string' }, description: 'Từ khóa tìm kiếm' },
            { name: 'fit', in: 'query', schema: { type: 'string', enum: ['all', 'fit', 'not_fit', 'unknown'] } },
            { name: 'limit', in: 'query', schema: { type: 'integer', default: 100 } },
            { name: 'offset', in: 'query', schema: { type: 'integer', default: 0 } },
          ],
          responses: { 200: { description: 'Danh sách dự án' } },
        },
        post: {
          summary: '[Admin] Tạo dự án thử túi mới',
          responses: { 201: { description: 'Đã tạo dự án' }, 403: { description: 'Cần quyền Admin' } },
        },
      },
      '/projects/{id}': {
        get: { summary: 'Xem chi tiết 1 dự án theo ID', responses: { 200: { description: 'OK' }, 404: { description: 'Không tìm thấy' } } },
        patch: { summary: '[Admin] Cập nhật thông số dự án', responses: { 200: { description: 'OK' }, 403: { description: 'Cần quyền Admin' } } },
        delete: { summary: '[Admin] Xóa dự án theo ID', responses: { 200: { description: 'Đã xóa' }, 403: { description: 'Cần quyền Admin' } } },
      },
    },
  };
}

function renderDocsHtml(origin) {
  const base = `${origin}/api/v1`;
  return `<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>API Docs — Thông Tin Thử Túi v1</title>
  <style>
    * { box-sizing: border-box; font-family: system-ui, -apple-system, Segoe UI, Roboto, sans-serif; }
    body { margin: 0; padding: 28px 18px; background: #f3f6fb; color: #0f172a; }
    .wrap { max-width: 960px; margin: 0 auto; }
    .hero { background: linear-gradient(135deg, #0a192f, #0f294a, #0c3b4d); color: #fff; padding: 24px 28px; border-radius: 18px; margin-bottom: 20px; }
    .hero h1 { margin: 0 0 6px; font-size: 22px; }
    .hero p { margin: 0; font-size: 13px; color: #cbd5e1; }
    .card { background: #fff; border: 1px solid #dbe4f0; border-radius: 14px; padding: 16px 18px; margin-bottom: 12px; }
    .ep { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
    .m { font-size: 11px; font-weight: 800; padding: 4px 9px; border-radius: 7px; font-family: monospace; }
    .GET { background: #dbeafe; color: #1d4ed8; }
    .POST { background: #dcfce7; color: #15803d; }
    .PATCH { background: #fef3c7; color: #b45309; }
    .DELETE { background: #fee2e2; color: #b91c1c; }
    code { font-family: ui-monospace, Menlo, monospace; font-size: 13px; }
    pre { background: #0f172a; color: #e2e8f0; padding: 12px 14px; border-radius: 10px; overflow-x: auto; font-size: 12px; margin: 10px 0 0; }
    .desc { font-size: 13px; color: #475569; margin-top: 6px; }
    a { color: #38bdf8; }
  </style>
</head>
<body>
  <div class="wrap">
    <div class="hero">
      <h1>Thông Tin Thử Túi — REST API v1</h1>
      <p>Base URL: <code>${base}</code> • OpenAPI JSON: <a href="${base}/docs?format=json">${base}/docs?format=json</a></p>
    </div>

    <div class="card">
      <div class="ep"><span class="m GET">GET</span><code>/api/v1/health</code></div>
      <div class="desc">Kiểm tra trạng thái máy chủ Cloudflare D1 (không cần mật khẩu).</div>
    </div>

    <div class="card">
      <div class="ep"><span class="m GET">GET</span><code>/api/v1/stats</code></div>
      <div class="desc">Thống kê tổng số dự án, Phù Hợp, Không Phù Hợp, số ảnh/clip.</div>
      <pre>curl -H "Authorization: Bearer 123456" "${base}/stats"</pre>
    </div>

    <div class="card">
      <div class="ep"><span class="m GET">GET</span><code>/api/v1/projects?q=&amp;fit=all&amp;limit=50&amp;offset=0</code></div>
      <div class="desc">Lấy danh sách dự án theo bộ lọc tìm kiếm &amp; phân trang.</div>
      <pre>curl -H "Authorization: Bearer 123456" "${base}/projects?fit=not_fit"</pre>
    </div>

    <div class="card">
      <div class="ep"><span class="m GET">GET</span><code>/api/v1/projects/:id</code></div>
      <div class="desc">Lấy chi tiết đầy đủ 1 dự án theo ID.</div>
    </div>

    <div class="card">
      <div class="ep"><span class="m POST">POST</span><code>/api/v1/projects</code></div>
      <div class="desc">[Admin] Tạo dự án thử túi mới từ hệ thống bên ngoài (ERP / Excel / n8n).</div>
      <pre>curl -X POST "${base}/projects" \\
  -H "Authorization: Bearer admin123" \\
  -H "Content-Type: application/json" \\
  -d '{"project_name":"Mango IQF 20x20","bag_type":"doypack zipper","bag_size":"210x165+95","bag_weight":"226 gram","bags_per_carton":"8 túi / thùng","trial_carton_size":"29.5x18x12.5cm","carton_fit":"fit"}'</pre>
    </div>

    <div class="card">
      <div class="ep"><span class="m PATCH">PATCH</span><code>/api/v1/projects/:id</code></div>
      <div class="desc">[Admin] Cập nhật một hoặc nhiều trường quy cách của dự án.</div>
    </div>

    <div class="card">
      <div class="ep"><span class="m DELETE">DELETE</span><code>/api/v1/projects/:id</code></div>
      <div class="desc">[Admin] Xóa vĩnh viễn 1 dự án theo ID.</div>
    </div>
  </div>
</body>
</html>`;
}

export async function onRequest(context) {
  const { request, env, params } = context;

  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: corsHeaders() });
  }

  const url = new URL(request.url);
  const segments = Array.isArray(params && params.route)
    ? params.route.filter(Boolean)
    : String((params && params.route) || '')
        .split('/')
        .filter(Boolean);

  const resource = (segments[0] || '').toLowerCase();
  const idSeg = segments[1] || '';

  // Tài liệu API công khai: /api/v1/docs (hoặc /api/v1)
  if (!resource || resource === 'docs') {
    if (request.method !== 'GET') return jsonResp({ ok: false, error: 'Method not allowed' }, 405);
    const fmt = String(url.searchParams.get('format') || '').toLowerCase();
    const accept = String(request.headers.get('Accept') || '');
    if (fmt === 'json' || (!fmt && accept.includes('application/json') && !accept.includes('text/html'))) {
      return jsonResp(buildOpenApiSpec(url.origin), 200);
    }
    return new Response(renderDocsHtml(url.origin), {
      status: 200,
      headers: corsHeaders({ 'Content-Type': 'text/html; charset=utf-8' }),
    });
  }

  if (!env.DB) {
    return jsonResp({ ok: false, error: 'Thiếu Cloudflare D1 binding tên DB.' }, 500);
  }
  await ensureSchema(env.DB);
  const cfg = getCfg(env);

  // GET /api/v1/health (public)
  if (resource === 'health') {
    if (request.method !== 'GET') return jsonResp({ ok: false, error: 'Method not allowed' }, 405);
    const cntRow = await env.DB.prepare('SELECT COUNT(*) AS cnt FROM projects').first();
    return jsonResp({
      ok: true,
      api_version: 'v1',
      status: 'healthy',
      storage: 'cloudflare_d1',
      total_projects: Number((cntRow && cntRow.cnt) || 0),
    });
  }

  // Các endpoint dữ liệu đều yêu cầu xác thực
  const key = extractAuthKey(request, url);
  const role = resolveWebRole(cfg, key);
  if (!role) {
    return jsonResp({ ok: false, error: 'Unauthorized: Cần Authorization: Bearer <password> hoặc ?key=<password>.' }, 401);
  }

  // GET /api/v1/stats
  if (resource === 'stats') {
    if (request.method !== 'GET') return jsonResp({ ok: false, error: 'Method not allowed' }, 405);
    const payload = await buildListPayload(env.DB, '', 'all', role);
    return jsonResp({ ok: true, role, stats: payload.stats });
  }

  // /api/v1/projects & /api/v1/projects/:id
  if (resource === 'projects') {
    if (!idSeg) {
      if (request.method === 'GET') {
        const q = String(url.searchParams.get('q') || '').trim().toLowerCase();
        const fit = String(url.searchParams.get('fit') || 'all').trim().toLowerCase();
        const limit = Math.max(1, Math.min(500, Number(url.searchParams.get('limit') || 100)));
        const offset = Math.max(0, Number(url.searchParams.get('offset') || 0));
        const payload = await buildListPayload(env.DB, q, fit, role);
        const totalFiltered = payload.items.length;
        const pageItems = payload.items.slice(offset, offset + limit);
        return jsonResp({
          ok: true,
          role,
          meta: { total: totalFiltered, limit, offset, returned: pageItems.length },
          stats: payload.stats,
          data: pageItems,
        });
      }

      if (request.method === 'POST') {
        if (role !== 'admin') return jsonResp({ ok: false, error: 'Forbidden: Chỉ Admin mới được tạo dự án.' }, 403);
        let body = {};
        try {
          body = await request.json();
        } catch (_) {
          return jsonResp({ ok: false, error: 'Body JSON không hợp lệ.' }, 400);
        }
        const projectName = String(body.project_name || '').trim();
        if (!projectName) {
          return jsonResp({ ok: false, error: 'Thiếu trường bắt buộc: project_name.' }, 400);
        }
        const saved = await insertProject(env.DB, {
          test_date: normalizeDate(String(body.test_date || '')) || '',
          project_name: projectName,
          bag_type: String(body.bag_type || '').trim(),
          bag_size: String(body.bag_size || '').trim(),
          bag_weight: String(body.bag_weight || '').trim(),
          bags_per_carton: String(body.bags_per_carton || '').trim(),
          trial_carton_size: String(body.trial_carton_size || '').trim(),
          carton_fit: String(body.carton_fit || 'unknown').trim(),
          required_carton_size: String(body.required_carton_size || '').trim(),
          notes: String(body.notes || '').trim(),
          photo_drive_ids: [],
          video_drive_ids: [],
        });
        return jsonResp({ ok: true, data: formatRecordForWeb(saved, role) }, 201);
      }

      return jsonResp({ ok: false, error: 'Method not allowed' }, 405);
    }

    const recId = Number(idSeg);
    if (!recId || isNaN(recId)) {
      return jsonResp({ ok: false, error: 'ID dự án không hợp lệ.' }, 400);
    }

    if (request.method === 'GET') {
      const rec = await getRowById(env.DB, recId);
      if (!rec || (role !== 'admin' && rec.extra_meta && rec.extra_meta.hidden_project)) {
        return jsonResp({ ok: false, error: `Không tìm thấy dự án #${recId}.` }, 404);
      }
      return jsonResp({ ok: true, data: formatRecordForWeb(rec, role) });
    }

    if (request.method === 'PATCH' || request.method === 'PUT') {
      if (role !== 'admin') return jsonResp({ ok: false, error: 'Forbidden: Chỉ Admin mới được sửa dự án.' }, 403);
      let body = {};
      try {
        body = await request.json();
      } catch (_) {
        return jsonResp({ ok: false, error: 'Body JSON không hợp lệ.' }, 400);
      }
      const updated = await updateProject(env.DB, recId, body);
      if (!updated) return jsonResp({ ok: false, error: `Không tìm thấy dự án #${recId}.` }, 404);
      return jsonResp({ ok: true, data: formatRecordForWeb(updated, role) });
    }

    if (request.method === 'DELETE') {
      if (role !== 'admin') return jsonResp({ ok: false, error: 'Forbidden: Chỉ Admin mới được xóa dự án.' }, 403);
      const existing = await getRowById(env.DB, recId);
      if (!existing) return jsonResp({ ok: false, error: `Không tìm thấy dự án #${recId}.` }, 404);
      await env.DB.prepare('DELETE FROM projects WHERE id = ?').bind(recId).run();
      return jsonResp({ ok: true, deleted: true, id: recId });
    }

    return jsonResp({ ok: false, error: 'Method not allowed' }, 405);
  }

  return jsonResp({ ok: false, error: `Không tìm thấy endpoint /api/v1/${segments.join('/')}` }, 404);
}
