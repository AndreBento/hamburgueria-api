import { bus } from "@/lib/events";

export const dynamic = "force-dynamic";

// GET /api/stream/orders: SSE. KDS e PDV escutam e recarregam a fila
// Cliente: new EventSource("/api/stream/orders").addEventListener("pedido", ...)
export async function GET(req: Request) {
  const enc = new TextEncoder();
  let off = () => {};
  const stream = new ReadableStream({
    start(ctrl) {
      const send = (p: unknown) =>
        ctrl.enqueue(enc.encode(`event: pedido\ndata: ${JSON.stringify(p)}\n\n`));
      bus.on("pedido", send);
      const ping = setInterval(() => ctrl.enqueue(enc.encode(": ping\n\n")), 25000);
      off = () => { bus.off("pedido", send); clearInterval(ping); };
      req.signal.addEventListener("abort", () => { off(); try { ctrl.close(); } catch {} });
    },
    cancel() { off(); },
  });
  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}
