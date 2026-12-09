# herdr-external-open

[English](README.md)

[Herdr](https://herdr.dev)의 Files, Changes 패널에서 파일을 더블클릭하면 패널 밖의 앱으로 열리게 바꿉니다.

- **Files**: 파일을 더블클릭하면 패널 미리보기 대신 시스템 기본 앱으로 엽니다(macOS `open`, Linux `xdg-open`, Windows `start`). 파일을 한 번 클릭하면 아무 일도 없고, 폴더는 한 번 클릭으로 지금처럼 펼쳐집니다.
- **Changes**: 파일을 클릭하면 지금처럼 패널에 diff를 보여 주고, 더블클릭하면 `git difftool`로도 엽니다. 추가·untracked·삭제된 파일은 `/dev/null` 대신 같은 이름의 빈 파일과 비교합니다.
- **오른쪽 클릭 메뉴**: 두 패널의 파일이나 폴더를 오른쪽 클릭하면 Open(시스템 기본 앱으로 열기), Reveal in Finder(Windows는 Show in Explorer, Linux는 폴더 열기), Copy path(절대 경로), Copy relative path(스페이스 폴더 기준 경로), Copy name(파일 이름)이 나오고, Changes에서는 Open in difftool도 나옵니다. 다른 머신의 space에서는 복사 항목만, Changes의 삭제된 파일에서는 복사 항목과 Open in difftool만 나옵니다.
  에디터를 등록하면 Open in editor(에디터로 열기)도 나옵니다: `git config --global herdr.editor "code --reuse-window"` (경로는 명령 뒤에 붙고, 리포 안에서는 그 리포의 설정이 우선합니다).

나머지는 Herdr 그대로입니다. 파일 트리, Git 표시, diff, 커밋 입력란 모두 같습니다. 다른 머신의 space에서는 두 패널 모두 Herdr 원래 동작을 유지합니다.

## 동작 방식

Herdr 기본 mod는 read-only라서(앱을 켤 때마다 원본으로 복구됩니다), sync가 설치된 Herdr의 Files, Changes mod에서 복제본 `files-open`, `changes-open`을 만들고 클릭 동작을 바꾸고 오른쪽 클릭을 더합니다.
메뉴는 이 리포의 mod `external-open-menu`이고, sync가 복제본 옆에 복사합니다.
그다음 레이아웃의 오른쪽 패널이 복제본을 쓰도록 고칩니다. 패널 페이지 id(`files`, `changes`)는 그대로라서 Herdr 탭 바 버튼도 그대로 동작합니다.

각 패치는 바꿀 코드를 정확히 지정해 둡니다. Herdr 업데이트로 그 코드가 바뀌면 잘못 고치지 않고 에러를 내며 멈춥니다.

## 설치

Node 22 이상([mise](https://mise.jdx.dev)를 쓰면 지정된 버전이 설치됩니다)과 Herdr가 필요합니다.

```sh
git clone https://github.com/mintonnee/herdr-external-open.git
cd herdr-external-open
node scripts/sync.mjs
```

지금 Herdr에 표시된 레이아웃을 고칩니다. 다른 레이아웃은 `--layout <name>`으로 고릅니다.
Herdr 기본 레이아웃(`main`, `terminals`, `win98`)은 앱을 켤 때마다 복구되기 때문에 거부합니다. 직접 만든 레이아웃을 쓰거나 먼저 복제하세요.

```sh
herdr-app do layout.clone '{"name":"main","as":"my-layout"}'
node scripts/sync.mjs --layout my-layout
```

[cc-timeline-mod](https://github.com/mintonnee/cc-timeline-mod)의 `main-timeline`처럼 다른 mod가 만든 레이아웃에도 쓸 수 있습니다.

Changes는 `git difftool`에 쓸 diff 도구가 설정되어 있어야 합니다. 없으면 알림으로 알려 줍니다.
`herdr.difftool`이 있으면 그 도구를, 없으면 `diff.tool`을 씁니다.
비교하는 두 파일은 mod가 직접 만들고 도구가 끝난 뒤에도 남겨 두기 때문에, 도구가 기다릴 필요가 없습니다. 터미널 `git difftool`에 필요한 `code --wait`를 쓰면 diff마다 기다리는 프로세스가 남아, macOS Dock에 아이콘이 하나씩 쌓입니다.
VS Code라면 mod 전용 도구를 따로 두고, 열린 창에 diff를 탭으로 여세요.

```sh
git config --global difftool.vscode-herdr.cmd 'code --reuse-window --diff "$LOCAL" "$REMOTE"'
git config --global herdr.difftool vscode-herdr
```

`git difftool --tool-help`에 나오는 다른 도구도 쓸 수 있습니다(`git config --global herdr.difftool opendiff`).

Herdr를 업데이트한 뒤에는 `node scripts/sync.mjs`를 다시 실행해 새 Files, Changes로 복제본을 다시 만드세요.

`node scripts/sync.mjs --remove`는 레이아웃을 Herdr의 Files, Changes로 되돌리고 복제본과 메뉴를 지웁니다.

## 개발

```sh
mise install
node --test "tests/**/*.test.*"
```

패치는 `scripts/patch.mjs`에, 메뉴는 `mods/external-open-menu/`에, 설치는 `scripts/sync.mjs`에 있습니다. sync 후 `herdr-app check ~/.config/herdr-app/mods/files-open`을 실행하면 복제본을 한 번 불러와 문제를 알려 줍니다.

## 라이선스

[MIT](LICENSE). 복제본은 각자의 컴퓨터에서 설치된 Herdr mod로 만들어지며, 이 리포에는 Herdr 코드가 들어 있지 않습니다.
