param(
    [switch]$Desktop,
    [ValidateSet(8448, 8443)]
    [int]$Port = 8448
)

$ErrorActionPreference = 'Stop'
if ($Port -eq 8443) {
    $env:WOPRO_DATA_DIR = Join-Path $env:LOCALAPPDATA 'WoproStagingDocker'
    $env:NODE_EXTRA_CA_CERTS = Join-Path $env:LOCALAPPDATA 'WoproStaging/staging-ca.crt'
} else {
    $env:WOPRO_DATA_DIR = Join-Path $env:LOCALAPPDATA 'WoproStaging'
    $env:NODE_EXTRA_CA_CERTS = Join-Path $env:TEMP 'wopro-wp-local/local-ca.pem'
}

if (!(Test-Path -LiteralPath (Join-Path $env:WOPRO_DATA_DIR 'settings.env'))) {
    throw "The settings.env file for staging port $Port is missing from $env:WOPRO_DATA_DIR. See staging/README.md."
}
if (!(Test-Path -LiteralPath $env:NODE_EXTRA_CA_CERTS)) {
    throw "The CA certificate for staging port $Port is missing at $env:NODE_EXTRA_CA_CERTS. See staging/README.md."
}

if ($Desktop) {
    $env:DESTINATION_ADMIN_URL = 'https://menswearwarehouse.com.au/wp-admin/post-new.php?post_type=product'
    $env:ASSISTED_ENTRY_ENABLED = 'true'
    Push-Location -LiteralPath $PSScriptRoot
    try {
        npm run desktop
        if ($LASTEXITCODE) { throw "Workbench desktop exited with code $LASTEXITCODE" }
    } finally {
        Pop-Location
    }
} else {
    & (Join-Path $PSScriptRoot 'start-local.ps1')
}
