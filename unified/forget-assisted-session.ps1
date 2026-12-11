$ErrorActionPreference = 'Stop'
if (!$env:WOPRO_DATA_DIR) { throw 'Set WOPRO_DATA_DIR to the destination folder first.' }
$destination = (Resolve-Path -LiteralPath $env:WOPRO_DATA_DIR).ProviderPath
$folder = Join-Path $destination 'assisted-browser-profile'
if (!(Test-Path -LiteralPath $folder)) { Write-Output 'This destination has no assisted session.'; return }
$profileRoot = Get-Item -LiteralPath $folder
if (!$profileRoot.PSIsContainer -or ($profileRoot.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
    throw 'The browser profile directory is invalid.'
}
$prefix = $profileRoot.FullName.TrimEnd('\') + '\'
foreach ($session in Get-ChildItem -LiteralPath $profileRoot.FullName -Directory) {
    if ($session.Name -notmatch '^session-[a-f0-9]{24}$') { continue }
    if (!$session.FullName.StartsWith($prefix, [StringComparison]::OrdinalIgnoreCase) -or
        ($session.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
        throw 'The browser session path is invalid.'
    }
    Remove-Item -LiteralPath $session.FullName -Recurse -Force
}
$marker = Join-Path $profileRoot.FullName '.assisted-destination'
if (Test-Path -LiteralPath $marker) {
    if ((Get-Item -LiteralPath $marker -Force).Attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'The destination marker is invalid.' }
    Remove-Item -LiteralPath $marker -Force
}
Write-Output 'The assisted WordPress session and its destination lock were forgotten.'
