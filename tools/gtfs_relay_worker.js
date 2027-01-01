/**
 * gtfs_relay_worker.js — προαιρετικό relay για το data.gov.gr
 * ------------------------------------------------------------
 * Γιατί: από 2026-12-28 το data.gov.gr (Azure Application Gateway WAF) απαντά
 * HTTP 403 σε cloud IPs, άρα και στους GitHub-hosted runners. Αν το Cloudflare
 * egress δεν είναι μπλοκαρισμένο, αυτό το endpoint «γέφυρα» επιστρέφει το
 * package_show JSON και το zip του GTFS από τον worker.
 *
 * Χρήση (στον υπάρχοντα worker `kalamaria-api`, ή σε ξεχωριστό worker):
 *  1) Πρόσθεσε στο wrangler.toml / dashboard:
 *       [vars]  GTFS_RELAY_TOKEN = "βάλε-ένα-μεγάλο-τυχαίο-κλειδί"
 *  2) Στο fetch handler:
 *       import relay from './gtfs_relay_worker.js';
 *       if (url.pathname === '/gtfs-relay') return relay.fetch(request, env);
 *  3) Στο repo: Settings → Variables → New repository variable
 *       GTFS_RELAY_URL   = https://<worker-host>/gtfs-relay
 *     και Settings → Secrets → Actions → New secret
 *       GTFS_RELAY_TOKEN = το ίδιο κλειδί
 *  4) Δοκιμή:
 *       curl -sS -H "x-relay-token: $KEY" \
 *         "https://<worker-host>/gtfs-relay?url=https%3A%2F%2Fdata.gov.gr%2Fapi%2F3%2Faction%2Fpackage_show%3Fid%3Doasth-gtfs"
 *     Αν επιστρέψει 200 + JSON, δουλεύει· ο producer το χρησιμοποιεί αυτόματα
 *     (μετά το CKAN και πριν τα pinned fallbacks).
 *
 * Ασφάλεια: δέχεται ΜΟΝΟ host data.gov.gr, μόνο GET, και απαιτεί το token.
 */

const ALLOWED_HOST = /(^|\.)data\.gov\.gr$/i;
const MAX_BYTES = 40 * 1024 * 1024; // αρκετό για το GTFS zip (~11 MB)

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname !== '/gtfs-relay') {
      return new Response('not found', { status: 404 });
    }
    if (request.method !== 'GET') {
      return new Response('method not allowed', { status: 405 });
    }

    const token = request.headers.get('x-relay-token') || '';
    if (!env.GTFS_RELAY_TOKEN || token !== env.GTFS_RELAY_TOKEN) {
      return new Response('forbidden', { status: 403 });
    }

    const target = url.searchParams.get('url');
    if (!target) return new Response('missing url', { status: 400 });

    let t;
    try {
      t = new URL(target);
    } catch (e) {
      return new Response('bad url', { status: 400 });
    }
    if (t.protocol !== 'https:' || !ALLOWED_HOST.test(t.hostname)) {
      return new Response('host not allowed', { status: 403 });
    }

    let upstream;
    try {
      upstream = await fetch(t.toString(), {
        method: 'GET',
        headers: {
          'user-agent': 'KalamariaInfoRelay/1.0 (GitHub Actions)',
          'accept': '*/*',
        },
        redirect: 'follow',
      });
    } catch (e) {
      return new Response('upstream error: ' + e.message, { status: 502 });
    }

    const buf = await upstream.arrayBuffer();
    if (buf.byteLength > MAX_BYTES) {
      return new Response('too large', { status: 413 });
    }

    const headers = new Headers();
    headers.set('content-type', upstream.headers.get('content-type') || 'application/octet-stream');
    headers.set('x-relay-status', String(upstream.status));
    headers.set('cache-control', 'no-store');
    return new Response(buf, { status: upstream.status, headers });
  },
};
