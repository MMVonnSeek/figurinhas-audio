import { execFile } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { mkdirSync } from 'node:fs'
import { rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import express from 'express'
import cors from 'cors'
import multer from 'multer'
import pino from 'pino'
import qrcode from 'qrcode-terminal'
import makeWASocket, {
  DisconnectReason, fetchLatestBaileysVersion, generateWAMessageFromContent,
  prepareWAMessageMedia, proto, useMultiFileAuthState,
} from 'baileys'
import { Sticker, StickerTypes, patchBaileysProto } from 'wa-sticker-formatter'
import config from './config.js'

patchBaileysProto(proto)
const run = promisify(execFile)
const TEMP = join(tmpdir(), 'figurinhas')
mkdirSync(TEMP, { recursive: true })

const pedidos = new Map() // código -> figurinha pronta (fica 30 min na memória)
const usos = new Map()    // IP -> horários dos últimos pedidos
let sock, conectado = false, fila = Promise.resolve(), naFila = 0

// ---------- Conversão ----------
const num = (v, min, max, padrao) =>
  Number.isFinite(+v) ? Math.min(max, Math.max(min, +v)) : padrao

// só aceita formatos de mídia comuns e só lê arquivos locais
const SEGURO = ['-protocol_whitelist', 'file',
  '-format_whitelist', 'mov,mp4,m4a,3gp,3g2,mj2,matroska,webm,mp3,ogg,wav,aac,flac']

async function converter(video, audio, b) {
  const inicio = num(b.inicio, 0, 36000, 0)
  const duracao = num(b.duracao, 1, 20, 5)
  const zoom = num(b.zoom, 1, 3, 1)
  const x = num(b.x, 0, 1, 0.5)
  const y = num(b.y, 0, 1, 0.5)
  const saida = join(TEMP, randomBytes(8).toString('hex') + '.mp4')
  const lado = `min(iw\\,ih)/${zoom}`
  const filtro = `crop=w=${lado}:h=${lado}:x=(iw-ow)*${x}:y=(ih-oh)*${y},scale=512:512,setsar=1`

  const args = ['-y', ...SEGURO, '-ss', String(inicio), '-i', video]
  if (audio) args.push(...SEGURO, '-i', audio)
  args.push('-map', '0:v:0', '-map', audio ? '1:a:0' : '0:a:0?', '-vf', filtro,
    '-t', String(duracao), '-r', '15', '-c:v', 'libx264', '-pix_fmt', 'yuv420p',
    '-c:a', 'aac', saida)
  try {
    await run('ffmpeg', args, { timeout: 90000 })
    const figurinha = new Sticker(saida, {
      pack: config.NOME_DO_PACOTE, type: StickerTypes.CROPPED, maxDuration: duracao,
    })
    // vídeo sem áudio (e nenhum áudio enviado) vira figurinha animada comum
    const { stdout } = await run('ffprobe', ['-v', 'error', '-select_streams', 'a',
      '-show_entries', 'stream=index', '-of', 'csv=p=0', saida])
    return stdout.trim() ? await figurinha.toSoundSticker() : await figurinha.toMessage()
  } finally {
    await rm(saida, { force: true })
  }
}

// ---------- API ----------
const app = express()
app.use(cors({ origin: config.ORIGEM_SITE }))
const upload = multer({ dest: TEMP, limits: { fileSize: 50 * 1024 * 1024, files: 2 } })

function limitar(req, res, next) {
  const ip = req.headers['cf-connecting-ip'] || req.ip
  const recentes = (usos.get(ip) || []).filter((t) => Date.now() - t < 600000)
  if (recentes.length >= 30) return res.status(429).json({ erro: 'Muitas figurinhas. Tente em 10 minutos.' })
  if (naFila >= 5) return res.status(503).json({ erro: 'Servidor ocupado. Tente em 1 minuto.' })
  usos.set(ip, [...recentes, Date.now()])
  next()
}

app.post('/figurinha', limitar, upload.fields([{ name: 'video' }, { name: 'audio' }]), async (req, res) => {
  // (o modo SEM_WHATSAPP=1 serve só para testar a conversão)
  const video = req.files?.video?.[0]?.path
  const audio = req.files?.audio?.[0]?.path
  naFila++
  try {
    if (!video) return res.status(400).json({ erro: 'Envie um vídeo.' })
    const tarefa = fila.then(() => converter(video, audio, req.body)) // uma conversão por vez
    fila = tarefa.catch(() => {})
    const figurinha = await tarefa
    const codigo = 'FIG-' + randomBytes(4).toString('hex').toUpperCase()
    pedidos.set(codigo, figurinha)
    setTimeout(() => pedidos.delete(codigo), 30 * 60000)
    res.json({ codigo, numero: sock?.user?.id.split(/[:@]/)[0] })
  } catch (e) {
    console.error(e.message)
    res.status(400).json({ erro: 'Não consegui converter. Tente outro vídeo ou um trecho diferente.' })
  } finally {
    naFila--
    for (const f of [video, audio]) if (f) await rm(f, { force: true })
  }
})

app.use((err, req, res, next) => res.status(400).json({ erro: 'Arquivo inválido ou maior que 50 MB.' }))

// ---------- WhatsApp ----------
async function enviar(jid, s) {
  if (!s.audio) return sock.sendMessage(jid, s)
  const opcoes = { upload: sock.waUploadToServer }
  const { audioMessage } = await prepareWAMessageMedia(
    { audio: s.audio, mimetype: 'audio/ogg; codecs=opus', ptt: false, seconds: s.seconds }, opcoes)
  const { stickerMessage } = await prepareWAMessageMedia(
    { sticker: s.sticker, isAnimated: true, width: s.width, height: s.height }, opcoes)
  const conteudo = { audioStickerMessage: { message: { stickerMessage: {
    ...stickerMessage, audioMessage: { ...audioMessage, waveform: s.waveform } } } } }
  const msg = generateWAMessageFromContent(jid, conteudo, { userJid: sock.user.id })
  await sock.relayMessage(jid, msg.message, { messageId: msg.key.id })
}

async function conectar() {
  const { state, saveCreds } = await useMultiFileAuthState('sessao')
  const { version } = await fetchLatestBaileysVersion()
  sock = makeWASocket({ auth: state, version, logger: pino({ level: 'silent' }) })
  sock.ev.on('creds.update', saveCreds)
  sock.ev.on('connection.update', ({ connection, lastDisconnect, qr }) => {
    if (qr) qrcode.generate(qr, { small: true })
    if (connection === 'open') { conectado = true; console.log('WhatsApp conectado!') }
    if (connection === 'close') {
      conectado = false
      if (lastDisconnect?.error?.output?.statusCode === DisconnectReason.loggedOut)
        console.log('Sessão encerrada. Apague a pasta "sessao" e rode de novo.')
      else setTimeout(conectar, 5000)
    }
  })
  sock.ev.on('messages.upsert', async ({ messages, type }) => {
    if (type !== 'notify') return
    for (const m of messages) {
      const jid = m.key.remoteJid
      if (!jid || jid.endsWith('@g.us')) continue
      const texto = m.message?.conversation || m.message?.extendedTextMessage?.text || ''
      const codigo = texto.toUpperCase().match(/FIG-[0-9A-F]{8}/)?.[0]
      const figurinha = codigo && pedidos.get(codigo)
      if (!figurinha) continue
      pedidos.delete(codigo)
      try {
        await enviar(jid, figurinha)
        await sock.sendMessage(jid, { text: 'Sua figurinha! 🎉 Toque nela para adicionar aos favoritos ou encaminhe para quem quiser.' })
      } catch (e) {
        pedidos.set(codigo, figurinha)
        console.error('Falha ao enviar:', e.message)
      }
    }
  })
}

app.listen(config.PORTA, () => console.log(`API em http://localhost:${config.PORTA}`))
if (!process.env.SEM_WHATSAPP) conectar()
