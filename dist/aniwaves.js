/**
 * AniWaves Extension for Aniways
 * Version: 1.0.1
 * Audio: Sub & Dub
 */
(function() {
  const BASE = "https://aniwaves.org";
  const PLAY_BASE = "https://play.aniwaves.org";
  const DEFAULT_PAGE_KEY = "PU0XS6iGenzI19viQiaR5JqGctWLN_-gZ7c1UM6DYro";
  const HEADERS = {
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "Referer": BASE + "/",
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36"
  };
  const AJAX_HEADERS = {
    "Accept": "application/json, text/javascript, */*; q=0.01",
    "X-Requested-With": "XMLHttpRequest",
    "Referer": BASE + "/",
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36"
  };

  function cleanTitle(str) {
    return (str || "")
      .replace(/&amp;/g, "&")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&quot;/g, '"')
      .replace(/&#039;/g, "'")
      .replace(/<(?:[^>"']|"[^"]*"|'[^']*')*>/g, "")
      .replace(/\s+/g, " ")
      .trim();
  }

  function base64urlToBase64(str) {
    let b64 = str.replace(/-/g, "+").replace(/_/g, "/");
    while (b64.length % 4 !== 0) {
      b64 += "=";
    }
    return b64;
  }

  function b64UrlToBytes(str) {
    const bin = atob(base64urlToBase64(str));
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  // Minimal AES-256 block + CTR fallback for runtimes without crypto.subtle (e.g. Hermes)
  const AES_SBOX = new Uint8Array([
    0x63,0x7c,0x77,0x7b,0xf2,0x6b,0x6f,0xc5,0x30,0x01,0x67,0x2b,0xfe,0xd7,0xab,0x76,
    0xca,0x82,0xc9,0x7d,0xfa,0x59,0x47,0xf0,0xad,0xd4,0xa2,0xaf,0x9c,0xa4,0x72,0xc0,
    0xb7,0xfd,0x93,0x26,0x36,0x3f,0xf7,0xcc,0x34,0xa5,0xe5,0xf1,0x71,0xd8,0x31,0x15,
    0x04,0xc7,0x23,0xc3,0x18,0x96,0x05,0x9a,0x07,0x12,0x80,0xe2,0xeb,0x27,0xb2,0x75,
    0x09,0x83,0x2c,0x1a,0x1b,0x6e,0x5a,0xa0,0x52,0x3b,0xd6,0xb3,0x29,0xe3,0x2f,0x84,
    0x53,0xd1,0x00,0xed,0x20,0xfc,0xb1,0x5b,0x6a,0xcb,0xbe,0x39,0x4a,0x4c,0x58,0xcf,
    0xd0,0xef,0xaa,0xfb,0x43,0x4d,0x33,0x85,0x45,0xf9,0x02,0x7f,0x50,0x3c,0x9f,0xa8,
    0x51,0xa3,0x40,0x8f,0x92,0x9d,0x38,0xf5,0xbc,0xb6,0xda,0x21,0x10,0xff,0xf3,0xd2,
    0xcd,0x0c,0x13,0xec,0x5f,0x97,0x44,0x17,0xc4,0xa7,0x7e,0x3d,0x64,0x5d,0x19,0x73,
    0x60,0x81,0x4f,0xdc,0x22,0x2a,0x90,0x88,0x46,0xee,0xb8,0x14,0xde,0x5e,0x0b,0xdb,
    0xe0,0x32,0x3a,0x0a,0x49,0x06,0x24,0x5c,0xc2,0xd3,0xac,0x62,0x91,0x95,0xe4,0x79,
    0xe7,0xc8,0x37,0x6d,0x8d,0xd5,0x4e,0xa9,0x6c,0x56,0xf4,0xea,0x65,0x7a,0xae,0x08,
    0xba,0x78,0x25,0x2e,0x1c,0xa6,0xb4,0xc6,0xe8,0xdd,0x74,0x1f,0x4b,0xbd,0x8b,0x8a,
    0x70,0x3e,0xb5,0x66,0x48,0x03,0xf6,0x0e,0x61,0x35,0x57,0xb9,0x86,0xc1,0x1d,0x9e,
    0xe1,0xf8,0x98,0x11,0x69,0xd9,0x8e,0x94,0x9b,0x1e,0x87,0xe9,0xce,0x55,0x28,0xdf,
    0x8c,0xa1,0x89,0x0d,0xbf,0xe6,0x42,0x68,0x41,0x99,0x2d,0x0f,0xb0,0x54,0xbb,0x16
  ]);
  const AES_RCON = [0x01,0x02,0x04,0x08,0x10,0x20,0x40,0x80,0x1b,0x36];

  function aes256ExpandKey(key) {
    const w = new Uint8Array(240);
    w.set(key, 0);
    for (let i = 8; i < 60; i++) {
      let t0 = w[(i - 1) * 4], t1 = w[(i - 1) * 4 + 1], t2 = w[(i - 1) * 4 + 2], t3 = w[(i - 1) * 4 + 3];
      if (i % 8 === 0) {
        const tmp = t0;
        t0 = AES_SBOX[t1] ^ AES_RCON[i / 8 - 1];
        t1 = AES_SBOX[t2];
        t2 = AES_SBOX[t3];
        t3 = AES_SBOX[tmp];
      } else if (i % 8 === 4) {
        t0 = AES_SBOX[t0]; t1 = AES_SBOX[t1]; t2 = AES_SBOX[t2]; t3 = AES_SBOX[t3];
      }
      w[i * 4] = w[(i - 8) * 4] ^ t0;
      w[i * 4 + 1] = w[(i - 8) * 4 + 1] ^ t1;
      w[i * 4 + 2] = w[(i - 8) * 4 + 2] ^ t2;
      w[i * 4 + 3] = w[(i - 8) * 4 + 3] ^ t3;
    }
    return w;
  }

  function aes256EncryptBlock(input, rk) {
    const s = new Uint8Array(input);
    const xt = x => ((x << 1) ^ (x & 0x80 ? 0x1b : 0)) & 0xff;
    for (let i = 0; i < 16; i++) s[i] ^= rk[i];
    for (let r = 1; r <= 14; r++) {
      for (let i = 0; i < 16; i++) s[i] = AES_SBOX[s[i]];
      let t = s[1]; s[1] = s[5]; s[5] = s[9]; s[9] = s[13]; s[13] = t;
      t = s[2]; s[2] = s[10]; s[10] = t; t = s[6]; s[6] = s[14]; s[14] = t;
      t = s[15]; s[15] = s[11]; s[11] = s[7]; s[7] = s[3]; s[3] = t;
      if (r < 14) {
        for (let c = 0; c < 4; c++) {
          const i = c * 4, a = s[i], b = s[i + 1], d = s[i + 2], e = s[i + 3], x = a ^ b ^ d ^ e;
          s[i] ^= x ^ xt(a ^ b); s[i + 1] ^= x ^ xt(b ^ d);
          s[i + 2] ^= x ^ xt(d ^ e); s[i + 3] ^= x ^ xt(e ^ a);
        }
      }
      const off = r * 16;
      for (let i = 0; i < 16; i++) s[i] ^= rk[off + i];
    }
    return s;
  }

  async function decryptGcmInfo(info, pageKey) {
    const buf = b64UrlToBytes(info);
    const keyBytes = b64UrlToBytes(pageKey);
    if (buf.length < 28) throw new Error("Invalid encrypted AniWaves payload");
    const iv = buf.slice(0, 12);
    const enc = buf.slice(12);
    if (typeof crypto !== "undefined" && crypto.subtle) {
      const k = await crypto.subtle.importKey("raw", keyBytes, "AES-GCM", false, ["decrypt"]);
      const dec = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, k, enc);
      return new TextDecoder().decode(dec);
    }
    const ct = enc.slice(0, enc.length - 16);
    const rk = aes256ExpandKey(keyBytes);
    const ctr = new Uint8Array(16);
    ctr.set(iv, 0);
    ctr[15] = 2;
    const out = new Uint8Array(ct.length);
    for (let off = 0; off < ct.length; off += 16) {
      const ks = aes256EncryptBlock(ctr, rk);
      for (let i = 0; i < 16 && off + i < ct.length; i++) out[off + i] = ct[off + i] ^ ks[i];
      for (let i = 15; i >= 12; i--) if (++ctr[i] !== 0) break;
    }
    return new TextDecoder().decode(out);
  }

  function normTitle(s) {
    return (s || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  }

  function scoreIndexEntry(entry, titles, meta) {
    const candTitles = [entry.n, entry.j, ...(entry.an || [])].filter(Boolean).map(normTitle);
    let best = 0;
    for (const raw of titles) {
      const t = normTitle(raw);
      if (!t) continue;
      for (const c of candTitles) {
        if (!c) continue;
        if (c === t) best = Math.max(best, 100);
        else if (c.includes(t) || t.includes(c)) {
          const ratio = Math.min(c.length, t.length) / Math.max(c.length, t.length);
          best = Math.max(best, 70 * ratio);
        }
      }
    }
    if (best < 40) return -1;
    const fmt = (meta.format || "").toUpperCase();
    const ef = (entry.f || "").toUpperCase();
    if (fmt && ef) {
      if ((fmt === "MOVIE") !== (ef === "MOVIE")) best -= 25;
      else if (fmt === ef) best += 8;
    }
    if (meta.year && entry.y) {
      if (Number(entry.y) === Number(meta.year)) best += 10;
      else best -= 15;
    }
    return best;
  }

  let cachedIndex = null;
  let cachedPageKey = null;

  function parseUrlParts(urlStr) {
    const origin = (urlStr || "").split("/").slice(0, 3).join("/");
    const withoutOrigin = (urlStr || "").slice(origin.length);
    const pathname = withoutOrigin.split("?")[0].split("#")[0] || "/";
    const pathParts = pathname.split("/").filter(Boolean);
    const lastId = pathParts.length > 0 ? pathParts[pathParts.length - 1] : "";
    return {
      origin: origin,
      pathname: pathname,
      pathId: lastId
    };
  }

  async function extractGetSources(embedUrl, serverName) {
    const streams = [];
    try {
      const urlParts = parseUrlParts(embedUrl);
      let pathId = urlParts.pathId;

      // Fallback: if pathId is absent or looks invalid, attempt extracting from page
      let getSourcesUrl = urlParts.origin + urlParts.pathname.replace(/\/[^/]*\/?$/, "/getSources") + "?id=" + encodeURIComponent(pathId || "");
      let res = await fetch(getSourcesUrl, {
        headers: {
          "Referer": embedUrl,
          "X-Requested-With": "XMLHttpRequest",
          "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36"
        }
      });

      if (!res.ok) {
        const pageRes = await fetch(embedUrl, {
          headers: {
            "Referer": urlParts.origin + "/",
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36"
          }
        });
        const pageHtml = await pageRes.text();
        const dataIdMatch = pageHtml.match(/data-id=["']([^"']+)["']/i);
        if (dataIdMatch) {
          pathId = dataIdMatch[1];
          getSourcesUrl = urlParts.origin + urlParts.pathname.replace(/\/[^/]*\/?$/, "/getSources") + "?id=" + encodeURIComponent(pathId);
          res = await fetch(getSourcesUrl, {
            headers: {
              "Referer": embedUrl,
              "X-Requested-With": "XMLHttpRequest",
              "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36"
            }
          });
        }
      }

      if (!res.ok) return [];

      const data = await res.json();
      if (!data) return [];

      const subtitles = [];
      if (Array.isArray(data.tracks)) {
        for (const t of data.tracks) {
          if (!t || !t.file || typeof t.file !== "string" || !/^https?:\/\//i.test(t.file)) continue;
          if (t.kind === "thumbnails") continue;
          const label = (t.label || "English").trim();
          subtitles.push({
            url: t.file,
            label: label,
            srclang: label.toLowerCase().slice(0, 3),
            default: Boolean(t.default),
            headers: { "Referer": urlParts.origin + "/" }
          });
        }
      }

      const rawSources = [];
      if (typeof data.sources === "string") {
        rawSources.push({ url: data.sources, quality: "1080p" });
      } else if (Array.isArray(data.sources)) {
        for (const item of data.sources) {
          if (typeof item === "string") {
            rawSources.push({ url: item, quality: "1080p" });
          } else if (item && typeof item === "object") {
            const u = item.file || item.url;
            if (u) rawSources.push({ url: u, quality: item.quality || item.label || "1080p" });
          }
        }
      } else if (data.sources && typeof data.sources === "object") {
        for (const [qKey, val] of Object.entries(data.sources)) {
          const arr = Array.isArray(val) ? val : [val];
          for (const item of arr) {
            const u = typeof item === "string" ? item : (item && (item.file || item.url));
            if (u) rawSources.push({ url: u, quality: qKey });
          }
        }
      }

      for (const src of rawSources) {
        if (!src.url || !/^https?:\/\//i.test(src.url)) continue;
        const isHls = /\.m3u8(\?|$)/i.test(src.url);
        streams.push({
          url: src.url,
          type: isHls ? "hls" : "mp4",
          quality: src.quality || (isHls ? "1080p" : "default"),
          server: serverName + (src.quality ? " (" + src.quality + ")" : ""),
          headers: { "Referer": urlParts.origin + "/" },
          subtitles: subtitles.length ? subtitles : undefined
        });
      }
    } catch (e) {
      console.warn("extractGetSources failed:", (e && e.message) || e);
    }
    return streams;
  }

  async function extractMegaPlay(embedUrl, serverName, audio) {
    try {
      const origin = embedUrl.split("/").slice(0, 3).join("/");
      const res = await fetch(embedUrl, {
        headers: {
          "Referer": BASE + "/",
          "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36"
        }
      });
      const html = await res.text();
      const idMatch = html.match(/data-id=["']([^"']+)["']/i);
      const fileId = idMatch ? idMatch[1] : (embedUrl.split("/").filter(Boolean).pop() || "");
      if (!fileId) return null;

      let encKey = null;
      let encIv = null;
      let tokenSecret = null;

      const scriptSrcMatches = [...html.matchAll(/<script[^>]+src=["']([^"']+)["']/gi)];
      for (const sm of scriptSrcMatches) {
        const sUrl = sm[1].startsWith("http") ? sm[1] : (origin + (sm[1].startsWith("/") ? "" : "/") + sm[1]);
        try {
          const scRes = await fetch(sUrl, { headers: { "Referer": embedUrl } });
          const scText = await scRes.text();
          if (scText.includes("getSources") || scText.includes("AES-CBC")) {
            const mKey = scText.match(/(?:key|secret)\s*:\s*["']([^"']+)["']/i) || scText.match(/["']([a-f0-9]{32,64})["']/i);
            const mIv = scText.match(/iv\s*:\s*["']([^"']+)["']/i) || scText.match(/["']([a-f0-9]{16,32})["']/i);
            if (mKey) encKey = mKey[1];
            if (mIv) encIv = mIv[1];
          }
          if (scText.includes("[a-f0-9]{32}") && scText.includes("token=")) {
            const mSec = scText.match(/tokenSecret\s*=\s*["']([^"']+)["']/i) || scText.match(/["']([a-zA-Z0-9_-]{16,})["']/);
            if (mSec) tokenSecret = mSec[1] || mSec[2];
          }
        } catch (_) {}
      }

      let data = null;
      for (const path of ["stream/getSourcesNew", "stream/getSources"]) {
        try {
          const sRes = await fetch(origin + "/" + path + "?id=" + fileId + "&id=" + fileId, {
            headers: {
              "Referer": embedUrl,
              "X-Requested-With": "XMLHttpRequest",
              "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36"
            }
          });
          const json = await sRes.json();
          if (json && (json.enc || json.sources)) {
            data = json;
            break;
          }
        } catch (_) {}
      }

      if (!data) return null;

      let masterUrl = null;
      const crypto = (typeof aniways !== "undefined" && aniways.crypto);
      if (data.enc && crypto && crypto.aesDecryptCbc && encKey && encIv) {
        const encB64 = base64urlToBase64(data.enc);
        const decryptedStr = await crypto.aesDecryptCbc(encB64, encKey, encIv);
        if (decryptedStr) {
          const decryptedObj = JSON.parse(decryptedStr);
          masterUrl = decryptedObj?.file || decryptedObj?.url ||
            (Array.isArray(decryptedObj?.sources) ? decryptedObj.sources[0]?.file : decryptedObj?.sources?.file);
        }
      } else if (data.sources) {
        masterUrl = typeof data.sources === "string" ? data.sources :
          (Array.isArray(data.sources) ? (data.sources[0]?.file || data.sources[0]) : (data.sources?.file || data.sources?.url));
      }

      if (masterUrl && tokenSecret && crypto && crypto.hmacSha256) {
        const pathMatch = String(masterUrl).match(/\/([a-f0-9]{32})\/([a-f0-9]{32})\//i);
        if (pathMatch) {
          const pathKey = (pathMatch[1] + "/" + pathMatch[2]).toLowerCase();
          const expires = Math.floor(Date.now() / 1000) + 90;
          const payload = expires + "|" + pathKey;
          const signature = await crypto.hmacSha256(payload, tokenSecret, "base64url");
          const encodedPayload = await crypto.base64UrlEncode(payload);
          const token = encodedPayload + "." + signature;
          const sep = masterUrl.includes("?") ? "&" : "?";
          masterUrl = masterUrl + sep + "token=" + encodeURIComponent(token) + "&t=" + (audio || "sub");
        }
      }

      if (!masterUrl) return null;

      const subtitles = [];
      if (Array.isArray(data.tracks)) {
        for (const t of data.tracks) {
          if (t.file && t.kind !== "thumbnails") {
            subtitles.push({
              url: t.file,
              label: t.label || "English",
              srclang: (t.label || "en").toLowerCase().slice(0, 3),
              default: Boolean(t.default),
              headers: { "Referer": origin + "/" }
            });
          }
        }
      }

      return {
        stream: {
          url: masterUrl,
          type: "hls",
          server: serverName + " (MegaPlay)",
          headers: { "Referer": origin + "/" },
          subtitles: subtitles.length ? subtitles : undefined
        },
        intro: data.intro ? { start: data.intro.start || 0, end: data.intro.end || 0 } : null,
        outro: data.outro ? { start: data.outro.start || 0, end: data.outro.end || 0 } : null
      };
    } catch (e) {
      console.warn("MegaPlay extraction failed:", (e && e.message) || e);
      return null;
    }
  }

  const AniwavesExtension = {
    id: "aniwaves",
    name: "AniWaves",
    version: "1.0.1",
    versionCode: 2,
    author: "Aniways Community",
    audio: ["sub", "dub"],
    baseUrl: BASE,
    description: "Stream anime from AniWaves with direct multi-server HLS/MP4 streams and soft subs.",

    async getEpisodes(meta) {
      const titles = [
        meta.titles && meta.titles.english,
        meta.titles && meta.titles.romaji,
        ...((meta.titles && meta.titles.synonyms) || [])
      ].filter(Boolean);

      if (!cachedIndex) {
        try {
          const idxRes = await fetch(BASE + "/filter-index.json", {
            headers: { "Accept": "application/json", "Referer": BASE + "/filter/" }
          });
          if (idxRes.ok) cachedIndex = await idxRes.json();
        } catch (e) {
          console.warn("AniWaves index fetch error:", (e && e.message) || e);
        }
      }
      if (!Array.isArray(cachedIndex) || !cachedIndex.length) return [];

      let bestEntry = null;
      let bestScore = -1;
      for (const entry of cachedIndex) {
        const sc = scoreIndexEntry(entry, titles, meta);
        if (sc > bestScore) {
          bestScore = sc;
          bestEntry = entry;
        }
      }
      if (!bestEntry || !bestEntry.s) return [];

      const episodes = [];
      try {
        const watchUrl = BASE + "/watch/" + bestEntry.s + "/";
        const res = await fetch(watchUrl, { headers: HEADERS });
        const html = await res.text();

        const keyMatch =
          html.match(/play\.aniwaves\.org["']\s*,\s*k\s*=\s*["']([^"']+)["']/) ||
          html.match(/\bk\s*=\s*["']([A-Za-z0-9_-]{20,})["']/);
        const playerKey = keyMatch ? keyMatch[1] : "";
        if (!playerKey) return [];

        const langs = [];
        const servers = [];
        const btnRegex = /<button\b((?:[^>"']|"[^"]*"|'[^']*')*)>([\s\S]*?)<\/button>/gi;
        let bm;
        while ((bm = btnRegex.exec(html)) !== null) {
          const tag = bm[1];
          if (/(?:^|\s)disabled(?:\s|$)/i.test(tag)) continue;
          if (tag.includes("lang-pill")) {
            const lm = tag.match(/data-lang\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i);
            const lang = lm && (lm[1] || lm[2] || lm[3]);
            if ((lang === "sub" || lang === "dub") && !langs.includes(lang)) langs.push(lang);
          } else if (tag.includes("sv-pill")) {
            const sm = tag.match(/data-sv\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i);
            const sv = sm && (sm[1] || sm[2] || sm[3]);
            if (sv) servers.push({ id: sv, name: cleanTitle(bm[2]) || ("Server " + sv) });
          }
        }
        const hasSub = langs.includes("sub");
        const hasDub = langs.includes("dub");
        const svList = servers.map(s => s.id + "|" + s.name).join(",");

        const aRegex = /<a\b((?:[^>"']|"[^"]*"|'[^']*')*\bdata-num\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)(?:[^>"']|"[^"]*"|'[^']*')*)>([\s\S]*?)<\/a>/gi;
        const seen = new Set();
        let epMatch;
        while ((epMatch = aRegex.exec(html)) !== null) {
          const tag = epMatch[1];
          const numMatch = tag.match(/\bdata-num\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i);
          const num = parseInt(numMatch && (numMatch[1] || numMatch[2] || numMatch[3]), 10);
          if (isNaN(num) || num < 1 || seen.has(num)) continue;
          seen.add(num);

          const title = cleanTitle(epMatch[2]).replace(/^\d+\s*/, "") || "Episode " + num;
          episodes.push({
            number: num,
            title: title,
            ref: playerKey + ":" + num + ":" + svList,
            sub: hasSub,
            dub: hasDub
          });
        }
      } catch (e) {
        console.warn("AniWaves parse episodes error:", (e && e.message) || e);
      }

      episodes.sort((a, b) => a.number - b.number);
      return episodes;
    },

    async getStreams(episodeRef, audio) {
      const parts = episodeRef.split(":");
      const playerKey = parts[0];
      const epNum = parts[1];
      const svList = (parts.slice(2).join(":") || "2|Server 2")
        .split(",")
        .filter(Boolean)
        .map(item => {
          const [id, ...rest] = item.split("|");
          return { id, name: rest.join("|") || ("Server " + id) };
        });

      const directStreams = [];
      const fallbackStreams = [];
      let intro = null;
      let outro = null;
      const targetAudio = (audio || "sub").toLowerCase();
      const referer = PLAY_BASE + "/watch";

      if (!cachedPageKey) {
        try {
          const pRes = await fetch(PLAY_BASE + "/watch", { headers: HEADERS });
          const pHtml = await pRes.text();
          const pm = pHtml.match(/PAGE_KEY\s*=\s*"([^"]+)"/);
          cachedPageKey = (pm && pm[1]) || DEFAULT_PAGE_KEY;
        } catch (_) {
          cachedPageKey = DEFAULT_PAGE_KEY;
        }
      }

      try {
        for (const s of svList.slice(0, 4)) {
          try {
            const token = playerKey + "." + epNum + "." + s.id + "." + targetAudio;
            const sRes = await fetch(PLAY_BASE + "/get/" + encodeURIComponent(token), {
              headers: { "Accept": "application/json", "Referer": referer }
            });
            const sData = await sRes.json();
            let embedUrl = sData && sData.url ? sData.url : null;
            if (!embedUrl && sData && sData.mode === "embed" && sData.info) {
              embedUrl = await decryptGcmInfo(sData.info, cachedPageKey);
            }

            if (!embedUrl) continue;

            if (sData.skip_data) {
              if (!intro && Array.isArray(sData.skip_data.intro)) {
                const [start, end] = sData.skip_data.intro;
                if (start || end) intro = { start, end };
              }
              if (!outro && Array.isArray(sData.skip_data.outro)) {
                const [start, end] = sData.skip_data.outro;
                if (start || end) outro = { start, end };
              }
            }

            // 1. Check for VHSCDN / EchoVideo getSources embeds
            if (/(?:echovideo|vhscdn)\.[a-z.]+\/embed-\d+\/|\/embed-\d+\/[a-f0-9]{16,}/i.test(embedUrl)) {
              const extracted = await extractGetSources(embedUrl, s.name);
              if (extracted && extracted.length > 0) {
                for (const item of extracted) {
                  directStreams.push(item);
                }
              } else {
                fallbackStreams.push({
                  url: embedUrl,
                  type: "embed",
                  server: s.name,
                  headers: { "Referer": referer }
                });
              }
            }
            // 2. Check for MegaPlay embeds
            else if (/megaplay/i.test(embedUrl)) {
              const megaResult = await extractMegaPlay(embedUrl, s.name, targetAudio);
              if (megaResult && megaResult.stream) {
                directStreams.push(megaResult.stream);
                if (!intro && megaResult.intro) intro = megaResult.intro;
                if (!outro && megaResult.outro) outro = megaResult.outro;
              } else {
                fallbackStreams.push({
                  url: embedUrl,
                  type: "embed",
                  server: s.name,
                  headers: { "Referer": referer }
                });
              }
            }
            // 3. Direct HLS link
            else if (embedUrl.includes(".m3u8")) {
              directStreams.push({
                url: embedUrl,
                type: "hls",
                server: s.name,
                headers: { "Referer": referer }
              });
            }
            // 4. Default fallback embed
            else {
              fallbackStreams.push({
                url: embedUrl,
                type: "embed",
                server: s.name,
                headers: { "Referer": referer }
              });
            }
          } catch (serverErr) {
            console.warn("AniWaves server resolution error:", (serverErr && serverErr.message) || serverErr);
          }
        }
      } catch (e) {
        console.warn("AniWaves getStreams error:", (e && e.message) || e);
      }

      return {
        streams: [...directStreams, ...fallbackStreams],
        intro: intro,
        outro: outro
      };
    }
  };

  (globalThis.registerExtension || registerExtension)(AniwavesExtension);
})();
