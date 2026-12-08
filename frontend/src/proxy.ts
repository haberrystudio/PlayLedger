import { NextResponse, type NextRequest } from "next/server";
import { sessionCookie } from "./app/super-admin/api";

export const centerSessionCookie = "haberry_center_session";

const PUBLIC_CENTER_ROUTES = new Set([
  "/center-admin/login",
  "/center-admin/register",
  "/center-admin/forgot-password",
  "/center-admin/reset-password",
]);

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const superToken = request.cookies.get(sessionCookie)?.value;
  const centerToken = request.cookies.get(centerSessionCookie)?.value;

  // Root (localhost:3000) defaults to Center Admin login, or logged-in dashboard if authenticated
  if (pathname === "/") {
    if (centerToken) {
      return NextResponse.redirect(new URL("/center-admin", request.url));
    }
    if (superToken) {
      return NextResponse.redirect(new URL("/super-admin", request.url));
    }
    return NextResponse.redirect(new URL("/center-admin/login", request.url));
  }

  // Protect super-admin dashboard routes
  if (pathname.startsWith("/super-admin") && pathname !== "/super-admin/login") {
    if (!superToken) {
      return NextResponse.redirect(new URL("/super-admin/login", request.url));
    }
  }

  // Protect game center admin routes (allow /login and /register)
  if (pathname.startsWith("/center-admin") && !PUBLIC_CENTER_ROUTES.has(pathname)) {
    if (!centerToken) {
      return NextResponse.redirect(new URL("/center-admin/login", request.url));
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/", "/super-admin/:path*", "/center-admin/:path*"],
};
