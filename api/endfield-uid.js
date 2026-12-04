// /api/endfield-uid.js
//
// README'deki Endfield kartının tıklama hedefi. GitHub README'deki görseller script
// çalıştıramadığı için kartın kendisi UID kopyalayamaz; kart bu sayfaya linklenir,
// sayfadaki düğmeye basınca UID panoya kopyalanır.
//
// Kullanım: <a href="https://kehribar.vercel.app/api/endfield-uid"> ... </a>
// İsteğe bağlı: ?lang=en

const ENKA_USER = "Kehribar";
const ENKA_HASH = "2d76e1";

const TEXT = {
  tr: { title: "Endfield UID", btn: "UID'yi kopyala", done: "Kopyalandı ✓", fail: "Kopyalanamadı, UID'yi elle seçip kopyala", none: "UID alınamadı" },
  en: { title: "Endfield UID", btn: "Copy UID", done: "Copied ✓", fail: "Couldn't copy, select the UID and copy it manually", none: "UID unavailable" },
};

async function getUid() {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 4000);
  try {
    const res = await fetch(`https://enka.network/api/profile/${ENKA_USER}/hoyos/${ENKA_HASH}/`, {
      headers: { "User-Agent": "kehribar-web (github.com/dpentx/kehribar-web)" },
      signal: ctrl.signal,
    });
    if (!res.ok) return "";
    const data = await res.json();
    return String(data?.uid ?? "").replace(/\D/g, "");
  } catch (_) {
    return "";
  } finally {
    clearTimeout(timer);
  }
}

export default async function handler(req, res) {
  const lang = String(req.query?.lang || "tr").toLowerCase() === "en" ? "en" : "tr";
  const t = TEXT[lang];
  const uid = await getUid();

  const html = `<!doctype html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${t.title}</title>
<style>
  :root{--bg:#f4f1e6;--ink:#1c1a10;--sub:#6b6650;--acc:#8a6a00;--onacc:#fff;color-scheme:light dark}
  @media (prefers-color-scheme: dark){:root{--bg:#17150c;--ink:#f3f0e3;--sub:#a8a38c;--acc:#f2c744;--onacc:#1c1a10}}
  html,body{height:100%;margin:0}
  body{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:20px;background:var(--bg);color:var(--ink);font-family:system-ui,'Segoe UI',Roboto,Arial,sans-serif;padding:24px;box-sizing:border-box}
  h1{font-size:14px;font-weight:600;color:var(--sub);margin:0;letter-spacing:.04em}
  #uid{font-size:clamp(26px,8vw,40px);font-weight:800;letter-spacing:.02em;user-select:all;word-break:break-all;text-align:center}
  button{font:inherit;font-weight:700;font-size:17px;padding:16px 32px;border:0;border-radius:999px;background:var(--acc);color:var(--onacc);cursor:pointer}
  button:active{transform:scale(.97)}
  #msg{min-height:1.4em;font-size:14px;color:var(--sub);text-align:center}
</style>
</head>
<body>
  <h1>${t.title}</h1>
  <div id="uid">${uid || t.none}</div>
  ${uid ? `<button id="copy" type="button">${t.btn}</button>` : ""}
  <div id="msg" role="status"></div>
<script>
  var uid = ${JSON.stringify(uid)};
  var btn = document.getElementById("copy");
  var msg = document.getElementById("msg");
  function legacyCopy(){
    var ta = document.createElement("textarea");
    ta.value = uid; ta.style.position = "fixed"; ta.style.opacity = "0";
    document.body.appendChild(ta); ta.select();
    var ok = false;
    try { ok = document.execCommand("copy"); } catch (e) {}
    document.body.removeChild(ta);
    return ok;
  }
  if (btn) btn.addEventListener("click", function(){
    var done = function(ok){ msg.textContent = ok ? ${JSON.stringify(t.done)} : ${JSON.stringify(t.fail)}; };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(uid).then(function(){ done(true); }, function(){ done(legacyCopy()); });
    } else { done(legacyCopy()); }
  });
</script>
</body>
</html>`;

  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.setHeader("Cache-Control", "public, max-age=3600");
  res.status(200).send(html);
}
