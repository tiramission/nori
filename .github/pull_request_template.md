## 概述

<!-- 用一两句话说明这个 PR 做了什么、为什么需要它。 -->

## 关联 Issue

<!-- 每个被关闭的 issue 写一行 Closes #N；未关闭的关联写 Refs #N。 -->

Closes #

## 改动内容

-

## 验证

<!-- 勾选并补充实际执行的命令/结果；未执行的项说明原因。 -->

- [ ] `cargo fmt --manifest-path ext/nori-native/Cargo.toml --all -- --check`
- [ ] `cargo clippy --manifest-path ext/nori-native/Cargo.toml --all-targets -- -D warnings`
- [ ] `cargo test --manifest-path ext/nori-native/Cargo.toml`
- [ ] `nsh check`
- [ ] `nsh build`
- [ ] `nsh test App.test.tsx --headless --reporter default`
- [ ] 涉及界面/截图时：`nsh test NativeShot.test.tsx --target windows --headless --reporter default` 并同步官网截图与 `og-image.png`
- [ ] 涉及官网时：`npm run build`（`website/`）与 `node scripts/check-links.mjs`
- [ ] 涉及打包/发布时：本地三包构建、`scripts/verify-local-packages.ps1`、更新 E2E 或线上验收
- [ ] 已同步中英文文档（`*.md` / `*.en.md`）、`CHANGELOG.md` / `CHANGELOG.en.md` 与必要 ADR
- [ ] 未包含 token、证书私钥、本机绝对路径或其他敏感信息

## 风险与回滚

<!-- 是否有兼容性、迁移、性能或已知限制？如何回滚？ -->
