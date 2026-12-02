/**
 * The published package has no "exports" map: native Node ESM (and vitest
 * externalization) resolves "main" (UMD) as an ES module and gets zero named
 * exports. The spike therefore imports the ESM bundle by explicit subpath.
 * This declaration re-exports the package's own shipped types for that path.
 */
declare module "three-mesh-halfedge/build/index.esm.js" {
  export { HalfedgeDS, Face, Vertex, Halfedge } from "three-mesh-halfedge";
}
