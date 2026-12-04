# Query titles and UI controls only AFTER native PID/owner-chain attribution.
# Do not enumerate desktop UIA trees or enumerate File Explorer items.
Add-Type -AssemblyName UIAutomationClient,UIAutomationTypes
Add-Type -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;
public static class G0Owned {
 [StructLayout(LayoutKind.Sequential)] public struct Rect { public int left,top,right,bottom; }
 [StructLayout(LayoutKind.Sequential)] public struct Mon { public int cb; public Rect area,work; public int flags; }
 [DllImport("user32.dll")] public static extern IntPtr SetThreadDpiAwarenessContext(IntPtr x);
 [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h,out Rect r);
 [DllImport("user32.dll")] public static extern int GetDpiForWindow(IntPtr h);
 [DllImport("user32.dll")] public static extern IntPtr MonitorFromWindow(IntPtr h,uint near);
 [DllImport("user32.dll",CharSet=CharSet.Unicode)]public static extern bool GetMonitorInfoW(IntPtr h,ref Mon m);
 [DllImport("user32.dll")] public static extern bool ShowWindowAsync(IntPtr h,int cmd);
 [DllImport("user32.dll")] public static extern bool IsZoomed(IntPtr h);
 [DllImport("user32.dll")] public static extern int GetWindowLongW(IntPtr h,int index);
 [DllImport("user32.dll")]public static extern bool PrintWindow(IntPtr h,IntPtr dc,uint flags);
 public delegate bool E(IntPtr h,IntPtr x);
 [DllImport("user32.dll")] static extern bool EnumWindows(E cb,IntPtr x);
 [DllImport("user32.dll")] static extern bool EnumChildWindows(IntPtr h,E cb,IntPtr x);
 [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h,out uint p);
 [DllImport("user32.dll")] static extern IntPtr GetWindow(IntPtr h,uint cmd);
 [DllImport("user32.dll")] static extern IntPtr GetAncestor(IntPtr h,uint flag);
 [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
 [DllImport("user32.dll")] public static extern bool IsWindowEnabled(IntPtr h);
 [DllImport("user32.dll",CharSet=CharSet.Unicode)] static extern int GetWindowTextW(IntPtr h,StringBuilder b,int max);
 [DllImport("user32.dll",CharSet=CharSet.Unicode)] static extern int GetClassNameW(IntPtr h,StringBuilder b,int max);
 [DllImport("user32.dll")] public static extern int GetDlgCtrlID(IntPtr h);
 [DllImport("user32.dll")] public static extern IntPtr GetParent(IntPtr h);
 [DllImport("user32.dll",EntryPoint="SendMessageTimeoutW",CharSet=CharSet.Unicode)] static extern IntPtr GetTxt(IntPtr h,uint msg,IntPtr max,StringBuilder s,uint flags,uint ms,out IntPtr r);
 [DllImport("user32.dll",EntryPoint="SendMessageTimeoutW",CharSet=CharSet.Unicode)] static extern IntPtr SetTxt(IntPtr h,uint msg,IntPtr w,string s,uint flags,uint ms,out IntPtr r);
 [DllImport("user32.dll")] public static extern bool PostMessageW(IntPtr h,uint msg,IntPtr w,IntPtr l);
 [DllImport("kernel32.dll",CharSet=CharSet.Unicode,SetLastError=true)] static extern uint GetLongPathNameW(string shortName,StringBuilder longName,uint capacity);
 public static string LongExistingPath(string value){var b=new StringBuilder(32768);uint count=GetLongPathNameW(value,b,(uint)b.Capacity);
  if(count==0||count>=b.Capacity)throw new InvalidOperationException("Unable to normalize an existing QA directory");
  return b.ToString().TrimEnd(System.IO.Path.DirectorySeparatorChar);}
 public static uint Pid(IntPtr h){uint p;GetWindowThreadProcessId(h,out p);return p;}
 public static bool Owned(IntPtr h,int pid){if(Pid(h)==pid)return true;IntPtr top=GetAncestor(h,2);if(top!=IntPtr.Zero)h=top;for(int i=0; i<32 && h!=IntPtr.Zero;i++,h=GetWindow(h,4)) if(Pid(h)==pid)return true;return false;}
 public static IntPtr[] Roots(int pid){var a=new List<IntPtr>();EnumWindows((h,x)=>{if(IsWindowVisible(h)&&Owned(h,pid))a.Add(h);return true;},IntPtr.Zero);return a.ToArray();}
 public static IntPtr[] Children(IntPtr root){var a=new List<IntPtr>();EnumChildWindows(root,(h,x)=>{a.Add(h);return true;},IntPtr.Zero);return a.ToArray();}
 public static string Title(IntPtr h){var b=new StringBuilder(256);GetWindowTextW(h,b,b.Capacity);return b.ToString();}
 public static string Class(IntPtr h){var b=new StringBuilder(150);GetClassNameW(h,b,b.Capacity);return b.ToString();}
 public static string ControlText(IntPtr h){var b=new StringBuilder(4096);IntPtr n;GetTxt(h,13,(IntPtr)b.Capacity,b,2,300,out n);return b.ToString();}
 // Called only on the verified File-name Edit, never on the shell list, address bar or another process.
 public static bool SetFileName(IntPtr h,string name){IntPtr n;
  return SetTxt(h,12,IntPtr.Zero,name,2,1000,out n)!=IntPtr.Zero && n!=IntPtr.Zero && HasExactFileName(h,name);}
 public static bool HasExactFileName(IntPtr h,string name){
  return string.Equals(ControlText(h),name,StringComparison.OrdinalIgnoreCase);}

}
'@
$ae=[System.Windows.Automation.AutomationElement];$scope=[System.Windows.Automation.TreeScope];$ct=[System.Windows.Automation.ControlType]
function prop($k,$v){New-Object System.Windows.Automation.PropertyCondition($k,$v)}
function ownedView($h){try{return $ae::FromHandle($h)}catch{return $null}}
function cleanTitle($name){$s=([string]$name).Replace('&','');if($s -match '[:\\/]' -or $s.Length -gt 95){return '[other title redacted]'};return $s}
function knownButtons($root){if(!$root){return @()};try{return $root.FindAll($scope::Descendants,(prop $ae::ControlTypeProperty $ct::Button))}catch{return @()}}
function actionLabel($s){return ([string]$s).Replace('&','').Trim()}
function evidence($windows,$target){
 $items=@(foreach($h in $windows){$class=[G0Owned]::Class($h);$title=cleanTitle ([G0Owned]::Title($h))
  $buttons=@()
  if($class -ne 'Chrome_WidgetWin_1' -or $title -in @('模型服务授权','导出 JSON 文件','读取 JSON 文件')){
   $buttons=@(foreach($c in [G0Owned]::Children($h)){if([G0Owned]::Class($c) -eq 'Button'){
     $name=actionLabel ([G0Owned]::ControlText($c));if($name -match '^(Open|Save|Cancel|OK|允许|打开|保存|取消)'){$name}
   }})
  }
  [pscustomobject]@{class=$class;title=$title;enabled=[G0Owned]::IsWindowEnabled($h);inMainPid=([G0Owned]::Pid($h) -eq $target);owned=$true;actionButtons=@($buttons|Select-Object -First 10)}
 })
 return $items
}

$null=[G0Owned]::SetThreadDpiAwarenessContext([IntPtr](-4))
function winRect($h){$r=New-Object G0Owned+Rect;if(![G0Owned]::GetWindowRect($h,[ref]$r)){return $null};return @($r.left,$r.top,$r.right,$r.bottom)}
function screenBounds($h){$m=New-Object G0Owned+Mon;$m.cb=[Runtime.InteropServices.Marshal]::SizeOf($m);if(![G0Owned]::GetMonitorInfoW([G0Owned]::MonitorFromWindow($h,2),[ref]$m)){return $null};return @($m.area.left,$m.area.top,$m.area.right,$m.area.bottom)}
function uiBounds($el){if(!$el){return $null};$r=$el.Current.BoundingRectangle;if($r.IsEmpty){return $null};return @($r.Left,$r.Top,$r.Right,$r.Bottom)}

function titleProof($h,$pidTarget,$stem,$idx,$limit=29){
 if(!$stem -or ![G0Owned]::Owned($h,$pidTarget)){return $null}
 try{Add-Type -AssemblyName System.Drawing
  $r=winRect $h;$w=[Math]::Min(960,[int]($r[2]-$r[0]));$height=[Math]::Min($limit,[int]($r[3]-$r[1]));if($w -lt 2 -or $height -lt 2){return $null}
  # A 29-pixel-high destination clips all File Explorer contents and all inputs.
  $bmp=New-Object System.Drawing.Bitmap($w,$height);$g=[Drawing.Graphics]::FromImage($bmp);$dc=$g.GetHdc()
  try{$ok=[G0Owned]::PrintWindow($h,$dc,0)}finally{$g.ReleaseHdc($dc);$g.Dispose()}
  $p=$stem+'-window-'+$idx+'.png';if($ok){$bmp.Save($p,[Drawing.Imaging.ImageFormat]::Png)};$bmp.Dispose()
  if($ok){return [IO.Path]::GetFileName($p)}
 }catch{};return $null
}
