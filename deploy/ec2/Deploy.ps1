param(
  [string]$Key = "$HOME\Downloads\play-ledger-001.pem",
  [string]$Target = "ubuntu@ec2-15-252-184-33.ap-south-1.compute.amazonaws.com",
  [string]$EnvFile
)
$ErrorActionPreference = 'Stop'
$Key = (Resolve-Path -LiteralPath $Key).Path
$revision = (Get-Content -Raw -LiteralPath "$PSScriptRoot\revision.txt").Trim()
if ($revision -cnotmatch '^[a-f0-9]{40}$') { throw "Invalid release" }
function Invoke-PlayLedgerSSH([string]$Command) {
  & ssh.exe -i $Key -o IdentitiesOnly=yes -o ConnectTimeout=15 $Target $Command
  if ($LASTEXITCODE -ne 0) { throw "SSH failed. Check the instance and key." }
}
$machine = Invoke-PlayLedgerSSH 'uname -m'
$arch = switch ($machine) {
  'x86_64' { 'amd64' }
  'aarch64' { 'arm64' }
  default { throw "Unsupported machine $machine" }
}
$archive = "$PSScriptRoot\$arch.tar.gz"
$expected = (Get-Content -Raw "$PSScriptRoot\$arch.sha256").Split(' ')[0]
if ((Get-FileHash $archive -Algorithm SHA256).Hash -ne $expected) { throw "Image checksum mismatch" }
$stage = Invoke-PlayLedgerSSH 'umask 077 && mktemp -d /home/ubuntu/playledger.XXXXXXXX'
if ($stage -cnotmatch '^/home/ubuntu/playledger\.[a-zA-Z0-9]{8}$') { throw "Unexpected upload path" }
try {
  if ($EnvFile) {
    $config = (Resolve-Path -LiteralPath $EnvFile).Path
    if (-not (Select-String -LiteralPath $config -Pattern '^DATABASE_URL=postgres(ql)?://' -Quiet)) {
      throw "Use unquoted DATABASE_URL in a production Docker env file"
    }
    & scp.exe -i $Key -o IdentitiesOnly=yes $config "${Target}:$stage/runtime.env"
    if ($LASTEXITCODE -ne 0) { throw "Config transfer failed" }
  } else {
    Invoke-PlayLedgerSSH 'sudo -n test -s /etc/playledger/backend.env || { echo "First deployment requires -EnvFile"; exit 1; }'
  }
  & scp.exe -i $Key -o IdentitiesOnly=yes $archive "$PSScriptRoot\$arch.sha256" "$PSScriptRoot\install.sh" "${Target}:$stage/"
  if ($LASTEXITCODE -ne 0) { throw "Release transfer failed" }
  Invoke-PlayLedgerSSH "cd $stage && sudo -n bash install.sh $revision $arch"
} finally {
  Invoke-PlayLedgerSSH "cd $stage && rm -f runtime.env install.sh $arch.sha256 $arch.tar.gz && cd .. && rmdir $stage"
}
