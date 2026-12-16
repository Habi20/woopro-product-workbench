$ErrorActionPreference = 'Stop'
$stage = Join-Path $env:TEMP 'wopro-wp-local'
$db = 'C:\wamp64\bin\mariadb\mariadb11.5.2\bin\mariadbd.exe'
$ini = Join-Path $stage 'database-restored\my.ini'
if (!(Test-Path -LiteralPath $ini)) {
    $ini = Join-Path $stage 'database\my.ini'
}
$wp = Join-Path $stage 'wordpress'
$proxy = Join-Path $PSScriptRoot 'unified\staging\tls-proxy.mjs'
$key = Join-Path $stage 'local-key.pem'
$cert = Join-Path $stage 'local-ca.pem'
$node = (Get-Command node -ErrorAction Stop).Source

foreach ($path in $ini, (Join-Path $wp 'wp-config.php'), $proxy, $key, $cert) {
    if (!(Test-Path -LiteralPath $path -PathType Leaf)) { throw "Missing staging file: $path" }
}

$proxyListener = @(Get-NetTCPConnection -LocalPort 8448 -State Listen -ErrorAction SilentlyContinue)
$certificate = [Security.Cryptography.X509Certificates.X509Certificate2]::new($cert)
if ($certificate.NotAfter -le (Get-Date)) {
    foreach ($listener in $proxyListener) {
        $process = Get-CimInstance Win32_Process -Filter "ProcessId=$($listener.OwningProcess)"
        if ($listener.LocalAddress -ne '127.0.0.1' -or $process.Name -ne 'node.exe' -or
            $process.CommandLine -notlike '*staging\tls-proxy.mjs*' -or
            $process.CommandLine -notlike "*$cert*") {
            throw 'Port 8448 belongs to an unexpected process.'
        }
    }
    $openssl = Get-Command openssl -ErrorAction SilentlyContinue | Select-Object -First 1 -ExpandProperty Source
    if (!$openssl) { $openssl = 'C:\Program Files\Git\usr\bin\openssl.exe' }
    $config = New-TemporaryFile
    $replacement = "$cert.renewed-$([guid]::NewGuid())"
    try {
        Set-Content -LiteralPath $config.FullName -Value @('[req]','distinguished_name=dn','prompt=no','[dn]','CN=127.0.0.1')
        & $openssl req -config $config.FullName -new -x509 -key $key -out $replacement -days 365 `
            -addext 'subjectAltName=IP:127.0.0.1' -addext 'basicConstraints=critical,CA:TRUE'
        if ($LASTEXITCODE) { throw 'Could not renew the staging HTTPS certificate.' }
        [IO.File]::Replace($replacement,$cert,"$cert.expired-$(Get-Date -Format yyyyMMdd-HHmmss)")
    } finally {
        Remove-Item -LiteralPath $config.FullName,$replacement -ErrorAction SilentlyContinue
    }
    foreach ($listener in $proxyListener) {
        Stop-Process -Id $listener.OwningProcess
        Wait-Process -Id $listener.OwningProcess -Timeout 10 -ErrorAction SilentlyContinue
    }
    Write-Host 'Renewed the 8448 staging certificate.'
}

if (!(Get-NetTCPConnection -LocalPort 33471 -State Listen -ErrorAction SilentlyContinue)) {
    Start-Process $db -ArgumentList ('--defaults-file="{0}" --bind-address=127.0.0.1' -f $ini) -WindowStyle Hidden
}
if (!(Get-NetTCPConnection -LocalPort 8480 -State Listen -ErrorAction SilentlyContinue)) {
    Start-Process (Get-Command php).Source -ArgumentList ('-S 127.0.0.1:8480 -t "{0}"' -f $wp) -WindowStyle Hidden
}
if (!(Get-NetTCPConnection -LocalPort 8448 -State Listen -ErrorAction SilentlyContinue)) {
    Start-Process $node -ArgumentList ('"{0}" "{1}" "{2}"' -f $proxy,$key,$cert) -WindowStyle Hidden
}

$env:NODE_EXTRA_CA_CERTS = $cert
& $node --input-type=module -e @'
let reason;
for (let attempt = 0; attempt < 12; attempt++) {
  try {
    const response = await fetch('https://127.0.0.1:8448/wp-json/', {redirect:'error', signal:AbortSignal.timeout(1500)});
    if (!response.ok) throw Error('HTTP ' + response.status);
    const data = await response.json();
    if (!data.namespaces?.includes('wc/v3')) throw Error('WooCommerce REST API unavailable');
    console.log('WordPress and WooCommerce are ready on port 8448.');
    process.exit(0);
  } catch (error) {
    reason = error.cause?.code ?? error.message;
    await new Promise(resolve => setTimeout(resolve, 500));
  }
}
console.error('Staging port 8448 is not ready: ' + reason);
process.exit(1);
'@
if ($LASTEXITCODE) { throw 'The staging stack did not pass its HTTPS readiness check.' }

if (Get-NetTCPConnection -LocalPort 4173 -State Listen -ErrorAction SilentlyContinue) {
    Write-Host 'Port 4173 is already in use. Close the running Workbench and rerun this command if you need a fresh Desktop session.'
    return
}
& (Join-Path $PSScriptRoot 'unified\start-staging.ps1') -Port 8448 -Desktop
