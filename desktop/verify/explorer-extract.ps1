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
$report=[ordered]@{schema=2;status='failed-or-unverified';phase='validate-input';startedUtc=[datetime]::UtcNow.ToString('o');archiveSha256=$null;action=$null;screenshot=$null;extractedGameRelativePath=$null;extractedAsarRelativePath=$null;wizardClosed=$false;targetFilesStable=$false;failure=$null;shell=[ordered]@{verbDisposition='not-started';verbCount=0;toolbarDisposition='not-attempted';elapsedMs=0};wizardProbe=[ordered]@{uniqueMatchFound=$false;ambiguousPolls=0;trustedCandidates=@()}}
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
  $pidFound=[G0Owned]::Pid($h);if(!$pidFound){return $null}
  $p=Get-Process -Id $pidFound -ErrorAction Stop
  if($p.SessionId -ne $script:ownSession -or !$p.Path -or ![IO.Path]::IsPathRooted($p.Path)){return $null}
  $long=[G0ExtractWindows]::ParentLongPath([IO.Path]::GetFullPath($p.Path))
  if(!$long){return $null}
  if([int]$pidFound -eq $PID -and $long -ieq $script:ownExe){return @{pid=[int]$pidFound;kind='invoking-powershell'}}
  if($script:allowedExecutables.ContainsKey($long)){return @{pid=[int]$pidFound;kind=$script:allowedExecutables[$long]}}
 }catch{}
 return $null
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
 return $title -match '^(?:Extract Compressed [(]Zipped[)] Folders|Select a Destination and Extract Files|Extract All|解压缩\s*[(（]ZIP\s*格式[)）]\s*文件夹|提取压缩\s*[(（](?:Zipped|ZIP\s*格式)[)）]\s*文件夹|提取压缩文件夹|选择目标并提取文件|全部提取|提取所有文件|解压缩文件夹|解压缩向导)$'
}
$actionExpr='^(?:Extract|提取|解压缩|解压)(?:[.…]+)?$'
$toolbarExpr='^(?:Extract All|全部提取|提取全部|提取所有文件|解压全部|全部解压缩)(?:[.…]+)?$'
$wizardClasses=@('#32770','NativeHWNDHost','Window','ApplicationFrameWindow','Xaml_WindowedPopupClass','Windows.UI.Core.CoreWindow','CabinetWClass','ExplorerWClass','DirectUIHWND','DUIViewWndClassName')
# Retain only bounded classification, never Paths, edit values, PIDs, unrelated
# window names, command lines, automation IDs, or screen content in failure logs.
$observations=[ordered]@{}
function observeWizard([IntPtr]$h,[string]$class,$owner,[string]$expectedDefault,[string]$destination){
 $title=[G0Owned]::Title($h)
 $d=[ordered]@{owner=$owner.kind;class=$class;title=$(if(allowedWizardTitle $title){$title}else{'other'});knownTitle=[bool](allowedWizardTitle $title);
   uiAvailable=$false;visibleEditCount=0;writableEditCount=0;visibleButtonCount=0;extractButtonCount=0;
   privateDefaultMatches=0;privateDestinationMatches=0;qualifies=$false}
 $match=$null
 try{
  $root=ownedView $h
  if($root -and $root.Current.ProcessId -eq $owner.pid){
   $d.uiAvailable=$true
   $all=@(knownButtons $root | Where-Object {$_.Current.IsEnabled -and !$_.Current.IsOffscreen})
   $d.visibleButtonCount=$all.Count
   $actions=@($all|Where-Object {(actionLabel $_.Current.Name) -match $actionExpr})
   $d.extractButtonCount=$actions.Count
   $visible=@($root.FindAll($scope::Descendants,(prop $ae::ControlTypeProperty $ct::Edit))|Where-Object {$_.Current.IsEnabled -and !$_.Current.IsOffscreen -and !$_.Current.IsPassword})
   $d.visibleEditCount=$visible.Count
   # Do not inspect arbitrary edits in an unrelated window, even from a
   # whitelisted host. Require an extraction-specific label or window title.
   if($d.knownTitle -or $actions.Count){
    $matched=@()
    foreach($e in $visible){
     try{
      $pattern=$e.GetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern)
      if($pattern.Current.IsReadOnly){continue}
      $d.writableEditCount++
      $value=[string]$pattern.Current.Value
      if(samePath $value $expectedDefault){$d.privateDefaultMatches++;$matched+=@($pattern)}
      if(samePath $value $destination){$d.privateDestinationMatches++}
     }catch{}
    }
    # Multiple unrelated controls are normal. Require one exact private
    # source-derived default and one exact action within the same fresh window.
    if($matched.Count -eq 1 -and $actions.Count -eq 1){
     $d.qualifies=$true
     $match=@{root=$root;title=$d.title;titleKnown=$d.knownTitle;pid=$owner.pid;kind=$owner.kind;edit=$matched[0];button=$actions[0];hwnd=$h}
    }
   }
  }
 }catch{}
 $key=[string]$h.ToInt64()
 if($observations.Contains($key) -or $observations.Count -lt 20){
  $before=$observations[$key]
  if($before){
   foreach($f in @('visibleEditCount','writableEditCount','visibleButtonCount','extractButtonCount','privateDefaultMatches','privateDestinationMatches')){
    $d[$f]=[Math]::Max([int]$before[$f],[int]$d[$f])
   }
   $d.uiAvailable=$d.uiAvailable -or $before.uiAvailable
  }
  $observations[$key]=$d
 }
 return $match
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
 $mine=Get-Process -Id $PID
 $script:ownExe=[G0ExtractWindows]::ParentLongPath([IO.Path]::GetFullPath($mine.Path));$script:ownSession=$mine.SessionId
 $script:allowedExecutables=@{}
 foreach($pair in @(
  @('explorer.exe','explorer'),
  @('System32/dllhost.exe','system32-dllhost'),
  @('System32/rundll32.exe','system32-rundll32'),
  @('SysWOW64/dllhost.exe','syswow64-dllhost'),
  @('SysWOW64/rundll32.exe','syswow64-rundll32')
 )){
  $full=[G0ExtractWindows]::ParentLongPath([IO.Path]::GetFullPath((Join-Path $env:SystemRoot $pair[0])))
  if($full){$script:allowedExecutables[$full]=$pair[1]}
 }
 $baseline=New-Object 'System.Collections.Generic.HashSet[System.Int64]'
 foreach($w in [G0ExtractWindows]::Visible()){$null=$baseline.Add($w.ToInt64())}
 $report.phase='invoke-built-in-explorer-verb';$report.shell.verbDisposition='in-progress';flushReport
 # Separate STA: a native shell extension can wait until its dialog closes.
 $shellStart=[datetime]::UtcNow
 $worker=starts {
  param($parent,$leaf,$wanted)
  $ErrorActionPreference='Stop'
  try{
   $sh=New-Object -ComObject Shell.Application
   $folder=$sh.NameSpace([string]$parent);if(!$folder){return @{state='no-folder';count=0}}
   $item=$folder.ParseName([string]$leaf);if(!$item){return @{state='no-archive';count=0}}
   $verbs=@($item.Verbs());$buttons=@($verbs|Where-Object {([string]$_.Name).Replace('&','').Trim() -match $wanted})
   if($buttons.Count -ne 1){return @{state=$(if($buttons.Count){'ambiguous-verb'}else{'no-verb'});count=$verbs.Count}}
   $buttons[0].DoIt();return @{state='verb-returned';count=$verbs.Count}
  }catch{return @{state='invoke-error';count=0}}
 } @($arena,[IO.Path]::GetFileName($Zip),$toolbarExpr)
 $dispatch='Shell.Application FolderItem Extract All verb'
 $deadline=$shellStart.AddSeconds(36)
 $fallbackAt=$shellStart.AddSeconds(9)
 $candidate=$null
 do{
  if($worker -and $worker.Async.IsCompleted){
   try{
    $outcome=@($worker.PowerShell.EndInvoke($worker.Async))|Select-Object -Last 1
    if($outcome.state -in @('no-folder','no-archive','no-verb','ambiguous-verb','invoke-error','verb-returned')){
     $report.shell.verbDisposition=$outcome.state;$report.shell.verbCount=[Math]::Min([int]$outcome.count,500)
    }else{$report.shell.verbDisposition='unexpected-return'}
   }catch{$report.shell.verbDisposition='invoke-error'}
   $worker.PowerShell.Dispose();$worker.Runspace.Dispose();$worker=$null
  }
  $matches=@()
  foreach($w in [G0ExtractWindows]::Visible()){
   if($baseline.Contains($w.ToInt64())){continue}
   $class=[G0Owned]::Class($w)
   $owner=getNativeOwner $w;if(!$owner){continue}
   if($class -notin $wizardClasses){
    $key=[string]$w.ToInt64()
    if(!$observations.Contains($key) -and $observations.Count -lt 20){$observations[$key]=@{owner=$owner.kind;class='other';title='not-inspected';uiAvailable=$false}}
    continue
   }
   $found=observeWizard $w $class $owner $expectedDefault $Destination
   if($found){$matches+=@($found)}
  }
  if($matches.Count -eq 1){
   $candidate=$matches[0];$verifiedDialog=$candidate.hwnd;$boundPid=$candidate.pid
   $report.wizardProbe.uniqueMatchFound=$true
   if($report.shell.verbDisposition -eq 'in-progress'){$report.shell.verbDisposition='wizard-observed-before-return'}
   break
  }
  if($matches.Count -gt 1){$report.wizardProbe.ambiguousPolls++}
  $strongUnresolved=@($observations.Values|Where-Object {$_.privateDefaultMatches -gt 0 -or $_.knownTitle}).Count -gt 0
  # Even a completed DoIt() only means dispatch returned, not that Explorer
  # opened its wizard. Try the actual ZIP UI once when no wizard was attributable.
  if(!$worker -and !$strongUnresolved -and $openedSource -eq [IntPtr]::Zero -and
    ($report.shell.verbDisposition -ne 'verb-returned' -or [datetime]::UtcNow -ge $fallbackAt)){
   $openedSource=[IntPtr](-1)
   try{
    $b=New-Object -ComObject Shell.Application;$b.Explore($Zip)
    $report.shell.toolbarDisposition='private-zip-explore-requested'
   }catch{$report.shell.toolbarDisposition='private-zip-explore-error';$openedSource=[IntPtr](-2)}
   $report.phase='find-private-archive-toolbar';flushReport
  }
  if($openedSource -eq [IntPtr](-1)){
   $matchingRoots=@()
   foreach($itemWindow in $b.Windows()){
    try{
     $h=[IntPtr][long]$itemWindow.HWND
     if($baseline.Contains($h.ToInt64()) -or [G0Owned]::Class($h) -ne 'CabinetWClass' -or (getNativeOwner $h).kind -ne 'explorer'){continue}
     $isPrivate=$false
     if($itemWindow.LocationURL){try{$isPrivate=samePath ([uri]$itemWindow.LocationURL).LocalPath $Zip}catch{}}
     if(!$isPrivate){try{$isPrivate=samePath $itemWindow.Document.Folder.Self.Path $Zip}catch{}}
     if(!$isPrivate){continue}
     $view=ownedView $h
     $buttons=@(knownButtons $view|Where-Object {$_.Current.IsEnabled -and !$_.Current.IsOffscreen -and (actionLabel $_.Current.Name) -match $toolbarExpr})
     $report.shell.toolbarDisposition=$(if($buttons.Count -gt 1){'ambiguous-private-toolbar-action'}elseif(!$buttons.Count){'private-zip-no-extract-action'}else{'private-zip-action-found'})
     if($buttons.Count -eq 1){$matchingRoots+=@(@{hwnd=$h;button=$buttons[0]})}
    }catch{}
   }
   if($matchingRoots.Count -eq 1 -and !$strongUnresolved){
    try{
     $entry=$matchingRoots[0];$openedSource=$entry.hwnd
     $entry.button.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke()
     $dispatch='Explorer private ZIP folder toolbar Extract All';$report.shell.toolbarDisposition='exact-native-action-invoked'
    }catch{$report.shell.toolbarDisposition='private-toolbar-invoke-error'}
   }elseif($matchingRoots.Count -gt 1){$report.shell.toolbarDisposition='ambiguous-private-archive-window'}
  }
  Start-Sleep -Milliseconds 180
 }while([datetime]::UtcNow -lt $deadline)
 if(!$candidate){
  $report.status='gui-unavailable';$exitCode=2
  throw 'No newly visible Explorer extraction wizard matched the private archive default'
 }
 $report.phase='verify-wizard-destination';$report.action=[ordered]@{method=$dispatch;class=[G0Owned]::Class($verifiedDialog);title=$candidate.title;titleRecognized=$candidate.titleKnown;owner=$candidate.kind;defaultPathVerified=$true;actionLabel=(actionLabel $candidate.button.Current.Name);destinationReadBackVerified=$false;actionPosted=$false;privateNewWindow=$true;verifiedExplorerHost=$true;firstWizardMs=[int]([datetime]::UtcNow-$shellStart).TotalMilliseconds}
 flushReport
 # Verify that only this matched wizard receives the destination change.
 if((getNativeOwner $verifiedDialog).pid -ne $boundPid -or !(samePath $candidate.edit.Current.Value $expectedDefault)){throw 'Matched extraction dialog no longer has the exact private default'}
 $report.screenshot=titleProof $verifiedDialog $boundPid (Join-Path $OutDir 'explorer-wizard') 0
 $candidate.edit.SetValue($Destination)
 if(!(samePath $candidate.edit.Current.Value $Destination)){throw 'The wizard did not retain the requested private target'}
 $report.action.destinationReadBackVerified=$true
 $report.phase='click-native-extract';flushReport
 $buttonHwnd=[IntPtr][int]$candidate.button.Current.NativeWindowHandle
 if($buttonHwnd -ne [IntPtr]::Zero -and [G0Owned]::Pid($buttonHwnd) -eq $boundPid -and [G0Owned]::Class($buttonHwnd) -eq 'Button' -and $buttonHwnd -in [G0Owned]::Children($verifiedDialog)){
  if(![G0Owned]::PostMessageW($buttonHwnd,0xF5,[IntPtr]::Zero,[IntPtr]::Zero)){throw 'Could not click the verified native Extract action'}
 }else{
  $wizardAction=starts {
   param($hwnd,$owner,$wanted)
   Add-Type -AssemblyName UIAutomationClient,UIAutomationTypes
   $ae=[System.Windows.Automation.AutomationElement];$ct=[System.Windows.Automation.ControlType];$scope=[System.Windows.Automation.TreeScope]
   $window=$ae::FromHandle([IntPtr][long]$hwnd);if(!$window -or $window.Current.ProcessId -ne $owner){throw 'Wizard owner changed'}
   $condition=New-Object System.Windows.Automation.PropertyCondition($ae::ControlTypeProperty,$ct::Button)
   $action=@($window.FindAll($scope::Descendants,$condition)|Where-Object {$_.Current.IsEnabled -and !$_.Current.IsOffscreen -and $_.Current.Name.Replace('&','').Trim() -match $wanted})
   if($action.Count -ne 1){throw 'No unique verified Extract action'}
   $action[0].GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke()
  } @($verifiedDialog.ToInt64(),$boundPid,$actionExpr)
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
 try{
  if($exitCode -ne 0 -and $verifiedDialog -ne [IntPtr]::Zero -and (getNativeOwner $verifiedDialog).pid -eq $boundPid -and
     (allowedWizardTitle ([G0Owned]::Title($verifiedDialog))) -and $candidate -and
     ((samePath $candidate.edit.Current.Value $expectedDefault) -or (samePath $candidate.edit.Current.Value $Destination))){
   $null=[G0Owned]::PostMessageW($verifiedDialog,0x10,[IntPtr]::Zero,[IntPtr]::Zero)
  }
 }catch{}
 closeDone $worker;closeDone $wizardAction
 if($shellStart){$report.shell.elapsedMs=[int]([datetime]::UtcNow-$shellStart).TotalMilliseconds}
 $report.wizardProbe.trustedCandidates=@($observations.Values)
 $report.finishedUtc=[datetime]::UtcNow.ToString('o');flushReport
 [Console]::Out.WriteLine($report.status)
}
exit $exitCode
