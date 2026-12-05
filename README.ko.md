# Orca Session Hub (`Session & Issue Dashboard`)

[English](README.md) | **한국어**

[Orca](https://orca.ai) 워크스페이스와 멀티 에이전트 세션이 어떤 **Jira 티켓, GitHub 이슈·PR, Confluence 페이지, 외부·사용자 정의 문서(Notion, Google Docs, 사용자 정의 문서 ID)**를 다루고 있는지 한눈에 추적하는 독립 오른쪽 사이드바 플러그인입니다.

## 스크린샷

### 워크스페이스 (다크 · 라이트 테마)

| 워크스페이스 (다크) | 워크스페이스 (라이트) |
| :---: | :---: |
| <img src="docs/screenshots/ko/workspaces-dark.png" alt="다크 테마 워크스페이스 탭" width="320" /> | <img src="docs/screenshots/ko/workspaces-light.png" alt="라이트 테마 워크스페이스 탭" width="320" /> |

### 이슈·문서, 메시지, 커밋

| 이슈 · 문서 | 메시지 (알림 스택) | 커밋 (Git Graph) |
| :---: | :---: | :---: |
| <img src="docs/screenshots/ko/issues-dark.png" alt="이슈 및 문서 탭" width="260" /> | <img src="docs/screenshots/ko/messages-dark.png" alt="메시지 알림 센터 탭" width="260" /> | <img src="docs/screenshots/ko/commits-dark.png" alt="커밋 Git Graph 탭" width="260" /> |

## 주요 기능 (6개 탭)

1. **워크스페이스**: 전체 워크스페이스 현황(상태, 메모, 읽음/안읽음, 이름 변경, 이슈·문서 수동 연결 및 해제, 설치된 에이전트 빠른 실행)과 소속 채팅·터미널 세션 카드
2. **이슈·문서**: Jira 티켓, GitHub 이슈·PR, Confluence 페이지, Notion/Google Docs 링크, 사용자 정의 문서 ID를 활성/완료 그룹으로 접고 펼치며 참여 세션을 함께 표시
3. **메시지**: Orca 오케스트레이션 메시지함(`orca orchestration inbox`)과 활성 워커 표(`worker-list`)를 스레드별 알림 스택으로 묶어 표시하며 안읽음 표시와 모두 읽음 지원
4. **다시보기**: 채팅·터미널 세션 대화 기록 재생(`orca agent read`, 터미널 화면 폴백) 및 도구 호출 표시 토글
5. **커밋**: 워크스페이스별 Git Graph(`git log`)로 HEAD·브랜치 라벨, 머지 분기선, 추출된 이슈 태그를 시각화하고 커밋 클릭 시 변경 파일 통계(`M`/`A`/`D`, `+추가`/`-삭제`) 표시
6. **자원**: Orca 앱 및 워크스페이스·세션별 CPU·메모리 진단(`orca diagnostics memory`)과 사용자 지정 임계치 초과 경고

## 설치

Orca CLI로 GitHub 저장소에서 바로 설치할 수 있습니다.

```sh
orca plugin install jkaae93/orca-session-hub
```

설치 시 `trusted-worker` 권한 승인을 안내하며, 승인 후 Orca 오른쪽 사이드바와 상태 표시줄에 **Session & Issue Dashboard**가 추가됩니다.

### 로컬 개발 모드 실행

```sh
git clone https://github.com/jkaae93/orca-session-hub.git
cd orca-session-hub
orca plugin dev watch .
```

## 설정

**Orca → Settings → Plugins → Session & Issue Dashboard**에서 설정할 수 있습니다.

| 설정 키 | 기본값 | 설명 |
| --- | --- | --- |
| `language` | `"auto"` | 패널 UI와 상태 표시줄 표시 언어(`auto`: 시스템 로케일 자동 감지, `en`: 영어, `ko`: 한국어). 패널 상단 `EN` / `KO` 버튼으로도 즉시 전환할 수 있습니다. |
| `jiraProjectKeys` | `""` | 추적할 Jira 프로젝트 키 목록(쉼표 구분, 예: `ENG, PLAT`). 비워 두면 일반 Jira 키 패턴을 자동 감지합니다. |
| `ignoredKeyPrefixes` | `""` | Jira 키로 오인하지 않도록 제외할 접두어(쉼표 구분, 예: `API, REQ, SCR`). 범용 기술 약어(`UTF`, `HTTP` 등)는 기본 제외됩니다. |
| `docIdPrefixes` | `""` | 문서 전용 세션에서 Jira와 별개로 추적할 문서 ID 접두어(쉼표 구분, 예: `RFC, ADR, PRD, C`). |
| `jiraSiteId` | `""` | Orca에 여러 Jira 사이트가 연결된 경우 사용할 사이트 ID(선택). |
| `enableJiraLookup` | `true` | `orca jira issue`로 Jira 티켓 제목·상태·담당자를 조회합니다. |
| `enableGithubLookup` | `true` | `gh` CLI로 GitHub 이슈 및 PR 제목·상태를 조회합니다. |
| `enableConfluenceLookup` | `true` | Confluence URL 또는 `CONF-<pageId>` 감지 시 REST API로 페이지 제목·스페이스·상태를 조회합니다. |
| `confluenceBaseUrl` | `""` | Confluence 기본 주소(예: `https://example.atlassian.net/wiki`). 입력하면 `CONF-<pageId>`의 페이지 링크를 자동 생성합니다. |
| `quickLaunchAgents` | `""` | 워크스페이스 관리 패널에 표시할 에이전트 ID 목록(예: `claude, codex`). 비워 두면 `orca agent installed`로 자동 감지합니다. |
| `enableCliEnrichment` | `true` | `orca agent list` 및 `orca worktree ps`로 채팅 세션과 최근 응답, 연결 링크를 보강 수집합니다. |
| `includeDoneSessions` | `true` | 작업 중·대기 중인 세션뿐 아니라 완료(`done`) 상태 세션도 함께 표시합니다. |
| `cacheTtlSeconds` | `180` | Jira·GitHub·Confluence 조회 결과 캐시 유지 시간(초, `15`–`1800`). |
| `cpuAlertThresholdPct` | `100` | 자원 탭에서 경고를 표시할 세션 CPU 사용률 임계치(%, `20`–`800`). |
| `sessionMemoryAlertMb` | `1024` | 자원 탭에서 경고를 표시할 개별 세션 메모리 임계치(MB, `128`–`16384`). |
| `appMemoryAlertMb` | `3072` | 자원 탭에서 경고를 표시할 Orca 앱 전체 메모리 임계치(MB, `512`–`32768`). |

## Confluence 및 문서 도구 연동

- **Confluence**: 패널 오른쪽 상단의 책 아이콘을 눌러 Confluence 기본 URL, 이메일(Atlassian Cloud Basic Auth 사용 시), API 토큰(또는 PAT)을 입력할 수 있습니다. 인증 정보는 Orca의 `secrets:own` 권한을 통해 OS 키체인에 암호화 저장되며 평문 설정 파일에 남지 않습니다.
- **Notion · Google Docs**: 세션 제목, 메시지, 워크스페이스 수동 연결에 포함된 `notion.so`, `notion.site`, `docs.google.com` 링크를 자동으로 문서 항목으로 표시합니다.
- **사용자 정의 문서 ID**: `docIdPrefixes`(예: `RFC, ADR, PRD`)를 지정하면 코드 저장소 없이 문서만 다루는 세션도 Jira 키와 섞이지 않게 추적할 수 있습니다.

## 요구 사항 및 권한

- **Orca**: `>= 1.4.248`
- **선택 CLI**: `gh`(GitHub 이슈·PR 조회), `git`(커밋 탭)
- **실행 모드**: `trusted-worker`
- **요청 권한**: `storage:own`, `settings:own`, `secrets:own`, `agent:read`, `workspace:read`, `workspace:write`
- **테마**: 외부 네트워크 리소스 없이 Orca의 라이트/다크 테마를 자동으로 따릅니다.

## 개발 명령

```sh
orca plugin types .
orca plugin validate .
orca plugin test .
orca plugin check .
orca plugin dev watch .
```

## 라이선스

[MIT](LICENSE)
