import { useEffect, useRef, useState } from "react"
import type { ChangeEvent, FormEvent, KeyboardEvent, MouseEvent } from "react"
import { io } from "socket.io-client"
import type { Socket } from "socket.io-client"
import type { ChatFeedItem, ChatImage, ChatJoin, ChatLeave, ChatMessage, ChatRoom, ChatTyping, OnlineUser } from "../types/chat"
import { LoadButton } from "./LoadButton"

// Os botões de reação: clicar manda o emoji como mensagem
const EMOJIS = [
    { emoji: "🔥", label: "fogo" },
    { emoji: "💣", label: "bomba" },
    { emoji: "😉", label: "piscar" },
    { emoji: "💧", label: "água" },
    { emoji: "🎉", label: "festa" },
]

// O assistente é um "usuário" do chat: quem escreve @ia pergunta e a resposta volta como mensagem dele
const BOT_NAME = "🤖 ia"
const ASSISTANT_MENTION = "@ia "
const BOT_TIMEOUT_MS = 40000

// TF-10: as duas salas, o throttle do "digitando" e o limite da imagem
const ROOMS: { room: ChatRoom; label: string }[] = [
    { room: "geral", label: "# geral" },
    { room: "dev", label: "# dev" },
]
const TYPING_THROTTLE_MS = 1500
const TYPING_EXPIRES_MS = 3000
const MAX_IMAGE_BYTES = 500 * 1024

// "ana está digitando…" / "ana e beto estão digitando…"
function typingLabel(names: string[]): string {
    const verb = names.length === 1 ? "está digitando…" : "estão digitando…"
    const who = names.length <= 2 ? names.join(" e ") : `${names.slice(0, -1).join(", ")} e ${names[names.length - 1]}`

    return `${who} ${verb}`
}

function formatTime(sentAt: number): string {
    return new Date(sentAt).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })
}

// O chat (sem login): primeiro o nome, depois a sala. As mensagens chegam pelo túnel WebSocket
// (nginx → websocket → RabbitMQ) e o React só mostra o estado.
export function ChatApp() {
    const [nameDraft, setNameDraft] = useState("")
    const [name, setName] = useState("")
    const [isJoined, setIsJoined] = useState(false)
    const [feed, setFeed] = useState<ChatFeedItem[]>([])
    const [text, setText] = useState("")
    const [isConnected, setIsConnected] = useState(false)
    const [online, setOnline] = useState<OnlineUser[]>([])
    const [isBotThinking, setIsBotThinking] = useState(false)
    const [isMentionDismissed, setIsMentionDismissed] = useState(false)
    const [room, setRoom] = useState<ChatRoom>("geral")
    const [typingNames, setTypingNames] = useState<string[]>([])
    const [imageError, setImageError] = useState("")
    const [isSendingImage, setIsSendingImage] = useState(false)

    // Referências: o socket vive no heap (não renderiza) e o fim da lista é um elemento do HTML
    const socketRef = useRef<Socket | null>(null)
    const listRef = useRef<HTMLDivElement>(null)
    const roomRef = useRef<ChatRoom>("geral")
    const lastTypingSentRef = useRef(0)
    const typingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
    const imageInputRef = useRef<HTMLInputElement>(null)

    // Efeito 1: depois de entrar na sala, abre o túnel; a limpeza fecha a conexão
    useEffect(() => {
        if (!isJoined) {
            return
        }

        // Só WebSocket (sem polling): o nginx reparte as conexões entre as réplicas sem precisar de sticky
        const socket = io({ transports: ["websocket"] })

        // Ao conectar (e ao reconectar) o client diz o nome: o servidor guarda no socket e publica a presença
        const aoConectar = () => {
            setIsConnected(true)
            socket.emit("chat:join", { name, room: roomRef.current })
        }
        const aoDesconectar = () => setIsConnected(false)
        const aoReceber = (message: ChatMessage) => {
            setFeed(current => [...current, { kind: "message", message }])

            // A mensagem chegou: quem enviou não está mais "digitando"
            setTypingNames(current => current.filter(typingName => typingName !== message.name))

            // A resposta do bot chegou: some o "pensando"
            if (message.name === BOT_NAME) {
                setIsBotThinking(false)
            }
        }
        const aoEntrarAlguem = (join: ChatJoin) => setFeed(current => [...current, { kind: "join", join }])
        const aoSairAlguem = (leave: ChatLeave) => setFeed(current => [...current, { kind: "leave", leave }])
        const aoReceberOnline = (users: OnlineUser[]) => setOnline(users)

        // "fulano está digitando…": só dos outros, só da sala atual; some em 3 s sem novo aviso
        const aoDigitarAlguem = (typing: ChatTyping) => {
            if (typing.name === name || typing.room !== roomRef.current) {
                return
            }

            setTypingNames(current => current.includes(typing.name) ? current : [...current, typing.name])

            if (typingTimerRef.current) {
                clearTimeout(typingTimerRef.current)
            }

            typingTimerRef.current = setTimeout(() => setTypingNames([]), TYPING_EXPIRES_MS)
        }

        // A imagem volta do worker pelo exchange results e entra no feed da sala
        const aoReceberImagem = (image: ChatImage) => {
            setFeed(current => [...current, { kind: "image", image, receivedAt: Date.now() }])

            if (image.name === name) {
                setIsSendingImage(false)
            }
        }

        socket.on("connect", aoConectar)
        socket.on("disconnect", aoDesconectar)
        socket.on("chat:message", aoReceber)
        socket.on("chat:joined", aoEntrarAlguem)
        socket.on("chat:left", aoSairAlguem)
        socket.on("chat:typing", aoDigitarAlguem)
        socket.on("chat:image", aoReceberImagem)
        socket.on("presence:list", aoReceberOnline)

        socketRef.current = socket

        return () => {
            socket.off("connect", aoConectar)
            socket.off("disconnect", aoDesconectar)
            socket.off("chat:message", aoReceber)
            socket.off("chat:joined", aoEntrarAlguem)
            socket.off("chat:left", aoSairAlguem)
            socket.off("chat:typing", aoDigitarAlguem)
            socket.off("chat:image", aoReceberImagem)
            socket.off("presence:list", aoReceberOnline)

            if (typingTimerRef.current) {
                clearTimeout(typingTimerRef.current)
            }

            socket.disconnect()
        }
    }, [isJoined, name])

    // Efeito 2: depois de a tela atualizar com a mensagem nova, rola só a caixa do chat até o fim
    // (scrollIntoView rolaria a janela inteira, por isso rolamos o próprio container)
    useEffect(() => {
        const list = listRef.current
        if (!list) return
        list.scrollTo({ top: list.scrollHeight, behavior: "smooth" })
    }, [feed, isBotThinking, room])

    // Efeito 3: se o bot não responder em 40 s (worker fora do ar), para de esperar
    useEffect(() => {
        if (!isBotThinking) {
            return
        }

        const timer = setTimeout(() => setIsBotThinking(false), BOT_TIMEOUT_MS)

        return () => clearTimeout(timer)
    }, [isBotThinking])

    // Entrar: guarda o nome e liga o efeito do túnel
    function aoEntrar(event: FormEvent<HTMLFormElement>) {
        event.preventDefault()

        const trimmed = nameDraft.trim()

        if (!trimmed) {
            return
        }

        setName(trimmed)
        setIsJoined(true)
    }

    function aoDigitarNome(event: ChangeEvent<HTMLInputElement>) {
        setNameDraft(event.target.value)
    }

    // Enviar: emite pelo túnel e limpa o campo; a mensagem só aparece quando VOLTA do exchange
    function aoEnviar(event: FormEvent<HTMLFormElement>) {
        event.preventDefault()

        const trimmed = text.trim()

        if (!trimmed || !isConnected) {
            return
        }

        // A pergunta vai para a sala como qualquer mensagem; o servidor vê o @ia e chama o assistente
        if (trimmed.toLowerCase().startsWith(ASSISTANT_MENTION)) {
            setIsBotThinking(true)
        }

        socketRef.current?.emit("chat:message", { name, room, text: trimmed })
        setText("")
    }

    // Digitar: qualquer letra nova reabre o menu de @
    function aoDigitar(event: ChangeEvent<HTMLInputElement>) {
        setText(event.target.value)
        setIsMentionDismissed(false)

        // Avisa "estou digitando" no máximo 1 vez a cada ~1,5 s (throttle pelo horário do último envio)
        const now = Date.now()

        if (!event.target.value || !isConnected || now - lastTypingSentRef.current < TYPING_THROTTLE_MS) {
            return
        }

        lastTypingSentRef.current = now
        socketRef.current?.emit("chat:typing", { name, room })
    }

    // Trocar de sala: sai da antiga, entra na nova; o feed de cada sala fica guardado e filtrado
    function aoTrocarSala(event: MouseEvent<HTMLButtonElement>) {
        const nextRoom = event.currentTarget.dataset.room as ChatRoom | undefined

        if (!nextRoom || nextRoom === room || !isConnected) {
            return
        }

        socketRef.current?.emit("chat:leave", { name, room })
        socketRef.current?.emit("chat:join", { name, room: nextRoom })
        roomRef.current = nextRoom
        setRoom(nextRoom)
        setTypingNames([])
    }

    // Sair da sala: avisa os outros e volta para a tela do nome (a limpeza do efeito fecha o túnel)
    function aoSairSala() {
        socketRef.current?.emit("chat:leave", { name, room })
        setTypingNames([])
        setText("")
        setIsJoined(false)
    }

    // Botão de imagem: abre o seletor de arquivo escondido
    function aoClicarImagem() {
        imageInputRef.current?.click()
    }

    // Arquivo escolhido: valida o limite, lê como dataURL e emite; quem processa é o worker
    function aoEscolherImagem(event: ChangeEvent<HTMLInputElement>) {
        const file = event.target.files?.[0]
        event.target.value = ""

        if (!file || !isConnected) {
            return
        }

        if (file.size > MAX_IMAGE_BYTES) {
            setImageError(`Imagem muito grande: ${(file.size / 1024).toFixed(0)} KB (limite de 500 KB).`)
            return
        }

        setImageError("")
        setIsSendingImage(true)

        const reader = new FileReader()

        reader.onload = () => {
            socketRef.current?.emit("chat:image", { name, room, filename: file.name, data: String(reader.result) })
        }
        reader.onerror = () => {
            setIsSendingImage(false)
            setImageError("Não consegui ler o arquivo da imagem.")
        }
        reader.readAsDataURL(file)
    }

    // Escolher o @ia no menu: troca o "@" (ou "@i") digitado por "@ia " e segue escrevendo
    function aoEscolherMencao() {
        setText(current => current.replace(/@\w*$/, ASSISTANT_MENTION))
    }

    // Enter no campo com o menu aberto escolhe o @ia em vez de enviar; Esc fecha o menu
    function aoTeclar(event: KeyboardEvent<HTMLInputElement>) {
        if (!isMentionOpen) {
            return
        }

        if (event.key === "Enter" || event.key === "Tab") {
            event.preventDefault()
            aoEscolherMencao()
            return
        }

        if (event.key === "Escape") {
            setIsMentionDismissed(true)
        }
    }

    // Clique no item do menu: o mousedown não tira o foco do campo
    function aoClicarMencao(event: MouseEvent<HTMLButtonElement>) {
        event.preventDefault()
        aoEscolherMencao()
    }

    // Clique no emoji: o handler lê qual foi (data-emoji) e emite pelo túnel, igual ao envio do texto
    function aoClicarEmoji(event: MouseEvent<HTMLButtonElement>) {
        const emoji = event.currentTarget.dataset.emoji

        if (!emoji || !isConnected) {
            return
        }

        socketRef.current?.emit("chat:message", { name, room, text: emoji })
    }

    if (!isJoined) {
        return (
            <form className="card" onSubmit={aoEntrar}>
                <div className="card-body d-flex flex-column gap-3">
                    <label className="form-label mb-0" htmlFor="chat-name">Seu nome</label>
                    <input
                        id="chat-name"
                        className="form-control"
                        value={nameDraft}
                        onChange={aoDigitarNome}
                        placeholder="Como você quer aparecer?"
                        maxLength={30}
                        autoFocus
                    />
                    <button className="btn btn-primary" type="submit">Entrar na sala</button>
                </div>
            </form>
        )
    }

    // Menu de menção: aparece enquanto o texto termina em "@" (ou "@i", "@ia" sem espaço) e o aluno não fechou
    const mentionFragment = text.match(/(?:^|\s)@(\w*)$/)?.[1]
    const isMentionOpen = mentionFragment !== undefined && "ia".startsWith(mentionFragment.toLowerCase()) && !isMentionDismissed

    // Cada sala mostra só as suas mensagens, avisos e imagens
    const visibleFeed = feed.filter(item => {
        if (item.kind === "message") return item.message.room === room
        if (item.kind === "join") return item.join.room === room
        if (item.kind === "leave") return item.leave.room === room
        return item.image.room === room
    })

    const statusClass = isConnected ? "text-bg-success" : "text-bg-secondary"
    const statusLabel = isConnected ? "conectado" : "conectando..."

    return (
        <>
        <div className="card">
            <div className="card-header d-flex justify-content-between align-items-center flex-wrap gap-2">
                <div className="d-flex align-items-center gap-2">
                    {ROOMS.map(item => (
                        <button
                            key={item.room}
                            type="button"
                            className={`btn btn-sm ${item.room === room ? "btn-primary" : "btn-outline-primary"}`}
                            data-room={item.room}
                            disabled={!isConnected}
                            onClick={aoTrocarSala}
                        >
                            {item.label}
                        </button>
                    ))}
                    <strong>{name}</strong>
                </div>
                <div className="d-flex align-items-center gap-2">
                    <span className={`badge ${statusClass}`}>{statusLabel}</span>
                    <button type="button" className="btn btn-sm btn-outline-danger" onClick={aoSairSala}>Sair da sala</button>
                </div>
            </div>

            <div ref={listRef} className="card-body" style={{ height: "55vh", overflowY: "auto" }}>
                {visibleFeed.length === 0 && <p className="text-muted">Nenhuma mensagem ainda. Escreva a primeira.</p>}

                {visibleFeed.map(item => {
                    if (item.kind === "join") {
                        const who = item.join.name === name ? "Você" : item.join.name

                        return (
                            <p key={`join-${item.join.sentAt}-${item.join.name}`} className="text-center my-2">
                                {/* Mensagem de sistema: cor própria (verde), diferente das bolhas dos participantes */}
                                <span className="badge rounded-pill bg-success-subtle text-success-emphasis fw-normal px-3 py-2">
                                    ➜ {who} entrou na sala · {formatTime(item.join.sentAt)}
                                </span>
                            </p>
                        )
                    }

                    if (item.kind === "leave") {
                        const who = item.leave.name === name ? "Você" : item.leave.name

                        return (
                            <p key={`leave-${item.leave.sentAt}-${item.leave.name}`} className="text-center my-2">
                                {/* "Saiu da sala" em outra cor (amarelo), diferente do "entrou" (verde) */}
                                <span className="badge rounded-pill bg-warning-subtle text-warning-emphasis fw-normal px-3 py-2">
                                    ➜ {who} saiu da sala · {formatTime(item.leave.sentAt)}
                                </span>
                            </p>
                        )
                    }

                    if (item.kind === "image") {
                        const image = item.image
                        const isMineImage = image.name === name
                        const alignImage = isMineImage ? "align-items-end" : "align-items-start"

                        return (
                            <div key={`image-${item.receivedAt}-${image.name}-${image.filename}`} className={`d-flex flex-column ${alignImage} mb-2`}>
                                <small className="text-muted">{isMineImage ? "você" : image.name} enviou uma imagem</small>
                                <img src={image.thumb} alt={image.filename} className="rounded-3" style={{ maxWidth: "75%", maxHeight: "320px" }} />
                            </div>
                        )
                    }

                    const message = item.message
                    const isMine = message.name === name
                    const isBot = message.name === BOT_NAME
                    const align = isMine ? "align-items-end" : "align-items-start"
                    const bubble = isMine ? "bg-primary text-white" : isBot ? "bg-success-subtle text-success-emphasis" : "bg-light"
                    const isEmoji = EMOJIS.some(emojiItem => emojiItem.emoji === message.text)
                    const size = isEmoji ? "fs-1" : ""

                    return (
                        <div key={`${message.sentAt}-${message.name}-${message.text}`} className={`d-flex flex-column ${align} mb-2`}>
                            <small className="text-muted">{isMine ? "você" : message.name} · {formatTime(message.sentAt)}</small>
                            <span className={`rounded-3 px-3 py-2 ${bubble} ${size}`} style={{ maxWidth: "75%", whiteSpace: "pre-wrap" }}>{message.text}</span>
                        </div>
                    )
                })}


                {isBotThinking && <p className="text-muted small mb-0">{BOT_NAME} está consultando as Tools do servidor MCP...</p>}
            </div>

            <div className="card-footer d-flex gap-2 pb-0 border-top-0">
                {EMOJIS.map(item => (
                    <button
                        key={item.emoji}
                        type="button"
                        className="btn btn-outline-secondary fs-4 py-0"
                        data-emoji={item.emoji}
                        title={item.label}
                        aria-label={item.label}
                        disabled={!isConnected}
                        onClick={aoClicarEmoji}
                    >
                        {item.emoji}
                    </button>
                ))}
            </div>

            {typingNames.length > 0 && <p className="text-muted small px-3 pt-2 mb-0">{typingLabel(typingNames)}</p>}
            {imageError && <p className="text-danger small px-3 pt-2 mb-0">{imageError}</p>}
            {isSendingImage && <p className="text-muted small px-3 pt-2 mb-0">Processando imagem no worker...</p>}

            <form className="card-footer d-flex gap-2 position-relative" onSubmit={aoEnviar}>
                {isMentionOpen && (
                    <div className="list-group position-absolute bottom-100 start-0 ms-3 mb-1 shadow-sm">
                        <button type="button" className="list-group-item list-group-item-action" onMouseDown={aoClicarMencao}>
                            <strong>@ia</strong> <small className="text-muted">pergunte sobre tarefas, usuários e mensagens · Enter</small>
                        </button>
                    </div>
                )}

                <input
                    className="form-control"
                    value={text}
                    onChange={aoDigitar}
                    onKeyDown={aoTeclar}
                    placeholder="Digite uma mensagem... ou @ para chamar a IA"
                    maxLength={500}
                    autoFocus
                />
                <input ref={imageInputRef} type="file" accept="image/*" className="d-none" onChange={aoEscolherImagem} />
                <button className="btn btn-outline-secondary" type="button" disabled={!isConnected || isSendingImage} onClick={aoClicarImagem}>📎 imagem</button>
                <button className="btn btn-primary" type="submit" disabled={!isConnected}>Enviar</button>
            </form>
        </div>

        <div className="card mt-3">
            <div className="card-header"><strong>Online agora ({online.length})</strong></div>

            <ul className="list-group list-group-flush">
                {online.length === 0 && <li className="list-group-item text-muted">Ninguém por aqui ainda.</li>}

                {online.map(user => {
                    const isMe = user.name === name

                    return (
                        <li key={user.id} className="list-group-item d-flex justify-content-between align-items-center">
                            <span>🟢 {user.name}{isMe ? " (você)" : ""}</span>
                            <code>{user.ip}</code>
                        </li>
                    )
                })}
            </ul>
        </div>

        <LoadButton />
        </>
    )
}
