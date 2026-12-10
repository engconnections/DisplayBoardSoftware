const SLIDE_MS = 8000;      // how long each image shows
    const REFRESH_MS = 60000;   // how often to re-check content.json
    let items = [];
    let index = 0;

    // Keep only entries whose date window includes "now".
    function active(list) {
      const now = Date.now();
      return (list || []).filter(x => Date.parse(x.start) <= now && now <= Date.parse(x.end));
    }

    async function refresh() {
      try {
        const res = await fetch("/content.json", { cache: "no-store" });
        const data = await res.json();
        document.getElementById("title").textContent = data.title;
        items = active(data.items);
        document.getElementById("tickerText").textContent =
          active(data.announcements).map(a => a.text).join("     •     ");
      } catch (err) {
        console.error("Could not refresh content", err); // keep showing what we have
      }
    }

    function next() {
      const stage = document.getElementById("stage");
      if (!items.length) { stage.textContent = ""; return setTimeout(next, SLIDE_MS); }
      const item = items[index++ % items.length];
      stage.textContent = "";
      if (item.type === "video") {
        const v = document.createElement("video");
        v.src = item.src; v.muted = true; v.autoplay = true; v.playsInline = true;
        v.onended = next; v.onerror = next;  // advance when the video ends
        stage.appendChild(v);
      } else {
        const img = document.createElement("img");
        img.src = item.src;
        stage.appendChild(img);
        setTimeout(next, SLIDE_MS);
      }
    }

    refresh().then(next);
    setInterval(refresh, REFRESH_MS);