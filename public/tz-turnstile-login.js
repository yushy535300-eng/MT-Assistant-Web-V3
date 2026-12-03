(() => {
  'use strict';
  if (window.__tzTurnstileLogin) return;

  const TURNSTILE_SCRIPT_URL = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
  const LOGIN_PATH = '/api/v2/login';
  const LEGACY_LOGIN_PATH = '/api/v1/login';
  const DEFAULT_BASES = ['https://www.tz6868.com', 'https://www.tz6868.cc'];

  let scriptLoader = null;
  let activeCleanup = null;

  function loadTurnstileScript() {
    if (window.turnstile && typeof window.turnstile.render === 'function') {
      return Promise.resolve();
    }
    if (scriptLoader) return scriptLoader;
    scriptLoader = new Promise((resolve, reject) => {
      const existing = document.querySelector('script[src^="https://challenges.cloudflare.com/turnstile/v0/api.js"]');
      if (existing) {
        let tries = 0;
        const wait = () => {
          if (window.turnstile && typeof window.turnstile.render === 'function') return resolve();
          if (++tries > 100) {
            scriptLoader = null;
            return reject(new Error('人機驗證 SDK 載入逾時，請稍後再試'));
          }
          setTimeout(wait, 100);
        };
        wait();
        return;
      }
      const script = document.createElement('script');
      script.src = TURNSTILE_SCRIPT_URL;
      script.async = true;
      script.defer = true;
      script.onload = () => {
        if (window.turnstile && typeof window.turnstile.render === 'function') resolve();
        else {
          scriptLoader = null;
          reject(new Error('人機驗證 SDK 初始化失敗'));
        }
      };
      script.onerror = () => {
        scriptLoader = null;
        reject(new Error('人機驗證 SDK 載入失敗，請檢查網路連線'));
      };
      (document.head || document.documentElement).appendChild(script);
    });
    return scriptLoader;
  }

  function ensureModalStyles() {
    if (document.getElementById('tz-turnstile-modal-style')) return;
    const style = document.createElement('style');
    style.id = 'tz-turnstile-modal-style';
    style.textContent = [
      '.tz-ts-backdrop{position:fixed;inset:0;z-index:2147483000;background:rgba(4,10,20,.68);backdrop-filter:blur(4px);display:flex;align-items:center;justify-content:center;padding:16px;font-family:-apple-system,BlinkMacSystemFont,"Noto Sans TC","PingFang TC","Microsoft JhengHei",sans-serif;}',
      '.tz-ts-card{width:min(410px,100%);background:#ffffff;color:#1f2937;border-radius:12px;box-shadow:0 20px 55px rgba(0,0,0,.38);padding:20px 20px 18px;box-sizing:border-box;position:relative;}',
      '.tz-ts-head{display:flex;align-items:center;justify-content:space-between;margin-bottom:14px;}',
      '.tz-ts-title{font-size:18px;font-weight:700;color:#111827;margin:0;}',
      '.tz-ts-close{border:0;background:transparent;color:#6b7280;font-size:22px;line-height:1;width:32px;height:32px;border-radius:8px;cursor:pointer;display:flex;align-items:center;justify-content:center;}',
      '.tz-ts-close:hover{background:#f3f4f6;color:#111827;}',
      '.tz-ts-widget{min-height:72px;display:flex;align-items:center;justify-content:center;margin:6px 0 8px;}',
      '.tz-ts-status{font-size:12px;line-height:1.6;color:#4b5563;text-align:center;min-height:18px;margin-top:6px;word-break:break-word;}',
      '.tz-ts-status.is-error{color:#dc2626;}',
      '.tz-ts-actions{display:none;gap:8px;justify-content:center;margin-top:12px;}',
      '.tz-ts-actions.is-visible{display:flex;}',
      '.tz-ts-btn{border:1px solid #d1d5db;background:#fff;color:#374151;border-radius:8px;padding:7px 14px;font-size:13px;font-weight:600;cursor:pointer;}',
      '.tz-ts-btn.primary{border-color:#2563eb;background:#2563eb;color:#fff;}'
    ].join('');
    (document.head || document.documentElement).appendChild(style);
  }

  function formatTurnstileError(code) {
    const c = String(code || '').trim();
    if (c === '110200') {
      const host = (typeof location !== 'undefined' && location.hostname) ? location.hostname : '目前網域';
      return '人機驗證失敗 (Cloudflare 110200)：' + host + ' 尚未加入 TZ Cloudflare Turnstile 允許網域白名單，請通知 TZ 技術加入後重試。';
    }
    return c ? ('人機驗證失敗 (錯誤代碼 ' + c + ')，請點擊重試') : '人機驗證失敗，請點擊重試';
  }

  async function requestTurnstileToken(captchaConfig, loginPath) {
    if (!captchaConfig || !captchaConfig.sitekey || captchaConfig.provider !== 'turnstile') {
      return '';
    }
    if (activeCleanup) {
      try { activeCleanup(); } catch (_) {}
      activeCleanup = null;
    }

    await loadTurnstileScript();
    ensureModalStyles();

    const path = loginPath || LOGIN_PATH;
    const action = (captchaConfig.actions && captchaConfig.actions[path]) || 'login';

    return new Promise((resolve, reject) => {
      let settled = false;
      let widgetId = null;
      let lastErrorCode = '';
      let timer = null;

      const backdrop = document.createElement('div');
      backdrop.className = 'tz-ts-backdrop';
      backdrop.setAttribute('role', 'dialog');
      backdrop.setAttribute('aria-modal', 'true');
      backdrop.setAttribute('aria-label', '人機驗證');

      const card = document.createElement('div');
      card.className = 'tz-ts-card';

      const head = document.createElement('div');
      head.className = 'tz-ts-head';

      const title = document.createElement('h3');
      title.className = 'tz-ts-title';
      title.textContent = '人機驗證';

      const closeBtn = document.createElement('button');
      closeBtn.type = 'button';
      closeBtn.className = 'tz-ts-close';
      closeBtn.setAttribute('aria-label', '關閉');
      closeBtn.textContent = '×';

      head.appendChild(title);
      head.appendChild(closeBtn);

      const widgetBox = document.createElement('div');
      widgetBox.className = 'tz-ts-widget';

      const statusEl = document.createElement('div');
      statusEl.className = 'tz-ts-status';
      statusEl.textContent = '正在載入 Cloudflare 人機驗證…';

      const actionsEl = document.createElement('div');
      actionsEl.className = 'tz-ts-actions';

      const retryBtn = document.createElement('button');
      retryBtn.type = 'button';
      retryBtn.className = 'tz-ts-btn primary';
      retryBtn.textContent = '重新驗證';

      const cancelBtn = document.createElement('button');
      cancelBtn.type = 'button';
      cancelBtn.className = 'tz-ts-btn';
      cancelBtn.textContent = '取消';

      actionsEl.appendChild(retryBtn);
      actionsEl.appendChild(cancelBtn);

      card.appendChild(head);
      card.appendChild(widgetBox);
      card.appendChild(statusEl);
      card.appendChild(actionsEl);
      backdrop.appendChild(card);
      document.body.appendChild(backdrop);

      const removeWidget = () => {
        if (widgetId !== null && window.turnstile && typeof window.turnstile.remove === 'function') {
          try { window.turnstile.remove(widgetId); } catch (_) {}
        }
        widgetId = null;
      };

      const cleanup = () => {
        if (timer) { clearTimeout(timer); timer = null; }
        removeWidget();
        if (backdrop.parentNode) backdrop.parentNode.removeChild(backdrop);
        if (activeCleanup === cleanup) activeCleanup = null;
      };
      activeCleanup = cleanup;

      const finishReject = (message, extra) => {
        if (settled) return;
        settled = true;
        cleanup();
        const err = new Error(message);
        err.noFallback = true;
        err.captchaError = true;
        if (extra && typeof extra === 'object') Object.assign(err, extra);
        reject(err);
      };

      const finishResolve = (token) => {
        if (settled) return;
        settled = true;
        statusEl.className = 'tz-ts-status';
        statusEl.textContent = '驗證通過，正在登入…';
        setTimeout(() => {
          cleanup();
          resolve(String(token));
        }, 120);
      };

      const armTimeout = () => {
        if (timer) clearTimeout(timer);
        timer = setTimeout(() => {
          finishReject(lastErrorCode ? formatTurnstileError(lastErrorCode) : '人機驗證逾時，請重新登入', {
            errorCode: lastErrorCode || 'TIMEOUT'
          });
        }, 90000);
      };

      const mountWidget = () => {
        removeWidget();
        widgetBox.innerHTML = '';
        lastErrorCode = '';
        statusEl.className = 'tz-ts-status';
        statusEl.textContent = '請完成人機驗證以繼續登入';
        actionsEl.classList.remove('is-visible');
        armTimeout();
        try {
          widgetId = window.turnstile.render(widgetBox, {
            sitekey: captchaConfig.sitekey,
            action,
            language: 'zh-tw',
            callback: (token) => {
              if (token) finishResolve(token);
            },
            'expired-callback': () => {
              statusEl.className = 'tz-ts-status is-error';
              statusEl.textContent = '驗證已過期，請點擊重新驗證';
              actionsEl.classList.add('is-visible');
            },
            'error-callback': (code) => {
              lastErrorCode = String(code || '');
              statusEl.className = 'tz-ts-status is-error';
              statusEl.textContent = formatTurnstileError(lastErrorCode);
              actionsEl.classList.add('is-visible');
              return true;
            }
          });
        } catch (err) {
          finishReject((err && err.message) || '人機驗證渲染失敗');
        }
      };

      const onCancel = () => {
        if (lastErrorCode) {
          finishReject(formatTurnstileError(lastErrorCode), { errorCode: lastErrorCode, cancelled: true });
        } else {
          finishReject('已取消人機驗證', { cancelled: true });
        }
      };

      closeBtn.addEventListener('click', onCancel);
      cancelBtn.addEventListener('click', onCancel);
      retryBtn.addEventListener('click', mountWidget);
      backdrop.addEventListener('click', (ev) => {
        if (ev.target === backdrop) onCancel();
      });

      mountWidget();
    });
  }

  async function fetchJsonWithTimeout(url, options, timeoutMs) {
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
    try {
      const response = await fetch(url, Object.assign({}, options, controller ? { signal: controller.signal } : {}));
      const text = await response.text();
      let data = null;
      try { data = text ? JSON.parse(text) : null; } catch (_) {}
      return { response, data, text };
    } catch (error) {
      if (error && error.name === 'AbortError') {
        const err = new Error('登入驗證逾時，請稍後再試');
        err.aborted = true;
        throw err;
      }
      if (error && (error.rateLimited || error.status === 429 || (!(error instanceof TypeError) && error.message))) {
        throw error;
      }
      const err = new Error('瀏覽器無法連到登入驗證服務，請確認網路後再試');
      err.network = true;
      throw err;
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  function extractToken(data) {
    return (data && data.data && data.data.token)
      || (data && data.token)
      || (data && data.data && data.data.access_token)
      || (data && data.access_token)
      || '';
  }

  async function fetchCaptchaConfig(base, timeoutMs) {
    const { response, data } = await fetchJsonWithTimeout(base + '/api/v1/config', {
      method: 'GET',
      mode: 'cors',
      credentials: 'omit',
      headers: { Accept: 'application/json, text/plain, */*' }
    }, timeoutMs);
    if (!response.ok) {
      if (response.status === 404 || response.status === 405) return null;
      const err = new Error('無法取得登入設定 (HTTP ' + response.status + ')');
      err.status = response.status;
      throw err;
    }
    return (data && data.data && data.data.captcha) || null;
  }

  async function postTzLogin(base, path, username, password, deviceId, captchaToken, timeoutMs) {
    const headers = {
      'Content-Type': 'application/json',
      Accept: 'application/json, text/plain, */*'
    };
    if (captchaToken) headers['X-Captcha-Token'] = captchaToken;
    return fetchJsonWithTimeout(base + path, {
      method: 'POST',
      mode: 'cors',
      headers,
      body: JSON.stringify({ username, password, device_id: deviceId })
    }, timeoutMs);
  }

  async function loginWithTurnstile(bases, username, password, deviceId) {
    const candidates = Array.isArray(bases) && bases.length ? bases : DEFAULT_BASES;
    let lastError = null;

    for (let i = 0; i < candidates.length; i++) {
      const base = candidates[i];
      const hasFallback = i < candidates.length - 1;
      const timeoutMs = hasFallback ? 8000 : 15000;
      try {
        // 1) GET /api/v1/config (matches TZ official frontend flow)
        const captcha = await fetchCaptchaConfig(base, timeoutMs);

        // 2) If Turnstile is enforced, load api.js?render=explicit & get X-Captcha-Token
        let captchaToken = '';
        const needsTurnstile = !!(
          captcha &&
          captcha.sitekey &&
          captcha.provider === 'turnstile' &&
          captcha.enforce !== false
        );
        if (needsTurnstile) {
          captchaToken = await requestTurnstileToken(captcha, LOGIN_PATH);
        }

        // 3) POST /api/v2/login with X-Captcha-Token (fallback to /api/v1/login only on 404/405 when captcha not enforced)
        let res = await postTzLogin(base, LOGIN_PATH, username, password, deviceId, captchaToken, 15000);
        if (!needsTurnstile && (res.response.status === 404 || res.response.status === 405)) {
          res = await postTzLogin(base, LEGACY_LOGIN_PATH, username, password, deviceId, '', 15000);
        }

        const token = extractToken(res.data);
        if (!res.response.ok || !token) {
          const msg = String((res.data && (res.data.message || res.data.msg || res.data.error)) || '').trim();
          if (res.response.status === 429) {
            const err = new Error(msg || '平台暫時限制登入次數，請稍後再試');
            err.status = 429;
            err.rateLimited = true;
            err.noFallback = true;
            throw err;
          }
          if (
            res.response.status === 401 ||
            res.response.status === 422 ||
            /帳號|密碼|password|account|login/i.test(msg)
          ) {
            const err = new Error(msg || 'TZ 帳號或密碼不正確');
            err.status = res.response.status;
            err.authFailed = true;
            err.noFallback = true;
            throw err;
          }
          if (/captcha|turnstile|人機|驗證/i.test(msg) || (needsTurnstile && (res.response.status === 400 || res.response.status === 403))) {
            const err = new Error(msg || ('人機驗證未通過 (HTTP ' + res.response.status + ')'));
            err.status = res.response.status;
            err.captchaError = true;
            err.noFallback = true;
            throw err;
          }
          const err = new Error(msg || ('登入驗證失敗 (' + (res.response.status || 'NETWORK') + ')'));
          err.status = res.response.status;
          throw err;
        }

        return { base, token: String(token), data: res.data };
      } catch (error) {
        lastError = error;
        const isStop = !!(error && (error.noFallback || error.rateLimited || error.status === 429 || error.authFailed || error.captchaError));
        if (isStop || !hasFallback) throw error;
      }
    }

    throw lastError || new Error('瀏覽器無法連到登入驗證服務，請確認網路後再試');
  }

  window.__tzTurnstileLogin = {
    TURNSTILE_SCRIPT_URL,
    LOGIN_PATH,
    loadTurnstileScript,
    fetchCaptchaConfig,
    requestTurnstileToken,
    loginWithTurnstile
  };
})();
