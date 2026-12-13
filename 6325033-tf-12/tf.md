Nome: Renan Dias
RA: 6325033
GitHub: https://github.com/diazrenan

Tool: buscar_mensagens

## O que foi implementado

- `src/app/Tools/BuscarMensagensTool.js` — Tool `buscar_mensagens` com
  `createTool`, igual às Tools da aula (o `loadTools` registra sozinho).
  Argumentos com `zod` e `.describe()`: `termo` (texto, obrigatório) e
  `limite` (inteiro de 1 a 50, padrão 10). A Tool só valida a entrada e
  delega; não tem consulta dentro dela.
- `src/app/Services/BuscaMensagensService.js` — Service novo com a consulta:
  `MessageModel.findAll` com `Op.iLike` (ignora maiúsculas e minúsculas, sem
  SQL concatenado e com os curingas `%`/`_` do termo escapados), ordenado da
  mensagem mais nova para a mais antiga, devolvendo `autor`, `mensagem` e
  `horario`. Termo sem resultado devolve lista vazia, não erro. Só leitura:
  nenhuma escrita no banco.
- Erro na execução volta ao agente como resultado `isError` (tratamento do
  entrypoint `_mcp.js`), sem derrubar o servidor — conferido localmente, ver
  "Verificação local" abaixo.

## Por que no Service

Porque a consulta é regra de negócio, não protocolo. Se ela ficasse dentro da
Tool, só a Tool conseguiria usá-la: um Controller (como o `ReportController`,
que já reaproveita o `ChatReportService` com a Tool `ranking_do_chat`), um
Command ou outra Tool que precisasse da mesma busca teria que copiar a query,
e aí seriam duas regras para manter e corrigir em dois lugares. Com a consulta
no Service, a Tool vira só uma porta de entrada — valida os argumentos com
`zod`, chama o Service e devolve o resultado — e a mesma busca pode ser
reaproveitada por HTTP, por terminal ou por outra Tool sem duplicar nada.
Também fica mais fácil testar a regra isolada, sem subir o servidor MCP.

## Por que o servidor não tem IA

Porque o servidor MCP é passivo: ele não tem modelo nenhum rodando dentro
dele, só expõe as Tools e responde ao protocolo — `tools/list` devolve nome,
`description` e schema de cada Tool, e `tools/call` executa a Tool pedida e
devolve o resultado. Quem lê as descrições, entende a pergunta em linguagem
natural e **decide** qual Tool chamar (e com quais argumentos) é o agente, a
IA que está no harness (Claude Code, Cursor, Kiro). É por isso que a
`description` é o "prompt da Tool": o servidor não escolhe nada, ele só
executa; se a descrição for vaga, o agente não tem como saber quando usar a
Tool. O mesmo servidor, sem mudar uma linha, serve para qualquer harness.

## A `description` decide

Duas versões da `description` da mesma Tool:

- **Vaga (uma linha):** "busca mensagens"
- **Completa (a entregue no código):** "Procura mensagens já gravadas no chat
  da turma que contenham uma palavra ou trecho, ignorando maiúsculas e
  minúsculas. Use quando perguntarem se alguém falou, comentou ou mencionou
  algo, o que falaram sobre um assunto, ou pedirem para procurar ou buscar no
  chat por uma palavra (ex.: "alguém comentou sobre redis?", "procura o que
  falaram de prova"). Devolve autor, mensagem e horário de cada resultado, da
  mais nova para a mais antiga; se nada for encontrado, devolve uma lista
  vazia. Só leitura: não envia, não edita e não apaga mensagens, e não lista
  o chat inteiro sem um termo de busca (para as mensagens mais recentes sem
  procurar palavra, use ultimas_mensagens). O argumento termo é a palavra ou
  trecho procurado e o limite é quantos resultados devolver."

A completa tem as cinco partes da seção 9.3 do briefing: o que faz, quando
usar (com as palavras-chave que uma pessoa usaria: "alguém falou", "comentou",
"mencionou", "o que falaram sobre", "procura", "buscar"), o que retorna
(autor, mensagem e horário, da mais nova para a mais antiga, lista vazia se
não achar), o que não faz (só leitura; não lista o chat inteiro sem termo,
isso é da `ultimas_mensagens`) e os argumentos descritos (`termo` e `limite`,
também com `.describe()` no schema).

### Tabela do experimento

As 5 perguntas abaixo são as que vou fazer no harness, sem citar o nome de
nenhuma Tool: 3 em que a `buscar_mensagens` deveria ser usada (com palavras
diferentes), 1 em que deveria ser a `ultimas_mensagens` e 1 sem Tool nenhuma.
As colunas de resultado ficam para preencher rodando o experimento de verdade
(trocar a `description` no código, reiniciar o `nodemcp` e perguntar de novo)
— não vou inventar escolha de IA que não rodou.

| Pergunta | Tool esperada | Description vaga | Description completa |
| -------- | ------------- | ---------------- | -------------------- |
| Alguém comentou sobre redis no chat? | `buscar_mensagens` | a preencher no harness | a preencher no harness |
| Procura o que falaram de prova | `buscar_mensagens` | a preencher no harness | a preencher no harness |
| Teve alguma mensagem mencionando o trabalho em grupo? | `buscar_mensagens` | a preencher no harness | a preencher no harness |
| O que a turma falou por último no chat? | `ultimas_mensagens` | a preencher no harness | a preencher no harness |
| Qual a capital da França? | nenhuma | a preencher no harness | a preencher no harness |

## Verificação local (sem Docker e sem harness)

O que já foi conferido de verdade, subindo o servidor MCP direto no Node
(`node src/_mcp.js --transport http --port 3003`), sem o container:

- O servidor subiu com **6 Tools** e o `tools/list` (curl da seção 9.6)
  devolveu as 5 da aula mais a `buscar_mensagens`, com a `description`
  completa e o schema (`termo` obrigatório, `limite` de 1 a 50 com padrão 10).
  A saída real está em `tools-list.txt`, neste diretório.
- `tools/call` da `buscar_mensagens` sem banco configurado devolveu resultado
  com `isError: true` e o servidor continuou de pé.
- `tools/call` com `limite: 999` foi barrado pela validação do `zod`
  ("Too big: expected number to be <=50 at limite"), também como `isError`.
- O Service foi testado isolado, com o `MessageModel` substituído por um
  dublê: monta o `where` com `Op.iLike` e o padrão escapado
  (`%DoCkEr\_\%%` para o termo `DoCkEr_%`), ordena por `date DESC`, respeita
  o `limite`, mapeia para `autor`/`mensagem`/`horario` e devolve `[]` quando
  não há resultado.
- `node --check` nos dois arquivos criados: sem erro de sintaxe.

## O que falta rodar (harness e Docker)

Ainda **não** foi feito, porque depende do ambiente completo:

- Subir o projeto com `docker compose up -d --build`, conferir o container
  `nodemcp` e chamar a `buscar_mensagens` com o banco de verdade (termo em
  maiúsculas e em minúsculas devolvendo o mesmo resultado, e um termo que não
  existe devolvendo lista vazia).
- Conectar o servidor no harness (comando da seção 9.6 do briefing) e tirar
  os dois prints pedidos: o harness listando as 6 Tools e uma pergunta sendo
  respondida com a `buscar_mensagens`, com a chamada visível. Os prints vão
  neste diretório, ao lado do `tf.md`.
- Rodar o experimento da tabela acima com as duas versões da `description`
  (trocar no código, reiniciar o `nodemcp`, fazer as 5 perguntas) e preencher
  as colunas com a Tool que a IA escolheu em cada versão e se acertou.
