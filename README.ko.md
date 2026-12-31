# safe-login-mcp

[English](README.md)

AI가 요청하면 1Password에 저장된 로그인을 브라우저에 대신 입력해 주는 작은 로컬 MCP 서버입니다. 비밀번호는 내 컴퓨터에서 입력되고, 이 서버가 AI에게 돌려주지 않습니다. Mac과 Windows만 지원합니다.

> **실험 단계이며 외부 보안 점검을 받지 않았습니다.** 1Password와 무관한 비공식 프로젝트입니다. 중요하지 않은 계정으로 먼저 써보세요.

## 동작 방식

1. AI가 로그인 칸을 클릭하고 `fill_login_field`를 호출합니다.
2. 서버가 브라우저에서 실제 페이지 주소를 읽습니다. AI가 알려주는 주소는 믿지 않습니다.
3. 1Password에 저장된 주소와 호스트가 정확히 같아야 합니다(`www.`는 무시). localhost를 빼고 HTTPS만 됩니다.
4. **입력할 때마다** Windows Hello 또는 Touch ID로 직접 승인합니다. Mac 로그인 암호로는 승인할 수 없습니다.
5. 1Password CLI로 값을 읽고, 페이지와 칸을 다시 확인한 뒤 바로 입력합니다. 클립보드는 쓰지 않습니다.

비밀번호는 비밀번호 칸에만 입력하고, 다른 사이트의 프레임 안에 있는 칸은 거부합니다.

## 준비물

- Node.js 20 이상
- 1Password 데스크톱 앱과 [1Password CLI](https://developer.1password.com/docs/cli/get-started/). 앱의 **설정 > 개발자**에서 CLI 연동을 켜세요.
- Windows: Windows Hello(PIN만 있어도 됨), Chrome·Edge·Brave 중 하나
- Mac: Touch ID가 있는 Mac 또는 키보드, Xcode Command Line Tools, Chrome·Edge·Brave·Safari 중 하나

## 설치

```bash
git clone https://github.com/Woollim/safe-login-mcp.git
cd safe-login-mcp
npm ci
npm run build:mac   # Mac만
claude mcp add safe-login -- node /전체/경로/safe-login-mcp/src/server.js
```

1Password에 `AI Logins` 보관함을 만들고 AI에게 맡길 로그인만 넣으세요. Mac은 **시스템 설정 > 개인정보 보호 및 보안 > 손쉬운 사용**에서 서버를 실행하는 앱을 허용해야 합니다.

## 한계

- **승인하려면 컴퓨터 앞에 있거나 화면에 원격으로 접속해야 합니다.** 무인 접속은 일부러 지원하지 않습니다.
- 일회용 코드, 패스키, 카드, "Google로 로그인"은 지원하지 않습니다.
- 페이지에서 스크립트를 실행할 수 있는 AI는 입력된 값을 읽을 수 있습니다. [SECURITY.md](SECURITY.md)를 참고하세요.
- Windows는 Chrome에서 가짜 비밀번호로 입력을 확인했습니다. **1Password까지 연결한 전체 과정과 Mac의 실제 입력은 아직 확인하지 못했습니다.**
