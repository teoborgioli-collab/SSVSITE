/**
 * Selbst gehostetes TinaCMS-Backend (GraphQL-API für /admin).
 * Erreichbar unter /api/tina/* (siehe Rewrite in vercel.json).
 */
import type { VercelRequest, VercelResponse } from '@vercel/node';
import * as datalayer from '@tinacms/datalayer';
import type { IncomingMessage } from 'node:http';

// Die Typdefinitionen des Pakets exportieren das Backend nicht – zur Laufzeit ist es vorhanden.
const { TinaNodeBackend, LocalBackendAuthProvider, resolve } = datalayer as any;
import database from '../tina/database.js';
import { verifyRequest } from '../lib/server/auth.js';

const isLocal = process.env.TINA_PUBLIC_IS_LOCAL === 'true';

const databaseClient = {
  request: ({ query, variables, user }: { query: string; variables: any; user?: any }) =>
    resolve({
      config: { useRelativeMedia: true },
      database,
      query,
      variables,
      verbose: false,
      ctxUser: user,
    } as any),
};

const handler = TinaNodeBackend({
  authProvider: isLocal
    ? LocalBackendAuthProvider()
    : {
        isAuthorized: async (req: IncomingMessage) => {
          const user = await verifyRequest(req);
          return user
            ? { isAuthorized: true as const }
            : { isAuthorized: false as const, errorMessage: 'Nicht angemeldet', errorCode: 401 };
        },
      },
  databaseClient,
});

export default async function tina(req: VercelRequest, res: VercelResponse) {
  // Rewrite /api/tina/gql → /api/tina?__route=gql: ursprünglichen Pfad wiederherstellen.
  const route = req.query.__route;
  if (route) {
    const r = Array.isArray(route) ? route.join('/') : route;
    req.url = `/api/tina/${r}`;
  }
  res.setHeader('Content-Type', 'application/json');

  // Antwortet die Datenbank nicht, lieber nach 20 s eine verständliche
  // JSON-Fehlermeldung schicken, als bei 30 s von Vercel abgebrochen zu werden
  // (dann zeigt das CMS nur „Unexpected token '<' … is not valid JSON“).
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<'timeout'>((resolve) => {
    timer = setTimeout(() => resolve('timeout'), 20_000);
  });
  try {
    const result = await Promise.race([handler(req, res).then(() => 'done' as const), timeout]);
    if (result === 'timeout' && !res.headersSent) {
      console.error('[tina] Zeitüberschreitung – ist die Upstash-Datenbank erreichbar?');
      res.status(503).json({
        errors: [{ message: 'Die CMS-Datenbank antwortet nicht (Upstash Redis). Bitte die technische Betreuung informieren.' }],
      });
    }
  } catch (err: any) {
    console.error('[tina]', err);
    if (!res.headersSent) {
      res.status(500).json({ errors: [{ message: `CMS-Serverfehler: ${err?.message || err}` }] });
    }
  } finally {
    clearTimeout(timer);
  }
}
