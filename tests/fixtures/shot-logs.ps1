$e = [char]27
Write-Output ($e + '[2J' + $e + '[H')
1..80 | ForEach-Object {
    $ts = ('2026-12-31 10:' + (10 + $_ % 45).ToString('00') + ':' + ($_ % 60).ToString('00'))
    if ($_ % 7 -eq 0) {
        Write-Output ($e + '[38;2;148;163;184m' + $ts + '  ' + $e + '[38;2;250;204;21mWARN' + $e + '[38;2;226;232;240m   build-agent-' + ($_ % 4) + ' retry queue depth=' + ($_ * 3) + 'ms  中文告警' + $e + '[0m')
    } else {
        Write-Output ($e + '[38;2;148;163;184m' + $ts + '  ' + $e + '[38;2;74;222;128mINFO' + $e + '[38;2;203;213;225m   pipeline step ' + $_ + ' completed in ' + (12 + $_ % 80) + ' ms' + $e + '[0m')
    }
}
Write-Output ('LOG_' + 'COMPLETE_88')
