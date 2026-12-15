import { createSign } from 'node:crypto';
import { ranges, readSnapshot } from './sheets.mjs';

const tokenUrl = 'https://oauth2.googleapis.com/token';
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

async function request(fetcher, url, init = {}) {
  return fetcher(url, { ...init, signal: AbortSignal.timeout(8000), redirect: 'error' });
}

async function googleAccessToken(fetcher, config) {
  const account = JSON.parse(config.GOOGLE_SERVICE_ACCOUNT_JSON);
  const now = Math.floor(Date.now() / 1000);
  const encoded = value => Buffer.from(JSON.stringify(value)).toString('base64url');
  const assertion = [
    encoded({ alg: 'RS256', typ: 'JWT' }),
    encoded({
      iss: account.client_email,
      aud: tokenUrl,
      scope: 'https://www.googleapis.com/auth/spreadsheets.readonly',
      iat: now,
      exp: now + 300,
    }),
  ].join('.');
  const signature = createSign('RSA-SHA256').update(assertion).sign(account.private_key, 'base64url');
  const response = await request(fetcher, tokenUrl, {
    method: 'POST',
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: assertion + '.' + signature,
    }),
  });
  if (!response.ok) throw new Error('oauth');
  const token = (await response.json()).access_token;
  if (!token) throw new Error('token');
  return token;
}

export function sheetsHandler(config = process.env, fetcher = fetch) {
  return async function handler(req, res) {
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('Vary', 'Authorization');
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    const send = (status, body) => {
      res.statusCode = status;
      res.end(JSON.stringify(body));
    };

    if (req.method !== 'GET') {
      res.setHeader('Allow', 'GET');
      return send(405, { error: 'Método indisponível.' });
    }

    const authorization = req.headers.authorization;
    if (typeof authorization !== 'string' || !/^Bearer [A-Za-z0-9._-]{20,4096}$/.test(authorization)) {
      return send(401, { error: 'Entre com sua conta familiar.' });
    }

    const supabase = config.NEXT_PUBLIC_SUPABASE_URL;
    const apikey = config.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
    const family = config.JARVIS_SHEETS_FAMILY_ID;
    const sheet = config.JARVIS_SHEET_ID;
    const year = config.JARVIS_SHEET_YEAR;
    if (!supabase || !apikey || !uuid.test(family ?? '') || !/^[\w-]+$/.test(sheet ?? '') ||
        !/^20\d{2}$/.test(year ?? '') || !config.GOOGLE_SERVICE_ACCOUNT_JSON) {
      return send(503, { error: 'Sincronização ainda indisponível neste ambiente.' });
    }

    try {
      const headers = { apikey, Authorization: authorization };
      const auth = await request(fetcher, new URL('/auth/v1/user', supabase), { headers });
      if (auth.status === 401 || auth.status === 403) {
        return send(401, { error: 'Entre novamente com sua conta familiar.' });
      }
      if (!auth.ok) throw new Error('auth');
      const user = await auth.json();
      if (!uuid.test(user.id ?? '') || user.is_anonymous) {
        return send(403, { error: 'Acesso restrito à família.' });
      }

      const membership = new URL('/rest/v1/jarvis_family_members', supabase);
      membership.search = new URLSearchParams({
        select: 'family_id',
        family_id: 'eq.' + family,
        user_id: 'eq.' + user.id,
        limit: '1',
      });
      const members = await request(fetcher, membership, { headers });
      if (!members.ok) throw new Error('membership');
      if ((await members.json())[0]?.family_id !== family) {
        return send(403, { error: 'Acesso restrito à família.' });
      }

      const token = await googleAccessToken(fetcher, config);
      const url = new URL('https://sheets.googleapis.com/v4/spreadsheets/' + sheet + '/values:batchGet');
      for (const range of ranges) url.searchParams.append('ranges', range);
      url.searchParams.set('valueRenderOption', 'UNFORMATTED_VALUE');
      const response = await request(fetcher, url, { headers: { Authorization: 'Bearer ' + token } });
      if (!response.ok) throw new Error('sheets ' + response.status);
      const snapshot = readSnapshot(await response.json(), year);
      return send(200, { ...snapshot, fetchedAt: new Date().toISOString() });
    } catch {
      return send(502, { error: 'Não foi possível consultar o Google Planilhas agora.' });
    }
  };
}
