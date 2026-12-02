import { mount } from "svelte";
import ApplicationShell from "../interface/application-shell.svelte";

const mountPoint = document.querySelector<HTMLDivElement>("#app");
if (mountPoint === null) {
  throw new Error('Elemento de montagem "#app" não encontrado em index.html.');
}

mount(ApplicationShell, { target: mountPoint });
