# NINA LIVE

Apresentadora virtual NINA LIVE: painel de controle da live, com a Nina animada, voz feminina brasileira, chat com respostas pelo nome, e vinculação com Google, YouTube, Instagram e TikTok.

Projeto separado — não vinculado ao painel de cobrança SOCIAL PRIME BR.

## Pastas

- `painel/` — código-fonte do painel da Nina Live (cliente, servidor e migrações).
- `desktop/` — aplicativo de computador (Electron): instala no PC, abre em janela própria, sem navegador. Para gerar o instalador: `npm install` e depois `npm run dist` num computador com Node.js.

## Ícone

O ícone oficial é a arte da Nina Live (roxo e azul neon). Os arquivos de ícone binários (`.ico`, `.png`, `.icns`) não entram neste envio do GitHub, que só aceita arquivos de texto — eles estão no projeto desktop original, em `build/`, e o `package.json` do desktop já aponta para `build/icon.ico` no Windows.

## Banco de dados

Não vai o banco de dados real (`app.db`) neste repositório.
