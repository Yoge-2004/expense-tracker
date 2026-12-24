/**
 * @module spatial/auth-scene
 * @description Clean Architectural Backdrop for Auth Pages Replaces heavy wireframe/torus-knot WebGL noise with calm CSS atmosphere.
 * @exports mountAuthSpatialScene
 */
export function mountAuthSpatialScene() {
  const canvas = document.getElementById("spatialCanvas");
  if (canvas) {
    canvas.style.display = "none";
  }
  return null;
}
