Nome: Renan Dias
RA: 6325033
GitHub: https://github.com/diazrenan

Armadilha do dispatch: o `dispatch` do `createJob` chamava `rabbit.close()` no `finally`, sempre. Num script avulso isso é o certo (ele abriu a conexão só para publicar o job e fecha ao sair), mas dentro do servidor websocket a conexão do RabbitMQ já estava aberta e era a mesma que assinava o exchange `notifications` e sustentava o chat inteiro; ao disparar um job (como o `ProcessChatImageJob` a partir do Event `chat:image`), o `finally` fechava essa conexão compartilhada e derrubava a distribuição de mensagens do servidor. A correção é guardar, antes do `connect`, se a conexão já existia com `rabbit.isConnected()`, e só chamar `rabbit.close()` no `finally` quando foi o próprio `dispatch` que abriu a conexão (`if (!wasConnected)`); se ela já estava aberta, quem abriu continua dono dela e ela segue viva para o websocket.
