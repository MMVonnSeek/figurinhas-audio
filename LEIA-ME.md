# Figurinhas com áudio

docs/      -> o site (vai para o GitHub Pages)
servidor/  -> o robô e o conversor (roda no seu PC)

## 1. Instalar (Windows, PowerShell)
    winget install OpenJS.NodeJS.LTS
    winget install Gyan.FFmpeg
    winget install Cloudflare.cloudflared
Feche e abra o PowerShell.

## 2. Configurar
Em servidor/config.js, preencha CANAL e ORIGEM_SITE (ex.: https://mmvonnseek.github.io).

## 3. Ligar o robô
    cd servidor
    npm install
    npm start
No celular do número do robô: WhatsApp > Aparelhos conectados > Conectar aparelho > leia o QR.
Use um número que NÃO seja o administrador do canal.

## 4. Abrir o servidor para a internet (outro PowerShell)
    cloudflared tunnel --url http://localhost:3000
Copie o endereço https://....trycloudflare.com e cole em docs/config.js.
O endereço muda toda vez que o cloudflared reinicia: atualize o arquivo no GitHub.

## 5. Publicar o site
Crie um repositório no GitHub e envie o conteúdo desta pasta (o .gitignore já protege "sessao").
NUNCA publique a pasta servidor/sessao: ela dá acesso ao seu WhatsApp.
Settings > Pages > Deploy from a branch > main > /docs.

## 6. Testar
Abra o site em outro celular, crie uma figurinha, toque em "Receber no WhatsApp" e envie a mensagem.
