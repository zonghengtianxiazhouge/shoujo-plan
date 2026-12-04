param([int]$GamePid,[ValidateSet('save','open','grant','saveprobe')][string]$Kind,[string]$Path,[string]$ProofStem="")
$ErrorActionPreference='Stop';[Console]::OutputEncoding=New-Object Text.UTF8Encoding($false)
. (Join-Path $PSScriptRoot 'owned-windows.ps1')
$expected=switch($Kind){'grant'{'模型服务授权'} 'open'{'读取 JSON 文件'} default{'导出 JSON 文件'}}
if($Kind -eq 'grant' -and $Path -notmatch '^http://127\.0\.0\.1:[1-9]\d{0,4}/v1$'){throw 'Invalid loopback QA model'}
if($Kind -in @('open','save') -and (![IO.Path]::IsPathRooted($Path) -or [IO.Path]::GetExtension($Path) -ne '.json' -or [IO.Path]::GetFileName($Path) -notmatch '^(load|save)-[a-f0-9-]{36}\.json$')){throw 'Not an isolated QA save'}
function fileUiEdit($ui){
 if(!$ui){return $null};$hostControl=$ui.FindFirst($scope::Descendants,(prop $ae::AutomationIdProperty '1148'))
 if($hostControl){$e=$hostControl.FindFirst($scope::Descendants,(prop $ae::ControlTypeProperty $ct::Edit));if($e){return $e}}
 foreach($e in $ui.FindAll($scope::Descendants,(prop $ae::ControlTypeProperty $ct::Edit))){if($e.Current.Name -match '^File name|^文件名' -or $e.Current.AutomationId -eq '1001'){return $e}}
 return $null
}
function fileNativeEdit($children){
 foreach($c in $children){if([G0Owned]::Class($c) -ne 'Edit'){continue}
  $h=$c;for($i=0;$i -lt 5 -and $h -ne [IntPtr]::Zero;$i++){if([G0Owned]::GetDlgCtrlID($h) -eq 1148){return $c};$h=[G0Owned]::GetParent($h)}
 }
 return [IntPtr]::Zero
}
$last='no owned matching dialog';$seen=@();$deadline=[datetime]::UtcNow.AddSeconds(20)
do {
 $top=@([G0Owned]::Roots($GamePid));$roots=@($top)
 foreach($r in $top){foreach($c in [G0Owned]::Children($r)){if([G0Owned]::IsWindowVisible($c) -and [G0Owned]::Class($c) -in @('#32770','NativeHWNDHost','Chrome_WidgetWin_1','Window','ApplicationFrameWindow') -and [G0Owned]::Owned($c,$GamePid)){$roots+=@($c)}}};$seen=$roots
 foreach($h in $roots){
  $title=[G0Owned]::Title($h);$class=[G0Owned]::Class($h)
  # Allow a broker PID only if the modal is transitively owned by this game's HWND.
  # Never read an Edit value, item view, another program's window or an unowned popup.
  $generic=($Kind -eq 'open' -and $title -in @('Open','打开')) -or ($Kind -in @('save','saveprobe') -and $title -in @('Save As','另存为'))
  if($title -ne $expected -and !$generic){continue}
  try {
   $ui=ownedView $h;$children=@([G0Owned]::Children($h));$selected=if($Kind -eq 'grant'){'允许本次运行'}elseif($Kind -eq 'open'){'Open|打开'}elseif($Kind -eq 'saveprobe'){'Cancel|取消'}else{'Save|保存'}
   if($Kind -eq 'grant'){
    $texts=@(foreach($c in $children){if([G0Owned]::Class($c) -in @('Static','SysLink','DirectUIHWND')){[G0Owned]::ControlText($c)}})
    if($ui){$texts+=@($ui.FindAll($scope::Descendants,(prop $ae::ControlTypeProperty $ct::Text))|ForEach-Object {$_.Current.Name})}
    $detail=$texts -join [Environment]::NewLine
    if($detail -notmatch ([regex]::Escape($Path)+'(?:\s|$)') -or $detail -notmatch '协议：chat(?:\s|$)'){$last='owned consent found, but exact loopback address and protocol were not both readable';continue}
   }
   $nativeButton=[IntPtr]::Zero;$uiButton=$null
   foreach($c in $children){if([G0Owned]::Class($c) -ne 'Button' -or ![G0Owned]::IsWindowEnabled($c)){continue}
    $n=actionLabel ([G0Owned]::ControlText($c));$id=[G0Owned]::GetDlgCtrlID($c)
    if($n -match ('^(?:'+$selected+')(?:\s*[（(].*[)）])?$') -or ($Kind -ne 'grant' -and $id -eq $(if($Kind -eq 'saveprobe'){2}else{1}))){$nativeButton=$c;break}
   }
   foreach($b in (knownButtons $ui)){if(!$b.Current.IsEnabled){continue}
    $n=actionLabel $b.Current.Name;if($n -match ('^(?:'+$selected+')(?:\s*[（(].*[)）])?$') -or ($Kind -ne 'grant' -and $b.Current.AutomationId -eq $(if($Kind -eq 'saveprobe'){'2'}else{'1'}))){$uiButton=$b;break}
   }
   if(!$uiButton -and $nativeButton -eq [IntPtr]::Zero){$last='owned dialog found, expected action button not present';continue}
   if($Kind -in @('open','save')){
    $edit=fileUiEdit $ui;$done=$false
    if($edit){try{$edit.GetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern).SetValue($Path);$done=$true}catch{}}
    if(!$done){$ne=fileNativeEdit $children;if($ne -ne [IntPtr]::Zero){$done=[G0Owned]::SetFileName($ne,$Path)}}
    if(!$done){$last='owned chooser and button found but its File name edit was not identifiable';continue}
   }
   $proof='ok'
   if($Kind -eq 'saveprobe'){
    $save=$null;$cancel=$null
    foreach($c in $children){if([G0Owned]::Class($c) -eq 'Button' -and [G0Owned]::IsWindowVisible($c)){switch([G0Owned]::GetDlgCtrlID($c)){1{$save=winRect $c} 2{$cancel=winRect $c}}}}
    foreach($b in (knownButtons $ui)){if(!$b.Current.IsOffscreen){switch($b.Current.AutomationId){'1'{$save=uiBounds $b} '2'{$cancel=uiBounds $b}}}}
    $proof=[pscustomobject]@{dpi=[G0Owned]::GetDpiForWindow($h);monitor=(screenBounds $h);dialog=(winRect $h);save=$save;cancel=$cancel;buttonsVisible=[bool]($save -and $cancel);class=$class;title=(cleanTitle $title)}|ConvertTo-Json -Depth 5 -Compress
   }
   if(![G0Owned]::Owned($h,$GamePid)){continue}
   if($uiButton){try{$uiButton.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke();Write-Output $proof;exit 0}catch{}}
   if($nativeButton -ne [IntPtr]::Zero -and [G0Owned]::PostMessageW($nativeButton,0xF5,[IntPtr]::Zero,[IntPtr]::Zero)){Write-Output $proof;exit 0}
   $last='owned action could not be invoked'
  }catch{$last='native inspection error: '+$_.Exception.GetType().Name}
 }
 Start-Sleep -Milliseconds 140
}while([datetime]::UtcNow -lt $deadline)
$found=evidence $seen $GamePid
$screens=@();$idx=0;foreach($hw in $seen){if($idx -ge 3){break};$p=titleProof $hw $GamePid $ProofStem $idx;if($p){$screens+=@($p)};$idx++}
foreach($h in $seen){if([G0Owned]::Owned($h,$GamePid) -and [G0Owned]::Title($h) -eq $expected){$null=[G0Owned]::PostMessageW($h,0x10,[IntPtr]::Zero,[IntPtr]::Zero)}}
$proof=[pscustomobject]@{titlebarScreenshots=$screens;operation=$Kind;reason=$last;ownedWindows=@($found)}
[Console]::Out.WriteLine('G0-DIAG:'+($proof|ConvertTo-Json -Depth 5 -Compress));exit 3
