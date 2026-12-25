param([string]$PidCsv,[int]$Seconds)
$ErrorActionPreference='Stop'
$ids=@($PidCsv.Split(',')|ForEach-Object{[int]$_})
# CDP can keep document.visibilityState at "visible" even when Windows
# throttles the minimized host. Only inspect the launched process set.
Add-Type -TypeDefinition 'using System;using System.Runtime.InteropServices;public static class G0WindowState{[DllImport("user32.dll")]public static extern bool IsIconic(IntPtr hwnd);}'
$deadline=[datetime]::UtcNow.AddSeconds($Seconds)
do {
 $v=[ordered]@{wallUtc=[datetime]::UtcNow.ToString('o'); workingSetBytes=$null;privateBytes=$null;gpu3dBusiestEnginePct=$null;gpuDedicatedBytes=$null;gpuSharedBytes=$null}
 $p=@(Get-Process -Id $ids -ErrorAction SilentlyContinue)
 $v.minimized=$false
 foreach($process in $p){
   $handle=$process.MainWindowHandle
   if($handle -ne [IntPtr]::Zero -and [G0WindowState]::IsIconic($handle)){$v.minimized=$true;break}
 }
 if($p.Count){$v.workingSetBytes=($p|Measure-Object WorkingSet64 -Sum).Sum;$v.privateBytes=($p|Measure-Object PrivateMemorySize64 -Sum).Sum}
 try{
   $eng=@(Get-CimInstance -ClassName Win32_PerfFormattedData_GPUPerformanceCounters_GPUEngine -OperationTimeoutSec 3 -ErrorAction Stop |Where-Object {$_.Name -match '^pid_(\d+)_(.+_engtype_3D)$' -and $ids -contains [int]$Matches[1]})
   if($eng.Count){$loads=@{};foreach($e in $eng){$n=$e.Name -replace '^pid_\d+_','';$loads[$n]+=[double]$e.UtilizationPercentage};$v.gpu3dBusiestEnginePct=($loads.Values|Measure-Object -Maximum).Maximum}
 }catch{}
 try{
   $mem=@(Get-CimInstance -ClassName Win32_PerfFormattedData_GPUPerformanceCounters_GPUProcessMemory -OperationTimeoutSec 3 -ErrorAction Stop|Where-Object {$_.Name -match '^pid_(\d+)_' -and $ids -contains [int]$Matches[1]})
   if($mem.Count){$v.gpuDedicatedBytes=($mem|Measure-Object DedicatedUsage -Sum).Sum;$v.gpuSharedBytes=($mem|Measure-Object SharedUsage -Sum).Sum}
 }catch{}
 [console]::WriteLine(($v|ConvertTo-Json -Compress));[console]::Out.Flush()
 if([datetime]::UtcNow.AddSeconds(2) -ge $deadline){break};Start-Sleep -Seconds 2
}while([datetime]::UtcNow -lt $deadline)
