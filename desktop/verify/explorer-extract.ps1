param(
 [Parameter(Mandatory=$true)][string]$Zip,
 [Parameter(Mandatory=$true)][string]$Destination,
 [Parameter(Mandatory=$true)][string]$OutDir
)
$ErrorActionPreference='Stop'
[Console]::OutputEncoding=New-Object Text.UTF8Encoding($false)
if($env:OS -ne 'Windows_NT' -or $env:GITHUB_ACTIONS -ne 'true' -or $env:RUNNER_ENVIRONMENT -ne 'github-hosted' -or $env:RUNNER_OS -ne 'Windows' -or !$env:RUNNER_TEMP){
 [Console]::Error.WriteLine('Explorer extraction proof is limited to disposable hosted Windows');exit 2
}
$expectedHash='16e4e1b22d1befa48325d1d8ba6c4398cff2d3bc284348ba466537b1ec7882c8'
$report=[ordered]@{schema=1;status='failed-or-unverified';phase='validate-input';startedUtc=[datetime]::UtcNow.ToString('o');archiveSha256=$null;action=$null;screenshot=$null;extractedGameRelativePath=$null;extractedAsarRelativePath=$null;wizardClosed=$false;targetFilesStable=$false;failure=$null}
$exitCode=1;$worker=$null;$arena=$null;$verifiedDialog=[IntPtr]::Zero;$boundPid=0;$shellStart=$null;$wizardAction=$null;$openedSource=[IntPtr]::Zero
$utf8=New-Object Text.UTF8Encoding($false)
New-Item -ItemType Directory -Path $OutDir -Force|Out-Null
$OutDir=(Resolve-Path -LiteralPath $OutDir).ProviderPath
$result=Join-Path $OutDir 'explorer-extract-report.json'
if(Test-Path -LiteralPath $result){throw 'Use a new extraction evidence directory'}
function flushReport {
 [IO.File]::WriteAllText($result,($report|ConvertTo-Json -Depth 8)+[Environment]::NewLine,$utf8)
}
function testPlain([string]$p){
 if((Get-Item -LiteralPath $p -Force -ErrorAction Stop).Attributes -band [IO.FileAttributes]::ReparsePoint){throw 'A private path is a reparse point'}
}
function comparablePath([string]$p) {
 $full=[IO.Path]::GetFullPath($p).TrimEnd([IO.Path]::DirectorySeparatorChar)
 # The final extraction folder does not exist yet. Expand any DOS 8.3 spelling
 # on the existing parent only and preserve the exact caller-controlled leaf.
 $parent=[IO.Path]::GetDirectoryName($full)
 $long=[G0ExtractWindows]::ParentLongPath($parent)
 if(!$long){return $null}
 return Join-Path $long ([IO.Path]::GetFileName($full))
}
function samePath([string]$x,[string]$y){
 if([string]::IsNullOrWhiteSpace($x) -or ![IO.Path]::IsPathRooted($x)){return $false}
 try{$left=comparablePath $x;$right=comparablePath $y;return [bool]($left -and $right -and $left -ieq $right)}catch{return $false}
}
function getNativeOwner([IntPtr]$h){
 try{
  $pidFound=[G0Owned]::Pid($h)
  $p=Get-Process -Id $pidFound -ErrorAction Stop
  if($p.ProcessName -notin @('explorer','dllhost')){return 0}
  if($p.Path -and $p.Path -in @((Join-Path $env:SystemRoot 'explorer.exe'),(Join-Path (Join-Path $env:SystemRoot 'System32') 'dllhost.exe'))){return [int]$pidFound}
 }catch{}
 return 0
}
function starts([scriptblock]$code,[object[]]$inputs){
 $rs=[runspacefactory]::CreateRunspace()
 $rs.ApartmentState='STA';$rs.ThreadOptions='ReuseThread';$rs.Open()
 $pw=[PowerShell]::Create();$pw.Runspace=$rs
 $null=$pw.AddScript($code.ToString())
 foreach($i in $inputs){$null=$pw.AddArgument($i)}
 $ar=$pw.BeginInvoke()
 return @{PowerShell=$pw;Async=$ar;Runspace=$rs}
}
function closeDone($job){
 if($job -and $job.Async.IsCompleted){
  try{$null=$job.PowerShell.EndInvoke($job.Async)}catch{}
  $job.PowerShell.Dispose();$job.Runspace.Dispose()
 }
}
function allowedWizardTitle([string]$title){
 return $title -match '^(Extract Compressed [(]Zipped[)] Folders|Extract All|解压缩[(]ZIP 格式[)]文件夹|解压缩 [(]ZIP 格式[)]文件夹|提取压缩[(]Zipped[)]文件夹|提取压缩文件夹|全部提取|提取所有文件)$'
}
function matchingWizard([IntPtr]$h,[string]$expectedDefault){
 if([G0Owned]::Class($h) -notin @('#32770','NativeHWNDHost')){return $null}
 $owner=getNativeOwner $h;if(!$owner){return $null}
 $title=[G0Owned]::Title($h);if(!(allowedWizardTitle $title)){return $null}
 $root=ownedView $h;if(!$root){return $null}
 # Only the wizard's destination textbox is read; never read shell list items,
 # search boxes, Explorer folder names outside our path, or any desktop/UIA tree.
 $edits=@($root.FindAll($scope::Descendants,(prop $ae::ControlTypeProperty $ct::Edit)))
 if($edits.Count -ne 1){return $null}
 $edit=$edits[0];if($edit.Current.IsPassword -or $edit.Current.IsOffscreen -or !$edit.Current.IsEnabled){return $null}
 $pattern=$edit.GetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern)
 if($pattern.Current.IsReadOnly -or !(samePath $pattern.Current.Value $expectedDefault)){return $null}
 $action=@(knownButtons $root | Where-Object {$_.Current.IsEnabled -and !$_.Current.IsOffscreen -and (actionLabel $_.Current.Name) -match '^(Extract|提取|解压缩|解压)$'})
 if($action.Count -ne 1){return $null}
 return @{root=$root;title=$title;pid=$owner;edit=$pattern;button=$action[0]}
}
try {
 $base=(Resolve-Path -LiteralPath $env:RUNNER_TEMP).ProviderPath.TrimEnd([IO.Path]::DirectorySeparatorChar)
 $Zip=(Resolve-Path -LiteralPath $Zip).ProviderPath
 $Destination=[IO.Path]::GetFullPath($Destination)
 if([IO.Path]::GetFileName($Zip) -cne '待测 少女计划.zip' -or [IO.Path]::GetFileName($Destination) -cne '资源管理器 正式解压'){throw 'Unexpected isolated archive or target filename'}
 $arena=[IO.Path]::GetDirectoryName($Zip)
 if($arena -ine [IO.Path]::GetDirectoryName($Destination) -or [IO.Path]::GetDirectoryName($arena) -ine $base -or [IO.Path]::GetFileName($arena) -notmatch '^g0-ordinary-explorer-[a-fA-F0-9-]{32,36}$'){throw 'Test paths must share the dedicated GUID directory under RUNNER_TEMP'}
 if($arena -match '[^ -~]'){throw 'The parent of the Chinese archive must contain ASCII only'}
 testPlain $arena;testPlain $Zip
 if((Test-Path -LiteralPath $Destination) -or !(Test-Path -LiteralPath $Zip -PathType Leaf)){throw 'Target must not exist and archive must be a regular file'}
 $report.archiveSha256=(Get-FileHash -LiteralPath $Zip -Algorithm SHA256).Hash.ToLowerInvariant()
 if($report.archiveSha256 -cne $expectedHash){throw 'Immutable distribution ZIP SHA-256 differs'}
 $expectedDefault=Join-Path $arena ([IO.Path]::GetFileNameWithoutExtension($Zip))
 if(Test-Path -LiteralPath $expectedDefault){throw 'Private default extraction path unexpectedly exists'}
 $report.phase='load-shell-window-probe';flushReport
 . (Join-Path $PSScriptRoot 'owned-windows.ps1')
 Add-Type -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;
public static class G0ExtractWindows {
 delegate bool Walk(IntPtr h,IntPtr unused);
 [DllImport("user32.dll")] static extern bool EnumWindows(Walk walk,IntPtr unused);
 [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr hwnd);
 [DllImport("kernel32.dll", CharSet=CharSet.Unicode, ExactSpelling=true)] static extern uint GetLongPathNameW(string input,StringBuilder result,uint count);
 public static string ParentLongPath(string input){
  if(String.IsNullOrEmpty(input))return null;
  var b=new StringBuilder(32768);uint n=GetLongPathNameW(input,b,(uint)b.Capacity);
  return n>0&&n<(uint)b.Capacity?b.ToString():null;
 }
 public static IntPtr[] Visible(){
  var found=new List<IntPtr>();
  EnumWindows((h,x)=>{if(IsWindowVisible(h))found.Add(h);return true;},IntPtr.Zero);
  return found.ToArray();
 }
}
'@
 $baseline=New-Object 'System.Collections.Generic.HashSet[System.Int64]'
 foreach($w in [G0ExtractWindows]::Visible()){$null=$baseline.Add($w.ToInt64())}
 $report.phase='invoke-built-in-explorer-verb';flushReport
 # Separate STA: an OS shell extension is allowed to wait until its dialog closes.
 $worker=starts {
  param($parent,$leaf)
  $ErrorActionPreference='Stop'
  $sh=New-Object -ComObject Shell.Application
  $folder=$sh.NameSpace([string]$parent);if(!$folder){return 'no-folder'}
  $item=$folder.ParseName([string]$leaf);if(!$item){return 'no-archive'}
  foreach($verb in $item.Verbs()){
   $label=([string]$verb.Name).Replace('&','').Trim()
   if($label -match '^(Extract All|全部提取|提取全部|提取所有文件|解压全部)(?:[.…]+)?$'){
    $verb.DoIt();return 'verb-called'
   }
  }
  return 'no-verb'
 } @($arena,[IO.Path]::GetFileName($Zip))
 $dispatch='Shell.Application FolderItem Extract All verb'
 $shellStart=[datetime]::UtcNow
 $deadline=$shellStart.AddSeconds(28)
 $candidate=$null
 do{
  foreach($w in [G0ExtractWindows]::Visible()){
   if($baseline.Contains($w.ToInt64())){continue}
   try{$info=matchingWizard $w $expectedDefault}catch{continue}
   if($info){$candidate=$info;$verifiedDialog=$w;$boundPid=$info.pid;break}
  }
  if($candidate){break}
  if($worker -and $worker.Async.IsCompleted -and $openedSource -eq [IntPtr]::Zero){
   $outcome=@($worker.PowerShell.EndInvoke($worker.Async))|Select-Object -Last 1
   $methodEnded=[string]$outcome
   $worker.PowerShell.Dispose();$worker.Runspace.Dispose();$worker=$null
   if($methodEnded -ne 'verb-called'){
    # Alternative entry to exactly the same native feature: open this private
    # ZIP as an Explorer folder and invoke its actual Extract All toolbar button.
    $dispatch='Explorer private ZIP folder toolbar Extract All'
    $b=New-Object -ComObject Shell.Application;$b.Explore($Zip)
    $openedSource=[IntPtr](-1)
    $report.phase='find-private-archive-toolbar';flushReport
   }
  }
  if($openedSource -eq [IntPtr](-1)){
   foreach($itemWindow in $b.Windows()){
    try{
     $h=[IntPtr][long]$itemWindow.HWND
     if($baseline.Contains($h.ToInt64()) -or [G0Owned]::Class($h) -ne 'CabinetWClass' -or !(getNativeOwner $h)){continue}
     if(!$itemWindow.LocationURL -or !(samePath ([uri]$itemWindow.LocationURL).LocalPath $Zip)){continue}
     $view=ownedView $h
     $buttons=@(knownButtons $view|Where-Object {$_.Current.IsEnabled -and !$_.Current.IsOffscreen -and (actionLabel $_.Current.Name) -match '^(Extract All|全部提取|提取全部|提取所有文件|解压全部)(?:[.…]+)?$'})
     if($buttons.Count -ne 1){continue}
     $buttons[0].GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke()
     $openedSource=$h;break
    }catch{}
   }
  }
  Start-Sleep -Milliseconds 180
 }while([datetime]::UtcNow -lt $deadline)
 if(!$candidate){
  $report.status='gui-unavailable';$exitCode=2
  throw 'No newly visible Explorer extraction wizard matched the private archive default'
 }
 $report.phase='verify-wizard-destination';$report.action=[ordered]@{method=$dispatch;class=[G0Owned]::Class($verifiedDialog);title=$candidate.title;defaultPathVerified=$true;actionLabel=(actionLabel $candidate.button.Current.Name);destinationReadBackVerified=$false;actionPosted=$false;privateNewWindow=$true;verifiedExplorerHost=$true;firstWizardMs=[int]([datetime]::UtcNow-$shellStart).TotalMilliseconds}
 flushReport
 # Verify that only this matched wizard receives the destination change.
 if((getNativeOwner $verifiedDialog) -ne $boundPid -or !(samePath $candidate.edit.Current.Value $expectedDefault)){throw 'Matched extraction dialog no longer has the exact private default'}
 $report.screenshot=titleProof $verifiedDialog $boundPid (Join-Path $OutDir 'explorer-wizard') 0
 $candidate.edit.SetValue($Destination)
 if(!(samePath $candidate.edit.Current.Value $Destination)){throw 'The wizard did not retain the requested private target'}
 $report.action.destinationReadBackVerified=$true
 $report.phase='click-native-extract';flushReport
 $buttonHwnd=[IntPtr][int]$candidate.button.Current.NativeWindowHandle
 if($buttonHwnd -ne [IntPtr]::Zero -and [G0Owned]::Pid($buttonHwnd) -eq $boundPid -and [G0Owned]::Class($buttonHwnd) -eq 'Button'){
  if(![G0Owned]::PostMessageW($buttonHwnd,0xF5,[IntPtr]::Zero,[IntPtr]::Zero)){throw 'Could not click the verified native Extract action'}
 }else{
  $wizardAction=starts {
   param($hwnd,$owner)
   Add-Type -AssemblyName UIAutomationClient,UIAutomationTypes
   $ae=[System.Windows.Automation.AutomationElement];$ct=[System.Windows.Automation.ControlType];$scope=[System.Windows.Automation.TreeScope]
   $window=$ae::FromHandle([IntPtr][long]$hwnd);if(!$window -or $window.Current.ProcessId -ne $owner){throw 'Wizard owner changed'}
   $condition=New-Object System.Windows.Automation.PropertyCondition($ae::ControlTypeProperty,$ct::Button)
   $action=@($window.FindAll($scope::Descendants,$condition)|Where-Object {$_.Current.IsEnabled -and !$_.Current.IsOffscreen -and $_.Current.Name.Replace('&','').Trim() -match '^(Extract|提取|解压缩|解压)$'})
   if($action.Count -ne 1){throw 'No unique verified Extract action'}
   $action[0].GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke()
  } @($verifiedDialog.ToInt64(),$boundPid)
 }
 $report.action.actionPosted=$true
 $report.phase='observe-extraction';flushReport
 $exe=Join-Path $Destination '少女计划.exe';$asar=Join-Path $Destination 'resources/app.asar';$manifest=Join-Path $Destination 'resources/game-assets/manifest.json'
 $previous=$null;$stable=0;$waitEnd=[datetime]::UtcNow.AddSeconds(105)
 do {
  if(![G0Owned]::IsWindowVisible($verifiedDialog)){$report.wizardClosed=$true}
  if($report.wizardClosed -and (Test-Path -LiteralPath $exe -PathType Leaf) -and (Test-Path -LiteralPath $asar -PathType Leaf) -and (Test-Path -LiteralPath $manifest -PathType Leaf)){
   $sig=(@(Get-Item -LiteralPath @($exe,$asar,$manifest)|ForEach-Object {"$($_.Length):$($_.LastWriteTimeUtc.Ticks)"}) -join ';')
   if($sig -eq $previous){$stable++}else{$stable=0;$previous=$sig}
   if($stable -ge 4){$report.targetFilesStable=$true;break}
  }
  Start-Sleep -Milliseconds 525
 }while([datetime]::UtcNow -lt $waitEnd)
 if(!$report.targetFilesStable){throw 'Explorer extraction did not produce stable required files after the expected wizard closed'}
 foreach($p in @($Destination,(Join-Path $Destination 'resources'),(Join-Path $Destination 'resources/game-assets'),$exe,$asar,$manifest)){testPlain $p}
 $report.extractedGameRelativePath='少女计划.exe';$report.extractedAsarRelativePath='resources/app.asar'
 $report.status='pass';$report.phase='complete';$exitCode=0
}catch {
 $reason=$_.Exception.Message
 if($reason -match '^(Unexpected isolated.*|Test paths must share.*|The parent of the Chinese archive.*|Target must not exist.*|A private path is a reparse point|Immutable distribution ZIP SHA-256 differs|Private default extraction path unexpectedly exists|No newly visible Explorer extraction wizard.*|Matched extraction dialog.*|The wizard did not retain.*|Could not click the verified native.*|Explorer extraction did not produce.*)$'){$report.failure=$reason}else{$report.failure=$_.Exception.GetType().Name}
}finally{
 # Never close guessed/existing Explorer windows. A still-visible, previously
 # matched wizard is ours and may be closed on failure without any dialog input.
 if($exitCode -ne 0 -and $verifiedDialog -ne [IntPtr]::Zero -and (getNativeOwner $verifiedDialog) -eq $boundPid -and (allowedWizardTitle ([G0Owned]::Title($verifiedDialog)))){
  $null=[G0Owned]::PostMessageW($verifiedDialog,0x10,[IntPtr]::Zero,[IntPtr]::Zero)
 }
 closeDone $worker;closeDone $wizardAction
 $report.finishedUtc=[datetime]::UtcNow.ToString('o');flushReport
 [Console]::Out.WriteLine($report.status)
}
exit $exitCode
