# CORE CMMS Latency Benchmark Script
# Measures Cold (PostgreSQL parallel query) vs Warm (In-Memory Cache HIT) server & client latency.
param(
    [string]$BaseUrl = "http://localhost:8080"
)

$ErrorActionPreference = "Stop"

Write-Host "=== CORE CMMS Latency Benchmark ($BaseUrl) ===" -ForegroundColor Cyan

# Authenticate
$loginBody = @{ email = "admin@corecmms.local"; password = "password123" } | ConvertTo-Json
$login = Invoke-RestMethod -Uri "$BaseUrl/api/v1/auth/login" -Method Post -ContentType "application/json" -Body $loginBody
$headers = @{ Authorization = "Bearer $($login.data.token)" }

$endpoints = @(
    "/api/v1/dashboard/summary",
    "/api/v1/assets",
    "/api/v1/work-orders",
    "/api/v1/pm-schedules",
    "/api/v1/spare-parts",
    "/api/v1/spare-parts/transactions",
    "/api/v1/analytics/overview"
)

$results = @()

foreach ($ep in $endpoints) {
    # 1. Cold call (MISS -> Parallel PostgreSQL)
    $sw1 = [System.Diagnostics.Stopwatch]::StartNew()
    $r1 = Invoke-WebRequest -Uri "$BaseUrl$ep" -Headers $headers -UseBasicParsing
    $sw1.Stop()

    # 2. Warm call (HIT -> In-Memory Cache)
    $sw2 = [System.Diagnostics.Stopwatch]::StartNew()
    $r2 = Invoke-WebRequest -Uri "$BaseUrl$ep" -Headers $headers -UseBasicParsing
    $sw2.Stop()

    # 3. Second warm call average
    $sw3 = [System.Diagnostics.Stopwatch]::StartNew()
    $r3 = Invoke-WebRequest -Uri "$BaseUrl$ep" -Headers $headers -UseBasicParsing
    $sw3.Stop()

    $results += [PSCustomObject]@{
        Endpoint      = $ep
        ColdServer    = $r1.Headers["X-Response-Time"]
        ColdCache     = $r1.Headers["X-Cache"]
        WarmServer    = $r3.Headers["X-Response-Time"]
        WarmServerSec = $r3.Headers["X-Response-Time-Sec"]
        WarmCache     = $r3.Headers["X-Cache"]
        ClientWarmMs  = "{0:N2}ms" -f $sw3.Elapsed.TotalMilliseconds
    }
}

$results | Format-Table -AutoSize
