param(
  [Parameter(Mandatory=$false)]
  [string]$Message
)

$ErrorActionPreference = 'Stop'

function Require-Command($name) {
  if (-not (Get-Command $name -ErrorAction SilentlyContinue)) {
    throw "Missing required command: $name. Install it and ensure it's on PATH."
  }
}

Require-Command git

if (-not $Message -or $Message.Trim().Length -eq 0) {
  $Message = Read-Host "Commit message"
}

git rev-parse --is-inside-work-tree | Out-Null

Write-Host "== Status =="
git status

Write-Host "== Adding changes =="
git add -A

Write-Host "== Committing =="
try {
  git commit -m $Message
} catch {
  Write-Host "Commit failed (maybe nothing to commit)." -ForegroundColor Yellow
}

Write-Host "== Pushing =="
# Push current branch to its upstream (will fail if no upstream is set)
git push

Write-Host "Done."
