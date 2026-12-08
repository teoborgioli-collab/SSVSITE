/**
 * Täglicher Cron-Job (Vercel Cron, siehe vercel.json):
 *
 * 1. Hält die Upstash-Redis-Datenbank aktiv. Kostenlose Upstash-Datenbanken
 *    werden nach mind. 14 Tagen ohne Zugriff archiviert – danach lädt das CMS
 *    nicht mehr. Ein kleiner Schreibzugriff pro Tag verhindert das.
 * 2. Baut die Website neu, damit vergangene Veranstaltungen automatisch ins
 *    Archiv wandern – auch wenn niemand etwas im CMS geändert hat.
 *    Benötigt DEPLOY_HOOK_URL (+ CRON_SECRET).
 */
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { Redis } from '@upstash/redis';
import { redisConfig } from '../tina/redis-config.js';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const secret = process.env.CRON_SECRET;
  const authorized = !!secret && req.headers.authorization === `Bearer ${secret}`;
  // Ohne CRON_SECRET schickt Vercel keinen Authorization-Header mit. Damit der
  // Keep-Alive trotzdem läuft, reicht für ihn die Kennung des Vercel-Crons.
  const fromVercelCron = String(req.headers['user-agent'] || '').startsWith('vercel-cron/');
  if (!authorized && !fromVercelCron) {
    return res.status(401).json({ error: 'unauthorized' });
  }

  // 1. Keep-Alive für Upstash
  let keepAlive: string;
  try {
    const redis = new Redis(redisConfig());
    await redis.set('ssv:keepalive', new Date().toISOString());
    keepAlive = 'ok';
  } catch (e: any) {
    console.error('[rebuild] Upstash nicht erreichbar:', e);
    keepAlive = `fehlgeschlagen: ${e?.message || e}`;
  }

  // 2. Neubau – nur mit gültigem CRON_SECRET
  const hook = process.env.DEPLOY_HOOK_URL;
  let rebuild: string;
  if (!authorized) rebuild = 'übersprungen: CRON_SECRET nicht gesetzt';
  else if (!hook) rebuild = 'übersprungen: DEPLOY_HOOK_URL nicht gesetzt';
  else rebuild = (await fetch(hook, { method: 'POST' })).ok ? 'ausgelöst' : 'fehlgeschlagen';

  const ok = keepAlive === 'ok' && !rebuild.startsWith('fehlgeschlagen');
  return res.status(ok ? 200 : 502).json({ keepAlive, rebuild });
}
