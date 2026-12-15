/**
 * Cloudflare Pages Function: /api/tg-media?file_id=<telegram_file_id>
 * Truyền trực tiếp ảnh & video clip (lên tới 20 MB — kể cả 720p/1080p) từ Telegram về trình duyệt
 * dạng binary stream mượt mà, 0% Google Drive, 0% nghẽn bộ nhớ Google Apps Script, 100% miễn phí.
 *
 * Cài đặt 1 lần duy nhất trên Cloudflare Pages:
 *   Settings → Variables and Secrets → Add:
 *   Variable name: TELEGRAM_BOT_TOKEN
 *   Value: <Token bot Telegram của bạn>
 */

function guessMime(path) {
  const p = String(path || "").toLowerCase();
  if (/\.png$/.test(p)) return "image/png";
  if (/\.webp$/.test(p)) return "image/webp";
  if (/\.gif$/.test(p)) return "image/gif";
  if (/\.(mp4|m4v|mov)$/.test(p)) return "video/mp4";
  if (/\.webm$/.test(p)) return "video/webm";
  return "image/jpeg";
}

export async function onRequestGet(context) {
  const { request, env } = context;
  const token = (env && env.TELEGRAM_BOT_TOKEN ? String(env.TELEGRAM_BOT_TOKEN) : "").trim();
  if (!token) {
    return new Response(
      JSON.stringify({ ok: false, unconfigured: true, error: "Chưa cài TELEGRAM_BOT_TOKEN trên Cloudflare Pages." }),
      { status: 503, headers: { "Content-Type": "application/json; charset=utf-8" } }
    );
  }

  const url = new URL(request.url);
  const fileId = (url.searchParams.get("file_id") || "").trim().replace(/^tg:/, "");
  if (!fileId) {
    return new Response(JSON.stringify({ ok: false, error: "Thiếu file_id" }), {
      status: 400,
      headers: { "Content-Type": "application/json; charset=utf-8" },
    });
  }

  try {
    const infoResp = await fetch(
      `https://api.telegram.org/bot${token}/getFile?file_id=${encodeURIComponent(fileId)}`
    );
    const info = await infoResp.json();
    if (!info || !info.ok || !info.result || !info.result.file_path) {
      const desc = (info && info.description) || "Không lấy được file từ Telegram";
      const isTooBig = /too big|20\s*mb/i.test(desc);
      return new Response(JSON.stringify({ ok: false, too_large: isTooBig, error: desc }), {
        status: isTooBig ? 413 : 404,
        headers: { "Content-Type": "application/json; charset=utf-8" },
      });
    }

    const filePath = info.result.file_path;
    const tgFileUrl = `https://api.telegram.org/file/bot${token}/${filePath}`;
    const rangeHeader = request.headers.get("Range");
    const fetchHeaders = {};
    if (rangeHeader) fetchHeaders["Range"] = rangeHeader;

    const mediaResp = await fetch(tgFileUrl, { headers: fetchHeaders });
    if (!mediaResp.ok && mediaResp.status !== 206) {
      return new Response(JSON.stringify({ ok: false, error: `Telegram HTTP ${mediaResp.status}` }), {
        status: 502,
        headers: { "Content-Type": "application/json; charset=utf-8" },
      });
    }

    const outHeaders = new Headers();
    outHeaders.set("Content-Type", guessMime(filePath));
    outHeaders.set("Cache-Control", "public, max-age=86400");
    outHeaders.set("Accept-Ranges", "bytes");
    if (url.searchParams.get("dl") === "1") {
      const fname = filePath.split("/").pop() || "clip.mp4";
      outHeaders.set("Content-Disposition", `attachment; filename="${fname}"`);
    }
    const cl = mediaResp.headers.get("Content-Length");
    if (cl) outHeaders.set("Content-Length", cl);
    const cr = mediaResp.headers.get("Content-Range");
    if (cr) outHeaders.set("Content-Range", cr);

    return new Response(mediaResp.body, {
      status: mediaResp.status,
      headers: outHeaders,
    });
  } catch (err) {
    return new Response(JSON.stringify({ ok: false, error: err.message || "Proxy error" }), {
      status: 500,
      headers: { "Content-Type": "application/json; charset=utf-8" },
    });
  }
}
