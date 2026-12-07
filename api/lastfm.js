// /api/lastfm.js
//
// Vercel serverless function - "şu an çalıyor / son dinlenen" kartı.
// One UI tarzı, albüm kapağının renklerinden türetilen açık/koyu palet kullanır.
//
// Kaynaklar:
//   - ListenBrainz (birincil): anahtar gerekmez, herkese açık profil yeterli.
//   - Last.fm (isteğe bağlı): yalnızca LASTFM_API_KEY tanımlıysa denenir. Last.fm okuma metotlarını (user.getrecenttracks)
//     artık Pro abonelik şartına bağladı; anahtar çalışmazsa sessizce atlanır ve kart ListenBrainz'den beslenir.
//   Auto modda ikisinden "şu an çalan" varsa o, yoksa en yeni dinleme gösterilir.
//
// İsteğe bağlı env var'lar: LISTENBRAINZ_USER (varsayılan Kehribar_TR), LASTFM_API_KEY
// Gereken paket: node-vibrant
//
// Kullanım:
//   <img src="https://kehribar.vercel.app/api/lastfm" alt="son dinlenen" />
// İsteğe bağlı parametreler:
//   ?lang=en                       etiketler İngilizce olur (varsayılan tr)
//   ?theme=light|dark              temayı zorlar (varsayılan: tarayıcının temasını izler)
//   ?source=auto|listenbrainz|lastfm   kaynağı zorlar (varsayılan auto)

import { buildPalettes, fetchImage, readParams, renderCard, swatchFromImage } from "./_card-kit.js";

const LASTFM_USER = "kehribar_tr";
const LASTFM_KEY = process.env.LASTFM_API_KEY;
const LB_USER = process.env.LISTENBRAINZ_USER || "Kehribar_TR";
const LB_ROOT = "https://api.listenbrainz.org/1/";
const UA = "kehribar-web/1.0 (+https://kehribar.vercel.app)";

const TEXT = {
  tr: { playing: "Şu an çalıyor", idle: "Son dinlenen", none: "Bir şey çalmıyor" },
  en: { playing: "Now playing", idle: "Last played", none: "Nothing playing" },
};

async function getJson(url) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 4000);
  try {
    const res = await fetch(url, { signal: ctrl.signal, headers: { "User-Agent": UA, Accept: "application/json" } });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

const norm = (s) => String(s || "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
const similar = (a, b) => {
  const x = norm(a), y = norm(b);
  return !!x && !!y && (x === y || x.includes(y) || y.includes(x));
};

// ---------- ListenBrainz ----------
const cover = (m) =>
  m?.caa_id && m?.caa_release_mbid ? `https://coverartarchive.org/release/${m.caa_release_mbid}/${m.caa_id}-250.jpg` : "";

async function getListenBrainz() {
  const base = `${LB_ROOT}user/${encodeURIComponent(LB_USER)}/`;
  const [now, recent] = await Promise.all([
    getJson(base + "playing-now").catch((e) => { console.error("listenbrainz playing-now:", e.message); return null; }),
    getJson(base + "listens?count=1").catch((e) => { console.error("listenbrainz listens:", e.message); return null; }),
  ]);
  const playing = now?.payload?.listens?.[0];
  const last = recent?.payload?.listens?.[0];
  const l = playing || last;
  const m = l?.track_metadata;
  if (!m?.track_name) return null;

  let image = cover(m.mbid_mapping);
  // "Şu an çalıyor" kayıtlarında kapak eşlemesi yoktur; aynı parçanın önceki dinlemesi eşlenmişse onun kapağı kullanılır.
  if (!image && playing && last?.track_metadata && similar(last.track_metadata.track_name, m.track_name) && similar(last.track_metadata.artist_name, m.artist_name)) {
    image = cover(last.track_metadata.mbid_mapping);
  }

  return {
    source: "listenbrainz",
    name: m.track_name,
    artist: m.artist_name || "",
    image,
    nowPlaying: !!playing,
    at: playing ? Math.floor(Date.now() / 1000) : l.listened_at || 0,
  };
}

// ---------- Last.fm (isteğe bağlı) ----------
async function getLastfm() {
  if (!LASTFM_KEY) return null;
  const data = await getJson(
    `https://ws.audioscrobbler.com/2.0/?method=user.getrecenttracks&user=${LASTFM_USER}&api_key=${LASTFM_KEY}&format=json&limit=1`
  );
  if (data?.error) {
    console.error(`last.fm hata ${data.error}: ${data.message}`);
    return null;
  }
  const track = data?.recenttracks?.track?.[0];
  if (!track) return null;
  let image =
    track.image?.find((i) => i.size === "extralarge")?.["#text"] ||
    track.image?.find((i) => i.size === "large")?.["#text"] ||
    "";
  // Last.fm'in "yer tutucu" yıldız görseli gerçek bir kapak değildir; renk çıkarmaya değmez.
  if (/2a96cbd8b46e442fc41c2b86b821562f/.test(image)) image = "";
  const nowPlaying = track["@attr"]?.nowplaying === "true";
  return {
    source: "lastfm",
    name: track.name || "",
    artist: track.artist?.["#text"] || "",
    image,
    nowPlaying,
    at: nowPlaying ? Math.floor(Date.now() / 1000) : Number(track.date?.uts) || 0,
  };
}

// Çalan varsa (sıra: kaynak listesi sırası), yoksa en yeni dinleme.
function pick(cands) {
  const list = cands.filter(Boolean);
  return list.find((c) => c.nowPlaying) || list.sort((a, b) => b.at - a.at)[0] || null;
}

export default async function handler(req, res) {
  const { lang, mode } = readParams(req);
  const t = TEXT[lang];
  const src = String(req.query?.source || "auto").toLowerCase();
  const useLb = src !== "lastfm";
  const useLf = src !== "listenbrainz" && src !== "lb";

  const [lb, lf] = await Promise.all([
    useLb ? getListenBrainz().catch((e) => { console.error("listenbrainz:", e.message); return null; }) : null,
    useLf ? getLastfm().catch((e) => { console.error("last.fm:", e.message); return null; }) : null,
  ]);
  const track = pick([lb, lf]);

  const nowPlaying = track?.nowPlaying || false;
  const art = track?.image ? await fetchImage(track.image) : null;
  const swatch = await swatchFromImage(art?.buf);
  const palettes = buildPalettes(swatch);

  const svg = renderCard({
    label: nowPlaying ? t.playing : t.idle,
    title: track?.name || t.none,
    artist: track?.artist || "",
    art,
    palettes,
    mode,
    button: nowPlaying ? "playing" : "idle",
  });

  res.setHeader("Content-Type", "image/svg+xml");
  res.setHeader("X-Card-Source", track?.source || "none");
  // çalarken kısa cache, aksi halde biraz daha uzun
  res.setHeader("Cache-Control", nowPlaying ? "public, max-age=60" : "public, max-age=600");
  res.status(200).send(svg);
}
