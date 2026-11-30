# 研途 · 博士生任务规划器

日计划 + DDL 日历 + 分层任务树 + 番茄钟 + 课题规划 Agent，数据通过 GitHub 私有仓库在多设备间同步。设计说明见上一级目录的《设计文档.md》。

## 本地运行

需要 Node.js 18 以上。

```bash
npm install
npm run dev      # 开发模式，浏览器打开 http://localhost:5173
npm test         # 运行单元测试
npm run build    # 生成 dist/，可部署到任意静态托管
```

## 部署到 GitHub Pages（推荐，多设备直接打开网址）

1. 在 GitHub 新建一个仓库（如 `phd-planner`），把本文件夹推上去：
   ```bash
   git init && git add . && git commit -m "init"
   git branch -M main
   git remote add origin https://github.com/<你的用户名>/phd-planner.git
   git push -u origin main
   ```
2. 仓库 Settings → Pages → Source 选 **GitHub Actions**。
3. 推送后 Actions 会自动测试、构建并发布，网址为 `https://<你的用户名>.github.io/phd-planner/`。
4. 在电脑浏览器地址栏点「安装」，手机上用「添加到主屏幕」，即可像 App 一样使用，离线也能打开。

注意：应用代码仓库可以公开，**任务数据请放在另一个私有仓库**。

## 配置数据同步

1. 新建一个**私有**仓库，例如 `my-planner-data`（空仓库也可以，需要有 main 分支：创建时勾选 Add a README）。
2. GitHub → Settings → Developer settings → Personal access tokens → **Fine-grained tokens** → Generate：
   Repository access 只选 `my-planner-data`；Permissions → Repository permissions → **Contents: Read and write**。
3. 在应用「设置 → GitHub 同步」填入用户名、仓库名、Token，点「立即同步」。
4. 其他设备打开同一网址，填同样的配置即可。之后打开应用、切回窗口、修改后 5 秒都会自动同步，每次同步就是数据仓库里的一次 commit，可以随时在 GitHub 上查看历史或回滚。

## 配置 Agent

「设置 → Agent」选择预设（Claude / OpenAI / DeepSeek / 通义千问 / Ollama 本地），填 API Key，点「测试连接」。如果某个服务不允许浏览器跨域调用，把 Base URL 换成你自己的代理地址。

Agent 能做三件事：在「课题规划」里从选题生成整棵任务树；在任务详情里「自动分级」（给任务及子任务建议层级、优先级、番茄数、是否适合 AI 做）；「指派给 Agent」直接产出 Markdown 成果，并可把其中的「下一步」一键导入为子任务。

## 使用技巧

快速添加支持这些写法：`@12-15`、`@2027-01-15 18:00`、`@明天` 设 DDL；`!0`–`!3` 设优先级；`L1`–`L5` 设层级；`#标签`。例如：`提交开题报告 @12-20 17:00 !0 #学院`。

键盘 `1`–`5` 切换视图，`Esc` 关闭详情。把任务拖到时间轴上排时段，拖动时间块移动，拖下边缘改时长，双击空白处新建；手机上可在任务详情里点「排进今天的空闲时段」。在日历上把任务拖到另一天即可改 DDL。

## 目录结构

```
src/
  types.ts            数据模型
  store.ts            状态与持久化（localStorage）
  sync/merge.ts       多设备合并（按实体 updatedAt，软删除）
  sync/github.ts      GitHub Contents API 拉取/推送/冲突重试
  sync.ts             自动同步触发
  agent/llm.ts        Anthropic / OpenAI 兼容接口调用
  agent/prompts.ts    课题规划、分级、执行的提示词
  pomodoro.ts         番茄钟引擎
  views/              今天、日历、任务、课题规划、设置
  components/         任务行、详情抽屉、番茄钟、Markdown
tests/                单元测试
```
