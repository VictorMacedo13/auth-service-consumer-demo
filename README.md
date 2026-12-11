# Auth Demo Client

Aplicação cliente externa e independente (criada fora da pasta `auth-system`) para testar e validar o fluxo completo de autenticação centralizada com o **Auth System**.

---

## ⚡ Como Executar

Não necessita de nenhuma instalação de pacotes externos (`node_modules`), pois utiliza apenas os módulos nativos do Node.js (`http`, `crypto`, `fetch`, etc.).

```bash
# Na pasta e:\integrat\auth-demo-client
node server.js
```

O servidor iniciará automaticamente em: **[http://localhost:4000](http://localhost:4000)**.

---

## 🔄 Como Funciona o Fluxo OAuth2 + PKCE (S256)

1. **Início do Login:**
   * Acesse `http://localhost:4000`.
   * Clique em **"Fazer Login com Auth System"**.
   * A aplicação gera localmente o `code_verifier` aleatório e calcula o `code_challenge` SHA-256 (PKCE S256).
   * O usuário é redirecionado para a tela centralizada de login do Auth System:
     ```
     http://localhost:3000/login?client_id=integrat&redirect_uri=http://localhost:4000/callback&code_challenge=...&code_challenge_method=S256&state=...
     ```

2. **Autenticação:**
   * O usuário preenche suas credenciais na tela do Auth System.
   * Se a aplicação `integrat` tiver uma logo cadastrada, ela é exibida dinamicamente no topo do card.

3. **Retorno e Troca de Código:**
   * O Auth System redireciona de volta para:
     ```
     http://localhost:4000/callback?code={authorization_code}&state={state}
     ```
   * A aplicação faz um `POST` para `http://localhost:8080/api/auth/token` enviando o `code` e o `code_verifier`.
   * O Auth System valida o hash PKCE e emite o token JWT assinado com a chave secreta exclusiva da aplicação.

4. **Exibição do Resultado:**
   * **Se falhar:** Exibe mensagem e status HTTP retornado pelo servidor com botão para tentar novamente.
   * **Se tiver sucesso:**
     * Exibe o banner de confirmação **Autenticado com Sucesso!**.
     * Chama `GET http://localhost:8080/api/auth/userinfo` com o token Bearer e exibe todas as colunas e atributos dinâmicos do usuário em JSON formatado.
     * Mostra o token JWT emitido e as claims decodificadas (`sub`, `email`, `aud`, `exp`).

---

## ⚙️ Variáveis de Ambiente Opcionais

Caso o Auth System esteja rodando em outras portas ou domínios, você pode configurar:

| Variável | Padrão | Descrição |
| :--- | :--- | :--- |
| `PORT` | `4000` | Porta onde este cliente demo vai rodar |
| `AUTH_WEB_URL` | `http://localhost:3000` | URL da interface web do Auth System |
| `AUTH_API_URL` | `http://localhost:8080` | URL da API Spring Boot do Auth System |
| `AUTH_CLIENT_ID` | `integrat` | Identificador (slug) da aplicação cadastrada |
| `AUTH_REDIRECT_URI` | `http://localhost:4000/callback` | URI de callback autorizada |
