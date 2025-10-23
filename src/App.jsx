import React, { useEffect, useRef, useState } from "react";

/**
 * Facebook Headline Image Generator (1080x1350 by default)
 * - Paste a blog URL → auto-pull title & image via OpenGraph/Twitter/LD-JSON (when allowed by CORS)
 * - Override headline/subhead, upload or paste background & logo
 * - Export a crisp 1080×1350 PNG with white text and a small logo in the top-left
 */

const CANVAS_W = 1080;
const CANVAS_H = 1350;

// ===== Utilities =====
function wrapText(ctx, text, maxWidth) {
  const words = String(text || "").split(/\s+/).filter(Boolean);
  const lines = [];
  let line = "";
  for (let n = 0; n < words.length; n++) {
    const testLine = line ? line + " " + words[n] : words[n];
    if (ctx.measureText(testLine).width > maxWidth && n > 0) {
      lines.push(line);
      line = words[n];
    } else {
      line = testLine;
    }
  }
  if (line) lines.push(line);
  return lines;
}

async function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous"; // best-effort for CORS-friendly hosts
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

// Try several metadata sources and a JSON-LD fallback.
async function fetchOpenGraph(url) {
  try {
    const proxied = `https://r.jina.ai/http/${url.replace(/^https?:\/\//, "")}`;
    const res = await fetch(proxied);
    const html = await res.text();

    const pick = (re) => html.match(re)?.[1] || "";

    const titleMeta =
      pick(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["'][^>]*>/i) ||
      pick(/<meta[^>]+name=["']twitter:title["'][^>]+content=["']([^"']+)["'][^>]*>/i) ||
      pick(/<meta[^>]+name=["']title["'][^>]+content=["']([^"']+)["'][^>]*>/i) ||
      pick(/<title[^>]*>([^<]+)<\/title>/i);

    const imageMeta =
      pick(/<meta[^>]+property=["']og:image:secure_url["'][^>]+content=["']([^"']+)["'][^>]*>/i) ||
      pick(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["'][^>]*>/i) ||
      pick(/<meta[^>]+name=["']twitter:image["'][^>]+content=["']([^"']+)["'][^>]*>/i);

    // JSON-LD Article fallback
    let ldTitle = ""; let ldImage = "";
    const ldBlocks = [...html.matchAll(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)];
    for (const m of ldBlocks) {
      try {
        const json = JSON.parse(m[1]);
        const arr = Array.isArray(json) ? json : [json];
        for (const el of arr) {
          const t = String(el["@type"] || "");
          if (t.includes("Article") || t.includes("NewsArticle")) {
            if (el.headline && !ldTitle) ldTitle = el.headline;
            const img = el.image?.url || (Array.isArray(el.image) ? el.image[0] : el.image);
            if (img && !ldImage) ldImage = img;
          }
        }
      } catch {/* ignore parse errors */}
    }

    // Last-resort: first <img>
    const firstImg = imageMeta || pick(/<img[^>]+src=["']([^"']+)["'][^>]*>/i);

    return { title: titleMeta || ldTitle || "", image: imageMeta || ldImage || firstImg || "" };
  } catch (e) {
    console.warn("OG fetch failed:", e);
    return { title: "", image: "" };
  }
}

// ===== Component =====
export default function App() {
  const canvasRef = useRef(null);

  // Form/UI state
  const [articleUrl, setArticleUrl] = useState("");
  const [headline, setHeadline] = useState("");
  const [subhead, setSubhead] = useState("");
  const [bgUrl, setBgUrl] = useState("");
  const [logoUrl, setLogoUrl] = useState("");
  const [padding, setPadding] = useState(56);
  const [headlineSize, setHeadlineSize] = useState(72);
  const [subheadSize, setSubheadSize] = useState(36);
  const [bottomBand, setBottomBand] = useState(true);
  const [autoPull, setAutoPull] = useState(true);

  // Loaded images
  const [bgImg, setBgImg] = useState(null);
  const [logoImg, setLogoImg] = useState(null);

  // Load background image
  useEffect(() => {
    let alive = true;
    if (bgUrl) {
      loadImage(bgUrl)
        .then(img => alive && setBgImg(img))
        .catch(() => alive && setBgImg(null));
    } else {
      setBgImg(null);
    }
    return () => { alive = false; };
  }, [bgUrl]);

  // Load logo image
  useEffect(() => {
    let alive = true;
    if (logoUrl) {
      loadImage(logoUrl)
        .then(img => alive && setLogoImg(img))
        .catch(() => alive && setLogoImg(null));
    } else {
      setLogoImg(null);
    }
    return () => { alive = false; };
  }, [logoUrl]);

  // Draw canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");

    // Background fill
    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

    // Background image (cover)
    if (bgImg) {
      const imgRatio = bgImg.width / bgImg.height;
      const canvasRatio = CANVAS_W / CANVAS_H;
      let dw = CANVAS_W, dh = CANVAS_H, dx = 0, dy = 0;
      if (imgRatio > canvasRatio) {
        dh = CANVAS_H; dw = dh * imgRatio; dx = (CANVAS_W - dw) / 2;
      } else {
        dw = CANVAS_W; dh = dw / imgRatio; dy = (CANVAS_H - dh) / 2;
      }
      ctx.drawImage(bgImg, dx, dy, dw, dh);
    }

    // Contrast band
    if (bottomBand) {
      const bandH = Math.max(260, CANVAS_H * 0.28);
      const grad = ctx.createLinearGradient(0, CANVAS_H - bandH, 0, CANVAS_H);
      grad.addColorStop(0, "rgba(0,0,0,0)");
      grad.addColorStop(1, "rgba(0,0,0,0.65)");
      ctx.fillStyle = grad;
      ctx.fillRect(0, CANVAS_H - bandH, CANVAS_W, bandH);
    }

    // Text
    ctx.textBaseline = "top";
    ctx.fillStyle = "#fff";
    ctx.shadowColor = "rgba(0,0,0,0.6)";
    ctx.shadowBlur = 8;

    const contentLeft = padding;
    const maxTextWidth = CANVAS_W - padding * 2;

    if (headline) {
      ctx.font = `bold ${headlineSize}px Inter, ui-sans-serif, system-ui, -apple-system, Segoe UI, Roboto, Helvetica, Arial`;
      const headLines = wrapText(ctx, headline.trim(), maxTextWidth);
      let y = CANVAS_H - padding - (subhead ? wrapText(ctx, subhead, maxTextWidth).length * subheadSize * 1.4 : 0) - headLines.length * headlineSize * 1.1;
      y = Math.max(padding, y);
      headLines.forEach((ln, i) => ctx.fillText(ln, contentLeft, y + i * headlineSize * 1.1));
    }

    if (subhead) {
      ctx.font = `600 ${subheadSize}px Inter, ui-sans-serif, system-ui, -apple-system, Segoe UI, Roboto, Helvetica, Arial`;
      const subLines = wrapText(ctx, subhead.trim(), maxTextWidth);
      let y = CANVAS_H - padding - subLines.length * subheadSize * 1.1;
      if (headline) {
        y -= wrapText(ctx, headline, maxTextWidth).length * headlineSize * 1.1 + 8;
      }
      subLines.forEach((ln, i) => ctx.fillText(ln, contentLeft, y + i * subheadSize * 1.1));
    }

    // Logo top-left
    if (logoImg) {
      const targetH = 88;
      const scale = targetH / logoImg.height;
      const w = logoImg.width * scale;
      ctx.shadowBlur = 0;
      ctx.drawImage(logoImg, padding, padding, w, targetH);
    }
  }, [bgImg, logoImg, headline, subhead, padding, headlineSize, subheadSize, bottomBand]);

  // Download
  const downloadPng = () => {
    const url = canvasRef.current?.toDataURL("image/png");
    if (!url) return;
    const a = document.createElement("a");
    a.href = url;
    a.download = "facebook-headline-1080x1350.png";
    a.click();
  };

  // Fetch OG
  const tryFetchOG = async () => {
    const u = articleUrl.trim();
    if (!u) return;
    const og = await fetchOpenGraph(u);
    if (og.title && !headline) setHeadline(og.title);
    if (og.image && !bgUrl) setBgUrl(og.image);
  };

  // Auto-pull when URL changes (debounced)
  useEffect(() => {
    if (!autoPull) return;
    const u = articleUrl.trim();
    if (!/^https?:\/\//i.test(u)) return;
    const t = setTimeout(() => { tryFetchOG(); }, 600);
    return () => clearTimeout(t);
  }, [articleUrl, autoPull]);

  // ===== Render =====
  return (
    <div className="min-h-screen bg-neutral-100 p-6">
      <div className="mx-auto max-w-6xl grid gap-6 md:grid-cols-2">
        {/* Controls */}
        <div className="space-y-4">
          <h1 className="text-2xl font-bold">Facebook Headline Image Generator</h1>
          <p className="text-sm text-neutral-600">Exports a clean 1080×1350 promo image (white text, logo top-left).</p>

          <div className="grid gap-2">
            <div className="flex gap-2">
              <input type="url" placeholder="Article URL" value={articleUrl} onChange={e => setArticleUrl(e.target.value)} className="w-full rounded-xl border p-2" />
              <button onClick={tryFetchOG} className="rounded-xl bg-black text-white px-3 py-2">Fetch</button>
            </div>
            <label className="inline-flex items-center gap-2 text-sm text-neutral-700">
              <input type="checkbox" checked={autoPull} onChange={e => setAutoPull(e.target.checked)} /> Auto-pull headline & image
            </label>
          </div>

          <textarea rows={3} placeholder="Headline" value={headline} onChange={e => setHeadline(e.target.value)} className="w-full rounded-xl border p-3" />
          <input type="text" placeholder="Subhead (optional)" value={subhead} onChange={e => setSubhead(e.target.value)} className="w-full rounded-xl border p-2" />

          <div className="grid gap-2">
            <input type="url" placeholder="Background image URL" value={bgUrl} onChange={e => setBgUrl(e.target.value)} className="w-full rounded-xl border p-2" />
            <input type="file" accept="image/*" onChange={e => e.target.files?.[0] && ( (f=>{const r=new FileReader(); r.onload=ev=>setBgUrl(String(ev.target?.result||"")); r.readAsDataURL(f);})(e.target.files[0]) )} />
          </div>

          <div className="grid gap-2">
            <input type="url" placeholder="Logo URL" value={logoUrl} onChange={e => setLogoUrl(e.target.value)} className="w-full rounded-xl border p-2" />
            <input type="file" accept="image/*" onChange={e => e.target.files?.[0] && ( (f=>{const r=new FileReader(); r.onload=ev=>setLogoUrl(String(ev.target?.result||"")); r.readAsDataURL(f);})(e.target.files[0]) )} />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="grid gap-2">
              <label className="text-sm font-medium">Padding</label>
              <input type="range" min={24} max={96} value={padding} onChange={e => setPadding(parseInt(e.target.value))} />
              <div className="text-xs text-neutral-600">{padding}px</div>
            </div>
            <div className="grid gap-2">
              <label className="text-sm font-medium">Headline size</label>
              <input type="range" min={40} max={96} value={headlineSize} onChange={e => setHeadlineSize(parseInt(e.target.value))} />
              <div className="text-xs text-neutral-600">{headlineSize}px</div>
            </div>
            <div className="grid gap-2">
              <label className="text-sm font-medium">Subhead size</label>
              <input type="range" min={20} max={56} value={subheadSize} onChange={e => setSubheadSize(parseInt(e.target.value))} />
              <div className="text-xs text-neutral-600">{subheadSize}px</div>
            </div>
            <div className="grid content-end">
              <label className="inline-flex items-center gap-2 text-sm font-medium">
                <input type="checkbox" checked={bottomBand} onChange={e => setBottomBand(e.target.checked)} /> Add contrast band
              </label>
            </div>
          </div>

          <button onClick={downloadPng} className="rounded-xl bg-black text-white px-4 py-2">Download 1080×1350 PNG</button>
        </div>

        {/* Preview */}
        <div className="sticky top-4">
          <div className="rounded-2xl bg-white p-4 shadow-xl">
            <div className="text-sm font-medium pb-2">Live preview</div>
            <canvas ref={canvasRef} width={CANVAS_W} height={CANVAS_H} className="w-full h-auto rounded-xl border" />
            <div className="text-xs text-neutral-500 mt-2">Export is pixel-perfect 1080×1350 even if the preview scales.</div>
          </div>
        </div>
      </div>
    </div>
  );
}
