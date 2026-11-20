import { NextRequest, NextResponse } from "next/server";
import { canonicalAdminUrl, isAdminHost, isInternalAdminPath, isPublicHost } from "@/lib/admin-url";

const ASSET = /\.(?:png|jpe?g|webp|gif|svg|ico|woff2?|pdf|css|js|map|txt|xml|webmanifest)$/i;

/** Host routing only. The existing AuthGuard, AdminGuard and API authorization still apply. */
export function proxy(request: NextRequest) {
  const { hostname, pathname, search } = request.nextUrl;
  if (isPublicHost(hostname) && isInternalAdminPath(pathname)) {
    return NextResponse.redirect(canonicalAdminUrl(pathname, search), 308);
  }
  if (!isAdminHost(hostname)) return NextResponse.next();

  if (isInternalAdminPath(pathname)) {
    const target = canonicalAdminUrl(pathname, search);
    if (hostname === "admin.localhost") {
      target.protocol = request.nextUrl.protocol;
      target.host = request.nextUrl.host;
    }
    return NextResponse.redirect(target, 308);
  }

  if (pathname === "/api" || pathname.startsWith("/api/") || pathname.startsWith("/_next/") || ASSET.test(pathname)) {
    return NextResponse.next();
  }

  const target = request.nextUrl.clone();
  // The static editor reads the original browser URL; never expose its internal placeholder.
  target.pathname = pathname === "/course-edit" ? "/admin/__missing-route" :
    /^\/courses\/[^/]+\/?$/.test(pathname) ? "/admin/course-edit" :
    pathname === "/" ? "/admin/content" : `/admin${pathname}`;
  return NextResponse.rewrite(target);
}

export const config = { matcher: ["/((?!_next/static|_next/image).*)"] };
