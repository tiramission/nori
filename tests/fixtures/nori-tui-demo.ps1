$OutputEncoding = [System.Text.UTF8Encoding]::new($false)
[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)
[Console]::InputEncoding = [System.Text.UTF8Encoding]::new($false)

$e = [char]27
$rule = '─' * 108
$border = '51;65;85'
$accent = '56;189;248'
$green = '74;222;128'
$text = '226;232;240'
$soft = '203;213;225'
$muted = '148;163;184'
$dim = '100;116;139'
$bgSel = '18;53;77'

function C([string]$rgb, [string]$t) { $e + '[38;2;' + $rgb + 'm' + $t + $e + '[0m' }

$items = @(
  @{ name = 'src/engine.rs';     desc = 'ConPTY reader & screen state machine'; meta = '286 行 · 最近修改 2027-01-02 · 2 处未暂存更改' },
  @{ name = 'src/vt.rs';         desc = 'VT500 / xterm escape sequence parser'; meta = '540 行 · 最近修改 2027-01-02 · 无未暂存更改' },
  @{ name = 'src/surface.rs';    desc = 'Direct2D / DirectWrite frame builder'; meta = '412 行 · 最近修改 2027-01-02 · 2 处未暂存更改' },
  @{ name = 'src/updater.rs';    desc = 'Ed25519 + SHA256 self-update engine'; meta = '318 行 · 最近修改 2027-01-01 · 无未暂存更改' },
  @{ name = 'src/split_tree.rs'; desc = 'Binary split layout & focus navigation'; meta = '264 行 · 最近修改 2026-12-31 · 无未暂存更改' }
)

$script:sel = 0

function Draw {
  $it = $items[$script:sel]
  $o = [System.Text.StringBuilder]::new()
  [void]$o.Append($e + '[2J')
  [void]$o.Append($e + '[2;1H' + (C $border $rule) + "`r`n")
  [void]$o.Append('  ' + (C $accent 'Nori') + (C $dim '  ·  ') + (C $text '文件浏览') + "`r`n")
  $indicator = ($script:sel + 1).ToString() + ' / ' + $items.Count
  $cwd = 'C:\dev\nori\ext\nori-native'
  $spaces = 108 - 2 - $cwd.Length - $indicator.Length
  [void]$o.Append('  ' + (C $muted $cwd) + (' ' * $spaces) + (C $soft $indicator) + "`r`n")
  [void]$o.Append((C $border $rule) + "`r`n")
  [void]$o.Append("`r`n")
  for ($i = 0; $i -lt $items.Count; $i++) {
    $row = $items[$i]
    $name = $row.name.PadRight(26)
    if ($i -eq $script:sel) {
      $plain = '  › ' + $name + $row.desc
      $pad = [Math]::Max(0, 108 - $plain.Length)
      $line = $e + '[48;2;' + $bgSel + 'm' +
        $e + '[38;2;' + $accent + 'm' + '  › ' +
        $e + '[38;2;' + $text + 'm' + $name +
        $e + '[38;2;' + $soft + 'm' + $row.desc +
        (' ' * $pad) + $e + '[0m'
      [void]$o.Append($line + "`r`n")
    } else {
      [void]$o.Append('    ' + (C $muted $name) + (C $soft $row.desc) + "`r`n")
    }
  }
  [void]$o.Append("`r`n")
  [void]$o.Append('  ' + (C $dim '选中文件') + "`r`n")
  [void]$o.Append('  ' + (C $accent $it.name) + (C $dim '  ·  ') + (C $soft $it.desc) + "`r`n")
  [void]$o.Append('  ' + (C $muted $it.meta) + "`r`n")
  [void]$o.Append($e + '[34;1H' + (C $border $rule) + "`r`n")
  [void]$o.Append('  ' + (C $green 'j / k') + (C $muted ' 选择   ') + (C $green 'Enter') + (C $muted ' 打开   ') + (C $green 'q') + (C $muted ' 退出并恢复主屏幕'))
  [Console]::Out.Write($o.ToString())
  [Console]::Out.Flush()
}

try {
  [Console]::Out.Write($e + '[?1049h' + $e + '[?25l')
  [Console]::Out.Flush()
  Draw
  $sw = [System.Diagnostics.Stopwatch]::StartNew()
  while ($sw.Elapsed.TotalSeconds -lt 90) {
    $ch = [Console]::In.Read()
    if ($ch -lt 0) { break }
    if ($ch -eq 106 -or $ch -eq 74) {
      if ($script:sel -lt $items.Count - 1) { $script:sel++ }
      Draw
    } elseif ($ch -eq 107 -or $ch -eq 75) {
      if ($script:sel -gt 0) { $script:sel-- }
      Draw
    } elseif ($ch -eq 113 -or $ch -eq 81 -or $ch -eq 3) {
      break
    }
  }
} finally {
  [Console]::Out.Write($e + '[0m' + $e + '[?25h' + $e + '[?1049l')
  [Console]::Out.Flush()
}
[Console]::Out.Write('主屏幕已恢复 · 退出码 0' + "`r`n")
[Console]::Out.Flush()
Start-Sleep -Seconds 6
