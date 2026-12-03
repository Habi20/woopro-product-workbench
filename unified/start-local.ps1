$ErrorActionPreference = 'Stop'
$env:WOPRO_PROJECT_ROOT = Split-Path $PSScriptRoot
if (!$env:WOPRO_DATA_DIR) { $env:WOPRO_DATA_DIR = Join-Path $env:LOCALAPPDATA 'WoproUnified' }
$config = Join-Path $env:WOPRO_DATA_DIR 'settings.env'
if (Test-Path -LiteralPath $config) { $env:WOPRO_CONFIG_FILE = $config }
node (Join-Path $PSScriptRoot 'dist/server/index.js')
if ($LASTEXITCODE) { throw "Workbench exited with code $LASTEXITCODE" }
