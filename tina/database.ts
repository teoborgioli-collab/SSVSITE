/**
 * Datenbank für das selbst gehostete TinaCMS.
 *
 * - Lokal: eingebaute Datei-Datenbank (keine Konfiguration nötig).
 * - Produktion: Upstash Redis als Such-Index + GitHub als eigentlicher Speicher.
 *   Jede Änderung im CMS wird als Commit ins Repository geschrieben.
 */
import { createDatabase, createLocalDatabase } from '@tinacms/datalayer';
import { GitHubProvider } from 'tinacms-gitprovider-github';
import * as upstashRedisLevel from 'upstash-redis-level';
import { redisConfig } from './redis-config.js';

// Das Paket ist ein UMD-Modul: je nach Umgebung liegt der Export direkt oder unter `default`.
const BaseRedisLevel =
  (upstashRedisLevel as any).RedisLevel ?? (upstashRedisLevel as any).default?.RedisLevel;

/**
 * upstash-redis-level gibt Verbindungsfehler bei get/put/del/batch nicht an
 * Tina weiter: Der Fehler verpufft und die Anfrage hängt, bis Vercel sie nach
 * 30 s abbricht (im CMS: „Unexpected token '<' … is not valid JSON“).
 * Diese Unterklasse reicht solche Fehler ordentlich weiter.
 */
class RedisLevel extends BaseRedisLevel {
  _get(key: any, options: any, callback: any) {
    super._get(key, options, callback).catch((err: unknown) => this.nextTick(callback, err));
  }
  _put(key: any, value: any, options: any, callback: any) {
    super._put(key, value, options, callback).catch((err: unknown) => this.nextTick(callback, err));
  }
  _del(key: any, options: any, callback: any) {
    super._del(key, options, callback).catch((err: unknown) => this.nextTick(callback, err));
  }
  _batch(batch: any, options: any, callback: any) {
    super._batch(batch, options, callback).catch((err: unknown) => this.nextTick(callback, err));
  }
}

const isLocal = process.env.TINA_PUBLIC_IS_LOCAL === 'true';

const branch =
  process.env.GITHUB_BRANCH || process.env.VERCEL_GIT_COMMIT_REF || 'main';

export default isLocal
  ? createLocalDatabase()
  : createDatabase({
      gitProvider: new GitHubProvider({
        owner: process.env.GITHUB_OWNER || process.env.VERCEL_GIT_REPO_OWNER || '',
        repo: process.env.GITHUB_REPO || process.env.VERCEL_GIT_REPO_SLUG || '',
        branch,
        token: process.env.GITHUB_PERSONAL_ACCESS_TOKEN || '',
        commitMessage: 'Inhalt über das CMS aktualisiert',
      }),
      databaseAdapter: new (RedisLevel as any)({
        redis: redisConfig(),
        debug: process.env.DEBUG === 'true' || false,
      }),
      namespace: branch,
    });
