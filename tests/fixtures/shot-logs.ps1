$e = [char]27
function C([string]$rgb, [string]$text) { $e + '[38;2;' + $rgb + 'm' + $text + $e + '[0m' }
function L([string]$line) { Write-Output $line }

$accent = '56;189;248'
$green = '74;222;128'
$amber = '250;204;21'
$soft = '203;213;225'
$muted = '148;163;184'
$dim = '100;116;139'

Set-Location C:\dev\nori
[Console]::Write($e + ']7;file://' + $env:COMPUTERNAME + '/C:/dev/nori' + $e + [char]92)
Write-Output ($e + '[2J' + $e + '[H')

function LogLine([string]$time, [string]$level, [string]$service, [string]$message) {
  $lv = if ($level -eq 'WARN') { C $amber $level } else { C $green $level }
  L ('  ' + (C $dim $time) + '  ' + $lv + '  ' + (C $accent $service.PadRight(8)) + '  ' + (C $soft $message))
}

L ''
LogLine '2027-01-02 09:42:01' 'INFO' 'gateway' 'listening on 127.0.0.1:8080'
LogLine '2027-01-02 09:42:01' 'INFO' 'gateway' 'loaded 3 routes from config'
LogLine '2027-01-02 09:42:03' 'INFO' 'auth'    'session cache warmed (128 entries)'
LogLine '2027-01-02 09:42:06' 'INFO' 'build'   'worker-2 picked job #4821'
LogLine '2027-01-02 09:42:09' 'WARN' 'build'   'worker-2 queue wait 210 ms, retrying'
LogLine '2027-01-02 09:42:11' 'INFO' 'build'   'worker-1 completed job #4818 in 2.4 s'
LogLine '2027-01-02 09:42:14' 'INFO' 'watcher' 'file change: src/ui.tsx'
LogLine '2027-01-02 09:42:15' 'INFO' 'build'   'worker-3 picked job #4822'
LogLine '2027-01-02 09:42:18' 'INFO' 'preview' 'rebuild finished in 1.2 s'
LogLine '2027-01-02 09:42:21' 'WARN' 'gateway' 'upstream timeout, retry 1/2'
LogLine '2027-01-02 09:42:22' 'INFO' 'gateway' 'upstream recovered in 840 ms'
LogLine '2027-01-02 09:42:25' 'INFO' 'auth'    'token refreshed for workspace'
LogLine '2027-01-02 09:42:28' 'INFO' 'build'   'worker-1 picked job #4823'
LogLine '2027-01-02 09:42:31' 'INFO' 'build'   'worker-3 completed job #4822 in 2.1 s'
LogLine '2027-01-02 09:42:34' 'WARN' 'watcher' 'slow scan: node_modules skipped after 1.8 s'
LogLine '2027-01-02 09:42:36' 'INFO' 'watcher' 'watching 42 paths'
LogLine '2027-01-02 09:42:40' 'WARN' 'gateway' 'retry budget low (2 remaining)'
LogLine '2027-01-02 09:42:42' 'INFO' 'preview' 'hot update applied'
LogLine '2027-01-02 09:42:45' 'INFO' 'build'   'worker-2 completed job #4821 in 3.0 s'
LogLine '2027-01-02 09:42:48' 'WARN' 'auth'    'refresh latency 620 ms'
LogLine '2027-01-02 09:42:50' 'INFO' 'auth'    'session cache hit rate 98.4%'
LogLine '2027-01-02 09:42:53' 'WARN' 'build'   'worker-3 queue wait 480 ms, retrying'
LogLine '2027-01-02 09:42:55' 'INFO' 'build'   'all workers idle'
LogLine '2027-01-02 09:42:58' 'INFO' 'gateway' 'health check ok'
