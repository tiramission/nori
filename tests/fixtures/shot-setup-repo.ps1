$dir = 'C:\dev\nori-demo-repo'
if (Test-Path $dir) { Remove-Item $dir -Recurse -Force }
New-Item -ItemType Directory -Force $dir | Out-Null
git -C $dir init -q -b main 2>$null
git -C $dir config user.email 'demo@nori.local'
git -C $dir config user.name 'NoriDemo'
Set-Content -Encoding UTF8 -Path "$dir\README.md" -Value '# Nori workspace demo'
Set-Content -Encoding UTF8 -Path "$dir\main.rs" -Value 'fn main() {}'
git -C $dir add . 2>$null
git -C $dir -c commit.gpgsign=false commit -qm 'chore: initial workspace scaffold' 2>$null
Set-Content -Encoding UTF8 -Path "$dir\main.rs" -Value 'fn main() { println!("hi"); }'
Set-Content -Encoding UTF8 -Path "$dir\surface.rs" -Value '// direct2d canvas'
git -C $dir add surface.rs 2>$null
Write-Output ('REPO_PREP_' + 'OK_42')
