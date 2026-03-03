(function(){
  // Wait until state is injected (executeJavaScript happens after load)
  function whenReady(cb){
    const start = Date.now();
    const tick = () => {
      if (window.__STATE__ && window.__PRINT_CTX__) return cb();
      if (Date.now() - start > 2000) return cb(); // fallback
      setTimeout(tick, 25);
    };
    tick();
  }

  whenReady(() => {
    const ctx = window.__PRINT_CTX__ || {};
    const state = window.__STATE__ || {};
    const bId = ctx.buildingId;
    const bName = ctx.buildingName || bId || "BUDOWA";

    const teams = (state.teamsByBuilding && state.teamsByBuilding[bId]) ? state.teamsByBuilding[bId].slice() : [];
    teams.sort((a,b)=> (a.order||0)-(b.order||0));

    const workersById = new Map((state.workers||[]).map(w => [w.id, w.name]));

    const header = document.getElementById("header");
    const d = new Date();
    const pad=(n)=>String(n).padStart(2,"0");
    const ds = `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;
    header.innerHTML = `
      <div class="h1">BUDOWA: ${escapeHtml(bName)} — ${ds}</div>
    `;

    const grid = document.getElementById("grid");
    grid.innerHTML = "";

    for (const team of teams) {
      const card = document.createElement("div");
      card.className = "card";

      const members = (team.members||[]).map(id => workersById.get(id) || id).join(", ");
      const tasks = (team.tasks||[]).map(t => t.text).filter(Boolean);

      card.innerHTML = `
        <div class="teamRow">
          <div class="teamTitle">ZESPÓŁ ${escapeHtml(team.name || "")}</div>
        </div>
        <div class="members"><b>Skład:</b> ${escapeHtml(members || "-")}</div>
        <div class="tasks"></div>
      `;

      const tasksWrap = card.querySelector(".tasks");
      const shown = tasks;
      for (const t of shown) {
        const row = document.createElement("div");
        row.className = "taskRow";
        row.innerHTML = `
          <div class="taskText">${escapeHtml(t)}</div>
          <div class="statusDots"></div>
        `;
        tasksWrap.appendChild(row);
      }

      grid.appendChild(card);
    }

    fitToSinglePage();
  });

  function fitToSinglePage(){
    // Use CSS zoom so layout/pagination respects scaling in printToPDF
    const page = document.getElementById("page");
    page.style.zoom = "1";
    const targetH = 640; // agresywnie: zawsze 1 strona
    const targetW = 980;  // landscape
    const h = document.body.scrollHeight;
    const w = document.body.scrollWidth;
    let s = Math.min(1, targetH / h, targetW / w);
    // extra safety margin
    s = Math.max(0.55, s - 0.02);
    page.style.zoom = String(s);
  }

  function escapeHtml(str){
    return (str||"").replace(/[&<>"']/g, m => (
      {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#039;"}[m]
    ));
  }
})();