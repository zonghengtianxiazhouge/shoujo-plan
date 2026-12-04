param([int]$GamePid,[ValidateSet('max','window','state','wait-full','wait-window','key-full','key-exit','menus')][string]$Operation='state',[string]$ProofStem='')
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
 $v=state;$labels=@{};$trace=@();$root=ownedView $h
 # Chromium Views does not have to export an HMENU. Search the game's
 # Views/desktop accessibility tree (not HTML content or other windows).
 $end=[datetime]::UtcNow.AddSeconds(4)
 do{
  if($root){$walk=[System.Windows.Automation.TreeWalker]::RawViewWalker
   $q=New-Object System.Collections.Queue;$q.Enqueue($root);$count=0
   while($q.Count -gt 0 -and $count -lt 240){
    $node=$q.Dequeue();$count++;try{
     $cur=$node.Current;$role=$cur.ControlType.ProgrammaticName;$cl=$cur.ClassName
     if($role -eq 'ControlType.Document' -or $cl -eq 'Chrome_RenderWidgetHostHWND'){continue}
     $name=(actionLabel $cur.Name);foreach($k in @('游戏','窗口')){
      if($name -match ('^'+$k+'(?:\s*[（(].*[)）])?$') -and !$cur.IsOffscreen){$bounds=uiBounds $node;if($bounds){$labels[$k]=$bounds}}
     }
     if($trace.Count -lt 26){$trace+=@($role+':'+$cl)}
     $child=$walk.GetFirstChild($node);while($child -and $q.Count -lt 240){$q.Enqueue($child);$child=$walk.GetNextSibling($child)}
    }catch{}
   }
  }
  if($labels.Count -eq 2){break};Start-Sleep -Milliseconds 150
 }while([datetime]::UtcNow -lt $end)
 [pscustomobject]@{dpi=$v.dpi;maximized=$v.maximized;monitor=$v.monitor;menus=$labels;ownedMenuScreenshot=(titleProof $h $GamePid $ProofStem 0 92);ownedNativeRoles=@($trace|Select-Object -Unique);method='owned Chromium Views raw UI Automation'}|ConvertTo-Json -Depth 5 -Compress;exit 0
}
switch($Operation){
 'max'{$null=[G0Owned]::ShowWindowAsync($h,3)}
 'window'{$null=[G0Owned]::ShowWindowAsync($h,9)}
 'key-full'{$null=[G0Owned]::PostMessageW($h,0x100,[IntPtr]0x7A,[IntPtr]0x00570001);$null=[G0Owned]::PostMessageW($h,0x101,[IntPtr]0x7A,[IntPtr]0x00570001)}
 'key-exit'{$null=[G0Owned]::PostMessageW($h,0x100,[IntPtr]0x1B,[IntPtr]0x00010001);$null=[G0Owned]::PostMessageW($h,0x101,[IntPtr]0x1B,[IntPtr]0x00010001)}
}
$until=[datetime]::UtcNow.AddSeconds(4)
do{$s=state
 $ok=switch($Operation){'state'{$true} 'max'{$s.maximized -and !$s.fullscreen} 'wait-full'{$s.fullscreen} 'key-full'{$s.fullscreen} default{!$s.maximized -and !$s.fullscreen}}
 if($ok){break};Start-Sleep -Milliseconds 100
}while([datetime]::UtcNow -lt $until)
$s|Add-Member -NotePropertyName matched -NotePropertyValue ([bool]$ok)
$s|ConvertTo-Json -Depth 4 -Compress
