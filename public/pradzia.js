// The one window: four parts, each a page of its own that stays as it was
// left while another one is looked at.
(() => {
  // A page inside this window that links to „/“ means the chat.
  if (window.top !== window) return location.replace("/index.html");

  const buttons = [...document.querySelectorAll("[data-tab]")];
  const views = document.getElementById("views");
  const status = document.getElementById("status");
  const warning = document.getElementById("warning");
  const frames = new Map();

  function show(name) {
    const button = buttons.find((b) => b.dataset.tab === name) ?? buttons[0];
    if (!frames.has(button)) {
      const frame = document.createElement("iframe");
      frame.src = button.dataset.src;
      frame.title = button.textContent;
      views.append(frame);
      frames.set(button, frame);
    }
    for (const [other, frame] of frames) frame.hidden = other !== button;
    for (const other of buttons) other.setAttribute("aria-selected", String(other === button));
    if (location.hash !== `#${button.dataset.tab}`) history.replaceState(null, "", `#${button.dataset.tab}`);
  }

  async function model() {
    try {
      const config = await (await fetch("/api/config")).json();
      const local = config.local;
      if (!local) return;
      status.textContent = local.model ? `Modelis šiame kompiuteryje: ${local.model}` : "Modelis neparuoštas";
      warning.hidden = Boolean(local.model);
      warning.textContent = !local.reachable
        ? "Programa „Ollama“ nepaleista, todėl pokalbis ir „Kurti“ neveikia. Skaičiuotuvas veikia. Paleiskite „Ollama“ arba uždarykite juodą langą ir iš naujo paleiskite PALEISTI.bat."
        : `Modelis „${local.wanted}“ dar neatsisiųstas. Uždarykite juodą langą ir iš naujo paleiskite PALEISTI.bat.`;
    } catch {
      status.textContent = "Nėra ryšio su programa. Ar juodas langas dar atidarytas?";
    }
  }

  for (const button of buttons) button.addEventListener("click", () => show(button.dataset.tab));
  window.addEventListener("hashchange", () => show(location.hash.slice(1)));
  show(location.hash.slice(1));
  model();
  setInterval(model, 8000);
})();
