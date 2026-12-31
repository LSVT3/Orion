; Instalador do Orion (Inno Setup 6). Montado pelo workflow .github/workflows/instalador.yml.
; Espera em instalador\arquivos o aplicativo montado por "npm run empacotar" (Orion.exe já traz o Electron e o Node).
; Instala só para o usuário atual (sem pedir administrador), porque o programa grava o log na própria pasta.
#ifndef Versao
  #define Versao "0.0.0"
#endif

[Setup]
AppId={{7C1E5B52-9D0B-4F5E-9A3C-2B6E0F4D8A11}
AppName=Orion
AppVersion={#Versao}
AppPublisher=Orion
AppPublisherURL=https://github.com/LSVT3/Orion
DefaultDirName={localappdata}\Programs\Orion
PrivilegesRequired=lowest
DisableProgramGroupPage=yes
DisableDirPage=yes
ArchitecturesAllowed=x64
ArchitecturesInstallIn64BitMode=x64
SetupIconFile=..\lancador\Orion.ico
UninstallDisplayIcon={app}\Orion.exe
OutputDir=saida
OutputBaseFilename=Orion-{#Versao}-instalador
Compression=lzma2
SolidCompression=yes
WizardStyle=modern

[Languages]
Name: "pt"; MessagesFile: "compiler:Languages\BrazilianPortuguese.isl"

[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"

[Files]
Source: "arquivos\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs

[InstallDelete]
; restos da versão que abria no navegador
Type: files; Name: "{app}\node.exe"
Type: files; Name: "{app}\servidor.cjs"
Type: files; Name: "{app}\tela.html"
Type: files; Name: "{app}\camera.ps1"
Type: files; Name: "{app}\canon.ps1"
Type: files; Name: "{app}\LICENCA-NODE.txt"

[Icons]
Name: "{autoprograms}\Orion"; Filename: "{app}\Orion.exe"
Name: "{autodesktop}\Orion"; Filename: "{app}\Orion.exe"; Tasks: desktopicon

[Run]
Filename: "{app}\Orion.exe"; Description: "{cm:LaunchProgram,Orion}"; Flags: nowait postinstall skipifsilent

[UninstallDelete]
Type: filesandordirs; Name: "{app}\resources\app\logs"
