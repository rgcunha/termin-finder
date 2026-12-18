type Call = { method: string; payload: Record<string, unknown> };

const botUser = { id: 1, is_bot: true, first_name: "Termin Finder", username: "TerminFinderBot" };

// Local stand-in for Telegram's API. `calls` holds what the bot sent, without its request for
// information about itself.
export function createFakeTelegram() {
  const calls: Call[] = [];

  // Bun compresses the bodies that Telegraf sends.
  async function readPayload(request: Request): Promise<Call["payload"]> {
    const body = await request.arrayBuffer();
    return JSON.parse(Buffer.from(Bun.gunzipSync(body)).toString());
  }

  async function answer(request: Request): Promise<Response> {
    const method = new URL(request.url).pathname.split("/").at(-1) as string;
    if (method === "getMe") return Response.json({ ok: true, result: botUser });
    calls.push({ method, payload: await readPayload(request) });
    return Response.json({ ok: true, result: true });
  }

  const server = Bun.serve({ port: 0, hostname: "127.0.0.1", fetch: answer });

  return { apiRoot: `http://127.0.0.1:${server.port}`, calls, stop: () => server.stop(true) };
}
