---
layout: home
title: Nori — Native Windows Terminal
titleTemplate: 'Nori — Native Windows Terminal Built with NSH, Rust & TSX'
description: Nori is a fast, open-source native Windows terminal emulator built on NSH 0.12 (Win32 + Direct2D/DirectWrite), TypeScript TSX and a Rust ConPTY core. Portable, tabs & splits, multi-line paste protection and signed self-updates.

hero:
  name: Nori
  text: Native Windows terminal. Built like a real product.
  tagline: NSH 0.12 native Win32 + Direct2D/DirectWrite rendering, TSX shell UI and a Rust ConPTY core — portable mode, split panes, Chinese-friendly encoding, and Ed25519-signed self-updates.
  image:
    src: /logo.svg
    alt: Nori logo
  actions:
    - theme: brand
      text: Download for Windows
      link: https://github.com/tiramission/myterm-nsh/releases/latest/download/Nori-setup.exe
    - theme: alt
      text: Portable (.zip)
      link: https://github.com/tiramission/myterm-nsh/releases/latest/download/Nori-portable.zip
    - theme: alt
      text: Documentation
      link: /guide/getting-started.html

features:
  - title: Native Direct2D Rendering
    details: Rust nshm native view paints cells, backgrounds and the cursor straight through Direct2D/DirectWrite with 60fps batched dirty snapshots. No browser web view wrapper.
  - title: ConPTY & Chinese Encoding
    details: Real ConPTY UTF-8 streams on Windows, automatic fallback on broken condrv kernels, and auto / UTF-8 / GBK encoding modes for legacy cmd and CJK workflows.
  - title: Tabs, Splits & Workspaces
    details: Multi-tab workflows, horizontal and vertical split trees with draggable ratios, session restore, command palette and scrollback search.
  - title: Portable & Private
    details: Drop portable.flag next to Nori.exe and all state stays in the sibling data folder. Zero telemetry, zero crash uploads, MIT open source.
  - title: Clipboard Safety & Smart Keys
    details: Multi-line paste confirmation, bracketed-paste injection stripping, smart Ctrl+C / Ctrl+V, mouse reporting and CJK-wide-cell selection.
  - title: Signed Self-Update
    details: Detached Ed25519 manifest signatures plus SHA256 per asset, automatic GitHub Pages mirror fallback, and safe per-channel update strategies.
---

<LandingPage />
