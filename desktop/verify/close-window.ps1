param([Parameter(Mandatory=$true)][int]$GamePid)
$ErrorActionPreference='Stop'
. (Join-Path $PSScriptRoot 'owned-windows.ps1')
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
 # Process.MainWindowHandle may identify an input-method overlay on the
 # private desktop. Send the same WM_CLOSE only to the isolated game window.
 $gameWindows=@(foreach($window in [G0Owned]::Roots($GamePid)){
  if([G0Owned]::Pid($window) -eq $GamePid -and [G0Owned]::Class($window) -ceq 'Chrome_WidgetWin_1' -and
     [G0Owned]::Title($window) -cmatch '^\u5c11\u5973\u8ba1\u5212(?: \u00b7 .+)?$'){$window}
 })
 if($gameWindows.Count -ne 1){throw "Expected one verified game window"}
 $window=$gameWindows[0]
 if(![G0Owned]::IsWindowEnabled($window) -or [G0Owned]::Pid($window) -ne $GamePid -or
    ![G0Owned]::PostMessageW($window,0x0010,[IntPtr]::Zero,[IntPtr]::Zero)){
   throw "Normal window close request was not delivered"
 }
 $wait=[G0ProcessExit]::WaitForSingleObject($handle,23000)
 if($wait -ne 0){throw ("Process wait after normal close did not signal: "+$wait)}
 [uint32]$code=0
 if(![G0ProcessExit]::GetExitCodeProcess($handle,[ref]$code)){throw ("GetExitCodeProcess failed: "+[Runtime.InteropServices.Marshal]::GetLastWin32Error())}
 [pscustomobject]@{closeDelivered=$true;exited=$true;exitCode=$code;hex=('0x{0:X8}' -f $code)}|ConvertTo-Json -Compress
} finally { $null=[G0ProcessExit]::CloseHandle($handle) }
