# twlife

保險工作共用的靜態內容（2026-12-25 從 `insurance` repo 搬來，舊 repo 不再更新）。**這個 repo 是公開的**：不放客戶資料、匯出清單、密碼、token；加密過的客戶資料也不放這裡。

## 放什麼
| 目錄 | 內容 | 來源（在哪裡改） |
|---|---|---|
| `applications/` | 文件目錄：要保、契變、授權等空白表單 | CRM「文件管理 → 匯出到目錄」產生，不手改 |
| `exam/` | 考試複習頁（測驗輔助） | 直接在這裡改 |
| `utils/interest_calc/` | 保單利率試算 | `twlife/code/util/interest_calc`，改完同步過來 |
| `utils/business-toolkit/`、`utils/房保工具箱.html` | 業務工具箱 | `twlife/code/util/`，改完同步過來 |
| `product/` | 商品搜尋 | 直接在這裡改 |

- 共用（common）的東西放這個 repo：多個地方會用到、沒有客戶資料的頁面與工具。
- 拜訪行程在 `schedule` repo、市場觀察在 `eco-dashboard` repo（都是 2026-12-25 獨立出去）。這裡不要再建這兩個目錄或加它們的部署流程，否則兩邊會搶著部署同一個網站。

## APP 外框
整個網站是一個 APP（可安裝到手機）：標題列＋分頁列（首頁／文件／商品／試算／考試）、全站搜尋、置頂、最近使用、深淺色。
- **原始頁面不加外框**。`build/build_site.py` 在部署時替每一頁套上 `app/app.css`、`app/app.js`，所以文件、考試、試算重新產生或同步過來後，不用再改任何東西。
- **直接打開 repo 裡的 `index.html` 只會看到提示**，因為外框和清單是組網站時才加的。要看完整畫面雙擊 `preview.bat`（＝`python build/build_site.py --serve`，http://127.0.0.1:8794/ ）；改了檔案再雙擊一次就更新。
- 顏色只改 `app/app.css` 最上面兩組（淺、深）；各頁把自己的變數指到那裡。
- 風格（2026-12-25 定）：灰底白面板、1px 細框線、不用陰影；圓角面板 10px、按鈕與輸入框 8px；圖示一律單色；深藍綠只用在電腦版左側選單和首頁頂部。內容左右邊距一律用 `--pad`，標題和內容才會對齊。
- 試算清單從兩個工具箱讀出來，加工具不用改清單；要換分組改 `build_site.py` 的 `GROUP_OF`。首頁「建議」改 `SUGGEST`。
- 讀不到預期內容（工具、商品、文件、考試的格式改了）會停止建置，不會部署出缺東西的網站。
- 快取與離線（`build/sw.js`）：同一版內容直接開手機裡存好的，不等網路；部署後版本（內容雜湊）會變，瀏覽器自己換新，**剛部署完第一次開可能還是舊版，再開一次就是新的**。語音不存。
- 效能：長清單捲到才排版（`content-visibility`）、打字停下來才重算（`calm`）、Excel 元件按匯出才載、搜尋文字在建置時先整理好。加新功能時不要在開頁時一次畫完長內容。
- 部署時的小修（拿掉表情符號、考試首頁延後整理）在 `build_site.py` 的 `tidy`。
- 置頂、最近使用、試算紀錄只存在各自的裝置（localStorage），不會同步。

## 部署
- 推上 `main` → `.github/workflows/deploy-twlife.yml` → Cloudflare Worker `twlife`（公開）。不部署到 GitHub Pages。需要 repo secrets `CLOUDFLARE_API_TOKEN`、`CLOUDFLARE_ACCOUNT_ID`。
- `wrangler.jsonc` 的 `name` 不可改；`.py`、`.md`、測試不上網站；改名會變成另一個網站。

## 規則
- 匯出的表單推上來前逐份打開確認是空白表單，沒有客戶姓名、身分證、電話、保單號碼。
- 試算工具只供學習與試算，不是報價。
- 繁體中文（台灣）。
