import { createEvent } from '../../../utils/event.js'

const ROOMS = ['geral', 'dev']

/**
 * Chat: o client sai da sala (chat:leave), ao trocar de sala ou ao clicar em "Sair da sala".
 * Tira o socket da sala do Socket.IO, atualiza a presença e avisa os outros da sala (chat:left).
 */
export default createEvent({
    name: 'chat:leave',
    handle: async (payload, context) => {
        const name = String(payload?.name ?? context.socket.data.name ?? '').trim().slice(0, 30)
        const room = ROOMS.includes(payload?.room) ? payload.room : context.socket.data.room

        if (!name || !ROOMS.includes(room)) {
            return
        }

        await context.socket.leave(room)

        if (context.socket.data.room === room) {
            context.socket.data.room = null
        }

        await context.presence.publish()

        // "fulano saiu da sala": vai pelo exchange, então chega a quem está em qualquer réplica
        await context.notify('chat:left', { name, room, sentAt: Date.now() })
    }
})
