/**
 * HentaiWorld Extension for Aniways
 * Version: 1.0.0
 * Audio: Sub
 * Adult / 18+: true
 */
(function () {
  const BASE = "https://hentaiworld.tv";
  const HEADERS = {
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "Referer": BASE + "/",
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  };

  function decodeEntities(str) {
    if (!str) return "";
    return str
      .replace(/&#0*38;|&amp;/gi, "&")
      .replace(/&quot;/gi, '"')
      .replace(/&#0*39;|&apos;/gi, "'")
      .replace(/&lt;/gi, "<")
      .replace(/&gt;/gi, ">")
      .replace(/<[^>]+>/g, "")
      .trim();
  }

  function normalize(s) {
    return (s || "")
      .toLowerCase()
      .replace(/[^a-z0-9]/g, "");
  }

  function slugify(s) {
    return (s || "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");
  }

  function buildSearchQueries(meta) {
    const list = [
      meta.titles && meta.titles.english,
      meta.titles && meta.titles.romaji,
    ].filter(Boolean);

    const queries = [];
    for (const t of list) {
      const clean = t.replace(/\s+/g, " ").trim();
      if (clean && !queries.includes(clean)) queries.push(clean);
      const stripped = clean
        .replace(/\b(?:season|part|cour|stage|the animation|animation|vol\.?\s*\d+)\s*\d*\b/gi, "")
        .replace(/\b\d+(?:st|nd|rd|th)\s*(?:season|part)\b/gi, "")
        .replace(/\s+/g, " ")
        .trim();
      if (stripped && stripped !== clean && !queries.includes(stripped)) {
        queries.push(stripped);
      }
    }

    if (meta.titles && Array.isArray(meta.titles.synonyms)) {
      for (const syn of meta.titles.synonyms) {
        if (!syn) continue;
        const cleanSyn = syn.replace(/\s+/g, " ").trim();
        if (cleanSyn && !queries.includes(cleanSyn) && queries.length < 5) {
          queries.push(cleanSyn);
        }
      }
    }

    return queries;
  }

  function scoreCandidate(cand, meta) {
    let score = 0;
    const candNameNorm = normalize(cand.title);
    const candSlugNorm = normalize(cand.slug);

    const targetEn = normalize(meta.titles && meta.titles.english || "");
    const targetRom = normalize(meta.titles && meta.titles.romaji || "");
    const synonyms = (meta.titles && meta.titles.synonyms || []).map(normalize).filter(Boolean);

    if (targetEn && candNameNorm === targetEn) score += 1000;
    if (targetRom && candNameNorm === targetRom) score += 950;

    for (const syn of synonyms) {
      if (syn && candNameNorm === syn) {
        score += 900;
        break;
      }
    }

    const allTargets = [targetEn, targetRom, ...synonyms].filter(Boolean);
    for (const t of allTargets) {
      if (!t || t.length < 3) continue;
      if (candNameNorm.includes(t) || t.includes(candNameNorm)) {
        const ratio = Math.min(candNameNorm.length, t.length) / Math.max(candNameNorm.length, t.length);
        score += Math.round(500 * ratio);
      }
      if (candSlugNorm.includes(t) || t.includes(candSlugNorm)) {
        score += 100;
      }
    }

    return score;
  }

  function parseSearchCandidates(html) {
    const map = new Map();

    // 1. Parse from SSR matches array
    const ssrRegex = /\{kind:"series",name:"([^"]+)",slug:"([^"]+)"/g;
    let sm;
    while ((sm = ssrRegex.exec(html)) !== null) {
      const title = decodeEntities(sm[1]);
      const slug = sm[2];
      if (slug && !map.has(slug)) {
        map.set(slug, { slug: slug, title: title });
      }
    }

    // 2. Parse from HTML series anchor links
    const linkRegex = /<a\b[^>]*href=["']\/series\/([^"'/?#]+)["'][^>]*>([\s\S]*?)<\/a>/gi;
    let lm;
    while ((lm = linkRegex.exec(html)) !== null) {
      const slug = lm[1];
      const rawText = decodeEntities(lm[2]);
      if (slug && !map.has(slug)) {
        map.set(slug, { slug: slug, title: rawText || slug.replace(/-/g, " ") });
      }
    }

    return Array.from(map.values());
  }

  const HentaiWorldExtension = {
    id: "hentaiworld",
    name: "HentaiWorld",
    version: "1.0.0",
    versionCode: 1,
    author: "Aniways Community",
    audio: ["sub"],
    lang: "en",
    baseUrl: BASE,
    isAdult: true,
    description: "Watch free high quality 1080p uncensored and censored Hentai from HentaiWorld.",

    /**
     * Resolves episodes for the given anime media metadata.
     *
     * @param {Object} meta Media information from AniList
     * @returns {Promise<Array<Object>>}
     */
    async getEpisodes(meta) {
      if (meta && meta.isAdult === false) {
        return [];
      }

      const queries = buildSearchQueries(meta);
      let bestCandidate = null;
      let highestScore = 0;
      let targetSlug = null;

      for (const query of queries) {
        try {
          const searchUrl = BASE + "/search?q=" + encodeURIComponent(query);
          const res = await fetch(searchUrl, { headers: HEADERS });
          const html = await res.text();

          const candidates = parseSearchCandidates(html);
          for (const cand of candidates) {
            const sc = scoreCandidate(cand, meta);
            if (sc > highestScore) {
              highestScore = sc;
              bestCandidate = cand;
              targetSlug = cand.slug;
            }
          }

          if (highestScore >= 800) {
            break;
          }
        } catch (e) {
          console.warn("HentaiWorld search query error:", (e && e.message) || e);
        }
      }

      if (!targetSlug) {
        const fallback = (meta.titles && (meta.titles.romaji || meta.titles.english)) || "";
        targetSlug = slugify(fallback);
      }

      if (!targetSlug) return [];

      const episodes = [];
      try {
        const seriesUrl = BASE + "/series/" + targetSlug;
        const sRes = await fetch(seriesUrl, { headers: HEADERS });
        const sHtml = await sRes.text();

        // 1. Try parsing from structured SSR objects
        const epRegex = /\{id:"[^"]+",slug:"([^"]+)",title:"([^"]+)",thumbUrl:"([^"]+)"[^{}]*episodeNumber:(\d+)/g;
        let em;
        const seenNumbers = new Set();

        while ((em = epRegex.exec(sHtml)) !== null) {
          const epSlug = em[1];
          const epTitle = decodeEntities(em[2]);
          const epThumb = em[3];
          const epNum = Number(em[4]);

          if (seenNumbers.has(epNum)) continue;
          seenNumbers.add(epNum);

          episodes.push({
            number: epNum,
            title: epTitle || ("Episode " + epNum),
            ref: "videos/" + epSlug,
            image: epThumb || undefined,
            sub: true,
            dub: false,
          });
        }

        // 2. Fallback to HTML anchor links if SSR parsing was empty
        if (episodes.length === 0) {
          const linkRegex = /<a\b[^>]*href=["']\/videos\/([^"'/?#]+)["'][^>]*>([\s\S]*?)<\/a>/gi;
          let lm;
          let fallbackIndex = 1;

          while ((lm = linkRegex.exec(sHtml)) !== null) {
            const epSlug = lm[1];
            const linkText = decodeEntities(lm[2]);
            const numMatch = epSlug.match(/episode-(\d+)/i) || linkText.match(/episode\s*(\d+)/i);
            const epNum = numMatch ? Number(numMatch[1]) : fallbackIndex;

            if (seenNumbers.has(epNum)) continue;
            seenNumbers.add(epNum);

            episodes.push({
              number: epNum,
              title: linkText || ("Episode " + epNum),
              ref: "videos/" + epSlug,
              sub: true,
              dub: false,
            });
            fallbackIndex++;
          }
        }

        episodes.sort(function (a, b) {
          return a.number - b.number;
        });
      } catch (err) {
        console.warn("HentaiWorld getEpisodes error:", (err && err.message) || err);
      }

      return episodes;
    },

    /**
     * Resolves playable video stream URLs and subtitles for a specific episode.
     *
     * @param {string} episodeRef The 'ref' string returned in getEpisodes
     * @param {"sub"|"dub"} audio Requested audio track
     * @returns {Promise<{ streams: Array<Object> }>}
     */
    async getStreams(episodeRef, audio) {
      const streams = [];

      try {
        const episodeUrl = episodeRef.startsWith("http")
          ? episodeRef
          : (BASE + (episodeRef.startsWith("/") ? "" : "/") + episodeRef);

        const res = await fetch(episodeUrl, { headers: HEADERS });
        const html = await res.text();

        const hlsMatch = html.match(/hlsUrl\s*:\s*["']([^"']+)["']/i);
        const mp4Match = html.match(/mp4Url\s*:\s*["']([^"']+)["']/i);

        if (hlsMatch && hlsMatch[1]) {
          const hlsUrl = hlsMatch[1].replace(/\\\//g, "/");
          streams.push({
            url: hlsUrl,
            type: "hls",
            server: "HentaiWorld · HLS (Multi-Quality)",
            quality: "auto",
            headers: {
              "Referer": BASE + "/",
              "User-Agent": HEADERS["User-Agent"],
            },
          });
        }

        if (mp4Match && mp4Match[1]) {
          const mp4Url = mp4Match[1].replace(/\\\//g, "/");
          streams.push({
            url: mp4Url,
            type: "mp4",
            server: "HentaiWorld · Direct MP4 (1080p)",
            quality: "1080p",
            headers: {
              "Referer": BASE + "/",
              "User-Agent": HEADERS["User-Agent"],
            },
          });
        }

        // Fallback: search for any cdn.hentaiworld.tv stream URLs
        if (streams.length === 0) {
          const cdnHlsMatch = html.match(/(https:\/\/cdn\.hentaiworld\.tv\/videos\/[^"'\s]+\/master\.m3u8)/i);
          const cdnMp4Match = html.match(/(https:\/\/cdn\.hentaiworld\.tv\/videos\/[^"'\s]+\/video\.mp4)/i);

          if (cdnHlsMatch) {
            streams.push({
              url: cdnHlsMatch[1],
              type: "hls",
              server: "HentaiWorld · HLS (Multi-Quality)",
              quality: "auto",
              headers: {
                "Referer": BASE + "/",
                "User-Agent": HEADERS["User-Agent"],
              },
            });
          }
          if (cdnMp4Match) {
            streams.push({
              url: cdnMp4Match[1],
              type: "mp4",
              server: "HentaiWorld · Direct MP4 (1080p)",
              quality: "1080p",
              headers: {
                "Referer": BASE + "/",
                "User-Agent": HEADERS["User-Agent"],
              },
            });
          }
        }
      } catch (e) {
        console.warn("HentaiWorld getStreams error:", (e && e.message) || e);
      }

      return {
        streams: streams,
      };
    },
  };

  (globalThis.registerExtension || registerExtension)(HentaiWorldExtension);
})();

