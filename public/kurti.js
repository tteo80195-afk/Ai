// „Kurti“: ask the model for a page or program, look at it, ask for changes.
(() => {
  const preview = $("preview");
  let name = null; // the creation being looked at, or none
  let running = null; // AbortController while the model writes
  let problems = [];

  const say = (text, bad = false) => {
    $("state").textContent = text;
    $("state").classList.toggle("bad", bad);
  };

  function showProblems() {
    $("problems").hidden = !problems.length || !name;
    $("errors").replaceChildren(
      ...problems.map((problem) => {
        const item = document.createElement("li");
        item.textContent = problem.text;
        return item;
      }),
    );
  }

  // The frame's page speaks only through messages, and they are only text.
  window.addEventListener("message", (event) => {
    if (event.source !== preview.contentWindow) return;
    const { trijule: kind, message } = event.data ?? {};
    if (!["error", "blocked", "missing"].includes(kind) || typeof message !== "string") return;
    const text = kind === "blocked" ? `Programa bandė pasiekti internetą arba svetimą failą (${message}). Peržiūroje tai uždrausta.` : kind === "missing" ? `Trūksta failo „${message}“.` : message;
    if (problems.length >= 6 || problems.some((p) => p.text === text)) return;
    problems.push({ text, raw: message, kind });
    showProblems();
  });

  // The frame's page may only be one of ours; if it tries to go elsewhere,
  // this page's own policy stops it and says so here.
  document.addEventListener("securitypolicyviolation", (event) => {
    const text = "Programa bandė išeiti iš peržiūros (atidaryti svetimą puslapį). Tai uždrausta.";
    if (!/frame-src|default-src|child-src/.test(event.effectiveDirective) || problems.some((p) => p.text === text)) return;
    problems.push({ text, raw: event.blockedURI, kind: "blocked" });
    showProblems();
  });

  function choose(creation) {
    name = creation?.name ?? null;
    problems = [];
    showProblems();
    $("title").textContent = name ?? "Naujas kūrinys";
    $("make").textContent = name ? "Pataisyti" : "Sukurti";
    $("label").textContent = name ? "Ką pakeisti? Pvz.: „padaryk mygtukus didesnius“." : "Parašykite, ko norite. Pvz.: „skaičiuoklė, kuri padalija sąskaitą keliems žmonėms“.";
    $("new").hidden = !name;
    $("tools").hidden = !name;
    $("undo").disabled = !creation?.canUndo;
    $("history").hidden = !creation?.requests.length;
    $("requests").replaceChildren(
      ...(creation?.requests ?? []).map((request) => {
        const item = document.createElement("li");
        item.textContent = request;
        return item;
      }),
    );
    $("empty").hidden = Boolean(name);
    preview.hidden = !name;
    // A fresh address each time, so that the changed page is loaded.
    preview.src = creation ? `${creation.preview}?v=${Date.now()}` : "about:blank";
    for (const button of $("projects").querySelectorAll("button")) button.setAttribute("aria-current", String(button.dataset.name === name));
  }

  async function open(wanted) {
    try {
      choose(await api(`/api/kurti/${wanted}`));
      say("");
    } catch (err) {
      say(err.message, true);
    }
  }

  async function refresh() {
    const { projects } = await api("/api/kurti");
    $("mine").hidden = !projects.length;
    $("projects").replaceChildren(
      ...projects.map((project) => {
        const item = document.createElement("li");
        const button = document.createElement("button");
        button.type = "button";
        button.textContent = project.name;
        button.dataset.name = project.name;
        button.setAttribute("aria-current", String(project.name === name));
        button.addEventListener("click", () => running || open(project.name));
        item.append(button);
        return item;
      }),
    );
  }

  function working(on) {
    for (const id of ["make", "new", "undo", "folder", "fix"]) $(id).disabled = on;
    $("stop").hidden = !on;
    $("request").readOnly = on;
    $("tail").hidden = !on;
    $("tail").textContent = "";
  }

  async function make(request) {
    if (!request.trim()) return say("Parašykite, ko norite.", true);
    running = new AbortController();
    working(true);
    const started = Date.now();
    let chars = 0;
    let note = "Modelis skaito prašymą…";
    const tick = () => say(`${note} (${Math.round((Date.now() - started) / 1000)} s)`);
    tick();
    const clock = setInterval(tick, 1000);
    let done = null;
    let failed = null;
    try {
      await stream("/api/kurti", { name, request }, (event, data) => {
        if (event === "progress" && data.retry) note = `Pirmas bandymas netiko (${data.retry}), bandoma dar kartą…`;
        else if (event === "progress") {
          chars = data.chars;
          note = `Modelis rašo… ${chars} ženklų`;
          $("tail").textContent = data.tail;
        } else if (event === "done") done = data.name;
        else if (event === "failed") failed = data.message;
        tick();
      }, running.signal);
      if (!done && !failed) failed = "ryšys nutrūko, atsakymas nebaigtas";
    } catch (err) {
      failed = running.signal.aborted ? "sustabdyta" : err.message;
    }
    clearInterval(clock);
    running = null;
    working(false);
    await refresh().catch(() => {});
    if (done) {
      $("request").value = "";
      await open(done);
      say(`Padaryta per ${Math.round((Date.now() - started) / 1000)} s. Išbandykite dešinėje.`);
    } else {
      if (name) await open(name);
      say(`Neišsaugota: ${failed}. ${name ? "Kūrinys liko toks, koks buvo." : "Pabandykite parašyti trumpiau ar paprasčiau."}`, true);
    }
  }

  $("make").addEventListener("click", () => make($("request").value));
  $("stop").addEventListener("click", () => running?.abort());
  $("new").addEventListener("click", () => (choose(null), say(""), $("request").focus()));
  $("fix").addEventListener("click", () => {
    const lines = problems.map((p) => (p.kind === "blocked" ? `- Nenaudok interneto: programa bandė pasiekti ${p.raw}` : p.kind === "missing" ? `- Trūksta failo ${p.raw}` : `- ${p.raw}`));
    make(`Pataisyk klaidą programoje. Naršyklė praneša:\n${lines.join("\n")}`.slice(0, 2000));
  });
  $("undo").addEventListener("click", async () => {
    $("undo").disabled = true;
    try {
      choose(await api(`/api/kurti/${name}/atsaukti`, {}));
      say("Grąžinta ankstesnė versija.");
    } catch (err) {
      say(err.message, true);
      $("undo").disabled = false;
    }
  });
  $("folder").addEventListener("click", async () => {
    try {
      await api(`/api/kurti/${name}/aplankas`, {});
      say("Aplankas atidarytas (jei nematote, pažiūrėkite užduočių juostoje).");
    } catch (err) {
      say(err.message, true);
    }
  });

  refresh().catch((err) => say(err.message, true));
})();
