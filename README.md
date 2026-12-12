# 夜潮列車 · Night Tide

[上車看海](https://kay786-003.github.io/night-tide/)　·　[坐在窗邊](https://kay786-003.github.io/night-tide/?view=2)　·　[遠島星河](https://kay786-003.github.io/night-tide/?view=5)　·　[雨浜月台](https://kay786-003.github.io/night-tide/?scene=1&view=6)

![月下長橋的列車與海面倒影](poster.jpg)

從一扇亮著閱讀燈的車窗出發，聽雨水落在玻璃、車頂和海面上的不同聲音。風景會一直流動。網頁開啟時保持安靜，按「開啟聲音」後才開始播放。

## 沿途風景

[燈塔海峽](https://kay786-003.github.io/night-tide/?scene=1&view=1)　·　[雪山湯宿](https://kay786-003.github.io/night-tide/?scene=2&view=1)　·　[櫻花河岸](https://kay786-003.github.io/night-tide/?scene=3&view=2)　·　[港灣夜城](https://kay786-003.github.io/night-tide/?scene=4&view=3)　·　[極光冰湖](https://kay786-003.github.io/night-tide/?scene=5&view=5)　·　[晚霞風車](https://kay786-003.github.io/night-tide/?scene=6&view=1)　·　[竹影流螢](https://kay786-003.github.io/night-tide/?scene=7&view=2)

按 V 選一張風景圖，再從六個視角選擇座位或車外機位。開啟「自動運鏡」和「自動換景」後，列車每兩次換鏡便會前往另一處風景。只想留在一個地點，可關閉「自動換景」。

雪山保留少量飄雪，極光湖維持晴朗。開啟「聲音跟隨視角」時，雪地和林間的浪聲會變輕。各聲道的滑桿仍保留自己的音量。

## 乘車指南

| 操作 | 效果 |
| --- | --- |
| 拖曳畫面 | 環顧四周，放開後慢慢回正 |
| 方向鍵左右或數字 1 至 6 | 依次切換或指定視角 |
| 方向鍵上下 | 切換沿途風景 |
| 空白鍵 | 開啟或暫停音效 |
| S ／ M | 混合八路聲音或靜音 |
| V | 調整速度、雨絲、天氣、運鏡、亮度及省電模式 |
| H ／ F | 隱藏介面或切換全螢幕，部分手機不支援全螢幕 |
| 右上方連結按鈕 | 複製目前風景和視角的網址 |

輕觸螢幕或移動滑鼠可叫回控制列。

## 隨機運鏡

按 V 或打開「畫面」，開啟「自動運鏡」。預設每隔 15 至 40 秒切換一次，六個視角各看一次後再打亂順序，兩輪交界也不會重複。手動選景會從該視角重新計時，拖曳環顧時暫停倒數。

- 選「隨機」或「依序」調整切換順序。選「依序」時會按視角編號循環。
- 「停留秒數」可填 5 至 600 秒，兩個數字相同便使用固定間隔。例如填 20 和 20 就會每 20 秒切換。
- 關閉「自動運鏡」即可一直停在當前視角。設定會保存在裝置上。

## 車內外的聲音

- **月下長橋**能聽見橋上的輪軌聲，還有遠處起落的海浪。
- **臨海車窗**隔去部分風浪，玻璃上的雨點比較清晰，車輪的低頻更近。
- **追風夜行**靠近車頭，可以聽見金屬車頂的雨擊與迎風聲。
- **潮間仰望**貼近水面，海浪更突出。
- **遠島星河**離橋最遠，輪軌聲隱入海風。
- **雨浜月台**以低角度望向靠站的列車。下雨時，站牌與車窗的光會落在積水裡。鏡頭共用「追風夜行」的近車聲場。

音效由瀏覽器即時合成。四種音景可以自由調整細雨、海浪、輪軌、晚風、白噪音、粉紅噪音、棕噪音與風鈴。音效面板可關閉「聲音跟隨視角」。三種噪音與風鈴不受車速或視角影響。

車速會影響雨點、迎風聲與車輪節奏。「天氣變化」讓風雨在數分鐘內逐漸轉強或減弱，低雲隨風移動，高空薄雲稍慢。想在晴夜聽雨，可先取消「雨絲與雨聲同步」，再將雨絲降至零。

## 瀏覽器與本機預覽

使用支援 WebGL 2 與 AudioWorklet 的現代瀏覽器。網頁版不設黑屏、關屏或關機倒數。裝置和瀏覽器自身的休眠設定仍然生效。設定保存在目前的瀏覽器，程式沒有加入追蹤服務。

這是靜態網站，Three.js 與素材皆在同一資料夾，無需建置。請從 HTTPS 或 localhost 開啟。在有 Python 的環境，於專案根目錄執行下列指令後瀏覽 [本機預覽](http://localhost:8080/)。

```sh
python -m http.server 8080 --bind 127.0.0.1
```

在 GitHub Pages 部署時，保留 `index.html`、`scenes` 和 `vendor` 目錄的位置。至 [Settings → Pages](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site) 選擇 Deploy from a branch，使用 `main` 的 `/(root)`。如部署到其他網址，請更新本頁的連結與 `index.html` 中的 `og:image`。

## 素材與致謝

- 列車、海岸、夜空、雨滴、窗簾和聲音由程式即時生成。概念靈感來自[海上列車 · Beyond the Blue](https://github.com/tofeeqaroos76-coder/beyond-the-blue)，本作為獨立實作。
- 星野背景材質 `midnight.png` 由 OpenAI ImageGen 生成。
- 月面材質 `lroc_color_2k.jpg` 來自 NASA’s Scientific Visualization Studio [CGI Moon Kit](https://svs.gsfc.nasa.gov/4720/)，Ernie Wright，LRO / LROC WAC。月相與運動為場景設計。
- Three.js r170 採用 [MIT 授權](vendor/THREE-LICENSE.txt)。