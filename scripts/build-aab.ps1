$ErrorActionPreference = "Stop"

$projectRoot = Split-Path -Parent $PSScriptRoot
$androidDir = Join-Path $projectRoot "android"
$localPropsPath = Join-Path $androidDir "local.properties"
$keystorePath = Join-Path $projectRoot "notesmith-upload.jks"
$keystorePropsPath = Join-Path $androidDir "keystore.properties"

# 1. Resolve Android SDK from android/local.properties or ANDROID_HOME
$sdkRoot = $env:ANDROID_HOME
if (-not $sdkRoot) { $sdkRoot = $env:ANDROID_SDK_ROOT }
if ((-not $sdkRoot) -and (Test-Path $localPropsPath)) {
    $sdkLine = Get-Content $localPropsPath | Where-Object { $_ -match "^sdk\.dir=" } | Select-Object -First 1
    if ($sdkLine) {
        $rawVal = $sdkLine.Substring(8).Trim()
        $sdkRoot = $rawVal -replace "\\:", ":" -replace "\\\\", "\"
    }
}

if (-not $sdkRoot -or -not (Test-Path $sdkRoot)) {
    Write-Error "Android SDK wurde nicht gefunden. Bitte prüfe android/local.properties oder ANDROID_HOME."
    exit 1
}

# 2. Resolve JDK 21 (keytool & java) – checks JAVA_HOME, portable jdk21 next to android-sdk, or Android Studio JBR
$jdkRoot = $null
$candidates = @()
if ($env:JAVA_HOME) { $candidates += $env:JAVA_HOME }
$sdkParent = Split-Path -Parent $sdkRoot
if ($sdkParent) { $candidates += (Join-Path $sdkParent "jdk21") }
$candidates += "C:\Program Files\Android\Android Studio\jbr"

foreach ($cand in $candidates) {
    if ($cand -and (Test-Path (Join-Path $cand "bin\keytool.exe"))) {
        $jdkRoot = $cand
        break
    }
}

if (-not $jdkRoot) {
    $ktCmd = Get-Command keytool -ErrorAction SilentlyContinue
    if ($ktCmd) {
        $jdkRoot = Split-Path -Parent (Split-Path -Parent $ktCmd.Source)
    }
}

if (-not $jdkRoot) {
    Write-Error "Kein JDK (keytool.exe) gefunden. Bitte JAVA_HOME setzen oder OpenJDK 21 installieren."
    exit 1
}

$keytoolExe = Join-Path $jdkRoot "bin\keytool.exe"
$jarsignerExe = Join-Path $jdkRoot "bin\jarsigner.exe"

$env:JAVA_HOME = $jdkRoot
$env:ANDROID_HOME = $sdkRoot
$env:ANDROID_SDK_ROOT = $sdkRoot
$env:PATH = "$jdkRoot\bin;$sdkRoot\platform-tools;$env:PATH"

Write-Host "==> Verwende JDK: $jdkRoot" -ForegroundColor Cyan
Write-Host "==> Verwende Android SDK: $sdkRoot" -ForegroundColor Cyan

function Read-PlainPassword([string]$promptText) {
    $sec = Read-Host -Prompt $promptText -AsSecureString
    $bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($sec)
    try {
        return [Runtime.InteropServices.Marshal]::PtrToStringAuto($bstr)
    } finally {
        [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr)
    }
}

# 3. Create Upload Keystore + android/keystore.properties if missing
if (-not (Test-Path $keystorePath)) {
    Write-Host ""
    Write-Host "==========================================================" -ForegroundColor Yellow
    Write-Host " Google Play Upload-Keystore erstellen (einmalig)" -ForegroundColor Yellow
    Write-Host " WICHTIG: Bewahre 'notesmith-upload.jks' + Passwort gut auf!" -ForegroundColor Yellow
    Write-Host "==========================================================" -ForegroundColor Yellow

    $pw1 = ""
    while ($pw1.Length -lt 6) {
        $pw1 = Read-PlainPassword "Neues Keystore-Passwort (mind. 6 Zeichen)"
        if ($pw1.Length -lt 6) {
            Write-Host "Das Passwort muss mindestens 6 Zeichen lang sein." -ForegroundColor Red
        }
    }
    $pw2 = Read-PlainPassword "Keystore-Passwort wiederholen"
    if ($pw1 -ne $pw2) {
        Write-Error "Die Passwörter stimmen nicht überein. Abbruch."
        exit 1
    }

    $ownerName = Read-Host "Dein Name für das Zertifikat (Enter für 'Simon Liebl')"
    if ([string]::IsNullOrWhiteSpace($ownerName)) { $ownerName = "Simon Liebl" }
    $safeCn = $ownerName -replace '[,+"\\<>;=]', ''

    Write-Host "==> Erzeuge Signatur-Schlüssel: $keystorePath ..." -ForegroundColor Cyan
    & $keytoolExe -genkeypair -v `
        -storetype PKCS12 `
        -keystore $keystorePath `
        -alias notesmith `
        -keyalg RSA `
        -keysize 2048 `
        -validity 10000 `
        -storepass $pw1 `
        -keypass $pw1 `
        -dname "CN=$safeCn, O=Notesmith, C=DE"

    if ($LASTEXITCODE -ne 0) {
        Write-Error "Fehler beim Erstellen des Keystores."
        exit 1
    }

    $escapedPw = $pw1 -replace "\\", "\\"
    $propLines = @(
        "storeFile=../notesmith-upload.jks",
        "keyAlias=notesmith",
        "storePassword=$escapedPw",
        "keyPassword=$escapedPw"
    )
    [System.IO.File]::WriteAllLines($keystorePropsPath, $propLines, (New-Object System.Text.UTF8Encoding($false)))

    Write-Host "==> Keystore & android/keystore.properties erfolgreich angelegt!" -ForegroundColor Green
} elseif (-not (Test-Path $keystorePropsPath)) {
    Write-Host "==> Gefundener Keystore: $keystorePath" -ForegroundColor Yellow
    $pw = Read-PlainPassword "Bitte Keystore-Passwort eingeben"
    $escapedPw = $pw -replace "\\", "\\"
    $propLines = @(
        "storeFile=../notesmith-upload.jks",
        "keyAlias=notesmith",
        "storePassword=$escapedPw",
        "keyPassword=$escapedPw"
    )
    [System.IO.File]::WriteAllLines($keystorePropsPath, $propLines, (New-Object System.Text.UTF8Encoding($false)))
}

# 4. Build Web App & Sync Capacitor Android
Write-Host ""
Write-Host "==> Baue Web-App und synchronisiere Capacitor Android..." -ForegroundColor Cyan
Set-Location $projectRoot
& cmd.exe /c "npm.cmd run build"
if ($LASTEXITCODE -ne 0) { exit 1 }
& cmd.exe /c "npx.cmd cap sync android"
if ($LASTEXITCODE -ne 0) { exit 1 }

# 5. Build Signed Release Android App Bundle (.aab)
Write-Host ""
Write-Host "==> Baue signiertes Android App Bundle (bundleRelease)..." -ForegroundColor Cyan
$ErrorActionPreference = "Continue"
Set-Location $androidDir
& cmd.exe /c "gradlew.bat bundleRelease --no-daemon"
if ($LASTEXITCODE -ne 0) {
    Write-Error "Gradle bundleRelease fehlgeschlagen!"
    exit 1
}

$ErrorActionPreference = "Stop"
$aabSource = Join-Path $androidDir "app\build\outputs\bundle\release\app-release.aab"
$aabDest = Join-Path $projectRoot "Notesmith.aab"

if (-not (Test-Path $aabSource)) {
    Write-Error "Erwartete AAB-Datei nicht gefunden unter: $aabSource"
    exit 1
}

Copy-Item -Path $aabSource -Destination $aabDest -Force

if (Test-Path $jarsignerExe) {
    Write-Host "==> Prüfe Signatur von Notesmith.aab..." -ForegroundColor Cyan
    & $jarsignerExe -verify $aabDest | Select-Object -First 3
}

$item = Get-Item $aabDest
$sizeMb = [Math]::Round($item.Length / 1MB, 2)
Write-Host ""
Write-Host "==========================================================" -ForegroundColor Green
Write-Host " FERTIG! Dein Play-Store App Bundle liegt bereit:" -ForegroundColor Green
Write-Host " $($item.FullName) ($sizeMb MB)" -ForegroundColor Green
Write-Host "==========================================================" -ForegroundColor Green
