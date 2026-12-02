# Persistência, formato e segurança

## Formato .mixer3d v1 (subset foundation)
ZIP sem criptografia. Entradas obrigatórias manifest.json e document.json, UTF-8 sem BOM; outros arquivos não são emitidos pela v0.1. Manifest:
```json
{"format":"mixer3d","schemaVersion":1,"documentIdentifier":"fixture-document","documentRevision":1,"entries":[{"path":"document.json","byteLength":100,"sha256":"<64 lowercase hexadecimal characters>"}]}
```
Exemplo ilustrativo, tamanho/hash reais calculados pelo writer. document.json contém DocumentData de document-and-mathematics.md e deve passar [document-v1.schema.json](document-v1.schema.json) e validação semântica; canonical JSON de referência em [fixtures](fixtures/README.md); canonical JSON com chaves em ordem lexicográfica, arrays de objetos/geometrias ordenados por identifier (ou regra única explícita), sem NaN/Infinity e normalização -0; UTF-8. Calcular SHA-256 dos bytes reais de document.json, não do objeto JS; checksum detecta corrupção, não autentica origem. Não exigir ZIP bytes determinísticos (timestamps/compressão podem variar); comparar canonical document digest e manifest. Document revision salvo para reabertura, histórico e session tokens não persistidos. File suffix não basta: validar assinatura e manifest. Campos futuros exigem migração/schema explícita e teste; rejeitar versão futura com diagnóstico e sem substituir arquivo. Aceitar apenas schema suportado, desconhecidos rejeitados no subset estrito.

## Save/open
Save recebe resourceIdentifier concedido pelo host, snapshot current revision, expectedRevision para evitar salvar revisão errada, confirmação de overwrite do host quando necessário. Write temporário + validação + replace atômico onde suportado (Node same filesystem; browser fallback save-new/download com confirmação, nunca prometer atomicidade universal). Não limpar dirty até sucesso confirmado pelo adapter; download sem confirmação de gravação informa exportado e mantém indicador/metadata adequado. Se documento mudou durante I/O, marcar revision salva, dirty permanece. Open lê bytes limitados, valida ZIP, manifest, checksums, schema, invariantes, só então troca documento após decisão sobre mudanças não salvas. Cancel/erro preserva documento, history, seleção e arquivo original. Novo documentIdentifier de arquivo é respeitado; nova sessão e reset history. Save não muda revisão autoral; retorna savedRevision, digest e durability status. Autosave/recovery: IndexedDB metadata e OPFS checkpoints, commit marker após verificação, último checkpoint válido preservado; recuperação opt-in; fallback download; schema migration pura, sem sobrescrever original. v0.1 pode demonstrar memory/Node/browser file adapter e salvar/reabrir; OPFS recovery robusto, multiple tabs, PWA cache e migration fixture expandem conforme roadmap. Não fingir entrega de fallback que não foi testado.

## Limites propostos para a fundação (sujeitos a benchmark)
| Limite | Default |
|---|---:|
| request JSON UTF-8 | 256 KiB |
| document.json descomprimido | 16 MiB |
| ZIP compactado | 32 MiB |
| total descomprimido | 64 MiB |
| entradas ZIP | 128 |
| objetos/geometrias | 10.000 cada |
| nome | 128 caracteres |
| ID | 128 caracteres |
| page size query | 100, máximo 500 |
| history | 64 MiB estimados |
São proteções iniciais ajustáveis, não performance certificada. Checar limites antes e durante descompressão; não depender de cabeçalho declarado. Rejeitar caminhos absolutos, .., NUL, separadores inconsistentes, duplicatas e symlinks; no subset aceitar somente nomes exatos. Não extrair ZIP diretamente para filesystem. Para versões com imagem, limitar dimensões e total decoded bytes antes de carregar, validar MIME/estrutura; glTF external URI e network desativados por default. SVG somente paths sanitizados; nenhuma execução de script.

## Threat model
| Risco | Controle | Teste |
|---|---|---|
| Arquivo hostil/ZIP bomb | size/count cap, strict parser e staging | fixtures truncada, checksum errado, oversized |
| Path traversal/symlink | resource capability opaca, root autorizada, canonicalização e checks no momento de I/O | tentativa ../ e symlink escape |
| Agent sem autorização | sessão, grant por capability/target, default read-only | read-only edit/export denied |
| Stale/retry | session token, expected revision, request dedup | stale, duplicate payload conflict |
| Local bridge cross-origin/DNS rebinding | loopback, Host/Origin allowlist, token, expiração, TLS/origin compatível | origin inválida, token revogado |
| XSS/prompt injection | render text, sanitize; metadados tratados como dados | nome contendo HTML/instruções |
| Exfiltração | zero upload automático, sem secrets/logs, consentimento | negar path/network não concedido |
| Supply chain | lockfile, pin SDK, audit license, revisar scripts | audit e dependency diff |
| Crash/context loss | snapshot/checkpoint, renderer descartável | recuperar sem alterar Document |

Capabilities: document.read, document.write, session.control, project.create, project.open, project.save, evidence.capture, filesystem.readGranted, filesystem.writeGranted. Grant é definido pelo host fora do request do LLM; schema não contém token ou permissões autodeclaradas. Editar não concede salvar/exportar/deletar; não expor shell/eval/raw path. Local Node roda com permissões do processo, então aplicação deve impor seus próprios limites e idealmente sandbox do host. MCP stdio não é autorização automática; launcher define escopo. Erros sem paths sensíveis e credenciais.
