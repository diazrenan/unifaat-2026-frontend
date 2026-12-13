import { QueryTypes } from 'sequelize'
import sequelize from '../../database/connections/sequelize.js'

const RECENT_MESSAGES_LIMIT = 10

/**
 * As 10 últimas mensagens do chat (tabela messages), da mais nova para a mais antiga.
 * É a consulta que o cache do GET /api/mensagens/recentes evita repetir a cada requisição.
 */
export default {
    async recent() {
        return sequelize.query(
            `SELECT id,
                    name,
                    message,
                    date
               FROM messages
              ORDER BY date DESC, id DESC
              LIMIT ${RECENT_MESSAGES_LIMIT}`,
            { type: QueryTypes.SELECT }
        )
    }
}
