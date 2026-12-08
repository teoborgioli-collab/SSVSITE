/**
 * Zugangsdaten für die Upstash-Redis-Datenbank (Tina-Such-Index).
 *
 * Akzeptiert die Namen, die Vercel beim Verbinden einer Upstash-Datenbank
 * anlegt (Präfix „KV“), oder die Upstash-Standardnamen.
 *
 * Fehlt etwas, gibt es eine klare Fehlermeldung statt eines stillen
 * Rückfalls auf localhost (der den Build mit „ECONNREFUSED 127.0.0.1:8079“
 * abbrechen ließ).
 */
export function redisConfig() {
  const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) {
    throw new Error(
      'Upstash Redis ist nicht konfiguriert: KV_REST_API_URL und KV_REST_API_TOKEN ' +
        '(oder UPSTASH_REDIS_REST_URL / UPSTASH_REDIS_REST_TOKEN) fehlen. ' +
        'In Vercel unter Storage eine Upstash-Datenbank mit dem Präfix „KV“ mit dem Projekt verbinden.',
    );
  }
  return {
    url,
    token,
    // Wenige, kurze Wiederholungen: Ist die Datenbank weg, soll das schnell
    // als Fehler sichtbar werden statt in einen Timeout zu laufen.
    retry: { retries: 2, backoff: (attempt: number) => 200 * (attempt + 1) },
  };
}
