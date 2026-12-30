$OutputEncoding = [System.Text.UTF8Encoding]::new($false)
[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)
[Console]::InputEncoding = [System.Text.UTF8Encoding]::new($false)
$e = [char]27
$script:sel = 0
$items = @(
  "src/engine.rs             ConPTY reader & screen state machine",
  "src/vt.rs                 VT500 / xterm escape parser",
  "src/surface.rs            Direct2D / DirectWrite frame builder",
  "src/updater.rs            Ed25519 + SHA256 self-update engine",
  "src/split_tree.rs         Binary split layout & focus navigation"
)

function Write-Row([string]$text, [string]$style, [int]$w) {
  [Console]::Out.Write($style + $text.PadRight($w) + "$e[0m`r`n")
}

function Render-Tui {
  $w = 108
  [Console]::Out.Write("$e[H")
  Write-Row ("  NORI FULL-SCREEN TUI INSPECTOR").PadRight($w - 2) "$e[48;2;13;24;48m$e[38;2;56;189;248m" $w
  Write-Row ("  Alternate screen (?1049h) active · UTF-8 CJK · 24-bit truecolor · keyboard loop").PadRight($w - 2) "$e[48;2;15;23;42m$e[38;2;148;163;184m" $w
  [Console]::Out.Write("$e[48;2;17;25;45m" + (" " * $w) + "`r`n$e[0m")
  for ($i = 0; $i -lt $items.Count; $i++) {
    $style = if ($i -eq $script:sel) { "$e[48;2;14;116;144m$e[38;2;255;255;255m" } else { "$e[48;2;17;25;45m$e[38;2;226;232;240m" }
    $prefix = if ($i -eq $script:sel) { "  > " } else { "    " }
    Write-Row ($prefix + $items[$i]).PadRight($w - 2) $style $w
  }
  Write-Row ("  SEL_IDX:" + $script:sel).PadRight($w - 2) "$e[48;2;15;23;42m$e[38;2;52;211;153m" $w
  [Console]::Out.Write("$e[48;2;17;25;45m  " + "$e[41m    $e[42m    $e[43m    $e[44m    $e[45m    $e[46m$e[48;2;17;25;45m" + (" " * 74) + "`r`n")
  Write-Row ("  j/k move selection  ·  q quit & restore main screen  ·  ALT_READY_7F3A").PadRight($w - 2) "$e[48;2;30;41;59m$e[38;2;203;213;225m" $w
  [Console]::Out.Flush()
}

try {
  [Console]::Out.Write("$e[?1049h$e[?25l$e[2J")
  [Console]::Out.Flush()
  Render-Tui
  $sw = [System.Diagnostics.Stopwatch]::StartNew()
  while ($sw.Elapsed.TotalSeconds -lt 90) {
    $ch = [Console]::In.Read()
    if ($ch -lt 0) { break }
    if ($ch -eq 106 -or $ch -eq 74) { $script:sel = ($script:sel + 1) % $items.Count; Render-Tui }
    elseif ($ch -eq 107 -or $ch -eq 75) { $script:sel = ($script:sel + $items.Count - 1) % $items.Count; Render-Tui }
    elseif ($ch -eq 113 -or $ch -eq 81 -or $ch -eq 3) { break }
  }
} finally {
  [Console]::Out.Write("$e[0m$e[?25h$e[?1049l")
  [Console]::Out.Flush()
}
[Console]::Out.Write("ALT_RESTORED_MAIN_SCREEN_VISIBLE — 主屏幕已恢复`r`n")
[Console]::Out.Flush()
Start-Sleep -Seconds 6