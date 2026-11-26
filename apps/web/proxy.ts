import { NextRequest, NextResponse } from "next/server";
import { ADMIN_ORIGIN, OAUTH_CONSENT_PATH, canonicalAdminUrl, isAdminHost, isInternalAdminPath, isOAuthConsentPath, isPublicHost } from "@/lib/admin-url";
import { canonicalSocialUrl, isInternalSocialPath, isSocialHost } from "@/lib/social-url";

const ASSET = /\.(?:png|jpe?g|webp|gif|svg|ico|woff2?|pdf|css|js|map|txt|xml|webmanifest)$/i;
const SOCIAL_CALLBACK_PATH = /^\/channels\/[^/]+\/callback\/?$/;
const INTERNAL_SOCIAL_CALLBACK_PATH = /^\/social\/channels\/[^/]+\/callback\/?$/;

function applySensitiveHeaders(res: NextResponse) {
  res.headers.set("Cache-Control", "private, no-store, max-age=0");
  res.headers.set("X-Robots-Tag", "noindex, nofollow");
  res.headers.set("Referrer-Policy", "no-referrer");
  return res;
}

/** Host routing only. The existing AuthGuard, AdminGuard, SocialGuard and API authorization still apply. */
export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  // Next dev may put its bind hostname in nextUrl. Match only literal known Host values;
  // destinations never interpolate Host, forwarded headers, or query-provided origins.
  const rawHost = request.headers.get("host");
  const hostMatch = rawHost?.match(/^([a-z0-9.-]+)(?::([0-9]{1,5}))?$/i);
  const hostname = rawHost === null ? request.nextUrl.hostname : hostMatch?.[1].toLowerCase() ?? "";
  // Agent consent page: lives on the admin origin only; never cached or indexed.
  if (isOAuthConsentPath(pathname)) {
    if (isPublicHost(hostname)) {
      const target = new URL(OAUTH_CONSENT_PATH, ADMIN_ORIGIN);
      target.search = search;
      return NextResponse.redirect(target, 308);
    }
    const res = NextResponse.next();
    res.headers.set("Cache-Control", "private, no-store, max-age=0");
    res.headers.set("X-Robots-Tag", "noindex, nofollow");
    res.headers.set("Referrer-Policy", "no-referrer");
    return res;
  }
  if (isPublicHost(hostname) && isInternalAdminPath(pathname)) {
    return NextResponse.redirect(canonicalAdminUrl(pathname, search), 308);
  }
  if (isPublicHost(hostname) && isInternalSocialPath(pathname)) {
    return NextResponse.redirect(canonicalSocialUrl(pathname, search), 308);
  }

  if (isSocialHost(hostname)) {
    if (isInternalSocialPath(pathname)) {
      const target = canonicalSocialUrl(pathname, search);
      if (hostname === "social.localhost") {
        target.protocol = request.nextUrl.protocol;
        target.hostname = "social.localhost";
        target.port = request.nextUrl.port;
      }
      return NextResponse.redirect(target, 308);
    }
    if (pathname === "/api" || pathname.startsWith("/api/") || pathname.startsWith("/_next/") || ASSET.test(pathname)) {
      return NextResponse.next();
    }
    const target = request.nextUrl.clone();
    // Static detail pages read the browser URL; never expose their internal placeholders.
    const isCallback = SOCIAL_CALLBACK_PATH.test(pathname);
    target.pathname = pathname === "/plan-view" || pathname === "/post-view" || pathname === "/channel-callback" ? "/social/__missing-route" :
      /^\/plans\/[^/]+\/?$/.test(pathname) ? "/social/plan-view" :
      /^\/posts\/[^/]+\/?$/.test(pathname) ? "/social/post-view" :
      isCallback ? "/social/channel-callback" :
      pathname === "/" ? "/social" : `/social${pathname}`;
    const res = NextResponse.rewrite(target);
    return isCallback ? applySensitiveHeaders(res) : res;
  }

  if (INTERNAL_SOCIAL_CALLBACK_PATH.test(pathname) || pathname === "/social/channel-callback") {
    return applySensitiveHeaders(NextResponse.next());
  }

  if (!isAdminHost(hostname)) return NextResponse.next();

  if (isInternalAdminPath(pathname)) {
    const target = canonicalAdminUrl(pathname, search);
    if (hostname === "admin.localhost") {
      target.protocol = request.nextUrl.protocol;
      target.hostname = "admin.localhost";
      target.port = request.nextUrl.port;
    }
    return NextResponse.redirect(target, 308);
  }

  if (pathname === "/api" || pathname.startsWith("/api/") || pathname.startsWith("/_next/") || ASSET.test(pathname)) {
    return NextResponse.next();
  }

  const target = request.nextUrl.clone();
  // The static editors read the original browser URL; never expose their internal placeholders.
  target.pathname = pathname === "/course-edit" || pathname === "/lesson-edit" || pathname === "/exercise-edit" || pathname === "/video-edit" ? "/admin/__missing-route" :
    /^\/courses\/[^/]+\/?$/.test(pathname) ? "/admin/course-edit" :
    /^\/courses\/[^/]+\/lessons\/[^/]+\/?$/.test(pathname) ? "/admin/lesson-edit" :
    /^\/courses\/[^/]+\/lessons\/[^/]+\/exercises\/[^/]+\/?$/.test(pathname) ? "/admin/exercise-edit" :
    /^\/videos\/[^/]+\/?$/.test(pathname) ? "/admin/video-edit" :
    pathname === "/" ? "/admin/content" : `/admin${pathname}`;
  return NextResponse.rewrite(target);
}

export const config = { matcher: ["/((?!_next/static|_next/image).*)"] };
