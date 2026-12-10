// Sample data. Later this will be read from KV/D1, with files stored in R2.
const SAMPLE_CONTENT = {
  title: "Engineering Connections Display Board",
  items: [
    {
      id: "welcome",
      type: "image",
      src: "/flyer-sample.svg",
      start: "2026-01-01T00:00:00Z",
      end: "2027-12-31T23:59:59Z",
    },
    {
      // Already expired, so the display page should skip it.
      id: "old-event",
      type: "image",
      src: "/flyer-sample.svg",
      start: "2026-01-01T00:00:00Z",
      end: "2026-01-31T23:59:59Z",
    },
    {
      id: "flyer2",
      type: "image",
      src: "/flyer2.png",
      start: "2026-01-01T00:00:00Z",
      end: "2027-12-31T23:59:59Z",
    }
  ],
  announcements: [
    {
      id: "a1",
      text: "Welcome to the residence hall! Front desk is open 24/7.",
      start: "2026-01-01T00:00:00Z",
      end: "2027-12-31T23:59:59Z",
    },
    {
      id: "a2",
      text: "Study break with free snacks, Thursday at 8 PM in the lounge.",
      start: "2026-01-01T00:00:00Z",
      end: "2027-12-31T23:59:59Z",
    },
  ],
};

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    // Redirect the root path to the display page.
    if (url.pathname === "/") {
      return Response.redirect(new URL("/display/", url), 302);
    }

    // 1. Dynamic route: the kiosks poll this for what to show.
    if (url.pathname === "/content.json") {
      return Response.json(SAMPLE_CONTENT, {
        headers: { "Cache-Control": "no-store" },
      });
    }

    // 2. Future admin API lives under /api/. Nothing here yet.
    if (url.pathname.startsWith("/api/")) {
      return Response.json({ error: "Not found" }, { status: 404 });
    }

    // 3. Anything else: serve the matching file from ./public.
    return env.ASSETS.fetch(request);
  },
};