import { requireAdmin } from "./auth.js";

const ALLOWED_TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif", "video/mp4"];
const MAX_BYTES = 50 * 1024 * 1024; // 50 MB for now

// Public: stream a file out of R2 (supports video seeking via Range requests).
async function serveMedia(request, env, key) {
  // Passing the request headers lets R2 handle Range requests (video seeking).
  const object = await env.MEDIA.get(key, { range: request.headers });
  if (object === null) return new Response("Not found", { status: 404 });

  const headers = new Headers();
  object.writeHttpMetadata(headers);              // content-type etc.
  headers.set("etag", object.httpEtag);
  headers.set("accept-ranges", "bytes");
  // Keys are random and never reused, so files can be cached long-term.
  headers.set("cache-control", "public, max-age=31536000, immutable");

  let status = 200;
  if (object.range && request.headers.get("range")) {
    status = 206;
    const { offset = 0, length = object.size - offset } = object.range;
    headers.set("content-range", `bytes ${offset}-${offset + length - 1}/${object.size}`);
  }
  return new Response(object.body, { status, headers });
}

async function uploadMedia(request, env) {
  const form = await request.formData();
  const file = form.get("file");
  if (!(file instanceof File)) {
    return Response.json({ error: "No file" }, { status: 400 });
  }
  if (!ALLOWED_TYPES.includes(file.type)) {
    return Response.json({ error: "Unsupported file type" }, { status: 415 });
  }
  if (file.size > MAX_BYTES) {
    return Response.json({ error: "File too large" }, { status: 413 });
  }

  const key = `uploads/${crypto.randomUUID()}`;
  await env.MEDIA.put(key, file.stream(), {
    httpMetadata: { contentType: file.type },
  });
  return Response.json({ key, src: `/media/${key}` }, { status: 201 });
}

async function getContent(env) {
  const now = new Date().toISOString();

  const { results } = await env.DB.prepare(
    `SELECT id, kind, text, media_keys, start_at, end_at
     FROM items
     WHERE start_at <= ?1 AND end_at >= ?1
     ORDER BY sort_order, created_at`
  ).bind(now).all();

  const { results: settingRows } = await env.DB.prepare(
    "SELECT key, value FROM settings"
  ).all();
  const s = Object.fromEntries(settingRows.map(r => [r.key, r.value]));

  const items = [];
  const announcements = [];
  for (const r of results) {
    if (r.kind === "announcement") {
      announcements.push({ id: r.id, text: r.text, start: r.start_at, end: r.end_at });
      continue;
    }
    for (const key of JSON.parse(r.media_keys || "[]")) {
      items.push({
        id: r.id,
        type: r.kind === "video" ? "video" : "image",
        src: `/media/${key}`,
        start: r.start_at,
        end: r.end_at,
      });
    }
  }

  return {
    title: s.display_title,
    settings: {
      slideDurationSec: Number(s.slide_duration_sec),
      tickerSpeedPxPerSec: Number(s.ticker_speed_px_per_sec),
    },
    items,
    announcements,
  };
}

async function createItem(request, env, userEmail) {
  let b;
  try { b = await request.json(); }
  catch { return Response.json({ error: "Expected JSON" }, { status: 400 }); }

  const kinds = ["image", "video", "slideset", "announcement"];
  if (!kinds.includes(b.kind)) return Response.json({ error: "Bad kind" }, { status: 400 });

  const start = Date.parse(b.start_at), end = Date.parse(b.end_at);
  if (Number.isNaN(start) || Number.isNaN(end) || end <= start) {
    return Response.json({ error: "Invalid dates" }, { status: 400 });
  }

  let keys = [];
  if (b.kind === "announcement") {
    if (!b.text || b.text.length > 300) return Response.json({ error: "Bad text" }, { status: 400 });
  } else {
    keys = Array.isArray(b.media_keys) ? b.media_keys : [];
    if (!keys.length || keys.length > 50) return Response.json({ error: "Bad media" }, { status: 400 });
    for (const k of keys) {
      const head = k.startsWith("uploads/") ? await env.MEDIA.head(k) : null;
      if (!head) return Response.json({ error: "Unknown file" }, { status: 400 });
      const type = head.httpMetadata?.contentType || "";
      const expected = b.kind === "video" ? "video/" : "image/";
      if (!type.startsWith(expected)) {
        return Response.json({ error: "File doesn't match item type" }, { status: 400 });
      }
    }
  }

  const id = crypto.randomUUID();
  await env.DB.prepare(
    `INSERT INTO items (id, kind, label, text, media_keys, start_at, end_at, created_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).bind(id, b.kind, b.label ?? null, b.text ?? null, JSON.stringify(keys),
         new Date(start).toISOString(), new Date(end).toISOString(), userEmail).run();

  return Response.json({ id }, { status: 201 });
}
  

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    // Redirect the root path to the display page.
    if (url.pathname === "/") {
      return Response.redirect(new URL("/display/", url), 302);
    }

    // 1. Dynamic route: the kiosks poll this for what to show.
    if (url.pathname === "/content.json") {
      return Response.json(await getContent(env), { headers: { "Cache-Control": "no-store" } });
    }

    // Public: files for the kiosks.
    if (url.pathname.startsWith("/media/") && request.method === "GET") {
      return serveMedia(request, env, url.pathname.slice("/media/".length));
    }

    if (url.pathname.startsWith("/api/")) {
    const admin = await requireAdmin(request, env);
    if (!admin) return Response.json({ error: "Unauthorized" }, { status: 401 });

    if (url.pathname === "/api/media" && request.method === "POST") {
      return uploadMedia(request, env);
    }
    if (url.pathname === "/api/items" && request.method === "POST") {
      return createItem(request, env, admin.email); // email from the verified token
    }
    return Response.json({ error: "Not found" }, { status: 404 });
  }

    // 3. Anything else: serve the matching file from ./public.
    return env.ASSETS.fetch(request);
  },
};