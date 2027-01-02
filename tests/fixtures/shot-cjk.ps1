$e = [char]27
function C([string]$rgb, [string]$text) { $e + '[38;2;' + $rgb + 'm' + $text + $e + '[0m' }
function L([string]$line) { Write-Output $line }

$accent = '56;189;248'
$amber = '250;204;21'
$soft = '203;213;225'
$muted = '148;163;184'
$dim = '100;116;139'

Set-Location C:\dev\nori
[Console]::Write($e + ']7;file://' + $env:COMPUTERNAME + '/C:/dev/nori' + $e + [char]92)
Write-Output ($e + '[2J' + $e + '[H')

L ''
L '  PS C:\dev\nori> Get-Content .\docs\IME.md -TotalCount 7'
L ('  ' + (C $accent '# 输入法与中文排版'))
L ''
L '  - 固定字符网格：中文、日文、韩文宽字符占两列，连续混排保持对齐。'
L ('  - 组合字符：cafe' + [char]0x301 + '、naive' + [char]0x308 + ' 不改变单元格宽度。')
L '  - 全角标点与 Emoji 由回退字体渲染：「你好」 · 🚀'
L '  - 数字与字母：0123456789 · ABC abc · v0.4.4'
L ''
L '  PS C:\dev\nori> Get-Content .\docs\ARCHITECTURE.md -TotalCount 3'
L '  # Nori 架构'
L '  界面层使用 TSX 声明布局，终端区域由 Rust 原生组件以 Direct2D 绘制。'
