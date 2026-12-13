import { z } from 'zod'
import { createTool } from '../../utils/tool.js'
import BuscaMensagensService from '../Services/BuscaMensagensService.js'

/**
 * A Tool só valida a entrada (zod) e delega para o Service: nada de consulta
 * aqui dentro. Se o Service lançar um erro, o entrypoint _mcp.js o devolve ao
 * agente como resultado isError, sem derrubar o servidor.
 */
export default createTool({
    name: 'buscar_mensagens',
    description:
        'Procura mensagens já gravadas no chat da turma que contenham uma palavra ou trecho, ' +
        'ignorando maiúsculas e minúsculas. ' +
        'Use quando perguntarem se alguém falou, comentou ou mencionou algo, o que falaram sobre ' +
        'um assunto, ou pedirem para procurar ou buscar no chat por uma palavra ' +
        '(ex.: "alguém comentou sobre redis?", "procura o que falaram de prova"). ' +
        'Devolve autor, mensagem e horário de cada resultado, da mais nova para a mais antiga; ' +
        'se nada for encontrado, devolve uma lista vazia. ' +
        'Só leitura: não envia, não edita e não apaga mensagens, e não lista o chat inteiro sem ' +
        'um termo de busca (para as mensagens mais recentes sem procurar palavra, use ultimas_mensagens). ' +
        'O argumento termo é a palavra ou trecho procurado e o limite é quantos resultados devolver.',
    input: {
        termo: z.string().min(1).describe('Palavra ou trecho procurado nas mensagens do chat, sem diferenciar maiúsculas (ex.: "redis", "prova"). Obrigatório.'),
        limite: z.number().int().min(1).max(50).default(10).describe('Quantos resultados devolver (1 a 50). Padrão: 10.')
    },
    handle: async ({ termo, limite }) => BuscaMensagensService.buscar({ termo, limite })
})
