// /api/endfield.js
//
// Vercel serverless function - Arknights: Endfield hesap kartı (uygulama ikonu, ad, UID, Authority Level).
// lastfm.js ile aynı One UI kart motorunu (_card-kit.js) kullanır; palet ikondan türetilir.
//
// Veri kaynakları (token/env var gerekmez):
//   - Enka Network herkese açık profil JSON'u: ad, UID, seviye
//   - iTunes Lookup API: Endfield uygulama ikonu (güncel sürümü her seferinde çekilir)
//
// Kullanım:
//   <img src="https://kehribar.vercel.app/api/endfield" alt="Arknights: Endfield" />
// İsteğe bağlı parametreler:
//   ?lang=en            etiketler İngilizce olur (varsayılan tr)
//   ?theme=light|dark   temayı zorlar (varsayılan: tarayıcının temasını izler)

import {
  buildPalettes, escapeXml, truncate, readParams, styleBlock, fetchImage, swatchFromImage,
  FONT, CARD_W, CARD_H,
} from "./_card-kit.js";

const ENKA_USER = "Kehribar";
const ENKA_HASH = "2d76e1";
const APP_STORE_ID = "6752642477"; // Arknights: Endfield (App Store)
const MAX_LEVEL = 60; // Endfield'de Authority Level üst sınırı
const BRAND_SWATCH = [250, 200, 40]; // ikon alınamazsa Endfield sarısı

const TEXT = {
  tr: { label: "Arknights: Endfield · Yetki seviyesi" },
  en: { label: "Arknights: Endfield · Authority Level" },
};

async function getProfile() {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 4000);
  try {
    const res = await fetch(`https://enka.network/api/profile/${ENKA_USER}/hoyos/${ENKA_HASH}/`, {
      headers: { "User-Agent": "kehribar-web (github.com/dpentx/kehribar-web)" },
      signal: ctrl.signal,
    });
    if (!res.ok) return null;
    const data = await res.json();
    const p = data?.player_info;
    const level = Number(p?.adventureLevel);
    return {
      name: p?.name ? String(p.name) : "",
      uid: data?.uid ? String(data.uid) : "",
      level: Number.isFinite(level) && level > 0 ? level : null,
    };
  } catch (_) {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function getAppIcon() {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 3000);
  try {
    const res = await fetch(`https://itunes.apple.com/lookup?id=${APP_STORE_ID}`, { signal: ctrl.signal });
    if (!res.ok) return null;
    const data = await res.json();
    const url = data?.results?.[0]?.artworkUrl512 || data?.results?.[0]?.artworkUrl100;
    return url ? await fetchImage(url) : null;
  } catch (_) {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export default async function handler(req, res) {
  const { lang, mode } = readParams(req);
  const t = TEXT[lang];

  const [profile, art] = await Promise.all([getProfile(), getAppIcon()]);
  const level = profile?.level ?? null;
  const name = profile?.name || "Endfield";
  const uid = profile?.uid ? `UID ${profile.uid}` : "";

  const swatch = (await swatchFromImage(art?.buf)) || BRAND_SWATCH;
  const palettes = buildPalettes(swatch);

  const R = 18;
  const C = 2 * Math.PI * R;
  const frac = level ? Math.min(level / MAX_LEVEL, 1) : 0;
  const RING_CX = 346, RING_CY = 40;
  const levelText = level ? String(level) : "—";

  const textMax = RING_CX - R - 12 - 80;
  const label = escapeXml(truncate(t.label, textMax, 10.5));
  const title = escapeXml(truncate(name, textMax, 15));
  const sub = escapeXml(truncate(uid, textMax, 12));
  const aria = escapeXml(`${name} — ${t.label} ${levelText}`);

  const extra = (get) => `\n    .trackStroke{stroke:${get("tint")}}`;

  const artEl = art
    ? `<image href="data:${art.mime};base64,${art.buf.toString("base64")}" x="12" y="12" width="56" height="56" clip-path="url(#art-clip)" preserveAspectRatio="xMidYMid slice"/>`
    : `<rect class="tint" x="12" y="12" width="56" height="56" rx="14"/>
       <text class="accText" x="40" y="49" font-size="24" font-weight="800" text-anchor="middle">E</text>`;

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${CARD_W}" height="${CARD_H}" viewBox="0 0 ${CARD_W} ${CARD_H}" role="img" aria-label="${aria}">
  <title>${aria}</title>
  <style>${styleBlock(palettes, mode, extra)}
    text{font-family:${FONT}}
  </style>
  <defs>
    <clipPath id="art-clip"><rect x="12" y="12" width="56" height="56" rx="14"/></clipPath>
  </defs>
  <rect class="bg hair" x="0.5" y="0.5" width="${CARD_W - 1}" height="${CARD_H - 1}" rx="24" stroke-opacity="0.1" stroke-width="1"/>
  ${artEl}
  <text class="accText" x="80" y="27" font-size="10.5" font-weight="600">${label}</text>
  <text class="ink" x="80" y="45" font-size="15" font-weight="700">${title}</text>
  <text class="sub" x="80" y="62" font-size="12" font-weight="500">${sub}</text>
  <g transform="rotate(-90 ${RING_CX} ${RING_CY})" fill="none" stroke-width="5" stroke-linecap="round">
    <circle class="trackStroke" cx="${RING_CX}" cy="${RING_CY}" r="${R}"/>
    ${frac > 0 ? `<circle class="accStroke" cx="${RING_CX}" cy="${RING_CY}" r="${R}" stroke-dasharray="${(frac * C).toFixed(2)} ${C.toFixed(2)}"/>` : ""}
  </g>
  <text class="ink" x="${RING_CX}" y="${RING_CY + 5}" font-size="14" font-weight="800" text-anchor="middle">${levelText}</text>
</svg>`;

  res.setHeader("Content-Type", "image/svg+xml");
  // seviye nadiren değişir; 1 saat cache yeterli
  res.setHeader("Cache-Control", "public, max-age=3600");
  res.status(200).send(svg);
}
