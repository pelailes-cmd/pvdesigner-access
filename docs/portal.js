import {configure,signedIn,signIn,signOut,rpc} from "./api.js";

const $ = id => document.getElementById(id);
const escape = value => String(value ?? "").replace(/[&<>"']/g,c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c]);
const dayText = days => days ? days + "-day" : "Lifetime";
const statuses = {all:"All",unused:"Unused",active:"Active",expiring:"Expiring soon",expired:"Expired",revoked:"Revoked"};
const date = value => value ? new Intl.DateTimeFormat(undefined,{dateStyle:"medium",timeStyle:"short"}).format(new Date(value)) : "—";
const endDate = value => new Intl.DateTimeFormat(undefined,{dateStyle:"medium"}).format(new Date(value));
const badge = status => `<span class="status ${escape(status)}">${escape(statuses[status])}</span>`;
const planOptions = [30,90,365,0].map(n => `<option value="${n}">${n ? n + " days" : "Lifetime"}</option>`).join("");
document.querySelectorAll('select[name="days"]').forEach(select => select.innerHTML=planOptions);
let filter="all", offset=0, requestNumber=0, rows=[], selected, change, issued, issueId, searchTimer, toastTimer;

function errorText(error) {
  if (!signedIn()) {
    document.querySelectorAll("dialog[open]").forEach(dialog=>dialog.close());
    $("dashboard").hidden=true; $("signOut").hidden=true; $("login").hidden=false;
  }
  const target=document.querySelector("dialog[open] .dialogError") || $("error");
  target.classList.remove("success");
  target.textContent=error.message;
  target.hidden=false;
}
function clearErrors() {
  document.querySelectorAll("#error,.dialogError").forEach(el => { el.hidden=true; el.textContent=""; });
}
function toast(message) {
  const target=document.querySelector("dialog[open] .dialogError");
  if (target) { // Keep feedback in the modal's accessible top layer.
    target.textContent=message; target.hidden=false; target.classList.add("success");
  } else {
    $("toast").textContent=message; $("toast").hidden=false;
    clearTimeout(toastTimer); toastTimer=setTimeout(()=>{$("toast").hidden=true;},3000);
  }
}
function perform(task) {
  clearErrors();
  document.querySelectorAll(".dialogError.success").forEach(el=>el.classList.remove("success"));
  return task().catch(errorText);
}
async function submit(event, task) {
  event.preventDefault();
  const button=event.target.querySelector('button[type="submit"]');
  if (button.disabled) return;
  button.disabled=true;
  try { await perform(task); } finally { button.disabled=false; }
}
function buyerMessage(record) {
  return `Your PV System Designer access code is ${record.code}. Open the Android app while online and enter the code to activate this phone. Plan: ${dayText(record.days)}. In Projects → My subscription you can check your expiry and refresh offline access.`;
}
async function copyMessage(record) {
  const message=buyerMessage(record);
  try {
    await navigator.clipboard.writeText(message);
    toast("Buyer message copied.");
  }
  catch {
    // Also works when the browser disallows clipboard access.
    const dialog=document.querySelector("dialog[open]");
    let field=dialog.querySelector("textarea");
    if (!field) {
      field=document.createElement("textarea"); field.readOnly=true;
      field.setAttribute("aria-label","Buyer message to copy"); dialog.append(field);
    }
    field.value=message; field.focus(); field.select();
    toast("Select and copy the buyer message below.");
  }
}
function renderList(data) {
  const counts=data.counts;
  $("filters").innerHTML=Object.entries(statuses).map(([key,title])=>{
    const count=key==="all" ? Object.values(counts).reduce((a,b)=>a+b,0) : counts[key] || 0;
    return `<button data-filter="${key}" aria-pressed="${filter===key}"><strong>${count}</strong>${title}</button>`;
  }).join("");
  rows=data.rows;
  $("rows").innerHTML=rows.map(r=>`<tr><td><strong>${escape(r.buyer)}</strong><small>${escape(r.note)}</small></td>
    <td><code>${escape(r.code)}</code></td><td>${dayText(r.days)}${r.expires_at?`<small>Ends ${endDate(r.expires_at)}</small>`:""}</td><td>${badge(r.status)}</td>
    <td><button data-id="${escape(r.id)}" aria-label="Manage ${escape(r.buyer)}">Manage</button></td></tr>`).join("");
  $("empty").hidden=!!rows.length;
  $("empty").textContent=$("search").value || filter!=="all" ? "No subscriptions match this search." : "Issue an access code to add your first subscriber.";
  $("range").textContent=rows.length ? `${offset+1}–${offset+rows.length} of ${data.total}` : "0 results";
  $("prev").disabled=offset===0; $("next").disabled=offset+rows.length>=data.total;
}
async function load() {
  const number=++requestNumber;
  let data;
  try { data=await rpc("list",{p_search:$("search").value,p_status:filter,p_offset:offset}); }
  catch (error) { if (number===requestNumber) throw error; return; }
  if (number!==requestNumber || !signedIn()) return;
  if (offset && !data.rows.length) { offset=Math.max(0,Math.floor((data.total-1)/40)*40); return load(); }
  renderList(data);
  $("dashboard").hidden=false;
}
async function sessionView() {
  $("signOut").hidden=!signedIn();
  $("login").hidden=signedIn();
  $("dashboard").hidden=true;
  if (signedIn()) await load();
}

const changes = {
  renew:["Renew subscription","Unused time carries over. An expired plan restarts today."],
  transfer:["Transfer to a new phone","This issues a replacement code. Give it to the new phone. The old phone loses access on its next check or when its offline window ends."],
  revoke:["Revoke access","This stops new activations immediately. A phone with cached access locks on its next check or when its offline window ends."],
  restore:["Restore access","The original expiry still applies. The buyer can check their subscription to regain access."]
};
function renderDetail(r) {
  selected=r;
  change=null;
  $("changeForm").hidden=true;
  $("buyerTitle").textContent=r.buyer;
  const details=[
    ["Status",badge(r.status)],["Access code",escape(r.code)],["Plan",dayText(r.days)],
    ["Activated",date(r.started_at)],["Subscription ends",r.expires_at?date(r.expires_at):r.days?"Starts on activation":"Lifetime"],
    ["Phone",escape(r.device_label || "Ready for activation")],["Last checked",date(r.last_checked_at)],
    ["Payment reference",escape(r.note || "—")]
  ];
  const actions=r.status==="revoked" ? ["restore"] : [
    ...(r.expires_at ? ["renew"] : []), ...(r.device_label ? ["transfer"] : []), "revoke"
  ];
  $("record").innerHTML=`<dl>${details.map(([key,val])=>`<dt>${key}</dt><dd>${val}</dd>`).join("")}</dl>
    <div class="actions"><button data-copy>Copy buyer message</button>${actions.map(key=>
      `<button data-change="${key}" class="${key==="revoke"?"danger":""}">${changes[key][0]}</button>`).join("")}</div>`;
}
async function showDetail(record) {
  clearErrors();
  renderDetail(record);
  $("history").textContent="Loading activity…";
  if (!$("detail").open) $("detail").showModal();
  const events=await rpc("history",{p_id:record.id});
  if (selected?.id!==record.id || !$("detail").open) return;
  $("history").innerHTML=events.map(e=>`<li><strong>${escape(e.action)}</strong>${e.detail?" · "+escape(e.detail):""}
    <small>${date(e.occurred_at)}</small></li>`).join("");
}
function confirmAction(action) {
  change=action;
  $("changeTitle").textContent=changes[action][0];
  $("changeHint").textContent=changes[action][1];
  $("renewPlan").hidden=action!=="renew";
  $("renewReference").hidden=action!=="renew";
  $("changeForm").elements.reference.value="";
  $("changeForm").elements.days.value=String(selected.days || 30);
  $("confirmChange").textContent=changes[action][0];
  $("changeForm").hidden=false;
  $("changeForm").scrollIntoView({block:"nearest"});
  $("cancelChange").focus();
}

$("loginForm").onsubmit=e=>submit(e,async()=>{
  await signIn($("email").value.trim(),$("password").value);
  $("password").value="";
  await sessionView();
});
$("signOut").onclick=()=>perform(async()=>{
  try { await signOut(); }
  finally {
    requestNumber++; rows=[]; selected=issued=null; filter="all"; offset=0;
    $("search").value=""; $("rows").replaceChildren(); await sessionView();
  }
});
$("issue").onclick=()=>{
  clearErrors(); issueId=crypto.randomUUID();
  $("issueForm").reset(); $("issueForm").hidden=false; $("issued").hidden=true;
  $("issueDialog").showModal();
};
$("issueForm").onsubmit=e=>submit(e,async()=>{
  const values=new FormData(e.target);
  const buyer=values.get("buyer").trim(), days=Number(values.get("days"));
  const result=await rpc("issue",{p_id:issueId,p_buyer:buyer,p_note:values.get("note").trim(),p_days:days});
  issued={...result,buyer,days};
  $("issuedFor").textContent=buyer+" · "+dayText(days);
  $("newCode").textContent=result.code; $("issueForm").hidden=true; $("issued").hidden=false;
  $("copyNew").focus();
  await load();
});
$("copyNew").onclick=()=>copyMessage(issued);
$("filters").onclick=e=>{
  const button=e.target.closest("[data-filter]"); if (!button) return;
  offset=0; filter=button.dataset.filter; perform(load);
};
$("reload").onclick=()=>perform(load);
$("prev").onclick=()=>{offset=Math.max(0,offset-40); perform(load);};
$("next").onclick=()=>{offset+=40; perform(load);};
$("search").oninput=()=>{
  requestNumber++; clearTimeout(searchTimer); offset=0;
  searchTimer=setTimeout(()=>perform(load),200);
};
$("rows").onclick=e=>{
  const r=rows.find(row=>row.id===e.target.closest("[data-id]")?.dataset.id);
  if (r) perform(()=>showDetail(r));
};
$("record").onclick=e=>{
  if (e.target.closest("[data-copy]")) return copyMessage(selected);
  const action=e.target.closest("[data-change]")?.dataset.change;
  if (action) { clearErrors(); confirmAction(action); }
};
$("cancelChange").onclick=()=>{change=null; $("changeForm").hidden=true;};
$("changeForm").onsubmit=e=>submit(e,async()=>{
  const r=selected, action=change;
  if (!action) return;
  const result=await rpc("change",{p_id:r.id,p_revision:r.revision,p_action:action,
    p_days:action==="renew"?Number(e.target.elements.days.value):null,
    p_reference:action==="renew"?e.target.elements.reference.value.trim():""});
  // A change can move the buyer out of the current filter or page.
  const [record]=(await rpc("list",{p_id:result.id})).rows;
  if ($("detail").open && selected?.id===r.id && record) await showDetail(record);
  await load();
  if ($("detail").open) toast(action==="transfer"?"Replacement code ready. Copy the new buyer message.":"Subscription updated.");
});
document.querySelectorAll("[data-close]").forEach(b=>b.onclick=()=>b.closest("dialog").close());
document.querySelectorAll("dialog").forEach(d=>d.addEventListener("close",()=>{
  d.querySelector("textarea")?.remove();
  if (d.id==="detail") { selected=null; change=null; }
}));
perform(async()=>{
  await configure();
  $("signInButton").disabled=false;
  await sessionView();
});
