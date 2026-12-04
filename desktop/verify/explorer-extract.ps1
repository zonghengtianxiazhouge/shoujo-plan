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
$report=[ordered]@{schema=3;status='failed-or-unverified';phase='validate-input';startedUtc=[datetime]::UtcNow.ToString('o');archiveSha256=$null;action=$null;screenshot=$null;extractedGameRelativePath=$null;extractedAsarRelativePath=$null;wizardClosed=$false;targetFilesStable=$false;failure=$null;shell=[ordered]@{verbDisposition='not-started';verbCount=0;dispatch='independent-powershell-process';sourceVerified=$false;elapsedMs=0};wizardProbe=[ordered]@{uniqueMatchFound=$false;ambiguousPolls=0;trustedCandidates=@()}}
$exitCode=1;$verbChild=$null;$arena=$null;$verifiedDialog=[IntPtr]::Zero;$boundPid=0;$shellStart=$null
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
  if(!$script:verbChild -or $script:verbChild.HasExited){return $null}
  $pidFound=[G0Owned]::Pid($h)
  if($pidFound -ne $script:verbChild.Id){return $null}
  $p=Get-Process -Id $pidFound -ErrorAction Stop
  if($p.SessionId -ne $script:ownSession -or $p.StartTime -ne $script:verbChild.StartTime -or !$p.Path){return $null}
  $long=[G0ExtractWindows]::ParentLongPath([IO.Path]::GetFullPath($p.Path))
  if($long -and $long -ieq $script:ownExe){return @{pid=[int]$pidFound;kind='independent-powershell-child'}}
 }catch{}
 return $null
}
function allowedWizardTitle([string]$title){
 return $title -match '^(?:Extract Compressed [(]Zipped[)] Folders|Select a Destination and Extract Files|Extract All|解压缩\s*[(（]ZIP\s*格式[)）]\s*文件夹|提取压缩\s*[(（](?:Zipped|ZIP\s*格式)[)）]\s*文件夹|提取压缩文件夹|选择目标并提取文件|全部提取|提取所有文件|解压缩文件夹|解压缩向导)$'
}
$actionExpr='^(?:Extract|提取|解压缩|解压)(?:[.…]+)?$'
$toolbarExpr='^(?:Extract All|全部提取|提取全部|提取所有文件|解压全部|全部解压缩)(?:[.…]+)?$'
$wizardClasses=@('#32770','NativeHWNDHost','Window','ApplicationFrameWindow','Xaml_WindowedPopupClass','Windows.UI.Core.CoreWindow','CabinetWClass','ExplorerWClass','DirectUIHWND','DUIViewWndClassName')
# Count only controls inside the positively bound, exact wizard title. Any field
# value observed here is compared against private inputs and never reported.
$observations=[ordered]@{}
function rawControls($root){
 $walker=[System.Windows.Automation.TreeWalker]::RawViewWalker
 $q=New-Object 'System.Collections.Generic.Queue[System.Windows.Automation.AutomationElement]'
 $q.Enqueue($root);$left=120
 while($q.Count -and $left -gt 0){
  $node=$q.Dequeue()
  try{
   for($next=$walker.GetFirstChild($node);$next -and $left -gt 0;$next=$walker.GetNextSibling($next)){
    $left--
    if($next.Current.ControlType -in @($ct::Edit,$ct::Button)){$next}
    $q.Enqueue($next)
   }
  }catch{}
 }
}
function boundWizard([IntPtr]$h) {
 $owner=getNativeOwner $h
 if(!$owner -or $baseline.Contains($h.ToInt64()) -or ![G0Owned]::IsWindowVisible($h)){return $null}
 if([G0Owned]::Class($h) -notin $wizardClasses -or !(allowedWizardTitle ([G0Owned]::Title($h)))){return $null}
 return $owner
}
function editValue($match){
 if($match.nativeEdit){return [G0Owned]::ControlText($match.nativeEdit)}
 return [string]$match.edit.Current.Value
}
function observeWizard([IntPtr]$h,[string]$class,$owner,[string]$expectedDefault,[string]$destination){
 $title=[G0Owned]::Title($h)
 $d=[ordered]@{owner=$owner.kind;class=$class;title=$title;knownTitle=$true;
   uiAvailable=$false;visibleEditCount=0;writableEditCount=0;visibleButtonCount=0;extractButtonCount=0;
   privateDefaultMatches=0;privateDestinationMatches=0;qualifies=$false;rawControlCount=0;
   nativeDescendants=0;nativeEditCount=0;nativeExtractCount=0;nativePrivateDefaultMatches=0;
   nativePrivateDestinationMatches=0;nativeControls=@()}
 $match=$null
 try{
  $root=ownedView $h
  if($root -and $root.Current.ProcessId -eq $owner.pid){
   $d.uiAvailable=$true
   $all=@(knownButtons $root | Where-Object {$_.Current.IsEnabled -and !$_.Current.IsOffscreen})
   $visible=@($root.FindAll($scope::Descendants,(prop $ae::ControlTypeProperty $ct::Edit))|Where-Object {$_.Current.IsEnabled -and !$_.Current.IsOffscreen -and !$_.Current.IsPassword})
   if(!$visible.Count -or !$all.Count) {
    $raw=@(rawControls $root);$d.rawControlCount=$raw.Count
    if(!$visible.Count){$visible=@($raw|Where-Object {$_.Current.ControlType -eq $ct::Edit -and $_.Current.IsEnabled -and !$_.Current.IsOffscreen -and !$_.Current.IsPassword})}
    if(!$all.Count){$all=@($raw|Where-Object {$_.Current.ControlType -eq $ct::Button -and $_.Current.IsEnabled -and !$_.Current.IsOffscreen})}
   }
   $d.visibleButtonCount=$all.Count;$d.visibleEditCount=$visible.Count
   $actions=@($all|Where-Object {(actionLabel $_.Current.Name) -match $actionExpr})
   $d.extractButtonCount=$actions.Count;$matched=@()
   foreach($e in $visible){
    try{
     $pattern=$e.GetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern)
     if($pattern.Current.IsReadOnly){continue}
     $d.writableEditCount++;$value=[string]$pattern.Current.Value
     if(samePath $value $expectedDefault){$d.privateDefaultMatches++;$matched+=@($pattern)}
     if(samePath $value $destination){$d.privateDestinationMatches++}
    }catch{}
   }
   if($matched.Count -eq 1 -and $actions.Count -eq 1){
    $match=@{root=$root;title=$title;titleKnown=$true;pid=$owner.pid;kind=$owner.kind;edit=$matched[0];button=$actions[0];
      hwnd=$h;actionLabel=(actionLabel $actions[0].Current.Name);adapter='cross-process-uia'}
   }
  }
 }catch{}
 # Legacy controls inside a UIA bridge can be absent from both views.
 $nativeEdit=@();$nativeButton=@()
 foreach($c in [G0Owned]::Children($h)){
  if([G0Owned]::Pid($c) -ne $owner.pid){continue}
  $d.nativeDescendants++
  $type=[G0Owned]::Class($c);$shown=[G0Owned]::IsWindowVisible($c)
  if($d.nativeControls.Count -lt 24){
   $safe=if($type -in @('Button','Edit','ComboBox','ComboBoxEx32','Static','#32770','DirectUIHWND','DUIViewWndClassName','NativeHWNDHost','CtrlNotifySink','SysLink','ScrollBar')){$type}else{'other'}
   $d.nativeControls+=@(@{class=$safe;id=[G0Owned]::GetDlgCtrlID($c);displayed=$shown})
  }
  if(!$shown -or ![G0Owned]::IsWindowEnabled($c)){continue}
  if($type -eq 'Edit' -and !([G0Owned]::GetWindowLongW($c,-16) -band 0x20)){
   $d.nativeEditCount++;$value=[G0Owned]::ControlText($c)
   if(samePath $value $expectedDefault){$d.nativePrivateDefaultMatches++;$nativeEdit+=@($c)}
   if(samePath $value $destination){$d.nativePrivateDestinationMatches++}
  }
  if($type -eq 'Button' -and (actionLabel ([G0Owned]::ControlText($c))) -match $actionExpr){$d.nativeExtractCount++;$nativeButton+=@($c)}
 }
 if(!$match -and $nativeEdit.Count -eq 1 -and $nativeButton.Count -eq 1){
  $match=@{title=$title;titleKnown=$true;pid=$owner.pid;kind=$owner.kind;nativeEdit=$nativeEdit[0];nativeButton=$nativeButton[0];
    hwnd=$h;actionLabel=(actionLabel ([G0Owned]::ControlText($nativeButton[0])));adapter='scoped-win32-descendants'}
 }
 $d.qualifies=[bool]$match
 $key=[string]$h.ToInt64()
 if($observations.Contains($key) -or $observations.Count -lt 20){
  $before=$observations[$key]
  if($before){
   foreach($f in @('visibleEditCount','writableEditCount','visibleButtonCount','extractButtonCount','privateDefaultMatches','privateDestinationMatches',
     'rawControlCount','nativeDescendants','nativeEditCount','nativeExtractCount','nativePrivateDefaultMatches','nativePrivateDestinationMatches')){
    $d[$f]=[Math]::Max([int]$before[$f],[int]$d[$f])
   }
   if($before.nativeControls.Count -gt $d.nativeControls.Count){$d.nativeControls=$before.nativeControls}
   $d.uiAvailable=$d.uiAvailable -or $before.uiAvailable
  }
  $observations[$key]=$d
 }
 return $match
}
function snapshotWizard($boundHandles) {
 # PrintWindow captures only this positively attributed wizard in the
 # disposable test VM. Never copy the actual desktop or its other windows.
 if($boundHandles.Count -ne 1){return $null}
 $h=$boundHandles[0];$o=boundWizard $h
 if(!$o -or !$report.shell.sourceVerified){return $null}
 return titleProof $h $o.pid (Join-Path $OutDir 'explorer-private-wizard') 0 760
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
 $baseline=New-Object 'System.Collections.Generic.HashSet[System.Int64]'
 foreach($w in [G0ExtractWindows]::Visible()){$null=$baseline.Add($w.ToInt64())}
 $report.phase='invoke-built-in-explorer-verb';$report.shell.verbDisposition='in-progress';flushReport
 $shellStart=[datetime]::UtcNow
 # Run Shell.Application in a separate STA process, avoiding UIA same-process reentry.
 $cfg=@{parent=$arena;leaf=[IO.Path]::GetFileName($Zip);zip=$Zip;hash=$expectedHash;wanted=$toolbarExpr}|ConvertTo-Json -Compress
 $encodedCfg=[Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($cfg))
 $prefix='$'+"cfg=[Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('$encodedCfg'))|ConvertFrom-Json"
 $body={
  $ErrorActionPreference='Stop'
  function emit($tag,$n,$verified){[Console]::Out.WriteLine((@{state=$tag;count=$n;sourceVerified=$verified}|ConvertTo-Json -Compress));[Console]::Out.Flush()}
  try{
   if($env:GITHUB_ACTIONS -ne 'true' -or $env:RUNNER_ENVIRONMENT -ne 'github-hosted' -or $env:RUNNER_OS -ne 'Windows'){exit 2}
   if((Get-FileHash -LiteralPath $cfg.zip -Algorithm SHA256).Hash -ine $cfg.hash){emit 'input-changed' 0 $false;exit 2}
   $sh=New-Object -ComObject Shell.Application
   $folder=$sh.NameSpace([string]$cfg.parent);if(!$folder){emit 'no-folder' 0 $false;exit 2}
   $item=$folder.ParseName([string]$cfg.leaf)
   if(!$item -or [IO.Path]::GetFullPath([string]$item.Path) -ine $cfg.zip){emit 'no-verified-archive' 0 $false;exit 2}
   $verbs=@($item.Verbs());$buttons=@($verbs|Where-Object {([string]$_.Name).Replace('&','').Trim() -match $cfg.wanted})
   if($buttons.Count -ne 1){emit $(if($buttons.Count){'ambiguous-verb'}else{'no-verb'}) $verbs.Count $true;exit 2}
   emit 'dispatching-verified-archive-verb' $verbs.Count $true
   $buttons[0].DoIt()
   emit 'verb-returned' $verbs.Count $true
   # Keep this process alive if DoIt returns before its native wizard closes.
   Start-Sleep -Seconds 165
  }catch{emit 'invoke-error' 0 $false;exit 2}
 }
 $command=[Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes($prefix+[Environment]::NewLine+$body.ToString()))
 $verbPipe=Join-Path $arena 'explorer-verb.private.log';$verbErrors=Join-Path $arena 'explorer-verb.private.stderr'
 $script:verbChild=Start-Process -FilePath $mine.Path -ArgumentList @('-NoProfile','-NonInteractive','-STA','-EncodedCommand',$command) -NoNewWindow -RedirectStandardOutput $verbPipe -RedirectStandardError $verbErrors -PassThru
 $dispatch='Shell.Application FolderItem Extract All verb (isolated child STA process)'
 $deadline=$shellStart.AddSeconds(40)
 $candidate=$null;$boundHandles=@()
 do{
  try{
   if(Test-Path -LiteralPath $verbPipe){
    $last=Get-Content -LiteralPath $verbPipe -Tail 1 -ErrorAction Stop|ConvertFrom-Json
    if($last.state -in @('input-changed','no-folder','no-verified-archive','no-verb','ambiguous-verb','invoke-error','dispatching-verified-archive-verb','verb-returned')){
     $report.shell.verbDisposition=$last.state;$report.shell.verbCount=[Math]::Min([int]$last.count,500)
     if($last.sourceVerified -and $last.state -in @('dispatching-verified-archive-verb','verb-returned')){$report.shell.sourceVerified=$true}
    }
   }
  }catch{}
  $matches=@();$boundHandles=@()
  if($report.shell.sourceVerified) {
   foreach($w in [G0ExtractWindows]::Visible()){
    $owner=boundWizard $w;if(!$owner){continue}
    $boundHandles+=@($w)
    $found=observeWizard $w ([G0Owned]::Class($w)) $owner $expectedDefault $Destination
    if($found){$matches+=@($found)}
   }
  }
  if($boundHandles.Count -eq 1 -and $matches.Count -eq 1){
   $candidate=$matches[0];$verifiedDialog=$candidate.hwnd;$boundPid=$candidate.pid
   $report.wizardProbe.uniqueMatchFound=$true
   break
  }
  if($boundHandles.Count -gt 1 -or $matches.Count -gt 1){$report.wizardProbe.ambiguousPolls++}
  if($script:verbChild.HasExited -and !$boundHandles.Count){break}
  Start-Sleep -Milliseconds 180
 }while([datetime]::UtcNow -lt $deadline)
 if(!$candidate){
  $report.screenshot=snapshotWizard $boundHandles
  $report.status='gui-unavailable';$exitCode=2
  throw 'No newly visible Explorer extraction wizard matched the private archive default'
 }
 $report.phase='verify-wizard-destination';$report.action=[ordered]@{method=$dispatch;class=[G0Owned]::Class($verifiedDialog);title=$candidate.title;titleRecognized=$candidate.titleKnown;owner=$candidate.kind;defaultPathVerified=$true;actionLabel=$candidate.actionLabel;adapter=$candidate.adapter;destinationReadBackVerified=$false;actionPosted=$false;privateNewWindow=$true;verifiedExplorerHost=$true;firstWizardMs=[int]([datetime]::UtcNow-$shellStart).TotalMilliseconds}
 flushReport
 # Verify that only this matched wizard receives the destination change.
 if((boundWizard $verifiedDialog).pid -ne $boundPid -or !(samePath (editValue $candidate) $expectedDefault)){throw 'Matched extraction dialog no longer has the exact private default'}
 $report.screenshot=snapshotWizard $boundHandles
 if($candidate.nativeEdit){
  if($candidate.nativeEdit -notin [G0Owned]::Children($verifiedDialog) -or ![G0Owned]::SetFileName($candidate.nativeEdit,$Destination)){throw 'The wizard did not retain the requested private target'}
 }else{$candidate.edit.SetValue($Destination)}
 if(!(samePath (editValue $candidate) $Destination)){throw 'The wizard did not retain the requested private target'}
 $report.action.destinationReadBackVerified=$true
 $report.phase='click-native-extract';flushReport
 if((boundWizard $verifiedDialog).pid -ne $boundPid){throw 'Matched extraction dialog owner changed after verification'}
 $buttonHwnd=if($candidate.nativeButton){$candidate.nativeButton}else{[IntPtr][int]$candidate.button.Current.NativeWindowHandle}
 if($buttonHwnd -ne [IntPtr]::Zero -and [G0Owned]::Pid($buttonHwnd) -eq $boundPid -and [G0Owned]::Class($buttonHwnd) -eq 'Button' -and $buttonHwnd -in [G0Owned]::Children($verifiedDialog) -and (actionLabel ([G0Owned]::ControlText($buttonHwnd))) -match $actionExpr){
  if(![G0Owned]::PostMessageW($buttonHwnd,0xF5,[IntPtr]::Zero,[IntPtr]::Zero)){throw 'Could not click the verified native Extract action'}
 }else{
  if(!$candidate.button){throw 'Could not click the verified native Extract action'}
  $candidate.button.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke()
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
     ((samePath (editValue $candidate) $expectedDefault) -or (samePath (editValue $candidate) $Destination))){
   $null=[G0Owned]::PostMessageW($verifiedDialog,0x10,[IntPtr]::Zero,[IntPtr]::Zero)
  }
 }catch{}
 try{if($script:verbChild -and !$script:verbChild.HasExited){$script:verbChild.Kill();$null=$script:verbChild.WaitForExit(2000)}}catch{}
 if($shellStart){$report.shell.elapsedMs=[int]([datetime]::UtcNow-$shellStart).TotalMilliseconds}
 $report.wizardProbe.trustedCandidates=@($observations.Values)
 $report.finishedUtc=[datetime]::UtcNow.ToString('o');flushReport
 [Console]::Out.WriteLine($report.status)
}
exit $exitCode
