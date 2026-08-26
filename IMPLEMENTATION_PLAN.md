# CircleDrop — Implementation Plan

## 1. Mục tiêu

Xây dựng Chrome extension (Manifest V3) cho **Instagram Web**. Khi người dùng đã đăng nhập Instagram và nhấn nút CircleDrop nổi trên trang, extension sẽ mở một giao diện panel riêng, quét danh sách **Followers** và **Following**, lưu snapshot cục bộ, rồi so sánh với snapshot hoàn tất gần nhất.

Kết quả chính:

- Biết ai đã unfollow trong khoảng giữa hai lần scan.
- Biết follower mới.
- Biết các tài khoản người dùng theo dõi nhưng không follow lại (tại thời điểm snapshot).
- Biết thay đổi trong danh sách Following của chính người dùng.
- Hiển thị kết quả ngay trong Instagram, không yêu cầu password, backend, hay upload dữ liệu.

Tên hiển thị trong bản đầu: **CircleDrop**.

## 2. Phạm vi và nguyên tắc

### Trong phạm vi MVP

- Chrome/Chromium desktop: Chrome, Edge, Brave.
- Chạy trên `https://www.instagram.com/*` khi người dùng đã đăng nhập.
- Nút CircleDrop nổi và panel giao diện được inject vào trang bằng Shadow DOM.
- Quét thủ công qua nút `Scan now`.
- Snapshot Followers + Following, lịch sử snapshot và diff cục bộ.
- Thông báo browser sau khi scan xong nếu có thay đổi.
- Export kết quả hiện tại thành CSV.
- Light/dark theo preference của hệ điều hành, có thể cho người dùng đổi trong Settings.

### Ngoài phạm vi MVP

- Auto-follow, auto-unfollow, remove follower, auto-like hoặc bất kỳ hành động ghi nào lên Instagram.
- Đăng nhập Instagram trong extension hoặc lấy/cất password, cookie, access token.
- Backend, tài khoản CircleDrop, CloudSync hoặc thu thập analytics.
- “Realtime” đúng nghĩa. Extension chỉ phát hiện thay đổi sau một scan hoàn tất.
- Khẳng định một người đã block người dùng hoặc đã từ chối follow request; dữ liệu scan follower/following không đủ để kết luận chắc chắn.
- Mobile extension và Firefox (để phase sau).

### Nguyên tắc sản phẩm

1. **Read-only:** chỉ đọc DOM hoặc endpoint web nội bộ mà tab Instagram đang dùng; không gọi endpoint để ghi dữ liệu và không tự click Follow/Unfollow.
2. **Local-first:** danh sách và lịch sử chỉ nằm trong IndexedDB của browser hiện tại.
3. **Minh bạch:** UI phải hiển thị thời điểm snapshot và trạng thái `complete`/`partial`.
4. **Không báo sai:** chỉ dùng snapshot `complete` để tạo kết luận “unfollowed since last scan”.
5. **Chủ động:** scan chỉ khởi chạy sau thao tác người dùng. Nhắc scan định kỳ là được, tự scan nền là không.

## 3. Quyết định kỹ thuật

| Hạng mục | Quyết định | Lý do |
|---|---|---|
| Extension framework | WXT + TypeScript + React | Vite-based, hỗ trợ MV3, content-script và build extension rõ ràng. |
| Manifest | Manifest V3 | Chuẩn Chrome hiện tại. |
| Inject UI | Content script + Shadow DOM (prefer `mode: "open"`) | Cách ly CSS của Instagram và vẫn dễ inspect/debug. |
| Lưu trữ | Dexie trên IndexedDB | Ổn định với các danh sách lớn và truy vấn snapshot/diff tốt hơn `chrome.storage`. |
| UI styles | CSS Modules/CSS variables trong Shadow Root | Không rò CSS vào Instagram; token light/dark rõ ràng. |
| Icons | Lucide SVG | Đồng nhất, không dùng emoji làm icon hệ thống. |
| Notifications | `chrome.notifications` | Báo thay đổi sau khi người dùng scan. |
| Scheduled reminder (phase sau MVP) | `chrome.alarms` + `chrome.action` badge | Nhắc người dùng scan; alarm không được tự scan Instagram. |
| Diff | Web Worker khi danh sách lớn | Không làm đơ panel khi so sánh hàng nghìn username. |
| Test UI | Playwright với fixture DOM; unit test scanner/diff | Không phụ thuộc tài khoản Instagram thật trong CI. |

### API / transport decision — phải rõ từ đầu

Không có API chính thức của Meta trả về danh sách individual Followers/Following. Meta Graph API chỉ hữu ích để lấy **count** cho professional account, vì vậy không phải transport chính của CircleDrop.

CircleDrop sẽ có hai adapter đọc dữ liệu; chúng trả về cùng một model `ListPage` để logic snapshot/diff không biết adapter nào đã được dùng:

1. **`InstagramInternalGraphqlAdapter` (ưu tiên khi response còn hoạt động):** gọi endpoint web nội bộ mà Instagram Web dùng trong session hiện tại, paginate theo cursor. Đây là cùng họ endpoint mà EdvinCodes đang dùng. Nó nhanh hơn và cung cấp Instagram user ID ổn định.
2. **`InstagramDomDialogAdapter` (fallback bắt buộc):** mở dialog Followers/Following của giao diện Instagram, quan sát DOM và scroll để thu thập username. Không gọi HTTP trực tiếp, chậm hơn nhưng vẫn có đường hoạt động khi persisted query/hash đổi.

Hai adapter này đều là cách đọc **không chính thức**. Không có lời hứa ổn định từ Instagram. Tất cả lỗi 401/403/429/schema mismatch phải fail closed và chuyển sang fallback/hiển thị Retry — không tự tìm cách vượt giới hạn hay lặp retry vô hạn.

#### Contract chung cho scanner

```ts
type Relation = "followers" | "following";
type Transport = "internal-graphql" | "instagram-dom";

type ProfileNode = {
  id?: string;              // có ở GraphQL; DOM fallback có thể thiếu
  username: string;
  fullName?: string;
  profilePictureUrl?: string;
  followsViewer?: boolean;  // only when Instagram returns it
  followedByViewer?: boolean;
};

type ListPage = {
  relation: Relation;
  nodes: ProfileNode[];
  hasNextPage: boolean;
  endCursor?: string;
  totalCount?: number;
  transport: Transport;
};

interface InstagramListAdapter {
  canScan(account: ActiveInstagramAccount): Promise<boolean>;
  readPage(input: {
    account: ActiveInstagramAccount;
    relation: Relation;
    cursor?: string;
    signal: AbortSignal;
  }): Promise<ListPage>;
}
```

`ActiveInstagramAccount` phải chứa `userId` nếu có, `username`, và **không được persist bất kỳ session credential nào**. Nếu internal adapter cần đọc `ds_user_id` từ `document.cookie`, nó chỉ dùng giá trị này trong memory để tạo request của chính account đang đăng nhập; không ghi log, không sync, không đưa vào analytics. Manifest vẫn **không** xin `cookies` permission của Chrome.

#### Internal GraphQL adapter: yêu cầu cụ thể

EdvinCodes v8.2.0 gọi dạng URL sau từ content script:

```text
GET https://www.instagram.com/graphql/query/
  ?query_hash=<persisted-query-hash>
  &variables={"id":"<ds_user_id>","first":"24","after":"<cursor>"}
```

Response mà source Edvin parse có dạng:

```ts
data.user.edge_follow = {
  count: number,
  page_info: { has_next_page: boolean, end_cursor: string },
  edges: [{ node: { id, username, full_name, profile_pic_url,
                     follows_viewer, followed_by_viewer, ... } }]
}
```

`edge_follow` là **Following** (những account người dùng đang follow). Cờ `follows_viewer` giúp Edvin tìm non-followers trong chính Following list. Source đó không gọi `edge_followed_by`, vì thế không tạo full snapshot Followers độc lập; CircleDrop phải làm thêm relation `followers`, thường có shape `data.user.edge_followed_by` tương tự khi Instagram Web còn trả nó.

**Không hard-code query hash của Edvin vào CircleDrop production.** Hash trong source là persisted-query implementation detail, có thể hết hạn bất kỳ lúc nào. Agent triển khai phải:

1. Mở Instagram Web bằng test account, xem Network khi người dùng mở Followers và Following.
2. Xác minh response thật sự chứa `data.user.edge_follow` hoặc `data.user.edge_followed_by`, cursor và node identity cần thiết.
3. Đặt mỗi discovered query vào `src/scanner/graphqlQueries.ts` dưới dạng `GraphqlQueryDefinition` có `relation`, `hash`, `responsePath`, `verifiedAt`, `appVersionObserved`.
4. Thêm fixture **đã redacted** của response vào test và unit test parser cho cả hai relation.
5. Nếu request hoặc parse không verify được, tắt adapter bằng feature flag và dùng DOM adapter; không phát hành hash “đoán mò”.

Request implementation phải dùng `AbortSignal`, `credentials: "include"`, tối đa một retry nhẹ cho lỗi network (không phải 401/403/429), exponential cooldown, và dừng ngay nếu Instagram báo rate-limit/challenge. Không tự thêm header giả mạo hay bypass anti-bot.

#### DOM adapter: yêu cầu cụ thể

DOM adapter không cần endpoint nào. Nó dùng profile UI của người dùng, click Followers/Following dialog, thu anchors profile, `MutationObserver` và scroll đến cuối. Adapter phải trả `id: undefined` nếu DOM không expose stable ID; snapshot dùng normalized username trong trường hợp đó. Đây là lý do snapshot metadata luôn phải lưu `transport` cho từng relation.

#### Quy tắc chọn transport

```text
Try internal GraphQL adapter (relation A)
  ├─ verified, complete → accept pages
  ├─ unsupported/hash/schema/auth/rate-limit → DOM adapter (relation A)
  └─ DOM also cannot complete → fail whole scan; no complete snapshot

Repeat independently for relation B.
Only commit if both relations are complete.
```

Không được tạo snapshot Followers bằng GraphQL và Following bằng DOM rồi coi hai count là cùng một “thời điểm” nếu hai scan cách nhau quá 5 phút. Quá ngưỡng đó, báo scan stale và yêu cầu chạy lại để tránh diff sai.

### API & permission matrix

| Nhóm | API/endpoint | Mục đích | Bắt buộc MVP? | Ghi chú |
|---|---|---|---|---|
| Chrome | `chrome.storage.local` | settings nhỏ, badge/reminder metadata | Có | Snapshot lists vẫn ở IndexedDB. |
| Browser DB | IndexedDB qua Dexie | snapshot, member rows, diff cache | Có | Local-only. |
| Chrome | `chrome.notifications.create` | Báo sau scan complete có thay đổi | Có | Không gửi username ra ngoài. |
| Chrome | `chrome.alarms`, `chrome.action.setBadgeText` | Nhắc scan định kỳ | Không, phase sau | Nhắc chứ không tự scan. |
| Official Meta | Graph API `followers_count`, `follows_count` | Optional verify/chart counts cho Professional account | Không | Cần OAuth/app review; không có individual lists. |
| Instagram Web internal | `/graphql/query/?query_hash=...&variables=...` | Paginated Followers/Following trong session web | Có, adapter ưu tiên | Undocumented, feature-flag, DOM fallback. |
| Instagram DOM | Browser DOM/MutationObserver | Fallback scan hai dialog | Có | Không có API network trực tiếp. |
| External backend | Không có | — | Không | Cấm trong MVP. |

### Permissions tối thiểu

```json
{
  "permissions": ["storage", "notifications"],
  "host_permissions": ["https://www.instagram.com/*"]
}
```

Không xin `cookies`, `tabs` hoặc `scripting`; không dùng remote code. Content script có thể sử dụng session của tab Instagram hiện có để gọi internal endpoint khi adapter đó được bật, nhưng không được đọc/lưu authentication cookie. Nếu framework yêu cầu thêm permission, agent phải ghi rõ lý do trước khi thêm.

## 4. Cấu trúc thư mục đề xuất

```text
CircleDrop/
├── entrypoints/
│   ├── background.ts                    # MV3 service worker: notifications/message routing
│   └── instagram.content.tsx            # Inject root, launcher, panel
├── src/
│   ├── components/
│   │   ├── LauncherButton.tsx
│   │   ├── PanelShell.tsx
│   │   ├── Overview.tsx
│   │   ├── ScanProgress.tsx
│   │   ├── ChangeList.tsx
│   │   ├── History.tsx
│   │   ├── Settings.tsx
│   │   └── EmptyState.tsx
│   ├── scanner/
│   │   ├── instagramScanner.ts           # Orchestrator scan followers/following
│   │   ├── adapterRouter.ts               # Chọn GraphQL hoặc DOM cho từng relation
│   │   ├── graphqlAdapter.ts              # Parser/pagination của internal web GraphQL
│   │   ├── graphqlQueries.ts              # Query definitions đã verify + verifiedAt
│   │   ├── dialogAdapter.ts              # Tìm dialog và scroll container
│   │   ├── usernameCollector.ts          # Trích username từ DOM + normalize
│   │   ├── scanState.ts                  # Progress/cancel/timeouts
│   │   └── scannerErrors.ts
│   ├── storage/
│   │   ├── db.ts                         # Dexie schema/migrations
│   │   ├── snapshotRepository.ts
│   │   └── settingsRepository.ts
│   ├── diff/
│   │   ├── compareSnapshots.ts
│   │   └── diff.worker.ts
│   ├── domain/
│   │   ├── types.ts
│   │   ├── normalize.ts
│   │   └── labels.ts
│   ├── bridge/
│   │   └── extensionMessages.ts
│   └── styles/
│       ├── tokens.css
│       └── panel.css
├── tests/
│   ├── unit/
│   ├── fixtures/instagram-dom/
│   └── e2e/
├── public/icons/
├── wxt.config.ts
├── package.json
└── README.md
```

## 5. Data model và quy tắc snapshot

### Kiểu dữ liệu cốt lõi

```ts
type ScanKind = "followers" | "following";
type SnapshotStatus = "complete" | "partial" | "failed";

type Account = {
  key: string; // Instagram numeric user ID nếu đọc được; fallback: normalized username
  username: string;
  lastSeenAt: number;
};

type Snapshot = {
  id: string;
  accountKey: string;
  createdAt: number;
  status: SnapshotStatus;
  followersCount: number;
  followingCount: number;
  scannerVersion: string;
  followersTransport: Transport;
  followingTransport: Transport;
  relationScanStartedAt: { followers: number; following: number };
  relationScanEndedAt: { followers: number; following: number };
  failureReason?: string;
};

type SnapshotMember = {
  snapshotId: string;
  relation: ScanKind;
  username: string; // lower-case, no @, deduplicated
  profileUrl: string;
};

type ScanDiff = {
  baselineSnapshotId: string;
  currentSnapshotId: string;
  unfollowed: string[];
  newFollowers: string[];
  newlyFollowing: string[];
  noLongerFollowing: string[];
  nonFollowers: string[];
};
```

### Bảng IndexedDB

- `accounts`: index theo `key`, `username`.
- `snapshots`: index `[accountKey+createdAt]`, `status`, `followersTransport`, `followingTransport`.
- `snapshotMembers`: compound index `[snapshotId+relation+username]`, index theo `snapshotId`.
- `settings`: singleton key-value.

Lý do không lưu mọi list vào một JSON blob: IndexedDB có thể xử lý truy vấn/xóa từng snapshot hiệu quả hơn, và không đụng giới hạn thực tế của `chrome.storage` khi list rất lớn. Hai transport/timestamp theo relation là audit metadata: khi Instagram đổi adapter, agent/debugger vẫn biết một diff được tạo ra như thế nào.

### Diff chính xác

Chỉ so sánh snapshot `complete` mới với snapshot `complete` ngay trước đó của **cùng Account**.

```text
unfollowed         = old.followers − current.followers
newFollowers       = current.followers − old.followers
newlyFollowing     = current.following − old.following
noLongerFollowing  = old.following − current.following
nonFollowers       = current.following − current.followers
```

`unfollowed` nghĩa là “không còn xuất hiện trong follower list giữa hai thời điểm scan”, không phải bằng chứng về lý do (unfollow, Instagram vô hiệu hóa tài khoản, đổi username, v.v.). UI phải dùng copy này để tránh khẳng định quá mức.

### Account identity

- Ưu tiên Instagram user ID ổn định nếu có thể lấy một cách an toàn từ dữ liệu render trên chính trang profile.
- Nếu không có, dùng username chuẩn hóa làm `accountKey` và cảnh báo trong code comment rằng username có thể đổi.
- Không trộn snapshots giữa các account. Khi username/account phát hiện đổi, tạo luồng migration rõ ràng hoặc bắt đầu baseline mới; không tự đoán.

## 6. Luồng scanner

### Preconditions

- URL là Instagram Web.
- Người dùng đã đăng nhập.
- Đang ở trang profile của chính họ. MVP chỉ cho phép scan khi extension xác nhận đây là profile chủ tài khoản; nếu không thể xác nhận thì yêu cầu người dùng vào profile của mình trước.
- Không có scan khác đang chạy.

### Thuật toán scan một relation

1. Người dùng nhấn `Scan now`; panel tạo `scanRunId`, `AbortController`, mở trạng thái Progress và khóa nút scan trùng lặp.
2. `adapterRouter` thử `InstagramInternalGraphqlAdapter` cho relation đó **chỉ khi query definition còn được đánh dấu verified**. Mỗi page được validate bằng schema trước khi add result.
3. Khi GraphQL adapter trả unsupported/hash/schema/auth/rate-limit, router chuyển một lần sang `InstagramDomDialogAdapter`; trạng thái Progress phải cho người dùng biết `Switching to Instagram UI scan` thay vì im lặng.
4. DOM scanner đóng dialog Instagram đang mở (nếu có) hoặc yêu cầu người dùng đóng nó.
5. Tìm link Followers/Following của profile hiện tại bằng adapter có selector ưu tiên và fallback theo semantic attributes/text.
6. Click link, chờ dialog xuất hiện. Timeout 10 giây thì dừng với lỗi có hành động `Retry`.
7. Xác định scrollable list container bằng `scrollHeight > clientHeight`, gần dialog nhất, và xác minh bên trong có anchors/profile rows.
8. Tạo `MutationObserver`; ở mỗi mutation và mỗi vòng lặp, lấy các anchors đại diện username, normalize, thêm vào `Set`.
9. Scroll một bước bằng khoảng `0.8 * clientHeight`; chờ 350–700 ms. Chỉ dùng delay cho đọc dữ liệu UI, không giả lập các hành động follow/unfollow.
10. Hiển thị tiến độ: relation đang scan, transport, số hồ sơ thu thập được, thời gian đã chạy, nút `Cancel`.
11. Kết thúc DOM scan thành công khi đồng thời thỏa:
   - scrollbar ở đáy (sai số 2 px), và
   - 3 vòng lặp liên tiếp không có username mới và scrollHeight không tăng.
12. Áp dụng guard rails: tối đa 10 phút/relation, tối đa 2.500 vòng, phát hiện “Try again later”/challenge/rate-limit để dừng an toàn.
13. Đóng dialog nếu DOM adapter đã dùng, quét relation còn lại bằng quy trình trên.
14. Chỉ khi **cả Followers và Following hoàn tất**, và hai relation kết thúc cách nhau không quá 5 phút, ghi snapshot `complete` trong một transaction, chạy diff, cập nhật UI và gửi notification. Nếu người dùng cancel/lỗi, ghi snapshot `partial` riêng để debug (hoặc bỏ qua theo setting), tuyệt đối không chạy diff từ đó.

### Pseudocode router và GraphQL pagination

```ts
async function scanRelation(relation: Relation, account: ActiveInstagramAccount, signal: AbortSignal) {
  const graphql = adapters.graphql;

  if (await graphql.canScan(account) && graphql.isQueryVerified(relation)) {
    try {
      return await readAllPages(graphql, relation, account, signal);
    } catch (error) {
      if (!isFallbackEligible(error)) throw error; // cancel, user switch, malformed account
      reportTransportFallback(relation, error);
    }
  }

  return readAllPages(adapters.dom, relation, account, signal);
}

async function readAllPages(adapter, relation, account, signal) {
  const members = new Map<string, ProfileNode>(); // prefer stable id, fallback username
  let cursor: string | undefined;
  let pageCount = 0;

  do {
    const page = await adapter.readPage({ account, relation, cursor, signal });
    validatePageRelation(page, relation);
    for (const node of page.nodes) members.set(node.id ?? normalize(node.username), node);
    cursor = page.endCursor;
    pageCount += 1;
  } while (cursor && page.hasNextPage && pageCount < MAX_PAGES && !signal.aborted);

  if (signal.aborted || pageCount === MAX_PAGES) throw new IncompleteScanError();
  return { relation, members, transport: adapter.transport, completedAt: Date.now() };
}
```

`readAllPages` phải kiểm `hasNextPage`/cursor consistency; `hasNextPage === true` nhưng thiếu/không đổi `endCursor` là schema error, không được coi là last page. Dedupe bằng numeric Instagram ID nếu endpoint trả ID, fallback username chỉ khi ID không có.

### DOM adapters, không hard-code một selector duy nhất

Instagram thay đổi DOM rất thường xuyên. `dialogAdapter.ts` phải tách tất cả selector/heuristic khỏi logic storage/diff và trả về một interface ổn định:

```ts
interface InstagramListDialog {
  scrollContainer: HTMLElement;
  readVisibleProfiles(): Iterable<{ username: string; href: string }>;
  isAtEnd(): boolean;
  close(): void;
}
```

Thứ tự chiến lược lấy username:

1. Anchor URL có dạng `href="/<username>/"` trong list dialog.
2. Semantic/link attributes do Instagram render.
3. Fallback text parser bị giới hạn nghiêm ngặt; không lấy text bất kỳ vì dễ thu tên hiển thị thay vì username.

Mỗi adapter phải có fixture test. Khi selector hỏng, ứng dụng cần hiển thị: “Instagram vừa đổi giao diện; CircleDrop chưa thể đọc danh sách. Hãy cập nhật extension hoặc thử lại.”, không âm thầm tạo snapshot rỗng.

## 7. UX/UI trong Instagram

### Style direction

- Product type: privacy-first analytics tool.
- Style: clean, compact, data-first; không sao chép branding/UI của Instagram.
- Panel light: surface trắng/xám rất nhạt; text slate đậm; accent indigo-violet.
- Panel dark: bề mặt charcoal; text gần trắng; accent lavender đủ contrast.
- Font: hệ thống (`system-ui`, `-apple-system`, `Segoe UI`, sans-serif) để không tải font ngoài.
- Spacing: thang 4/8 px. Radius 12 px cho surface, 10 px button/input.
- Icon: Lucide, cùng stroke width 1.75–2 px.
- Motion: opacity/transform 180–220 ms; tôn trọng `prefers-reduced-motion`.

### Mounting và layering

- Content script thêm duy nhất một root: `<div id="circledrop-root">` ở cuối `document.body`.
- Attach Shadow Root; UI CSS chỉ ở trong shadow root.
- Launcher và panel dùng `position: fixed`; z-index token `2147483000` (gần max nhưng không vượt) để không bị UI Instagram che.
- Không can thiệp CSS/layout/scroll của host page ngoài lúc scanner chủ động mở list dialog.
- Trên desktop, launcher ở góc phải dưới: `right: 24px; bottom: 24px`; nếu phát hiện phần tử che, nudge lên tối thiểu 80px.

### Launcher button

- Kích thước hit target 48×48 px, có tooltip `Open CircleDrop` và `aria-label` giống vậy.
- Icon dạng hai vòng tròn + badge số thay đổi chưa xem (nếu có).
- Pressed/focus state rõ; focus ring 2–3 px.
- Click mở panel; `Escape` đóng panel; click launcher khi panel mở sẽ đóng panel.

### Panel shell

- Desktop width: 400 px; chiều cao `min(720px, calc(100vh - 48px))`; right 24 px, bottom 84 px.
- Header: logo/`CircleDrop`, trạng thái account, icon Settings, Close.
- Body cuộn độc lập trong panel; không khóa scroll của Instagram.
- Footer nhỏ: `Local-only · No password stored`.
- Nếu viewport dưới 520 px, panel chiếm `calc(100vw - 24px)` và đặt `right: 12px`; MVP không cam kết mobile-friendly nhưng không được tràn viewport.

### Các state/screen phải có

| State | Nội dung | CTA chính |
|---|---|---|
| Not logged in | “Log in to Instagram first.” | `Open Instagram login` (link nội bộ Instagram) |
| Wrong profile | “Open your own profile to scan.” | `Go to my profile` nếu xác định được link |
| Empty / first run | Giải thích scan lần đầu tạo baseline, chưa thể biết unfollow cũ | `Create first snapshot` |
| Ready | Last complete scan, tổng follower/following, số thay đổi kể từ lần scan | `Scan now` |
| Scanning | Stepper Followers → Following → Comparing; số hồ sơ đã đọc, elapsed time, progress indeterminate | `Cancel` |
| Scan complete, no changes | Check icon + thời điểm scan + hai tổng số | `View history` |
| Scan complete, changes | 4 metric cards và tab results | `Review changes` |
| Error / partial | Nguyên nhân rõ ràng, baseline không bị sửa | `Retry` / `Cancel` |

### Results view

Tabs (badge count):

1. **Unfollowed** — label “No longer in your follower list”.
2. **New followers**.
3. **Not following back** — là ảnh chụp tại lần scan mới nhất, không phải event.
4. **Following changes** — `Started following` và `No longer following` bằng segmented control.

Mỗi row: avatar chỉ khi URL lấy được hợp lệ (không fetch thêm trong MVP), `@username`, external link mở `https://www.instagram.com/<username>/` tab mới. Có search, sort A–Z/Recent scan và export tab CSV. Không hiển thị hành động Follow/Unfollow.

### History view

- Danh sách snapshots theo thời gian: timestamp, follower/following count, status, summary delta.
- Chỉ snapshot `complete` mới có thể mở diff.
- Menu từng snapshot: export CSV, delete snapshot.
- `Clear all local data` trong Settings là destructive action, cần confirm dialog.

### Accessibility checklist

- Keyboard: `Tab`, `Shift+Tab`, Enter/Space, Escape; focus trap chỉ khi panel mở nếu cần, focus trả về launcher sau Close.
- Mọi icon-only button có `aria-label`.
- Text/interactive contrast tối thiểu WCAG AA 4.5:1 (3:1 với icon lớn).
- Status scan/error/result sử dụng `aria-live="polite"`; color không là tín hiệu duy nhất.
- Button 44 px minimum, khoảng cách các button từ 8 px.
- Respect `prefers-reduced-motion`.

## 8. Notification và copy

Sau scan `complete`, chỉ gửi notification khi có thay đổi:

```text
Title: CircleDrop scan complete
Message: 3 no longer in your follower list, 5 new followers since 20 Jun, 10:30.
```

Không ghi “X unfollowed you” nếu scan trước hoặc sau partial. Dùng wording theo thời gian: `since [last complete scan]`.

Settings:

- Browser notifications: on/off (mặc định on sau khi browser cấp quyền).
- Theme: system/light/dark.
- Retention: giữ toàn bộ snapshots (mặc định) hoặc xóa tự động sau N tháng.
- Advanced: cho phép giữ partial snapshot để gửi bug report cục bộ (mặc định off/không lưu).

## 9. Error handling và safety gates

| Tình huống | Hành vi yêu cầu |
|---|---|
| Chưa đăng nhập | Không scan; mở empty/error có hướng dẫn. |
| Không ở profile của mình | Không scan; hướng người dùng tới profile của họ. |
| Selector/list dialog thay đổi | Không ghi snapshot rỗng; lỗi actionable + retry. |
| Rate limit / `Try again later` / checkpoint | Dừng ngay, đóng scanner, giữ baseline cũ, đề xuất thử sau. |
| User Cancel | Dừng observer/timer, không tạo diff; partial không thành baseline. |
| Tab chuyển URL hoặc reload | Abort scan; không ghi complete snapshot. |
| Dialog không tải hết dữ liệu | Timeout/fail rather than success. |
| Account đổi trong khi scan | Compare `accountKey` trước commit; abort nếu khác. |
| IndexedDB quota lỗi | Hiện lỗi + cho phép export/xóa local data; không làm mất baseline cũ. |

## 10. Kế hoạch triển khai theo milestone

### Milestone 0 — Scaffold và quality gates

- Khởi tạo WXT + React + TypeScript.
- Cấu hình ESLint, Prettier, Vitest và Playwright.
- Thêm manifest permissions tối thiểu.
- Thiết lập CI chạy typecheck, lint, unit tests, build extension.
- Deliverable: build được extension rỗng; content script render một `CircleDrop` placeholder trên Instagram.

### Milestone 1 — Shell UI và local storage

- Implement Shadow DOM root, launcher, panel shell, themes và keyboard behavior.
- Implement Dexie schema + migrations.
- Implement Overview, Empty State, Settings, Clear local data confirm.
- Tạo mock repository để UI phát triển độc lập scanner.
- Deliverable: UI hoàn chỉnh với data mock, dữ liệu vẫn còn sau refresh browser.

### Milestone 2 — Snapshot/diff domain

- Implement normalize username, snapshot repository và transaction commit.
- Implement diff algorithm, unit tests toàn diện cho duplicate/case/empty/partial/account separation.
- Move diff vào worker khi tập dữ liệu vượt ngưỡng (ví dụ 2.000 entries tổng).
- Implement history/result tabs và CSV export.
- Deliverable: nhập fixture snapshot (qua dev-only harness) và thấy kết quả diff chính xác.

### Milestone 3 — Instagram scanner đáng tin cậy

- Thực hiện discovery protocol cho internal GraphQL trên test account; capture fixture redacted cho `following` và `followers`, ghi `verifiedAt` vào query definitions.
- Implement `graphqlAdapter`, Zod response schemas, cursor pagination, `AbortSignal`, one-way fallback classification và adapter router.
- Implement `InstagramListDialog` adapter và username collector.
- Implement scroll loop, `MutationObserver`, progress, cancel, timeouts và safety gates.
- Viết fixture cho ít nhất 3 dạng DOM: dialog chuẩn, virtualized list, selector fallback; thêm fixture GraphQL cho valid page, missing cursor và schema drift.
- Cắm scanner vào panel, tạo snapshot complete chỉ khi cả hai relation thành công.
- Deliverable: trên test account nhỏ, scan trọn Followers + Following một lần qua GraphQL hoặc DOM fallback, đóng/mở panel vẫn có baseline; snapshot ghi rõ transport của mỗi relation.

### Milestone 4 — Polish, notification, hardening

- Add `chrome.notifications`, badges, toast result/error.
- Audit privacy/permissions, no network request except Instagram page resources browser đã tải.
- Accessibility audit, reduced motion, high-contrast checks.
- Test long-list behavior và memory; virtualize result UI từ 100+ rows.
- Deliverable: build unpacked để QA và release notes rõ ràng.

## 11. Test plan

### Unit tests bắt buộc

- `normalizeUsername`: `@Name`, trailing slash, uppercase, invalid path, Unicode handling.
- Diff: no change; added/removed; duplicate; case-insensitive; account isolation.
- Snapshot selection: bỏ qua partial/failed; chọn complete trước đó đúng account.
- CSV escaping và deterministic sort.
- Scanner stop conditions: end-of-list, no-growth, timeout, cancel, rate-limit.

### Integration/E2E bắt buộc

- Mount/unmount Shadow UI không làm thay đổi DOM/style của Instagram fixture.
- First scan hoàn tất → baseline và empty state đúng.
- Second scan với fixture khác → unfollowed/new follower/not-following-back đúng.
- Cancel giữa Followers hoặc Following → không có new complete snapshot/diff/notification.
- Dialog selector lỗi → error state, baseline cũ không thay đổi.
- Panel keyboard: focus order, Escape, return focus launcher.

### Manual QA trước khi giao

- Test một account thử nhỏ (10–30 followers) và kiểm thủ công vài result.
- Test list dài hơn để đảm bảo lazy loading/scroll stop không sớm.
- Test light/dark, zoom 100%/200%, Chrome + Edge.
- Xem DevTools Network: extension không gửi dữ liệu CircleDrop ra endpoint nào.
- Reload Instagram giữa scan và xác minh snapshot không bị đánh dấu complete.

## 12. Definition of Done

Một build MVP chỉ được coi là hoàn thành khi:

- Cài được qua `Load unpacked`, có launcher và panel đẹp/không xung đột CSS với Instagram.
- First scan tạo một snapshot `complete` local, không có backend/password/cookie access.
- Second complete scan của cùng account cho diff follower/following đúng với fixtures và test account.
- Snapshot partial/failed không bao giờ tạo unfollower report hay thông báo thay đổi.
- Người dùng có thể xem history, search kết quả, export CSV, xóa toàn bộ dữ liệu local.
- UI xử lý lỗi Instagram thay đổi/rate limit/cancel rõ ràng, không “im lặng thành công”.
- Lint, typecheck, unit tests và production build đều pass.

## 13. Rủi ro cần nêu rõ trong README/release

- Instagram không cung cấp API chính thức cho danh sách follower/following của người dùng phổ thông; scanner dựa trên DOM web và có thể gãy khi Instagram đổi giao diện.
- Kết quả là chênh lệch giữa hai lần scan, không phải log sự kiện realtime.
- Một username biến mất có nhiều nguyên nhân; CircleDrop không kết luận về block hay lý do cụ thể.
- Quét list lớn có thể mất vài phút. Không nên scan lặp lại liên tục.
- Data chỉ ở browser profile hiện tại. Xóa extension/browser data sẽ mất history, trừ khi người dùng export CSV trước.

## 14. Hướng phát triển sau MVP (không làm trước)

- Firefox build bằng WebExtensions compatibility layer.
- Import Instagram Data Export ZIP làm một nguồn snapshot thứ hai (privacy-first và ít phụ thuộc DOM).
- Scheduled local reminder “It has been 7 days since your last scan”.
- Encrypted optional backup do người dùng tự chọn file, không dùng server.
- Avatar cache và trend chart follower/following count theo time series.

## 15. Audit source tham khảo: EdvinCodes/InstagramUnfollowers v8.2.0

Đã tham khảo source tại [EdvinCodes/InstagramUnfollowers](https://github.com/EdvinCodes/InstagramUnfollowers), branch `main`, version manifest `8.2.0`. Đây là phần agent kế tiếp cần biết để **học kiến trúc, không copy nguyên xi**.

### Những phần đáng học

| Phần source Edvin | Nó làm gì | Áp dụng vào CircleDrop |
|---|---|---|
| `manifest.json` | MV3, content script trên Instagram, `storage`/`alarms`/`notifications`, service worker | Giữ MV3/content script/notification; `alarms` chỉ thêm khi có reminder. |
| `src/main.tsx` | Append một host `fixed`, `pointer-events: none`, attach **open Shadow DOM**; launcher riêng `pointer-events: auto` | Dùng đúng pattern isolation này, nhưng panel CircleDrop gọn và accessible hơn. |
| `src/hooks/useScanner.ts` | Cursor-pagination, `Set` dedupe bằng user ID, progress, pause/cancel, cooldown | Giữ pagination/dedupe/AbortController; bỏ pause kiểu loop sleep nếu không cần. |
| `src/utils/utils.ts:urlGenerator()` | Tạo internal GraphQL `query_hash` URL với `ds_user_id` và `after` cursor | Chỉ dùng như evidence về adapter internal; không copy hash cố định. |
| `src/utils/history.ts` | Lưu một Set IDs snapshot, so sánh current list với previous list | CircleDrop nâng cấp thành hai relation + full history IndexedDB + only-complete snapshot. |
| `public/background.js` | Chrome alarms nhắc review, notification/badge | Dùng later cho reminder, nhưng không gọi scan tự động. |

### Điều source Edvin thực sự đo được

Edvin request `data.user.edge_follow`, tức **list các account mà người dùng đang follow**. Mỗi node có `follows_viewer`; từ đó nó gắn `is_new_unfollower` cho người hiện **không follow lại** nhưng trước đó đã follow lại. Đây là cách phát hiện unfollower chỉ trong tập Following.

Điều đó khác với CircleDrop mục tiêu ở hai chỗ:

1. Nó không snapshot `edge_followed_by`/Followers đầy đủ, nên không thấy người đã unfollow nếu người đó không nằm trong Following của user.
2. Nó chỉ lưu một previous ID set trong `localStorage`; không có snapshot timeline đầy đủ, status complete/partial hay audit transport.

CircleDrop phải thực hiện cả `followers` và `following`, lưu snapshot theo thời gian, và chỉ report diff khi hai list đã complete.

### Những phần không được mang sang CircleDrop MVP

- `unfollowUserUrlGenerator()` và `removeFollowerUrlGenerator()`/mass action: là action ghi lên Instagram, nằm ngoài phạm vi.
- “Realtime monitor” của Edvin: thực chất là content-script timer 30 phút, không phải webhook/realtime; nó request internal endpoint nhiều lần và dễ bị break/rate-limit. CircleDrop chỉ scan khi user nhấn nút.
- `CloudSync`/Supabase code: trái với local-only, làm phát sinh privacy, auth và vận hành backend.
- Nhãn “PRO”, license activation, payment gate: không liên quan MVP.

### Reference source links

- [Manifest MV3 & permissions](https://github.com/EdvinCodes/InstagramUnfollowers/blob/main/manifest.json)
- [Internal query URL, `ds_user_id`, cursor pagination](https://github.com/EdvinCodes/InstagramUnfollowers/blob/main/src/utils/utils.ts)
- [Scanner và parse `edge_follow`](https://github.com/EdvinCodes/InstagramUnfollowers/blob/main/src/hooks/useScanner.ts)
- [Snapshot IDs hiện tại](https://github.com/EdvinCodes/InstagramUnfollowers/blob/main/src/utils/history.ts)
- [Shadow-DOM overlay/launcher](https://github.com/EdvinCodes/InstagramUnfollowers/blob/main/src/main.tsx)
