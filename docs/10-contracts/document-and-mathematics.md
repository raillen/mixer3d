# Documento, sessão, identidade e convenções matemáticas

## Convenções canônicas propostas
| Propriedade | Contrato |
|---|---|
| Coordenadas | right-handed, +Y para cima, +X direita no frame padrão, câmera Three olha -Z no frame local |
| Frente | vista frontal olha em direção -Z a partir de +Z; não confundir frente do asset com câmera padrão |
| Unidades | default m para projetos com escala física; generic para unidades sem calibração; conversão explícita de entrada |
| Ângulo | radianos no domínio e schemas; graus na UI com conversão |
| Vetores | tuplas [x,y,z] finitas; escala estritamente positiva v0.1, mirror em operação explícita futura |
| Quaternion | [x,y,z,w], unitário dentro tolerância; identidade [0,0,0,1]; q e -q equivalentes |
| Matrizes | 4×4 column-major, vetores coluna; world = parentWorld × local; local = T × R × S |
| Cor | RGBA linear normalizado para dados de material; sRGB para imagens de cor; mapas de dados lineares |
| Tempo | segundos no domínio; frame = time × displayFrameRate; sem arredondar tempo autoral |
| Precisão | number (IEEE754 double) em matemática e contratos; Float32 para GPU; índices int32/uint32 após checagem de limite |
| Tolerância | por grandeza e escala: comparar abs(a-b) <= absTol + relTol × max(abs(a),abs(b)); não usar epsilon universal para geometria |
Default numérico v0.1: quaternion unitário absTol=1e-6; coordenadas e dimensões limitadas a magnitudes 1e6 unidades, dimensões/escala >0, política de resource limits em storage. Coordenadas derivadas de bounds podem exceder limites de entrada após multiplicação de escala; validar finitude, não truncar nem aplicar limites de entrada ao resultado. Se futura hierarquia produzir overflow, rejeitar ou marcar indisponível explicitamente. Tolerâncias de operações topológicas dependem de escala, corpus e spike; não congelar valores mágicos. Evitar NaN, Infinity, -0 em canonical JSON; normalize -0 para 0. Validação rejeita quaternion não unitário, não corrige silenciosamente.

## Identidade e revisões
IDs opacos, não vazios, únicos no documento, gerados pelo host (UUID ou gerador determinístico injetado em fixture). Não usar nomes, índices de arrays, timestamps ou objetos Three como IDs. Names podem duplicar, UI desambigua por caminho/ID. Revision é inteiro não negativo monotônico durante uma sessão aberta, incrementa somente em commits autorais bem-sucedidos incluindo undo/redo. Novo documento inicia 0. Reabrir carrega a revisão salva; uma nova sessionIdentifier invalida tokens e requests antigos. Dirty calculado pela identidade/checksum do conteúdo autoral em relação ao checkpoint salvo, não apenas por revision (undo pode voltar ao conteúdo salvo). Revisões de recursos são internas e incrementam nas mudanças afetadas; não comparar global revision para invalidação de tudo.

## Dados v0.1
Schema estrutural em [document-v1.schema.json](document-v1.schema.json); golden fixtures em [fixtures](fixtures/README.md). Exclusividade de geometry no subset inicial, IDs únicos entre todos os recursos, parentIdentifier null e invariantes de finitude exigem validação semântica adicional.
```ts
type Vector3 = readonly [number, number, number];
type Quaternion = readonly [number, number, number, number];

interface ObjectTransform {
    readonly translation: Vector3;
    readonly rotation: Quaternion;
    readonly scale: Vector3;
}

interface CubeRecipe {
    readonly kind: "cube";
    readonly dimensions: Vector3;
}

interface PrimitiveGeometry {
    readonly identifier: string;
    readonly kind: "primitive";
    readonly recipe: CubeRecipe;
}

interface SceneObject {
    readonly identifier: string;
    readonly name: string;
    readonly geometryIdentifier: string;
    readonly parentIdentifier: string | null;
    readonly transform: ObjectTransform;
    readonly visible: boolean;
    readonly locked: boolean;
}

interface DocumentData {
    readonly schemaVersion: 1;
    readonly identifier: string;
    readonly name: string;
    readonly units: "meters" | "generic";
    readonly objects: readonly SceneObject[];
    readonly geometries: readonly PrimitiveGeometry[];
}
interface DocumentSnapshot {
    readonly document: DocumentData;
    readonly revision: number;
}
```
Readonly é contrato de API, não garantia física de imutabilidade de TypedArrays. Owner não entrega buffers editáveis a consumidores sem cópia/lease; snapshots e patches explícitos. Arrays densos simples na fundação; maps por ID derivados quando necessário. Canonical wire v0.1 usa arrays ordenadas por identifier em serialização, não confundir ordem de seleção; objeto pai e referências válidas, sem ciclos, geometryIdentifier existente. Na fundação create cube gera um recurso exclusivo e objeto root. Hierarquia de dados reservada, não expor reparent até versão posterior; parentIdentifier sempre null nos comandos v0.1. Deletion/duplication não fazem parte da primeira fatia. Orphan geometry não permitido no subset inicial; compartilhamento futuro deve declarar copy-on-write/edição compartilhada e política de cleanup. Não implementar recursos futuros vazios.

## Primitive evaluation
Cube centrado na origem local, extremos ±dimensions/2; 8 vértices geométricos, 12 edges, 6 quads outward, 12 triângulos renderizáveis. Normais planas por face; render pode duplicar vértices por corner (24) sem alterar contagem topológica. Definir winding CCW quando visto externamente e fixture com posições, loops e normais. Transform não modifica dimensões da receita: worldBounds calculado por matriz sobre corners. ObjectLocal bounds sem rotação world; query mostra source e evaluated separadamente. Cube render e headless usam mesma avaliação, não usar BoxGeometry como fonte autoral.

## Extensão v0.2
`recipe` é união por `kind` (ver [ADR-008](../11-orchestration/decisions/adr-008-viewport-primitives.md) e [geometria](../01-engine/geometry.md)). A sessão ganhou `view` (câmera, shading, ferramenta), não persistida.

## Documento v2 — malha editável (v0.4, MIX-019)
Schema canônico em [document-v2.schema.json](document-v2.schema.json); decisão em [ADR-009](../11-orchestration/decisions/adr-009-editable-mesh-document.md).
```ts
interface EditableMeshGeometry {
    readonly identifier: string;
    readonly kind: "editableMesh";
    readonly mesh: EditableMeshWire; // arrays simples, JSON-safe e congeláveis
}

type DocumentGeometry = PrimitiveGeometry | EditableMeshGeometry;

interface DocumentData {
    readonly schemaVersion: 1 | 2; // leitura; a saída normaliza para 2
    readonly geometries: readonly DocumentGeometry[];
}
```
- **Leitura e gravação:** v1 e v2 são aceitas; `validateDocumentData` normaliza para 2 em memória e `createEmptyDocument` grava 2. v1 → v2 é identidade. `schemaVersion` numérico > 2 é `UNSUPPORTED_SCHEMA_VERSION`.
- **Wire, não TypedArray:** o Document guarda `EditableMeshWire` (`schemaVersion: 1` próprio) com `number[]`/`string[]`; `Object.freeze` é aplicado em profundidade. `readEditableMeshWire` reconstrói os TypedArrays e roda `validateEditableMesh` na fronteira; malha corrompida é `INVALID_DOCUMENT` em `geometries[i].mesh`, sem reparo.
- **Uma avaliação:** `evaluateDocumentGeometry` ramifica por `kind` e devolve `EvaluatedGeometry` (vértices, faces com normal Newell, arestas únicas, triângulos em leque e bounds). Queries e renderer não conhecem receitas nem a origem.
- **Conversão:** `object.convertToEditableMesh` troca a primitiva por `editableMesh` no mesmo `geometryIdentifier` via patch `replaceGeometry`; um Undo. Já editável é `noChange` (sem revision/Undo).
- **Limite conhecido:** triangulação em leque; n-gon côncavo pode gerar triângulo invertido até os operadores `mesh.*` adotarem Earcut.
- **Inspeção:** `object.inspect` devolve `geometry` avaliada (vértices e faces com normal), não mais `recipe`.

## Sessão e preferências
EditorSession: sessionIdentifier, activeDocumentIdentifier nullable, activeWorkspace, orderedSelection (element IDs e tipo), activeElement nullable, camera state, workplane, pivot, activeTool, preview token, playhead; dados de sessão não gravados em Undo autoral. v0.1 subset: selected object identifiers, active object, câmera mínima da UI opcional; não prometer schema de todos os campos futuros. Seleção não avança documentRevision; sessionRevision separado se necessário. Remover seleção inválida após Undo/close/open e emitir ChangeSet de sessão; não restaurar seleção de IDs inexistentes. Preferences (theme, locale, scale, keymap, reducedMotion, assistance, quality) persistidas separadas do documento. Runtime metadata: revision, lastSavedContentDigest, jobs, permission grants, history, resource handles; não serializar tokens ou permissões. Derived: render geometry, triangulation, BVH, bounds, thumbnails, evaluated pose, diagnostic cache; reconstruíveis e descartáveis.

## Extensão de recursos
A união GeometrySource crescerá com planarProfile, parametricRecipe, modifier stack e outras fontes; `editableMesh` já existe na v2 (ADR-009). Material, TextureResource, ReferenceSet/View, PaintDocument, Skeleton, Clip e annotation têm store tipado e IDs estáveis. Não incluir campos não usados na versão corrente do arquivo: versionar schema quando introduzir. Referência entre recursos valida tipo e existência; topology mutation retorna ElementRemap para dependências; renderer nunca persiste BufferGeometry.
