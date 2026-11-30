# MirrCV

本地优先的模拟面试桌面应用。题库、面试作答、复盘与统计都保存在本机，AI 出题、追问与评分只在你主动操作时调用所配置的服务商。

当前版本：**1.0.0**

## 功能

- **AI 出题**：按岗位 / 技术栈生成题目，或导入 JD（粘贴或读取 `txt / md`）生成针对性题目；结果以草稿入库，确认后转正
- **题库管理**：按类型、难度、标签、关键词筛选，支持编辑、收藏、JSON 导入导出
- **题库整理**：本地相似度扫描重复题，一键保留一条并删除其余；AI 批量质量评分（0–100 + 点评）
- **模拟面试**：随机 / 按标签 / 手动选题 / AI 整场题单组卷，计时与暂停、断点续答、键盘或语音作答、AI 追问
- **复盘评分**：逐题自评与笔记，四维度 AI 评分（准确性 / 完整性 / 结构性 / 表达力），整场总结，支持换模型重评
- **报告导出**：复盘报告导出为 Markdown 或 PDF
- **统计**：总分趋势、维度雷达、标签均分、高频失分点与标签覆盖率
- **卷模板与复习计划**：保存常用组卷配置一键开考；按标签与题量生成每日复习安排
- **数据安全**：zip 备份导出 / 还原，每周自动备份（保留最近 5 份）
- **桌面体验**：深色模式、面试快捷键、首次启动隐私引导

## 技术栈

- Electron 45 + electron-vite 6 + Vite 8
- React 19 + react-router-dom 7
- zod 4（所有 IPC 入参校验）
- `node:sqlite`（Electron 内置 SQLite，无需原生依赖）
- `safeStorage` 加密保存 API Key；渲染层只通过 preload 白名单访问主进程能力

## 环境要求

- Node.js 20.19+（建议 22 LTS）
- Windows 10 / 11（打包目标为 x64）

## 开发

```powershell
npm install
npm run dev
```

首次启动后到「设置」页配置 AI：

1. 开启 AI 总开关
2. 填写 DeepSeek 或豆包（方舟）的 Base URL、API Key 与模型名
3. 点击「连接测试」确认可用

语音作答另需豆包语音识别的新版控制台 API Key 与 Resource ID。

## 构建与打包

```powershell
npm run build      # 只构建，不生成安装包
npm run dist       # 构建并打包 NSIS 安装包 + 免安装版
npm run dist:dir   # 只生成未压缩的目录版，便于排查
```

首次打包若下载 Electron 较慢，可先设置镜像：

```powershell
$env:ELECTRON_MIRROR="https://npmmirror.com/mirrors/electron/"
$env:ELECTRON_BUILDER_BINARIES_MIRROR="https://npmmirror.com/mirrors/electron-builder-binaries/"
npm run dist
```

打包配置见 [electron-builder.yml](./electron-builder.yml)，图标位于 `build/icon.png`，内置题库通过 `extraResources` 随包发布。

## 数据与隐私

| 内容 | 位置 |
|---|---|
| 数据库 | `%APPDATA%\MirrCV\data\interview.db` |
| 日志 | `%APPDATA%\MirrCV\logs\app.log` |
| 自动备份 | `%APPDATA%\MirrCV\backups` |
| 加密密钥 | `%APPDATA%\MirrCV\secrets.json`（`safeStorage` 加密） |

- 卸载应用默认保留数据目录，升级或重装后可继续使用；可在应用内「设置」页打开数据目录。
- 语音只保存识别后的文本，音频分帧仅在内存中处理，不写入磁盘。
- 日志只记录错误信息与 AI 用量（模型、耗时、token、错误码），不包含题干、作答正文与 API Key。
- 关闭 AI 总开关后，应用完全作为本地工具使用。

## 项目结构

```
src/
  main/                 # 主进程：窗口、IPC、数据库、AI、业务服务
    ai/                  # Provider 适配与提示词
    db/                  # 数据库、迁移、仓储
    ipc/                 # IPC 通道（zod 校验 + 统一响应）
    services/            # 出题、面试、复盘、统计、备份、报告等
  preload/              # 白名单 API
  renderer/             # React 渲染层
    src/pages/           # 概览、题库、出题、面试、复盘、计划、统计、设置
resources/              # 内置题库 seed
```

## 文档

- [方案设计.md](./方案设计.md)
- [实施步骤.md](./实施步骤.md)
