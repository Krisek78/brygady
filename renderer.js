const $ = (sel) => document.querySelector(sel);
const el = (tag, cls) => { const e = document.createElement(tag); if (cls) e.className = cls; return e; };

let state = null;
let currentBuildingId = null;
let editingWorkerId = null;
let editingTaskId = null;
let currentView = 'plan';
let zoom = 1.0;


window.addEventListener("error", (e) => { try { toast("BŁĄD: " + (e.message || "nieznany")); } catch {} });


function computeHealth(){
  const issues = [];
  const teams = (state.teamsByBuilding[currentBuildingId]||[]);
  for(const t of teams){
    const members = (t.members||[]).length;
    const tasks = (t.tasks||[]).length;
    if(tasks>0 && members===0) issues.push({ level:"warn", text:`ZESPÓŁ ${t.name}: ma zadania, ale brak ludzi.` });
    if(members>0 && tasks===0) issues.push({ level:"warn", text:`ZESPÓŁ ${t.name}: ma ludzi, ale brak zadań.` });
    if(members===0 && tasks===0) issues.push({ level:"info", text:`ZESPÓŁ ${t.name}: pusty (ludzie i zadania).` });
  }
  const ok = issues.filter(i=>i.level==="warn").length===0 && teams.length>0;
  return { ok, issues, teamsCount: teams.length };
}

function renderHealthIcon(){
  const { ok, issues, teamsCount } = computeHealth();
  const icon = $("#healthIcon");
  if(!icon) return;
  if(teamsCount===0){ icon.textContent="ℹ️"; return; }
  icon.textContent = ok ? "✅" : "⚠️";
}

function openHealthModal(){
  const modal = $("#healthModal");
  const body = $("#healthBody");
  const { ok, issues, teamsCount } = computeHealth();
  body.innerHTML = "";
  if(teamsCount===0){
    body.innerHTML = `<div class="healthItem"><b>Brak zespołów</b><div class="meta">Dodaj zespół, żeby rozpocząć plan.</div></div>`;
  } else if(ok){
    body.innerHTML = `<div class="healthItem"><b>OK</b><div class="meta">Wszystkie zespoły mają ludzi i zadania.</div></div>`;
  } else {
    for(const it of issues){
      const div = document.createElement("div");
      div.className="healthItem";
      div.innerHTML = `<b>${it.level==="warn" ? "Uwaga" : "Info"}</b><div class="meta" style="margin-top:6px">${it.text}</div>`;
      body.appendChild(div);
    }
  }
  modal.hidden = false;
}

function toast(msg){ const t=$("#toast"); t.textContent=msg; t.hidden=false; setTimeout(()=>t.hidden=true,2400); }
function uid(prefix){ return prefix + Math.random().toString(36).slice(2,9).toUpperCase(); }

function getTasksPoolForCurrentBuilding(){
  state.tasksPoolByBuilding ||= {};
  if(!currentBuildingId){
    const first = state.buildings.find(b=>b.active!==false);
    currentBuildingId = first?.id || null;
  }
  state.tasksPoolByBuilding[currentBuildingId] ||= [];
  return state.tasksPoolByBuilding[currentBuildingId];
}

function normalizeState(st){
  st.buildings ||= [];
  st.workers ||= [];
  st.teamsByBuilding ||= {};

  // Zadania są per-budowa (nie globalnie)
  st.tasksPoolByBuilding ||= {};

  // Migracja ze starego modelu (tasksPool globalne)
  if (Array.isArray(st.tasksPool) && st.tasksPool.length) {
    const firstB = st.buildings.find(b => b.active !== false)?.id || st.buildings[0]?.id;
    if (firstB) {
      st.tasksPoolByBuilding[firstB] = (st.tasksPoolByBuilding[firstB] || []).concat(st.tasksPool);
    }
    delete st.tasksPool;
  } else {
    delete st.tasksPool; // porządek
  }

  for (const b of st.buildings){
    if (!st.teamsByBuilding[b.id]) st.teamsByBuilding[b.id] = [];
    if (!st.tasksPoolByBuilding[b.id]) st.tasksPoolByBuilding[b.id] = [];
  }
  return st;
}
function allTeams(){
  const out=[];
  for (const bid of Object.keys(state.teamsByBuilding||{})){
    for (const t of (state.teamsByBuilding[bid]||[])) out.push({bid, team:t});
  }
  return out;
}
function findWorker(id){ return state.workers.find(w=>w.id===id); }

function assignedWorkerIds(){
  const set=new Set();
  for (const {team} of allTeams()) (team.members||[]).forEach(pid=>set.add(pid));
  return set;
}

/* Worker modal */
function openWorkerModal(worker){
  $("#workerModal").hidden=false;
  $("#workerModalTitle").textContent = worker ? "Edytuj pracownika" : "Dodaj pracownika";
  $("#wmName").value = worker?.name || "";
  editingWorkerId = worker?.id || null;
  $("#wmName").focus();
}
function closeWorkerModal(){ $("#workerModal").hidden=true; editingWorkerId=null; }
function saveWorkerFromModal(){
  const name=($("#wmName").value||"").trim();
  if(!name){ alert("Imię i nazwisko jest wymagane."); return false; }
  if(editingWorkerId){
    const w=state.workers.find(x=>x.id===editingWorkerId);
    if(w) w.name=name;
  } else {
    state.workers.push({id:uid("P"), name, active:true});
  }
  closeWorkerModal();
  return true;
}

/* Task modal */
function openTaskModal(task){
  $("#taskModal").hidden=false;
  $("#taskModalTitle").textContent = task ? "Edytuj zadanie" : "Dodaj zadanie";
  $("#tmText").value = task?.text || "";
  editingTaskId = task?.id || null;
  $("#tmText").focus();
}
function closeTaskModal(){ $("#taskModal").hidden=true; editingTaskId=null; }
function saveTaskFromModal(){
  const text=($("#tmText").value||"").trim();
  if(!text){ alert("Treść zadania jest wymagana."); return false; }
  if(editingTaskId){
    const inPool = (state.tasksPoolByBuilding[currentBuildingId]||[]).find(t=>t.id===editingTaskId);
    if(inPool) inPool.text=text;
    for (const {team} of allTeams()){
      team.tasks ||= [];
      const obj = team.tasks.find(t=>t.id===editingTaskId);
      if(obj) obj.text=text;
    }
  } else {
    (state.tasksPoolByBuilding[currentBuildingId] ||= []).push({id:uid("T"), text});
  }
  closeTaskModal();
  return true;
}

/* Tekstowy modal (zamiast window.prompt — działa zawsze) */
function openTextModal({ title, label, value }){
  return new Promise((resolve) => {
    const modal = $("#textModal");
    const input = $("#textModalInput");
    $("#textModalTitle").textContent = title || "Wpisz";
    $("#textModalLabel").textContent = label || "Wartość";
    input.value = value || "";
    modal.hidden = false;
    input.focus();
    input.select();

    const cleanup = () => {
      $("#textModalOk").onclick = null;
      $("#textModalCancel").onclick = null;
      $("#textModalX").onclick = null;
      modal.onmousedown = null;
      window.removeEventListener("keydown", onKey);
    };

    const close = (val) => {
      modal.hidden = true;
      cleanup();
      resolve(val);
    };

    const onKey = (e) => {
      if (e.key === "Escape") close(null);
      if (e.key === "Enter") close((input.value || "").trim());
    };

    $("#textModalOk").onclick = () => close((input.value || "").trim());
    $("#textModalCancel").onclick = () => close(null);
    $("#textModalX").onclick = () => close(null);
    modal.onmousedown = (ev) => { if (ev.target === modal) close(null); };
    window.addEventListener("keydown", onKey);
  });
}

function unassignWorker(workerId){
  for (const {team} of allTeams()){
    team.members ||= [];
    const idx=team.members.indexOf(workerId);
    if(idx>=0) team.members.splice(idx,1);
  }
}
function removeWorker(workerId){
  state.workers = state.workers.filter(w=>w.id!==workerId);
  unassignWorker(workerId);
}

function moveWorkerToTeam(workerId, buildingId, teamId){
  for (const {team} of allTeams()){
    team.members ||= [];
    const idx=team.members.indexOf(workerId);
    if(idx>=0) team.members.splice(idx,1);
  }
  const team=(state.teamsByBuilding[buildingId]||[]).find(z=>z.id===teamId);
  if(!team) return;
  team.members ||= [];
  if(!team.members.includes(workerId)) team.members.push(workerId);
}

function moveTaskToTeam(taskId, buildingId, teamId){
  let taskObj=null;
  const poolArr=(state.tasksPoolByBuilding[buildingId]||[]);
  const poolIdx=poolArr.findIndex(t=>t.id===taskId);
  if(poolIdx>=0) taskObj=poolArr.splice(poolIdx,1)[0];
  for (const {team} of allTeams()){
    team.tasks ||= [];
    const idx=team.tasks.findIndex(t=>t.id===taskId);
    if(idx>=0) taskObj=team.tasks.splice(idx,1)[0];
  }
  if(!taskObj) return;
  const team=(state.teamsByBuilding[buildingId]||[]).find(z=>z.id===teamId);
  if(!team) return;
  team.tasks ||= [];
  if(!team.tasks.some(t=>t.id===taskId)) team.tasks.push(taskObj);
}
function moveTaskToPool(taskId){
  let taskObj=null;
  for (const {team} of allTeams()){
    team.tasks ||= [];
    const idx=team.tasks.findIndex(t=>t.id===taskId);
    if(idx>=0) taskObj=team.tasks.splice(idx,1)[0];
  }
  const poolArr=(state.tasksPoolByBuilding[currentBuildingId]||[]);
  if(poolArr.some(t=>t.id===taskId)) return;
  if(taskObj) poolArr.push(taskObj);
}
function removeTaskEverywhere(taskId){
  const poolArr=(state.tasksPoolByBuilding[currentBuildingId]||[]);
  state.tasksPoolByBuilding[currentBuildingId]=poolArr.filter(t=>t.id!==taskId);
  for (const {team} of allTeams()){
    team.tasks ||= [];
    team.tasks = team.tasks.filter(t=>t.id!==taskId);
  }
}

async function persist(){ await window.api.saveState(state); }


function setView(view){
  const layout = document.querySelector('.layout');
  if(layout){ layout.classList.toggle('simpleView', view !== 'plan'); }

  currentView = view;
  // tabs ui
  document.querySelectorAll(".tabBtn").forEach(b=>{
    b.classList.toggle("active", b.dataset.view === view);
  });
  const vp=$("#viewPlan"), vpe=$("#viewPeople"), vt=$("#viewTasks");
  if(vp){ vp.hidden = view!=="plan"; vp.style.display = view==="plan" ? "" : "none"; }
  if(vpe){ vpe.hidden = view!=="people"; vpe.style.display = view==="people" ? "" : "none"; }
  if(vt){ vt.hidden = view!=="tasks"; vt.style.display = view==="tasks" ? "" : "none"; }
  if(view !== "plan") { renderAll(); }
  if(view === "people") renderPeopleView();
  if(view === "tasks") renderTasksView();
}

function currentAssignmentOfWorker(pid){
  for (const bid of Object.keys(state.teamsByBuilding||{})){
    for (const team of (state.teamsByBuilding[bid]||[])){
      if((team.members||[]).includes(pid)) return { buildingId: bid, teamId: team.id, teamName: team.name };
    }
  }
  return null;
}

function renderPeopleView(){
  const wrap = $("#peopleView");
  if(!wrap) return;
  wrap.innerHTML = "";
  const buildingsById = new Map((state.buildings||[]).map(b=>[b.id,b]));
  const workers = (state.workers||[]).filter(w=>w.active!==false).slice().sort((a,b)=>a.name.localeCompare(b.name,'pl'));
  for(const w of workers){
    const a = currentAssignmentOfWorker(w.id);
    if(a && a.buildingId !== currentBuildingId) continue;
    const row = document.createElement("div");
    row.className = "chip";
    const left = document.createElement("div");
    const where = a ? `${buildingsById.get(a.buildingId)?.name || a.buildingId} / ZESPÓŁ ${a.teamName}` : "— (w puli) —";
    left.innerHTML = `<div class="name">${w.name}</div><div class="meta">${where}</div>`;
    row.appendChild(left);

    const actions = document.createElement("div");
    actions.className = "chipActions";

    const unBtn = document.createElement("button");
    unBtn.className = "iconBtn";
    unBtn.textContent = "↩";
    unBtn.title = "Wróć do puli";
    unBtn.onclick = async ()=>{ unassignWorker(w.id); await persist(); renderAll();
  applyZoom();
 renderPeopleView(); toast("Człowiek wrócił do puli."); };

    actions.appendChild(unBtn);
    row.appendChild(actions);
    wrap.appendChild(row);
  }
}

function renderTasksView(){
  const wrap = $("#tasksView");
  if(!wrap) return;
  wrap.innerHTML = "";
  const teams = (state.teamsByBuilding[currentBuildingId]||[]).slice().sort((a,b)=>(a.order||0)-(b.order||0));
  for(const team of teams){
    const box = document.createElement("div");
    box.className = "healthItem";
    const tasks = (team.tasks||[]);
    const lines = tasks.map(t=>`• ${t.text}`).join("<br/>") || "<i>— brak —</i>";
    box.innerHTML = `<b>ZESPÓŁ ${team.name}</b><div style="margin-top:6px">${lines}</div>`;
    wrap.appendChild(box);
  }
}


function renderBuildingSelect(){
  const sel=$("#buildingSelect"); sel.innerHTML="";
  const active=state.buildings.filter(b=>b.active!==false);
  for(const b of active){ const opt=document.createElement("option"); opt.value=b.id; opt.textContent=b.name; sel.appendChild(opt); }
  if(!currentBuildingId || !active.some(b=>b.id===currentBuildingId)) currentBuildingId=active[0]?.id||null;
  sel.value=currentBuildingId||"";
  sel.onchange=()=>{ currentBuildingId=sel.value; renderAll(); applyZoom();
  if(currentView === 'people') { renderPeopleView(); }
  if(currentView === 'tasks') { renderTasksView(); }
};
}

function renderWorkersPool(){
  const q=($("#workerSearch").value||"").toLowerCase().trim();
  const wrap=$("#workersPool"); wrap.innerHTML="";
  wrap.ondragover=(e)=>e.preventDefault();
  wrap.ondrop=async(e)=>{
    e.preventDefault();
    const raw=e.dataTransfer.getData("text/plain");
    try{
      const data=JSON.parse(raw);
      if(data.kind==="worker"){ unassignWorker(data.workerId); await persist(); renderAll();
  applyZoom();
 toast("Człowiek wrócił do puli."); }
    }catch{}
  };

  const assigned=assignedWorkerIds();
  const workers=state.workers.filter(w=>w.active!==false).filter(w=>!assigned.has(w.id)).filter(w=>!q||w.name.toLowerCase().includes(q)).sort((a,b)=>a.name.localeCompare(b.name,'pl'));
  for(const w of workers){
    const c=el("div","chip"); c.draggable=true;
    const left=el("div");
    left.innerHTML=`<div class="name">${w.name}</div><div class="meta">przeciągnij do zespołu</div>`;
    c.appendChild(left);

    const actions=el("div","chipActions");
    const editBtn=el("button","iconBtn"); editBtn.textContent="✎"; editBtn.title="Edytuj nazwę"; editBtn.onclick=(ev)=>{ev.stopPropagation(); openWorkerModal(w);};
    const delBtn=el("button","iconBtn"); delBtn.textContent="🗑"; delBtn.title="Usuń pracownika"; delBtn.onclick=async(ev)=>{ev.stopPropagation(); if(!confirm(`Usunąć pracownika: ${w.name}?`)) return; removeWorker(w.id); await persist(); renderAll();
  applyZoom();
 toast("Usunięto pracownika.");};
    actions.appendChild(editBtn); actions.appendChild(delBtn);
    c.appendChild(actions);

    c.addEventListener("dragstart",(e)=>{c.classList.add("dragging"); e.dataTransfer.setData("text/plain", JSON.stringify({kind:"worker", workerId:w.id}));});
    c.addEventListener("dragend",()=>c.classList.remove("dragging"));
    wrap.appendChild(c);
  }
}

function renderTasksPool(){
  const wrap=$("#tasksPool"); wrap.innerHTML="";
  wrap.ondragover=(e)=>e.preventDefault();
  wrap.ondrop=async(e)=>{
    e.preventDefault();
    const raw=e.dataTransfer.getData("text/plain");
    try{
      const data=JSON.parse(raw);
      if(data.kind==="task"){ moveTaskToPool(data.taskId); await persist(); renderAll();
  applyZoom();
 toast("Zadanie wróciło do puli."); }
    }catch{}
  };

  const pool = (state.tasksPoolByBuilding[currentBuildingId] || []);
  for(const t of pool){
    const c=el("div","chip"); c.draggable=true;
    const left=el("div");
    left.innerHTML=`<div class="name">${t.text}</div><div class="meta">przeciągnij do zespołu</div>`;
    c.appendChild(left);

    const actions=el("div","chipActions");
    const editBtn=el("button","iconBtn"); editBtn.textContent="✎"; editBtn.title="Edytuj zadanie"; editBtn.onclick=(ev)=>{ev.stopPropagation(); openTaskModal(t);};
    const delBtn=el("button","iconBtn"); delBtn.textContent="🗑"; delBtn.title="Usuń zadanie"; delBtn.onclick=async(ev)=>{ev.stopPropagation(); if(!confirm("Usunąć zadanie?")) return; removeTaskEverywhere(t.id); await persist(); renderAll();
  applyZoom();
 toast("Usunięto zadanie.");};
    actions.appendChild(editBtn); actions.appendChild(delBtn);
    c.appendChild(actions);

    c.addEventListener("dragstart",(e)=>{c.classList.add("dragging"); e.dataTransfer.setData("text/plain", JSON.stringify({kind:"task", taskId:t.id}));});
    c.addEventListener("dragend",()=>c.classList.remove("dragging"));
    wrap.appendChild(c);
  }
}

function makeDropZone(titleText, onDrop){
  const zone=el("div","dropZone");
  const title=el("div","zoneTitle"); title.textContent=titleText;
  const list=el("div","zoneList");
  zone.appendChild(title); zone.appendChild(list);
  zone.addEventListener("dragover",(e)=>{e.preventDefault(); zone.classList.add("over");});
  zone.addEventListener("dragleave",()=>zone.classList.remove("over"));
  zone.addEventListener("drop",(e)=>{e.preventDefault(); zone.classList.remove("over"); const raw=e.dataTransfer.getData("text/plain"); try{onDrop(JSON.parse(raw));}catch{}});
  return {zone, list};
}

function renderTeams(){
  const wrap=$("#teamsArea"); wrap.innerHTML="";
  const teams=(state.teamsByBuilding[currentBuildingId]||[]).slice().sort((a,b)=>(a.order||0)-(b.order||0));
  for(const team of teams){
    const card=el("div","team");
    const head=el("div","teamHead");
    const left=el("div");
    left.innerHTML=`<div class="teamName">ZESPÓŁ ${team.name}</div><div class="small"></div>`;

    const editTeam=el("button","iconBtn"); editTeam.textContent="✎"; editTeam.title="Edytuj nazwę zespołu";
    editTeam.onclick=async()=>{
      const name = prompt("Nowa nazwa zespołu:", team.name || "");
      if(!name) return;
      team.name = name.toUpperCase();
      await persist(); renderAll();
  applyZoom();
 toast("Zmieniono nazwę zespołu.");
    };

    const del=el("button","iconBtn"); del.textContent="✕"; del.title="Usuń zespół";
    del.onclick=async()=>{
      if(!confirm(`Usunąć zespół ${team.name}?`)) return;
      team.tasks ||= [];
      const poolArr=(state.tasksPoolByBuilding[currentBuildingId]||[]);
      for(const task of team.tasks) poolArr.push(task);
      team.tasks=[]; team.members=[];
      const arr=state.teamsByBuilding[currentBuildingId]||[];
      const idx=arr.findIndex(z=>z.id===team.id);
      if(idx>=0) arr.splice(idx,1);
      await persist(); renderAll();
  applyZoom();
 toast("Usunięto zespół.");
    };

    head.appendChild(left);
    const right=el("div"); right.appendChild(editTeam); right.appendChild(del);
    head.appendChild(right);

    const body=el("div","teamBody");
    const membersZone=makeDropZone("LUDZIE", async(data)=>{ if(data.kind!=="worker") return; moveWorkerToTeam(data.workerId, currentBuildingId, team.id); await persist(); renderAll();
  applyZoom();
 });
    const tasksZone=makeDropZone("ZADANIA", async(data)=>{ if(data.kind!=="task") return; moveTaskToTeam(data.taskId, currentBuildingId, team.id); await persist(); renderAll();
  applyZoom();
 });
    tasksZone.zone.classList.add('tasksZone');
    tasksZone.zone.classList.add("tasksZone");

    (team.members||[]).forEach(pid=>{
      const w=findWorker(pid);
      const chip=el("div","chip mini"); chip.draggable=true;
      chip.appendChild(Object.assign(el("div"), {innerHTML:`<div class="name">${w?w.name:pid}</div><div class="meta">przeciągnij do innego zespołu lub do puli</div>`}));
      const actions=el("div","chipActions");
      const editBtn=el("button","iconBtn"); editBtn.textContent="✎"; editBtn.title="Edytuj nazwę"; editBtn.onclick=(ev)=>{ev.stopPropagation(); if(w) openWorkerModal(w);};
      const unBtn=el("button","iconBtn"); unBtn.textContent="↩"; unBtn.title="Odepnij do puli"; unBtn.onclick=async(ev)=>{ev.stopPropagation(); unassignWorker(pid); await persist(); renderAll();
  applyZoom();
};
      actions.appendChild(editBtn); actions.appendChild(unBtn);
      chip.appendChild(actions);
      chip.addEventListener("dragstart",(e)=>{chip.classList.add("dragging"); e.dataTransfer.setData("text/plain", JSON.stringify({kind:"worker", workerId:pid}));});
      chip.addEventListener("dragend",()=>chip.classList.remove("dragging"));
      membersZone.list.appendChild(chip);
    });

    (team.tasks||[]).forEach(task=>{
      const chip=el("div","chip mini"); chip.draggable=true;
      chip.appendChild(Object.assign(el("div"), {innerHTML:`<div class="name">${task.text}</div><div class="meta">przeciągnij do innego zespołu lub do puli</div>`}));
      const actions=el("div","chipActions");
      const editBtn=el("button","iconBtn"); editBtn.textContent="✎"; editBtn.title="Edytuj zadanie"; editBtn.onclick=(ev)=>{ev.stopPropagation(); openTaskModal(task);};
      const unBtn=el("button","iconBtn"); unBtn.textContent="↩"; unBtn.title="Odepnij do puli"; unBtn.onclick=async(ev)=>{ev.stopPropagation(); moveTaskToPool(task.id); await persist(); renderAll();
  applyZoom();
};
      const delBtn=el("button","iconBtn"); delBtn.textContent="🗑"; delBtn.title="Usuń zadanie (wykonane)"; delBtn.onclick=async(ev)=>{ev.stopPropagation();
        if(!confirm("Usunąć zadanie z tego zespołu?")) return;
        // usuń tylko z tego zespołu
        team.tasks = (team.tasks||[]).filter(t=>t.id!==task.id);
        await persist(); renderAll();
  applyZoom();
 toast("Usunięto zadanie z zespołu.");
      };
      actions.appendChild(editBtn); actions.appendChild(unBtn);
      chip.appendChild(actions);
      chip.addEventListener("dragstart",(e)=>{chip.classList.add("dragging"); e.dataTransfer.setData("text/plain", JSON.stringify({kind:"task", taskId:task.id}));});
      chip.addEventListener("dragend",()=>chip.classList.remove("dragging"));
      tasksZone.list.appendChild(chip);
    });

    body.appendChild(membersZone.zone);
    body.appendChild(tasksZone.zone);
    card.appendChild(head);
    card.appendChild(body);
    wrap.appendChild(card);
  }
}

async function addBuilding(){
  const name = await openTextModal({ title: "Dodaj budowę", label: "Nazwa budowy", value: "" });
  if(!name) return;
  const id=uid("B");
  state.buildings.push({id, name:name.toUpperCase(), active:true});
  state.teamsByBuilding[id]=[];
  state.tasksPoolByBuilding[id]=[];
  currentBuildingId=id;
}

async function addTeam(){
  if(!currentBuildingId) return;
  const name = await openTextModal({ title: "Dodaj zespół", label: "Nazwa zespołu (np. A, B, C)", value: "" });
  if(!name) return;
  const teams=state.teamsByBuilding[currentBuildingId] || (state.teamsByBuilding[currentBuildingId]=[]);
  const maxOrder=teams.reduce((m,t)=>Math.max(m,t.order||0),0);
  teams.push({id:uid("Z"), name:name.toUpperCase(), order:maxOrder+1, members:[], tasks:[]});
}


async function exportAll(){
  const res=await window.api.exportPdfAll();
  if(res?.ok) toast("Wygenerowano PDF-y w Dokumenty/PlanBrygad_exports");
  else toast("Nie udało się wygenerować PDF.");
  try { await window.api.exportOverview(); } catch(e) { /* ignore */ }

}

function initResizer(){
  const res=$("#hResizer");
  let startY=0, startH=280;
  const root=document.documentElement;
  const onMove=(e)=>{
    const dy=e.clientY-startY;
    const newH=Math.min(520, Math.max(160, startH - dy));
    root.style.setProperty('--bottomH', newH+'px');
  };
  const onUp=()=>{ document.body.classList.remove('dragging'); window.removeEventListener('mousemove',onMove); window.removeEventListener('mouseup',onUp); };
  res.addEventListener('mousedown',(e)=>{ e.preventDefault(); document.body.classList.add('dragging');
    startY=e.clientY;
    const cur=getComputedStyle(root).getPropertyValue('--bottomH').trim();
    startH=parseInt(cur.replace('px',''))||280;
    window.addEventListener('mousemove',onMove);
    window.addEventListener('mouseup',onUp);
  });
}

async function init(){
  state=normalizeState(await window.api.loadState());
  currentBuildingId=state.buildings.find(b=>b.active!==false)?.id || null;

  $("#btnAddBuilding").onclick=async()=>{ try { toast("Dodaj budowę…"); await addBuilding(); await persist(); renderAll();
  applyZoom();
 toast("Dodano budowę."); } catch (e) { console.error(e); toast("BŁĄD dodaj budowę: " + (e?.message||e)); } };
  $("#btnEditBuilding").onclick=async()=>{
    try{
      const b = state.buildings.find(x=>x.id===currentBuildingId);
      if(!b) return;
      const name = await openTextModal({ title:"Zmień nazwę budowy", label:"Nazwa budowy", value:b.name||"" });
      if(!name) return;
      b.name = name.toUpperCase();
      await persist(); renderAll();
  applyZoom();
 toast("Zmieniono nazwę budowy.");
    } catch(e){ console.error(e); toast("BŁĄD: "+(e?.message||e)); }
  };

  $("#btnDeleteBuilding").onclick=async()=>{
    try{
      const b = state.buildings.find(x=>x.id===currentBuildingId);
      if(!b) return;
      if(!confirm(`Usunąć budowę: ${b.name}?\n(Zespoły i zadania tej budowy zostaną usunięte, ludzie wrócą do puli)`)) return;

      // unassign workers from teams in this building
      const teams = state.teamsByBuilding[currentBuildingId] || [];
      for(const t of teams){ (t.members||[]).forEach(pid=>unassignWorker(pid)); }

      delete state.teamsByBuilding[currentBuildingId];
      delete state.tasksPoolByBuilding[currentBuildingId];
      state.buildings = state.buildings.filter(x=>x.id!==currentBuildingId);

      currentBuildingId = state.buildings.find(bb=>bb.active!==false)?.id || state.buildings[0]?.id || null;

      await persist(); renderAll();
  applyZoom();
 toast("Usunięto budowę.");
    } catch(e){ console.error(e); toast("BŁĄD: "+(e?.message||e)); }
  };

  $("#btnAddTeam").onclick=async()=>{ try { toast("Dodaj zespół…"); await addTeam(); await persist(); renderAll();
  applyZoom();
 toast("Dodano zespół."); } catch (e) { console.error(e); toast("BŁĄD dodaj zespół: " + (e?.message||e)); } };
  $("#btnExportAll").onclick=exportAll;
  const btnPeople = $("#btnTogglePeople"); if(btnPeople) btnPeople.onclick = ()=>{ document.querySelector(".layout")?.classList.toggle("peopleCollapsed"); };
  const zin=$("#zoomIn"); if(zin) zin.onclick=()=>{ zoom=Math.min(1.4, zoom+0.1); applyZoom(); };
  const zout=$("#zoomOut"); if(zout) zout.onclick=()=>{ zoom=Math.max(0.6, zoom-0.1); applyZoom(); };
  window.addEventListener("keydown",(e)=>{
    const mod = e.metaKey || e.ctrlKey;
    if(mod && (e.key==="+" || e.key==="=")) { e.preventDefault(); zoom=Math.min(1.4, zoom+0.1); applyZoom(); }
    if(mod && e.key==="-" ) { e.preventDefault(); zoom=Math.max(0.6, zoom-0.1); applyZoom(); }
    if(mod && (e.key==="0")) { e.preventDefault(); zoom=1.0; applyZoom(); }
  });
  document.querySelectorAll(".tabBtn").forEach(b=> b.onclick = ()=> setView(b.dataset.view));
  const hb=$("#btnHealth"); if(hb) hb.onclick = ()=> openHealthModal();
  const hClose=$("#healthClose"); if(hClose) hClose.onclick = ()=> $("#healthModal").hidden = true;
  const hX=$("#healthX"); if(hX) hX.onclick = ()=> $("#healthModal").hidden = true;
  const hm=$("#healthModal"); if(hm) hm.addEventListener("mousedown",(ev)=>{ if(ev.target===hm) hm.hidden=true; });

  
  $("#btnAddWorker").onclick=()=>openWorkerModal(null);
  $("#wmCancel").onclick=()=>closeWorkerModal();
  $("#wmSave").onclick=async()=>{ if(!saveWorkerFromModal()) return; await persist(); renderAll();
  applyZoom();
 toast("Zapisano pracownika."); };

  // Zadania: dodawanie bez modala (Enter / Dodaj), modal tylko do edycji (✎)
  function addTaskDirect(text){
    const v=(text||"").trim();
    if(!v) return false;
    (state.tasksPoolByBuilding[currentBuildingId] ||= []).push({id:uid("T"), text:v});
    return true;
  }

  $("#btnAddTask").onclick=async()=>{
    const v=($("#taskInput").value||"").trim();
    if(addTaskDirect(v)){
      $("#taskInput").value="";
      await persist(); renderAll();
  applyZoom();
 toast("Dodano zadanie.");
    }
  };

  $("#taskInput").addEventListener("keydown", async(e)=>{
    if(e.key==="Enter"){
      e.preventDefault();
      const v=($("#taskInput").value||"").trim();
      if(addTaskDirect(v)){
        $("#taskInput").value="";
        await persist(); renderAll();
  applyZoom();
 toast("Dodano zadanie.");
      }
    }
  });

  $("#tmCancel").onclick=()=>closeTaskModal();
  $("#tmSave").onclick=async()=>{ if(!saveTaskFromModal()) return; await persist(); renderAll();
  applyZoom();
 toast("Zapisano zadanie."); };

  // Zamykanie modali: ESC + klik w tło
  function hookModalClose(modalSel, closeFn){
    const modal=$(modalSel);
    modal.addEventListener("mousedown",(ev)=>{ if(ev.target===modal) closeFn(); });
  }
  hookModalClose("#workerModal", closeWorkerModal);
  hookModalClose("#taskModal", closeTaskModal);

  // dodatkowe X w modalach (jeśli istnieje w HTML)
  const wmX = $("#wmX"); if (wmX) wmX.onclick = () => closeWorkerModal();
  const tmX = $("#tmX"); if (tmX) tmX.onclick = () => closeTaskModal();

  window.addEventListener("keydown",(e)=>{
    if(e.key==="Escape"){
      if(!$("#workerModal").hidden) closeWorkerModal();
      if(!$("#taskModal").hidden) closeTaskModal();
    }
  });

  $("#workerSearch").addEventListener("input", ()=>renderWorkersPool());

  initResizer();
  renderAll();
  applyZoom();

}


function applyZoom(){
  const lbl = $("#zoomLabel");
  if(lbl) lbl.textContent = Math.round(zoom*100) + "%";
  const teams = $("#teamsArea");
  if(teams){
    // zoom keeps scroll metrics sane compared to transform
    teams.style.zoom = String(zoom);
  }
}

function renderAll(){
  renderBuildingSelect();
  renderWorkersPool();
  renderTasksPool();
  renderTeams();
  renderHealthIcon();
}

init();
