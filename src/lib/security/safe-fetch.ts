import dns from "node:dns/promises";
import net from "node:net";
import { createClient } from "@supabase/supabase-js";

export interface FetchedProductMetadata {
  status: "ok" | "fallback";
  productUrl: string;
  merchantDomain: string;
  title: string | null;
  priceInr: number | null;
  imageUrl: string | null;
}

const MAX_URL_LENGTH = 2048;
const MAX_REDIRECTS = 5;
const TIER1_TIMEOUT_MS = 2500;
const TIER2_MICROLINK_TIMEOUT_MS = 7000;
const MAX_HTML_BYTES = 512 * 1024;
const CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const MAX_MEMORY_CACHE_ENTRIES = 500;

const TRACKING_QUERY_PARAMS = new Set([
  "ref",
  "ref_",
  "tag",
  "fbclid",
  "gclid",
  "igshid",
  "mc_cid",
  "mc_eid",
  "srsltid",
  "smid",
  "psc",
  "affid",
  "affExtParam1",
  "affExtParam2",
]);

interface MemoryCacheEntry {
  data: FetchedProductMetadata;
  expiresAt: number;
}

const memoryPreviewCache = new Map<string, MemoryCacheEntry>();

function getServiceRoleClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) return null;
  return createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export function normalizeProductUrlForCache(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl.trim());
    parsed.hash = "";
    const keys = Array.from(parsed.searchParams.keys());
    for (const key of keys) {
      const lower = key.toLowerCase();
      if (lower.startsWith("utm_") || TRACKING_QUERY_PARAMS.has(key) || TRACKING_QUERY_PARAMS.has(lower)) {
        parsed.searchParams.delete(key);
      }
    }
    parsed.searchParams.sort();
    return parsed.toString();
  } catch {
    return rawUrl.trim();
  }
}

function isCacheableResult(result: FetchedProductMetadata): boolean {
  return (
    result.status === "ok" &&
    Boolean(result.title && result.title.trim().length > 0) &&
    Boolean(result.imageUrl || result.priceInr)
  );
}

async function readPreviewCache(
  normalizedUrl: string
): Promise<FetchedProductMetadata | null> {
  const now = Date.now();
  const mem = memoryPreviewCache.get(normalizedUrl);
  if (mem) {
    if (mem.expiresAt > now) {
      return mem.data;
    }
    memoryPreviewCache.delete(normalizedUrl);
  }

  const adminClient = getServiceRoleClient();
  if (!adminClient) return null;

  try {
    const { data } = await adminClient
      .from("product_fetch_cache")
      .select("normalized_url, merchant_domain, title, price_inr, image_url, expires_at")
      .eq("normalized_url", normalizedUrl)
      .gt("expires_at", new Date(now).toISOString())
      .maybeSingle();

    if (!data || !data.title) return null;

    const hydrated: FetchedProductMetadata = {
      status: "ok",
      productUrl: data.normalized_url,
      merchantDomain: data.merchant_domain,
      title: data.title,
      priceInr: data.price_inr ?? null,
      imageUrl: data.image_url ?? null,
    };

    if (isCacheableResult(hydrated)) {
      memoryPreviewCache.set(normalizedUrl, {
        data: hydrated,
        expiresAt: new Date(data.expires_at).getTime(),
      });
      return hydrated;
    }
  } catch {
    // Ignore optional DB cache errors cleanly
  }

  return null;
}

async function writePreviewCache(
  normalizedUrl: string,
  result: FetchedProductMetadata
): Promise<void> {
  if (!isCacheableResult(result)) return;

  const expiresAt = Date.now() + CACHE_TTL_MS;
  if (memoryPreviewCache.size >= MAX_MEMORY_CACHE_ENTRIES) {
    const oldestKey = memoryPreviewCache.keys().next().value;
    if (oldestKey) memoryPreviewCache.delete(oldestKey);
  }
  memoryPreviewCache.set(normalizedUrl, { data: result, expiresAt });

  const adminClient = getServiceRoleClient();
  if (!adminClient || !result.title) return;

  try {
    await adminClient.from("product_fetch_cache").upsert(
      {
        normalized_url: normalizedUrl,
        merchant_domain: result.merchantDomain,
        title: result.title,
        price_inr: result.priceInr,
        image_url: result.imageUrl,
        expires_at: new Date(expiresAt).toISOString(),
        updated_at: new Date().toISOString(),
      },
      { onConflict: "normalized_url" }
    );
  } catch {
    // Non-fatal cache write error
  }
}

/**
 * Checks whether an IPv4 or IPv6 address belongs to a private, loopback,
 * link-local, CGNAT, or reserved internal range (SSRF protection).
 */
export function isBlockedIp(ip: string): boolean {
  const normalized = ip.trim().toLowerCase();

  if (normalized.startsWith("::ffff:")) {
    return isBlockedIp(normalized.slice(7));
  }

  if (net.isIPv4(normalized)) {
    const parts = normalized.split(".").map(Number);
    if (parts.length !== 4 || parts.some((n) => Number.isNaN(n))) return true;
    const [a, b] = parts;

    if (a === 0) return true;
    if (a === 10) return true;
    if (a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a >= 224) return true;
    return false;
  }

  if (net.isIPv6(normalized)) {
    if (normalized === "::" || normalized === "::1") return true;
    if (normalized.startsWith("fc") || normalized.startsWith("fd")) return true;
    if (
      normalized.startsWith("fe8") ||
      normalized.startsWith("fe9") ||
      normalized.startsWith("fea") ||
      normalized.startsWith("feb")
    ) {
      return true;
    }
    if (normalized.startsWith("ff")) return true;
    return false;
  }

  return true;
}

export function extractMerchantDomain(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    return parsed.hostname.replace(/^www\./i, "").toLowerCase();
  } catch {
    return "Store Link";
  }
}

async function assertSafePublicUrl(rawUrl: string): Promise<URL> {
  if (!rawUrl || rawUrl.length > MAX_URL_LENGTH) {
    throw new Error("Invalid URL length");
  }

  const parsed = new URL(rawUrl);
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error("Unsupported protocol");
  }

  if (parsed.username || parsed.password) {
    throw new Error("Embedded credentials are not allowed");
  }

  const hostname = parsed.hostname.toLowerCase();
  if (
    !hostname ||
    hostname === "localhost" ||
    hostname.endsWith(".local") ||
    hostname.endsWith(".internal")
  ) {
    throw new Error("Blocked hostname");
  }

  if (net.isIP(hostname)) {
    if (isBlockedIp(hostname)) {
      throw new Error("Blocked IP address");
    }
    return parsed;
  }

  const records = await dns.lookup(hostname, { all: true });
  if (!records || records.length === 0) {
    throw new Error("DNS resolution failed");
  }

  for (const record of records) {
    if (isBlockedIp(record.address)) {
      throw new Error("Resolved to blocked IP range");
    }
  }

  return parsed;
}

function decodeHtmlEntities(text: string): string {
  return text
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&#x20B9;|&#8377;/gi, "₹")
    .replace(/\s+/g, " ")
    .trim();
}

function extractMetaContent(html: string, keys: string[]): string | null {
  for (const key of keys) {
    const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const patterns = [
      new RegExp(
        `<meta[^>]+(?:property|name)=["']${escaped}["'][^>]+content=["']([^"']+)["'][^>]*>`,
        "i"
      ),
      new RegExp(
        `<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']${escaped}["'][^>]*>`,
        "i"
      ),
    ];

    for (const pattern of patterns) {
      const match = html.match(pattern);
      if (match?.[1]) {
        const cleaned = decodeHtmlEntities(match[1]);
        if (cleaned) return cleaned;
      }
    }
  }
  return null;
}

function isInrCurrency(
  currency: unknown,
  merchantDomain?: string
): boolean {
  if (typeof currency === "string" && currency.trim().length > 0) {
    const upper = currency.trim().toUpperCase();
    return upper === "INR" || upper === "₹" || upper === "RS" || upper === "RS.";
  }
  // If currency field is omitted, allow only if domain is clearly Indian (.in / known IN marketplaces)
  if (!merchantDomain) return false;
  return (
    merchantDomain.endsWith(".in") ||
    /(?:nykaa|myntra|flipkart|meesho|ajio|tatacliq|bigbasket|blinkit|zepto|mamaearth|minimalist|boat-lifestyle)\./i.test(
      merchantDomain
    )
  );
}

function hasForeignCurrencySymbol(raw: string): boolean {
  return /(\$|USD|€|EUR|£|GBP|AED|SGD|CAD|AUD)/i.test(raw);
}

function parsePriceToInr(
  raw: unknown,
  currency?: unknown,
  merchantDomain?: string
): number | null {
  if (typeof raw === "number" && Number.isFinite(raw)) {
    if (currency !== undefined && !isInrCurrency(currency, merchantDomain)) {
      return null;
    }
    const rounded = Math.round(raw);
    return rounded >= 100 && rounded <= 500000 ? rounded : null;
  }
  if (typeof raw !== "string") return null;

  if (hasForeignCurrencySymbol(raw)) return null;
  const hasExplicitInr = /(₹|rs\.?|inr)/i.test(raw);
  if (!hasExplicitInr && !isInrCurrency(currency, merchantDomain)) {
    return null;
  }

  const cleaned = raw.replace(/[₹,\s]/g, "").match(/\d+(?:\.\d+)?/);
  if (!cleaned) return null;
  const num = Math.round(Number(cleaned[0]));
  return Number.isFinite(num) && num >= 100 && num <= 500000 ? num : null;
}

export function extractExplicitInrFromText(text: unknown): number | null {
  if (typeof text !== "string" || !text.trim()) return null;
  const match = text.match(
    /(?:₹|\b(?:rs|inr)\b\.?)\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)/i
  );
  if (!match?.[1]) return null;
  const num = Math.round(Number(match[1].replace(/,/g, "")));
  return Number.isFinite(num) && num >= 100 && num <= 500000 ? num : null;
}

function extractFromJsonLd(
  html: string,
  merchantDomain: string
): {
  title: string | null;
  priceInr: number | null;
  imageUrl: string | null;
} {
  const scriptRegex =
    /<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let match: RegExpExecArray | null;

  while ((match = scriptRegex.exec(html)) !== null) {
    try {
      const parsed = JSON.parse(match[1].trim());
      const nodes: unknown[] = Array.isArray(parsed)
        ? parsed
        : parsed?.["@graph"] && Array.isArray(parsed["@graph"])
          ? parsed["@graph"]
          : [parsed];

      for (const node of nodes) {
        if (!node || typeof node !== "object") continue;
        const record = node as Record<string, unknown>;
        const rawType = record["@type"];
        const isProduct =
          rawType === "Product" ||
          (Array.isArray(rawType) && rawType.includes("Product"));

        if (!isProduct) continue;

        const title =
          typeof record.name === "string"
            ? decodeHtmlEntities(record.name).slice(0, 160)
            : null;

        let imageUrl: string | null = null;
        if (typeof record.image === "string") {
          imageUrl = record.image;
        } else if (
          Array.isArray(record.image) &&
          typeof record.image[0] === "string"
        ) {
          imageUrl = record.image[0];
        }

        let priceInr: number | null = null;
        const offers = record.offers;
        if (offers && typeof offers === "object") {
          const offerObj = Array.isArray(offers)
            ? (offers[0] as Record<string, unknown> | undefined)
            : (offers as Record<string, unknown>);
          if (offerObj) {
            priceInr =
              parsePriceToInr(
                offerObj.price,
                offerObj.priceCurrency,
                merchantDomain
              ) ??
              parsePriceToInr(
                offerObj.lowPrice,
                offerObj.priceCurrency,
                merchantDomain
              );
          }
        }

        return { title, priceInr, imageUrl };
      }
    } catch {
      // Ignore malformed JSON-LD blocks
    }
  }

  return { title: null, priceInr: null, imageUrl: null };
}

function sanitizeImageUrl(raw: string | null, baseUrl: string): string | null {
  if (!raw) return null;
  try {
    const resolved = new URL(raw, baseUrl);
    if (resolved.protocol !== "https:") return null;
    if (resolved.toString().length > MAX_URL_LENGTH) return null;
    return resolved.toString();
  } catch {
    return null;
  }
}

export function extractTitleFromSlug(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl);
    const segments = parsed.pathname
      .split("/")
      .map((s) => s.trim())
      .filter(Boolean);

    // Pick longest descriptive slug segment (ignore pure IDs like B09G9BL5CP or numeric SKUs)
    const candidate = segments.find(
      (seg) =>
        seg.includes("-") &&
        !/^(dp|gp|p|products?|item|buy)$/i.test(seg) &&
        !/^[a-z0-9]{8,12}$/i.test(seg)
    );
    if (!candidate) return null;

    const cleaned = decodeURIComponent(candidate)
      .replace(/\.[a-z0-9]+$/i, "")
      .replace(/[-_]+/g, " ")
      .replace(/\s+/g, " ")
      .trim();

    if (cleaned.length < 4) return null;
    return cleaned
      .split(" ")
      .map((w) => (w.length > 0 ? w[0].toUpperCase() + w.slice(1) : w))
      .join(" ")
      .slice(0, 160);
  } catch {
    return null;
  }
}

async function readLimitedText(res: Response): Promise<string> {
  if (!res.body) return "";
  const reader = res.body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: false });
  let bytesRead = 0;
  let result = "";

  try {
    while (bytesRead < MAX_HTML_BYTES) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        bytesRead += value.byteLength;
        result += decoder.decode(value, { stream: true });
      }
    }
    result += decoder.decode();
  } finally {
    await reader.cancel().catch(() => {});
  }

  return result;
}

const BROWSER_HEADERS = {
  "User-Agent":
    "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1",
  Accept:
    "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8",
  "Accept-Language": "en-IN,en-GB;q=0.9,en;q=0.8",
  "Cache-Control": "no-cache",
  "Upgrade-Insecure-Requests": "1",
};

async function tryShopifyProductJson(
  resolvedUrl: URL,
  merchantDomain: string
): Promise<{
  title: string | null;
  priceInr: number | null;
  imageUrl: string | null;
} | null> {
  const match = resolvedUrl.pathname.match(/^(.*\/products\/[^/?#]+)/i);
  if (!match?.[1]) return null;

  const basePath = match[1].replace(/\.json$/i, "");
  const jsonUrlString = `${resolvedUrl.origin}${basePath}.json`;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), TIER1_TIMEOUT_MS);

  try {
    const safeJsonUrl = await assertSafePublicUrl(jsonUrlString);
    const res = await fetch(safeJsonUrl.toString(), {
      method: "GET",
      redirect: "manual",
      signal: controller.signal,
      headers: {
        ...BROWSER_HEADERS,
        Accept: "application/json",
      },
    });

    if (!res.ok) return null;
    const ct = res.headers.get("content-type")?.toLowerCase() ?? "";
    if (!ct.includes("application/json")) return null;

    const text = await readLimitedText(res);
    const payload = JSON.parse(text) as {
      product?: {
        title?: string;
        image?: { src?: string };
        images?: { src?: string }[];
        variants?: { price?: string | number }[];
      };
    };

    const product = payload?.product;
    if (!product || typeof product.title !== "string") return null;

    const title = decodeHtmlEntities(product.title).slice(0, 160) || null;
    const rawImg =
      product.images?.[0]?.src ?? product.image?.src ?? null;
    const imageUrl = sanitizeImageUrl(rawImg, resolvedUrl.toString());
    const priceInr = parsePriceToInr(
      product.variants?.[0]?.price,
      undefined,
      merchantDomain
    );

    return { title, priceInr, imageUrl };
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

async function fetchTier2Microlink(
  safeTargetUrl: string,
  merchantDomain: string
): Promise<{
  title: string | null;
  priceInr: number | null;
  imageUrl: string | null;
} | null> {
  const controller = new AbortController();
  const timeout = setTimeout(
    () => controller.abort(),
    TIER2_MICROLINK_TIMEOUT_MS
  );

  try {
    const apiUrl = new URL("https://api.microlink.io/");
    apiUrl.searchParams.set("url", safeTargetUrl);
    apiUrl.searchParams.set("meta", "true");
    apiUrl.searchParams.set("prerender", "auto");

    const headers: Record<string, string> = {
      Accept: "application/json",
    };
    const apiKey = process.env.MICROLINK_API_KEY?.trim();
    if (apiKey) {
      headers["x-api-key"] = apiKey;
    }

    const res = await fetch(apiUrl.toString(), {
      method: "GET",
      signal: controller.signal,
      headers,
    });

    if (!res.ok) return null;

    const payload = (await res.json()) as {
      status?: string;
      data?: {
        title?: string;
        description?: string;
        image?: { url?: string };
        price?: string | number | { value?: string | number; currency?: string };
        currency?: string;
        offers?: { price?: string | number; priceCurrency?: string };
      };
    };

    if (payload.status !== "success" || !payload.data) return null;
    const d = payload.data;

    const title =
      typeof d.title === "string" && d.title.trim().length > 0
        ? decodeHtmlEntities(d.title).slice(0, 160)
        : null;

    const imageUrl = sanitizeImageUrl(d.image?.url ?? null, safeTargetUrl);

    let priceInr: number | null = null;
    if (d.price && typeof d.price === "object") {
      priceInr = parsePriceToInr(
        d.price.value,
        d.price.currency ?? d.currency,
        merchantDomain
      );
    } else if (d.price !== undefined) {
      priceInr = parsePriceToInr(d.price, d.currency, merchantDomain);
    }

    if (!priceInr && d.offers) {
      priceInr = parsePriceToInr(
        d.offers.price,
        d.offers.priceCurrency ?? d.currency,
        merchantDomain
      );
    }

    if (!priceInr && (!d.currency || isInrCurrency(d.currency, merchantDomain))) {
      priceInr =
        extractExplicitInrFromText(d.description) ??
        extractExplicitInrFromText(d.title);
    }

    return { title, priceInr, imageUrl };
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

export async function safeFetchProductMetadata(
  rawUrl: string
): Promise<FetchedProductMetadata> {
  const initialUrl = rawUrl.trim();
  const initialDomain = extractMerchantDomain(initialUrl);

  const makeFallback = (
    productUrl: string,
    merchantDomain: string,
    partial?: {
      title?: string | null;
      priceInr?: number | null;
      imageUrl?: string | null;
    }
  ): FetchedProductMetadata => ({
    status: "fallback",
    productUrl,
    merchantDomain,
    title: partial?.title ?? extractTitleFromSlug(productUrl),
    priceInr: partial?.priceInr ?? null,
    imageUrl: partial?.imageUrl ?? null,
  });

  // 1. Pre-flight SSRF check BEFORE cache or any network I/O
  let currentUrl: URL;
  try {
    currentUrl = await assertSafePublicUrl(initialUrl);
  } catch {
    return makeFallback(initialUrl, initialDomain);
  }

  const initialCacheKey = normalizeProductUrlForCache(currentUrl.toString());
  const cachedInitial = await readPreviewCache(initialCacheKey);
  if (cachedInitial) {
    return cachedInitial;
  }

  // 2. Tier 1: Follow up to 5 SSRF-checked redirects + Shopify .json / direct HTML (2.5s)
  let tier1Title: string | null = null;
  let tier1Price: number | null = null;
  let tier1Image: string | null = null;
  let tier1BlockedOrIncomplete = false;

  const tier1Controller = new AbortController();
  const tier1Timeout = setTimeout(
    () => tier1Controller.abort(),
    TIER1_TIMEOUT_MS
  );

  try {
    let response: Response | null = null;

    for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
      response = await fetch(currentUrl.toString(), {
        method: "GET",
        redirect: "manual",
        signal: tier1Controller.signal,
        headers: BROWSER_HEADERS,
      });

      if (response.status >= 300 && response.status < 400) {
        const location = response.headers.get("location");
        await response.body?.cancel().catch(() => {});
        if (!location || hop === MAX_REDIRECTS) {
          tier1BlockedOrIncomplete = true;
          response = null;
          break;
        }
        const nextUrl = new URL(location, currentUrl);
        currentUrl = await assertSafePublicUrl(nextUrl.toString());
        continue;
      }

      break;
    }

    const finalUrl = currentUrl.toString();
    const merchantDomain = extractMerchantDomain(finalUrl);
    const finalCacheKey = normalizeProductUrlForCache(finalUrl);

    if (finalCacheKey !== initialCacheKey) {
      const cachedExpanded = await readPreviewCache(finalCacheKey);
      if (cachedExpanded) {
        return cachedExpanded;
      }
    }

    // Check Shopify D2C /products/<slug>.json first when applicable
    const shopifyData = await tryShopifyProductJson(currentUrl, merchantDomain);
    if (shopifyData && shopifyData.title && shopifyData.priceInr && shopifyData.imageUrl) {
      const result: FetchedProductMetadata = {
        status: "ok",
        productUrl: finalUrl,
        merchantDomain,
        title: shopifyData.title,
        priceInr: shopifyData.priceInr,
        imageUrl: shopifyData.imageUrl,
      };
      await writePreviewCache(finalCacheKey, result);
      if (finalCacheKey !== initialCacheKey) {
        await writePreviewCache(initialCacheKey, result);
      }
      return result;
    }

    if (shopifyData) {
      tier1Title = shopifyData.title;
      tier1Price = shopifyData.priceInr;
      tier1Image = shopifyData.imageUrl;
    }

    if (response && response.ok) {
      const ct = response.headers.get("content-type")?.toLowerCase() ?? "";
      if (ct.includes("text/html") || ct.includes("application/xhtml")) {
        const html = await readLimitedText(response);
        const jsonLd = extractFromJsonLd(html, merchantDomain);

        const ogTitle = extractMetaContent(html, [
          "og:title",
          "twitter:title",
          "title",
        ]);
        const tagTitleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
        const tagTitle = tagTitleMatch?.[1]
          ? decodeHtmlEntities(tagTitleMatch[1])
          : null;

        const rawTitle = tier1Title || jsonLd.title || ogTitle || tagTitle;
        tier1Title = rawTitle ? rawTitle.slice(0, 160) : null;

        const rawImage =
          tier1Image ||
          jsonLd.imageUrl ||
          extractMetaContent(html, [
            "og:image",
            "og:image:secure_url",
            "twitter:image",
          ]);
        tier1Image = sanitizeImageUrl(rawImage, finalUrl);

        const metaCurrency = extractMetaContent(html, [
          "product:price:currency",
          "og:price:currency",
        ]);
        const metaPrice = extractMetaContent(html, [
          "product:price:amount",
          "og:price:amount",
          "twitter:data1",
        ]);
        tier1Price =
          tier1Price ??
          jsonLd.priceInr ??
          parsePriceToInr(metaPrice, metaCurrency, merchantDomain);
      } else {
        await response.body?.cancel().catch(() => {});
        tier1BlockedOrIncomplete = true;
      }
    } else {
      await response?.body?.cancel().catch(() => {});
      tier1BlockedOrIncomplete = true;
    }
  } catch {
    tier1BlockedOrIncomplete = true;
  } finally {
    clearTimeout(tier1Timeout);
  }

  const resolvedFinalUrl = currentUrl.toString();
  const resolvedDomain = extractMerchantDomain(resolvedFinalUrl);
  const resolvedCacheKey = normalizeProductUrlForCache(resolvedFinalUrl);

  // If Tier 1 yielded title + price + image, cache and return immediately
  if (tier1Title && tier1Price && tier1Image) {
    const okResult: FetchedProductMetadata = {
      status: "ok",
      productUrl: resolvedFinalUrl,
      merchantDomain: resolvedDomain,
      title: tier1Title,
      priceInr: tier1Price,
      imageUrl: tier1Image,
    };
    await writePreviewCache(resolvedCacheKey, okResult);
    if (resolvedCacheKey !== initialCacheKey) {
      await writePreviewCache(initialCacheKey, okResult);
    }
    return okResult;
  }

  // 3. Tier 2: Microlink fallback ONLY if Tier 1 was blocked or missed price/image
  // Re-assert SSRF safety on resolvedFinalUrl before delegating to Microlink
  let mergedTitle = tier1Title;
  let mergedPrice = tier1Price;
  let mergedImage = tier1Image;

  if (tier1BlockedOrIncomplete || !mergedImage || !mergedPrice) {
    try {
      await assertSafePublicUrl(resolvedFinalUrl);
      const microlink = await fetchTier2Microlink(
        resolvedFinalUrl,
        resolvedDomain
      );
      if (microlink) {
        mergedTitle = mergedTitle ?? microlink.title;
        mergedPrice = mergedPrice ?? microlink.priceInr;
        mergedImage = mergedImage ?? microlink.imageUrl;
      }
    } catch {
      // Blocked or failed cleanly
    }
  }

  // 4. Positive-only 24h caching & Tier 3 Calm Fallback
  if (mergedTitle && mergedPrice && mergedImage) {
    const okResult: FetchedProductMetadata = {
      status: "ok",
      productUrl: resolvedFinalUrl,
      merchantDomain: resolvedDomain,
      title: mergedTitle,
      priceInr: mergedPrice,
      imageUrl: mergedImage,
    };
    await writePreviewCache(resolvedCacheKey, okResult);
    if (resolvedCacheKey !== initialCacheKey) {
      await writePreviewCache(initialCacheKey, okResult);
    }
    return okResult;
  }

  // Also cache if we have title + (price OR image) to protect Microlink quota on repeat hits,
  // while returning status: "fallback" only when price or image is missing?
  // Per Safeguard #1: never cache `status: "fallback"` — only cache `status: "ok"`.
  if (mergedTitle && (mergedPrice || mergedImage)) {
    const partialOk: FetchedProductMetadata = {
      status: "ok",
      productUrl: resolvedFinalUrl,
      merchantDomain: resolvedDomain,
      title: mergedTitle,
      priceInr: mergedPrice,
      imageUrl: mergedImage,
    };
    if (mergedPrice) {
      await writePreviewCache(resolvedCacheKey, partialOk);
      return partialOk;
    }
  }

  return makeFallback(resolvedFinalUrl, resolvedDomain, {
    title: mergedTitle,
    priceInr: mergedPrice,
    imageUrl: mergedImage,
  });
}
