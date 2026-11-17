// External destinations: events live on Luma, hackathons on Superteam Earn,
// applications on the recruiting site. Nothing here is built in-house.

export const DEFAULT_LINKS = {
  apply: "https://hire.dsuc.fun",
  events: "https://luma.com/superteamdut",
  hackathon: "https://superteam.fun/earn",
} as const;

/** Club channels. Plain constants: they do not change per environment. */
export const SOCIAL_LINKS = {
  fanpage: "https://www.facebook.com/superteamdut.club",
  x: "https://x.com/dsuc_sol",
} as const;

/** Attributes for every link that leaves the site. */
export const EXTERNAL_LINK_PROPS = { target: "_blank", rel: "noopener noreferrer" } as const;

export type ExternalLink = keyof typeof DEFAULT_LINKS;

/** Returns `value` when it is an absolute http(s) URL, otherwise `fallback`. */
export function safeExternalUrl(value: string | undefined, fallback: string): string {
  const trimmed = value?.trim();
  if (!trimmed) return fallback;
  try {
    const url = new URL(trimmed);
    return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : fallback;
  } catch {
    return fallback;
  }
}

export function externalUrl(link: ExternalLink): string {
  // Each variable is referenced literally so Next.js can inline it at build time.
  switch (link) {
    case "apply":
      return safeExternalUrl(process.env.NEXT_PUBLIC_APPLY_FORM_URL, DEFAULT_LINKS.apply);
    case "events":
      return safeExternalUrl(process.env.NEXT_PUBLIC_LUMA_URL, DEFAULT_LINKS.events);
    case "hackathon":
      return safeExternalUrl(process.env.NEXT_PUBLIC_EARN_URL, DEFAULT_LINKS.hackathon);
  }
}

export function redirectTo(link: ExternalLink): Response {
  return new Response(null, { status: 307, headers: { Location: externalUrl(link) } });
}
