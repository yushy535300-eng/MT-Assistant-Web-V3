const SDK_URL = 'https://game.3699tw.com/sdk/g3699-embed.js';
type LoginInput = { session: string; platform: "tz" | "ofa"; account: string; password: string };
type Sdk = { login(input: LoginInput): Promise<{ token?: string; reason?: string }> };
let sdkLoading: Promise<Sdk> | undefined;

const errors: Record<string, string> = {
  rate_limited: '登入次數過多，請稍後再試',
  invalid_request: '無法確認登入請求，請重新整理',
  platform_mismatch: '帳號登入設定已變更，請重新登入',
  integration_unconfigured: '平台串接尚未設定',
  integration_key_invalid: '平台串接金鑰失效，請聯繫客服',
  integration_not_enabled: '平台串接權限未開通或已到期',
  integration_unavailable: '暫時無法取得通行證，請稍後再試',
  platform: '平台拒絕登入，請確認帳號與密碼',
  unreachable: '暫時無法連線到平台，請稍後再試',
  denied: '通行證已失效或線路停用，請重新按下登入',
  quota: '平台串接餘額不足，請聯繫客服',
  bad_request: '平台登入參數有誤，請聯繫客服'
};

function loadSdk() {
  if (!sdkLoading) {
    sdkLoading = new Promise<Sdk>((resolve, reject) => {
      const script = document.createElement('script');
      const fail = () => {
        clearTimeout(timer);
        script.remove();
        reject(new Error('平台 SDK 載入失敗，請稍後再試'));
      };
      const timer = setTimeout(fail, 10000);
      script.src = SDK_URL;
      script.onload = () => {
        const sdk = (window as Window & { G3699?: Sdk }).G3699;
        if (typeof sdk?.login !== 'function') return fail();
        clearTimeout(timer);
        resolve(sdk);
      };
      script.onerror = fail;
      document.head.appendChild(script);
    }).catch(error => {
      sdkLoading = undefined;
      throw error;
    });
  }
  return sdkLoading;
}

export async function loginWithUrntech({ platform, account, password }: Omit<LoginInput, "session">) {
  const mode = await fetch('/api/game/login-mode', { cache: 'no-store', credentials: 'same-origin' });
  const settings = await mode.json().catch(() => null);
  if (!mode.ok || typeof settings?.enabled !== 'boolean') throw new Error(errors.integration_unavailable);
  if (!settings.enabled) return null;

  const sdk = await loadSdk();
  const response = await fetch('/game/session', {
    method: 'POST',
    credentials: 'same-origin',
    cache: 'no-store',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ account })
  });
  const data = await response.json().catch(() => null);
  if (!response.ok || !data?.session) {
    throw new Error(errors[data?.reason] || errors.integration_unavailable);
  }

  if (data.platform?.toLowerCase() !== platform) throw new Error(errors.platform_mismatch);

  let result;
  try {
    result = await sdk.login({ session: data.session, platform, account, password });
  } catch (error) {
    throw new Error(errors[(error as { reason?: string })?.reason ?? ''] || '平台登入失敗，請稍後再試');
  }
  if (typeof result?.token !== 'string' || !result.token) {
    throw new Error(errors[result?.reason ?? ''] || '平台未回傳登入憑證');
  }
  return result.token;
}
