# Rachadinha

Divisão de contas em grupo: https://mamodo123.github.io/rachadinha/

Cada divisão tem um link. Quem abre escolhe quem é, marca o que consumiu e vê quanto deve.

## Como as contas são feitas

- Tudo em centavos inteiros; a soma das partes é sempre igual ao total (`src/calc.ts`).
- **Limite por pessoa:** quem passa do limite paga exatamente o limite. O excedente vai para quem participou dos mesmos itens; se ninguém mais participou, para os demais, na proporção do que cada um gasta.
- **Grupos:** juntam itens (pão + tomate + carne = "Hambúrguer"). Os participantes valem para o grupo todo, com exceções por item.
- Item sem participante ou sem pagador fica pendente e fora do acerto.

- **Trava:** quem adicionou o item pode travá-lo (nos itens antigos, quem pagou). O `firestore.rules` recusa mudanças em item travado, mas como não há login, quem se passar pela pessoa consegue destravar; isso fica no histórico.

## Notas fiscais

O leitor entende o QR da NFC-e (v1, v2 e v3), mas o QR só traz a chave, não os produtos. Os portais da SEFAZ não permitem leitura por outro site, e o de SC pede verificação humana. Por isso a pessoa abre a nota, copia a página e cola no app. Também aceita XML e listas simples (`Pizza 59,90`). Tudo em `src/nfce.ts`.

## Desenvolvimento

```
npm install
npm run dev
npm test             # cálculo e leitura de notas
npm run test:rules   # regras do Firestore no emulador (precisa de Java)
npm run deploy       # testa, builda e publica no branch gh-pages
```

## Firebase

`src/config.ts` guarda a config web. Com `null`, o app roda em modo local, só no navegador. As regras vão com `firebase deploy --only firestore:rules --project rachadinha-wcgg6`.

A `apiKey` em `src/config.ts` é pública por natureza: vai no JavaScript de todo site que usa Firebase e só identifica o projeto. Ela só funciona a partir de `https://mamodo123.github.io` (limite no Google Cloud; por isso o `index.html` envia o domínio como referrer). Quem protege os dados é o `firestore.rules`.

O id aleatório da divisão é a chave de acesso: quem tem o link lê, edita e pode apagar; ninguém consegue listar divisões.
