# Bring up a new, empty store bound to Windows loopback.
$ErrorActionPreference = 'Stop'
$envFile = Join-Path $env:TEMP 'wopro-staging.env'
if (!(Test-Path -LiteralPath $envFile)) {
    [IO.File]::WriteAllText($envFile, "STAGING_DB_PASSWORD=$([Guid]::NewGuid().ToString('N'))")
}
$compose = @('compose','-p','wopro-staging','--env-file',$envFile,'-f',(Join-Path $PSScriptRoot 'compose.yaml'))
docker @compose up -d --quiet-pull
if ($LASTEXITCODE) { throw 'Docker staging setup failed.' }
$dir = Join-Path $env:LOCALAPPDATA 'WoproStaging'
New-Item -ItemType Directory -Force $dir | Out-Null
$ca = Join-Path $dir 'staging-ca.crt'
for ($i=0; $i -lt 10; $i++) {
    docker @compose cp 'proxy:/data/caddy/pki/authorities/local/root.crt' $ca 2>$null
    if (!$LASTEXITCODE) { break }
    Start-Sleep -Seconds 2
}
if (!(Test-Path -LiteralPath $ca)) { throw 'The staging proxy did not create its local CA certificate.' }
Write-Output "Open https://127.0.0.1:8443 to finish WordPress setup. The staging CA is saved at $ca."
