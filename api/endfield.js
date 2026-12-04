// /api/endfield.js
//
// Vercel serverless function - Arknights: Endfield hesap seviyesi (Authority Level) kartı.
// lastfm.js ile aynı One UI kart motorunu (_card-kit.js) kullanır.
//
// Veri kaynağı: Enka Network herkese açık profil JSON'u (token/env var gerekmez).
// Gizlilik: oyuncu adı ve UID bu dosyada HİÇ okunmaz/çizilmez; yalnızca seviye kullanılır.
//
// Kullanım:
//   <img src="https://kehribar.vercel.app/api/endfield" alt="Arknights: Endfield" />
// İsteğe bağlı parametreler:
//   ?lang=en            etiketler İngilizce olur (varsayılan tr)
//   ?theme=light|dark   temayı zorlar (varsayılan: tarayıcının temasını izler)

import { buildPalettes, escapeXml, truncate, readParams, styleBlock, FONT, CARD_W, CARD_H } from "./_card-kit.js";

const ENKA_USER = "Kehribar";
const ENKA_HASH = "2d76e1";
const MAX_LEVEL = 60; // Endfield'de Authority Level üst sınırı
const BRAND_SWATCH = [250, 200, 40]; // Endfield sarısı; paleti bu tondan türetir

const TEXT = {
  tr: { label: "Arknights: Endfield", title: "Yetki seviyesi", unit: "SV" },
  en: { label: "Arknights: Endfield", title: "Authority Level", unit: "LV" },
};

async function getLevel() {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 4000);
  try {
    const res = await fetch(`https://enka.network/api/profile/${ENKA_USER}/hoyos/${ENKA_HASH}/`, {
      headers: { "User-Agent": "kehribar-web (github.com/dpentx/kehribar-web)" },
      signal: ctrl.signal,
    });
    if (!res.ok) return null;
    const data = await res.json();
    const level = Number(data?.player_info?.adventureLevel);
    return Number.isFinite(level) && level > 0 ? level : null;
  } catch (_) {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export default async function handler(req, res) {
  const { lang, mode } = readParams(req);
  const t = TEXT[lang];

  const level = await getLevel();
  const palettes = buildPalettes(BRAND_SWATCH);

  const R = 18;
  const C = 2 * Math.PI * R;
  const frac = level ? Math.min(level / MAX_LEVEL, 1) : 0;
  const RING_CX = 346, RING_CY = 40;

  const levelText = level ? String(level) : "—";
  const sub = level ? `${level} / ${MAX_LEVEL}` : "";
  const textMax = RING_CX - R - 12 - 80;
  const label = escapeXml(truncate(t.label, textMax, 10.5));
  const title = escapeXml(truncate(t.title, textMax, 15));
  const aria = escapeXml(`${t.label} — ${t.title} ${levelText}`);

  const extra = (get) => `\n    .trackStroke{stroke:${get("tint")}}`;

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${CARD_W}" height="${CARD_H}" viewBox="0 0 ${CARD_W} ${CARD_H}" role="img" aria-label="${aria}">
  <title>${aria}</title>
  <style>${styleBlock(palettes, mode, extra)}
    text{font-family:${FONT}}
  </style>
  <rect class="bg hair" x="0.5" y="0.5" width="${CARD_W - 1}" height="${CARD_H - 1}" rx="24" stroke-opacity="0.1" stroke-width="1"/>
  <rect class="tint" x="12" y="12" width="56" height="56" rx="14"/>
  <text class="accText" x="40" y="43" font-size="24" font-weight="800" text-anchor="middle">${levelText}</text>
  <text class="sub" x="40" y="58" font-size="9" font-weight="700" text-anchor="middle">${t.unit}</text>
  <text class="accText" x="80" y="27" font-size="10.5" font-weight="600">${label}</text>
  <text class="ink" x="80" y="45" font-size="15" font-weight="700">${title}</text>
  <text class="sub" x="80" y="62" font-size="12" font-weight="500">${sub}</text>
  <g transform="rotate(-90 ${RING_CX} ${RING_CY})" fill="none" stroke-width="5" stroke-linecap="round">
    <circle class="trackStroke" cx="${RING_CX}" cy="${RING_CY}" r="${R}"/>
    ${frac > 0 ? `<circle class="accStroke" cx="${RING_CX}" cy="${RING_CY}" r="${R}" stroke-dasharray="${(frac * C).toFixed(2)} ${C.toFixed(2)}"/>` : ""}
  </g>
</svg>`;

  res.setHeader("Content-Type", "image/svg+xml");
  // seviye nadiren değişir; 1 saat cache yeterli
  res.setHeader("Cache-Control", "public, max-age=3600");
  res.status(200).send(svg);
}
