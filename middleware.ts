import { NextRequest, NextResponse } from "next/server";

type Nivel = "admin" | "equipe" | null;

// admin: só ADMIN_PASSWORD. equipe (KDS/PDV): STAFF_PASSWORD ou ADMIN_PASSWORD.
// Público: cardápio, criar pedido, tela da mesa e acompanhar o próprio pedido (por token).
function nivelDe(path: string, method: string): Nivel {
  if (path.startsWith("/admin") || path.startsWith("/api/admin")) return "admin";
  if (path.startsWith("/kds") || path.startsWith("/pdv") || path.startsWith("/api/pdv") || path.startsWith("/api/stream")) return "equipe";
  if (path === "/api/orders" && method === "GET") return "equipe"; // fila de pedidos
  if (/^\/api\/orders\/[^/]+\/status$/.test(path) && method === "PATCH") return "equipe";
  return null;
}

export function middleware(req: NextRequest) {
  const nivel = nivelDe(req.nextUrl.pathname, req.method);
  if (!nivel) return NextResponse.next();

  const admin = process.env.ADMIN_PASSWORD;
  const equipe = process.env.STAFF_PASSWORD;
  const validas = (nivel === "admin" ? [admin] : [equipe, admin]).filter(Boolean) as string[];

  if (validas.length === 0) {
    if (process.env.NODE_ENV === "production")
      return new NextResponse("Defina ADMIN_PASSWORD e STAFF_PASSWORD", { status: 503 });
    return NextResponse.next(); // desenvolvimento sem senha
  }

  const h = req.headers.get("authorization") ?? "";
  if (h.startsWith("Basic ")) {
    try {
      const senha = atob(h.slice(6)).split(":").slice(1).join(":");
      if (validas.includes(senha)) return NextResponse.next();
    } catch {}
  }
  return new NextResponse("Autenticação necessária", {
    status: 401,
    headers: { "WWW-Authenticate": 'Basic realm="Hamburgueria", charset="UTF-8"' },
  });
}

export const config = { matcher: ["/admin/:path*", "/kds/:path*", "/pdv/:path*", "/api/:path*"] };
