import { redirectUrl } from "./urlRedirects.ts";

const URL_REGEX = /https?:\/\/[^\s<]+[^<.,:;"'\]\s]/g;

export function extractUrls(content: string): string[] {
  const matches = content.match(URL_REGEX);
  if (!matches) return [];
  return [...new Set(matches)];
}

export function extractAndRedirectUrls(content: string): string[] {
  const urls = extractUrls(content);
  return urls.map(redirectUrl);
}

export function getFirstUrl(content: string): string | null {
  const urls = extractUrls(content);
  return urls[0] ?? null;
}

export function getFirstRedirectedUrl(content: string): string | null {
  const url = getFirstUrl(content);
  return url ? redirectUrl(url) : null;
}
