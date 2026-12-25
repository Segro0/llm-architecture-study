// LLM 스터디 사이트의 'GitHub으로 로그인' 중계.
// GitHub은 브라우저만으로 로그인 토큰을 받는 걸 막아 두어서, 비밀키를 가진 이 Worker가 그 한 단계만 대신한다.
// 받은 토큰은 저장하지 않고 사이트 주소의 #gh_token= 으로 돌려준 뒤, 사이트가 바로 주소에서 지운다.
//
// Cloudflare Worker 환경 변수
//   GITHUB_CLIENT_ID      GitHub App의 Client ID
//   GITHUB_CLIENT_SECRET  GitHub App의 Client secret (Secret으로 넣는다)
//   SITE_ORIGIN           사이트 주소의 앞부분. 예: https://내ID.github.io

const COOKIE = 'llm_study_oauth';

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    // 브라우저가 보내는 주소는 도메인이 소문자다. 내ID에 대문자를 적어도 맞게 소문자로 견준다.
    const site = String(env.SITE_ORIGIN || '').replace(/\/$/, '').toLowerCase();
    if (!site || !env.GITHUB_CLIENT_ID || !env.GITHUB_CLIENT_SECRET) {
      return text('Worker 환경 변수(GITHUB_CLIENT_ID, GITHUB_CLIENT_SECRET, SITE_ORIGIN)를 먼저 넣는다.', 500);
    }

    if (url.pathname === '/login') {
      const back = url.searchParams.get('return') || '';
      if (!back.startsWith(`${site}/`)) return text('돌아갈 주소가 이 사이트가 아니다.', 400);
      const state = crypto.randomUUID();
      const gh = new URL('https://github.com/login/oauth/authorize');
      gh.searchParams.set('client_id', env.GITHUB_CLIENT_ID);
      gh.searchParams.set('redirect_uri', `${url.origin}/callback`);
      gh.searchParams.set('state', state);
      const cookie = encodeURIComponent(JSON.stringify({ state, back }));
      return new Response(null, {
        status: 302,
        headers: {
          Location: gh.toString(),
          'Set-Cookie': `${COOKIE}=${cookie}; Path=/; Max-Age=600; HttpOnly; Secure; SameSite=Lax`,
        },
      });
    }

    if (url.pathname === '/callback') {
      let saved = null;
      try {
        const raw = (request.headers.get('Cookie') || '').match(new RegExp(`(?:^|;\\s*)${COOKIE}=([^;]+)`));
        saved = raw ? JSON.parse(decodeURIComponent(raw[1])) : null;
      } catch (e) {
        saved = null;
      }
      if (!saved || !saved.back || !String(saved.back).startsWith(`${site}/`)) {
        return text('로그인을 처음부터 다시 시작한다. 사이트의 로그인 버튼을 누른다.', 400);
      }
      const back = String(saved.back).split('#')[0];
      const code = url.searchParams.get('code');
      if (!code || url.searchParams.get('state') !== saved.state) {
        return redirect(`${back}#gh_error=${encodeURIComponent('로그인 확인에 실패했다')}`);
      }
      let data = {};
      try {
        const res = await fetch('https://github.com/login/oauth/access_token', {
          method: 'POST',
          headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
          body: JSON.stringify({
            client_id: env.GITHUB_CLIENT_ID,
            client_secret: env.GITHUB_CLIENT_SECRET,
            code,
            redirect_uri: `${url.origin}/callback`,
          }),
        });
        data = await res.json();
      } catch (e) {
        data = {};
      }
      if (!data.access_token) {
        const why = data.error_description || data.error || '토큰을 받지 못했다';
        return redirect(`${back}#gh_error=${encodeURIComponent(why)}`);
      }
      return redirect(`${back}#gh_token=${encodeURIComponent(data.access_token)}`);
    }

    return text('LLM 스터디 로그인 중계다. 사이트의 로그인 버튼으로 들어온다.', 200);
  },
};

function redirect(to) {
  return new Response(null, {
    status: 302,
    headers: {
      Location: to,
      'Cache-Control': 'no-store',
      'Set-Cookie': `${COOKIE}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax`,
    },
  });
}

function text(body, status) {
  return new Response(body, { status, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' } });
}
