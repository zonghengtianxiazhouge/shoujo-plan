param([int]$GamePid,[ValidateSet('save','open','grant','saveprobe')][string]$Kind,[string]$Path,[string]$ProofStem="")
$ErrorActionPreference='Stop';[Console]::OutputEncoding=New-Object Text.UTF8Encoding($false)
# Record only allowlisted stage names, never a file path, edit value, shell list or endpoint.
$script:stage=$null
function stage([string]$next){
 if($next -ne $script:stage){$script:stage=$next
  if($ProofStem){[IO.File]::AppendAllText($ProofStem+'-stages.txt',$next+[Environment]::NewLine,(New-Object Text.UTF8Encoding($false)))}
 }
}
if($Kind -eq 'saveprobe'){$probeClock=[Diagnostics.Stopwatch]::StartNew()}
stage 'started'
. (Join-Path $PSScriptRoot 'owned-windows.ps1')
stage 'owner-probe-ready'
$expected=switch($Kind){'grant'{'模型服务授权'} 'open'{'读取 JSON 文件'} default{'导出 JSON 文件'}}
if($Kind -eq 'grant' -and $Path -cnotmatch '\Ahttp://127\.0\.0\.1:[1-9][0-9]{0,4}(?:/v1|/wish/v1|/changed/v1)\z'){throw 'Invalid loopback QA model'}
if($Kind -in @('open','save')){
 if(![IO.Path]::IsPathRooted($Path) -or [IO.Path]::GetExtension($Path) -ne '.json'){throw 'Refusing a non-local QA file'}
 $privateDir=[IO.Path]::GetDirectoryName([IO.Path]::GetFullPath($Path));$leaf=[IO.Path]::GetFileName($Path)
 $root=$privateDir
 if($Kind -eq 'save'){
  if($leaf -ceq '少女计划-朝仓澪存档.json' -and [IO.Path]::GetFileName($privateDir) -match '^native-save-[a-z0-9]+$'){
   $root=[IO.Path]::GetDirectoryName($privateDir)
  }elseif($leaf -notmatch '^save-[a-f0-9-]{36}\.json$'){throw 'Wrong private export target'}
 }elseif($leaf -notmatch '^load-[a-f0-9-]{36}\.json$'){throw 'Wrong private import fixture'}
 $privateParent=[G0Owned]::LongExistingPath([IO.Path]::GetDirectoryName($root))
 $systemTemp=[G0Owned]::LongExistingPath([IO.Path]::GetTempPath())
 if($privateParent -ine $systemTemp -or [IO.Path]::GetFileName($root) -notmatch '^shoujo-g0-[a-z0-9]+$'){throw 'Refusing an unexpected QA destination'}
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
function addressAncestor($el,$dialog){
 for($i=0;$i -lt 12 -and $el -ne [IntPtr]::Zero -and $el -ne $dialog;$i++){
  if([G0Owned]::Class($el) -in @('Address Band Root','Breadcrumb Parent','AddressEditBox','TravelBand')){return $true}
  $el=[G0Owned]::GetParent($el)
 }
 return $false
}
function isPrivateDir([string]$value){
 try{
  if([string]::IsNullOrWhiteSpace($value) -or ![IO.Path]::IsPathRooted($value)){return $false}
  return [G0Owned]::LongExistingPath($value) -ieq [G0Owned]::LongExistingPath($privateDir)
 }catch{return $false}
}
function breadcrumbPrivate($dialog){
 foreach($c in [G0Owned]::Children($dialog)){
  if([G0Owned]::Class($c) -notin @('ToolbarWindow32','Breadcrumb Parent','Address Band Root') -or !(addressAncestor $c $dialog)){continue}
  $hint=[G0Owned]::Title($c)
  if($hint -match '^(?:Address|地址)\s*[:：]\s*(.+)$'){if(isPrivateDir $Matches[1]){return $true}}
  if(isPrivateDir $hint){return $true}
 }
 return $false
}
function addressField($dialog){
 $focused=[G0Owned]::FocusedChild($dialog)
 if($focused -ne [IntPtr]::Zero -and [G0Owned]::Class($focused) -eq 'Edit' -and (addressAncestor $focused $dialog)){return $focused}
 foreach($c in [G0Owned]::Children($dialog)){
  if([G0Owned]::Class($c) -eq 'Edit' -and [G0Owned]::IsWindowVisible($c) -and (addressAncestor $c $dialog)){return $c}
 }
 return [IntPtr]::Zero
}
function activateAddress($dialog){
 if(![G0Owned]::Owned($dialog,$GamePid) -or ![G0Owned]::IsWindowEnabled($dialog)){return [IntPtr]::Zero}
 $a=addressField $dialog;if($a -ne [IntPtr]::Zero){return $a}
 $null=[G0Owned]::AddressShortcut($dialog)
 for($i=0;$i -lt 8;$i++){Start-Sleep -Milliseconds 85;$a=addressField $dialog;if($a -ne [IntPtr]::Zero){return $a}}
 # The shell can ignore an accelerator posted to the system dialog. Activate
 # this dialog's actual breadcrumb/address toolbar, never global coordinates.
 foreach($bar in [G0Owned]::Children($dialog)){
  if([G0Owned]::Class($bar) -ne 'ToolbarWindow32' -or !(addressAncestor $bar $dialog)){continue}
  if([G0Owned]::ActivateAddressToolbar($dialog,$bar)){
   stage 'activate-verified-address-toolbar'
   for($i=0;$i -lt 8;$i++){Start-Sleep -Milliseconds 85;$a=addressField $dialog;if($a -ne [IntPtr]::Zero){return $a}}
  }
 }
 return [IntPtr]::Zero
}
function navigatePrivate($dialog){
 # Change the address bar, NEVER commit a Save action to navigate a folder. It
 # may be a DOS 8.3 spelling on this runner. No unrelated HWND or global input.
 if(breadcrumbPrivate $dialog){stage 'verified-current-private-folder-from-breadcrumb';return $true}
 stage 'activate-owned-address-bar';$address=activateAddress $dialog
 if($address -eq [IntPtr]::Zero){stage 'address-edit-unavailable';return $false}
 if(!(isPrivateDir ([G0Owned]::ControlText($address)))){
  if(![G0Owned]::TypeInEdit($address,$privateDir) -or !(isPrivateDir ([G0Owned]::ControlText($address)))){stage 'address-edit-did-not-roundtrip';return $false}
  stage 'typed-private-address-with-edit-notifications'
  if(![G0Owned]::ConfirmEdit($address)){stage 'address-enter-not-dispatched';return $false}
  # Observe actual navigation: prior edit disappears/loses focus OR the
  # independent breadcrumb exposes the requested Windows canonical location.
  $navigated=$false
  for($i=0;$i -lt 30;$i++){
   Start-Sleep -Milliseconds 85
   if(breadcrumbPrivate $dialog){stage 'verified-current-private-folder-from-breadcrumb';return $true}
   if(![G0Owned]::IsWindowVisible($address) -or [G0Owned]::FocusedChild($dialog) -ne $address){$navigated=$true;break}
  }
  if(!$navigated){stage 'address-navigation-not-observed';return $false}
 }
 $check=activateAddress $dialog
 if($check -ne [IntPtr]::Zero -and (isPrivateDir ([G0Owned]::ControlText($check)))){stage 'verified-selected-private-folder-by-reopened-address';return $true}
 stage 'selected-private-folder-unverified';return $false
}
function noteControlShape($children){
 $bits=@(foreach($c in $children){$cl=[G0Owned]::Class($c)
  if($cl -match '^(?:Edit|RichEdit[\w.]*|ComboBox(?:Ex32)?|DirectUIHWND|Breadcrumb Parent|Address Band Root|ToolbarWindow32)$' -and [G0Owned]::IsWindowVisible($c)){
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
if($Kind -eq 'saveprobe'){
 # Monotonic offsets in this helper, without recording shell contents, paths,
 # or titles. A disabled game window alone never proves a visible chooser.
 $probe=@{readyMs=$probeClock.ElapsedMilliseconds;polls=0;peakOwned=0;disabledAtMs=$null;matchedAtMs=$null}
}
$last='no owned matching dialog';$seen=@();$deadline=[datetime]::UtcNow.AddSeconds(20)
do {
 $top=@([G0Owned]::Roots($GamePid));$roots=@($top)
 foreach($r in $top){foreach($c in [G0Owned]::Children($r)){if([G0Owned]::IsWindowVisible($c) -and [G0Owned]::Class($c) -in @('#32770','NativeHWNDHost','Chrome_WidgetWin_1','Window','ApplicationFrameWindow') -and [G0Owned]::Owned($c,$GamePid)){$roots+=@($c)}}};$seen=$roots
 if($Kind -eq 'saveprobe'){$probe.polls++;$probe.peakOwned=[Math]::Max($probe.peakOwned,$roots.Count)}
 foreach($h in $roots){
  $title=[G0Owned]::Title($h);$class=[G0Owned]::Class($h)
  if($Kind -eq 'saveprobe' -and $null -eq $probe.disabledAtMs -and $class -eq 'Chrome_WidgetWin_1' -and
     [G0Owned]::Pid($h) -eq $GamePid -and ![G0Owned]::IsWindowEnabled($h)){$probe.disabledAtMs=$probeClock.ElapsedMilliseconds}
  # Allow a broker PID only if the modal is transitively owned by this game's HWND.
  # Never record an Edit value or read shell file items, another program's window or an unowned popup.
  $generic=($Kind -eq 'open' -and $title -in @('Open','打开')) -or ($Kind -in @('save','saveprobe') -and $title -in @('Save As','另存为'))
  if($title -ne $expected -and !$generic){continue}
  if($Kind -eq 'saveprobe' -and $null -eq $probe.matchedAtMs){$probe.matchedAtMs=$probeClock.ElapsedMilliseconds}
  try {
   if($Kind -in @('open','save')){
    stage 'owned-file-dialog'
    $children=@([G0Owned]::Children($h));$accept=[IntPtr]::Zero;$ne=[IntPtr]::Zero
    if($Kind -eq 'save'){noteControlShape $children;stage 'native-control-shape-flushed';$ne=nativeSaveEdit $children}else{$ne=fileNativeEdit $children}
    foreach($c in $children){
     if([G0Owned]::Class($c) -eq 'Button' -and [G0Owned]::GetDlgCtrlID($c) -eq 1 -and [G0Owned]::IsWindowVisible($c) -and [G0Owned]::Owned($c,$GamePid)){$accept=$c;break}
    }
    if($Kind -eq 'save'){
     if(!$script:selectedPrivate){
      $script:selectedPrivate=navigatePrivate $h
      if(!$script:selectedPrivate){$last='Private destination not confirmed; refusing to save';$deadline=[datetime]::UtcNow;break}
     }
     # Destination is now independently verified. Use the product's real suggested
     # name, not WM_SETTEXT. If navigation cleared the edit, restore ONLY the known
     # name using actual edit notifications in the exact validated filename widget.
     $children=@([G0Owned]::Children($h));$named=nativeSaveEdit $children
     if($named -eq [IntPtr]::Zero -and $ne -ne [IntPtr]::Zero -and [G0Owned]::Owned($ne,$GamePid) -and [G0Owned]::IsWindowVisible($ne)){
      if([G0Owned]::FocusChild($h,$ne) -and [G0Owned]::TypeInEdit($ne,$leaf) -and (defaultNative $ne)){$named=$ne}
     }
     if($named -eq [IntPtr]::Zero -or [IO.File]::Exists($Path)){$last='Expected product filename or unused private destination not confirmed';continue}
     $null=[G0Owned]::FocusChild($h,$named)
     if($leaf -cne '少女计划-朝仓澪存档.json'){
      if(![G0Owned]::TypeInEdit($named,$leaf) -or ![G0Owned]::HasExactFileName($named,$leaf)){$last='Exact QA file name did not round-trip; refusing commit';continue}
     }elseif(!(defaultNative $named)){$last='Exact QA file name did not round-trip; refusing commit';continue}
     if([IO.File]::Exists($Path)){$last='QA file is no longer new; refusing overwrite';continue}
     stage 'verified-private-directory-and-native-official-basename'
    }else{
     $verified=$false
     if($ne -ne [IntPtr]::Zero -and [G0Owned]::Owned($ne,$GamePid)){
      stage 'file-name-edit-native';$verified=[G0Owned]::SetFileName($ne,$Path)
     }
     if(!$verified){
      stage 'search-file-name-uia';$u=fileUiEdit (ownedView $h)
      if($u){$pattern=$u.GetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern);$pattern.SetValue($Path);$verified=[string]::Equals($pattern.Current.Value,$Path,[StringComparison]::OrdinalIgnoreCase)}
     }
     if(!$verified){$last='Exact QA file name did not round-trip; refusing commit';continue}
    }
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
    $probe.inspectedAtMs=$probeClock.ElapsedMilliseconds
    $proof=[pscustomobject]@{dpi=[G0Owned]::GetDpiForWindow($h);monitor=(screenBounds $h);dialog=(winRect $h);save=$save;cancel=$cancel;buttonsVisible=[bool]($save -and $cancel);class=$class;title=(cleanTitle $title);dialogSearch=$probe}|ConvertTo-Json -Depth 5 -Compress
   }
   if(![G0Owned]::Owned($h,$GamePid)){continue}
   if($uiButton){try{$uiButton.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke();Write-Output $proof;exit 0}catch{}}
   if($nativeButton -ne [IntPtr]::Zero -and [G0Owned]::PostMessageW($nativeButton,0xF5,[IntPtr]::Zero,[IntPtr]::Zero)){Write-Output $proof;exit 0}
   $last='owned action could not be invoked'
  }catch{$last='native inspection error: '+$_.Exception.GetType().Name}
 }
 Start-Sleep -Milliseconds 140
}while([datetime]::UtcNow -lt $deadline)
if($Kind -eq 'saveprobe'){$probe.searchEndMs=$probeClock.ElapsedMilliseconds}
$found=evidence $seen $GamePid
$screens=@();$idx=0;foreach($hw in $seen){if($idx -ge 3){break};$p=titleProof $hw $GamePid $ProofStem $idx;if($p){$screens+=@($p)};$idx++}
foreach($h in $seen){if([G0Owned]::Owned($h,$GamePid) -and [G0Owned]::Title($h) -eq $expected){$null=[G0Owned]::PostMessageW($h,0x10,[IntPtr]::Zero,[IntPtr]::Zero)}}
$proof=[pscustomobject]@{titlebarScreenshots=$screens;operation=$Kind;reason=$last;ownedWindows=@($found)}
if($Kind -eq 'saveprobe'){$proof | Add-Member -NotePropertyName dialogSearch -NotePropertyValue $probe}
[Console]::Out.WriteLine('G0-DIAG:'+($proof|ConvertTo-Json -Depth 5 -Compress));exit 3
