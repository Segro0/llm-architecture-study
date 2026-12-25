# 로그인 중계

사이트의 'GitHub으로 로그인' 버튼이 쓰는 Cloudflare Worker다. 설정 방법은 저장소 맨 위 README의 'GitHub으로 로그인 버튼'에 있다.

wrangler를 쓴다면 이 폴더에서 실행한다.

```bash
npx wrangler deploy
npx wrangler secret put GITHUB_CLIENT_SECRET
```

`GITHUB_CLIENT_ID`와 `SITE_ORIGIN`은 Cloudflare 대시보드의 Settings → Variables and Secrets에서 넣는다.
