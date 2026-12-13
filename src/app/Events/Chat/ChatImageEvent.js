import { createEvent } from '../../../utils/event.js'
import ProcessChatImageJob from '../../Jobs/ProcessChatImageJob.js'

const ROOMS = ['geral', 'dev']
const MAX_IMAGE_BYTES = 500 * 1024

// O dataURL em base64 é ~33% maior que o arquivo: estima o tamanho real sem decodificar nada
function estimatedBytes(dataUrl) {
    const base64 = dataUrl.slice(dataUrl.indexOf(',') + 1)

    return Math.ceil(base64.length * 3 / 4)
}

/**
 * Chat: o client emite chat:image com a imagem em base64 (dataURL).
 * O Event NÃO processa nada: só valida (sala, tipo e limite de 500 KB) e lança o job
 * na fila images. Quem gera a miniatura é o worker; o resultado volta pelo exchange results.
 */
export default createEvent({
    name: 'chat:image',
    handle: async (payload) => {
        const name = String(payload?.name ?? '').trim().slice(0, 30)
        const room = ROOMS.includes(payload?.room) ? payload.room : null
        const filename = String(payload?.filename ?? '').trim().slice(0, 120)
        const data = String(payload?.data ?? '')

        if (!name || !room || !filename) {
            return
        }

        if (!data.startsWith('data:image/') || estimatedBytes(data) > MAX_IMAGE_BYTES) {
            return
        }

        await ProcessChatImageJob.dispatch('images', { name, room, filename, data })
    }
})
