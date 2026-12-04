param([int]$GamePid)
$ErrorActionPreference='Stop'
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
using System.Text;
public static class G0Window {
 [StructLayout(LayoutKind.Sequential)] public struct Rect {public int left,top,right,bottom;}
 [StructLayout(LayoutKind.Sequential)] public struct MonitorInfo {public int cbSize;public Rect monitor,work;public int flags;}
 [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h,out uint id);
 [DllImport("user32.dll")] public static extern IntPtr GetMenu(IntPtr h);
 [DllImport("user32.dll")] public static extern IntPtr GetSubMenu(IntPtr h,int pos);
 [DllImport("user32.dll")] public static extern int GetMenuItemCount(IntPtr h);
 [DllImport("user32.dll")] public static extern uint GetMenuItemID(IntPtr h,int pos);
 [DllImport("user32.dll",CharSet=CharSet.Unicode)] public static extern int GetMenuStringW(IntPtr h,uint pos,StringBuilder text,int length,uint flags);
 [DllImport("user32.dll")] public static extern bool PostMessageW(IntPtr h,uint msg,IntPtr w,IntPtr l);
 [DllImport("user32.dll")] public static extern bool IsZoomed(IntPtr h);
 [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h,out Rect rect);
 [DllImport("user32.dll")] public static extern int GetWindowLongW(IntPtr h,int index);
 [DllImport("user32.dll")] public static extern IntPtr MonitorFromWindow(IntPtr h,uint flags);
 [DllImport("user32.dll",CharSet=CharSet.Unicode)] public static extern bool GetMonitorInfoW(IntPtr h,ref MonitorInfo mi);
}
'@
$h=(Get-Process -Id $GamePid).MainWindowHandle
[uint32]$owner=0
if($h -eq [IntPtr]::Zero -or ![G0Window]::GetWindowThreadProcessId($h,[ref]$owner) -or $owner -ne $GamePid){throw 'No isolated native game window'}
$all=[G0Window]::GetMenu($h);$ids=@{}
for($i=0;$i -lt [G0Window]::GetMenuItemCount($all);$i++){
 $menu=[G0Window]::GetSubMenu($all,$i)
 for($j=0;$j -lt [G0Window]::GetMenuItemCount($menu);$j++){
  $buf=New-Object Text.StringBuilder 200
  $null=[G0Window]::GetMenuStringW($menu,$j,$buf,200,0x400)
  $label=($buf.ToString().Replace('&','') -split [char]9)[0]
  if($label -in @('窗口模式','最大化／还原','全屏／退出全屏')){$ids[$label]=[G0Window]::GetMenuItemID($menu,$j)}
 }
}
if($ids.Count -ne 3){throw 'The three product Window menu commands were not available'}
function Observe {
 $r=New-Object G0Window+Rect;$info=New-Object G0Window+MonitorInfo
 $info.cbSize=[Runtime.InteropServices.Marshal]::SizeOf($info)
 if(![G0Window]::GetWindowRect($h,[ref]$r) -or ![G0Window]::GetMonitorInfoW([G0Window]::MonitorFromWindow($h,2),[ref]$info)){throw 'Cannot inspect native window geometry'}
 $m=$info.monitor;$caption=([G0Window]::GetWindowLongW($h,-16) -band 0x00C00000) -ne 0
 $full=!$caption -and [Math]::Abs($m.left-$r.left) -le 2 -and [Math]::Abs($m.top-$r.top) -le 2 -and [Math]::Abs($m.right-$r.right) -le 2 -and [Math]::Abs($m.bottom-$r.bottom) -le 2
 return [pscustomobject]@{maximized=[G0Window]::IsZoomed($h);fullscreen=$full;width=$r.right-$r.left;height=$r.bottom-$r.top}
}
function RunMode($label,$target){
 if(![G0Window]::PostMessageW($h,0x111,[IntPtr]([int]$ids[$label]),[IntPtr]::Zero)){throw 'Cannot invoke game menu'}
 $until=[datetime]::UtcNow.AddSeconds(5)
 do{
  Start-Sleep -Milliseconds 80;$s=Observe
  if(($target -eq 'full' -and $s.fullscreen) -or ($target -eq 'max' -and $s.maximized -and !$s.fullscreen) -or ($target -eq 'normal' -and !$s.maximized -and !$s.fullscreen)){return $s}
 }while([datetime]::UtcNow -lt $until)
 throw "Expected native window state $target was not observed"
}
$proof=[ordered]@{normalBefore=(RunMode '窗口模式' 'normal');maximized=(RunMode '最大化／还原' 'max');restored=(RunMode '窗口模式' 'normal');fullscreen=(RunMode '全屏／退出全屏' 'full');normalAfter=(RunMode '全屏／退出全屏' 'normal')}
$proof | ConvertTo-Json -Depth 4 -Compress
