import type { Express, Request, Response } from 'express';
import { getWhitelistPlatform } from './whitelist';

const SESSION_URL = 'https://api.urntech.org/v1/login/session';

function createUrntechSessionHandler() {
  const windows = new Map<string, { count: number; end: number }>();

  function allowAttempt(key: string, limit: number, duration: number) {
    const now = Date.now();
    for (const [id, window] of windows) {
      if (window.end <= now) windows.delete(id);
    }
    const window = windows.get(key) || { count: 0, end: now + duration };
    if (window.count >= limit) return false;
    window.count++;
    windows.set(key, window);
    return true;
  }

  return async function urntechSession(req: Request, res: Response) {
    res.set('Cache-Control', 'no-store');
    const account = typeof req.body?.account === 'string' ? req.body.account.trim().toLowerCase() : '';
    if (!account || account.length > 128 || req.get('sec-fetch-site') !== 'same-origin' ||
        !req.is('application/json')) {
      return res.status(400).json({ reason: 'invalid_request' });
    }
    if (!allowAttempt('all', 120, 60000)) {
      return res.status(429).json({ reason: 'rate_limited' });
    }

    const apiKey = process.env.URNTECH_LOGIN_KEY?.trim();
    if (!apiKey) return res.status(503).json({ reason: 'integration_unconfigured' });

    try {
      const member = await getWhitelistPlatform(account);
      if (!member.found) {
        return res.status(member.reason === 'database_unavailable' ? 503 : 403).json({ reason: member.reason });
      }
      const player = member.platform + ':' + account;
      if (!allowAttempt(player, 5, 60000)) {
        return res.status(429).json({ reason: 'rate_limited' });
      }

      const upstream = await fetch(SESSION_URL, {
        method: 'POST',
        redirect: 'error',
        signal: AbortSignal.timeout(10000),
        headers: { apikey: apiKey, 'Content-Type': 'application/json' },
        body: JSON.stringify({ player })
      });

      if (upstream.status === 401) return res.status(502).json({ reason: 'integration_key_invalid' });
      if (upstream.status === 403) return res.status(502).json({ reason: 'integration_not_enabled' });
      if (!upstream.ok) return res.status(502).json({ reason: 'integration_unavailable' });

      const data = await upstream.json();
      if (data?.ok !== true || data.scope !== 'login' || typeof data.session !== 'string' || !data.session ||
          !Number.isFinite(data.expiresIn) || data.expiresIn <= 0) {
        return res.status(502).json({ reason: 'integration_unavailable' });
      }
      return res.json({ session: data.session, expiresIn: data.expiresIn, platform: member.platform });
    } catch (_) {
      return res.status(502).json({ reason: 'integration_unavailable' });
    }
  };
}

export function registerUrntechLogin(app: Express) {
  app.get('/api/game/login-mode', (_req, res) => {
    res.set('Cache-Control', 'no-store').json({ enabled: Boolean(process.env.URNTECH_LOGIN_KEY?.trim()) });
  });
  app.post('/game/session', createUrntechSessionHandler());
}
