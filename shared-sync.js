/* Shared Cloud Position Ledger Client (GitHub `ledger` branch -> `shared-positions.json`)
 * Zero secrets in repository. Read works on ANY PC with no login; Write uses a per-browser
 * sync key saved only in localStorage (configured once via 1-click invite link or modal).
 */
(function () {
  var CFG_KEY = 'fitd-shared-sync-cfg';
  var LOCAL_POS_KEY = 'fitd-cloud-local-positions';
  var OWNER_KEY = 'fitd-owner-verified';
  var DEFAULT_CFG = {
    owner: 'heesung1987-maker',
    repo: 'fitd-desk',
    branch: 'ledger',
    path: 'shared-positions.json'
  };

  var isLocalServer = (
    location.hostname === 'localhost' ||
    location.hostname === '127.0.0.1' ||
    location.port === '8090'
  );

  var origFetch = window.fetch.bind(window);
  var memDoc = null;
  var memSha = null;
  var memFetchedAt = 0;
  var lastErr = '';
  var justConnected = false;

  var RESEARCH_BRANCH = 'research';
  var RESEARCH_PATH = 'shared-research.json';
  var LOCAL_RES_KEY = 'fitd-local-research';
  var resDoc = null;
  var resSha = null;
  var resFetchedAt = 0;
  var resLastErr = '';

  function nowKstIso() {
    var d = new Date(Date.now() + 9 * 3600 * 1000);
    return d.toISOString().slice(0, 19) + '+09:00';
  }
  function nowKstReceived() {
    var d = new Date(Date.now() + 9 * 3600 * 1000);
    return d.toISOString().slice(0, 10) + ' ' + d.toISOString().slice(11, 16);
  }

  function utf8ToB64(str) {
    var bytes = new TextEncoder().encode(str);
    var bin = '';
    var chunk = 0x8000;
    for (var i = 0; i < bytes.length; i += chunk) {
      bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    }
    return btoa(bin);
  }

  function b64ToUtf8(b64) {
    var clean = String(b64 || '').replace(/\s+/g, '');
    var bin = atob(clean);
    var bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder('utf-8').decode(bytes);
  }

  function decodeUrlSafeB64Json(code) {
    var s = String(code || '').trim().replace(/-/g, '+').replace(/_/g, '/');
    while (s.length % 4) s += '=';
    return JSON.parse(b64ToUtf8(s));
  }

  function encodeUrlSafeB64Json(obj) {
    return utf8ToB64(JSON.stringify(obj)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  function loadCfg() {
    var base = Object.assign({}, DEFAULT_CFG, { token: '', device_label: '' });
    try {
      var saved = JSON.parse(localStorage.getItem(CFG_KEY) || '{}');
      if (saved && typeof saved === 'object') {
        Object.assign(base, saved);
      }
    } catch (e) {}
    return base;
  }

  function saveCfg(obj) {
    var cur = loadCfg();
    var next = Object.assign(cur, obj || {});
    try {
      localStorage.setItem(CFG_KEY, JSON.stringify(next));
    } catch (e) {}
    return next;
  }

  function extractSyncKeyFromInput(raw) {
    var txt = String(raw || '').trim();
    if (!txt) return null;
    // 1) Full invite URL containing sync_key=...
    var m = txt.match(/[?&#]sync_key=([A-Za-z0-9_\-+=]+)/);
    if (m && m[1]) {
      try {
        var parsedUrl = decodeUrlSafeB64Json(m[1]);
        if (parsedUrl && parsedUrl.token) return parsedUrl;
      } catch (e) {}
    }
    // 2) Raw GitHub PAT (ghp_... / github_pat_...)
    if (/^(ghp_|github_pat_|gho_)/.test(txt)) {
      return Object.assign({}, DEFAULT_CFG, { token: txt });
    }
    // 3) Plain base64 sync_code
    try {
      var parsedCode = decodeUrlSafeB64Json(txt);
      if (parsedCode && parsedCode.token) return parsedCode;
    } catch (e) {}
    return null;
  }

  // Immediately consume `#...&sync_key=...` or `?sync_key=...` on boot and strip it from URL
  function ingestSyncKeyFromLocation() {
    try {
      var full = String(location.href || '');
      if (full.indexOf('sync_key=') === -1) return;
      var parsed = extractSyncKeyFromInput(full);
      if (parsed && parsed.token) {
        saveCfg({
          owner: parsed.owner || DEFAULT_CFG.owner,
          repo: parsed.repo || DEFAULT_CFG.repo,
          branch: parsed.branch || DEFAULT_CFG.branch,
          path: parsed.path || DEFAULT_CFG.path,
          token: String(parsed.token).trim()
        });
        justConnected = true;
      }
      // Clean URL so sync_key never lingers in address bar or history
      var cleanHash = String(location.hash || '').replace(/([&#?]|^)sync_key=[A-Za-z0-9_\-+=]+/g, '').replace(/[&?]+$/, '');
      if (cleanHash === '#') cleanHash = '#mom-strategy';
      var cleanSearch = String(location.search || '').replace(/([?&])sync_key=[A-Za-z0-9_\-+=]+(&?)/g, function (_, p1, p2) {
        return p1 === '?' && p2 === '&' ? '?' : (p2 || '');
      }).replace(/\?$/, '');
      var cleanUrl = location.pathname + cleanSearch + cleanHash;
      if (window.history && window.history.replaceState) {
        window.history.replaceState(null, '', cleanUrl);
      }
    } catch (e) {}
  }

  ingestSyncKeyFromLocation();
  window.addEventListener('hashchange', function () {
    if (String(location.href || '').indexOf('sync_key=') !== -1) {
      ingestSyncKeyFromLocation();
      memFetchedAt = 0;
      resFetchedAt = 0;
      lastErr = '';
      resLastErr = '';
      try { location.reload(); } catch (e) {}
    }
  });

  // Owner verification (only true on owner's own PC where localhost:8090 desk worker runs — NEVER granted by team sync_key)
  var ownerFlag = isLocalServer;
  try {
    if (!ownerFlag && localStorage.getItem(OWNER_KEY) === '1') ownerFlag = true;
  } catch (e) {}

  function notifyOwnerVerified() {
    ownerFlag = true;
    try { localStorage.setItem(OWNER_KEY, '1'); } catch (e) {}
    try { window.dispatchEvent(new CustomEvent('fitd-owner-verified', { detail: { owner: true } })); } catch (e) {}
  }

  function verifyOwnerFromLocalDesk() {
    if (isLocalServer) return Promise.resolve(true);
    try {
      var ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
      var timer = ctrl ? setTimeout(function () { ctrl.abort(); }, 900) : null;
      return origFetch('http://localhost:8090/api/owner-check', {
        cache: 'no-store',
        signal: ctrl ? ctrl.signal : undefined
      }).then(function (r) {
        if (timer) clearTimeout(timer);
        if (!r.ok) return ownerFlag;
        return r.json().then(function (j) {
          if (j && j.owner) {
            notifyOwnerVerified();
            return true;
          }
          return ownerFlag;
        });
      }).catch(function () {
        if (timer) clearTimeout(timer);
        return ownerFlag;
      });
    } catch (e) {
      return Promise.resolve(ownerFlag);
    }
  }
  verifyOwnerFromLocalDesk();

  // Auto-bootstrap & keep Team Sync Key fresh when opened on GitHub Pages from the owner's desk PC
  var bootstrapDone = false;
  function autoBootstrapFromLocalDesk(force) {
    if (isLocalServer || (bootstrapDone && !force)) return Promise.resolve(false);
    bootstrapDone = true;
    var cfg = loadCfg();
    try {
      var ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
      var timer = ctrl ? setTimeout(function () { ctrl.abort(); }, 900) : null;
      return origFetch('http://localhost:8090/api/shared-sync-invite', {
        cache: 'no-store',
        signal: ctrl ? ctrl.signal : undefined
      }).then(function (r) {
        if (timer) clearTimeout(timer);
        if (!r.ok) return Boolean(cfg.token);
        return r.json().then(function (j) {
          if (j && j.ok && j.sync_code) {
            var parsed = extractSyncKeyFromInput(j.sync_code);
            if (parsed && parsed.token && String(parsed.token).trim() !== String(cfg.token || '').trim()) {
              saveCfg({
                owner: parsed.owner || DEFAULT_CFG.owner,
                repo: parsed.repo || DEFAULT_CFG.repo,
                branch: parsed.branch || DEFAULT_CFG.branch,
                path: parsed.path || DEFAULT_CFG.path,
                token: String(parsed.token).trim(),
                device_label: cfg.device_label || 'FITD Desk (GitHub)'
              });
              memFetchedAt = 0;
              resFetchedAt = 0;
              lastErr = '';
              resLastErr = '';
              return true;
            }
          }
          return Boolean(cfg.token);
        });
      }).catch(function () {
        if (timer) clearTimeout(timer);
        return Boolean(cfg.token);
      });
    } catch (e) {
      return Promise.resolve(Boolean(cfg.token));
    }
  }
  autoBootstrapFromLocalDesk(false);

  function ghHeaders(token) {
    var h = {
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28'
    };
    if (token) h.Authorization = 'Bearer ' + token;
    return h;
  }

  function fetchSharedLedger(force) {
    var cfg = loadCfg();
    var ttlMs = cfg.token ? 4000 : 30000;
    if (!force && memDoc && (Date.now() - memFetchedAt) < ttlMs) {
      return Promise.resolve({ doc: memDoc, sha: memSha, cached: true });
    }
    var apiUrl =
      'https://api.github.com/repos/' +
      encodeURIComponent(cfg.owner) + '/' +
      encodeURIComponent(cfg.repo) + '/contents/' +
      encodeURIComponent(cfg.path) +
      '?ref=' + encodeURIComponent(cfg.branch) +
      (cfg.token ? ('&t=' + Date.now()) : '');

    return origFetch(apiUrl, {
      method: 'GET',
      headers: ghHeaders(cfg.token),
      cache: 'no-store'
    }).then(function (resp) {
      if (resp.ok) {
        return resp.json().then(function (j) {
          var doc = { version: 1, positions: [], deleted_ids: [] };
          if (j && j.content) {
            try {
              var parsed = JSON.parse(b64ToUtf8(j.content));
              if (parsed && typeof parsed === 'object') doc = parsed;
            } catch (e) {}
          }
          if (!Array.isArray(doc.positions)) doc.positions = [];
          if (!Array.isArray(doc.deleted_ids)) doc.deleted_ids = [];
          memDoc = doc;
          memSha = j && j.sha ? j.sha : null;
          memFetchedAt = Date.now();
          lastErr = '';
          return { doc: memDoc, sha: memSha, cached: false };
        });
      }
      // Unauthenticated 403 rate limit fallback -> raw.githubusercontent.com (unlimited)
      if (!cfg.token && (resp.status === 403 || resp.status === 429)) {
        var rawUrl =
          'https://raw.githubusercontent.com/' +
          encodeURIComponent(cfg.owner) + '/' +
          encodeURIComponent(cfg.repo) + '/' +
          encodeURIComponent(cfg.branch) + '/' +
          encodeURIComponent(cfg.path) + '?t=' + Date.now();
        return origFetch(rawUrl, { cache: 'no-store' }).then(function (r2) {
          if (!r2.ok) throw new Error('HTTP ' + r2.status);
          return r2.json().then(function (doc) {
            if (!Array.isArray(doc.positions)) doc.positions = [];
            if (!Array.isArray(doc.deleted_ids)) doc.deleted_ids = [];
            memDoc = doc;
            memSha = null;
            memFetchedAt = Date.now();
            lastErr = '';
            return { doc: memDoc, sha: null, cached: false, viaRaw: true };
          });
        });
      }
      throw new Error('GitHub HTTP ' + resp.status);
    }).catch(function (err) {
      lastErr = String(err && err.message ? err.message : err);
      if (memDoc) return { doc: memDoc, sha: memSha, cached: true, err: lastErr };
      return { doc: null, sha: null, err: lastErr };
    });
  }

  function putSharedLedger(nextDoc, sha, commitMsg) {
    var cfg = loadCfg();
    if (!cfg.token) {
      return Promise.reject(new Error('팀 공유 쓰기 키가 연결되지 않았습니다.'));
    }
    var apiUrl =
      'https://api.github.com/repos/' +
      encodeURIComponent(cfg.owner) + '/' +
      encodeURIComponent(cfg.repo) + '/contents/' +
      encodeURIComponent(cfg.path);

    var payload = {
      message: commitMsg || ('update shared positions (' + (nextDoc.updated_at || new Date().toISOString()) + ')'),
      content: utf8ToB64(JSON.stringify(nextDoc, null, 2)),
      branch: cfg.branch
    };
    if (sha) payload.sha = sha;

    return origFetch(apiUrl, {
      method: 'PUT',
      headers: Object.assign({ 'Content-Type': 'application/json' }, ghHeaders(cfg.token)),
      body: JSON.stringify(payload)
    }).then(function (resp) {
      return resp.json().catch(function () { return {}; }).then(function (j) {
        if (!resp.ok) {
          var msgR = resp.status === 401
            ? '저장된 인증 토큰이 구버전(만료)입니다. [● 팀 공유 · 초대 링크] → [연결 해제] 후 최신 초대 링크로 다시 연결해 주세요.'
            : ((j && j.message) || ('GitHub PUT HTTP ' + resp.status));
          var e = new Error(msgR);
          e.status = resp.status;
          throw e;
        }
        memDoc = nextDoc;
        memSha = (j && j.content && j.content.sha) ? j.content.sha : null;
        memFetchedAt = Date.now();
        lastErr = '';
        return { ok: true, doc: memDoc, sha: memSha };
      });
    });
  }

  function runWithRetry(mutatorFn, commitMsg) {
    function attempt(tryNum) {
      return fetchSharedLedger(true).then(function (res) {
        if (!res.doc) {
          throw new Error('공유 원장 로드 실패: ' + (res.err || '네트워크 오류'));
        }
        var docCopy = JSON.parse(JSON.stringify(res.doc));
        if (!Array.isArray(docCopy.positions)) docCopy.positions = [];
        if (!Array.isArray(docCopy.deleted_ids)) docCopy.deleted_ids = [];
        var outcome = mutatorFn(docCopy);
        if (outcome && outcome.error) {
          var err = new Error(outcome.error);
          err.status = outcome.status || 400;
          throw err;
        }
        docCopy.version = 1;
        docCopy.updated_at = new Date().toISOString();
        docCopy.updated_by = loadCfg().device_label || 'cloud-browser';
        return putSharedLedger(docCopy, res.sha, commitMsg).then(function () {
          return outcome || { ok: true };
        });
      }).catch(function (err) {
        if (err && err.status === 409 && tryNum < 2) {
          return attempt(tryNum + 1);
        }
        throw err;
      });
    }
    return attempt(0);
  }

  function posRank(p) {
    if (!p || typeof p !== 'object') return [0, 0, 0, 0];
    var ts = p.updated_at ? Date.parse(String(p.updated_at)) : 0;
    if (!Number.isFinite(ts)) ts = 0;
    return [
      ts,
      Number(p.revision || 0),
      p.status === 'CLOSED' ? 1 : 0,
      Array.isArray(p.events) ? p.events.length : 0
    ];
  }

  function rankGt(a, b) {
    for (var i = 0; i < a.length; i++) {
      if (a[i] > b[i]) return true;
      if (a[i] < b[i]) return false;
    }
    return false;
  }

  function mergeIntoStatePositions(snapshotPositions, sharedDoc, localPositions) {
    var delSet = {};
    ((sharedDoc && sharedDoc.deleted_ids) || []).forEach(function (id) {
      if (id) delSet[String(id)] = true;
    });
    var byId = {};
    var order = [];
    function consider(p, isLocalFallback) {
      if (!p || !p.id) return;
      var pid = String(p.id);
      if (!isLocalFallback && delSet[pid]) return;
      if (!byId[pid]) {
        byId[pid] = p;
        order.push(pid);
      } else if (rankGt(posRank(p), posRank(byId[pid]))) {
        byId[pid] = p;
      }
    }
    // Shared cloud ledger is authoritative over static snapshot
    ((sharedDoc && sharedDoc.positions) || []).forEach(function (p) { consider(p, false); });
    (snapshotPositions || []).forEach(function (p) { consider(p, false); });
    (localPositions || []).forEach(function (p) { consider(p, true); });

    var all = order.map(function (id) { return byId[id]; });
    var opens = all.filter(function (x) { return x.status === 'OPEN'; });
    var closed = all.filter(function (x) { return x.status !== 'OPEN'; });
    return opens.concat(closed);
  }

  function getLocalPendingCount() {
    try {
      var arr = JSON.parse(localStorage.getItem(LOCAL_POS_KEY) || '[]');
      return Array.isArray(arr) ? arr.filter(function (p) { return p && p.status === 'OPEN'; }).length : 0;
    } catch (e) {
      return 0;
    }
  }

  function buildShareInviteFromBrowser() {
    var cfg = loadCfg();
    if (!cfg.token) return null;
    var payload = {
      owner: cfg.owner,
      repo: cfg.repo,
      branch: cfg.branch,
      path: cfg.path,
      token: cfg.token
    };
    var code = encodeUrlSafeB64Json(payload);
    return {
      sync_code: code,
      invite_url: 'https://' + cfg.owner + '.github.io/' + cfg.repo + '/#mom-strategy&sync_key=' + code,
      research_invite_url: 'https://' + cfg.owner + '.github.io/' + cfg.repo + '/index.html#research&sync_key=' + code
    };
  }

  // ---- Shared Cloud Research (`research` branch -> `shared-research.json` + `files/`) ----
  function fetchSharedResearch(force) {
    var cfg = loadCfg();
    var ttlMs = cfg.token ? 4000 : 15000;
    if (!force && resDoc && (Date.now() - resFetchedAt) < ttlMs) {
      return Promise.resolve({ doc: resDoc, sha: resSha, cached: true });
    }
    var apiUrl =
      'https://api.github.com/repos/' +
      encodeURIComponent(cfg.owner) + '/' +
      encodeURIComponent(cfg.repo) + '/contents/' +
      encodeURIComponent(RESEARCH_PATH) +
      '?ref=' + encodeURIComponent(RESEARCH_BRANCH) +
      (cfg.token ? ('&t=' + Date.now()) : '');

    function fetchRawFallback() {
      var rawUrl =
        'https://raw.githubusercontent.com/' +
        encodeURIComponent(cfg.owner) + '/' +
        encodeURIComponent(cfg.repo) + '/' +
        encodeURIComponent(RESEARCH_BRANCH) + '/' +
        encodeURIComponent(RESEARCH_PATH) + '?t=' + Date.now();
      return origFetch(rawUrl, { cache: 'no-store' }).then(function (r2) {
        if (!r2.ok) throw new Error('HTTP ' + r2.status);
        return r2.json().then(function (doc) {
          if (!Array.isArray(doc.items)) doc.items = [];
          if (!Array.isArray(doc.deleted_ids)) doc.deleted_ids = [];
          resDoc = doc;
          resSha = null;
          resFetchedAt = Date.now();
          resLastErr = '';
          return { doc: resDoc, sha: null, cached: false, viaRaw: true };
        });
      });
    }

    return origFetch(apiUrl, {
      method: 'GET',
      headers: ghHeaders(cfg.token),
      cache: 'no-store'
    }).then(function (resp) {
      if (resp.ok) {
        return resp.json().then(function (j) {
          var sha = j && j.sha ? j.sha : null;
          var contentB64 = j && j.content ? String(j.content) : '';
          function parseB64(b64Str) {
            var doc = { version: 1, items: [], deleted_ids: [] };
            if (b64Str) {
              try {
                var parsed = JSON.parse(b64ToUtf8(b64Str));
                if (parsed && typeof parsed === 'object') doc = parsed;
              } catch (e) {}
            }
            if (!Array.isArray(doc.items)) doc.items = [];
            if (!Array.isArray(doc.deleted_ids)) doc.deleted_ids = [];
            resDoc = doc;
            resSha = sha;
            resFetchedAt = Date.now();
            resLastErr = '';
            return { doc: resDoc, sha: resSha, cached: false };
          }
          if (contentB64) return parseB64(contentB64);
          if (sha) {
            return origFetch(
              'https://api.github.com/repos/' + encodeURIComponent(cfg.owner) + '/' + encodeURIComponent(cfg.repo) + '/git/blobs/' + encodeURIComponent(sha),
              { method: 'GET', headers: ghHeaders(cfg.token), cache: 'no-store' }
            ).then(function (rb) {
              if (!rb.ok) throw new Error('Blob HTTP ' + rb.status);
              return rb.json().then(function (bj) { return parseB64(bj && bj.content ? bj.content : ''); });
            });
          }
          return parseB64('');
        });
      }
      if (!cfg.token && (resp.status === 403 || resp.status === 429)) {
        return fetchRawFallback();
      }
      if (resp.status === 404) {
        resDoc = { version: 1, items: [], deleted_ids: [] };
        resSha = null;
        resFetchedAt = Date.now();
        resLastErr = '';
        return { doc: resDoc, sha: null, missing: true };
      }
      throw new Error('GitHub Research HTTP ' + resp.status);
    }).catch(function (err) {
      resLastErr = String(err && err.message ? err.message : err);
      if (!cfg.token) {
        return fetchRawFallback().catch(function () {
          return resDoc ? { doc: resDoc, sha: resSha, cached: true, err: resLastErr } : { doc: null, sha: null, err: resLastErr };
        });
      }
      if (resDoc) return { doc: resDoc, sha: resSha, cached: true, err: resLastErr };
      return { doc: null, sha: null, err: resLastErr };
    });
  }

  function putSharedResearch(nextDoc, sha, commitMsg) {
    var cfg = loadCfg();
    if (!cfg.token) {
      return Promise.reject(new Error('팀 공유 업로드 키가 연결되지 않았습니다.'));
    }
    var apiUrl =
      'https://api.github.com/repos/' +
      encodeURIComponent(cfg.owner) + '/' +
      encodeURIComponent(cfg.repo) + '/contents/' +
      encodeURIComponent(RESEARCH_PATH);
    var payload = {
      message: commitMsg || ('update shared research (' + (nextDoc.updated_at || nowKstIso()) + ')'),
      content: utf8ToB64(JSON.stringify(nextDoc, null, 2)),
      branch: RESEARCH_BRANCH
    };
    if (sha) payload.sha = sha;
    return origFetch(apiUrl, {
      method: 'PUT',
      headers: Object.assign({ 'Content-Type': 'application/json' }, ghHeaders(cfg.token)),
      body: JSON.stringify(payload)
    }).then(function (resp) {
      return resp.json().catch(function () { return {}; }).then(function (j) {
        if (!resp.ok) {
          var msgR = resp.status === 401
            ? '저장된 인증 토큰이 구버전(만료)입니다. [● 팀 공유 · 초대 링크] → [연결 해제] 후 최신 초대 링크로 다시 연결해 주세요.'
            : ((j && j.message) || ('GitHub PUT HTTP ' + resp.status));
          var e = new Error(msgR);
          e.status = resp.status;
          throw e;
        }
        resDoc = nextDoc;
        resSha = (j && j.content && j.content.sha) ? j.content.sha : null;
        resFetchedAt = Date.now();
        resLastErr = '';
        return { ok: true, doc: resDoc, sha: resSha };
      });
    });
  }

  function uploadResearchFile(itemId, fileName, fileB64, commitMsg) {
    var cfg = loadCfg();
    if (!cfg.token) {
      return Promise.reject(new Error('팀 공유 업로드 키가 연결되지 않았습니다.'));
    }
    var rawB64 = String(fileB64 || '').trim();
    var commaIdx = rawB64.indexOf(',');
    if (commaIdx !== -1 && rawB64.slice(0, commaIdx).indexOf('base64') !== -1) {
      rawB64 = rawB64.slice(commaIdx + 1);
    }
    rawB64 = rawB64.replace(/\s+/g, '');
    var approxBytes = Math.floor(rawB64.length * 0.75);
    if (approxBytes > 25 * 1024 * 1024) {
      return Promise.reject(new Error('클라우드 직접 업로드는 파일당 최대 25MB까지 지원합니다.'));
    }
    var extMatch = String(fileName || '').toLowerCase().match(/\.([a-z0-9]{1,8})$/);
    var ext = extMatch ? extMatch[1] : 'bin';
    var remotePath = 'files/' + String(itemId).replace(/[^A-Za-z0-9_-]/g, '') + '.' + ext;
    var apiUrl =
      'https://api.github.com/repos/' +
      encodeURIComponent(cfg.owner) + '/' +
      encodeURIComponent(cfg.repo) + '/contents/' +
      remotePath;

    // Check existing sha if overwriting same itemId
    return origFetch(apiUrl + '?ref=' + encodeURIComponent(RESEARCH_BRANCH) + '&t=' + Date.now(), {
      method: 'GET',
      headers: ghHeaders(cfg.token),
      cache: 'no-store'
    }).then(function (r) {
      return r.ok ? r.json().then(function (j) { return j && j.sha ? j.sha : null; }) : null;
    }, function () { return null; }).then(function (existingSha) {
      var payload = {
        message: commitMsg || ('upload research file ' + itemId + '.' + ext),
        content: rawB64,
        branch: RESEARCH_BRANCH
      };
      if (existingSha) payload.sha = existingSha;
      return origFetch(apiUrl, {
        method: 'PUT',
        headers: Object.assign({ 'Content-Type': 'application/json' }, ghHeaders(cfg.token)),
        body: JSON.stringify(payload)
      });
    }).then(function (resp) {
      return resp.json().catch(function () { return {}; }).then(function (j) {
        if (!resp.ok) {
          var msg401 = resp.status === 401
            ? '저장된 인증 토큰이 구버전(만료)입니다. 우측 상단 [● 팀 공유 · 초대 링크] → [연결 해제] 후 최신 초대 링크 또는 새 토큰으로 다시 연결해 주세요.'
            : ('파일 업로드 실패 (HTTP ' + resp.status + '): ' + ((j && j.message) || ''));
          throw new Error(msg401);
        }
        var rawUrl =
          'https://raw.githubusercontent.com/' +
          encodeURIComponent(cfg.owner) + '/' +
          encodeURIComponent(cfg.repo) + '/' +
          encodeURIComponent(RESEARCH_BRANCH) + '/' +
          remotePath;
        var ftype = ext;
        if (ext === 'htm') ftype = 'html';
        else if (ext === 'markdown') ftype = 'md';
        else if (['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg'].indexOf(ext) !== -1) ftype = 'image';
        return {
          remote_file_path: remotePath,
          remote_file_url: rawUrl,
          file_url: rawUrl,
          file_name: fileName,
          file_type: ftype,
          file_size: approxBytes
        };
      });
    });
  }

  function runResearchMutation(mutatorFn, commitMsg) {
    function attempt(tryNum) {
      return fetchSharedResearch(true).then(function (res) {
        if (!res.doc) {
          throw new Error('공유 리서치 목록 로드 실패: ' + (res.err || '네트워크 오류'));
        }
        var docCopy = JSON.parse(JSON.stringify(res.doc));
        if (!Array.isArray(docCopy.items)) docCopy.items = [];
        if (!Array.isArray(docCopy.deleted_ids)) docCopy.deleted_ids = [];
        var outcome = mutatorFn(docCopy);
        if (outcome && outcome.error) {
          var err = new Error(outcome.error);
          err.status = outcome.status || 400;
          throw err;
        }
        docCopy.version = 1;
        docCopy.updated_at = nowKstIso();
        docCopy.updated_by = loadCfg().device_label || 'team-browser';
        var maxNo = docCopy.items.reduce(function (m, x) { return Math.max(m, Number((x && x.no) || 0)); }, 0);
        docCopy.next_no = Math.max(Number(docCopy.next_no || 0), maxNo + 1);
        return putSharedResearch(docCopy, res.sha, commitMsg).then(function () {
          return outcome || { ok: true };
        });
      }).catch(function (err) {
        if (err && err.status === 409 && tryNum < 2) {
          return attempt(tryNum + 1);
        }
        throw err;
      });
    }
    return attempt(0);
  }

  function resRank(it) {
    if (!it || typeof it !== 'object') return [0, 0, 0];
    var ts = it.updated_at ? Date.parse(String(it.updated_at)) : (it.created_at ? Date.parse(String(it.created_at)) : 0);
    if (!Number.isFinite(ts)) ts = 0;
    var hasAn = (it.analysis && !it.analysis.error) ? 1 : 0;
    return [ts, Number(it.revision || 0), hasAn];
  }

  function mergeIntoResearchItems(snapshotItems, sharedDoc, localItems) {
    var delSet = {};
    ((sharedDoc && sharedDoc.deleted_ids) || []).forEach(function (id) {
      if (id) delSet[String(id)] = true;
    });
    var byId = {};
    var order = [];
    function consider(it, isLocalFallback) {
      if (!it || !it.id) return;
      var iid = String(it.id);
      if (!isLocalFallback && delSet[iid]) return;
      if (!byId[iid]) {
        byId[iid] = it;
        order.push(iid);
      } else if (rankGt(resRank(it), resRank(byId[iid]))) {
        var prev = byId[iid];
        var next = Object.assign({}, it);
        if (!next.analysis && prev.analysis && next.file_name === prev.file_name) next.analysis = prev.analysis;
        if (!next.no && prev.no) next.no = prev.no;
        byId[iid] = next;
      }
    }
    ((sharedDoc && sharedDoc.items) || []).forEach(function (x) { consider(x, false); });
    (snapshotItems || []).forEach(function (x) { consider(x, false); });
    (localItems || []).forEach(function (x) { consider(x, true); });

    var all = order.map(function (id) { return byId[id]; });
    var maxNo = all.reduce(function (m, x) { return Math.max(m, Number(x.no || 0)); }, 0);
    var needNo = all.filter(function (x) { return !Number(x.no || 0); });
    needNo.sort(function (a, b) {
      return (Date.parse(String(a.created_at || a.date || '')) || 0) - (Date.parse(String(b.created_at || b.date || '')) || 0);
    });
    needNo.forEach(function (x) {
      maxNo += 1;
      x.no = maxNo;
    });
    all.sort(function (a, b) {
      var dn = Number(b.no || 0) - Number(a.no || 0);
      if (dn !== 0) return dn;
      return (Date.parse(String(b.created_at || b.date || '')) || 0) - (Date.parse(String(a.created_at || a.date || '')) || 0);
    });
    return all;
  }

  function getLocalPendingResearchCount() {
    try {
      var arr = JSON.parse(localStorage.getItem(LOCAL_RES_KEY) || '[]');
      return Array.isArray(arr) ? arr.length : 0;
    } catch (e) {
      return 0;
    }
  }

  window.fitdSharedSync = {
    isLocalServer: isLocalServer,
    isOwner: function () {
      return Boolean(isLocalServer || ownerFlag);
    },
    verifyOwnerFromLocalDesk: verifyOwnerFromLocalDesk,
    revokeOwner: function () {
      ownerFlag = false;
      try { localStorage.removeItem(OWNER_KEY); } catch (e) {}
      try { window.dispatchEvent(new CustomEvent('fitd-owner-verified', { detail: { owner: false } })); } catch (e) {}
    },
    consumeJustConnected: function () {
      var v = justConnected;
      justConnected = false;
      return v;
    },
    getStatus: function () {
      var cfg = loadCfg();
      return {
        isLocalServer: isLocalServer,
        hasWriteKey: Boolean(cfg.token),
        owner: cfg.owner,
        repo: cfg.repo,
        branch: cfg.branch,
        path: cfg.path,
        deviceLabel: cfg.device_label || '',
        lastRemoteAt: memDoc ? (memDoc.updated_at || '') : '',
        lastRemoteOpen: memDoc ? (memDoc.positions || []).filter(function (p) { return p && p.status === 'OPEN'; }).length : 0,
        lastErr: lastErr,
        localPendingCount: getLocalPendingCount(),
        localPendingResearchCount: getLocalPendingResearchCount(),
        researchLastErr: resLastErr
      };
    },
    nowKstIso: nowKstIso,
    nowKstReceived: nowKstReceived,
    fetchSharedLedger: fetchSharedLedger,
    runWithRetry: runWithRetry,
    mergeIntoStatePositions: mergeIntoStatePositions,
    fetchSharedResearch: fetchSharedResearch,
    uploadResearchFile: uploadResearchFile,
    runResearchMutation: runResearchMutation,
    mergeIntoResearchItems: mergeIntoResearchItems,
    buildShareInviteFromBrowser: buildShareInviteFromBrowser,
    autoBootstrapFromLocalDesk: autoBootstrapFromLocalDesk,
    clearLocalResearch: function () {
      try { localStorage.removeItem(LOCAL_RES_KEY); } catch (e) {}
      return { ok: true };
    },
    uploadLocalResearch: function () {
      var cfg = loadCfg();
      if (!cfg.token) return Promise.reject(new Error('먼저 팀 공유 업로드 키를 연결해 주세요.'));
      var loc = [];
      try { loc = JSON.parse(localStorage.getItem(LOCAL_RES_KEY) || '[]'); } catch (e) { loc = []; }
      if (!Array.isArray(loc) || !loc.length) return Promise.resolve({ ok: true, uploaded: 0 });

      var seq = Promise.resolve([]);
      loc.forEach(function (it) {
        seq = seq.then(function (acc) {
          var newId = 'res_' + Math.random().toString(16).slice(2, 12);
          var hasDataFile = it && it.file_url && String(it.file_url).indexOf('data:') === 0 && it.file_name;
          var upProm = hasDataFile
            ? uploadResearchFile(newId, it.file_name, it.file_url, 'migrate local research ' + newId)
            : Promise.resolve(null);
          return upProm.then(function (fmeta) {
            var clean = JSON.parse(JSON.stringify(it));
            delete clean._browser_local;
            clean.id = newId;
            clean.no = 0;
            clean.revision = 1;
            clean.updated_at = nowKstIso();
            if (fmeta) {
              clean.file_url = fmeta.file_url;
              clean.remote_file_path = fmeta.remote_file_path;
              clean.remote_file_url = fmeta.remote_file_url;
              clean.file_name = fmeta.file_name;
              clean.file_type = fmeta.file_type;
              clean.file_size = fmeta.file_size;
            } else if (clean.file_url && String(clean.file_url).indexOf('data:') === 0) {
              clean.file_url = '';
            }
            acc.push(clean);
            return acc;
          });
        });
      });

      return seq.then(function (prepared) {
        return runResearchMutation(function (doc) {
          var maxNo = (doc.items || []).reduce(function (m, x) { return Math.max(m, Number((x && x.no) || 0)); }, 0);
          var nextNo = Math.max(Number(doc.next_no || 0), maxNo + 1);
          prepared.forEach(function (it) {
            it.no = nextNo++;
            doc.items.unshift(it);
          });
          doc.next_no = nextNo;
          return { ok: true, uploaded: prepared.length };
        }, 'migrate ' + prepared.length + ' browser-local research items');
      }).then(function (res) {
        try { localStorage.removeItem(LOCAL_RES_KEY); } catch (e) {}
        return res;
      });
    },
    connectWithInput: function (rawInput, deviceLabel) {
      var parsed = extractSyncKeyFromInput(rawInput);
      if (!parsed || !parsed.token) {
        return Promise.reject(new Error('올바른 초대 링크, 동기화 코드 또는 GitHub 토큰(ghp_/github_pat_)을 입력해 주세요.'));
      }
      var prev = loadCfg();
      saveCfg({
        owner: parsed.owner || DEFAULT_CFG.owner,
        repo: parsed.repo || DEFAULT_CFG.repo,
        branch: parsed.branch || DEFAULT_CFG.branch,
        path: parsed.path || DEFAULT_CFG.path,
        token: String(parsed.token).trim(),
        device_label: String(deviceLabel || prev.device_label || '').trim()
      });
      // Verify token actually has read access to the ledger repo
      var cfg = loadCfg();
      return origFetch(
        'https://api.github.com/repos/' + encodeURIComponent(cfg.owner) + '/' + encodeURIComponent(cfg.repo),
        { headers: ghHeaders(cfg.token), cache: 'no-store' }
      ).then(function (r) {
        if (!r.ok) {
          saveCfg(prev);
          throw new Error('GitHub 인증 실패 (HTTP ' + r.status + ') — 키를 다시 확인해 주세요.');
        }
        return r.json().then(function (repoInfo) {
          if (repoInfo && repoInfo.permissions && repoInfo.permissions.push === false) {
            saveCfg(prev);
            throw new Error('이 토큰에는 저장소 쓰기(Contents Write) 권한이 없습니다.');
          }
          memFetchedAt = 0;
          return fetchSharedLedger(true).then(function () {
            return { ok: true, owner: cfg.owner, repo: cfg.repo };
          });
        });
      });
    },
    disconnect: function () {
      try { localStorage.removeItem(CFG_KEY); } catch (e) {}
      memFetchedAt = 0;
      return { ok: true };
    },
    uploadLocalPositions: function () {
      var cfg = loadCfg();
      if (!cfg.token) {
        return Promise.reject(new Error('먼저 팀 공유 쓰기 키를 연결해 주세요.'));
      }
      var localArr = [];
      try {
        localArr = JSON.parse(localStorage.getItem(LOCAL_POS_KEY) || '[]');
        if (!Array.isArray(localArr)) localArr = [];
      } catch (e) { localArr = []; }
      var openLocal = localArr.filter(function (p) { return p && p.status === 'OPEN'; });
      if (!openLocal.length) {
        return Promise.resolve({ ok: true, uploaded: 0 });
      }
      return runWithRetry(function (doc) {
        var delSet = {};
        (doc.deleted_ids || []).forEach(function (id) { delSet[String(id)] = true; });
        var byId = {};
        (doc.positions || []).forEach(function (p) { if (p && p.id) byId[String(p.id)] = p; });
        var count = 0;
        openLocal.forEach(function (lp) {
          var clean = JSON.parse(JSON.stringify(lp));
          delete clean._browser_local;
          clean.updated_at = new Date().toISOString();
          clean.revision = Number(clean.revision || 1) + 1;
          if (delSet[String(clean.id)]) {
            doc.deleted_ids = doc.deleted_ids.filter(function (x) { return String(x) !== String(clean.id); });
          }
          if (byId[String(clean.id)]) {
            Object.assign(byId[String(clean.id)], clean);
          } else {
            doc.positions.unshift(clean);
            byId[String(clean.id)] = clean;
          }
          count += 1;
        });
        return { ok: true, uploaded: count };
      }, 'upload ' + openLocal.length + ' browser positions to shared cloud ledger').then(function (res) {
        // Remove uploaded OPEN positions from browser-local fallback storage
        var remain = localArr.filter(function (p) { return !p || p.status !== 'OPEN'; });
        try { localStorage.setItem(LOCAL_POS_KEY, JSON.stringify(remain)); } catch (e) {}
        return res;
      });
    }
  };
})();
