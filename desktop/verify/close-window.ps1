param([Parameter(Mandatory=$true)][int]$GamePid)
$ErrorActionPreference='Stop'
# PowerShell did not spawn the Electron process. Do not read the unreliable
# Process.ExitCode property on a fresh Get-Process object after WaitForExit.
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class G0ProcessExit {
 [DllImport("kernel32.dll", SetLastError=true)] public static extern IntPtr OpenProcess(uint access,bool inherit,uint processId);
 [DllImport("kernel32.dll", SetLastError=true)] public static extern uint WaitForSingleObject(IntPtr handle,uint milliseconds);
 [DllImport("kernel32.dll", SetLastError=true)] public static extern bool GetExitCodeProcess(IntPtr handle,out uint exitCode);
 [DllImport("kernel32.dll")] public static extern bool CloseHandle(IntPtr handle);
}
'@
$handle=[G0ProcessExit]::OpenProcess(0x00101000,$false,[uint32]$GamePid)
if($handle -eq [IntPtr]::Zero){throw ("OpenProcess(query+synchronize) failed: "+[Runtime.InteropServices.Marshal]::GetLastWin32Error())}
try {
 $proc=Get-Process -Id $GamePid
 if(!$proc.CloseMainWindow()){throw "Normal window close request was not delivered"}
 $wait=[G0ProcessExit]::WaitForSingleObject($handle,23000)
 if($wait -ne 0){throw ("Process wait after normal close did not signal: "+$wait)}
 [uint32]$code=0
 if(![G0ProcessExit]::GetExitCodeProcess($handle,[ref]$code)){throw ("GetExitCodeProcess failed: "+[Runtime.InteropServices.Marshal]::GetLastWin32Error())}
 [pscustomobject]@{closeDelivered=$true;exited=$true;exitCode=$code;hex=('0x{0:X8}' -f $code)}|ConvertTo-Json -Compress
} finally { $null=[G0ProcessExit]::CloseHandle($handle) }
