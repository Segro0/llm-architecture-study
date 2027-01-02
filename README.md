# LLM Architecture Study

2027년 1~2월 LLM Architecture Study의 사이트와 과제를 모아 두는 저장소다. 사이트는 [Quarto](https://quarto.org)로 만들고 GitHub Pages로 올린다. 참가자는 사이트 주소만 받고, 사이트의 '내 과제' 화면에서 과제를 올리고, 고치고, 지운다.

- 저장소 이름: `llm-architecture-study`
- 사이트: https://segro0.github.io/llm-architecture-study

## 처음 한 번 설정 (운영자)

1. GitHub에서 **Public** 저장소를 `llm-architecture-study`라는 이름으로 만들고 이 파일들을 올린다.
2. 다른 계정으로 옮길 때는 `_quarto.yml`, `weeks/_metadata.yml`, 이 README에 적힌 `segro0`(`Segro0`)을 그 계정 ID로 바꾼다. `assets/config.js`는 github.io 주소를 쓰면 그대로 둔다.
3. 저장소 **Settings → Pages**에서 Source를 **GitHub Actions**로 고른다.
4. **Actions** 탭에서 '사이트 배포'를 열고 **Run workflow**를 누른다. 몇 분 뒤 사이트가 열린다.
5. **Settings → Collaborators**에서 참가자를 초대한다. 초대받은 사람만 과제를 올릴 수 있다.

## 로그인: GitHub으로 로그인 버튼 (운영자가 한 번 설정)

참가자는 '내 과제' 화면에서 버튼만 누른다. GitHub은 브라우저만으로 로그인을 끝내지 못하게 해 두어서, 비밀키를 가진 작은 중계 코드가 하나 필요하다. Cloudflare 무료 계정에 올린다.

로그인에는 GitHub App을 쓴다. GitHub App으로 받은 로그인은 이 저장소에만 쓸 수 있다. (OAuth App을 쓰면 참가자의 모든 공개 저장소에 쓰기 권한이 생기므로 쓰지 않는다.)

1. **Cloudflare Worker 만들기.** Cloudflare 대시보드에서 **Workers & Pages → Create application → Hello World**로 만든다. 이름은 예를 들어 `llm-study-auth`. **Edit code**에서 `auth-worker/worker.js` 내용을 붙여 넣고 **Deploy**를 누른다. 주소(`https://llm-study-auth.내이름.workers.dev`)를 적어 둔다. `내이름` 부분은 **Workers & Pages → Your subdomain → Change**에서 바꾼다. 이 주소는 공개되니 메일 아이디처럼 드러내기 싫은 이름은 먼저 바꾼다. Worker의 **Access**(Cloudflare Access)는 켜지 않는다. 켜면 참가자가 로그인하지 못한다.
2. **GitHub App 만들기.** GitHub **Settings → Developer settings → GitHub Apps → New GitHub App**.
   - GitHub App name: 아무 이름 (예: `llm-study-segro0`)
   - Homepage URL: 사이트 주소
   - Callback URL(화면에는 redirect URL로 나오기도 한다): `Worker 주소/callback`
   - Webhook: **Active**를 끈다.
   - Permissions → Repository permissions → **Contents: Read and write**. 나머지는 그대로 둔다.
   - Where can this GitHub App be installed?: **Any account**. 'Only on this account'로 만들면 참가자가 로그인 승인을 못 할 수 있다. 앱은 아래 3번에서 이 저장소에만 설치하므로, 참가자의 로그인은 다른 저장소를 건드리지 못한다.
   - 만든 뒤 화면의 **Client ID**를 적어 두고, **Generate a new client secret**을 눌러 나온 값을 적어 둔다.
3. **이 저장소에 설치하기.** 앱 화면 왼쪽의 **Install App → Install → Only select repositories**에서 이 저장소 하나만 고른다.
4. **Worker에 값 넣기.** Worker의 **Settings → Variables and Secrets**에 세 가지를 넣고 다시 Deploy한다.
   - `GITHUB_CLIENT_ID`: GitHub App의 Client ID
   - `GITHUB_CLIENT_SECRET`: Client secret (종류는 **Secret**)
   - `SITE_ORIGIN`: `https://segro0.github.io`
5. **사이트에 주소 넣기.** `assets/config.js`의 `authUrl`에 Worker 주소를 넣고 push한다. 그러면 '내 과제' 화면에 버튼이 생기고 토큰 칸은 사라진다.

사이트는 로그인을 3시간 동안 기억한다. 탭을 닫아도 남고, 3시간이 지나면 다시 로그인하라고 한다. 버튼을 한 번 더 누르면 바로 돌아온다. `authUrl`을 비워 두면 버튼 대신 토큰으로 로그인하는 칸이 나온다. 설정을 끝내기 전에 시험할 때 쓴다.

## 주마다 할 일 (운영자)

- **일정 상태:** '내 과제' 화면에서 로그인한 채로 홈에 가면, 일정의 각 줄에 **이번 주로** 버튼이 보인다(저장소 관리자에게만). 누르면 그 주가 '이번 주', 앞의 주가 '끝남'으로 바뀐다. 값은 `assets/status.json` 한 곳에 있다.
- **제출 현황:** '내 과제' 화면 위의 **제출 현황**을 누르면 참가자와 주차를 한 표로 본다(저장소 관리자에게만). 그 주 폴더에 보고서(.md)가 있으면 '올림'이다. 이름 칸에 적은 이름은 그 브라우저에만 저장되고 저장소에는 올라가지 않는다.
- **모임 전:** 주차 페이지의 **참고 코드 보기 → 참고 코드 고치기**로 들어가 그 주 참고 코드와 설명을 올린다. '고치기' 링크는 저장소 관리자에게만 보인다. 참가자는 그 페이지의 코드를 복사해 시작한다.
- **요일과 시간이 정해지면:** `index.qmd` 맨 위 `description`에 적는다.

## 내 컴퓨터에서 미리 보기

Quarto를 설치하고 저장소 폴더에서 실행한다.

```bash
quarto preview
```

'내 과제' 화면을 실제 저장소 없이 눌러 보려면 `assets/config.js`에 `demo: true`를 잠깐 넣는다. 브라우저 안의 가짜 저장소로 동작한다.

## 폴더 구조

```
index.qmd               홈: 일정, 처음 오는 사람 안내
weeks/                  주차별 페이지 8개
manage.qmd, assets/     내 과제 화면 (파일 올리기, 보고서 작성)
assets/weeks.js         주차 이름과 그 주에 올릴 파일
assets/templates/       주차별 보고서 안내
assets/status.json      일정 상태 (이번 주가 몇 주차인지)
theme.scss, styles.css  색과 글자
site.html               과제 페이지의 주차 링크와 고치기 링크
submissions/01~08/      주차별 과제. reference/는 참고 코드, 나머지는 참가자마다 폴더 하나
submissions/_template/  git으로 직접 올릴 때 쓰는 틀
auth-worker/            'GitHub으로 로그인' 버튼용 중계 코드
.github/workflows/      push하면 사이트를 다시 만드는 설정
```

git으로 직접 올릴 때는 `index.md`의 `include` 줄에 적은 파일 이름이 실제 파일과 같아야 한다. 다르면 사이트 빌드가 멈춘다. 내 과제 화면은 이 줄을 알아서 맞춘다.

## 과제 파일

- '내 과제'는 두 화면이다. **파일 올리기**는 코드(.py .json .txt), 그림(.png .jpg .gif .svg .webp), .csv를 받는다. **보고서 작성**은 큰 글칸 하나에 Markdown으로 쓰고 그림을 붙여 넣는다. 위에 그 주에 담을 것이 보이고, 미리보기를 누르면 모양을 볼 수 있다. 저장하면 `report.md`가 되고, 쓰던 글은 그 브라우저에 임시로 남는다.
- 실행 스크립트와 작업 설정(.sh .yaml .yml), 노트북(.ipynb)은 받지 않는다. 노트북으로 작업했다면 코드는 `.py`로 내려받아(Colab은 File → Download) 올리고, 그림은 보고서에 붙여 넣는다.
- 주차마다 올릴 파일은 `assets/weeks.js`와 `weeks/`의 그 주 페이지에 안내로 적혀 있다. 파일 이름은 바꿔도 된다.
- 내 과제 화면은 한 번 올릴 때 파일 여러 개와 과제 목록을 커밋 하나로 저장한다. 같은 순간에 다른 사람이 올려 GitHub이 거절하면 몇 초 뒤 저절로 다시 저장한다.
- 보고서 `.md`는 과제 페이지에 그대로 펼쳐진다. 맨 위의 `---` 머리말은 올릴 때 빠진다.
- 주차별 보고서 안내는 `assets/templates/report-주차.md`에서 고친다. `<!-- -->` 안의 `이름: 내용` 줄은 작성 화면에만 보이고, 주석 밖의 글(6주차의 속도 표)은 글칸에 처음부터 들어간다.
- 올리는 글에 키나 서버 경로처럼 보이는 글자가 있으면 올리기 전에 한 번 묻는다.

## 지킬 것

- 이 저장소와 사이트는 누구나 볼 수 있다. 연구실 내부 코드, 개인 정보, 논문 그림, 데이터와 가중치는 올리지 않는다.
- 같은 github.io 주소 아래의 페이지는 브라우저 저장 공간을 함께 쓴다. 협업자는 믿을 수 있는 사람만 초대한다.
