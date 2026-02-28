const redirectMap = new Map<string, string>([
  // == twitter ==
  // embed sites
  ["fxtwitter.com", "twitter.com"],
  ["fixupx.com", "x.com"],
  ["vxtwitter.com", "twitter.com"],
  ["fixvx.com", "x.com"],
  ["twittpr.com", "twitter.com"],
  ["girlcockx.com", "x.com"],
  ["stupidpenisx.com", "x.com"],
  // alt frontends
  ["nitter.net", "twitter.com"],
  ["xcancel.com", "x.com"],
  ["tw1tter.com", "twitter.com"],

  // == instagram ==
  // embed sites
  ["ddinstagram.com", "instagram.com"],
  ["kkinstagram.com", "instagram.com"],
  ["kirkstagram.com", "instagram.com"],

  // == reddit ==
  // embed sites
  ["rxddit.com", "reddit.com"],

  // == tiktok ==
  // embed sites
  ["tnktok.com", "tiktok.com"],
  ["tfxktok.com", "tiktok.com"],
]);

const redirectPatterns: [RegExp, (url: URL) => string][] = [
  [
    /^nitter\./,
    (url) => {
      url.host = "twitter.com";
      return url.toString();
    },
  ],
  [
    /^redlib\./,
    (url) => {
      url.host = "reddit.com";
      return url.toString();
    },
  ],
];

export function redirectUrl(url: string): string {
  try {
    const parsed = new URL(url);
    const directRedirect = redirectMap.get(parsed.host.replace(/^www\./, ""));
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
