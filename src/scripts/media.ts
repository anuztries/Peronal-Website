/**
 * Loads the 3D viewer (<model-viewer>, ~1 MB with three.js) only on pages
 * that actually contain a model, and only once per visit.
 */
import { onPage } from "./lifecycle";

let loading: Promise<unknown> | null = null;

onPage(() => {
  if (!document.querySelector("model-viewer")) return;
  loading ??= import("@google/model-viewer");
});
