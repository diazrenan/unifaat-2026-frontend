Nome: Renan Dias
RA: 6325033
GitHub: https://github.com/diazrenan

1. Do docker-compose para a nuvem
O `nginx-container` servindo o `public-volume` viraria S3 com CloudFront: os estáticos do Vite saem de um servidor nosso e passam a ser entregues com cache perto do usuário, sem a gente cuidar de máquina nem de patch do Nginx.
O `postgres-container` viraria um RDS PostgreSQL, e backup, failover e atualização do banco passam a ser do provedor; em troca, pagamos por hora ligada, mesmo sem uso, então o ganho de operação vem com custo fixo.
O `rabbitmq-container` viraria Amazon MQ (ou SQS, mudando o contrato das filas), e some o trabalho de operar o broker que hoje sustenta as filas `save-message`, `assistant` e `sync-elastic`.
Os workers (`nodeworkersavemessage-container`, `nodeworkerassistant-container`) iriam para ECS com Fargate, com a quantidade de réplicas seguindo o tamanho de cada fila, sem a gente administrar o servidor onde eles rodam.
O que continua nosso é justamente o que o provedor não decide: o código dos Jobs e Services, as permissões e Security Groups, os segredos fora do `.env`, a retenção do backup e o alerta de orçamento.
Ou seja, a nuvem troca quem opera cada peça, mas o desenho continua o mesmo: websocket distribui, worker faz o pesado pela fila e o banco fica escondido.
Se eu errar na configuração, o vazamento continua sendo meu, mesmo com tudo gerenciado.

2. Fronteira e dados
A `edge-network` viraria a sub-rede pública da VPC, onde só ficam o balanceador (ALB) e o CloudFront, que são quem aceita conexão da internet.
Atrás deles, numa sub-rede privada, ficariam o `nodeweb` (`_web.js`) e o `nodewebsocket` (`_websocket.js`), que hoje são a ponte entre as duas redes: eles recebem da fronteira e consultam os dados.
A `data-network` viraria sub-redes privadas sem rota direta da internet, com RDS, Redis, OpenSearch e RabbitMQ, do mesmo jeito que hoje o Elasticsearch não tem `ports:` no compose.
O Security Group amarra isso: o da aplicação só aceita o balanceador, e o do banco só aceita, na porta 5432, quem estiver no grupo da aplicação; nem o balanceador fala direto com o banco.
Banco em sub-rede pública, mesmo com senha forte, fica exposto a varredura, tentativa de força bruta e exploração de falha do próprio banco, e basta a senha vazar para o estrago ser total.
No projeto isso já é visível: o Elasticsearch roda até sem senha porque ninguém de fora alcança; a proteção é a rede, não a credencial.
Senha é uma camada só; tirar a rota da internet é defesa em profundidade, e custa quase nada em troca.
Por isso a fronteira aceita o mundo, a aplicação aceita a fronteira e os dados só aceitam a aplicação.

3. O estado que impede escalar
Hoje o `ChatMessageEvent` guarda em `askedByIp`, um `Map` na memória do processo, os horários das perguntas ao `@ia` para limitar a 10 por minuto por IP.
Com 3 réplicas do `nodewebsocket-container`, cada processo tem o seu `Map`, e o mesmo IP pode cair numa réplica diferente a cada pergunta.
Na prática o limite vira até 30 por minuto, o gasto no Bedrock triplica sem aviso e ainda fica inconsistente: às vezes bloqueia, às vezes não, conforme a réplica que atendeu.
Se uma réplica reiniciar, o contador dela zera e o limite afrouxa ainda mais, porque o estado morre junto com o processo.
A correção é tirar o contador da memória e colocar no Redis, que o projeto já tem como `redis-container`: um contador por IP, incrementado de forma atômica, com TTL de 60 segundos.
Assim a regra continua a mesma, 10 por minuto, mas vale para o sistema inteiro, e qualquer réplica pode morrer e nascer outra sem perder a contagem.
Outro estado que impede escalar no projeto são as fotos enviadas para `storage/users`, em disco local de um container: a segunda réplica do `nodeweb` não enxerga o arquivo que a primeira gravou.
A saída aí é armazenamento compartilhado, como o S3, pelo mesmo motivo: processo que guarda estado próprio não pode ser simplesmente copiado.

4. Arquitetura, engenharia e os dois chapéus
A decisão que eu escolho é a fila entre quem recebe e quem executa: o `chat:message` só publica no exchange e despacha `SaveMessageJob` e `AskAssistantJob`, e quem grava no Postgres e chama o Bedrock é o worker.
Ela é arquitetural porque o custo de reversão é alto: voltar a fazer tudo síncrono no websocket mexeria nos Events, nos Jobs, nos entrypoints `_websocket.js` e `_worker.js` e nos contratos de payload das filas.
Nos cinco critérios, ela ganha em escalabilidade, porque o pico vira fila e eu subo worker da fila `assistant` sem mexer no resto, e ganha em manutenção das fronteiras, porque cada unidade tem um papel claro.
Em troca, ela paga em custo, com broker e containers de worker para operar, e perde em reversibilidade, porque a fronteira assíncrona passa a ser parte do desenho e não um detalhe trocável.
A engenharia dessa decisão é o dia a dia bem feito: `createEvent` e `createJob` pequenos, payload tipado, Service com a regra, tratamento de erro e de duplicidade quando a mensagem é reentregue.
A arquitetura é a escolha estrutural por trás: separar receber de executar, aceitar consistência eventual no histórico do chat e escalar cada entrypoint sozinho.
O PO perguntaria: a mensagem pode demorar para aparecer no histórico? Quanto custa cada resposta do `@ia` e qual limite o negócio aceita? Isso entra no MVP ou fica para depois?
O Tech Lead perguntaria: o Job é idempotente se a fila reentregar? O que acontece se a fila crescer sem parar, tem alerta e fila de erro? Quem garante a ordem das mensagens?

5. IA: codar menos e saber mais
Eu discordo que a IA vai nivelar o conhecimento, porque ela devolve o que a gente pede, e o que a gente pede depende do repertório que já tem.
No projeto, pedir "faz um sistema de chat" devolve um sistema qualquer, provavelmente com estado em memória e tudo síncrono, que quebra justamente quando escala.
Já pedir "crie o Event `chat:typing` no padrão do `createEvent`, sem estado em memória, para funcionar com 3 réplicas do websocket e contador no Redis com TTL" devolve algo que cabe no desenho do curso.
A diferença entre os dois pedidos não é a ferramenta, é saber que existe réplica, estado compartilhado e fronteira entre Event e Job.
Eu deixaria a IA escrever o repetitivo: boilerplate de componente, CRUD previsível, teste mecânico e rascunho de Dockerfile, sempre revisando o que ela gerou.
O que eu mesmo faria é a spec, a decisão de arquitetura, a revisão de segurança e de custo e o critério de aceite, porque é aí que mora o erro caro de desfazer.
A ironia da automação me lembra que, se eu parar de fazer terminal, Git e Docker na mão, perco justamente a base que preciso quando o sistema quebra e a IA não resolve sozinha.
Então uso a IA como multiplicador do que eu sei, e não como substituto de saber: codar menos, mas entender mais do que estou pedindo e aceitando.
