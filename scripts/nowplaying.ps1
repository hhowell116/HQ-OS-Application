# HQ OS "now playing": reads the current song from Windows' own media controls (the same ones the volume pop-up uses).
# It prints one JSON line when something changes, and reads "next", "prev" or "toggle" from its input. It ends when HQ OS closes.
# It does not use the internet and does not write files.
# -App limits it to one app (used by tools/music-test.js so the test never touches your music).
param([string]$App = '')
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding $false
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$ManagerType = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager, Windows.Media.Control, ContentType = WindowsRuntime]
$Props = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties, Windows.Media.Control, ContentType = WindowsRuntime]
$ArtRef = [Windows.Storage.Streams.IRandomAccessStreamReference, Windows.Storage.Streams, ContentType = WindowsRuntime]
$ArtStream = [Windows.Storage.Streams.IRandomAccessStreamWithContentType, Windows.Storage.Streams, ContentType = WindowsRuntime]
$InStream = [Windows.Storage.Streams.IInputStream, Windows.Storage.Streams, ContentType = WindowsRuntime]
$asTask = [System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1' } | Select-Object -First 1
$asRead = [System.IO.WindowsRuntimeStreamExtensions].GetMethod('AsStreamForRead', [Type[]]@($InStream))

function Await($operation, $type) {
  $task = $asTask.MakeGenericMethod($type).Invoke($null, @($operation))
  if (-not $task.Wait(3000)) { throw 'timeout' }
  $task.Result
}
# The app Windows calls current if it is playing, else any app that is playing, else the current one (paused).
function Get-Session {
  $current = $manager.GetCurrentSession(); $playing = $null
  if ($App) { return $manager.GetSessions() | Where-Object { $_.SourceAppUserModelId -eq $App } | Select-Object -First 1 }
  foreach ($s in $manager.GetSessions()) {
    if ($s.GetPlaybackInfo().PlaybackStatus -eq 'Playing') {
      if ($current -and $s.SourceAppUserModelId -eq $current.SourceAppUserModelId) { return $s }
      if (-not $playing) { $playing = $s }
    }
  }
  if ($playing) { $playing } else { $current }
}
function Get-Art($thumbnail) {
  $stream = Await ($ArtRef.GetMethod('OpenReadAsync').Invoke($thumbnail, @())) $ArtStream
  $net = $asRead.Invoke($null, @($stream)); $memory = New-Object System.IO.MemoryStream
  try { $net.CopyTo($memory) } finally { $net.Dispose() }
  if ($memory.Length -gt 0 -and $memory.Length -lt 3000000) { [Convert]::ToBase64String($memory.ToArray()) } else { '' }
}

$manager = Await ($ManagerType::RequestAsync()) $ManagerType
$reader = New-Object System.IO.StreamReader ([Console]::OpenStandardInput())
$line = $reader.ReadLineAsync()
$last = ''; $song = ''; $art = ''; $tries = 0
while ($true) {
  if ($line.Wait(1000)) {
    $command = $line.Result
    if ($null -eq $command) { exit }
    $line = $reader.ReadLineAsync()
    try {
      $s = Get-Session
      if ($s) {
        switch ($command.Trim()) {
          'next' { $null = Await ($s.TrySkipNextAsync()) ([bool]) }
          'prev' { $null = Await ($s.TrySkipPreviousAsync()) ([bool]) }
          'toggle' { $null = Await ($s.TryTogglePlayPauseAsync()) ([bool]) }
        }
      }
    } catch { [Console]::Error.WriteLine("control: $_") }
    Start-Sleep -Milliseconds 250
  }
  try {
    $s = Get-Session; $out = @{ none = $true }
    if ($s) {
      $p = Await ($s.TryGetMediaPropertiesAsync()) $Props
      if ($p.Title) {
        $info = $s.GetPlaybackInfo(); $key = $s.SourceAppUserModelId + '|' + $p.Title + '|' + $p.Artist
        if ($key -ne $song) { $song = $key; $art = ''; $tries = 0 }
        # The cover often arrives a moment after the title.
        if (-not $art -and $tries -lt 5 -and $p.Thumbnail) { $tries++; try { $art = Get-Art $p.Thumbnail } catch { [Console]::Error.WriteLine("cover: $_") } }
        $out = [ordered]@{ title = $p.Title; artist = $p.Artist; app = $s.SourceAppUserModelId; playing = ($info.PlaybackStatus -eq 'Playing'); next = [bool]$info.Controls.IsNextEnabled; prev = [bool]$info.Controls.IsPreviousEnabled; cover = $art }
      }
    }
    $json = ConvertTo-Json $out -Compress
    if ($json -ne $last) { $last = $json; [Console]::Out.WriteLine($json) }
  } catch { [Console]::Error.WriteLine("read: $_") }
}
