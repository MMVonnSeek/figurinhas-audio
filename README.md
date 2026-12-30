![Figurinhas com áudio](MMVonnSeek.png)

# Figurinhas com áudio para WhatsApp

![Demonstração](demo.gif)

Você envia um vídeo pelo navegador, escolhe o trecho e o enquadramento, e recebe a figurinha no seu WhatsApp, com som.

Site: https://mmvonnseek.github.io/figurinhas-audio/
(funciona apenas enquanto o meu servidor estiver ligado)

## Como funciona

O GitHub Pages só entrega arquivos. Ele não converte vídeo nem conversa com o WhatsApp, então o projeto tem duas partes:

```
docs/      a página (GitHub Pages)
servidor/  a API e o robô (rodam no seu computador ou em um VPS)
```

O caminho de um pedido:

1. A página envia o vídeo e os ajustes para `POST /figurinha`.
2. O FFmpeg corta o trecho, recorta o quadrado e gera um MP4 de 512x512.
3. A biblioteca `wa-sticker-formatter` transforma o MP4 em WebP animado e áudio Ogg Opus.
4. A API devolve um código, como `FIG-1A2B3C4D`.
5. Você envia o código ao robô, e ele responde com a figurinha.

**Por que o código?** Para o site não precisar pedir telefone. Quem manda a primeira mensagem é a própria pessoa, e o código diz qual figurinha é a dela. Ninguém consegue usar o site para disparar mensagens ao número de outra pessoa.

## Antes de começar

O robô usa a [Baileys](https://github.com/WhiskeySockets/Baileys), uma biblioteca **não oficial**. Isso contraria os termos do WhatsApp e o número pode ser banido. Use um número que você possa perder, nunca o seu principal.

Você vai precisar de:

- Ubuntu (usei o 26.04) ou outra distribuição Linux
- Node.js 20.9 ou mais novo
- FFmpeg
- cloudflared
- um número de WhatsApp para o robô

## Passo a passo

### 1. Instale as dependências

```bash
sudo apt update
sudo apt install -y nodejs npm ffmpeg git curl
curl -LO https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-amd64.deb
sudo apt install -y ./cloudflared-linux-amd64.deb
rm cloudflared-linux-amd64.deb
```

### 2. Faça um fork e clone o seu

```bash
git clone https://github.com/SEU_USUARIO/figurinhas-audio.git
cd figurinhas-audio/servidor
npm install
```

### 3. Configure

Em `servidor/config.js`:

```js
ORIGEM_SITE: 'https://seuusuario.github.io', // sem barra e sem o nome do repositório
NOME_DO_PACOTE: 'Nome que aparece na figurinha',
```

`ORIGEM_SITE` controla o CORS. Se estiver errado, a página mostra "Servidor fora do ar" mesmo com tudo ligado.

### 4. Ligue o robô

```bash
npm start
```

No celular do número do robô, abra **Aparelhos conectados** e leia o QR code.

### 5. Abra o túnel

Em outro terminal:

```bash
cloudflared tunnel --url http://localhost:3000
```

Copie o endereço `trycloudflare.com` para `docs/config.js`:

```js
const API = 'https://seu-endereco.trycloudflare.com'
```

Esse endereço muda sempre que o túnel reinicia. Para algo permanente, use um túnel nomeado ou um VPS com domínio.

### 6. Publique a página

Faça commit e push. Depois, em **Settings > Pages**, escolha **Deploy from a branch**, branch `main`, pasta `/docs`.

## Atalho para o dia a dia

Depois da primeira configuração, rode `./iniciar.sh`. Ele abre o túnel, grava o endereço novo em `docs/config.js`, envia ao GitHub e liga o robô.

## Limites que deixei no código

| O quê | Valor |
|---|---|
| Tamanho do upload | 50 MB por arquivo |
| Duração | 1 a 20 segundos (padrão 5) |
| Pedidos por IP | 5 a cada 10 minutos |
| Fila de conversão | até 5 pedidos, um por vez |
| Validade do código | 30 minutos |

As figurinhas prontas ficam na memória. Se o servidor reiniciar, os códigos pendentes deixam de valer.

Vídeo sem som vira figurinha animada comum, a menos que você envie um áudio. A reprodução de sons longos pode variar entre aparelhos.

## Problemas que encontrei

**Erro 502 no endereço do túnel.** O `cloudflared` está no ar, mas o robô não. Rode `npm start`.

**Mandei o código e nada voltou.** Confira se o robô mostra "WhatsApp conectado!" e se o código ainda está na validade.

**"Muitas figurinhas".** É o limite por IP. Aguarde ou reinicie o servidor durante os testes.

## Segurança

A pasta `servidor/sessao` dá acesso à conta do robô. Ela está no `.gitignore`; não a publique nem compartilhe.

A API fica exposta na internet. Antes de abrir para muita gente, revise os limites e mantenha o FFmpeg atualizado.

## Créditos

- [Baileys](https://github.com/WhiskeySockets/Baileys), conexão com o WhatsApp
- [wa-sticker-formatter](https://github.com/AlenVelocity/wa-sticker-formatter), de AlenVelocity, licença MIT. A versão 5.1.0 está em `servidor/vendor` porque ainda não estava no npm quando montei o projeto
- [FFmpeg](https://ffmpeg.org) e [cloudflared](https://github.com/cloudflare/cloudflared)

Projeto independente, sem vínculo com o WhatsApp ou a Meta.
