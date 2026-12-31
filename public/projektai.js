// „Mano projektai“: the list, one button, and the last report.
(() => {
  const WORDS = { ok: "VEIKIA", broken: "SUGEDO ČIA", unknown: "NEPAVYKO PATIKRINTI" };
  let shownAt; // the report on screen
  let timer;

  const say = (text, bad = false) => {
    $("state").textContent = text;
    $("state").classList.toggle("bad", bad);
  };

  function show(state) {
    // A verdict belongs to one line of the list: the project and its branch.
    const line = (repo, branch) => `${repo} ${branch ?? ""}`;
    const verdicts = new Map((state.last?.projects ?? []).map((p) => [line(p.repo, p.wanted), p]));
    $("projects").replaceChildren(
      ...state.projects.map(({ repo, branch }) => {
        const item = document.createElement("li");
        item.textContent = branch ? `${repo} (${branch})` : repo;
        const verdict = verdicts.get(line(repo, branch));
        if (verdict) {
          const mark = document.createElement("strong");
          mark.className = `mark ${verdict.verdict}`;
          mark.textContent = ` ${WORDS[verdict.verdict]}${verdict.offline ? " (sena kopija)" : ""}`;
          item.append(mark);
        }
        return item;
      }),
    );
    $("bad").hidden = !state.badLines.length;
    $("bad").textContent = `Šių sąrašo eilučių nesupratau: ${state.badLines.join(", ")}`;
    $("check").disabled = state.running;
    $("stop").hidden = !state.running;
    if (state.running) say(state.line);
    else if (state.error) say(state.error, true);
    else say(state.last ? `Paskutinį kartą tikrinta ${new Date(state.last.at).toLocaleString("lt-LT")}.` : "Dar netikrinta.");
    $("evening").textContent = !state.schedule.supported
      ? "Galima tik Windows kompiuteryje."
      : state.schedule.on
        ? "Įjungta: kasdien 20:00, jei kompiuteris įjungtas ir jūs prisijungęs."
        : "Išjungta.";
    $("on").disabled = !state.schedule.supported || state.schedule.on;
    $("off").disabled = !state.schedule.supported || !state.schedule.on;
    const at = state.last?.at ?? "none";
    if (at !== shownAt) {
      shownAt = at;
      $("report").src = `/ataskaita?t=${encodeURIComponent(at)}`;
    }
  }

  async function act(action, body) {
    clearTimeout(timer);
    try {
      const state = await api(action ? `/api/projektai/${action}` : "/api/projektai", body);
      show(state);
      timer = setTimeout(() => act(), state.running ? 1500 : 30000);
    } catch (err) {
      say(err.message, true);
      timer = setTimeout(() => act(), 10000);
    }
  }

  $("check").addEventListener("click", () => act("tikrinti", {}));
  $("stop").addEventListener("click", () => act("stabdyti", {}));
  $("edit").addEventListener("click", () => act("sarasas", {}));
  $("on").addEventListener("click", () => act("vakare", { on: true }));
  $("off").addEventListener("click", () => act("vakare", { on: false }));
  act();
})();
