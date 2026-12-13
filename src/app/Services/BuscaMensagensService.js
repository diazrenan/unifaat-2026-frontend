import { Op } from 'sequelize'
import MessageModel from '../Models/MessageModel.js'

/**
 * Busca mensagens do chat por palavra ou trecho, ignorando maiúsculas e
 * minúsculas. A consulta fica aqui, no Service, e não dentro da Tool: assim
 * qualquer outra porta de entrada (um Controller, um Command, outra Tool)
 * reaproveita a mesma regra sem copiar a query.
 */
export default {
    async buscar({ termo, limite }) {
        // escapa os curingas do LIKE para o termo ser procurado como texto
        // literal: "%" e "_" digitados pelo usuário não viram padrão de busca
        const trecho = termo.replace(/([\\%_])/g, '\\$1')

        const messages = await MessageModel.findAll({
            where: {
                message: { [Op.iLike]: `%${trecho}%` }
            },
            order: [['date', 'DESC']],
            limit: limite,
            attributes: ['name', 'message', 'date']
        })

        // termo sem resultado devolve lista vazia, não erro
        return messages.map((message) => ({
            autor: message.name,
            mensagem: message.message,
            horario: message.date
        }))
    }
}
