# Contratos de rig e animação (v0.8+)

Planejamento de fronteiras; não congelar solver/algoritmo antes de fixtures e medição. Headless evaluation usa os mesmos dados; Three Skeleton/AnimationMixer são adapters de preview.

## Dados autorais
Skeleton {identifier,name,rootBoneIdentifier,bones,revision}; Bone {identifier,parentIdentifier|null,name,restLocalTransform,role?,locked}; rooted acyclic tree, parent existe, IDs únicos. BindPose {skeletonIdentifier,geometryIdentifier,inverseBindMatrices,bindTransform,sourceGeometryRevision}; Skin {identifier,objectIdentifier,skeletonIdentifier,vertexInfluences,revision,status}; cada influence bone ID e peso finito >=0, soma ~1 (tolerância explícita), max influences inicial 4 para interoperabilidade GLB, zero influence reportado; normalização comando explícito, não reparo silencioso. Skin indices GPU derivados de IDs; topology remap/rebind ou NeedsReview. Base mesh/rest pose nunca modificada por pose preview. SSG Part/Joint/Connection IDs semânticos independentes de malha, opcional; rig templates humanoid/quadruped/bird/fish/serpent/multileg/mechanical/custom, não impor proporção humana. Manual/Off preserva rig; Assisted sugere landmarks/joints e binding preview com correções; Live opt-in somente após incremental graph. Disable auto updates ≠ disable deformation ≠ remove rig.

## Animação
Clip {identifier,name,durationSeconds,tracks,loopPreference,revision}; Track {identifier,target:{kind object/bone/morph,identifier},property translation/rotation/scale/weight,interpolation step/linear/cubic,keyframes}; Keyframe {identifier,timeSeconds,value,tangents?}; time finite >=0 <= duration, ordenado, duplicate time policy explícita (replace somente ação intencional), tipo e dimensão compatíveis. Quaternion unitário, slerp shortest path; step segura último key; linear translation/scale, cubic somente com tangentes especificadas e testadas. Evaluation at time retorna pose não mutante; playback session playhead/loop/play/pause, não Undo; keyframe add/move/delete e clip edit são commands. FPS display não altera segundos, export sample rate separado. Hierarquia parentWorld × local, bind matrices conforme glTF, não duplicar algoritmo em UI; rigid transform primeiro. Root motion explícito (in-place/translation), loop validator compara endpoints/velocities, warnings para descontinuidades.

## Operações e feedback
| Operação | Pré-condição e contrato |
|---|---|
| skeleton.create/createBone/reparentBone | tree acíclica, rest transform válido, IDs preservados |
| skeleton.bind | snapshot geometry + rig, proposal weights, validate, atomic apply |
| skeleton.setWeight/normalizeWeights | valid vertex/bone, bounds, lock; heatmap e Undo |
| rig.suggest/apply | landmarks e joints ghost, quality, pose test, confirmação |
| animation.createClip/addKeyframe | target válido, time/value, interpolation compatível |
| animation.moveKeyframe/deleteKeyframe | stable ID, explicit duplicate time policy |
| animation.evaluatePose | query, clip/time/representation, no mutation |
| animation.applyMotion/bakeMotion | compatible rig, parameter recipe, explicit baked clip |
| rig.remove/deformation/autoUpdate | três ações distintas, avisar dependentes |
Nomes definitivos sincronizados com command-catalog.md antes de implementação; aliases não devem proliferar. Motion recipe seed, speed, energy, stride, stepped, rootMotion; live ou bake. IK CCD/FABRIK após baseline FK, joint constraints, no silent anatomical assumptions. Foot sliding por deslocamento durante contact interval, clipping via BVH/approximate, weight map legend, rest/pose ghost, onion skin, motion trails, reference timeline. Limites de diagnóstico e não garantia de cloth simulation. Testar rigid door pivot, chain 2 bones, weights sum, invalid cycle, rest untouched, interpolation, loop, hierarchy, GLB roundtrip e CharsCraft rig preservado.
