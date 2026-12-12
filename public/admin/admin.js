function clearInput(id) {
    document.getElementById(id).value = "";
}

window.clearInput = clearInput;

const form = document.querySelector("form");
const statusEl = document.getElementById("status");
const setStatus = (msg) => { statusEl.textContent = msg; };

form.addEventListener("submit", async (e) => {
  e.preventDefault();

  const images = [...document.getElementById("images").files];
  const videos = [...document.getElementById("videos").files];
  const announcement = document.getElementById("announcements").value.trim();
  const announcements = announcement ? announcement.split(/\r?\n/).map(a => a.trim()).filter(a => a) : [];
  const startLocal = document.getElementById("start-date").value;
  const endLocal = document.getElementById("end-date").value;

  if (!images.length && !videos.length && !announcement) {
    return setStatus("Add at least one image, video, or announcement.");
  }
  if (new Date(endLocal) <= new Date(startLocal)) {
    return setStatus("The end date must be after the start date.");
  }

  const button = form.querySelector('button[type="submit"]');
  button.disabled = true;
  const total = images.length + videos.length + (announcement ? 1 : 0);
  let done = 0;

  try {
    for (const file of images) {
      setStatus(`Saving ${++done} of ${total}...`);
      const key = await uploadFile(file);
      await createItem({ kind: "image", label: file.name, media_keys: [key], startLocal, endLocal });
    }
    for (const file of videos) {
      setStatus(`Saving ${++done} of ${total}...`);
      const key = await uploadFile(file);
      await createItem({ kind: "video", label: file.name, media_keys: [key], startLocal, endLocal });
    }
    if (announcement) {
      setStatus(`Saving ${++done} of ${total}...`);
      for (const text of announcements) {
        await createItem({ kind: "announcement", label: `${text.slice(0, 37)}...`, text, startLocal, endLocal });
      }
    }
    setStatus("Saved!");
    form.reset();
  } catch (err) {
    setStatus(`Error: ${err.message}. Anything listed before this point was saved.`);
  } finally {
    button.disabled = false;
  }
});


async function uploadFile(file) {
  const fd = new FormData();
  fd.append("file", file);
  const res = await fetch("/api/media", { method: "POST", body: fd });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Upload failed");
  return data.key;
}

async function createItem({ kind, label, text, startLocal, endLocal, media_keys = [] }) {
  const res = await fetch("/api/items", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      kind, label, text, media_keys,
      start_at: new Date(startLocal).toISOString(),   // local time -> UTC
      end_at: new Date(endLocal).toISOString(),
    }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Save failed");
  return data.id;
}