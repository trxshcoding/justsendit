const redirectMap = new Map<string, string>([]);

const redirectPatterns: [RegExp, (url: URL) => string][] = [];

export function redirectUrl(url: string): string {
  try {
    const parsed = new URL(url);
    const directRedirect = redirectMap.get(parsed.host);
    if (directRedirect) {
      parsed.host = directRedirect;
      return parsed.toString();
    }
    for (const [pattern, replacer] of redirectPatterns) {
      if (pattern.test(parsed.host)) {
        return replacer(parsed);
      }
    }
    return url;
  } catch {
    return url;
  }
}

export function addRedirect(domain: string, target: string): void {
  redirectMap.set(domain, target);
}

export function addRedirectPattern(pattern: RegExp, replacer: (url: URL) => string): void {
  redirectPatterns.push([pattern, replacer]);
}
