param(
 [Parameter(Mandatory=$true)][string]$Exe,
 [Parameter(Mandatory=$true)][string]$Cwd,
 [Parameter(Mandatory=$true)][string]$OutDir,
 [ValidateRange(10,30)][int]$HoldSeconds=10
)
$ErrorActionPreference='Stop'
if($env:OS -ne 'Windows_NT' -or $env:GITHUB_ACTIONS -ne 'true' -or $env:RUNNER_ENVIRONMENT -ne 'github-hosted' -or $env:RUNNER_OS -ne 'Windows' -or !$env:RUNNER_TEMP){
 [Console]::Error.WriteLine('Ordinary launch observation is limited to disposable hosted Windows');exit 2
}
$report=[ordered]@{schema=1;phase='validate-test-paths';status='failed-or-unverified';startedUtc=[datetime]::UtcNow.ToString('o');launchMethod='Windows ShellExecuteEx open verb, no arguments';ordinaryGraphics=$true;cwdDifferent=$false;unicodeSpacePath=$false;openedWindow=$false;firstWindowMs=$null;firstResponsiveMs=$null;firstContentMs=$null;unresponsiveSamples=0;captures=@();contentEvidence=$null;holdObservedMs=0;startupError=$null;screenshot=$null;closeDelivered=$false;exits=[ordered]@{launcher=$null;owner=$null};processes=@();failure=$null;forcedCleanupCount=0}
$exitStatus=1
function pathInfo([string]$value,[string]$base){
 $x=[G0Owned]::LongExistingPath((Resolve-Path -LiteralPath $value).ProviderPath)
 if(!$x.StartsWith($base+[IO.Path]::DirectorySeparatorChar,[StringComparison]::OrdinalIgnoreCase)){throw 'Launch inputs must be inside the hosted runner temporary directory'}
 $segments=$x.Substring($base.Length+1).Split([IO.Path]::DirectorySeparatorChar)
 if($segments.Count -lt 2 -or $segments[0] -notmatch '^g0-ordinary-[a-zA-Z0-9_-]+$'){throw 'Launch inputs must be inside the designated temporary test directory'}
 $at=$base
 foreach($segment in $segments){
  $at=Join-Path $at $segment
  if((Get-Item -LiteralPath $at -Force).Attributes -band [IO.FileAttributes]::ReparsePoint){throw 'Reparse points are not allowed in launch inputs'}
 }
 return @{full=$x;root=$segments[0];segments=$segments}
}
if(!(Test-Path -LiteralPath $OutDir -PathType Container)){New-Item -ItemType Directory -Path $OutDir -Force|Out-Null}
$OutDir=(Resolve-Path -LiteralPath $OutDir).ProviderPath
if(Test-Path -LiteralPath (Join-Path $OutDir 'launch-observation.json')){throw 'Observation already exists; use a fresh evidence directory'}
$tree=$null;$owner=$null
try {
 $report.phase='load-owned-window-probe'
 . (Join-Path $PSScriptRoot 'owned-windows.ps1')
 $report.phase='validate-test-paths'
 $base=[G0Owned]::LongExistingPath((Resolve-Path -LiteralPath $env:RUNNER_TEMP).ProviderPath)
 $x=pathInfo $Exe $base;$work=pathInfo $Cwd $base
 if($x.root -ine $work.root -or !(Test-Path -LiteralPath $x.full -PathType Leaf) -or [IO.Path]::GetExtension($x.full) -ine '.exe' -or !(Test-Path -LiteralPath $work.full -PathType Container)){throw 'Invalid isolated executable or working directory'}
 $report.cwdDifferent=[IO.Path]::GetDirectoryName($x.full) -ine $work.full
 $report.unicodeSpacePath=[bool]($x.segments[0..($x.segments.Count-2)]|Where-Object {$_ -cmatch '[㐀-鿿]' -and $_.Contains(' ')})
 if(!$report.cwdDifferent -or !$report.unicodeSpacePath){throw 'Game EXE must be under a directory with Chinese and a space; cwd must be different'}
 $report.phase='compile-native-launch-probe'
 Add-Type -AssemblyName System.Drawing
 $nativeSource=@'
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Imaging;
using System.Runtime.InteropServices;
using System.Threading.Tasks;
public sealed class G0Ordinary : IDisposable {
 const uint QuerySync = 0x00101000;
 const uint Closed = 0;
 [StructLayout(LayoutKind.Sequential, CharSet=CharSet.Unicode)]
 struct Shell {
  public uint size, mask; public IntPtr owner;
  [MarshalAs(UnmanagedType.LPWStr)] public string verb,file,parameters,directory;
  public int show; public IntPtr instance,list;
  [MarshalAs(UnmanagedType.LPWStr)] public string className;
  public IntPtr keyClass; public uint hotKey; public IntPtr icon,process;
 }
 [StructLayout(LayoutKind.Sequential, CharSet=CharSet.Unicode)]
 struct Entry {
  public uint size,usage,pid; public UIntPtr heap; public uint module,threads,parent; public int priority; public uint flags;
  [MarshalAs(UnmanagedType.ByValTStr, SizeConst=260)] public string name;
 }
 [DllImport("shell32.dll", CharSet=CharSet.Unicode, SetLastError=true)] static extern bool ShellExecuteExW(ref Shell data);
 [DllImport("kernel32.dll", SetLastError=true)] static extern IntPtr CreateToolhelp32Snapshot(uint flags,uint pid);
 [DllImport("kernel32.dll", CharSet=CharSet.Unicode)] static extern bool Process32FirstW(IntPtr s,ref Entry e);
 [DllImport("kernel32.dll", CharSet=CharSet.Unicode)] static extern bool Process32NextW(IntPtr s,ref Entry e);
 [DllImport("kernel32.dll")] static extern uint GetProcessId(IntPtr h);
 [DllImport("kernel32.dll")] static extern IntPtr OpenProcess(uint access,bool inherit,uint pid);
 [DllImport("kernel32.dll")] static extern uint WaitForSingleObject(IntPtr h,uint ms);
 [DllImport("kernel32.dll")] static extern bool GetExitCodeProcess(IntPtr h,out uint code);
 [DllImport("kernel32.dll")] static extern bool GetProcessTimes(IntPtr h,out long born,out long dead,out long kernel,out long user);
 [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr h);
 [DllImport("kernel32.dll")] static extern bool TerminateProcess(IntPtr h,uint code);
 delegate bool EnumFn(IntPtr h,IntPtr unused);
 [DllImport("user32.dll")] static extern bool EnumWindows(EnumFn f,IntPtr unused);
 [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr hwnd,out uint pid);
 [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr hwnd);
 [DllImport("user32.dll")] static extern bool IsIconic(IntPtr hwnd);
 [DllImport("user32.dll")] static extern bool IsWindowEnabled(IntPtr hwnd);
 [DllImport("user32.dll")] static extern bool PrintWindow(IntPtr hwnd,IntPtr dc,uint flags);
 [DllImport("user32.dll")] static extern bool GetClientRect(IntPtr hwnd,out Rect r);
 [StructLayout(LayoutKind.Sequential)] struct Rect { public int l,t,r,b; }
 public sealed class Seen {
  public uint Pid,Parent; public string Image; public long FirstSeenMs;
  internal IntPtr Handle; internal long Born;
  public bool Exited { get {return WaitForSingleObject(Handle,0)==Closed;} }
  public uint? ExitCode {get {uint n;return Exited&&GetExitCodeProcess(Handle,out n)?(uint?)n:null;}}
  public string ExitHex {get {return ExitCode.HasValue?"0x"+ExitCode.Value.ToString("X8"):null;}}
 }
 public sealed class Visual {public bool captured, content; public int width,height,distinctColors,nonDominantPoints; public string method;}
 readonly Dictionary<uint,Seen> members=new Dictionary<uint,Seen>();
 readonly Stopwatch clock=new Stopwatch();
 public long ElapsedMs { get {return clock.ElapsedMilliseconds;} }
 public Seen Root {get;private set;}
 public Seen[] Members {get {return new List<Seen>(members.Values).ToArray();}}
 public void Start(string exe,string cwd){
  var si=new Shell{size=(uint)Marshal.SizeOf(typeof(Shell)),mask=0x40|0x100,verb="open",file=exe,directory=cwd,show=1};
  clock.Start();
  if(!ShellExecuteExW(ref si))throw new InvalidOperationException("ShellExecuteEx(open) Win32 error "+Marshal.GetLastWin32Error());
  if(si.process==IntPtr.Zero)throw new InvalidOperationException("Shell did not return an owned launcher handle");
  uint p=GetProcessId(si.process);
  if(p==0){CloseHandle(si.process);throw new InvalidOperationException("No PID for owned launcher handle");}
  long born,dead,k,u; GetProcessTimes(si.process,out born,out dead,out k,out u);
  Root=new Seen{Pid=p,Image=System.IO.Path.GetFileName(exe),Handle=si.process,Born=born};
  members.Add(p,Root);
 }
 public void Refresh(){
  if(Root==null)return;
  var snapshot=CreateToolhelp32Snapshot(2,0);
  if(snapshot==IntPtr.Zero||snapshot==new IntPtr(-1))return;
  try{
   var e=new Entry{size=(uint)Marshal.SizeOf(typeof(Entry))};
   var candidates=new List<Entry>();
   if(Process32FirstW(snapshot,ref e)){do{candidates.Add(e);}while(Process32NextW(snapshot,ref e));}
   // Other processes' metadata never leaves this snapshot. In particular no titles,
   // command lines, registry, environment or file contents are read for those PIDs.
   for(int depth=0;depth<8&&members.Count<96;depth++){
    bool changed=false;
    foreach(var item in candidates){
     Seen parent;
     if(members.Count>=96||members.ContainsKey(item.pid)||!members.TryGetValue(item.parent,out parent))continue;
     var child=OpenProcess(QuerySync,false,item.pid);
     if(child==IntPtr.Zero)continue;
     long born,dead,k,u,pborn,pdead,pk,pu;
     if(!GetProcessTimes(child,out born,out dead,out k,out u)||
        !GetProcessTimes(parent.Handle,out pborn,out pdead,out pk,out pu)||
        born<pborn||(pdead!=0&&born>pdead)){CloseHandle(child);continue;}
     members.Add(item.pid,new Seen{Pid=item.pid,Parent=item.parent,Image=item.name,Handle=child,Born=born,FirstSeenMs=ElapsedMs});changed=true;
    }
    if(!changed)break;
   }
  }finally{CloseHandle(snapshot);}
 }
 public Seen WindowOwner(IntPtr hwnd){
  uint id;GetWindowThreadProcessId(hwnd,out id);
  Seen p;
  return members.TryGetValue(id,out p)&&!p.Exited?p:null;
 }
 public IntPtr[] Windows(){
  var result=new List<IntPtr>();
  EnumWindows((h,x)=>{if(IsWindowVisible(h)&&!IsIconic(h)&&WindowOwner(h)!=null)result.Add(h);return true;},IntPtr.Zero);
  return result.ToArray();
 }
 public bool IsVerifiedGameWindow(IntPtr hwnd){return WindowOwner(hwnd)!=null&&IsWindowVisible(hwnd)&&!IsIconic(hwnd)&&IsWindowEnabled(hwnd);}
 [DllImport("user32.dll",EntryPoint="SendMessageTimeoutW",SetLastError=true)]
 static extern IntPtr Ping(IntPtr window,uint message,UIntPtr wp,IntPtr lp,uint flags,uint timeout,out UIntPtr result);
 public bool Responsive(IntPtr hwnd){
  UIntPtr result;
  return IsVerifiedGameWindow(hwnd)&&Ping(hwnd,0,UIntPtr.Zero,IntPtr.Zero,3,250,out result)!=IntPtr.Zero;
 }
 public Visual Capture(IntPtr hwnd,string path,int timeoutMs){
  if(!IsVerifiedGameWindow(hwnd))return null;
  // PrintWindow renders this HWND alone, so other overlapping applications cannot
  // end up in the screenshot. A hung target cannot indefinitely hang the driver.
  var task=Task.Factory.StartNew(()=>{
   Rect r;if(!IsVerifiedGameWindow(hwnd)||!GetClientRect(hwnd,out r))return null;
   int w=r.r-r.l,h=r.b-r.t;
   if(w<480||h<300||w>8192||h>8192)return null;
   using(var b=new Bitmap(w,h,PixelFormat.Format24bppRgb)){
    bool ok;
    using(var g=Graphics.FromImage(b)){IntPtr dc=g.GetHdc();try{ok=PrintWindow(hwnd,dc,3);}finally{g.ReleaseHdc(dc);}}
    var v=new Visual{captured=ok,width=w,height=h,method="game HWND PrintWindow client content"};
    if(!ok)return v;
    int count=0, largest=0;
    var bins=new Dictionary<int,int>();
    // Ignore client borders/title band/menu and sample the center of the real game.
    for(int y=h/6;y<5*h/6;y+=Math.Max(1,h/125))for(int x=w/7;x<6*w/7;x+=Math.Max(1,w/150)){
     Color c=b.GetPixel(x,y);int key=((c.R>>4)<<8)|((c.G>>4)<<4)|(c.B>>4),n;
     bins.TryGetValue(key,out n); bins[key]=++n;count++;if(n>largest)largest=n;
    }
    v.distinctColors=bins.Count;v.nonDominantPoints=count-largest;
    v.content=bins.Count>=12&&v.nonDominantPoints>=Math.Max(250,count/25);
    if(v.content&&!String.IsNullOrEmpty(path)&&IsVerifiedGameWindow(hwnd))b.Save(path,ImageFormat.Png);
    return v;
   }
  });
  if(!task.Wait(timeoutMs))throw new TimeoutException("Verified game HWND capture timed out");
  return task.Result;
 }
 public int StopOnlyTracked(){
  int n=0;
  foreach(var p in Members){
   if(p.Exited)continue;
   var kill=OpenProcess(QuerySync|1,false,p.Pid);
   if(kill==IntPtr.Zero)continue;
   try{
    long born,dead,k,u;
    if(GetProcessTimes(kill,out born,out dead,out k,out u)&&p.Born!=0&&p.Born==born&&
       WaitForSingleObject(p.Handle,0)!=Closed&&TerminateProcess(kill,1)){n++;WaitForSingleObject(kill,1000);}
   }finally{CloseHandle(kill);}
  }
  return n;
 }
 public void Dispose(){foreach(var p in Members)CloseHandle(p.Handle);}
}
'@
 $compiler=@()
 try{
  Add-Type -ReferencedAssemblies @('System.dll','System.Drawing.dll','System.Core.dll') -TypeDefinition $nativeSource -ErrorAction SilentlyContinue -ErrorVariable compiler
 }catch{$compiler+=@($_)}
 if(!('G0Ordinary' -as [type])){
  $report.compileErrors=@(foreach($item in ($compiler|Select-Object -First 8)){
   $line=$null;$code=$null
   if([string]$item -match '[(]([0-9]+),[0-9]+[)].*?\b(CS[0-9]{4})\b'){$line=[int]$Matches[1];$code=$Matches[2]}
   elseif([string]$item -match '\b(CS[0-9]{4})\b'){$code=$Matches[1]}
   [ordered]@{code=$code;sourceLine=$line;exceptionType=$item.Exception.GetType().Name}
  })
  throw 'Native launch probe compilation failed'
 }
 $tree=New-Object G0Ordinary
 $report.phase='shell-open'
 $tree.Start($x.full,$work.full)
 $report.phase='observe-owned-game-window'
 $holdStart=$null;$candidate=[IntPtr]::Zero;$nativeError=$false
 $picture=Join-Path $OutDir 'game.png'
 $startupLimitMs=60000
 $readySince=$null;$nextSample=0
 function measureCapture($hwnd,$path){
  # The first synchronous PrintWindow can block during compositor startup.
  # Keep just one request in flight and distinguish a hung UI from slow capture.
  $start=$tree.ElapsedMs
  $entry=[ordered]@{atMs=$start;elapsedMs=0;content=$false;responsiveAfter=$false;timedOut=$false}
  try{
   $frame=$tree.Capture($hwnd,$path,12000)
   if($frame){$entry.content=$frame.content}
   return $frame
  }catch{
   $entry.timedOut=$_.Exception.GetBaseException() -is [TimeoutException]
   throw
  }finally{
   $entry.elapsedMs=$tree.ElapsedMs-$start
   $entry.responsiveAfter=$tree.Responsive($hwnd)
   $report.captures+=$entry
  }
 }
 do{
  $tree.Refresh()
  $winner=[IntPtr]::Zero
  foreach($h in $tree.Windows()){
   $label=[G0Owned]::Title($h);$class=[G0Owned]::Class($h)
   if($label -in @('少女计划无法启动','游戏画面已停止')){
    $report.startupError=$label;$nativeError=$true;break
   }
   if($label -cmatch '^少女计划(?: · (?:观察|小镇|日记|档案|设置))?$' -and $class -eq 'Chrome_WidgetWin_1' -and $tree.IsVerifiedGameWindow($h)){
    $winner=$h;break
   }
  }
  if($nativeError){throw 'Verified game-owned startup error dialog'}
  if($winner -ne [IntPtr]::Zero){
   if(!$report.openedWindow){$report.openedWindow=$true;$report.firstWindowMs=$tree.ElapsedMs}
   if($winner -ne $candidate){$holdStart=$null;$readySince=$null;$candidate=$winner;$nextSample=0}
   if(!$tree.Responsive($winner)){
    $report.unresponsiveSamples++;$holdStart=$null;$readySince=$null
   }elseif($null -eq $readySince){
    $readySince=$tree.ElapsedMs
    if($null -eq $report.firstResponsiveMs){$report.firstResponsiveMs=$readySince}
   }elseif($tree.ElapsedMs-$readySince -ge 500 -and $tree.ElapsedMs -ge $nextSample){
    $final=$null -ne $holdStart -and $tree.ElapsedMs-$holdStart -ge $HoldSeconds*1000
    $saveTo=if($final){$picture}else{$null}
    $v=measureCapture $winner $saveTo
    $nextSample=$tree.ElapsedMs+1000
    if(!$v -or !$v.content -or !$report.captures[-1].responsiveAfter -or !$tree.IsVerifiedGameWindow($winner)){
     $holdStart=$null
    }elseif($null -eq $holdStart){
     $holdStart=$tree.ElapsedMs;$owner=$tree.WindowOwner($winner)
     if($null -eq $report.firstContentMs){$report.firstContentMs=$holdStart}
    }elseif($final -and $tree.WindowOwner($winner) -eq $owner -and (Test-Path -LiteralPath $picture)){
     $report.contentEvidence=$v;$report.screenshot='game.png';$report.holdObservedMs=$tree.ElapsedMs-$holdStart;break
    }
   }
  }else{$candidate=[IntPtr]::Zero;$holdStart=$null;$readySince=$null}
  if($tree.Root.Exited -and @($tree.Members|Where-Object {!$_.Exited}).Count -eq 0){throw 'Launcher and every observed descendant exited before a sustained game window'}
  Start-Sleep -Milliseconds 140
 }while($tree.ElapsedMs -lt $startupLimitMs -or ($null -ne $holdStart -and $tree.ElapsedMs -lt ($startupLimitMs+($HoldSeconds+4)*1000)))
 if(!$report.contentEvidence){throw 'No sustained meaningful game-window content by deadline'}
 if(!$owner -or $tree.WindowOwner($candidate) -ne $owner -or ![G0Owned]::PostMessageW($candidate,0x10,[IntPtr]::Zero,[IntPtr]::Zero)){throw 'Could not send close to verified game HWND'}
 $report.closeDelivered=$true
 $report.phase='await-normal-close'
 $end=$tree.ElapsedMs+23000
 do{
  $tree.Refresh()
  if($owner.Exited -and $tree.Root.Exited -and @($tree.Members|Where-Object {!$_.Exited}).Count -eq 0){break}
  Start-Sleep -Milliseconds 140
 }while($tree.ElapsedMs -lt $end)
 if(!$owner.Exited -or !$tree.Root.Exited -or $null -eq $owner.ExitCode -or $owner.ExitCode -ne 0 -or $null -eq $tree.Root.ExitCode -or $tree.Root.ExitCode -ne 0){throw 'Normal zero-code exit was not independently observed for both launcher and game'}
 $exitStatus=0;$report.status='pass';$report.phase='complete'
}catch{
 if($_.Exception.Message -match '^(ShellExecuteEx[(]open[)] Win32 error [0-9]+|.*verified game HWND.*|.*sustained game.window.*|.*sustained meaningful.*|.*startup error dialog.*|Normal zero-code.*|.*isolated executable.*|.*Chinese and a space.*|.*temporary test directory.*|.*temporary directory.*|Reparse points.*|Native launch probe compilation failed)$'){
  $report.failure=$_.Exception.Message
 }else{$report.failure=$_.Exception.GetType().Name}
}finally{
 if($tree){
  $tree.Refresh()
  $report.exits.launcher=if($tree.Root){[ordered]@{pid=$tree.Root.Pid;exited=$tree.Root.Exited;exitCode=$tree.Root.ExitCode;hex=$tree.Root.ExitHex}}else{$null}
  $report.exits.owner=if($owner){[ordered]@{pid=$owner.Pid;exited=$owner.Exited;exitCode=$owner.ExitCode;hex=$owner.ExitHex}}else{$null}
  $report.processes=@($tree.Members|ForEach-Object {[ordered]@{pid=$_.Pid;parent=$_.Parent;image=$_.Image;firstSeenMs=$_.FirstSeenMs;exited=$_.Exited;exitCode=$_.ExitCode;hex=$_.ExitHex}})
  $report.forcedCleanupCount=$tree.StopOnlyTracked()
  if($report.forcedCleanupCount -gt 0 -and $report.status -eq 'pass'){$report.status='failed-or-unverified';$report.failure='A launch-owned process still needed forced cleanup';$exitStatus=1}
  $tree.Dispose()
 }
 $report.finishedUtc=[datetime]::UtcNow.ToString('o')
 $json=$report|ConvertTo-Json -Depth 7
 [IO.File]::WriteAllText((Join-Path $OutDir 'launch-observation.json'),$json+[Environment]::NewLine,(New-Object Text.UTF8Encoding($false)))
 [Console]::Out.WriteLine($report.status)
}
exit $exitStatus
