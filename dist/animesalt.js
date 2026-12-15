/**
 * AnimeSalt Extension for Aniways
 * Multi-Indian-audio (Hindi, Tamil, Telugu, English) direct HLS streams via Nekomux.
 */
(function () {
  const BASE = "https://animesalt.at";
  const UA =
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

  function makeHeaders(referer) {
    return {
      Accept:
        "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
      "Accept-Language": "en-US,en;q=0.9",
      Referer: referer || BASE + "/",
      "User-Agent": UA,
    };
  }

  function decodeHtml(str) {
    return (str || "")
      .replace(/&amp;/g, "&")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&quot;/g, '"')
      .replace(/&#0*39;|&apos;/g, "'")
      .replace(/&#(\d+);/g, function (_, n) {
        return String.fromCharCode(parseInt(n, 10));
      })
      .replace(/<[^>]+>/g, "")
      .replace(/\s+/g, " ")
      .trim();
  }

  function base64Decode(b64) {
    if (typeof atob === "function") {
      try {
        return atob(b64);
      } catch (e) {}
    }
    const chars =
      "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let str = (b64 || "").replace(/[^A-Za-z0-9+/=]/g, "");
    let out = "";
    let i = 0;
    while (i < str.length) {
      const e1 = chars.indexOf(str[i++]);
      const e2 = chars.indexOf(str[i++]);
      const e3 = chars.indexOf(str[i++]);
      const e4 = chars.indexOf(str[i++]);
      const c1 = (e1 << 2) | (e2 >> 4);
      const c2 = ((e2 & 15) << 4) | (e3 >> 2);
      const c3 = ((e3 & 3) << 6) | e4;
      out += String.fromCharCode(c1);
      if (e3 !== -1 && str[i - 2] !== "=") out += String.fromCharCode(c2);
      if (e4 !== -1 && str[i - 1] !== "=") out += String.fromCharCode(c3);
    }
    return out;
  }

  function normalize(s) {
    return (s || "").toLowerCase().replace(/[^a-z0-9]/g, "");
  }

  function getAttr(tag, name) {
    const m = tag.match(new RegExp(name + "\\s*=\\s*['\"]([^'\"]*)['\"]", "i"));
    return m ? m[1] : null;
  }

  function detectSeasonNumber(meta) {
    const all = [
      meta.titles && meta.titles.english,
      meta.titles && meta.titles.romaji,
    ]
      .concat((meta.titles && meta.titles.synonyms) || [])
      .filter(Boolean)
      .join(" ")
      .toLowerCase();

    const m1 = all.match(/(?:season|s)\s*(\d+)/i);
    if (m1) return parseInt(m1[1], 10);

    const m2 = all.match(/(\d+)(?:st|nd|rd|th)\s+season/i);
    if (m2) return parseInt(m2[1], 10);

    const m3 = all.match(/\bpart\s*(\d+)/i);
    if (m3) return parseInt(m3[1], 10);

    return 1;
  }

  function stripSeasonModifiers(title) {
    return (title || "")
      .replace(/\b(?:season|s)\s*\d+\b/gi, "")
      .replace(/\b\d+(?:st|nd|rd|th)\s+season\b/gi, "")
      .replace(/\bpart\s*\d+\b/gi, "")
      .replace(/[:\-–]+/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  function scoreCandidate(hit, meta) {
    let score = 0;
    const candNorm = normalize(hit.title);
    const slugNorm = normalize(hit.slug.replace(/-/g, " "));
    const titles = [
      meta.titles && meta.titles.english,
      meta.titles && meta.titles.romaji,
    ]
      .concat((meta.titles && meta.titles.synonyms) || [])
      .filter(Boolean);

    for (const t of titles) {
      const normT = normalize(t);
      const normStripped = normalize(stripSeasonModifiers(t));
      if (!normT) continue;
      if (candNorm === normT || slugNorm === normT) score += 1000;
      else if (
        normStripped &&
        (candNorm === normStripped || slugNorm === normStripped)
      )
        score += 850;
      else if (candNorm.includes(normT) || normT.includes(candNorm)) {
        score += 300;
        if (candNorm.length > normT.length) {
          score -= Math.min(200, (candNorm.length - normT.length) * 8);
        }
      } else if (
        normStripped.length >= 4 &&
        (candNorm.includes(normStripped) || normStripped.includes(candNorm))
      ) {
        score += 200;
      }
      const colonHead = t.includes(":") ? normalize(t.split(":")[0]) : "";
      if (colonHead.length >= 4 && (candNorm === colonHead || slugNorm === colonHead)) {
        score += 500;
      }
    }

    const fmt = (meta.format || "").toUpperCase();
    const isMovieMeta = fmt === "MOVIE";
    const isMovieHit = /movie/i.test(hit.type) || /movie/i.test(hit.title);
    if (isMovieMeta && isMovieHit) score += 300;
    if (isMovieMeta && !isMovieHit) score -= 400;
    if (fmt && !isMovieMeta && isMovieHit) score -= 800;
    if (!fmt && isMovieHit) score -= 250;

    return score;
  }

  function parseSearchHits(html) {
    const hits = [];
    const seen = new Set();
    const artRegex = /<article\s+[^>]*class=["'][^"']*\b(?:post|bs)\b[^"']*["'][^>]*>([\s\S]*?)<\/article>/gi;
    let m;
    while ((m = artRegex.exec(html)) !== null) {
      const block = m[1];
      const hrefMatch = block.match(
        /href=["'](https?:\/\/[^"']*\/(series|movies?|anime)\/([^/?#"']+)\/?)["']/i
      );
      if (!hrefMatch) continue;
      const url = hrefMatch[1];
      const rawKind = hrefMatch[2].toLowerCase();
      const slug = hrefMatch[3];
      if (seen.has(url)) continue;
      seen.add(url);

      const h2Match = block.match(/<h2[^>]*>([\s\S]*?)<\/h2>/i);
      const ariaMatch = block.match(/aria-label=["']([^"']+)["']/i);
      const typeMatch = block.match(
        /<div[^>]*class=["'][^"']*typez[^"']*["'][^>]*>([\s\S]*?)<\/div>/i
      );
      const title = decodeHtml(
        h2Match ? h2Match[1] : ariaMatch ? ariaMatch[1] : slug.replace(/-/g, " ")
      );
      const type =
        decodeHtml(typeMatch ? typeMatch[1] : "") ||
        (rawKind.startsWith("movie") ? "Movie" : "TV");
      if (!title) continue;
      hits.push({ url: url, slug: slug, title: title, type: type });
    }
    return hits;
  }

  function parseEpisodeArticles(html) {
    const eps = [];
    const seen = new Set();
    const artRegex = /<article\s+[^>]*class=["'][^"']*\bepisodes\b[^"']*["'][^>]*>([\s\S]*?)<\/article>/gi;
    let m;
    while ((m = artRegex.exec(html)) !== null) {
      const block = m[1];
      const hrefMatch =
        block.match(/<a\s+[^>]*class=["'][^"']*\blnk-blk\b[^"']*["'][^>]*href=["']([^"']+)["']/i) ||
        block.match(/<a\s+[^>]*href=["']([^"']+)["']/i);
      if (!hrefMatch) continue;
      const numMatch = block.match(/<span[^>]*class=["'][^"']*num-epi[^"']*["'][^>]*>([^<]+)<\/span>/i);
      const h2Match = block.match(/<h2[^>]*>([\s\S]*?)<\/h2>/i);
      const num = numMatch ? parseInt(decodeHtml(numMatch[1]), 10) : NaN;
      if (!isFinite(num) || seen.has(num)) continue;
      seen.add(num);
      eps.push({
        number: num,
        title: decodeHtml(h2Match ? h2Match[1] : "") || "Episode " + num,
        ref: hrefMatch[1],
        sub: false,
        dub: true,
      });
    }
    return eps.sort(function (a, b) {
      return a.number - b.number;
    });
  }

  function parseSeasonEpisodes(html, targetSeason) {
    const tempListMatch = html.match(
      /<ul[^>]*id=["']episode_by_temp["'][^>]*>([\s\S]*?)<\/ul>/i
    );
    if (tempListMatch) {
      const eps = parseEpisodeArticles(tempListMatch[1]);
      if (eps.length > 0) return eps;
    }
    const seasonIds = {};
    const btnRegex =
      /<button\s+[^>]*class=["'][^"']*asc-eptab-btn[^"']*["'][^>]*>([\s\S]*?)<\/button>/gi;
    let bm;
    let bIdx = 0;
    while ((bm = btnRegex.exec(html)) !== null) {
      const sid = getAttr(bm[0], "data-season");
      if (!sid) continue;
      bIdx++;
      const label = decodeHtml(bm[1]);
      const nm = label.match(/season\s*(\d+)/i);
      const sNum = nm ? parseInt(nm[1], 10) : bIdx;
      seasonIds[sNum] = sid;
    }

    const targetId = seasonIds[targetSeason] || seasonIds[1];
    const panelSplit = html.split(
      /<div\s+([^>]*class=["'][^"']*asc-eptab-panel[^"']*["'][^>]*)>/i
    );
    const panels = [];
    for (let i = 1; i + 1 < panelSplit.length; i += 2) {
      const attrsStr = panelSplit[i];
      const rawBody = panelSplit[i + 1];
      const sidMatch = attrsStr.match(/data-season=["']([^"']+)["']/i);
      const endIdx = rawBody.search(
        /<\/section\b|<div\s+[^>]*class=["'][^"']*bixbox/i
      );
      panels.push({
        seasonId: sidMatch ? sidMatch[1] : "",
        inner: endIdx === -1 ? rawBody : rawBody.slice(0, endIdx),
      });
    }

    let chosenPanel = null;
    if (targetId) {
      chosenPanel = panels.find(function (p) {
        return p.seasonId === targetId;
      });
    }
    if (!chosenPanel && panels.length > 0) {
      chosenPanel = panels[0];
    }
    const panelHtml = chosenPanel ? chosenPanel.inner : null;

    const eps = [];
    const seen = new Set();

    if (panelHtml) {
      const cardRegex =
        /<a\s+[^>]*class=["'][^"']*asc-epcard[^"']*["'][^>]*>([\s\S]*?)<\/a>/gi;
      let cm;
      while ((cm = cardRegex.exec(panelHtml)) !== null) {
        const href = getAttr(cm[0], "href");
        if (!href) continue;
        const numMatch = cm[1].match(
          /<span[^>]*class=["'][^"']*asc-epnum[^"']*["'][^>]*>([^<]+)<\/span>/i
        );
        const titleMatch = cm[1].match(
          /<div[^>]*class=["'][^"']*asc-eptitle[^"']*["'][^>]*>([\s\S]*?)<\/div>/i
        );
        const num = numMatch ? parseInt(decodeHtml(numMatch[1]), 10) : NaN;
        if (!isFinite(num) || seen.has(num)) continue;
        seen.add(num);
        eps.push({
          number: num,
          title: decodeHtml(titleMatch ? titleMatch[1] : "") || "Episode " + num,
          ref: href,
          sub: false,
          dub: true,
        });
      }
    }

    // Fallback to standard .eplister
    if (eps.length === 0) {
      const listMatch = html.match(
        /<div[^>]*class=["'][^"']*eplister[^"']*["'][^>]*>([\s\S]*?)<\/div>\s*<\/div>/i
      );
      if (listMatch) {
        const aRegex = /<a\s+[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
        let am;
        while ((am = aRegex.exec(listMatch[1])) !== null) {
          const href = am[1];
          if (!href || href === "#") continue;
          const nm = am[2].match(
            /<div[^>]*class=["'][^"']*epl-num[^"']*["'][^>]*>([\s\S]*?)<\/div>/i
          );
          const tm = am[2].match(
            /<div[^>]*class=["'][^"']*epl-title[^"']*["'][^>]*>([\s\S]*?)<\/div>/i
          );
          const num = nm ? parseInt(decodeHtml(nm[1]), 10) : NaN;
          if (!isFinite(num) || seen.has(num)) continue;
          seen.add(num);
          eps.push({
            number: num,
            title: decodeHtml(tm ? tm[1] : "") || "Episode " + num,
            ref: href,
            sub: false,
            dub: true,
          });
        }
      }
    }

    return eps.sort(function (a, b) {
      return a.number - b.number;
    });
  }

  function extractNekomuxId(epHtml) {
    const direct = epHtml.match(
      /player\.nekomux\.com(?:%2F|\/)episode(?:%2F|\/)(\d+)/i
    );
    if (direct) return direct[1];

    const btnRegex = /loadMi\(\{\s*value:\s*["']([^"']+)["']\s*\}\)/gi;
    let m;
    while ((m = btnRegex.exec(epHtml)) !== null) {
      try {
        const decoded = base64Decode(m[1]);
        const hit = decoded.match(
          /player\.nekomux\.com(?:%2F|\/)episode(?:%2F|\/)(\d+)/i
        );
        if (hit) return hit[1];
      } catch (e) {}
    }
    return null;
  }

  const AnimeSaltExtension = {
    id: "animesalt",
    name: "AnimeSalt",
    version: "1.0.3",
    versionCode: 4,
    author: "Aniways Community",
    baseUrl: BASE,
    audio: ["dub"],
    lang: "hi",
    isAdult: false,
    description:
      "Multi-Indian-audio (Hindi, Tamil, Telugu, English) direct HLS streams from AnimeSalt.",

    async getEpisodes(meta) {
      const targetSeason = detectSeasonNumber(meta);
      const rawTitles = [
        meta.titles && meta.titles.english,
        meta.titles && meta.titles.romaji,
      ]
        .concat((meta.titles && meta.titles.synonyms) || [])
        .filter(Boolean);

      const queries = [];
      const seenQ = new Set();
      for (const t of rawTitles) {
        const colonHead = t.includes(":") ? t.split(":")[0].trim() : "";
        for (const q of [stripSeasonModifiers(t), t, colonHead]) {
          const k = q.toLowerCase().trim();
          if (k && k.length >= 3 && !seenQ.has(k)) {
            seenQ.add(k);
            queries.push(q.trim());
          }
        }
      }

      let bestHit = null;
      let bestScore = -9999;

      for (const query of queries.slice(0, 3)) {
        try {
          const res = await fetch(
            BASE + "/?s=" + encodeURIComponent(query),
            { headers: makeHeaders(BASE + "/") }
          );
          const html = await res.text();
          const hits = parseSearchHits(html);
          for (const h of hits) {
            const sc = scoreCandidate(h, meta);
            if (sc > bestScore) {
              bestScore = sc;
              bestHit = h;
            }
          }
          if (bestScore >= 1000) break;
        } catch (e) {
          console.warn("[AnimeSalt] Search failed for", query, e);
        }
      }

      if (!bestHit || bestScore < 200) {
        return [];
      }

      try {
        const seriesRes = await fetch(bestHit.url, {
          headers: makeHeaders(BASE + "/"),
        });
        const seriesHtml = await seriesRes.text();

        let eps = [];
        if (targetSeason > 1) {
          const btnRegex = /<a\b[^>]*class=["'][^"']*\bsel-temp\b[^"']*["'][^>]*>/gi;
          let bm;
          while ((bm = btnRegex.exec(seriesHtml)) !== null) {
            if (
              getAttr(bm[0], "data-season") === String(targetSeason) &&
              !/\bactive\b/i.test(bm[0])
            ) {
              try {
                const sRes = await fetch(
                  BASE + "/ajax/series/" + encodeURIComponent(bestHit.slug) + "/season/" + targetSeason,
                  {
                    headers: {
                      Accept: "text/html",
                      "X-Requested-With": "XMLHttpRequest",
                      Referer: bestHit.url,
                      "User-Agent": UA,
                    },
                  }
                );
                if (sRes.ok) eps = parseEpisodeArticles(await sRes.text());
              } catch (_) {}
              break;
            }
          }
        }

        if (eps.length === 0) eps = parseSeasonEpisodes(seriesHtml, targetSeason);
        if (eps.length === 0 && extractNekomuxId(seriesHtml)) {
          eps = [
            {
              number: 1,
              title: bestHit.title,
              ref: bestHit.url,
              sub: false,
              dub: true,
            },
          ];
        }
        return eps;
      } catch (e) {
        console.error("[AnimeSalt] getEpisodes error:", e);
        return [];
      }
    },

    async getStreams(episodeRef, audio) {
      try {
        const epRes = await fetch(episodeRef, {
          headers: makeHeaders(BASE + "/"),
        });
        const epHtml = await epRes.text();
        const nekomuxId = extractNekomuxId(epHtml);
        if (!nekomuxId) return { streams: [] };

        const embedUrl = "https://player.nekomux.com/episode/" + nekomuxId;
        const embedRes = await fetch(embedUrl, {
          headers: makeHeaders(BASE + "/"),
        });
        const embedHtml = await embedRes.text();
        const resolvedEmbedUrl = embedRes.url || embedUrl;
        const dsMatch = embedHtml.match(/data-source=["']([^"']+)["']/i);
        const sourceUrl = dsMatch
          ? dsMatch[1]
          : resolvedEmbedUrl.replace(/\/+$/, "") + "/source";

        const srcRes = await fetch(sourceUrl, {
          headers: {
            Accept: "application/json, text/plain, */*",
            Referer: resolvedEmbedUrl,
            "User-Agent": UA,
          },
        });
        const srcJson = await srcRes.json();
        if (!srcJson || !srcJson.ok || !srcJson.url) {
          return { streams: [] };
        }

        return {
          streams: [
            {
              url: srcJson.url,
              type: "hls",
              server: "AnimeSalt Multi (Nekomux)",
              quality: "auto",
              headers: {
                Referer: "https://player.nekomux.com/",
                "User-Agent": UA,
              },
            },
          ],
        };
      } catch (e) {
        console.error("[AnimeSalt] getStreams error:", e);
        return { streams: [] };
      }
    },
  };

  registerExtension(AnimeSaltExtension);
})();

