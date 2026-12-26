param(
 [Parameter(Mandatory=$true)][string]$Server,
 [Parameter(Mandatory=$true)][string]$Config
)
$ErrorActionPreference = 'Stop'
# MySQL's Windows monitor launches a second mysqld. Give both a hidden console to share.
$exe = (Get-Item -LiteralPath $Server -ErrorAction Stop).FullName
$ini = (Get-Item -LiteralPath $Config -ErrorAction Stop).FullName
if ([IO.Path]::GetFileName($exe) -ne 'mysqld.exe') {throw 'Expected mysqld.exe'}
$mysql = Start-Process -FilePath $exe -ArgumentList ('--defaults-file="' + $ini + '"') -WindowStyle Hidden -WorkingDirectory ([IO.Path]::GetDirectoryName($exe)) -PassThru
if ($mysql.WaitForExit(2000)) {exit $mysql.ExitCode}
