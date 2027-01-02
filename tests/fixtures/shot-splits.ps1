param([int]$Pane = 1)

$e = [char]27
function C([string]$rgb, [string]$text) { $e + '[38;2;' + $rgb + 'm' + $text + $e + '[0m' }
function L([string]$line) { Write-Output $line }

$accent = '56;189;248'
$green = '74;222;128'
$amber = '250;204;21'
$soft = '203;213;225'
$muted = '148;163;184'
$dim = '100;116;139'

function Enter-Pane([string]$path) {
  Set-Location $path
  $url = $path -replace '\\', '/'
  [Console]::Write($e + ']7;file://' + $env:COMPUTERNAME + '/' + $url + $e + [char]92)
  Write-Output ($e + '[2J' + $e + '[H')
}

switch ($Pane) {
  1 {
    Enter-Pane 'C:\dev\nori'
    L ''
    L '  PS C:\dev\nori> cargo test'
    L ('       ' + (C $accent 'Compiling') + ' nori-native v0.4.3')
    L ('        ' + (C $green 'Finished') + ' test profile [unoptimized] in 3.4s')
    L ('         ' + (C $muted 'Running') + ' unittests src\lib.rs')
    L ('  ' + (C $green 'test result: ok.') + ' 108 passed; 0 failed')
  }
  2 {
    Enter-Pane 'C:\dev\nori\ext\nori-native'
    L ''
    L '  PS C:\dev\nori\ext\nori-native> cargo fmt --check'
    L ('  ' + (C $green '✓') + ' formatting clean')
    L ''
    L '  PS C:\dev\nori\ext\nori-native> cargo clippy --all-targets'
    L ('      ' + (C $accent 'Checking') + ' nori-native v0.4.3')
    L ('       ' + (C $green 'Finished') + ' dev profile in 1.8s')
  }
  3 {
    Enter-Pane 'C:\dev\nori\docs'
    L ''
    L '  PS C:\dev\nori\docs> gc CHANGELOG.md -TotalCount 5'
    L ('  ' + (C $accent '# Changelog'))
    L ''
    L ('  ' + (C $accent '## [0.4.3]') + ' — 2027-01-02')
    L '  - PowerShell 提示符集成脚本修复'
    L '  - 退出码、多行输入与 Restricted 策略兼容'
  }
  4 {
    Enter-Pane 'C:\dev\nori\website'
    L ''
    L '  PS C:\dev\nori\website> npm run build'
    L ('  ' + (C $muted '> vitepress build'))
    L ''
    L ('  ' + (C $green '✓') + ' building client + server bundles...')
    L ('  ' + (C $green '✓') + ' rendering pages...')
    L '  build complete in 3.65s'
  }
  5 {
    Enter-Pane 'C:\dev\nori\src'
    L ''
    L '  PS C:\dev\nori\src> Get-ChildItem *.tsx | Select-Object -First 4 -ExpandProperty Name'
    L ('  ' + (C $soft 'App.tsx'))
    L ('  ' + (C $soft 'Sidebar.tsx'))
    L ('  ' + (C $soft 'SettingsView.tsx'))
    L ('  ' + (C $soft 'PaneView.tsx'))
  }
  6 {
    Enter-Pane 'C:\dev\nori\tests'
    L ''
    L '  PS C:\dev\nori\tests> Get-ChildItem fixtures -Name'
    L ('  ' + (C $soft 'nori-tui-demo.ps1'))
    L ('  ' + (C $soft 'shot-cjk.ps1'))
    L ('  ' + (C $soft 'shot-hero.ps1'))
    L ('  ' + (C $soft 'shot-splits.ps1'))
    L ('  ' + (C $dim '...'))
  }
}
