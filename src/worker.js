// First-party cookieless event collector for repos-app.com.
// Static files are served directly by Cloudflare Static Assets (zero Worker invocations).
// Only POST /e (and 404 fallbacks) run here.

const SITE = "repos";
const ALLOWED_EVENTS = new Set(["view", "click", "scroll", "section", "faq", "motion", "leave"]);
const BOT_RE =
  /bot|crawler|spider|slurp|headless|lighthouse|pagespeed|curl\/|wget\/|python-|go-http|httpclient|axios|node-fetch|undici|facebookexternalhit|twitterbot|slackbot|discordbot|whatsapp|telegrambot|applebot|bingpreview|yandex|baidu|duckduckbot|semrush|ahrefs|mj12bot|dotbot|petalbot|bytespider|gptbot|claudebot|oai-searchbot/i;

function clean(value, max = 64) {
  if (typeof value !== "string") return "";
  return value.replace(/[\x00-\x1f\x7f]/g, "").trim().slice(0, max);
}

function cleanPath(value) {
  const s = clean(value, 128).split(/[?#]/)[0].toLowerCase();
  if (!s || !s.startsWith("/")) return "/";
  return s.length > 1 ? s.replace(/\/+$/, "") : "/";
}

function cleanNum(value, min, max) {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  return Math.min(max, Math.max(min, n));
}

function parseClient(headers, vw) {
  const ua = headers.get("user-agent") || "";
  const chPlatform = (headers.get("sec-ch-ua-platform") || "").replace(/"/g, "").toLowerCase();
  const chMobile = headers.get("sec-ch-ua-mobile") === "?1";

  let os = "other";
  if (chPlatform === "macos" || (!chPlatform && /Mac OS X|Macintosh/i.test(ua) && !/iPhone|iPad|iPod/i.test(ua))) {
    os = "macos";
  } else if (chPlatform === "windows" || (!chPlatform && /Windows/i.test(ua))) {
    os = "windows";
  } else if (chPlatform === "ios" || /iPhone|iPad|iPod/i.test(ua)) {
    os = "ios";
  } else if (chPlatform === "android" || /Android/i.test(ua)) {
    os = "android";
  } else if (chPlatform === "chrome os" || /CrOS/i.test(ua)) {
    os = "chromeos";
  } else if (chPlatform === "linux" || /Linux/i.test(ua)) {
    os = "linux";
  }

  let browser = "other";
  if (/Edg\//i.test(ua)) browser = "edge";
  else if (/OPR\/|Opera/i.test(ua)) browser = "opera";
  else if (/Firefox\/|FxiOS\//i.test(ua)) browser = "firefox";
  else if (/Chrome\/|CriOS\//i.test(ua)) browser = "chrome";
  else if (/Safari\//i.test(ua)) browser = "safari";

  let device = "desktop";
  if (/iPad|Tablet/i.test(ua) || (/Android/i.test(ua) && !/Mobile/i.test(ua))) {
    device = "tablet";
  } else if (chMobile || /iPhone|iPod|Mobile|Windows Phone/i.test(ua) || (os === "android" && vw > 0 && vw < 640)) {
    device = "mobile";
  }

  const eligible = os === "macos" || os === "windows" ? 1 : 0;
  return { os, browser, device, eligible, isBot: !ua || BOT_RE.test(ua) };
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname !== "/e") {
      return env.ASSETS.fetch(request);
    }

    if (request.method !== "POST") {
      return new Response(null, { status: 405, headers: { Allow: "POST" } });
    }

    const origin = request.headers.get("origin");
    if (origin !== url.origin) {
      return new Response(null, { status: 403 });
    }

    const fetchSite = request.headers.get("sec-fetch-site");
    if (fetchSite && fetchSite !== "same-origin") {
      return new Response(null, { status: 403 });
    }

    const text = await request.text();
    if (!text || text.length > 8192) {
      return new Response(null, { status: 400 });
    }

    let payload;
    try {
      payload = JSON.parse(text);
    } catch {
      return new Response(null, { status: 400 });
    }

    if (!payload || !Array.isArray(payload.events) || payload.events.length === 0) {
      return new Response(null, { status: 400 });
    }

    const vw = Math.round(cleanNum(payload.vw, 0, 10000) / 50) * 50;
    const client = parseClient(request.headers, vw);
    if (client.isBot) {
      return new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });
    }

    const path = cleanPath(payload.path);
    const ref = clean(payload.ref, 80).toLowerCase() || "direct";
    const utmSource = clean(payload.utm?.s, 64).toLowerCase();
    const utmMedium = clean(payload.utm?.m, 64).toLowerCase();
    const utmCampaign = clean(payload.utm?.c, 64).toLowerCase();
    const vid = clean(payload.vid, 16);
    const colorScheme = payload.cs === "dark" ? "dark" : payload.cs === "light" ? "light" : "";
    const country = clean(request.cf?.country || "XX", 8).toUpperCase() || "XX";

    const events = payload.events.slice(0, 25);
    for (const ev of events) {
      if (!ev || !ALLOWED_EVENTS.has(ev.t)) continue;
      const evType = ev.t;
      const target = clean(ev.target, 64);
      const placement = clean(ev.placement, 32);
      const detail = evType === "view" ? colorScheme : clean(ev.detail, 64);
      const elapsedS = Math.round(cleanNum(ev.e, 0, 86400) * 10) / 10;
      const scrollPct = Math.round(cleanNum(ev.sp, 0, 100));

      if (env.ANALYTICS) {
        const idxKey = [SITE, evType, target, placement].filter(Boolean).join(":").slice(0, 96);
        env.ANALYTICS.writeDataPoint({
          indexes: [idxKey],
          blobs: [
            SITE,
            evType,
            path,
            target,
            placement,
            client.os,
            client.device,
            country,
            ref,
            utmSource,
            utmMedium,
            utmCampaign,
            vid,
            detail,
            client.browser,
          ],
          doubles: [elapsedS, scrollPct, client.eligible, vw],
        });
      }
    }

    return new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });
  },
};
