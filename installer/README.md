# 安装器资源

本目录存放 Nori 的 Inno Setup 安装器使用的语言文件。

- `ChineseSimplified.isl`：来自 Inno Setup 官方源码仓库
  `jrsoftware/issrc` 的 `Files/Languages/ChineseSimplified.isl`（简体中文，Inno Setup 6.5.0+）。
  该翻译随 Inno Setup 以同许可证分发；`scripts/build-windows.ps1` 在生成
  `Nori-<version>-setup.iss` 时将其作为第一语言（`chinesesimplified`）引用，
  英文（`compiler:Default.isl`）保留为第二语言。

安装器在中文 Windows 上自动使用中文界面，其他系统语言会显示语言选择对话框。
