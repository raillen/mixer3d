<script lang="ts">
  import {
    PRIMITIVE_FIELDS,
    PRIMITIVE_KINDS,
    type PrimitiveKind,
  } from "../engine/geometry/primitive";
  import { getAvailability, type EditorController, type EditorUiState } from "./editor-controller";

  const { controller, uiState }: { controller: EditorController; uiState: EditorUiState } =
    $props();

  const KIND_LABELS: Readonly<Record<PrimitiveKind, string>> = {
    cube: "Cubo",
    plane: "Plano",
    sphere: "Esfera",
    cylinder: "Cilindro",
    cone: "Cone",
    torus: "Toro",
    capsule: "Cápsula",
  };
  const FIELD_LABELS: Readonly<Record<string, string>> = {
    width: "Largura X",
    height: "Altura Y",
    depth: "Profundidade Z",
    radius: "Raio",
    tubeRadius: "Raio do tubo",
    segments: "Segmentos",
    rings: "Anéis",
    tubeSegments: "Segmentos do tubo",
  };
  const CUBE_FIELDS = [
    { name: "width", default: 1 },
    { name: "height", default: 1 },
    { name: "depth", default: 1 },
  ];

  function fieldsFor(kind: PrimitiveKind): readonly { name: string; default: number }[] {
    return kind === "cube" ? CUBE_FIELDS : PRIMITIVE_FIELDS[kind];
  }

  function defaults(kind: PrimitiveKind): Record<string, string> {
    return Object.fromEntries(fieldsFor(kind).map((field) => [field.name, String(field.default)]));
  }

  let kind: PrimitiveKind = $state("cube");
  let name = $state("Cubo");
  let values: Record<string, string> = $state(defaults("cube"));
  let nameError = $state("");

  const availability = $derived(getAvailability(uiState));

  function changeKind(value: string): void {
    const next = PRIMITIVE_KINDS.find((candidate) => candidate === value);
    if (next === undefined) {
      return;
    }
    kind = next;
    name = KIND_LABELS[next];
    values = defaults(next);
  }

  function handleCreate(event: SubmitEvent): void {
    event.preventDefault();
    const trimmed = name.trim();
    if (trimmed.length === 0 || trimmed.length > 128) {
      nameError = "Nome obrigatório, de 1 a 128 caracteres.";
      return;
    }
    nameError = "";
    // Limites são autoridade do dispatcher/engine; a rejeição vira diagnóstico visível.
    const numbers = fieldsFor(kind).map((field) => {
      const text = values[field.name]?.trim() ?? "";
      return [field.name, text.length === 0 ? Number.NaN : Number(text)] as const;
    });
    controller.createPrimitive(
      trimmed,
      kind === "cube"
        ? { kind, dimensions: numbers.map(([, value]) => value) }
        : { kind, ...Object.fromEntries(numbers) },
    );
  }
</script>

<section aria-labelledby="outliner-heading">
  <h2 id="outliner-heading">Objetos (outliner)</h2>
  <form onsubmit={handleCreate}>
    <p class="field">
      <label for="primitive-kind">Primitiva</label>
      <select
        id="primitive-kind"
        value={kind}
        disabled={!availability.createPrimitive.enabled}
        onchange={(event) => {
          changeKind(event.currentTarget.value);
        }}
      >
        {#each PRIMITIVE_KINDS as option (option)}
          <option value={option}>{KIND_LABELS[option]}</option>
        {/each}
      </select>
    </p>
    <p class="field">
      <label for="primitive-name">Nome do novo objeto</label>
      <input
        id="primitive-name"
        bind:value={name}
        maxlength={128}
        required
        disabled={!availability.createPrimitive.enabled}
        aria-invalid={nameError.length > 0}
        aria-describedby={nameError.length > 0 ? "primitive-name-error" : undefined}
      />
      {#if nameError.length > 0}
        <span id="primitive-name-error" class="error">{nameError}</span>
      {/if}
    </p>
    <div class="parameters">
      {#each fieldsFor(kind) as field (field.name)}
        <p class="field">
          <label for={`primitive-${field.name}`}>{FIELD_LABELS[field.name]}</label>
          <input
            id={`primitive-${field.name}`}
            inputmode="decimal"
            bind:value={values[field.name]}
            disabled={!availability.createPrimitive.enabled}
          />
        </p>
      {/each}
    </div>
    <button type="submit" disabled={!availability.createPrimitive.enabled}>
      Criar {KIND_LABELS[kind].toLowerCase()}
    </button>
    <p class="hint">Criado na origem; mova com o gizmo ou pelo transform numérico.</p>
  </form>
  {#if uiState.objects.length === 0}
    <p>Nenhum objeto no projeto.</p>
  {:else}
    <ul class="outliner">
      {#each uiState.objects as object (object.identifier)}
        {@const selected = uiState.selection.objectIdentifiers.includes(object.identifier)}
        <li>
          <button
            type="button"
            class="outliner-item"
            class:selected
            aria-pressed={selected}
            onclick={(event) => {
              if (event.shiftKey || event.ctrlKey || event.metaKey) {
                controller.toggleSelection(object.identifier);
              } else {
                controller.selectObject(object.identifier);
              }
            }}
          >
            {object.name}
            {#if object.identifier === uiState.selection.activeObjectIdentifier}
              <span class="marker">— selecionado, ativo</span>
            {:else if selected}
              <span class="marker">— selecionado</span>
            {/if}
            {#if object.locked}<span class="marker">— bloqueado</span>{/if}
            {#if !object.visible}<span class="marker">— oculto</span>{/if}
          </button>
        </li>
      {/each}
    </ul>
    <button
      type="button"
      onclick={() => {
        controller.clearSelection();
      }}
      disabled={uiState.selection.objectIdentifiers.length === 0 || uiState.busy}
    >
      Limpar seleção
    </button>
  {/if}
</section>

<style>
  .field {
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
    margin: 0 0 0.5rem;
  }

  .parameters {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(7rem, 1fr));
    gap: 0.5rem;
  }

  .parameters input {
    min-width: 0;
  }

  .error {
    color: #8a1f1f;
    font-size: 0.875rem;
    font-weight: 600;
  }

  .hint {
    margin: 0.5rem 0 1rem;
    color: #5c564c;
    font-size: 0.875rem;
  }

  .outliner {
    list-style: none;
    margin: 0 0 0.75rem;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 0.375rem;
  }

  .outliner-item {
    width: 100%;
    text-align: left;
  }

  .outliner-item.selected {
    border-width: 2px;
    background: #e4e9f2;
    font-weight: 700;
  }

  .marker {
    font-weight: 400;
    color: #3d3932;
  }
</style>
