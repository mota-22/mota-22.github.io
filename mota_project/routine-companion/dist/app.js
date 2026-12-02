"use strict";

const $ = id => document.getElementById(id);
const DAY = 86400000;
const KEY = "carrywell.routine.v1";
const shortDate = new Intl.DateTimeFormat("en", {month:"short", day:"numeric", timeZone:"UTC"});
const longDate = new Intl.DateTimeFormat("en", {month:"short", day:"numeric", year:"numeric", timeZone:"UTC"});
function today() {
  const now = new Date();
  return Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / DAY;
}
function iso(day) { return new Date(day * DAY).toISOString().slice(0,10); }
function dayOf(value) { return Date.parse(value + "T00:00:00Z") / DAY; }
function fmt(day) { return shortDate.format(day * DAY); }
function unit(n, word) { return n + " " + (n === 1 ? word : word === "gummy" ? "gummies" : word + "s"); }

function emptyPack() {
  return {count:0, daily:1, lead:5, logs:{}, notes:[], trip:null};
}
function sample() {
  const day = today();
  const pack = emptyPack();
  pack.count = 12;
  for (const offset of [1,2,4,5,6]) pack.logs[iso(day-offset)] = 1;
  pack.trip = {depart:day+6, back:day+14};
  pack.notes = [{id:"sample", date:iso(day-7), body:"Keeping the pack next to my breakfast bowl helped me remember it this week."}];
  return pack;
}
function load() {
  try {
    const data = JSON.parse(localStorage.getItem(KEY));
    if (data && Number.isInteger(data.count) && data.count >= 0 && Number.isInteger(data.daily) && data.daily > 0 &&
      Number.isInteger(data.lead) && data.lead >= 0 && data.logs && Array.isArray(data.notes)) return data;
  } catch { /* Storage may be unavailable in private browsing. */ }
  return null;
}
let pack = load();
let demo = !pack;
pack ??= sample();
let timer;
function notify(message) {
  clearTimeout(timer);
  $("toast").textContent = message;
  timer = setTimeout(() => $("toast").textContent = "", 4500);
}
function save(message) {
  if (!demo) {
    try { localStorage.setItem(KEY, JSON.stringify(pack)); }
    catch { message = "Updated for this visit. Browser storage is unavailable."; }
  }
  render();
  notify(message);
}
function forecast(day) {
  const checked = !!pack.logs[iso(day)];
  const next = day + Number(checked);
  const days = Math.floor(pack.count / pack.daily);
  const empty = next + days;
  const trip = pack.trip;
  let order = empty - pack.lead;
  let travel = null;
  if (trip && trip.back >= day) {
    const start = Math.max(next, trip.depart);
    const needed = Math.max(0, trip.back - start + 1) * pack.daily;
    const before = Math.max(0, trip.depart - next) * pack.daily;
    const available = Math.max(0, pack.count - before);
    const missing = Math.max(0, needed - available);
    travel = {needed, before, available, missing};
    if (missing && trip.depart >= day) order = Math.min(order, trip.depart - pack.lead);
  }
  return {checked, days, empty, order, travel};
}
function text(id, value) { $(id).textContent = value; }
function renderWeek(day) {
  const fragment = document.createDocumentFragment();
  for (let d = day-6; d <= day; d++) {
    const done = !!pack.logs[iso(d)];
    const item = document.createElement("span");
    item.className = "day" + (done ? " done" : "") + (d === day ? " current" : "");
    item.setAttribute("aria-label", fmt(d) + (done ? ", logged" : ", no check-in"));
    const weekday = new Intl.DateTimeFormat("en", {weekday:"short",timeZone:"UTC"}).format(d*DAY);
    item.textContent = d === day ? "Today" : weekday;
    const status = document.createElement("b");
    status.textContent = done ? "✓" : "·";
    item.append(status);
    fragment.append(item);
  }
  $("week").replaceChildren(fragment);
}
function renderTrip(day, travel) {
  const trip = pack.trip;
  const form = $("tripForm").elements;
  form.depart.min = iso(trip && trip.depart < day && trip.back >= day ? trip.depart : day);
  form.depart.value = trip ? iso(trip.depart) : iso(day+1);
  form.back.min = form.depart.value;
  form.back.value = trip ? iso(trip.back) : iso(day+3);
  $("tripActions").hidden = !trip;
  $("packCal").hidden = !trip || trip.depart < day;
  text("tripTeaser", trip ? fmt(trip.depart) + " – " + fmt(trip.back) : "Taking a trip?");
  if (!travel) {
    const message = trip ? "This trip has ended. Enter new dates for your next one." : "Set your trip dates to see how much to bring.";
    text("packTitle", trip ? "Trip complete" : "Your packing plan");
    text("packBody", message);
    text("tripSummary", message);
    return;
  }
  const underway = trip.depart < day;
  const heading = underway ? unit(travel.needed,"gummy") + " for the remaining days" : "Pack " + unit(travel.needed,"gummy");
  text("packTitle", heading);
  const supply = underway ? "Your last recorded count is " + pack.count + "." :
    "After allowing " + unit(travel.before,"gummy") + " for the days before departure, you’ll have " + travel.available + " available to pack.";
  const result = travel.missing ? " You’re short by " + unit(travel.missing,"gummy") + "." : " Your supply covers the trip.";
  text("packBody", supply + result);
  text("tripSummary", heading + "." + result);
}
function renderNotes(day) {
  const field = $("noteForm").elements.date;
  field.max = iso(day);
  if (!field.value) field.value = iso(day);
  const list = $("entries");
  list.replaceChildren();
  if (!pack.notes.length) list.textContent = "Your first entry will appear here.";
  for (const note of [...pack.notes].reverse().sort((a,b) => b.date.localeCompare(a.date))) {
    const entry = document.createElement("div");
    entry.className = "entry";
    const date = document.createElement("time");
    date.dateTime = note.date;
    date.textContent = longDate.format(dayOf(note.date)*DAY);
    const body = document.createElement("p");
    body.textContent = note.body;
    const del = document.createElement("button");
    del.className = "plain";
    del.textContent = "Delete entry";
    del.onclick = () => {
      if (confirm("Delete this journal entry?")) {
        pack.notes = pack.notes.filter(n => n.id !== note.id);
        save("Entry deleted.");
      }
    };
    entry.append(date, body, del);
    list.append(entry);
  }
}
function route() {
  const views = {overview:"Routine overview", trips:"Trip planner", journal:"Routine journal"};
  const key = location.hash.slice(1);
  const current = Object.hasOwn(views,key) ? key : "overview";
  for (const id of Object.keys(views)) $(id).hidden = id !== current;
  for (const a of document.querySelectorAll("nav a")) {
    if (a.hash === "#" + current) a.setAttribute("aria-current","page");
    else a.removeAttribute("aria-current");
  }
  text("title", views[current]);
  document.title = views[current] + " · Carrywell";
}
function render() {
  const day = today();
  const f = forecast(day);
  text("today", new Intl.DateTimeFormat("en",{weekday:"long",month:"long",day:"numeric",timeZone:"UTC"}).format(day*DAY));
  text("mode", demo ? "Sample routine" : "My routine");
  text("setup", demo ? "Set up my pack" : "Pack settings");
  $("forecast").replaceChildren(document.createTextNode("Your pack has "), document.createElement("br"));
  const figure = document.createElement("strong");
  figure.textContent = unit(f.days,"day") + " left.";
  $("forecast").append(figure);
  text("forecastDetail", unit(pack.count,"gummy") + " on hand · " + pack.daily + " per day");
  text("checkDetail", f.checked ? "Today is logged. Your pack count is up to date." : "Log your Man Matters hair gummies after taking them.");
  text("check", f.checked ? "Undo today’s check-in" : pack.count < pack.daily ? "Too few gummies to log" : "Log today’s routine");
  $("check").disabled = !f.checked && pack.count < pack.daily;
  renderWeek(day);
  text("refillTitle", f.order <= day ? "Time to reorder" : "Reorder by " + fmt(f.order));
  let detail = "Your first uncovered day is " + fmt(f.empty) + ", assuming your usual routine. Allow " + unit(pack.lead,"day") + " for delivery.";
  if (f.travel?.missing && pack.trip.depart >= day && pack.trip.depart < f.empty)
    detail = "To have enough before you leave on " + fmt(pack.trip.depart) + ", allow " + unit(pack.lead,"day") + " for delivery.";
  if (f.order < day) detail += " Check delivery timing before ordering.";
  text("refillDetail", detail);
  renderTrip(day, f.travel);
  renderNotes(day);
  route();
}
let starting = false;
function openSettings(start) {
  starting = start;
  const fields = $("packForm").elements;
  text("dlgTitle", start ? "Set up your pack" : "Adjust your supply");
  text("dlgIntro", start ? "Enter your current count to start a fresh routine saved in this browser." : "Count what is on hand, including any new packs. Use your existing routine for the forecast.");
  fields.count.value = start ? "" : pack.count;
  fields.daily.value = start ? 1 : pack.daily;
  fields.lead.value = start ? 5 : pack.lead;
  $("packDialog").showModal();
  fields.count.focus();
}
$("setup").onclick = () => openSettings(demo);
$("edit").onclick = () => openSettings(false);
$("close").onclick = () => $("packDialog").close();
$("packForm").onsubmit = e => {
  e.preventDefault();
  const fields = e.target.elements;
  if (starting) {pack = emptyPack(); demo = false;}
  pack.count = fields.count.valueAsNumber;
  pack.daily = fields.daily.valueAsNumber;
  pack.lead = fields.lead.valueAsNumber;
  $("packDialog").close();
  save("Pack updated.");
};
$("check").onclick = () => {
  const key = iso(today());
  if (pack.logs[key]) {
    pack.count += pack.logs[key];
    delete pack.logs[key];
    save("Check-in undone. Gummies returned to the count.");
  } else if (pack.count >= pack.daily) {
    pack.count -= pack.daily;
    pack.logs[key] = pack.daily;
    save("Today’s check-in saved.");
  }
};
$("tripForm").elements.depart.oninput = e => $("tripForm").elements.back.min = e.target.value;
$("tripForm").onsubmit = e => {
  e.preventDefault();
  const fields = e.target.elements;
  pack.trip = {depart:dayOf(fields.depart.value), back:dayOf(fields.back.value)};
  save("Trip plan saved.");
};
$("removeTrip").onclick = () => { pack.trip = null; save("Trip removed."); };
$("noteForm").elements.body.oninput = e => e.target.setCustomValidity("");
$("noteForm").onsubmit = e => {
  e.preventDefault();
  const fields = e.target.elements;
  const body = fields.body.value.trim();
  if (!body) {fields.body.setCustomValidity("Write an observation first."); fields.body.reportValidity(); return;}
  pack.notes.push({id:crypto.randomUUID(), date:fields.date.value, body});
  fields.body.value = "";
  save("Journal entry saved.");
};
function calendar(day, label, id) {
  const date = d => iso(d).replaceAll("-","");
  const stamp = new Date().toISOString().replace(/[-:]/g,"").replace(/\.\d{3}/,"");
  const lines = ["BEGIN:VCALENDAR","VERSION:2.0","PRODID:-//Carrywell//Routine planner//EN","BEGIN:VEVENT",
    "UID:" + id + "-" + date(day) + "@carrywell.local","DTSTAMP:" + stamp,"DTSTART;VALUE=DATE:" + date(day),
    "DTEND;VALUE=DATE:" + date(day+1),"SUMMARY:" + label,"BEGIN:VALARM","TRIGGER:PT0M","ACTION:DISPLAY",
    "DESCRIPTION:" + label,"END:VALARM","END:VEVENT","END:VCALENDAR",""];
  const url = URL.createObjectURL(new Blob([lines.join("\r\n")],{type:"text/calendar;charset=utf-8"}));
  const a = document.createElement("a");
  a.href = url; a.download = "carrywell-" + id + ".ics"; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 3000);
  notify("Open the downloaded event in your calendar.");
}
$("refillCal").onclick = () => calendar(Math.max(today(),forecast(today()).order),"Reorder Man Matters hair gummies","refill");
$("packCal").onclick = () => calendar(Math.max(today(),pack.trip.depart-1),"Pack " + unit(forecast(today()).travel.needed,"gummy") + " for your trip","packing");
window.addEventListener("hashchange", () => {route(); window.scrollTo(0,0);});
window.addEventListener("storage", e => {
  if (e.key === KEY) {pack = load(); demo = !pack; pack ??= sample(); render();}
});
let lastDay = today();
function refreshDate() {
  if (today() !== lastDay) {lastDay = today(); render();}
}
window.addEventListener("focus",refreshDate);
setInterval(refreshDate,60000);
render();
