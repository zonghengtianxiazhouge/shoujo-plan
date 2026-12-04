param([Parameter(Mandatory=$true)][int]$GamePid,[ValidateSet('reopen','inspect')][string]$Mode='reopen')
$ErrorActionPreference='Stop'
[Console]::OutputEncoding=New-Object Text.UTF8Encoding($false)
. (Join-Path $PSScriptRoot 'owned-windows.ps1')
if($GamePid -lt 1){throw 'Invalid game PID'}
$deadline=[DateTime]::UtcNow.AddSeconds($(if($Mode -eq 'reopen'){12}else{1}))
do {
 foreach($h in [G0Owned]::Roots($GamePid)){
  if(![G0Owned]::Owned($h,$GamePid) -or ![G0Owned]::IsWindowVisible($h)){continue}
  $title=[G0Owned]::Title($h)
  if($Mode -eq 'inspect' -and $title -in @('导出 JSON 文件','读取 JSON 文件','Open','打开','Save As','另存为','游戏画面已停止')){
   [pscustomobject]@{unexpected=$title;owned=$true}|ConvertTo-Json -Compress;exit 0
  }
  if($Mode -ne 'reopen' -or $title -cne '游戏画面已停止'){continue}
  $ui=ownedView $h
  foreach($button in (knownButtons $ui)){
   if($button.Current.IsEnabled -and !$button.Current.IsOffscreen -and (actionLabel $button.Current.Name) -ceq '重新打开'){
    if(![G0Owned]::Owned($h,$GamePid)){continue}
    try {
     $button.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke()
     [pscustomobject]@{title=$title;button='重新打开';owned=$true;action='UIA Invoke'}|ConvertTo-Json -Compress;exit 0
    }catch{}
   }
  }
  foreach($c in [G0Owned]::Children($h)){
   if([G0Owned]::Class($c) -ne 'Button' -or ![G0Owned]::IsWindowEnabled($c) -or ![G0Owned]::IsWindowVisible($c)){continue}
   if((actionLabel ([G0Owned]::ControlText($c))) -ceq '重新打开' -and
     [G0Owned]::Owned($h,$GamePid) -and [G0Owned]::PostMessageW($c,0xF5,[IntPtr]::Zero,[IntPtr]::Zero)){
    [pscustomobject]@{title=$title;button='重新打开';owned=$true;action='Win32 BM_CLICK'}|ConvertTo-Json -Compress;exit 0
   }
  }
 }
 Start-Sleep -Milliseconds 140
}while([DateTime]::UtcNow -lt $deadline)
if($Mode -eq 'inspect'){[pscustomobject]@{unexpected=$null;owned=$true}|ConvertTo-Json -Compress;exit 0}
[pscustomobject]@{error='Expected owned recovery window and exact Reopen button were not both present';ownedWindows=@(evidence ([G0Owned]::Roots($GamePid)) $GamePid)}|ConvertTo-Json -Depth 4 -Compress
