param(
  [string]$RepositoryPath = (Split-Path -Parent $PSScriptRoot),
  [string]$BackupDirectory = (Join-Path $env:USERPROFILE 'Documents\ChatGPT\健身管理系统\backups'),
  [string]$PostgresBin = (Join-Path $env:USERPROFILE 'tools\pg18\pgsql\bin')
)

$ErrorActionPreference = 'Stop'
$dump = Join-Path $PostgresBin 'pg_dump.exe'
$restore = Join-Path $PostgresBin 'pg_restore.exe'
$envFile = Join-Path $RepositoryPath '.vercel\.env.production.local'
$partial = $null
$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'

try {
  if (!(Test-Path -LiteralPath $dump) -or !(Test-Path -LiteralPath $restore)) {
    throw 'PostgreSQL 18 backup tools are missing.'
  }
  if (!(Test-Path -LiteralPath $envFile)) {
    throw 'Vercel production environment file is missing.'
  }

  $line = Get-Content -LiteralPath $envFile | Where-Object { $_ -match '^DATABASE_URL=' } | Select-Object -First 1
  if (!$line) { throw 'DATABASE_URL is missing.' }
  $address = ($line -replace '^DATABASE_URL=', '').Trim('"')
  $uri = [uri]$address
  $userInfo = $uri.UserInfo.Split(':', 2)
  if ($userInfo.Count -ne 2 -or !$uri.Host -or !$uri.AbsolutePath) {
    throw 'DATABASE_URL is invalid.'
  }

  New-Item -ItemType Directory -Path $BackupDirectory -Force | Out-Null
  $name = "fitplan-neon-$stamp.dump"
  $target = Join-Path $BackupDirectory $name
  $partial = "$target.partial"

  # PostgreSQL tools receive the password through their environment, not their command line.
  $env:PGHOST = $uri.Host -replace '-pooler$', ''
  $env:PGPORT = if ($uri.Port -gt 0) { [string]$uri.Port } else { '5432' }
  $env:PGUSER = [uri]::UnescapeDataString($userInfo[0])
  $env:PGPASSWORD = [uri]::UnescapeDataString($userInfo[1])
  $env:PGDATABASE = $uri.AbsolutePath.TrimStart('/')
  $env:PGSSLMODE = 'require'

  & $dump --format=custom --no-owner --no-acl --file=$partial
  if ($LASTEXITCODE -ne 0) { throw 'pg_dump failed.' }
  if ((Get-Item -LiteralPath $partial).Length -lt 1000) { throw 'Backup archive is unexpectedly small.' }
  & $restore --list $partial | Out-Null
  if ($LASTEXITCODE -ne 0) { throw 'pg_restore could not read the archive.' }

  Move-Item -LiteralPath $partial -Destination $target
  $partial = $null
  $hash = (Get-FileHash -LiteralPath $target -Algorithm SHA256).Hash
  Set-Content -LiteralPath "$target.sha256" -Value "$hash  $name" -Encoding ascii
  "$(Get-Date -Format o) OK $name $hash" | Add-Content -LiteralPath (Join-Path $BackupDirectory 'backup-history.log')

  # Keep the most recent 30 scheduled copies. Earlier manual backups are untouched.
  $old = Get-ChildItem -LiteralPath $BackupDirectory -File -Filter 'fitplan-neon-*.dump' |
    Where-Object { $_.Name -match '^fitplan-neon-\d{8}-\d{6}\.dump$' } |
    Sort-Object Name -Descending | Select-Object -Skip 30
  foreach ($file in $old) {
    Remove-Item -LiteralPath $file.FullName
    $checksum = "$($file.FullName).sha256"
    if (Test-Path -LiteralPath $checksum) { Remove-Item -LiteralPath $checksum }
  }

  Write-Output "Backup verified: $name"
} catch {
  if ($partial -and (Test-Path -LiteralPath $partial)) { Remove-Item -LiteralPath $partial }
  if (Test-Path -LiteralPath $BackupDirectory) {
    "$(Get-Date -Format o) ERROR $($_.Exception.Message)" | Add-Content -LiteralPath (Join-Path $BackupDirectory 'backup-history.log')
  }
  Write-Error $_
  exit 1
} finally {
  Remove-Item Env:PGPASSWORD, Env:PGHOST, Env:PGPORT, Env:PGUSER, Env:PGDATABASE, Env:PGSSLMODE -ErrorAction SilentlyContinue
}
