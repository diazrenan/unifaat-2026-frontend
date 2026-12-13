import { createEvent } from '../../../utils/event.js'

const ROOMS = ['geral', 'dev']

/**
 * Chat: o client emite chat:typing enquanto digita (com throttle no frontend).
 * O Event só repassa o aviso pelo exchange, com a sala, para os outros da mesma sala verem "fulano está digitando…".
 */
export default createEvent({
    name: 'chat:typing',
    handle: async (payload, context) => {
        const name = String(payload?.name ?? '').trim().slice(0, 30)
        const room = ROOMS.includes(payload?.room) ? payload.room : 'geral'

        if (!name) {
            return
        }

        await context.notify('chat:typing', { name, room })
    }
})
