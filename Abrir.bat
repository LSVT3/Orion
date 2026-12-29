@echo off
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 goto semnode
node -e "process.exit(+process.versions.node.split('.')[0]>=18?0:1)"
if errorlevel 1 goto semnode
node servidor.cjs
pause
exit /b
:semnode
echo O Node.js nao foi encontrado (ou e muito antigo).
echo Instale a versao LTS em https://nodejs.org e de dois cliques em Abrir.bat de novo.
pause
