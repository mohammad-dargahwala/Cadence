/* Cadence — persistence and sync layer.
 *
 * "Persisting across multiple places" is handled at three levels, each of
 * which degrades gracefully to the one below it:
 *
 *   1. localStorage    survives reload and works with no network at all
 *   2. BroadcastChannel  every open tab in this browser stays in step live
 *   3. HTTP API        survives cache clears and reaches other devices
 *
 * Writes are local-first: the UI never waits on the network. Mutations land
 * in localStorage, fan out to sibling tabs, and queue in an outbox that
 * drains to the server with backoff.
 *
 * Sessions are an append-only log of immutable events keyed by a
 * client-generated UUID, so merging two devices is a set union and a retried
 * request can never double-count. Tasks and settings are small
 * human-edited documents, so per-record last-write-wins on updatedAt is
 * enough for them.
 */
(function () {
  'use strict';

  var API = window.CADENCE_API || '';
  var LS_DEVICE = 'cadence.device';
  var CACHE_PREFIX = 'cadence.cache.';
  var CHANNEL = 'cadence-sync';

  /* ---------------------------------------------------------------- *
   * small utilities
   * ---------------------------------------------------------------- */

  function uuid() {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) {
      var r = (Math.random() * 16) | 0;
      return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
    });
  }

  function safeLS(fn, fallback) {
    try {
      return fn();
    } catch (e) {
      return fallback;
    }
  }

  /** Local calendar date, not UTC — day boundaries must follow the user. */
  function localDate(d) {
    d = d || new Date();
    var m = d.getMonth() + 1;
    var day = d.getDate();
    return d.getFullYear() + '-' + (m < 10 ? '0' + m : m) + '-' + (day < 10 ? '0' + day : day);
  }

  /* ---------------------------------------------------------------- *
   * identity
   * ---------------------------------------------------------------- */

  /* Identity comes from the server. The whole site sits behind a session
   * cookie, and the Worker writes the signed-in account into the page as
   * window.CADENCE_ACCOUNT before this script runs. Nothing about the account
   * is read from or written to localStorage, and the password never reaches
   * page scripts: /login is a plain form handled by the Worker. */

  var deviceId = safeLS(function () {
    var d = localStorage.getItem(LS_DEVICE);
    if (!d) {
      d = uuid();
      localStorage.setItem(LS_DEVICE, d);
    }
    return d;
  }, uuid());

  var account = window.CADENCE_ACCOUNT || null;
  var userName = account && account.name ? String(account.name) : null;
  var workspaceId = account && account.workspaceId ? String(account.workspaceId) : null;

  // Served without an account (opened from disk, or an old cached copy):
  // send the person to sign in rather than running with nothing to sync.
  if (!userName || !workspaceId) {
    userName = null;
    workspaceId = null;
    if (location.protocol === 'http:' || location.protocol === 'https:') {
      location.replace('/login?next=' + encodeURIComponent(location.pathname + location.search));
    }
  }

  // Sign-in state from the old name + PIN flow is no longer used.
  safeLS(function () {
    localStorage.removeItem('cadence.user');
    localStorage.removeItem('cadence.workspace');
  });

  /* ---------------------------------------------------------------- *
   * state
   * ---------------------------------------------------------------- */

  var DEFAULT_SETTINGS = {
    durations: { focus: 25, short: 5, long: 15 },
    autoStart: true,
    sound: true,
    volume: 0.7,
    alarmSound: 'chime',
    alarmDuration: 0,
    musicAlarmChimes: 3,
    alarmRepeat: 4,
    theme: 'nebula',
    updatedAt: 0,
  };

  var state = {
    sessions: [],
    tasks: [],
    settings: JSON.parse(JSON.stringify(DEFAULT_SETTINGS)),
    analytics: null,
    liveTimer: null,
    online: navigator.onLine !== false,
    syncedAt: 0,
    workspaceId: workspaceId,
    user: userName,
    // The server session ended (expired or signed out elsewhere). Work keeps
    // landing in the local cache and syncs once the person signs back in.
    sessionExpired: false,
  };

  var syncedSessionIds = Object.create(null);
  var dirty = { tasks: false, settings: false };
  var subscribers = [];

  function emit() {
    for (var i = 0; i < subscribers.length; i++) {
      try {
        subscribers[i](state);
      } catch (e) {
        console.error('[cadence] subscriber failed', e);
      }
    }
  }

  /* ---------------------------------------------------------------- *
   * local cache
   * ---------------------------------------------------------------- */

  function cacheKey() {
    return CACHE_PREFIX + (workspaceId || 'local');
  }

  function saveLocal() {
    safeLS(function () {
      localStorage.setItem(
        cacheKey(),
        JSON.stringify({
          v: 1,
          sessions: state.sessions,
          tasks: state.tasks,
          settings: state.settings,
          syncedSessionIds: Object.keys(syncedSessionIds),
          dirty: dirty,
          savedAt: Date.now(),
        })
      );
    });
  }

  function loadLocal() {
    var raw = safeLS(function () { return localStorage.getItem(cacheKey()); }, null);
    if (!raw) return false;
    try {
      var c = JSON.parse(raw);
      if (Array.isArray(c.sessions)) state.sessions = c.sessions;
      if (Array.isArray(c.tasks)) state.tasks = c.tasks;
      if (c.settings) state.settings = Object.assign({}, DEFAULT_SETTINGS, c.settings);
      (c.syncedSessionIds || []).forEach(function (id) { syncedSessionIds[id] = true; });
      if (c.dirty) dirty = c.dirty;
      return true;
    } catch (e) {
      return false;
    }
  }

  /* ---------------------------------------------------------------- *
   * cross-tab
   * ---------------------------------------------------------------- */

  var channel = null;
  try {
    channel = new BroadcastChannel(CHANNEL);
    channel.onmessage = function (ev) {
      var msg = ev.data;
      if (!msg || msg.deviceId === deviceId) return;
      if (msg.type === 'state') {
        mergeSessions(msg.sessions || []);
        mergeTasks(msg.tasks || []);
        mergeSettings(msg.settings);
        recomputeAnalytics();
        emit();
      }
    };
  } catch (e) {
    /* Safari private mode and old browsers: storage events below still work. */
  }

  function broadcast() {
    if (!channel) return;
    try {
      channel.postMessage({
        type: 'state',
        deviceId: deviceId,
        sessions: state.sessions.slice(-200),
        tasks: state.tasks,
        settings: state.settings,
      });
    } catch (e) {}
  }

  // Fallback for browsers without BroadcastChannel: another tab writing the
  // same cache key fires a storage event here.
  window.addEventListener('storage', function (ev) {
    if (ev.key !== cacheKey() || !ev.newValue) return;
    try {
      var c = JSON.parse(ev.newValue);
      mergeSessions(c.sessions || []);
      mergeTasks(c.tasks || []);
      mergeSettings(c.settings);
      recomputeAnalytics();
      emit();
    } catch (e) {}
  });

  /* ---------------------------------------------------------------- *
   * merge
   * ---------------------------------------------------------------- */

  function mergeSessions(incoming) {
    if (!incoming || !incoming.length) return 0;
    var seen = Object.create(null);
    for (var i = 0; i < state.sessions.length; i++) seen[state.sessions[i].id] = true;
    var added = 0;
    for (var j = 0; j < incoming.length; j++) {
      var s = incoming[j];
      if (!s || !s.id || seen[s.id]) continue;
      seen[s.id] = true;
      state.sessions.push(s);
      added++;
    }
    if (added) {
      state.sessions.sort(function (a, b) { return a.endedAt - b.endedAt; });
    }
    return added;
  }

  function mergeTasks(incoming) {
    if (!incoming || !incoming.length) return;
    var byId = Object.create(null);
    for (var i = 0; i < state.tasks.length; i++) byId[state.tasks[i].id] = state.tasks[i];
    for (var j = 0; j < incoming.length; j++) {
      var t = incoming[j];
      if (!t || t.id == null) continue;
      var cur = byId[t.id];
      if (!cur || (t.updatedAt || 0) > (cur.updatedAt || 0)) byId[t.id] = t;
    }
    state.tasks = Object.keys(byId)
      .map(function (k) { return byId[k]; })
      .sort(function (a, b) {
        return (a.sortIndex || 0) - (b.sortIndex || 0) || (a.updatedAt || 0) - (b.updatedAt || 0);
      });
  }

  function mergeSettings(incoming) {
    if (!incoming) return;
    if ((incoming.updatedAt || 0) > (state.settings.updatedAt || 0)) {
      state.settings = Object.assign({}, DEFAULT_SETTINGS, incoming);
    }
  }

  /* ---------------------------------------------------------------- *
   * analytics
   * ---------------------------------------------------------------- */

  function recomputeAnalytics() {
    if (!window.CadenceAnalytics) return;
    state.analytics = window.CadenceAnalytics.computeAnalytics(state.sessions, localDate(), {
      goal: 10,
      timer: state.liveTimer,
      now: Date.now() + (state.timerClockOffset || 0),
    });
  }

  /* ---------------------------------------------------------------- *
   * network
   * ---------------------------------------------------------------- */

  function api(path, options) {
    var opts = Object.assign({ headers: { 'Content-Type': 'application/json' } }, options || {});
    var ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    if (ctl) opts.signal = ctl.signal;
    var timer = ctl ? setTimeout(function () { ctl.abort(); }, 12000) : null;
    return fetch(API + path, opts)
      .then(function (r) {
        if (timer) clearTimeout(timer);
        if (r.status === 401 || r.status === 403) markSignedOut();
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return r.json();
      })
      .catch(function (err) {
        if (timer) clearTimeout(timer);
        throw err;
      });
  }

  /* A 401 or 403 means the session cookie is gone or no longer matches this
   * workspace. Stop syncing (retrying cannot help) and let the UI offer a way
   * back to /login; local writes continue meanwhile. */
  function markSignedOut() {
    if (state.sessionExpired) return;
    state.sessionExpired = true;
    saveLocal();
    emit();
  }

  /* A workspace that has never held a task or a session gets the sample
   * tasks, once, on the first device that opens it. Settings don't count: the
   * app saves its defaults as soon as it boots. Deleted tasks stay on the
   * server as tombstones, so clearing the list never brings the samples back. */
  var hadCacheAtBoot = false;
  function seedIfEmpty(res) {
    if (hadCacheAtBoot || state.tasks.length) return;
    if ((res.tasks || []).length || (res.sessions || []).length) return;
    seedTasks();
    recomputeAnalytics();
    saveLocal();
    scheduleSync(1500);
  }

  function pull() {
    if (!workspaceId) return Promise.resolve();
    return api('/api/workspaces/' + workspaceId + '/state').then(function (res) {
      seedIfEmpty(res);
      mergeSessions(res.sessions || []);
      // Server rows are authoritative for anything we have already pushed.
      (res.sessions || []).forEach(function (s) { syncedSessionIds[s.id] = true; });
      if (!dirty.tasks) mergeTasks(res.tasks || []);
      if (!dirty.settings && res.settings) {
        mergeSettings(Object.assign({}, res.settings, { updatedAt: res.settingsUpdatedAt }));
      }
      state.syncedAt = Date.now();
      state.online = true;
    });
  }

  function push() {
    if (!workspaceId) return Promise.resolve();
    var jobs = [];

    var unsent = state.sessions.filter(function (s) { return !syncedSessionIds[s.id]; });
    if (unsent.length) {
      jobs.push(
        api('/api/workspaces/' + workspaceId + '/sessions', {
          method: 'POST',
          body: JSON.stringify({ sessions: unsent.slice(0, 500) }),
        }).then(function () {
          unsent.forEach(function (s) { syncedSessionIds[s.id] = true; });
        })
      );
    }

    if (dirty.tasks) {
      jobs.push(
        api('/api/workspaces/' + workspaceId + '/tasks', {
          method: 'PUT',
          body: JSON.stringify({ tasks: state.tasks }),
        }).then(function (res) {
          dirty.tasks = false;
          mergeTasks(res.tasks || []);
        })
      );
    }

    if (dirty.settings) {
      jobs.push(
        api('/api/workspaces/' + workspaceId + '/settings', {
          method: 'PUT',
          body: JSON.stringify({
            settings: state.settings,
            updatedAt: state.settings.updatedAt || Date.now(),
          }),
        }).then(function () {
          dirty.settings = false;
        })
      );
    }

    return jobs.length ? Promise.all(jobs) : Promise.resolve();
  }

  function pullAnalytics() {
    if (!workspaceId) return Promise.resolve();
    return api(
      '/api/workspaces/' + workspaceId + '/analytics?today=' + encodeURIComponent(localDate())
    ).then(function (res) {
      state.analytics = res;
    });
  }

  /* Outbox drain. Backoff keeps a dead server from hammering the network
   * while the app stays fully usable from the local cache. */
  var backoff = 0;
  var syncTimer = null;
  var syncing = false;

  function scheduleSync(delay) {
    if (syncTimer) clearTimeout(syncTimer);
    syncTimer = setTimeout(sync, delay == null ? 800 : delay);
  }

  function sync() {
    if (syncing) return Promise.resolve();
    // Signed out: nothing to push, nothing to pull, and no backoff to start.
    if (!workspaceId || state.sessionExpired) return Promise.resolve();
    syncing = true;
    return push()
      .then(pull)
      .then(pullAnalytics)
      .then(function () {
        backoff = 0;
        state.online = true;
        saveLocal();
        emit();
      })
      .catch(function (err) {
        // A dead session is not a network problem: don't back off and retry.
        if (state.sessionExpired) {
          recomputeAnalytics();
          saveLocal();
          emit();
          return;
        }
        state.online = false;
        // Offline is a normal mode here, not an error state: the local
        // analytics fallback keeps every number correct until we reconnect.
        recomputeAnalytics();
        saveLocal();
        emit();
        backoff = Math.min(backoff ? backoff * 2 : 4000, 120000);
        scheduleSync(backoff);
      })
      .then(function () {
        syncing = false;
      });
  }

  window.addEventListener('online', function () {
    backoff = 0;
    scheduleSync(200);
  });
  window.addEventListener('offline', function () {
    state.online = false;
    emit();
  });

  // Flush anything queued before the tab goes away.
  window.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'hidden') {
      saveLocal();
      if (workspaceId && !state.sessionExpired && navigator.sendBeacon) {
        var unsent = state.sessions.filter(function (s) { return !syncedSessionIds[s.id]; });
        if (unsent.length) {
          try {
            navigator.sendBeacon(
              API + '/api/workspaces/' + workspaceId + '/sessions',
              new Blob([JSON.stringify({ sessions: unsent })], { type: 'application/json' })
            );
          } catch (e) {}
        }
      }
    } else {
      scheduleSync(300);
    }
  });

  setInterval(function () { scheduleSync(0); }, 60000);

  /* ---------------------------------------------------------------- *
   * seed
   * ---------------------------------------------------------------- */

  /* A brand-new workspace starts with the same four tasks the mockup shipped
   * with, so a first visit looks exactly like the approved design. */
  function seedTasks() {
    var now = Date.now();
    var seed = [
      ['Draft Q3 positioning memo', 'DEEP WORK', true, false],
      ['Rework onboarding wave animation', 'DESIGN', false, true],
      ['Review pull requests', 'ADMIN', false, false],
      ['Sketch analytics empty states', 'DESIGN', false, false],
    ];
    state.tasks = seed.map(function (row, i) {
      return {
        id: uuid(),
        name: row[0],
        category: row[1],
        done: row[2],
        pinned: row[3],
        deleted: false,
        sortIndex: i,
        updatedAt: now + i,
      };
    });
    dirty.tasks = true;
  }

  /* ---------------------------------------------------------------- *
   * public API
   * ---------------------------------------------------------------- */

  function touch() {
    recomputeAnalytics();
    saveLocal();
    broadcast();
    emit();
    scheduleSync();
  }

  var store = {
    deviceId: deviceId,

    getState: function () {
      return state;
    },

    get workspaceId() {
      return workspaceId;
    },

    subscribe: function (fn) {
      subscribers.push(fn);
      return function () {
        var i = subscribers.indexOf(fn);
        if (i >= 0) subscribers.splice(i, 1);
      };
    },

    /** End the server session. The workspace-scoped cache stays on this
     *  device, so signing back in picks it up again without a round trip.
     *  Sign-out is a same-origin form POST, exactly like the /login form. */
    logout: function () {
      saveLocal();
      var form = document.createElement('form');
      form.method = 'post';
      form.action = '/logout';
      form.style.display = 'none';
      document.body.appendChild(form);
      form.submit();
    },

    /** Append one immutable interval to the log. */
    logSession: function (evt) {
      if (evt.id && state.sessions.some(function(s) { return s.id === evt.id; })) return state.sessions.find(function(s) { return s.id === evt.id; });
      var ended = evt.endedAt || Date.now();
      var record = {
        id: evt.id || uuid(),
        mode: evt.mode,
        seconds: Math.max(0, Math.round(evt.seconds || 0)),
        planned: Math.round(evt.planned || 0),
        completed: evt.completed !== false,
        taskId: evt.taskId || null,
        category: evt.category || null,
        startedAt: evt.startedAt || ended - (evt.seconds || 0) * 1000,
        endedAt: ended,
        localDate: evt.localDate || localDate(new Date(ended)),
        deviceId: deviceId,
      };
      state.sessions.push(record);
      touch();
      return record;
    },

    addTask: function (name, category) {
      var t = {
        id: uuid(),
        name: name,
        category: (category || 'UNSORTED').toUpperCase(),
        done: false,
        pinned: false,
        deleted: false,
        sortIndex: state.tasks.length,
        updatedAt: Date.now(),
      };
      state.tasks.push(t);
      dirty.tasks = true;
      touch();
      return t;
    },

    updateTask: function (id, patch) {
      state.tasks = state.tasks.map(function (t) {
        return t.id === id ? Object.assign({}, t, patch, { updatedAt: Date.now() }) : t;
      });
      dirty.tasks = true;
      touch();
    },

    /** Tombstone rather than splice — a delete has to replicate too. */
    deleteTask: function (id) {
      state.tasks = state.tasks.map(function (t) {
        return t.id === id
          ? Object.assign({}, t, { deleted: true, pinned: false, updatedAt: Date.now() })
          : t;
      });
      dirty.tasks = true;
      touch();
    },

    pinTask: function (id) {
      var now = Date.now();
      state.tasks = state.tasks.map(function (t) {
        var want = t.id === id ? !t.pinned : false;
        return t.pinned === want ? t : Object.assign({}, t, { pinned: want, updatedAt: now });
      });
      dirty.tasks = true;
      touch();
    },

    saveSettings: function (patch) {
      state.settings = Object.assign({}, state.settings, patch, { updatedAt: Date.now() });
      dirty.settings = true;
      touch();
    },

    getAnalytics: function () {
      return state.analytics;
    },

    setLiveTimer: function (timer, offset) {
      var now = Date.now() + (offset || 0);
      var left = timer && timer.running ? Math.max(0, Math.ceil((timer.deadline - now) / 1000)) : timer ? timer.remaining : 0;
      var minute = timer ? Math.floor(Math.max(0, timer.planned - left) / 60) : 0;
      var signature = JSON.stringify(timer) + ':' + minute + ':' + localDate();
      state.liveTimer = timer;
      state.timerClockOffset = offset || 0;
      if (signature === state.liveTimerSignature) return;
      state.liveTimerSignature = signature;
      recomputeAnalytics();
      emit();
    },

    forceSync: function () {
      return sync();
    },
  };

  /* ---------------------------------------------------------------- *
   * boot
   * ---------------------------------------------------------------- */

  /* The workspace-scoped cache comes back first so the UI is populated
   * before the network is consulted. */
  if (workspaceId) {
    hadCacheAtBoot = loadLocal();
    recomputeAnalytics();
  }

  store.ready = Promise.resolve()
    .then(function () {
      return workspaceId ? sync() : null;
    })
    .catch(function () {
      // Server unreachable at boot: run entirely from the local cache.
      state.online = false;
      recomputeAnalytics();
      emit();
      scheduleSync(4000);
    })
    .then(function () {
      return state;
    });

  window.CadenceStore = store;
  setInterval(function () {
    if (!workspaceId) return;
    recomputeAnalytics();
    emit();
  }, 60000);
})();
