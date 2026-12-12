/**
 * GAds Toolkit Central Service — Cloudflare Worker Entry Point
 *
 * Routes:
 *   /api?action=...    → Public API (sync_ips, exchange_code, etc.)
 *   /oauth             → OAuth redirect handler
 *   /admin             → Admin Dashboard
 *   /admin/api/...     → Admin API endpoints
 *
 * Environment Bindings:
 *   GADS_KV            → KV Namespace for all dynamic config
 *   GADS_CLIENT_ID     → Google OAuth Client ID (secret)
 *   GADS_CLIENT_SECRET → Google OAuth Client Secret (secret)
 *   GADS_DEVELOPER_TOKEN → Google Ads Developer Token (secret)
 *   ADMIN_TOKEN        → Admin Dashboard login token (secret)
 *
 * @version 4.4.1
 */

import { handleApiRequest } from './api.js';
import { handleOAuthRedirect } from './oauth.js';
import { handleAdminRequest } from './admin.js';
import { handleCron } from './cron.js';
import { corsResponse, errorResponse, jsonResponse } from './utils.js';
import { handleUpdateRequest } from './updates.js';
import { APP_VERSION } from './version.js';

export default {
  /**
   * HTTP Request Handler
   */
  async fetch(request, env, ctx) {
    // Handle CORS preflight
    if (request.method === 'OPTIONS') {
      return corsResponse();
    }

    const url = new URL(request.url);
    const path = url.pathname;

    try {
      if (path.startsWith('/updates/')) {
        return await handleUpdateRequest(request, env);
      }

      // ── Route: /api ──
      if (path === '/api' || path === '/api/') {
        return await handleApiRequest(request, env);
      }

      // ── Route: /oauth ──
      if (path === '/oauth' || path === '/oauth/') {
        return await handleOAuthRedirect(request, env);
      }

      // ── Route: /admin/* ──
      if (path === '/admin' || path.startsWith('/admin/') || path.startsWith('/admin?')) {
        const adminPath = path.replace(/^\/admin/, '') || '/';
        return await handleAdminRequest(request, env, adminPath);
      }

      // ── Route: / (root) ──
      if (path === '/' || path === '') {
        return jsonResponse({
          service: 'GAds Toolkit Central Service',
          version: APP_VERSION,
          status: 'running',
          docs: {
            api: '/api?action=health',
            admin: '/admin',
          },
        });
      }

      // ── Static assets fallback ──
      if (env.ASSETS) {
        const assetResponse = await env.ASSETS.fetch(request);
        if (assetResponse.status !== 404) {
          return assetResponse;
        }
      }

      // ── 404 ──
      return errorResponse('Not found. Available routes: /api, /oauth, /admin', 404);

    } catch (err) {
      console.error('Unhandled error:', err.message, err.stack);
      return errorResponse('Internal server error', 500);
    }
  },

  /**
   * Cron Trigger Handler (Scheduled)
   * Runs on the schedule defined in wrangler.toml
   */
  async scheduled(event, env, ctx) {
    ctx.waitUntil(handleCron(env));
    // Thay cron riêng của tour-analytics-expiry: chỉ chạy ở lượt 01:00 UTC, lỗi bên đó không ảnh hưởng ping wp-cron.
    const t = new Date(event.scheduledTime || Date.now());
    if (env.TOUR_NOTIFY && t.getUTCHours() === 1 && t.getUTCMinutes() === 0) {
      ctx.waitUntil(
        env.TOUR_NOTIFY.runScheduled(event.scheduledTime)
          .then((r) => console.log('Tour notify ok:', JSON.stringify(r)))
          .catch((e) => console.error('Tour notify failed:', e?.message || e))
      );
    }
  },
};
