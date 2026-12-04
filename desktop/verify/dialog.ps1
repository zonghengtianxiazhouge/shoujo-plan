param([int]$GamePid,[ValidateSet('save','open','grant','saveprobe')][string]$Kind,[string]$Path,[string]$ProofStem="")
$ErrorActionPreference='Stop';[Console]::OutputEncoding=New-Object Text.UTF8Encoding($false)
# Record only allowlisted stage names, never a file path, edit value, shell list or endpoint.
$script:stage=$null
function stage([string]$next){
 if($next -ne $script:stage){$script:stage=$next
  if($ProofStem){[IO.File]::AppendAllText($ProofStem+'-stages.txt',$next+[Environment]::NewLine,(New-Object Text.UTF8Encoding($false)))}
 }
}
stage 'started'
. (Join-Path $PSScriptRoot 'owned-windows.ps1')
stage 'owner-probe-ready'
$expected=switch($Kind){'grant'{'模型服务授权'} 'open'{'读取 JSON 文件'} default{'导出 JSON 文件'}}
if($Kind -eq 'grant' -and $Path -notmatch '^http://127\.0\.0\.1:[1-9]\d{0,4}/v1$'){throw 'Invalid loopback QA model'}
if($Kind -in @('open','save') -and (![IO.Path]::IsPathRooted($Path) -or [IO.Path]::GetExtension($Path) -ne '.json' -or [IO.Path]::GetFileName($Path) -notmatch '^(load|save)-[a-f0-9-]{36}\.json$')){throw 'Not an isolated QA save'}
if($Kind -in @('open','save')){
 $privateDir=[IO.Path]::GetDirectoryName([IO.Path]::GetFullPath($Path))
 $privateParent=[G0Owned]::LongExistingPath([IO.Path]::GetDirectoryName($privateDir))
 $systemTemp=[G0Owned]::LongExistingPath([IO.Path]::GetTempPath())
 if($privateParent -ine $systemTemp -or
    [IO.Path]::GetFileName($privateDir) -notmatch '^shoujo-g0-[a-z0-9]+$'){throw 'Refusing an unexpected QA destination'}
 if(($Kind -eq 'open') -ne [IO.File]::Exists($Path)){throw 'Unexpected QA file existence'}
}
# The product supplies this precise default for manual export. Windows Save As
# does not share the Open dialog's 1148 control layout; filename boxes can be
# hosted in FileNameControlHost, standalone Edit, RichEdit, or editable ComboBox.
# Only a known *game-owned* Save dialog and this prefill may select an otherwise
# unnamed field. Never enumerate shell file names or record any element value.
$saveDefaults=@('少女计划-朝仓澪存档.json','少女计划-朝仓澪存档')
function defaultNative($hw){
 foreach($name in $saveDefaults){if([G0Owned]::HasExactFileName($hw,$name)){return $true}}
 return $false
}
function prefilledUI($node){
 try{
  $vp=$node.GetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern)
  if(!$vp -or $vp.Current.IsReadOnly){return $false}
  $name=$vp.Current.Value
  return [bool]($saveDefaults -contains $name)
 }catch{return $false}
}
function nativeSaveEdit($children){
 foreach($cl in @('Edit','RichEdit','ComboBox','ComboBoxEx32')){
  foreach($hw in $children){
   $kindClass=[G0Owned]::Class($hw)
   if(($cl -eq 'RichEdit' -and $kindClass -notmatch '^RichEdit') -or ($cl -ne 'RichEdit' -and $kindClass -ine $cl)){continue}
   if([G0Owned]::Owned($hw,$GamePid) -and [G0Owned]::IsWindowVisible($hw) -and [G0Owned]::IsWindowEnabled($hw) -and (defaultNative $hw)){
    stage ('matched-native-default-'+$cl+'-id'+[G0Owned]::GetDlgCtrlID($hw));return $hw
   }
  }
 }
 return [IntPtr]::Zero
}
function saveUiEdit($root){
 if(!$root){return $null}
 # One provider query for the exact controlled prefill, not repeated scans of
 # the potentially very large Shell namespace or individual UIA controls.
 $v=[System.Windows.Automation.ValuePattern]::ValueProperty
 $names=[System.Windows.Automation.OrCondition]::new((prop $v $saveDefaults[0]),(prop $v $saveDefaults[1]))
 $kinds=[System.Windows.Automation.OrCondition]::new((prop $ae::ControlTypeProperty $ct::Edit),(prop $ae::ControlTypeProperty $ct::ComboBox))
 $query=[System.Windows.Automation.AndCondition]::new($kinds,$names)
 $node=$root.FindFirst($scope::Descendants,$query)
 if($node -and (prefilledUI $node)){stage 'matched-uia-default-editable';return $node}
 return $null
}
function focusKnownFilename($h,$children){
 if($script:triedNameMnemonic -or ![G0Owned]::Owned($h,$GamePid)){return}
 foreach($c in $children){
  if([G0Owned]::Class($c) -ne 'Static'){continue}
  $label=[G0Owned]::ControlText($c)
  if($label -match '^(?:File &name|文件名\s*\([&]N\))\s*[:：]?$'){
   $script:triedNameMnemonic=$true;stage 'focus-owned-filename-mnemonic'
   $null=[G0Owned]::PostMessageW($h,0x106,[IntPtr]0x6e,[IntPtr]0x20310001);break
  }
 }
}
function noteControlShape($children){
 $bits=@(foreach($c in $children){$cl=[G0Owned]::Class($c)
  if($cl -match '^(?:Edit|RichEdit[\w.]*|ComboBox(?:Ex32)?|DirectUIHWND)$' -and [G0Owned]::IsWindowVisible($c)){
   $id=[G0Owned]::GetDlgCtrlID($c);$parentId=[G0Owned]::GetDlgCtrlID([G0Owned]::GetParent($c));$cl+':'+$id+':p'+$parentId
  }
 })
 $shape=(@($bits|Select-Object -Unique -First 16) -join ',')
 if(!$shape){$shape='no-native-edit'}
 if($ProofStem -and $shape -ne $script:lastShape){
  $script:lastShape=$shape
  [IO.File]::WriteAllText($ProofStem+'-field-shape.txt',$shape,(New-Object Text.UTF8Encoding($false)))
 }
}
function fileUiEdit($ui){
 if(!$ui){return $null};$hostControl=$ui.FindFirst($scope::Descendants,(prop $ae::AutomationIdProperty '1148'))
 if($hostControl){$e=$hostControl.FindFirst($scope::Descendants,(prop $ae::ControlTypeProperty $ct::Edit));if($e){return $e}}
 foreach($e in $ui.FindAll($scope::Descendants,(prop $ae::ControlTypeProperty $ct::Edit))){if($e.Current.Name -match '^File name|^文件名'){return $e}}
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
  # Never record an Edit value or read shell file items, another program's window or an unowned popup.
  $generic=($Kind -eq 'open' -and $title -in @('Open','打开')) -or ($Kind -in @('save','saveprobe') -and $title -in @('Save As','另存为'))
  if($title -ne $expected -and !$generic){continue}
  try {
   if($Kind -in @('open','save')){
    stage 'owned-file-dialog'
    $children=@([G0Owned]::Children($h));$accept=[IntPtr]::Zero;$ne=[IntPtr]::Zero
    if($Kind -eq 'save'){noteControlShape $children;stage 'native-control-shape-flushed';$ne=nativeSaveEdit $children}else{$ne=fileNativeEdit $children}
    foreach($c in $children){
     if([G0Owned]::Class($c) -eq 'Button' -and [G0Owned]::GetDlgCtrlID($c) -eq 1 -and [G0Owned]::IsWindowVisible($c) -and [G0Owned]::Owned($c,$GamePid)){$accept=$c;break}
    }
    if($ne -ne [IntPtr]::Zero -and [G0Owned]::Owned($ne,$GamePid)){
     stage 'file-name-edit-native'
     $verified=[G0Owned]::SetFileName($ne,$Path)
    }else{$verified=$false}
    if(!$verified -and $Kind -eq 'save'){
     # Native controls can be lazy. Prefer the label's real mnemonic and allow
     # two native-only passes before our ONE bounded external UIA attempt.
     focusKnownFilename $h $children
     $script:savePasses++
     if($script:savePasses -lt 3){$last='Waiting for native File name editor';continue}
    }
    if(!$verified -and ($Kind -ne 'save' -or !$script:triedSaveUIA)){
     stage 'search-file-name-uia'
     if($Kind -eq 'save'){$script:triedSaveUIA=$true}
     $view=ownedView $h
     if($Kind -eq 'save'){$u=saveUiEdit $view}else{$u=fileUiEdit $view}
     if($u){stage 'write-known-file-name-uia';$pattern=$u.GetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern)
      $pattern.SetValue($Path);$verified=[string]::Equals($pattern.Current.Value,$Path,[StringComparison]::OrdinalIgnoreCase)}
    }
    if(!$verified){$last='Exact QA file name did not round-trip; refusing commit';continue}
    stage 'exact-qa-file-name-confirmed'
    if(![G0Owned]::Owned($h,$GamePid)){continue}
    if($accept -ne [IntPtr]::Zero -and [G0Owned]::IsWindowEnabled($accept)){
     # Post a click to the actual verified IDOK button: synchronous UIA Invoke can
     # deadlock if Windows blocks waiting for the common file dialog to close.
     stage 'click-owned-idok'
     if(![G0Owned]::PostMessageW($accept,0xF5,[IntPtr]::Zero,[IntPtr]::Zero)){throw 'Post click failed'}
    }else{
     stage 'find-accept-uia'
     $u=ownedView $h;$btn=$u.FindFirst($scope::Descendants,(prop $ae::AutomationIdProperty '1'))
     if(!$btn -or $btn.Current.ControlType -ne $ct::Button -or !$btn.Current.IsEnabled){$last='Verified File name but actual accept button unavailable';continue}
     stage 'invoke-owned-idok-uia';$btn.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke()
    }
    $due=[datetime]::UtcNow.AddSeconds(4);do{Start-Sleep -Milliseconds 100}while([G0Owned]::IsWindowVisible($h) -and [datetime]::UtcNow -lt $due)
    if(![G0Owned]::IsWindowVisible($h)){stage 'owned-dialog-closed';Write-Output 'ok';exit 0}
    # Never accept a subsequent confirmation/overwrite prompt or another file.
    stage 'owned-dialog-did-not-close';$last='Verified accept action did not close the owned chooser';$deadline=[datetime]::UtcNow;break
   }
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
