# Rachaí

Divide a conta do bar pelo que cada um consumiu e diz quem paga quem, com o menor número de Pix.

A tela é uma mesa de boteco em 3D. Cada pessoa é uma bolacha de chope e cada item lançado aparece em cima da madeira. Arrastar a porção de fritas até uma bolacha põe aquela pessoa na divisão, com um barbante ligando os dois. Quando a conta fecha, a mesa é varrida, as moedas correm entre as bolachas e sobram os bilhetes de quem paga quem. Cada bilhete abre no QR do Pix.

Não tem cadastro. O link da mesa é o convite, quem abre escolhe quem é, e o que um lança aparece para os outros em poucos segundos. Dá para fazer tudo pelo teclado, sem arrastar nada, e a página funciona sem WebGL.

`api/` é NestJS 12 com Drizzle e PostgreSQL. `web/` é Angular 22 com Three.js.

## O menor número de Pix

O jeito comum de acertar uma conta é o maior devedor pagar o maior credor, repetindo até zerar. Com N pessoas dá no máximo N − 1 transferências, só que às vezes dá para fazer com menos.

Se um grupo de pessoas soma zero entre si, ele se acerta sozinho e economiza uma transferência. Então o menor número é N menos a quantidade máxima de grupos que somam zero. Achar esses grupos é um problema difícil no caso geral, mas uma mesa tem pouca gente: até 12 pessoas com saldo, a API testa os subconjuntos com programação dinâmica (4.096 no pior caso) e a resposta é exata. Acima disso ela usa o jeito comum.

Os testes sorteiam mesas pequenas e comparam o resultado com força bruta. O código está em `api/src/bills/settle.ts`.

## O centavo que sobra

R$ 10,00 por três não dá certo. Todo valor é um inteiro em centavos, a sobra vai um centavo por vez, e quem já ficou com sobra antes vai para o fim da fila. A tela mostra a conta antes de salvar o item, e a soma das partes é sempre o total.

## Rodar

Precisa de Node 22.22.3 ou mais novo. O banco de desenvolvimento é um Postgres embutido (PGlite), então não há o que instalar. Num terminal:

```sh
cd api
npm install
npm run dev
```

E em outro:

```sh
cd web
npm install
npm start
```

O site abre em http://localhost:4206 e a API em http://localhost:3106. Na página de entrada, "Abrir mesa de exemplo" já traz uma conta quase pronta. Faltam dois passos para ela fechar.

Testes: `npm test` em cada pasta.

## Variáveis da API

Nenhuma é obrigatória para rodar no computador. O modelo está em `api/.env.example`.

| Nome | Para que serve |
| --- | --- |
| `DATABASE_URL` | Postgres de produção. Vazia, a API usa o PGlite em `api/.data` |
| `PORT` | Porta da API. Padrão: 3106 |
| `TRUSTED_PROXIES` | Quantos proxies existem na frente da API, para o limite por IP contar o endereço certo. Na Vercel é 1 sem precisar definir |

## Publicar na Vercel

`vercel.json` publica o site como arquivo estático e a API como função (`api/index.js`), no mesmo endereço. Só `DATABASE_URL` precisa ser criada no projeto, com um Postgres. O build aplica as migrations subindo a própria função uma vez, então ele falha se a API não sobe.

Uma função pode ter várias cópias e morrer a qualquer momento, e isso decidiu duas coisas:

- Cada página aberta pergunta a revisão da mesa a cada 3 segundos e só baixa a comanda quando o número muda. Com a aba escondida, ela para. A primeira versão usava uma conexão aberta com o servidor (SSE), que não avisa quem está em outra cópia.
- As mesas vencidas são apagadas uma vez por dia por um agendamento que chama `/api/bills/cleanup`, e também quando alguém abre uma mesa nova. O endereço é público porque só apaga o que já venceu. Mesa vencida deixa de abrir na hora, mesmo antes da limpeza.

## Privacidade

O banco guarda só o hash do link e do lugar de cada pessoa. A chave Pix de alguém só é entregue a quem tem que pagar a essa pessoa. A mesa deixa de abrir depois de 30 dias, e a de exemplo depois de um. A limpeza do dia apaga tudo o que havia nela. O log de erro não leva nome, chave nem link.

## Limites conhecidos

- O Rachaí não movimenta dinheiro e não confirma pagamento. Quem paga ou recebe marca o bilhete à mão.
- A API confere o formato da chave Pix, mas não tem como saber se ela existe.
- O lugar de cada pessoa fica guardado no navegador. Quem troca de aparelho pede para quem abriu a mesa liberar o lugar. Se quem abriu também perder o navegador, ninguém libera.
- Duas pessoas editando o mesmo item recebem aviso e escolhem qual versão fica. Em taxas e nomes vale a última gravação.
- O limite de mesas novas (20 por hora) e de escritas (240 por minuto) por endereço fica na memória. Com várias cópias da API, cada uma conta o seu.
- A mesa mostra até 14 itens por vez. No celular, com mais de dez pessoas, os nomes compridos aparecem cortados nas bolachas. A comanda mostra tudo por inteiro.

Projeto de portfólio, sem fins comerciais.
