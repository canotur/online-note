$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
$Target = Join-Path $Root "etherpad"
if (Test-Path (Join-Path $Target ".git")) { Write-Host "Etherpad repository already exists: $Target"; exit 0 }
git clone --branch v3.3.3 --depth 1 https://github.com/ether/etherpad.git $Target
Write-Host "Etherpad v3.3.3 checked out at: $Target"
