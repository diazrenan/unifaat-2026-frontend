import { createJob } from '../../utils/job.js'
import { sleep } from '../../utils/sleep.js'
import rabbit from '../../database/connections/rabbit.js'

// O exchange de resultados que os websockets assinam (--results): é por ele que a miniatura volta à tela
const RESULTS_EXCHANGE = 'results'

/**
 * Fila images. Disparado pelo Event chat:image do websocket: gerar a miniatura é o trabalho
 * "pesado", então fica neste worker (nodeworker-images-container), fora do túnel.
 * Sem o sharp instalado, o peso é simulado com uma espera de 3 s e a "miniatura" é a própria
 * imagem; no fim, o resultado é publicado no exchange results para a sala ver.
 */
export default createJob({
    name: 'ProcessChatImageJob',
    handle: async (payload) => {
        const { name, room, filename, data } = payload

        await sleep(3)

        const thumb = data

        await rabbit.notify(RESULTS_EXCHANGE, 'chat:image', { name, room, filename, thumb })

        console.log(`Imagem ${filename} de ${name} processada para a sala ${room}`)
    }
})
