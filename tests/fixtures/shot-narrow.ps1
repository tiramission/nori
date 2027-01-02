$e = [char]27
function C([string]$rgb, [string]$text) { $e + '[38;2;' + $rgb + 'm' + $text + $e + '[0m' }
function L([string]$line) { Write-Output $line }

$green = '74;222;128'
$amber = '250;204;21'
$soft = '203;213;225'
$dim = '100;116;139'

Set-Location C:\dev\nori
[Console]::Write($e + ']7;file://' + $env:COMPUTERNAME + '/C:/dev/nori' + $e + [char]92)
Write-Output ($e + '[2J' + $e + '[H')

L ''
L '  PS C:\dev\nori> git status -sb'
L ('  ' + (C $dim '##') + ' main...origin/main')
L ('   ' + (C $amber 'M') + '  ' + (C $soft 'App.tsx'))
L ('   ' + (C $amber 'M') + '  ' + (C $soft 'src/Sidebar.tsx'))
L ''
L '  PS C:\dev\nori> nsh check'
L ('  ' + (C $green '✓') + ' Checked nori-native (2.1s)')
L ('  ' + (C $green '✓') + ' No type errors in .')
L ''
L '  PS C:\dev\nori> Get-Content .\docs\shortcuts.md -TotalCount 2'
L '  # 快捷键速查'
L '  - Ctrl+Shift+B  切换工作区侧栏'
