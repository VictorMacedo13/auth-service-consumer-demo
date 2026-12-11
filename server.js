import fs from "node:fs";
import http from "node:http";
import crypto from "node:crypto";
import { URL } from "node:url";

if (fs.existsSync(".env")) {
  process.loadEnvFile(".env");
}

const PORT = process.env.PORT || 4000;
const DEFAULT_AUTH_WEB = process.env.AUTH_WEB_URL || "http://localhost:3000";
const DEFAULT_AUTH_API = process.env.AUTH_API_URL || "http://localhost:8080";
const DEFAULT_CLIENT_ID = process.env.AUTH_CLIENT_ID || "integrat";
const DEFAULT_REDIRECT_URI =
  process.env.AUTH_REDIRECT_URI || `http://localhost:${PORT}/callback`;

function b64url(buf) {
  return buf.toString("base64url");
}

function parseCookies(req) {
  const list = {};
  const rc = req.headers.cookie;
  if (rc) {
    rc.split(";").forEach((cookie) => {
      const parts = cookie.split("=");
      list[parts.shift().trim()] = decodeURIComponent(parts.join("="));
    });
  }
  return list;
}

function decodeJwt(token) {
  try {
    const parts = token.split(".");
    if (parts.length < 2) return null;
    const header = JSON.parse(
      Buffer.from(parts[0], "base64url").toString("utf8"),
    );
    const payload = JSON.parse(
      Buffer.from(parts[1], "base64url").toString("utf8"),
    );
    return { header, payload };
  } catch {
    return null;
  }
}

function renderHtml({ title, content }) {
  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${title} · Aplicação Cliente Demo</title>
  <style>
    body {
      margin: 0;
      min-height: 100vh;
      display: flex;
      font-family: ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    }
    main {
      margin: auto;
      padding: 16px;
      max-width: 640px;
      width: 100%;
    }
    pre {
      overflow-x: auto;
    }
    textarea {
      width: 100%;
      box-sizing: border-box;
    }
  </style>
</head>
<body>

  <main>
    ${content}
  </main>

  <script>
    function copyText(id, btn) {
      const el = document.getElementById(id);
      if (!el) return;
      navigator.clipboard.writeText(el.innerText || el.value).then(() => {
        const original = btn.innerText;
        btn.innerText = '✓ Copiado!';
        setTimeout(() => {
          btn.innerText = original;
        }, 1800);
      });
    }
  </script>
</body>
</html>`;
}

const server = http.createServer(async (req, res) => {
  const reqUrl = new URL(req.url, `http://${req.headers.host || "localhost"}`);
  const cookies = parseCookies(req);

  // -------------------------------------------------------------
  // ROTA 1: HOME (GET /)
  // -------------------------------------------------------------
  if (reqUrl.pathname === "/") {
    const content = `
      <section>
        <h1>Teste de Autenticação</h1>
        <p>Sistema OAuth2 com PKCE S256</p>
        <p>
          Esta aplicação cliente demonstra o ciclo completo de autorização OAuth2 com segurança PKCE S256.
          O fluxo inclui redirecionamento, troca de código por token JWT e recuperação do perfil do usuário.
        </p>

        <form action="/login" method="GET">
          <fieldset>
            <legend>Configurações</legend>

            <p>
              <label for="client_id">Client ID</label><br>
              <input id="client_id" type="text" name="client_id" value="${DEFAULT_CLIENT_ID}" required size="30">
            </p>

            <p>
              <label for="redirect_uri">Redirect URI</label><br>
              <input id="redirect_uri" type="url" name="redirect_uri" value="${DEFAULT_REDIRECT_URI}" required size="50">
            </p>

            <p>
              <button type="submit">Fazer Login</button>
            </p>
          </fieldset>
        </form>
      </section>


    `;

    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    res.end(renderHtml({ title: "Início", content }));
    return;
  }

  // -------------------------------------------------------------
  // ROTA 2: INICIAR LOGIN (GET /login)
  // Gera PKCE S256, salva sessão em cookie e redireciona
  // -------------------------------------------------------------
  if (reqUrl.pathname === "/login") {
    const authWeb = DEFAULT_AUTH_WEB;
    const authApi = DEFAULT_AUTH_API;
    const clientId = reqUrl.searchParams.get("client_id") || DEFAULT_CLIENT_ID;
    const redirectUri =
      reqUrl.searchParams.get("redirect_uri") || DEFAULT_REDIRECT_URI;

    // Gerar PKCE verifier e challenge (S256)
    const verifier = b64url(crypto.randomBytes(32));
    const challenge = b64url(
      crypto.createHash("sha256").update(verifier).digest(),
    );
    const state = b64url(crypto.randomBytes(16));

    // Salvar estado em cookie criptográfico simples
    const sessionData = JSON.stringify({
      verifier,
      state,
      authApi,
      clientId,
      redirectUri,
    });
    const sessionB64 = Buffer.from(sessionData).toString("base64url");

    const authTarget = new URL("/login", authWeb);
    authTarget.searchParams.set("client_id", clientId);
    authTarget.searchParams.set("redirect_uri", redirectUri);
    authTarget.searchParams.set("state", state);
    authTarget.searchParams.set("code_challenge", challenge);
    authTarget.searchParams.set("code_challenge_method", "S256");

    res.writeHead(302, {
      Location: authTarget.toString(),
      "Set-Cookie": `demo_session=${sessionB64}; Path=/; HttpOnly; SameSite=Lax; Max-Age=600`,
    });
    res.end();
    return;
  }

  // -------------------------------------------------------------
  // ROTA 3: CALLBACK (GET /callback)
  // Recebe code e state, troca pelo access_token e busca /userinfo
  // -------------------------------------------------------------
  if (reqUrl.pathname === "/callback") {
    const code = reqUrl.searchParams.get("code");
    const returnedState = reqUrl.searchParams.get("state");
    const oauthError =
      reqUrl.searchParams.get("error") ||
      reqUrl.searchParams.get("error_description");

    // Caso o Auth System tenha retornado erro direto na query string
    if (oauthError) {
      const content = `
        <section>
          <h1>Falha na Autenticação</h1>
          <p><small>OAuth2 Error</small></p>
          <p>O serviço retornou um erro:</p>
          <pre>${oauthError}</pre>
          <p><a href="/">Tentar Novamente</a></p>
        </section>
      `;
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      res.end(renderHtml({ title: "Erro de Autenticação", content }));
      return;
    }

    // Validação da Sessão PKCE
    let session = null;
    try {
      if (cookies.demo_session) {
        session = JSON.parse(
          Buffer.from(cookies.demo_session, "base64url").toString("utf8"),
        );
      }
    } catch {
      session = null;
    }

    if (!session || !session.verifier || !session.state) {
      const content = `
        <section>
          <h1>Sessão Expirada</h1>
          <p><small>PKCE Validation Failed</small></p>
          <p>
            Não foi possível recuperar o <code>code_verifier</code> da sessão.
            Os cookies foram limpos ou o tempo limite de 10 minutos foi excedido.
          </p>
          <p><a href="/">Recomeçar</a></p>
        </section>
      `;
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      res.end(renderHtml({ title: "Sessão Inválida", content }));
      return;
    }

    if (returnedState !== session.state) {
      const content = `
        <section>
          <h1>Erro de Segurança</h1>
          <p><small>State Parameter Mismatch (CSRF)</small></p>
          <p>
            O parâmetro <code>state</code> retornado não corresponde ao valor esperado.
          </p>
          <p><a href="/">Voltar</a></p>
        </section>
      `;
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      res.end(renderHtml({ title: "State Inválido", content }));
      return;
    }

    if (!code) {
      const content = `
        <section>
          <h1>Authorization Code Ausente</h1>
          <p><small>Missing Code Parameter</small></p>
          <p>O servidor não enviou o parâmetro <code>code</code> na URL.</p>
          <p><a href="/">Voltar</a></p>
        </section>
      `;
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      res.end(renderHtml({ title: "Code Ausente", content }));
      return;
    }

    // Troca do code pelo token JWT (/api/auth/token)
    const tokenUrl = `${session.authApi.replace(/\/$/, "")}/api/auth/token`;
    let tokenData = null;
    let tokenError = null;

    try {
      const tokenResp = await fetch(tokenUrl, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          grant_type: "authorization_code",
          code,
          code_verifier: session.verifier,
          client_id: session.clientId,
          redirect_uri: session.redirectUri,
        }),
      });

      const bodyText = await tokenResp.text();
      try {
        tokenData = JSON.parse(bodyText);
      } catch {
        tokenData = { raw: bodyText };
      }

      if (!tokenResp.ok) {
        tokenError = {
          status: tokenResp.status,
          statusText: tokenResp.statusText,
          body: tokenData,
        };
      }
    } catch (err) {
      tokenError = {
        status: 500,
        statusText: "Network / Connection Error",
        body: err instanceof Error ? err.message : String(err),
      };
    }

    // Se houve erro na emissão do token
    if (tokenError || !tokenData?.access_token) {
      const content = `
        <section>
          <h1>Falha ao Obter Token</h1>
          <p><small>Token Exchange Failed</small></p>
          <p>A requisição para <code>${tokenUrl}</code> falhou:</p>
          <pre>Status: ${tokenError?.status} (${tokenError?.statusText})

${JSON.stringify(tokenError?.body, null, 2)}</pre>
          <p><a href="/">Tentar Novamente</a></p>
        </section>
      `;
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      res.end(renderHtml({ title: "Erro de Token", content }));
      return;
    }

    // Sucesso na obtenção do token! Decodifica claims e busca perfil em /userinfo
    const accessToken = tokenData.access_token;
    const decodedJwt = decodeJwt(accessToken);

    let userInfoData = null;
    let userInfoError = null;
    const userInfoUrl = `${session.authApi.replace(/\/$/, "")}/api/auth/userinfo`;

    try {
      const userResp = await fetch(userInfoUrl, {
        method: "GET",
        headers: {
          Authorization: `Bearer ${accessToken}`,
        },
      });
      if (userResp.ok) {
        userInfoData = await userResp.json();
      } else {
        userInfoError = `Status ${userResp.status}: ${await userResp.text()}`;
      }
    } catch (e) {
      userInfoError = e instanceof Error ? e.message : String(e);
    }

    // Renderização do Dashboard de Sucesso
    const content = `
      <section>
        <h1>Autenticação Concluída (200 OK)</h1>
        <p>Dados retornados do serviço de auth em /callback</p>
        <p><a href="/">← Novo Teste</a></p>
      </section>

      <hr>

      <fieldset>
        <legend>Resumo</legend>
        <table border="1" cellpadding="6" cellspacing="0" width="100%">
          <tbody>
            <tr>
              <th align="left">E-mail</th>
              <td>${decodedJwt?.payload?.email || userInfoData?.email || "—"}</td>
            </tr>
            <tr>
              <th align="left">User ID</th>
              <td><code>${(decodedJwt?.payload?.sub || userInfoData?.id || "—").substring(0, 20)}...</code></td>
            </tr>
            <tr>
              <th align="left">Aplicação</th>
              <td><code>${decodedJwt?.payload?.aud || session.clientId}</code></td>
            </tr>
            <tr>
              <th align="left">Validade</th>
              <td>${tokenData.expires_in ? `${Math.round(tokenData.expires_in / 60)} min` : "1h"}</td>
            </tr>
          </tbody>
        </table>
      </fieldset>

      <br>

      <fieldset>
        <legend>Perfil do Usuário</legend>
        <p>
          Dados de <code>GET /api/auth/userinfo</code>
          <button type="button" onclick="copyText('json-userinfo', this)">Copiar JSON</button>
        </p>
        ${
          userInfoData
            ? `<pre id="json-userinfo">${JSON.stringify(userInfoData, null, 2)}</pre>`
            : `<p>Não foi possível carregar /userinfo: ${userInfoError}</p>`
        }
      </fieldset>

      <br>

      <fieldset>
        <legend>Access Token JWT</legend>
        <p>
          <small>Tipo: <code>${tokenData.token_type || "Bearer"}</code> · Assinado com <code>HS256</code></small>
          <button type="button" onclick="copyText('jwt-token-val', this)">Copiar Token</button>
        </p>
        <textarea id="jwt-token-val" readonly rows="6">${accessToken}</textarea>
      </fieldset>

      <br>

      <fieldset>
        <legend>Claims Decodificadas</legend>
        <p>
          <button type="button" onclick="copyText('jwt-payload-json', this)">Copiar Claims</button>
        </p>
        <pre id="jwt-payload-json">${JSON.stringify(decodedJwt?.payload || {}, null, 2)}</pre>
      </fieldset>

      <p><a href="/">← Voltar para Tela Inicial</a></p>
    `;

    // Limpa o cookie de sessão da requisição
    res.writeHead(200, {
      "Content-Type": "text/html; charset=utf-8",
      "Set-Cookie": "demo_session=; Path=/; HttpOnly; Max-Age=0",
    });
    res.end(renderHtml({ title: "Autenticado com Sucesso", content }));
    return;
  }

  // 404
  res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
  res.end("Página não encontrada");
});

server.listen(PORT, () => {
  console.log(
    "================================================================",
  );
  console.log(`🚀 Aplicação Cliente Demo rodando em: http://localhost:${PORT}`);
  console.log(`   Configurada para Auth System:`);
  console.log(`   - Web URL:     ${DEFAULT_AUTH_WEB}`);
  console.log(`   - API URL:     ${DEFAULT_AUTH_API}`);
  console.log(`   - Client ID:   ${DEFAULT_CLIENT_ID}`);
  console.log(`   - Redirect URI: ${DEFAULT_REDIRECT_URI}`);
  console.log(
    "================================================================",
  );
});
