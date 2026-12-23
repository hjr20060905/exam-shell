/* 复习自检题库 · PWA Service Worker
 *
 * 两个缓存互不干扰：
 *   exam-shell-shell-<版本>  壳自身的静态文件（index / manifest / 图标）
 *   exam-sets-v1             用户导入的题包原文，永久保留，不随壳更新被清理
 *
 * 壳文件改动后：把 SHELL_VERSION 加一（v1 -> v2），
 * 新 SW 安装后 skipWaiting + clients.claim，旧壳缓存会在 activate 时删除；
 * 已导入的题包缓存（exam-sets-v1）不受影响。
 */
'use strict';

var SHELL_VERSION = 'v2';
var SHELL_PREFIX = 'exam-shell-shell-';
var SHELL_CACHE = SHELL_PREFIX + SHELL_VERSION;
var SETS_CACHE = 'exam-sets-v1';
var SHELL_ASSETS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './icons/apple-touch-icon.png'
];

self.addEventListener('install', function (event) {
  event.waitUntil(
    caches.open(SHELL_CACHE)
      .then(function (cache) { return cache.addAll(SHELL_ASSETS); })
      .then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys()
      .then(function (keys) {
        return Promise.all(keys.filter(function (k) {
          return k.indexOf(SHELL_PREFIX) === 0 && k !== SHELL_CACHE;
        }).map(function (k) { return caches.delete(k); }));
      })
      .then(function () { return self.clients.claim(); })
  );
});

self.addEventListener('fetch', function (event) {
  var req = event.request;
  if (req.method !== 'GET') return;
  var url;
  try { url = new URL(req.url); } catch (e) { return; }
  if (url.origin !== self.location.origin) return;

  var scopePath = new URL(self.registration.scope).pathname;
  if (url.pathname.indexOf(scopePath) !== 0) return;
  var rel = url.pathname.slice(scopePath.length);

  // 导入的题包：sets/<id>.html（忽略查询串），由 exam-sets-v1 缓存返回
  if (/^sets\/[A-Za-z0-9._-]+\.html$/.test(rel)) {
    event.respondWith(serveSet(url.origin + url.pathname));
    return;
  }
  // 壳自身
  event.respondWith(serveShell(req));
});

function serveSet(key) {
  return caches.open(SETS_CACHE)
    .then(function (cache) { return cache.match(key); })
    .then(function (hit) {
      if (!hit) return missingSetResponse();
      return hit.text().then(function (html) {
        return new Response(injectBackBar(html), {
          status: 200,
          headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }
        });
      });
    });
}

function missingSetResponse() {
  var body = '<!DOCTYPE html><html lang="zh-CN"><head><meta charset="UTF-8">'
    + '<meta name="viewport" content="width=device-width, initial-scale=1.0"><title>题包不存在</title>'
    + '<style>body{margin:0;font-family:"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif;background:#f3f5fa;color:#1e2433;'
    + 'display:grid;place-items:center;min-height:100vh;padding:24px;text-align:center}a{color:#4f46e5;font-weight:700}</style>'
    + '</head><body><div><h1 style="font-size:20px">找不到这个题包</h1>'
    + '<p>它可能已被移除，或尚未导入到这台设备。</p><p><a href="../">← 返回题库</a></p></div></body></html>';
  return new Response(body, { status: 404, headers: { 'Content-Type': 'text/html; charset=utf-8' } });
}

// 题包原文原样存在缓存里；每次返回时在最前面注入一条「← 题库」返回栏（不写回缓存）
function injectBackBar(html) {
  if (html.indexOf('id="exam-shell-bar"') >= 0) return html;
  var bar = '<div id="exam-shell-bar" style="position:sticky;top:0;z-index:200;display:flex;align-items:center;'
    + 'justify-content:space-between;gap:10px;padding:calc(6px + env(safe-area-inset-top)) 12px 6px;'
    + 'background:rgba(255,255,255,.94);backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);'
    + 'border-bottom:1px solid #e3e8f0;font-family:\'Segoe UI\',\'PingFang SC\',\'Microsoft YaHei\',-apple-system,sans-serif;'
    + 'font-size:14px;line-height:1.4;">'
    + '<a href="../" style="display:inline-flex;align-items:center;gap:4px;padding:5px 12px 5px 8px;border-radius:999px;'
    + 'background:#eef2ff;color:#4338ca;font-weight:700;text-decoration:none;">← 题库</a>'
    + '<span id="exam-shell-bar-title" style="flex:1;min-width:0;text-align:right;color:#647089;font-weight:600;'
    + 'font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;"></span>'
    + '</div>'
    + '<script>(function(){var e=document.getElementById("exam-shell-bar-title");if(e)e.textContent=document.title;})();<\/script>';
  var m = /<body([^>]*)>/i.exec(html);
  if (m) {
    var at = m.index + m[0].length;
    return html.slice(0, at) + bar + html.slice(at);
  }
  return bar + html;
}

function serveShell(req) {
  return caches.open(SHELL_CACHE).then(function (cache) {
    return cache.match(req, { ignoreSearch: true }).then(function (hit) {
      if (hit) return hit;
      return fetch(req).then(function (res) {
        if (res && res.ok && res.type === 'basic') {
          var copy = res.clone();
          cache.put(req, copy).catch(function () {});
        }
        return res;
      }).catch(function () {
        if (req.mode === 'navigate') {
          return cache.match(new URL('./index.html', self.registration.scope).href).then(function (fb) {
            return fb || new Response('离线且没有缓存', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
          });
        }
        return new Response('离线且没有缓存', { status: 503 });
      });
    });
  });
}
