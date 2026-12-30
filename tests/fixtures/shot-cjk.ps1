$e = [char]27
Write-Output ($e + '[2J' + $e + '[H')
Write-Output ($e + '[38;2;56;189;248m字体回退测试：Cascadia Mono / Consolas → 微软雅黑' + $e + '[0m')
Write-Output ($e + '[38;2;226;232;240mEnglish 与 中文混排：连续中英文混排不重叠 — 数字 0123456789 对齐' + $e + '[0m')
Write-Output ($e + '[38;2;232;121;249m组合字符 cafe' + [char]0x0301 + ' · CJK 宽度 2 · 光标精确跟随当前输入列' + $e + '[0m')
Write-Output ''
Write-Output '0123456789_OK'
