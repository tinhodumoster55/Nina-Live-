# NINA LIVE — Aplicativo de Computador

Aplicativo instalável da apresentadora virtual **Nina Live**: um programa de
verdade para o computador, com instalador, ícone na área de trabalho e janela
própria — sem precisar abrir o navegador.

Este projeto é só da Nina Live, separado de qualquer outro sistema.

## O que o aplicativo faz

- Abre o painel da Nina Live numa janela própria (palco, chat ao vivo,
  histórico, personalidade, voz e integrações — os mesmos dados do painel).
- Na primeira abertura, pede o endereço do painel uma única vez e guarda.
  Nas próximas, abre direto. Para trocar: menu **Painel → Trocar endereço
  do painel**.
- Instala como qualquer programa: pasta própria, atalho no menu iniciar /
  aplicativos e ícone **NINA LIVE** na área de trabalho.

## Como gerar o instalador

É preciso ter o **Node.js** (versão 20 ou mais nova) instalado no computador.

```bash
cd nina-live-desktop
npm install
npm run dist
```

O instalador sai na pasta `dist`:

- **Windows:** `NINA LIVE Setup 1.0.0.exe` (instalador NSIS, com escolha da
  pasta e atalho na área de trabalho)
- **Mac:** `NINA LIVE-1.0.0.dmg`
- **Linux:** `NINA LIVE-1.0.0.AppImage`

Para gerar só para um sistema: `npm run dist:win`, `npm run dist:mac` ou
`npm run dist:linux`.

Para testar sem instalar: `npm start` abre o aplicativo direto do projeto.

## Como instalar (para quem vai usar)

1. Abra o instalador gerado e siga os passos na tela.
2. Abra a Nina pelo ícone **NINA LIVE** na área de trabalho.
3. Na primeira vez, cole o endereço do painel da Nina e toque em
   **Abrir o painel da Nina**. Pronto — das próximas vezes ele abre direto.

## Estrutura do projeto

- `main.js` — processo principal: janela, menu, endereço salvo do painel.
- `preload.js` — ponte segura entre a tela inicial e o aplicativo.
- `start.html` — tela inicial (primeira abertura / troca de endereço).
- `assets/` — arte oficial da Nina usada no aplicativo, incluindo
  `assets/nina-live-icon.jpg`, a imagem oficial do ícone enviada pelo criador.
- `build/icon.ico` — ícone oficial do Windows, gerado da arte da Nina Live
  (roxo e azul neon, sem o logotipo da SOCIAL PRIME BR), com 8 tamanhos
  embutidos (16, 20, 24, 32, 48, 64, 128 e 256 px) para ficar nítido na área
  de trabalho, na barra de tarefas e no instalador.
- `build/icon.png` — ícone do aplicativo (512×512, mais os tamanhos
  `icon-16.png` a `icon-1024.png`), gerado da mesma arte oficial.
- `build/icon.icns` — ícone do macOS, gerado da mesma arte oficial.
- O instalador (NSIS) cria o atalho **NINA LIVE** na área de trabalho e no
  menu iniciar com esse ícone; dois cliques no atalho abrem o aplicativo.
- `package.json` — configuração do Electron e do instalador
  (electron-builder).
