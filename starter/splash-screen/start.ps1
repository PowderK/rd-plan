param(
    [string]$AppDir = "",
    [string]$Personalnummer = ""
)

# Sicherstellen, dass PowerShell fuer WPF im STA-Modus laeuft
if ([System.Threading.Thread]::CurrentThread.GetApartmentState() -ne 'STA') {
    $psArgs = @("-NoProfile", "-ExecutionPolicy", "Bypass", "-STA", "-File", "`"$PSCommandPath`"")
    if ($AppDir) { $psArgs += @("-AppDir", "`"$AppDir`"") }
    if ($Personalnummer) { $psArgs += @("-Personalnummer", "`"$Personalnummer`"") }
    Start-Process -FilePath "powershell.exe" -ArgumentList $psArgs
    exit 0
}

# Root-Verzeichnis dieses Scripts
$root = $PSScriptRoot
if (-not $root) { $root = Split-Path -Parent $MyInvocation.MyCommand.Path }

# Logging setup (Netzlaufwerk + lokaler Fallback in %LOCALAPPDATA%\RD-Plan\logs)
$logDir = Join-Path $root "logs"
$localLogDir = if ($env:LOCALAPPDATA) { Join-Path $env:LOCALAPPDATA "RD-Plan\logs" } else { $env:TEMP }
try { if (-not (Test-Path $logDir)) { New-Item -Path $logDir -ItemType Directory -Force | Out-Null } } catch { }
try { if ($localLogDir -and (-not (Test-Path $localLogDir))) { New-Item -Path $localLogDir -ItemType Directory -Force | Out-Null } } catch { }
$logStamp = Get-Date -Format "yyyyMMdd-HHmmss"
$logFile = Join-Path $logDir ("splash-start-" + $logStamp + ".log")
$localLogFile = if ($localLogDir) { Join-Path $localLogDir ("splash-start-" + $logStamp + ".log") } else { $null }

function Write-Log {
    param([string]$Message, [string]$Level = 'INFO')
    $timestamp = Get-Date -Format "yyyy-MM-dd HH:mm:ss.fff"
    $line = "[$timestamp] [$Level] $Message"
    Write-Host $line
    try { Add-Content -Path $logFile -Value $line -Encoding UTF8 -ErrorAction Stop } catch { }
    if ($localLogFile) {
        try { Add-Content -Path $localLogFile -Value $line -Encoding UTF8 -ErrorAction Stop } catch { }
    }
}

Write-Log "Script gestartet. Root: $root | PS: $($PSVersionTable.PSVersion)"

$script:pNameDynamic = ""

function Sync-And-StartRdPlan {
    param([scriptblock]$StatusCallback)

    function Set-StatusLocal([string]$msg) {
        Write-Log $msg
        if ($StatusCallback) {
            try { & $StatusCallback $msg } catch { }
        }
    }

    Set-StatusLocal "Lade Version..."
    $versionFile = Join-Path $root "version.json"
    $buildInfoFile = Join-Path $root "build-info.json"
    $appVersion = "1.7.1"
    $appBuild = ""
    if (Test-Path $versionFile) {
        try {
            $json = Get-Content $versionFile -Raw | ConvertFrom-Json
            if ($json.Version) { $appVersion = [string]$json.Version }
            elseif ($json.version) { $appVersion = [string]$json.version }
            if ($json.Build -ne $null -and [string]$json.Build -ne "") { $appBuild = [string]$json.Build }
            elseif ($json.build -ne $null -and [string]$json.build -ne "") { $appBuild = [string]$json.build }
        } catch { }
    }
    if (-not $appBuild -and (Test-Path $buildInfoFile)) {
        try {
            $bJson = Get-Content $buildInfoFile -Raw | ConvertFrom-Json
            if ($bJson.build -ne $null -and [string]$bJson.build -ne "") { $appBuild = [string]$bJson.build }
            elseif ($bJson.Build -ne $null -and [string]$bJson.Build -ne "") { $appBuild = [string]$bJson.Build }
        } catch { }
    }
    $versionLabel = if ($appBuild) { "v$appVersion (Build $appBuild)" } else { "v$appVersion" }
    Write-Log "Zielversion: $versionLabel"

    # App lokal in %LOCALAPPDATA%\RD-Plan\app cachen (keine Admin-Rechte noetig)
    $localAppDir = Join-Path $env:LOCALAPPDATA "RD-Plan\app"
    $localVersionFile = Join-Path $localAppDir "version.json"
    $localVersion = ""
    $localBuild = ""
    if (Test-Path $localVersionFile) {
        try {
            $localJson = Get-Content $localVersionFile -Raw | ConvertFrom-Json
            if ($localJson.Version) { $localVersion = [string]$localJson.Version }
            elseif ($localJson.version) { $localVersion = [string]$localJson.version }
            if ($localJson.Build -ne $null -and [string]$localJson.Build -ne "") { $localBuild = [string]$localJson.Build }
            elseif ($localJson.build -ne $null -and [string]$localJson.build -ne "") { $localBuild = [string]$localJson.build }
        } catch { }
    }
    $isVersionChanged = ($localVersion -ne [string]$appVersion) -or ($appBuild -and $localBuild -ne [string]$appBuild)

    # Quelle auf dem Netzlaufwerk suchen: bevorzugt win-unpacked/App-Ordner, Fallback portable EXE
    $sourceUnpackedDir = $null
    $unpackedCandidates = @()
    if ($AppDir) { $unpackedCandidates += $AppDir }
    $unpackedCandidates += @(
        (Join-Path $root "win-unpacked"),
        (Join-Path $root "App"),
        (Join-Path $root "..\..\win-unpacked")
    )
    foreach ($cand in $unpackedCandidates) {
        if ($cand -and (Test-Path (Join-Path $cand "RD-Plan.exe"))) {
            $sourceUnpackedDir = (Resolve-Path $cand).Path
            break
        }
    }

    $appExeName = "RD-Plan_$appVersion.exe"
    $appPath = ""
    $sourceExe = ""

    if ($sourceUnpackedDir) {
        $localExe = Join-Path $localAppDir "RD-Plan.exe"
        $needsSync = (-not (Test-Path $localExe)) -or $isVersionChanged
        if ($needsSync) {
            if (Get-Process -Name "RD-Plan" -ErrorAction SilentlyContinue) {
                Write-Log "RD-Plan laeuft bereits, ueberspringe lokalen App-Sync." "WARN"
            } else {
                Set-StatusLocal "Aktualisiere lokale App ($versionLabel)..."
                if (-not (Test-Path $localAppDir)) { New-Item -Path $localAppDir -ItemType Directory -Force | Out-Null }
                Write-Log "Spiegele $sourceUnpackedDir nach $localAppDir"
                & robocopy "$sourceUnpackedDir" "$localAppDir" /MIR /XF db-config.json /R:2 /W:1 /NFL /NDL /NJH /NJS | Out-Null
                @{ Version = [string]$appVersion; Build = [string]$appBuild } | ConvertTo-Json | Set-Content -Path $localVersionFile -Encoding UTF8 -ErrorAction SilentlyContinue
            }
        }
        if (Test-Path $localExe) { $appPath = $localExe } else { $appPath = (Join-Path $sourceUnpackedDir "RD-Plan.exe") }
    } else {
        $exeCandidates = @()
        if ($AppDir -and (Test-Path $AppDir)) {
            $exeCandidates += (Join-Path $AppDir $appExeName)
            $exeCandidates += (Join-Path $AppDir "RD-Plan.exe")
        }
        $exeCandidates += (Join-Path $root $appExeName)
        $exeCandidates += (Join-Path $root "RD-Plan.exe")

        foreach ($cand in $exeCandidates) {
            if ($cand -and (Test-Path $cand)) {
                $sourceExe = (Resolve-Path $cand).Path
                break
            }
        }
        # Fallback: neueste RD-Plan_*.exe im AppDir oder Root suchen
        if (-not $sourceExe) {
            foreach ($searchDir in @($AppDir, $root)) {
                if ($searchDir -and (Test-Path $searchDir)) {
                    $found = Get-ChildItem -Path $searchDir -Filter "RD-Plan_*.exe" -File -ErrorAction SilentlyContinue | Sort-Object LastWriteTime -Descending | Select-Object -First 1
                    if ($found) {
                        $sourceExe = $found.FullName
                        break
                    }
                }
            }
        }

        if ($sourceExe -and (Test-Path $sourceExe)) {
            $exeFileName = [System.IO.Path]::GetFileName($sourceExe)
            $localExe = Join-Path $localAppDir $exeFileName
            $needsCopy = (-not (Test-Path $localExe)) -or $isVersionChanged
            if ($needsCopy) {
                Set-StatusLocal "Kopiere App lokal ($versionLabel)..."
                if (-not (Test-Path $localAppDir)) { New-Item -Path $localAppDir -ItemType Directory -Force | Out-Null }
                Get-ChildItem -Path $localAppDir -Filter "RD-Plan_*.exe" -ErrorAction SilentlyContinue | Remove-Item -Force -ErrorAction SilentlyContinue
                Copy-Item -Path $sourceExe -Destination $localExe -Force
                @{ Version = [string]$appVersion; Build = [string]$appBuild } | ConvertTo-Json | Set-Content -Path $localVersionFile -Encoding UTF8 -ErrorAction SilentlyContinue
            }
            if (Test-Path $localExe) { $appPath = $localExe } else { $appPath = $sourceExe }
        }
    }

    # db-config.json immer aus der Netzwerkquelle in das lokale App- und userData-Verzeichnis uebernehmen
    $dbConfigCandidates = @()
    if ($sourceUnpackedDir) { $dbConfigCandidates += (Join-Path $sourceUnpackedDir "db-config.json") }
    if ($sourceExe) {
        $sourceExeDir = Split-Path $sourceExe -Parent
        if ($sourceExeDir) { $dbConfigCandidates += (Join-Path $sourceExeDir "db-config.json") }
    }
    $dbConfigCandidates += (Join-Path $root "db-config.json")

    $sourceDbConfig = $null
    foreach ($cfgCand in $dbConfigCandidates) {
        if ($cfgCand -and (Test-Path $cfgCand)) {
            $sourceDbConfig = (Resolve-Path $cfgCand).Path
            break
        }
    }
    if ($sourceDbConfig) {
        if (-not (Test-Path $localAppDir)) { New-Item -Path $localAppDir -ItemType Directory -Force | Out-Null }
        Copy-Item -Path $sourceDbConfig -Destination (Join-Path $localAppDir "db-config.json") -Force -ErrorAction SilentlyContinue
        if ($env:APPDATA) {
            $userDataDir = Join-Path $env:APPDATA "rd-plan"
            if (-not (Test-Path $userDataDir)) { New-Item -Path $userDataDir -ItemType Directory -Force | Out-Null }
            Copy-Item -Path $sourceDbConfig -Destination (Join-Path $userDataDir "db-config.json") -Force -ErrorAction SilentlyContinue
        }
        Write-Log "db-config.json synchronisiert von: $sourceDbConfig"
    }

    if ($appPath -and (Test-Path $appPath)) {
        $script:pNameDynamic = [System.IO.Path]::GetFileNameWithoutExtension($appPath)
        Set-StatusLocal "Starte Anwendung..."
        $usernameRaw = if ($Personalnummer) { $Personalnummer } else { $env:USERNAME }
        $username = if ($usernameRaw -match '^[Hh]') { 'h' + $usernameRaw.Substring(1) } else { $usernameRaw }
        Write-Log "Starte $appPath mit Argument -h$username"
        Start-Process -FilePath $appPath -ArgumentList "-h$username"
        return $true
    } else {
        Set-StatusLocal "FEHLER: EXE nicht gefunden! (Root: $root)"
        return $false
    }
}

# DLL Pfade (relativ zum Script)
$dllDir = Join-Path $root "assemblies"
$mahAppsDll = Join-Path $dllDir "MahApps.Metro.dll"
$loadingDll = Join-Path $dllDir "LoadingIndicators.WPF.dll"
$interactivityDll = Join-Path $dllDir "System.Windows.Interactivity.dll"
$iconsXaml = Join-Path $root "resources/Icons.xaml"
$logoPath = Join-Path $root "media/RD-Plan Logo.gif"

$splashReady = $false
$window = $null

if ((Test-Path $mahAppsDll) -and (Test-Path $loadingDll) -and (Test-Path $interactivityDll)) {
    try {
        Add-Type -Path $mahAppsDll
        Add-Type -Path $loadingDll
        Add-Type -Path $interactivityDll
        Add-Type -AssemblyName PresentationFramework, PresentationCore, WindowsBase

        $xaml = @"
<Controls:MetroWindow 
    xmlns="http://schemas.microsoft.com/winfx/2006/xaml/presentation"
    xmlns:x="http://schemas.microsoft.com/winfx/2006/xaml"
    xmlns:Controls="clr-namespace:MahApps.Metro.Controls;assembly=MahApps.Metro"
    xmlns:loadin="clr-namespace:LoadingIndicators.WPF;assembly=LoadingIndicators.WPF"
    WindowStyle="None" WindowStartupLocation="CenterScreen" AllowsTransparency="True" ResizeMode="NoResize"
    Width="500" Height="600" Title="RD-Plan Splash" ShowTitleBar="False" BorderThickness="0" GlowBrush="{x:Null}">
    <Window.Resources>
        <ResourceDictionary>
            <ResourceDictionary.MergedDictionaries>
                <ResourceDictionary Source="pack://application:,,,/LoadingIndicators.WPF;component/Styles/LoadingArcs.xaml"/>
                <ResourceDictionary Source="pack://application:,,,/LoadingIndicators.WPF;component/Colors.xaml"/>
                <ResourceDictionary Source="pack://application:,,,/LoadingIndicators.WPF;component/Styles.xaml"/>
                <ResourceDictionary Source="$iconsXaml" />
                <ResourceDictionary Source="pack://application:,,,/MahApps.Metro;component/Styles/Controls.xaml" />
                <ResourceDictionary Source="pack://application:,,,/MahApps.Metro;component/Styles/Fonts.xaml" />
                <ResourceDictionary Source="pack://application:,,,/MahApps.Metro;component/Styles/Colors.xaml" />
                <ResourceDictionary Source="pack://application:,,,/MahApps.Metro;component/Styles/Accents/Cobalt.xaml" />
                <ResourceDictionary Source="pack://application:,,,/MahApps.Metro;component/Styles/Accents/BaseLight.xaml" />
            </ResourceDictionary.MergedDictionaries>
        </ResourceDictionary>
    </Window.Resources>
    <Window.Background>
        <LinearGradientBrush StartPoint="0,0" EndPoint="1,1">
            <GradientStop Color="#1e3a8a" Offset="0.0"/>
            <GradientStop Color="#3b82f6" Offset="1.0"/>
        </LinearGradientBrush>
    </Window.Background>
    <Grid>
        <StackPanel VerticalAlignment="Center" HorizontalAlignment="Center">
            <Border Background="White" CornerRadius="20" Padding="30" Margin="0,0,0,40">
                <Border.Effect><DropShadowEffect BlurRadius="60" ShadowDepth="20" Color="Black" Opacity="0.3"/></Border.Effect>
                <MediaElement Name="LoadingGif" Source="$logoPath" Width="200" Height="200" Stretch="Uniform" LoadedBehavior="Play" />
            </Border>
            <TextBlock Name="StatusText" Text="Initialisiere..." Foreground="White" FontSize="16" TextAlignment="Center" Margin="0,0,0,20"/>
             <loadin:LoadingIndicator Name="ArcsStyle" Style="{DynamicResource LoadingIndicatorArcsStyle}" SpeedRatio="2" Foreground="White" IsActive="True" Margin="0,5,0,0"/>
             <TextBlock Text="$env:USERNAME" Foreground="#FFFFFF" Opacity="0.7" FontSize="14" TextAlignment="Center" Margin="0,20,0,0"/>
             <TextBlock Name="VersionText" Text="v..." Foreground="White" Opacity="0.5" FontSize="12" TextAlignment="Center" Margin="0,10,0,0"/>
        </StackPanel>
    </Grid>
</Controls:MetroWindow>
"@

        $reader = [System.Xml.XmlReader]::Create([System.IO.StringReader]::new($xaml))
        $window = [System.Windows.Markup.XamlReader]::Load($reader)
        $splashReady = $true
    } catch {
        Write-Log "Splash-Screen konnte nicht geladen werden (starte App direkt): $($_.Exception.Message)" "WARN"
        $splashReady = $false
    }
} else {
    Write-Log "Splash-Assemblies fehlen (starte App direkt)." "WARN"
}

if (-not $splashReady) {
    $ok = Sync-And-StartRdPlan -StatusCallback $null
    if (-not $ok) { exit 1 }
    exit 0
}

$script:appWindow = $window

$window.Add_Loaded({
    $statusText = $window.FindName("StatusText")
    $versionText = $window.FindName("VersionText")

    $versionFile = Join-Path $root "version.json"
    if (Test-Path $versionFile) {
        try {
            $json = Get-Content $versionFile -Raw | ConvertFrom-Json
            $vStr = if ($json.Version) { [string]$json.Version } elseif ($json.version) { [string]$json.version } else { "" }
            $bStr = if ($json.Build -ne $null -and [string]$json.Build -ne "") { [string]$json.Build } elseif ($json.build -ne $null -and [string]$json.build -ne "") { [string]$json.build } else { "" }
            if ($vStr -and $versionText) {
                $versionText.Text = if ($bStr) { "v$vStr (Build $bStr)" } else { "v$vStr" }
            }
        } catch { }
    }

    $updateUi = {
        param([string]$msg)
        if ($statusText) { $statusText.Text = $msg }
        [System.Windows.Threading.Dispatcher]::CurrentDispatcher.Invoke([Action]{}, [System.Windows.Threading.DispatcherPriority]::Render)
    }

    Sync-And-StartRdPlan -StatusCallback $updateUi | Out-Null

    # Prozess Ueberwachung
    & $updateUi "Warte auf Prozess..."
    $timer = New-Object System.Windows.Threading.DispatcherTimer
    $timer.Interval = [TimeSpan]::FromMilliseconds(500)
    $timer.Add_Tick({
        param($sender, $e)
        $procRunning = $false
        if (Get-Process -Name "RD-Plan" -ErrorAction SilentlyContinue) { $procRunning = $true }
        if (-not $procRunning -and (-not [string]::IsNullOrWhiteSpace($script:pNameDynamic))) {
            if (Get-Process -Name $script:pNameDynamic -ErrorAction SilentlyContinue) { $procRunning = $true }
        }
        if (-not $procRunning -and (Get-Process -Name "electron" -ErrorAction SilentlyContinue)) { $procRunning = $true }

        if ($procRunning) {
            Write-Log "Prozess erkannt. Schliesse Splash-Screen in 3 Sekunden..."
            if ($sender) { $sender.Stop() }
            $closeTimer = New-Object System.Windows.Threading.DispatcherTimer
            $closeTimer.Interval = [TimeSpan]::FromSeconds(3)
            $closeTimer.Add_Tick({
                param($s, $ev)
                $s.Stop()
                if ($script:appWindow) { $script:appWindow.Close() }
            })
            $closeTimer.Start()
        }
    })
    $timer.Start()
})

$window.ShowDialog() | Out-Null
