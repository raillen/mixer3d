import {
  editableMeshFailure,
  editableMeshSuccess,
  type CreateIdentifier,
  type EditableMesh,
  type EditableMeshResult,
  type ElementRemapEntry,
  type MeshEditResult,
} from "./editable-mesh.ts";
import {
  assembleEditableMeshWithIdentifiers,
  collectRemovedIdentifiers,
  extractPreservedSoup,
  type PreservedFaceLoop,
} from "./assemble-editable-mesh.ts";
import { identifierAt, intAt } from "./dense-array-access.ts";
import { halfEdgeDestination } from "./navigate-editable-mesh.ts";

/**
 * Bevel de arestas manifold (v0.4, MIX-021): expande cada aresta selecionada em
 * faixa de quads (1..4 segmentos), criando vértices por setor entre arestas
 * chanfradas e face de canto quando >=3 arestas chanfradas se encontram no vértice.
 * Rejeita largura excessiva sem clamping silencioso.
 */
export function bevelEditableMeshEdges(
  mesh: EditableMesh,
  edgeIdentifiers: readonly string[],
  width: number,
  segments: number,
  createIdentifier: CreateIdentifier,
): EditableMeshResult<MeshEditResult> {
  if (!Number.isFinite(width) || width <= 0) {
    return editableMeshFailure("INVALID_INPUT", "width", "Largura do bevel deve ser finita > 0.");
  }
  if (!Number.isInteger(segments) || segments < 1 || segments > 4) {
    return editableMeshFailure(
      "INVALID_INPUT",
      "segments",
      "Segmentos do bevel deve ser inteiro entre 1 e 4.",
    );
  }
  const selectedEdges = resolveSelectedManifoldEdges(mesh, edgeIdentifiers);
  if (!selectedEdges.success) {
    return selectedEdges;
  }
  const selectedEdgeSet = new Set(selectedEdges.value);
  const halfWidth = width * 0.5;
  const soup = extractPreservedSoup(mesh);

  const lengthCheck = checkBevelWidthLimit(mesh, soup.positions, selectedEdgeSet, halfWidth);
  if (!lengthCheck.success) {
    return lengthCheck;
  }

  const baseResult = buildChamferTopology(mesh, soup, selectedEdgeSet, halfWidth, createIdentifier);
  if (!baseResult.success) {
    return baseResult;
  }
  if (segments === 1) {
    return editableMeshSuccess(baseResult.value.editResult);
  }
  return subdivideChamferSegments(
    baseResult.value.editResult,
    baseResult.value.bevelStripFaces,
    segments,
    createIdentifier,
  );
}

interface BevelStripFaceInfo {
  readonly faceIdentifier: string;
  /** Índices no loop do quad [uR, vR, vL, uL] correspondendo às duas extremidades transversais. */
  readonly uEndEdgeKey: readonly [number, number];
  readonly vEndEdgeKey: readonly [number, number];
  readonly arcNormal: readonly [number, number, number];
  readonly bulge: number;
}

interface ChamferBuildOutput {
  readonly editResult: MeshEditResult;
  readonly bevelStripFaces: readonly BevelStripFaceInfo[];
}

function resolveSelectedManifoldEdges(
  mesh: EditableMesh,
  edgeIdentifiers: readonly string[],
): EditableMeshResult<readonly number[]> {
  if (edgeIdentifiers.length === 0) {
    return editableMeshFailure(
      "INVALID_INPUT",
      "edgeIdentifiers",
      "Selecione pelo menos uma aresta para aplicar bevel.",
    );
  }
  const seen = new Set<string>();
  const slots: number[] = [];
  for (const identifier of edgeIdentifiers) {
    if (seen.has(identifier)) {
      return editableMeshFailure(
        "INVALID_INPUT",
        "edgeIdentifiers",
        `Aresta "${identifier}" repetida.`,
      );
    }
    seen.add(identifier);
    const slot = mesh.edgeIds.indexOf(identifier);
    if (slot === -1) {
      return editableMeshFailure(
        "INVALID_INPUT",
        "edgeIdentifiers",
        `Aresta "${identifier}" não existe.`,
      );
    }
    const edgeHalfEdges = findEdgeHalfEdges(mesh, slot);
    if (
      edgeHalfEdges === null ||
      intAt(mesh.halfEdgeFace, edgeHalfEdges[0]) === -1 ||
      intAt(mesh.halfEdgeFace, edgeHalfEdges[1]) === -1
    ) {
      return editableMeshFailure(
        "NON_MANIFOLD_EDGE",
        "edgeIdentifiers",
        `Aresta "${identifier}" é de borda aberta e não suporta bevel bilateral.`,
      );
    }
    slots.push(slot);
  }
  return editableMeshSuccess(slots);
}

function findEdgeHalfEdges(mesh: EditableMesh, edgeSlot: number): readonly [number, number] | null {
  for (let h = 0; h < mesh.halfEdgeIds.length; h += 1) {
    if (intAt(mesh.halfEdgeEdge, h) === edgeSlot) {
      return [h, intAt(mesh.halfEdgeTwin, h)];
    }
  }
  return null;
}

function checkBevelWidthLimit(
  mesh: EditableMesh,
  positions: readonly (readonly [number, number, number])[],
  selectedEdgeSet: ReadonlySet<number>,
  halfWidth: number,
): EditableMeshResult<true> {
  const touchedVertices = new Set<number>();
  for (let h = 0; h < mesh.halfEdgeIds.length; h += 1) {
    if (selectedEdgeSet.has(intAt(mesh.halfEdgeEdge, h))) {
      touchedVertices.add(intAt(mesh.halfEdgeOrigin, h));
    }
  }
  for (const vertexSlot of touchedVertices) {
    const outgoing = collectOutgoingHalfEdges(mesh, vertexSlot);
    if (outgoing === null) {
      return editableMeshFailure(
        "NON_MANIFOLD_VERTEX",
        "edgeIdentifiers",
        `Vértice "${identifierAt(mesh.vertexIds, vertexSlot)}" não é manifold fechado para bevel.`,
      );
    }
    for (const h of outgoing) {
      const edgeSlot = intAt(mesh.halfEdgeEdge, h);
      if (selectedEdgeSet.has(edgeSlot)) {
        continue;
      }
      const other = halfEdgeDestination(mesh, h);
      const length = distanceBetween(
        positions[vertexSlot] ?? [0, 0, 0],
        positions[other] ?? [0, 0, 0],
      );
      if (halfWidth >= length * 0.45) {
        return editableMeshFailure(
          "INVALID_INPUT",
          "width",
          `Largura do bevel (${halfWidth * 2}) excede o limite geométrico da aresta adjacente "${identifierAt(mesh.edgeIds, edgeSlot)}".`,
        );
      }
    }
  }
  return editableMeshSuccess(true);
}

function collectOutgoingHalfEdges(
  mesh: EditableMesh,
  vertexSlot: number,
): readonly number[] | null {
  const start = intAt(mesh.vertexHalfEdge, vertexSlot);
  if (start === -1) {
    return null;
  }
  const outgoing: number[] = [];
  let current = start;
  do {
    if (intAt(mesh.halfEdgeFace, current) === -1) {
      return null;
    }
    outgoing.push(current);
    const twin = intAt(mesh.halfEdgeTwin, current);
    current = intAt(mesh.halfEdgeNext, twin);
    if (outgoing.length > mesh.halfEdgeIds.length) {
      return null;
    }
  } while (current !== start);
  return outgoing;
}

function buildChamferTopology(
  mesh: EditableMesh,
  soup: ReturnType<typeof extractPreservedSoup>,
  selectedEdgeSet: ReadonlySet<number>,
  halfWidth: number,
  createIdentifier: CreateIdentifier,
): EditableMeshResult<ChamferBuildOutput> {
  const nextPositions: (readonly [number, number, number])[] = [];
  const nextVertexIds: string[] = [];
  // Mapeia (faceSlot, vertexSlot) -> lista ordenada de novos vertexSlots que substituem esse canto.
  const cornerReplacement = new Map<string, readonly number[]>();
  const extraCornerFaces: PreservedFaceLoop[] = [];
  const createdVertexIds: string[] = [];
  const createdFaceIds: string[] = [];

  const registerNewVertex = (
    position: readonly [number, number, number],
    reuseIdentifier?: string,
  ): number => {
    const slot = nextPositions.length;
    const id = reuseIdentifier ?? createIdentifier();
    if (reuseIdentifier === undefined) {
      createdVertexIds.push(id);
    }
    nextPositions.push(position);
    nextVertexIds.push(id);
    return slot;
  };

  for (let vertexSlot = 0; vertexSlot < mesh.vertexIds.length; vertexSlot += 1) {
    const originalId = identifierAt(mesh.vertexIds, vertexSlot);
    const basePos = soup.positions[vertexSlot] ?? [0, 0, 0];
    const outgoing = collectOutgoingHalfEdges(mesh, vertexSlot);
    const beveledPositions: number[] = [];
    if (outgoing !== null) {
      for (let i = 0; i < outgoing.length; i += 1) {
        const h = outgoing[i] ?? 0;
        if (selectedEdgeSet.has(intAt(mesh.halfEdgeEdge, h))) {
          beveledPositions.push(i);
        }
      }
    }

    if (outgoing === null || beveledPositions.length === 0) {
      const preservedSlot = registerNewVertex(basePos, originalId);
      const loopList = outgoing ?? [];
      for (const h of loopList) {
        const faceSlot = intAt(mesh.halfEdgeFace, h);
        cornerReplacement.set(`${faceSlot}:${vertexSlot}`, [preservedSlot]);
      }
      continue;
    }

    const cycleLen = outgoing.length;
    if (beveledPositions.length === 1) {
      // Apenas 1 aresta chanfrada neste vértice: divide nos 2 cantos adjacentes à aresta.
      const cutPos = beveledPositions[0] ?? 0;
      const cutHalfEdge = outgoing[cutPos] ?? 0;
      const leftFace = intAt(mesh.halfEdgeFace, cutHalfEdge);
      const rightFace = intAt(mesh.halfEdgeFace, intAt(mesh.halfEdgeTwin, cutHalfEdge));

      // Em leftFace, o próximo outgoing após cutHalfEdge está em (cutPos + 1)? Não:
      // cutHalfEdge sai de v em leftFace; incoming em leftFace é prev(cutHalfEdge) (twin de prevOutgoing).
      const prevPos = (cutPos + cycleLen - 1) % cycleLen;
      const nextPos = (cutPos + 1) % cycleLen;
      const leftSlideTarget = halfEdgeDestination(mesh, outgoing[prevPos] ?? 0);
      const rightSlideTarget = halfEdgeDestination(mesh, outgoing[nextPos] ?? 0);

      const leftVert = registerNewVertex(
        shiftToward(basePos, soup.positions[leftSlideTarget] ?? basePos, halfWidth),
      );
      const rightVert = registerNewVertex(
        shiftToward(basePos, soup.positions[rightSlideTarget] ?? basePos, halfWidth),
      );

      cornerReplacement.set(`${leftFace}:${vertexSlot}`, [leftVert]);
      cornerReplacement.set(`${rightFace}:${vertexSlot}`, [rightVert]);

      // Faces intermediárias no leque (excluindo leftFace e rightFace) recebem [rightVert, leftVert].
      for (let step = 1; step < cycleLen; step += 1) {
        const pos = (cutPos + step) % cycleLen;
        const h = outgoing[pos] ?? 0;
        const f = intAt(mesh.halfEdgeFace, h);
        if (f !== leftFace && f !== rightFace) {
          cornerReplacement.set(`${f}:${vertexSlot}`, [rightVert, leftVert]);
        }
      }
      continue;
    }

    // Caso >= 2 arestas chanfradas no vértice: particiona o ciclo de cantos em setores contíguos.
    const sectorVerts: number[] = [];
    const cutCount = beveledPositions.length;
    for (let s = 0; s < cutCount; s += 1) {
      const cutIndex = beveledPositions[s] ?? 0;
      const nextCutIndex = beveledPositions[(s + 1) % cutCount] ?? 0;
      // O setor s abrange as faces cujos outgoing half-edges estão em (cutIndex + 1 .. nextCutIndex) mod cycleLen
      // Espera: halfEdge outgoing[j] pertence à face j; a aresta cutIndex separa face[cutIndex] (à esquerda de cutIndex)
      // de face[cutIndex+1] (onde incoming é twin(cutIndex)!).
      const sectorFaces: number[] = [];
      const sectorOutgoingIndices: number[] = [];
      let cursor = (cutIndex + 1) % cycleLen;
      for (let guard = 0; guard < cycleLen; guard += 1) {
        const h = outgoing[cursor] ?? 0;
        sectorFaces.push(intAt(mesh.halfEdgeFace, h));
        sectorOutgoingIndices.push(cursor);
        if (cursor === nextCutIndex) {
          break;
        }
        cursor = (cursor + 1) % cycleLen;
      }

      // Se o setor tem exatamente 1 face, ambos os lados do canto são arestas chanfradas:
      // desloca ao longo das duas arestas chanfradas para o interior da face.
      let sectorPos: readonly [number, number, number];
      if (sectorFaces.length === 1) {
        const hInTwin = outgoing[cutIndex] ?? 0;
        const hOut = outgoing[nextCutIndex] ?? 0;
        const pA = soup.positions[halfEdgeDestination(mesh, hInTwin)] ?? basePos;
        const pB = soup.positions[halfEdgeDestination(mesh, hOut)] ?? basePos;
        sectorPos = addScaled2(basePos, pA, pB, halfWidth);
      } else {
        // Setor contém >=1 aresta NÃO chanfrada compartilhada entre suas faces:
        // desloca ao longo da média das arestas internas não chanfradas do setor.
        const internalSteps = sectorOutgoingIndices.slice(0, -1);
        let sx = 0;
        let sy = 0;
        let sz = 0;
        for (const edgeIdx of internalSteps) {
          const other =
            soup.positions[halfEdgeDestination(mesh, outgoing[edgeIdx] ?? 0)] ?? basePos;
          const dir = unitDirection(basePos, other);
          sx += dir[0];
          sy += dir[1];
          sz += dir[2];
        }
        const len = Math.hypot(sx, sy, sz) || 1;
        sectorPos = [
          basePos[0] + (sx / len) * halfWidth,
          basePos[1] + (sy / len) * halfWidth,
          basePos[2] + (sz / len) * halfWidth,
        ];
      }

      const newVert = registerNewVertex(sectorPos);
      sectorVerts.push(newVert);
      for (const faceSlot of sectorFaces) {
        cornerReplacement.set(`${faceSlot}:${vertexSlot}`, [newVert]);
      }
    }

    if (cutCount >= 3) {
      const avgNormal = averageVertexNormal(soup, outgoing, mesh);
      const orderedCorner = orientPolygonOutward(
        [...sectorVerts].reverse(),
        nextPositions,
        avgNormal,
      );
      const cornerFaceId = createIdentifier();
      createdFaceIds.push(cornerFaceId);
      extraCornerFaces.push({
        faceIdentifier: cornerFaceId,
        vertexIndices: orderedCorner,
        cornerUv: orderedCorner.map(() => [0, 0] as const),
        cornerMaterial: orderedCorner.map(() => -1),
      });
    }
  }

  // Reconstroi faces existentes substituindo cada canto pelos seus vértices de setor.
  const nextFaces: PreservedFaceLoop[] = [];
  for (let faceSlot = 0; faceSlot < soup.faces.length; faceSlot += 1) {
    const face = soup.faces[faceSlot];
    if (face === undefined) {
      continue;
    }
    const newIndices: number[] = [];
    const newUvs: (readonly [number, number])[] = [];
    const newMaterials: number[] = [];
    for (let i = 0; i < face.vertexIndices.length; i += 1) {
      const vSlot = face.vertexIndices[i] ?? 0;
      const replacement = cornerReplacement.get(`${faceSlot}:${vSlot}`);
      const uv = face.cornerUv?.[i] ?? [0, 0];
      const mat = face.cornerMaterial?.[i] ?? -1;
      if (replacement === undefined) {
        newIndices.push(vSlot);
        newUvs.push(uv);
        newMaterials.push(mat);
      } else {
        for (const r of replacement) {
          if (newIndices.at(-1) !== r) {
            newIndices.push(r);
            newUvs.push(uv);
            newMaterials.push(mat);
          }
        }
      }
    }
    if (newIndices.length > 1 && newIndices[0] === newIndices.at(-1)) {
      newIndices.pop();
      newUvs.pop();
      newMaterials.pop();
    }
    nextFaces.push({
      faceIdentifier: face.faceIdentifier,
      vertexIndices: newIndices,
      cornerUv: newUvs,
      cornerMaterial: newMaterials,
    });
  }

  // Cria 1 quad de bevel por aresta selecionada.
  const remap: ElementRemapEntry[] = [];
  const bevelStripFaces: BevelStripFaceInfo[] = [];
  for (const edgeSlot of selectedEdgeSet) {
    const pair = findEdgeHalfEdges(mesh, edgeSlot);
    if (pair === null) {
      continue;
    }
    const [hLeft, hRight] = pair;
    const u = intAt(mesh.halfEdgeOrigin, hLeft);
    const v = intAt(mesh.halfEdgeOrigin, hRight);
    const fLeft = intAt(mesh.halfEdgeFace, hLeft);
    const fRight = intAt(mesh.halfEdgeFace, hRight);

    const uL = cornerReplacement.get(`${fLeft}:${u}`)?.at(-1);
    const vL = cornerReplacement.get(`${fLeft}:${v}`)?.[0];
    const vR = cornerReplacement.get(`${fRight}:${v}`)?.at(-1);
    const uR = cornerReplacement.get(`${fRight}:${u}`)?.[0];
    if (uL === undefined || vL === undefined || vR === undefined || uR === undefined) {
      continue;
    }

    const bevelFaceId = createIdentifier();
    createdFaceIds.push(bevelFaceId);
    const quadVerts = [uR, vR, vL, uL];
    const uvL = [mesh.cornerUv[hLeft * 2] ?? 0, mesh.cornerUv[hLeft * 2 + 1] ?? 0] as const;
    const uvR = [mesh.cornerUv[hRight * 2] ?? 0, mesh.cornerUv[hRight * 2 + 1] ?? 0] as const;
    nextFaces.push({
      faceIdentifier: bevelFaceId,
      vertexIndices: quadVerts,
      cornerUv: [uvR, uvR, uvL, uvL],
      cornerMaterial: [
        intAt(mesh.cornerMaterial, hRight),
        intAt(mesh.cornerMaterial, hRight),
        intAt(mesh.cornerMaterial, hLeft),
        intAt(mesh.cornerMaterial, hLeft),
      ],
    });

    const fLeftNormal = faceNewellNormal(soup, fLeft);
    const fRightNormal = faceNewellNormal(soup, fRight);
    const nx = fLeftNormal[0] + fRightNormal[0];
    const ny = fLeftNormal[1] + fRightNormal[1];
    const nz = fLeftNormal[2] + fRightNormal[2];
    const nLen = Math.hypot(nx, ny, nz) || 1;
    bevelStripFaces.push({
      faceIdentifier: bevelFaceId,
      uEndEdgeKey: [uL, uR],
      vEndEdgeKey: [vR, vL],
      arcNormal: [nx / nLen, ny / nLen, nz / nLen],
      bulge: 0,
    });

    remap.push({
      oldIdentifier: identifierAt(mesh.edgeIds, edgeSlot),
      newIdentifiers: [bevelFaceId],
    });
  }

  for (const extraFace of extraCornerFaces) {
    nextFaces.push(extraFace);
  }

  const assembled = assembleEditableMeshWithIdentifiers(
    { positions: nextPositions, vertexIds: nextVertexIds, faces: nextFaces },
    mesh,
    createIdentifier,
  );
  if (!assembled.success) {
    return assembled;
  }
  const deletedIdentifiers = collectRemovedIdentifiers(mesh, assembled.value.mesh);
  const deletedSet = new Set(deletedIdentifiers);
  for (const face of soup.faces) {
    if (!deletedSet.has(face.faceIdentifier)) {
      remap.push({ oldIdentifier: face.faceIdentifier, newIdentifiers: [face.faceIdentifier] });
    }
  }
  return editableMeshSuccess({
    editResult: {
      mesh: assembled.value.mesh,
      remap,
      createdVertexIdentifiers: createdVertexIds,
      createdEdgeIdentifiers: assembled.value.createdEdgeIdentifiers,
      createdFaceIdentifiers: createdFaceIds,
      createdHalfEdgeIdentifiers: assembled.value.createdHalfEdgeIdentifiers,
      deletedIdentifiers,
    },
    bevelStripFaces,
  });
}

function subdivideChamferSegments(
  base: MeshEditResult,
  stripFaces: readonly BevelStripFaceInfo[],
  segments: number,
  createIdentifier: CreateIdentifier,
): EditableMeshResult<MeshEditResult> {
  const soup = extractPreservedSoup(base.mesh);
  const nextPositions = [...soup.positions];
  const nextVertexIds = [...soup.vertexIds];
  const createdVertexIds = [...base.createdVertexIdentifiers];
  const createdFaceIds = [...base.createdFaceIdentifiers];

  // Mapa canônico "minV:maxV" -> lista ordenada de novos vertexSlots de a -> b (não inclui endpoints).
  const crossSubdivisions = new Map<string, readonly number[]>();
  const crossEdgeArc = new Map<
    string,
    { readonly normal: readonly [number, number, number]; readonly bulge: number }
  >();
  for (const info of stripFaces) {
    for (const pair of [info.uEndEdgeKey, info.vEndEdgeKey]) {
      const key = canonicalPairKey(pair[0], pair[1]);
      if (!crossEdgeArc.has(key)) {
        crossEdgeArc.set(key, { normal: info.arcNormal, bulge: info.bulge });
      }
    }
  }

  const ensureCrossVertices = (fromSlot: number, toSlot: number): readonly number[] => {
    const key = canonicalPairKey(fromSlot, toSlot);
    const existing = crossSubdivisions.get(key);
    const pFrom = nextPositions[fromSlot] ?? [0, 0, 0];
    const pTo = nextPositions[toSlot] ?? [0, 0, 0];
    const isForward = fromSlot < toSlot;
    if (existing !== undefined) {
      return isForward ? existing : [...existing].reverse();
    }
    const arc = crossEdgeArc.get(key);
    const lowSlot = isForward ? fromSlot : toSlot;
    const highSlot = isForward ? toSlot : fromSlot;
    const pLow = nextPositions[lowSlot] ?? pFrom;
    const pHigh = nextPositions[highSlot] ?? pTo;
    const inserted: number[] = [];
    for (let step = 1; step < segments; step += 1) {
      const t = step / segments;
      const offset = arc === undefined ? 0 : arc.bulge * Math.sin(Math.PI * t);
      const pos: readonly [number, number, number] = [
        pLow[0] + (pHigh[0] - pLow[0]) * t + (arc?.normal[0] ?? 0) * offset,
        pLow[1] + (pHigh[1] - pLow[1]) * t + (arc?.normal[1] ?? 0) * offset,
        pLow[2] + (pHigh[2] - pLow[2]) * t + (arc?.normal[2] ?? 0) * offset,
      ];
      const vSlot = nextPositions.length;
      const vId = createIdentifier();
      createdVertexIds.push(vId);
      nextPositions.push(pos);
      nextVertexIds.push(vId);
      inserted.push(vSlot);
    }
    crossSubdivisions.set(key, inserted);
    return isForward ? inserted : [...inserted].reverse();
  };

  const stripSet = new Set(stripFaces.map((f) => f.faceIdentifier));
  const nextFaces: PreservedFaceLoop[] = [];
  const stripRemap = new Map<string, readonly string[]>();

  for (const face of soup.faces) {
    if (stripSet.has(face.faceIdentifier) && face.vertexIndices.length === 4) {
      // Quad [uR, vR, vL, uL]: lado A transversal é uL->uR (edge 3) e lado B é vR->vL (edge 1).
      const [uR, vR, vL, uL] = face.vertexIndices;
      if (uR === undefined || vR === undefined || vL === undefined || uL === undefined) {
        continue;
      }
      const uMids = ensureCrossVertices(uR, uL);
      const vMids = ensureCrossVertices(vR, vL);
      const uChain = [uR, ...uMids, uL];
      const vChain = [vR, ...vMids, vL];
      const generated: string[] = [];
      for (let i = 0; i < segments; i += 1) {
        const subId = i === 0 ? face.faceIdentifier : createIdentifier();
        if (i > 0) {
          createdFaceIds.push(subId);
        }
        generated.push(subId);
        const a0 = uChain[i] ?? uR;
        const a1 = vChain[i] ?? vR;
        const b1 = vChain[i + 1] ?? vL;
        const b0 = uChain[i + 1] ?? uL;
        nextFaces.push({
          faceIdentifier: subId,
          vertexIndices: [a0, a1, b1, b0],
          cornerUv: face.cornerUv ?? [
            [0, 0],
            [0, 0],
            [0, 0],
            [0, 0],
          ],
          cornerMaterial: face.cornerMaterial ?? [-1, -1, -1, -1],
        });
      }
      stripRemap.set(face.faceIdentifier, generated);
      continue;
    }

    // Face vizinha que compartilha alguma aresta transversal recebe os vértices intermediários sem T-junction.
    const nextLoop: number[] = [];
    const nextUv: (readonly [number, number])[] = [];
    const nextMat: number[] = [];
    for (let i = 0; i < face.vertexIndices.length; i += 1) {
      const a = face.vertexIndices[i] ?? 0;
      const b = face.vertexIndices[(i + 1) % face.vertexIndices.length] ?? 0;
      nextLoop.push(a);
      nextUv.push(face.cornerUv?.[i] ?? [0, 0]);
      nextMat.push(face.cornerMaterial?.[i] ?? -1);
      const key = canonicalPairKey(a, b);
      if (crossEdgeArc.has(key)) {
        const mids = ensureCrossVertices(a, b);
        for (const mid of mids) {
          nextLoop.push(mid);
          nextUv.push(face.cornerUv?.[i] ?? [0, 0]);
          nextMat.push(face.cornerMaterial?.[i] ?? -1);
        }
      }
    }
    nextFaces.push({
      faceIdentifier: face.faceIdentifier,
      vertexIndices: nextLoop,
      cornerUv: nextUv,
      cornerMaterial: nextMat,
    });
  }

  const assembled = assembleEditableMeshWithIdentifiers(
    { positions: nextPositions, vertexIds: nextVertexIds, faces: nextFaces },
    base.mesh,
    createIdentifier,
  );
  if (!assembled.success) {
    return assembled;
  }

  const expandedRemap = base.remap.map((entry) => ({
    oldIdentifier: entry.oldIdentifier,
    newIdentifiers: entry.newIdentifiers.flatMap((id) => stripRemap.get(id) ?? [id]),
  }));

  return editableMeshSuccess({
    mesh: assembled.value.mesh,
    remap: expandedRemap,
    createdVertexIdentifiers: createdVertexIds,
    createdEdgeIdentifiers: assembled.value.createdEdgeIdentifiers,
    createdFaceIdentifiers: createdFaceIds,
    createdHalfEdgeIdentifiers: assembled.value.createdHalfEdgeIdentifiers,
    deletedIdentifiers: [
      ...base.deletedIdentifiers,
      ...collectRemovedIdentifiers(base.mesh, assembled.value.mesh),
    ],
  });
}

function canonicalPairKey(a: number, b: number): string {
  return a < b ? `${a}:${b}` : `${b}:${a}`;
}

function distanceBetween(
  a: readonly [number, number, number],
  b: readonly [number, number, number],
): number {
  return Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
}

function unitDirection(
  from: readonly [number, number, number],
  to: readonly [number, number, number],
): readonly [number, number, number] {
  const dx = to[0] - from[0];
  const dy = to[1] - from[1];
  const dz = to[2] - from[2];
  const len = Math.hypot(dx, dy, dz) || 1;
  return [dx / len, dy / len, dz / len];
}

function shiftToward(
  origin: readonly [number, number, number],
  target: readonly [number, number, number],
  distance: number,
): readonly [number, number, number] {
  const dir = unitDirection(origin, target);
  return [
    origin[0] + dir[0] * distance,
    origin[1] + dir[1] * distance,
    origin[2] + dir[2] * distance,
  ];
}

function addScaled2(
  origin: readonly [number, number, number],
  targetA: readonly [number, number, number],
  targetB: readonly [number, number, number],
  distance: number,
): readonly [number, number, number] {
  const dA = unitDirection(origin, targetA);
  const dB = unitDirection(origin, targetB);
  return [
    origin[0] + (dA[0] + dB[0]) * distance,
    origin[1] + (dA[1] + dB[1]) * distance,
    origin[2] + (dA[2] + dB[2]) * distance,
  ];
}

function faceNewellNormal(
  soup: ReturnType<typeof extractPreservedSoup>,
  faceSlot: number,
): readonly [number, number, number] {
  const face = soup.faces[faceSlot];
  if (face === undefined) {
    return [0, 1, 0];
  }
  let nx = 0;
  let ny = 0;
  let nz = 0;
  const count = face.vertexIndices.length;
  for (let i = 0; i < count; i += 1) {
    const a = soup.positions[face.vertexIndices[i] ?? 0] ?? [0, 0, 0];
    const b = soup.positions[face.vertexIndices[(i + 1) % count] ?? 0] ?? [0, 0, 0];
    nx += (a[1] - b[1]) * (a[2] + b[2]);
    ny += (a[2] - b[2]) * (a[0] + b[0]);
    nz += (a[0] - b[0]) * (a[1] + b[1]);
  }
  const len = Math.hypot(nx, ny, nz) || 1;
  return [nx / len, ny / len, nz / len];
}

function averageVertexNormal(
  soup: ReturnType<typeof extractPreservedSoup>,
  outgoing: readonly number[],
  mesh: EditableMesh,
): readonly [number, number, number] {
  let sx = 0;
  let sy = 0;
  let sz = 0;
  for (const h of outgoing) {
    const n = faceNewellNormal(soup, intAt(mesh.halfEdgeFace, h));
    sx += n[0];
    sy += n[1];
    sz += n[2];
  }
  const len = Math.hypot(sx, sy, sz) || 1;
  return [sx / len, sy / len, sz / len];
}

function orientPolygonOutward(
  indices: readonly number[],
  positions: readonly (readonly [number, number, number])[],
  referenceNormal: readonly [number, number, number],
): readonly number[] {
  let nx = 0;
  let ny = 0;
  let nz = 0;
  for (let i = 0; i < indices.length; i += 1) {
    const a = positions[indices[i] ?? 0] ?? [0, 0, 0];
    const b = positions[indices[(i + 1) % indices.length] ?? 0] ?? [0, 0, 0];
    nx += (a[1] - b[1]) * (a[2] + b[2]);
    ny += (a[2] - b[2]) * (a[0] + b[0]);
    nz += (a[0] - b[0]) * (a[1] + b[1]);
  }
  const dot = nx * referenceNormal[0] + ny * referenceNormal[1] + nz * referenceNormal[2];
  return dot >= 0 ? indices : [...indices].reverse();
}
