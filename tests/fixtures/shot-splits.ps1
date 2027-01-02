param([int]$Pane = 1)
$e = [char]27
Set-Location C:\dev\nori
[Console]::Write($e + ']7;file://' + $env:COMPUTERNAME + '/C:/dev/nori' + $e + [char]92)
function L($s) { Write-Output $s }
Write-Output ($e + '[2J' + $e + '[H')
if ($Pane -eq 1) {
    L ($e + '[38;2;56;189;248m── BUILD · PowerShell ──────────' + $e + '[0m')
    1..8 | ForEach-Object {
        $ms = '0.' + $_ + 's'
        L ($e + '[38;2;226;232;240m  crate module_' + $_ + '   ' + $e + '[38;2;74;222;128m✓ ' + $ms + $e + '[0m')
    }
} elseif ($Pane -eq 2) {
    L ($e + '[38;2;250;204;21m── 服务日志 · nori.log ────────' + $e + '[0m')
    L ($e + '[38;2;74;222;128m10:21:01 INFO' + $e + '[38;2;203;213;225m  shell session ready' + $e + '[0m')
    L ($e + '[38;2;74;222;128m10:21:02 INFO' + $e + '[38;2;203;213;225m  cwd synced C:\dev' + $e + '[0m')
    L ($e + '[38;2;250;204;21m10:21:03 WARN' + $e + '[38;2;203;213;225m  clipboard 12ms' + $e + '[0m')
    L ($e + '[38;2;74;222;128m10:21:05 INFO' + $e + '[38;2;203;213;225m  D2D frame 16.4ms' + $e + '[0m')
    L ($e + '[38;2;74;222;128m10:21:06 INFO' + $e + '[38;2;203;213;225m  UTF-8 decode 0 err' + $e + '[0m')
} elseif ($Pane -eq 3) {
    L ($e + '[38;2;74;222;128m── docs 目录索引 ──────────────' + $e + '[0m')
    @('ARCHITECTURE.md', 'DECISIONS.md', 'screenshots/') | ForEach-Object {
        L ($e + '[38;2;56;189;248m  ▸ ' + $_ + $e + '[0m')
    }
    L ''
    L ($e + '[38;2;232;121;249m── 快捷键速查 ─────────────────' + $e + '[0m')
    L ($e + '[38;2;226;232;240m  Ctrl+Shift+T  新标签' + $e + '[0m')
    L ($e + '[38;2;226;232;240m  Ctrl+Shift+D  分屏' + $e + '[0m')
} else {
    L ($e + '[38;2;56;189;248m── 性能监控 · Throughput ──────' + $e + '[0m')
    foreach ($p in @(92, 78, 64, 85)) {
        $bar = ('█' * [int]($p / 8)).PadRight(12, '░')
        L ($e + '[38;2;74;222;128m  ' + $bar + $e + '[38;2;226;232;240m ' + $p + '%' + $e + '[0m')
    }
    L ''
    L ($e + '[38;2;148;163;184m  60 FPS 帧合并 · 背压保护' + $e + '[0m')
}
