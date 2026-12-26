param([int]$GamePid,[ValidateSet('max','window','state','wait-full','wait-window','key-full','key-exit','menus','session')][string]$Operation='state',[string]$ProofStem='')
$ErrorActionPreference='Stop';[Console]::OutputEncoding=New-Object Text.UTF8Encoding($false)
. (Join-Path $PSScriptRoot 'owned-windows.ps1')
$h=(Get-Process -Id $GamePid).MainWindowHandle
if($h -eq [IntPtr]::Zero -or [G0Owned]::Pid($h) -ne $GamePid){throw 'No verified main game window'}
function state {
 $r=winRect $h;$m=screenBounds $h;$caption=([G0Owned]::GetWindowLongW($h,-16) -band 0x00C00000) -ne 0
 $full=!$caption -and $r -and $m
 if($full){foreach($i in @(0,1,2,3)){if([Math]::Abs($r[$i]-$m[$i]) -gt 2){$full=$false}}}
 return [pscustomobject]@{dpi=[G0Owned]::GetDpiForWindow($h);maximized=[G0Owned]::IsZoomed($h);fullscreen=[bool]$full;rect=$r;monitor=$m}
}
if($Operation -eq 'menus'){
 $null=[G0Owned]::ShowWindowAsync($h,3);Start-Sleep -Milliseconds 350
 $v=state;$labels=@{};$trace=@();$searched=0;$errors=0;$passes=0
 $timing=@{};$watch=[Diagnostics.Stopwatch]::StartNew();$menuBudgetMs=7000
 function fitsMenu([object[]]$r,[object[]]$m) {
  if(!$r -or !$m -or $r.Count -ne 4 -or $m.Count -ne 4){return $false}
  foreach($n in ($r+$m)){if([double]::IsNaN($n) -or [double]::IsInfinity($n)){return $false}}
  return $r[2] -gt $r[0] -and $r[3] -gt $r[1] -and $r[0] -ge ($m[0]-2) -and $r[1] -ge ($m[1]-2) -and $r[2] -le ($m[2]+2) -and $r[3] -le ($m[3]+2)
 }
 function proof([string]$phase,$screenshot){
  return [pscustomobject]@{dpi=$v.dpi;maximized=$v.maximized;monitor=$v.monitor;windowRect=$v.rect;ownerVerified=([G0Owned]::Pid($h) -eq $GamePid);menus=$labels;ownedMenuScreenshot=$screenshot;
    ownedNativeRoles=@($trace|Select-Object -Unique);method='owned Chromium Views raw UI Automation';
    menuSearch=@{phase=$phase;scanned=$searched;polls=$passes;uiaErrors=$errors;elapsedMs=$watch.ElapsedMilliseconds;budgetMs=$menuBudgetMs;timing=$timing}}
 }
 function retainProof($data){
  # This evidence is limited to the owned HWND, fixed menu labels and rectangles.
  # Save it before the optional graphics capture, which can itself stall.
  if($ProofStem){try{[IO.File]::WriteAllText(($ProofStem+'-probe.json'),($data|ConvertTo-Json -Depth 6 -Compress),(New-Object Text.UTF8Encoding($false)))}catch{}}
 }
 retainProof (proof 'starting-uia' $null)
 # The Chromium Views menu is native accessibility, not a web document. Every
 # poll and each sibling expansion share the same monotonic search budget.
 # All offsets share the original budget. Distinguish zero polls before the
 # first UIA element from a completed walk that really found no menu labels.
 $timing.beforeAttachMs=$watch.ElapsedMilliseconds
 $root=ownedView $h
 $timing.afterAttachMs=$watch.ElapsedMilliseconds;$timing.rootAvailable=($null -ne $root)
 $walk=[System.Windows.Automation.TreeWalker]::RawViewWalker
 $timing.walkerReadyMs=$watch.ElapsedMilliseconds
 while($labels.Count -lt 2 -and $watch.ElapsedMilliseconds -lt $menuBudgetMs){
  $passes++
  if($root){
   $q=New-Object System.Collections.Queue;$q.Enqueue(@{node=$root;menuBar=$false});$count=0
   while($q.Count -gt 0 -and $count -lt 240 -and $labels.Count -lt 2 -and $watch.ElapsedMilliseconds -lt $menuBudgetMs){
    $item=$q.Dequeue();$node=$item.node;$count++;$searched++
    try{
     $cur=$node.Current;$role=$cur.ControlType.ProgrammaticName;$cl=$cur.ClassName
     if($cur.ProcessId -ne $GamePid -or $role -eq 'ControlType.Document' -or $cl -eq 'Chrome_RenderWidgetHostHWND'){continue}
     if($trace.Count -lt 26){$trace+=@($role+':'+$cl)}
     $menuBar=$item.menuBar -or $role -eq 'ControlType.MenuBar'
     if($menuBar -and ($role -eq 'ControlType.MenuItem' -or ($role -eq 'ControlType.Button' -and $cl -eq 'SubmenuButton')) -and !$cur.IsOffscreen){
      $name=(actionLabel $cur.Name)
      foreach($k in @('游戏','窗口')){
       if(!$labels.ContainsKey($k) -and $name -match ('^'+$k+'(?:\s*[（(].*[)）])?$')){
        $bounds=uiBounds $node
        if(fitsMenu $bounds $v.monitor){$labels[$k]=$bounds}
       }
      }
      if($labels.Count -eq 2){break} # Both real rectangles established; do not descend further.
     }
     if($watch.ElapsedMilliseconds -ge $menuBudgetMs){break}
     $child=$walk.GetFirstChild($node)
     while($child -and $count+$q.Count -lt 240 -and $watch.ElapsedMilliseconds -lt $menuBudgetMs){
      $q.Enqueue(@{node=$child;menuBar=$menuBar})
      if($count+$q.Count -ge 240 -or $watch.ElapsedMilliseconds -ge $menuBudgetMs){break}
      $child=$walk.GetNextSibling($child)
     }
    }catch{$errors++}
   }
  }
  if($labels.Count -eq 2){break}
  $remaining=$menuBudgetMs-$watch.ElapsedMilliseconds
  if($remaining -gt 0){Start-Sleep -Milliseconds ([Math]::Min(150,$remaining))}
 }
 $timing.searchEndMs=$watch.ElapsedMilliseconds
 $phase=if($labels.Count -eq 2){'two-visible-menus'}else{'menu-search-deadline'}
 retainProof (proof $phase $null)
 $result=proof $phase (titleProof $h $GamePid $ProofStem 0 92)
 retainProof $result
 $result|ConvertTo-Json -Depth 6 -Compress;exit 0
}
function probe([ValidateSet('max','window','state','wait-full','wait-window','key-full','key-exit')][string]$op){
 # Reuse the compiled interop, not a stale ownership decision.
 if((Get-Process -Id $GamePid).MainWindowHandle -ne $h -or [G0Owned]::Pid($h) -ne $GamePid){throw 'Game window changed'}
 $posted=$false
 switch($op){
  'max'{$null=[G0Owned]::ShowWindowAsync($h,3)}
  'window'{$null=[G0Owned]::ShowWindowAsync($h,9)}
  'key-full'{$key=0x7A;$scan=0x00570001}
  'key-exit'{$key=0x1B;$scan=0x00010001}
 }
 if($op -eq 'key-full' -or $op -eq 'key-exit'){
  $down=[G0Owned]::PostMessageW($h,0x100,[IntPtr]$key,[IntPtr]$scan)
  $up=[G0Owned]::PostMessageW($h,0x101,[IntPtr]$key,[IntPtr]$scan)
  if(!$down -or !$up){throw 'Window key post failed'}
  $posted=$true
 }
 $watch=[Diagnostics.Stopwatch]::StartNew()
 do{
  $s=state
  if([G0Owned]::Pid($h) -ne $GamePid -or !$s.rect -or !$s.monitor -or !$s.dpi){throw 'Missing owned window state'}
  $ok=switch($op){'state'{$true} 'max'{$s.maximized -and !$s.fullscreen} 'wait-full'{$s.fullscreen} 'key-full'{$s.fullscreen} default{!$s.maximized -and !$s.fullscreen}}
  $elapsed=$watch.ElapsedMilliseconds
  if($ok -or $elapsed -ge 4000){break}
  Start-Sleep -Milliseconds ([Math]::Min(100,4000-$elapsed))
 }while($watch.ElapsedMilliseconds -lt 4000)
 $s|Add-Member -NotePropertyMembers @{matched=([bool]$ok -and $elapsed -lt 4000);operation=$op;ownerPid=$GamePid;hwnd=$h.ToInt64();helperPid=$PID;keyPosted=$posted;pollMs=$watch.ElapsedMilliseconds}
 $s|ConvertTo-Json -Depth 4 -Compress
}
if($Operation -eq 'session'){
 while($null -ne ($command=[Console]::ReadLine())){
  [Console]::WriteLine((probe $command))
 }
}else{probe $Operation}
