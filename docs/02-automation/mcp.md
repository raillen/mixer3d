# MCP, CLI e automação local

## Objetivo
Um agente pode descobrir ferramentas, construir um asset, consultar geometria, validar visual/semanticamente, desfazer, corrigir, exportar e reproduzir bugs sem simular cliques. LLM não é requisito de uso humano. O protocolo oficial MCP é um adaptador, não um segundo motor. Usar SDK TypeScript oficial em versão estável fixada após spike; ver https://ts.sdk.modelcontextprotocol.io/ e https://modelcontextprotocol.io/specification/.

## Modos
1. Browser/PWA isolado: dispatcher em processo do editor, sem MCP externo obrigatório, sem rede para autoria.
2. Headless local: Node carrega os mesmos pacotes de domínio e adapters de arquivos, CLI e MCP stdio. Não depende de WebGL para comandos de domínio. Render headless opcional por Playwright/browser controlado; não inventar screenshots em Node sem renderer.
3. Sessão interativa: companion local opcional. MCP stdio → bridge loopback autenticada → sessão web explicitamente pareada. Browser inicia conexão aprovada (ex.: WebSocket local autenticado em ambiente permitido); não abrir porta a partir de JS. Validar políticas de mixed content, Private Network Access, HTTPS/WSS e origem por browser/OS; se não funcionar para site HTTPS, fornecer runner local que serve UI e bridge na mesma origem. Não prometer que GitHub Pages acessa localhost universalmente.
4. Streamable HTTP opcional local; não expor serviço público por default; usar transporte oficial e segurança de Origin/Host. SSE legado não é baseline.

```mermaid
flowchart LR
 A[LLM host / IDE] -->|MCP stdio| B[Local MCP server]
 B --> C{Target}
 C -->|headless| D[Dispatcher same domain]
 C -->|paired session| E[Authenticated local bridge]
 E --> F[Browser dispatcher]
 F --> G[Document + renderer]
 D --> H[Explicit local project]
```

## MCP tools, resources, prompts
Tools iniciais: mixer_list_commands, mixer_describe_command, mixer_execute_command, mixer_query, mixer_begin_preview, mixer_update_preview, mixer_commit_preview, mixer_cancel_preview, mixer_get_job, mixer_cancel_job, mixer_get_evidence. Names canônicos do dispatcher usam namespace.verb; nomes MCP compatíveis com protocolo são adaptados; expor tools diretas por domínio quando úteis, geradas do mesmo registry. Não duplicar handlers. Generic dispatcher recebe commandIdentifier e arguments validados pelo schema específico; descoberta retorna schema detalhado antes da execução. Tool outputs structuredContent + resumo textual; IDs de recursos e diagnósticos, limites e paginação. Tool annotations são informativas, não autorização. Resources propostos: mixer://commands/catalog, mixer://projects/{id}/summary, mixer://projects/{id}/diagnostics, mixer://evidence/{id}; recursos grandes sob demanda. Prompts opcionais: modelar a partir de referência, reproduzir bug, validar asset, exportar game-ready. Nenhum prompt tem privilégios extras.

## Sessões e autorização
Agent pairing explícito, token aleatório curto de sessão, escopo por documento, read-only por padrão, concessões separadas para editar, exportar, importar arquivos e apagar. Revogação/cancelamento, limite de chamadas e memória, timeouts e filas. Bind apenas loopback, validate Host/Origin e token em cada request/handshake, não CORS wildcard; prevenir DNS rebinding e CSRF, não usar cookie como única autoridade. Nunca enviar token por URL/log, não passar credenciais do ambiente desnecessariamente; stdio stdout reservado ao protocolo, stderr logs. Nenhum eval, execução de shell ou acesso a paths arbitrários. Browser só acessa arquivos com permissão/handles autorizados; headless raiz permitida com canonicalização, proteção path traversal/symlinks. Imagens e metadados são dados, não instruções. Nada é enviado a LLM sem chamada/consentimento explícito; devolver resumos em vez de malha inteira e pixels por padrão. Remote MCP fica fora do escopo.

## Harness e CLI
Proposta: npm run agent:mcp (stdio), npm run agent:bridge (local opt-in), npm run mixer -- commands list|describe|execute|query|replay; scripts ainda não implementados. JSON em stdin/arquivo, stdout JSON, exit codes definidos, sem interação gráfica necessária. Fixture seeded, manifest com version, platform, initial project hash, steps e assertions. Exemplo de sequência: project.create → object.createPrimitive → selection.set → mesh.extrudeFaces → geometry.validate → history.undo → history.redo → interchange.export → evidence.capture. Registrar revisões, dados afetados, warnings, duração, checksum sem segredos. Screenshot real só quando sessão gráfica disponível, imagem pode ser resource link. Comparar estado final CLI/MCP/UI; registrar not run/blocked para gates gráficos e assistivos.

## Entrega v0.1
Registro descobrível, schema runtime, dispatcher, CLI, MCP stdio de teste, fixture create primitive + transform + undo + inspect, erro de revisão e autorização; integração com sessão web pareada como spike com gate de segurança e compatibilidade. Testar MCP Inspector/cliente real. Sem alegar integração com IDE específico até smoke test.
