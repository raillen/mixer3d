import type { ViewState } from "../../editor/sessions/editor-session.ts";
import type { JsonObject } from "../commands/command-descriptor.ts";

export function projectView(view: ViewState): JsonObject {
  return {
    camera: {
      position: [...view.camera.position],
      target: [...view.camera.target],
      projection: view.camera.projection,
    },
    shading: view.shading,
    tool: view.tool,
  };
}
