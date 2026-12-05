' 隱藏視窗起 AgentOffice server（開機自動用，唔會彈黑色視窗）
' 全部用絕對路徑，唔倚賴 working directory（隱藏啟動時 CWD 唔一定跟得到）
Set fso = CreateObject("Scripting.FileSystemObject")
base = fso.GetParentFolderName(WScript.ScriptFullName)
Set sh = CreateObject("WScript.Shell")
sh.CurrentDirectory = base
q = Chr(34)
sh.Run "cmd /c " & q & base & "\server_quiet.bat" & q, 0, False
