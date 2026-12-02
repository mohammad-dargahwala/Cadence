'use strict';

const { getSessions: getD1Sessions, getFocusSessions, rowToSession } = require('./db');

const STATE_LIMIT = 5000;
const EXPORT_BATCH_SIZE = 12;
const EXPORT_LEASE_MS = 60000;
const SESSION_NAMES = { focus: 'Focus', short: 'Short break', long: 'Long break' };

function configured(env) {
  return Boolean(env.NOTION_TOKEN && env.NOTION_DATA_SOURCE_ID);
}

async function workspaceKey(id) {
  // The workspace UUID is a login credential. Only send its digest to Notion.
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(id.toLowerCase()));
  return Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

async function notion(env, path, body) {
  const response = await fetch(`https://api.notion.com/v1/${path}`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${env.NOTION_TOKEN}`,
      'Notion-Version': '2026-03-11',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(5000),
  });
  if (!response.ok) throw new Error(`Notion session request failed (HTTP ${response.status})`);
  return response.json();
}

function query(env, body) {
  return notion(env, `data_sources/${env.NOTION_DATA_SOURCE_ID}/query`, body);
}

function textFilter(property, value) {
  return { property, rich_text: { equals: value } };
}

function pageToSession({ properties: p }) {
  const readText = (name) => p[name]?.rich_text?.map((item) => item.plain_text).join('') || null;
  return {
    id: readText('Session ID'),
    mode: p.Mode?.select?.name,
    seconds: p.Seconds?.number,
    planned: p['Planned Seconds']?.number,
    completed: Boolean(p.Completed?.checkbox),
    taskId: readText('Task ID'),
    category: readText('Category'),
    startedAt: p['Started At (ms)']?.number,
    endedAt: p['Ended At (ms)']?.number,
    localDate: p['Local Date']?.date?.start,
  };
}

function pageProperties(row, key) {
  const text = (content) => ({ rich_text: content ? [{ type: 'text', text: { content } }] : [] });
  return {
    Session: { title: [{ type: 'text', text: { content: `${SESSION_NAMES[row.mode]} · ${row.local_date}` } }] },
    'Session ID': text(row.id),
    'Workspace Key': text(key),
    Mode: { select: { name: row.mode } },
    Seconds: { number: row.seconds },
    'Planned Seconds': { number: row.planned },
    Completed: { checkbox: Boolean(row.completed) },
    'Task ID': text(row.task_id),
    Category: text(row.category),
    'Device ID': text(row.device_id),
    'Started At (ms)': { number: row.started_at },
    'Ended At (ms)': { number: row.ended_at },
    'Local Date': { date: { start: row.local_date } },
  };
}

async function readSessions(env, workspaceId, { since = 0, focusOnly = false } = {}) {
  if (configured(env)) {
    try {
      return await readNotionSessions(env, workspaceId, since, focusOnly);
    } catch (error) {
      console.error('[notion sessions] Using local history:', error.message);
    }
  }

  return focusOnly ? getFocusSessions(env.DB, workspaceId) : getD1Sessions(env.DB, workspaceId, since);
}

async function readNotionSessions(env, workspaceId, since, focusOnly) {
  const limit = focusOnly ? -1 : STATE_LIMIT;
  // Read the pending journal first so an export that finishes during the
  // Notion query cannot make a session disappear between the two reads.
  const { results: pending } = await env.DB.prepare(`
    SELECT s.* FROM sessions s
    LEFT JOIN notion_session_exports e ON e.session_id = s.id
    WHERE s.workspace_id = ? AND e.exported_at IS NULL
      AND (? OR s.ended_at > ?) AND (NOT ? OR s.mode = 'focus')
    ORDER BY s.ended_at, s.id LIMIT ?
  `).bind(workspaceId, Number(focusOnly), since, Number(focusOnly), limit).all();

  const sessions = new Map(pending.map((row) => [row.id, rowToSession(row)]));
  const filters = [textFilter('Workspace Key', await workspaceKey(workspaceId))];
  if (focusOnly) filters.push({ property: 'Mode', select: { equals: 'focus' } });
  else filters.push({ property: 'Ended At (ms)', number: { greater_than: since } });

  let cursor;
  let read = 0;
  do {
    const page = await query(env, {
      filter: { and: filters },
      sorts: [{ property: 'Ended At (ms)', direction: 'ascending' }],
      page_size: 100,
      start_cursor: cursor,
    });
    for (const result of page.results) {
      const session = pageToSession(result);
      if (session.id && session.localDate && Number.isFinite(session.endedAt)) sessions.set(session.id, session);
    }
    read += page.results.length;
    cursor = page.next_cursor;
  } while (cursor && (focusOnly || read < limit));

  const rows = [...sessions.values()].sort((a, b) => a.endedAt - b.endedAt || a.id.localeCompare(b.id));
  return focusOnly ? rows : rows.slice(0, limit);
}

async function exportPending(env, workspaceId = null) {
  if (!configured(env)) return;
  const { results } = await env.DB.prepare(`
    SELECT s.* FROM sessions s
    LEFT JOIN notion_session_exports e ON e.session_id = s.id
    WHERE (? IS NULL OR s.workspace_id = ?) AND e.exported_at IS NULL
      AND (e.lease_until IS NULL OR e.lease_until <= ?)
    ORDER BY s.ended_at, s.id LIMIT ?
  `).bind(workspaceId, workspaceId, Date.now(), EXPORT_BATCH_SIZE).all();

  for (const row of results) {
    const now = Date.now();
    const claim = await env.DB.prepare(`
      INSERT INTO notion_session_exports (session_id, lease_until) VALUES (?, ?)
      ON CONFLICT(session_id) DO UPDATE SET lease_until = excluded.lease_until
      WHERE exported_at IS NULL AND lease_until <= ?
      RETURNING session_id
    `).bind(row.id, now + EXPORT_LEASE_MS, now).first();
    if (!claim) continue;

    const key = await workspaceKey(row.workspace_id);
    // Query before creating so imported history and a lost create response
    // both resolve to the existing page on retry.
    const existing = await query(env, {
      filter: { and: [textFilter('Workspace Key', key), textFilter('Session ID', row.id)] },
      page_size: 1,
    });
    if (!existing.results.length) {
      await notion(env, 'pages', {
        parent: { type: 'data_source_id', data_source_id: env.NOTION_DATA_SOURCE_ID },
        properties: pageProperties(row, key),
      });
    }

    await env.DB.prepare(`
      UPDATE notion_session_exports SET exported_at = ? WHERE session_id = ?
    `).bind(Date.now(), row.id).run();
    // A query and insert per row stays under Notion's average request limit.
    await new Promise((resolve) => setTimeout(resolve, 700));
  }
}

module.exports = { configured, exportPending, readSessions };
