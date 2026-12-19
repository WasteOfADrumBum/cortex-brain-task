// JSON answers and a size-limited JSON body reader, shared by the routes that take a body. Error answers never
// echo the posted values. Files starting with "_" are not Vercel functions.

export const json = (/** @type {unknown} */ body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

const MAX_BYTES = 100_000;

/** Reads a JSON body of at most 100 KB. @returns {Promise<{ ok: true, value: any } | { ok: false, res: Response }>} */
export async function readBody(/** @type {Request} */ request) {
  const text = await request.text();
  if (text.length > MAX_BYTES) return { ok: false, res: json({ error: 'Body is larger than 100 KB' }, 413) };
  try { return { ok: true, value: JSON.parse(text) }; } catch { return { ok: false, res: json({ error: 'Body is not valid JSON' }, 400) }; }
}
