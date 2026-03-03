(function(){
  function pad(n){ return String(n).padStart(2,"0"); }
  function escapeHtml(str){
    return (str||"").replace(/[&<>\"']/g, m => (
      {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#039;"}[m]
    ));
  }

  function render(){
    try{
      const state = window.__STATE__ || {};
      const teamsByBuilding = state.teamsByBuilding || {};
      let buildings = (state.buildings||[]).filter(b=>b.active!==false);
      buildings = buildings.slice().sort((a,b)=>((teamsByBuilding[b.id]||[]).length - (teamsByBuilding[a.id]||[]).length));
      const workersById = new Map((state.workers||[]).map(w=>[w.id,w.name]));

      const d = new Date();
      const ds = `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;
      const dateLine = document.getElementById("dateLine");
      if(dateLine) dateLine.textContent = ds;

      const content = document.getElementById("content");
      content.innerHTML = "";

      for(const b of buildings){
        const box = document.createElement("div");
        box.className="building";
        const bname = (b.name||b.id||"BUDOWA").toString();
        box.innerHTML = `<div class="bTitle">${escapeHtml(bname)}</div>`;

        const teams = (teamsByBuilding[b.id]||[]).slice().sort((x,y)=>(x.order||0)-(y.order||0));
        if(teams.length===0){
          const emp=document.createElement("div"); emp.className="team";
          emp.innerHTML = `<div class="small"><i>— brak zespołów —</i></div>`;
          box.appendChild(emp);
        }else{
          for(const t of teams){
            const team = document.createElement("div");
            team.className="team";
            const members = (t.members||[]).map(id=>workersById.get(id)||id).join(", ");
            const tasks = (t.tasks||[]).map(x=>x.text||"").filter(Boolean).join(" | ");
            team.innerHTML = `
              <div class="tTitle">ZESPÓŁ ${escapeHtml(t.name||"")}</div>
              <div class="small"><b>Ludzie:</b> ${escapeHtml(members||"-")}</div>
              <div class="small"><b>Zadania:</b> ${escapeHtml(tasks||"-")}</div>
            `;
            box.appendChild(team);
          }
        }
        content.appendChild(box);
      }

      // After layout, scale to fit one page viewport (A3 landscape)
      requestAnimationFrame(()=>{
        const inner = document.getElementById("pageInner");
        if(!inner){ window.__OVERVIEW_READY__=true; return; }

        inner.style.transform = "scale(1)";
        const w = inner.scrollWidth;
        const h = inner.scrollHeight;
        const vw = window.innerWidth;
        const vh = window.innerHeight;

        let s = Math.min(1, vw / w, vh / h);
        s = Math.max(0.35, s);
        inner.style.transform = `scale(${s})`;

        requestAnimationFrame(()=>{ window.__OVERVIEW_READY__ = true; });
      });
    }catch(err){
      const content = document.getElementById("content");
      if(content) content.innerHTML = `<div style="color:#b00;font-weight:900">Błąd renderu raportu: ${escapeHtml(String(err))}</div>`;
      window.__OVERVIEW_READY__ = true;
    }
  }

  // Render once state is injected
  (function waitForState(){
    if(window.__STATE__){ render(); return; }
    setTimeout(waitForState, 30);
  })();
})();