param([Parameter(Mandatory=$true)][int]$GamePid,[ValidateSet('save','open','grant')][string]$Kind,[string]$Path)
$ErrorActionPreference='Stop'
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
$AE=[System.Windows.Automation.AutomationElement]
$Scope=[System.Windows.Automation.TreeScope]
function prop($k,$v) { New-Object System.Windows.Automation.PropertyCondition($k,$v) }
$deadline=[datetime]::UtcNow.AddSeconds(22)
while ([datetime]::UtcNow -lt $deadline) {
  $top=$AE::RootElement.FindAll($Scope::Children,(prop $AE::ProcessIdProperty $GamePid))
  $dialogs=@(foreach($t in $top){ if($t.Current.ClassName -eq '#32770'){$t}; foreach($child in $t.FindAll($Scope::Children,(prop $AE::ClassNameProperty '#32770'))){if($child.Current.ProcessId -eq $GamePid){$child}} })
  foreach ($win in $dialogs) {
    try {
      if ($win.Current.ClassName -ne '#32770') { continue }
      $buttons=$win.FindAll($Scope::Descendants,(prop $AE::ControlTypeProperty ([System.Windows.Automation.ControlType]::Button)))
      if ($Kind -eq 'grant') {
        if ($win.Current.Name -notmatch '模型服务授权') { continue }
        if ($Path -notmatch '^http://127\.0\.0\.1:[1-9]\d{0,4}/v1$') { throw 'Invalid local QA mock origin' }
        $texts=$win.FindAll($Scope::Descendants,(prop $AE::ControlTypeProperty ([System.Windows.Automation.ControlType]::Text)))
        $detail=(@($texts|ForEach-Object {$_.Current.Name}) -join [Environment]::NewLine)
        if($detail -notmatch ([regex]::Escape($Path)+'(?:\s|$)') -or $detail -notmatch '协议：chat(?:\s|$)'){continue}
        $btn=@($buttons | Where-Object {$_.Current.Name -eq '允许本次运行'}) | Select-Object -First 1
      } else {
        $pattern=if($Kind -eq 'save'){'^(?:保存|Save)(?:\s*[（(].*[)）])?$'} else {'^(?:打开|Open)(?:\s*[（(].*[)）])?$'}
        $btn=@($buttons|Where-Object {$_.Current.Name.Replace('&','') -match $pattern})|Select-Object -First 1
        if(!$btn -and ($win.Current.Name -in @('导出 JSON 文件','读取 JSON 文件'))){$btn=@($buttons|Where-Object {$_.Current.AutomationId -eq '1'})|Select-Object -First 1}
        if(!$btn) { continue }
        $file=$win.FindFirst($Scope::Descendants,(prop $AE::AutomationIdProperty '1148'))
        $edit=$null
        if($file){$edit=$file.FindFirst($Scope::Descendants,(prop $AE::ControlTypeProperty ([System.Windows.Automation.ControlType]::Edit)))}
        if(!$edit){
          $edits=$win.FindAll($Scope::Descendants,(prop $AE::ControlTypeProperty ([System.Windows.Automation.ControlType]::Edit)))
          $edit=@($edits|Where-Object {$_.Current.Name -match '文件名|File name' -or $_.Current.AutomationId -eq '1001'})|Select-Object -First 1
        }
        if(!$edit) { continue }
        $edit.GetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern).SetValue($Path)
      }
      if(!$btn){continue}
      $btn.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke()
      Write-Output 'ok'; exit 0
    } catch [System.Windows.Automation.ElementNotAvailableException] { continue }
  };Start-Sleep -Milliseconds 150
};throw "Did not find the expected $Kind modal in launched game PID."
