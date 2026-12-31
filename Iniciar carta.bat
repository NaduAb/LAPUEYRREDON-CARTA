@echo off
title Carta La Pueyrredon
cd /d "%~dp0"
echo Iniciando la carta... (no cierres esta ventana)
start "" http://localhost:8080/barra
node server.js
pause
