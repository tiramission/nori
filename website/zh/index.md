---
layout: home
title: Nori — Windows 原生终端
titleTemplate: 'Nori — 基于 NSH、Rust 与 TSX 的 Windows 原生终端'
description: Nori 是全新的开源 Windows 原生终端模拟器：NSH 0.12 原生 Win32 + Direct2D/DirectWrite 渲染，TSX 壳层 + Rust ConPTY 核心，支持绿色便携模式、分屏标签、多行粘贴保护与 Ed25519 签名自更新。

hero:
  name: Nori
  text: 原生 Windows 终端，按产品级标准打造
  tagline: NSH 0.12 原生 Win32 + Direct2D/DirectWrite 绘制，TSX 壳层与 Rust ConPTY 核心 —— 绿色便携、多标签分屏、友好中文编码与 Ed25519 签名自更新。
  image:
    src: /logo.svg
    alt: Nori 标志
  actions:
    - theme: brand
      text: 下载 Windows 安装版
      link: https://github.com/tiramission/myterm-nsh/releases/latest/download/Nori-setup.exe
    - theme: alt
      text: 绿色便携版 (.zip)
      link: https://github.com/tiramission/myterm-nsh/releases/latest/download/Nori-portable.zip
    - theme: alt
      text: 阅读中文文档
      link: /zh/guide/getting-started.html

features:
  - title: 原生 Direct2D 绘制
    details: Rust nshm 原生组件直接用 Direct2D/DirectWrite 绘制文本网格、背景与光标，60fps 脏行快照合并刷新，不套浏览器网页壳。
  - title: ConPTY 与中文编码
    details: 正常内核走原生 ConPTY UTF-8 流，异常 condrv 内核自动回退管道会话；支持 auto / UTF-8 / GBK 编码模式应对传统 cmd 中文输出。
  - title: 标签、分屏与工作区
    details: 多标签工作流、可拖拽比例的水平与垂直分屏树、会话恢复、命令面板与回滚缓冲区搜索一应俱全。
  - title: 便携与零遥测
    details: 在 Nori.exe 同级放置 portable.flag，全部配置、日志、会话数据只写同级 data 目录。零遥测、零崩溃上传，MIT 开源。
  - title: 剪贴板安全与智能键位
    details: 多行粘贴确认、bracketed-paste 注入序列剥离、智能 Ctrl+C / Ctrl+V、鼠标事件上报与 CJK 宽字符选区。
  - title: 签名自更新
    details: 分离式 Ed25519 清单签名 + 逐资产 SHA256 校验，主源不可达自动切换 GitHub Pages 镜像，按安装渠道采用不同安全更新策略。
---

<LandingPage />
