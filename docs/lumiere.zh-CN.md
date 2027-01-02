# GFH Ads 光之境界面维护

这份规范对应 ads.globalfacthub.com 的 React 和 Vite 源码，供 GFH-ADS 后续开发使用。界面文案沿用英文。站点共用主站的品牌、导航和 3D 素材，广告数据、报告和账户服务由 Ads 项目维护。

## 页面结构

- `src/App.jsx` 统一挂载页头、内容、计划弹窗和页脚。新页面复用这个外框，并保留唯一的主标题与可直接访问的 URL。
- `src/ui.jsx` 中 GlobalFactHub 图标与文字回主站，旁边的 Ads 回本站目录。页头依次为 Directory、Daily Reports、Ad tools、Affiliates、Publishers、Platform Reports、Guides。收藏和新建计划位于右侧。手机菜单支持 Esc 关闭。
- `index.html` 只加载一次 `/lumiere/gfh-switcher.js`，通过 `data-site="ads"` 标记当前位置。侧栏顺序为主站、Auto-SEO、Open Data、Radar、Ads、Press Release。页脚保留同序的五个产品链接。品牌和侧栏来自主站的本地副本。主站调整产品时，同步脚本、脚本版本、页脚和校验脚本中的产品清单。保留主站 News 和本站 Daily Reports 的独立入口。
- `src/Directory.jsx` 首页首屏依次呈现站点定位、标题与实时目录计数、模型及搜索区。下方四个快捷入口对应渠道匹配、市场成本、预算预测、投放诊断。更换入口时调整 `workflow`，保持路径与工具路由一致。筛选结果、收藏和翻页沿用原逻辑。
- `src/Tools.jsx` 的 `features` 统一登记工具路径、名称、简介、图标、动态加载器、分组和短标题。使用 `wrap workshop`、`wk-head`、`wk-nav`、`panel`、`wk-grid` 等现有结构即可继承样式。工具导航在窄屏单独横滑，数据表使用自身的滚动容器。
- 渠道详情、报告和指南复用 `src/Reading.jsx`。文章目录从内容段落生成，修改标题后检查页内锚点。广告价格数据留在工具的按需加载路径中。

## 视觉与交互

| 用途 | 约定 |
| --- | --- |
| 公共外框与目录 | `src/lumiere.css`，主体最大宽 1248px，导航最多 1000px 宽时折叠 |
| 工具、账户、计划弹窗 | `src/lumiere-tools.css`，优先在 `.workshop`、`.planner` 内扩展 |
| 渠道、文章、资料页 | `src/lumiere-interiors.css`，正文使用 `.profile` 和 `.reading` 限制行宽 |
| 色彩 | 标题 `--ink`，说明 `--muted`，链接 `--accent`，强调 `--blue`，浅蓝线 `--line` |
| 表面 | 浅蓝底、`--glass` 浅色卡片、`--shadow` 柔和阴影。较大卡片圆角 18–24px，紧凑控件 10–14px |
| 排版 | Manrope 正文和数值，Instrument Serif 斜体用于重点标题中的短词。字号与粗细保持层级，避免数据表使用装饰字体 |
| 动效 | 跨页保持固定视角。尊重减少动态效果设置。保留可见键盘焦点和足够的触控空间 |

三个样式文件在 `src/main.jsx` 的功能样式之后导入。新功能用独立容器限定选择器，避免给通用的表格、按钮和对话框添加跨页规则。无需逐份编辑构建输出的 HTML。

## 模型与资源

`src/AdExhibit.jsx` 只在首页挂载。首帧使用 `public/lumiere/ads.webp`，进入视口且具备 WebGL 2 和浮点颜色缓冲能力后才加载 `src/lumiere/scene.js` 与独立的 Three.js 分包。模型支持拖动、方向键、暂停、展开和地球切换。离开视口或切换后台会暂停。渲染不可用时保留首帧和渠道链接。不要截获页面纵向滑动。市场地球由原有的 `src/Globe.jsx` 提供。

`public/lumiere/` 保存动态品牌、预览图、字体、许可和本地切换器。模型材质、灯光或角度改变后应更新对应首帧。字体、图标、首帧均从本站加载。保留 `vite.config.js` 的独立渲染分包，工具页无需下载 Three.js。

## 本地验证

使用 Node 22.12 或更新版本。在依赖已经安装的项目根目录执行以下命令。全新检出可先使用 `npm ci`。

```powershell
npm.cmd test
npm.cmd run build
node scripts/check-lumiere.mjs
$env:CHROMIUM_PATH = 'C:\Program Files\Google\Chrome\Application\chrome.exe'
npm.cmd run test:browser
npm.cmd run preview -- --host 127.0.0.1
```

预览为静态版本。账户接入使用项目已有的模拟测试，不需要生产凭证。检查首页、工具中心、账户、报告、详情和计划弹窗，至少覆盖 320、390、768 和 1440px。确认主站与子站链接、键盘导航、页面滚动、收藏、表格与 CSV 功能。在关闭 WebGL 或开启减少动态效果后复查首页。
