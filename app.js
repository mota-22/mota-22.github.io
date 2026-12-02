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
function forecast(day, trip = pack.trip) {
  const checked = !!pack.logs[iso(day)];
  const next = day + Number(checked);
  const days = Math.floor(pack.count / pack.daily);
  const empty = next + days;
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
    const item = document.createElement("button");
    item.type = "button";
    item.className = "day" + (done ? " done" : "") + (d === day ? " current" : "");
    item.setAttribute("aria-label", fmt(d) + (done ? ", logged. Tap to undo" : ", no check-in. Tap to log"));
    item.setAttribute("aria-pressed", String(done));
    item.title = done ? "Undo " + fmt(d) : "Log " + fmt(d);
    item.onclick = () => toggleDay(d);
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
  text("tripTeaser", trip ? fmt(trip.depart) + " – " + fmt(trip.back) : "Where to next?");
  text("tripSummary", travel ? "You’ll need " + unit(travel.needed, "gummy") + (trip.depart < day ? " for the rest of your trip." : " for your trip.") :
    trip ? "This trip has ended. Plan your next departure." : "Set your dates to see how much to bring.");
  renderMeter($("overviewMeter"), travel);
  previewTrip();
}

function renderMeter(container, travel) {
  container.replaceChildren();
  if (!travel) return;
  const covered = travel.needed - travel.missing;
  const track = document.createElement("div");
  track.className = "coverage-track";
  track.setAttribute("aria-hidden", "true");
  const fill = document.createElement("i");
  const share = travel.needed ? covered / travel.needed : 1;
  fill.style.width = (100 * share) + "%";
  track.append(fill);
  const legend = document.createElement("div");
  legend.className = "coverage-legend";
  const have = document.createElement("span");
  have.textContent = covered + " covered";
  const gap = document.createElement("span");
  gap.textContent = travel.missing ? travel.missing + " short" : "Fully covered";
  legend.append(have, gap);
  container.append(track, legend);
}

function previewTrip() {
  const form = $("tripForm").elements;
  const trip = {depart:dayOf(form.depart.value), back:dayOf(form.back.value)};
  const day = today();
  const length = trip.back - trip.depart + 1;
  const saved = pack.trip && trip.depart === pack.trip.depart && trip.back === pack.trip.back;
  const valid = form.depart.validity.valid && form.back.validity.valid && Number.isFinite(length) && length > 0;
  $("tripActions").hidden = !saved;
  $("packCal").hidden = !saved || trip.depart < day;
  $("duration").disabled = !form.depart.validity.valid;
  text("packingLabel", saved ? "Saved packing plan" : "Live packing preview");
  if (!valid || trip.back < day) {
    renderMeter($("plannerMeter"), null);
    text("durationText", "—");
    text("packTitle", trip.back < day ? "Trip complete" : "Check your dates");
    text("packBody", "Choose travel dates with a return on or after departure.");
    return;
  }
  $("duration").max = Math.max(30, length);
  $("duration").value = length;
  text("durationText", unit(length, "day"));
  text("rangeEnd", $("duration").max + " days");
  const f = forecast(day, trip);
  const t = f.travel;
  text("packTitle", "Pack " + unit(t.needed, "gummy") + ".");
  renderMeter($("plannerMeter"), t);
  const before = trip.depart < day ? "For the rest of this trip, " + unit(t.available, "gummy") + " remain on hand." :
    "After " + unit(t.before, "gummy") + " for the days before departure, you’ll have " + t.available + " available to pack.";
  const advice = t.missing ? (f.order < day ? " Check delivery timing before ordering." : " Order by " + fmt(f.order) + " to cover the gap.") : " Your current supply covers these dates.";
  text("packBody", before + advice);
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
  $("forecast").replaceChildren();
  const number = document.createElement("strong");
  number.textContent = f.days;
  const daysLabel = document.createElement("em");
  daysLabel.textContent = f.days === 1 ? " day" : " days";
  $("forecast").append(number, daysLabel);
  text("forecastDetail", unit(pack.count, "gummy") + " on hand, with " + pack.daily + " per day in your routine.");
  text("timelineOrder", f.order < day ? "Due now" : fmt(f.order));
  text("timelineTrip", pack.trip && pack.trip.back >= day ? (pack.trip.depart < day ? "Underway" : fmt(pack.trip.depart)) : "No trip set");
  text("timelineEmpty", fmt(f.empty));
  const latest = pack.notes.reduce((last, n) => !last || n.date >= last.date ? n : last, null);
  text("latestNote", latest ? "“" + latest.body + "”" : "Keep a dated note about what you notice this week.");
  text("checkDetail", f.checked ? "Today is logged. Your pack count is up to date." : "Log your Man Matters hair gummies after taking them.");
  $("check").classList.toggle("checked", f.checked);
  text("check", f.checked ? "Undo today’s check-in" : pack.count < pack.daily ? "Too few gummies to log" : "Log today’s routine");
  $("check").disabled = !f.checked && pack.count < pack.daily;
  renderWeek(day);
  renderTip();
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
function toggleDay(d) {
  const key = iso(d);
  const name = d === today() ? "today" : fmt(d);
  if (pack.logs[key]) {
    pack.count += pack.logs[key];
    delete pack.logs[key];
    save("Check-in for " + name + " removed. Gummies returned to the count.");
  } else if (pack.count >= pack.daily) {
    pack.count -= pack.daily;
    pack.logs[key] = pack.daily;
    save("Check-in for " + name + " saved.");
  } else {
    notify("Not enough gummies in your count to log " + name + ". Adjust your supply first.");
  }
}
$("check").onclick = () => toggleDay(today());

const TIPS = [
  ["Start the day with protein", "Hair is built mostly from keratin, a protein. Add eggs, Greek yogurt, paneer, tofu or sprouts to breakfast."],
  ["A handful of nuts and seeds", "Almonds, walnuts, pumpkin and flax seeds bring zinc, vitamin E and healthy fats. Keep a small jar next to your gummies."],
  ["Eat your iron", "Spinach, lentils, chickpeas and beans supply iron, which helps carry oxygen to hair follicles. Low iron is a common cause of shedding."],
  ["Pair iron with vitamin C", "A squeeze of lemon on your dal or salad, or an orange or amla after a meal, helps your body absorb iron from plant foods."],
  ["Add colourful fruit", "Berries, guava, papaya and oranges are rich in vitamin C and antioxidants, which your body uses to make collagen."],
  ["Omega-3 twice a week", "Salmon, mackerel or sardines, or walnuts and chia seeds if you are vegetarian, support a healthy scalp."],
  ["Orange vegetables", "Carrots, sweet potatoes and pumpkin give beta-carotene for vitamin A. Food is the best source: too much vitamin A from supplements can cause hair loss."],
  ["Keep a water bottle close", "Steady sips through the day keep you hydrated, and they are an easy cue to remember your routine."],
  ["Protect your sleep", "Aim for 7 to 9 hours. Hair growth and repair happen on your body’s overnight schedule."],
  ["Check before you double up", "Hair gummies often already contain biotin and zinc. Read the label before adding another supplement with the same nutrients."],
  ["Take a 10-minute walk", "Long stretches of stress can trigger temporary shedding. A short walk or a few deep breaths each day helps."],
  ["Go easy on heat and tight styles", "Let hair air-dry when you can and avoid pulling it tight. Gentle care keeps strands from breaking."]
];
let tipShift = 0;
function renderTip() {
  const n = TIPS.length;
  const [title, body] = TIPS[((today() + tipShift) % n + n) % n];
  text("tipTitle", title);
  text("tipBody", body);
}
$("nextTip").onclick = () => { tipShift++; renderTip(); };
$("tripForm").elements.depart.oninput = e => {
  $("tripForm").elements.back.min = e.target.value;
  previewTrip();
};
$("tripForm").elements.back.oninput = previewTrip;
$("duration").oninput = e => {
  const fields = $("tripForm").elements;
  fields.back.value = iso(dayOf(fields.depart.value) + Number(e.target.value) - 1);
  previewTrip();
};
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
const calDate = d => iso(d).replaceAll("-","");
function downloadIcs(day, label, details, id) {
  const stamp = new Date().toISOString().replace(/[-:]/g,"").replace(/\.\d{3}/,"");
  const esc = s => s.replace(/[\\;,]/g, m => "\\" + m).replace(/\n/g, "\\n");
  const lines = ["BEGIN:VCALENDAR","VERSION:2.0","PRODID:-//Carrywell//Routine planner//EN","BEGIN:VEVENT",
    "UID:" + id + "-" + calDate(day) + "@carrywell.local","DTSTAMP:" + stamp,"DTSTART;VALUE=DATE:" + calDate(day),
    "DTEND;VALUE=DATE:" + calDate(day+1),"SUMMARY:" + esc(label),"DESCRIPTION:" + esc(details),
    "BEGIN:VALARM","TRIGGER:PT9H","ACTION:DISPLAY","DESCRIPTION:" + esc(label),"END:VALARM","END:VEVENT","END:VCALENDAR",""];
  const url = URL.createObjectURL(new Blob([lines.join("\r\n")],{type:"text/calendar;charset=utf-8"}));
  const a = document.createElement("a");
  a.href = url; a.download = "carrywell-" + id + ".ics"; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 3000);
}
function googleLink(day, label, details) {
  const params = new URLSearchParams({action:"TEMPLATE", text:label, dates:calDate(day) + "/" + calDate(day+1), details});
  return "https://calendar.google.com/calendar/render?" + params;
}
let calEvent = null;
function calendar(day, label, details, id) {
  calEvent = {day, label, details, id};
  text("calIntro", "“" + label + "” on " + longDate.format(day*DAY) + ". Choose where to save it.");
  $("calGoogle").href = googleLink(day, label, details);
  $("calDialog").showModal();
}
$("calClose").onclick = () => $("calDialog").close();
$("calDialog").onclick = e => { if (e.target === $("calDialog")) $("calDialog").close(); };
$("calGoogle").onclick = () => { $("calDialog").close(); notify("Click Save in Google Calendar to add the reminder."); };
$("calIcs").onclick = () => {
  downloadIcs(calEvent.day, calEvent.label, calEvent.details, calEvent.id);
  $("calDialog").close();
  notify("Open the downloaded event to add it to your calendar.");
};
const SHOP = "https://manmatters.com/dp/p-hair-gummies/2025042";
$("refillCal").onclick = () => calendar(Math.max(today(),forecast(today()).order),"Reorder Man Matters hair gummies",
  "Time to reorder so your supply doesn’t run out. Allow " + unit(pack.lead,"day") + " for delivery.\n\nShop: " + SHOP + "\nPlanner: " + location.origin + location.pathname,"refill");
$("packCal").onclick = () => {
  const need = forecast(today()).travel.needed;
  calendar(Math.max(today(),pack.trip.depart-1),"Pack " + unit(need,"gummy") + " for your trip",
    "Your trip runs " + fmt(pack.trip.depart) + " – " + fmt(pack.trip.back) + ". Pack " + unit(need,"gummy") + " for the days away.\n\nPlanner: " + location.origin + location.pathname,"packing");
};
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
