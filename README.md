# Session & Issue Dashboard (Orca Plugin)

Orca 워크스페이스와 멀티 에이전트 세션이 어떤 **Jira 티켓, GitHub 이슈·PR, Confluence 페이지, 문서(Notion·Google Docs·사용자 정의 문서 ID)**를 다루고 있는지 한눈에 추적하는 독립 Orca 오른쪽 사이드바 플러그인입니다.

## 주요 기능 (6개 탭)

1. **워크스페이스**: 전체 워크스페이스 카드(상태·메모·읽음/안읽음·이름 변경·참조 추가/제거·설치된 에이전트 빠른 실행)와 소속 세션 카드
2. **이슈별 (이슈·문서)**: Jira 티켓, GitHub 이슈·PR, Confluence 페이지, 문서 ID 기준으로 참여 세션을 묶어 표시
3. **메시지**: Orca 오케스트레이션 메시지함(`orca orchestration inbox`)과 감독 워커 현황
4. **다시보기**: 채팅·터미널 세션 대화 기록 재생(`orca agent read`, 도구 호출 표시 토글)
5. **커밋**: 워크스페이스별 최근 Git 커밋 목록과 변경 파일 통계(`git show --stat`)
6. **자원**: Orca 앱 및 워크스페이스·세션별 CPU·메모리 진단과 임계치 초과 경고

## 설치

```sh
orca plugin install jkaae93/orca-session-hub
```

설치 시 `trusted-worker` 권한 승인을 안내하며, 승인 후 오른쪽 사이드바에 `Session & Issue Dashboard` 패널이 추가됩니다.

## 설정 (`Settings → Plugins → Session & Issue Dashboard`)

| 설정 | 설명 |
|---|---|
| `jiraProjectKeys` | 감지할 Jira 프로젝트 키 목록(쉼표 구분, 예: `ENG, PLAT`). 비워 두면 자동 감지 |
| `ignoredKeyPrefixes` | Jira 키로 오인하지 않도록 제외할 접두어(예: `API, REQ, SCR`) |
| `docIdPrefixes` | 문서 전용 세션에서 추적할 문서 ID 접두어(예: `RFC, ADR, PRD, C`) |
| `jiraSiteId` | Orca에 여러 Jira 사이트가 연결된 경우 사용할 사이트 ID |
| `confluenceBaseUrl` | Confluence 기본 URL(예: `https://example.atlassian.net/wiki`). 패널 상단의 Confluence 연동 버튼에서 이메일·API 토큰(또는 PAT)을 OS 키체인에 암호화 저장할 수 있음 |
| `quickLaunchAgents` | 워크스페이스 관리 패널에 표시할 에이전트 ID 목록. 비워 두면 `orca agent installed`로 자동 감지 |
| `cpuAlertThresholdPct` / `sessionMemoryAlertMb` / `appMemoryAlertMb` | 자원 탭 고부하 경고 임계치 |

## 개발 및 배포

```sh
orca plugin types .
orca plugin validate .
orca plugin test .
orca plugin check .
orca plugin dev watch .
```

공개 배포:
```sh
git init && git add . && git commit -m "chore: initial release v0.3.0"
git tag -a v0.3.0 -m v0.3.0
git push -u origin main --tags
gh repo edit <owner>/<repo> --add-topic orca-plugin
```
