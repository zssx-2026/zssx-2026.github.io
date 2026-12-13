/* Infinity OAuth · 授权页（静态站版本）
 *
 * 没有服务端：账户就在这个浏览器里（加密仓库 + Ed25519 密钥）。本页做三件事：
 *   1. 用密码短语解锁账户；
 *   2. 展示应用名与申请的权限；
 *   3. 允许后把带签名的账户快照塞进 code 回跳给应用（应用用快照里的公钥验签）。
 */
'use strict';
(function () {
  var core = window.__ACCOUNT_CORE;
  var gate = document.getElementById('gate');
  var q = new URLSearchParams(location.search);
  var clientId = q.get('client_id') || '';
  var redirectUri = q.get('redirect_uri') || '';
  var state = q.get('state') || '';
  var scope = q.get('scope') || 'profile email';

  function esc(text) {
    return String(text === undefined || text === null ? '' : text).replace(/[&<>"']/g, function (ch) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch];
    });
  }

  function fail(message) {
    gate.innerHTML = '<h1>无法授权</h1><p class="oauth-bad">' + esc(message) + '</p>';
  }

  function goError(reason) {
    if (!redirectUri) { fail('缺少 redirect_uri'); return; }
    var url = new URL(redirectUri);
    url.searchParams.set('error', reason);
    if (state) url.searchParams.set('state', state);
    location.replace(url.toString());
  }

  function base64url(bytes) {
    var bin = '';
    for (var i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  function consent(account) {
    var name = (account && (account.displayName || account.email)) || '';
    gate.innerHTML = ''
      + '<h1>授权 ' + esc(clientId || '应用') + '</h1>'
      + '<p>以 <b>' + esc(name) + '</b> 的身份继续。</p>'
      + '<p>该应用将读取：<b>' + esc(scope) + '</b></p>'
      + '<div class="oauth-row"><button type="button" id="allow" class="primary">允许</button>'
      + '<button type="button" id="deny">拒绝</button></div>'
      + '<div class="oauth-note" id="note"></div>';
    document.getElementById('deny').addEventListener('click', function () { goError('access_denied'); });
    document.getElementById('allow').addEventListener('click', function () {
      var allow = document.getElementById('allow');
      var note = document.getElementById('note');
      allow.disabled = true;
      allow.textContent = '授权中…';
      Promise.resolve(core.exportProductFile()).then(function (result) {
        if (!result || !result.ok || !result.snapshot) throw new Error('export-failed');
        var grant = { v: 1, aud: clientId, exp: Date.now() + 5 * 60 * 1000, state: state, account: result.snapshot };
        var json = new TextEncoder().encode(JSON.stringify(grant));
        var code = base64url(json);
        var url = new URL(redirectUri);
        url.searchParams.set('code', code);
        if (state) url.searchParams.set('state', state);
        location.replace(url.toString());
      }).catch(function (err) {
        allow.disabled = false;
        allow.textContent = '允许';
        if (note) note.textContent = '授权失败：' + ((err && err.message) || err);
      });
    });
  }

  function unlockForm(accountExists) {
    if (!accountExists) {
      gate.innerHTML = '<h1>这台浏览器还没有 Infinity 账户</h1>'
        + '<p>先在 Infinity.Inc 创建账户，再回到这个链接继续授权。</p>'
        + '<div class="oauth-row"><a class="primary" href="../../signup/" style="text-align:center;padding:9px 14px;border-radius:9px;text-decoration:none">去创建账户</a></div>';
      return;
    }
    gate.innerHTML = '<h1>解锁 Infinity 账户</h1>'
      + '<p>' + esc(clientId || '应用') + ' 请求访问你的资料。</p>'
      + '<label class="oauth-field"><span>密码短语</span><input id="pass" type="password" autocomplete="current-password" autofocus></label>'
      + '<div class="oauth-row"><button type="button" id="unlock" class="primary">解锁</button></div>'
      + '<div class="oauth-note oauth-bad" id="err"></div>';
    var input = document.getElementById('pass');
    var button = document.getElementById('unlock');
    var err = document.getElementById('err');
    function submit() {
      var value = String(input.value || '');
      if (!value) { err.textContent = '请输入密码短语'; return; }
      button.disabled = true;
      button.textContent = '解锁中…';
      Promise.resolve(core.unlock(value)).then(function (result) {
        button.disabled = false;
        button.textContent = '解锁';
        if (!result || !result.ok) { err.textContent = '密码短语不正确'; return; }
        var st = result.state || core.state();
        consent({ displayName: st && st.displayName, email: st && st.email });
      }).catch(function (e) { button.disabled = false; button.textContent = '解锁'; err.textContent = '解锁失败'; });
    }
    button.addEventListener('click', submit);
    input.addEventListener('keydown', function (event) { if (event.key === 'Enter') submit(); });
  }

  function start() {
    if (!core) { fail('账户模块未加载'); return; }
    if (!/^https?:\/\//i.test(redirectUri)) { fail('redirect_uri 不合法'); return; }
    if (!/^[A-Za-z0-9._-]{1,64}$/.test(clientId)) { fail('client_id 不合法'); return; }
    var exists = false;
    try { exists = core.hasAccount(); } catch (e) { exists = false; }
    var st = null;
    try { st = core.state(); } catch (e) { st = null; }
    if (st && st.unlocked) { consent({ displayName: st.displayName, email: st.email }); return; }
    unlockForm(exists);
  }

  try { start(); } catch (err) { fail((err && err.message) || String(err)); }
})();
