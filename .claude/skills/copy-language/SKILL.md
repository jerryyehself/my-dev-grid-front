---
name: copy-language
description: This project's (my-dev-grid-front) copy language — the voice, the settled terms, and the format rules for every visitor-facing word on the site (page titles and subtitles, section explanations, labels, graph wording, empty/error states). Use this whenever writing, changing or reviewing copy here, before proposing candidate wording to the user, and before a copy change goes to the ux-review pass. The visual counterpart is `visual-design-language`; this file owns words, that one owns looks.
---

# Copy Language

Status: **draft, 2026-10-01** — written by the main session from the site's live copy and the
decision register; not yet reviewed by the user.

Why this exists: copy decisions kept being made one page at a time with no shared reference, and
the same mistakes recurred — `specs` shipped as 「寫到」 straight from a mockup (D-73), 「登記的關係」
needed renaming because the user didn't understand it (D-70), the site name was asked twice
(D-32/D-65), and a projects-page subtitle proposal came out too plain. Each was a voice or
terminology question nobody had written down. (`engineering-principles.md`, 2026-10-01 addendum:
visitor copy is not a "local detail".)

## How this fits with the other tools

| Tool | Owns |
|---|---|
| this skill | what the words should be: voice, settled terms, formats |
| `visual-design-language` | how they look: sizes, weights, colour (incl. D-68's size floors) |
| `mockup-fidelity:ux-review` | whether a reader actually gets it — runs on every visitor copy change (D-69) |
| Anthropic `design:ux-copy` ([source](https://github.com/anthropics/knowledge-work-plugins/blob/main/design/skills/ux-copy/SKILL.md)) | generic UI patterns (buttons, errors, empty states), borrowed below; it explicitly needs a voice and terminology from outside — this file is that |

## Voice

Grounded in what the site already says (About, home), not invented:

- **Objective and plain; no subject where none is needed; first person only on /about and only for a
  stated judgement.** About: 「收錄文章、用過的技術、做過的專案，以及這些技術的官方文件。」
  Say what is there, as a fact about the catalogue. No marketing register (打造, 賦能, 一站式,
  探索…的旅程).
- **Catalogue vocabulary, because the site is a catalogue.** (Catalogue describes how the content is organised; the site's positioning is D-178, see `visual-design-language`.) 目錄, 編, 類別, 關係 are literal
  descriptions of how the site works — About: 「分類與雙向關係沿用圖書館編目的做法」 — not
  decoration. Use this vocabulary
  where it is literally true; don't stretch it onto things it doesn't describe.
- **Specific over general.** A line that could sit on anyone's site (「做過的專案與技術」) is too plain
  even if correct. Prefer the detail only this site has. Specific means facts, not flavour: a
  concrete name, count or class, not a vivid phrase (「整個目錄就是一張可以點著走的圖」).
- **Short.** Fewest words that keep the meaning (ux-copy principle 2).
- **Write for the reader's background** (the user, 2026-10-01). Visitors are the four readers
  `mockup-fidelity:ux-review` already role-plays: a non-technical visitor, an engineer/recruiter
  hunting for evidence, a junior developer, a library/information-science reader. Pick words all
  four can read without help. Neither backend vocabulary nor library-science terms of art
  (著錄, 登記) unless the sentence explains them. The user's test for 登記: as a backend
  developer's site, it reads too stiff (「以一個後端而言是不是有點過於文謅謅」).

## Settled terms — check here before choosing a word

| Use | Not | Source |
|---|---|---|
| `IN / ARCHIVE` (site name, tab title, wordmark) | `jerrylib`, `Jerry in Archive`, `My Dev Grid` | D-32, D-60, D-65 |
| 直接關係 (recorded, solid line) / 間接關聯 (computed, dashed, home only) | 登記的關係, 推導關聯 | D-70 |
| 類別, 三大類 | 型別 | D-68 |
| Cross-class relation verbs follow the predicate, not just the two endpoint classes: `specs` 文件**說明**技術, `documents` 文件**記錄**實作, `uses`／`assisted-by` 實作**使用**技術, `about`／`subjectOf`／`aboutProject`／`projectSubjectOf` 文件**討論**技術或實作, `subjectOfProject`／`projectAbout` 實作**關於**技術 (the same word as the graph legend; the subject is always the implementation, as with 使用); an unknown predicate → 相關; no predicate → the class default | 「寫到」 for `specs`; 談到／提及 for `about` (提及 is a passing mention, too weak for "the whole piece is about it") | D-73; the user, 2026-11-13; 關於 for the project–technique link: the owner, 2026-11-19 (kept the existing legend word for now; the verb may be revisited against a real ontology) |
| Page titles as they are, English included (`Articles`, `Production Artifacts`); no first-person titles (`My Articles`) | translating titles to Chinese; 我的／My in a title | D-76; the user, 2026-11-13 |
| 收在目錄裡 (for "recorded in the catalogue") | 登記 on visitor pages; 一筆一筆記下來 (retired: the GitHub sync creates links automatically, so "recorded one by one" is untrue for relations) | the user, 2026-10-01 (D-82); 一筆一筆記下來 retired 2026-11-13 |
| 條目 (an entry of the catalogue, outside the graph drawing: subtitles, detail cards, the path diagram, the About page); 節點 only for what is operated or shown on the graph itself (graph legend, display settings, loading text) | 節點 in non-graph copy; 項目 (retired: it named the same thing a third way) | the user, 2026-11-13; settled by the owner 2026-11-19 |
| 文章 = an article: the owner's own writing; official blog posts count as 文章 too (English *article*; `documentation` subtype `post`). 文件 = official documentation (English *document*; subtype `sourcesite`, also `document`). Two different things, never merged into one word. The graph legend and the class filter name the whole `documentation` class, so they keep the category label 文件 (a document is any recorded information, which includes the owner's articles). A single node's small card, hover tooltip and detail card say 文章 or 官方文件 according to its subtype (no subtype: fall back to 文件). | 文件 for the owner's articles in a single-node label; 文章 for official docs; one word standing for both in a single-node label | the user, 2026-11-17 |
| 心智模式 (the home theme sentence: 「一位圖資背景後端工程師的工作心智模式」) | 心智模型: 模式 and 模型 are different words, never used as synonyms | the user, 2026-11-17 |
| Kickers (the small English line above a title) may repeat the title as a design element; they must still be accurate (`Projects`, not `Dashboard & Tools`) | an inaccurate kicker | the user, 2026-11-13 |
| Path diagram segments show the Chinese short verb (使用／說明／記錄／討論／關於／需要／版本／相關); the arrow is always ▸, along the route. When the verb's subject is the next station, use the passive form: 被使用, 被說明, 被記錄, 被討論, 被需要, 是主題 for 關於 (the technique is the project's topic), and 有版本 for 版本; 相關 never changes | `USES ▸`, `SPECS ▸`; `◂ 使用` (an arrow against the route) | the user, 2026-11-13 |
| 關聯對象 (the column of things a relation points to, in `/graph` detail-card tables); 這兩個 (the pair at either end of an indirect link) | 節點, 連到的節點 (graph-theory jargon); 兩端 (read as a near-duplicate of 兩邊都連到) | the user, 2026-10-03 (D-88) |
| `/graph` detail cards use short labels, not sentences: node card stacks groups (label above, names joined with 、) labelled 版本／技術／實作／文件; edge card is one line「a 類別　動詞 →　b 類別」with one verb — 使用 (實作→技術), 關於 (實作→技術), 說明, 記錄, 討論, 需要, 版本, else 相關 — subject first | 用到它的實作, 說明它的文件, 相關的技術, 「Vue」用在「…」 in the detail cards (too colloquial for something rendered as a graph); 起點／終點 rows (graph-theory words, like 節點). Picked from mockup variants C + E2′ after ux-review. Since 2026-10-04 the home-page edge popup and hover tooltip use the same one-line form (mockup H; tooltip as plain text「a（類別） 動詞 → b（類別）」); `relationPhrase` sentences are gone | the user, 2026-10-03 (D-88); home extended 2026-10-04 |
| Nav bar: desktop shows English mono only (HOME／ARTICLES／PROJECTS／GRAPH／ABOUT); the mobile menu pairs English with Chinese, e.g. 「ARTICLES 文章」, with 首頁／文章／實作／圖譜／關於. The destination PROJECTS is always 實作 in Chinese. The theme toggle is 明亮模式 (light theme) ｜ 暗黑模式 (dark theme), no icon, group label 顯示模式 | 專案 for the PROJECTS destination; 開燈／關燈／淺色／深色／晝間／夜讀 for the toggle | 明亮模式｜暗黑模式 and the `light`/`dark` code names: the owner, 2026-11-19. The group label 顯示模式 and the excluded-terms list: set at implementation 2026-11-19, pending ux confirmation |

When a new term is settled with the user, add a row here **and** record the decision (D-NN).

## Formats

**Page subtitle** (the line under a page title)
- **Only where the page's purpose isn't evident from its content** (the user, 2026-10-01, D-83). List pages whose content shows what they are — `/articles`, `/projects` — get no subtitle; `/graph` keeps its own. The home page has no subtitle and no kicker: its theme sentence is the H1. The one exception is the byline (「由 Claude 撰寫，Jerry Yeh 發想並審定」, `BYLINE` in `src/copy/common.ts`, one source for all three places): `/articles` shows it in the subtitle slot, directly under the page title, every article repeats it at its end, and the About page shows it under the name. It is an attribution, not a description of the page. A page with no subtitle must still show some Chinese text above the fold (a count line, an empty state).
- Describes what the page holds. **No usage instructions** — the controls are visible already
  (the user rejected 「…，可以用技術篩選」, 2026-10-01).
- Put the information-carrying words first: "if users see only the first 2 words, they should
  still get the gist" ([NN/g](https://www.nngroup.com/articles/f-shaped-pattern-reading-web-content/)).
- No trailing 。 (D-68).
- Parallel with sibling pages: `Articles` → 「開發筆記與技術文章」.

**Section explanation** (a sentence or two under a section heading)
- Full sentences, end with 。 (D-68). Explain what the reader is looking at and how to read it
  (colour, size, lines), not how it was built (D-76). Explain what the reader sees, not how to
  operate it, unless the control is not discoverable (e.g. 3D rotate and pan). Say a definition
  once (the dashed line is derived, not a direct relation: in the display-settings note only) and
  don't repeat it in popovers, cards and tooltips.

**Admin pages** (article manage/editor, ontology edit pages — behind login)
- **Functional wording is fine; the voice rules above don't apply.** The author is the only user
  for now. The user, 2026-10-01: 「後台文案可以隨意或功能性一點 反正現在只有自己用」 (D-81).
  No ux-review pass needed for admin-only copy (D-69 covers visitor-facing copy).
- Settled terms (the table above) still apply, so the same thing isn't named two ways.
- Revisit if anyone else gets an account.

**Interactive microcopy on visitor pages** (patterns from `design:ux-copy`)
- Errors: what happened + why + what to do (「文章清單載入失敗，重新整理再試一次。」 already follows it).
  - **Load-failure states (`LoadFailedNotice`, 2026-12-02; replaces the 2026-10-02 owner-only rule)** speak to visitors first: a plain title (「文章清單暫時載不到」), one line (「以下是示範資料，不是最新內容。」 when demo data stands in; 「資料暫時取不到，過一會兒再試一次。」 when nothing does), and 「重新載入」. Underneath sits one small mono line with the reason in plain words and the HTTP status number where there is one (「伺服器錯誤（500）」, 「找不到資料（404）」, 「回應逾時（504）」, 「請求失敗（403）」, 「連不上網路」; from `describeLoadError()`) — never an API path, a request method or an English error string; it is not the message. Never show a raw backend sentence to visitors. **When there is no plain-language reason (an unknown or internal error: unexpected data, a failed login refresh, anything that is not an HTTP status or a network failure), `describeLoadError()` returns an empty string and the mono line is omitted entirely** — the notice still shows. Callers test for failure with `!== null`, never with the string's truthiness.
  - **Exception: the home graph failure card (owner, 2026-12-07).** When the home page's knowledge-graph section has no graph to show because the load failed (`KnowledgeGraphPanel`, `LoadFailedNotice` with `variant="panel"`, `title` and `text` set, `message=""`), it says exactly: title 「知識網路圖載入失敗」, body 「請稍後再按重新載入。」, and **no grey reason line**. The reason is logged to the console instead (`fetchGraphOrDemo`). It deliberately departs from the "plain title + one line + reason underneath" pattern above; do not "fix" it back, and do not copy the exception to other cards. The demo-data notice shown above a drawn graph keeps the standard pattern.
  - **The 404 page (`NotFoundView`) has one action and no destination list**: a solid 「回上一頁」 when there is an in-site previous page, otherwise 「回首頁」.
  - **Server error is not "not found"**: a 404 says 「找不到…」; 5xx, offline and other errors say the load failed. Never use 「找不到」 for a failure.
  - **A rejected login (`?auth_error=not_authorized`) says one line, 「這個帳號沒有開放登入。」, plus 「回首頁」, no login buttons** (retrying the same account cannot work). Not "登入失敗".
  - **Other `auth_error` values: only the codes the backend actually sends get their own text, and the URL value is never echoed.** `state_expired` says 「登入沒有完成，請再試一次。」 (not 「逾時」: the code does not always mean a timeout; same pattern as 「登出沒有完成」); any other value says 「登入失敗，請再試一次。」. Both keep the login buttons (retrying can work).
  - **Don't promise what the code doesn't do.** Login success always lands on /admin (`AuthCallbackView` always replaces to /admin; the `redirect` parameter is not carried through OAuth), so the page says only 「這個頁面需要登入。」 and does not promise 「登入後會回到原本的頁面」 until the return-to-page redirect is wired up.
- Empty states: what this is + why it's empty + how to start, when there is a way to start. In a panel the zero is written as `0` with what it counts (「0」「已發布的文章」), never red, never an exclamation mark. The projects page has no filtered-to-nothing state: the filter is OR and its options list only techniques used by at least one project, so a selection cannot return zero; only the overall-empty `0` panel exists.

## Claims must match the data

Every concrete example, number, project name or relation in copy must exist in the real data
(API, seeders, the synced GitHub projects). Check before proposing, not after a reader catches it.
Real case: About's example 「這篇文章說明 Vue 3」 has no matching article in the data (reader review,
2026-10-01). (Idea borrowed from the Copywriting Editor Kit plugin's claims-vs-evidence check;
the plugin itself was not installed.)

## Don't

- Developer vocabulary in visitor copy: hover, 邊, 型別, 已實現, library names, identifiers (D-68).
- Tell touch users to hover.
- Usage instructions in subtitles (above).
- English predicate names on visitor pages outside the places D-73 allows.
- **Metaphors: fine where they fit, never in place of a fact about a project** (the user,
  2026-10-01, D-82). A metaphor that suits the reader and the page is welcome (the catalogue
  imagery works because the site really is one). Anything about the projects — what was built,
  what it used, what role, what result — must be literal and true: no metaphor standing in for
  a fact, no invented example (see "Claims must match the data"). Real case, 2026-10-01: a reviewer suggested 「我一筆一筆記下來」 for About, but the backend's GitHub sync creates the technique–project (`uses`) and `specs` links automatically, so "I recorded each one" would be false.

## Where the words live

Global text (navbar, footer, loading/error/empty-state strings used by more than one component) is in
`src/copy/common.ts`; page titles, tags and subtitles are in `src/router/index.ts` meta; the site
name is in `src/siteMeta.ts`; text used by one component stays in that component
(`docs/conventions/structure.md`).

## Process

1. Check this file and the decision register for settled terms.
2. Draft 2–3 candidates, each with a one-line reason tied to a rule above; verify any claim
   against the data.
3. Run `mockup-fidelity:ux-review` on the running build or mockup (D-69).
4. The user picks; record a new term or rule here and in the decision register.
