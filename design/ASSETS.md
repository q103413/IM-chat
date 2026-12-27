# 微光示例素材

两张示例图片由 ImageGen 生成。运行时使用随项目提供的 WebP，头像使用 CSS 网格定位。原始图片保存在本地工作目录的 design 文件夹。下方保留原始生成提示，便于复现。

## 界面与动画

- [山湖背景](../web/landscape.jsx) 使用 SVG 和 CSS 绘制昼夜山景、极光与流星。[聊天特效](../web/Effects.jsx) 使用 Canvas 2D 逐帧绘制烟花、爱心和流星。发送时只提交特效名称，接收端本地渲染。
- [视频通话](../web/VideoCalls.jsx) 使用浏览器音视频轨道，来电页面沿用联系人头像。[AI 助手](../web/Assistant.jsx) 的轨道图标、通话按钮和大屏图标来自 Lucide。[监控曲线](../web/Monitor.jsx) 根据采样值动态生成 SVG。
- [桌面](../docs/desktop.png)、[手机](../docs/mobile.png)、[特效](../docs/effects.png)和[来电](../docs/video.png)均为 Chrome 实际界面，使用隔离环境的示例会话与测试账号。[助手](../docs/assistant.png)展示本地模型针对示例问题的回复。[大屏](../docs/monitor.png)截取自 5,000 条连接压测期间。
- 在全新体验库执行 `node tests/layout.mjs`，可在 `build/` 复核桌面、笔记本和移动端断点。发布前请确认截图中没有真实用户的私聊、账号或访问凭据。

## web/public/lake.webp

A single wide 16:9 horizontal travel photograph of the most beautiful summer day camping by a sparkling clear turquoise glacial lake in the Swiss Alps. Editorial outdoor adventure photography, like a stunning travel postcard. A distinctive bright orange dome tent sits on vibrant green grass beside the lake in lower right third. Lake stretches horizontally through middle of composition, turquoise water with rich reflections, deep green pine trees on right and in distance, imposing jagged snowy peaks rise behind the lake across the whole background under an intensely blue sky with small white clouds. Golden hour sunlight illuminates green grass in foreground with a few yellow flowers, warm tent, and the entire scene. Crisp, luminous, saturated, clean and fresh. Calm quiet cinematic composition. No people, no letters, no logos, no borders.

## web/public/portraits.webp

Square 1:1 contact sheet of precisely 3 by 3 equally sized square close-up profile photos for a modern Chinese chat app. Full bleed image tiles touching, absolutely no gaps, no borders, no circles, no lettering. All nine portraits independently composed with a different backdrop, all distinct fashionable authentic young Chinese adults aged 24-32, realistic lifestyle photography, natural and warm, beautiful soft daylight, modern urban outdoor candid profile photos. Each face must be clearly visible and centered with top of hair inside its square. Row one: smiling male with tousled black hair in white t-shirt on pale blue sky, pretty young woman with long black wavy hair in cream sweater against softly blurred garden, man wearing round glasses with navy jacket on warm sandstone backdrop. Row two: smiling black bob-haired woman wearing headphones with pink background, man in a navy baseball cap turned slightly away with sunny ocean background, pretty auburn-haired woman wearing dark green jacket against pale warm white. Row three: smiling man in orange hoodie against pale green forest, young woman with long dark hair wearing white blouse with warm yellow sun behind, cute orange and white tabby cat. No text, no graphics. Exact square grid of 9.

应用图标和露营群头像使用自绘 SVG。图标库、字体与 React 的许可见 web/public 中的 LICENSE 文件。
