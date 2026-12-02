'use strict';

/* Thin server-side wrapper. All aggregation logic lives in
 * public/analytics-core.js so the browser's offline computation and the
 * Worker's authoritative computation are literally the same code path. */

const { computeAnalytics } = require('../public/analytics-core.js');
const { getTimer } = require('./timer');
const notion = require('./notion-sessions');

async function analytics(env, workspaceId, today, opts = {}) {
  const rows = await notion.readSessions(env, workspaceId, { focusOnly: true });
  return computeAnalytics(rows, today, { ...opts, timer: await getTimer(env.DB, workspaceId) });
}

module.exports = { analytics };
