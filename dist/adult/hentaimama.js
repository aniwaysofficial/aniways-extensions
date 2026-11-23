/**
 * HentaiMama Extension for Aniways
 * Version: 1.0.0
 * Audio: Sub
 * Adult / 18+: true
 */
(function () {
  const BASE = "https://hentaimama.io";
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
    const candAltNorm = normalize(cand.altTitle);
    const candSlugNorm = normalize(cand.slug);

    const targetEn = normalize(meta.titles && meta.titles.english || "");
    const targetRom = normalize(meta.titles && meta.titles.romaji || "");
    const synonyms = (meta.titles && meta.titles.synonyms || []).map(normalize).filter(Boolean);

    if (targetEn && (candNameNorm === targetEn || candAltNorm === targetEn)) score += 1000;
    if (targetRom && (candNameNorm === targetRom || candAltNorm === targetRom)) score += 950;

    for (const syn of synonyms) {
      if (syn && (candNameNorm === syn || candAltNorm === syn)) {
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

    if (meta.year && cand.year) {
      const targetYear = Number(meta.year);
      const candYear = Number(cand.year);
      if (Number.isFinite(targetYear) && Number.isFinite(candYear)) {
        if (targetYear === candYear) {
          score += 250;
        } else if (Math.abs(targetYear - candYear) > 1) {
          score -= 200;
        }
      }
    }

    return score;
  }

  function parseCards(html) {
    const cards = [];
    const articleRegex = /<article\b[^>]*class=["'][^"']*series-card[^"']*["'][^>]*>([\s\S]*?)<\/article>/gi;
    let match;

    while ((match = articleRegex.exec(html)) !== null) {
      const block = match[1];

      const titleMatch = block.match(/<h3\b[^>]*class=["'][^"']*sc-title[^"']*["'][^>]*>\s*<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/i);
      if (!titleMatch) continue;

      const rawUrl = titleMatch[1];
      const rawTitle = titleMatch[2];

      const slugMatch = rawUrl.match(/\/tvshows\/([^/]+)/i);
      const slug = slugMatch ? slugMatch[1] : "";
      if (!slug) continue;

      const altMatch = block.match(/<div\b[^>]*class=["'][^"']*sc-alt[^"']*["'][^>]*>([\s\S]*?)<\/div>/i);
      const yearMatch = block.match(/<span\b[^>]*class=["'][^"']*sc-tag[^"']*["'][^>]*>(\d{4})<\/span>/i);
      const posterMatch = block.match(/<a\b[^>]*class=["'][^"']*sc-poster[^"']*["'][^>]*>\s*<img\b[^>]*src=["']([^"']+)["']/i);

      cards.push({
        slug: slug,
        url: rawUrl,
        title: decodeEntities(rawTitle),
        altTitle: altMatch ? decodeEntities(altMatch[1]) : "",
        year: yearMatch ? yearMatch[1] : null,
        poster: posterMatch ? posterMatch[1] : null,
      });
    }

    return cards;
  }

  const HentaiMamaExtension = {
    id: "hentaimama",
    name: "HentaiMama",
    version: "1.0.0",
    versionCode: 1,
    author: "Aniways Community",
    audio: ["sub"],
    lang: "en",
    baseUrl: BASE,
    isAdult: true,
    description: "Watch Hentai in HD with English subtitles from HentaiMama.",

    /**
     * Resolves episodes for the given anime media metadata.
     *
     * @param {Object} meta Media information from AniList
     * @returns {Promise<Array<Object>>}
     */
    async getEpisodes(meta) {
      // If metadata explicitly indicates non-adult media, skip querying adult provider
      if (meta && meta.isAdult === false) {
        return [];
      }

      const queries = buildSearchQueries(meta);
      let bestCandidate = null;
      let highestScore = 0;
      let targetSlug = null;

      for (const query of queries) {
        try {
          const ajaxUrl = BASE + "/wp-admin/admin-ajax.php?action=dt_search_cards&q=" + encodeURIComponent(query);
          const res = await fetch(ajaxUrl, { headers: HEADERS });
          const html = await res.text();

          let candidates = parseCards(html);

          // Fallback to standard search if AJAX returned nothing
          if (candidates.length === 0) {
            const pageUrl = BASE + "/?s=" + encodeURIComponent(query);
            const pageRes = await fetch(pageUrl, { headers: HEADERS });
            const pageHtml = await pageRes.text();
            candidates = parseCards(pageHtml);
          }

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
          console.warn("HentaiMama search query error:", (e && e.message) || e);
        }
      }

      if (!targetSlug) {
        const fallback = (meta.titles && (meta.titles.romaji || meta.titles.english)) || "";
        targetSlug = slugify(fallback);
      }

      if (!targetSlug) return [];

      const episodes = [];
      try {
        const seriesUrl = BASE + "/tvshows/" + targetSlug + "/";
        const sRes = await fetch(seriesUrl, { headers: HEADERS });
        const sHtml = await sRes.text();

        const itemRegex = /<a\b[^>]*class=["'][^"']*dt-se-item[^"']*["'][^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
        let epMatch;
        let index = 1;

        while ((epMatch = itemRegex.exec(sHtml)) !== null) {
          const epUrl = epMatch[1];
          const epBlock = epMatch[2];

          const numMatch = epBlock.match(/<b\b[^>]*class=["'][^"']*dt-se-num[^"']*["'][^>]*>\s*(?:EP|Episode)?\s*(\d+)/i) ||
            epUrl.match(/episode-(\d+)/i);
          const epNum = numMatch ? Number(numMatch[1]) : index;

          const titleMatch = epBlock.match(/<b\b[^>]*class=["'][^"']*dt-se-title[^"']*["'][^>]*>([\s\S]*?)<\/b>/i);
          const epTitle = titleMatch ? decodeEntities(titleMatch[1]) : ("Episode " + epNum);

          const thumbMatch = epBlock.match(/<span\b[^>]*class=["'][^"']*dt-se-thumb[^"']*["'][^>]*>\s*<img\b[^>]*src=["']([^"']+)["']/i);
          const epThumb = thumbMatch ? thumbMatch[1] : undefined;

          // Normalize episode ref
          let ref = epUrl;
          if (ref.startsWith(BASE)) {
            ref = ref.substring(BASE.length);
          }
          if (ref.startsWith("/")) {
            ref = ref.substring(1);
          }

          episodes.push({
            number: epNum,
            title: epTitle,
            ref: ref,
            image: epThumb,
            sub: true,
            dub: false,
          });

          index++;
        }

        episodes.sort(function (a, b) {
          return a.number - b.number;
        });
      } catch (err) {
        console.warn("HentaiMama getEpisodes error:", (err && err.message) || err);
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
      const seenUrls = new Set();

      try {
        const episodeUrl = episodeRef.startsWith("http")
          ? episodeRef
          : (BASE + (episodeRef.startsWith("/") ? "" : "/") + episodeRef);

        const res = await fetch(episodeUrl, { headers: HEADERS });
        const html = await res.text();

        // 1. Extract postId
        const postMatch = html.match(/action:\s*['"]get_player_contents['"],\s*a:\s*['"](\d+)['"]/i) ||
          html.match(/name=['"]idpost['"]\s+value=['"](\d+)['"]/i) ||
          html.match(/data-post-id=['"](\d+)['"]/i) ||
          html.match(/postid-(\d+)/i);

        const postId = postMatch ? postMatch[1] : null;

        // 2. Extract option mirror indexes
        const optionIndexes = [];
        const optRegex = /href=['"]#option-(\d+)['"]/gi;
        let om;
        while ((om = optRegex.exec(html)) !== null) {
          const idx = Number(om[1]);
          if (!optionIndexes.includes(idx)) {
            optionIndexes.push(idx);
          }
        }

        if (postId && optionIndexes.length > 0) {
          // Fetch up to 3 player mirror options (e.g. HLS, direct MP4)
          for (const opt of optionIndexes.slice(0, 3)) {
            try {
              const ajaxUrl = BASE + "/wp-admin/admin-ajax.php";
              const playerRes = await fetch(ajaxUrl, {
                method: "POST",
                headers: Object.assign({}, HEADERS, {
                  "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8",
                  "Referer": episodeUrl,
                  "X-Requested-With": "XMLHttpRequest",
                }),
                body: "action=get_player_contents&a=" + encodeURIComponent(postId) + "&i=" + encodeURIComponent(opt),
              });

              const playerRaw = await playerRes.text();
              let iframeSrc = null;

              try {
                const parsed = JSON.parse(playerRaw);
                if (Array.isArray(parsed)) {
                  for (const entry of parsed) {
                    if (typeof entry === "string" && entry.includes("<iframe")) {
                      const m = entry.match(/src=["']([^"']+)["']/i);
                      if (m) {
                        iframeSrc = m[1].replace(/&#0*38;|&amp;/gi, "&");
                        break;
                      }
                    }
                  }
                }
              } catch (_) {
                const directMatch = playerRaw.match(/src=["']([^"']+)["']/i);
                if (directMatch) {
                  iframeSrc = directMatch[1].replace(/&#0*38;|&amp;/gi, "&");
                }
              }

              if (!iframeSrc) continue;

              // If internal dt_embed player, fetch and extract jwplayer sources
              if (iframeSrc.includes("dt_embed") || iframeSrc.includes("hentaimama.io")) {
                const embedUrl = iframeSrc.startsWith("http") ? iframeSrc : (BASE + iframeSrc);
                const embedRes = await fetch(embedUrl, {
                  headers: Object.assign({}, HEADERS, { "Referer": episodeUrl }),
                });
                const embedHtml = await embedRes.text();

                // Extract JWPlayer sources array: sources: [{file: "...", ...}]
                const sourcesMatch = embedHtml.match(/sources:\s*(\[[\s\S]*?\])\s*,\s*(?:tracks|advertising|image|width)/i) ||
                  embedHtml.match(/sources:\s*(\[[\s\S]*?\])/i);

                if (sourcesMatch) {
                  const sourcesBlock = sourcesMatch[1];
                  let sourceItems = null;

                  try {
                    sourceItems = JSON.parse(sourcesBlock);
                  } catch (_) {
                    // Fallback to regex parser if JSON.parse fails
                    const itemRegex = /\{[^{}]*["']?file["']?\s*:\s*["']([^"']+)["'][^{}]*\}/gi;
                    let sm;
                    sourceItems = [];
                    while ((sm = itemRegex.exec(sourcesBlock)) !== null) {
                      const itemStr = sm[0];
                      const fileMatch = itemStr.match(/["']?file["']?\s*:\s*["']([^"']+)["']/i);
                      const labelMatch = itemStr.match(/["']?label["']?\s*:\s*["']([^"']+)["']/i);
                      const typeMatch = itemStr.match(/["']?type["']?\s*:\s*["']([^"']+)["']/i);
                      if (fileMatch) {
                        sourceItems.push({
                          file: fileMatch[1],
                          label: labelMatch ? labelMatch[1] : undefined,
                          type: typeMatch ? typeMatch[1] : undefined,
                        });
                      }
                    }
                  }

                  if (Array.isArray(sourceItems)) {
                    for (const item of sourceItems) {
                      if (!item || !item.file) continue;
                      const fileUrl = String(item.file).replace(/\\\//g, "/");
                      if (seenUrls.has(fileUrl)) continue;
                      seenUrls.add(fileUrl);

                      const isHls = fileUrl.includes(".m3u8") || (item.type && item.type === "hls");
                      const quality = item.label ? item.label : (isHls ? "auto" : "1080p");
                      const serverTag = isHls ? "HentaiMama · HLS" : ("HentaiMama · MP4 (" + quality + ")");

                      streams.push({
                        url: fileUrl,
                        type: isHls ? "hls" : "mp4",
                        server: serverTag,
                        quality: quality,
                        headers: {
                          "Referer": BASE + "/",
                          "User-Agent": HEADERS["User-Agent"],
                        },
                      });
                    }
                  }
                }
              } else {
                // External embed provider
                if (!seenUrls.has(iframeSrc)) {
                  seenUrls.add(iframeSrc);
                  streams.push({
                    url: iframeSrc,
                    type: "embed",
                    server: "HentaiMama · Embed",
                    quality: "auto",
                    headers: {
                      "Referer": BASE + "/",
                    },
                  });
                }
              }
            } catch (err) {
              console.warn("HentaiMama option extraction error:", (err && err.message) || err);
            }
          }
        }
      } catch (e) {
        console.warn("HentaiMama getStreams error:", (e && e.message) || e);
      }

      return {
        streams: streams,
      };
    },
  };

  (globalThis.registerExtension || registerExtension)(HentaiMamaExtension);
})();
