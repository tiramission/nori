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

L ''
L '  PS C:\dev\nori> git status -sb'
L ('  ' + (C $dim '##') + ' ' + (C $green 'main...origin/main'))
L ('   ' + (C $amber 'M') + '  ' + (C $soft 'App.tsx'))
L ('   ' + (C $amber 'M') + '  ' + (C $soft 'src/Sidebar.tsx'))
L ('   ' + (C $amber 'M') + '  ' + (C $soft 'src/ui.tsx'))
L ''
L '  PS C:\dev\nori> cargo test --manifest-path ext/nori-native/Cargo.toml'
L ('      ' + (C $accent 'Compiling') + ' nori-native v0.4.3 (C:\dev\nori\ext\nori-native)')
L ('       ' + (C $green 'Finished') + ' `test` profile [unoptimized + debuginfo] target(s) in 3.42s')
L ('        ' + (C $muted 'Running') + ' unittests src\lib.rs (target\debug\deps\nori_native-3f7a2c1d.exe)')
L ''
L ('  ' + (C $soft 'running 108 tests'))
L ('  test vt::tests::wide_char_cells_stay_aligned ... ' + (C $green 'ok'))
L ('  test pty::tests::pipe_fallback_keeps_exit_code ... ' + (C $green 'ok'))
L ('  test surface::tests::renders_box_drawing_centerline ... ' + (C $green 'ok'))
L ('  test config::tests::recovers_corrupt_config ... ' + (C $green 'ok'))
L ('  test updater::tests::verifies_ed25519_manifest ... ' + (C $green 'ok'))
L ''
L ('  ' + (C $green 'test result: ok.') + ' 108 passed; 0 failed; 1 ignored; finished in 3.81s')
L ''
L '  PS C:\dev\nori> cargo clippy --manifest-path ext\nori-native\Cargo.toml --all-targets'
L ('      ' + (C $accent 'Checking') + ' nori-native v0.4.3')
L ('       ' + (C $green 'Finished') + ' `dev` profile [unoptimized + debuginfo] target(s) in 0.84s')
L ''
L '  PS C:\dev\nori> nsh check'
L ('  ' + (C $green '✓') + ' Checked nori-native (2.1s)')
L ('  ' + (C $green '✓') + ' No type errors in .')
