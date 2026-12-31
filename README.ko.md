[English](README.md) | [한국어](README.ko.md) | [日本語](README.ja.md) | [简体中文](README.zh-CN.md)

# Annotate for Paseo

[![npm](https://img.shields.io/npm/v/paseo-annotate?label=npm&color=blue)](https://www.npmjs.com/package/paseo-annotate)
[![paseo plugin](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fplugins.paseo.sh%2Fplugins%2Fiicdii%2Fannotate.json&query=%24.artifact.version&prefix=v&label=paseo%20plugin&color=blue&cacheSeconds=3600)](https://paseo.sh/plugins/iicdii/annotate)
[![ci](https://img.shields.io/github/actions/workflow/status/iicdii/paseo-annotate/ci.yml?branch=main&label=ci)](https://github.com/iicdii/paseo-annotate/actions/workflows/ci.yml)
[![license](https://img.shields.io/npm/l/paseo-annotate?label=license&color=blue)](LICENSE)

프롬프트 입력창을 방해하지 않고 에이전트 답변을 여러 번 인용할 수 있게 도와주는 플러그인입니다. 문장을 선택하고 채팅에 추가를 누른 뒤 선택 사항인 코멘트를 적으면 해당 구절이 입력창 위의 칩으로 들어갑니다. 선택한 구절은 하이라이트로 남고 번호 배지도 함께 표시됩니다.

플러그인 기능, 에이전트가 받는 텍스트 형식, 보관하는 데이터의 자세한 내용은 [OVERVIEW.ko.md](OVERVIEW.ko.md)를 확인하세요.

<table>
  <tr>
    <td align="center" width="33%">
      <img src="assets/screenshots/ko-1-select.png" alt="답변의 문장을 드래그해 선택하고 채팅에 추가 막대가 뜬 화면" width="100%" />
      <br />
      <sub>1. 문장 선택 후 채팅에 추가 클릭</sub>
    </td>
    <td align="center" width="33%">
      <img src="assets/screenshots/ko-2-comment.png" alt="코멘트 입력 카드가 열려 코멘트를 작성하는 화면" width="100%" />
      <br />
      <sub>2. 선택 사항인 코멘트 입력</sub>
    </td>
    <td align="center" width="33%">
      <img src="assets/screenshots/ko-3-chips.png" alt="답변 본문에 하이라이트와 1, 2 번호 배지가 표시되고 입력창에 컴팩트 칩 2개와 인용 2 알약이 붙은 화면" width="100%" />
      <br />
      <sub>3. 본문 하이라이트, 배지, 입력창 칩</sub>
    </td>
  </tr>
  <tr>
    <td align="center" width="33%">
      <img src="assets/screenshots/ko-4-preview.png" alt="인용 1 칩 위에 마우스를 올려 원문 전체와 코멘트가 담긴 프리뷰 카드가 열린 화면" width="100%" />
      <br />
      <sub>4. 칩 호버로 원문 전체와 코멘트 미리보기</sub>
    </td>
    <td align="center" width="33%">
      <img src="assets/screenshots/ko-5-edit.png" alt="2번 배지를 클릭해 코멘트 입력란, 삭제 버튼, 저장 버튼이 있는 컴팩트 수정 창이 열리고 입력창에 요약 버튼과 인용 3 알약이 표시된 화면" width="100%" />
      <br />
      <sub>5. 배지 클릭으로 코멘트 수정 및 바로 삭제</sub>
    </td>
    <td align="center" width="33%">
      <img src="assets/screenshots/ko-6-list.png" alt="입력창 위 인용 3 알약을 눌러 세 인용의 원문, 코멘트, 원문 이동 및 삭제 버튼이 담긴 목록 팝오버가 열린 화면" width="100%" />
      <br />
      <sub>6. 인용 N 알약으로 목록에서 확인·수정·원문 이동</sub>
    </td>
  </tr>
</table>

## 설치

Paseo 0.22.0 이상이 필요합니다. **Settings → Plugins**에서 플러그인을 활성화한 뒤 Paseo 플러그인 레지스트리에서 설치하세요.

```bash
paseo plugin add iicdii/annotate
```

또는 npm에서 직접 설치할 수 있습니다.

```bash
paseo plugin install npm:paseo-annotate
```

## 단축키

아래 키는 Electron 데스크톱과 웹에서 동작합니다. Mod는 macOS의 Cmd, 그 외의 Ctrl입니다. 선택 단축키는 Settings → Shortcuts에서 변경할 수 있습니다.

| 위치                    | 키                             | 동작                  |
| ----------------------- | ------------------------------ | --------------------- |
| 답변 텍스트 선택 | Mod+Shift+L | 코멘트 카드 열기 |
| 답변 텍스트 선택 | Mod+Alt+L | 코멘트 없이 바로 인용 |
| 코멘트 입력란           | Enter                          | 칩 추가 또는 수정 저장 |
| 코멘트 입력란           | Shift+Enter                    | 줄바꿈                |
| 번호 배지 편집창 | Cmd+Backspace / Ctrl+Backspace | 인용 삭제             |
| 코멘트 입력란           | Esc                            | 취소                  |

## 동작 방식

- 칩은 이 플러그인이 등록한 첨부 소스의 항목으로, 컴포저 API(`client.composers({ agentId })`, `addAttachment`)로 추가합니다. 컴포저가 칩을 소유하므로 칩의 X 버튼으로 삭제할 수 있고, 메시지를 전송하면 자동으로 비워집니다.
- 입력창의 인용 칩이나 현재 세션에서 이미 보낸 메시지의 인용 카드에 마우스를 올리면 원문 전체와 코멘트를 담은 프리뷰 카드가 열립니다. 프리뷰 안으로 마우스를 옮겨 긴 원문을 스크롤하거나 복사할 수 있습니다.
- 번호가 있는 칩이나 보낸 메시지의 인용 카드를 클릭하면 인용한 원문 위치로 대화가 스크롤되고 해당 구절이 잠시 진하게 강조됩니다. 가상화 목록에서 원문 답변이 빠져 있어도 위치를 찾아 이동합니다. 입력창이나 보낸 메시지에서 접힌 첨부 목록을 펼쳐도 미리보기와 원문 이동이 가능합니다.
- 답변 본문의 번호 배지를 클릭하면 컴팩트한 코멘트 수정 입력창이 열려 칩을 지우지 않고 코멘트를 추가·수정·삭제하거나, 휴지통 버튼(`Cmd/Ctrl+Backspace`)으로 인용을 바로 지울 수 있습니다. 삭제 직후 뜨는 되돌리기 토스트로 작성 중이던 코멘트와 원래 칩 자리까지 복원할 수 있습니다.
- 입력창 위 **인용 N**을 누르면 번호 인용과 검색 인용(¶)이 첨부 순서대로 열립니다. 번호 인용의 코멘트를 편집하거나 원문으로 이동할 수 있습니다. 목록에서 삭제한 마지막 항목은 5초 동안 되돌릴 수 있습니다. 선택, 하이라이트, 원문 이동, 단축키는 Electron 데스크톱과 웹에서 지원합니다. 모바일과 실험적 GPUI 데스크톱에서는 검색과 목록만 사용할 수 있습니다.
- 인용한 구절이 짧거나 같은 답변 안에 여러 번 등장할 때는 에이전트에게 전달되는 텍스트에만 상위 섹션 제목과 짧은 앞뒤 문맥을 자동으로 붙여, 칩 UI는 간결하게 유지하면서도 에이전트가 정확한 위치를 구분할 수 있게 합니다.
- 하이라이트는 CSS Custom Highlight API로 그리고, 번호 배지는 별도의 오버레이에 배치하므로 채팅 본문의 DOM을 수정하지 않습니다. 가상화된 채팅 목록이 답변을 다시 렌더링하면 저장한 텍스트와 앞뒤 문맥으로 구절을 다시 찾습니다.
- 선택 막대와 코멘트 입력란은 Paseo 앱의 마크업을 읽습니다. 플러그인이 의존하는 모든 셀렉터는 [`client/dom/host.ts`](client/dom/host.ts)에 모아 두었습니다.
- 여러 호스트에 연결된 환경에서는 호스트마다 클라이언트 플러그인 인스턴스가 따로 실행됩니다. 각 인스턴스는 `globalThis`를 통해 선택 막대 하나와 하이라이트 집합 하나를 공유하며, 자기 호스트에 속한 채팅만 처리합니다.

## 개발

```bash
pnpm install
pnpm typecheck
pnpm test
paseo plugin install "$PWD"   # 최초 설치
paseo plugin reload annotate
```

## 라이선스

MIT
